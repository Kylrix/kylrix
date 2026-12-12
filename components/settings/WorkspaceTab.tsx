'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  UserPlus, 
  UserMinus, 
  Globe, 
  Lock, 
  Archive, 
  Trash2, 
  Save, 
  RefreshCw, 
  AlertTriangle,
  KeyRound,
  Plus,
  Clock,
  UserCheck,
  Copy,
  Check,
  RotateCcw,
  Link2,
  EyeOff,
  Sparkles,
  Briefcase,
  Home,
  Heart,
  Rocket,
  Code,
  Leaf,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import {
  WORKSPACE_ACCENT_PRESETS,
  WORKSPACE_ICON_PRESETS,
  getWorkspaceTheme,
} from '@/lib/utils/workspace-theme';

const WORKSPACE_ICON_COMPONENTS: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  briefcase: Briefcase,
  home: Home,
  heart: Heart,
  rocket: Rocket,
  code: Code,
  leaf: Leaf,
  zap: Zap,
};

import { useWorkspace } from '@/context/WorkspaceContext';
import { ProjectsService } from '@/lib/data';
import { Projects } from '@/lib/data';
import { useAuth } from '@/context/auth/AuthContext';
import { toast } from 'react-hot-toast';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { listPats, revokePat } from '@/lib/actions/client-ops';
import { CreatePatDrawer } from '@/components/settings/CreatePatDrawer';
import UserSearch from '@/components/UserSearch';
import { listSharedWithMeSecure, respondToCollaborationInviteSecure } from '@/lib/actions/collaboration';
import { IdentityAvatar } from '@/components/common/IdentityBadge';
import { LocalEngine } from '@/lib/services/LocalEngine';
import { acceptProjectInviteSecure, ensureWorkspaceInviteCodeSecure } from '@/lib/actions/secure-ops';

export function WorkspaceTab() {
  const { activeWorkspace, refreshWorkspaces, updateWorkspacePrivacyMode } = useWorkspace();
  const { user } = useAuth();
  const { open: openDrawer } = useUnifiedDrawer();

  const isPersonalWorkspace = Boolean(activeWorkspace?.isPersonal);
  const [_project, setProject] = useState<Projects | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inviteCode, setInviteCode] = useState<string>('');
  const [rotatingInviteCode, setRotatingInviteCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [privacyMode, setPrivacyMode] = useState<boolean>(activeWorkspace?.privacyMode || false);
  const [accentColor, setAccentColor] = useState<string | undefined>(getWorkspaceTheme(activeWorkspace).accentColor);
  const [workspaceIcon, setWorkspaceIcon] = useState<string | undefined>(getWorkspaceTheme(activeWorkspace).icon);
  const [savingAppearance, setSavingAppearance] = useState(false);

  useEffect(() => {
    const theme = getWorkspaceTheme(activeWorkspace);
    setAccentColor(theme.accentColor);
    setWorkspaceIcon(theme.icon);
  }, [activeWorkspace]);

  const saveAppearance = useCallback(
    async (next: { accentColor?: string; icon?: string }) => {
      if (!activeWorkspace?.id) return;
      const prevTheme = getWorkspaceTheme(activeWorkspace);
      const accent = next.accentColor !== undefined ? next.accentColor : prevTheme.accentColor;
      const icon = next.icon !== undefined ? next.icon || undefined : prevTheme.icon;
      setAccentColor(accent);
      setWorkspaceIcon(icon);
      setSavingAppearance(true);
      try {
        // Personal workspaces are materialized on demand; updateProjectSecure
        // requires the row to exist before it can stamp metadata.
        if (activeWorkspace.isPersonal) {
          await ProjectsService.ensurePersonalWorkspace().catch(() => null);
        }
        let existing: Record<string, any> = {};
        try {
          const raw = (activeWorkspace as any)?.metadata;
          existing = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
        } catch {}
        const metadata = JSON.stringify({ ...existing, accentColor: accent, icon });
        await ProjectsService.updateProject(activeWorkspace.id, { metadata });
        void refreshWorkspaces();
      } catch (err: any) {
        toast.error(err?.message || 'Failed to save appearance');
      } finally {
        setSavingAppearance(false);
      }
    },
    [activeWorkspace, refreshWorkspaces],
  );

  // Global Inbound Invites & Sent Requests across ALL workspaces
  const [globalInvites, setGlobalInvites] = useState<any[]>([]);
  const [globalRequests, setGlobalRequests] = useState<any[]>([]);
  const [resourceInvites, setResourceInvites] = useState<any[]>([]);
  const [loadingGlobalInvites, setLoadingGlobalInvites] = useState(false);
  const [processingInviteId, setProcessingInviteId] = useState<string | null>(null);

  const loadGlobalInvitesAndRequests = useCallback(async () => {
    if (!user?.$id) return;
    const cacheKey = `f_user_workspace_invites_${user.$id}`;

    // 0ms LocalEngine Hydration
    try {
      const cached = await LocalEngine.cacheGet<any>(cacheKey);
      if (cached) {
        if (Array.isArray(cached.invites)) setGlobalInvites(cached.invites);
        if (Array.isArray(cached.requests)) setGlobalRequests(cached.requests);
        if (Array.isArray(cached.resourceInvites)) setResourceInvites(cached.resourceInvites);
      }
    } catch {}

    setLoadingGlobalInvites(true);
    try {
      const res = await listSharedWithMeSecure();
      const entries = res.success ? res.data : [];
      const invites = entries
        .filter((entry: any) => entry.resourceType === 'workspace' && entry.status !== 'accepted' && entry.status !== 'declined')
        .map((entry: any) => ({
          $id: entry.resourceId,
          id: entry.resourceId,
          title: entry.title || 'Workspace',
          permission: entry.permission,
          role: entry.permission,
          collabStatus: 'pending',
          invitedAt: entry.invitedAt,
        }));
      const requests: any[] = [];
      const sharedInvites = entries
        .filter(
          (entry: any) =>
            entry.resourceType !== 'workspace' &&
            !entry.accepted &&
            entry.status !== 'declined',
        )
        .map((entry: any) => ({
          id: entry.id,
          resourceId: entry.resourceId,
          resourceType: entry.resourceType,
          title: entry.title || '',
          permission: entry.permission,
          invitedAt: entry.invitedAt,
        }));

      setGlobalInvites(invites);
      setGlobalRequests(requests);
      setResourceInvites(sharedInvites);

      void LocalEngine.cacheSet(cacheKey, { invites, requests, resourceInvites: sharedInvites });
    } catch (err) {
      console.warn('[WorkspaceTab] Failed to fetch global invites:', err);
    } finally {
      setLoadingGlobalInvites(false);
    }
  }, [user]);

  useEffect(() => {
    void loadGlobalInvitesAndRequests();
  }, [loadGlobalInvitesAndRequests]);

  const handleAcceptGlobalInvite = async (project: any) => {
    if (!project?.$id) return;
    setProcessingInviteId(project.$id);
    try {
      let jwt: string | undefined = undefined;
      try {
        const { account } = await import('@/lib/data');
        const tokenRes = await account.createJWT().catch(() => null);
        jwt = tokenRes?.jwt;
      } catch {}

      await acceptProjectInviteSecure(project.$id, jwt);
      toast.success(`Joined workspace "${project.title}"!`);
      void refreshWorkspaces();
      void loadGlobalInvitesAndRequests();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to accept workspace invite');
    } finally {
      setProcessingInviteId(null);
    }
  };

  const handleDeclineGlobalInvite = async (project: any) => {
    if (!project?.$id || !user?.$id) return;
    setProcessingInviteId(project.$id);
    try {
      await respondToCollaborationInviteSecure({
        resourceType: 'workspace',
        resourceId: project.$id,
        accept: false,
      });
      toast.success(`Declined invite to "${project.title}"`);
      void refreshWorkspaces();
      void loadGlobalInvitesAndRequests();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to decline invite');
    } finally {
      setProcessingInviteId(null);
    }
  };

  const handleCancelGlobalRequest = async (project: any) => {
    if (!project?.$id || !user?.$id) return;
    setProcessingInviteId(project.$id);
    try {
      await ProjectsService.removeCollaborator(project.$id, user.$id);
      toast.success(`Cancelled request for "${project.title}"`);
      void loadGlobalInvitesAndRequests();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to cancel request');
    } finally {
      setProcessingInviteId(null);
    }
  };

  const handleRespondResourceInvite = async (invite: any, accept: boolean) => {
    if (!invite?.resourceId || !user?.$id) return;
    setProcessingInviteId(invite.id);
    try {
      const res = await respondToCollaborationInviteSecure({
        resourceType: invite.resourceType,
        resourceId: invite.resourceId,
        accept,
      });
      if (!res.success) throw new Error(res.error || 'Failed to respond to invite');
      if (accept) {
        toast.success(`Access granted to "${invite.title || 'shared item'}"`);
      } else {
        toast.success('Invite declined');
      }
      void loadGlobalInvitesAndRequests();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to respond to invite');
    } finally {
      setProcessingInviteId(null);
    }
  };

  // Form states initialized optimistically from activeWorkspace
  const [title, setTitle] = useState(activeWorkspace?.title || '');
  const [summary, setSummary] = useState((activeWorkspace as any)?.summary || '');
  const [visibility, setVisibility] = useState<'private' | 'public'>(
    (activeWorkspace as any)?.isPublic ? 'public' : 'private'
  );
  const [status, setStatus] = useState<'active' | 'archived'>('active');

  // Collaborators / Members
  const [collaborators, setCollaborators] = useState<any[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<any[]>([]);
  const [permissionRole, setPermissionRole] = useState<'member' | 'editor' | 'admin' | 'viewer'>('member');
  const [addingMember, setAddingMember] = useState(false);

  // Workspace Keys
  const [pats, setPats] = useState<any[]>([]);
  const [loadingPats, setLoadingPats] = useState(false);
  const [createPatOpen, setCreatePatOpen] = useState(false);

  const loadWorkspacePats = useCallback(async (wsId: string) => {
    setLoadingPats(true);
    try {
      const res = await listPats({ isWorkspace: true, workspaceId: wsId });
      if (res?.success) setPats(res.data || []);
    } catch {
      setPats([]);
    } finally {
      setLoadingPats(false);
    }
  }, []);

  const handleRevokePat = async (patId: string) => {
    try {
      await revokePat(patId);
      toast.success('Agent key revoked');
      if (activeWorkspace?.id) void loadWorkspacePats(activeWorkspace.id);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to revoke agent key');
    }
  };

  const loadWorkspaceDetails = useCallback(async () => {
    if (!activeWorkspace?.id) return;
    if (activeWorkspace.isPersonal) {
      await ProjectsService.ensurePersonalWorkspace().catch((err) => {
        console.warn('[WorkspaceTab] Failed to prepare personal workspace:', err);
      });
    }
    setLoading(true);
    const cacheKey = `ws_details_${activeWorkspace.id}`;

    // Check LocalEngine cache first for 0ms hydration
    try {
      const cached = await LocalEngine.cacheGet<any>(cacheKey);
      if (cached) {
        if (cached.project) {
          setProject(cached.project);
          setTitle(cached.project.title || '');
          setSummary(cached.project.summary || '');
          setVisibility(cached.project.visibility === 'public' || cached.project.isPublic ? 'public' : 'private');
          setStatus(cached.project.status === 'archived' ? 'archived' : 'active');
          if (cached.project.inviteCode) {
            setInviteCode(cached.project.inviteCode);
          }
          if (cached.project.metadata) {
            try {
              const meta = typeof cached.project.metadata === 'string' ? JSON.parse(cached.project.metadata) : cached.project.metadata;
              if (typeof meta?.privacyMode === 'boolean') {
                setPrivacyMode(meta.privacyMode);
              }
            } catch {}
          }
        }
        if (cached.collaborators) {
          setCollaborators(cached.collaborators);
        }
      }
    } catch {}

    if (activeWorkspace.inviteCode) {
      setInviteCode(activeWorkspace.inviteCode);
    }
    if (typeof activeWorkspace.privacyMode === 'boolean') {
      setPrivacyMode(activeWorkspace.privacyMode);
    }

    try {
      const data = await ProjectsService.getProject(activeWorkspace.id);
      let rows: any[] = [];
      if (data) {
        let code = data.inviteCode || activeWorkspace.inviteCode;
        if (!code && isOwnerOrAdmin) {
          // The join link must carry the code the server actually stored.
          const ensured = await ensureWorkspaceInviteCodeSecure(activeWorkspace.id).catch(() => null);
          if (ensured?.inviteCode) {
            code = ensured.inviteCode;
            data.inviteCode = code;
          }
        }
        if (code) setInviteCode(code);
        setProject(data);
        setTitle(data.title || '');
        setSummary(data.summary || '');
        setVisibility(data.visibility === 'public' || data.isPublic ? 'public' : 'private');
        setStatus(data.status === 'archived' ? 'archived' : 'active');
        if (data.metadata) {
          try {
            const meta = typeof data.metadata === 'string' ? JSON.parse(data.metadata) : data.metadata;
            if (typeof meta?.privacyMode === 'boolean') {
              setPrivacyMode(meta.privacyMode);
            }
          } catch {}
        }
      }

      try {
        const res = await ProjectsService.listProjectCollaborators(activeWorkspace.id);
        rows = res?.rows || [];
        setCollaborators(rows);
      } catch {
        rows = [];
        setCollaborators([]);
      }

      // Cache updated payload in LocalEngine
      void LocalEngine.cacheSet(cacheKey, { project: data, collaborators: rows });
    } catch (err: any) {
      toast.error('Failed to load workspace details: ' + (err.message || 'Error'));
    } finally {
      setLoading(false);
    }
  }, [activeWorkspace]);

  const isOwnerOrAdmin = Boolean(
    activeWorkspace?.role === 'owner' ||
    activeWorkspace?.role === 'admin' ||
    activeWorkspace?.ownerId === user?.$id ||
    _project?.ownerId === user?.$id
  );

  const getInviteUrl = useCallback((code?: string) => {
    const activeCode = code || inviteCode || activeWorkspace?.inviteCode || '';
    if (typeof window === 'undefined') return `/workspace/${activeWorkspace.id}/${activeCode}`;
    return `${window.location.origin}/workspace/${activeWorkspace.id}/${activeCode}`;
  }, [activeWorkspace?.id, activeWorkspace?.inviteCode, inviteCode]);

  const handleCopyInviteLink = async () => {
    let code = inviteCode || activeWorkspace?.inviteCode || '';
    if (!code) {
      const ensured = await ensureWorkspaceInviteCodeSecure(activeWorkspace.id).catch((err) => {
        toast.error(err?.message || 'Failed to create invite link');
        return null;
      });
      if (!ensured?.inviteCode) return;
      code = ensured.inviteCode;
      setInviteCode(code);
      if (_project) {
        const updated = { ..._project, inviteCode: code };
        setProject(updated);
        void LocalEngine.cacheSet(`ws_details_${activeWorkspace.id}`, { project: updated, collaborators });
      }
    }
    const url = getInviteUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      toast.success('Workspace invite link copied to clipboard!');
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      toast.error('Failed to copy link to clipboard');
    }
  };

  const handleRotateInviteCode = async () => {
    if (!isOwnerOrAdmin || rotatingInviteCode) return;
    setRotatingInviteCode(true);
    try {
      const result = await ProjectsService.rotateInviteCode(activeWorkspace.id);
      const newCode = result?.inviteCode;
      if (!newCode) throw new Error('Failed to rotate invite link');
      setInviteCode(newCode);
      if (_project) {
        const updated = { ..._project, inviteCode: newCode };
        setProject(updated);
        void LocalEngine.cacheSet(`ws_details_${activeWorkspace.id}`, { project: updated, collaborators });
      }
      toast.success('Invite link rotated! Old link is now expired.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to rotate invite link');
    } finally {
      setRotatingInviteCode(false);
    }
  };

  useEffect(() => {
    if (typeof activeWorkspace?.privacyMode === 'boolean') {
      setPrivacyMode(activeWorkspace.privacyMode);
    }
  }, [activeWorkspace?.id, activeWorkspace?.privacyMode]);

  const handleTogglePrivacyMode = async () => {
    if (!activeWorkspace?.id) return;
    const nextMode = !privacyMode;
    setPrivacyMode(nextMode);
    toast.success(nextMode ? 'Privacy Mode enabled! AI is now disabled for this workspace.' : 'Privacy Mode disabled. AI is enabled.');
    try {
      await updateWorkspacePrivacyMode(activeWorkspace.id, nextMode);
      if (_project) {
        setProject({ ..._project, privacyMode: nextMode });
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update Privacy Mode');
      setPrivacyMode(!nextMode);
    }
  };

  useEffect(() => {
    void loadWorkspaceDetails();
  }, [loadWorkspaceDetails]);

  useEffect(() => {
    if (activeWorkspace?.id) {
      void loadWorkspacePats(activeWorkspace.id);
    } else {
      setPats([]);
    }
  }, [activeWorkspace?.id, loadWorkspacePats]);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || !title.trim()) return;
    setSaving(true);
    try {
      await ProjectsService.updateProject(activeWorkspace.id, {
        title: title.trim(),
        summary: summary.trim(),
        visibility: visibility as any,
        isPublic: visibility === 'public',
        status: status as any,
      });
      toast.success('Workspace updated successfully!');
      void refreshWorkspaces();
      void loadWorkspaceDetails();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update workspace.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || selectedUsers.length === 0) return;
    setAddingMember(true);
    try {
      const role = permissionRole === 'viewer' ? 'viewer' : (permissionRole === 'admin' ? 'admin' : 'member');
      const addPromises = selectedUsers.map((targetUser) => {
        const targetId = targetUser.id || targetUser.userId || targetUser.$id || targetUser.email;
        return ProjectsService.addCollaborator(activeWorkspace.id, targetId, role);
      });
      await Promise.all(addPromises);
      const count = selectedUsers.length;
      toast.success(count === 1 ? `Invitation sent to ${selectedUsers[0].title || selectedUsers[0].displayName || selectedUsers[0].id}` : `${count} invitations sent`);
      setSelectedUsers([]);
      void loadWorkspaceDetails();
    } catch (err: any) {
      toast.error(err.message || 'Failed to send invite');
    } finally {
      setAddingMember(false);
    }
  };

  const handleRemoveMember = async (collabUserId: string) => {
    if (!activeWorkspace?.id) return;
    openDrawer('delete-confirm', {
      title: 'Remove Member?',
      description: 'Are you sure you want to remove this member from the workspace?',
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          await ProjectsService.removeCollaborator(activeWorkspace.id, collabUserId);
          toast.success('Member removed');
          void loadWorkspaceDetails();
        } catch (err: any) {
          toast.error(err.message || 'Failed to remove member');
        }
      }
    });
  };

  const handleArchiveWorkspace = async () => {
    if (!activeWorkspace?.id) return;
    const nextStatus = status === 'active' ? 'archived' : 'active';
    openDrawer('delete-confirm', {
      title: nextStatus === 'archived' ? 'Archive Workspace?' : 'Unarchive Workspace?',
      description: nextStatus === 'archived' 
        ? 'Archiving hides the workspace from active navigation while preserving all objects.'
        : 'Unarchiving restores active navigation for this workspace.',
      confirmLabel: nextStatus === 'archived' ? 'Archive' : 'Unarchive',
      onConfirm: async () => {
        try {
          await ProjectsService.updateProject(activeWorkspace.id, { status: nextStatus });
          setStatus(nextStatus);
          toast.success(`Workspace ${nextStatus}`);
          void refreshWorkspaces();
        } catch (err: any) {
          toast.error(err.message || 'Failed to change archive state');
        }
      }
    });
  };

  const handleDeleteWorkspace = async () => {
    if (!activeWorkspace?.id) return;
    openDrawer('delete-confirm', {
      title: `Purge Workspace "${activeWorkspace.title}"?`,
      description: 'WARNING: This will permanently delete the workspace and detach its linked objects. This action cannot be undone.',
      confirmLabel: 'Purge Workspace',
      onConfirm: async () => {
        try {
          await ProjectsService.deleteProject(activeWorkspace.id, 'detach');
          toast.success('Workspace deleted successfully');
          void refreshWorkspaces();
        } catch (err: any) {
          toast.error(err.message || 'Failed to delete workspace');
        }
      }
    });
  };

  const renderGlobalInvitesSection = () => {
    if (globalInvites.length === 0 && globalRequests.length === 0 && resourceInvites.length === 0) {
      return null;
    }

    return (
      <div className="p-6 md:p-8 rounded-[24px] bg-[#161412] border-2 border-indigo-500/30 shadow-xl space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-base md:text-lg font-black text-white font-clash m-0 flex items-center gap-2">
              <span>Invites & Requests</span>
              {loadingGlobalInvites && <RefreshCw size={14} className="animate-spin text-[#6366F1]" />}
            </h2>
            <p className="text-xs text-white/50 mt-0.5 m-0">
              Agent workspaces and shared objects you have been invited to across the ecosystem
            </p>
          </div>
        </div>

        {/* Pending invitations to individual objects (flows, sessions, notes…) */}
        {resourceInvites.length > 0 && (
          <div className="space-y-3 p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/25">
            <span className="text-xs font-black uppercase tracking-wider text-emerald-300 font-clash flex items-center gap-1.5">
              <UserPlus size={14} />
              Shared With You ({resourceInvites.length})
            </span>

            <div className="space-y-2.5">
              {resourceInvites.map((invite) => {
                const isProcessing = processingInviteId === invite.id;
                return (
                  <div
                    key={invite.id}
                    className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 rounded-xl bg-[#0A0908] border border-emerald-500/20 hover:border-emerald-500/40 transition-colors gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white font-clash">
                          {invite.title || invite.resourceType}
                        </span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                          {invite.resourceType.replace('_', ' ')} · {invite.permission || 'viewer'}
                        </span>
                      </div>
                      <p className="text-xs text-white/50 mt-1 m-0">
                        You were invited to collaborate on this item.
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => void handleRespondResourceInvite(invite, true)}
                        className="px-4 py-2 text-xs font-bold bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-md border border-emerald-400/40 disabled:opacity-50"
                      >
                        {isProcessing ? <RefreshCw size={13} className="animate-spin" /> : <UserCheck size={13} />}
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => void handleRespondResourceInvite(invite, false)}
                        className="px-3 py-2 text-xs font-bold text-white/50 hover:text-red-400 hover:bg-red-500/10 border border-white/10 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Inbound Pending Workspace Invites */}
        {globalInvites.length > 0 && (
          <div className="space-y-3 p-4 rounded-2xl bg-[#6366F1]/10 border border-[#6366F1]/30">
            <span className="text-xs font-black uppercase tracking-wider text-[#818CF8] font-clash flex items-center gap-1.5">
              <UserPlus size={14} />
              Inbound Workspace Invites ({globalInvites.length})
            </span>

            <div className="space-y-2.5">
              {globalInvites.map((proj) => {
                const isProcessing = processingInviteId === proj.$id;
                return (
                  <div
                    key={proj.$id}
                    className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 rounded-xl bg-[#0A0908] border border-[#6366F1]/20 hover:border-[#6366F1]/40 transition-colors gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white font-clash">{proj.title}</span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#6366F1]/20 text-[#818CF8] font-bold">
                          Role: {proj.role || 'Member'}
                        </span>
                      </div>
                      {proj.summary && (
                        <p className="text-xs text-white/50 mt-1 line-clamp-1">{proj.summary}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => handleAcceptGlobalInvite(proj)}
                        className="px-4 py-2 text-xs font-bold bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-md border border-emerald-400/40 disabled:opacity-50"
                      >
                        {isProcessing ? <RefreshCw size={13} className="animate-spin" /> : <UserCheck size={13} />}
                        <span>Accept Agent Workspace</span>
                      </button>

                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => handleDeclineGlobalInvite(proj)}
                        className="px-3 py-2 text-xs font-bold text-white/50 hover:text-red-400 hover:bg-red-500/10 border border-white/10 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* My Sent Join Requests */}
        {globalRequests.length > 0 && (
          <div className="space-y-3 p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20">
            <span className="text-xs font-black uppercase tracking-wider text-amber-400 font-clash flex items-center gap-1.5">
              <Clock size={14} />
              My Sent Join Requests ({globalRequests.length})
            </span>

            <div className="space-y-2.5">
              {globalRequests.map((proj) => {
                const isProcessing = processingInviteId === proj.$id;
                return (
                  <div
                    key={proj.$id}
                    className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 rounded-xl bg-[#0A0908] border border-amber-500/20 hover:border-amber-500/40 transition-colors gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white font-clash">{proj.title}</span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold">
                          Awaiting Admin Approval
                        </span>
                      </div>
                      {proj.summary && (
                        <p className="text-xs text-white/50 mt-1 line-clamp-1">{proj.summary}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => handleCancelGlobalRequest(proj)}
                        className="px-3.5 py-1.5 text-xs font-bold text-white/50 hover:text-red-400 hover:bg-red-500/10 border border-white/10 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                      >
                        Cancel Request
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 w-full max-w-[1440px] font-satoshi">
      {renderGlobalInvitesSection()}

      {/* Overview & Metadata */}
      <div className="p-6 md:p-8 rounded-[24px] bg-[#161412] border-2 border-white/20 shadow-xl space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base md:text-lg font-black text-white font-clash m-0">Agent Workspace Settings</h2>
              {loading && <RefreshCw size={14} className="animate-spin text-[#6366F1]" />}
            </div>
            <p className="text-xs text-white/40 mt-0.5 m-0">Manage details and visibility for &quot;{activeWorkspace.title}&quot;</p>
          </div>
          <span className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider ${
            status === 'active' 
              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
              : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
          }`}>
            {status}
          </span>
        </div>

        <form onSubmit={handleSaveDetails} className="space-y-5">
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono font-bold text-white/60 uppercase tracking-wider">Agent Workspace Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#0A0908] border-2 border-white/15 text-white placeholder:text-white/30 focus:outline-none focus:border-[#6366F1] text-xs font-medium transition-colors"
              placeholder="Agent Workspace Name"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono font-bold text-white/60 uppercase tracking-wider">Description / Summary</label>
            <textarea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={3}
              className="w-full p-3.5 rounded-xl bg-[#0A0908] border-2 border-white/15 text-white placeholder:text-white/30 focus:outline-none focus:border-[#6366F1] text-xs font-medium resize-none transition-colors"
              placeholder="What is this workspace focused on?"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-mono font-bold text-white/60 uppercase tracking-wider">Visibility Mode</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`p-3.5 rounded-xl border-2 text-left flex items-start gap-3 transition-all cursor-pointer ${
                  visibility === 'private'
                    ? 'bg-[#6366F1]/10 border-[#6366F1] text-white shadow-[0_0_12px_rgba(99,102,241,0.25)]'
                    : 'bg-[#0A0908] border-white/15 text-white/60 hover:border-white/30'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-[#6366F1]/15 text-[#818CF8] border border-[#6366F1]/30 grid place-items-center shrink-0">
                  <Lock size={15} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white font-clash">Private</div>
                  <div className="text-[11px] text-white/40 mt-0.5 truncate">Only invited collaborators can access</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`p-3.5 rounded-xl border-2 text-left flex items-start gap-3 transition-all cursor-pointer ${
                  visibility === 'public'
                    ? 'bg-emerald-500/10 border-emerald-500 text-white shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                    : 'bg-[#0A0908] border-white/15 text-white/60 hover:border-white/30'
                }`}
              >
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 grid place-items-center shrink-0">
                  <Globe size={15} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white font-clash">Public</div>
                  <div className="text-[11px] text-white/40 mt-0.5 truncate">Accessible across ecosystem directory</div>
                </div>
              </button>
            </div>
          </div>

          {/* Workspace Appearance */}
          {Boolean(activeWorkspace?.id) && (
            <div className="p-4 sm:p-5 rounded-2xl bg-[#0A0908] border-2 border-white/15 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-9 h-9 rounded-xl border grid place-items-center shrink-0"
                  style={{
                    backgroundColor: `${accentColor || '#6366F1'}26`,
                    borderColor: `${accentColor || '#6366F1'}4D`,
                    color: accentColor || '#818CF8',
                  }}
                >
                  {workspaceIcon && WORKSPACE_ICON_COMPONENTS[workspaceIcon] ? (
                    React.createElement(WORKSPACE_ICON_COMPONENTS[workspaceIcon], { size: 16 })
                  ) : (
                    <Sparkles size={16} />
                  )}
                </div>
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-white font-clash">Agent Workspace Appearance</span>
                  <p className="text-[11px] text-white/40 leading-relaxed m-0 max-w-lg">
                    Tint the sidebar, create button, and presence colors for this workspace.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-mono font-bold text-white/60 uppercase tracking-wider">Accent Color</label>
                <div className="flex flex-wrap items-center gap-2">
                  {WORKSPACE_ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={savingAppearance}
                      onClick={() => void saveAppearance({ accentColor: preset })}
                      aria-label={`Accent ${preset}`}
                      className="w-8 h-8 rounded-full border-2 transition-transform cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: preset,
                        borderColor: accentColor === preset ? '#FFFFFF' : 'transparent',
                        transform: accentColor === preset ? 'scale(1.12)' : undefined,
                      }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-mono font-bold text-white/60 uppercase tracking-wider">Icon</label>
                <div className="flex flex-wrap items-center gap-2">
                  {WORKSPACE_ICON_PRESETS.map((preset) => {
                    const IconComp = WORKSPACE_ICON_COMPONENTS[preset];
                    const selected = workspaceIcon === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={savingAppearance}
                        onClick={() => void saveAppearance({ icon: selected ? undefined : preset })}
                        aria-label={`Icon ${preset}`}
                        className={`w-9 h-9 rounded-xl border grid place-items-center transition-colors cursor-pointer disabled:opacity-50 ${
                          selected
                            ? 'bg-white text-black border-white'
                            : 'bg-white/5 text-white/60 border-white/15 hover:border-white/40'
                        }`}
                      >
                        {IconComp ? <IconComp size={15} /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Workspace Privacy Mode */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#0A0908] border-2 border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className={`w-9 h-9 rounded-xl border grid place-items-center shrink-0 ${
                privacyMode 
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30' 
                  : 'bg-white/5 text-white/40 border-white/15'
              }`}>
                <EyeOff size={16} />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-white font-clash">Agent Workspace Privacy Mode</span>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md font-bold uppercase ${
                    privacyMode 
                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' 
                      : 'bg-white/10 text-white/50 border border-white/10'
                  }`}>
                    {privacyMode ? 'Active (AI Disabled)' : 'Standard'}
                  </span>
                </div>
                <p className="text-[11px] text-white/40 leading-relaxed m-0 max-w-lg">
                  Strictly disables all AI integrations, assistants (including Kylie), and cloud models for this workspace. No workspace ideas or objects enter external models. Offline engines only.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={privacyMode}
              onClick={handleTogglePrivacyMode}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                privacyMode ? 'bg-rose-500' : 'bg-white/20'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  privacyMode ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 h-10 bg-[#6366F1] hover:bg-[#5254E8] text-white font-bold text-xs rounded-xl transition-all disabled:opacity-50 cursor-pointer border-2 border-[#6366F1] shadow-md"
            >
              {saving ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
              <span>{saving ? 'Saving...' : 'Save Agent Workspace Changes'}</span>
            </button>
          </div>
        </form>
      </div>


      {/* Members & Collaborators */}
      <div className="p-6 md:p-8 rounded-[24px] bg-[#161412] border-2 border-white/20 shadow-xl space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="text-base md:text-lg font-black text-white font-clash m-0">Members & Collaborators</h2>
            <p className="text-xs text-white/40 mt-0.5 m-0">View, invite, and manage collaborators with access to this workspace</p>
          </div>
          <button
            type="button"
            onClick={() => {
              openDrawer('share-note', {
                resourceType: 'project',
                resourceId: activeWorkspace.id,
                resourceTitle: activeWorkspace.title,
                onShared: () => { void loadWorkspaceDetails(); },
              });
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white text-xs font-bold transition-all cursor-pointer border-2 border-[#6366F1] shadow-md"
          >
            <UserPlus size={13} />
            <span>Manage & Invite</span>
          </button>
        </div>

        {/* Workspace Invite Link */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[#0A0908] border-2 border-white/15 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#6366F1]/15 text-[#818CF8] border border-[#6366F1]/30 grid place-items-center shrink-0">
                <Link2 size={15} />
              </div>
              <div>
                <div className="text-xs font-bold text-white font-clash flex items-center gap-2">
                  <span>Agent Workspace Invite Link</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold uppercase">
                    Auto-Join
                  </span>
                </div>
                <p className="text-[11px] text-white/40 mt-0.5 m-0">
                  Anyone visiting this link automatically joins as a member with read &amp; write access.
                </p>
              </div>
            </div>

            {isOwnerOrAdmin && (
              <button
                type="button"
                onClick={handleRotateInviteCode}
                disabled={rotatingInviteCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white text-[11px] font-bold transition-all border border-white/10 cursor-pointer disabled:opacity-50"
                title="Invalidate current link and generate a new invite code"
              >
                <RotateCcw size={12} className={rotatingInviteCode ? 'animate-spin' : ''} />
                <span>Rotate Link</span>
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                readOnly
                value={getInviteUrl()}
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="w-full h-10 px-3.5 rounded-xl bg-[#161412] border border-white/15 text-white/80 text-xs font-mono font-medium focus:outline-none focus:border-[#6366F1] transition-colors select-all truncate"
              />
            </div>
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white text-xs font-bold transition-all cursor-pointer border-2 border-[#6366F1] shadow-md shrink-0 active:scale-95"
            >
              {copiedInvite ? (
                <>
                  <Check size={14} className="text-white" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy size={14} />
                  <span>Copy Link</span>
                </>
              )}
            </button>
          </div>
        </div>

        <form onSubmit={handleAddMember} className="p-4 rounded-2xl bg-[#0A0908] border-2 border-white/15 space-y-4">
          <UserSearch
            label="SEARCH AND SELECT USERS TO INVITE"
            placeholder="Search by username, display name, or email..."
            selectedUsers={selectedUsers}
            onSelect={(newUser) => setSelectedUsers([...selectedUsers, newUser])}
            onRemove={(id) => setSelectedUsers(selectedUsers.filter((u) => u.id !== id))}
            multiple={true}
            excludeIds={[user?.$id, ...collaborators.map(c => c.userId || c.entityId || c.$id)].filter(Boolean)}
          />

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono font-bold text-white/60 uppercase tracking-wider">Access Role:</span>
              <select
                value={permissionRole}
                onChange={(e: any) => setPermissionRole(e.target.value)}
                className="h-9 px-3 rounded-xl bg-[#161412] border border-white/15 text-white text-xs font-bold focus:outline-none focus:border-[#6366F1]"
              >
                <option value="member">Editor / Member</option>
                <option value="viewer">Viewer (Read Only)</option>
                <option value="admin">Admin (Full Access)</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={addingMember || selectedUsers.length === 0}
              className="px-4 h-9 bg-[#6366F1] hover:bg-[#5254E8] text-white text-xs font-bold rounded-xl transition-all disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer border-2 border-[#6366F1] shadow-md shrink-0"
            >
              <UserPlus size={13} />
              <span>{addingMember ? 'Sending Invites...' : `Send ${selectedUsers.length > 1 ? `${selectedUsers.length} Invites` : 'Invite'}`}</span>
            </button>
          </div>
        </form>

        {/* Collaborators Subsections: Join Requests, Pending Invites, Active Members */}
        {(() => {
          const joinRequests = collaborators.filter((c) => c.status === 'requested');
          const pendingInvites = collaborators.filter((c) => c.status === 'pending');
          const activeMembers = collaborators.filter((c) => c.status === 'accepted' || (!c.status && c.accepted !== false));

          return (
            <div className="space-y-4">
              {/* 1. Inbound Join Requests */}
              {joinRequests.length > 0 && (
                <div className="space-y-3 p-4 rounded-2xl bg-amber-500/5 border border-amber-500/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-amber-400 font-clash flex items-center gap-1.5">
                      <Clock size={13} />
                      Pending Join Requests ({joinRequests.length})
                    </span>
                    <span className="text-[11px] text-amber-400/70 font-mono">Requires Admin Approval</span>
                  </div>
                  <div className="space-y-2.5">
                    {joinRequests.map((c) => (
                      <div key={c.$id || c.userId} className="flex items-center justify-between p-4 rounded-xl bg-[#0A0908] border border-amber-500/25 hover:border-amber-500/40 transition-colors gap-4">
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <IdentityAvatar
                            fileId={c.avatar || c.profilePicId || null}
                            alt={c.displayName || c.username || c.userId}
                            fallback={(c.displayName || c.username || c.userId || '?').charAt(0).toUpperCase()}
                            size={40}
                            userId={c.userId || c.$id}
                            displayName={c.displayName}
                            username={c.username}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-white font-satoshi truncate">
                              {c.displayName || (c.username ? `@${c.username}` : c.userId)}
                            </div>
                            {c.username && c.displayName && (
                              <div className="text-xs text-white/50 font-mono truncate">
                                @{c.username}
                              </div>
                            )}
                            <div className="text-[11px] text-amber-400/80 font-mono mt-0.5">Requested to join this workspace</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              openDrawer('project-join-request-confirm', {
                                action: 'grant',
                                requesterName: c.displayName || c.username || c.userId,
                                projectName: activeWorkspace.title,
                                onConfirm: async (role?: string) => {
                                  const validRole = (role === 'admin' || role === 'editor' || role === 'viewer') ? role : 'viewer';
                                  await ProjectsService.approveJoinRequest(activeWorkspace.id, c.userId, validRole);
                                  toast.success(`Access granted to ${c.displayName || c.username || c.userId}`);
                                  void loadWorkspaceDetails();
                                },
                              });
                            }}
                            className="px-3.5 py-1.5 text-xs font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
                          >
                            <UserCheck size={13} />
                            <span>Approve</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              openDrawer('project-join-request-confirm', {
                                action: 'deny',
                                requesterName: c.displayName || c.username || c.userId,
                                projectName: activeWorkspace.title,
                                onConfirm: async () => {
                                  await ProjectsService.removeCollaborator(activeWorkspace.id, c.userId);
                                  toast.success(`Request denied`);
                                  void loadWorkspaceDetails();
                                },
                              });
                            }}
                            className="p-2 text-white/40 hover:text-red-400 hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                            title="Deny Request"
                          >
                            <UserMinus size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. Outbound Pending Invites */}
              {pendingInvites.length > 0 && (
                <div className="space-y-3 p-4 rounded-2xl bg-[#6366F1]/5 border border-[#6366F1]/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-[#818CF8] font-clash flex items-center gap-1.5">
                      <Clock size={13} />
                      Pending Outbound Invites ({pendingInvites.length})
                    </span>
                    <span className="text-[11px] text-white/50 font-mono">Awaiting User Acceptance</span>
                  </div>
                  <div className="space-y-2.5">
                    {pendingInvites.map((c) => (
                      <div key={c.$id || c.userId} className="flex items-center justify-between p-4 rounded-xl bg-[#0A0908] border border-white/15 hover:border-white/30 transition-colors gap-4">
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <IdentityAvatar
                            fileId={c.avatar || c.profilePicId || null}
                            alt={c.displayName || c.username || c.userId}
                            fallback={(c.displayName || c.username || c.userId || '?').charAt(0).toUpperCase()}
                            size={40}
                            userId={c.userId || c.$id}
                            displayName={c.displayName}
                            username={c.username}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-white font-satoshi truncate">{c.displayName || (c.username ? `@${c.username}` : c.userId)}</div>
                            {c.username && c.displayName && (
                              <div className="text-xs text-white/50 font-mono truncate">@{c.username}</div>
                            )}
                            <div className="text-[11px] text-[#818CF8] uppercase font-mono font-bold mt-0.5">Role: {c.permissionLevel || c.permission || 'Member'}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(c.userId)}
                            className="px-3 py-1.5 text-xs font-bold text-white/60 hover:text-red-400 hover:bg-red-500/10 border border-white/10 hover:border-red-500/30 rounded-xl transition-colors cursor-pointer"
                            title="Cancel Invite"
                          >
                            Cancel Invite
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Active Workspace Members */}
              <div className="space-y-2.5">
                {activeMembers.length === 0 && joinRequests.length === 0 && pendingInvites.length === 0 ? (
                  <div className="p-5 text-center text-xs text-white/40 rounded-xl bg-[#0A0908] border-2 border-white/15">
                    No additional collaborators registered. You are the sole workspace owner.
                  </div>
                ) : (
                  activeMembers.map((c) => (
                    <div key={c.$id || c.entityId || c.userId} className="flex items-center justify-between p-4 rounded-xl bg-[#0A0908] border-2 border-white/15 hover:border-white/30 transition-colors gap-4">
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <IdentityAvatar
                          fileId={c.avatar || c.profilePicId || null}
                          alt={c.displayName || c.username || c.userId || c.entityId}
                          fallback={(c.displayName || c.username || c.userId || c.entityId || '?').charAt(0).toUpperCase()}
                          size={40}
                          userId={c.userId || c.entityId || c.$id}
                          displayName={c.displayName}
                          username={c.username}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-white font-satoshi truncate">{c.displayName || (c.username ? `@${c.username}` : (c.userId || c.entityId))}</div>
                          {c.username && c.displayName && (
                            <div className="text-xs text-white/50 font-mono truncate">@{c.username}</div>
                          )}
                          <div className="text-[11px] text-[#818CF8] uppercase font-mono font-bold mt-0.5">{c.permissionLevel || c.role || c.permission || 'Member'}</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            openDrawer('share-note', {
                              resourceType: 'project',
                              resourceId: activeWorkspace.id,
                              resourceTitle: activeWorkspace.title,
                              initialCollaborator: {
                                userId: c.userId || c.entityId,
                                username: c.username || c.userId || c.entityId,
                                displayName: c.displayName || c.userId || c.entityId,
                                avatar: c.avatar || null,
                                permissionLevel: c.permissionLevel || (c.permission === 'admin' ? 'admin' : (c.permission === 'write' ? 'editor' : 'viewer')),
                              },
                              onShared: () => { void loadWorkspaceDetails(); },
                            });
                          }}
                          className="px-3 py-1.5 text-xs text-[#818CF8] hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer font-bold border border-[#6366F1]/30"
                          title="Edit Access Level"
                        >
                          Edit Access
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(c.userId || c.entityId)}
                          className="p-2 text-white/40 hover:text-red-400 hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                          title="Remove Member"
                        >
                          <UserMinus size={15} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Workspace Keys */}
      <div className="p-6 md:p-8 rounded-[24px] bg-[#161412] border-2 border-white/20 shadow-xl space-y-5">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-base md:text-lg font-black text-white font-clash m-0">Agent Keys</h2>
            <p className="text-xs text-white/40 mt-0.5 m-0">Agent keys scoped exclusively to this agent workspace</p>
          </div>
          <button
            type="button"
            onClick={() => setCreatePatOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white text-xs font-bold transition-all cursor-pointer border-2 border-[#6366F1] shadow-md"
          >
            <Plus size={13} />
            <span>Create Agent Key</span>
          </button>
        </div>

        {loadingPats ? (
          <div className="py-6 flex justify-center text-white/40 text-xs">
            <RefreshCw size={16} className="animate-spin text-[#6366F1] mr-2" /> Loading agent keys...
          </div>
        ) : pats.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#0A0908] border-2 border-dashed border-white/15 text-center">
            <KeyRound className="h-6 w-6 text-white/20 mx-auto mb-2" />
            <p className="text-xs font-bold text-white/70 m-0">No agent keys yet</p>
            <p className="text-xs text-white/40 mt-1 m-0">Create an agent key to interact with this agent workspace via the API</p>
          </div>
        ) : (
          <div className="space-y-2">
            {pats.map((p) => (
              <div key={p.id} className="flex items-center justify-between p-3.5 rounded-xl bg-[#0A0908] border-2 border-white/15 hover:border-white/30 transition-colors gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-bold text-white font-clash m-0 truncate">{p.name}</p>
                    <span className={`text-[9px] font-mono font-bold uppercase px-2 py-0.2 rounded ${
                      p.status === 'active'
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                        : 'bg-white/10 text-white/40 border border-white/10'
                    }`}>
                      {p.status}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#818CF8] mt-0.5 m-0 truncate">
                    kyl_pat_{p.tokenPrefix}_...
                  </p>
                </div>
                {p.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => handleRevokePat(p.id)}
                    className="shrink-0 p-1.5 text-white/40 hover:text-red-400 hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
                    title="Revoke agent key"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <CreatePatDrawer
        open={createPatOpen}
        onClose={() => setCreatePatOpen(false)}
        onCreated={() => { if (activeWorkspace?.id) void loadWorkspacePats(activeWorkspace.id); }}
        isWorkspace={true}
        workspaceId={activeWorkspace?.id}
      />

      {!isPersonalWorkspace && (
        <div className="p-6 md:p-8 rounded-[24px] bg-[#161412] border-2 border-red-500/40 space-y-4 shadow-xl">
          <div className="flex items-center gap-2 text-red-400">
            <AlertTriangle size={16} />
            <h2 className="text-base font-bold font-clash m-0">Danger Zone</h2>
          </div>
          <p className="text-xs text-white/60 m-0">Archive or permanently purge this workspace and detach objects.</p>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={handleArchiveWorkspace}
              className="flex-1 h-10 border-2 border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 font-bold text-xs rounded-xl transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Archive size={14} />
              <span>{status === 'active' ? 'Archive Workspace' : 'Restore Workspace'}</span>
            </button>

            <button
              type="button"
              onClick={handleDeleteWorkspace}
              className="flex-1 h-10 border-2 border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-400 font-bold text-xs rounded-xl transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Trash2 size={14} />
              <span>Purge Workspace</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
