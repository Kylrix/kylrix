'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Plus, UserPlus, Users, X } from 'lucide-react';
import {
  inviteResourceCollaboratorSecure,
  listResourceCollaboratorsSecure,
  removeResourceCollaboratorSecure,
} from '@/lib/actions/collaboration';

type Collaborator = {
  userId: string;
  displayName: string;
  username: string | null;
  avatar: string | null;
  permission: 'viewer' | 'editor' | 'admin';
  status: string;
  accepted: boolean;
};

const PERMISSIONS = ['viewer', 'editor', 'admin'] as const;

async function clientJwt(): Promise<string | undefined> {
  try {
    const { account } = await import('@/lib/data');
    const res = await account.createJWT().catch(() => null);
    return res?.jwt;
  } catch {
    return undefined;
  }
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() || '').join('') || '?';
}

export function CollaboratorsButton({
  resourceType,
  resourceId,
  title,
}: {
  resourceType: string;
  resourceId: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [targetUserId, setTargetUserId] = useState('');
  const [permission, setPermission] = useState<(typeof PERMISSIONS)[number]>('viewer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const jwt = await clientJwt();
    const res = await listResourceCollaboratorsSecure({ resourceType, resourceId, jwt });
    if (res.success) {
      setCollaborators(res.collaborators as Collaborator[]);
      setCanManage(res.canManage);
    }
    setLoading(false);
  }, [resourceType, resourceId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const invite = async () => {
    const target = targetUserId.trim();
    if (!target || busy) return;
    setBusy(true);
    setError(null);
    const jwt = await clientJwt();
    const res = await inviteResourceCollaboratorSecure({
      resourceType,
      resourceId,
      targetUserId: target,
      permission,
      jwt,
    });
    if (res.success) {
      setTargetUserId('');
      await load();
    } else {
      setError(res.error || 'Could not invite');
    }
    setBusy(false);
  };

  const remove = async (userId: string) => {
    setBusy(true);
    const jwt = await clientJwt();
    await removeResourceCollaboratorSecure({ resourceType, resourceId, targetUserId: userId, jwt });
    await load();
    setBusy(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="h-9 rounded-xl border border-[#2C2A28] bg-[#141210] px-3 flex items-center gap-2 text-[#9B9691] hover:text-white"
        title="Collaborators"
      >
        <Users className="h-4 w-4" />
        <span className="text-xs font-medium">{collaborators.length || 'Share'}</span>
      </button>

      {open ? (
        <div className="absolute right-0 top-full mt-2 z-50 w-[320px] rounded-2xl border border-[#2C2A28] bg-[#161412] shadow-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-white truncate">
              Collaborators{title ? ` · ${title}` : ''}
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-7 w-7 rounded-lg border border-[#2C2A28] flex items-center justify-center text-[#9B9691] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-[#9B9691]">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : (
            <div className="max-h-48 overflow-y-auto space-y-1">
              {collaborators.length === 0 ? (
                <p className="text-xs text-[#9B9691] py-3">No collaborators yet.</p>
              ) : (
                collaborators.map((person) => (
                  <div
                    key={person.userId}
                    className="flex items-center gap-2 rounded-xl border border-[#2C2A28] bg-[#141210] px-2 py-1.5"
                  >
                    <span className="h-7 w-7 rounded-full bg-[#23211F] text-[10px] font-semibold text-white flex items-center justify-center">
                      {initials(person.displayName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-white truncate">{person.displayName}</p>
                      <p className="text-[10px] text-[#9B9691]">
                        {person.permission}
                        {!person.accepted ? ' · pending' : person.accepted ? ' · active' : ''}
                      </p>
                    </div>
                    {person.accepted ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : null}
                    {canManage ? (
                      <button
                        type="button"
                        onClick={() => void remove(person.userId)}
                        disabled={busy}
                        className="h-6 w-6 rounded-md border border-[#2C2A28] flex items-center justify-center text-[#9B9691] hover:text-red-400"
                        title="Remove"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          )}

          {canManage ? (
            <div className="mt-3 border-t border-[#2C2A28] pt-3 space-y-2">
              <div className="flex items-center gap-2">
                <UserPlus className="h-3.5 w-3.5 text-[#9B9691]" />
                <input
                  value={targetUserId}
                  onChange={(event) => setTargetUserId(event.target.value)}
                  placeholder="User ID to invite"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-[#2C2A28] bg-[#000000] px-2 text-xs text-white placeholder:text-[#6B6763] outline-none"
                />
                <select
                  value={permission}
                  onChange={(event) => setPermission(event.target.value as (typeof PERMISSIONS)[number])}
                  className="h-8 rounded-lg border border-[#2C2A28] bg-[#000000] px-1 text-xs text-white outline-none"
                >
                  {PERMISSIONS.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => void invite()}
                disabled={busy || !targetUserId.trim()}
                className="w-full h-8 rounded-lg bg-white text-black text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Invite
              </button>
              {error ? <p className="text-[10px] text-red-400">{error}</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
