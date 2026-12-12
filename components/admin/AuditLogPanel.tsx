'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import { getTeamAuditLogsAction } from '@/lib/actions/audit';
import Link from 'next/link';

type AuditEntry = {
  id: string;
  workspaceId: string | null;
  userId: string;
  actorEmail: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  status: string;
  ip: string | null;
  metadata: string | null;
  createdAt: string;
};

const ACTION_FILTERS = [
  { value: '', label: 'All activity' },
  { value: 'collaborator.invited', label: 'Collaborator invited' },
  { value: 'collaborator.removed', label: 'Collaborator removed' },
  { value: 'collaborator.joined', label: 'Collaborator joined' },
  { value: 'workspace.created', label: 'Workspace created' },
  { value: 'workspace.deleted', label: 'Workspace deleted' },
  { value: 'pat.created', label: 'API key created' },
  { value: 'pat.revoked', label: 'API key revoked' },
  { value: 'masterpass.rotated', label: 'Master password changed' },
  { value: 'plan.changed', label: 'Plan changed' },
  { value: 'rate_limit.hit', label: 'Rate limit hit' },
];

function statusClass(status: string): string {
  if (status === 'denied') return 'bg-rose-500/10 text-rose-400 border-rose-500/30';
  if (status === 'failure') return 'bg-amber-500/10 text-amber-400 border-amber-500/30';
  return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
}

export default function AuditLogPanel({ title = 'Audit Log' }: { title?: string }) {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [action, setAction] = useState('');
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const fetchLogs = useCallback(
    async (before: string | null = null) => {
      setLoading(true);
      try {
        const res = await getTeamAuditLogsAction({
          action: action || null,
          limit: 50,
          before,
        });
        if (!res.allowed) {
          setReason(res.reason || 'forbidden');
          setEntries([]);
          setNextCursor(null);
          return;
        }
        setReason(null);
        setEntries((prev) => (before ? [...prev, ...res.entries] : res.entries));
        setNextCursor(res.nextCursor);
      } catch (err: any) {
        setReason(err?.message || 'Failed to load audit logs');
      } finally {
        setLoading(false);
      }
    },
    [action],
  );

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  if (reason === 'upgrade_required') {
    return (
      <div className="p-8 rounded-[28px] bg-[#000000] border-2 border-white/20 text-center space-y-3">
        <ShieldAlert className="mx-auto text-[#818CF8]" size={36} />
        <h3 className="text-white font-black font-clash text-lg">Team audit logs are a Teams feature</h3>
        <p className="text-xs text-white/60 max-w-md mx-auto leading-relaxed">
          Keep a tamper-evident record of invites, removals, API keys and workspace changes. Teams is a flat
          $50/month for the whole team — unlimited seats, no per-seat pricing.
        </p>
        <Link
          href="/pricing"
          className="inline-flex h-10 px-5 items-center rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white font-extrabold text-xs"
        >
          See Teams plan
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-black font-clash text-white tracking-tight flex items-center gap-2">
            <Activity size={18} className="text-[#818CF8]" />
            {title}
          </h3>
          <p className="text-[11px] text-white/40 font-semibold mt-0.5">
            Invites, removals, API keys, workspace changes and limit hits.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="h-9 rounded-xl bg-[#000000] border-2 border-white/20 px-3 text-xs text-white outline-none focus:border-[#6366F1]"
          >
            {ACTION_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => fetchLogs()}
            disabled={loading}
            className="h-9 w-9 rounded-xl bg-[#000000] border-2 border-white/20 hover:border-white/40 text-white flex items-center justify-center disabled:opacity-50"
            title="Refresh"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="rounded-[24px] bg-[#000000] border-2 border-white/20 overflow-hidden">
        {loading && entries.length === 0 ? (
          <div className="p-10 flex items-center justify-center gap-2 text-white/40 text-xs font-mono">
            <Loader2 size={16} className="animate-spin text-[#6366F1]" />
            Loading audit trail…
          </div>
        ) : reason ? (
          <div className="p-8 text-center text-xs text-rose-400 font-mono">{reason}</div>
        ) : entries.length === 0 ? (
          <div className="p-10 text-center text-xs text-white/40 font-mono">No matching activity yet.</div>
        ) : (
          <div className="divide-y divide-white/10">
            {entries.map((entry) => (
              <div key={entry.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-black text-white font-mono">{entry.action}</span>
                    <span
                      className={`text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border ${statusClass(entry.status)}`}
                    >
                      {entry.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-white/50 font-medium truncate mt-0.5">
                    {entry.actorEmail || entry.userId}
                    {entry.resourceType ? ` · ${entry.resourceType}` : ''}
                    {entry.workspaceId ? ` · ws ${entry.workspaceId.slice(0, 10)}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] text-white/60 font-mono">
                    {new Date(entry.createdAt).toLocaleString()}
                  </div>
                  {entry.ip && <div className="text-[9px] text-white/30 font-mono">{entry.ip}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {nextCursor && (
        <button
          type="button"
          onClick={() => fetchLogs(nextCursor)}
          disabled={loading}
          className="w-full h-10 rounded-xl bg-[#000000] border-2 border-white/20 hover:border-white/40 text-white text-xs font-extrabold disabled:opacity-50"
        >
          {loading ? 'Loading…' : 'Load older activity'}
        </button>
      )}
    </div>
  );
}
