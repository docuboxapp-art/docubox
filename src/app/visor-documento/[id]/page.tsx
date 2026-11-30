'use client';

import { BottomNotice } from '@/components/ui/BottomNotice';
import { toast } from 'sonner';
import { ProfileCommunicationButton } from '@/components/profiles/ProfileCommunication';
import { loadVisibleProfileCards } from '@/lib/profile-privacy/client';

import React, { useState, useEffect, useRef, useMemo, useCallback, useContext } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  MoreHorizontal,
  Maximize2,
  Users,
  MessageSquare,
  Activity,
  FileText,
  RefreshCw,
  Info,
  CheckCircle2,
  XCircle,
  Clock,
  Mail,
  Tag,
  Send,
  Eye,
  FilePlus,
  UserPlus,
  UserMinus,
  Download,
  Shield,
  ShieldCheck,
  AlertTriangle,
  PenLine,
  Bell,
  Calendar,
  StickyNote,
  Edit3,
  Upload,
  X,
  Save,
  Copy,
  ExternalLink,
  Globe2,
  QrCode,
  ListChecks,
  History,
  Lock,
  Folder,
  UserCog,
  Tablet,
  Paperclip,
  Building2,
  Sparkles,
  LayoutTemplate,
  ClipboardList,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { FittedSignatureStamp } from '@/components/signatures/SignatureStampDisplay';
import { getDefaultSignatureStampStyle } from '@/lib/signatures/stamp-sizing';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import AppLayout from '@/components/AppLayout';
import ContextHelpLink from '@/components/help/ContextHelpLink';
import { documentFieldType } from '@/lib/documents/field-type';
import { canEditDocumentInProgress, isCompletedDocument } from '@/lib/documents/workspace-actions';
import { DocumentViewerActionContext } from '@/components/documents/DocumentViewerActionContext';
import { LegalHoldBadge } from '@/components/documents/LegalHoldBadge';
import { LegalHoldPanel } from '@/components/documents/LegalHoldPanel';
import { AccessProtectionPanel } from '@/components/documents/AccessProtectionPanel';
import { DocumentPackagePanel } from '@/components/documents/DocumentPackagePanel';
import {
  ParticipantEvidenceDrawer,
  participantDetailDate,
  type ParticipantDetails,
} from '@/components/documents/ParticipantEvidenceDrawer';
import { OrganizationDocumentGovernancePanel } from '@/components/documents/OrganizationDocumentGovernancePanel';
import { ContractIntelligencePanel } from '@/components/documents/ContractIntelligencePanel';
import { useSidebar } from '@/contexts/SidebarContext';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { createNotification } from '@/lib/notificationsInApp';
import { getNom151Presentation } from '@/lib/nom151/presentation';
import { evidenceResumeDelay, type EvidenceFinalizationStatus } from '@/lib/evidence-v2/finalization-status';
import { orderDocumentActivity, removeDuplicateSynthesizedActivity } from '@/lib/documents/activity-timeline';
import {
  DOCUMENT_VIEWER_SELECT,
  LEGACY_DOCUMENT_VIEWER_SELECT,
  isMissingDocumentCustodyColumns,
} from '@/lib/documents/viewer-select';
import {
  formatEvidenceTimestamp,
  formatLocalTimestampWithOffset,
  getEffectiveTimeZone,
  getTimeZoneOffsetLabel,
  zonedDateTimeToUtcIso,
} from '@/lib/datetime';
import { DocumentPropertiesEditor } from '@/app/crear-documento/components/StepSubir';
import { StepParticipantes } from '@/app/crear-documento/components/StepParticipantes';
import { StepAjustes } from '@/app/crear-documento/components/StepAjustes';
import { prepareDocument } from '@/lib/document-conversion/client';
import { TemplateDocumentPreview } from '@/components/templates/TemplateDocumentPreview';
import {
  applyTemplateFieldValues,
  isTemplateDocumentMimeType,
  loadTemplateDocumentSource,
  type TemplateFieldValues,
} from '@/lib/templates/document-flow';
import {
  createPdfFromPublishedTemplate,
  type PublishedTemplateDocument,
  type TemplateRenderedFieldMeasurement,
} from '@/lib/templates/preview';
import type {
  Participant,
  DocumentSettings,
  DocumentConfig,
  ParticipantMode,
  PlacedField,
} from '@/app/crear-documento/components/types';

interface DocumentData {
  id: string;
  nombre: string;
  estado: string;
  owner_id: string;
  file_url?: string;
  file_size?: number;
  formato?: string;
  file_type?: string;
  source_template_id?: string | null;
  source_form_response_id?: string | null;
  descripcion?: string | null;
  numero_oficio?: string | null;
  grupo_tipo_documento_id?: string | null;
  tipo_documento_id?: string | null;
  otro_tipo_documento?: string | null;
  participant_mode?: ParticipantMode;
  participantes?: Array<Record<string, unknown>>;
  etiquetas_ids?: string[] | null;
  etiquetas?: Array<{ id: string; nombre: string; color?: string | null }>;
  version_number?: number | null;
  espacio_nombre?: string;
  participation_order?: string | null;
  recordatorio_frecuencia?: string | null;
  tiene_vencimiento?: boolean;
  tiene_codigo_acceso?: boolean;
  metadatos_adicionales?: boolean;
  created_at?: string;
  updated_at?: string;
  vencimiento?: string;
  vencimiento_timezone?: string | null;
  carpeta_nombre?: string;
  organizacion?: string;
  owner_nombre?: string;
  hash_sha256?: string;
  firma_completa?: string;
  fecha_constancia?: string;
  origen?: string;
  documento_id?: string;
  cancelacion_motivo?: string;
  cancelacion_descripcion?: string;
  cancelado_at?: string;
  fecha_completado?: string;
  additional_access_level?: 'view' | 'download' | 'evidence';
  workspace_id?: string;
  current_custodian_workspace_id?: string;
  custody_updated_at?: string;
  sealed_pdf_path?: string;
  xml_evidencia_path?: string;
  xml_hash_sha256?: string;
  xml_generated_at?: string;
  blockchain_evidence_enabled?: boolean;
  es_publico?: boolean;
  legal_hold?: boolean;
  legal_hold_status?: string | null;
  metadata?: {
    pdf_page_count?: number | null;
    pdf_is_native?: boolean | null;
    pdf_has_acroform?: boolean | null;
    pdf_has_prior_sigs?: boolean | null;
    pdf_author?: string | null;
    pdf_creator_software?: string | null;
    pdf_created_at?: string | null;
    pdf_modified_at?: string | null;
    pdf_metadata_raw?: Record<string, unknown> | null;
    analyzed_at?: string | null;
  } | null;
}

interface CryptographicCertification {
  certificationUuid: string;
  verificationUuid: string;
  documentId: string;
  documentFolio: string;
  status: string;
  executionStatus:
    'created' | 'queued' | 'processing' | 'retrying' | 'manual_review' | 'completed' | 'failed';
  documentVersionId: string | null;
  documentVersionNumber: number;
  createdAt: string;
  completedAt: string | null;
  documentBodySha256: string | null;
  certifiedPdfSha256: string | null;
  certificationRootSha256: string | null;
  timestampStatus: string | null;
  timestampGenTime: string | null;
  timestampProvider: string | null;
  timestampProviderRole: string | null;
  timestampPolicyOid: string | null;
  timestampSerialNumber: string | null;
  timestampCertificateFingerprintSha256: string | null;
  timestampTrustBundleId: string | null;
  timestampTrustRootFingerprintSha256: string | null;
  timestampFallbackUsed: boolean;
  integrityStatus: string;
  pdfSignatureStatus: string;
  certificateStatus: string;
  verificationStatus: string;
  nom151Status: string;
  padesProfile: string | null;
  padesSignatureAlgorithm: string | null;
  padesDigestAlgorithm: string | null;
  padesCertificateSerial: string | null;
  padesCertificateFingerprintSha256: string | null;
  padesSigningTimeDeclared: string | null;
  padesVerifiedAt: string | null;
  cryptoEnvironment: string | null;
  kmsProvider: string | null;
  kmsProtectionLevel: string | null;
  kmsKeyVersion: string | null;
  kmsKeySizeBits: number | null;
  certificatePublicKeyFingerprintSha256: string | null;
  certificateKeyMatches: boolean | null;
  certificateChainStatus: string | null;
  certificateEnvironment: string | null;
  timestampTrustStatus: string | null;
  evidenceSchemaVersion: string;
  sourceDocumentHash: string | null;
  sourceDocumentSizeBytes: number | null;
  errorCode: string | null;
  errorMessage: string | null;
}

const CRYPTOGRAPHIC_PROVIDER_LABELS: Record<string, string> = {
  DOCUBOX_KMS_GATEWAY_URL: 'Sellado digital KMS',
  DOCUBOX_TSA_URL: 'Estampa de tiempo RFC 3161',
  DOCUBOX_PADES_GATEWAY_URL: 'Firma del PDF PAdES',
};

const CRYPTO_STATUS_LABELS: Record<string, string> = {
  not_configured: 'No configurada',
  pending: 'Pendiente',
  processing: 'Procesando',
  development: 'Desarrollo',
  valid: 'Operativa',
  invalid: 'Inválida',
  unavailable: 'No disponible',
  manual_review: 'Requiere revisión',
  not_applicable: 'No aplica',
};

function cryptoEvidenceStatusLabel(label: string, status: string) {
  if (label === 'Constancia NOM-151' && status === 'valid') return 'Verificada';
  if (status !== 'not_configured') return CRYPTO_STATUS_LABELS[status] || status;
  if (label === 'Certificado institucional') return 'No asociado';
  if (label === 'Verificación independiente') return 'No ejecutada';
  return 'No emitida';
}

function cryptoStatusClasses(status: string) {
  if (status === 'valid') return 'bg-emerald-500';
  if (status === 'invalid' || status === 'unavailable') return 'bg-red-500';
  if (status === 'pending' || status === 'development' || status === 'manual_review')
    return 'bg-amber-500';
  if (status === 'processing') return 'bg-primary animate-pulse';
  return 'bg-slate-300';
}

type PadesUiStatus = 'SIN PADES' | 'PAdES EN PROCESO' | 'PAdES VERIFICADO' | 'PAdES ERROR';

function derivePadesUiStatus(certification: CryptographicCertification | null): PadesUiStatus {
  if (!certification) return 'SIN PADES';
  const verified =
    certification.status === 'COMPLETED' &&
    certification.executionStatus === 'completed' &&
    certification.padesProfile === 'PAdES-B-T' &&
    certification.timestampStatus === 'valid' &&
    certification.pdfSignatureStatus === 'valid' &&
    certification.certificateStatus === 'valid' &&
    certification.verificationStatus === 'valid' &&
    Boolean(certification.certifiedPdfSha256) &&
    Boolean(certification.padesCertificateFingerprintSha256) &&
    Boolean(certification.padesVerifiedAt);
  if (verified) return 'PAdES VERIFICADO';
  if (
    certification.executionStatus === 'failed' ||
    certification.executionStatus === 'manual_review' ||
    certification.status === 'FAILED' ||
    certification.pdfSignatureStatus === 'invalid' ||
    certification.certificateStatus === 'invalid' ||
    certification.verificationStatus === 'invalid'
  )
    return 'PAdES ERROR';
  if (
    certification.padesProfile === 'PAdES-B-B' &&
    certification.status === 'COMPLETED' &&
    certification.executionStatus === 'completed' &&
    certification.pdfSignatureStatus === 'valid' &&
    certification.certificateStatus === 'valid' &&
    certification.verificationStatus === 'valid'
  )
    return 'PAdES EN PROCESO';
  if (['created', 'queued', 'processing', 'retrying'].includes(certification.executionStatus))
    return 'PAdES EN PROCESO';
  return 'SIN PADES';
}

function PadesTechnicalDetails({ certification }: { certification: CryptographicCertification }) {
  const rows: Array<[string, string | null]> = [
    [
      'Integridad',
      certification.integrityStatus === 'valid' && certification.verificationStatus === 'valid'
        ? 'Válida'
        : 'No verificada',
    ],
    ['Perfil', `${certification.padesProfile} · Verificado`],
    [
      'Proveedor de llave',
      certification.kmsProvider === 'gcp'
        ? certification.kmsProtectionLevel === 'hsm'
          ? 'Google Cloud HSM'
          : 'Google Cloud KMS'
        : certification.kmsProvider,
    ],
    [
      'Nivel de protección',
      certification.kmsProtectionLevel === 'hsm'
        ? 'HSM'
        : certification.kmsProtectionLevel,
    ],
    ['Entorno criptográfico', certification.cryptoEnvironment],
    ['Versión de llave', certification.kmsKeyVersion],
    [
      'Algoritmo',
      certification.kmsKeySizeBits
        ? `RSA ${certification.kmsKeySizeBits} / ${certification.padesDigestAlgorithm}`
        : [certification.padesSignatureAlgorithm, certification.padesDigestAlgorithm]
            .filter(Boolean)
            .join(' · '),
    ],
    [
      'Certificado X.509',
      certification.certificateChainStatus === 'valid'
        ? `Cadena válida · Serial ${certification.padesCertificateSerial}`
        : certification.padesCertificateSerial,
    ],
    ['Vínculo SPKI', certification.certificateKeyMatches === true ? 'Válido' : null],
    ['Firma criptográfica', certification.padesSigningTimeDeclared || certification.padesVerifiedAt],
    ...(certification.padesProfile === 'PAdES-B-T'
      ? [
          [
            'Sello RFC 3161',
            certification.timestampStatus === 'valid'
              ? `Verificado · ${certification.timestampGenTime}`
              : null,
          ],
          [
            'Proveedor TSA',
            certification.timestampProvider === 'freetsa'
              ? 'FreeTSA'
              : certification.timestampProvider,
          ],
          ['Rol del proveedor', certification.timestampProviderRole],
          ['Serial RFC 3161', certification.timestampSerialNumber],
          ['Policy OID', certification.timestampPolicyOid],
          ['Bundle de confianza', certification.timestampTrustBundleId],
          ['Confianza TSA', certification.timestampTrustStatus === 'valid' ? 'Válida' : null],
        ] satisfies Array<[string, string | null]>
      : []),
    ['Huella SHA-256 del certificado', certification.padesCertificateFingerprintSha256],
    ['Huella SHA-256 de la llave del certificado', certification.certificatePublicKeyFingerprintSha256],
    ['Huella SHA-256 del certificado TSA', certification.timestampCertificateFingerprintSha256],
    ['Ancla de confianza TSA', certification.timestampTrustRootFingerprintSha256],
  ];

  return (
    <div className="divide-y divide-border/60">
      {rows.filter(([, value]) => Boolean(value)).map(([label, value]) => (
        <div key={label} className="px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          <p className="mt-0.5 break-all text-[11px] text-foreground">{value}</p>
        </div>
      ))}
    </div>
  );
}

async function apiAuthHeaders(includeJson = false): Promise<Record<string, string>> {
  const {
    data: { session },
  } = await createClient().auth.getSession();
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  return headers;
}

async function fetchDocumentActivity(documentId: string): Promise<ActivityEvent[]> {
  const response = await fetch(
    `/api/documentos/${encodeURIComponent(documentId)}/activity`,
    { headers: await apiAuthHeaders(), cache: 'no-store' }
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error || 'No fue posible cargar la actividad.') as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return Array.isArray(payload?.events) ? (payload.events as ActivityEvent[]) : [];
}

interface Participante {
  id: string;
  nombre: string;
  email: string;
  estado: string;
  metodo_firma: string;
  orden?: number;
  ip_address?: string;
  lugar_firma?: string;
  fecha_firma?: string;
  motivo_rechazo?: string;
  fecha_rechazo?: string;
  sub_estado?: string;
  acto?: string;
  rolDocumento?: string;
  fecha_notificacion?: string;
  fecha_recordatorio?: string;
  fecha_participacion?: string;
  participant_reference_id?: string;
  delivery_mode?: 'remote' | 'in_person';
}

interface SectionState {
  informacionGeneral: boolean;
  auditoria: boolean;
  seguridad: boolean;
  ubicacion: boolean;
}

interface ChatMessage {
  id: string;
  sender_id: string;
  sender_nombre: string;
  content: string;
  created_at: string;
}

interface ActivityEvent {
  id: string;
  action: string;
  details: Record<string, unknown> | null;
  created_at: string;
  actor_name: string;
  actor_email: string;
  category?: string;
  source?: 'audit_trail' | 'security_log' | 'synthesized';
  participant_name?: string;
  participant_email?: string;
  doc_state_before?: string;
  doc_state_after?: string;
  participation_state?: string;
}

interface CampoSolicitado {
  valueKey?: string;
  label: string;
  participantId: string | null;
  participantName: string | null;
  page: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  colorHex?: string | null;
  dropdownOptions?: string[] | null;
  radioOptions?: string[] | null;
  casillaLabel?: string | null;
  fieldConfig?: {
    customName?: string;
    showLabelInDocument?: boolean;
  } | null;
  fieldTypeConfig?: {
    imageType?: string;
    decimals?: number;
    numberFormat?: string;
    currency?: string;
    currencySymbol?: string;
    dateFormat?: string;
    timeFormat?: string;
    timeWithSeconds?: boolean;
  } | null;
  tipo?: string;
  id?: string;
}

interface AdditionalMetadataRecord {
  id: string;
  metadata_scope: 'document' | 'management';
  data_type: string;
  name: string;
  value_json: string | boolean;
  value_display: string;
  document_version_id: string | null;
  document_version_number: number;
  locked_at: string | null;
  created_at: string;
  updated_at: string;
}

const ADDITIONAL_METADATA_TYPE_LABELS: Record<string, string> = {
  text: 'Texto',
  number: 'Número',
  currency: 'Moneda',
  date: 'Fecha',
  datetime: 'Fecha y hora',
  boolean: 'Sí / No',
  list: 'Lista',
  rfc: 'RFC',
  curp: 'CURP',
  email: 'Email',
  identifier: 'Identificador',
  reference: 'Referencia',
};

function isConfiguredSignatureField(field: CampoSolicitado) {
  const type = String(field.tipo || '')
    .trim()
    .toLowerCase();
  if (type === 'firma' || type === 'signature') return true;

  const legacyLabel = String(field.label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

  return (
    !type &&
    ['firma', 'firma digital', 'firma electronica', 'firma autografa'].includes(legacyLabel)
  );
}

function isGeneratedSignatureStampPath(path: string | null | undefined) {
  return String(path || '').startsWith('documents-signed/');
}

// NEW: participation response data
interface ParticipationResponse {
  participante_id: string | null;
  participante_email: string;
  participante_nombre: string;
  campos_completados: Array<{ campo_id: string; label: string; value: string }>;
  firma_data: string | null;
  firma_completada: boolean;
  firma_completada_at?: string | null;
  signature_method?: string | null;
  signature_stamp_style?: string | null;
  signature_hash?: string | null;
  signature_ip?: string | null;
  stamp_metadata?: {
    rfc?: string | null;
    curp?: string | null;
    participant_role?: string | null;
    participant_act?: string | null;
    verification_url?: string | null;
    certificate_serial?: string | null;
    certificate_valid_until?: string | null;
  } | null;
}

interface DocumentNote {
  id: string;
  documento_id: string;
  author_id: string;
  author_nombre: string;
  content: string;
  tipo: 'general' | 'rechazo' | 'cancelacion';
  visibilidad: 'privada' | 'publica';
  created_at: string;
}

// Color palette for participant fields
const CAMPO_COLORS: { border: string; bg: string; text: string }[] = [
  { border: 'border-emerald-400', bg: 'bg-emerald-50', text: 'text-emerald-600' },
  { border: 'border-violet-400', bg: 'bg-violet-50', text: 'text-violet-600' },
  { border: 'border-blue-400', bg: 'bg-blue-50', text: 'text-blue-600' },
  { border: 'border-orange-400', bg: 'bg-orange-50', text: 'text-orange-600' },
  { border: 'border-pink-400', bg: 'bg-pink-50', text: 'text-pink-600' },
  { border: 'border-teal-400', bg: 'bg-teal-50', text: 'text-teal-600' },
];

function mixFieldColorWithWhite(color: string, whiteRatio = 0.88) {
  const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  if (!match) return '#f8fafc';

  const channel = (value: string) =>
    Math.round(Number.parseInt(value, 16) * (1 - whiteRatio) + 255 * whiteRatio);
  return `rgb(${channel(match[1])}, ${channel(match[2])}, ${channel(match[3])})`;
}

// Avatar colors per participant index
const AVATAR_COLORS = [
  { bg: 'bg-blue-100', text: 'text-blue-600' },
  { bg: 'bg-purple-100', text: 'text-purple-600' },
  { bg: 'bg-green-100', text: 'text-green-600' },
  { bg: 'bg-orange-100', text: 'text-orange-600' },
  { bg: 'bg-pink-100', text: 'text-pink-600' },
  { bg: 'bg-teal-100', text: 'text-teal-600' },
];

const estadoConfig: Record<string, { label: string; color: string; bg: string }> = {
  en_proceso: { label: 'EN PROGRESO', color: 'text-blue-700', bg: 'bg-blue-100' },
  en_espera: { label: 'EN ESPERA', color: 'text-orange-700', bg: 'bg-orange-100' },
  completado: { label: 'COMPLETADO', color: 'text-green-700', bg: 'bg-green-100' },
  rechazado: { label: 'RECHAZADO', color: 'text-red-700', bg: 'bg-red-100' },
  cancelado: { label: 'CANCELADO', color: 'text-slate-700', bg: 'bg-slate-100' },
};

// ─── PDF.js canvas renderer ──────────────────────────────────────────────────
declare global {
  interface Window {
    pdfjsLib: any;
  }
}

let pdfJsLoadPromise: Promise<void> | null = null;

function ensurePdfJsLoaded(): Promise<void> {
  if (window.pdfjsLib) return Promise.resolve();
  if (!pdfJsLoadPromise) {
    pdfJsLoadPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.async = true;
      const timeout = window.setTimeout(() => {
        script.remove();
        reject(new Error('El visor de PDF tardó demasiado en cargar.'));
      }, 12000);
      script.onload = () => {
        window.clearTimeout(timeout);
        if (!window.pdfjsLib) {
          reject(new Error('No se pudo iniciar el visor de PDF.'));
          return;
        }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve();
      };
      script.onerror = () => {
        window.clearTimeout(timeout);
        script.remove();
        reject(new Error('No se pudo cargar el visor de PDF. Comprueba tu conexión.'));
      };
      document.head.appendChild(script);
    }).catch((error) => {
      pdfJsLoadPromise = null;
      throw error;
    });
  }
  return pdfJsLoadPromise;
}

interface PdfCanvasProps {
  fileUrl: string;
  page: number;
  zoom: number;
  onTotalPages: (n: number) => void;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

interface EvidenceV2Data {
  evidenceVersion: number;
  schemaVersion: string;
  state:
    | 'preparing'
    | 'waiting_certifications'
    | 'generating'
    | 'generated'
    | 'verified'
    | 'retry_scheduled'
    | 'error';
  generatedAt: string | null;
  xmlSha256?: string;
  evidenceRoot?: string;
  verification?: Record<string, string>;
  xmlAvailable: boolean;
  packageAvailable: boolean;
  errorCode?: string | null;
  finalization?: EvidenceFinalizationStatus;
  technical?: { packageId?: string; evidenceId?: string };
}

interface DocumentAccessPermission {
  id: string;
  grantee_user_id: string | null;
  grantee_email: string | null;
  grantee_name?: string | null;
  created_by_name?: string | null;
  access_level: 'view' | 'download' | 'evidence';
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface FormResponseSummary {
  formName: string;
  description: string | null;
  version: number | null;
  createdBy: string | null;
  respondentName: string | null;
  respondentEmail: string | null;
  submittedAt: string | null;
  folio: string | null;
  sections: Array<{ title: string; fields: Array<{ label: string; value: string }> }>;
}

interface PermissionSearchUser {
  id: string;
  name: string;
  email: string;
  unavailableReason: string | null;
}

function PdfCanvas({
  fileUrl,
  page,
  zoom,
  onTotalPages,
  className,
  style,
  children,
}: PdfCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<any>(null);
  const pdfDocRef = useRef<any>(null);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [rendering, setRendering] = useState(true);
  const [rendered, setRendered] = useState(false);
  const [requiresAccessCode, setRequiresAccessCode] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [accessCodeError, setAccessCodeError] = useState('');
  const [verifyingAccessCode, setVerifyingAccessCode] = useState(false);

  const renderPage = useCallback(async () => {
    if (!canvasRef.current) return;
    setRendering(true);
    setError(false);
    setErrorMessage('');
    setErrorStatus(null);
    setRendered(false);
    setRequiresAccessCode(false);

    try {
      const pdfJsReady = ensurePdfJsLoaded();

      if (!pdfDocRef.current || pdfDocRef.current._docuboxFileUrl !== fileUrl) {
        const download = apiAuthHeaders().then((headers) =>
          fetch(fileUrl, { headers, credentials: 'same-origin', cache: 'no-store' })
        );
        const [, response] = await Promise.all([pdfJsReady, download]);
        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          const message = payload?.error || `No se pudo abrir el documento (${response.status}).`;
          const loadError = new Error(payload?.code ? `${payload.code}: ${message}` : message);
          (loadError as Error & { status?: number }).status = response.status;
          throw loadError;
        }
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.toLowerCase().includes('application/pdf')) {
          throw new Error('El archivo entregado no es un PDF válido.');
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (!bytes.byteLength) throw new Error('El archivo PDF está vacío.');
        const loadingTask = window.pdfjsLib.getDocument({
          data: bytes,
          cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
          cMapPacked: true,
        });
        const pdfDoc = await loadingTask.promise;
        pdfDoc._docuboxFileUrl = fileUrl;
        pdfDocRef.current = pdfDoc;
        onTotalPages(pdfDoc.numPages);
      } else {
        await pdfJsReady;
      }

      const pdfDoc = pdfDocRef.current;
      const pageNum = Math.max(1, Math.min(page, pdfDoc.numPages));
      const pdfPage = await pdfDoc.getPage(pageNum);

      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch (_) {
          /* Render was already settled. */
        }
        renderTaskRef.current = null;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;

      const scale = zoom / 100;
      const viewport = pdfPage.getViewport({ scale });
      const outputScale = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);

      canvas.width = Math.ceil(viewport.width * outputScale);
      canvas.height = Math.ceil(viewport.height * outputScale);
      canvas.style.width = `${viewport.width}px`;
      canvas.dataset.previewZoom = String(zoom);
      canvas.style.height = `${viewport.height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const renderTask = pdfPage.render({
        canvasContext: ctx,
        viewport,
        transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
      });
      renderTaskRef.current = renderTask;
      await renderTask.promise;
      renderTaskRef.current = null;
      setRendered(true);
    } catch (err: any) {
      if (err?.name !== 'RenderingCancelledException') {
        console.error('[PdfCanvas] render error:', err);
        if (
          /DOCUMENT_ACCESS_CODE_REQUIRED|ACCESS_CODE_REQUIRED|423/.test(
            String(err?.message || err?.name || '')
          )
        ) {
          setRequiresAccessCode(true);
        }
        setErrorMessage(err instanceof Error ? err.message : 'No se pudo cargar el archivo PDF.');
        setErrorStatus(typeof err?.status === 'number' ? err.status : null);
        setError(true);
      }
    } finally {
      setRendering(false);
    }
  }, [fileUrl, page, zoom, onTotalPages]);

  useEffect(() => {
    const renderFrame = window.requestAnimationFrame(() => {
      void renderPage();
    });
    return () => {
      window.cancelAnimationFrame(renderFrame);
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch (_) {
          /* Render was already settled. */
        }
      }
    };
  }, [renderPage]);

  const verifyAccessCode = async () => {
    const match = /\/api\/documentos\/([^/]+)\/viewer-file/.exec(fileUrl);
    if (!match || !accessCode) return;
    setVerifyingAccessCode(true);
    setAccessCodeError('');
    try {
      const response = await fetch(`/api/documentos/${match[1]}/verify-access-code`, {
        method: 'POST',
        headers: await apiAuthHeaders(true),
        body: JSON.stringify({ code: accessCode }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || 'El código de acceso no es correcto.');
      }
      setAccessCode('');
      await renderPage();
    } catch (err) {
      setAccessCodeError(err instanceof Error ? err.message : 'No fue posible validar el código.');
    } finally {
      setVerifyingAccessCode(false);
    }
  };

  return (
    <div className={className} style={{ position: 'relative', ...style }}>
      {rendering && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/80 z-10">
          <svg
            className="animate-spin h-6 w-6 text-primary"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
        </div>
      )}
      {error && requiresAccessCode ? (
        <div className="flex min-h-[400px] flex-col items-center justify-center gap-4 bg-slate-50 px-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Lock size={22} />
          </div>
          <div>
          <p className="text-base font-600 text-slate-900">Documento protegido</p>
            <p className="mt-1 text-sm text-slate-500">
              Introduce el código de acceso para visualizar este documento.
            </p>
          </div>
          <div className="w-full max-w-sm space-y-2">
            <input
              type="password"
              value={accessCode}
              onChange={(event) => setAccessCode(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && void verifyAccessCode()}
              placeholder="Código de acceso"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
            {accessCodeError && <p className="text-xs text-red-600">{accessCodeError}</p>}
            <button
              type="button"
              onClick={() => void verifyAccessCode()}
              disabled={verifyingAccessCode || !accessCode}
              className="h-10 w-full rounded-lg bg-primary px-4 text-sm font-600 text-white disabled:opacity-60"
            >
              {verifyingAccessCode ? 'Verificando...' : 'Ver documento'}
            </button>
          </div>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center h-full min-h-[400px] gap-4 bg-gray-100 px-6 text-center">
          <FileText size={64} className="text-slate-300" strokeWidth={1} />
          <p className="text-sm text-slate-400">Vista previa no disponible</p>
          <p className="max-w-md text-xs text-slate-600">
            {errorStatus === 401 ? 'Tu sesión expiró. Inicia sesión para abrir el documento.' : errorMessage || 'No se pudo cargar el archivo PDF.'}
          </p>
          {errorStatus === 401 ? (
            <a href={`/login?redirect=${encodeURIComponent(window.location.pathname)}`} className="text-xs font-semibold text-primary underline">
              Iniciar sesión
            </a>
          ) : (
            <button type="button" onClick={() => void renderPage()} className="text-xs font-semibold text-primary underline">
              Reintentar vista previa
            </button>
          )}
        </div>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            data-preview-ready={!rendering && !error}
            style={{ display: 'block' }}
          />
          {rendered && !rendering ? children : null}
        </>
      )}
    </div>
  );
}
// ─────────────────────────────────────────────────────────────────────────────

// ─── Edit Modal Wrapper ───────────────────────────────────────────────────────
interface EditModalProps {
  title: string;
  onClose: () => void;
  onSave: () => void;
  saving: boolean;
  inline?: boolean;
  error?: string;
  saveDisabled?: boolean;
  children: React.ReactNode;
}

function EditModal({ title, onClose, onSave, saving, inline, error, saveDisabled, children }: EditModalProps) {
  return (
    <div className={inline ? 'flex flex-col' : 'fixed inset-0 z-[60] flex flex-col bg-black/50'}>
      <div className="bg-white flex flex-col h-full">
        {/* Modal Header */}
        <div className="h-14 border-b border-gray-200 flex items-center justify-between px-6 flex-shrink-0">
          <span className="text-sm font-semibold text-foreground">{title}</span>
          <div className="flex items-center gap-2">
            <button
              onClick={onSave}
              disabled={saving || saveDisabled}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-primary rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-60"
            >
              {saving ? (
                <>
                  <svg
                    className="animate-spin h-4 w-4"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                    />
                  </svg>
                  Guardando...
                </>
              ) : (
                <>
                  <Save size={14} />
                  Guardar cambios
                </>
              )}
            </button>
            <button
              onClick={onClose}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-foreground border border-border rounded-lg hover:bg-muted transition-colors"
            >
              {inline ? <ChevronLeft size={14} /> : <X size={14} />}
              {inline ? 'Volver' : 'Cerrar'}
            </button>
          </div>
        </div>
        {/* Modal Body */}
        <div className={inline ? 'min-w-0' : 'flex-1 overflow-y-auto'}>
          {error && <p role="alert" className="mx-4 mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}
// ─────────────────────────────────────────────────────────────────────────────

function ViewerFrame({ embedded, noPadding, children }: { embedded: boolean; noPadding?: boolean; children: React.ReactNode }) {
  return embedded ? <>{children}</> : <AppLayout noPadding={noPadding}>{children}</AppLayout>;
}

function asLocalDeadline(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function VisorDocumentoPage() {
  const workspaceAction = useContext(DocumentViewerActionContext);
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { sidebarOpen } = useSidebar();
  const { activeWorkspace } = useWorkspace();
  const docId = workspaceAction?.documentId ?? (params?.id as string);
  const embedded = Boolean(workspaceAction);
  const actionTab = workspaceAction?.tab;
  const userId = user?.id ?? '';
  const userEmail = user?.email ?? '';
  const userDisplayName =
    user?.user_metadata?.full_name || user?.user_metadata?.nombre || userEmail || 'Usuario';

  const [document, setDocument] = useState<DocumentData | null>(null);
  const [templateDocument, setTemplateDocument] =
    useState<PublishedTemplateDocument | null>(null);
  const [formResponseSummary, setFormResponseSummary] = useState<FormResponseSummary | null>(null);
  const [formResponseLoading, setFormResponseLoading] = useState(false);
  const [formResponseError, setFormResponseError] = useState('');
  const [loading, setLoading] = useState(true);
  const [docError, setDocError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [sections, setSections] = useState<SectionState>({
    informacionGeneral: true,
    auditoria: true,
    seguridad: true,
    ubicacion: true,
  });
  const [activeTab, setActiveTab] = useState<
    | 'details'
    | 'metadata'
    | 'participants'
    | 'comments'
    | 'activity'
    | 'fields'
    | 'vencimientos'
    | 'editar'
    | 'descargas'
    | 'auditoria'
    | 'permisos'
    | 'access'
    | 'legal-hold'
    | 'package'
    | 'governance'
    | 'lucia'
    | 'template-origin'
    | 'form-origin'
  >(actionTab ?? 'details');
  const [accessSummary, setAccessSummary] = useState({
    loaded: false,
    enabled: false,
    canManage: false,
  });
  const [legalHoldSummary, setLegalHoldSummary] = useState({
    loaded: false,
    hasHistory: false,
    activeCount: 0,
    canCreate: false,
  });
  const [packageReadiness, setPackageReadiness] = useState({
    loaded: false,
    ready: false,
    hasContent: false,
    blockers: [] as unknown[],
  });
  const [luciaAvailability, setLuciaAvailability] = useState({
    loaded: false,
    enabled: false,
  });
  const [documentPermissions, setDocumentPermissions] = useState<DocumentAccessPermission[]>([]);
  const [permissionsLoading, setPermissionsLoading] = useState(false);
  const [permissionsError, setPermissionsError] = useState<string | null>(null);
  const [canManagePermissions, setCanManagePermissions] = useState(false);
  const [canInviteViewers, setCanInviteViewers] = useState(false);
  const [canEditDocument, setCanEditDocument] = useState(false);
  const [editCapabilityLoaded, setEditCapabilityLoaded] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');
  const [permissionQuery, setPermissionQuery] = useState('');
  const [permissionSelectedUser, setPermissionSelectedUser] = useState<PermissionSearchUser | null>(null);
  const [permissionSearchResults, setPermissionSearchResults] = useState<PermissionSearchUser[]>([]);
  const [permissionSearchLoading, setPermissionSearchLoading] = useState(false);
  const [permissionAccessLevel, setPermissionAccessLevel] = useState<'view' | 'download' | 'evidence'>('view');
  const [permissionSaving, setPermissionSaving] = useState(false);
  const [participantes, setParticipantes] = useState<Participante[]>([]);
  const [additionalMetadata, setAdditionalMetadata] = useState<AdditionalMetadataRecord[]>([]);
  const [canManageAdditionalMetadata, setCanManageAdditionalMetadata] = useState(false);
  const [editingMetadataId, setEditingMetadataId] = useState<string | null>(null);
  const [editingMetadataValue, setEditingMetadataValue] = useState<string | boolean>('');
  const [metadataSaving, setMetadataSaving] = useState(false);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showChangesModal, setShowChangesModal] = useState(false);
  const [rejectMotivo, setRejectMotivo] = useState('');
  const [rejectDescripcion, setRejectDescripcion] = useState('');
  const [rejectConfirmStep, setRejectConfirmStep] = useState(false);
  const [changesComment, setChangesComment] = useState('');
  const [changesTipo, setChangesTipo] = useState('Solicitud de Cambios en el Documento');
  const [showCancelDocModal, setShowCancelDocModal] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const moreActionsRef = useRef<HTMLDivElement>(null);
  const moreActionsButtonRef = useRef<HTMLButtonElement>(null);
  const [cancelMotivo, setCancelMotivo] = useState('');
  const [cancelDescripcion, setCancelDescripcion] = useState('');
  const [cancelConfirmStep, setCancelConfirmStep] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [inPersonStartingId, setInPersonStartingId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreActionsOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!moreActionsRef.current?.contains(event.target as Node)) setMoreActionsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMoreActionsOpen(false);
      moreActionsButtonRef.current?.focus();
    };
    window.document.addEventListener('pointerdown', closeOnOutsideClick);
    window.document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.document.removeEventListener('pointerdown', closeOnOutsideClick);
      window.document.removeEventListener('keydown', closeOnEscape);
    };
  }, [moreActionsOpen]);

  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  // Track which participant emails are "online" (presence via realtime)
  const [onlineEmails, setOnlineEmails] = useState<Set<string>>(new Set());
  const [participantSubEstado, setParticipantSubEstado] = useState<string | null>(null);

  const [camposSolicitados, setCamposSolicitados] = useState<CampoSolicitado[]>([]);
  const hasConfiguredSignatureFields = useMemo(
    () => camposSolicitados.some(isConfiguredSignatureField),
    [camposSolicitados]
  );
  const [showCampos, setShowCampos] = useState(true);
  const [showFullscreenModal, setShowFullscreenModal] = useState(false);
  const [isViewerMaximized, setIsViewerMaximized] = useState(false);
  const [showCamposModal, setShowCamposModal] = useState(true);
  const [pageInputValue, setPageInputValue] = useState('1');

  // NEW: participation responses for filled field values
  const [participationResponses, setParticipationResponses] = useState<ParticipationResponse[]>([]);
  const [participationResponsesLoaded, setParticipationResponsesLoaded] = useState(false);
  const canSealSignedPdf =
    hasConfiguredSignatureFields ||
    (!document?.source_form_response_id && participationResponses.some((response) => response.firma_completada));
  const [selectedParticipantIndex, setSelectedParticipantIndex] = useState<number | null>(null);
  const [participantDetails, setParticipantDetails] = useState<Record<string, ParticipantDetails>>({});
  const [participantDetailsLoading, setParticipantDetailsLoading] = useState<Record<string, boolean>>({});
  const [participantDetailsErrors, setParticipantDetailsErrors] = useState<Record<string, string>>({});
  const participantDetailRequests = useRef<Partial<Record<string, Promise<void>>>>({});

  const [notes, setNotes] = useState<DocumentNote[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteContent, setNoteContent] = useState('');
  const [noteVisibilidad, setNoteVisibilidad] = useState<'privada' | 'publica'>('publica');
  const [noteSaving, setNoteSaving] = useState(false);
  // Track which participant is currently receiving a reminder email
  const [sendingReminderFor, setSendingReminderFor] = useState<string | null>(null);
  const [reminderSentFor, setReminderSentFor] = useState<Set<string>>(new Set());

  // ── Descargas tab state ────────────────────────────────────────────────────
  const [downloadingOriginal, setDownloadingOriginal] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [downloadRequiresCode, setDownloadRequiresCode] = useState(false);
  const [downloadAccessCode, setDownloadAccessCode] = useState('');
  const [unlockingDownload, setUnlockingDownload] = useState(false);
  const [nom151Data, setNom151Data] = useState<{
    id: string;
    status: string;
    verification_status: string;
    environment: 'development' | 'production' | 'sandbox' | 'unknown' | null;
    production_trusted: boolean;
    psc_name: string | null;
    nubarium_codigo_validacion: string;
    nubarium_hash: string;
    constancia_sha256: string;
    constancia_path: string;
    nubarium_request_payload?: Record<string, unknown> | null;
    nubarium_response_payload?: Record<string, unknown> | null;
    issued_at?: string | null;
    created_at: string;
  } | null>(null);
  const [nom151Polling, setNom151Polling] = useState(false);
  const [nom151Generating, setNom151Generating] = useState(false);
  const [nom151Error, setNom151Error] = useState('');
  const [nom151LookupComplete, setNom151LookupComplete] = useState(false);
  const [nom151Ready, setNom151Ready] = useState(false);
  const [nom151Blocked, setNom151Blocked] = useState(false);
  const [nom151PadesVerified, setNom151PadesVerified] = useState(false);
  const [downloadingAns, setDownloadingAns] = useState(false);
  const [downloadingNom151Pdf, setDownloadingNom151Pdf] = useState(false);

  // ── Constancia General state ───────────────────────────────────────────────
  const [downloadingConstanciaGeneral, setDownloadingConstanciaGeneral] = useState(false);
  const [downloadingAuditCertificate, setDownloadingAuditCertificate] = useState(false);
  const [downloadingMyParticipationCertificate, setDownloadingMyParticipationCertificate] =
    useState(false);
  const [cryptographicCertification, setCryptographicCertification] =
    useState<CryptographicCertification | null>(null);
  const [certificationProviderReady, setCertificationProviderReady] = useState(false);
  const [certificationProviderChecked, setCertificationProviderChecked] = useState(false);
  const [certificationProviderMissing, setCertificationProviderMissing] = useState<string[]>([]);
  const [certificationE2eEnabled, setCertificationE2eEnabled] = useState(false);
  const [certificationLoading, setCertificationLoading] = useState(false);
  const [certificationError, setCertificationError] = useState('');
  const [blockchainEvidence, setBlockchainEvidence] = useState<Record<string, any> | null>(null);
  const [blockchainEvidenceLoading, setBlockchainEvidenceLoading] = useState(false);
  const [blockchainEvidenceError, setBlockchainEvidenceError] = useState('');
  const [evidenceV2, setEvidenceV2] = useState<EvidenceV2Data | null>(null);
  const nom151DisplayError = nom151Data ? '' : nom151Error || (
    evidenceV2?.errorCode === 'NOM151_PROVIDER_NOT_CONFIGURED'
      ? 'La emisión NOM-151 requiere completar la configuración del proveedor.'
      : ''
  );
  const nom151Presentation = getNom151Presentation({
    verificationStatus: nom151Data?.verification_status,
    environment: nom151Data?.environment,
    productionTrusted: nom151Data?.production_trusted,
    processing: nom151Generating || nom151Polling,
    failed: Boolean(nom151DisplayError),
    requested: Boolean(nom151Data) || document?.estado === 'completado',
  });
  const [evidenceV2Loading, setEvidenceV2Loading] = useState(false);
  const [evidenceV2Error, setEvidenceV2Error] = useState('');
  const [evidenceResumeError, setEvidenceResumeError] = useState('');
  const [evidenceResumeLoading, setEvidenceResumeLoading] = useState(false);
  const [evidenceV2Download, setEvidenceV2Download] = useState<'xml' | 'package' | null>(null);
  const [certificationDownload, setCertificationDownload] = useState<
    | 'certificate'
    | 'package'
    | 'certified-pdf'
    | 'verification-report'
    | 'timestamp-token'
    | 'signing-certificate'
    | 'certificate-chain'
    | 'evidence-manifest'
    | null
  >(null);
  const padesUiStatus = derivePadesUiStatus(cryptographicCertification);
  const padesVerified = padesUiStatus === 'PAdES VERIFICADO';
  const nom151EvidenceStatus =
    nom151Presentation.verificationStatus === 'verified'
      ? 'valid'
      : nom151Presentation.verificationStatus === 'failed'
        ? 'invalid'
        : nom151Presentation.verificationStatus === 'pending'
          ? 'pending'
          : cryptographicCertification?.nom151Status || 'not_configured';
  const padesBtVerified =
    nom151PadesVerified ||
    (padesVerified &&
      cryptographicCertification?.padesProfile === 'PAdES-B-T' &&
      cryptographicCertification.timestampStatus === 'valid');
  const finalDeliverableAvailable =
    nom151LookupComplete && padesBtVerified && nom151Data?.verification_status === 'verified';
  const signedPdfReadyForDownload =
    Boolean(document?.sealed_pdf_path) && finalDeliverableAvailable;
  const formFinalPdfPending = Boolean(
    document?.source_form_response_id &&
      document.estado === 'completado' &&
      nom151LookupComplete &&
      !signedPdfReadyForDownload
  );
  const formStampStyle = participationResponses.find((response) => response.firma_completada)
    ?.signature_stamp_style?.trim().toUpperCase() || null;
  const formStampOmitsQr = formStampStyle === 'AC1' || formStampStyle === 'AC2';
  const auditEvidenceStatuses: Array<[string, string]> = cryptographicCertification
    ? [
        ['Integridad SHA-256', cryptographicCertification.integrityStatus],
        ['Versionado documental', cryptographicCertification.documentVersionId ? 'valid' : 'pending'],
        ['Cadena de evidencia', cryptographicCertification.sourceDocumentHash ? 'valid' : 'pending'],
        ['Firma PDF PAdES', cryptographicCertification.pdfSignatureStatus],
        ['Certificado institucional', cryptographicCertification.certificateStatus],
        [
          cryptographicCertification.timestampStatus === 'valid'
            ? 'Sello RFC 3161 externo'
            : 'Estampa RFC 3161',
          cryptographicCertification.timestampStatus || 'not_configured',
        ],
        ['Verificación independiente', cryptographicCertification.verificationStatus],
        ['Constancia NOM-151', nom151EvidenceStatus],
      ]
    : [];
  const auditArtifactsReady =
    signedPdfReadyForDownload &&
    auditEvidenceStatuses.length === 8 &&
    auditEvidenceStatuses.every(([, status]) => status === 'valid');
  const blockchainEvidenceReady = blockchainEvidence?.status === 'VERIFIED';
  const blockchainEvidenceFailed = Boolean(
    blockchainEvidenceError ||
    (blockchainEvidence &&
      [
        'SUBMISSION_FAILED',
        'UPGRADE_FAILED',
        'VERIFICATION_FAILED',
        'INVALID_PROOF',
        'STORAGE_ERROR',
      ].includes(blockchainEvidence.status))
  );
  const blockchainEvidenceStatusLabel = blockchainEvidenceReady
    ? 'Verificada'
    : blockchainEvidenceFailed
      ? 'Requiere atención'
      : blockchainEvidenceLoading
        ? 'Procesando'
        : 'Pendiente';

  const applyLegalHoldSummary = useCallback(async (response: Response | null) => {
    try {
      if (!response?.ok) throw new Error('LEGAL_HOLD_SUMMARY_FAILED');
      const payload = await response.json();
      setLegalHoldSummary({
        loaded: true,
        hasHistory: payload.hasHistory === true,
        activeCount: Number(payload.activeCount || 0),
        canCreate: payload.canCreate === true,
      });
    } catch {
      setLegalHoldSummary((current) => ({ ...current, loaded: true }));
    }
  }, []);

  const accessTabRequested = searchParams.get('tab') === 'access';
  const applyAccessSummary = useCallback(async (response: Response | null) => {
    try {
      if (!response) throw new Error('VIEW_ACCESS_SUMMARY_FAILED');
      if (!response.ok) {
        setAccessSummary({ loaded: true, enabled: false, canManage: false });
        return;
      }
      const payload = await response.json();
      setAccessSummary({
        loaded: true,
        enabled: payload.enabled === true,
        canManage: payload.canManage === true,
      });
      if (
        accessTabRequested &&
        payload.enabled === true &&
        payload.canManage === true
      ) {
        setActiveTab('access');
      }
    } catch {
      setAccessSummary((current) => ({ ...current, loaded: true }));
    }
  }, [accessTabRequested]);

  const handleLegalHoldChanged = useCallback(
    (summary: { hasHistory: boolean; activeCount: number }) => {
      setLegalHoldSummary((current) => ({ ...current, loaded: true, ...summary }));
      setDocument((current) =>
        current
          ? {
              ...current,
              legal_hold: summary.activeCount > 0,
              legal_hold_status: summary.activeCount > 0 ? 'ACTIVE' : 'RELEASED',
            }
          : current
      );
    },
    []
  );

  const handleAccessChanged = useCallback((summary: { enabled: boolean; canManage: boolean }) => {
    setAccessSummary({ loaded: true, ...summary });
  }, []);

  const handlePackageReadinessChanged = useCallback(
    (readiness: { ready: boolean; blockers: unknown[] }) => {
      setPackageReadiness((current) => ({ ...current, loaded: true, ...readiness }));
    },
    []
  );

  const refreshPackageReadiness = useCallback(async () => {
    if (!docId || !user) return;
    try {
      const response = await fetch(`/api/documentos/${encodeURIComponent(docId)}/package`, {
        headers: await apiAuthHeaders(),
        cache: 'no-store',
      });
      if (response.status === 404 || response.status === 503) {
        setPackageReadiness({ loaded: true, ready: true, hasContent: false, blockers: [] });
        return;
      }
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'PACKAGE_READINESS_FAILED');
      setPackageReadiness({
        loaded: true,
        ready: payload.data?.readiness?.ready !== false,
        hasContent:
          (payload.data?.resources?.length || 0) > 0 ||
          (payload.data?.requirements?.length || 0) > 0,
        blockers: payload.data?.readiness?.blockers || [],
      });
    } catch {
      setPackageReadiness({ loaded: true, ready: true, hasContent: false, blockers: [] });
    }
  }, [docId, user]);

  useEffect(() => {
    if (embedded) return;
    const timer = window.setTimeout(() => void refreshPackageReadiness(), 0);
    return () => window.clearTimeout(timer);
  }, [embedded, refreshPackageReadiness]);

  const refreshLuciaAvailability = useCallback(async () => {
    const workspaceId = document?.workspace_id;
    if (!docId || !user || document?.estado !== 'completado' || !workspaceId) {
      setLuciaAvailability({ loaded: true, enabled: false });
      return;
    }

    setLuciaAvailability({ loaded: false, enabled: false });
    try {
      const response = await fetch(
        `/api/ai/document-intelligence/${encodeURIComponent(docId)}?workspaceId=${encodeURIComponent(workspaceId)}`,
        {
          headers: await apiAuthHeaders(),
          cache: 'no-store',
        }
      );
      const payload = await response.json().catch(() => null);
      setLuciaAvailability({
        loaded: true,
        enabled: response.ok && payload?.features?.contractual === true,
      });
    } catch {
      setLuciaAvailability({ loaded: true, enabled: false });
    }
  }, [docId, document?.estado, document?.workspace_id, user]);

  useEffect(() => {
    if (embedded) return;
    const timer = window.setTimeout(() => void refreshLuciaAvailability(), 0);
    return () => window.clearTimeout(timer);
  }, [embedded, refreshLuciaAvailability]);

  useEffect(() => {
    if (!luciaAvailability.loaded || luciaAvailability.enabled || activeTab !== 'lucia') return;
    const timer = window.setTimeout(() => setActiveTab('details'), 0);
    return () => window.clearTimeout(timer);
  }, [activeTab, luciaAvailability]);

  useEffect(() => {
    if (!legalHoldSummary.loaded) return;
    const requested = searchParams.get('tab') === 'legal-hold';
    const activation = searchParams.get('action') === 'activate' && legalHoldSummary.canCreate;
    if (requested && (legalHoldSummary.hasHistory || activation)) setActiveTab('legal-hold');
  }, [legalHoldSummary, searchParams]);

  useEffect(() => {
    if (document?.source_form_response_id && searchParams.get('tab') === 'form-origin') {
      setActiveTab('form-origin');
    }
  }, [document?.source_form_response_id, searchParams]);

  useEffect(() => {
    if (!docId || document?.estado !== 'completado') return;
    let active = true;
    const load = async () => {
      if (active) {
        setBlockchainEvidenceLoading(true);
        setBlockchainEvidenceError('');
      }
      try {
        const response = await fetch(`/api/documents/${docId}/blockchain-evidence`, {
          headers: await apiAuthHeaders(),
          cache: 'no-store',
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          throw new Error(payload?.error || 'No se pudo consultar la evidencia blockchain.');
        }
        if (active) {
          setBlockchainEvidence((await response.json()).evidence || null);
          setBlockchainEvidenceError('');
        }
      } catch {
        if (active) setBlockchainEvidenceError('No se pudo consultar la evidencia blockchain.');
      } finally {
        if (active) setBlockchainEvidenceLoading(false);
      }
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [docId, document?.estado]);

  const resumeEvidenceFinalization = useCallback(async () => {
    if (!docId || evidenceResumeLoading) return;
    setEvidenceResumeLoading(true);
    setEvidenceResumeError('');
    try {
      const response = await fetch(`/api/documentos/${encodeURIComponent(docId)}/evidence`, {
        method: 'POST',
        headers: await apiAuthHeaders(),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || 'No se pudo reanudar la preparación de evidencia.');
      }
    } catch (error) {
      setEvidenceResumeError(
        error instanceof Error ? error.message : 'No se pudo reanudar la preparación de evidencia.'
      );
    } finally {
      setEvidenceResumeLoading(false);
    }
  }, [docId, evidenceResumeLoading]);

  useEffect(() => {
    if (!docId || document?.estado !== 'completado') return;
    let active = true;
    const load = async () => {
      setEvidenceV2Loading(true);
      try {
        const response = await fetch(`/api/documentos/${encodeURIComponent(docId)}/evidence`, {
          headers: await apiAuthHeaders(),
          cache: 'no-store',
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error || 'No se pudo consultar la evidencia.');
        if (active) {
          setEvidenceV2(payload || null);
          setEvidenceV2Error('');
        }
      } catch (error) {
        if (active)
          setEvidenceV2Error(
            error instanceof Error ? error.message : 'No se pudo consultar la evidencia.'
          );
      } finally {
        if (active) setEvidenceV2Loading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 8_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [docId, document?.estado]);

  useEffect(() => {
    if (
      !docId ||
      document?.estado !== 'completado' ||
      document.additional_access_level ||
      user?.id !== document.owner_id ||
      evidenceV2?.packageAvailable ||
      evidenceResumeLoading
    )
      return;
    const finalization = evidenceV2?.finalization;
    const delay = evidenceResumeDelay(finalization);
    if (delay === null || !finalization) return;
    const attemptKey = `${docId}:${finalization.state}:${finalization.attemptCount}:${finalization.nextAttemptAt}`;
    if (evidenceResumeAttemptsRef.current.has(attemptKey)) return;
    const timer = window.setTimeout(() => {
      if (evidenceResumeAttemptsRef.current.has(attemptKey)) return;
      evidenceResumeAttemptsRef.current.add(attemptKey);
      void resumeEvidenceFinalization();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [
    docId,
    document?.estado,
    document?.additional_access_level,
    document?.owner_id,
    user?.id,
    evidenceV2?.packageAvailable,
    evidenceV2?.finalization?.state,
    evidenceV2?.finalization?.attemptCount,
    evidenceV2?.finalization?.nextAttemptAt,
    evidenceResumeLoading,
    resumeEvidenceFinalization,
  ]);

  const downloadEvidenceV2 = useCallback(
    async (kind: 'xml' | 'package') => {
      if (!docId) return;
      setEvidenceV2Download(kind);
      try {
        const response = await fetch(
          `/api/documentos/${encodeURIComponent(docId)}/evidence/${kind}`,
          { headers: await apiAuthHeaders() }
        );
        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          throw new Error(payload?.error || 'No fue posible descargar la evidencia.');
        }
        const url = URL.createObjectURL(await response.blob());
        const anchor = window.document.createElement('a');
        anchor.href = url;
        anchor.download =
          kind === 'xml'
            ? `evidencia-${evidenceV2?.technical?.packageId || docId}.xml`
            : `paquete-evidencia-${evidenceV2?.technical?.packageId || docId}.zip`;
        window.document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      } catch (error) {
        setEvidenceV2Error(
          error instanceof Error ? error.message : 'No fue posible descargar la evidencia.'
        );
      } finally {
        setEvidenceV2Download(null);
      }
    },
    [docId, evidenceV2?.technical?.packageId]
  );

  useEffect(() => {
    if (!document?.id) return;

    const requestedArchivo = new URLSearchParams(window.location.search).get('archivo');
    const requestedVariant =
      document.additional_access_level || (requestedArchivo !== 'original' && finalDeliverableAvailable)
        ? 'certified'
        : 'original';
    const nextFileUrl = `/api/documentos/${encodeURIComponent(document.id)}/viewer-file?variant=${requestedVariant}`;

    const variantFrame = window.requestAnimationFrame(() => {
      setDocument((current) =>
        current && current.file_url !== nextFileUrl
          ? { ...current, file_url: nextFileUrl }
          : current
      );
    });
    return () => window.cancelAnimationFrame(variantFrame);
  }, [document?.id, document?.additional_access_level, finalDeliverableAvailable]);

  useEffect(() => {
    if (!document?.id || !document.source_form_response_id) return;
    let active = true;
    const load = async () => {
      setFormResponseSummary(null);
      setFormResponseLoading(true);
      setFormResponseError('');
      try {
        const response = await fetch(
          `/api/documentos/${encodeURIComponent(document.id)}/form-response`,
          { headers: await apiAuthHeaders(), cache: 'no-store' }
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'No se pudo consultar el formulario.');
        if (active) setFormResponseSummary(payload as FormResponseSummary);
      } catch (error) {
        if (active) setFormResponseError(
          error instanceof Error ? error.message : 'No se pudo consultar el formulario.'
        );
      } finally {
        if (active) setFormResponseLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [document?.id, document?.source_form_response_id]);

  // ── Signed PDF state ───────────────────────────────────────────────────────
  const [downloadingSignedPdf, setDownloadingSignedPdf] = useState(false);
  const [signedPdfError, setSignedPdfError] = useState('');
  const [publicVerificationOrigin, setPublicVerificationOrigin] = useState('');
  const [publicVerificationPath, setPublicVerificationPath] = useState('');
  const [publicUrlCopied, setPublicUrlCopied] = useState(false);

  const artifactGenerationAttemptsRef = useRef<Set<string>>(new Set());
  const evidenceResumeAttemptsRef = useRef<Set<string>>(new Set());
  const signatureStampGenerationRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const originFrame = window.requestAnimationFrame(() => {
      setPublicVerificationOrigin(window.location.origin);
    });
    return () => window.cancelAnimationFrame(originFrame);
  }, []);

  useEffect(() => {
    if (embedded || !document?.id || document.estado !== 'completado' || !document.es_publico) {
      const clearFrame = window.requestAnimationFrame(() => setPublicVerificationPath(''));
      return () => window.cancelAnimationFrame(clearFrame);
    }
    const storageKey = `docubox-public-verification:${document.id}`;
    const storedPath = window.localStorage.getItem(storageKey);
    if (storedPath?.startsWith('/v/')) {
      const restoreFrame = window.requestAnimationFrame(() =>
        setPublicVerificationPath(storedPath)
      );
      return () => window.cancelAnimationFrame(restoreFrame);
    }
    let active = true;
    const issueLink = async () => {
      const linkSupabase = createClient();
      const {
        data: { session },
      } = await linkSupabase.auth.getSession();
      if (!session?.access_token) return;
      const response = await fetch('/api/public/v1/verifications/link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ documentId: document.id }),
      });
      const data = await response.json();
      if (!response.ok || !data.path || !active) return;
      window.localStorage.setItem(storageKey, data.path);
      setPublicVerificationPath(data.path);
    };
    issueLink().catch((error) => console.error('No fue posible emitir el enlace publico:', error));
    return () => {
      active = false;
    };
  }, [document?.es_publico, document?.estado, document?.id, embedded]);

  const publicVerificationUrl = useMemo(() => {
    if (!publicVerificationPath || !publicVerificationOrigin) return '';
    return `${publicVerificationOrigin}${publicVerificationPath}`;
  }, [publicVerificationOrigin, publicVerificationPath]);

  const copyPublicVerificationUrl = useCallback(async () => {
    if (!publicVerificationUrl) return;

    try {
      await navigator.clipboard.writeText(publicVerificationUrl);
      setPublicUrlCopied(true);
      window.setTimeout(() => setPublicUrlCopied(false), 1800);
    } catch (error) {
      console.error('No fue posible copiar el enlace público:', error);
    }
  }, [publicVerificationUrl]);

  // ── Activity logger helper ─────────────────────────────────────────────────
  const logActivity = useCallback(
    async (action: string, category: string, details?: Record<string, unknown>) => {
      if (!docId || !user) return;
      try {
        const supabase = createClient();
        const actorNombre =
          user.user_metadata?.full_name || user.user_metadata?.nombre || user.email || 'Usuario';
        await supabase.from('document_activity_log').insert({
          documento_id: docId,
          actor_id: user.id,
          actor_nombre: actorNombre,
          actor_email: user.email || '',
          action,
          category,
          details: details || null,
        });
      } catch (err) {
        // Non-blocking: activity logging should never break the main flow
        console.warn('[activity-log] Error logging activity:', err);
      }
    },
    [docId, user]
  );

  const loadCryptographicCertification = useCallback(async () => {
    if (!docId || document?.estado !== 'completado') return;
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const response = await fetch(`/api/documents/${docId}/certifications`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error || 'No fue posible consultar la certificación.');
      setCryptographicCertification(payload.certification || null);
      setCertificationProviderReady(Boolean(payload.providerStatus?.ready));
      setCertificationProviderMissing(
        Array.isArray(payload.providerStatus?.missing)
          ? Array.from(
              new Set<string>(
                payload.providerStatus.missing.filter(
                  (entry: unknown) => typeof entry === 'string'
                ) as string[]
              )
            )
          : []
      );
      setCertificationE2eEnabled(payload.e2eEnabled === true);
      setCertificationProviderChecked(true);
      setCertificationError('');
    } catch (error) {
      setCertificationProviderChecked(true);
      setCertificationError(
        error instanceof Error ? error.message : 'No fue posible consultar la certificación.'
      );
    }
  }, [docId, document?.estado]);

  useEffect(() => {
    const certificationFrame = window.requestAnimationFrame(() => {
      void loadCryptographicCertification();
    });
    return () => window.cancelAnimationFrame(certificationFrame);
  }, [loadCryptographicCertification]);

  useEffect(() => {
    if (
      !docId ||
      !document?.source_form_response_id ||
      document.estado !== 'completado' ||
      signedPdfReadyForDownload
    ) return;
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = async () => {
      attempts += 1;
      try {
        const response = await fetch(`/api/documentos/obtener?id=${encodeURIComponent(docId)}`, {
          headers: await apiAuthHeaders(),
          cache: 'no-store',
        });
        if (response.ok) {
          const payload = await response.json();
          const sealedPath = String(payload?.data?.sealed_pdf_path || '');
          if (!cancelled && sealedPath) {
            setDocument((current) =>
              current && current.id === docId && current.sealed_pdf_path !== sealedPath
                ? { ...current, sealed_pdf_path: sealedPath }
                : current
            );
          }
        }
        if (!cancelled && attempts % 3 === 0) void loadCryptographicCertification();
      } catch {
        // A transient status request must not interrupt the viewer.
      } finally {
        if (!cancelled && attempts < 120) timer = setTimeout(refresh, 5000);
      }
    };
    timer = setTimeout(refresh, 5000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [apiAuthHeaders, docId, document?.source_form_response_id, document?.estado, signedPdfReadyForDownload, loadCryptographicCertification]);

  const generateCryptographicCertification = useCallback(async () => {
    if (!docId) return;
    if (!certificationE2eEnabled) {
      setCertificationError(
        'La certificacion criptografica integral esta deshabilitada en este entorno.'
      );
      return;
    }
    setCertificationLoading(true);
    setCertificationError('');
    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('La sesión no está disponible.');
      const response = await fetch(`/api/documents/${docId}/certifications`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          'Idempotency-Key': crypto.randomUUID(),
        },
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error || 'No fue posible generar la certificación.');
      setCryptographicCertification(payload.certification || null);
      await logActivity('certificacion_criptografica_generada', 'cumplimiento', {
        certification_uuid: payload.certification?.certificationUuid,
        status: payload.certification?.status,
      });
    } catch (error) {
      setCertificationError(
        error instanceof Error ? error.message : 'No fue posible generar la certificación.'
      );
      await loadCryptographicCertification();
    } finally {
      setCertificationLoading(false);
    }
  }, [certificationE2eEnabled, docId, loadCryptographicCertification, logActivity]);

  const downloadCertificationArtifact = useCallback(
    async (
      kind:
        | 'certificate'
        | 'package'
        | 'certified-pdf'
        | 'verification-report'
        | 'timestamp-token'
        | 'signing-certificate'
        | 'certificate-chain'
        | 'evidence-manifest'
    ) => {
      if (!docId || !cryptographicCertification?.certificationUuid) return;
      if (!auditArtifactsReady) {
        setCertificationError('Las descargas estarán disponibles cuando todas las verificaciones, incluida NOM-151, estén completas.');
        return;
      }
      setCertificationDownload(kind);
      setCertificationError('');
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error('La sesión no está disponible.');
        const directArtifact =
          kind === 'certificate' || kind === 'package' || kind === 'certified-pdf';
        const response = await fetch(
          directArtifact
            ? `/api/documents/${docId}/certifications/${cryptographicCertification.certificationUuid}/${kind}`
            : `/api/documents/${docId}/certifications/${cryptographicCertification.certificationUuid}/artifacts/${kind}`,
          { headers: { Authorization: `Bearer ${session.access_token}` } }
        );
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error || 'No fue posible descargar el archivo.');
        }
        const blob = await response.blob();
        const disposition = response.headers.get('content-disposition') || '';
        const matchedName = disposition.match(/filename="([^"]+)"/i)?.[1];
        const fallbackNames = {
          certificate: `constancia_integridad_${document?.documento_id || docId}.pdf`,
          package: `paquete_certificacion_${document?.documento_id || docId}.zip`,
          'certified-pdf': `documento_certificado_${document?.documento_id || docId}.pdf`,
          'verification-report': `reporte_verificacion_${document?.documento_id || docId}.json`,
          'timestamp-token': `estampa_rfc3161_${document?.documento_id || docId}.tsr`,
          'signing-certificate': `certificado_firmante_${document?.documento_id || docId}.pem`,
          'certificate-chain': `cadena_certificados_${document?.documento_id || docId}.pem`,
          'evidence-manifest': `manifiesto_evidencia_${document?.documento_id || docId}.json`,
        };
        const url = URL.createObjectURL(blob);
        const anchor = window.document.createElement('a');
        anchor.href = url;
        anchor.download = matchedName || fallbackNames[kind];
        anchor.style.display = 'none';
        window.document.body.appendChild(anchor);
        anchor.click();
        window.document.body.removeChild(anchor);
        URL.revokeObjectURL(url);
        await logActivity('certificacion_criptografica_descargada', 'cumplimiento', {
          artifact: kind,
        });
      } catch (error) {
        setCertificationError(
          error instanceof Error ? error.message : 'No fue posible descargar el archivo.'
        );
      } finally {
        setCertificationDownload(null);
      }
    },
    [auditArtifactsReady, cryptographicCertification, docId, document, logActivity]
  );

  // ── NOM-151 polling (only when completado) ─────────────────────────────────
  useEffect(() => {
    if (actionTab === 'permisos' || !docId || document?.estado !== 'completado') return;
    let cancelled = false;
    let pollTimeout: ReturnType<typeof setTimeout> | null = null;
    let pollAttempts = 0;
    const maxPollAttempts = document.source_form_response_id ? 120 : 24;
    const fetchNom151 = async (): Promise<boolean> => {
      try {
        // Use API route that queries nom151_constancias_doc (references documentos.id)
        const res = await fetch(`/api/nom151/constancia?documento_id=${docId}`, {
          headers: await apiAuthHeaders(),
          cache: 'no-store',
        });
        if (res.ok) {
          const json = await res.json();
          if (!cancelled) {
            if (json.data && json.verified) {
              setNom151Data(json.data ?? null);
              setNom151Error('');
              setNom151Polling(false);
            } else {
              setNom151Data(null);
              setNom151Polling(Boolean(json.processing));
              setNom151Error(
                json.failed || json.data
                  ? String(
                      json.message || 'La constancia NOM-151 no superó la verificación técnica.'
                    )
                  : ''
              );
            }
            setNom151Ready(Boolean(json.ready));
            setNom151Blocked(Boolean(json.blocked));
            setNom151PadesVerified(Boolean(json.pades_verified));
            setNom151LookupComplete(true);
          }
          return Boolean((json.data && json.verified) || json.failed);
        } else if (!cancelled) {
          setNom151Polling(false);
          setNom151Error(
            res.status === 401
              ? 'Tu sesión expiró. Inicia sesión para consultar la certificación.'
              : 'No se pudo consultar el estado de la constancia NOM-151.'
          );
          setNom151LookupComplete(true);
        }
      } catch {
        if (!cancelled) {
          setNom151Polling(false);
          setNom151Error('No se pudo consultar el estado de la constancia NOM-151.');
          setNom151LookupComplete(true);
        }
      }
      return false;
    };

    const pollNom151 = async () => {
      pollAttempts += 1;
      const terminal = await fetchNom151();
      if (!cancelled && !terminal && pollAttempts < maxPollAttempts) {
        pollTimeout = setTimeout(pollNom151, 5000);
      }
    };

    const lookupFrame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      setNom151LookupComplete(false);
      void pollNom151();
    });
    const refreshOnReturn = () => {
      if (!cancelled && window.document.visibilityState === 'visible') void fetchNom151();
    };
    window.addEventListener('focus', refreshOnReturn);
    window.document.addEventListener('visibilitychange', refreshOnReturn);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', refreshOnReturn);
      window.document.removeEventListener('visibilitychange', refreshOnReturn);
      window.cancelAnimationFrame(lookupFrame);
      if (pollTimeout) clearTimeout(pollTimeout);
    };
  }, [actionTab, apiAuthHeaders, docId, document?.estado, document?.source_form_response_id]);

  // ── Download original PDF ──────────────────────────────────────────────────
  const downloadOriginalDocument = useCallback(async () => {
    if (!docId) return;
    setDownloadingOriginal(true);
    setDownloadError('');
    try {
      const response = await fetch(
        `/api/documentos/${encodeURIComponent(docId)}/viewer-file?variant=original&download=1`,
        { headers: await apiAuthHeaders() }
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        if (response.status === 423 || payload?.code === 'ACCESS_CODE_REQUIRED') {
          setDownloadRequiresCode(true);
          return;
        }
        throw new Error(payload?.error || 'No se pudo descargar el archivo.');
      }
      const blob = await response.blob();

      const url = URL.createObjectURL(blob);
      const a = window.document.createElement('a');
      a.href = url;
      const pdfName = (document?.nombre || 'documento').replace(/\.pdf$/i, '') + '.pdf';
      a.download = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/i)?.[1] || pdfName;
      a.style.display = 'none';
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'No se pudo descargar el archivo.');
    } finally {
      setDownloadingOriginal(false);
    }
  }, [apiAuthHeaders, docId, document?.nombre]);

  const unlockDownload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!downloadAccessCode || unlockingDownload) return;
    setUnlockingDownload(true);
    setDownloadError('');
    try {
      const response = await fetch(`/api/documentos/${encodeURIComponent(docId)}/view-access/unlock`, {
        method: 'POST',
        headers: await apiAuthHeaders(true),
        body: JSON.stringify({ code: downloadAccessCode }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'No fue posible validar el código.');
      setDownloadAccessCode('');
      setDownloadRequiresCode(false);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : 'No fue posible validar el código.');
    } finally {
      setUnlockingDownload(false);
    }
  };

  // ── Download .asn1 NOM-151 file ───────────────────────────────────────────
  const downloadAnsFile = useCallback(async () => {
    if (!docId || !nom151Data?.constancia_path) return;
    setDownloadingAns(true);
    try {
      const response = await fetch(
        `/api/nom151/download?documento_id=${encodeURIComponent(docId)}`,
        { headers: await apiAuthHeaders() }
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || 'Archivo .asn1 no disponible.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = `constancia-nom151-${docId.slice(0, 8)}.asn1`;
      a.style.display = 'none';
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error descargando .asn1:', err);
      toast.error(err instanceof Error ? err.message : 'No fue posible descargar el archivo .asn1.');
    } finally {
      setDownloadingAns(false);
    }
  }, [apiAuthHeaders, docId, nom151Data?.constancia_path]);

  // ── Download signed PDF (with certification elements, readable in Acrobat) ─
  const downloadSignedPdf = useCallback(async () => {
    if (!docId) return;
    if (!document?.sealed_pdf_path) {
      toast.info(
        'El PDF firmado todavía se está preparando. La descarga se habilitará cuando el cierre del documento termine y su huella se valide.'
      );
      return;
    }
    if (!document.additional_access_level && !padesBtVerified) {
      toast.info(
        'La descarga certificada estará disponible cuando la firma PAdES-B-T del PDF termine su verificación técnica.'
      );
      return;
    }
    if (!document.additional_access_level && !finalDeliverableAvailable) {
      toast.info('El PDF final estará disponible cuando la constancia NOM-151 esté emitida y verificada. Puedes descargar el documento original mientras tanto.');
      return;
    }
    setDownloadingSignedPdf(true);
    setDownloadError('');
    try {
      const response = await fetch(
        `/api/documentos/${encodeURIComponent(docId)}/viewer-file?variant=certified&download=1`,
        { headers: await apiAuthHeaders() }
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        if (response.status === 423 || payload?.code === 'ACCESS_CODE_REQUIRED') {
          setDownloadRequiresCode(true);
          return;
        }
        throw new Error(payload?.error || 'No se pudo descargar el PDF firmado.');
      }
      const blob = await response.blob();

      // Ensure we force download (not open in browser) by using octet-stream
      const downloadBlob =
        blob.type === 'application/pdf'
          ? new Blob([await blob.arrayBuffer()], { type: 'application/octet-stream' })
          : blob;

      // Sanitize filename: remove characters that cause issues in some browsers
      const safeName = (document?.nombre || 'documento')
        .replace(/[<>:"/\\|?*]/g, '_')
        .replace(/\s+/g, '_')
        .slice(0, 100);

      const url = URL.createObjectURL(downloadBlob);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = `${safeName}_firmado.pdf`;
      a.style.display = 'none';
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'No se pudo descargar el PDF firmado.');
    } finally {
      setDownloadingSignedPdf(false);
    }
  }, [apiAuthHeaders, docId, document?.nombre, document?.sealed_pdf_path, document?.additional_access_level, finalDeliverableAvailable, padesBtVerified]);

  // ── Generate NOM-151 constancia via Nubarium ───────────────────────────────
  const generateNom151 = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!docId || nom151Generating) return;
      setNom151Generating(true);
      setNom151Error('');
      try {
        const res = await fetch(`/api/documentos/${docId}/evidence`, {
          method: 'POST',
          headers: await apiAuthHeaders(),
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          const constanciaRes = await fetch(`/api/nom151/constancia?documento_id=${docId}`, {
            headers: await apiAuthHeaders(),
            cache: 'no-store',
          });
          if (constanciaRes.ok) {
            const constanciaJson = await constanciaRes.json();
            setNom151Data(constanciaJson.verified ? (constanciaJson.data ?? null) : null);
            setNom151Ready(Boolean(constanciaJson.ready));
            setNom151Blocked(Boolean(constanciaJson.blocked));
            setNom151PadesVerified(Boolean(constanciaJson.pades_verified));
            setNom151Polling(Boolean(constanciaJson.processing));
          }
        } else {
          const errMsg = String(json.error || 'No fue posible finalizar la evidencia del documento.');
          console.error('[nom151] Error generando:', errMsg);
          setNom151Error(errMsg);
          if (!options?.silent) toast.error(`Error generando NOM-151: ${errMsg}`);
        }
      } catch (err) {
        console.error('[nom151] Error:', err);
        const message = 'No fue posible generar la constancia NOM-151. Intenta de nuevo.';
        setNom151Error(message);
        if (!options?.silent) toast.error(message);
      } finally {
        setNom151Generating(false);
      }
    },
    [apiAuthHeaders, docId, nom151Generating]
  );

  // ── Download NOM-151 info PDF (request/response data) ─────────────────────
  const downloadNom151InfoPdf = useCallback(async () => {
    if (!nom151Data) return;
    setDownloadingNom151Pdf(true);
    try {
      const reqPayload = nom151Data.nubarium_request_payload as Record<string, unknown> | null;
      const respPayload = nom151Data.nubarium_response_payload as Record<string, unknown> | null;

      const fechaEmisionRaw = new Date(nom151Data.created_at);
      const fechaEmision = fechaEmisionRaw.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

      const htmlContent = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Constancia NOM-151 — ${document?.nombre || docId}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Google Sans', 'Google Sans Text', 'Segoe UI', Arial, sans-serif; font-size: 10px; color: #1a1a2e; background: #fff; padding: 0; }
  .page { max-width: 800px; margin: 0 auto; padding: 32px 36px; }
  .header { background: linear-gradient(135deg, #0a1628 0%, #1a2d4a 100%); color: white; padding: 20px 24px; border-radius: 8px 8px 0 0; margin-bottom: 0; }
  .header-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  .header h1 { font-size: 15px; font-weight: 700; letter-spacing: 0.5px; }
  .header-subtitle { font-size: 9px; color: #b0c4de; margin-top: 2px; }
  .header-badge { background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3); border-radius: 4px; padding: 4px 10px; font-size: 9px; font-weight: 700; letter-spacing: 1px; color: #e0eaff; }
  .summary-bar { display: grid; grid-template-columns: 1fr 1fr 1fr; background: #f0f4ff; border: 1px solid #c8d8f0; border-top: none; }
  .summary-cell { padding: 10px 14px; border-right: 1px solid #c8d8f0; }
  .summary-cell:last-child { border-right: none; }
  .summary-label { font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #5a6a8a; margin-bottom: 3px; }
  .summary-value { font-size: 11px; font-weight: 700; color: #1a2d4a; font-family: monospace; }
  .section { margin-top: 16px; border: 1px solid #dde4f0; border-radius: 6px; overflow: hidden; }
  .section-header { background: #f5f7fc; padding: 8px 14px; border-bottom: 1px solid #dde4f0; display: flex; align-items: center; gap: 8px; }
  .section-icon { font-size: 13px; }
  .section-title { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #2a3a5a; }
  .section-body { padding: 0; }
  .row { display: flex; align-items: flex-start; border-bottom: 1px solid #f0f2f8; }
  .row:last-child { border-bottom: none; }
  .label { width: 200px; min-width: 200px; padding: 7px 14px; font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #5a6a8a; background: #fafbfe; border-right: 1px solid #f0f2f8; }
  .value { flex: 1; padding: 7px 14px; font-size: 10px; color: #1a2d4a; word-break: break-all; }
  .mono { font-family: 'Courier New', monospace; font-size: 9px; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 8px; font-weight: 700; letter-spacing: 0.5px; }
  .badge-green { background: #d1fae5; color: #065f46; }
  .firmante-row { padding: 8px 14px; border-bottom: 1px solid #f0f2f8; }
  .firmante-row:last-child { border-bottom: none; }
  .firmante-name { font-size: 10px; font-weight: 700; color: #1a2d4a; margin-bottom: 3px; }
  .firmante-detail { font-size: 9px; color: #5a6a8a; }
  .legal-box { margin-top: 16px; background: #f0f4ff; border: 1px solid #c8d8f0; border-radius: 6px; padding: 12px 16px; }
  .legal-title { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #2a3a5a; margin-bottom: 6px; }
  .legal-text { font-size: 9px; color: #3a4a6a; line-height: 1.5; }
  .footer { margin-top: 20px; padding-top: 12px; border-top: 1px solid #dde4f0; display: flex; justify-content: space-between; align-items: center; }
  .footer-brand { font-size: 9px; font-weight: 700; color: #2a3a5a; }
  .footer-ts { font-size: 8px; color: #8a9ab8; font-family: monospace; }
  .verify-box { margin-top: 12px; background: #fdf4ff; border: 1px solid #e9d5ff; border-radius: 6px; padding: 10px 14px; display: flex; align-items: center; gap: 10px; }
  .verify-icon { font-size: 18px; }
  .verify-text { font-size: 9px; color: #5b21b6; }
  .verify-url { font-size: 9px; font-weight: 700; color: #7c3aed; font-family: monospace; }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { padding: 16px 20px; }
    .no-print { display: none !important; }
  }
</style>
</head>
<body>
<div class="page">
  <div class="header">
    <div class="header-top">
      <div>
        <h1>DOCUBOX — Constancia NOM-151-SCFI-2016</h1>
        <div class="header-subtitle">Proveedor de Servicios de Certificación · Secretaría de Economía · México</div>
      </div>
      <div class="header-badge">NOM-151</div>
    </div>
  </div>
  <div class="summary-bar">
    <div class="summary-cell">
      <div class="summary-label">Código de Validación</div>
      <div class="summary-value">${nom151Data.nubarium_codigo_validacion}</div>
    </div>
    <div class="summary-cell">
      <div class="summary-label">Fecha de Emisión</div>
      <div class="summary-value">${fechaEmision}</div>
    </div>
    <div class="summary-cell">
      <div class="summary-label">Estatus</div>
      <div class="summary-value"><span class="badge badge-green">${respPayload?.estatus || 'OK'}</span></div>
    </div>
  </div>

  <div class="section">
    <div class="section-header"><span class="section-icon">📄</span><span class="section-title">Información del Documento</span></div>
    <div class="section-body">
      <div class="row"><div class="label">Nombre del Documento</div><div class="value">${document?.nombre || '—'}</div></div>
      <div class="row"><div class="label">ID del Documento</div><div class="value mono">${docId}</div></div>
      <div class="row"><div class="label">Estado</div><div class="value"><span class="badge badge-green">COMPLETADO</span></div></div>
      <div class="row"><div class="label">Hash SHA-256 del PDF</div><div class="value mono">${reqPayload?.pdf_sha256 || '—'}</div></div>
      <div class="row"><div class="label">Tamaño del PDF</div><div class="value">${reqPayload?.pdf_size_bytes ? Number(reqPayload.pdf_size_bytes).toLocaleString() + ' bytes' : '—'}</div></div>
      <div class="row"><div class="label">Fecha de Emisión Constancia</div><div class="value">${fechaEmision}</div></div>
    </div>
  </div>

  <div class="section">
    <div class="section-header"><span class="section-icon">📤</span><span class="section-title">Solicitud enviada al PSC</span></div>
    <div class="section-body">
      <div class="row"><div class="label">Servicio</div><div class="value">Servicio de certificación integrado con Docubox</div></div>
    </div>
  </div>

  <div class="section">
    <div class="section-header"><span class="section-icon">📥</span><span class="section-title">Respuesta recibida del PSC</span></div>
    <div class="section-body">
      <div class="row"><div class="label">Código de Validación</div><div class="value mono">${nom151Data.nubarium_codigo_validacion}</div></div>
      <div class="row"><div class="label">Hash de la respuesta</div><div class="value mono">${nom151Data.nubarium_hash}</div></div>
      <div class="row"><div class="label">Estatus</div><div class="value"><span class="badge badge-green">${respPayload?.estatus || 'OK'}</span></div></div>
      <div class="row"><div class="label">Clave Mensaje</div><div class="value">${respPayload?.claveMensaje ?? 0} (0 = éxito)</div></div>
      <div class="row"><div class="label">Hash SHA-256 Constancia .asn1</div><div class="value mono">${nom151Data.constancia_sha256}</div></div>
      <div class="row"><div class="label">URL de Verificación</div><div class="value mono">https://validatuconstancia.pscworld.com/</div></div>
    </div>
  </div>

  <div class="section">
    <div class="section-header"><span class="section-icon">🔐</span><span class="section-title">Integridad Criptográfica</span></div>
    <div class="section-body">
      <div class="row"><div class="label">Norma Aplicable</div><div class="value">NOM-151-SCFI-2016</div></div>
      <div class="row"><div class="label">PSC acreditado</div><div class="value">${nom151Data.psc_name || 'Proveedor de Servicios de Certificación'} — Secretaría de Economía</div></div>
      <div class="row"><div class="label">Algoritmo Hash</div><div class="value">SHA-256</div></div>
      <div class="row"><div class="label">Tipo de Constancia</div><div class="value">Conservación de Mensajes de Datos (.asn1)</div></div>
    </div>
  </div>

  <div class="verify-box">
    <div class="verify-icon">🔍</div>
    <div>
      <div class="verify-text">Verifica la validez de esta constancia en el portal del PSC:</div>
      <div class="verify-url">https://validatuconstancia.pscworld.com/</div>
    </div>
  </div>

  <div class="legal-box">
    <div class="legal-title">Fundamento Legal</div>
    <div class="legal-text">Esta constancia acredita la conservación del mensaje de datos conforme a la NOM-151-SCFI-2016 emitida por la Secretaría de Economía. El archivo .asn1 contiene el sello de tiempo y la firma del PSC acreditado, garantizando la integridad e inalterabilidad del documento electrónico. Válido conforme a los Arts. 89-97 del Código de Comercio de México y la Ley de Firma Electrónica Avanzada (LFEA).</div>
  </div>

  <div class="footer">
    <div class="footer-brand">DOCUBOX · https://docubox.mx</div>
    <div class="footer-ts">Generado: ${new Date().toISOString()}</div>
  </div>
  <div class="no-print" style="margin-top:24px;text-align:center;">
    <button onClick="window.print()" style="padding:10px 28px;background:#0a1628;color:white;border:none;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer;">Imprimir / Guardar como PDF</button>
  </div>
</div>
<script>window.onload = function(){ window.print(); }</script>
</body>
</html>`;

      // Direct download as HTML file (no preview window)
      let blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = `constancia_nom151_${docId?.slice(0, 8) || 'doc'}.html`;
      a.style.display = 'none';
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error generando PDF NOM-151:', err);
    } finally {
      setDownloadingNom151Pdf(false);
    }
  }, [nom151Data, document?.nombre, docId]);

  // ── Download Constancia General de Firma Electrónica ──────────────────────
  const downloadNom151Pdf = useCallback(async () => {
    if (!docId || !nom151Data) return;

    setDownloadingNom151Pdf(true);
    try {
      const response = await fetch(`/api/nom151/pdf?documento_id=${encodeURIComponent(docId)}`, {
        headers: await apiAuthHeaders(),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || 'No fue posible generar la constancia NOM-151.');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = `constancia-nom151-${docId.slice(0, 8)}.pdf`;
      anchor.style.display = 'none';
      window.document.body.appendChild(anchor);
      anchor.click();
      window.document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error generando constancia NOM-151:', error);
      toast.error(
        error instanceof Error ? error.message : 'No fue posible generar la constancia NOM-151.'
      );
    } finally {
      setDownloadingNom151Pdf(false);
    }
  }, [docId, nom151Data]);

  const downloadConstanciaGeneral = useCallback(async () => {
    if (!document || document.estado !== 'completado') return;
    setDownloadingConstanciaGeneral(true);
    try {
      const folioId = `DBX-GEN-${new Date().getFullYear()}-${docId?.slice(0, 8).toUpperCase() || '00000000'}`;
      const fechaCompletado = document.fecha_completado
        ? new Date(document.fecha_completado).toISOString()
        : new Date(document.updated_at || '').toISOString();
      const fechaCreado = document.created_at ? new Date(document.created_at).toISOString() : '—';
      const hashFinal = document.hash_sha256 || '—';
      const totalParticipantes = participantes.length;
      const generadoEn = new Date().toISOString();
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://docubox.mx';
      const verificarUrl = `${siteUrl}/verificar?folio=${folioId}&doc=${docId}`;

      const maskEmail = (email: string) => {
        if (!email || !email.includes('@')) return email;
        const [local, domain] = email.split('@');
        return `${local.slice(0, 2)}****@${domain}`;
      };

      const estadoParticipante = (p: Participante) => {
        if (p.estado === 'firmado' || p.sub_estado === 'firmo') return '✓ Firmado';
        if (p.estado === 'aprobado') return '✓ Aprobado';
        if (p.estado === 'rechazado') return '✗ Rechazado';
        return p.estado || '—';
      };

      const htmlContent = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Constancia General de Firma Electrónica — ${document.nombre}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Google Sans', 'Google Sans Text', 'Segoe UI', Arial, sans-serif; font-size: 10px; color: #1a1a2e; background: #fff; }
  .page { max-width: 820px; margin: 0 auto; padding: 32px 36px; }
  .header { text-align: center; margin-bottom: 18px; padding-bottom: 14px; border-bottom: 2px solid #1a2d4a; }
  .header-logo { font-size: 11px; font-weight: 700; letter-spacing: 2px; color: #5a6a8a; text-transform: uppercase; margin-bottom: 6px; }
  .header h1 { font-size: 17px; font-weight: 800; color: #0a1628; letter-spacing: 0.5px; text-transform: uppercase; margin-bottom: 4px; }
  .header-sub { font-size: 9px; color: #5a6a8a; }
  .summary-bar { display: grid; grid-template-columns: 1fr 1fr 1fr; border: 1px solid #c8d8f0; border-radius: 6px; overflow: hidden; margin-bottom: 16px; background: #f0f4ff; }
  .summary-cell { padding: 10px 14px; border-right: 1px solid #c8d8f0; }
  .summary-cell:last-child { border-right: none; }
  .summary-label { font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #5a6a8a; margin-bottom: 3px; }
  .summary-value { font-size: 11px; font-weight: 700; color: #1a2d4a; font-family: monospace; }
  .section { margin-bottom: 14px; }
  .section-title { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #0a1628; padding: 6px 0; border-bottom: 1.5px solid #1a2d4a; margin-bottom: 0; }
  .kv-table { width: 100%; border-collapse: collapse; }
  .kv-table td { padding: 5px 8px; border-bottom: 1px solid #f0f2f8; font-size: 9.5px; vertical-align: top; }
  .kv-table td:first-child { width: 180px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; color: #5a6a8a; background: #fafbfe; border-right: 1px solid #f0f2f8; }
  .kv-table td:last-child { color: #1a2d4a; word-break: break-all; font-family: monospace; font-size: 9px; }
  .participants-table { width: 100%; border-collapse: collapse; font-size: 9px; }
  .participants-table thead tr { background: #0a1628; color: white; }
  .participants-table thead th { padding: 6px 8px; text-align: left; font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
  .participants-table tbody tr { border-bottom: 1px solid #f0f2f8; }
  .participants-table tbody tr:nth-child(even) { background: #fafbfe; }
  .participants-table tbody td { padding: 5px 8px; color: #1a2d4a; vertical-align: top; }
  .participants-table tbody td.mono { font-family: monospace; font-size: 8px; }
  .status-ok { color: #065f46; font-weight: 700; }
  .status-bad { color: #991b1b; font-weight: 700; }
  .disclaimer { font-size: 8.5px; color: #5a6a8a; font-style: italic; margin-top: 6px; line-height: 1.5; padding: 6px 8px; background: #fafbfe; border-left: 3px solid #c8d8f0; }
  .qr-section { margin: 14px 0; padding: 12px 14px; background: #f5f7fc; border: 1px solid #dde4f0; border-radius: 6px; }
  .qr-title { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #2a3a5a; margin-bottom: 4px; }
  .qr-url { font-size: 9px; font-family: monospace; color: #1a2d4a; word-break: break-all; }
  .legal-section { margin-top: 14px; }
  .legal-item { margin-bottom: 6px; font-size: 9px; line-height: 1.5; color: #3a4a6a; }
  .legal-item strong { color: #0a1628; }
  .footer { margin-top: 18px; padding-top: 10px; border-top: 1px solid #dde4f0; display: flex; justify-content: space-between; align-items: center; }
  .footer-brand { font-size: 9px; font-weight: 700; color: #2a3a5a; }
  .footer-ts { font-size: 8px; color: #8a9ab8; font-family: monospace; }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { padding: 16px 20px; }
    .no-print { display: none !important; }
  }
</style>
</head>
<body>
<div class="page">
  <div class="header">
    <div class="header-logo">DOCUBOX</div>
    <h1>Constancia General de Firma Electrónica</h1>
    <div class="header-sub">Documento compartido entre todas las partes del proceso de firma</div>
  </div>

  <div class="summary-bar">
    <div class="summary-cell">
      <div class="summary-label">Folio</div>
      <div class="summary-value">${folioId}</div>
    </div>
    <div class="summary-cell">
      <div class="summary-label">Completado (UTC)</div>
      <div class="summary-value">${fechaCompletado}</div>
    </div>
    <div class="summary-cell">
      <div class="summary-label">Participantes</div>
      <div class="summary-value">${totalParticipantes}</div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">Datos del Documento</div>
    <table class="kv-table">
      <tr><td>Identificador</td><td>${docId}</td></tr>
      <tr><td>Título</td><td style="font-family:'Google Sans','Google Sans Text','Segoe UI',Arial,sans-serif;font-size:10px;">${document.nombre}</td></tr>
      <tr><td>Workspace</td><td style="font-family:'Google Sans','Google Sans Text','Segoe UI',Arial,sans-serif;font-size:10px;">${document.espacio_nombre || document.workspace_id || '—'}</td></tr>
      <tr><td>Páginas</td><td style="font-family:'Google Sans','Google Sans Text','Segoe UI',Arial,sans-serif;font-size:10px;">${document.metadata?.pdf_page_count ?? '—'}</td></tr>
      <tr><td>SHA-256</td><td>${hashFinal}</td></tr>
      <tr><td>Creado</td><td>${fechaCreado}</td></tr>
    </table>
  </div>

  <div class="section">
    <div class="section-title">Participantes y Estado de Firma</div>
    <table class="participants-table">
      <thead>
        <tr>
          <th>Nombre</th>
          <th>Correo</th>
          <th>Rol</th>
          <th>Método</th>
          <th>Firmado (UTC)</th>
          <th>Estado</th>
        </tr>
      </thead>
      <tbody>
        ${participantes
          .map(
            (p) => `
        <tr>
          <td>${p.nombre || '—'}</td>
          <td class="mono">${maskEmail(p.email || '')}</td>
          <td>${p.rolDocumento || p.acto || '—'}</td>
          <td>${p.metodo_firma || '—'}</td>
          <td class="mono">${p.fecha_firma ? new Date(p.fecha_firma).toISOString() : p.fecha_participacion ? new Date(p.fecha_participacion).toISOString() : '—'}</td>
          <td class="${p.estado === 'firmado' || p.sub_estado === 'firmo' || p.estado === 'aprobado' ? 'status-ok' : 'status-bad'}">${estadoParticipante(p)}</td>
        </tr>`
          )
          .join('')}
      </tbody>
    </table>
    <div class="disclaimer">El correo electrónico se muestra parcialmente enmascarado para proteger los datos personales de cada participante conforme a la LFPDPPP.</div>
  </div>

  <div class="section">
    <div class="section-title">Integridad del Expediente</div>
    <table class="kv-table">
      <tr><td>Hash Final del Expediente</td><td>${hashFinal}</td></tr>
      <tr><td>Algoritmo</td><td style="font-family:'Google Sans','Google Sans Text','Segoe UI',Arial,sans-serif;font-size:10px;">SHA-256 encadenado</td></tr>
      <tr><td>Completado</td><td>${fechaCompletado}</td></tr>
      <tr><td>URL de Verificación</td><td>${verificarUrl}</td></tr>
    </table>
  </div>

  <div class="qr-section">
    <div class="qr-title">Verifica la autenticidad de este documento</div>
    <div class="qr-url">${verificarUrl}</div>
  </div>

  <div class="legal-section">
    <div class="section-title">Fundamento Legal</div>
    <div style="margin-top:8px;">
      <div class="legal-item"><strong>Validez jurídica:</strong> Esta constancia acredita que el proceso de firma electrónica fue completado por todos los participantes listados, conforme a los Arts. 89-97 del Código de Comercio de México, LFEA y NOM-151-SCFI-2016.</div>
      <div class="legal-item"><strong>Privacidad:</strong> Los datos personales detallados de cada participante están protegidos por la LFPDPPP.</div>
      <div class="legal-item"><strong>Generado por:</strong> DOCUBOX · https://docubox.mx</div>
    </div>
  </div>

  <div class="footer">
    <div class="footer-brand">DOCUBOX · https://docubox.mx</div>
    <div class="footer-ts">Generado automáticamente al completarse todas las firmas · ${generadoEn}</div>
  </div>
  <div class="no-print" style="margin-top:24px;text-align:center;">
    <button onClick="window.print()" style="padding:10px 28px;background:#0a1628;color:white;border:none;border-radius:6px;font-size:13px;font-weight:700;cursor:pointer;">Imprimir / Guardar como PDF</button>
  </div>
</div>
<script>window.onload = function(){ window.print(); }</script>
</body>
</html>`;

      // Direct download as HTML file (no preview window)
      let blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = `constancia_general_${docId?.slice(0, 8) || 'doc'}.html`;
      a.style.display = 'none';
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error generando Constancia General:', err);
    } finally {
      setDownloadingConstanciaGeneral(false);
    }
  }, [document, docId, participantes]);

  const downloadConstanciaGeneralPdf = useCallback(async () => {
    if (!docId || document?.estado !== 'completado' || !finalDeliverableAvailable) return;

    setDownloadingConstanciaGeneral(true);
    try {
      const response = await fetch(
        `/api/documentos/${encodeURIComponent(docId)}/constancia-general`,
        { headers: await apiAuthHeaders() }
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || 'No fue posible generar la constancia general.');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = `constancia-general-${docId.slice(0, 8)}.pdf`;
      anchor.style.display = 'none';
      window.document.body.appendChild(anchor);
      anchor.click();
      window.document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error generando constancia general:', error);
      toast.error(
        error instanceof Error ? error.message : 'No fue posible generar la constancia general.'
      );
    } finally {
      setDownloadingConstanciaGeneral(false);
    }
  }, [apiAuthHeaders, docId, document?.estado, finalDeliverableAvailable]);

  const downloadAuditCertificate = useCallback(async () => {
    if (!docId || document?.estado !== 'completado') return;
    setDownloadingAuditCertificate(true);
    try {
      const response = await fetch(
        `/api/documentos/${encodeURIComponent(docId)}/constancia-auditoria`,
        { headers: await apiAuthHeaders() }
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || 'No fue posible generar la constancia de auditoría.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = `constancia-auditoria-${docId.slice(0, 8)}.pdf`;
      anchor.style.display = 'none';
      window.document.body.appendChild(anchor);
      anchor.click();
      window.document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error generando constancia de auditoría:', error);
      toast.error(
        error instanceof Error
          ? error.message
          : 'No fue posible generar la constancia de auditoría.'
      );
    } finally {
      setDownloadingAuditCertificate(false);
    }
  }, [docId, document?.estado]);

  const downloadMyParticipationCertificate = useCallback(async () => {
    if (!docId) return;

    setDownloadingMyParticipationCertificate(true);
    try {
      const response = await fetch(`/api/documentos/${encodeURIComponent(docId)}/mi-constancia`, {
        headers: await apiAuthHeaders(),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || 'No fue posible generar tu constancia.');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = `constancia-participacion-${docId.slice(0, 8)}.pdf`;
      anchor.style.display = 'none';
      window.document.body.appendChild(anchor);
      anchor.click();
      window.document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error descargando constancia individual:', error);
      toast.error(error instanceof Error ? error.message : 'No fue posible generar tu constancia.');
    } finally {
      setDownloadingMyParticipationCertificate(false);
    }
  }, [docId]);

  const loadAdditionalMetadata = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/documentos/${encodeURIComponent(docId)}/additional-metadata`,
        {
          headers: await apiAuthHeaders(),
        }
      );
      if (!response.ok) {
        if (response.status !== 404) {
          const payload = await response.json().catch(() => ({}));
          console.warn(
            '[visor-documento] No fue posible cargar metadatos adicionales:',
            payload.error || response.status
          );
        }
        return;
      }
      const payload = await response.json();
      setAdditionalMetadata(Array.isArray(payload.metadata) ? payload.metadata : []);
      setCanManageAdditionalMetadata(Boolean(payload.canManage));
    } catch (error) {
      console.warn('[visor-documento] Error cargando metadatos adicionales:', error);
    }
  }, [docId]);

  const saveManagementMetadata = useCallback(
    async (metadata: AdditionalMetadataRecord) => {
      setMetadataError(null);
      setMetadataSaving(true);
      try {
        const response = await fetch(
          `/api/documentos/${encodeURIComponent(docId)}/additional-metadata`,
          {
            method: 'PATCH',
            headers: await apiAuthHeaders(true),
            body: JSON.stringify({ id: metadata.id, value: editingMetadataValue }),
          }
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok)
          throw new Error(payload.error || 'No fue posible actualizar el metadato.');
        setAdditionalMetadata((current) =>
          current.map((item) => (item.id === metadata.id ? payload.metadata : item))
        );
        setEditingMetadataId(null);
      } catch (error) {
        setMetadataError(
          error instanceof Error ? error.message : 'No fue posible actualizar el metadato.'
        );
      } finally {
        setMetadataSaving(false);
      }
    },
    [docId, editingMetadataValue]
  );

  const loadDocumentPermissions = useCallback(async (initialResponse?: Response | null) => {
    if (!docId || !userId) return;
    setPermissionsLoading(true);
    setPermissionsError(null);
    try {
      const response = initialResponse === undefined
        ? await fetch(`/api/documentos/${encodeURIComponent(docId)}/permissions`, {
            headers: await apiAuthHeaders(),
          })
        : initialResponse;
      if (!response) throw new Error('No fue posible consultar los permisos.');
      if (response.status === 403) {
        setDocumentPermissions([]);
        setCanManagePermissions(false);
        setCanInviteViewers(false);
        setCanEditDocument(false);
        return;
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'No fue posible consultar los permisos.');
      setDocumentPermissions(payload.permissions || []);
      setCanManagePermissions(payload.capabilities?.canManage === true);
      setCanInviteViewers(payload.capabilities?.canInvite === true);
      setCanEditDocument(payload.capabilities?.canEdit === true);
    } catch (error) {
      setCanEditDocument(false);
      setPermissionsError(
        error instanceof Error ? error.message : 'No fue posible consultar los permisos.'
      );
    } finally {
      setPermissionsLoading(false);
      setEditCapabilityLoaded(true);
    }
  }, [docId, userId]);

  useEffect(() => {
    if (!docId || !canManagePermissions || permissionSelectedUser || permissionQuery.trim().length < 3) {
      setPermissionSearchResults([]);
      setPermissionSearchLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setPermissionSearchLoading(true);
      try {
        const response = await fetch(
          `/api/documentos/${encodeURIComponent(docId)}/permissions?q=${encodeURIComponent(permissionQuery.trim())}`,
          { headers: await apiAuthHeaders(), signal: controller.signal, cache: 'no-store' }
        );
        const payload = await response.json().catch(() => ({}));
        if (response.ok) setPermissionSearchResults(Array.isArray(payload.users) ? payload.users : []);
        else setPermissionSearchResults([]);
      } catch (error) {
        if (!controller.signal.aborted) setPermissionSearchResults([]);
      } finally {
        if (!controller.signal.aborted) setPermissionSearchLoading(false);
      }
    }, 300);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [canManagePermissions, docId, permissionQuery, permissionSelectedUser]);

  const saveDocumentPermission = async () => {
    if (!permissionSelectedUser || permissionSaving) return;
    setPermissionSaving(true);
    setPermissionsError(null);
    try {
      const response = await fetch(`/api/documentos/${encodeURIComponent(docId)}/permissions`, {
        method: 'POST',
        headers: await apiAuthHeaders(true),
        body: JSON.stringify({
          userId: permissionSelectedUser.id,
          accessLevel: permissionAccessLevel,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'No fue posible guardar el permiso.');
      setPermissionQuery('');
      setPermissionSelectedUser(null);
      setPermissionSearchResults([]);
      setPermissionAccessLevel('view');
      await loadDocumentPermissions();
    } catch (error) {
      setPermissionsError(
        error instanceof Error ? error.message : 'No fue posible guardar el permiso.'
      );
    } finally {
      setPermissionSaving(false);
    }
  };

  const revokeDocumentPermission = async (permissionId: string) => {
    if (permissionSaving) return;
    setPermissionSaving(true);
    setPermissionsError(null);
    try {
      const response = await fetch(
        `/api/documentos/${encodeURIComponent(docId)}/permissions?permissionId=${encodeURIComponent(permissionId)}`,
        { method: 'DELETE', headers: await apiAuthHeaders() }
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'No fue posible retirar el permiso.');
      await loadDocumentPermissions();
    } catch (error) {
      setPermissionsError(
        error instanceof Error ? error.message : 'No fue posible retirar el permiso.'
      );
    } finally {
      setPermissionSaving(false);
    }
  };

  useEffect(() => {
    if (embedded && actionTab !== 'descargas') void loadDocumentPermissions();
  }, [actionTab, embedded, loadDocumentPermissions]);

  useEffect(() => {
    if (embedded || !docId || !userId) return;
    const controller = new AbortController();
    const pending = new Map([
      ['legal-hold', applyLegalHoldSummary],
      ['view-access', applyAccessSummary],
      ['permissions', loadDocumentPermissions],
    ]);
    setPermissionsLoading(true);
    setPermissionsError(null);

    const loadControls = async () => {
      try {
        const response = await fetch(`/api/documentos/${encodeURIComponent(docId)}/viewer-controls`, {
          headers: await apiAuthHeaders(),
          cache: 'no-store',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!response.ok) {
          for (const apply of pending.values()) void apply(response.clone());
          pending.clear();
          return;
        }
        if (!response.body) return;

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        const applyLine = (line: string) => {
          if (!line.trim() || controller.signal.aborted) return;
          const { part, status, body } = JSON.parse(line) as {
            part: string;
            status: number;
            body: unknown;
          };
          const apply = pending.get(part);
          if (!apply) return;
          const result = Response.json(body, { status });
          pending.delete(part);
          void apply(result);
        };
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          lines.forEach(applyLine);
        }
        applyLine(buffer + decoder.decode());
      } catch {
        // Already delivered reads remain usable when the stream fails.
      } finally {
        if (!controller.signal.aborted) {
          for (const apply of pending.values()) void apply(null);
        }
      }
    };
    void loadControls();
    return () => controller.abort();
  }, [applyAccessSummary, applyLegalHoldSummary, docId, embedded, loadDocumentPermissions, userId]);

  // ── Load document + participants + activity ────────────────────────────────
  useEffect(() => {
    if (authLoading) return;
    if (!docId || !userId) {
      const loadingFrame = window.requestAnimationFrame(() => setLoading(false));
      return () => window.cancelAnimationFrame(loadingFrame);
    }
    const supabase = createClient();
    const documentLoadController = new AbortController();

    const loadDocument = async () => {
      setLoading(true);
      setDocError(null);
      setTemplateDocument(null);
      try {
        let data: any = null;

        // First try direct Supabase query (works for owners and when RLS policies are applied)
        const queryDocument = (columns: string) =>
          supabase.from('documentos').select(columns).eq('id', docId).maybeSingle();
        let directResult = await queryDocument(DOCUMENT_VIEWER_SELECT);

        if (isMissingDocumentCustodyColumns(directResult.error)) {
          directResult = await queryDocument(LEGACY_DOCUMENT_VIEWER_SELECT);
        }

        const { data: directData, error } = directResult;

        if (error || !directData) {
          // Fallback: use API route with service role to verify access server-side
          console.log(
            '[visor-documento] Direct query failed, trying API fallback. Error:',
            error?.code,
            error?.message
          );
          try {
            // Get the current session token to send as Authorization header
            const {
              data: { session },
            } = await supabase.auth.getSession();
            const accessToken = session?.access_token;
            const apiRes = await fetch(`/api/documentos/obtener?id=${docId}`, {
              headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
            });
            if (apiRes.ok) {
              const apiJson = await apiRes.json();
              data = apiJson.data;
            } else if (apiRes.status === 403) {
              setDocError('sin_acceso');
              return;
            } else if (apiRes.status === 404) {
              setDocError('no_encontrado');
              return;
            } else {
              const apiJson = await apiRes.json().catch(() => ({}));
              setDocError(apiJson.error || 'error_desconocido');
              return;
            }
          } catch (apiFetchErr: any) {
            console.error('[visor-documento] API fallback error:', apiFetchErr);
            // If both fail, show appropriate error
            if (error?.code === 'PGRST116') {
              setDocError('no_encontrado');
            } else {
              setDocError(error?.message || 'error_desconocido');
            }
            return;
          }
        } else {
          data = directData;
        }

        if (!data) {
          setDocError('no_encontrado');
          return;
        }

        if (
          data.campos_solicitados &&
          Array.isArray(data.campos_solicitados) &&
          data.campos_solicitados.length > 0
        ) {
          setCamposSolicitados(data.campos_solicitados as CampoSolicitado[]);
        }

        // A derived PDF can exist before its PAdES-B-T verification finishes.
        // Start with the original and let the verified certification state switch variants.
        const requestedFileVariant = data.additional_access_level ? 'certified' : 'original';
        const viewerFileUrl = `/api/documentos/${encodeURIComponent(docId)}/viewer-file?variant=${requestedFileVariant}`;

        // An absent source column can indicate an older schema. Fields can also
        // identify a legacy template even when the source column is null.
        const isStandalonePdf =
          data.file_type === 'application/pdf' &&
          !data.additional_access_level &&
          data.source_template_id === null &&
          (data.campos_solicitados === null ||
            (Array.isArray(data.campos_solicitados) && data.campos_solicitados.length === 0));
        const deferPdfDetails = isStandalonePdf && data.estado !== 'completado';
        const queryPdfMetadata = () =>
          supabase
            .from('document_metadata')
            .select(
              'pdf_page_count, pdf_is_native, pdf_has_acroform, pdf_has_prior_sigs, pdf_author, pdf_creator_software, pdf_created_at, pdf_modified_at, pdf_metadata_raw, analyzed_at'
            )
            .eq('documentos_id', docId);

        const ownerNameRequest =
          data.owner_id && !data.owner_nombre && !data.additional_access_level
            ? loadVisibleProfileCards([data.owner_id]).then(
                (cards) => cards[0]?.name,
                () => undefined
              )
            : undefined;
        const deferredOwnerName = deferPdfDetails ? ownerNameRequest : undefined;
        const [profileName, folderResult, metadataResult] = await Promise.all([
          deferredOwnerName ? undefined : ownerNameRequest,
          data.carpeta_id && !data.additional_access_level
            ? supabase.from('carpetas').select('nombre').eq('id', data.carpeta_id).single()
            : Promise.resolve({ data: null }),
          data.additional_access_level || deferPdfDetails
            ? Promise.resolve({ data: null })
            : queryPdfMetadata().maybeSingle(),
        ]);

        const ownerNombre = data.owner_nombre || profileName || 'Usuario';
        const carpetaNombre = folderResult.data?.nombre || 'Sin carpeta';
        const rawParts: any[] = data.participantes || [];
        const ownerAsParticipant = (name: string): Participante => ({
          id: data.owner_id,
          nombre: name,
          email: '',
          estado: 'pendiente',
          metodo_firma: 'Firma Autógrafa Digital',
          orden: 1,
        });

        const loadedDocument: DocumentData = {
          ...data,
          file_url: viewerFileUrl,
          vencimiento: data.fecha_vencimiento || undefined,
          vencimiento_timezone: data.fecha_vencimiento_timezone || null,
          owner_nombre: ownerNombre,
          carpeta_nombre: carpetaNombre,
          espacio_nombre: 'No registrado',
          organizacion: 'No registrado',
          formato: data.file_type || undefined,
          hash_sha256: data.file_hash_sha256 || '—',
          firma_completa: 'Pendiente',
          fecha_constancia: 'Pendiente',
          origen: data.source_form_response_id ? 'Formulario' : data.source_template_id ? 'Plantilla' : 'No registrado',
          documento_id: data.documento_id || undefined,
          cancelacion_motivo: data.cancelacion_motivo || undefined,
          cancelacion_descripcion: data.cancelacion_descripcion || undefined,
          cancelado_at: data.cancelado_at || undefined,
          fecha_completado: data.fecha_completado || undefined,
          sealed_pdf_path: data.sealed_pdf_path || undefined,
          xml_evidencia_path: data.xml_evidencia_path || undefined,
          xml_hash_sha256: data.xml_hash_sha256 || undefined,
          xml_generated_at: data.xml_generated_at || undefined,
          es_publico: data.es_publico ?? false,
          metadata: metadataResult.data || null,
        };
        setDocument(loadedDocument);
        if (deferPdfDetails && !documentLoadController.signal.aborted) {
          void Promise.resolve(
            queryPdfMetadata().abortSignal(documentLoadController.signal).maybeSingle()
          ).then(
            ({ data: metadata }) => {
              if (!metadata || documentLoadController.signal.aborted) return;
              setDocument((current) =>
                current?.id === docId ? { ...current, metadata } : current
              );
            },
            () => {}
          );
        }
        if (deferredOwnerName) {
          void deferredOwnerName.then((name) => {
            if (!name || documentLoadController.signal.aborted) return;
            setDocument((current) =>
              current?.id === docId ? { ...current, owner_nombre: name } : current
            );
            if (rawParts.length === 0 && name !== 'Usuario') {
              setParticipantes((current) =>
                current.length ? current : [ownerAsParticipant(name)]
              );
            }
          });
        }
        void (async () => {
          try {
            // Apply the authorized details after the profile-card fallback, as before.
            if (deferredOwnerName) {
              await deferredOwnerName;
              if (documentLoadController.signal.aborted) return;
            }
            const response = await fetch(
              `/api/documentos/obtener?id=${encodeURIComponent(docId)}&includeDetails=1`,
              { headers: await apiAuthHeaders() }
            );
            if (!response.ok) {
              setDocument((current) => current?.id === docId ? { ...current, version_number: null } : current);
              return;
            }
            const { data: details } = await response.json();
            setDocument((current) =>
              current?.id === docId
                ? {
                    ...current,
                    version_number: details.version_number,
                    etiquetas: details.etiquetas,
                    carpeta_nombre: details.carpeta_nombre || current.carpeta_nombre,
                    owner_nombre: details.owner_nombre || current.owner_nombre,
                    espacio_nombre: details.workspace?.name || 'No registrado',
                    organizacion:
                      details.workspace?.workspace_type === 'personal'
                        ? 'No aplica'
                        : details.workspace?.legal_name || details.workspace?.name || 'No registrado',
                  }
                : current
            );
          } catch (detailsError) {
            console.error('[visor-documento] No fue posible cargar los detalles complementarios:', detailsError);
            setDocument((current) => current?.id === docId ? { ...current, version_number: null } : current);
          }
        })();
        const resolvedTemplate = data.source_form_response_id || isStandalonePdf
          ? null
          : await loadTemplateDocumentSource({
              documentId: docId,
              fileType: loadedDocument.file_type,
              fileUrl: loadedDocument.file_url,
              headers: await apiAuthHeaders(),
            }).catch(() => null);
        setTemplateDocument(resolvedTemplate);

        if (!embedded) void loadAdditionalMetadata();

        if (rawParts.length > 0) {
          const mapped: Participante[] = rawParts.map((p: any, idx: number) => ({
            id: p.id || String(idx),
            nombre: p.nombre || p.name || '',
            email: p.email || '',
            estado: p.estado || 'pendiente',
            metodo_firma:
              p.metodo_firma ||
              (p.tipoFirma && p.tipoFirma[0]
                ? (() => {
                    const firmaLabelMap: Record<string, string> = {
                      autografa: 'Firma Autógrafa Digital',
                      efirma: 'e-Firma SAT',
                      biometria: 'Biometría (Premium)',
                    };
                    return firmaLabelMap[p.tipoFirma[0]] || p.tipoFirma[0];
                  })()
                : 'Firma Autógrafa Digital'),
            orden: p.orden ?? idx + 1,
            sub_estado: p.sub_estado || 'en_revision',
            ip_address: p.ip_address || undefined,
            lugar_firma: p.lugar_firma || undefined,
            fecha_firma: p.fecha_firma || undefined,
            motivo_rechazo: p.motivo_rechazo || undefined,
            fecha_rechazo: p.fecha_rechazo || undefined,
            acto: p.acto || undefined,
            rolDocumento: p.rolDocumento || p.rol_documento || undefined,
            fecha_notificacion: p.fecha_notificacion || undefined,
            fecha_recordatorio: p.fecha_recordatorio || undefined,
            fecha_participacion: p.fecha_participacion || p.fecha_firma || undefined,
            participant_reference_id: p.participant_ref_id || undefined,
            delivery_mode:
              p.delivery_mode === 'in_person' ? ('in_person' as const) : ('remote' as const),
          }));
          setParticipantes(mapped);

          if (userEmail) {
            const myPart = mapped.find((p: any) => p.email === userEmail);
            if (myPart) {
              setParticipantSubEstado(myPart.sub_estado || 'en_revision');
              // Only update to 'en_revision' if participant has legacy 'sin_revisar' state
              // (new documents already start participants at 'en_revision')
              const terminalStates = [
                'firmo',
                'firmado',
                'rechazo',
                'rechazado',
                'aprobo',
                'aprobado',
                'cancelo',
                'cancelado',
              ];
              const currentSub = myPart.sub_estado || 'en_revision';
              if (!embedded && currentSub === 'sin_revisar' && !terminalStates.includes(currentSub)) {
                try {
                  await supabase.rpc('update_participante_sub_estado', {
                    p_documento_id: docId,
                    p_email: userEmail,
                    p_sub_estado: 'en_revision',
                  });
                  setParticipantSubEstado('en_revision');
                } catch (err) {
                  console.error('[visor-documento] Error updating sub_estado:', err);
                }
              }
            }
          }
        } else if (ownerNombre !== 'Usuario' || deferPdfDetails) {
          setParticipantes(ownerNombre !== 'Usuario' ? [ownerAsParticipant(ownerNombre)] : []);
        }
      } catch (err: any) {
        console.error('[visor-documento] Error loading document:', err);
        setDocError(err?.message || 'error_desconocido');
      } finally {
        setLoading(false);
      }
    };

    const loadActivity = async () => {
      setActivityLoading(true);
      try {
        try {
          setActivityEvents(await fetchDocumentActivity(docId));
          return;
        } catch (activityApiError) {
          if ((activityApiError as { status?: number }).status === 403) return;
          console.warn(
            '[visor-documento] Activity API unavailable, using direct fallback:',
            activityApiError
          );
        }
        const allEvents: ActivityEvent[] = [];

        // ── 1. security_audit_log (own events + doc events) ──────────────────
        const { data: secData } = await supabase
          .from('security_audit_log')
          .select(
            `
            id,
            action,
            details,
            created_at,
            user_id
          `
          )
          .eq('documento_id', docId)
          .order('created_at', { ascending: false });

        if (secData) {
          secData.forEach((row: any) => {
            allEvents.push({
              id: `sec_${row.id}`,
              action: row.action,
              details: row.details,
              created_at: row.created_at,
              actor_name: 'Sistema',
              actor_email: '',
              source: 'security_log',
              category: row.details?.category as string | undefined,
            });
          });
        }

        // ── 2. document_audit_trail (legal audit) ────────────────────────────
        const { data: auditData } = await supabase
          .from('document_audit_trail')
          .select('id, event_type, event_data, metadata, created_at')
          .eq('document_id', docId)
          .order('created_at', { ascending: false });

        if (auditData) {
          auditData.forEach((row: any) => {
            // Avoid duplicates with security_audit_log by checking action+time proximity
            const isDuplicate = allEvents.some(
              (e) =>
                e.action === row.event_type &&
                Math.abs(new Date(e.created_at).getTime() - new Date(row.created_at).getTime()) <
                  5000
            );
            if (!isDuplicate) {
              allEvents.push({
                id: `adt_${row.id}`,
                action: row.event_type,
                details: {
                  description: row.event_data?.description || row.metadata?.description,
                  result: row.event_data?.result || row.metadata?.result,
                  doc_status: row.event_data?.document_status || row.metadata?.document_status,
                },
                created_at: row.created_at,
                actor_name: row.event_data?.actor_name || row.metadata?.actor_name || 'Sistema',
                actor_email: row.event_data?.actor_email || row.metadata?.actor_email || '',
                source: 'audit_trail',
                category: row.event_data?.category || row.metadata?.category,
                doc_state_after: row.event_data?.document_status || row.metadata?.document_status,
              });
            }
          });
        }

        // Legal Hold reuses the lifecycle audit ledger. The API applies the
        // same document permission check and redacts sensitive metadata when needed.
        try {
          const legalHoldResponse = await fetch(`/api/documentos/${docId}/legal-hold`, {
            headers: await apiAuthHeaders(),
            cache: 'no-store',
          });
          if (legalHoldResponse.ok) {
            const legalHoldPayload = await legalHoldResponse.json();
            for (const row of legalHoldPayload.events || []) {
              allEvents.push({
                id: `legal_hold_${row.id}`,
                action: row.action,
                details: { reason: row.reason, ...(row.metadata || {}) },
                created_at: row.created_at,
                actor_name: row.actor_email || 'Usuario autorizado',
                actor_email: row.actor_email || '',
                source: 'audit_trail',
                category: 'cumplimiento',
              });
            }
          }
        } catch {
          // Activity remains available even if this optional source is unavailable.
        }

        // ── 3. Synthesize events from document data ──────────────────────────
        // Re-fetch document to get creation and state info
        // Use maybeSingle to avoid error when RLS blocks direct access for participants
        let docData: any = null;
        const { data: directDocData } = await supabase
          .from('documentos')
          .select(
            'id, nombre, estado, created_at, updated_at, owner_id, cancelado_at, fecha_completado, participantes, owner_nombre'
          )
          .eq('id', docId)
          .maybeSingle();

        if (directDocData) {
          docData = directDocData;
        } else {
          // Fallback: use API route for participants who can't query documentos directly via RLS
          try {
            const {
              data: { session },
            } = await supabase.auth.getSession();
            const accessToken = session?.access_token;
            const apiRes = await fetch(`/api/documentos/obtener?id=${docId}`, {
              headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
            });
            if (apiRes.ok) {
              const apiJson = await apiRes.json();
              docData = apiJson.data;
            }
          } catch {
            // ignore fallback error, synthesized events will be skipped
          }
        }

        if (docData) {
          // Document creation event
          const creationExists = allEvents.some(
            (e) => e.action === 'documento_creado' || e.action === 'documento_creado'
          );
          if (!creationExists && docData.created_at) {
            // Get owner name
            const ownerProfiles = docData.owner_id && !docData.owner_nombre
              ? await loadVisibleProfileCards([docData.owner_id]).catch(() => []) : [];
            const ownerName = docData.owner_nombre || ownerProfiles[0]?.name || 'Propietario';
            allEvents.push({
              id: `synth_created_${docId}`,
              action: 'documento_creado',
              details: { nombre: docData.nombre },
              created_at: docData.created_at,
              actor_name: ownerName,
              actor_email: '',
              source: 'synthesized',
              category: 'ciclo_de_vida',
            });
          }

          // Document completed event
          if (docData.fecha_completado) {
            const completedExists = allEvents.some((e) => e.action === 'documento_completado');
            if (!completedExists) {
              allEvents.push({
                id: `synth_completed_${docId}`,
                action: 'documento_completado',
                details: { fecha: docData.fecha_completado },
                created_at: docData.fecha_completado,
                actor_name: 'Sistema',
                actor_email: '',
                source: 'synthesized',
                category: 'ciclo_de_vida',
              });
            }
          }

          // Document cancelled event
          if (docData.cancelado_at && docData.estado === 'cancelado') {
            const cancelledExists = allEvents.some((e) => e.action === 'documento_cancelado');
            if (!cancelledExists) {
              allEvents.push({
                id: `synth_cancelled_${docId}`,
                action: 'documento_cancelado',
                details: {},
                created_at: docData.cancelado_at,
                actor_name: 'Sistema',
                actor_email: '',
                source: 'synthesized',
                category: 'ciclo_de_vida',
              });
            }
          }

          // Synthesize participant state events from participantes JSONB
          const rawParts: any[] = docData.participantes || [];
          rawParts.forEach((p: any, idx: number) => {
            const pName = p.nombre || p.name || `Participante ${idx + 1}`;
            const pEmail = p.email || '';

            // Participant assigned (always synthesize)
            allEvents.push({
              id: `synth_part_assigned_${idx}_${docId}`,
              action: 'participante_asignado',
              details: { participant_email: pEmail, metodo_firma: p.metodo_firma },
              created_at: docData.created_at,
              actor_name: 'Sistema',
              actor_email: '',
              source: 'synthesized',
              category: 'participantes',
              participant_name: pName,
              participant_email: pEmail,
            });

            // Terminal participation states
            if (p.sub_estado === 'firmo' && p.fecha_firma) {
              allEvents.push({
                id: `synth_firmo_${idx}_${docId}`,
                action: 'firma_completada',
                details: {
                  participant_email: pEmail,
                  firma_tipo: p.metodo_firma,
                  ip_address: p.ip_address,
                  lugar: p.lugar_firma,
                },
                created_at: p.fecha_firma,
                actor_name: pName,
                actor_email: pEmail,
                source: 'synthesized',
                category: 'firma',
                participant_name: pName,
                participant_email: pEmail,
                participation_state: 'firmo',
              });
            }

            if (p.sub_estado === 'rechazo' && p.fecha_rechazo) {
              allEvents.push({
                id: `synth_rechazo_${idx}_${docId}`,
                action: 'firma_rechazada',
                details: {
                  participant_email: pEmail,
                  reason: p.motivo_rechazo,
                },
                created_at: p.fecha_rechazo,
                actor_name: pName,
                actor_email: pEmail,
                source: 'synthesized',
                category: 'firma',
                participant_name: pName,
                participant_email: pEmail,
                participation_state: 'rechazo',
              });
            }

            if (p.sub_estado === 'aprobo' && (p.fecha_firma || p.fecha_participacion)) {
              allEvents.push({
                id: `synth_aprobo_${idx}_${docId}`,
                action: 'aprobacion_otorgada',
                details: { participant_email: pEmail },
                created_at: p.fecha_firma || p.fecha_participacion,
                actor_name: pName,
                actor_email: pEmail,
                source: 'synthesized',
                category: 'aprobacion',
                participant_name: pName,
                participant_email: pEmail,
                participation_state: 'aprobo',
              });
            }

            if (p.sub_estado === 'cancelo' && docData.cancelado_at) {
              allEvents.push({
                id: `synth_cancelo_${idx}_${docId}`,
                action: 'documento_cancelado',
                details: { participant_email: pEmail },
                created_at: docData.cancelado_at,
                actor_name: pName,
                actor_email: pEmail,
                source: 'synthesized',
                category: 'ciclo_de_vida',
                participant_name: pName,
                participant_email: pEmail,
                participation_state: 'cancelo',
              });
            }

            // Participation state change: en_revision
            if (p.sub_estado === 'en_revision' && pEmail && p.fecha_participacion) {
              allEvents.push({
                id: `synth_en_revision_${idx}_${docId}`,
                action: 'cambio_estado_participacion',
                details: { participant_email: pEmail, estado_nuevo: 'En revisión' },
                created_at: p.fecha_participacion,
                actor_name: pName,
                actor_email: pEmail,
                source: 'synthesized',
                category: 'participantes',
                participant_name: pName,
                participant_email: pEmail,
                participation_state: 'en_revision',
              });
            }
          });
        }

        // ── 4. document_activity_log (user interactions) ─────────────────────
        const { data: actLogData } = await supabase
          .from('document_activity_log')
          .select('id, action, category, details, created_at, actor_id, actor_nombre, actor_email')
          .eq('documento_id', docId)
          .order('created_at', { ascending: false });

        if (actLogData) {
          actLogData.forEach((row: any) => {
            allEvents.push({
              id: `alog_${row.id}`,
              action: row.action,
              details: row.details,
              created_at: row.created_at,
              actor_name: row.actor_nombre || 'Usuario',
              actor_email: row.actor_email || '',
              source: 'security_log',
              category: row.category,
            });
          });
        }

        const viewAccessResponse = await fetch(`/api/documentos/${docId}/view-access`, {
          headers: await apiAuthHeaders(),
        });
        if (viewAccessResponse.ok) {
          const viewAccessData = await viewAccessResponse.json();
          (viewAccessData.events || []).forEach((row: any) => {
            allEvents.push({
              id: `view_access_${row.id}`,
              action: row.action,
              details: row.reason ? { reason: row.reason } : null,
              created_at: row.created_at,
              actor_name: row.actor_email || 'Usuario',
              actor_email: row.actor_email || '',
              source: 'security_log',
              category: 'acceso',
            });
          });
        }

        // ── 5. Deduplicate and sort ──────────────────────────────────────────
        setActivityEvents(orderDocumentActivity(removeDuplicateSynthesizedActivity(
          allEvents.filter((event) => Number.isFinite(Date.parse(event.created_at)))
        )));
      } catch (err) {
        console.error('Error loading activity:', err);
      } finally {
        setActivityLoading(false);
      }
    };

    // Load participation responses via API (service role bypasses RLS so all responses are visible)
    const loadParticipationResponses = async () => {
      setParticipationResponsesLoaded(false);
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const accessToken = session?.access_token;
        const apiRes = await fetch(`/api/documentos/participation-responses?id=${docId}`, {
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        });
        if (apiRes.ok) {
          const apiJson = await apiRes.json();
          if (apiJson.data && apiJson.data.length > 0) {
            setParticipationResponses(apiJson.data as ParticipationResponse[]);
          }
        } else {
          // Fallback: direct Supabase query (works for owner or own response)
          const { data, error } = await supabase
            .from('participation_responses')
            .select(
              'participante_id, participante_email, participante_nombre, campos_completados, firma_data, firma_completada, firma_completada_at, signature_method, signature_stamp_style, signature_hash'
            )
            .eq('documento_id', docId);
          if (!error && data && data.length > 0) {
            setParticipationResponses(data as ParticipationResponse[]);
          }
        }
      } catch (err) {
        console.warn('[visor-documento] Could not load participation responses:', err);
      } finally {
        setParticipationResponsesLoaded(true);
      }
    };

    loadDocument();
    if (!embedded) loadActivity();
    loadParticipationResponses();
    if (embedded) return () => documentLoadController.abort();
    // Log document view after a short delay to ensure user is authenticated
    const viewTimer = setTimeout(() => {
      if (userId && docId) {
        const supabase = createClient();
        supabase
          .from('document_activity_log')
          .insert({
            documento_id: docId,
            actor_id: userId,
            actor_nombre: userDisplayName,
            actor_email: userEmail,
            action: 'documento_visto',
            category: 'acceso',
            details: { source: 'visor' },
          })
          .then(
            () => {},
            () => {}
          );
      }
    }, 1500);
    return () => {
      clearTimeout(viewTimer);
      documentLoadController.abort();
    };
  }, [authLoading, docId, embedded, loadAdditionalMetadata, userDisplayName, userEmail, userId]);

  // ── Load chat messages ─────────────────────────────────────────────────────
  useEffect(() => {
    if (embedded || !docId || !userId) return;
    const supabase = createClient();

    const loadMessages = async () => {
      setChatLoading(true);
      try {
        const { data, error } = await supabase
          .from('document_chat_messages')
          .select('id, sender_id, sender_nombre, content, created_at')
          .eq('documento_id', docId)
          .order('created_at', { ascending: true });
        if (!error && data) {
          setChatMessages(data as ChatMessage[]);
        }
      } catch (err) {
        console.error('[chat] Error loading messages:', err);
      } finally {
        setChatLoading(false);
      }
    };

    loadMessages();

    // Realtime subscription for new messages
    const channel = supabase
      .channel(`chat:${docId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'document_chat_messages',
          filter: `documento_id=eq.${docId}`,
        },
        (payload) => {
          const newMsg = payload.new as ChatMessage;
          setChatMessages((prev) => {
            // Avoid duplicates (optimistic insert)
            if (prev.some((m) => m.id === newMsg.id)) return prev;
            return [...prev, newMsg];
          });
          setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [docId, embedded, userId]);

  // ── Load notes ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (embedded || !docId || !userId) return;
    const supabase = createClient();

    const loadNotes = async () => {
      setNotesLoading(true);
      try {
        const { data, error } = await supabase
          .from('document_notes')
          .select(
            'id, documento_id, author_id, author_nombre, content, tipo, visibilidad, created_at'
          )
          .eq('documento_id', docId)
          .order('created_at', { ascending: false });
        if (!error && data) {
          setNotes(data as DocumentNote[]);
        }
      } catch (err) {
        console.error('[notes] Error loading notes:', err);
      } finally {
        setNotesLoading(false);
      }
    };

    loadNotes();

    // Realtime subscription for new notes
    const channel = supabase
      .channel(`notes:${docId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'document_notes',
          filter: `documento_id=eq.${docId}`,
        },
        () => {
          loadNotes();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [docId, embedded, userId]);

  // ── Presence tracking ──────────────────────────────────────────────────────
  useEffect(() => {
    if (embedded || !docId || !userId) return;
    const supabase = createClient();

    const presenceChannel = supabase.channel(`presence:${docId}`, {
      config: { presence: { key: userId } },
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState();
        const emails = new Set<string>();
        Object.values(state).forEach((presences: any) => {
          presences.forEach((p: any) => {
            if (p.email) emails.add(p.email);
          });
        });
        setOnlineEmails(emails);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            user_id: userId,
            email: userEmail,
          });
        }
      });

    return () => {
      supabase.removeChannel(presenceChannel);
    };
  }, [docId, embedded, userEmail, userId]);

  // Scroll to bottom when messages load
  useEffect(() => {
    if (chatMessages.length > 0) {
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }, [chatMessages.length]);

  const handleTotalPages = useCallback((n: number) => {
    setTotalPages(Math.max(1, n));
  }, []);

  useEffect(() => {
    setCurrentPage((page) => Math.min(Math.max(page, 1), totalPages));
  }, [totalPages]);

  useEffect(() => {
    setPageInputValue(String(currentPage));
  }, [currentPage]);

  const toggleSection = (section: keyof SectionState) => {
    setSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const ZOOM_STEP = 25;
  const ZOOM_MIN = 25;
  const ZOOM_MAX = 300;

  const handleZoomIn = () => setZoom((z) => Math.min(z + ZOOM_STEP, ZOOM_MAX));
  const handleZoomOut = () => setZoom((z) => Math.max(z - ZOOM_STEP, ZOOM_MIN));
  const handlePrevPage = () => {
    const newPage = Math.max(currentPage - 1, 1);
    setCurrentPage(newPage);
    setPageInputValue(String(newPage));
  };
  const handleNextPage = () => {
    const newPage = Math.min(currentPage + 1, totalPages);
    setCurrentPage(newPage);
    setPageInputValue(String(newPage));
  };
  const handlePageInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPageInputValue(e.target.value);
  };
  const handlePageInputBlur = () => {
    const parsed = parseInt(pageInputValue, 10);
    if (!isNaN(parsed) && parsed >= 1 && parsed <= totalPages) {
      setCurrentPage(parsed);
      setPageInputValue(String(parsed));
    } else {
      setPageInputValue(String(currentPage));
    }
  };
  const handlePageInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const parsed = parseInt(pageInputValue, 10);
      if (!isNaN(parsed) && parsed >= 1 && parsed <= totalPages) {
        setCurrentPage(parsed);
        setPageInputValue(String(parsed));
      } else {
        setPageInputValue(String(currentPage));
      }
      (e.target as HTMLInputElement).blur();
    }
  };

  // ── Send reminder email to a participant ───────────────────────────────────
  const handleSendReminder = async (p: Participante) => {
    if (!p.email || !document) return;
    setSendingReminderFor(p.id);
    try {
      const res = await fetch('/api/documentos/send-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantEmail: p.email,
          participantName: p.nombre,
          documentName: document.nombre,
          documentId: document.id,
        }),
      });
      if (res.ok) {
        const participantIndex = participantes.findIndex((part) => part.id === p.id);
        if (participantIndex >= 0) {
          const key = `${docId}:${participantIndex}`;
          setParticipantDetails((current) => {
            const next = { ...current };
            delete next[key];
            return next;
          });
        }
        setReminderSentFor((prev) => new Set(prev).add(p.id));
        // Update local participant state with new fecha_recordatorio
        const now = new Date().toISOString();
        setParticipantes((prev) =>
          prev.map((part) => (part.id === p.id ? { ...part, fecha_recordatorio: now } : part))
        );
        // Clear "sent" indicator after 3 seconds
        setTimeout(() => {
          setReminderSentFor((prev) => {
            const next = new Set(prev);
            next.delete(p.id);
            return next;
          });
        }, 3000);
      } else if (res.status === 429) {
        // Already sent today — update local state so button disables immediately
        const body = await res.json().catch(() => ({}));
        console.warn('[visor-documento] Recordatorio ya enviado hoy:', body.error);
        // Ensure fecha_recordatorio reflects today so the button stays disabled
        setParticipantes((prev) =>
          prev.map((part) =>
            part.id === p.id && !part.fecha_recordatorio
              ? { ...part, fecha_recordatorio: new Date().toISOString() }
              : part
          )
        );
      }
    } catch (err) {
      console.error('[visor-documento] Error al enviar recordatorio:', err);
    } finally {
      setSendingReminderFor(null);
    }
  };

  const loadParticipantDetails = (index: number) => {
    const key = `${docId}:${index}`;
    if (participantDetails[key] || participantDetailRequests.current[key]) return;

    setParticipantDetailsLoading((current) => ({ ...current, [key]: true }));
    setParticipantDetailsErrors((current) => ({ ...current, [key]: '' }));
    const request = (async () => {
      try {
        const response = await fetch(
          `/api/documentos/${encodeURIComponent(docId)}/participant-details?participantIndex=${index}`,
          { headers: await apiAuthHeaders(), cache: 'no-store' }
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || 'No fue posible consultar la evidencia.');
        setParticipantDetails((current) => ({ ...current, [key]: payload.data as ParticipantDetails }));
      } catch (error) {
        setParticipantDetailsErrors((current) => ({
          ...current,
          [key]: error instanceof Error ? error.message : 'No fue posible consultar la evidencia.',
        }));
      } finally {
        setParticipantDetailsLoading((current) => ({ ...current, [key]: false }));
        delete participantDetailRequests.current[key];
      }
    })();
    participantDetailRequests.current[key] = request;
  };

  const handleAccept = async () => {
    if (!document) return;
    setActionLoading(true);
    try {
      const supabase = createClient();

      // Step 1: Update THIS participant's sub_estado to 'firmo' only
      if (user?.email) {
        await supabase.rpc('update_participante_sub_estado', {
          p_documento_id: document.id,
          p_email: user.email,
          p_sub_estado: 'firmo',
        });
        setParticipantSubEstado('firmo');
      }

      logActivity('firma_completada', 'firma', { metodo: 'participacion' });

      // Step 2: Re-fetch updated participantes to check if ALL have completed
      const { data: updatedDoc } = await supabase
        .from('documentos')
        .select('participantes, estado')
        .eq('id', document.id)
        .single();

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
      const updatedParticipantes: any[] = updatedDoc?.participantes ?? [];
      const allCompleted =
        updatedParticipantes.length > 0 &&
        updatedParticipantes.every((p: any) => {
          const sub = (p.sub_estado ?? '').toLowerCase();
          return TERMINAL_SUB_ESTADOS.includes(sub);
        });

      const documentName = document.nombre || 'Documento';
      const signerName = user?.user_metadata?.full_name || user?.email || 'Un participante';

      if (allCompleted) {
        // All participants have completed — close the document
        const completedAt = new Date().toISOString();
        await supabase
          .from('documentos')
          .update({ estado: 'completado', fecha_completado: completedAt })
          .eq('id', document.id);
        setDocument((prev) =>
          prev ? { ...prev, estado: 'completado', fecha_completado: completedAt } : prev
        );
        logActivity('documento_completado', 'firma', {
          estado_nuevo: 'completado',
          total_participantes: updatedParticipantes.length,
        });

        // ── Auto-generate XML evidence and NOM-151 constancia ──────────────
        // Fire-and-forget: both run in background, UI will reflect via polling
        let generatedPadesPath: string | undefined;

        // Collect sealed_pdf_path if already exists
        if (document.sealed_pdf_path) {
          generatedPadesPath = document.sealed_pdf_path;
        }

        // Preserve the uploaded file and generate a derived PDF that contains the
        // signature stamp selected by each participant before related evidence is issued.
        const stampGenPromise = (async () => {
          if (generatedPadesPath || !canSealSignedPdf || isTemplateDocumentMimeType(document.file_type))
            return generatedPadesPath;
          signatureStampGenerationRef.current.add(document.id);
          try {
            const stampRes = await fetch(
              `/api/documentos/${encodeURIComponent(document.id)}/seal-signatures`,
              {
                method: 'POST',
                headers: await apiAuthHeaders(),
              }
            );
            const stampJson = await stampRes.json().catch(() => ({}));
            if (!stampRes.ok || !stampJson.storage_path) {
              throw new Error(
                stampJson.error || stampRes.statusText || 'No se pudo generar el PDF final firmado'
              );
            }

            generatedPadesPath = stampJson.storage_path;
            setDocument((prev) =>
              prev
                ? {
                    ...prev,
                    sealed_pdf_path: stampJson.storage_path,
                    file_url: `/api/documentos/${encodeURIComponent(document.id)}/viewer-file?variant=original`,
                  }
                : prev
            );
            return generatedPadesPath;
          } catch (stampErr) {
            console.error('[auto-generate] PDF con estampa de firma:', stampErr);
            throw stampErr;
          }
        })();

        // seal-signatures enqueues the server-side V2 finalization. The browser
        // only refreshes persisted presentation state afterward.
        Promise.allSettled([stampGenPromise]).then(async ([stampResult]) => {
          if (stampResult.status !== 'fulfilled') return;
          try {
            setNom151Generating(true);
            const constanciaRes = await fetch(
              `/api/nom151/constancia?documento_id=${document.id}`,
              { headers: await apiAuthHeaders() }
            );
            if (!constanciaRes.ok) return;
            const constanciaJson = await constanciaRes.json();
            setNom151Data(constanciaJson.verified ? (constanciaJson.data ?? null) : null);
          } catch (nom151Err) {
            console.error('[auto-generate] No se pudo refrescar NOM-151:', nom151Err);
          } finally {
            setNom151Generating(false);
          }
        });
        // ──────────────────────────────────────────────────────────────────

        try {
          if (document.owner_id && user?.id !== document.owner_id) {
            await createNotification({
              userId: document.owner_id,
              type: 'document',
              title: 'Participante firmó el documento',
              description: `${signerName} ha participado en "${documentName}".`,
              priority: 'media',
              metadata: { documentoId: document.id, documentName, signerEmail: user?.email },
            });
          }
          if (user?.id) {
            await createNotification({
              userId: user.id,
              type: 'document',
              title: 'Participación registrada',
              description: `Tu participación en "${documentName}" fue registrada exitosamente.`,
              priority: 'baja',
              metadata: { documentoId: document.id, documentName },
            });
          }
          if (document.owner_id) {
            await createNotification({
              userId: document.owner_id,
              type: 'document',
              title: 'Documento completado',
              description: `El documento "${documentName}" ha sido completado por todos los participantes.`,
              priority: 'alta',
              metadata: { documentoId: document.id, documentName },
            });
          }
        } catch {
          // Non-blocking
        }
      } else {
        // Not all completed yet — just notify owner that this participant signed
        try {
          if (document.owner_id && user?.id !== document.owner_id) {
            await createNotification({
              userId: document.owner_id,
              type: 'document',
              title: 'Participante firmó el documento',
              description: `${signerName} ha participado en "${documentName}".`,
              priority: 'media',
              metadata: { documentoId: document.id, documentName, signerEmail: user?.email },
            });
          }
          if (user?.id) {
            await createNotification({
              userId: user.id,
              type: 'document',
              title: 'Participación registrada',
              description: `Tu participación en "${documentName}" fue registrada exitosamente.`,
              priority: 'baja',
              metadata: { documentoId: document.id, documentName },
            });
          }
        } catch {
          // Non-blocking
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!document || !rejectMotivo.trim()) return;
    setActionLoading(true);
    try {
      const noteContent = rejectDescripcion.trim()
        ? `${rejectMotivo}: ${rejectDescripcion}`
        : rejectMotivo;

      // Use server-side API to bypass RLS (participants can't UPDATE documentos directly)
      const res = await fetch('/api/documentos/update-estado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rechazar',
          documentoId: document.id,
          motivo: rejectMotivo,
          descripcion: rejectDescripcion.trim() || undefined,
          userEmail: user?.email,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error ?? 'Error al rechazar el documento');
      }

      const result = await res.json();

      setDocument((prev) => (prev ? { ...prev, estado: 'rechazado' } : prev));
      logActivity('firma_rechazada', 'firma', {
        motivo: rejectMotivo,
        descripcion: rejectDescripcion || undefined,
        estado_nuevo: 'rechazado',
      });

      // Update local participant state from API response
      if (result.participantes) {
        setParticipantes((prev) =>
          prev.map((p) => {
            const updated = result.participantes.find(
              (rp: any) => (rp.email ?? '').toLowerCase() === (p.email ?? '').toLowerCase()
            );
            if (updated) return { ...p, sub_estado: updated.sub_estado };
            return p;
          })
        );
      } else {
        setParticipantes((prev) =>
          prev.map((p) => {
            if (p.email === user?.email) return { ...p, sub_estado: 'rechazo' };
            if (p.email) return { ...p, sub_estado: 'cancelo' };
            return p;
          })
        );
      }
      setParticipantSubEstado('rechazo');

      // Save rejection note as public
      try {
        const supabase = createClient();
        const authorNombre =
          user?.user_metadata?.full_name || user?.user_metadata?.nombre || user?.email || 'Usuario';
        const { data: insertedNote } = await supabase
          .from('document_notes')
          .insert({
            documento_id: document.id,
            author_id: user?.id,
            author_nombre: authorNombre,
            content: noteContent,
            tipo: 'rechazo',
            visibilidad: 'publica',
          })
          .select(
            'id, documento_id, author_id, author_nombre, content, tipo, visibilidad, created_at'
          )
          .single();
        if (insertedNote) {
          setNotes((prev) => [insertedNote as DocumentNote, ...prev]);
        }
      } catch {
        // Non-blocking
      }

      try {
        const documentName = document.nombre || 'Documento';
        const rejectorName = user?.user_metadata?.full_name || user?.email || 'Un participante';
        if (document.owner_id && user?.id !== document.owner_id) {
          await createNotification({
            userId: document.owner_id,
            type: 'alert',
            title: 'Documento rechazado',
            description: `${rejectorName} rechazó el documento "${documentName}". Motivo: ${rejectMotivo}`,
            priority: 'alta',
            metadata: { documentoId: document.id, documentName, reason: rejectMotivo },
          });
        }
        if (user?.id) {
          await createNotification({
            userId: user.id,
            type: 'alert',
            title: 'Rechazaste un documento',
            description: `Rechazaste el documento "${documentName}".`,
            priority: 'media',
            metadata: { documentoId: document.id, documentName },
          });
        }
      } catch {
        // Non-blocking
      }

      setShowRejectModal(false);
      setRejectMotivo('');
      setRejectDescripcion('');
      setRejectConfirmStep(false);
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRequestChanges = async () => {
    if (!document || !changesComment.trim()) return;
    setActionLoading(true);
    try {
      // Use server-side API to bypass RLS
      const res = await fetch('/api/documentos/update-estado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'en_espera', documentoId: document.id }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error ?? 'Error al actualizar el estado');
      }
      setDocument((prev) => (prev ? { ...prev, estado: 'en_espera' } : prev));
      logActivity('documento_editado', 'ciclo_de_vida', {
        tipo: changesTipo,
        comentario: changesComment.trim(),
        estado_nuevo: 'en_espera',
      });

      // Save note about the request
      try {
        const supabaseNote = createClient();
        const authorNombre =
          user?.user_metadata?.full_name || user?.user_metadata?.nombre || user?.email || 'Usuario';
        const noteText = `[${changesTipo}] ${changesComment.trim()}`;
        const { data: insertedNote } = await supabaseNote
          .from('document_notes')
          .insert({
            documento_id: document.id,
            author_id: user?.id,
            author_nombre: authorNombre,
            content: noteText,
            tipo: 'general',
            visibilidad: 'publica',
          })
          .select(
            'id, documento_id, author_id, author_nombre, content, tipo, visibilidad, created_at'
          )
          .single();
        if (insertedNote) {
          setNotes((prev) => [insertedNote as DocumentNote, ...prev]);
        }
      } catch {
        // Non-blocking
      }

      try {
        const documentName = document.nombre || 'Documento';
        const requesterName = user?.user_metadata?.full_name || user?.email || 'Un participante';
        if (document.owner_id && user?.id !== document.owner_id) {
          await createNotification({
            userId: document.owner_id,
            type: 'alert',
            title: 'Solicitud de cambios',
            description: `${requesterName} solicitó cambios en "${documentName}": ${changesComment.trim()}`,
            priority: 'alta',
            metadata: { documentoId: document.id, documentName },
          });
        }
      } catch {
        // Non-blocking
      }

      setShowChangesModal(false);
      setChangesComment('');
      setChangesTipo('Solicitud de Cambios en el Documento');
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelDocument = async () => {
    if (!document || !cancelMotivo.trim()) return;
    setActionLoading(true);
    try {
      // Use server-side API to bypass RLS (service role updates both document and participants)
      const res = await fetch('/api/documentos/update-estado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cancelar',
          documentoId: document.id,
          motivo: cancelMotivo,
          descripcion: cancelDescripcion.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error ?? 'Error al cancelar el documento');
      }
      const result = await res.json();
      const now = result.cancelado_at ?? new Date().toISOString();

      setDocument((prev) =>
        prev
          ? {
              ...prev,
              estado: 'cancelado',
              cancelacion_motivo: cancelMotivo,
              cancelacion_descripcion: cancelDescripcion.trim() || undefined,
              cancelado_at: now,
            }
          : prev
      );
      logActivity('documento_cancelado', 'ciclo_de_vida', {
        motivo: cancelMotivo,
        descripcion: cancelDescripcion.trim() || undefined,
        estado_nuevo: 'cancelado',
      });

      // Update local participant state from API response
      if (result.participantes) {
        setParticipantes((prev) =>
          prev.map((p) => {
            const updated = result.participantes.find(
              (rp: any) => (rp.email ?? '').toLowerCase() === (p.email ?? '').toLowerCase()
            );
            if (updated) return { ...p, sub_estado: updated.sub_estado };
            return p;
          })
        );
      } else {
        setParticipantes((prev) => prev.map((p) => ({ ...p, sub_estado: 'cancelo' })));
      }

      // Save cancellation note as public
      try {
        const authorNombre =
          user?.user_metadata?.full_name || user?.user_metadata?.nombre || user?.email || 'Usuario';
        const noteContent = cancelDescripcion.trim()
          ? `${cancelMotivo}: ${cancelDescripcion}`
          : cancelMotivo;
        const supabaseNote = createClient();
        const { data: insertedNote } = await supabaseNote
          .from('document_notes')
          .insert({
            documento_id: document.id,
            author_id: user?.id,
            author_nombre: authorNombre,
            content: noteContent,
            tipo: 'cancelacion',
            visibilidad: 'publica',
          })
          .select(
            'id, documento_id, author_id, author_nombre, content, tipo, visibilidad, created_at'
          )
          .single();
        if (insertedNote) {
          setNotes((prev) => [insertedNote as DocumentNote, ...prev]);
        }
      } catch {
        // Non-blocking
      }

      try {
        const documentName = document.nombre || 'Documento';
        for (const p of participantes) {
          if (p.id && p.id !== user?.id) {
            await createNotification({
              userId: p.id,
              type: 'alert',
              title: 'Documento cancelado',
              description: `El documento "${documentName}" ha sido cancelado. Motivo: ${cancelMotivo}`,
              priority: 'alta',
              metadata: { documentoId: document.id, documentName },
            });
          }
        }
      } catch {
        // Non-blocking
      }

      setShowCancelDocModal(false);
      setCancelMotivo('');
      setCancelDescripcion('');
      setCancelConfirmStep(false);
    } catch (err) {
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  // ── Send chat message ──────────────────────────────────────────────────────
  const handleSendMessage = async () => {
    if (!chatInput.trim() || !user || !docId || chatSending) return;
    const content = chatInput.trim();
    setChatInput('');
    setChatSending(true);

    try {
      const supabase = createClient();
      const senderNombre =
        user.user_metadata?.full_name || user.user_metadata?.nombre || user.email || 'Usuario';

      const { error } = await supabase.from('document_chat_messages').insert({
        documento_id: docId,
        sender_id: user.id,
        sender_nombre: senderNombre,
        content,
      });

      if (error) {
        console.error('[chat] Error sending message:', error);
        // Restore input on error
        setChatInput(content);
      } else {
        logActivity('mensaje_enviado', 'chat', { preview: content.slice(0, 80) });
      }
    } catch (err) {
      console.error('[chat] Error:', err);
      setChatInput(content);
    } finally {
      setChatSending(false);
    }
  };

  const handleChatKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const estadoInfo = document
    ? estadoConfig[document.estado] || {
        label: document.estado?.toUpperCase() || '—',
        color: 'text-gray-700',
        bg: 'bg-gray-100',
      }
    : null;

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'Sin vencimiento';
    return formatLocalTimestampWithOffset(dateStr, {
      dateStyle: 'long',
      timeStyle: 'short',
    });
  };

  const formatChatTime = (dateStr: string) => {
    return formatLocalTimestampWithOffset(dateStr, {
      dateStyle: 'short',
      timeStyle: 'short',
      hour12: false,
    });
  };

  const formatSize = (bytes?: number) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getInitials = (nombre: string) => {
    return nombre
      .split(' ')
      .slice(0, 2)
      .map((n) => n[0])
      .join('')
      .toUpperCase();
  };

  const formatDisplayName = (value?: string | null) => {
    if (!value) return '—';
    return value
      .trim()
      .toLocaleLowerCase('es-MX')
      .replace(
        /(^|[\s'-])([a-záéíóúüñ])/g,
        (_, separator: string, letter: string) => `${separator}${letter.toLocaleUpperCase('es-MX')}`
      );
  };

  const formatNoteDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      const now = new Date();
      const diffMs = now.getTime() - d.getTime();
      const diffMin = Math.floor(diffMs / 60000);
      if (diffMin < 1) return 'hace menos de un minuto';
      if (diffMin < 60) return `hace ${diffMin} minuto${diffMin > 1 ? 's' : ''}`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `hace ${diffHr} hora${diffHr > 1 ? 's' : ''}`;
      return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // ── Participant state config (estado principal + sub_estado) ───────────────
  // Main estados (firmó, rechazó, canceló, postergó/en espera)
  const participanteEstadoConfig: Record<
    string,
    { label: string; color: string; bg: string; borderColor: string; icon: React.ReactNode }
  > = {
    pendiente: {
      label: 'Pendiente',
      color: 'text-yellow-700',
      bg: 'bg-yellow-50',
      borderColor: 'border-yellow-300',
      icon: <Clock size={11} />,
    },
    firmado: {
      label: 'Firmó',
      color: 'text-green-700',
      bg: 'bg-green-50',
      borderColor: 'border-green-300',
      icon: <CheckCircle2 size={11} />,
    },
    rechazado: {
      label: 'Rechazó',
      color: 'text-red-700',
      bg: 'bg-red-50',
      borderColor: 'border-red-300',
      icon: <XCircle size={11} />,
    },
    completado: {
      label: 'Firmó',
      color: 'text-green-700',
      bg: 'bg-green-50',
      borderColor: 'border-green-300',
      icon: <CheckCircle2 size={11} />,
    },
    cancelado: {
      label: 'Canceló',
      color: 'text-slate-700',
      bg: 'bg-slate-100',
      borderColor: 'border-slate-300',
      icon: <XCircle size={11} />,
    },
    en_espera: {
      label: 'Postergó',
      color: 'text-orange-700',
      bg: 'bg-orange-50',
      borderColor: 'border-orange-300',
      icon: <Clock size={11} />,
    },
  };

  // Sub-estados (only shown when estado is "en_proceso" / pendiente)
  const subEstadoConfig: Record<
    string,
    { label: string; color: string; bg: string; borderColor: string; dot: string }
  > = {
    sin_revisar: {
      label: 'Sin revisar',
      color: 'text-slate-500',
      bg: 'bg-slate-50',
      borderColor: 'border-slate-200',
      dot: 'bg-slate-400',
    },
    en_revision: {
      label: 'En revisión',
      color: 'text-blue-600',
      bg: 'bg-blue-50',
      borderColor: 'border-blue-200',
      dot: 'bg-blue-500',
    },
    firmo: {
      label: 'Firmado',
      color: 'text-green-700',
      bg: 'bg-green-50',
      borderColor: 'border-green-200',
      dot: 'bg-green-500',
    },
    firmado: {
      label: 'Firmado',
      color: 'text-green-700',
      bg: 'bg-green-50',
      borderColor: 'border-green-200',
      dot: 'bg-green-500',
    },
    rechazo: {
      label: 'Rechazó',
      color: 'text-red-700',
      bg: 'bg-red-50',
      borderColor: 'border-red-200',
      dot: 'bg-red-500',
    },
    rechazado: {
      label: 'Rechazó',
      color: 'text-red-700',
      bg: 'bg-red-50',
      borderColor: 'border-red-200',
      dot: 'bg-red-500',
    },
    aprobo: {
      label: 'Aprobado',
      color: 'text-blue-700',
      bg: 'bg-blue-50',
      borderColor: 'border-blue-200',
      dot: 'bg-blue-500',
    },
    aprobado: {
      label: 'Aprobado',
      color: 'text-blue-700',
      bg: 'bg-blue-50',
      borderColor: 'border-blue-200',
      dot: 'bg-blue-500',
    },
    cancelo: {
      label: 'Cancelado',
      color: 'text-slate-600',
      bg: 'bg-slate-100',
      borderColor: 'border-slate-300',
      dot: 'bg-slate-400',
    },
    cancelado: {
      label: 'Cancelado',
      color: 'text-slate-600',
      bg: 'bg-slate-100',
      borderColor: 'border-slate-300',
      dot: 'bg-slate-400',
    },
  };

  // Determine which badge(s) to show for a participant
  const getParticipantBadges = (p: Participante) => {
    const estadoKey = p.estado?.toLowerCase() || 'pendiente';
    const subKey = p.sub_estado || 'en_revision';
    const isTerminalEstado = [
      'firmado',
      'completado',
      'rechazado',
      'cancelado',
      'en_espera',
    ].includes(estadoKey);
    const isTerminalSub = [
      'firmo',
      'firmado',
      'rechazo',
      'rechazado',
      'aprobo',
      'aprobado',
      'cancelo',
      'cancelado',
    ].includes(subKey);

    if (isTerminalEstado) {
      // Show only the terminal estado badge
      const cfg = participanteEstadoConfig[estadoKey] || participanteEstadoConfig['pendiente'];
      return { main: cfg, sub: null };
    }

    if (isTerminalSub) {
      // Show sub_estado terminal badge
      const subCfg = subEstadoConfig[subKey] || subEstadoConfig['en_revision'];
      return { main: null, sub: subCfg };
    }

    // "pendiente" / "en_proceso" → show sub_estado badge
    const subCfg = subEstadoConfig[subKey] || subEstadoConfig['en_revision'];
    return { main: null, sub: subCfg };
  };

  const getActivityIcon = (action: string, category?: string) => {
    const a = action?.toLowerCase() || '';
    const c = category?.toLowerCase() || '';
    if (a === 'documento_creado') return <FilePlus size={14} />;
    if (a === 'documento_visto' || a === 'documento_abierto' || a.includes('visualiz'))
      return <Eye size={14} />;
    if (a === 'documento_completado') return <CheckCircle2 size={14} />;
    if (a === 'documento_cancelado' || a === 'documento_anulado') return <XCircle size={14} />;
    if (a === 'documento_vencido') return <Clock size={14} />;
    if (a === 'documento_editado') return <PenLine size={14} />;
    if (a === 'participante_asignado' || a === 'participante_sustituido')
      return <UserPlus size={14} />;
    if (a === 'participante_removido' || a === 'participant_uninvited') return <UserMinus size={14} />;
    if (a === 'cambio_estado_participacion') return <RefreshCw size={14} />;
    if (a === 'firma_completada' || a === 'autografa_capturada') return <PenLine size={14} />;
    if (a === 'firma_rechazada' || a === 'aprobacion_rechazada') return <XCircle size={14} />;
    if (a === 'firma_iniciada') return <PenLine size={14} />;
    if (a === 'aprobacion_otorgada') return <CheckCircle2 size={14} />;
    if (a === 'invitacion_enviada' || a === 'invitacion_reenviada' || a === 'recordatorio_enviado')
      return <Bell size={14} />;
    if (a === 'descarga_solicitada' || a === 'descarga_completada') return <Download size={14} />;
    if (a === 'nom151_generado' || a === 'nom151_solicitado') return <Shield size={14} />;
    if (a.includes('acceso_denegado') || a.includes('intento_fallido') || a.includes('sospechoso'))
      return <AlertTriangle size={14} />;
    if (c === 'seguridad') return <Shield size={14} />;
    if (c === 'notificacion') return <Bell size={14} />;
    if (c === 'firma') return <PenLine size={14} />;
    if (c === 'acceso') return <Eye size={14} />;
    if (c === 'participantes') return <UserPlus size={14} />;
    if (a === 'nota_agregada' || c === 'nota') return <StickyNote size={14} />;
    if (a === 'mensaje_enviado' || c === 'chat') return <MessageSquare size={14} />;
    if (c === 'edicion') return <Edit3 size={14} />;
    return <Activity size={14} />;
  };

  const getActivityIconColors = (action: string, category?: string) => {
    const a = action?.toLowerCase() || '';
    const c = category?.toLowerCase() || '';
    if (a === 'documento_creado') return { bg: 'bg-indigo-100', text: 'text-indigo-600' };
    if (a === 'documento_visto' || a === 'documento_abierto' || a.includes('visualiz'))
      return { bg: 'bg-blue-100', text: 'text-blue-600' };
    if (a === 'documento_completado') return { bg: 'bg-emerald-100', text: 'text-emerald-600' };
    if (a === 'documento_cancelado' || a === 'documento_anulado')
      return { bg: 'bg-slate-100', text: 'text-slate-500' };
    if (a === 'documento_vencido') return { bg: 'bg-rose-100', text: 'text-rose-600' };
    if (a === 'documento_editado') return { bg: 'bg-amber-100', text: 'text-amber-600' };
    if (a.startsWith('legal_hold_')) return { bg: 'bg-amber-100', text: 'text-amber-700' };
    if (a === 'participante_asignado' || a === 'participante_sustituido')
      return { bg: 'bg-purple-100', text: 'text-purple-600' };
    if (a === 'participante_removido' || a === 'participant_uninvited') return { bg: 'bg-red-100', text: 'text-red-500' };
    if (a === 'cambio_estado_participacion') return { bg: 'bg-cyan-100', text: 'text-cyan-600' };
    if (a === 'firma_completada' || a === 'autografa_capturada')
      return { bg: 'bg-green-100', text: 'text-green-600' };
    if (a === 'firma_rechazada' || a === 'aprobacion_rechazada')
      return { bg: 'bg-red-100', text: 'text-red-600' };
    if (a === 'firma_iniciada') return { bg: 'bg-teal-100', text: 'text-teal-600' };
    if (a === 'aprobacion_otorgada') return { bg: 'bg-blue-100', text: 'text-blue-600' };
    if (a === 'invitacion_enviada' || a === 'invitacion_reenviada' || a === 'recordatorio_enviado')
      return { bg: 'bg-amber-100', text: 'text-amber-600' };
    if (a === 'descarga_solicitada' || a === 'descarga_completada')
      return { bg: 'bg-cyan-100', text: 'text-cyan-600' };
    if (a === 'nom151_generado' || a === 'nom151_solicitado')
      return { bg: 'bg-violet-100', text: 'text-violet-600' };
    if (a.includes('acceso_denegado') || a.includes('intento_fallido') || a.includes('sospechoso'))
      return { bg: 'bg-red-100', text: 'text-red-500' };
    if (c === 'seguridad') return { bg: 'bg-slate-100', text: 'text-slate-600' };
    if (c === 'notificacion') return { bg: 'bg-amber-100', text: 'text-amber-600' };
    if (c === 'firma') return { bg: 'bg-green-100', text: 'text-green-600' };
    if (c === 'acceso') return { bg: 'bg-blue-100', text: 'text-blue-600' };
    if (c === 'participantes') return { bg: 'bg-purple-100', text: 'text-purple-600' };
    if (a === 'nota_agregada' || c === 'nota')
      return { bg: 'bg-yellow-100', text: 'text-yellow-600' };
    if (a === 'mensaje_enviado' || c === 'chat') return { bg: 'bg-sky-100', text: 'text-sky-600' };
    if (c === 'edicion') return { bg: 'bg-amber-100', text: 'text-amber-600' };
    return { bg: 'bg-gray-100', text: 'text-gray-500' };
  };

  const formatActivityDate = (dateStr: string) => {
    return formatEvidenceTimestamp(dateStr);
  };

  const getActivityLabel = (action: string, event?: ActivityEvent) => {
    const map: Record<string, string> = {
      documento_creado: 'Documento creado',
      documento_editado: 'Documento modificado',
      documento_completado: 'Documento completado',
      documento_vencido: 'Documento vencido',
      documento_cancelado: 'Documento cancelado',
      documento_anulado: 'Documento anulado',
      documento_restaurado: 'Documento restaurado',
      documento_abierto: 'Documento abierto',
      documento_visto: 'Documento visualizado',
      descarga_solicitada: 'Descarga solicitada',
      descarga_completada: 'Descarga completada',
      vista_previa_generada: 'Vista previa generada',
      participante_asignado: 'Participante asignado',
      participante_removido: 'Participante removido',
      PARTICIPANT_UNINVITED: 'Participante desinvitado',
      PARTICIPANT_INVITED: 'Participante invitado',
      participante_sustituido: 'Participante sustituido',
      cambio_estado_participacion: 'Cambio de estado de participación',
      invitacion_enviada: 'Invitación enviada',
      invitacion_reenviada: 'Invitación reenviada',
      recordatorio_enviado: 'Recordatorio enviado',
      notificacion_completado_enviada: 'Notificación de completado enviada',
      firma_iniciada: 'Proceso de firma iniciado',
      firma_completada: 'Firma registrada',
      firma_rechazada: 'Participación rechazada',
      firma_delegada: 'Firma delegada',
      aprobacion_otorgada: 'Documento aprobado',
      aprobacion_rechazada: 'Aprobación rechazada',
      nom151_generado: 'Constancia NOM-151 generada',
      nom151_solicitado: 'Constancia NOM-151 solicitada',
      nom151_verificado: 'Constancia NOM-151 verificada',
      blockchain_notarizado: 'Notarizado en blockchain',
      blockchain_verificado: 'Verificado en blockchain',
      intento_fallido: 'Intento fallido',
      acceso_denegado: 'Acceso denegado',
      actividad_sospechosa_detectada: 'Actividad sospechosa detectada',
      bloqueo_por_rate_limit: 'Bloqueo por límite de intentos',
      sesion_expirada: 'Sesión expirada',
      efirma_certificado_validado: 'Certificado e.firma validado',
      efirma_certificado_rechazado: 'Certificado e.firma rechazado',
      otp_enviado: 'Código OTP enviado',
      otp_verificado: 'Código OTP verificado',
      otp_fallido: 'Código OTP fallido',
      autografa_capturada: 'Firma autógrafa capturada',
      acceso_revocado: 'Acceso revocado',
      nota_agregada: 'Nota agregada',
      mensaje_enviado: 'Mensaje enviado',
      DOCUMENT_INTERNAL_IMPORT: 'Contenido incorporado al documento',
      document_source_hash_reconciled: 'Integridad del documento de origen comprobada',
      pdf_firmado_generado: 'PDF firmado generado',
      pades_bt_verified: 'Firma del PDF verificada',
      evidence_finalization_enqueued: 'Preparación de evidencias iniciada',
      certification_completed: 'Certificación final completada',
      nom151_requested: 'Constancia NOM-151 solicitada',
      nom151_verified: 'Constancia NOM-151 verificada',
      document_completed_email_queued: 'Avisos de finalización en preparación',
      document_completed_email_processing: 'Avisos de finalización en envío',
      document_completed_email_sent: 'Avisos de finalización enviados',
      certificacion_criptografica_generada: 'Constancia técnica generada',
      certificacion_criptografica_descargada: 'Constancia técnica descargada',
      LEGAL_HOLD_ACTIVATED: 'Legal Hold activado',
      LEGAL_HOLD_UPDATED: 'Legal Hold actualizado',
      LEGAL_HOLD_RELEASED: 'Legal Hold liberado',
      VIEW_ACCESS_PROTECTION_ENABLED: 'Se habilitó la protección de visualización',
      VIEW_ACCESS_PROTECTION_REENABLED: 'Se reactivó la protección de visualización',
      VIEW_ACCESS_CHALLENGE_SHOWN: 'Se solicitó el código de visualización',
      VIEW_ACCESS_FAILED: 'Se detectó un intento incorrecto de acceso',
      VIEW_ACCESS_GRANTED: 'Documento desbloqueado',
      VIEW_ACCESS_TEMPORARILY_LOCKED: 'Acceso bloqueado temporalmente',
      VIEW_ACCESS_CODE_CHANGED: 'Se modificó el código de acceso',
      VIEW_ACCESS_UNLOCKS_INVALIDATED: 'Se invalidaron desbloqueos anteriores',
      VIEW_ACCESS_PROTECTION_DISABLED: 'Se desactivó la protección de visualización',
      VIEW_ACCESS_SESSION_EXPIRED: 'Expiró el desbloqueo temporal',
    };
    // Enrich label with participant name if available
    const base = map[action] || 'Evento registrado';
    if (
      event?.participant_name &&
      (action === 'documento_visto' || action === 'documento_abierto')
    ) {
      return `Documento visualizado`;
    }
    return base;
  };

  const getActivityDetails = (event: ActivityEvent): string | null => {
    const details = event.details;
    if (!details || typeof details !== 'object') return null;
    const parts: string[] = [];
    // Skip workspace_id intentionally
    if (details.ip_address) parts.push(`IP: ${details.ip_address}`);
    if (details.device) parts.push(`Dispositivo: ${details.device}`);
    if (details.method) parts.push(`Método: ${details.method}`);
    if (details.reason) parts.push(`Motivo: ${String(details.reason)}`);
    if (details.metodo_firma) parts.push(`Método de firma: ${String(details.metodo_firma)}`);
    if (details.firma_tipo) parts.push(`Tipo de firma: ${String(details.firma_tipo)}`);
    if (details.lugar) parts.push(`Lugar: ${String(details.lugar)}`);
    if (details.estado_nuevo) parts.push(`Nuevo estado: ${String(details.estado_nuevo)}`);
    if (details.doc_status) parts.push(`Estado del documento: ${String(details.doc_status)}`);
    if (details.actor_role) parts.push(`Rol: ${String(details.actor_role)}`);
    if (details.result && details.result !== 'exitoso')
      parts.push(`Resultado: ${String(details.result)}`);
    if (details.campo) parts.push(`Campo: ${String(details.campo)}`);
    if (details.nombre_nuevo) parts.push(`Nuevo nombre: ${String(details.nombre_nuevo)}`);
    if (details.nombre_archivo) parts.push(`Archivo: ${String(details.nombre_archivo)}`);
    if (details.campos_actualizados && Array.isArray(details.campos_actualizados)) {
      parts.push(`Campos: ${(details.campos_actualizados as string[]).join(', ')}`);
    }
    if (details.total !== undefined) parts.push(`Total participantes: ${String(details.total)}`);
    if (details.visibilidad) parts.push(`Visibilidad: ${String(details.visibilidad)}`);
    if (details.preview)
      parts.push(`"${String(details.preview)}${String(details.preview).length >= 80 ? '…' : ''}"`);
    if (details.tipo) parts.push(`Tipo: ${String(details.tipo)}`);
    if (details.comentario) parts.push(`Comentario: ${String(details.comentario).slice(0, 80)}`);
    if (
      details.description &&
      typeof details.description === 'string' &&
      !details.description.includes('workspace')
    ) {
      // Only show description if it doesn't contain workspace info
      parts.unshift(details.description);
    }
    if (parts.length > 0) return parts.join(' · ');
    const explanations: Record<string, string> = {
      DOCUMENT_INTERNAL_IMPORT: 'Se incorporó contenido de otro documento al crear este expediente.',
      document_source_hash_reconciled: 'Se comprobó que el contenido de origen conserva su huella digital.',
      pades_bt_verified: 'Se verificó la firma del PDF generado.',
      evidence_finalization_enqueued: 'Se inició la preparación de las evidencias finales.',
    };
    return explanations[event.action] || null;
  };

  const effectiveCampos = React.useMemo(() => camposSolicitados, [camposSolicitados]);

  // A signature may only be rendered when its assigned participant can be
  // resolved unambiguously. Rendering a different participant's trace is worse
  // than leaving an unassigned legacy field as a placeholder.
  const getFirmaResponseForCampo = React.useCallback(
    (campo: CampoSolicitado): ParticipationResponse | null => {
      const configuredParticipantId = String(campo.participantId || '').trim();
      const assignedParticipantId =
        configuredParticipantId.toLowerCase() === 'current-user'
          ? String(document?.owner_id || '').trim()
          : configuredParticipantId;
      if (!assignedParticipantId) return null;
      const normalizedAssignedId = assignedParticipantId.toLowerCase();
      const resolvedEmail = assignedParticipantId.includes('@')
        ? normalizedAssignedId
        : participantes
            .find((participant) => participant.id === assignedParticipantId)
            ?.email?.trim()
            .toLowerCase() || null;
      const resp = participationResponses.find(
        (r) =>
          r.firma_completada &&
          (String(r.participante_id || '')
            .trim()
            .toLowerCase() === normalizedAssignedId ||
            (resolvedEmail && r.participante_email.trim().toLowerCase() === resolvedEmail))
      );
      return resp || null;
    },
    [document?.owner_id, participationResponses, participantes]
  );
  const getFirmaDataForCampo = React.useCallback(
    (campo: CampoSolicitado): string | null => getFirmaResponseForCampo(campo)?.firma_data || null,
    [getFirmaResponseForCampo]
  );

  // Field values must be linked to the assigned participant and a unique field
  // identity. A duplicate legacy label is not enough to pick a value.
  const getFilledValueForCampo = React.useCallback(
    (campo: CampoSolicitado): string => {
      const configuredParticipantId = String(campo.participantId || '').trim();
      const assignedParticipantId =
        configuredParticipantId.toLowerCase() === 'current-user'
          ? String(document?.owner_id || '').trim()
          : configuredParticipantId;
      const normalizedAssignedId = assignedParticipantId.toLowerCase();
      const resolvedEmail = assignedParticipantId.includes('@')
        ? normalizedAssignedId
        : participantes
            .find((participant) => participant.id === assignedParticipantId)
            ?.email?.trim()
            .toLowerCase() || null;
      const eligibleResponses = assignedParticipantId
        ? participationResponses.filter(
            (response) =>
              String(response.participante_id || '')
                .trim()
                .toLowerCase() === normalizedAssignedId ||
              (resolvedEmail && response.participante_email.trim().toLowerCase() === resolvedEmail)
          )
        : participationResponses;
      const matches = eligibleResponses.flatMap((response) =>
        (response.campos_completados || []).filter(
          (completed) =>
            ((campo.valueKey || campo.id) && completed.campo_id === (campo.valueKey || campo.id)) ||
            (!campo.valueKey && !campo.id && campo.label && completed.label === campo.label)
        )
      );
      const values = Array.from(
        new Set(matches.map((completed) => completed.value).filter(Boolean))
      );
      return values.length === 1 ? values[0] : '';
    },
    [document?.owner_id, participantes, participationResponses]
  );

  const templateFieldValues = React.useMemo<TemplateFieldValues>(() => {
    const values: TemplateFieldValues = {};
    effectiveCampos.forEach((campo) => {
      const key = campo.valueKey || campo.id;
      if (!key) return;
      const type = String(campo.tipo || '').toLowerCase();
      const value =
        type === 'firma' || type === 'signature'
          ? getFirmaDataForCampo(campo)
          : getFilledValueForCampo(campo);
      if (value) values[key] = value;
    });
    return values;
  }, [effectiveCampos, getFilledValueForCampo, getFirmaDataForCampo]);

  const ensureFinalSignedPdf = useCallback(async () => {
    if (!docId || signatureStampGenerationRef.current.has(docId)) return;
    signatureStampGenerationRef.current.add(docId);

    try {
      setSignedPdfError('');
      let sealBody: FormData | undefined;
      if (templateDocument) {
        const materializationValues: TemplateFieldValues = { ...templateFieldValues };
        camposSolicitados.forEach((field) => {
          if (!isConfiguredSignatureField(field)) return;
          const key = field.valueKey || field.id;
          if (key) delete materializationValues[key];
        });
        const materializedTemplate = applyTemplateFieldValues(
          templateDocument,
          materializationValues,
          { final: true }
        );
        let templateFieldMeasurements: TemplateRenderedFieldMeasurement[] = [];
        const templatePdf = await createPdfFromPublishedTemplate(materializedTemplate, {
          onFieldsMeasured: (fields) => {
            templateFieldMeasurements = fields;
          },
        });
        sealBody = new FormData();
        sealBody.append('templatePdf', templatePdf, templatePdf.name);
        sealBody.append('templateFieldMeasurements', JSON.stringify(templateFieldMeasurements));
      }
      const backgroundSeal = Boolean(document?.source_form_response_id && !sealBody);
      const response = await fetch(`/api/documentos/${encodeURIComponent(docId)}/seal-signatures${backgroundSeal ? '?background=1' : ''}`, {
        method: 'POST',
        headers: await apiAuthHeaders(),
        body: sealBody,
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 202 && payload.accepted) {
        signatureStampGenerationRef.current.delete(docId);
        void loadCryptographicCertification();
        return;
      }
      if (!response.ok || !payload.storage_path) {
        throw new Error(
          payload.code === 'PADES_PROVIDER_NOT_READY'
            ? 'El certificado institucional de Docubox no está disponible. Reintenta el cierre cuando se haya corregido su configuración.'
            : payload.error || response.statusText || 'No se pudo generar el PDF final firmado.'
        );
      }

      setDocument((current) =>
        current
          ? {
              ...current,
              sealed_pdf_path: payload.storage_path,
              file_url: `/api/documentos/${encodeURIComponent(docId)}/viewer-file?variant=original`,
              formato: 'application/pdf',
            }
          : current
      );
      await loadCryptographicCertification();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No se pudo generar el PDF final firmado.';
      console.error('[auto-generate] PDF final firmado:', error);
      setSignedPdfError(message);
      signatureStampGenerationRef.current.delete(docId);
    }
  }, [
    camposSolicitados,
    docId,
    document?.source_form_response_id,
    loadCryptographicCertification,
    templateDocument,
    templateFieldValues,
  ]);

  // Regulariza documentos completados antes de que existiera la generacion
  // automatica. No depende de abrir Descargas: al cargar el documento el
  // propietario solicita los artefactos pendientes una sola vez.
  useEffect(() => {
    if (actionTab === 'permisos' || document?.estado !== 'completado' || document.additional_access_level || !docId || !user?.id)
      return;

    const formRecentlyCompleted = Boolean(
      document.source_form_response_id &&
      document.fecha_completado &&
      Date.now() - Date.parse(document.fecha_completado) < 5 * 60 * 1000
    );

    if (
      user.id === document.owner_id &&
      canSealSignedPdf &&
      !document.sealed_pdf_path &&
      !formRecentlyCompleted &&
      !signatureStampGenerationRef.current.has(docId)
    ) {
      const templateSource = isTemplateDocumentMimeType(document.file_type);
      if (
        templateSource &&
        (!templateDocument || !participationResponsesLoaded || participationResponses.length === 0)
      )
        return;
      void ensureFinalSignedPdf();
      return;
    }

    const nom151AttemptKey = `${docId}:nom151`;
    if (
      padesBtVerified &&
      nom151Ready &&
      nom151LookupComplete &&
      !nom151Data &&
      !nom151Error &&
      !nom151Polling &&
      !nom151Generating &&
      !artifactGenerationAttemptsRef.current.has(nom151AttemptKey)
    ) {
      artifactGenerationAttemptsRef.current.add(nom151AttemptKey);
      void generateNom151({ silent: true });
    }
  }, [
    actionTab,
    docId,
    document?.estado,
    document?.additional_access_level,
    document?.file_type,
    document?.fecha_completado,
    document?.owner_id,
    document?.sealed_pdf_path,
    document?.source_form_response_id,
    ensureFinalSignedPdf,
    generateNom151,
    canSealSignedPdf,
    nom151Data,
    nom151Error,
    nom151Generating,
    nom151LookupComplete,
    nom151Polling,
    nom151Ready,
    padesBtVerified,
    participationResponses.length,
    participationResponsesLoaded,
    templateDocument,
    user?.id,
  ]);

  // Helper: render a field value correctly based on its type
  const renderFieldDisplayValue = (
    value: string,
    tipo?: string,
    casillaLabel?: string | null
  ): React.ReactNode => {
    const resolvedTipo = tipo || 'texto';
    const isCasilla = resolvedTipo === 'casilla' || resolvedTipo === 'checkbox';
    const isCheckboxValue = value === 'true' || value === 'false';

    if (isCasilla || isCheckboxValue) {
      const checked = value === 'true';
      return (
        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '14px',
              height: '14px',
              border: `2px solid ${checked ? '#2dd4bf' : '#94a3b8'}`,
              borderRadius: '3px',
              background: checked ? '#2dd4bf' : '#fff',
              flexShrink: 0,
            }}
          >
            {checked && (
              <svg width="9" height="7" viewBox="0 0 9 7" fill="none">
                <path
                  d="M1 3.5L3.5 6L8 1"
                  stroke="white"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </span>
          {casillaLabel && (
            <span style={{ fontSize: '9px', color: '#1e293b' }}>{casillaLabel}</span>
          )}
        </span>
      );
    }

    return (
      <span
        style={{
          fontSize: '9px',
          color: '#1e293b',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          width: '100%',
        }}
      >
        {value}
      </span>
    );
  };

  const participantColorMap = React.useMemo(() => {
    const map: Record<string, number> = {};
    let idx = 0;
    effectiveCampos.forEach((c) => {
      const key = c.participantId || 'sin-asignar';
      if (!(key in map)) {
        map[key] = idx % CAMPO_COLORS.length;
        idx++;
      }
    });
    return map;
  }, [effectiveCampos]);

  const camposEnPaginaActual = React.useMemo(
    () => effectiveCampos.filter((c) => (c.page || 1) === currentPage),
    [effectiveCampos, currentPage]
  );

  const getFieldOverlayStyle = (campo: CampoSolicitado): React.CSSProperties => {
    const x = campo.x ?? 5;
    const y = campo.y ?? 5;
    const w = campo.width ?? 20;
    const h = campo.height ?? 6;
    return {
      position: 'absolute',
      left: `${x}%`,
      top: `${y}%`,
      width: `${w}%`,
      height: `${h}%`,
    };
  };

  // NEW: Helper to render a campo overlay with filled value or signature stamp
  const renderCampoOverlay = (campo: CampoSolicitado, idx: number, keyPrefix: string) => {
    const colorKey = campo.participantId || 'sin-asignar';
    const colorIdx = participantColorMap[colorKey] ?? 0;
    const colors = CAMPO_COLORS[colorIdx];
    const style = getFieldOverlayStyle(campo);
    const borderColor = campo.colorHex ?? undefined;
    const bgColor = campo.colorHex ? mixFieldColorWithWhite(campo.colorHex) : undefined;
    const textColor = campo.colorHex ?? undefined;
    const displayLabel = campo.fieldConfig?.customName?.trim() || campo.label;
    const overlayFontSize = Math.max(7, (9 * zoom) / 100);

    const resolvedTipo = campo.tipo || (campo.label === 'Firma' ? 'firma' : 'texto');
    const isFirma =
      resolvedTipo === 'firma' || campo.label === 'Firma' || campo.label?.toLowerCase() === 'firma';
    // The original PDF remains on screen while final certification is pending.
    // Hide the preview overlay only when the verified final PDF is displayed.
    if (isFirma && document?.estado === 'completado' && finalDeliverableAvailable) return null;
    const filledValue = getFilledValueForCampo(campo);
    const firmaResponse = isFirma ? getFirmaResponseForCampo(campo) : null;
    const firmaData = firmaResponse?.firma_data || null;
    const savedStyle = firmaResponse?.signature_stamp_style?.trim().toUpperCase() || '';
    const savedMethod = firmaResponse?.signature_method?.trim().toLowerCase();
    const signatureType = savedMethod === 'efirma' || savedMethod === 'autografa' || savedMethod === 'clicksign'
      ? savedMethod
      : savedStyle.startsWith('E') ? 'efirma' : savedStyle.startsWith('C') ? 'clicksign' : 'autografa';

    // Preview the selected design in the original PDF while certification is pending.
    // The verified PDF embeds this same style and is shown without an overlay.
    if (isFirma && firmaResponse && (firmaData || signatureType !== 'autografa')) {
      return (
        <div
          key={`${keyPrefix}-${campo.id || campo.label}-${idx}`}
          style={{ ...style, zIndex: 10 }}
          className="absolute overflow-hidden bg-white"
          aria-label={`Vista previa de la estampa de firma ${savedStyle || getDefaultSignatureStampStyle(signatureType)}`}
        >
          <FittedSignatureStamp
            stampStyle={savedStyle || getDefaultSignatureStampStyle(signatureType)}
            signatureType={signatureType}
            signatureUrl={firmaData}
            userName={firmaResponse.participante_nombre}
            userRfc={firmaResponse.stamp_metadata?.rfc || ''}
            userCurp={firmaResponse.stamp_metadata?.curp || ''}
            participantRole={firmaResponse.stamp_metadata?.participant_role || undefined}
            participantAct={firmaResponse.stamp_metadata?.participant_act || undefined}
            signatureHash={firmaResponse.signature_hash || ''}
            signedAt={firmaResponse.firma_completada_at || ''}
            ipAddress={firmaResponse.signature_ip || ''}
            coordinates={null}
            efirmaSerial={firmaResponse.stamp_metadata?.certificate_serial || null}
            efirmaVigenciaFin={firmaResponse.stamp_metadata?.certificate_valid_until || null}
            verificationUrl={firmaResponse.stamp_metadata?.verification_url || undefined}
          />
        </div>
      );
    }

    // If non-firma field and we have a filled value — show the value
    if (!isFirma && filledValue) {
      const isCasilla = resolvedTipo === 'casilla' || resolvedTipo === 'checkbox';
      return (
        <div
          key={`${keyPrefix}-${campo.id || campo.label}-${idx}`}
          style={{
            ...style,
            zIndex: 10,
            background: 'rgba(255,255,255,0.92)',
            borderRadius: '3px',
            border: `1px solid ${borderColor || '#2dd4bf'}60`,
            display: 'flex',
            alignItems: 'center',
            padding: isCasilla ? '2px 4px' : '1px 4px',
            overflow: 'hidden',
          }}
        >
          {renderFieldDisplayValue(filledValue, resolvedTipo, campo.casillaLabel)}
        </div>
      );
    }

    // Default: show the campo label placeholder (original behavior)
    return (
      <div
        key={`${keyPrefix}-${campo.id || campo.label}-${idx}`}
        style={{ ...style, borderColor, backgroundColor: bgColor }}
        className={`flex items-center justify-center overflow-hidden rounded border ${!borderColor ? `${colors.border} ${colors.bg}` : ''}`}
      >
        <span
          className={`px-0.5 text-center font-semibold ${!textColor ? colors.text : ''}`}
          style={{
            color: textColor,
            fontSize: `${overlayFontSize}px`,
            lineHeight: 1.05,
          }}
        >
          {displayLabel}
        </span>
      </div>
    );
  };

  const handleSaveNote = async () => {
    if (!noteContent.trim() || !user || !docId || noteSaving) return;
    setNoteSaving(true);
    try {
      const supabase = createClient();
      const authorNombre =
        user.user_metadata?.full_name || user.user_metadata?.nombre || user.email || 'Usuario';

      const newNote = {
        documento_id: docId,
        author_id: user.id,
        author_nombre: authorNombre,
        content: noteContent.trim(),
        tipo: 'general' as const,
        visibilidad: noteVisibilidad,
      };

      const { data: insertedData, error } = await supabase
        .from('document_notes')
        .insert(newNote)
        .select(
          'id, documento_id, author_id, author_nombre, content, tipo, visibilidad, created_at'
        )
        .single();

      if (!error) {
        if (insertedData) {
          setNotes((prev) => [insertedData as DocumentNote, ...prev]);
        }
        logActivity('nota_agregada', 'nota', {
          visibilidad: noteVisibilidad,
          preview: noteContent.trim().slice(0, 80),
        });
        setNoteContent('');
        setNoteVisibilidad('publica');
        setShowNoteForm(false);
      } else {
        console.error('[notes] Error saving note:', error);
      }
    } catch (err) {
      console.error('[notes] Error:', err);
    } finally {
      setNoteSaving(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      const supabase = createClient();
      await supabase.from('document_notes').delete().eq('id', noteId);
    } catch (err) {
      console.error('[notes] Error deleting note:', err);
    }
  };

  const handleStartInPersonSigning = async (participant: Participante) => {
    if (!document || !participant.participant_reference_id || inPersonStartingId) return;
    setInPersonStartingId(participant.id);
    try {
      const response = await fetch(
        `/api/documentos/${encodeURIComponent(document.id)}/in-person-sessions`,
        {
          method: 'POST',
          headers: await apiAuthHeaders(true),
          body: JSON.stringify({ participantReferenceId: participant.participant_reference_id }),
        }
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(body.error || 'No fue posible iniciar la firma presencial.');
      window.location.assign(body.data.path);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'No fue posible iniciar la firma presencial.'
      );
      setInPersonStartingId(null);
    }
  };

  // ── Editor del documento ────────────────────────────────────────────────────
  const [editModal, setEditModal] = useState<'datos' | 'archivo' | 'participantes' | 'ajustes' | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [editNotice, setEditNotice] = useState('');
  const [editFile, setEditFile] = useState<File | null>(null);
  const [editDocConfig, setEditDocConfig] = useState<DocumentConfig>({
    nombre: '',
    descripcion: '',
    numeroOficio: '',
    grupotipoId: '',
    tipoDocumentoId: '',
    otroTipoDocumento: '',
    ruta: 'raiz',
    etiquetasIds: [],
    additionalMetadata: [],
  });
  const [editParticipants, setEditParticipants] = useState<Participant[]>([]);
  const [editParticipantMode, setEditParticipantMode] = useState<ParticipantMode>(null);
  const [editParticipationOrder, setEditParticipationOrder] = useState('');
  const [editSettings, setEditSettings] = useState<DocumentSettings>({
    title: '',
    message: '',
    deadline: '',
    reminderDays: '3',
    requireAllSignatures: true,
    allowDecline: false,
  });
  const [editPlacedFields, setEditPlacedFields] = useState<PlacedField[]>([]);
  const [editPreviewLoading, setEditPreviewLoading] = useState(false);
  const editPreviewRequest = useRef<AbortController | null>(null);
  const editableDocument = Boolean(document && canEditDocument && canEditDocumentInProgress({
    ...document,
    participantes: document.participantes || participantes,
  }));

  useEffect(() => () => editPreviewRequest.current?.abort(), []);

  const closeEditModal = () => {
    if (editSaving) return;
    editPreviewRequest.current?.abort();
    setEditModal(null);
  };

  const handleOpenEditModal = async (modal: 'datos' | 'archivo' | 'participantes' | 'ajustes') => {
    if (!document || !editableDocument) return;

    setEditModal(modal);
    setEditNotice('');
    setEditError('');
    setEditFile(null);
    setEditPreviewLoading(false);
    if (modal === 'datos') {
      const otherType = document.otro_tipo_documento;
      setEditDocConfig({
        nombre: document.nombre || '',
        descripcion: document.descripcion || '',
        numeroOficio: document.numero_oficio || '',
        grupotipoId: document.grupo_tipo_documento_id || '',
        tipoDocumentoId: document.tipo_documento_id || (otherType && otherType !== 'No especificado' ? '__otros__' : ''),
        otroTipoDocumento: otherType || '',
        ruta: 'raiz',
        etiquetasIds: document.etiquetas_ids || [],
        additionalMetadata: [],
      });
    }
    if (modal === 'participantes' || modal === 'ajustes') {
      setEditParticipants(participantes.map((participant) => {
        const original = document.participantes?.find((entry) => entry.id === participant.id);
        const action = (participant.acto || '').toLowerCase();
        const role =
          action === 'firmante' || action === 'aprobador' || action === 'testigo' ? action : 'observador';
        const method = (participant.metodo_firma || '').toLowerCase();
        const methods = Array.isArray(original?.tipoFirma)
          ? original.tipoFirma.filter((value): value is string => typeof value === 'string')
          : [];
        return {
          id: participant.id,
          name: participant.nombre,
          email: participant.email,
          role,
          configured: true,
          acto: participant.acto,
          rolDocumento: participant.rolDocumento,
          tipoFirma: methods.length ? methods : [/sat|efirma/.test(method) ? 'efirma' : /click/.test(method) ? 'clicksign' : 'autografa'],
          tipoNotificacion: Array.isArray(original?.tipoNotificacion) ? original.tipoNotificacion : undefined,
          mensajePersonalizado: typeof original?.mensajePersonalizado === 'string' ? original.mensajePersonalizado : undefined,
          deliveryMode: participant.delivery_mode,
        };
      }));
      setEditParticipantMode(document.participant_mode || null);
      setEditParticipationOrder(document.participation_order || '');
    }
    if (modal !== 'ajustes') return;

    setEditSettings((current) => ({ ...current, deadline: asLocalDeadline(document.vencimiento) }));
    setEditPlacedFields(camposSolicitados.map((field, index) => ({
      ...(field as Partial<PlacedField>),
      id: field.id || field.valueKey || 'campo-' + index,
      label: field.label,
      icon: null,
      x: field.x ?? 5,
      y: field.y ?? 5,
      width: field.width ?? 20,
      height: field.height ?? 6,
      participantId: field.participantId ?? undefined,
      participantName: field.participantName ?? undefined,
    })));
    if (templateDocument) return;

    const controller = new AbortController();
    editPreviewRequest.current?.abort();
    editPreviewRequest.current = controller;
    setEditPreviewLoading(true);
    try {
      const response = await fetch('/api/documentos/' + encodeURIComponent(docId) + '/viewer-file?variant=original', {
        headers: await apiAuthHeaders(), signal: controller.signal, cache: 'no-store',
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || 'No fue posible cargar el PDF para editar los campos.');
      }
      const blob = await response.blob();
      if (!controller.signal.aborted) setEditFile(new File([blob], 'documento.pdf', { type: 'application/pdf' }));
    } catch (error) {
      if (!controller.signal.aborted) setEditError(error instanceof Error ? error.message : 'No fue posible cargar el archivo.');
    } finally {
      if (!controller.signal.aborted) setEditPreviewLoading(false);
    }
  };

  const updateDocumentThroughApi = async (updates: Record<string, unknown>) => {
    if (!document) throw new Error('Documento no disponible.');
    const response = await fetch('/api/documentos/' + encodeURIComponent(document.id) + '/edit', {
      method: 'PATCH',
      headers: await apiAuthHeaders(true),
      body: JSON.stringify({ updates }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'No fue posible guardar los cambios.');
    setDocument((current) => current ? { ...current, ...payload.data } : current);
  };

  const saveDocumentEdit = async (save: () => Promise<void>) => {
    if (editSaving) return;
    setEditError('');
    setEditSaving(true);
    workspaceAction?.onSavingChange(true);
    try {
      await save();
      setEditModal(null);
      setEditNotice('Cambios guardados.');
      workspaceAction?.onUpdated();
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'No fue posible guardar los cambios.');
    } finally {
      workspaceAction?.onSavingChange(false);
      setEditSaving(false);
    }
  };

  const handleSaveDocumentData = () => saveDocumentEdit(async () => {
    const name = editDocConfig.nombre.trim();
    if (!name) throw new Error('Escribe un nombre para el documento.');
    const customType = editDocConfig.tipoDocumentoId === '__otros__';
    if (customType && !editDocConfig.otroTipoDocumento.trim()) {
      throw new Error('Especifica el tipo de documento.');
    }
    await updateDocumentThroughApi({
      nombre: name,
      descripcion: editDocConfig.descripcion.trim() || null,
      numero_oficio: editDocConfig.numeroOficio.trim() || null,
      grupo_tipo_documento_id: editDocConfig.grupotipoId || null,
      tipo_documento_id: customType ? null : editDocConfig.tipoDocumentoId || null,
      otro_tipo_documento: customType ? editDocConfig.otroTipoDocumento.trim() : null,
      etiquetas_ids: editDocConfig.etiquetasIds,
    });
    logActivity('documento_editado', 'edicion', { campo: 'datos_documento', nombre_nuevo: name });
  });

  const handleSaveFile = () => saveDocumentEdit(async () => {
    if (!document || !editFile) throw new Error('Selecciona un archivo para reemplazar el actual.');
    const { data: { session } } = await createClient().auth.getSession();
    if (!session?.access_token) throw new Error('Tu sesión no está disponible.');
    const pdf = await prepareDocument(editFile, session.access_token).catch(() => {
      throw new Error('No se pudo preparar el PDF. Verifica que el formato sea válido y el archivo tenga hasta 25 MB.');
    });
    const body = new FormData();
    body.append('file', pdf);
    const response = await fetch('/api/documentos/' + encodeURIComponent(document.id) + '/replace-file', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + session.access_token },
      body,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'No fue posible reemplazar el archivo.');
    setDocument((current) => current ? {
      ...current,
      file_url: '/api/documentos/' + encodeURIComponent(current.id) + '/viewer-file?variant=original&v=' + encodeURIComponent(result.document_version_id),
      file_size: result.file_size,
      formato: result.file_type,
      file_type: result.file_type,
      updated_at: result.updated_at || current.updated_at,
    } : current);
    setTemplateDocument(null);
    setEditFile(null);
    logActivity('documento_editado', 'edicion', { campo: 'archivo', nombre_archivo: pdf.name, tamanio: pdf.size });
  });

  const handleSaveParticipants = () => saveDocumentEdit(async () => {
    if (!document || !editParticipants.length) throw new Error('Agrega al menos un participante.');
    if (editParticipants.some((person) => !person.configured)) throw new Error('Completa la configuración de cada participante.');
    const previousParticipants = new Map(
      (document.participantes || []).map((record) => [String(record.email || '').trim().toLowerCase(), record])
    );
    const methodLabels: Record<string, string> = {
      autografa: 'Firma Autógrafa Digital',
      efirma: 'e-Firma SAT',
      clicksign: 'Click & Sign',
      biometria: 'Biometría (Premium)',
    };
    const updated = editParticipants.map((person, index) => {
      const previous = previousParticipants.get(person.email.trim().toLowerCase());
      const method = person.tipoFirma?.[0];
      return {
        ...previous,
        id: previous?.id || person.id,
        nombre: person.name,
        email: person.email,
        estado: previous?.estado || 'pendiente',
        sub_estado: previous?.sub_estado || 'en_revision',
        metodo_firma: method ? methodLabels[method] || method : '',
        orden: index + 1,
        acto: person.acto || person.role,
        rolDocumento: person.rolDocumento,
        tipoFirma: person.tipoFirma,
        tipoNotificacion: person.tipoNotificacion,
        mensajePersonalizado: person.mensajePersonalizado,
        delivery_mode: person.deliveryMode || 'remote',
      };
    });

    await updateDocumentThroughApi({
      participantes: updated,
      participant_mode: editParticipantMode,
      participation_order: editParticipationOrder || null,
    });
    setParticipantes(updated.map((person) => ({
      ...person,
      id: String(person.id),
      estado: String(person.estado),
      sub_estado: String(person.sub_estado),
    })));
    logActivity('documento_editado', 'participantes', { campo: 'participantes', total: updated.length });
  });

  const handleSaveSettings = () => saveDocumentEdit(async () => {
    if (!document) throw new Error('Documento no disponible.');
    const updates: Record<string, unknown> = {
      campos_solicitados: editPlacedFields.map(({ icon: _icon, ...field }) => ({
        ...field,
        valueKey: field.valueKey || field.id,
        tipo: field.tipo || documentFieldType(field.label),
        page: field.page || 1,
      })),
    };
    if (editSettings.deadline !== asLocalDeadline(document.vencimiento)) {
      const timeZone = getEffectiveTimeZone();
      const [date, time] = editSettings.deadline.split('T');
      const deadline = editSettings.deadline ? zonedDateTimeToUtcIso(date, time, timeZone) : null;
      if (editSettings.deadline && !deadline) {
        throw new Error('Elige una fecha y hora válidas para el vencimiento.');
      }
      updates.fecha_vencimiento = deadline;
      updates.fecha_vencimiento_timezone = deadline ? timeZone : null;
      updates.tiene_vencimiento = Boolean(deadline);
    }
    await updateDocumentThroughApi(updates);
    if ('fecha_vencimiento' in updates) {
      setDocument((current) => current ? {
        ...current,
        vencimiento: updates.fecha_vencimiento as string | undefined,
        vencimiento_timezone: updates.fecha_vencimiento_timezone as string | null,
      } : current);
    }
    setCamposSolicitados(updates.campos_solicitados as CampoSolicitado[]);
    logActivity('documento_editado', 'edicion', { campo: 'ajustes', campos_actualizados: Object.keys(updates) });
  });

  if (loading || authLoading) {
    return (
      <ViewerFrame embedded={embedded}>
        <div className="flex items-center justify-center h-64">
          <div className="flex items-center gap-3">
            <svg
              className="animate-spin h-6 w-6 text-primary"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
              />
            </svg>
            <span className="text-sm text-muted-foreground">Cargando documento...</span>
          </div>
        </div>
      </ViewerFrame>
    );
  }

  if (!document) {
    const isAccessDenied = docError === 'sin_acceso';
    const isNotFound = docError === 'no_encontrado';
    return (
      <ViewerFrame embedded={embedded}>
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <FileText size={48} className="text-slate-300 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground font-medium">
              {isNotFound
                ? 'Documento no encontrado.'
                : isAccessDenied
                  ? 'No tienes acceso a este documento.'
                  : 'Error al cargar el documento.'}
            </p>
            {isAccessDenied && (
              <p className="text-xs text-slate-400 mt-1">
                Verifica que tengas los permisos necesarios.
              </p>
            )}
            {!embedded && (
              <button onClick={() => router.back()} className="mt-4 text-sm text-primary hover:underline">
                Volver
              </button>
            )}
          </div>
        </div>
      </ViewerFrame>
    );
  }

  const isTemplateOriginDocument = Boolean(
    document.source_template_id ||
      isTemplateDocumentMimeType(document.file_type) ||
      templateDocument
  );
  const normalizedParticipantEmail = (email?: string | null) =>
    String(email || '')
      .trim()
      .toLowerCase();
  const templateParticipantEntries: Array<{
    key: string;
    participant: Participante | null;
    response: ParticipationResponse | null;
  }> = participantes.map((participant) => ({
    key: participant.id,
    participant,
    response:
      participationResponses.find(
        (response) =>
          (response.participante_id && response.participante_id === participant.id) ||
          (normalizedParticipantEmail(response.participante_email) &&
            normalizedParticipantEmail(response.participante_email) ===
              normalizedParticipantEmail(participant.email))
      ) || null,
  }));
  participationResponses.forEach((response, index) => {
    const alreadyIncluded = templateParticipantEntries.some(
      ({ participant }) =>
        Boolean(
          participant &&
            ((response.participante_id && response.participante_id === participant.id) ||
              (normalizedParticipantEmail(response.participante_email) &&
                normalizedParticipantEmail(response.participante_email) ===
                  normalizedParticipantEmail(participant.email)))
        )
    );
    if (!alreadyIncluded) {
      templateParticipantEntries.push({
        key: response.participante_id || response.participante_email || `response-${index}`,
        participant: null,
        response,
      });
    }
  });

  const allToolbarItems: {
    key: typeof activeTab;
    icon: React.ReactNode;
    title: string;
    label: string;
  }[] = [
    {
      key: 'details',
      icon: <Info size={20} />,
      title: 'Detalles del documento',
      label: 'Detalles',
    },
    {
      key: 'participants',
      icon: <Users size={20} />,
      title: 'Participantes',
      label: 'Participantes',
    },
    ...(isTemplateOriginDocument
      ? [
          {
            key: 'template-origin' as typeof activeTab,
            icon: <LayoutTemplate size={20} />,
            title: 'Detalle de la plantilla de origen',
            label: 'Plantilla',
          },
        ]
      : []),
    ...(document.source_form_response_id
      ? [
          {
            key: 'form-origin' as typeof activeTab,
            icon: <ClipboardList size={20} />,
            title: 'Datos capturados en el formulario',
            label: 'Formulario',
          },
        ]
      : []),
    ...(packageReadiness.loaded && packageReadiness.hasContent
      ? [
          {
            key: 'package' as typeof activeTab,
            icon: <Paperclip size={20} />,
            title: 'Paquete documental',
            label: 'Recursos',
          },
        ]
      : []),
    ...(document.estado === 'completado' && (canManagePermissions || canInviteViewers)
      ? [
          {
            key: 'permisos' as typeof activeTab,
            icon: <UserCog size={20} />,
            title: 'Permisos del documento',
            label: 'Permisos',
          },
        ]
      : []),
    ...(activeWorkspace?.workspaceType === 'business' &&
    (document.current_custodian_workspace_id || document.workspace_id) === activeWorkspace.id &&
    (activeWorkspace.role === 'owner' || activeWorkspace.role === 'admin')
      ? [
          {
            key: 'governance' as typeof activeTab,
            icon: <Building2 size={20} />,
            title: 'Gobernanza del documento',
            label: 'Gobernanza',
          },
        ]
      : []),
    ...(luciaAvailability.loaded &&
    luciaAvailability.enabled &&
    document.estado === 'completado' &&
    document.workspace_id
      ? [
          {
            key: 'lucia' as typeof activeTab,
            icon: <Sparkles size={20} />,
            title: 'LucIA contractual',
            label: 'LucIA',
          },
        ]
      : []),
    {
      key: 'comments',
      icon: <MessageSquare size={20} />,
      title: 'Comunicación',
      label: 'Comunicación',
    },
    {
      key: 'activity',
      icon: <Activity size={20} />,
      title: 'Actividad',
      label: 'Actividad',
    },
    ...(accessSummary.enabled && accessSummary.canManage
      ? [
          {
            key: 'access' as typeof activeTab,
            icon: <Lock size={20} />,
            title: 'Protección de acceso',
            label: 'Acceso',
          },
        ]
      : []),
    ...(legalHoldSummary.hasHistory ||
    (searchParams.get('action') === 'activate' && legalHoldSummary.canCreate)
      ? [
          {
            key: 'legal-hold' as typeof activeTab,
            icon: <ShieldCheck size={20} />,
            title: 'Conservación legal del documento',
            label: 'LEGAL HOLD',
          },
        ]
      : []),
    ...(document.tiene_vencimiento && document.vencimiento
      ? [
          {
            key: 'vencimientos' as typeof activeTab,
            icon: <Calendar size={20} />,
            title: 'Vencimientos',
            label: 'Vencimientos',
          },
        ]
      : []),
    { key: 'fields', icon: <StickyNote size={20} />, title: 'Notas y comentarios', label: 'Notas' },
    ...(document?.estado === 'completado'
      ? [
          {
            key: 'descargas' as typeof activeTab,
            icon: <Download size={20} />,
            title: 'Descargas',
            label: 'Descargas',
          },
          {
            key: 'auditoria' as typeof activeTab,
            icon: <History size={20} />,
            title: 'Auditoría',
            label: 'Auditoría',
          },
        ]
      : []),
    ...(document.metadatos_adicionales || additionalMetadata.length > 0
      ? [
          {
            key: 'metadata' as typeof activeTab,
            icon: <Tag size={20} />,
            title: 'Metadatos',
            label: 'Metadatos',
          },
        ]
      : []),
    ...(editableDocument
      ? [
          {
            key: 'editar' as typeof activeTab,
            icon: <Edit3 size={20} />,
            title: 'Editar documento',
            label: 'Editar',
          },
        ]
      : []),
  ];
  const toolbarItems = allToolbarItems.filter((item) => {
    if (document.additional_access_level) {
      return item.key === 'details' || item.key === 'participants' ||
        (item.key === 'descargas' && document.additional_access_level !== 'view') ||
        (document.additional_access_level === 'evidence' &&
          (item.key === 'activity' || item.key === 'auditoria'));
    }
    return item.key !== 'comments' || participantes.length > 1;
  });
  const collaborationAvailable = Boolean(
    activeWorkspace?.workspaceType === 'business' &&
    activeWorkspace.collaborationEnabled &&
    document.workspace_id === activeWorkspace.id
  );

  const renderPaginationBar = (modal = false) => {
    const canNavigatePages = totalPages > 1;
    const canJumpToPage = totalPages > 5;

    return (
      <div
        className={`viewer-pagination ${modal ? 'relative z-20' : 'absolute bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto'}`}
      >
        <div className="flex items-center gap-1 rounded-full border border-border bg-white/90 px-3 py-1.5 shadow-md backdrop-blur-sm select-none">
          {zoom !== 100 && (
            <button
              type="button"
              onClick={() => setZoom(100)}
              className="rounded-md px-2 py-1 text-xs font-medium text-primary"
              aria-label="Restablecer zoom al 100 %"
              title="Restablecer zoom al 100 %"
            >
              Ajustar
            </button>
          )}
          <button
            onClick={handleZoomOut}
            disabled={zoom <= ZOOM_MIN}
            className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-40"
            title="Reducir zoom"
          >
            <ZoomOut size={14} />
          </button>
          <span className="min-w-[44px] text-center text-sm font-medium text-slate-600">
            {zoom}%
          </span>
          <button
            onClick={handleZoomIn}
            disabled={zoom >= ZOOM_MAX}
            className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-40"
            title="Aumentar zoom"
          >
            <ZoomIn size={14} />
          </button>
          <div className="mx-1 h-5 w-px bg-slate-200" />
          {canNavigatePages ? (
            <>
              <button
                onClick={handlePrevPage}
                disabled={currentPage <= 1}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-40"
                title="Página anterior"
                aria-label="Página anterior"
              >
                <ChevronLeft size={14} />
              </button>
              <div
                className="flex min-w-[112px] items-center justify-center gap-1 text-sm"
                aria-live="polite"
              >
                {canJumpToPage ? (
                  <>
                    <span className="text-slate-400">Página</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={pageInputValue}
                      onChange={handlePageInputChange}
                      onBlur={handlePageInputBlur}
                      onKeyDown={handlePageInputKeyDown}
                      onFocus={(event) => event.currentTarget.select()}
                      aria-label="Ir a página"
                      className="w-9 rounded border border-slate-200 bg-white py-0.5 text-center font-semibold text-slate-700 outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15"
                    />
                    <span className="whitespace-nowrap text-slate-400">de {totalPages}</span>
                  </>
                ) : (
                  <span className="whitespace-nowrap font-medium text-slate-600">
                    Página {currentPage} de {totalPages}
                  </span>
                )}
              </div>
              <button
                onClick={handleNextPage}
                disabled={currentPage >= totalPages}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-40"
                title="Página siguiente"
                aria-label="Página siguiente"
              >
                <ChevronRight size={14} />
              </button>
            </>
          ) : (
            <span className="px-2 text-sm font-medium text-slate-600">Página 1 de 1</span>
          )}
        </div>
      </div>
    );
  };

  const PDF_SHEET_REF_WIDTH = 800;
  const completedDocument = isCompletedDocument(document.estado);
  const canShareAccess = completedDocument && (canManagePermissions || canInviteViewers);
  const shareUrl = `${publicVerificationOrigin}/visor-documento/${encodeURIComponent(document.id)}`;
  const downloadFeedback = (
    <>
      {downloadRequiresCode && (
        <form onSubmit={unlockDownload} className="space-y-2 rounded-lg border border-border bg-card p-4">
          <label className="block text-sm font-medium text-foreground">
            Código de acceso
            <input
              type="password"
              autoComplete="off"
              value={downloadAccessCode}
              onChange={(event) => setDownloadAccessCode(event.target.value)}
              className="mt-1 block h-9 w-full rounded-md border border-border bg-card px-3"
            />
          </label>
          <button type="submit" disabled={unlockingDownload || !downloadAccessCode} className="rounded-md bg-primary px-3 py-2 text-white disabled:opacity-50">
            {unlockingDownload ? 'Verificando…' : 'Verificar código'}
          </button>
        </form>
      )}
      {downloadError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{downloadError}</p>}
    </>
  );

  return (
    <ViewerFrame embedded={embedded} noPadding>
      <div
        className={embedded ? 'flex min-h-0 flex-col' : `document-viewer-shell -mx-4 -my-4 flex flex-col overflow-hidden bg-gray-100 md:-my-6 ${sidebarOpen ? 'with-sidebar' : ''}`}
      >
        {/* Document Top Bar */}
        {!embedded && (
        <div className="viewer-document-header flex min-h-16 flex-shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5 md:flex-nowrap md:px-5">
          <div className="flex min-w-0 basis-full items-center gap-3 md:basis-auto md:flex-1">
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="truncate text-[15px] font-600 text-slate-950 md:text-base">
                  {document.nombre}
                </h1>
                {(document.legal_hold === true || document.legal_hold_status === 'ACTIVE') && (
                  <LegalHoldBadge />
                )}
                {estadoInfo && (
                  <span
                    className={`hidden flex-shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-600 uppercase md:inline-flex ${estadoInfo.bg} ${estadoInfo.color} border-current`}
                  >
                    {estadoInfo.label}
                  </span>
                )}
              </div>
              <div className="mt-0.5 hidden min-w-0 items-center gap-2 xl:flex">
                <span className="truncate text-xs text-slate-500">
                  Creado por{' '}
                  <span className="font-500 text-slate-600">
                    {formatDisplayName(document.owner_nombre)}
                  </span>
                </span>
                <span className="text-xs text-slate-300">•</span>
                <span className="whitespace-nowrap text-xs text-slate-500">
                  Modificado {formatDate(document.updated_at)}
                </span>
              </div>
            </div>
          </div>

          {(() => {
            const isOwner = user?.id === document.owner_id;
            const isEnProgreso = document.estado === 'en_proceso';
            const isEnEspera = document.estado === 'en_espera';
            const isTerminal = ['rechazado', 'cancelado', 'completado'].includes(document.estado);
            const myParticipation = participantes.find((p) => p.email === user?.email);
            const mySubEstado = myParticipation?.sub_estado || participantSubEstado;
            const iAlreadyActed = [
              'firmo',
              'firmado',
              'rechazo',
              'rechazado',
              'cancelo',
              'cancelado',
            ].includes(mySubEstado || '');
            // Participation actions blocked when doc is en_espera or terminal
            const actionsBlocked = isEnEspera || isTerminal || iAlreadyActed;
            return (
              <div className="ml-auto flex flex-shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => (isEnProgreso ? router.back() : router.push('/mi-espacio'))}
                  className={`flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-600 transition-colors ${
                    isEnProgreso
                      ? 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                  aria-label="Cerrar visor"
                >
                  <X size={16} />
                  <span>Cerrar</span>
                </button>
                {isEnProgreso && (isOwner || !actionsBlocked) && (
                  <div className="relative" ref={moreActionsRef}>
                    <button
                      ref={moreActionsButtonRef}
                      type="button"
                      onClick={() => setMoreActionsOpen((open) => !open)}
                      aria-expanded={moreActionsOpen}
                      aria-controls="document-more-actions"
                      className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-sm font-600 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-800"
                    >
                      <MoreHorizontal size={16} aria-hidden="true" />
                      <span>Más acciones</span>
                      <ChevronDown size={14} aria-hidden="true" />
                    </button>
                    {moreActionsOpen && (
                      <div
                        id="document-more-actions"
                        className="absolute right-0 top-full z-50 mt-2 w-56 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg"
                        role="group"
                        aria-label="Acciones del documento"
                      >
                        {!actionsBlocked && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setMoreActionsOpen(false);
                                setShowChangesModal(true);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-amber-600 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <RefreshCw size={16} aria-hidden="true" />
                              Solicitar cambios
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMoreActionsOpen(false);
                                setShowRejectModal(true);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-red-500 hover:bg-red-50 hover:text-red-600"
                            >
                              <XCircle size={16} aria-hidden="true" />
                              Rechazar documento
                            </button>
                          </>
                        )}
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => {
                              setMoreActionsOpen(false);
                              setShowCancelDocModal(true);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-800"
                          >
                            <XCircle size={16} aria-hidden="true" />
                            Cancelar documento
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {/* Participation action button: hidden when blocked */}
                {!actionsBlocked && (
                  <>
                    <button
                      onClick={() => {
                        if (packageReadiness.hasContent && !packageReadiness.ready) {
                          setActiveTab('package');
                          setMobilePanelOpen(true);
                          return;
                        }
                        router.push(`/firmar-documento/${document.id}`);
                      }}
                      className="flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-sm font-600 text-white transition-colors hover:bg-emerald-700"
                      title={
                        !packageReadiness.hasContent || packageReadiness.ready
                          ? 'Aceptar y participar'
                          : 'Completar requisitos'
                      }
                    >
                      <CheckCircle2 size={16} />
                      <span className="hidden xl:inline">
                        {!packageReadiness.hasContent || packageReadiness.ready
                          ? 'Aceptar y participar'
                          : 'Completar requisitos'}
                      </span>
                      <span className="xl:hidden">
                        {!packageReadiness.hasContent || packageReadiness.ready
                          ? 'Aceptar'
                          : 'Requisitos'}
                      </span>
                    </button>
                  </>
                )}
                {/* Status badge when blocked */}
                {actionsBlocked && !isOwner && (
                  <span
                    className={`text-xs font-semibold px-3 py-1.5 rounded-lg ${
                      isEnEspera
                        ? 'bg-orange-100 text-orange-700'
                        : isTerminal
                          ? 'bg-slate-100 text-slate-600'
                          : iAlreadyActed
                            ? 'bg-green-100 text-green-700'
                            : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {isEnEspera
                      ? 'Pendiente de información'
                      : isTerminal
                        ? document.estado.charAt(0).toUpperCase() + document.estado.slice(1)
                        : 'Participación registrada'}
                  </span>
                )}
              </div>
            );
          })()}
        </div>
        )}

        {/* Body: pdf viewer + right panel */}
        <div className={embedded ? (editModal ? 'hidden' : 'flex min-w-0 flex-col') : 'document-viewer-workspace relative flex flex-1 overflow-hidden bg-gray-100'}>
          {/* PDF Viewer Area */}
          {!embedded && (
          <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-gray-100">
            <div className="viewer-preview-tools pointer-events-none absolute left-4 right-4 top-3 z-10 flex items-center justify-between">
              <div className="pointer-events-auto">
                {!isTemplateDocumentMimeType(document.file_type) && (
                  <button
                    onClick={() => setShowCampos((v) => !v)}
                    aria-pressed={showCampos}
                    className="flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white/95 px-3 text-slate-700 shadow-[0_2px_8px_rgba(15,23,42,0.06)] backdrop-blur transition-colors hover:bg-white hover:text-slate-950"
                  >
                    <div
                      className={`relative h-4 w-7 rounded-full transition-colors ${showCampos ? 'bg-blue-600' : 'bg-slate-300'}`}
                    >
                      <div
                        className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${showCampos ? 'translate-x-3.5' : 'translate-x-0.5'}`}
                      />
                    </div>
                    <Eye size={14} className="text-slate-400" />
                    <span className="text-xs font-600">Campos ({effectiveCampos.length})</span>
                  </button>
                )}
              </div>
              {document.file_url && (
                <div className="pointer-events-auto">
                  <button
                    onClick={() => setShowFullscreenModal(true)}
                    className="flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white/95 px-3 text-xs font-600 text-slate-700 shadow-[0_2px_8px_rgba(15,23,42,0.06)] backdrop-blur transition-colors hover:bg-white hover:text-slate-950"
                    title="Ver documento completo"
                  >
                    <Maximize2 size={14} />
                    <span className="hidden sm:inline">Pantalla completa</span>
                  </button>
                </div>
              )}
            </div>

            <div
              className="document-preview-scroll viewer-preview-scroll flex-1 overflow-auto"
              style={{ paddingTop: '56px', paddingBottom: '72px' }}
            >
              {templateDocument && document.estado !== 'completado' ? (
                <div className="flex min-h-full min-w-full items-start justify-center p-4 md:p-6">
                  <TemplateDocumentPreview
                    template={templateDocument}
                    values={templateFieldValues}
                    pageIndex={currentPage - 1}
                    zoom={zoom}
                    title={`Documento de plantilla ${document.nombre}`}
                    onPageCountChange={handleTotalPages}
                  />
                </div>
              ) : isTemplateDocumentMimeType(document.file_type) &&
                document.estado === 'completado' &&
                !finalDeliverableAvailable ? (
                <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 text-slate-500">
                  <p className="text-sm">PDF final pendiente de constancia NOM-151 emitida y verificada.</p>
                </div>
              ) : document.file_url ? (
                <div className="flex min-h-full min-w-full flex-col items-center gap-3 p-4 md:p-6">
                  <div className="relative flex-shrink-0 border border-slate-200 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.12)]">
                    <PdfCanvas
                      fileUrl={document.file_url}
                      page={currentPage}
                      zoom={zoom}
                      onTotalPages={handleTotalPages}
                    >
                      {showCampos &&
                        !isTemplateDocumentMimeType(document.file_type) &&
                        camposEnPaginaActual.length > 0 && (
                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{ zIndex: 10 }}
                        >
                          {camposEnPaginaActual.map((campo, idx) =>
                            renderCampoOverlay(campo, idx, 'main')
                          )}
                        </div>
                      )}
                    </PdfCanvas>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center h-full gap-4">
                  <FileText size={64} className="text-slate-300" strokeWidth={1} />
                  <p className="text-sm text-slate-400">Vista previa no disponible</p>
                </div>
              )}
            </div>
            {renderPaginationBar()}
          </div>
          )}

          {/* Right side: icon tab strip + panel content */}
          <div className={embedded ? 'flex min-w-0 flex-col' : 'viewer-sections flex flex-shrink-0'}>
            {!embedded && (
            <nav
              aria-label="Secciones del documento"
              className="document-viewer-tabs z-30 flex min-h-0 w-[72px] min-w-[72px] flex-col items-center gap-1 overflow-y-auto border-x border-slate-200 bg-white px-2 py-3 shadow-[-4px_0_12px_rgba(15,23,42,0.03)]"
            >
              <button type="button" className="viewer-document-tab relative flex flex-col items-center justify-center gap-1 rounded-md border border-blue-200 bg-blue-50 text-primary" aria-label="Ver documento" aria-pressed={!mobilePanelOpen} onClick={() => setMobilePanelOpen(false)}><FileText size={17} /><span className="document-viewer-tab-label">Documento</span></button>
              {toolbarItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  data-mobile-active={mobilePanelOpen && activeTab === item.key}
                  aria-expanded={mobilePanelOpen && activeTab === item.key}
                  aria-controls="document-information-panel"
                  onClick={() => { setActiveTab(item.key); setMobilePanelOpen(true); }}
                  title={item.title}
                  aria-current={activeTab === item.key ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center gap-1 rounded-md border transition-colors ${
                    activeTab === item.key
                      ? 'border-blue-200 bg-blue-50 text-[#1E6BFF]'
                      : 'border-transparent text-slate-500 hover:border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {activeTab === item.key && (
                    <span className="absolute -left-1.5 h-6 w-0.5 rounded-r bg-[#1E6BFF]" />
                  )}
                  {React.cloneElement(item.icon as React.ReactElement<{ size?: number }>, {
                    size: 16,
                  })}
                  <span className="document-viewer-tab-label block w-full truncate whitespace-nowrap text-[8px] font-medium leading-none tracking-normal">
                    {item.label}
                  </span>
                </button>
              ))}
              {collaborationAvailable && (
                <>
                  <div className="my-1 h-px w-7 bg-slate-200" />
                  <button
                    type="button"
                    onClick={() => router.push(`/documentos/${document.id}/revision`)}
                    title="Revisión colaborativa"
                    className="relative flex flex-col items-center justify-center gap-1 rounded-md border border-transparent text-slate-500 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                  >
                    <ListChecks size={16} />
                    <span className="document-viewer-tab-label block w-full truncate whitespace-nowrap text-[8px] font-medium leading-none tracking-normal">Revisión</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => router.push(`/documentos/${document.id}/versiones`)}
                    title="Versiones del documento"
                    className="relative flex flex-col items-center justify-center gap-1 rounded-md border border-transparent text-slate-500 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                  >
                    <History size={16} />
                    <span className="document-viewer-tab-label block w-full truncate whitespace-nowrap text-[8px] font-medium leading-none tracking-normal">Versiones</span>
                  </button>
                </>
              )}
            </nav>
            )}

            <div id={embedded ? undefined : 'document-information-panel'} className={embedded ? 'flex min-w-0 flex-col bg-muted/30' : `document-viewer-panel ${mobilePanelOpen ? 'is-mobile-open' : ''} absolute inset-y-0 right-[72px] z-20 flex w-[376px] max-w-[calc(100%-72px)] flex-col overflow-hidden border-l border-slate-200 bg-slate-50 shadow-[-12px_0_28px_rgba(15,23,42,0.08)] lg:static lg:z-auto lg:w-[376px] lg:shadow-none 2xl:w-[416px]`} onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented) { setMobilePanelOpen(false); } }}>
              {!embedded && <button type="button" className="viewer-return-to-document shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-4 text-sm font-medium text-primary" onClick={() => setMobilePanelOpen(false)}><ChevronLeft size={17} />Volver al documento</button>}
              {actionTab === 'editar' && !editableDocument ? (
                <p role={editCapabilityLoaded ? 'alert' : 'status'} className="p-5 text-sm text-muted-foreground">
                  {!editCapabilityLoaded
                    ? 'Verificando si el documento se puede editar…'
                    : permissionsError || 'Solo se puede editar un documento en proceso que aún no tenga una firma registrada o en curso.'}
                </p>
              ) : actionTab === 'descargas' && document.additional_access_level === 'view' ? (
                <p role="status" className="p-5 text-sm text-muted-foreground">Tu permiso permite consultar este documento. Solicita acceso de descarga al propietario.</p>
              ) : !embedded && document.additional_access_level &&
              (activeTab === 'details' || !toolbarItems.some((item) => item.key === activeTab)) ? (
                <>
                  <div className="viewer-panel-header"><span className="viewer-panel-title">Detalles del documento</span></div>
                  <div className="flex-1 overflow-y-auto p-4">
                    <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white px-4">
                      {[
                        ['Nombre', document.nombre],
                        ['ID', document.documento_id || document.id],
                        ['Estado', 'Completado'],
                        ['Completado', formatDate(document.fecha_completado)],
                      ].map(([label, value]) => (
                        <div key={label} className="py-3 text-xs"><p className="font-medium text-slate-500">{label}</p><p className="mt-1 break-all text-slate-900">{value}</p></div>
                      ))}
                    </div>
                  </div>
                </>
              ) : activeTab === 'details' ? (
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Detalles del documento</span>
                  </div>
                  <div className="flex-1 overflow-y-auto">
                    <div className="flex flex-col gap-4 p-4">
                      {/* ── Información General ─────────────────────────────── */}
                      <div className="rounded-xl border border-border bg-white overflow-hidden">
                        <div className="px-4 py-3 border-b border-border/60">
                          <span className="text-sm font-semibold text-foreground">
                            Información del documento
                          </span>
                        </div>
                        <div className="p-4 flex flex-col gap-3">
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              NOMBRE DEL DOCUMENTO
                            </p>
                            <p className="text-sm text-foreground break-all">{document.nombre}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              ID DEL DOCUMENTO
                            </p>
                            <p className="text-xs text-foreground font-mono break-all">
                              {document.documento_id || document.id}
                            </p>
                          </div>
                          <div className="flex gap-4">
                            <div className="flex-1">
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                FORMATO
                              </p>
                              <p className="text-sm text-foreground">
                                {document.formato?.toLowerCase().startsWith('application/pdf') || document.formato?.toLowerCase() === 'pdf'
                                  ? 'PDF'
                                  : document.formato || 'No registrado'}
                              </p>
                            </div>
                            <div className="flex-1">
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                TAMAÑO
                              </p>
                              <p className="text-sm text-foreground">
                                {formatSize(document.file_size)}
                              </p>
                            </div>
                          </div>
                          <div className="flex gap-4">
                            <div className="flex-1">
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                PÁGINAS
                              </p>
                              <p className="text-sm text-foreground">
                                {document.metadata?.pdf_page_count ?? (templateDocument ? undefined : totalPages) ?? '—'}
                              </p>
                            </div>
                            <div className="flex-1">
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                ESTADO
                              </p>
                              {estadoInfo && (
                                <span
                                  className={`inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded ${estadoInfo.bg} ${estadoInfo.color}`}
                                >
                                  {estadoInfo.label}
                                </span>
                              )}
                            </div>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              ORIGEN
                            </p>
                            <p className="text-sm text-foreground">
                              {document.origen || 'No registrado'}
                            </p>
                          </div>
                          <div className="flex gap-4">
                            <div className="flex-1">
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">VERSIÓN</p>
                              <p className="text-sm text-foreground">{document.version_number === undefined ? 'Cargando...' : document.version_number ? `v${document.version_number}` : 'No disponible'}</p>
                            </div>
                          </div>
                          {document.descripcion?.trim() && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">DESCRIPCIÓN</p>
                              <p className="text-sm text-foreground whitespace-pre-wrap break-words">{document.descripcion}</p>
                            </div>
                          )}
                          {document.etiquetas && document.etiquetas.length > 0 && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">ETIQUETAS</p>
                              <div className="flex flex-wrap gap-1.5">
                                {document.etiquetas.map((tag) => (
                                  <span key={tag.id} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-700">{tag.nombre}</span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {document.es_publico &&
                        document.estado === 'completado' &&
                        publicVerificationUrl && (
                          <div className="overflow-hidden rounded-xl border border-emerald-200 bg-white">
                            <div className="flex items-center gap-2 border-b border-emerald-100 px-4 py-3">
                              <Globe2 size={16} className="text-emerald-600" />
                              <span className="text-sm font-semibold text-foreground">
                                Verificación pública
                              </span>
                              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                Publicado
                              </span>
                            </div>
                            <div className="flex flex-col items-center gap-3 p-4 text-center">
                              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                                <QRCodeSVG
                                  value={publicVerificationUrl}
                                  size={116}
                                  level="M"
                                  marginSize={1}
                                  aria-label="Código QR de verificación pública"
                                />
                              </div>
                              <p className="text-xs leading-5 text-slate-500">
                                Este QR permite consultar el documento completado y verificar su
                                información pública.
                              </p>
                              <div className="grid w-full grid-cols-[1fr_auto] gap-2">
                                <a
                                  href={publicVerificationUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-blue-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
                                >
                                  <ExternalLink size={14} />
                                  Ver portal público
                                </a>
                                <button
                                  type="button"
                                  onClick={copyPublicVerificationUrl}
                                  title="Copiar enlace público"
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                                >
                                  {publicUrlCopied ? (
                                    <CheckCircle2 size={15} />
                                  ) : (
                                    <Copy size={15} />
                                  )}
                                </button>
                              </div>
                              {publicUrlCopied && (
                                <span className="text-[11px] font-medium text-emerald-700">
                                  Enlace copiado
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                      {document.es_publico && document.estado !== 'completado' && (
                        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                          <div className="flex items-start gap-3">
                            <div className="flex h-8 w-8 flex-none items-center justify-center rounded-md bg-white text-blue-600 ring-1 ring-blue-100">
                              <QrCode size={16} />
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-slate-900">
                                Publicación programada
                              </p>
                              <p className="mt-1 text-xs leading-5 text-slate-600">
                                El enlace público y el código QR estarán disponibles cuando el
                                documento quede completado.
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* ── Ciclo de vida ────────────────────────────────────── */}
                      <div className="rounded-xl border border-border bg-white overflow-hidden">
                        <div className="px-4 py-3 border-b border-border/60">
                          <span className="text-sm font-semibold text-foreground">Ciclo de vida</span>
                        </div>
                        <div className="p-4 flex flex-col gap-3">
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              CREADO POR
                            </p>
                            <p className="text-sm text-foreground">
                              {formatDisplayName(document.owner_nombre)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              CREADO
                            </p>
                            <p className="text-sm text-foreground">
                              {formatDate(document.created_at)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              ÚLTIMA ACTUALIZACIÓN
                            </p>
                            <p className="text-sm text-foreground">
                              {formatDate(document.updated_at)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              VENCIMIENTO
                            </p>
                            <p className="text-sm text-foreground">
                              {document.vencimiento
                                ? formatDate(document.vencimiento)
                                : 'Sin vencimiento'}
                            </p>
                            {document.vencimiento && document.vencimiento_timezone && (
                              <p className="mt-1 text-xs text-muted-foreground">
                                Definido en {document.vencimiento_timezone}
                              </p>
                            )}
                          </div>
                          {document.fecha_completado && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                COMPLETADO
                              </p>
                              <p className="text-sm text-foreground">
                                {formatDate(document.fecha_completado)}
                              </p>
                            </div>
                          )}
                          {document.cancelado_at && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">CANCELADO</p>
                              <p className="text-sm text-foreground">{formatDate(document.cancelado_at)}</p>
                            </div>
                          )}
                          {document.estado === 'rechazado' && participantes.some((p) => p.fecha_rechazo) && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">RECHAZADO</p>
                              <p className="text-sm text-foreground">{formatDate(participantes.filter((p) => p.fecha_rechazo).map((p) => p.fecha_rechazo!).sort().at(-1))}</p>
                            </div>
                          )}
                          {document.cancelacion_motivo && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">MOTIVO DE CANCELACIÓN</p>
                              <p className="text-sm text-foreground">{document.cancelacion_motivo}</p>
                            </div>
                          )}
                          {document.cancelacion_descripcion && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">DETALLE DE CANCELACIÓN</p>
                              <p className="text-sm text-foreground">{document.cancelacion_descripcion}</p>
                            </div>
                          )}
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              ZONA HORARIA DE VISUALIZACIÓN
                            </p>
                            <p className="text-sm text-foreground">
                              Hora local del visor: {getEffectiveTimeZone()} (
                              {getTimeZoneOffsetLabel(getEffectiveTimeZone())})
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* ── Ubicación y organización ────────────────────────── */}
                      <div className="rounded-xl border border-border bg-white overflow-hidden">
                        <div className="px-4 py-3 border-b border-border/60">
                          <span className="text-sm font-semibold text-foreground">Ubicación y organización</span>
                        </div>
                        <div className="p-4 flex flex-col gap-3">
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">ESPACIO</p>
                            <p className="text-sm text-foreground">{document.espacio_nombre || 'No registrado'}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              CARPETA
                            </p>
                            <p className="text-sm text-foreground">
                              {document.carpeta_nombre || 'Sin carpeta'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                              ORGANIZACIÓN
                            </p>
                            <p className="text-sm text-foreground">
                              {document.organizacion || 'No aplica'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">PROPIETARIO</p>
                            <p className="text-sm text-foreground">{formatDisplayName(document.owner_nombre)}</p>
                          </div>
                        </div>
                      </div>

                      {/* ── Configuración del documento ────────────────────── */}
                      <div className="rounded-xl border border-border bg-white overflow-hidden">
                        <div className="px-4 py-3 border-b border-border/60">
                          <span className="text-sm font-semibold text-foreground">Configuración del documento</span>
                        </div>
                        <div className="p-4 flex flex-col gap-3">
                          <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">VENCIMIENTO</p>
                            <p className="text-sm text-foreground">{document.vencimiento ? formatDate(document.vencimiento) : 'Sin vencimiento'}</p>
                          </div>
                          {document.participation_order && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">ORDEN DE FIRMA</p>
                              <p className="text-sm text-foreground">
                                {({ paralelo: 'Paralelo', secuencial: 'Secuencial', mixto: 'Mixto' } as Record<string, string>)[document.participation_order] || document.participation_order}
                              </p>
                            </div>
                          )}
                          {document.recordatorio_frecuencia && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">RECORDATORIOS</p>
                              <p className="text-sm text-foreground">
                                {({ diario: 'Diario', cada_2_dias: 'Cada 2 días', cada_3_dias: 'Cada 3 días', semanal: 'Semanal', quincenal: 'Quincenal' } as Record<string, string>)[document.recordatorio_frecuencia] || document.recordatorio_frecuencia}
                              </p>
                            </div>
                          )}
                          {document.tiene_codigo_acceso && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">CÓDIGO DE ACCESO</p>
                              <p className="text-sm text-foreground">Requerido</p>
                            </div>
                          )}
                          {document.es_publico && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">PORTAL PÚBLICO</p>
                              <p className="text-sm text-foreground">{document.estado === 'completado' ? 'Publicado' : 'Al completar'}</p>
                            </div>
                          )}
                          {(document.legal_hold || document.legal_hold_status === 'ACTIVE') && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">LEGAL HOLD</p>
                              <p className="text-sm text-foreground">Activo</p>
                            </div>
                          )}
                        </div>
                      </div>
                      {/* ── Metadatos del PDF (opcional) ─────────────────────── */}
                      {document.metadata && Object.values(document.metadata).some(Boolean) && (
                        <details className="rounded-xl border border-border bg-white overflow-hidden">
                          <summary className="cursor-pointer px-4 py-3">
                            <span className="text-sm font-semibold text-foreground">
                              Metadatos del PDF
                            </span>
                          </summary>
                          <div className="p-4 flex flex-col gap-3">
                            {document.metadata.pdf_author && (
                              <div>
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                  AUTOR
                                </p>
                                <p className="text-sm text-foreground">
                                  {document.metadata.pdf_author}
                                </p>
                              </div>
                            )}
                            {document.metadata.pdf_creator_software && (
                              <div>
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                  SOFTWARE CREADOR
                                </p>
                                <p className="text-sm text-foreground">
                                  {document.metadata.pdf_creator_software}
                                </p>
                              </div>
                            )}
                            {document.metadata.pdf_created_at && (
                              <div>
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                  FECHA CREACIÓN PDF
                                </p>
                                <p className="text-sm text-foreground">
                                  {formatDate(document.metadata.pdf_created_at)}
                                </p>
                              </div>
                            )}
                            {document.metadata.pdf_modified_at && (
                              <div>
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                  FECHA MODIFICACIÓN PDF
                                </p>
                                <p className="text-sm text-foreground">
                                  {formatDate(document.metadata.pdf_modified_at)}
                                </p>
                              </div>
                            )}
                            <div className="flex gap-4">
                              <div className="flex-1">
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                  PDF NATIVO
                                </p>
                                <p className="text-sm text-foreground">
                                  {document.metadata.pdf_is_native === true
                                    ? 'Sí'
                                    : document.metadata.pdf_is_native === false
                                      ? 'No (escaneado)'
                                      : '—'}
                                </p>
                              </div>
                              <div className="flex-1">
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                  FIRMAS PREVIAS
                                </p>
                                <p className="text-sm text-foreground">
                                  {document.metadata.pdf_has_prior_sigs === true
                                    ? 'Sí'
                                    : document.metadata.pdf_has_prior_sigs === false
                                      ? 'No'
                                      : '—'}
                                </p>
                              </div>
                            </div>
                            {document.metadata.pdf_metadata_raw &&
                              Object.keys(document.metadata.pdf_metadata_raw).length > 0 && (
                                <div>
                                  <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                                    METADATOS ADICIONALES
                                  </p>
                                  <div className="bg-slate-50 rounded-lg p-2 flex flex-col gap-1">
                                    {Object.entries(document.metadata.pdf_metadata_raw)
                                      .slice(0, 8)
                                      .map(([key, val]) => (
                                        <div key={key} className="flex gap-2">
                                          <span className="text-[10px] font-semibold text-slate-400 uppercase w-20 flex-shrink-0 truncate">
                                            {key}
                                          </span>
                                          <span className="text-[10px] text-foreground break-all">
                                            {String(val)}
                                          </span>
                                        </div>
                                      ))}
                                  </div>
                                </div>
                              )}
                            {document.metadata.analyzed_at && (
                              <div>
                                <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                                  ANALIZADO EL
                                </p>
                                <p className="text-sm text-foreground">
                                  {formatDate(document.metadata.analyzed_at)}
                                </p>
                              </div>
                            )}
                          </div>
                        </details>
                      )}
                    </div>
                  </div>
                </>
              ) : activeTab === 'permisos' ? (
                <>
                  {!embedded && <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Permisos del documento</span>
                  </div>}
                  <div className="flex-1 overflow-y-auto p-4">
                    {embedded && (
                      <div className="mb-4 rounded-lg border border-border bg-card p-4">
                        <label className="block text-sm font-medium text-foreground">
                          Enlace del documento
                          <input readOnly value={shareUrl} onFocus={(event) => event.currentTarget.select()} className="mt-2 h-9 w-full rounded-md border border-border bg-card px-2.5 text-sm" />
                        </label>
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            className="inline-flex min-h-9 items-center gap-2 rounded-md border border-border px-3 text-sm hover:bg-muted"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(shareUrl);
                                setShareFeedback('Enlace copiado.');
                              } catch {
                                setShareFeedback('Selecciona el enlace para copiarlo.');
                              }
                            }}
                          >
                            <Copy size={15} aria-hidden="true" /> Copiar enlace
                          </button>
                          {shareFeedback && <BottomNotice message={shareFeedback} tone={shareFeedback === 'Enlace copiado.' ? 'success' : 'warning'} onClose={() => setShareFeedback('')} />}
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">El enlace requiere una sesión y permiso de acceso al documento.</p>
                      </div>
                    )}
                    {embedded && !canShareAccess && permissionsError && (
                      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        {permissionsError}
                      </p>
                    )}
                    {(!embedded || canShareAccess) && (
                    <>
                    <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2.5 text-xs leading-5 text-slate-600">
                      Comparte el documento completado con usuarios registrados, sin agregarlos al proceso de firma.
                    </div>

                    <div className="mb-5 rounded-xl border border-slate-200 bg-white p-4">
                      <div className="flex items-center gap-2">
                        <Shield size={16} className="text-slate-500" />
                        <h3 className="text-sm font-semibold text-slate-900">Acceso por función</h3>
                      </div>
                      <p className="mt-2 text-xs leading-5 text-slate-500">
                        El propietario, los administradores autorizados y los participantes conservan el acceso correspondiente a su función.
                      </p>
                      <div className="mt-3 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="truncate text-slate-700">
                            {document?.owner_nombre || 'Propietario del documento'}
                          </span>
                          <span className="shrink-0 font-medium text-slate-500">
                            Propietario{participantes.some((p) => p.id === document.owner_id || p.nombre === document.owner_nombre) ? ' · Participante' : ''}
                          </span>
                        </div>
                        {participantes.filter((p) => p.id !== document.owner_id && p.nombre !== document.owner_nombre).slice(0, 4).map((participant) => (
                          <div
                            key={participant.id}
                            className="flex items-center justify-between gap-3 text-xs"
                          >
                            <span className="truncate text-slate-700">
                              {participant.nombre || participant.email || 'Participante'}
                            </span>
                            <span className="shrink-0 font-medium text-slate-500">
                              Participante
                            </span>
                          </div>
                        ))}
                        {participantes.length > 5 && (
                          <p className="text-xs text-slate-400">
                            y {participantes.length - 5} participantes más
                          </p>
                        )}
                      </div>
                    </div>

                    {permissionsError && (
                      <div
                        className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                        role="alert"
                      >
                        {permissionsError}
                      </div>
                    )}

                    <div className="mb-5 rounded-xl border border-border bg-white p-4">
                      <div className="mb-3 flex items-center gap-2">
                        <UserPlus size={16} className="text-primary" />
                        <h3 className="text-sm font-semibold text-slate-900">
                          Agregar acceso
                        </h3>
                      </div>
                      <div className="flex flex-col gap-3">
                        <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                          Buscar usuario registrado
                          <input
                            type="search"
                            value={permissionQuery}
                            onChange={(event) => {
                              setPermissionQuery(event.target.value);
                              setPermissionSelectedUser(null);
                            }}
                            placeholder="Nombre del espacio o correo completo"
                            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                          />
                        </label>
                        {permissionSelectedUser ? (
                          <div className="flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs">
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900">{permissionSelectedUser.name}</p>
                              <p className="truncate text-slate-600">{permissionSelectedUser.email}</p>
                            </div>
                            <button type="button" onClick={() => { setPermissionSelectedUser(null); setPermissionQuery(''); }} title="Quitar selección" className="shrink-0 text-slate-500 hover:text-slate-900"><X size={15} /></button>
                          </div>
                        ) : permissionSearchLoading ? (
                          <p className="text-xs text-slate-500">Buscando usuarios…</p>
                        ) : permissionSearchResults.length ? (
                          <div className="max-h-48 overflow-y-auto rounded-md border border-slate-200">
                            {permissionSearchResults.map((result) => (
                              <button key={result.id} type="button" disabled={Boolean(result.unavailableReason)}
                                onClick={() => { setPermissionSelectedUser(result); setPermissionQuery(result.name); }}
                                className="flex w-full flex-col border-b border-slate-100 px-3 py-2 text-left text-xs last:border-0 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50">
                                <span className="font-semibold text-slate-900">{result.name}</span>
                                <span className="text-slate-500">{result.email}{result.unavailableReason ? ` · ${result.unavailableReason}` : ''}</span>
                              </button>
                            ))}
                          </div>
                        ) : permissionQuery.trim().length >= 3 ? (
                          <p className="text-xs text-slate-500">No encontramos un usuario registrado. Para usuarios externos, escribe su correo completo.</p>
                        ) : null}
                        <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
                          Permiso
                          <select
                            value={permissionAccessLevel}
                            onChange={(event) =>
                              setPermissionAccessLevel(event.target.value as 'view' | 'download' | 'evidence')
                            }
                            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
                          >
                            <option value="view">Solo visualizar</option>
                            <option value="download">Visualizar y descargar</option>
                            <option value="evidence">Documento y evidencias</option>
                          </select>
                        </label>
                        {permissionAccessLevel === 'evidence' && (
                          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Este permiso puede incluir información técnica y de auditoría del proceso de firma.</p>
                        )}
                        <button
                          type="button"
                          onClick={() => void saveDocumentPermission()}
                          disabled={!permissionSelectedUser || permissionSaving}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {permissionSaving ? (
                            <RefreshCw size={14} className="animate-spin" />
                          ) : (
                            <UserPlus size={14} />
                          )}
                          Otorgar acceso
                        </button>
                      </div>
                    </div>

                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">Accesos adicionales</h3>
                      <span className="text-xs text-slate-500">{documentPermissions.length}</span>
                    </div>
                    {permissionsLoading ? (
                      <div className="flex h-28 items-center justify-center">
                        <RefreshCw size={18} className="animate-spin text-slate-400" />
                      </div>
                    ) : documentPermissions.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-7 text-center text-xs leading-5 text-slate-500">
                        No hay accesos adicionales asignados.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {documentPermissions.map((permission) => (
                          <div
                            key={permission.id}
                            className="rounded-xl border border-slate-200 bg-white p-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-slate-900">
                                  {permission.grantee_name || permission.grantee_email || 'Usuario registrado'}
                                </p>
                                <p className="truncate text-xs text-slate-500">{permission.grantee_email}</p>
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                                    <Eye size={10} />
                                    {permission.access_level === 'evidence'
                                      ? 'Documento y evidencias'
                                      : permission.access_level === 'download'
                                        ? 'Visualizar y descargar'
                                        : 'Solo visualizar'}
                                  </span>
                                </div>
                                <p className="mt-1 text-[11px] text-slate-500">Agregado por {permission.created_by_name || 'usuario autorizado'} · {formatDate(permission.created_at)}</p>
                              </div>
                              <div className="flex shrink-0 gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPermissionSelectedUser({
                                      id: permission.grantee_user_id || '',
                                      name: permission.grantee_name || permission.grantee_email || 'Usuario registrado',
                                      email: permission.grantee_email || '',
                                      unavailableReason: null,
                                    });
                                    setPermissionQuery(permission.grantee_name || permission.grantee_email || '');
                                    setPermissionAccessLevel(permission.access_level);
                                    setPermissionsError(null);
                                  }}
                                  disabled={!permission.grantee_user_id || permissionSaving}
                                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
                                  title="Modificar permiso"
                                >
                                  <Edit3 size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void revokeDocumentPermission(permission.id)}
                                  disabled={permissionSaving}
                                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                  title="Retirar acceso"
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    </>
                    )}
                  </div>
                </>
              ) : activeTab === 'metadata' ? (
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Metadatos</span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-4">
                    <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2.5 text-xs leading-5 text-slate-600">
                      Los metadatos técnicos se generan automáticamente. Aquí se muestran solo los
                      metadatos adicionales configurados para este documento.
                    </div>

                    {metadataError && (
                      <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        {metadataError}
                      </div>
                    )}

                    <div className="mb-5">
                      <div className="mb-2 flex items-center gap-2">
                        <Lock size={14} className="text-slate-500" />
                        <h3 className="text-sm font-semibold text-slate-900">
                          Vinculados al documento
                        </h3>
                      </div>
                      <p className="mb-3 text-xs leading-5 text-slate-500">
                        Quedan ligados a la versión y no se modifican una vez iniciado el proceso de
                        firma.
                      </p>
                      <div className="flex flex-col gap-2">
                        {additionalMetadata
                          .filter((metadata) => metadata.metadata_scope === 'document')
                          .map((metadata) => (
                            <div
                              key={metadata.id}
                              className="rounded-lg border border-slate-200 bg-white p-3"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-slate-900">
                                    {metadata.name}
                                  </p>
                                  <p className="mt-1 break-words text-sm text-slate-600">
                                    {metadata.value_display}
                                  </p>
                                </div>
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
                                  <Lock size={10} /> Bloqueado
                                </span>
                              </div>
                              <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-400">
                                <span>
                                  {ADDITIONAL_METADATA_TYPE_LABELS[metadata.data_type] ||
                                    metadata.data_type}
                                </span>
                                <span>·</span>
                                <span>Versión {metadata.document_version_number}</span>
                              </div>
                            </div>
                          ))}
                        {additionalMetadata.every(
                          (metadata) => metadata.metadata_scope !== 'document'
                        ) && (
                          <div className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-5 text-center text-xs text-slate-500">
                            No hay metadatos vinculados al documento.
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="mb-2 flex items-center gap-2">
                        <Folder size={14} className="text-slate-500" />
                        <h3 className="text-sm font-semibold text-slate-900">De gestión</h3>
                      </div>
                      <p className="mb-3 text-xs leading-5 text-slate-500">
                        Se usan para organizar el documento y no alteran su PDF, firma ni hash.
                      </p>
                      <div className="flex flex-col gap-2">
                        {additionalMetadata
                          .filter((metadata) => metadata.metadata_scope === 'management')
                          .map((metadata) => {
                            const isEditing = editingMetadataId === metadata.id;
                            const isBoolean = metadata.data_type === 'boolean';
                            const inputType =
                              metadata.data_type === 'number' || metadata.data_type === 'currency'
                                ? 'number'
                                : metadata.data_type === 'date'
                                  ? 'date'
                                  : 'text';
                            return (
                              <div
                                key={metadata.id}
                                className="rounded-lg border border-slate-200 bg-white p-3"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-semibold text-slate-900">
                                      {metadata.name}
                                    </p>
                                    {isEditing ? (
                                      <div className="mt-2">
                                        {isBoolean ? (
                                          <select
                                            value={String(editingMetadataValue)}
                                            onChange={(event) =>
                                              setEditingMetadataValue(event.target.value === 'true')
                                            }
                                            className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                                          >
                                            <option value="true">Sí</option>
                                            <option value="false">No</option>
                                          </select>
                                        ) : (
                                          <input
                                            type={inputType}
                                            value={String(editingMetadataValue)}
                                            onChange={(event) =>
                                              setEditingMetadataValue(event.target.value)
                                            }
                                            className="h-9 w-full rounded-md border border-slate-200 px-2 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                                          />
                                        )}
                                      </div>
                                    ) : (
                                      <p className="mt-1 break-words text-sm text-slate-600">
                                        {metadata.value_display}
                                      </p>
                                    )}
                                  </div>
                                  {canManageAdditionalMetadata &&
                                    (isEditing ? (
                                      <div className="flex shrink-0 items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => void saveManagementMetadata(metadata)}
                                          disabled={metadataSaving}
                                          className="flex h-8 items-center gap-1 rounded-md bg-primary px-2 text-xs font-semibold text-white disabled:opacity-60"
                                        >
                                          {metadataSaving ? (
                                            <RefreshCw size={12} className="animate-spin" />
                                          ) : (
                                            <Save size={12} />
                                          )}{' '}
                                          Guardar
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingMetadataId(null);
                                            setMetadataError(null);
                                          }}
                                          disabled={metadataSaving}
                                          className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"
                                          aria-label="Cancelar edición"
                                        >
                                          <X size={14} />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingMetadataId(metadata.id);
                                          setEditingMetadataValue(metadata.value_json);
                                          setMetadataError(null);
                                        }}
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 text-slate-500 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-primary"
                                        title="Editar metadato"
                                      >
                                        <Edit3 size={14} />
                                      </button>
                                    ))}
                                </div>
                                <p className="mt-2 text-[10px] text-slate-400">
                                  {ADDITIONAL_METADATA_TYPE_LABELS[metadata.data_type] ||
                                    metadata.data_type}
                                </p>
                              </div>
                            );
                          })}
                        {additionalMetadata.every(
                          (metadata) => metadata.metadata_scope !== 'management'
                        ) && (
                          <div className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-5 text-center text-xs text-slate-500">
                            No hay metadatos de gestión.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : activeTab === 'package' ? (
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Paquete documental</span>
                  </div>
                  <DocumentPackagePanel
                    documentId={document.id}
                    onReadinessChange={handlePackageReadinessChanged}
                  />
                </>
              ) : activeTab === 'governance' && document.workspace_id ? (
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Gobernanza</span>
                  </div>
                  <OrganizationDocumentGovernancePanel
                    documentId={document.id}
                    workspaceId={activeWorkspace?.id || document.workspace_id}
                    participants={participantes}
                  />
                </>
              ) : activeTab === 'lucia' &&
                luciaAvailability.enabled &&
                document.workspace_id ? (
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">LucIA contractual</span>
                  </div>
                  <ContractIntelligencePanel
                    documentId={document.id}
                    workspaceId={document.workspace_id}
                  />
                </>
              ) : activeTab === 'form-origin' && document.source_form_response_id ? (
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Detalle del formulario</span>
                  </div>
                  <div className="flex-1 space-y-4 overflow-y-auto p-3">
                    {formResponseLoading ? (
                      <p className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-500">Cargando respuestas…</p>
                    ) : formResponseError ? (
                      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">{formResponseError}</p>
                    ) : formResponseSummary ? (
                      <>
                        <section className="rounded-lg border border-slate-200 bg-white p-4">
                          <div className="flex items-start gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-50 text-primary"><ClipboardList size={18} /></span>
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold text-slate-900">{formResponseSummary.formName}</p>
                              <p className="mt-0.5 text-xs text-slate-500">Formulario de origen</p>
                            </div>
                          </div>
                          {formResponseSummary.description && <p className="mt-3 whitespace-pre-wrap break-words text-xs leading-5 text-slate-600">{formResponseSummary.description}</p>}
                          <button
                            type="button"
                            onClick={() => router.push(`/formularios/capturado/${encodeURIComponent(document.id)}`)}
                            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
                          >
                            <Eye size={16} /> Ver formulario capturado
                          </button>
                          <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-slate-100 pt-3">
                            <div><dt className="text-[10px] font-semibold uppercase text-slate-400">Versión</dt><dd className="mt-0.5 text-xs text-slate-700">{formResponseSummary.version ? `v${formResponseSummary.version}` : 'Sin versión'}</dd></div>
                            <div><dt className="text-[10px] font-semibold uppercase text-slate-400">Creado por</dt><dd className="mt-0.5 break-words text-xs text-slate-700">{formResponseSummary.createdBy || 'No disponible'}</dd></div>
                            <div className="col-span-2"><dt className="text-[10px] font-semibold uppercase text-slate-400">Respondido por</dt><dd className="mt-0.5 break-words text-xs text-slate-700">{formResponseSummary.respondentName || formResponseSummary.respondentEmail || 'No disponible'}</dd>{formResponseSummary.respondentName && formResponseSummary.respondentEmail && <dd className="break-all text-[11px] text-slate-500">{formResponseSummary.respondentEmail}</dd>}</div>
                            <div className="col-span-2"><dt className="text-[10px] font-semibold uppercase text-slate-400">Enviado</dt><dd className="mt-0.5 text-xs text-slate-700">{formResponseSummary.submittedAt ? formatDate(formResponseSummary.submittedAt) : 'No disponible'}</dd></div>
                            {formStampStyle && <div className="col-span-2"><dt className="text-[10px] font-semibold uppercase text-slate-400">Estampa de firma elegida</dt><dd className="mt-0.5 text-xs text-slate-700">{formStampStyle}{formStampOmitsQr ? ' · Diseño sin QR' : ''}</dd></div>}
                            {formResponseSummary.folio && <div className="col-span-2"><dt className="text-[10px] font-semibold uppercase text-slate-400">Folio</dt><dd className="mt-0.5 break-all font-mono text-[11px] text-slate-700">{formResponseSummary.folio}</dd></div>}
                          </dl>
                        </section>
                        <h3 className="text-sm font-semibold text-slate-900">Información capturada</h3>
                        {formResponseSummary.sections.length ? formResponseSummary.sections.map((section, index) => (
                          <section key={`${section.title}-${index}`} className="rounded-lg border border-slate-200 bg-white p-4">
                            <h4 className="text-xs font-semibold text-slate-900">{section.title}</h4>
                            <dl className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                              {section.fields.map((field, fieldIndex) => <div key={`${field.label}-${fieldIndex}`}><dt className="text-[10px] font-semibold uppercase text-slate-400">{field.label}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-700">{field.value}</dd></div>)}
                            </dl>
                          </section>
                        )) : <p className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-xs text-slate-500">No hay respuestas visibles para mostrar.</p>}
                      </>
                    ) : null}
                  </div>
                </>
              ) : activeTab === 'template-origin' && isTemplateOriginDocument ? (
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Detalle de plantilla</span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-3">
                    <section className="rounded-lg border border-slate-200 bg-white p-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-50 text-primary">
                          <LayoutTemplate size={18} />
                        </div>
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold text-slate-900">
                            {templateDocument?.nombre || document.nombre}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Plantilla de origen
                          </p>
                        </div>
                      </div>

                      {templateDocument?.descripcion && (
                        <p className="mt-3 whitespace-pre-wrap break-words text-xs leading-5 text-slate-600">
                          {templateDocument.descripcion}
                        </p>
                      )}

                      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-slate-100 pt-3">
                        <div>
                          <dt className="text-[10px] font-semibold uppercase text-slate-400">
                            Versión
                          </dt>
                          <dd className="mt-0.5 text-xs text-slate-700">
                            {templateDocument?.version_publicada || 'Sin versión'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] font-semibold uppercase text-slate-400">
                            Estado
                          </dt>
                          <dd className="mt-0.5 text-xs capitalize text-slate-700">
                            {templateDocument?.estado_plantilla ||
                              templateDocument?.estado ||
                              'No disponible'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] font-semibold uppercase text-slate-400">
                            Tipo de documento
                          </dt>
                          <dd className="mt-0.5 break-words text-xs text-slate-700">
                            {templateDocument?.tipo_documento?.nombre || 'Sin clasificar'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] font-semibold uppercase text-slate-400">
                            Hoja
                          </dt>
                          <dd className="mt-0.5 text-xs text-slate-700">
                            {templateDocument?.hoja_tamano || 'Sin especificar'}
                            {templateDocument?.hoja_orientacion
                              ? ` · ${templateDocument.hoja_orientacion}`
                              : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] font-semibold uppercase text-slate-400">
                            Campos
                          </dt>
                          <dd className="mt-0.5 text-xs text-slate-700">
                            {effectiveCampos.length}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] font-semibold uppercase text-slate-400">
                            Participantes
                          </dt>
                          <dd className="mt-0.5 text-xs text-slate-700">
                            {templateParticipantEntries.length}
                          </dd>
                        </div>
                        {templateDocument?.updated_at && (
                          <div className="col-span-2">
                            <dt className="text-[10px] font-semibold uppercase text-slate-400">
                              Última actualización de la plantilla
                            </dt>
                            <dd className="mt-0.5 text-xs text-slate-700">
                              {formatDate(templateDocument.updated_at)}
                            </dd>
                          </div>
                        )}
                      </dl>
                    </section>

                    <div className="mb-2 mt-5 flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Información completada
                      </h3>
                      <span className="text-[10px] font-medium text-slate-400">
                        Por participante
                      </span>
                    </div>

                    {templateParticipantEntries.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
                        No hay participantes vinculados a este documento.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {templateParticipantEntries.map(({ key, participant, response }, index) => {
                          const participantName =
                            participant?.nombre || response?.participante_nombre || 'Participante';
                          const participantEmail =
                            participant?.email || response?.participante_email || '';
                          const completedFields = (response?.campos_completados || []).flatMap(
                            (completed) => {
                              const configuredField = effectiveCampos.find(
                                (field) =>
                                  (field.valueKey || field.id) === completed.campo_id ||
                                  (!completed.campo_id && field.label === completed.label)
                              );
                              const signatureField = Boolean(
                                configuredField && isConfiguredSignatureField(configuredField)
                              );
                              if (signatureField && !response?.firma_completada) return [];
                              if (!signatureField && !completed.value) return [];
                              return [
                                {
                                  key: completed.campo_id || `${completed.label}-${index}`,
                                  label:
                                    configuredField?.fieldConfig?.customName ||
                                    completed.label ||
                                    configuredField?.label ||
                                    'Campo',
                                  value: signatureField
                                    ? 'Firma registrada'
                                    : completed.value === 'true'
                                      ? 'Sí'
                                      : completed.value === 'false'
                                        ? 'No'
                                        : completed.value,
                                },
                              ];
                            }
                          );
                          const hasSignatureField = completedFields.some(
                            (field) => field.value === 'Firma registrada'
                          );

                          return (
                            <article
                              key={key}
                              className="rounded-lg border border-slate-200 bg-white p-4"
                            >
                              <div className="flex items-start gap-3">
                                <div
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                                    AVATAR_COLORS[index % AVATAR_COLORS.length].bg
                                  }`}
                                >
                                  <span
                                    className={`text-xs font-semibold ${
                                      AVATAR_COLORS[index % AVATAR_COLORS.length].text
                                    }`}
                                  >
                                    {getInitials(participantName)}
                                  </span>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="break-words text-xs font-semibold text-slate-900">
                                    {formatDisplayName(participantName)}
                                  </p>
                                  {participantEmail && (
                                    <p className="mt-0.5 break-all text-[11px] text-slate-500">
                                      {participantEmail}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 pt-3">
                                <div>
                                  <dt className="text-[10px] font-semibold uppercase text-slate-400">
                                    Acto
                                  </dt>
                                  <dd className="mt-0.5 text-xs text-slate-700">
                                    {participant?.acto || 'Sin especificar'}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[10px] font-semibold uppercase text-slate-400">
                                    Rol
                                  </dt>
                                  <dd className="mt-0.5 break-words text-xs text-slate-700">
                                    {participant?.rolDocumento || 'Sin especificar'}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[10px] font-semibold uppercase text-slate-400">
                                    Estado
                                  </dt>
                                  <dd className="mt-0.5 text-xs capitalize text-slate-700">
                                    {participant?.sub_estado ||
                                      participant?.estado ||
                                      (response ? 'Respondido' : 'Pendiente')}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="text-[10px] font-semibold uppercase text-slate-400">
                                    Método de firma
                                  </dt>
                                  <dd className="mt-0.5 break-words text-xs text-slate-700">
                                    {participant?.metodo_firma || 'No aplica'}
                                  </dd>
                                </div>
                                {participant?.fecha_participacion && (
                                  <div className="col-span-2">
                                    <dt className="text-[10px] font-semibold uppercase text-slate-400">
                                      Fecha de participación
                                    </dt>
                                    <dd className="mt-0.5 text-xs text-slate-700">
                                      {formatDate(participant.fecha_participacion)}
                                    </dd>
                                  </div>
                                )}
                              </dl>

                              <div className="mt-4 border-t border-slate-100 pt-3">
                                <div className="mb-2 flex items-center justify-between gap-2">
                                  <p className="text-[10px] font-semibold uppercase text-slate-400">
                                    Campos completados
                                  </p>
                                  <span className="text-[10px] text-slate-400">
                                    {completedFields.length +
                                      (response?.firma_completada && !hasSignatureField ? 1 : 0)}
                                  </span>
                                </div>
                                {completedFields.length === 0 && !response?.firma_completada ? (
                                  <p className="text-xs text-slate-500">
                                    Este participante aún no ha completado campos.
                                  </p>
                                ) : (
                                  <dl className="flex flex-col gap-2">
                                    {completedFields.map((field) => (
                                      <div key={field.key}>
                                        <dt className="text-[10px] font-medium text-slate-500">
                                          {field.label}
                                        </dt>
                                        <dd className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-slate-800">
                                          {field.value}
                                        </dd>
                                      </div>
                                    ))}
                                    {response?.firma_completada && !hasSignatureField && (
                                      <div>
                                        <dt className="text-[10px] font-medium text-slate-500">
                                          Firma
                                        </dt>
                                        <dd className="mt-0.5 text-xs text-emerald-700">
                                          Firma registrada
                                        </dd>
                                      </div>
                                    )}
                                  </dl>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : activeTab === 'participants' ? (
                /* ── Participants Panel ─────────────────────────────────── */
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Participantes</span>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    {document.additional_access_level ? (
                      <div className="space-y-2 p-3">
                        {participantes.map((participant, index) => (
                          <div key={`${participant.nombre}-${index}`} className="rounded-md border border-slate-200 bg-white p-3 text-xs">
                            <p className="font-semibold text-slate-900">{participant.nombre || 'Participante'}</p>
                            <p className="mt-1 text-slate-600">{[participant.rolDocumento, participant.acto].filter(Boolean).join(' · ')}</p>
                            <p className="mt-1 text-slate-600">{getParticipantBadges(participant).main?.label || participant.sub_estado || 'Participación registrada'}</p>
                          </div>
                        ))}
                      </div>
                    ) : selectedParticipantIndex !== null ? (
                      <ParticipantEvidenceDrawer
                        data={participantDetails[`${docId}:${selectedParticipantIndex}`]}
                        loading={Boolean(participantDetailsLoading[`${docId}:${selectedParticipantIndex}`])}
                        error={participantDetailsErrors[`${docId}:${selectedParticipantIndex}`]}
                        fallbackName={participantes[selectedParticipantIndex]?.nombre || 'Participante'}
                        onClose={() => setSelectedParticipantIndex(null)}
                        onActivity={() => {
                          setSelectedParticipantIndex(null);
                          setActiveTab('activity');
                        }}
                      />
                    ) : participantes.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-40 gap-2 px-4">
                        <Users size={32} className="text-slate-200" />
                        <p className="text-xs text-muted-foreground text-center">
                          Sin participantes registrados
                        </p>
                      </div>
                    ) : (
                      <div className="p-3 flex flex-col gap-3">
                        {participantes.map((p, idx) => {
                          const { main: mainBadge, sub: subBadge } = getParticipantBadges(p);
                          const avatarColor = AVATAR_COLORS[idx % AVATAR_COLORS.length];
                          const initials = getInitials(p.nombre || 'U');
                          const isFirmante = (p.acto || '').toLowerCase() === 'firmante';
                          const isAuthenticatedParticipant = Boolean(
                            user &&
                            (p.id === user.id ||
                              p.email.trim().toLowerCase() === user.email?.trim().toLowerCase())
                          );
                          const ownSignedResponse = participationResponses.find(
                            (response) =>
                              response.participante_email.trim().toLowerCase() ===
                                p.email.trim().toLowerCase() && response.firma_completada
                          );
                          const hasSigned = Boolean(
                            ownSignedResponse ||
                            ['firmo', 'firmado'].includes(String(p.sub_estado || p.estado || '').toLowerCase())
                          );
                          const detailKey = `${docId}:${idx}`;
                          const detail = participantDetails[detailKey];
                          const detailLoading = Boolean(participantDetailsLoading[detailKey]);
                          const detailError = participantDetailsErrors[detailKey];
                          return (
                            <div
                              key={p.id}
                              className="bg-white border border-border rounded-xl p-4 shadow-sm"
                            >
                              {/* Avatar + Name + Badge */}
                              <div className="flex items-start gap-3">
                                <div
                                  className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${avatarColor.bg}`}
                                >
                            <span className={`text-sm font-semibold ${avatarColor.text}`}>
                                    {initials}
                                  </span>
                                </div>
                                <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-foreground leading-tight mb-1.5 break-words whitespace-normal">
                                    {p.nombre ? formatDisplayName(p.nombre) : 'Participante'}
                                  </p>
                                  {/* Main estado badge (terminal states) */}
                                  {mainBadge && (
                                    <span
                                      className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${mainBadge.bg} ${mainBadge.color} ${mainBadge.borderColor}`}
                                    >
                                      {mainBadge.icon}
                                      {mainBadge.label}
                                    </span>
                                  )}
                                  {/* Sub-estado badge (in-process states) */}
                                  {subBadge && (
                                    <span
                                      className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${subBadge.bg} ${subBadge.color} ${subBadge.borderColor}`}
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${subBadge.dot}`}
                                      />
                                      {subBadge.label}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {/* Email */}
                              {p.email && (
                                <div className="flex items-center gap-1.5 mt-3">
                                  <Mail size={13} className="text-slate-400 flex-shrink-0" />
                                  <span className="text-xs text-slate-500 truncate">{p.email}</span>
                                </div>
                              )}
                              {/* Rol en el documento */}
                              {p.rolDocumento && (
                                <div className="flex items-center gap-1.5 mt-2">
                                  <Tag size={13} className="text-slate-400 flex-shrink-0" />
                                  <span className="text-xs text-slate-600 font-medium">
                                    {p.rolDocumento}
                                  </span>
                                </div>
                              )}
                              {/* Acto a realizar */}
                              {p.acto && (
                                <div className="flex items-center gap-1.5 mt-1.5">
                                  <PenLine size={13} className="text-slate-400 flex-shrink-0" />
                                  <span className="text-xs text-slate-600">{p.acto}</span>
                                </div>
                              )}
                              {user?.id === document.owner_id &&
                                document.estado === 'en_proceso' &&
                                p.delivery_mode === 'in_person' &&
                                p.participant_reference_id &&
                                ![
                                  'firmo',
                                  'firmado',
                                  'rechazo',
                                  'rechazado',
                                  'aprobo',
                                  'aprobado',
                                ].includes(String(p.sub_estado || p.estado || '').toLowerCase()) &&
                                (process.env.NODE_ENV !== 'production' ||
                                  process.env.NEXT_PUBLIC_DOCUBOX_PHASE_B_ENABLED === 'true') && (
                                  <button
                                    type="button"
                                    onClick={() => void handleStartInPersonSigning(p)}
                                    disabled={inPersonStartingId !== null}
                                    className="mt-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 text-xs font-600 text-primary transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {inPersonStartingId === p.id ? (
                                      <RefreshCw size={13} className="animate-spin" />
                                    ) : (
                                      <Tablet size={13} />
                                    )}
                                    {inPersonStartingId === p.id
                                      ? 'Preparando sesión...'
                                      : 'Iniciar firma presencial'}
                                  </button>
                                )}
                              {/* Método de firma — solo si es firmante */}
                              {isFirmante && p.metodo_firma && (
                                <div className="flex items-center gap-1.5 mt-1.5">
                                  <Shield size={13} className="text-slate-400 flex-shrink-0" />
                                  <span className="text-xs text-blue-500 font-medium">
                                    {p.metodo_firma}
                                  </span>
                                </div>
                              )}
                              <div className="mt-3 border-t border-slate-100" />
                              <details
                                className="group py-2"
                                onToggle={(event) => {
                                  if (event.currentTarget.open) loadParticipantDetails(idx);
                                }}
                              >
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-semibold uppercase text-slate-600">
                                  <span className="flex items-center gap-2"><Bell size={13} /> Notificaciones y recordatorios</span>
                                  <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
                                </summary>
                                <div className="space-y-2.5 pt-3 text-xs text-slate-600">
                                  {detailLoading && <p>Cargando historial...</p>}
                                  {detailError && <p role="alert" className="text-red-700">{detailError}</p>}
                                  {detail?.scope === 'summary' && <p>El historial de notificaciones de esta persona está restringido.</p>}
                                  {detail?.notifications && (
                                    <>
                                      <div>
                                        <p className="font-medium text-slate-700">Notificación inicial</p>
                                        <p className="mt-0.5">{participantDetailDate(detail.notifications.initial?.at)}{detail.notifications.initial && ` · ${detail.notifications.initial.status}`}</p>
                                      </div>
                                      <div>
                                        <p className="font-medium text-slate-700">Último recordatorio</p>
                                        <p className="mt-0.5">{participantDetailDate(detail.notifications.lastReminder?.at)}{detail.notifications.lastReminder && ` · ${detail.notifications.lastReminder.status}`}</p>
                                      </div>
                                      <div>
                                        <p className="font-medium text-slate-700">Recordatorios enviados</p>
                                        <p className="mt-0.5">{detail.notifications.reminderCount ?? 'Historial no disponible'}</p>
                                      </div>
                                      {detail.notifications.history.length > 0 && (
                                        <details className="group/history border-t border-slate-100 pt-2">
                                          <summary className="flex cursor-pointer list-none items-center justify-between text-blue-700">
                                            Ver historial de notificaciones ({detail.notifications.history.length})
                                            <ChevronDown size={14} className="transition-transform group-open/history:rotate-180" />
                                          </summary>
                                          <ol className="mt-2 space-y-2">
                                            {detail.notifications.history.map((event) => (
                                              <li key={event.id} className="border-l-2 border-slate-200 pl-2">
                                                <span className="font-medium">{event.type === 'initial' ? 'Notificación inicial' : 'Recordatorio'}</span>
                                                <span className="block">{participantDetailDate(event.at)} · {event.status}</span>
                                              </li>
                                            ))}
                                          </ol>
                                        </details>
                                      )}
                                    </>
                                  )}
                                </div>
                              </details>
                              <details
                                className="group border-t border-slate-100 py-2"
                                onToggle={(event) => {
                                  if (event.currentTarget.open) loadParticipantDetails(idx);
                                }}
                              >
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-semibold uppercase text-slate-600">
                                  <span className="flex items-center gap-2"><PenLine size={13} /> Participación</span>
                                  <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
                                </summary>
                                <dl className="space-y-2 pt-3 text-xs">
                                  <div className="flex justify-between gap-3"><dt className="text-slate-500">Método</dt><dd className="text-right text-slate-700">{detail?.method || p.metodo_firma || 'No registrado'}</dd></div>
                                  <div className="flex justify-between gap-3"><dt className="text-slate-500">Estado</dt><dd className="text-right text-slate-700">{detail?.status || mainBadge?.label || subBadge?.label || p.estado}</dd></div>
                                  <div className="flex justify-between gap-3"><dt className="text-slate-500">Fecha y hora</dt><dd className="text-right text-slate-700">{participantDetailDate(detail?.signedAt || p.fecha_participacion || p.fecha_firma)}</dd></div>
                                  {detail?.scope === 'full' && detail.evidence?.otpVerified !== null && detail.evidence?.otpVerified !== undefined && (
                                    <div className="flex justify-between gap-3"><dt className="text-slate-500">Autenticación</dt><dd className="text-right text-slate-700">OTP {detail.evidence.otpVerified ? 'verificado' : 'no verificado'}</dd></div>
                                  )}
                                </dl>
                                {hasSigned && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedParticipantIndex(idx);
                                      loadParticipantDetails(idx);
                                    }}
                                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100"
                                  >
                                    <Eye size={14} /> Ver evidencia de firma
                                  </button>
                                )}
                              </details>
                              {/* Send Reminder button — only for pending/non-terminal participants with email */}
                              {isAuthenticatedParticipant && ownSignedResponse && (
                                <button
                                  onClick={downloadMyParticipationCertificate}
                                  disabled={downloadingMyParticipationCertificate}
                                  title="Descargar mi constancia de participacion"
                                  className="mt-3 w-full flex items-center justify-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                  {downloadingMyParticipationCertificate ? (
                                    <RefreshCw size={13} className="animate-spin" />
                                  ) : (
                                    <Download size={13} />
                                  )}
                                  {downloadingMyParticipationCertificate
                                    ? 'Generando constancia...'
                                    : 'Descargar mi constancia'}
                                </button>
                              )}
                              {p.email &&
                                ![
                                  'firmo',
                                  'firmado',
                                  'aprobo',
                                  'aprobado',
                                  'rechazo',
                                  'rechazado',
                                  'cancelo',
                                  'cancelado',
                                ].includes((p.estado || '').toLowerCase()) &&
                                document?.owner_id === user?.id &&
                                (() => {
                                  const reminderSentToday =
                                    !!p.fecha_recordatorio &&
                                    (() => {
                                      const d = new Date(p.fecha_recordatorio!);
                                      const now = new Date();
                                      return (
                                        d.getUTCFullYear() === now.getUTCFullYear() &&
                                        d.getUTCMonth() === now.getUTCMonth() &&
                                        d.getUTCDate() === now.getUTCDate()
                                      );
                                    })();
                                  const isLoading = sendingReminderFor === p.id;
                                  const justSent = reminderSentFor.has(p.id);
                                  const isDisabled = isLoading || reminderSentToday;
                                  return (
                                    <button
                                      onClick={() => handleSendReminder(p)}
                                      disabled={isDisabled}
                                      title={
                                        reminderSentToday
                                          ? 'Ya se envió un recordatorio hoy. Podrás enviar otro mañana.'
                                          : 'Enviar recordatorio por correo'
                                      }
                                      className={`mt-3 w-full flex items-center justify-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border transition-colors ${
                                        justSent
                                          ? 'bg-green-50 border-green-200 text-green-600'
                                          : reminderSentToday
                                            ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                                            : 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                                      } disabled:opacity-60 disabled:cursor-not-allowed`}
                                    >
                                      {isLoading ? (
                                        <>
                                          <svg
                                            className="animate-spin w-3 h-3"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                          >
                                            <circle
                                              className="opacity-25"
                                              cx="12"
                                              cy="12"
                                              r="10"
                                              stroke="currentColor"
                                              strokeWidth="4"
                                            />
                                            <path
                                              className="opacity-75"
                                              fill="currentColor"
                                              d="M4 12a8 8 0 018-8v8H4z"
                                            />
                                          </svg>
                                          Enviando...
                                        </>
                                      ) : justSent ? (
                                        <>
                                          <CheckCircle2 size={13} />
                                          Recordatorio enviado
                                        </>
                                      ) : reminderSentToday ? (
                                        <>
                                          <Clock size={13} />
                                          Ya enviado hoy
                                        </>
                                      ) : (
                                        <>
                                          <Bell size={13} />
                                          Enviar recordatorio
                                        </>
                                      )}
                                    </button>
                                  );
                                })()}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : activeTab === 'comments' ? (
                /* ── Chat / Comunicación Panel ──────────────────────────── */
                <>
                  {/* Header and participant presence */}
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Comunicación</span>
                  </div>
                  <div className="flex-shrink-0 border-b border-border bg-card px-4 py-3">
                    <div className="mb-2.5 flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-normal text-muted-foreground">
                        Participantes
                      </span>
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-600">
                        {participantes.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                      {participantes.length === 0 ? (
                        <span className="text-xs text-muted-foreground">Sin participantes</span>
                      ) : (
                        participantes.map((p, idx) => {
                          const avatarColor = AVATAR_COLORS[idx % AVATAR_COLORS.length];
                          const initials = getInitials(p.nombre || 'U');
                          const isOnline = p.email ? onlineEmails.has(p.email) : false;
                          return (
                            <div
                              key={p.id}
                              className="flex min-w-0 flex-shrink-0 items-center gap-2 rounded-md border border-border bg-slate-50 px-2 py-1.5"
                              title={`${p.nombre}${isOnline ? ' · Conectado' : ' · Desconectado'}`}
                            >
                              <div className="relative">
                                <div
                                  className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${avatarColor.bg}`}
                                >
                                  <span className={`text-[11px] font-semibold ${avatarColor.text}`}>
                                    {initials}
                                  </span>
                                </div>
                                <span
                                  className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${isOnline ? 'bg-emerald-500' : 'bg-slate-300'}`}
                                />
                              </div>
                              <span className="max-w-[88px] truncate text-xs font-medium leading-tight text-foreground">
                                {p.nombre.split(' ')[0]}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Messages area */}
                  <div className="flex-1 overflow-y-auto px-4 py-4">
                    {chatLoading ? (
                      <div className="flex items-center justify-center h-24 gap-2">
                        <svg
                          className="animate-spin h-4 w-4 text-primary"
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                          />
                        </svg>
                        <span className="text-xs text-muted-foreground">Cargando mensajes...</span>
                      </div>
                    ) : chatMessages.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                        <div className="flex h-10 w-10 items-center justify-center rounded-md border border-blue-100 bg-blue-50">
                          <MessageSquare size={18} className="text-[#1E6BFF]" />
                        </div>
                        <p className="text-sm font-semibold text-foreground">No hay mensajes aún</p>
                        <p className="text-xs text-muted-foreground">
                          Inicia la conversación con los participantes.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {chatMessages.map((msg, msgIdx) => {
                          const isMe = msg.sender_id === user?.id;
                          // Find participant index for color
                          const partIdx = participantes.findIndex(
                            (p) => p.id === msg.sender_id || p.email === msg.sender_nombre
                          );
                          const avatarColor = isMe
                            ? { bg: 'bg-blue-600', text: 'text-white' }
                            : AVATAR_COLORS[
                                (partIdx >= 0 ? partIdx : msgIdx) % AVATAR_COLORS.length
                              ];
                          const initials = getInitials(msg.sender_nombre || 'U');

                          return (
                            <div
                              key={msg.id}
                              className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
                            >
                              {/* Avatar (only for others) */}
                              {!isMe && (
                                <div
                                  className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${avatarColor.bg}`}
                                >
                              <span className={`text-[10px] font-semibold ${avatarColor.text}`}>
                                    {initials}
                                  </span>
                                </div>
                              )}
                              <div
                                className={`flex flex-col gap-0.5 max-w-[75%] ${isMe ? 'items-end' : 'items-start'}`}
                              >
                                {/* Sender name (only for others) */}
                                {!isMe && (
                                  <span className="text-[10px] font-semibold text-slate-500 px-1">
                                    {msg.sender_nombre}
                                  </span>
                                )}
                                {/* Bubble */}
                                <div
                                  className={`break-words rounded-lg px-3 py-2 text-xs leading-relaxed ${
                                    isMe
                                      ? 'rounded-br-sm bg-[#1E6BFF] text-white'
                                      : 'rounded-bl-sm border border-border bg-card text-foreground'
                                  }`}
                                >
                                  {msg.content}
                                </div>
                                {/* Timestamp */}
                                <span className="text-[9px] text-slate-400 px-1">
                                  {formatChatTime(msg.created_at)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                        <div ref={chatEndRef} />
                      </div>
                    )}
                  </div>

                  {/* Input */}
                  <div className="flex-shrink-0 border-t border-border bg-card px-3 py-3">
                    {participantes.length <= 1 ? (
                      <div className="flex items-center justify-center gap-2 rounded-md border border-border bg-slate-50 px-3 py-2 text-xs text-muted-foreground">
                        <Users size={13} className="flex-shrink-0" />
                        <span>Se necesitan al menos 2 participantes para chatear</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 rounded-md border border-border bg-white px-3 py-1.5 focus-within:border-blue-300 focus-within:ring-2 focus-within:ring-blue-100">
                        <input
                          type="text"
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          onKeyDown={handleChatKeyDown}
                          placeholder="Escribe un mensaje..."
                          className="flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                          disabled={chatSending}
                        />
                        <button
                          onClick={handleSendMessage}
                          disabled={!chatInput.trim() || chatSending}
                          className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-[#1E6BFF] transition-colors hover:bg-blue-700 disabled:opacity-40"
                        >
                          {chatSending ? (
                            <svg
                              className="animate-spin h-3 w-3 text-white"
                              xmlns="http://www.w3.org/2000/svg"
                              fill="none"
                              viewBox="0 0 24 24"
                            >
                              <circle
                                className="opacity-25"
                                cx="12"
                                cy="12"
                                r="10"
                                stroke="currentColor"
                                strokeWidth="4"
                              />
                              <path
                                className="opacity-75"
                                fill="currentColor"
                                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                              />
                            </svg>
                          ) : (
                            <Send size={13} className="text-white" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : activeTab === 'access' ? (
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">Protección de acceso</span>
                  </div>
                  <AccessProtectionPanel
                    documentId={document.id}
                    initialSection={
                      searchParams.get('section') === 'audit' ? 'audit' : 'configuration'
                    }
                    onChanged={handleAccessChanged}
                  />
                </>
              ) : activeTab === 'legal-hold' ? (
                <>
                  <div className="viewer-panel-header">
                    <span className="viewer-panel-title">LEGAL HOLD</span>
                  </div>
                  <LegalHoldPanel
                    documentId={document.id}
                    openCreateInitially={searchParams.get('action') === 'activate'}
                    onChanged={handleLegalHoldChanged}
                  />
                </>
              ) : activeTab === 'activity' ? (
                /* Activity History Panel */
                <>
                  <div className="viewer-panel-header justify-between">
                    <div>
                      <span className="viewer-panel-title">Actividad</span>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Registro detallado de acciones y eventos.
                      </p>
                    </div>
                    <button
                      onClick={async () => {
                        if (!docId || !user) return;
                        setActivityLoading(true);
                        try {
                          setActivityEvents(await fetchDocumentActivity(docId));
                          setActivityLoading(false);
                          return;
                        } catch (activityApiError) {
                          if ((activityApiError as { status?: number }).status === 403) {
                            setActivityLoading(false);
                            return;
                          }
                          console.warn(
                            '[visor-documento] Activity refresh API unavailable, using direct fallback:',
                            activityApiError
                          );
                        }
                        const supabase = createClient();
                        const allEvents: ActivityEvent[] = [];
                        Promise.all([
                          supabase
                            .from('security_audit_log')
                            .select('id, action, details, created_at, user_id')
                            .eq('documento_id', docId)
                            .order('created_at', { ascending: false }),
                          supabase
                            .from('document_audit_trail')
                            .select('id, event_type, event_data, metadata, created_at')
                            .eq('document_id', docId)
                            .order('created_at', { ascending: false }),
                          supabase
                            .from('document_activity_log')
                            .select(
                              'id, action, category, details, created_at, actor_id, actor_nombre, actor_email'
                            )
                            .eq('documento_id', docId)
                            .order('created_at', { ascending: false }),
                          apiAuthHeaders()
                            .then((headers) =>
                              fetch(`/api/documentos/${docId}/view-access`, {
                                headers,
                                cache: 'no-store',
                              })
                            )
                            .then(async (response) => (response.ok ? response.json() : null))
                            .catch(() => null),
                        ])
                          .then(([secRes, auditRes, actRes, accessRes]) => {
                            if (secRes.data)
                              secRes.data.forEach((row: any) =>
                                allEvents.push({
                                  id: `sec_${row.id}`,
                                  action: row.action,
                                  details: row.details,
                                  created_at: row.created_at,
                                  actor_name: 'Sistema',
                                  actor_email: '',
                                  source: 'security_log',
                                  category: row.details?.category as string | undefined,
                                })
                              );
                            if (auditRes.data)
                              auditRes.data.forEach((row: any) => {
                                const isDup = allEvents.some(
                                  (e) =>
                                    e.action === row.event_type &&
                                    Math.abs(
                                      new Date(e.created_at).getTime() -
                                        new Date(row.created_at).getTime()
                                    ) < 5000
                                );
                                if (!isDup)
                                  allEvents.push({
                                    id: `adt_${row.id}`,
                                    action: row.event_type,
                                    details: {
                                      description: row.event_data?.description || row.metadata?.description,
                                      result: row.event_data?.result || row.metadata?.result,
                                      doc_status: row.event_data?.document_status || row.metadata?.document_status,
                                    },
                                    created_at: row.created_at,
                                    actor_name: row.event_data?.actor_name || row.metadata?.actor_name || 'Sistema',
                                    actor_email: row.event_data?.actor_email || row.metadata?.actor_email || '',
                                    source: 'audit_trail',
                                    category: row.event_data?.category || row.metadata?.category,
                                    doc_state_after: row.event_data?.document_status || row.metadata?.document_status,
                                  });
                              });
                            if (actRes.data)
                              actRes.data.forEach((row: any) =>
                                allEvents.push({
                                  id: `alog_${row.id}`,
                                  action: row.action,
                                  category: row.category,
                                  details: row.details,
                                  created_at: row.created_at,
                                  actor_name: row.actor_nombre || 'Usuario',
                                  actor_email: row.actor_email || '',
                                  source: 'security_log',
                                })
                              );
                            if (accessRes?.events)
                              accessRes.events.forEach((row: any) =>
                                allEvents.push({
                                  id: `view_access_${row.id}`,
                                  action: row.action,
                                  details: { reason: row.reason, result: row.result },
                                  created_at: row.created_at,
                                  actor_name: row.actor_email || 'Usuario autorizado',
                                  actor_email: row.actor_email || '',
                                  source: 'audit_trail',
                                  category: 'seguridad',
                                })
                              );
                            if (document?.created_at) {
                              allEvents.push({
                                id: `synth_created_${docId}`,
                                action: 'documento_creado',
                                details: { nombre: document.nombre },
                                created_at: document.created_at,
                                actor_name: document.owner_nombre || 'Propietario',
                                actor_email: '',
                                source: 'synthesized',
                              });
                              participantes.forEach((participant, index) => {
                                allEvents.push({
                                  id: `synth_part_assigned_${index}_${docId}`,
                                  action: 'participante_asignado',
                                  details: { participant_email: participant.email },
                                  created_at: document.created_at!,
                                  actor_name: 'Sistema',
                                  actor_email: '',
                                  source: 'synthesized',
                                  participant_name: participant.nombre,
                                  participant_email: participant.email,
                                });
                              });
                            }
                            if (document?.fecha_completado) {
                              allEvents.push({
                                id: `synth_completed_${docId}`,
                                action: 'documento_completado',
                                details: null,
                                created_at: document.fecha_completado,
                                actor_name: 'Sistema',
                                actor_email: '',
                                source: 'synthesized',
                              });
                            }
                            if (document?.cancelado_at) {
                              allEvents.push({
                                id: `synth_canceled_${docId}`,
                                action: 'documento_cancelado',
                                details: { reason: document.cancelacion_motivo },
                                created_at: document.cancelado_at,
                                actor_name: 'Sistema',
                                actor_email: '',
                                source: 'synthesized',
                              });
                            }
                            setActivityEvents(orderDocumentActivity(removeDuplicateSynthesizedActivity(
                              allEvents.filter((event) => Number.isFinite(Date.parse(event.created_at)))
                            )));
                          })
                          .finally(() => setActivityLoading(false));
                      }}
                      className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                      title="Actualizar historial"
                    >
                      <RefreshCw size={14} />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto">
                    {activityLoading ? (
                      <div className="flex items-center justify-center h-24 gap-2">
                        <svg
                          className="animate-spin h-4 w-4 text-primary"
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                          />
                        </svg>
                        <span className="text-xs text-muted-foreground">Cargando actividad...</span>
                      </div>
                    ) : activityEvents.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-40 gap-2 px-4">
                        <Activity size={32} className="text-slate-200" />
                        <p className="text-xs text-muted-foreground text-center">
                          Sin actividad registrada
                        </p>
                      </div>
                    ) : (
                      <div className="px-4 py-3">
                        <div className="relative">
                          <div className="absolute left-[17px] top-0 bottom-0 w-px bg-border" />
                          <div className="flex flex-col gap-0">
                            {activityEvents.map((event) => {
                              const colors = getActivityIconColors(event.action, event.category);
                              const label = getActivityLabel(event.action, event);
                              const extraDetails = getActivityDetails(event);
                              const actorDisplay = event.participant_name || event.actor_name;
                              const actorEmail = event.participant_email || event.actor_email;
                              return (
                                <div key={event.id} className="relative flex gap-3 pb-4">
                                  <div
                                    className={`relative z-10 w-[34px] h-[34px] rounded-full flex items-center justify-center flex-shrink-0 border-2 border-white shadow-sm ${colors.bg} ${colors.text}`}
                                  >
                                    {getActivityIcon(event.action, event.category)}
                                  </div>
                                  <div className="flex-1 min-w-0 pt-1">
                                    <p className="text-xs font-semibold text-foreground leading-snug">
                                      {label}
                                    </p>
                                    <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                                      <span className="text-[10px] text-muted-foreground">
                                        {formatActivityDate(event.created_at)}
                                      </span>
                                      {actorDisplay && actorDisplay !== 'Sistema' && (
                                        <>
                                          <span className="text-[10px] text-muted-foreground">
                                            ·
                                          </span>
                              <span className="text-[10px] font-semibold text-primary uppercase tracking-wide">
                                            {actorDisplay}
                                          </span>
                                        </>
                                      )}
                                      {(!actorDisplay || actorDisplay === 'Sistema') && (
                                        <>
                                          <span className="text-[10px] text-muted-foreground">
                                            ·
                                          </span>
                                          <span className="text-[10px] font-medium text-slate-400 uppercase">
                                            Sistema
                                          </span>
                                        </>
                                      )}
                                    </div>
                                    {(extraDetails || actorEmail) && (
                                      <div className="mt-1.5 rounded-md bg-slate-50 border border-slate-100 px-2.5 py-1.5">
                                        {actorEmail && (
                                          <p className="text-[10px] text-slate-500 leading-relaxed">
                                            <span className="font-medium text-slate-600">
                                              Email:
                                            </span>{' '}
                                            {actorEmail}
                                          </p>
                                        )}
                                        {extraDetails && (
                                          <p className="text-[10px] text-slate-500 leading-relaxed mt-0.5">
                                            {extraDetails}
                                          </p>
                                        )}
                                      </div>
                                    )}
                                    {!extraDetails && !actorEmail && (
                                      <div className="mt-1.5 rounded-md bg-slate-50 border border-slate-100 px-2.5 py-1.5">
                                        <p className="text-[10px] text-slate-400 italic">
                                          Sin detalles adicionales
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : document.additional_access_level && activeTab === 'descargas' ? (
                <>
                  {!embedded && <div className="viewer-panel-header flex-wrap gap-2">
                    <span className="viewer-panel-title">Descargas</span>
                    <ContextHelpLink slug="descargar-documentos-y-constancias">Guía de descargas</ContextHelpLink>
                  </div>}
                  <div className="flex-1 space-y-3 overflow-y-auto p-4">
                    {downloadFeedback}
                    <div className="rounded-md border border-slate-200 bg-white p-4">
                      <p className="text-sm font-semibold text-slate-900">Documento firmado</p>
                      <p className="mt-1 text-xs text-slate-500">PDF final del documento completado.</p>
                      <button type="button" onClick={downloadSignedPdf}
                        disabled={downloadingSignedPdf || !document.sealed_pdf_path}
                        className="mt-4 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-semibold text-white disabled:opacity-50">
                        <Download size={15} /> {downloadingSignedPdf ? 'Descargando…' : 'Descargar PDF final'}
                      </button>
                    </div>
                  </div>
                </>
              ) : document.additional_access_level === 'evidence' && activeTab === 'auditoria' ? (
                <>
                  <div className="viewer-panel-header flex-wrap gap-2">
                    <span className="viewer-panel-title">Auditoría</span>
                    <ContextHelpLink slug="que-evidencias-genera-docubox">Conocer estas evidencias</ContextHelpLink>
                  </div>
                  <div className="flex-1 space-y-4 overflow-y-auto p-4">
                    <div className="rounded-md border border-slate-200 bg-white p-4">
                      <h3 className="text-sm font-semibold text-slate-900">Evidencia del documento</h3>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        Consulta la evidencia técnica disponible del documento completado. Las constancias personales de los participantes no están incluidas.
                      </p>
                      <button type="button" onClick={downloadConstanciaGeneralPdf}
                        disabled={downloadingConstanciaGeneral || !finalDeliverableAvailable}
                        className="mt-4 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        <Download size={15} /> {finalDeliverableAvailable ? 'Descargar constancia general' : 'Disponible al finalizar la certificación'}
                      </button>
                    </div>
                    <div className="rounded-md border border-slate-200 bg-white p-4">
                      <h3 className="text-sm font-semibold text-slate-900">XML de evidencia</h3>
                      <p className="mt-1 text-xs text-slate-600">{evidenceV2?.xmlAvailable ? 'Disponible' : 'Pendiente'}</p>
                      <button type="button" onClick={() => void downloadEvidenceV2('xml')}
                        disabled={!evidenceV2?.xmlAvailable || evidenceV2Download !== null}
                        className="mt-4 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        <Download size={15} /> Descargar XML
                      </button>
                    </div>
                    <div className="rounded-md border border-slate-200 bg-white p-4">
                      <h3 className="text-sm font-semibold text-slate-900">Paquete de evidencia</h3>
                      <p className="mt-1 text-xs text-slate-600">
                        {evidenceV2?.packageAvailable && finalDeliverableAvailable
                          ? 'Disponible'
                          : evidenceV2?.state === 'error'
                            ? 'Requiere atención'
                            : evidenceV2?.state === 'retry_scheduled'
                              ? 'Reintento programado'
                              : 'Pendiente'}
                      </p>
                      <button type="button" onClick={() => void downloadEvidenceV2('package')}
                        disabled={!evidenceV2?.packageAvailable || !finalDeliverableAvailable || evidenceV2Download !== null}
                        className="mt-4 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        <Download size={15} /> Descargar paquete
                      </button>
                    </div>
                    {evidenceV2Error && <p className="text-xs text-red-700" role="alert">{evidenceV2Error}</p>}
                  </div>
                </>
              ) : activeTab === 'descargas' || activeTab === 'auditoria' ? (
                /* ── Descargas y auditoría ──────────────────────────────── */
                <div className="flex flex-col h-full min-h-0">
                  {!embedded && <div className="viewer-panel-header flex-wrap gap-2">
                    <span className="viewer-panel-title">
                      {activeTab === 'auditoria' ? 'Auditoría' : 'Descargas'}
                    </span>
                    {activeTab === 'auditoria' ? (
                      <ContextHelpLink slug="que-evidencias-genera-docubox">Conocer estas evidencias</ContextHelpLink>
                    ) : (
                      <ContextHelpLink slug="descargar-documentos-y-constancias">Guía de descargas</ContextHelpLink>
                    )}
                  </div>}
                  <div className="flex-1 overflow-y-auto">
                    <div className="flex flex-col gap-4 p-4">
                      {/* ── Constancia de auditoría hasta el cierre ── */}
                      {activeTab === 'auditoria' && (
                        <div className="rounded-xl border border-border bg-white shadow-sm">
                          <div className="px-4 py-3 border-b border-border/60 flex items-center gap-2 bg-muted/30 rounded-t-xl">
                            <h3 className="min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-foreground">
                              Constancia de Auditoría
                            </h3>
                            <span className="ml-auto shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                              PDF
                            </span>
                          </div>
                          <div className="p-4">
                            <div className="mb-4">
                              <p className="text-sm font-semibold text-foreground">
                                Auditoría hasta el cierre del documento
                              </p>
                              <p className="text-xs mt-1 text-muted-foreground leading-relaxed">
                                Registro cronológico de eventos, participantes, resultados y datos
                                técnicos disponibles en la bitácora.
                              </p>
                            </div>
                            {document?.estado === 'completado' ? (
                              <button
                                onClick={downloadAuditCertificate}
                                disabled={downloadingAuditCertificate}
                                className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl border-2 border-border text-foreground hover:bg-muted/50 active:bg-muted transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                {downloadingAuditCertificate ? (
                                  <RefreshCw size={15} className="animate-spin" />
                                ) : (
                                  <History size={15} />
                                )}
                                {downloadingAuditCertificate
                                  ? 'Generando…'
                                  : 'Descargar constancia de auditoría'}
                              </button>
                            ) : (
                              <div className="flex items-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 px-3 py-3 text-xs text-muted-foreground">
                                <Clock size={15} />
                                Disponible al completar el documento
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {activeTab === 'auditoria' && (
                        <>
                          <div className="rounded-xl border border-border bg-white shadow-sm">
                            <div className="flex items-center gap-2 rounded-t-xl border-b border-border/60 bg-muted/30 px-4 py-3">
                              <h3 className="min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-foreground">
                                XML de Evidencia
                              </h3>
                              <span
                                className={`ml-auto shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${evidenceV2?.xmlAvailable ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : evidenceV2Error || evidenceV2?.state === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}
                              >
                                {evidenceV2?.xmlAvailable
                                  ? evidenceV2.state === 'verified'
                                    ? 'Verificado'
                                    : 'Generado'
                                  : evidenceV2Loading
                                    ? 'Consultando'
                                    : evidenceV2Error || evidenceV2?.state === 'error'
                                      ? 'Requiere atención'
                                      : 'Preparando'}
                              </span>
                            </div>
                            <div className="space-y-3 p-4">
                              {evidenceV2?.xmlAvailable ? (
                                <>
                                  <div className="flex items-start gap-2">
                                    <CheckCircle2
                                      size={18}
                                      className="mt-0.5 shrink-0 text-emerald-600"
                                    />
                                    <div>
                                      <p className="text-sm font-semibold text-foreground">
                                        Evidencia criptográfica del documento
                                      </p>
                                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                        El XML vincula el PDF final, las firmas y la cadena
                                        probatoria. La versión técnica se conserva sin reescrituras.
                                      </p>
                                    </div>
                                  </div>
                                  <div className="overflow-hidden rounded-lg border border-border bg-muted/20">
                                    {[
                                      ['Versión técnica', `V${evidenceV2.schemaVersion}`],
                                      [
                                        'Integridad del documento',
                                        evidenceV2.verification?.documentIntegrity || 'unavailable',
                                      ],
                                      [
                                        'Cadena de evidencia',
                                        evidenceV2.verification?.evidenceChain || 'unavailable',
                                      ],
                                      [
                                        'Firma Docubox',
                                        evidenceV2.verification?.docuboxSignature || 'unavailable',
                                      ],
                                      [
                                        'RFC 3161',
                                        evidenceV2.verification?.timestamp || 'unavailable',
                                      ],
                                      [
                                        'OpenTimestamps',
                                        evidenceV2.verification?.openTimestamps || 'unavailable',
                                      ],
                                      ['NOM-151', evidenceV2.verification?.nom151 || 'unavailable'],
                                    ].map(([label, value], index) => (
                                      <div
                                        key={label}
                                        className={`flex items-center justify-between gap-3 px-3 py-2.5 ${index ? 'border-t border-border/60' : ''}`}
                                      >
                                        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                          {label}
                                        </span>
                                        <span className="max-w-[190px] text-right text-xs text-foreground">
                                          {value === 'valid'
                                            ? 'Válida'
                                            : value === 'pending'
                                              ? 'Pendiente'
                                              : value === 'not_applicable'
                                                ? 'No aplica'
                                                : value === 'unavailable'
                                                  ? 'No disponible'
                                                  : value}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                  {evidenceV2.evidenceRoot && (
                                    <p
                                      className="truncate font-mono text-[10px] text-muted-foreground"
                                      title={evidenceV2.evidenceRoot}
                                    >
                                      Raíz SHA-256: {evidenceV2.evidenceRoot}
                                    </p>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void downloadEvidenceV2('xml')}
                                    disabled={evidenceV2Download !== null}
                                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2.5 text-xs font-normal text-white hover:opacity-90 disabled:opacity-60"
                                  >
                                    {evidenceV2Download === 'xml' ? (
                                      <RefreshCw size={14} className="animate-spin" />
                                    ) : (
                                      <Download size={14} />
                                    )}{' '}
                                    Descargar XML
                                  </button>
                                </>
                              ) : (
                                <div className="flex flex-col items-center gap-3 py-4 text-center">
                                  {evidenceV2Loading ? (
                                    <RefreshCw
                                      size={24}
                                      className="animate-spin text-muted-foreground"
                                    />
                                  ) : (
                                    <Clock size={24} className="text-muted-foreground" />
                                  )}
                                  <div>
                                    <p className="text-sm font-semibold text-foreground">
                                      {evidenceV2Loading
                                        ? 'Consultando la evidencia'
                                        : evidenceV2?.state === 'waiting_certifications'
                                          ? 'Esperando certificaciones'
                                          : evidenceV2?.state === 'generating'
                                            ? 'Generando evidencia'
                                            : 'Evidencia en preparación'}
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                      {evidenceV2Error ||
                                        evidenceV2?.errorCode ||
                                        'Se genera automáticamente al completar el documento.'}
                                    </p>
                                  </div>
                                </div>
                              )}
                              {evidenceV2Error && evidenceV2 && (
                                <p className="text-xs text-red-600" role="alert">
                                  {evidenceV2Error}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="rounded-xl border border-border bg-white shadow-sm">
                            <div className="flex items-center gap-2 rounded-t-xl border-b border-border/60 bg-muted/30 px-4 py-3">
                              <h3 className="min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-foreground">
                                Evidencia Blockchain
                              </h3>
                              <span
                                className={`ml-auto shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${blockchainEvidenceReady ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : blockchainEvidenceFailed ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}
                              >
                                {blockchainEvidenceStatusLabel}
                              </span>
                            </div>
                            <div className="space-y-3 p-4">
                              {blockchainEvidence ? (
                                <>
                                  <div className="flex items-start gap-2">
                                    {blockchainEvidence.status === 'VERIFIED' ? (
                                      <CheckCircle2
                                        size={18}
                                        className="mt-0.5 shrink-0 text-emerald-600"
                                      />
                                    ) : [
                                        'SUBMISSION_FAILED',
                                        'UPGRADE_FAILED',
                                        'VERIFICATION_FAILED',
                                        'INVALID_PROOF',
                                        'STORAGE_ERROR',
                                      ].includes(blockchainEvidence.status) ? (
                                      <AlertTriangle
                                        size={18}
                                        className="mt-0.5 shrink-0 text-red-600"
                                      />
                                    ) : (
                                      <Clock size={18} className="mt-0.5 shrink-0 text-amber-600" />
                                    )}
                                    <div>
                                      <p className="text-sm font-semibold text-foreground">
                                        {blockchainEvidence.status === 'VERIFIED'
                                          ? 'Anclaje Bitcoin verificado'
                                          : [
                                                'SUBMISSION_FAILED',
                                                'UPGRADE_FAILED',
                                                'VERIFICATION_FAILED',
                                                'INVALID_PROOF',
                                                'STORAGE_ERROR',
                                              ].includes(blockchainEvidence.status)
                                            ? 'No fue posible completar el anclaje'
                                            : 'Esperando anclaje Bitcoin'}
                                      </p>
                                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                        La prueba OpenTimestamps se procesa sin publicar el
                                        documento ni datos personales en blockchain.
                                      </p>
                                    </div>
                                  </div>
                                  <div className="overflow-hidden rounded-lg border border-border bg-muted/20">
                                    {[
                                      [
                                        'Protocolo',
                                        blockchainEvidence.protocol || 'OpenTimestamps',
                                      ],
                                      [
                                        'Red de registro',
                                        blockchainEvidence.blockchain || 'Bitcoin',
                                      ],
                                      ['Estado', blockchainEvidenceStatusLabel],
                                      [
                                        'Verificación criptográfica',
                                        blockchainEvidenceReady
                                          ? 'Verificada'
                                          : blockchainEvidenceFailed
                                            ? 'No completada'
                                            : 'Pendiente',
                                      ],
                                      ...(blockchainEvidence.submitted_at
                                        ? [
                                            [
                                              'Enviada a OpenTimestamps',
                                              formatEvidenceTimestamp(
                                                blockchainEvidence.submitted_at
                                              ),
                                            ],
                                          ]
                                        : []),
                                      ...(blockchainEvidenceReady
                                        ? [
                                            [
                                              'Bloque de Bitcoin',
                                              blockchainEvidence.bitcoin_block_height
                                                ? `Altura ${blockchainEvidence.bitcoin_block_height}`
                                                : 'Verificado',
                                            ],
                                            [
                                              'Fecha de verificación',
                                              blockchainEvidence.verified_at
                                                ? formatEvidenceTimestamp(
                                                    blockchainEvidence.verified_at
                                                  )
                                                : 'Verificada',
                                            ],
                                          ]
                                        : []),
                                    ].map(([label, value], index) => (
                                      <div
                                        key={String(label)}
                                        className={`flex items-center justify-between gap-3 px-3 py-2.5 ${index ? 'border-t border-border/60' : ''}`}
                                      >
                                        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                          {label}
                                        </span>
                                        <span className="max-w-[190px] text-right text-xs text-foreground">
                                          {value}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                  <div className="space-y-2">
                                    {blockchainEvidenceReady && blockchainEvidence.public_token ? (
                                      <a
                                        href={`/verify/blockchain/${blockchainEvidence.public_token}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                                      >
                                        <Shield size={15} />
                                        Verificar evidencia blockchain
                                      </a>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled
                                        title="La verificación estará disponible cuando termine el anclaje Bitcoin."
                                        className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white opacity-60"
                                      >
                                        <Shield size={15} />
                                        Verificar evidencia blockchain
                                      </button>
                                    )}
                                    {blockchainEvidenceReady && blockchainEvidence.proof_sha256 ? (
                                      <a
                                        href={`/api/verify/blockchain/${blockchainEvidence.public_token}/artifacts/proof`}
                                        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-border px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted/50"
                                      >
                                        <Download size={15} />
                                        Descargar prueba OpenTimestamps (.ots)
                                      </a>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled
                                        title="La prueba descargable estará disponible al concluir la verificación."
                                        className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border-2 border-border px-4 py-3 text-sm font-semibold text-muted-foreground opacity-60"
                                      >
                                        <Download size={15} />
                                        Descargar prueba OpenTimestamps (.ots)
                                      </button>
                                    )}
                                    {blockchainEvidenceReady && blockchainEvidence.public_token ? (
                                      <a
                                        href={`/api/verify/blockchain/${blockchainEvidence.public_token}/artifacts/certificate`}
                                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted/50"
                                      >
                                        <Download size={15} />
                                        Descargar constancia
                                      </a>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled
                                        title="La constancia estará disponible cuando la evidencia esté verificada."
                                        className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-muted-foreground opacity-60"
                                      >
                                        <Download size={15} />
                                        Descargar constancia
                                      </button>
                                    )}
                                    {blockchainEvidenceReady ? (
                                      <a
                                        href={`/api/documents/${docId}/blockchain-evidence/package`}
                                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted/50"
                                      >
                                        <Download size={15} />
                                        Descargar paquete de evidencia
                                      </a>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled
                                        title="El paquete estará disponible cuando la evidencia esté verificada."
                                        className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-muted-foreground opacity-60"
                                      >
                                        <Download size={15} />
                                        Descargar paquete de evidencia
                                      </button>
                                    )}
                                    {[
                                      'SUBMISSION_FAILED',
                                      'UPGRADE_FAILED',
                                      'VERIFICATION_FAILED',
                                      'STORAGE_ERROR',
                                    ].includes(blockchainEvidence.status) && (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          const response = await fetch(
                                            `/api/documents/${docId}/blockchain-evidence`,
                                            { method: 'POST', headers: await apiAuthHeaders() }
                                          );
                                          if (response.ok)
                                            setBlockchainEvidence((await response.json()).evidence);
                                        }}
                                        className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted/50"
                                      >
                                        <RefreshCw size={14} />
                                        Reintentar
                                      </button>
                                    )}
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="flex items-start gap-2">
                                    {blockchainEvidenceLoading ? (
                                      <RefreshCw
                                        size={18}
                                        className="mt-0.5 shrink-0 animate-spin text-amber-600"
                                      />
                                    ) : blockchainEvidenceError ? (
                                      <AlertTriangle
                                        size={18}
                                        className="mt-0.5 shrink-0 text-red-600"
                                      />
                                    ) : (
                                      <Shield
                                        size={18}
                                        className="mt-0.5 shrink-0 text-muted-foreground"
                                      />
                                    )}
                                    <div>
                                      <p className="text-sm font-semibold text-foreground">
                                        {blockchainEvidenceLoading
                                          ? 'Consultando evidencia blockchain'
                                          : blockchainEvidenceError
                                            ? 'No fue posible consultar la evidencia'
                                            : document?.estado !== 'completado'
                                              ? 'Disponible al completar el documento'
                                              : document.blockchain_evidence_enabled
                                                ? 'Evidencia solicitada, aún no disponible'
                                                : 'Evidencia no solicitada para este documento'}
                                      </p>
                                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                        {blockchainEvidenceError ||
                                          (document?.estado !== 'completado'
                                            ? 'La prueba OpenTimestamps sólo puede crearse sobre el PDF final completado.'
                                            : document.blockchain_evidence_enabled
                                              ? 'Docubox mostrará aquí la prueba y sus descargas cuando termine el procesamiento.'
                                              : 'Este documento se completó sin solicitar una prueba OpenTimestamps. No se ha publicado el documento ni información personal en blockchain.')}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="overflow-hidden rounded-lg border border-border bg-muted/20">
                                    {[
                                      ['Protocolo', 'OpenTimestamps'],
                                      ['Red de registro', 'Bitcoin'],
                                      ['Estado', blockchainEvidenceStatusLabel],
                                      [
                                        'PDF final',
                                        document?.estado === 'completado'
                                          ? 'Preparado para evidencia'
                                          : 'Pendiente de completar',
                                      ],
                                      ['Verificación criptográfica', 'Pendiente'],
                                    ].map(([label, value], index) => (
                                      <div
                                        key={String(label)}
                                        className={`flex items-center justify-between gap-3 px-3 py-2.5 ${index ? 'border-t border-border/60' : ''}`}
                                      >
                                        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                          {label}
                                        </span>
                                        <span className="max-w-[190px] text-right text-xs text-foreground">
                                          {value}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                  <div className="space-y-2">
                                    <button
                                      type="button"
                                      disabled
                                      title="Esta opción se habilitará cuando la evidencia esté verificada."
                                      className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white opacity-60"
                                    >
                                      <Shield size={15} />
                                      Verificar evidencia blockchain
                                    </button>
                                    <button
                                      type="button"
                                      disabled
                                      title="Esta opción se habilitará cuando la evidencia esté verificada."
                                      className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border-2 border-border px-4 py-3 text-sm font-semibold text-muted-foreground opacity-60"
                                    >
                                      <Download size={15} />
                                      Descargar prueba OpenTimestamps (.ots)
                                    </button>
                                    <button
                                      type="button"
                                      disabled
                                      title="Esta opción se habilitará cuando la evidencia esté verificada."
                                      className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-muted-foreground opacity-60"
                                    >
                                      <Download size={15} />
                                      Descargar constancia
                                    </button>
                                    <button
                                      type="button"
                                      disabled
                                      title="Esta opción se habilitará cuando la evidencia esté verificada."
                                      className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-muted-foreground opacity-60"
                                    >
                                      <Download size={15} />
                                      Descargar paquete de evidencia
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Evidence XML and its downloadable container are separate. */}
                        </>
                      )}
                      {/* ── Constancia de Integridad y Evidencia Digital ── */}
                      {activeTab === 'auditoria' && (
                        <div className="overflow-hidden rounded-xl border border-border bg-white shadow-sm">
                          <div className="px-4 py-3 border-b border-border/60 flex items-center gap-2 bg-muted/30 rounded-t-xl">
                            <h3 className="min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-foreground">
                              Integridad y Evidencia Digital
                            </h3>
                            <span
                              className={`ml-auto shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                auditArtifactsReady
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : padesBtVerified
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : cryptographicCertification?.executionStatus === 'failed'
                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                      : cryptographicCertification?.integrityStatus === 'valid'
                                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                                        : 'bg-muted text-muted-foreground border-border'
                              }`}
                            >
                              {auditArtifactsReady
                                ? 'Verificación integral'
                                : padesBtVerified
                                  ? 'Verificaciones pendientes'
                                  : cryptographicCertification?.padesProfile === 'PAdES-B-B' &&
                                      cryptographicCertification.verificationStatus === 'valid'
                                    ? 'Estampa pendiente'
                                    : cryptographicCertification?.executionStatus === 'failed'
                                      ? 'Requiere atención'
                                      : cryptographicCertification?.integrityStatus === 'valid'
                                        ? 'Integridad registrada'
                                        : cryptographicCertification
                                          ? 'Procesando'
                                          : !certificationProviderChecked
                                            ? 'Comprobando'
                                            : 'Disponible'}
                            </span>
                          </div>
                          <div className="p-4 space-y-3">
                            <div>
                              <p className="text-sm font-semibold text-foreground">
                                Constancia Técnica de Integridad y Evidencia Digital
                              </p>
                              <p className="text-xs mt-1 text-muted-foreground leading-relaxed">
                                Versión documental exacta, hash SHA-256 y cadena de evidencia con
                                estados verificables por capacidad.
                              </p>
                            </div>

                            {cryptographicCertification?.status === 'COMPLETED' ? (
                              <>
                                {cryptographicCertification.verificationStatus !== 'valid' && (
                                  <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2.5 text-xs text-blue-800">
                                    <span className="font-semibold">
                                      Evidencia de integridad sin certificación PAdES.
                                    </span>{' '}
                                    Esta versión fue registrada con el perfil criptográfico{' '}
                                    {cryptographicCertification.cryptoEnvironment ||
                                      'no identificado'}
                                    ; no contiene todavía firma PAdES, certificado X.509, RFC 3161
                                    ni NOM-151 verificadas.
                                  </div>
                                )}
                                <div className="overflow-hidden rounded-lg border border-border bg-white">
                                  {auditEvidenceStatuses.map(([label, status], index) => (
                                    <div
                                      key={label}
                                      className={`flex items-center justify-between gap-3 px-3 py-2.5 ${index ? 'border-t border-border/60' : ''}`}
                                    >
                                      <span className="text-xs font-medium text-foreground">
                                        {label}
                                      </span>
                                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                                        <span
                                          className={`size-2 rounded-full ${cryptoStatusClasses(status)}`}
                                        />
                                        {cryptoEvidenceStatusLabel(label, status)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                                <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                      Versión exacta
                                    </span>
                                    <span className="text-xs font-semibold text-foreground">
                                      v{cryptographicCertification.documentVersionNumber}
                                    </span>
                                  </div>
                                  {cryptographicCertification.sourceDocumentHash && (
                                    <div>
                                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                        SHA-256 de origen
                                      </span>
                                      <p
                                        className="mt-1 truncate font-mono text-[10px] text-foreground"
                                        title={cryptographicCertification.sourceDocumentHash}
                                      >
                                        {cryptographicCertification.sourceDocumentHash}
                                      </p>
                                    </div>
                                  )}
                                </div>
                                {!auditArtifactsReady && (
                                  <p className="text-xs leading-relaxed text-amber-800" role="status">
                                    Las descargas estarán disponibles cuando todas las verificaciones,
                                    incluida NOM-151, estén completas.
                                  </p>
                                )}
                                {cryptographicCertification.verificationStatus === 'valid' && (
                                  <>
                                    <button
                                      onClick={() => downloadCertificationArtifact('certificate')}
                                      disabled={certificationDownload !== null || !auditArtifactsReady}
                                      className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-primary text-white hover:opacity-90 transition-opacity disabled:opacity-60"
                                    >
                                      {certificationDownload === 'certificate' ? (
                                        <RefreshCw size={15} className="animate-spin" />
                                      ) : (
                                        <Download size={15} />
                                      )}
                                      {certificationDownload === 'certificate'
                                        ? 'Descargando…'
                                        : 'Descargar constancia PDF'}
                                    </button>
                                    <div className="grid grid-cols-2 gap-2">
                                      <button
                                        onClick={() => downloadCertificationArtifact('package')}
                                        disabled={certificationDownload !== null || !auditArtifactsReady}
                                        className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg border border-border text-foreground hover:bg-muted/50 disabled:opacity-60"
                                      >
                                        {certificationDownload === 'package' ? (
                                          <RefreshCw size={14} className="animate-spin" />
                                        ) : (
                                          <Download size={14} />
                                        )}
                                        Paquete técnico
                                      </button>
                                      <button
                                        onClick={() =>
                                          downloadCertificationArtifact('certified-pdf')
                                        }
                                        disabled={certificationDownload !== null || !auditArtifactsReady}
                                        className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg border border-border text-foreground hover:bg-muted/50 disabled:opacity-60"
                                      >
                                        {certificationDownload === 'certified-pdf' ? (
                                          <RefreshCw size={14} className="animate-spin" />
                                        ) : (
                                          <Download size={14} />
                                        )}
                                        PDF certificado
                                      </button>
                                    </div>
                                    <div className="border-t border-border/60 pt-3">
                                      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                        Artefactos tecnicos protegidos
                                      </p>
                                      <div className="grid grid-cols-2 gap-2">
                                        {[
                                          ['verification-report', 'Reporte de verificacion'],
                                          ['signing-certificate', 'Certificado X.509'],
                                          ['certificate-chain', 'Cadena X.509'],
                                          ['evidence-manifest', 'Manifiesto de evidencia'],
                                          ...(cryptographicCertification.timestampStatus === 'valid'
                                            ? [['timestamp-token', 'Estampa RFC 3161']]
                                            : []),
                                        ].map(([artifact, label]) => (
                                          <button
                                            key={artifact}
                                            onClick={() =>
                                              downloadCertificationArtifact(
                                                artifact as
                                                  | 'verification-report'
                                                  | 'timestamp-token'
                                                  | 'signing-certificate'
                                                  | 'certificate-chain'
                                                  | 'evidence-manifest'
                                              )
                                            }
                                            disabled={certificationDownload !== null || !auditArtifactsReady}
                                            className="flex min-w-0 items-center justify-center gap-2 rounded-lg border border-border px-3 py-2.5 text-xs font-semibold text-foreground hover:bg-muted/50 disabled:opacity-60"
                                          >
                                            {certificationDownload === artifact ? (
                                              <RefreshCw
                                                size={14}
                                                className="shrink-0 animate-spin"
                                              />
                                            ) : (
                                              <Download size={14} className="shrink-0" />
                                            )}
                                            <span className="truncate">{label}</span>
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  </>
                                )}
                              </>
                            ) : !certificationProviderChecked ? (
                              <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-muted/30 px-4 py-3 text-xs font-semibold text-muted-foreground">
                                <RefreshCw size={14} className="animate-spin" />
                                Comprobando infraestructura criptográfica
                              </div>
                            ) : (
                              <div className="space-y-3">
                                {!certificationE2eEnabled && (
                                  <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-3 text-xs leading-relaxed text-blue-900">
                                    La ejecucion integral esta deshabilitada para este entorno. La
                                    tarjeta seguira mostrando evidencia ya existente sin iniciar
                                    nuevas certificaciones.
                                  </div>
                                )}
                                {!certificationProviderReady && (
                                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-3 text-amber-900">
                                    <p className="text-xs font-semibold">
                                      Capacidades criptográficas aún no configuradas
                                    </p>
                                    <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed">
                                      {Array.from(new Set(certificationProviderMissing)).map(
                                        (provider, index) => (
                                          <li
                                            key={`cryptographic-provider-${provider}-${index}`}
                                            className="flex items-start gap-2"
                                          >
                                            <span className="mt-1 size-1.5 shrink-0 rounded-full bg-amber-500" />
                                            <span>
                                              {CRYPTOGRAPHIC_PROVIDER_LABELS[provider] || provider}
                                            </span>
                                          </li>
                                        )
                                      )}
                                    </ul>
                                    <p className="mt-2 text-[10px] leading-relaxed text-amber-800">
                                      Puedes registrar la versión exacta, su hash y la cadena de
                                      evidencia sin declarar esas capacidades como válidas.
                                    </p>
                                  </div>
                                )}
                                <button
                                  onClick={generateCryptographicCertification}
                                  disabled={
                                    certificationLoading ||
                                    document?.estado !== 'completado' ||
                                    !certificationE2eEnabled
                                  }
                                  className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-primary text-white hover:opacity-90 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                  {certificationLoading ? (
                                    <RefreshCw size={15} className="animate-spin" />
                                  ) : (
                                    <Shield size={15} />
                                  )}
                                  {certificationLoading
                                    ? 'Registrando integridad…'
                                    : !certificationE2eEnabled
                                      ? 'Ejecucion integral deshabilitada'
                                      : cryptographicCertification?.status === 'FAILED'
                                        ? 'Reintentar registro'
                                        : certificationProviderReady
                                          ? 'Generar certificación'
                                          : 'Registrar integridad y evidencia'}
                                </button>
                              </div>
                            )}

                            {(certificationError || cryptographicCertification?.errorMessage) && (
                              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
                                {certificationError || cryptographicCertification?.errorMessage}
                              </div>
                            )}
                            <p className="text-[10px] leading-relaxed text-muted-foreground">
                              Cada capacidad sólo se marca como operativa cuando existe evidencia
                              técnica verificable de su ejecución.
                            </p>
                            {padesVerified && cryptographicCertification && (
                              <details className="group border-t border-border/60 pt-3">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium text-primary">
                                  Detalles técnicos del documento firmado
                                  <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
                                </summary>
                                <div className="mt-2 rounded-md border border-border/60">
                                  <PadesTechnicalDetails certification={cryptographicCertification} />
                                </div>
                              </details>
                            )}
                          </div>
                        </div>
                      )}

                      {activeTab === 'auditoria' && (
                        <div className="rounded-xl border border-border bg-white shadow-sm">
                          <div className="px-4 py-3 border-b border-border/60 flex items-center gap-2 bg-muted/30 rounded-t-xl">
                            <h3 className="min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-foreground">
                              Paquete de Evidencia
                            </h3>
                            {evidenceV2?.packageAvailable && finalDeliverableAvailable ? (
                              <span className="ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700 border border-green-200">
                                Disponible
                              </span>
                            ) : evidenceV2?.state === 'error' || evidenceV2Error ? (
                              <span className="ml-auto rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                                Requiere atención
                              </span>
                            ) : evidenceV2?.state === 'retry_scheduled' ? (
                              <span className="ml-auto rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                                Reintento programado
                              </span>
                            ) : evidenceV2Loading || evidenceV2?.state === 'generating' ? (
                              <span className="ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                                Preparando…
                              </span>
                            ) : (
                              <span className="ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                                Pendiente
                              </span>
                            )}
                          </div>
                          <div className="p-4">
                            {evidenceV2?.packageAvailable && finalDeliverableAvailable ? (
                              <div className="space-y-3">
                                <div>
                                  <p className="text-sm font-semibold text-foreground">
                                    Contenedor descargable de evidencia
                                  </p>
                                  <p className="text-xs mt-1 text-muted-foreground">
                                    Reúne el PDF firmado, XML, constancias y artefactos aplicables.
                                  </p>
                                </div>
                                <div className="rounded-lg p-3 bg-muted/30 border border-border space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                      Formato
                                    </span>
                                    <span className="text-xs font-mono text-foreground truncate max-w-[140px]">
                                      ZIP
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                      Paquete base
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                      {evidenceV2.technical?.packageId?.slice(0, 16) ||
                                        'Disponible'}
                                    </span>
                                  </div>
                                </div>
                                <button
                                  onClick={() => void downloadEvidenceV2('package')}
                                  disabled={evidenceV2Download !== null}
                                  className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-normal rounded-xl bg-primary text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                  {evidenceV2Download === 'package' ? (
                                    <RefreshCw size={15} className="animate-spin" />
                                  ) : (
                                    <Download size={15} />
                                  )}
                                  {evidenceV2Download === 'package'
                                    ? 'Descargando…'
                                    : 'Descargar paquete'}
                                </button>
                                {evidenceV2Error && (
                                  <p className="text-xs text-red-600" role="alert">
                                    {evidenceV2Error}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="flex flex-col items-center gap-3 py-4">
                                {evidenceV2Error || evidenceV2?.state === 'error' ? (
                                  <AlertTriangle size={24} className="text-red-600" />
                                ) : evidenceV2?.state === 'retry_scheduled' ? (
                                  <Clock size={24} className="text-amber-600" />
                                ) : evidenceV2Loading || evidenceV2?.state === 'generating' || evidenceResumeLoading ? (
                                  <RefreshCw
                                    size={24}
                                    className="animate-spin text-muted-foreground"
                                  />
                                ) : (
                                  <Clock size={24} className="text-muted-foreground" />
                                )}
                                <p className="text-sm text-center text-muted-foreground">
                                  {evidenceV2Error || evidenceV2?.state === 'error'
                                    ? 'No fue posible cerrar el paquete de evidencia.'
                                    : evidenceV2?.state === 'retry_scheduled'
                                      ? 'La preparación se reintentará automáticamente.'
                                      : evidenceV2Loading || evidenceV2?.state === 'generating' || evidenceResumeLoading
                                        ? 'Preparando paquete de evidencia…'
                                        : 'Paquete de evidencia pendiente.'}
                                  <br />
                                  <span className="text-xs">
                                    {evidenceV2Error ||
                                      evidenceV2?.errorCode ||
                                      'Estará disponible automáticamente junto con el XML.'}
                                  </span>
                                </p>
                                {evidenceV2?.state === 'retry_scheduled' &&
                                  evidenceV2.finalization?.nextAttemptAt &&
                                  Number.isFinite(Date.parse(evidenceV2.finalization.nextAttemptAt)) && (
                                    <p className="text-center text-xs text-muted-foreground">
                                      Próximo intento: {new Date(evidenceV2.finalization.nextAttemptAt).toLocaleString('es-MX')}
                                    </p>
                                  )}
                                {evidenceResumeError && (
                                  <p className="text-center text-xs text-red-700" role="alert">
                                    {evidenceResumeError}
                                  </p>
                                )}
                                {evidenceResumeError &&
                                  user?.id === document.owner_id &&
                                  !document.additional_access_level &&
                                  evidenceResumeDelay(evidenceV2?.finalization) !== null && (
                                    <button
                                      type="button"
                                      onClick={() => void resumeEvidenceFinalization()}
                                      disabled={evidenceResumeLoading}
                                      className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/50 disabled:opacity-60"
                                    >
                                      Reintentar ahora
                                    </button>
                                  )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                      {/* ── Descargas del documento ── */}
                      {activeTab === 'descargas' && (
                        <>
                          {downloadFeedback}
                          {/* ── 1. Documento derivado del proceso de firma ── */}
                          {completedDocument && (
                          <div className="rounded-xl border border-border bg-white shadow-sm">
                            <div className="px-4 py-3 border-b border-border/60 flex items-center gap-2 bg-muted/30 rounded-t-xl">
                              <span className="text-xs font-semibold uppercase tracking-wide text-foreground">
                                {document.source_form_response_id ? 'PDF final del formulario' : 'Documento firmado'}
                              </span>
                              <span
                                className={`ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                  signedPdfReadyForDownload
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : signedPdfError || nom151DisplayError || padesUiStatus === 'PAdES ERROR'
                                      ? 'bg-red-50 text-red-700 border-red-200'
                                      : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                {signedPdfReadyForDownload
                                  ? 'Listo para descarga'
                                  : signedPdfError || nom151DisplayError || padesUiStatus === 'PAdES ERROR'
                                    ? 'Requiere atención'
                                    : 'Pendiente'}
                              </span>
                            </div>
                            <div className="p-4">
                              <div className="mb-4">
                                <p className="text-sm font-semibold text-foreground truncate">
                                  {document?.nombre || 'Documento'}{signedPdfReadyForDownload ? ' — Firmado' : ''}
                                </p>
                                <p className="text-xs mt-1 text-muted-foreground leading-relaxed">
                                  {nom151DisplayError
                                    ? nom151DisplayError
                                    : !document?.sealed_pdf_path
                                    ? signedPdfError
                                      ? 'La firma quedó registrada, pero aún no existe un PDF final verificable.'
                                      : 'La firma quedó registrada. Estamos preparando la estampa y la certificación del PDF final.'
                                    : signedPdfReadyForDownload
                                      ? 'Tu documento firmado está listo para descargar.'
                                      : 'El documento ya está firmado. Podrás descargarlo cuando termine la validación.'}
                                </p>
                              </div>
                              {(signedPdfError || (document.source_form_response_id && padesUiStatus === 'PAdES ERROR')) && (
                                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-800">
                                  No se pudo cerrar el PDF final. {signedPdfError || 'La certificación necesita otro intento.'}
                                  <button
                                    type="button"
                                    onClick={() => void ensureFinalSignedPdf()}
                                    className="mt-2 block font-semibold underline"
                                  >
                                    Reintentar cierre del PDF
                                  </button>
                                </div>
                              )}
                              {padesVerified && cryptographicCertification && (
                                <details className="group mb-4 rounded-lg border border-border bg-muted/20">
                                  <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-medium text-foreground [&::-webkit-details-marker]:hidden">
                                    Ver detalles técnicos
                                    <ChevronDown size={14} className="transition-transform group-open:rotate-180" />
                                  </summary>
                                  <div className="border-t border-border/60">
                                    <PadesTechnicalDetails certification={cryptographicCertification} />
                                  </div>
                                </details>
                              )}
                              <button
                                onClick={downloadSignedPdf}
                                disabled={
                                  downloadingSignedPdf ||
                                  !signedPdfReadyForDownload
                                }
                                title={
                                  !document?.sealed_pdf_path
                                    ? 'La descarga estará disponible al finalizar el sellado del documento.'
                                    : !padesVerified
                                      ? 'La descarga certificada requiere una firma PAdES verificada.'
                                      : !finalDeliverableAvailable
                                        ? 'Pendiente de constancia NOM-151 emitida y verificada.'
                                      : undefined
                                }
                                className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-primary text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                {downloadingSignedPdf ? (
                                  <RefreshCw size={15} className="animate-spin" />
                                ) : (
                                  <Download size={15} />
                                )}
                                {downloadingSignedPdf
                                  ? 'Descargando…'
                                  : !document?.sealed_pdf_path
                                    ? signedPdfError ? 'PDF final requiere atención' : 'PDF final en preparación'
                                    : !padesVerified
                                      ? padesUiStatus === 'PAdES ERROR'
                                        ? 'Error de verificación PAdES'
                                        : 'Pendiente de verificación PAdES'
                                      : !finalDeliverableAvailable
                                        ? nom151DisplayError ? 'NOM-151 requiere atención' : 'Pendiente de NOM-151'
                                      : 'Descargar PDF firmado'}
                              </button>
                            </div>
                          </div>

                          )}
                          {/* ── 2. Documento Original ── */}
                          <div className="rounded-xl border border-border bg-white shadow-sm">
                            <div className="px-4 py-3 border-b border-border/60 flex items-center gap-2 bg-muted/30 rounded-t-xl">
                              <span className="text-xs font-semibold uppercase tracking-wide text-foreground">
                                Documento Original
                              </span>
                              <span className="ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                                PDF
                              </span>
                            </div>
                            <div className="p-4">
                              <div className="mb-4">
                                <p className="text-sm font-semibold text-foreground truncate">
                                  {document?.nombre || 'Documento'}
                                </p>
                                <p className="text-xs mt-1 text-muted-foreground">
                                  {formFinalPdfPending
                                    ? 'Este archivo original no incluye la estampa final.'
                                    : 'Archivo PDF original del documento'}
                                </p>
                              </div>
                              <button
                                onClick={downloadOriginalDocument}
                                disabled={downloadingOriginal || Boolean(document.source_form_response_id && !signedPdfReadyForDownload)}
                                className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl border-2 border-border text-foreground hover:bg-muted/50 active:bg-muted transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                {downloadingOriginal ? (
                                  <RefreshCw size={15} className="animate-spin" />
                                ) : (
                                  <Download size={15} />
                                )}
                                {downloadingOriginal
                                  ? 'Descargando…'
                                  : document.source_form_response_id && !signedPdfReadyForDownload
                                    ? 'Disponible al finalizar la certificación'
                                    : 'Descargar PDF original'}
                              </button>
                            </div>
                          </div>

                          {completedDocument && (
                          <>
                          {/* ── 3. Constancia General de Firma ── */}
                          <div className="rounded-xl border border-border bg-white shadow-sm">
                            <div className="px-4 py-3 border-b border-border/60 flex items-center gap-2 bg-muted/30 rounded-t-xl">
                              <span className="text-xs font-semibold uppercase tracking-wide text-foreground">
                                Constancia General de Firma
                              </span>
                              <span className="ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                                {finalDeliverableAvailable ? 'PDF' : 'Pendiente'}
                              </span>
                            </div>
                            <div className="p-4">
                              <div className="mb-4">
                                <p className="text-sm font-semibold text-foreground">
                                  Constancia General de Firma Electrónica
                                </p>
                                <p className="text-xs mt-1 text-muted-foreground leading-relaxed">
                                  {finalDeliverableAvailable
                                    ? 'Documento compartido entre todas las partes del proceso de firma'
                                    : 'Disponible cuando concluyan la certificación y la verificación NOM-151.'}
                                </p>
                              </div>
                              <button
                                onClick={downloadConstanciaGeneralPdf}
                                disabled={downloadingConstanciaGeneral || !finalDeliverableAvailable}
                                className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-primary text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                {downloadingConstanciaGeneral ? (
                                  <RefreshCw size={15} className="animate-spin" />
                                ) : (
                                  <Download size={15} />
                                )}
                                {downloadingConstanciaGeneral ? 'Generando…' : finalDeliverableAvailable ? 'Descargar PDF' : 'Pendiente de NOM-151'}
                              </button>
                            </div>
                          </div>

                          {/* ── 4. Constancia NOM-151 ── */}
                          <div className="rounded-xl border border-border bg-white shadow-sm">
                            <div className="px-4 py-3 border-b border-border/60 flex items-center gap-2 bg-muted/30 rounded-t-xl">
                              <span className="text-xs font-semibold uppercase tracking-wide text-foreground">
                                Constancia NOM-151
                              </span>
                              <span
                                className={`ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                  nom151Presentation.verificationStatus === 'verified'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : nom151Presentation.verificationStatus === 'failed'
                                      ? 'bg-red-50 text-red-700 border-red-200'
                                      : 'bg-muted text-muted-foreground border-border'
                                }`}
                              >
                                {nom151Presentation.statusLabel}
                              </span>
                            </div>
                            <div className="p-4">
                              {nom151Data ? (
                                <div className="space-y-3">
                                  <div className="flex items-center gap-2">
                                    <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                                    <p className="text-sm font-semibold text-foreground">
                                      {nom151Data.production_trusted
                                        ? 'Constancia NOM-151 verificada'
                                        : 'Integridad de constancia verificada'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg p-3 bg-muted/30 border border-border space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                        Ámbito de emisión
                                      </span>
                                      <span className="text-right text-xs text-foreground">
                                        {nom151Data.production_trusted
                                          ? 'Producción confirmada'
                                          : nom151Data.environment === 'development' ||
                                              nom151Data.environment === 'sandbox'
                                            ? 'Entorno de pruebas'
                                            : 'Producción no confirmada'}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                        PSC
                                      </span>
                                      <span className="max-w-[190px] text-right text-xs text-foreground">
                                        {nom151Data.psc_name ||
                                          'Proveedor de Servicios de Certificación'}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                        Folio / identificador
                                      </span>
                                      <span className="text-xs font-mono text-foreground truncate max-w-[140px]">
                                        {nom151Data.nubarium_codigo_validacion}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                        Fecha emisión
                                      </span>
                                      <span className="text-right text-xs text-foreground">
                                        {formatEvidenceTimestamp(
                                          nom151Data.issued_at || nom151Data.created_at
                                        )}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                        Estado de integridad
                                      </span>
                                      <span className="text-right text-xs font-medium text-emerald-700">
                                        {nom151Presentation.integrityLabel}
                                      </span>
                                    </div>
                                  </div>
                                  <button
                                    onClick={downloadNom151Pdf}
                                    disabled={downloadingNom151Pdf}
                                    className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl bg-primary text-white hover:opacity-90 active:opacity-80 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed"
                                  >
                                    {downloadingNom151Pdf ? (
                                      <RefreshCw size={15} className="animate-spin" />
                                    ) : (
                                      <Download size={15} />
                                    )}
                                    {downloadingNom151Pdf
                                      ? 'Generando…'
                                      : 'Descargar Constancia PDF'}
                                  </button>
                                  <button
                                    onClick={downloadAnsFile}
                                    disabled={downloadingAns}
                                    className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl border-2 border-border text-foreground hover:bg-muted/50 active:bg-muted transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                                  >
                                    {downloadingAns ? (
                                      <RefreshCw size={15} className="animate-spin" />
                                    ) : (
                                      <Download size={15} />
                                    )}
                                    {downloadingAns ? 'Descargando…' : 'Descargar .asn1'}
                                  </button>
                                  <a
                                    href="https://validatuconstancia.pscworld.com/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-xl border border-border text-foreground hover:bg-muted/50 transition-colors"
                                  >
                                    <Shield size={15} />
                                    Verificar validez en PSC
                                  </a>
                                </div>
                              ) : (
                                <div className="flex flex-col items-center gap-3 py-4">
                                  {nom151Generating || nom151Polling ? (
                                    <RefreshCw
                                      size={24}
                                      className="animate-spin text-muted-foreground"
                                    />
                                  ) : nom151DisplayError ? (
                                    <AlertTriangle size={24} className="text-amber-500" />
                                  ) : (
                                    <Clock size={24} className="text-muted-foreground" />
                                  )}
                                  <p className="text-sm text-center text-muted-foreground">
                                    {nom151Generating || nom151Polling
                                      ? 'Generando constancia NOM-151…'
                                      : nom151DisplayError
                                        ? 'No fue posible emitir la constancia NOM-151.'
                                      : nom151Blocked
                                          ? 'Pendiente del cierre criptográfico PAdES-B-T.'
                                          : 'Constancia NOM-151 pendiente de generación.'}
                                    <br />
                                    <span className="text-xs">
                                      {nom151DisplayError ||
                                        (nom151Blocked
                                          ? signedPdfError
                                            ? 'Primero debe resolverse el error de certificación del PDF mostrado arriba.'
                                            : 'Docubox la solicitará al PSC cuando el PDF final sea verificable.'
                                          : 'Docubox la generará con el proveedor de conservación.')}
                                    </span>
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>

                          </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                /* Other Panels (fields / vencimientos / editar) */
                <>
                  {!embedded && <div className="viewer-panel-header justify-between">
                    <span className="viewer-panel-title">
                      {activeTab === 'fields' && 'Notas y Comentarios'}
                      {activeTab === 'vencimientos' && 'Vencimientos'}
                      {activeTab === 'editar' && 'Editar Documento'}
                    </span>
                  </div>}
                  <div className="flex-1 overflow-y-auto">
                    {activeTab === 'editar' ? (
                      <div className="flex flex-col gap-4 p-4">
                        {editNotice && <BottomNotice message={editNotice} tone="success" onClose={() => setEditNotice('')} />}
                        {/* Archivo Cargado preview card */}
                        <div className="rounded-xl border border-border bg-white overflow-hidden">
                          <div className="px-4 py-3 border-b border-border/60">
                            <span className="text-sm font-semibold text-foreground">
                              Archivo Cargado
                            </span>
                          </div>
                          <div className="p-4">
                            <div className="flex items-center gap-3 p-3 rounded-lg border border-border bg-muted/30">
                              {/* PDF thumbnail */}
                              <div className="w-16 h-20 flex-shrink-0 rounded border border-border overflow-hidden bg-white">
                                {document?.file_url ? (
                                  <PdfCanvas
                                    fileUrl={document.file_url}
                                    page={1}
                                    zoom={100}
                                    onTotalPages={() => {}}
                                    style={{ width: '100%', height: '100%' }}
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center bg-slate-50">
                                    <FileText
                                      size={24}
                                      className="text-slate-300"
                                      strokeWidth={1}
                                    />
                                  </div>
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold text-foreground truncate">
                                  {document?.nombre || 'Documento'}
                                </p>
                                <p className="text-[10px] text-muted-foreground mt-0.5">
                                  {formatSize(document?.file_size)}
                                </p>
                                <p className="text-[10px] text-muted-foreground">
                                  {document?.formato || 'PDF'}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Edit actions */}
                        <div className="flex flex-col gap-2">
                          <button
                            onClick={() => handleOpenEditModal('datos')}
                            className="flex w-full items-center gap-2 px-4 py-3 rounded-xl border border-border bg-white hover:bg-muted/50 transition-colors text-sm font-medium text-foreground"
                          >
                            <Edit3 size={15} />
                            Editar datos del documento
                          </button>
                          <button
                            onClick={() => handleOpenEditModal('archivo')}
                            className="flex w-full items-center gap-2 px-4 py-3 rounded-xl border border-border bg-white hover:bg-muted/50 transition-colors text-sm font-medium text-foreground"
                          >
                            <Upload size={15} />
                            Reemplazar archivo
                          </button>
                          <button
                            onClick={() => handleOpenEditModal('participantes')}
                            className="flex w-full items-center gap-2 px-4 py-3 rounded-xl border border-border bg-white hover:bg-muted/50 transition-colors text-sm font-medium text-foreground"
                          >
                            <Users size={15} />
                            Editar participantes
                          </button>
                          <button
                            onClick={() => handleOpenEditModal('ajustes')}
                            className="flex w-full items-center gap-2 px-4 py-3 rounded-xl border border-border bg-white hover:bg-muted/50 transition-colors text-sm font-medium text-foreground"
                          >
                            <StickyNote size={15} />
                            Editar ajustes y campos
                          </button>
                        </div>
                      </div>
                    ) : activeTab === 'vencimientos' ? (
                      <div className="flex flex-col gap-4 p-4">
                        <div className="rounded-xl border border-border bg-white overflow-hidden">
                          <div className="px-4 py-3 border-b border-border/60">
                            <span className="text-sm font-semibold text-foreground">
                              Fecha de Vencimiento
                            </span>
                          </div>
                          <div className="p-4 flex flex-col gap-3">
                            <div className="flex items-center gap-2">
                              <Calendar size={16} className="text-muted-foreground flex-shrink-0" />
                              <span className="text-sm text-foreground">
                                {document?.vencimiento
                                  ? formatDate(document.vencimiento)
                                  : 'Sin fecha de vencimiento configurada'}
                              </span>
                            </div>
                            {document?.vencimiento && document.vencimiento_timezone && (
                              <p className="text-xs text-muted-foreground">
                                Definido por el creador en {document.vencimiento_timezone}
                              </p>
                            )}
                            {document?.vencimiento && (
                              <div
                                className={`rounded-lg px-3 py-2 text-xs font-medium ${
                                  new Date(document.vencimiento) < new Date()
                                    ? 'bg-red-50 text-red-700 border border-red-200'
                                    : 'bg-green-50 text-green-700 border border-green-200'
                                }`}
                              >
                                {new Date(document.vencimiento) < new Date()
                                  ? 'Documento vencido'
                                  : 'Documento vigente'}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Notes / fields tab */
                      <div className="flex flex-col h-full">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border flex-shrink-0">
                          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                            {notes.length} nota{notes.length !== 1 ? 's' : ''}
                          </span>
                          {userId && docId && (
                            <ProfileCommunicationButton
                              label="Comunicación directa"
                              initialKind="note"
                              context={{ documentId: docId }}
                              className="flex min-h-8 items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                            />
                          )}
                          <button
                            onClick={() => setShowNoteForm((v) => !v)}
                            className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                          >
                            <FilePlus size={13} />
                            Nueva nota
                          </button>
                        </div>
                        {showNoteForm && (
                          <div className="px-4 py-3 border-b border-border bg-muted/20 flex-shrink-0">
                            <textarea
                              value={noteContent}
                              onChange={(e) => setNoteContent(e.target.value)}
                              placeholder="Escribe una nota..."
                              rows={3}
                              className="w-full text-xs rounded-lg border border-border bg-white px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                            />
                            <div className="flex items-center justify-between mt-2">
                              <select
                                value={noteVisibilidad}
                                onChange={(e) =>
                                  setNoteVisibilidad(e.target.value as 'privada' | 'publica')
                                }
                                className="text-xs border border-border rounded-lg px-2 py-1 bg-white"
                              >
                                <option value="publica">Pública</option>
                                <option value="privada">Privada</option>
                              </select>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => {
                                    setShowNoteForm(false);
                                    setNoteContent('');
                                  }}
                                  className="text-xs text-muted-foreground hover:text-foreground px-2 py-1"
                                >
                                  Cancelar
                                </button>
                                <button
                                  onClick={handleSaveNote}
                                  disabled={!noteContent.trim() || noteSaving}
                                  className="flex items-center gap-1 text-xs font-semibold text-white bg-primary px-3 py-1.5 rounded-lg disabled:opacity-60"
                                >
                                  {noteSaving ? (
                                    <RefreshCw size={11} className="animate-spin" />
                                  ) : (
                                    <Save size={11} />
                                  )}
                                  Guardar
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                        <div className="flex-1 overflow-y-auto px-4 py-3">
                          {notesLoading ? (
                            <div className="flex items-center justify-center h-24 gap-2">
                              <svg
                                className="animate-spin h-4 w-4 text-primary"
                                xmlns="http://www.w3.org/2000/svg"
                                fill="none"
                                viewBox="0 0 24 24"
                              >
                                <circle
                                  className="opacity-25"
                                  cx="12"
                                  cy="12"
                                  r="10"
                                  stroke="currentColor"
                                  strokeWidth="4"
                                />
                                <path
                                  className="opacity-75"
                                  fill="currentColor"
                                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                                />
                              </svg>
                              <span className="text-xs text-muted-foreground">
                                Cargando notas...
                              </span>
                            </div>
                          ) : notes.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-40 gap-2">
                              <StickyNote size={32} className="text-slate-200" />
                              <p className="text-xs text-muted-foreground text-center">
                                Sin notas registradas
                              </p>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-3">
                              {notes.map((note) => (
                                <div
                                  key={note.id}
                                  className="rounded-xl border border-border bg-white p-3 shadow-sm"
                                >
                                  <div className="flex items-start justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-semibold text-foreground">
                                        {note.author_nombre}
                                      </span>
                                      <span
                                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${note.visibilidad === 'privada' ? 'bg-slate-100 text-slate-500' : 'bg-blue-50 text-blue-600'}`}
                                      >
                                        {note.visibilidad === 'privada' ? 'Privada' : 'Pública'}
                                      </span>
                                      {note.tipo !== 'general' && (
                                        <span
                                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${note.tipo === 'rechazo' ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-500'}`}
                                        >
                                          {note.tipo === 'rechazo' ? 'Rechazo' : 'Cancelación'}
                                        </span>
                                      )}
                                    </div>
                                    {note.author_id === user?.id && (
                                      <button
                                        onClick={() => handleDeleteNote(note.id)}
                                        className="text-slate-300 hover:text-red-400 transition-colors flex-shrink-0"
                                      >
                                        <X size={13} />
                                      </button>
                                    )}
                                  </div>
                                  <p className="text-xs text-foreground leading-relaxed">
                                    {note.content}
                                  </p>
                                  <p className="text-[10px] text-muted-foreground mt-1.5">
                                    {formatNoteDate(note.created_at)}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Fullscreen modal */}
        {showFullscreenModal && document?.file_url && (
          <div className="viewer-fullscreen-modal fixed inset-0 z-50 flex flex-col bg-gray-100">
            <div className="flex h-16 flex-shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5">
              <span className="max-w-md truncate text-sm font-600 text-slate-950">
                {document.nombre}
              </span>
              <button
                onClick={() => setShowFullscreenModal(false)}
                className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 px-3 text-sm font-500 text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
              >
                <X size={14} />
                Cerrar
              </button>
            </div>
            <div className="document-preview-scroll flex min-h-0 flex-1 items-start justify-center overflow-auto p-6">
              {templateDocument && document.estado !== 'completado' ? (
                <TemplateDocumentPreview
                  template={templateDocument}
                  values={templateFieldValues}
                  pageIndex={currentPage - 1}
                  zoom={zoom}
                  title={`Documento de plantilla ${document.nombre}`}
                  onPageCountChange={handleTotalPages}
                />
              ) : isTemplateDocumentMimeType(document.file_type) &&
                document.estado === 'completado' &&
                !finalDeliverableAvailable ? (
                <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 text-slate-500">
                  <p className="text-sm">PDF final pendiente de constancia NOM-151 emitida y verificada.</p>
                </div>
              ) : (
                <div className="relative flex-shrink-0 border border-slate-700 bg-white shadow-[0_18px_48px_rgba(0,0,0,0.35)]">
                  <PdfCanvas
                    fileUrl={document.file_url}
                    page={currentPage}
                    zoom={zoom}
                    onTotalPages={handleTotalPages}
                  >
                    {showCampos &&
                      !isTemplateDocumentMimeType(document.file_type) &&
                      camposEnPaginaActual.length > 0 && (
                      <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 10 }}>
                        {camposEnPaginaActual.map((campo, idx) =>
                          renderCampoOverlay(campo, idx, 'modal')
                        )}
                      </div>
                    )}
                  </PdfCanvas>
                </div>
              )}
            </div>
            <div className="flex h-16 flex-shrink-0 items-center justify-center border-t border-slate-200 bg-white px-4">
              {renderPaginationBar(true)}
            </div>
          </div>
        )}

        {/* Reject Modal */}
        {showRejectModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
              <div className="p-6">
              <h3 className="text-base font-semibold text-foreground mb-1">Rechazar documento</h3>
                <p className="text-sm text-muted-foreground mb-4">Indica el motivo del rechazo</p>
                {!rejectConfirmStep ? (
                  <>
                    <div className="mb-3">
                      <label className="text-xs font-semibold text-foreground mb-1 block">
                        Motivo *
                      </label>
                      <select
                        value={rejectMotivo}
                        onChange={(e) => setRejectMotivo(e.target.value)}
                        className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-white"
                      >
                        <option value="">Selecciona un motivo...</option>
                        <option value="Información incorrecta">Información incorrecta</option>
                        <option value="Falta de documentos">Falta de documentos</option>
                        <option value="No autorizado">No autorizado</option>
                        <option value="Otro">Otro</option>
                      </select>
                    </div>
                    <div className="mb-4">
                      <label className="text-xs font-semibold text-foreground mb-1 block">
                        Descripción (opcional)
                      </label>
                      <textarea
                        value={rejectDescripcion}
                        onChange={(e) => setRejectDescripcion(e.target.value)}
                        rows={3}
                        placeholder="Describe el motivo..."
                        className="w-full text-sm border border-border rounded-lg px-3 py-2 resize-none"
                      />
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => {
                          setShowRejectModal(false);
                          setRejectMotivo('');
                          setRejectDescripcion('');
                        }}
                        className="px-4 py-2 text-sm font-medium text-foreground border border-border rounded-lg hover:bg-muted"
                      >
                        Cancelar
                      </button>
                      <button
                        onClick={() => setRejectConfirmStep(true)}
                        disabled={!rejectMotivo}
                        className="px-4 py-2 text-sm font-semibold text-white bg-red-500 rounded-lg hover:bg-red-600 disabled:opacity-50"
                      >
                        Continuar
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200">
                      <p className="text-sm font-semibold text-red-700 mb-1">
                        ¿Confirmas el rechazo?
                      </p>
                      <p className="text-xs text-red-600">Motivo: {rejectMotivo}</p>
                      {rejectDescripcion && (
                        <p className="text-xs text-red-600 mt-0.5">{rejectDescripcion}</p>
                      )}
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => setRejectConfirmStep(false)}
                        className="px-4 py-2 text-sm font-medium text-foreground border border-border rounded-lg hover:bg-muted"
                      >
                        Atrás
                      </button>
                      <button
                        onClick={handleReject}
                        disabled={actionLoading}
                        className="px-4 py-2 text-sm font-semibold text-white bg-red-500 rounded-lg hover:bg-red-600 disabled:opacity-50"
                      >
                        {actionLoading ? 'Procesando...' : 'Confirmar rechazo'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Request Changes Modal */}
        {showChangesModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
              <div className="p-6">
              <h3 className="text-base font-semibold text-foreground mb-1">Solicitar cambios</h3>
                <p className="text-sm text-muted-foreground mb-4">Indica qué cambios necesitas</p>
                <div className="mb-3">
                  <label className="text-xs font-semibold text-foreground mb-1 block">
                    Tipo de solicitud
                  </label>
                  <select
                    value={changesTipo}
                    onChange={(e) => setChangesTipo(e.target.value)}
                    className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-white"
                  >
                    <option value="Solicitud de Cambios en el Documento">
                      Solicitud de Cambios en el Documento
                    </option>
                    <option value="Información Adicional Requerida">
                      Información Adicional Requerida
                    </option>
                    <option value="Corrección de Errores">Corrección de Errores</option>
                  </select>
                </div>
                <div className="mb-4">
                  <label className="text-xs font-semibold text-foreground mb-1 block">
                    Comentario *
                  </label>
                  <textarea
                    value={changesComment}
                    onChange={(e) => setChangesComment(e.target.value)}
                    rows={3}
                    placeholder="Describe los cambios requeridos..."
                    className="w-full text-sm border border-border rounded-lg px-3 py-2 resize-none"
                  />
                </div>
                <div className="flex gap-2 justify-end">
                  <button
                    onClick={() => {
                      setShowChangesModal(false);
                      setChangesComment('');
                    }}
                    className="px-4 py-2 text-sm font-medium text-foreground border border-border rounded-lg hover:bg-muted"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleRequestChanges}
                    disabled={!changesComment.trim() || actionLoading}
                    className="px-4 py-2 text-sm font-semibold text-white bg-orange-500 rounded-lg hover:bg-orange-600 disabled:opacity-50"
                  >
                    {actionLoading ? 'Enviando...' : 'Enviar solicitud'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Cancel Document Modal */}
        {showCancelDocModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
              <div className="p-6">
              <h3 className="text-base font-semibold text-foreground mb-1">Cancelar documento</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Esta acción cancelará el proceso de firma
                </p>
                {!cancelConfirmStep ? (
                  <>
                    <div className="mb-3">
                      <label className="text-xs font-semibold text-foreground mb-1 block">
                        Motivo *
                      </label>
                      <select
                        value={cancelMotivo}
                        onChange={(e) => setCancelMotivo(e.target.value)}
                        className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-white"
                      >
                        <option value="">Selecciona un motivo...</option>
                        <option value="Documento incorrecto">Documento incorrecto</option>
                        <option value="Proceso cancelado">Proceso cancelado</option>
                        <option value="Error en participantes">Error en participantes</option>
                        <option value="Otro">Otro</option>
                      </select>
                    </div>
                    <div className="mb-4">
                      <label className="text-xs font-semibold text-foreground mb-1 block">
                        Descripción (opcional)
                      </label>
                      <textarea
                        value={cancelDescripcion}
                        onChange={(e) => setCancelDescripcion(e.target.value)}
                        rows={3}
                        placeholder="Describe el motivo..."
                        className="w-full text-sm border border-border rounded-lg px-3 py-2 resize-none"
                      />
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => {
                          setShowCancelDocModal(false);
                          setCancelMotivo('');
                          setCancelDescripcion('');
                        }}
                        className="px-4 py-2 text-sm font-medium text-foreground border border-border rounded-lg hover:bg-muted"
                      >
                        Cancelar
                      </button>
                      <button
                        onClick={() => setCancelConfirmStep(true)}
                        disabled={!cancelMotivo}
                        className="px-4 py-2 text-sm font-semibold text-white bg-red-500 rounded-lg hover:bg-red-600 disabled:opacity-50"
                      >
                        Continuar
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200">
                      <p className="text-sm font-semibold text-red-700 mb-1">
                        ¿Confirmas la cancelación?
                      </p>
                      <p className="text-xs text-red-600">Motivo: {cancelMotivo}</p>
                      {cancelDescripcion && (
                        <p className="text-xs text-red-600 mt-0.5">{cancelDescripcion}</p>
                      )}
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => setCancelConfirmStep(false)}
                        className="px-4 py-2 text-sm font-medium text-foreground border border-border rounded-lg hover:bg-muted"
                      >
                        Atrás
                      </button>
                      <button
                        onClick={handleCancelDocument}
                        disabled={actionLoading}
                        className="px-4 py-2 text-sm font-semibold text-white bg-red-500 rounded-lg hover:bg-red-600 disabled:opacity-50"
                      >
                        {actionLoading ? 'Procesando...' : 'Confirmar cancelación'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Edit Modals */}
        {editModal === 'datos' && (
          <EditModal
            title="Editar datos del documento"
            onClose={closeEditModal}
            onSave={handleSaveDocumentData}
            saving={editSaving}
            inline={embedded}
            error={editError}
            saveDisabled={!editDocConfig.nombre.trim()}
          >
            <div className="p-4 sm:p-6">
              <DocumentPropertiesEditor config={editDocConfig} onConfigChange={setEditDocConfig} />
            </div>
          </EditModal>
        )}
        {editModal === 'archivo' && (
          <EditModal
            title="Reemplazar archivo"
            onClose={closeEditModal}
            onSave={handleSaveFile}
            saving={editSaving}
            inline={embedded}
            error={editError}
            saveDisabled={!editFile}
          >
            <div className="p-4 sm:p-6">
              <label className="block rounded-lg border border-border bg-card p-4 text-sm font-medium">
                Archivo de reemplazo
                <input
                  type="file"
                  accept="application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                  disabled={editSaving}
                  onChange={(event) => setEditFile(event.target.files?.[0] || null)}
                  className="mt-2 block w-full rounded-md border border-border bg-muted/30 p-2 text-sm font-normal"
                />
                <span className="mt-2 block text-xs font-normal text-muted-foreground">
                  PDF, Word, Excel o PowerPoint. Hasta 25 MB.
                </span>
              </label>
            </div>
          </EditModal>
        )}
        {editModal === 'participantes' && (
          <EditModal
            title="Editar participantes"
            onClose={closeEditModal}
            onSave={handleSaveParticipants}
            saving={editSaving}
            inline={embedded}
            error={editError}
          >
            <div className="p-6">
              <StepParticipantes
                participants={editParticipants}
                onChange={setEditParticipants}
                mode={editParticipantMode}
                onModeChange={setEditParticipantMode}
                participationOrder={editParticipationOrder}
                onOrderChange={setEditParticipationOrder}
                supplementalResources={[]}
              />
            </div>
          </EditModal>
        )}
        {editModal === 'ajustes' && (
          <EditModal
            title="Editar ajustes y campos"
            onClose={closeEditModal}
            onSave={handleSaveSettings}
            saving={editSaving}
            inline={embedded}
            error={editError}
            saveDisabled={editPreviewLoading || (!editFile && !templateDocument)}
          >
            <div className="space-y-4 p-4 sm:p-6">
              <label className="block rounded-lg border border-border bg-card p-4 text-sm font-medium">
                Fecha y hora de vencimiento
                <input
                  type="datetime-local"
                  value={editSettings.deadline}
                  onChange={(event) => setEditSettings((current) => ({ ...current, deadline: event.target.value }))}
                  className="mt-2 block min-h-9 max-w-full rounded-md border border-border bg-card px-2.5 text-sm"
                />
                <span className="mt-2 block text-xs font-normal text-muted-foreground">{getEffectiveTimeZone()}</span>
              </label>
              {editPreviewLoading && <p role="status" className="text-sm text-muted-foreground">Cargando PDF para editar los campos…</p>}
              {(editFile || templateDocument) && (
                <StepAjustes
                  settings={editSettings}
                  onChange={setEditSettings}
                  participants={editParticipants}
                  file={editFile}
                  templateSource={templateDocument}
                  initialFixarCampos={editPlacedFields.length > 0}
                  initialPlacedFields={editPlacedFields}
                  onPlacedFieldsChange={setEditPlacedFields}
                />
              )}
            </div>
          </EditModal>
        )}
      </div>
    </ViewerFrame>
  );
}
