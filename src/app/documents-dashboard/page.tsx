'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import AppLayout from '@/components/AppLayout';
import { WorkspaceRowActions, type WorkspaceRowAction } from '@/components/WorkspaceRowActions';
import { BottomNotice } from '@/components/ui/BottomNotice';
import {
  Gift,
  Plus,
  LayoutGrid,
  Sliders,
  PlusCircle,
  FileText,
  Zap,
  GripVertical,
  X,
  PlusSquare,
  Check,
  ChevronRight,
  Send,
} from 'lucide-react';
import VerificationProgressBar from './components/VerificationProgressBar';
import EstadoDocumentosWidget from './components/EstadoDocumentosWidget';
import EstadoParticipacionesWidget from './components/EstadoParticipacionesWidget';
import SugeridosParaTiWidget from './components/SugeridosParaTiWidget';
import DocumentosSinRevisionWidget from './components/DocumentosSinRevisionWidget';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAppModules } from '@/contexts/AppModulesContext';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { useDocumentRealtime } from '@/hooks/useDocumentRealtime';
import {
  fetchDashboardOwnedDocuments,
  fetchDashboardParticipations,
  invalidateDashboardDocumentData,
} from '@/lib/dashboard/participations';

const pendingPublishedFormAvailability = new Map<string, Promise<boolean>>();

function fetchPublishedFormAvailability(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  workspaceId: string
): Promise<boolean> {
  const key = `${userId}:${workspaceId}`;
  const pending = pendingPublishedFormAvailability.get(key);
  if (pending) return pending;
  const request = Promise.resolve(
    supabase
      .from('form_templates')
      .select('id')
      .eq('workspace_id', workspaceId)
      .eq('status', 'published')
      .limit(1)
  )
    .then(({ data, error }) => !error && Boolean(data?.length))
    .catch(() => false);
  pendingPublishedFormAvailability.set(key, request);
  void request.finally(() => {
    if (pendingPublishedFormAvailability.get(key) === request) {
      pendingPublishedFormAvailability.delete(key);
    }
  });
  return request;
}

const ActivityAuditLog = dynamic(() => import('@/app/mis-documentos/components/ActivityAuditLog'), {
  ssr: false,
});

function getGreeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface DashboardMetrics {
  docsUsed: number;
  docsTotal: number;
  planName: string;
}

type DashboardRows = { userId: string; rows: any[] };
const EMPTY_DASHBOARD_ROWS: any[] = [];

interface WidgetDef {
  id: string;
  label: string;
  column: 'left' | 'right';
  order: number;
}

const DEFAULT_WIDGETS: WidgetDef[] = [
  { id: 'estado_documentos', label: 'Estado de los documentos', column: 'left', order: 0 },
  { id: 'estado_participaciones', label: 'Estado de participaciones', column: 'left', order: 1 },
  { id: 'sugeridos', label: 'Sugeridos para ti', column: 'left', order: 2 },
  { id: 'sin_revision', label: 'Documentos sin revisión', column: 'left', order: 3 },
  { id: 'bitacora', label: 'Bitácora de Actividad y Auditoría', column: 'left', order: 4 },
  { id: 'docs', label: 'Documentos Disponibles', column: 'right', order: 0 },
  { id: 'plan', label: 'Plan', column: 'right', order: 1 },
  { id: 'quickactions', label: 'Acciones Rápidas', column: 'right', order: 2 },
];

// ── Donut chart ───────────────────────────────────────────────────────────────

function DonutChart({ used, total }: { used: number; total: number }) {
  const radius = 40;
  const stroke = 8;
  const normalizedRadius = radius - stroke / 2;
  const circumference = 2 * Math.PI * normalizedRadius;
  const remaining = total - used;
  const progress = total > 0 ? (remaining / total) * circumference : circumference;

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-28 h-28 flex items-center justify-center">
        <svg width="112" height="112" viewBox="0 0 96 96" className="-rotate-90">
          <circle
            cx="48"
            cy="48"
            r={normalizedRadius}
            fill="none"
            stroke="#edf2f7"
            strokeWidth={stroke}
          />
          <circle
            cx="48"
            cy="48"
            r={normalizedRadius}
            fill="none"
            stroke="hsl(221.2, 83.2%, 53.3%)"
            strokeWidth={stroke}
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={circumference - progress}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-800 text-slate-950 tabular-nums">{remaining}</span>
          <span className="text-[10px] text-slate-500 font-600">Restantes</span>
        </div>
      </div>
      <p className="text-xs text-slate-500 mt-3 text-center">
        Has usado {used} de {total} documentos.
      </p>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function DocumentsDashboardPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const { user, loading: authLoading } = useAuth();
  const { isModuleActive } = useAppModules();
  const { activeWorkspace } = useWorkspace();
  const formsEnabled = isModuleActive('formularios');
  const [launchAvailability, setLaunchAvailability] = useState<{
    workspaceId: string;
    hasPublished: boolean;
  } | null>(null);
  const canLaunchForm = Boolean(
    formsEnabled && !authLoading && user?.id && activeWorkspace?.id &&
    launchAvailability?.workspaceId === activeWorkspace.id &&
    launchAvailability.hasPublished
  );

  useEffect(() => {
    const workspaceId = activeWorkspace?.id;
    if (authLoading || !user?.id || !formsEnabled || !workspaceId) return;
    let active = true;
    let requestId = 0;
    const loadPublishedForm = async () => {
      const currentRequest = ++requestId;
      const hasPublished = await fetchPublishedFormAvailability(supabase, user.id, workspaceId);
      if (active && currentRequest === requestId) {
        setLaunchAvailability({
          workspaceId,
          hasPublished,
        });
      }
    };
    void loadPublishedForm();
    const refreshOnFocus = () => void loadPublishedForm();
    window.addEventListener('focus', refreshOnFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshOnFocus);
    };
  }, [activeWorkspace?.id, authLoading, formsEnabled, supabase, user?.id]);

  const [greeting] = useState(getGreeting);
  const [userId, setUserId] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<DashboardMetrics>({
    docsUsed: 0,
    docsTotal: 2,
    planName: 'Plan Gratuito',
  });
  const [ownedSnapshot, setOwnedSnapshot] = useState<DashboardRows | null>(null);
  const [participationsSnapshot, setParticipationsSnapshot] = useState<DashboardRows | null>(null);
  const dashboardUserId = user?.id;
  const ownedDocumentsLoading = !ownedSnapshot || ownedSnapshot.userId !== dashboardUserId;
  const participationsLoading = !participationsSnapshot || participationsSnapshot.userId !== dashboardUserId;
  const dashboardOwnedDocuments = ownedDocumentsLoading ? EMPTY_DASHBOARD_ROWS : ownedSnapshot.rows;
  const dashboardParticipations = participationsLoading ? EMPTY_DASHBOARD_ROWS : participationsSnapshot.rows;
  const dashboardDocumentsLoading = ownedDocumentsLoading || participationsLoading;
  const [dashboardRefreshing, setDashboardRefreshing] = useState(false);
  const dashboardRequest = useRef(0);

  // Personalizar mode
  const [customizing, setCustomizing] = useState(false);
  const [widgets, setWidgets] = useState<WidgetDef[]>(DEFAULT_WIDGETS);
  const [removedWidgets, setRemovedWidgets] = useState<WidgetDef[]>([]);
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const loadDashboardData = useCallback(
    async (currentUserId: string, signal: AbortSignal) => {
      try {
        setUserId(currentUserId);

        // Publish each result when it arrives so a slow plan lookup cannot hold the saved layout.
        const planRequest = supabase
          .from('subscriptions')
          .select('documents_used, documents_limit, plan_id, subscription_plans(name)')
          .eq('user_id', currentUserId)
          .eq('status', 'active')
          .abortSignal(signal)
          .single()
          .then(
            ({ data: sub }) => {
              if (signal.aborted) return;
              const planData = sub?.subscription_plans as { name?: string } | null;
              setMetrics({
                docsUsed: sub?.documents_used ?? 0,
                docsTotal: sub?.documents_limit ?? 2,
                planName: planData?.name ?? 'Plan Gratuito',
              });
            },
            () => {}
          );
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('dashboard_layout')
          .eq('id', currentUserId)
          .abortSignal(signal)
          .single();
        if (signal.aborted) return;

        // Load saved layout
        if (profile?.dashboard_layout) {
          try {
            const saved = profile.dashboard_layout as {
              widgets: WidgetDef[];
              removed: WidgetDef[];
            };
            if (saved.widgets && Array.isArray(saved.widgets)) {
              // Filter out removed old widgets, keep only valid ones
              const validIds = [
                'estado_documentos',
                'estado_participaciones',
                'sugeridos',
                'sin_revision',
                'bitacora',
                'docs',
                'plan',
                'quickactions',
              ];
              let mergedWidgets = saved.widgets.filter((w) => validIds.includes(w.id));
              // Ensure new widgets are present
              const hasEstadoDocs = mergedWidgets.some((w) => w.id === 'estado_documentos');
              const hasEstadoPart = mergedWidgets.some((w) => w.id === 'estado_participaciones');
              const hasSugeridos = mergedWidgets.some((w) => w.id === 'sugeridos');
              const hasSinRevision = mergedWidgets.some((w) => w.id === 'sin_revision');
              const hasBitacora = mergedWidgets.some((w) => w.id === 'bitacora');
              if (!hasEstadoDocs)
                mergedWidgets = [
                  ...mergedWidgets,
                  {
                    id: 'estado_documentos',
                    label: 'Estado de los documentos',
                    column: 'left' as const,
                    order: mergedWidgets.filter((w) => w.column === 'left').length,
                  },
                ];
              if (!hasEstadoPart)
                mergedWidgets = [
                  ...mergedWidgets,
                  {
                    id: 'estado_participaciones',
                    label: 'Estado de participaciones',
                    column: 'left' as const,
                    order: mergedWidgets.filter((w) => w.column === 'left').length,
                  },
                ];
              if (!hasSugeridos)
                mergedWidgets = [
                  ...mergedWidgets,
                  {
                    id: 'sugeridos',
                    label: 'Sugeridos para ti',
                    column: 'left' as const,
                    order: mergedWidgets.filter((w) => w.column === 'left').length,
                  },
                ];
              if (!hasSinRevision)
                mergedWidgets = [
                  ...mergedWidgets,
                  {
                    id: 'sin_revision',
                    label: 'Documentos sin revisión',
                    column: 'left' as const,
                    order: mergedWidgets.filter((w) => w.column === 'left').length,
                  },
                ];
              if (!hasBitacora)
                mergedWidgets = [
                  ...mergedWidgets,
                  {
                    id: 'bitacora',
                    label: 'Bitácora de Actividad y Auditoría',
                    column: 'left' as const,
                    order: mergedWidgets.filter((w) => w.column === 'left').length,
                  },
                ];
              setWidgets(mergedWidgets);
            }
            if (saved.removed && Array.isArray(saved.removed)) {
              // Filter removed list to only valid widget ids
              const validIds = [
                'estado_documentos',
                'estado_participaciones',
                'sugeridos',
                'sin_revision',
                'bitacora',
                'docs',
                'plan',
                'quickactions',
              ];
              setRemovedWidgets(saved.removed.filter((w) => validIds.includes(w.id)));
            }
          } catch {
            // use defaults
          }
        }

        await planRequest;
      } catch {
        // Keep the default dashboard state when optional profile data is unavailable.
      }
    },
    [supabase]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user?.id) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadDashboardData(user.id, controller.signal), 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [authLoading, loadDashboardData, user?.id]);

  // The four document widgets derive different views from exactly the same two datasets.
  // Loading them once avoids duplicate requests and four independent Realtime channels.
  const loadDashboardDocuments = useCallback(
    async (force = false) => {
      if (!dashboardUserId) return;
      const request = ++dashboardRequest.current;
      setDashboardRefreshing(force);
      try {
        await Promise.all([
          fetchDashboardOwnedDocuments(dashboardUserId, { force }).then((rows) => {
            if (dashboardRequest.current === request) setOwnedSnapshot({ userId: dashboardUserId, rows });
          }),
          fetchDashboardParticipations(dashboardUserId, { force }).then((rows) => {
            if (dashboardRequest.current === request) setParticipationsSnapshot({ userId: dashboardUserId, rows });
          }),
        ]);
      } finally {
        if (dashboardRequest.current === request) setDashboardRefreshing(false);
      }
    },
    [dashboardUserId]
  );

  useEffect(() => {
    if (authLoading || !user?.id) return;
    const timer = window.setTimeout(() => void loadDashboardDocuments(), 0);
    return () => {
      window.clearTimeout(timer);
      dashboardRequest.current++;
    };
  }, [authLoading, loadDashboardDocuments, user?.id]);

  const refreshDashboardDocuments = useCallback(() => {
    invalidateDashboardDocumentData(user?.id);
    void loadDashboardDocuments(true);
  }, [loadDashboardDocuments, user?.id]);

  useDocumentRealtime(user?.id, refreshDashboardDocuments, 'documents-dashboard');

  // ── Layout persistence ─────────────────────────────────────────────────────

  const saveLayout = useCallback(
    async (newWidgets: WidgetDef[], newRemoved: WidgetDef[]) => {
      if (!userId) return;
      setSavingLayout(true);
      try {
        await supabase
          .from('user_profiles')
          .update({ dashboard_layout: { widgets: newWidgets, removed: newRemoved } })
          .eq('id', userId);
      } catch {
        // silent
      } finally {
        setSavingLayout(false);
      }
    },
    [userId, supabase]
  );

  // ── Personalizar actions ───────────────────────────────────────────────────

  function removeWidget(id: string) {
    const widget = widgets.find((w) => w.id === id);
    if (!widget) return;
    const newWidgets = widgets.filter((w) => w.id !== id);
    const newRemoved = [...removedWidgets, widget];
    setWidgets(newWidgets);
    setRemovedWidgets(newRemoved);
    saveLayout(newWidgets, newRemoved);
  }

  function addWidget(id: string) {
    const widget = removedWidgets.find((w) => w.id === id);
    if (!widget) return;
    const newRemoved = removedWidgets.filter((w) => w.id !== id);
    // Add to end of its original column
    const colWidgets = widgets.filter((w) => w.column === widget.column);
    const newWidget = { ...widget, order: colWidgets.length };
    const newWidgets = [...widgets, newWidget];
    setWidgets(newWidgets);
    setRemovedWidgets(newRemoved);
    saveLayout(newWidgets, newRemoved);
  }

  function moveWidget(id: string, direction: 'up' | 'down' | 'left' | 'right') {
    const idx = widgets.findIndex((w) => w.id === id);
    if (idx === -1) return;
    const widget = widgets[idx];
    let newWidgets = [...widgets];

    if (direction === 'left' || direction === 'right') {
      const newCol = direction === 'left' ? 'left' : 'right';
      if (widget.column === newCol) return;
      const colWidgets = newWidgets.filter((w) => w.column === newCol);
      newWidgets[idx] = { ...widget, column: newCol, order: colWidgets.length };
    } else {
      // up/down within same column
      const colWidgets = newWidgets
        .filter((w) => w.column === widget.column)
        .sort((a, b) => a.order - b.order);
      const colIdx = colWidgets.findIndex((w) => w.id === id);
      const swapIdx = direction === 'up' ? colIdx - 1 : colIdx + 1;
      if (swapIdx < 0 || swapIdx >= colWidgets.length) return;
      const swapWidget = colWidgets[swapIdx];
      // Swap orders
      newWidgets = newWidgets.map((w) => {
        if (w.id === id) return { ...w, order: swapWidget.order };
        if (w.id === swapWidget.id) return { ...w, order: widget.order };
        return w;
      });
    }
    setWidgets(newWidgets);
    setDraggedId(null);
    saveLayout(newWidgets, removedWidgets);
  }

  function handleDragStart(id: string) {
    setDraggedId(id);
  }

  function handleDrop(targetId: string) {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      return;
    }
    const fromIdx = widgets.findIndex((w) => w.id === draggedId);
    const toIdx = widgets.findIndex((w) => w.id === targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedId(null);
      return;
    }

    const newWidgets = [...widgets];
    const fromWidget = newWidgets[fromIdx];
    const toWidget = newWidgets[toIdx];
    // Swap column and order
    newWidgets[fromIdx] = { ...fromWidget, column: toWidget.column, order: toWidget.order };
    newWidgets[toIdx] = { ...toWidget, column: fromWidget.column, order: fromWidget.order };
    setWidgets(newWidgets);
    setDraggedId(null);
    saveLayout(newWidgets, removedWidgets);
  }

  function cancelCustomize() {
    setCustomizing(false);
    setShowAddPanel(false);
  }

  // ── Widget rendering ───────────────────────────────────────────────────────

  const quickActions = [
    {
      icon: <PlusCircle size={18} className="text-primary" />,
      label: 'Cargar Documento',
      sub: 'Inicia un nuevo flujo',
      href: '/crear-documento',
    },
    {
      icon: <FileText size={18} className="text-primary" />,
      label: 'Crear desde Plantilla',
      sub: 'Usa un formato predefinido',
      href: '/mi-espacio',
    },
  ];

  function renderWidget(w: WidgetDef) {
    const wrapClass = `relative ${customizing ? 'ring-2 ring-primary/30 rounded-xl' : ''}`;

    const CustomizeOverlay = () =>
      customizing ? (
        <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
          <button
            onClick={() => moveWidget(w.id, 'up')}
            title="Mover arriba"
            className="w-6 h-6 bg-white border border-border rounded flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 text-xs"
          >
            ↑
          </button>
          <button
            onClick={() => moveWidget(w.id, 'down')}
            title="Mover abajo"
            className="w-6 h-6 bg-white border border-border rounded flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 text-xs"
          >
            ↓
          </button>
          <button
            onClick={() => moveWidget(w.id, w.column === 'left' ? 'right' : 'left')}
            title={w.column === 'left' ? 'Mover a columna 30%' : 'Mover a columna 70%'}
            className="w-6 h-6 bg-white border border-border rounded flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/40 text-xs"
          >
            {w.column === 'left' ? '→' : '←'}
          </button>
          <button
            onClick={() => removeWidget(w.id)}
            title="Eliminar widget"
            className="w-6 h-6 bg-red-50 border border-red-200 rounded flex items-center justify-center text-red-500 hover:bg-red-100"
          >
            <X size={10} />
          </button>
          <div
            draggable
            onDragStart={() => handleDragStart(w.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
            className="w-6 h-6 bg-white border border-border rounded flex items-center justify-center text-muted-foreground cursor-grab active:cursor-grabbing"
          >
            <GripVertical size={10} />
          </div>
        </div>
      ) : null;

    switch (w.id) {
      case 'docs':
        return (
          <div
            key={w.id}
            className={`${wrapClass} w-full`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
          >
            <CustomizeOverlay />
            <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="border-b border-slate-100 px-5 py-4">
                <h3 className="text-sm font-600 text-slate-950">Documentos disponibles</h3>
              </div>
              <div className="flex-1 flex flex-col items-center justify-center">
                <DonutChart used={metrics.docsUsed} total={metrics.docsTotal} />
              </div>
              <button className="mx-5 mb-5 mt-4 h-9 rounded-md bg-slate-950 px-4 text-sm font-600 text-white transition-colors hover:bg-primary">
                Comprar más
              </button>
            </section>
          </div>
        );

      case 'plan':
        return (
          <div
            key={w.id}
            className={`${wrapClass} w-full`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
          >
            <CustomizeOverlay />
            <section className="flex flex-col items-center justify-center gap-3 rounded-lg border border-slate-200/90 border-l-4 border-l-emerald-500 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-green-100">
                <Gift size={20} className="text-green-600" />
              </div>
              <div className="text-center">
                <div className="flex items-center justify-center gap-1.5 mb-0.5">
                  <span className="text-sm font-600 text-green-800">{metrics.planName}</span>
                  <span className="text-[10px] font-600 bg-green-200 text-green-800 px-1.5 py-0.5 rounded-full uppercase tracking-wide">
                    FREE
                  </span>
                </div>
                <p className="text-xs text-green-700">
                  <strong>{metrics.docsTotal}</strong> docs disponibles
                </p>
              </div>
              <button className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 text-xs font-600 text-white transition-colors hover:bg-emerald-700 active:bg-emerald-800">
                <Zap size={12} />
                Mejorar Plan
              </button>
            </section>
          </div>
        );

      case 'quickactions':
        return (
          <div
            key={w.id}
            className={`${wrapClass} w-full`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
          >
            <CustomizeOverlay />
            <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              <div className="border-b border-slate-100 px-4 py-4">
                <h3 className="text-sm font-600 text-slate-950">Acciones rápidas</h3>
              </div>
              <div className="flex-1 divide-y divide-slate-100 px-3 py-1">
                {quickActions.map((action) => (
                  <Link
                    key={action.label}
                    href={action.href}
                    className="group flex items-center gap-3 px-1 py-3 transition-colors duration-150 hover:bg-slate-50"
                  >
                    <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-primary/10">
                      {action.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-600 text-slate-900 leading-tight">
                        {action.label}
                      </p>
                      <p className="text-[10px] text-slate-500 leading-tight mt-0.5">
                        {action.sub}
                      </p>
                    </div>
                    <ChevronRight
                      size={15}
                      className="ml-auto text-slate-400 group-hover:text-primary"
                    />
                  </Link>
                ))}
              </div>
            </section>
          </div>
        );

      case 'estado_documentos':
        return (
          <div
            key={w.id}
            className={wrapClass}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
          >
            <CustomizeOverlay />
            <EstadoDocumentosWidget
              ownedDocs={dashboardOwnedDocuments}
              participaciones={dashboardParticipations}
              loading={dashboardDocumentsLoading}
            />
          </div>
        );

      case 'estado_participaciones':
        return (
          <div
            key={w.id}
            className={wrapClass}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
          >
            <CustomizeOverlay />
            <EstadoParticipacionesWidget
              ownedDocs={dashboardOwnedDocuments}
              participaciones={dashboardParticipations}
              ownedDocumentsLoading={ownedDocumentsLoading}
              participationsLoading={participationsLoading}
              userId={user?.id ?? ''}
              userEmail={user?.email ?? ''}
            />
          </div>
        );

      case 'sugeridos':
        return (
          <div
            key={w.id}
            className={wrapClass}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
          >
            <CustomizeOverlay />
            <SugeridosParaTiWidget
              ownedDocs={dashboardOwnedDocuments}
              participaciones={dashboardParticipations}
              loading={dashboardDocumentsLoading}
            />
          </div>
        );

      case 'sin_revision':
        return (
          <div
            key={w.id}
            className={wrapClass}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
          >
            <CustomizeOverlay />
            <DocumentosSinRevisionWidget
              ownedDocs={dashboardOwnedDocuments}
              participaciones={dashboardParticipations}
              ownedDocumentsLoading={ownedDocumentsLoading}
              participationsLoading={participationsLoading}
              refreshing={dashboardRefreshing}
              onRefresh={refreshDashboardDocuments}
              userId={user?.id ?? ''}
              userEmail={user?.email ?? ''}
            />
          </div>
        );

      case 'bitacora':
        return (
          <div
            key={w.id}
            className={wrapClass}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(w.id)}
          >
            <CustomizeOverlay />
            <ActivityAuditLog deferOffscreenLoad={dashboardDocumentsLoading} />
          </div>
        );

      default:
        return null;
    }
  }

  const leftWidgets = widgets.filter((w) => w.column === 'left').sort((a, b) => a.order - b.order);

  const rightWidgets = widgets
    .filter((w) => w.column === 'right')
    .sort((a, b) => a.order - b.order);

  const headerActions: WorkspaceRowAction[] = [
    { label: 'Apps', icon: LayoutGrid, href: '/app-market' },
    {
      label: customizing ? 'Listo' : 'Personalizar',
      icon: customizing ? Check : Sliders,
      onSelect: customizing ? cancelCustomize : () => setCustomizing(true),
    },
  ];
  if (formsEnabled) {
    headerActions.unshift({
      label: 'Lanzar formulario',
      icon: Send,
      disabled: !canLaunchForm,
      onSelect: () => router.push('/formularios/lanzar'),
    });
  }
  if (customizing) {
    headerActions.push({
      label: 'Añadir widget',
      icon: PlusSquare,
      onSelect: () => setShowAddPanel((visible) => !visible),
    });
  }

  return (
    <AppLayout noPadding topBanner={<VerificationProgressBar />}>
      {/* Main content grid — widgets remain unchanged */}
      <div className="app-page-bleed app-page-frame bg-[#f6f8fb] dark:bg-background">
        <div className="app-page-width grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_360px]">
          {/* ── Left column (70%) ── */}
          <div className="min-w-0 space-y-4">
            {/* Greeting + actions */}
            <div className="flex flex-col gap-3 border-b border-slate-200/80 pb-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1
                  suppressHydrationWarning
                  className="flex items-center gap-2 text-2xl font-600 leading-tight tracking-normal text-slate-950"
                >
                  {greeting}
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Panel principal de tu espacio de trabajo
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <Link
                  href="/crear-documento"
                  className="flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-600 text-white shadow-[0_8px_18px_-12px_rgba(30, 107, 255,0.85)] transition-all duration-150 hover:bg-primary-700 active:bg-primary-800"
                >
                  <Plus size={15} />
                  Crear Documento
                </Link>
                <WorkspaceRowActions title="inicio" actions={headerActions} buttonLabel="Acciones" />
              </div>
            </div>

            {/* Add widget panel */}
            {customizing && showAddPanel && (
              <div className="bg-white border border-border rounded-xl p-4 shadow-card">
                <h3 className="text-[13px] font-600 text-slate-900 mb-3">Widgets eliminados</h3>
                {removedWidgets.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No hay widgets eliminados.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {removedWidgets.map((w) => (
                      <button
                        key={w.id}
                        onClick={() => addWidget(w.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/5 border border-primary/20 text-primary text-xs font-500 rounded-lg hover:bg-primary/10 transition-all"
                      >
                        <PlusCircle size={12} />
                        {w.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Left column widgets */}
            {leftWidgets.map((w) => renderWidget(w))}
          </div>

          {/* ── Right column (30%) ── */}
          <div className="flex w-full min-w-0 flex-col gap-4 xl:pt-0">
            {rightWidgets.map((w) => renderWidget(w))}
          </div>
        </div>
      </div>

      {/* Saving indicator */}
      {savingLayout && <BottomNotice message="Guardando diseño..." tone="followup" />}
    </AppLayout>
  );
}
