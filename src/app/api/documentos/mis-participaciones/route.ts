import { NextRequest, NextResponse } from 'next/server';
import { verifyDocumentBearer } from '@/lib/documents/bootstrap-auth.server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import {
  createAnonClient,
  createServiceClient,
  fetchWithRequestDeadline,
} from '@/lib/supabase/server';
import { isDefinitivelyInvalidAuthToken } from '@/lib/supabase/auth-verification';
import { isTemporaryDatabaseFailure } from '@/lib/supabase/backend-failure';
import { emitObservedEvent } from '@/lib/observability/events';
import { signatureMethodList } from '@/lib/documents/signature-methods';

// Terminal sub_estados stored in documentos.participantes JSONB
const TERMINAL_SUB_ESTADOS = [
  'firmo',
  'firmado',
  'aprobo',
  'aprobado',
  'rechazo',
  'rechazado',
  'cancelo',
  'cancelado',
];
// Capitalized versions used in some legacy entries
const TERMINAL_STATUSES_CAPITALIZED = ['Firmado', 'Rechazado', 'Aprobado', 'Cancelado'];

const DASHBOARD_PARTICIPATION_SELECT = `
  id,
  documento_id,
  nombre,
  estado,
  priority,
  es_urgente,
  fecha_vencimiento,
  created_at,
  participantes
`;

const LIST_PARTICIPATION_SELECT = `
  id,
  documento_id,
  owner_id,
  nombre,
  descripcion,
  estado,
  priority,
  es_urgente,
  fecha_vencimiento,
  tiene_vencimiento,
  created_at,
  updated_at,
  fecha_completado,
  participantes,
  source_template_id,
  legal_hold,
  legal_hold_status,
  tipo_documento_id,
  tipo_documento:tipo_documento_id ( nombre )
`;

const FULL_PARTICIPATION_SELECT = `
  id,
  documento_id,
  owner_id,
  nombre,
  descripcion,
  estado,
  priority,
  es_urgente,
  fecha_vencimiento,
  tiene_vencimiento,
  created_at,
  updated_at,
  fecha_completado,
  cancelado_at,
  cancelacion_motivo,
  cancelacion_descripcion,
  en_espera_motivo,
  en_espera_descripcion,
  participantes,
  campos_solicitados,
  source_template_id,
  legal_hold,
  legal_hold_status,
  tipo_documento_id,
  tipo_documento:tipo_documento_id ( nombre )
`;

const LEGACY_FULL_PARTICIPATION_SELECT = FULL_PARTICIPATION_SELECT.replace(
  '  source_template_id,\n',
  ''
);
const LEGACY_LIST_PARTICIPATION_SELECT = LIST_PARTICIPATION_SELECT.replace(
  '  source_template_id,\n',
  ''
);

function isTemplateOriginColumnMissing(error: { code?: string; message?: string } | null) {
  return Boolean(
    error &&
    /source_template_id/i.test(error.message || '') &&
    (error.code === 'PGRST204' || /schema cache|does not exist|column/i.test(error.message || ''))
  );
}

function isTerminalSubEstado(sub: string): boolean {
  const lower = (sub ?? '').toLowerCase();
  return TERMINAL_SUB_ESTADOS.includes(lower) || TERMINAL_STATUSES_CAPITALIZED.includes(sub ?? '');
}

function mapSubEstadoToDisplay(sub: string): string {
  switch ((sub ?? '').toLowerCase()) {
    case 'firmo':
    case 'firmado':
      return 'Firmado';
    case 'aprobo':
    case 'aprobado':
      return 'Aprobado';
    case 'rechazo':
    case 'rechazado':
      return 'Rechazado';
    case 'cancelo':
    case 'cancelado':
      return 'Cancelado';
    case 'en_revision':
      return 'En revisión';
    case 'sin_revisar':
      return 'Sin revisión';
    default:
      return sub ?? 'En revisión';
  }
}

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const deadline = AbortSignal.timeout(20_000);
  try {
    // Step 1: Validate the user session — try Bearer token first, then cookies
    let user: any = null;
    let userClient: ReturnType<typeof createServiceClient> | null = null;

    // Try Bearer token from Authorization header
    const authHeader = request.headers.get('authorization');
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (bearerToken) {
      const anonClient = createAnonClient(bearerToken, deadline);
      const {
        data: { user: tokenUser },
        error: tokenError,
      } = await verifyDocumentBearer(bearerToken, () => anonClient.auth.getUser(bearerToken));
      if (!tokenError && tokenUser) {
        user = tokenUser;
        userClient = anonClient;
      } else if (tokenError && !isDefinitivelyInvalidAuthToken(tokenError)) {
        return NextResponse.json(
          { error: 'Verificación temporalmente no disponible' },
          { status: 503, headers: { 'Cache-Control': 'private, no-store' } }
        );
      }
    }

    // Fallback: cookie-based auth
    if (!user) {
      const cookieStore = await cookies();
      const anonClient = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          global: { fetch: fetchWithRequestDeadline(deadline) },
          cookies: {
            getAll() {
              return cookieStore.getAll();
            },
            setAll(cookiesToSet) {
              try {
                cookiesToSet.forEach(({ name, value, options }) =>
                  cookieStore.set(name, value, options)
                );
              } catch {
                // Cookie writes are unavailable while rendering some server contexts.
              }
            },
          },
        }
      );
      const {
        data: { user: cookieUser },
        error: authError,
      } = await anonClient.auth.getUser();
      if (authError || !cookieUser) {
        const invalid = !authError || isDefinitivelyInvalidAuthToken(authError);
        return NextResponse.json(
          { error: invalid ? 'No autenticado' : 'Verificación temporalmente no disponible' },
          { status: invalid ? 401 : 503, headers: { 'Cache-Control': 'private, no-store' } }
        );
      }
      user = cookieUser;
      userClient = anonClient;
    }

    if (!userClient) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    const authMs = performance.now() - startedAt;

    // Step 2: query through the authenticated client so RLS removes inaccessible
    // documents before any rows or participant JSON cross the network.
    const supabase = userClient;

    const userEmail = user.email?.toLowerCase() ?? '';
    const userId = user.id;
    const { searchParams } = new URL(request.url);
    const dashboardSummary = searchParams.get('view') === 'dashboard';
    const listSummary = searchParams.get('view') === 'list';
    const excludeOwned = searchParams.get('exclude_owned') === 'true';

    // RLS admits only owner, authorized workspace administrator or participant rows.
    // The participant filter below preserves this endpoint's narrower response contract.
    const buildQuery = (columns: string) => {
      let query = supabase
        .from('documentos')
        .select(columns)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });
      // Empty arrays cannot match a participant. The authenticated query still
      // applies RLS, and the route still checks identity and visibility below.
      if (dashboardSummary) query = query.neq('participantes', '[]');
      if (excludeOwned) query = query.neq('owner_id', userId);
      return query;
    };

    const participationSelect = dashboardSummary
      ? DASHBOARD_PARTICIPATION_SELECT
      : listSummary
        ? LIST_PARTICIPATION_SELECT
        : FULL_PARTICIPATION_SELECT;
    const queryStartedAt = performance.now();
    let result = await buildQuery(participationSelect);
    if (!dashboardSummary && isTemplateOriginColumnMissing(result.error)) {
      result = await buildQuery(
        listSummary ? LEGACY_LIST_PARTICIPATION_SELECT : LEGACY_FULL_PARTICIPATION_SELECT
      );
    }
    const { data: docs, error } = result;
    const documentsDbMs = performance.now() - queryStartedAt;

    if (error) {
      const temporary = isTemporaryDatabaseFailure(error, result.status);
      const status = temporary ? 503 : 500;
      emitObservedEvent({
        service: 'next',
        outcome: 'error',
        route: '/api/documentos/mis-participaciones',
        status,
        durationMs: performance.now() - startedAt,
        code: error.code,
      });
      return NextResponse.json(
        {
          error: 'No fue posible cargar las participaciones.',
          code: temporary ? 'DATA_API_UNAVAILABLE' : 'PARTICIPATION_LIST_FAILED',
        },
        { status, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    // Fetch owner profiles separately to avoid join issues
    const ownerIds = dashboardSummary
      ? []
      : [...new Set((docs ?? []).map((d: any) => d.owner_id).filter(Boolean))];
    let ownerMap: Record<string, { full_name: string; email: string }> = {};
    if (ownerIds.length > 0) {
      const { data: profiles } = await createServiceClient(deadline)
        .from('user_profiles')
        .select('id, full_name, email')
        .in('id', ownerIds);
      if (profiles) {
        profiles.forEach((p: any) => {
          ownerMap[p.id] = { full_name: p.full_name ?? '', email: p.email ?? '' };
        });
      }
    }

    // Include docs where user appears in participantes array (by email OR user_id)
    // NOTE: p.id is the participant's internal UUID (not the Supabase user ID), so we do NOT check p.id === userId
    // ── VISIBILITY FILTER: For sequential/mixed orders, only show if participant is marked visible ──
    const myDocs = (docs ?? []).filter((doc: any) => {
      const parts: any[] = doc.participantes ?? [];
      const myEntry = parts.find(
        (p: any) => (p.email ?? '').toLowerCase() === userEmail || p.user_id === userId
      );
      if (!myEntry) return false;

      // A cancellation removes untouched invitations from the participant's space.
      // Historical participation remains available as a read-only record.
      if (myEntry.current_access === false && myEntry.historical_participation !== true) {
        return false;
      }

      // If participation_order is sequential or mixed, respect the visible flag
      const order = (doc as any).participation_order ?? 'paralelo';
      if (order === 'secuencial' || order === 'mixto') {
        // If visible is explicitly false, don't show yet
        if (myEntry.visible === false) return false;
        // If visible is undefined (legacy docs), show it (backward compat)
        if (myEntry.visible === undefined || myEntry.visible === null) return true;
      }
      return true;
    });

    // Map to the shape expected by the frontend
    const participaciones = myDocs.map((doc: any) => {
      const parts: any[] = doc.participantes ?? [];

      // Find my participant entry: match by email first, then by user_id
      const myEntry =
        parts.find((p: any) => (p.email ?? '').toLowerCase() === userEmail) ??
        parts.find((p: any) => p.user_id === userId);

      // Map estado to frontend status
      let status: string;
      switch (doc.estado) {
        case 'en_proceso':
          status = 'en-progreso';
          break;
        case 'en_espera':
          status = 'en-espera';
          break;
        case 'completado':
          status = 'completado';
          break;
        case 'vencido':
          status = 'vencido';
          break;
        case 'cancelado':
          status = 'cancelado';
          break;
        case 'rechazado':
          status = 'rechazado';
          break;
        case 'pendiente':
          status = 'pendiente';
          break;
        case 'borrador':
          status = 'pendiente';
          break;
        default:
          status = 'en-progreso';
      }

      // Determine my participation status from sub_estado
      const mySubEstado = myEntry?.sub_estado ?? myEntry?.status ?? 'sin_revisar';
      const myParticipationStatus = mapSubEstadoToDisplay(mySubEstado);

      if (dashboardSummary) {
        return {
          id: doc.documento_id ?? doc.id,
          supabaseId: doc.id,
          documentName: doc.nombre ?? 'Sin nombre',
          status,
          priority:
            doc.priority === 'urgent' || doc.es_urgente
              ? 'Urgente'
              : doc.priority === 'high'
                ? 'Alta'
                : 'Normal',
          receivedAt: doc.created_at,
          expiresAt: doc.fecha_vencimiento ?? null,
          mySignatureStatus: myParticipationStatus,
        };
      }

      const totalSigs = parts.length;
      const doneSigs = parts.filter((p: any) =>
        isTerminalSubEstado(p.sub_estado ?? p.status ?? '')
      ).length;

      const myRol = myEntry?.rol ?? myEntry?.role ?? myEntry?.rolDocumento ?? undefined;
      const myActo = myEntry?.acto ?? myEntry?.action ?? undefined;
      const myTipoFirma = signatureMethodList(myEntry?.tipoFirma ?? myEntry?.tipo_firma);
      const myParticipantId = myEntry?.id ?? null;

      // Filter campos_solicitados to only those assigned to this participant
      const allCampos: any[] = doc.campos_solicitados ?? [];
      const myCampos = allCampos.filter(
        (c: any) =>
          !c.participantId || c.participantId === myParticipantId || c.participantId === userId
      );

      const ownerProfile = ownerMap[doc.owner_id] ?? null;

      return {
        id: doc.documento_id ?? doc.id,
        supabaseId: doc.id,
        documentName: doc.nombre ?? 'Sin nombre',
        documentType: (doc.tipo_documento as any)?.nombre ?? 'Documento',
        description: doc.descripcion ?? undefined,
        senderId: doc.owner_id,
        senderName: ownerProfile?.full_name || 'Remitente',
        senderEmail: ownerProfile?.email || '',
        status,
        priority:
          doc.priority === 'urgent' || doc.es_urgente
            ? 'Urgente'
            : doc.priority === 'high'
              ? 'Alta'
              : 'Normal',
        receivedAt: doc.created_at,
        expiresAt: doc.fecha_vencimiento ?? null,
        tieneVencimiento: !!(doc.fecha_vencimiento || doc.tiene_vencimiento),
        expiredAt: doc.estado === 'vencido' ? (doc.fecha_vencimiento ?? doc.created_at) : undefined,
        completedAt: doc.fecha_completado ?? undefined,
        canceladoAt: doc.cancelado_at ?? undefined,
        cancelacionMotivo: doc.cancelacion_motivo ?? undefined,
        cancelacionDescripcion: doc.cancelacion_descripcion ?? undefined,
        enEsperaMotivo: doc.en_espera_motivo ?? undefined,
        enEsperaDescripcion: doc.en_espera_descripcion ?? undefined,
        participants: totalSigs,
        participantList: parts.map((p: any) => {
          const pSubEstado = p.sub_estado ?? p.status ?? 'sin_revisar';
          return {
            name: p.nombre ?? p.name ?? p.email ?? 'Participante',
            email: p.email ?? '',
            phone: p.telefono ?? p.phone ?? undefined,
            notificationMethod: p.notificationMethod ?? p.notification_method ?? 'email',
            status: mapSubEstadoToDisplay(pSubEstado),
            subEstado: pSubEstado,
            rol: p.rol ?? p.role ?? undefined,
            acto: p.acto ?? p.action ?? undefined,
          };
        }),
        signaturesTotal: totalSigs,
        signaturesDone: doneSigs,
        mySignatureStatus: myParticipationStatus,
        myRol,
        myActo,
        myTipoFirma,
        myParticipantId,
        currentAccess: myEntry?.current_access !== false,
        historicalParticipation: myEntry?.historical_participation === true,
        camposSolicitados: myCampos,
        legalHoldActive: doc.legal_hold === true || doc.legal_hold_status === 'ACTIVE',
        sourceTemplateId: doc.source_template_id ?? null,
      };
    });

    const serializationStartedAt = performance.now();
    const response = NextResponse.json({ participaciones });
    const serializationMs = performance.now() - serializationStartedAt;
    response.headers.append(
      'Server-Timing',
      `participations_auth;dur=${authMs.toFixed(1)}, ` +
        `participations_db;dur=${documentsDbMs.toFixed(1)}, ` +
        `participations_serialization;dur=${serializationMs.toFixed(1)}, ` +
        `participations_total;dur=${(performance.now() - startedAt).toFixed(1)}`
    );
    return response;
  } catch (err: unknown) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : null;
    const temporary =
      isTemporaryDatabaseFailure({ code }) ||
      (err instanceof Error && ['AbortError', 'TimeoutError'].includes(err.name));
    const status = temporary ? 503 : 500;
    emitObservedEvent({
      service: 'next',
      outcome: 'error',
      route: '/api/documentos/mis-participaciones',
      status,
      durationMs: performance.now() - startedAt,
      code: code || (err instanceof Error ? err.name : null),
    });
    return NextResponse.json(
      {
        error: 'No fue posible cargar las participaciones.',
        code: temporary ? 'DATA_API_UNAVAILABLE' : 'PARTICIPATION_LIST_FAILED',
      },
      { status, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }
}
