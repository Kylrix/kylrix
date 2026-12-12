'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getPublicProductName } from '@/lib/config/product-client';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Circle,
  Download,
  Globe,
  Layers,
  Play,
  Plus,
  Search,
  Share2,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { CreateFlowDrawer } from '@/components/flows/CreateFlowDrawer';
import { VerifiedMark } from '@/components/flows/FlowDetailDrawer';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { listFlowMarketplaceSecure, listFlowRunsSecure } from '@/lib/actions/flow-plugins';
import { flowRuntime } from '@/lib/flows/runtime';
import { useFlowVersion } from '@/lib/flows/use-flows';
import type { DiscoverFlow } from '@/lib/flows/types';
import type { FlowSurface } from '@/lib/flows/manifest';
import type { WorkflowChain } from '@/lib/workflow-engine';

async function clientJwt(): Promise<string | undefined> {
  try {
    const { account } = await import('@/lib/data');
    const res = await account.createJWT().catch(() => null);
    return res?.jwt;
  } catch {
    return undefined;
  }
}

const KIND_LABELS: Record<string, string> = {
  automation: 'Automation',
  ui: 'Interface',
  agent: 'Agent',
  integration: 'Integration',
};

const KIND_COLORS: Record<string, string> = {
  automation: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
  ui: 'bg-[#A855F7]/10 text-[#C084FC] border-[#A855F7]/25',
  agent: 'bg-sky-500/10 text-sky-400 border-sky-500/25',
  integration: 'bg-amber-500/10 text-amber-400 border-amber-500/25',
};

function SurfaceChip({ surface }: { surface: FlowSurface }) {
  const label = surface === 'web' ? 'Web' : surface === 'mcp' ? 'MCP' : 'API';
  return (
    <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/60">
      {label}
    </span>
  );
}

type RunRow = {
  id: string;
  flowId: string;
  trigger: string;
  surface: string;
  status: string;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
};

export default function FlowsMarketplacePage() {
  const router = useRouter();
  const { open: openUnified } = useUnifiedDrawer();
  useFlowVersion();

  const [flows, setFlows] = useState<DiscoverFlow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'discover' | 'installed'>('discover');
  const [kind, setKind] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const jwt = await clientJwt();
      const res = await listFlowMarketplaceSecure(jwt);
      if (res.success) setFlows(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () => flows.find((f) => f.id === selectedId) || (selectedId ? flowRuntime.getFlow(selectedId) : null),
    [flows, selectedId]
  );

  const installed = selected ? flowRuntime.isInstalled(selected.id) : false;
  const enabled = selected ? flowRuntime.isEnabled(selected.id) : false;
  const surfaces = selected ? flowRuntime.getEffectiveSurfaces(selected.id) : [];
  const config = selected ? flowRuntime.getEffectiveConfig(selected.id) : {};

  const kinds = useMemo(() => {
    const set = new Set<string>();
    for (const flow of flows) if (flow.kind) set.add(flow.kind);
    return ['all', ...Array.from(set)];
  }, [flows]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return flows
      .filter((flow) => (tab === 'installed' ? flowRuntime.isInstalled(flow.id) : true))
      .filter((flow) => (kind === 'all' ? true : flow.kind === kind))
      .filter((flow) => {
        if (!q) return true;
        return (
          flow.name.toLowerCase().includes(q) ||
          flow.description.toLowerCase().includes(q) ||
          flow.publisher.handle.toLowerCase().includes(q) ||
          (flow.manifest?.capabilities || []).some((c) => c.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const ai = flowRuntime.isInstalled(a.id) ? 0 : 1;
        const bi = flowRuntime.isInstalled(b.id) ? 0 : 1;
        if (ai !== bi) return ai - bi;
        return a.name.localeCompare(b.name);
      });
  }, [flows, tab, kind, query, selectedId]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedId || !flowRuntime.isInstalled(selectedId)) {
      setRuns([]);
      return;
    }
    void (async () => {
      const jwt = await clientJwt();
      const res = await listFlowRunsSecure({ flowId: selectedId, limit: 12, jwt }).catch(() => null);
      if (!cancelled && res?.success) setRuns(res.data as unknown as RunRow[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, installed]);

  const handleInstall = async (flow: DiscoverFlow) => {
    setBusy(flow.id);
    try {
      const ok = await flowRuntime.installFlow(flow);
      if (ok) {
        toast.success(`${flow.name} installed`);
        void load();
      } else {
        toast.error('Could not install this flow');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleUninstall = async (flow: DiscoverFlow) => {
    setBusy(flow.id);
    try {
      await flowRuntime.uninstallFlow(flow.id);
      toast.success(`${flow.name} removed`);
      setSelectedId(null);
    } finally {
      setBusy(null);
    }
  };

  const toggleSurface = async (flowId: string, surface: FlowSurface, on: boolean) => {
    const current = flowRuntime.getEffectiveSurfaces(flowId);
    const next = on ? Array.from(new Set([...current, surface])) : current.filter((s) => s !== surface);
    if (!next.length) {
      toast.error('Keep at least one surface enabled');
      return;
    }
    await flowRuntime.setSurfaces(flowId, next);
  };

  const updateConfigField = async (
    flow: DiscoverFlow,
    fieldKey: string,
    fieldType: 'string' | 'number' | 'boolean',
    raw: string | boolean
  ) => {
    const next: Record<string, unknown> = { ...flowRuntime.getEffectiveConfig(flow.id) };
    if (fieldType === 'boolean') next[fieldKey] = Boolean(raw);
    else if (fieldType === 'number') next[fieldKey] = Number(raw);
    else next[fieldKey] = String(raw);
    await flowRuntime.setConfig(flow.id, next);
  };

  return (
    <div className="@container min-h-screen bg-[#0A0908] text-white">
      <div className="mx-auto w-full max-w-[1500px] px-4 py-6 @3xl:px-8">
        <header className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => router.push('/app')}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/15 bg-[#161412] text-white/70 transition hover:text-white"
            aria-label="Back"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-black tracking-tight">Flows</h1>
            <p className="text-xs text-white/50">
              Live plugins for {getPublicProductName()} — install once, applies instantly on web, MCP and API.
            </p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-1.5 rounded-xl border border-[#A855F7]/40 bg-[#A855F7]/10 px-3 py-2 text-xs font-bold text-[#C084FC] transition hover:bg-[#A855F7]/20"
            >
              <Plus size={14} /> Create flow
            </button>
          </div>
        </header>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#161412] px-3 py-2">
            <Search size={14} className="text-white/40" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search flows, capabilities, publishers"
              className="w-[220px] bg-transparent text-xs text-white placeholder:text-white/35 outline-none @3xl:w-[320px]"
            />
          </div>
          <div className="flex rounded-xl border border-white/15 bg-[#161412] p-1">
            {(['discover', 'installed'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setTab(value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition ${
                  tab === value ? 'bg-white/10 text-white' : 'text-white/50 hover:text-white/80'
                }`}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {kinds.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setKind(value)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  kind === value
                    ? 'border-white/30 bg-white/10 text-white'
                    : 'border-white/10 bg-transparent text-white/50 hover:text-white/80'
                }`}
              >
                {value === 'all' ? 'All' : KIND_LABELS[value] || value}
              </button>
            ))}
          </div>
        </div>

        <main className="mt-6 pb-24">
          {loading ? (
            <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-40 animate-pulse rounded-2xl border border-white/10 bg-[#161412]" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#161412] p-10 text-center">
              <Layers size={28} className="mx-auto text-white/30" />
              <p className="mt-3 text-sm font-bold text-white/80">No flows here yet</p>
              <p className="mt-1 text-xs text-white/45">
                {tab === 'installed' ? 'Install a flow from Discover to see it here.' : 'Try a different search.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
              {visible.map((flow) => {
                const isInstalled = flowRuntime.isInstalled(flow.id);
                const isEnabled = flowRuntime.isEnabled(flow.id);
                const flowSurfaces = flowRuntime.getEffectiveSurfaces(flow.id);
                return (
                  <div
                    key={flow.id}
                    className="group flex h-full flex-col rounded-2xl border border-white/12 bg-[#000000] p-4 transition hover:border-white/25"
                  >
                    <button type="button" onClick={() => setSelectedId(flow.id)} className="text-left">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/15 bg-[#161412] text-[#A855F7]">
                            <Zap size={15} />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">{flow.name}</p>
                            <span className="flex items-center gap-1 text-[11px] text-white/50">
                              {flow.publisher.handle}
                              <VerifiedMark kind={flow.publisher.verified} />
                            </span>
                          </div>
                        </div>
                        {isInstalled && (
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              isEnabled
                                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                                : 'border-white/15 bg-white/5 text-white/50'
                            }`}
                          >
                            {isEnabled ? 'Live' : 'Off'}
                          </span>
                        )}
                      </div>
                      <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-white/60">{flow.description}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {flow.kind && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              KIND_COLORS[flow.kind] || 'border-white/15 bg-white/5 text-white/60'
                            }`}
                          >
                            {KIND_LABELS[flow.kind] || flow.kind}
                          </span>
                        )}
                        {flowSurfaces.map((surface) => (
                          <SurfaceChip key={surface} surface={surface} />
                        ))}
                        <span className="text-[10px] text-white/35">{flow.steps.length} steps</span>
                      </div>
                    </button>
                    <div className="mt-4 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(flow.id)}
                        className="flex items-center gap-1 text-[11px] font-semibold text-white/50 transition hover:text-white"
                      >
                        Details <ChevronRight size={12} />
                      </button>
                      {isInstalled ? (
                        <button
                          type="button"
                          onClick={() => void handleUninstall(flow)}
                          disabled={busy === flow.id}
                          className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-white/70 transition hover:bg-white/10 disabled:opacity-50"
                        >
                          <Trash2 size={12} /> Remove
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleInstall(flow)}
                          disabled={busy === flow.id}
                          className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-400 transition hover:bg-emerald-500/20 disabled:opacity-50"
                        >
                          <Download size={12} /> Install
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={() => setSelectedId(null)}>
          <aside
            className="h-full w-full max-w-[560px] overflow-y-auto border-l border-white/12 bg-[#161412] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/15 bg-black text-[#A855F7]">
                  <Zap size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-black">{selected.name}</h2>
                  <span className="flex items-center gap-1 text-[11px] text-white/50">
                    {selected.publisher.handle}
                    <VerifiedMark kind={selected.publisher.verified} />
                    {selected.installCount ? <span>· {selected.installCount} installs</span> : null}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="grid h-8 w-8 place-items-center rounded-lg border border-white/15 text-white/60 hover:text-white"
                aria-label="Close"
              >
                <X size={14} />
              </button>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-white/65">{selected.description}</p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {selected.kind && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                    KIND_COLORS[selected.kind] || 'border-white/15 bg-white/5 text-white/60'
                  }`}
                >
                  {KIND_LABELS[selected.kind] || selected.kind}
                </span>
              )}
              {surfaces.map((surface) => (
                <SurfaceChip key={surface} surface={surface} />
              ))}
            </div>

            <div className="mt-5 flex items-center gap-2">
              {installed ? (
                <>
                  <button
                    type="button"
                    onClick={() => void flowRuntime.setEnabled(selected.id, !enabled)}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      enabled
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                        : 'border-white/15 bg-white/5 text-white/60'
                    }`}
                  >
                    {enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void flowRuntime.runFlow(selected.id, { type: 'manual' })}
                    className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white/70 transition hover:bg-white/10"
                  >
                    <Play size={12} /> Run now
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUninstall(selected)}
                    className="flex items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-400 transition hover:bg-rose-500/20"
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleInstall(selected)}
                  disabled={busy === selected.id}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-400 transition hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  <Download size={13} /> Install flow
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  openUnified('share-note', {
                    resourceType: 'flow',
                    resourceId: selected.id,
                    resourceTitle: selected.name,
                  })
                }
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white/70 transition hover:bg-white/10"
              >
                <Share2 size={12} /> Share
              </button>
            </div>

            <section className="mt-6">
              <h3 className="text-[11px] font-black uppercase tracking-wider text-white/40">Surfaces</h3>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(['web', 'mcp', 'api'] as FlowSurface[]).map((surface) => {
                  const on = surfaces.includes(surface);
                  return (
                    <button
                      key={surface}
                      type="button"
                      disabled={!installed}
                      onClick={() => void toggleSurface(selected.id, surface, !on)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-bold capitalize transition disabled:opacity-40 ${
                        on
                          ? 'border-[#A855F7]/35 bg-[#A855F7]/10 text-[#C084FC]'
                          : 'border-white/12 bg-white/5 text-white/45'
                      }`}
                    >
                      {surface === 'web' ? <Globe size={12} /> : surface === 'mcp' ? <Sparkles size={12} /> : <Circle size={12} />}
                      {surface}
                      {on && <Check size={11} />}
                    </button>
                  );
                })}
              </div>
              {!installed && <p className="mt-2 text-[11px] text-white/35">Install to tune which surfaces can run this flow.</p>}
            </section>

            {selected.manifest?.config && Object.keys(selected.manifest.config).length > 0 && (
              <section className="mt-6">
                <h3 className="text-[11px] font-black uppercase tracking-wider text-white/40">Config</h3>
                <div className="mt-2 space-y-2">
                  {Object.entries(selected.manifest.config).map(([key, field]) => {
                    const value = config[key] ?? field.default ?? (field.type === 'boolean' ? false : '');
                    return (
                      <label key={key} className="block rounded-xl border border-white/12 bg-black/40 p-2.5">
                        <span className="mb-1 block text-[11px] font-semibold text-white/55">
                          {field.label || key}
                        </span>
                        {field.type === 'boolean' ? (
                          <button
                            type="button"
                            disabled={!installed}
                            onClick={() => void updateConfigField(selected, key, 'boolean', !value)}
                            className={`rounded-lg border px-2 py-1 text-[11px] font-bold disabled:opacity-40 ${
                              value
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                                : 'border-white/15 bg-white/5 text-white/50'
                            }`}
                          >
                            {value ? 'On' : 'Off'}
                          </button>
                        ) : (
                          <input
                            type={field.type === 'number' ? 'number' : 'text'}
                            defaultValue={String(value ?? '')}
                            disabled={!installed}
                            onBlur={(e) =>
                              void updateConfigField(selected, key, field.type === 'number' ? 'number' : 'string', e.target.value)
                            }
                            className="w-full rounded-lg border border-white/15 bg-[#161412] px-2 py-1.5 text-xs text-white outline-none focus:border-[#A855F7]/50 disabled:opacity-40"
                          />
                        )}
                      </label>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="mt-6">
              <h3 className="text-[11px] font-black uppercase tracking-wider text-white/40">Triggers</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(selected.manifest?.triggers || []).map((trigger, i) => (
                  <span
                    key={`${trigger.type}-${i}`}
                    className="rounded-full border border-white/12 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-white/60"
                  >
                    {trigger.type}
                    {trigger.tags?.length ? ` · #${trigger.tags.join(' #')}` : ''}
                  </span>
                ))}
                {!selected.manifest?.triggers?.length && <span className="text-[11px] text-white/35">Manual only</span>}
              </div>
            </section>

            <section className="mt-6">
              <h3 className="text-[11px] font-black uppercase tracking-wider text-white/40">Steps</h3>
              <div className="mt-2 space-y-1.5">
                {(selected.manifest?.steps || []).map((step, index) => (
                  <div
                    key={`${step.actionId}-${index}`}
                    className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5"
                  >
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-white/10 text-[10px] font-black text-white/60">
                      {index + 1}
                    </span>
                    <span className="truncate text-[11px] font-mono text-white/70">
                      {step.flowId ? `flow.run → ${step.flowId}` : step.actionId}
                    </span>
                    {step.condition && (
                      <span className="ml-auto shrink-0 truncate text-[10px] text-amber-400/80">if {step.condition}</span>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {selected.manifest?.ui && selected.manifest.ui.length > 0 && (
              <section className="mt-6">
                <h3 className="text-[11px] font-black uppercase tracking-wider text-white/40">Interface</h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selected.manifest.ui.map((item, i) => (
                    <span
                      key={`${item.slot}-${i}`}
                      className="rounded-full border border-[#A855F7]/25 bg-[#A855F7]/10 px-2 py-0.5 text-[10px] font-semibold text-[#C084FC]"
                    >
                      {item.slot} · {item.label}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {installed && (
              <section className="mt-6">
                <h3 className="text-[11px] font-black uppercase tracking-wider text-white/40">Recent runs</h3>
                <div className="mt-2 space-y-1.5">
                  {runs.length === 0 && <p className="text-[11px] text-white/35">No runs yet — it reacts instantly when a matching trigger fires.</p>}
                  {runs.map((run) => (
                    <div
                      key={run.id}
                      className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-[10px]"
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          run.status === 'ok' ? 'bg-emerald-400' : run.status === 'skipped' ? 'bg-amber-400' : 'bg-rose-400'
                        }`}
                      />
                      <span className="truncate font-mono text-white/60">{run.trigger}</span>
                      <span className="text-white/30">{run.surface}</span>
                      {run.durationMs != null && <span className="ml-auto text-white/35">{run.durationMs}ms</span>}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </div>
      )}

      {showCreate && (
        <CreateFlowDrawer
          onClose={() => setShowCreate(false)}
          onCreated={(_wf: WorkflowChain) => {
            setShowCreate(false);
            void load();
            toast.success('Flow created — install it to make it live');
          }}
        />
      )}
    </div>
  );
}
