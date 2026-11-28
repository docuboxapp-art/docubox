import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createHash, randomUUID } from 'node:crypto';
import { assertCaseDocumentSigningReady, CaseRuntimeError, runtimeFailure } from '@/lib/case-files/runtime.server';
import {
  isEmailNotificationEnabled,
  sendParticipantInvitationEmails,
} from '@/lib/emailNotifications';
import { createNotificationServer } from '@/lib/notificationsInApp.server';
import { findUnsupportedOrganizationSignatureMethods } from '@/lib/organization/governance';
import { initializeCollaborationDocumentVersion } from '@/lib/collaboration/documents';
import {
  InternalSourceError,
  resolveInternalDocumentSource,
  type ResolvedInternalSource,
} from '@/lib/documents/internal-source';
import { getParticipantPortalUrl } from '@/lib/publicAppUrl';
import {
  createDocumentEncryptionService,
  documentEncryptionPolicy,
  encryptAndUploadDocumentObject,
  readDocumentStorageObject,
} from '@/lib/crypto/document-encryption';
import {
  activateLegalHold,
  LEGAL_HOLD_REASON_LABELS,
  type LegalHoldReasonCode,
} from '@/lib/documents/legal-hold';
import { requestFingerprint } from '@/lib/security/document-view-access';
import {
  appendPackageEvent,
  ensureDocumentPackage,
  isPhaseBFeatureEnabled,
  PHASE_B_FEATURE_KEYS,
} from '@/lib/document-package/server';
import { validatePackageFile } from '@/lib/document-package/file-validation';
import {
  DEFAULT_REQUIREMENT_MIME_TYPES,
  isSupplementalResourceType,
} from '@/lib/document-package/types';
import { isSupportedTimeZone, zonedDateTimeToUtcIso } from '@/lib/datetime';
import { appendDocumentOperationalEvent } from '@/lib/documents/operational-events';
import { isPhaseCFeatureEnabled, PHASE_C_FEATURE_KEYS } from '@/lib/orchestration/feature-flags';
import {
  consumeServerRateLimit,
  ServerRateLimitUnavailableError,
} from '@/lib/security/server-rate-limit';
import { snapshotDocumentSigningGroups } from '@/lib/organization/phase-d';

type OrganizationGovernance = {
  workflow: Record<string, any> | null;
  signaturePolicy: Record<string, any> | null;
  snapshot: Record<string, any>;
};

const ADDITIONAL_METADATA_TYPES = new Set([
  'text',
  'number',
  'currency',
  'date',
  'datetime',
  'boolean',
  'list',
  'rfc',
  'curp',
  'email',
  'identifier',
  'reference',
]);

function getLegalHoldReason(value: unknown) {
  return typeof value === 'string' && value in LEGAL_HOLD_REASON_LABELS
    ? (value as LegalHoldReasonCode)
    : null;
}

type NormalizedAdditionalMetadata = {
  id: string;
  name: string;
  dataType: string;
  value: string | boolean;
  scope: 'document' | 'management';
};

function isAdditionalMetadataSchemaMissing(
  error: { code?: string | null; message?: string | null } | null
) {
  if (!error) return false;
  const message = error.message || '';
  return (
    error.code === 'PGRST204' ||
    (/additional_metadata|document_additional_metadata/i.test(message) &&
      /schema cache|does not exist|relation/i.test(message))
  );
}

function isTemplateOriginColumnMissing(
  error: { code?: string | null; message?: string | null } | null
) {
  return Boolean(
    error &&
    /source_template_id/i.test(error.message || '') &&
    (error.code === 'PGRST204' || /schema cache|does not exist|column/i.test(error.message || ''))
  );
}

async function isAdditionalMetadataSchemaReady() {
  const documentColumn = await supabaseAdmin
    .from('documentos')
    .select('additional_metadata')
    .limit(1);

  if (documentColumn.error) {
    if (isAdditionalMetadataSchemaMissing(documentColumn.error)) return false;
    throw documentColumn.error;
  }

  const metadataTable = await supabaseAdmin
    .from('document_additional_metadata')
    .select('id')
    .limit(1);

  if (metadataTable.error) {
    if (isAdditionalMetadataSchemaMissing(metadataTable.error)) return false;
    throw metadataTable.error;
  }

  return true;
}

function normalizeAdditionalMetadata(value: unknown): NormalizedAdditionalMetadata[] {
  if (!Array.isArray(value)) return [];
  if (value.length > 30) throw new Error('Puedes agregar hasta 30 metadatos adicionales.');

  const names = new Set<string>();
  return value.map((entry, index) => {
    if (!entry || typeof entry !== 'object')
      throw new Error(`El metadato ${index + 1} no es válido.`);
    const raw = entry as Record<string, unknown>;
    const name = String(raw.name || '').trim();
    const dataType = String(raw.dataType || '')
      .trim()
      .toLowerCase();
    const scope =
      raw.scope === 'management' ? 'management' : raw.scope === 'document' ? 'document' : null;
    const metadataValue =
      typeof raw.value === 'boolean' ? raw.value : String(raw.value ?? '').trim();
    const id = String(raw.id || randomUUID()).trim();

    if (!name || name.length > 120)
      throw new Error(`El nombre del metadato ${index + 1} no es válido.`);
    if (!ADDITIONAL_METADATA_TYPES.has(dataType))
      throw new Error(`El tipo de dato de "${name}" no es válido.`);
    if (!scope) throw new Error(`El alcance de "${name}" no es válido.`);
    if (dataType !== 'boolean' && !metadataValue)
      throw new Error(`Indica un valor para "${name}".`);
    if (typeof metadataValue === 'string' && metadataValue.length > 2000)
      throw new Error(`El valor de "${name}" es demasiado largo.`);
    if (
      ['number', 'currency'].includes(dataType) &&
      (typeof metadataValue !== 'string' || !Number.isFinite(Number(metadataValue)))
    )
      throw new Error(`El valor de "${name}" debe ser numérico.`);
    if (
      dataType === 'date' &&
      (typeof metadataValue !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(metadataValue) ||
        Number.isNaN(Date.parse(`${metadataValue}T00:00:00Z`)))
    )
      throw new Error(`La fecha de "${name}" no es válida.`);
    if (
      dataType === 'datetime' &&
      (typeof metadataValue !== 'string' || Number.isNaN(Date.parse(metadataValue)))
    )
      throw new Error(`La fecha y hora de "${name}" no es válida.`);
    if (
      dataType === 'email' &&
      (typeof metadataValue !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(metadataValue))
    )
      throw new Error(`El correo de "${name}" no es válido.`);
    if (
      dataType === 'rfc' &&
      (typeof metadataValue !== 'string' || !/^[A-Z&Ñ]{3,4}\d{6}[A-Z\d]{3}$/i.test(metadataValue))
    )
      throw new Error(`El RFC de "${name}" no es válido.`);
    if (
      dataType === 'curp' &&
      (typeof metadataValue !== 'string' ||
        !/^[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z\d]\d$/i.test(metadataValue))
    )
      throw new Error(`La CURP de "${name}" no es válida.`);

    const normalizedName = name.toLocaleLowerCase();
    if (names.has(normalizedName)) throw new Error(`El metadato "${name}" está duplicado.`);
    names.add(normalizedName);
    return { id, name, dataType, value: metadataValue, scope };
  });
}

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// Reliable two-step workspace lookup
async function resolvePersonalWorkspace(userId: string): Promise<string | null> {
  try {
    let { data: memberships, error: memberErr } = await supabaseAdmin
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', userId)
      .eq('status', 'active');

    if (memberErr?.message?.includes('status')) {
      const legacy = await supabaseAdmin
        .from('workspace_members')
        .select('workspace_id')
        .eq('user_id', userId);
      memberships = legacy.data;
      memberErr = legacy.error;
    }

    if (memberErr || !memberships || memberships.length === 0) return null;

    const workspaceIds = memberships.map((m: any) => m.workspace_id);

    const { data: personalWs, error: wsErr } = await supabaseAdmin
      .from('workspaces')
      .select('id')
      .in('id', workspaceIds)
      .eq('workspace_type', 'personal')
      .limit(1)
      .maybeSingle();

    if (wsErr || !personalWs) return null;
    return personalWs.id;
  } catch {
    return null;
  }
}

async function resolveOrganizationGovernance(
  workspaceId: string
): Promise<OrganizationGovernance | null> {
  const workspace = await supabaseAdmin
    .from('workspaces')
    .select('workspace_type,organization_enabled,organization_settings')
    .eq('id', workspaceId)
    .maybeSingle();

  // Compatibility while the incremental organization migrations are pending.
  if (workspace.error?.message?.includes('organization_')) return null;
  if (workspace.error) throw workspace.error;
  if (
    !workspace.data ||
    workspace.data.workspace_type !== 'business' ||
    !workspace.data.organization_enabled
  ) {
    return null;
  }

  const settings = (workspace.data.organization_settings || {}) as Record<string, unknown>;
  const workflowId =
    typeof settings.default_workflow_id === 'string' ? settings.default_workflow_id : null;
  const policyId =
    typeof settings.default_signature_policy_id === 'string'
      ? settings.default_signature_policy_id
      : null;
  if (!workflowId && !policyId) return null;

  const [workflowResult, policyResult] = await Promise.all([
    workflowId
      ? supabaseAdmin
          .from('organization_approval_workflows')
          .select('id,name,version,definition,document_type,applicable_areas,status')
          .eq('workspace_id', workspaceId)
          .eq('id', workflowId)
          .eq('status', 'published')
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    policyId
      ? supabaseAdmin
          .from('organization_signature_policies')
          .select(
            'id,name,version,security_level,allowed_signature_types,resource_scope,requirements,status'
          )
          .eq('workspace_id', workspaceId)
          .eq('id', policyId)
          .eq('status', 'published')
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (workflowResult.error) throw workflowResult.error;
  if (policyResult.error) throw policyResult.error;
  if (workflowId && !workflowResult.data) {
    throw new Error(
      'El flujo predeterminado ya no está publicado. Actualiza el gobierno de la organización.'
    );
  }
  if (policyId && !policyResult.data) {
    throw new Error(
      'La política de firma predeterminada ya no está publicada. Actualiza el gobierno de la organización.'
    );
  }

  const appliedAt = new Date().toISOString();
  return {
    workflow: workflowResult.data,
    signaturePolicy: policyResult.data,
    snapshot: {
      schema_version: 1,
      applied_at: appliedAt,
      source: 'organization_defaults',
      precedence: ['document', 'template', 'unit', 'organization', 'docubox_default'],
      workflow: workflowResult.data,
      signature_policy: policyResult.data,
    },
  };
}

function validateSignaturePolicy(participants: any[], policy: Record<string, any> | null) {
  if (!policy) return;
  const unsupported = findUnsupportedOrganizationSignatureMethods(
    participants,
    policy.allowed_signature_types || []
  );
  if (unsupported.length) {
    throw new Error(
      `La política "${policy.name}" no permite los métodos seleccionados: ${unsupported.join(', ')}.`
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    // Verify authenticated user via JWT
    const authHeader = req.headers.get('Authorization');
    const token = authHeader?.replace('Bearer ', '');
    if (!token) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }

    // Parse multipart form data
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const metaRaw = formData.get('meta') as string | null;

    if (!metaRaw) {
      return NextResponse.json({ error: 'Datos incompletos' }, { status: 400 });
    }

    const {
      documentoId,
      fileName,
      fileSize,
      fileType,
      fileHashSha256,
      nombre,
      descripcion,
      numeroOficio,
      grupotipoId,
      tipoDocumentoId,
      ruta,
      etiquetasIds,
      participantes,
      participantMode,
      camposSolicitados,
      workspaceId,
      otroTipoDocumento,
      participationOrder,
      gruposFirma,
      publico,
      selloDigital,
      selloUbicacion,
      estampaAutenticacion,
      vencimientoEnabled,
      codigoAccesoEnabled,
      codigoAcceso,
      fechaVencimiento,
      fechaVencimientoTimezone,
      recordatorioFrecuencia,
      proteccionAdicionalEnabled,
      impedirImpresion,
      evitarCopiaTexto,
      impedirModificacion,
      impedirExtraccion,
      evitarMontaje,
      legalHoldEnabled,
      legalHoldReason,
      legalHoldCaseReference,
      legalHoldReviewAt,
      legalHoldNotes,
      urgente,
      metadatosAdicionales,
      additionalMetadata,
      sourceTemplateId,
      docuboxSource,
      supplementalResources,
      deliveryTiming,
    } = JSON.parse(metaRaw);

    let scheduledDelivery: { scheduledAt: string; timezone: string } | null = null;
    if (deliveryTiming?.mode === 'scheduled') {
      const timezone = typeof deliveryTiming.timezone === 'string' ? deliveryTiming.timezone : '';
      const scheduledAt = zonedDateTimeToUtcIso(
        String(deliveryTiming.date || ''),
        String(deliveryTiming.time || ''),
        timezone
      );
      if (!isSupportedTimeZone(timezone) || !scheduledAt) {
        return NextResponse.json(
          { error: 'La fecha, hora o zona horaria no es válida.' },
          { status: 400 }
        );
      }
      if (new Date(scheduledAt).getTime() <= Date.now() + 60_000) {
        return NextResponse.json(
          { error: 'El envío programado debe ser posterior a la hora actual.' },
          { status: 400 }
        );
      }
      if (!(await isPhaseCFeatureEnabled(supabaseAdmin, PHASE_C_FEATURE_KEYS.scheduledSending))) {
        return NextResponse.json(
          { error: 'El envío programado no está habilitado.' },
          { status: 409 }
        );
      }
      const ip =
        req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
        req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        'unknown';
      const allowed = await consumeServerRateLimit({
        scope: 'document.schedule.create',
        identifiers: [user.id, ip],
        limit: 12,
        windowSeconds: 60,
      });
      if (!allowed) {
        return NextResponse.json(
          { error: 'Demasiados envíos programados. Intenta nuevamente más tarde.' },
          { status: 429, headers: { 'Retry-After': '60' } }
        );
      }
      scheduledDelivery = { scheduledAt, timezone };
    }

    if (!documentoId || !fileName || !fileHashSha256) {
      return NextResponse.json({ error: 'Datos incompletos' }, { status: 400 });
    }

    if (selloDigital === true && selloUbicacion === 'libre') {
      const cryptographicTypes = Array.isArray(camposSolicitados)
        ? camposSolicitados
            .filter((field: unknown) => {
              if (!field || typeof field !== 'object') return false;
              return (field as Record<string, unknown>).placementKind === 'cryptographic';
            })
            .map((field: Record<string, unknown>) => field.cryptographicType)
        : [];
      const hasVisibleCertificationField = cryptographicTypes.some(
        (type) => type === 'document_chain' || type === 'document_seal'
      );
      if (!hasVisibleCertificationField) {
        return NextResponse.json(
          {
            error:
              'Coloca al menos una Cadena Original o un Sello Digital antes de enviar el documento.',
            code: 'VISIBLE_CERTIFICATION_FIELD_REQUIRED',
          },
          { status: 400 }
        );
      }
    }

    const requestedLegalHold = legalHoldEnabled === true;
    const expirationDate =
      vencimientoEnabled && typeof fechaVencimiento === 'string' && fechaVencimiento
        ? new Date(fechaVencimiento)
        : null;
    const expirationAt =
      expirationDate && !Number.isNaN(expirationDate.getTime())
        ? expirationDate.toISOString()
        : null;
    if (vencimientoEnabled && !expirationAt) {
      return NextResponse.json(
        { error: 'La fecha de vencimiento no es válida.', code: 'INVALID_EXPIRATION' },
        { status: 400 }
      );
    }
    const validLegalHoldReason = getLegalHoldReason(legalHoldReason);
    if (requestedLegalHold && !validLegalHoldReason) {
      return NextResponse.json(
        {
          error: 'Selecciona un motivo válido para aplicar Legal Hold.',
          code: 'LEGAL_HOLD_REASON_REQUIRED',
        },
        { status: 400 }
      );
    }

    let legalHoldAlreadyActive = false;
    if (requestedLegalHold) {
      const existingDocument = await supabaseAdmin
        .from('documentos')
        .select('id')
        .eq('documento_id', documentoId)
        .maybeSingle();
      if (existingDocument.error) throw existingDocument.error;
      const existing = existingDocument.data
        ? await supabaseAdmin
            .from('document_legal_holds')
            .select('id')
            .eq('document_id', existingDocument.data.id)
            .eq('status', 'ACTIVE')
            .limit(1)
            .maybeSingle()
        : { data: null, error: null };
      if (existing.error) throw existing.error;
      legalHoldAlreadyActive = Boolean(existing.data);
    }

    let normalizedAdditionalMetadata: NormalizedAdditionalMetadata[];
    try {
      normalizedAdditionalMetadata = normalizeAdditionalMetadata(additionalMetadata);
    } catch (metadataError) {
      return NextResponse.json(
        {
          error:
            metadataError instanceof Error
              ? metadataError.message
              : 'Los metadatos adicionales no son válidos.',
        },
        { status: 400 }
      );
    }

    const hasAdditionalMetadata = normalizedAdditionalMetadata.length > 0;
    if (hasAdditionalMetadata && !(await isAdditionalMetadataSchemaReady())) {
      return NextResponse.json(
        {
          error:
            'Los metadatos adicionales requieren actualizar la base de datos antes de crear el documento.',
          code: 'ADDITIONAL_METADATA_MIGRATION_REQUIRED',
        },
        { status: 503 }
      );
    }

    // Resolve workspace_id using reliable two-step lookup
    let resolvedWorkspaceId: string | null = workspaceId || null;

    // Verify provided workspaceId actually belongs to this user
    if (resolvedWorkspaceId) {
      let { data: wCheck, error: membershipError } = await supabaseAdmin
        .from('workspace_members')
        .select('workspace_id')
        .eq('workspace_id', resolvedWorkspaceId)
        .eq('user_id', user.id)
        .eq('status', 'active')
        .maybeSingle();
      if (membershipError?.message?.includes('status')) {
        const legacy = await supabaseAdmin
          .from('workspace_members')
          .select('workspace_id')
          .eq('workspace_id', resolvedWorkspaceId)
          .eq('user_id', user.id)
          .maybeSingle();
        wCheck = legacy.data;
        membershipError = legacy.error;
      }
      if (!wCheck) resolvedWorkspaceId = null;
    }

    // If no valid workspace provided, find the user's personal workspace
    if (!resolvedWorkspaceId) {
      resolvedWorkspaceId = await resolvePersonalWorkspace(user.id);
    }

    let verifiedSourceTemplateId: string | null = null;
    if (sourceTemplateId) {
      if (!resolvedWorkspaceId || typeof sourceTemplateId !== 'string') {
        return NextResponse.json(
          { error: 'La plantilla de origen no pertenece al espacio de trabajo activo.' },
          { status: 403 }
        );
      }
      const sourceTemplate = await supabaseAdmin
        .from('plantillas')
        .select('id')
        .eq('id', sourceTemplateId)
        .eq('workspace_id', resolvedWorkspaceId)
        .maybeSingle();
      if (sourceTemplate.error) throw sourceTemplate.error;
      if (!sourceTemplate.data) {
        return NextResponse.json(
          { error: 'La plantilla de origen no pertenece al espacio de trabajo activo.' },
          { status: 403 }
        );
      }
      verifiedSourceTemplateId = sourceTemplate.data.id;
    }

    let resolvedInternalSource: ResolvedInternalSource | null = null;
    if (docuboxSource) {
      if (!resolvedWorkspaceId || docuboxSource.workspaceId !== resolvedWorkspaceId) {
        return NextResponse.json(
          { error: 'El documento de origen no pertenece al espacio de trabajo activo.' },
          { status: 403 }
        );
      }
      resolvedInternalSource = await resolveInternalDocumentSource(supabaseAdmin, user, {
        workspaceId: resolvedWorkspaceId,
        documentId: docuboxSource.documentId,
        versionId: docuboxSource.versionId || null,
        variant: docuboxSource.variant,
      });
      if (
        docuboxSource.expectedSha256 &&
        resolvedInternalSource.sha256 !== String(docuboxSource.expectedSha256).toLowerCase()
      ) {
        return NextResponse.json(
          { error: 'La version de origen cambio desde que fue seleccionada. Vuelve a elegirla.' },
          { status: 409 }
        );
      }
    }

    const effectiveFileName = resolvedInternalSource?.fileName || fileName;
    let effectiveFileSize = resolvedInternalSource?.fileSize ?? fileSize;
    const effectiveFileType =
      resolvedInternalSource?.fileType || fileType || 'application/octet-stream';
    let effectiveFileHash = resolvedInternalSource?.sha256 || String(fileHashSha256).toLowerCase();
    let uploadedFileBuffer: ArrayBuffer | null = null;

    if (!resolvedInternalSource) {
      if (!file) {
        return NextResponse.json(
          { error: 'El archivo a enviar no está disponible.' },
          { status: 400 }
        );
      }

      // The server is the source of truth: the hash must describe the exact
      // bytes persisted in Storage, including any client-side PDF sanitization.
      uploadedFileBuffer = await file.arrayBuffer();
      effectiveFileSize = uploadedFileBuffer.byteLength;
      effectiveFileHash = createHash('sha256')
        .update(Buffer.from(uploadedFileBuffer))
        .digest('hex');
    }

    const governance = resolvedWorkspaceId
      ? await resolveOrganizationGovernance(resolvedWorkspaceId)
      : null;
    validateSignaturePolicy(participantes || [], governance?.signaturePolicy || null);

    // Upsert document record using service role (bypasses RLS)
    // ── Determine initial visible participants based on participation order ──
    const TERMINAL_SUB_ESTADOS_ENVIAR = [
      'firmo',
      'firmado',
      'aprobo',
      'aprobado',
      'rechazo',
      'rechazado',
      'cancelo',
      'cancelado',
      'atestiguo',
      'testigo_completado',
      'superseded',
    ];
    function isTerminalEnviar(sub: string): boolean {
      return TERMINAL_SUB_ESTADOS_ENVIAR.includes((sub ?? '').toLowerCase());
    }

    function getInitialVisibleParticipants(parts: any[], order: string, grupos: any[]): any[] {
      const nonOwner = parts.filter((p: any) => !p.isCurrentUser);
      if (!order || order === 'paralelo') {
        return nonOwner;
      }
      if (order === 'secuencial') {
        const first = nonOwner[0];
        return first ? [first] : [];
      }
      if (order === 'mixto' && grupos && grupos.length > 0) {
        const firstGrupo = grupos[0];
        const grupoTipo = firstGrupo?.tipo ?? 'paralelo';
        const grupoIds: string[] = firstGrupo?.participantIds ?? [];
        const grupoParticipants = parts.filter(
          (p: any) => grupoIds.includes(p.id) && !p.isCurrentUser
        );
        if (grupoTipo === 'paralelo') return grupoParticipants;
        if (grupoTipo === 'secuencial') {
          const ordered = grupoIds
            .map((id: string) => parts.find((p: any) => p.id === id))
            .filter(Boolean);
          const first = ordered.find((p: any) => !p.isCurrentUser);
          return first ? [first] : [];
        }
        return grupoParticipants;
      }
      return nonOwner;
    }

    const participantesConPortal = (participantes || []).map((participant: any) => {
      const portalToken = participant.portal_token || randomUUID();
      return {
        ...participant,
        portal_token: portalToken,
        portal_token_hash: createHash('sha256').update(portalToken).digest('hex'),
        portal_token_expires_at:
          participant.portal_token_expires_at ||
          new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      };
    });

    const effectiveOrder: string = participationOrder || 'paralelo';
    const effectiveGrupos: any[] = gruposFirma || [];
    const initialVisibleIds = new Set(
      getInitialVisibleParticipants(participantesConPortal, effectiveOrder, effectiveGrupos).map(
        (p: any) => p.id
      )
    );

    // Visibility controls workflow access. Notification delivery is confirmed later.
    const participantesConVisibilidad = participantesConPortal.map((p: any) => ({
      ...p,
      visible: p.isCurrentUser ? true : initialVisibleIds.has(p.id),
      notificado: p.isCurrentUser ? true : false,
    }));

    const resolvedOtherDocumentType =
      tipoDocumentoId === '__otros__'
        ? otroTipoDocumento || null
        : tipoDocumentoId
          ? null
          : 'No especificado';

    const participantsForPersistence = scheduledDelivery
      ? participantesConVisibilidad.map((participant: Record<string, unknown>) => ({
          ...participant,
          visible: participant.isCurrentUser === true,
        }))
      : participantesConVisibilidad;
    const boundSource = await supabaseAdmin.from('documentos').select('id').eq('documento_id',documentoId).eq('workspace_id',resolvedWorkspaceId).maybeSingle();
    if (boundSource.error) throw boundSource.error;
    if (boundSource.data) await assertCaseDocumentSigningReady(boundSource.data.id,{hash:effectiveFileHash,participants:participantsForPersistence});
    const documentRecord: Record<string, unknown> = {
      documento_id: documentoId,
      owner_id: user.id,
      workspace_id: resolvedWorkspaceId,
      file_name: effectiveFileName,
      file_size: effectiveFileSize,
      file_type: effectiveFileType,
      file_hash_sha256: effectiveFileHash,
      nombre: nombre || effectiveFileName.replace(/\.[^/.]+$/, ''),
      descripcion: descripcion || null,
      numero_oficio: numeroOficio || null,
      grupo_tipo_documento_id: grupotipoId || null,
      tipo_documento_id: tipoDocumentoId || null,
      otro_tipo_documento: resolvedOtherDocumentType,
      ruta_guardado: ruta || 'raiz',
      etiquetas_ids: etiquetasIds || [],
      estado: scheduledDelivery ? 'programado' : 'en_proceso',
      tiene_vencimiento: vencimientoEnabled === true,
      tiene_codigo_acceso: codigoAccesoEnabled === true,
      fecha_vencimiento: expirationAt,
      fecha_vencimiento_timezone:
        expirationAt && typeof fechaVencimientoTimezone === 'string'
          ? fechaVencimientoTimezone
          : null,
      recordatorio_frecuencia: recordatorioFrecuencia || null,
      proteccion_firmado: proteccionAdicionalEnabled === true,
      impedir_impresion: impedirImpresion === true,
      evitar_copia_texto: evitarCopiaTexto === true,
      impedir_modificacion: impedirModificacion === true,
      impedir_extraccion: impedirExtraccion === true,
      evitar_montaje: evitarMontaje === true,
      participantes: participantsForPersistence,
      participant_mode: ['solo_yo', 'yo_y_otros', 'solo_otros'].includes(participantMode)
        ? participantMode
        : null,
      campos_solicitados: camposSolicitados || [],
      participation_order: effectiveOrder,
      grupos_firma: effectiveGrupos.length > 0 ? effectiveGrupos : null,
      priority: urgente === true ? 'urgent' : 'normal',
      es_urgente: urgente === true,
      es_publico: publico ?? false,
      sello_digital: selloDigital ?? false,
      sello_ubicacion: selloUbicacion === 'libre' ? 'libre' : 'calce',
      estampa_autenticacion: estampaAutenticacion ?? false,
      blockchain_evidence_enabled: true,
      metadatos_adicionales: metadatosAdicionales ?? false,
      source_template_id: verifiedSourceTemplateId,
    };
    if (hasAdditionalMetadata) {
      documentRecord.additional_metadata = normalizedAdditionalMetadata;
    }
    if (governance) {
      documentRecord.organization_workflow_id = governance.workflow?.id || null;
      documentRecord.organization_signature_policy_id = governance.signaturePolicy?.id || null;
      documentRecord.organization_governance_snapshot = governance.snapshot;
      documentRecord.organization_governance_applied_at = governance.snapshot.applied_at;
    }

    const encryptionPolicy = documentEncryptionPolicy();
    if (encryptionPolicy.enabled && !resolvedWorkspaceId) {
      return NextResponse.json(
        { error: 'El cifrado documental requiere un espacio de trabajo valido.' },
        { status: 503 }
      );
    }
    const encryptionService = encryptionPolicy.enabled ? createDocumentEncryptionService() : null;

    let upsertResult = await supabaseAdmin
      .from('documentos')
      .upsert(documentRecord, { onConflict: 'documento_id' });
    if (isTemplateOriginColumnMissing(upsertResult.error)) {
      delete documentRecord.source_template_id;
      upsertResult = await supabaseAdmin
        .from('documentos')
        .upsert(documentRecord, { onConflict: 'documento_id' });
    }
    const upsertError = upsertResult.error;

    if (upsertError) {
      console.error('[DOCUBOX][enviar] Error en upsert documentos:', upsertError.message);
      return NextResponse.json({ error: upsertError.message }, { status: 500 });
    }

    // Retrieve the DB UUID for the document
    const { data: docRow, error: selectError } = await supabaseAdmin
      .from('documentos')
      .select('id')
      .eq('documento_id', documentoId)
      .single();

    if (selectError || !docRow) {
      console.error('[DOCUBOX][enviar] Error al obtener id del documento:', selectError?.message);
      return NextResponse.json(
        { error: 'No se pudo obtener el id del documento' },
        { status: 500 }
      );
    }

    const dbDocumentId = docRow.id;

    if (effectiveOrder === 'mixto' && effectiveGrupos.length > 0 && resolvedWorkspaceId) {
      await snapshotDocumentSigningGroups(supabaseAdmin, dbDocumentId);
    }

    if (codigoAccesoEnabled === true && typeof codigoAcceso === 'string' && codigoAcceso) {
      const fingerprint = requestFingerprint(req);
      const protection = await supabaseAdmin.rpc('configure_document_view_access', {
        p_document_id: dbDocumentId,
        p_tenant_id: resolvedWorkspaceId || user.id,
        p_document_owner_id: user.id,
        p_actor_id: user.id,
        p_actor_email: user.email || null,
        p_code: codigoAcceso,
        p_request_id: fingerprint.requestId,
        p_ip_address: fingerprint.ip === 'unknown' ? null : fingerprint.ip,
        p_user_agent: fingerprint.userAgent,
      });
      if (protection.error) {
        return NextResponse.json(
          { error: 'No se pudo configurar el código de acceso.' },
          { status: 500 }
        );
      }
    }

    if (requestedLegalHold && !legalHoldAlreadyActive) {
      await activateLegalHold({
        service: supabaseAdmin,
        documentId: dbDocumentId,
        actor: user,
        request: req,
        hold: {
          reasonCode: validLegalHoldReason!,
          caseReference: legalHoldCaseReference,
          notes: legalHoldNotes,
          reviewAt: legalHoldReviewAt || null,
        },
      });
    }

    const documentMetadataSnapshot = normalizedAdditionalMetadata
      .filter((metadata) => metadata.scope === 'document')
      .map(({ name, dataType, value }) => ({ name, dataType, value }));
    const hasDocumentScopedAdditionalMetadata = documentMetadataSnapshot.length > 0;
    const documentMetadataSnapshotHash = hasDocumentScopedAdditionalMetadata
      ? createHash('sha256').update(JSON.stringify(documentMetadataSnapshot)).digest('hex')
      : null;
    const requestId = req.headers.get('x-request-id') || randomUUID();
    let targetVersionId: string | null = null;
    let encryptedVersionCreated = false;

    if (encryptionPolicy.enabled) {
      const requestedVersionId = randomUUID();
      const plannedStoragePath = `tenants/${resolvedWorkspaceId}/documents/${dbDocumentId}/versions/${requestedVersionId}/payload.enc`;
      const versionResult = await initializeCollaborationDocumentVersion({
        service: supabaseAdmin,
        workspaceId: resolvedWorkspaceId!,
        documentId: dbDocumentId,
        actorUserId: user.id,
        sha256: effectiveFileHash,
        fileUrl: `/api/documentos/${dbDocumentId}/viewer-file`,
        storagePath: plannedStoragePath,
        mimeType: effectiveFileType,
        byteSize: effectiveFileSize || null,
        displayName: nombre || effectiveFileName,
        sourceVersionId: resolvedInternalSource?.versionId || null,
        requireCollaborationEntitlement: false,
        additionalDocumentMetadataSnapshot: documentMetadataSnapshot,
        additionalDocumentMetadataSnapshotHash: documentMetadataSnapshotHash,
        requestedVersionId,
      });
      if (!versionResult.versionId) {
        return NextResponse.json(
          { error: 'No se pudo reservar la version cifrada del documento.' },
          { status: 500 }
        );
      }
      targetVersionId = versionResult.versionId;
      encryptedVersionCreated = versionResult.created;
    }

    // Upload file to storage using service role (bypasses storage RLS)
    let uploadedStoragePath: string | null = null;
    let uploadedFileUrl: string | null = null;
    if (encryptionService && targetVersionId) {
      const storagePath = `tenants/${resolvedWorkspaceId}/documents/${dbDocumentId}/versions/${targetVersionId}/payload.enc`;
      let plaintext: Buffer;
      if (resolvedInternalSource) {
        const source = await readDocumentStorageObject({
          service: supabaseAdmin,
          storageBucket: 'documents',
          storagePath: resolvedInternalSource.storagePath,
          expectedPlaintextSha256: resolvedInternalSource.sha256,
          userId: user.id,
          requestId,
        });
        plaintext = source.plaintext;
      } else {
        plaintext = Buffer.from(uploadedFileBuffer || (await file!.arrayBuffer()));
      }
      try {
        const encrypted = await encryptAndUploadDocumentObject({
          service: supabaseAdmin,
          encryptionService,
          plaintext,
          tenantId: resolvedWorkspaceId!,
          documentId: dbDocumentId,
          documentVersionId: targetVersionId,
          artifactKind: 'document',
          storageBucket: 'documents',
          storagePath,
          originalFileName: effectiveFileName,
          originalMimeType: effectiveFileType,
          userId: user.id,
          requestId,
        });
        if (encrypted.metadata.plaintext_sha256 !== effectiveFileHash) {
          throw new Error('DOCUMENT_PLAINTEXT_HASH_MISMATCH');
        }
      } catch (error) {
        if (encryptedVersionCreated) {
          await supabaseAdmin.storage.from('documents').remove([storagePath]);
          await supabaseAdmin
            .from('document_encryption_metadata')
            .delete()
            .eq('document_version_id', targetVersionId);
          await supabaseAdmin.from('document_versions').delete().eq('id', targetVersionId);
        }
        throw error;
      } finally {
        plaintext.fill(0);
      }
      uploadedStoragePath = storagePath;
      uploadedFileUrl = `/api/documentos/${dbDocumentId}/viewer-file`;
      const documentFileUpdate = await supabaseAdmin
        .from('documentos')
        .update({ file_url: uploadedFileUrl, storage_path: storagePath })
        .eq('id', dbDocumentId);
      if (documentFileUpdate.error) throw documentFileUpdate.error;
    } else if (resolvedInternalSource) {
      uploadedStoragePath = resolvedInternalSource.storagePath;
      uploadedFileUrl = `/api/documentos/${dbDocumentId}/viewer-file`;
      const reusedFileUpdate = await supabaseAdmin
        .from('documentos')
        .update({ file_url: uploadedFileUrl, storage_path: resolvedInternalSource.storagePath })
        .eq('id', dbDocumentId);
      if (reusedFileUpdate.error) throw reusedFileUpdate.error;
    } else if (file) {
      const safeFileName = effectiveFileName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9.\-_]/g, '_');

      const wsId = resolvedWorkspaceId || user.id;
      const storagePath = `${wsId}/${dbDocumentId}/${safeFileName}`;
      uploadedStoragePath = storagePath;

      const fileBuffer = uploadedFileBuffer || (await file.arrayBuffer());

      const { error: uploadError } = await supabaseAdmin.storage
        .from('documents')
        .upload(storagePath, fileBuffer, {
          upsert: true,
          contentType: file.type || effectiveFileType,
        });

      if (uploadError) {
        console.error('[DOCUBOX][enviar] Error al subir archivo:', uploadError.message);
        return NextResponse.json(
          { error: uploadError.message || 'Error al subir el archivo' },
          { status: 500 }
        );
      }

      uploadedFileUrl = `/api/documentos/${dbDocumentId}/viewer-file`;

      const documentFileUpdate = await supabaseAdmin
        .from('documentos')
        .update({ file_url: uploadedFileUrl, storage_path: storagePath })
        .eq('id', dbDocumentId);
      if (documentFileUpdate.error?.message?.includes('storage_path')) {
        await supabaseAdmin
          .from('documentos')
          .update({ file_url: uploadedFileUrl })
          .eq('id', dbDocumentId);
      } else if (documentFileUpdate.error) {
        throw documentFileUpdate.error;
      }
    }

    if (resolvedWorkspaceId && !targetVersionId) {
      try {
        const versionResult = await initializeCollaborationDocumentVersion({
          service: supabaseAdmin,
          workspaceId: resolvedWorkspaceId,
          documentId: dbDocumentId,
          actorUserId: user.id,
          sha256: effectiveFileHash,
          fileUrl: uploadedFileUrl,
          storagePath: uploadedStoragePath,
          mimeType: effectiveFileType,
          byteSize: effectiveFileSize || null,
          displayName: nombre || effectiveFileName,
          sourceVersionId: resolvedInternalSource?.versionId || null,
          // Document-scoped metadata must be attached to a concrete immutable
          // version even when the optional Colabora entitlement is not active.
          requireCollaborationEntitlement: !hasDocumentScopedAdditionalMetadata,
          additionalDocumentMetadataSnapshot: documentMetadataSnapshot,
          additionalDocumentMetadataSnapshotHash: documentMetadataSnapshotHash,
        });
        targetVersionId = versionResult.versionId;
      } catch (collaborationError) {
        // Colabora is additive: a pending migration must not interrupt the signature flow.
        console.error('[DOCUBOX][enviar] No se pudo inicializar Colabora:', collaborationError);
      }
    }

    if (normalizedAdditionalMetadata.length > 0 && resolvedWorkspaceId) {
      const signingStartedAt = new Date().toISOString();
      const metadataRows = normalizedAdditionalMetadata.map((metadata) => {
        const valueJson = metadata.value;
        const valueDisplay =
          metadata.value === true ? 'Sí' : metadata.value === false ? 'No' : metadata.value;
        const snapshotPayload =
          metadata.scope === 'document'
            ? JSON.stringify({
                name: metadata.name,
                data_type: metadata.dataType,
                value: valueJson,
                version: targetVersionId || 1,
              })
            : null;
        return {
          document_id: dbDocumentId,
          workspace_id: resolvedWorkspaceId,
          document_version_id: targetVersionId,
          document_version_number: 1,
          metadata_scope: metadata.scope,
          data_type: metadata.dataType,
          name: metadata.name,
          value_json: valueJson,
          value_display: valueDisplay,
          snapshot_value: metadata.scope === 'document' ? valueJson : null,
          snapshot_hash: snapshotPayload
            ? createHash('sha256').update(snapshotPayload).digest('hex')
            : null,
          locked_at: metadata.scope === 'document' ? signingStartedAt : null,
          client_reference: metadata.id,
          created_by: user.id,
          updated_by: user.id,
        };
      });

      const metadataInsert = await supabaseAdmin
        .from('document_additional_metadata')
        .upsert(metadataRows, {
          onConflict: 'document_id,client_reference',
          ignoreDuplicates: true,
        });
      if (metadataInsert.error) {
        console.error(
          '[DOCUBOX][enviar] Error al registrar metadatos adicionales:',
          metadataInsert.error.message
        );
        return NextResponse.json(
          { error: 'No se pudieron registrar los metadatos adicionales.' },
          { status: 500 }
        );
      }

      await supabaseAdmin.from('document_activity_log').insert({
        documento_id: dbDocumentId,
        actor_id: user.id,
        actor_nombre: user.user_metadata?.full_name || null,
        actor_email: user.email || null,
        action: 'DOCUMENT_ADDITIONAL_METADATA_SNAPSHOTTED',
        category: 'metadatos',
        details: {
          document_metadata_count: metadataRows.filter((item) => item.metadata_scope === 'document')
            .length,
          management_metadata_count: metadataRows.filter(
            (item) => item.metadata_scope === 'management'
          ).length,
          document_version_id: targetVersionId,
          locked_at: signingStartedAt,
        },
      });
    }

    const normalizedSupplementalResources = Array.isArray(supplementalResources)
      ? supplementalResources
      : [];
    const participantRequirementCount = (participantesConVisibilidad || []).reduce(
      (total: number, participant: Record<string, unknown>) =>
        total + (Array.isArray(participant.requirements) ? participant.requirements.length : 0),
      0
    );
    const hasPackageConfiguration =
      normalizedSupplementalResources.length > 0 || participantRequirementCount > 0;

    if (hasPackageConfiguration) {
      if (!resolvedWorkspaceId) {
        return NextResponse.json(
          { error: 'El paquete documental requiere un espacio de trabajo válido.' },
          { status: 409 }
        );
      }
      const [packagesEnabled, requirementsEnabled, visibilityEnabled] = await Promise.all([
        isPhaseBFeatureEnabled(supabaseAdmin, PHASE_B_FEATURE_KEYS.packages),
        isPhaseBFeatureEnabled(supabaseAdmin, PHASE_B_FEATURE_KEYS.requirements),
        isPhaseBFeatureEnabled(supabaseAdmin, PHASE_B_FEATURE_KEYS.visibility),
      ]);
      if (!packagesEnabled || (participantRequirementCount > 0 && !requirementsEnabled)) {
        return NextResponse.json(
          { error: 'La configuración del paquete todavía no está habilitada.' },
          { status: 409 }
        );
      }
      if (normalizedSupplementalResources.length > 20) {
        return NextResponse.json(
          { error: 'Puedes agregar hasta 20 documentos complementarios.' },
          { status: 400 }
        );
      }

      const packageRow = await ensureDocumentPackage({
        service: supabaseAdmin,
        documentId: dbDocumentId,
        workspaceId: resolvedWorkspaceId,
        actorUserId: user.id,
      });
      const participantReferencesResult = await supabaseAdmin
        .from('document_participant_references')
        .select('id,participant_json_id,ordinal')
        .eq('document_id', dbDocumentId)
        .eq('active', true);
      if (participantReferencesResult.error) throw participantReferencesResult.error;
      const participantReferences = participantReferencesResult.data || [];
      const insertedResourceIds: string[] = [];

      try {
        for (const rawResource of normalizedSupplementalResources) {
          if (!rawResource || typeof rawResource !== 'object') {
            throw new Error('PACKAGE_RESOURCE_INVALID');
          }
          const resource = rawResource as Record<string, unknown>;
          const resourceId = String(resource.id || '');
          const title = String(resource.title || '').trim();
          if (
            !/^[0-9a-f-]{36}$/i.test(resourceId) ||
            !title ||
            title.length > 180 ||
            !isSupplementalResourceType(resource.type)
          ) {
            throw new Error('PACKAGE_RESOURCE_INVALID');
          }
          const supplementalFile = formData.get(`supplemental:${resourceId}`);
          if (!(supplementalFile instanceof File)) throw new Error('PACKAGE_RESOURCE_FILE_MISSING');
          const validated = await validatePackageFile(
            supplementalFile,
            DEFAULT_REQUIREMENT_MIME_TYPES
          );
          const storagePath = encryptionPolicy.enabled
            ? `tenants/${resolvedWorkspaceId}/documents/${dbDocumentId}/package/${resourceId}/payload.enc`
            : `tenants/${resolvedWorkspaceId}/documents/${dbDocumentId}/package/${resourceId}/${validated.safeName}`;
          if (encryptionPolicy.enabled) {
            if (!targetVersionId) throw new Error('PACKAGE_DOCUMENT_VERSION_REQUIRED');
            await encryptAndUploadDocumentObject({
              service: supabaseAdmin,
              plaintext: validated.bytes,
              tenantId: resolvedWorkspaceId,
              documentId: dbDocumentId,
              documentVersionId: targetVersionId,
              artifactKind: 'attachment',
              storageBucket: 'documents',
              storagePath,
              originalFileName: supplementalFile.name,
              originalMimeType: validated.detectedMime,
              userId: user.id,
              requestId,
            });
          } else {
            const upload = await supabaseAdmin.storage
              .from('documents')
              .upload(storagePath, validated.bytes, {
                contentType: validated.detectedMime,
                cacheControl: '0',
                upsert: false,
              });
            if (upload.error) throw upload.error;
          }
          validated.bytes.fill(0);
          const inserted = await supabaseAdmin.from('document_package_resources').insert({
            id: resourceId,
            package_id: packageRow.id,
            workspace_id: resolvedWorkspaceId,
            document_id: dbDocumentId,
            document_version_id: targetVersionId,
            resource_kind: 'supplemental',
            interaction_mode: resource.type,
            title,
            description: String(resource.description || '').trim() || null,
            storage_bucket: 'documents',
            storage_path: storagePath,
            original_name: supplementalFile.name,
            mime_type: validated.detectedMime,
            byte_size: supplementalFile.size,
            sha256: validated.sha256,
            malware_scan_status: 'pending',
            created_by: user.id,
          });
          if (inserted.error) throw inserted.error;
          insertedResourceIds.push(resourceId);

          if (visibilityEnabled) {
            const visibilityByReference = (participantesConVisibilidad || [])
              .map((participant: Record<string, unknown>, index: number) => {
                const visibleIds = Array.isArray(participant.visible_resource_ids)
                  ? participant.visible_resource_ids
                  : normalizedSupplementalResources.map((item: Record<string, unknown>) => item.id);
                const referenceId = participantReferences.find(
                  (reference) =>
                    reference.participant_json_id === participant.id || reference.ordinal === index
                )?.id;
                return referenceId
                  ? {
                      participantReferenceId: referenceId,
                      visible: visibleIds.includes(resourceId),
                    }
                  : null;
              })
              .filter((value: unknown) => value !== null) as Array<{
              participantReferenceId: string;
              visible: boolean;
            }>;
            if (visibilityByReference.some((item: { visible: boolean }) => !item.visible)) {
              const visibilityInsert = await supabaseAdmin
                .from('document_resource_visibility')
                .insert(
                  visibilityByReference.map(
                    ({
                      participantReferenceId,
                      visible,
                    }: {
                      participantReferenceId: string;
                      visible: boolean;
                    }) => ({
                      workspace_id: resolvedWorkspaceId,
                      document_id: dbDocumentId,
                      resource_id: resourceId,
                      participant_reference_id: participantReferenceId,
                      visibility_mode: visible ? 'allow' : 'deny',
                      created_by: user.id,
                    })
                  )
                );
              if (visibilityInsert.error) throw visibilityInsert.error;
            }
          }
          await appendPackageEvent({
            service: supabaseAdmin,
            workspaceId: resolvedWorkspaceId,
            documentId: dbDocumentId,
            actorUserId: user.id,
            eventType: 'package.resource.created',
            eventKey: `package-resource:${resourceId}:created`,
            payload: { resource_id: resourceId, interaction_mode: resource.type },
          });
        }

        for (let index = 0; index < participantesConVisibilidad.length; index += 1) {
          const participant = participantesConVisibilidad[index] as Record<string, unknown>;
          const reference = participantReferences.find(
            (candidate) =>
              candidate.participant_json_id === participant.id || candidate.ordinal === index
          );
          const requirements = Array.isArray(participant.requirements)
            ? participant.requirements
            : [];
          if (!reference && requirements.length > 0)
            throw new Error('PACKAGE_PARTICIPANT_REFERENCE_MISSING');
          for (const rawRequirement of requirements) {
            const requirement = rawRequirement as Record<string, unknown>;
            const requirementId = String(requirement.id || '');
            const requirementName = String(requirement.name || '').trim();
            const allowedMimeTypes = Array.isArray(requirement.allowedMimeTypes)
              ? requirement.allowedMimeTypes.filter(
                  (mime): mime is string =>
                    typeof mime === 'string' &&
                    DEFAULT_REQUIREMENT_MIME_TYPES.includes(mime as never)
                )
              : [...DEFAULT_REQUIREMENT_MIME_TYPES];
            if (
              !/^[0-9a-f-]{36}$/i.test(requirementId) ||
              !requirementName ||
              allowedMimeTypes.length === 0
            ) {
              throw new Error('PARTICIPANT_REQUIREMENT_INVALID');
            }
            const requirementInsert = await supabaseAdmin
              .from('participant_document_requirements')
              .insert({
                id: requirementId,
                package_id: packageRow.id,
                workspace_id: resolvedWorkspaceId,
                document_id: dbDocumentId,
                document_version_id: targetVersionId,
                participant_reference_id: reference!.id,
                requirement_type: 'document',
                name: requirementName,
                description: String(requirement.description || '').trim() || null,
                required: requirement.required !== false,
                allowed_mime_types: allowedMimeTypes,
                max_size_bytes: Math.min(Number(requirement.maxSizeBytes) || 26214400, 26214400),
                created_by: user.id,
              });
            if (requirementInsert.error) throw requirementInsert.error;
            await appendPackageEvent({
              service: supabaseAdmin,
              workspaceId: resolvedWorkspaceId,
              documentId: dbDocumentId,
              participantReferenceId: reference!.id,
              actorUserId: user.id,
              eventType: 'participant.requirement.created',
              eventKey: `participant-requirement:${requirementId}:created`,
              payload: { requirement_id: requirementId, required: requirement.required !== false },
            });
          }
        }
      } catch (packageError) {
        if (insertedResourceIds.length > 0) {
          const insertedRows = await supabaseAdmin
            .from('document_package_resources')
            .select('storage_path')
            .in('id', insertedResourceIds);
          if (insertedRows.data?.length) {
            await supabaseAdmin.storage
              .from('documents')
              .remove(insertedRows.data.map((item) => item.storage_path));
          }
        }
        await supabaseAdmin
          .from('documentos')
          .update({ estado: 'borrador' })
          .eq('id', dbDocumentId);
        throw packageError;
      }
    }

    if (resolvedInternalSource && resolvedWorkspaceId) {
      const relation = await supabaseAdmin.from('document_relations').insert({
        workspace_id: resolvedWorkspaceId,
        source_document_id: resolvedInternalSource.documentId,
        source_version_id: resolvedInternalSource.versionId,
        target_document_id: dbDocumentId,
        target_version_id: targetVersionId,
        relation_type: 'derived_from',
        source_sha256: resolvedInternalSource.sha256,
        target_initial_sha256: effectiveFileHash,
        created_by: user.id,
        metadata: {
          schema_version: 1,
          source_variant: resolvedInternalSource.variant,
          source_version_number: resolvedInternalSource.versionNumber,
          source_version_status: resolvedInternalSource.versionStatus,
          storage_reused: true,
        },
      });
      if (relation.error) {
        await supabaseAdmin
          .from('documentos')
          .update({ estado: 'borrador' })
          .eq('id', dbDocumentId);
        throw new Error(
          `No se pudo registrar la procedencia del documento: ${relation.error.message}`
        );
      }

      const activity = await supabaseAdmin.from('document_activity_log').insert({
        documento_id: dbDocumentId,
        actor_id: user.id,
        actor_nombre: user.user_metadata?.full_name || null,
        actor_email: user.email || null,
        action: 'DOCUMENT_INTERNAL_IMPORT',
        category: 'versionado',
        details: {
          source_document_id: resolvedInternalSource.documentId,
          source_documento_id: resolvedInternalSource.documentoId,
          source_version_id: resolvedInternalSource.versionId,
          source_variant: resolvedInternalSource.variant,
          source_version_number: resolvedInternalSource.versionNumber,
          source_sha256: resolvedInternalSource.sha256,
          target_initial_sha256: effectiveFileHash,
          relation_type: 'derived_from',
        },
      });
      if (activity.error) {
        await supabaseAdmin
          .from('documentos')
          .update({ estado: 'borrador' })
          .eq('id', dbDocumentId);
        throw new Error(
          `No se pudo registrar la auditoria de la importacion: ${activity.error.message}`
        );
      }
    }

    if (governance?.workflow?.id) {
      const userClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${token}` } },
        }
      );
      const workflow = await userClient.rpc('start_organization_workflow_instance', {
        ws_id: resolvedWorkspaceId,
        target_workflow_id: governance.workflow.id,
        requested_subject_type: 'document',
        requested_subject_id: dbDocumentId,
        requested_context: {
          documento_id: documentoId,
          governance_schema_version: 1,
        },
        requested_idempotency_key: dbDocumentId,
      });
      if (workflow.error) {
        await supabaseAdmin
          .from('documentos')
          .update({ estado: 'borrador' })
          .eq('id', dbDocumentId);
        return NextResponse.json(
          { error: 'No se pudo iniciar el flujo organizacional. Revisa su configuración.' },
          { status: 409 }
        );
      }
      await supabaseAdmin
        .from('documentos')
        .update({ organization_workflow_instance_id: workflow.data })
        .eq('id', dbDocumentId);
    }

    if (scheduledDelivery) {
      const schedule = await supabaseAdmin
        .from('document_send_schedules')
        .upsert(
          {
            workspace_id: resolvedWorkspaceId,
            document_id: dbDocumentId,
            created_by: user.id,
            scheduled_at: scheduledDelivery.scheduledAt,
            timezone: scheduledDelivery.timezone,
            status: 'scheduled',
            idempotency_key: `document-send:${dbDocumentId}`,
            payload: { initial_visible_ids: [...initialVisibleIds], schema_version: 1 },
          },
          { onConflict: 'document_id' }
        )
        .select('id,scheduled_at,timezone')
        .single();
      if (schedule.error) throw schedule.error;
      await appendDocumentOperationalEvent(supabaseAdmin, {
        documentId: dbDocumentId,
        workspaceId: resolvedWorkspaceId,
        actorUserId: user.id,
        eventType: 'document.send_scheduled',
        eventKey: `send-scheduled:${schedule.data.id}`,
        payload: {
          schedule_id: schedule.data.id,
          scheduled_at: schedule.data.scheduled_at,
          timezone: schedule.data.timezone,
        },
      });
      await supabaseAdmin.from('audit_trail').insert({
        documento_id: dbDocumentId,
        actor_id: user.id,
        action: 'envio_programado',
        category: 'orquestacion',
        details: {
          schedule_id: schedule.data.id,
          scheduled_at: schedule.data.scheduled_at,
          timezone: schedule.data.timezone,
        },
      });
      return NextResponse.json(
        {
          success: true,
          dbDocumentId,
          scheduled: true,
          schedule: schedule.data,
          invitations: { attempted: 0, sent: 0, failed: 0 },
        },
        { status: 200 }
      );
    }

    // ── Send the initial invitation to every participant who selected email ──
    let invitationSummary = { attempted: 0, sent: 0, failed: 0 };

    try {
      type EmailInvitationParticipant = {
        email?: string;
        name?: string;
        isCurrentUser?: boolean;
        tipoNotificacion?: string[];
        delivery_mode?: string;
        portal_token?: string;
        [key: string]: unknown;
      };

      const emailParticipants: EmailInvitationParticipant[] = (
        participantesConVisibilidad || []
      ).filter((p: EmailInvitationParticipant) => {
        if (!p.visible || !p.email) return false;
        if (p.delivery_mode === 'in_person') return false;
        if (!p.email.includes('@')) return false;
        return isEmailNotificationEnabled(p.tipoNotificacion);
      });
      const allEmailParticipants = Array.from(
        new Map<string, EmailInvitationParticipant>(
          emailParticipants.map((participant) => [
            participant.email!.trim().toLowerCase(),
            participant,
          ])
        ).values()
      );

      const { data: senderProfile } = await supabaseAdmin
        .from('user_profiles')
        .select('full_name')
        .eq('id', user.id)
        .maybeSingle();
      const senderName = senderProfile?.full_name || user.email || 'Un usuario';

      // ── In-app notification: notify each participant who has a user_id ────
      for (const p of participantesConVisibilidad || []) {
        if (p.isCurrentUser) continue;
        // Only notify visible participants (first batch)
        if (!p.visible) continue;
        const participantUserId = (p as any).user_id;
        if (participantUserId) {
          createNotificationServer({
            userId: participantUserId,
            type: 'document',
            eventType: 'signature.requested',
            category: 'SIGNATURE',
            severity: 'warning',
            workspaceId: resolvedWorkspaceId,
            actorUserId: user.id,
            entityType: 'document',
            entityId: dbDocumentId,
            actionUrl: getParticipantPortalUrl((p as any).portal_token || dbDocumentId),
            actionLabel: 'Revisar y firmar',
            deduplicationKey: `signature.requested:${dbDocumentId}:${(p as any).id || participantUserId}`,
            title:
              urgente === true
                ? 'Documento urgente: se requiere tu participación'
                : 'Has sido invitado a participar en un documento',
            description:
              urgente === true
                ? `${senderName} te ha invitado a participar con prioridad en "${nombre || fileName}".`
                : `${senderName} te ha invitado a participar en "${nombre || fileName}".`,
            priority: 'alta',
            metadata: {
              documentoId: dbDocumentId,
              documentName: nombre || fileName,
              senderName,
              role: (p as any).acto || 'Participante',
              priority: urgente === true ? 'urgent' : 'normal',
            },
          }).catch(() => {});
        }
      }

      // Parallel workflows notify everyone. Sequential and mixed workflows only
      // notify the participants enabled in the first turn.
      if (allEmailParticipants.length > 0) {
        console.log(
          `[DOCUBOX][enviar] Sending invitation emails to ${allEmailParticipants.length} participants`
        );

        // Build a stable portal URL per participant. The document UUID remains
        // a compatibility fallback for records created before portal tokens.
        const participantsWithPortalUrl = allEmailParticipants.map((p: any) => {
          const portalToken = p.portal_token || dbDocumentId;
          return {
            ...p,
            documentUrl: getParticipantPortalUrl(portalToken),
          };
        });

        const delivery = await sendParticipantInvitationEmails({
          participants: participantsWithPortalUrl,
          documentId: dbDocumentId,
          documentName: nombre || fileName,
          documentDescription: descripcion || undefined,
          senderName,
          documentUrl: getParticipantPortalUrl(dbDocumentId),
        });

        invitationSummary = {
          attempted: delivery.attempted,
          sent: delivery.sent.length,
          failed: delivery.failed.length,
        };

        const deliveryByEmail = new Map(
          delivery.sent.map((item) => [item.email.trim().toLowerCase(), item])
        );
        allEmailParticipants.splice(
          0,
          allEmailParticipants.length,
          ...allEmailParticipants
            .filter((participant) => deliveryByEmail.has(participant.email!.trim().toLowerCase()))
            .map((participant) => ({
              ...participant,
              providerMessageId: deliveryByEmail.get(participant.email!.trim().toLowerCase())
                ?.providerMessageId,
            }))
        );

        if (delivery.failed.length > 0) {
          console.error(
            `[DOCUBOX][enviar] ${delivery.failed.length} invitation emails were rejected`,
            delivery.failed.map((item) => ({ email: item.email, error: item.error }))
          );
        }
      } else {
        console.log(
          '[DOCUBOX][enviar] No participants selected email notifications — skipping invitations'
        );
      }

      const allNotifiedParticipants = allEmailParticipants;

      if (allNotifiedParticipants.length > 0) {
        // ── Stamp fecha_notificacion on each participant in JSONB ──────────
        try {
          const { data: docRow2 } = await supabaseAdmin
            .from('documentos')
            .select('participantes')
            .eq('id', dbDocumentId)
            .single();

          if (docRow2?.participantes) {
            const now = new Date().toISOString();
            const updatedParticipantes = (docRow2.participantes as any[]).map((p: any) => {
              const isNotified = allNotifiedParticipants.some(
                (ep) =>
                  ep.email &&
                  ep.email.trim().toLowerCase() ===
                    String(p.email || '')
                      .trim()
                      .toLowerCase()
              );
              if (isNotified) {
                return { ...p, notificado: true, fecha_notificacion: now };
              }
              return p;
            });
            await supabaseAdmin
              .from('documentos')
              .update({ participantes: updatedParticipantes })
              .eq('id', dbDocumentId);
          }
        } catch (stampErr) {
          console.error('[DOCUBOX][enviar] Error al marcar fecha_notificacion:', stampErr);
        }

        // ── Log audit trail: invitacion_enviada per participant ────────────
        try {
          const auditRows = allNotifiedParticipants.map((p) => ({
            documento_id: dbDocumentId,
            actor_id: user.id,
            action: 'invitacion_enviada',
            category: 'notificacion',
            details: {
              participant_email: p.email,
              participant_name: p.name,
              channel: 'email',
              email_type: 'participant_invitation',
              delivery_status: 'accepted',
              provider_message_id: p.providerMessageId || null,
            },
          }));
          await supabaseAdmin.from('audit_trail').insert(auditRows);
        } catch (auditErr) {
          console.error('[DOCUBOX][enviar] Error al registrar audit trail:', auditErr);
        }
      }
    } catch (emailErr) {
      console.error('[DOCUBOX][enviar] Error al enviar notificaciones de firma:', emailErr);
      // Non-blocking: document was already saved successfully
    }

    await appendDocumentOperationalEvent(supabaseAdmin, {
      documentId: dbDocumentId,
      workspaceId: resolvedWorkspaceId,
      actorUserId: user.id,
      eventType: 'document.sent',
      eventKey: `send-now:${dbDocumentId}`,
      payload: { invitation_count: invitationSummary.attempted },
    }).catch(() => undefined);

    return NextResponse.json(
      { success: true, dbDocumentId, invitations: invitationSummary },
      { status: 200 }
    );
  } catch (err: unknown) {
    if (err instanceof CaseRuntimeError) { const failure=runtimeFailure(err); return NextResponse.json(failure.body,{status:failure.status}); }
    if (err instanceof ServerRateLimitUnavailableError) {
      return NextResponse.json(
        { error: 'La protección de solicitudes no está disponible temporalmente.' },
        { status: 503 }
      );
    }
    if (err instanceof InternalSourceError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    const msg = err instanceof Error ? err.message : 'Error interno';
    console.error('[DOCUBOX][enviar] Error inesperado:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
