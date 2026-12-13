'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { storage, deleteCredential, updateCredential } from '@/lib/data';
import { sealRowFields } from '@/lib/api/vault-crypto';
import ProjectLinker from '@/components/projects/ProjectLinker';
type Credentials = any;
import { useSudo } from '@/context/SudoContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  ArrowLeft,
  X,
  Eye,
  EyeOff,
  Globe,
  ExternalLink,
  Folder,
  Share2,
  Lock,
  Tag as TagIcon,
  Trash2,
  Info,
  Copy,
  Check,
  FileCode2,
  Sparkles,
  Pencil,
  Plus,
  Loader2,
} from 'lucide-react';
import { buildCredentialShareUrl } from '@/lib/share/vault-share';
import { toggleResourcePublicGuest } from '@/lib/actions/client-ops';
import { SyncStatusDot, SyncStatusLabel } from '@/components/ui/SyncStatusDot';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { looksEncrypted } from '@/lib/masterpass-crypto';
import {
  normalizeCustomFields,
  formatEnvText,
  extractRecoveryCodes,
  measureEnvFieldsJson,
  ENV_CUSTOM_FIELDS_SOFT_MAX_CHARS,
  type EnvField,
} from '@/lib/vault/parse-env';
import toast from 'react-hot-toast';

const labelClass =
  'text-[0.72rem] font-bold text-white tracking-[0.08em] uppercase font-satoshi';

const VAULT_SEAL_FIELDS = [
  'name',
  'username',
  'password',
  'url',
  'notes',
  'customFields',
  'cardNumber',
  'cardholderName',
  'cardExpiry',
  'cardCVV',
  'cardPIN',
] as const;

/**
 * Inline editor for one vault value. Editing is explicit: clicking the value
 * opens the draft, and nothing is sealed until the Apply button (or Enter).
 * Copy stays a separate icon so editing never steals the copy affordance.
 */
function EditableField({
  value,
  display,
  multiline = false,
  inputType = 'text',
  className = '',
  ariaLabel = 'Edit value',
  onCopy,
  isCopied = false,
  onSave,
  onStartBlocked,
}: {
  value: string;
  display?: React.ReactNode;
  multiline?: boolean;
  inputType?: 'text' | 'url' | 'password';
  className?: string;
  ariaLabel?: string;
  onCopy?: () => void;
  isCopied?: boolean;
  onSave: (next: string) => Promise<boolean>;
  onStartBlocked?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (el instanceof HTMLInputElement) el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  const start = () => {
    if (onStartBlocked) {
      onStartBlocked();
      return;
    }
    setDraft(value);
    setEditing(true);
  };

  const commit = async () => {
    if (savingRef.current) return;
    if (draft === value) {
      setEditing(false);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const ok = await onSave(draft);
      if (ok) setEditing(false);
    } catch (err: any) {
      toast.error(err?.message || 'Could not save.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <div className="rounded-xl bg-black border border-[#6366F1]/60 p-2.5 flex flex-col gap-2">
        {multiline ? (
          <textarea
            ref={(el) => {
              inputRef.current = el;
            }}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setEditing(false);
              }
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void commit();
              }
            }}
            rows={3}
            aria-label={ariaLabel}
            className="w-full resize-y min-h-[72px] bg-transparent border-0 outline-none font-mono text-xs text-white break-all"
          />
        ) : (
          <input
            ref={(el) => {
              inputRef.current = el;
            }}
            type={inputType}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void commit();
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setEditing(false);
              }
            }}
            aria-label={ariaLabel}
            className="w-full bg-transparent border-0 outline-none font-mono text-sm text-white break-all"
          />
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-white/40 font-satoshi">
            {multiline ? 'Ctrl/⌘ + Enter to apply' : 'Enter to apply'}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={saving}
              aria-label="Cancel edit"
              className="px-2.5 py-1.5 rounded-lg border border-white/20 text-white/70 hover:text-white hover:border-white/40 text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void commit()}
              disabled={saving}
              aria-label="Confirm edit"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#6366F1] hover:bg-[#5254E8] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              Apply
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a,button')) return;
        start();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !(e.target as HTMLElement).closest('a,button')) {
          e.preventDefault();
          start();
        }
      }}
      title="Click to edit"
      aria-label={ariaLabel}
      className={`relative group p-3.5 rounded-xl bg-black border font-mono text-sm text-white break-all transition-colors cursor-pointer hover:border-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
        isCopied ? 'border-[#10B981]' : 'border-white/20'
      } ${className}`}
    >
      {display ?? (value || <span className="text-white/40">Empty — click to add</span>)}
      <span className="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        {onCopy && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCopy();
            }}
            aria-label="Copy value"
            title="Copy"
            className="p-1 rounded-md bg-black text-white hover:bg-white/10 cursor-pointer"
          >
            {isCopied ? (
              <Check className="w-3.5 h-3.5 text-[#10B981]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        )}
        <span className="p-1 rounded-md bg-black text-white/70" aria-hidden="true">
          <Pencil className="w-3.5 h-3.5" />
        </span>
      </span>
    </div>
  );
}

export default function CredentialDetail({
  credential,
  onClose,
  isMobile,
  inline = false,
}: {
  credential: Credentials;
  onClose: () => void;
  isMobile: boolean;
  inline?: boolean;
}) {
  const [liveCredential, setLiveCredential] = useState<Credentials>(credential);
  const [showPassword, setShowPassword] = useState(false);
  const [showProjectLinker, setShowProjectLinker] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(!!credential.isPublic);
  const [isVaultUnlockedState, setIsVaultUnlockedState] = useState(() => {
    try {
      const { masterPassCrypto } = require('@/lib/masterpass-crypto');
      const { ecosystemSecurity } = require('@/lib/ecosystem/security');
      return !!(ecosystemSecurity?.status?.isUnlocked || masterPassCrypto.isVaultUnlocked());
    } catch {
      return false;
    }
  });
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [editingCustomIndex, setEditingCustomIndex] = useState<number | null>(null);
  const [customLabelDraft, setCustomLabelDraft] = useState('');
  const [customValueDraft, setCustomValueDraft] = useState('');
  const [addingField, setAddingField] = useState(false);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldValue, setNewFieldValue] = useState('');
  const titleBusyRef = useRef(false);
  const titleCancelRef = useRef(false);

  const { requestSudo } = useSudo();
  const { open: openUnified } = useUnifiedDrawer();
  const { activeWorkspace } = useWorkspace();

  const requestUnlockForEdit = useCallback(() => {
    requestSudo({
      onSuccess: () => {
        setIsVaultUnlockedState(true);
        toast('Vault unlocked. Click the value again to edit it.');
      },
    });
  }, [requestSudo]);

  useEffect(() => {
    const syncUnlock = () => {
      try {
        const { masterPassCrypto } = require('@/lib/masterpass-crypto');
        const { ecosystemSecurity } = require('@/lib/ecosystem/security');
        setIsVaultUnlockedState(!!(ecosystemSecurity?.status?.isUnlocked || masterPassCrypto.isVaultUnlocked()));
      } catch {}
    };
    const onUnlock = () => setIsVaultUnlockedState(true);
    const onLock = () => setIsVaultUnlockedState(false);
    window.addEventListener('vault-unlocked', onUnlock);
    window.addEventListener('kylrix:vault-unlocked', onUnlock);
    window.addEventListener('vault-locked', onLock);
    syncUnlock();
    return () => {
      window.removeEventListener('vault-unlocked', onUnlock);
      window.removeEventListener('kylrix:vault-unlocked', onUnlock);
      window.removeEventListener('vault-locked', onLock);
    };
  }, []);

  useEffect(() => {
    setLiveCredential(credential);
    let isCancelled = false;

    const decryptAllFields = async () => {
      try {
        const isAgentic = Boolean(activeWorkspace?.isAgentic || (credential as any).isAgentic);
        const isShared = Boolean(
          activeWorkspace && !activeWorkspace.isPersonal && activeWorkspace.isShared,
        );

        if (!isVaultUnlockedState && !isAgentic) {
          if (!isCancelled) setLiveCredential(credential);
          return;
        }

        const { unwrapCredentialDek, decryptCredentialField } = await import('@/lib/vault/credential-decrypt');
        // Card fields are never displayed, but a later edit re-seals the row;
        // decrypting them here keeps them from being left behind as ciphertext.
        const fieldsToDecrypt = [
          'name',
          'username',
          'password',
          'url',
          'notes',
          'customFields',
          'cardNumber',
          'cardholderName',
          'cardExpiry',
          'cardCVV',
          'cardPIN',
        ];
        const updated = { ...credential };
        let changed = false;

        if (!isAgentic && !isShared) {
          const dekKey = await unwrapCredentialDek(credential.dek, activeWorkspace);

          for (const field of fieldsToDecrypt) {
            const val = (credential as any)[field];
            if (val && typeof val === 'string' && val.trim().length > 0) {
              if (!looksEncrypted(val)) {
                (updated as any)[field] = val;
                continue;
              }
              try {
                const plain = await decryptCredentialField(val, dekKey, activeWorkspace);
                if (plain && plain !== val) {
                  (updated as any)[field] = plain;
                  changed = true;
                }
              } catch (fieldErr) {
                console.warn(`[CredentialDetail] Failed to decrypt field ${field}:`, fieldErr);
              }
            }
          }

          if (changed && !isCancelled) setLiveCredential(updated);
          else if (!changed && !isCancelled) setLiveCredential(credential);
          return;
        }

        const dekKey = await unwrapCredentialDek(credential.dek, activeWorkspace);

        for (const field of fieldsToDecrypt) {
          const val = (credential as any)[field];
          if (val && typeof val === 'string' && val.trim().length > 0) {
            if (!looksEncrypted(val)) {
              (updated as any)[field] = val;
              continue;
            }
            try {
              const plain = await decryptCredentialField(val, dekKey, activeWorkspace);
              if (plain && plain !== val) {
                (updated as any)[field] = plain;
                changed = true;
              }
            } catch {}
          }
        }

        if (changed && !isCancelled) setLiveCredential(updated);
        else if (!changed && !isCancelled) setLiveCredential(credential);
      } catch (e) {
        console.error('[CredentialDetail] Decryption error:', e);
      }
    };

    void decryptAllFields();
    return () => {
      isCancelled = true;
    };
  }, [credential, activeWorkspace, isVaultUnlockedState]);

  const handleShareLink = useCallback(async () => {
    try {
      if (!isPublic) {
        const res = await toggleResourcePublicGuest({
          resourceType: 'credential',
          resourceId: credential.$id,
          mode: 'publish',
        });
        if (!res?.success) {
          toast.error('Failed to make credential public for sharing.');
          return;
        }
        setIsPublic(true);
        if (credential) credential.isPublic = true;
      }

      const fullUrl = await buildCredentialShareUrl({
        ...(credential as any),
        ...(liveCredential as any),
        dek: (credential as any).dek,
      });
      await navigator.clipboard.writeText(fullUrl);
      toast.success('Public sharing link copied.');
    } catch (err: any) {
      toast.error('Failed to copy share link: ' + err.message);
    }
  }, [credential, isPublic, liveCredential]);

  const handleCopy = async (
    textToCopy: string | null | undefined,
    field: string,
    successMessage = 'Copied',
  ) => {
    if (!textToCopy) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = textToCopy;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopied(field);
      toast.success(successMessage);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      toast.error('Failed to copy');
    }
  };

  // BUGFIX: parse decrypted liveCredential, not encrypted prop
  const customFields = useMemo(
    () => normalizeCustomFields(liveCredential.customFields),
    [liveCredential.customFields],
  );

  /**
   * Seals a partial edit back onto the same row (same DEK when it can still be
   * unwrapped). Plaintext only lives in component state; the cache and server
   * keep ciphertext. Values the vault could not decrypt are never re-sealed.
   */
  const persistVaultFields = useCallback(
    async (patch: {
      name?: string;
      username?: string;
      password?: string;
      url?: string;
      notes?: string;
      fields?: EnvField[];
    }): Promise<boolean> => {
      const { ecosystemSecurity } = await import('@/lib/ecosystem/security');
      const masterKey = ecosystemSecurity.getMasterKey();
      if (!masterKey) {
        requestUnlockForEdit();
        return false;
      }

      const nextFields = patch.fields ?? normalizeCustomFields(liveCredential.customFields);
      if (nextFields.length > 0 && measureEnvFieldsJson(nextFields) > ENV_CUSTOM_FIELDS_SOFT_MAX_CHARS) {
        toast.error('These fields are too large. Split them into smaller secrets.');
        return false;
      }

      // If the field bundle could not be decrypted, leave the column untouched
      // instead of writing an empty array over it.
      const rawFields = liveCredential.customFields;
      const fieldsLocked =
        typeof rawFields === 'string' && rawFields.trim().length > 0 && looksEncrypted(rawFields);
      if (fieldsLocked && patch.fields) {
        requestUnlockForEdit();
        return false;
      }

      const rawMasterKey = new Uint8Array(await crypto.subtle.exportKey('raw', masterKey));
      const plain: Record<string, string> = {
        name: patch.name ?? (liveCredential.name || ''),
        username: patch.username ?? (liveCredential.username || ''),
        password: patch.password ?? (liveCredential.password || ''),
        url: patch.url ?? (liveCredential.url || ''),
        notes: patch.notes ?? (liveCredential.notes || ''),
        customFields: nextFields.length > 0 ? JSON.stringify(nextFields) : '',
        cardNumber: liveCredential.cardNumber || '',
        cardholderName: liveCredential.cardholderName || '',
        cardExpiry: liveCredential.cardExpiry || '',
        cardCVV: liveCredential.cardCVV || '',
        cardPIN: liveCredential.cardPIN || '',
      };

      const payload: Record<string, string> = {};
      for (const [key, val] of Object.entries(plain)) {
        if (key === 'customFields' && fieldsLocked) continue;
        if (looksEncrypted(val)) continue;
        payload[key] = val;
      }

      try {
        const { encryptedFields, wrappedDek } = await sealRowFields(
          payload,
          VAULT_SEAL_FIELDS,
          rawMasterKey,
          credential.dek,
        );

        const data: Record<string, unknown> = {
          storageVersion: 2,
          dek: wrappedDek,
        };
        for (const field of VAULT_SEAL_FIELDS) {
          if (field in encryptedFields) data[field] = encryptedFields[field];
        }

        await updateCredential(credential.$id, data);

        setLiveCredential((prev: any) => ({
          ...prev,
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.username !== undefined ? { username: patch.username } : {}),
          ...(patch.password !== undefined ? { password: patch.password } : {}),
          ...(patch.url !== undefined ? { url: patch.url } : {}),
          ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
          ...(patch.fields ? { customFields: JSON.stringify(patch.fields) } : {}),
        }));

        window.dispatchEvent(
          new CustomEvent('kylrix:credential-updated', { detail: { id: credential.$id } }),
        );
        toast.success('Saved');
        return true;
      } catch (err: any) {
        toast.error(err?.message || 'Could not save this secret.');
        return false;
      }
    },
    [credential, liveCredential, requestUnlockForEdit],
  );

  const startTitleEdit = () => {
    if (looksEncrypted(liveCredential.name)) {
      requestUnlockForEdit();
      return;
    }
    setTitleDraft(liveCredential.name || '');
    setEditingTitle(true);
  };

  const commitTitle = async () => {
    if (titleBusyRef.current) return;
    if (titleCancelRef.current) {
      titleCancelRef.current = false;
      setEditingTitle(false);
      return;
    }
    const next = titleDraft.trim();
    if (!next) {
      toast.error('Title cannot be empty.');
      setEditingTitle(false);
      return;
    }
    if (next === (liveCredential.name || '').trim()) {
      setEditingTitle(false);
      return;
    }
    titleBusyRef.current = true;
    try {
      const ok = await persistVaultFields({ name: next });
      if (ok) setEditingTitle(false);
    } finally {
      titleBusyRef.current = false;
    }
  };

  const beginCustomEdit = (index: number, field: EnvField) => {
    if (looksEncrypted(liveCredential.name)) {
      requestUnlockForEdit();
      return;
    }
    setEditingCustomIndex(index);
    setCustomLabelDraft(field.label);
    setCustomValueDraft(field.value);
  };

  const commitCustomEdit = async (index: number) => {
    const label = customLabelDraft.trim();
    if (!label) {
      toast.error('Give this field a name.');
      return;
    }
    const next = customFields.map((field, i) =>
      i === index ? { ...field, label, value: customValueDraft } : field,
    );
    const ok = await persistVaultFields({ fields: next });
    if (ok) setEditingCustomIndex(null);
  };

  const beginAddField = () => {
    if (looksEncrypted(liveCredential.name)) {
      requestUnlockForEdit();
      return;
    }
    setAddingField(true);
  };

  const commitAddField = async () => {
    const label = newFieldLabel.trim();
    if (!label) {
      toast.error('Give this field a name.');
      return;
    }
    const next = [
      ...customFields,
      { id: `cf-${Date.now()}`, label, value: newFieldValue },
    ];
    const ok = await persistVaultFields({ fields: next });
    if (ok) {
      setAddingField(false);
      setNewFieldLabel('');
      setNewFieldValue('');
    }
  };

  const handleCopyAllEnvs = () => {
    if (!customFields.length) {
      toast.error('No variables to copy');
      return;
    }
    const envText = formatEnvText(customFields);
    handleCopy(envText, 'all-envs', 'Copied .env');
  };

  if (!credential) return null;

  const isEnv =
    Boolean(liveCredential.isEnv) ||
    (customFields.length > 0 && !liveCredential.password && !liveCredential.username);

  let attachments: any[] = [];
  try {
    if (liveCredential.attachments) {
      attachments = JSON.parse(liveCredential.attachments as string);
    }
  } catch {
    attachments = [];
  }

  const formatDate = (dateString: string) => {
    if (!dateString) return null;
    try {
      return new Date(dateString).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateString;
    }
  };

  const getFaviconUrl = (url: string) => {
    if (!url) return null;
    try {
      return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=64`;
    } catch {
      return null;
    }
  };

  const faviconUrl = getFaviconUrl(liveCredential.url || '');
  const shortId = liveCredential.$id
    ? `${liveCredential.$id.slice(0, 6)}…${liveCredential.$id.slice(-4)}`
    : '';

  const content = (
    <div
      className={`h-full flex flex-col ${inline ? 'bg-transparent' : 'bg-[#161412]'} w-full min-h-0 text-white`}
    >
      <div className="px-5 py-4 flex flex-col gap-2.5 shrink-0 bg-[#161412]">
        <div className="flex items-center justify-between min-w-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label={isMobile ? 'Back' : 'Close'}
              className="p-2 rounded-full bg-black border border-white/20 text-white hover:border-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors shrink-0"
              title={isMobile ? 'Back' : 'Close'}
            >
              {isMobile ? <ArrowLeft className="w-4 h-4" /> : <X className="w-4 h-4" />}
            </button>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black border border-[#10B981]/40 text-[0.65rem] font-bold text-white uppercase tracking-wider font-satoshi shrink-0">
              {isEnv ? <FileCode2 className="w-3 h-3 text-[#10B981]" /> : <Lock className="w-3 h-3 text-[#10B981]" />}
              <span>{isEnv ? 'Env' : 'Secret'}</span>
            </span>
            {liveCredential.$id && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopy(liveCredential.$id, 'header-id');
                }}
                aria-label={copied === 'header-id' ? 'Copied ID' : 'Copy full ID'}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border font-mono text-[0.65rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors shrink-0 ${
                  copied === 'header-id'
                    ? 'bg-black border-[#10B981] text-white'
                    : 'bg-black border-white/20 text-white hover:border-white/40'
                }`}
                title="Copy full ID"
              >
                {copied === 'header-id' ? (
                  <Check className="w-2.5 h-2.5 text-[#10B981]" />
                ) : (
                  <Copy className="w-2.5 h-2.5" />
                )}
                <span className="tracking-tight">{shortId}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent('kylrix:open-sidekick', {
                    detail: {
                      type: 'credential',
                      id: liveCredential.$id,
                      title: liveCredential.name || 'Secret',
                      content: liveCredential.notes || '',
                    },
                  })
                );
              }}
              aria-label="Sidekick Companion"
              className="p-2 rounded-xl text-purple-400 bg-purple-500/15 border border-purple-500/25 hover:bg-purple-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/50 transition-colors cursor-pointer"
              title="Sidekick Companion"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            {isEnv && customFields.length > 0 && (
              <button
                type="button"
                onClick={handleCopyAllEnvs}
                aria-label={copied === 'all-envs' ? 'Copied .env' : 'Copy .env'}
                className={`p-2 rounded-xl border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/50 transition-colors ${
                  copied === 'all-envs'
                    ? 'text-[#10B981] bg-black border-[#10B981]'
                    : 'text-white bg-black border-white/20 hover:border-white/40'
                }`}
                title={copied === 'all-envs' ? 'Copied .env' : 'Copy .env'}
              >
                {copied === 'all-envs' ? (
                  <Check className="w-4 h-4 text-[#10B981]" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleShareLink}
              aria-label={isPublic ? 'Copy share link' : 'Publish & share'}
              className={`p-2 rounded-xl border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors ${
                isPublic
                  ? 'text-white bg-black border-[#10B981]/50'
                  : 'text-white bg-black border-white/20 hover:border-white/40'
              }`}
              title={isPublic ? 'Copy share link' : 'Publish & share'}
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowProjectLinker(true)}
              aria-label="Link project"
              className="p-2 rounded-xl text-white bg-black border border-white/20 hover:border-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              title="Link project"
            >
              <Folder className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const displayName = looksEncrypted(credential.name) ? 'Secret' : credential.name || 'Secret';
                openUnified('delete-confirm', {
                  title: `Move "${displayName}" to Trash?`,
                  resourceName: 'this secret',
                  confirmLabel: 'Move to Trash',
                  onConfirm: async () => {
                    // Instant local removal + cache purge, then remote trash (deleteCredential trashes server-side)
                    try {
                      const uid = (credential.userId as string) || 'guest';
                      const { LocalEngine } = await import('@/lib/services/LocalEngine');
                      for (const key of [
                        `vault_credentials_${uid}`,
                        `vault_credentials_${uid}_personal`,
                        'f_vault_creds',
                        `f_vault_creds_${uid}`,
                      ]) {
                        const cached = await LocalEngine.cacheGet<any[]>(key).catch(() => null);
                        if (Array.isArray(cached)) {
                          await LocalEngine.cacheSet(key, cached.filter((r: any) => (r?.$id || r?.id) !== credential.$id));
                        }
                      }
                      const trashCacheKey = `trash_all_${uid}`;
                      const existingTrash = (await LocalEngine.cacheGet<any[]>(trashCacheKey)) || [];
                      const { KYLRIX_CONFIG } = await import('@/lib/data');
                      const newTrashItem = {
                        id: credential.$id,
                        title: displayName,
                        type: 'Secret',
                        deletedAt: new Date().toISOString(),
                        databaseId: KYLRIX_CONFIG.DATABASES.VAULT,
                        tableId: KYLRIX_CONFIG.TABLES.VAULT.CREDENTIALS,
                        projectId: (credential as any).projectId || undefined,
                        isWorkspace: Boolean((credential as any).isWorkspace || (credential as any).projectId),
                      };
                      await LocalEngine.cacheSet(trashCacheKey, [newTrashItem, ...existingTrash.filter((t: any) => t.id !== credential.$id)]);
                      window.dispatchEvent(new CustomEvent('kylrix:trash-updated', { detail: { item: newTrashItem } }));
                    } catch {}
                    await deleteCredential(credential.$id);
                    toast.success('Secret moved to Trash.');
                    onClose();
                  },
                });
              }}
              aria-label="Delete"
              className="p-2 text-white hover:bg-black rounded-xl border border-transparent hover:border-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50 transition-colors"
              title="Delete"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="w-full min-w-0 flex flex-col gap-1.5 pt-0.5">
          {editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void commitTitle()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  titleCancelRef.current = true;
                  e.currentTarget.blur();
                }
              }}
              aria-label="Secret title"
              placeholder="Secret title"
              className="w-full min-w-0 text-lg md:text-xl font-black font-clash text-white tracking-tight bg-black border border-white/40 focus:border-[#6366F1] rounded-lg px-2 py-1 outline-none"
            />
          ) : (
            <h2
              onClick={startTitleEdit}
              title="Click to rename"
              className="group w-full min-w-0 text-lg md:text-xl font-black font-clash text-white tracking-tight break-words [overflow-wrap:anywhere] cursor-text hover:text-white/90 inline-flex items-center gap-2"
            >
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                {looksEncrypted(liveCredential.name) ? 'Encrypted Secret' : liveCredential.name}
              </span>
              <Pencil className="w-3.5 h-3.5 text-white/40 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            </h2>
          )}
          <div className="flex items-center gap-2 shrink-0">
            <SyncStatusDot
              resourceId={liveCredential.$id}
              kind="secret"
              row={liveCredential as unknown as Record<string, unknown>}
            />
            <SyncStatusLabel
              resourceId={liveCredential.$id}
              kind="secret"
              row={liveCredential as unknown as Record<string, unknown>}
            />
          </div>
        </div>
      </div>

      <ProjectLinker
        open={showProjectLinker}
        onClose={() => setShowProjectLinker(false)}
        entityId={liveCredential.$id}
        entityKind="password"
      />

      <div className="flex-1 overflow-y-auto overscroll-contain p-5 flex flex-col gap-4 font-satoshi">
        {!isEnv && (
          <EditableField
            value={looksEncrypted(liveCredential.url) ? '' : liveCredential.url || ''}
            onSave={(next) => persistVaultFields({ url: next.trim() })}
            onStartBlocked={
              looksEncrypted(liveCredential.name) || looksEncrypted(liveCredential.url)
                ? requestUnlockForEdit
                : undefined
            }
            ariaLabel="Edit website URL"
            inputType="url"
            className="p-4 rounded-2xl flex items-start gap-3.5"
            display={
              <>
                <div className="w-11 h-11 rounded-xl bg-[#161412] flex items-center justify-center border border-white/20 shrink-0 overflow-hidden">
                  {faviconUrl ? (
                    <img src={faviconUrl} className="w-6 h-6 object-contain" alt="" />
                  ) : (
                    <span className="text-lg font-black text-white font-clash">
                      {liveCredential.name?.charAt(0)?.toUpperCase() || 'E'}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 flex flex-col gap-1 pr-10">
                  <span className={labelClass}>Website</span>
                  {liveCredential.url && !looksEncrypted(liveCredential.url) ? (
                    <a
                      href={liveCredential.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open website"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded font-satoshi"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#10B981]" />
                      <span className="truncate">
                        {(() => {
                          try {
                            const u =
                              liveCredential.url.startsWith('http://') ||
                              liveCredential.url.startsWith('https://')
                                ? liveCredential.url
                                : `https://${liveCredential.url}`;
                            return new URL(u).hostname;
                          } catch {
                            return liveCredential.url;
                          }
                        })()}
                      </span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-xs font-bold text-white/40 font-satoshi">
                      No website — click to add
                    </span>
                  )}
                </div>
              </>
            }
          />
        )}

        <div className="flex flex-col gap-4">
          {!isEnv && (
            <>
              <div>
                <div className="mb-1.5">
                  <span className={labelClass}>Username / Email</span>
                </div>
                <EditableField
                  value={looksEncrypted(liveCredential.username) ? '' : liveCredential.username || ''}
                  display={looksEncrypted(liveCredential.username) ? '••••••••' : undefined}
                  onSave={(next) => persistVaultFields({ username: next.trim() })}
                  onStartBlocked={
                    looksEncrypted(liveCredential.name) || looksEncrypted(liveCredential.username)
                      ? requestUnlockForEdit
                      : undefined
                  }
                  onCopy={() => handleCopy(liveCredential.username || credential.username, 'username')}
                  isCopied={copied === 'username'}
                  ariaLabel="Edit username or email"
                />
              </div>

              <div className="flex flex-col">
                <div className="flex items-center justify-between mb-1.5">
                  <span className={labelClass}>Secret</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!showPassword) {
                        requestSudo({ onSuccess: () => setShowPassword(true) });
                      } else {
                        setShowPassword(false);
                      }
                    }}
                    className="h-6 text-[0.72rem] font-bold px-2 rounded-lg hover:bg-black flex items-center gap-1.5 transition-colors text-white border border-white/20"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showPassword ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
                <EditableField
                  value={looksEncrypted(liveCredential.password) ? '' : liveCredential.password || ''}
                  display={
                    liveCredential.password
                      ? showPassword
                        ? undefined
                        : '••••••••••••••••'
                      : '—'
                  }
                  onSave={(next) => persistVaultFields({ password: next })}
                  onStartBlocked={
                    looksEncrypted(liveCredential.name) || looksEncrypted(liveCredential.password)
                      ? requestUnlockForEdit
                      : undefined
                  }
                  onCopy={() =>
                    requestSudo({
                      onSuccess: () =>
                        handleCopy(liveCredential.password || credential.password, 'password'),
                    })
                  }
                  isCopied={copied === 'password'}
                  className={showPassword || !liveCredential.password ? '' : 'tracking-[0.25em]'}
                  ariaLabel="Edit password"
                />
              </div>
            </>
          )}

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className={labelClass}>{isEnv ? 'Variables' : 'Custom Fields'}</span>
              <div className="flex items-center gap-1.5">
                {isEnv && customFields.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCopyAllEnvs}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold font-satoshi border transition-colors ${
                      copied === 'all-envs'
                        ? 'bg-black border-[#10B981] text-[#10B981]'
                        : 'bg-black border-white/20 text-white hover:border-white/40'
                    }`}
                    title="Copy all variables as .env"
                  >
                    {copied === 'all-envs' ? (
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied === 'all-envs' ? 'Copied .env' : 'Copy .env'}</span>
                  </button>
                )}
                {!addingField && (
                  <button
                    type="button"
                    onClick={beginAddField}
                    aria-label={isEnv ? 'Add variable' : 'Add custom field'}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold font-satoshi bg-black border border-white/20 text-white hover:border-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#10B981]" />
                    <span>{isEnv ? 'Add variable' : 'Add field'}</span>
                  </button>
                )}
              </div>
            </div>

            {customFields.length === 0 && !addingField && (
              <p className="text-[11px] text-white/40 font-satoshi">
                {isEnv
                  ? 'No variables yet. Add one to start this config bundle.'
                  : 'No custom fields yet.'}
              </p>
            )}

            <div className="flex flex-col gap-2.5">
              {customFields.map((field, index) => {
                const recoveryCodes = extractRecoveryCodes(field.value);
                const isRecovery = recoveryCodes.length > 0;

                if (editingCustomIndex === index) {
                  return (
                    <div
                      key={field.id || index}
                      className="flex flex-col gap-2 p-2.5 rounded-xl bg-black border border-[#6366F1]/60"
                    >
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-white/50">
                          {isEnv ? 'Variable' : 'Field name'}
                        </label>
                        <input
                          autoFocus
                          value={customLabelDraft}
                          onChange={(e) => setCustomLabelDraft(e.target.value)}
                          aria-label="Field name"
                          className="w-full bg-[#161412] border border-white/20 focus:border-[#6366F1] rounded-lg px-2.5 py-1.5 font-mono text-xs text-white outline-none"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-white/50">
                          Value
                        </label>
                        <textarea
                          value={customValueDraft}
                          onChange={(e) => setCustomValueDraft(e.target.value)}
                          rows={2}
                          aria-label="Field value"
                          className="w-full resize-y min-h-[56px] bg-[#161412] border border-white/20 focus:border-[#6366F1] rounded-lg px-2.5 py-1.5 font-mono text-xs text-white outline-none break-all"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingCustomIndex(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-white/20 text-white/70 hover:text-white hover:border-white/40 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void commitCustomEdit(index)}
                          aria-label="Confirm field edit"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#6366F1] hover:bg-[#5254E8] text-white text-xs font-bold cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Apply
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={field.id || index} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[0.72rem] font-medium text-white tracking-wide font-mono flex items-center gap-1.5 min-w-0">
                        <span className="truncate">{field.label || `Field ${index + 1}`}</span>
                        {isRecovery && (
                          <span className="text-[0.62rem] px-1.5 py-0.5 rounded bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30 font-sans font-semibold shrink-0">
                            Recovery Codes ({recoveryCodes.length})
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => beginCustomEdit(index, field)}
                        aria-label={`Edit ${field.label || 'custom field'}`}
                        title="Edit field"
                        className="p-1 rounded-md text-white/50 hover:text-white hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {isRecovery ? (
                      <div className="flex flex-col gap-1.5 p-2 rounded-xl bg-black border border-white/20 font-mono text-xs">
                        {recoveryCodes.map((code, codeIdx) => {
                          const fieldId = `custom-${index}-code-${codeIdx}`;
                          const isFieldCopied = copied === fieldId;
                          return (
                            <div
                              key={codeIdx}
                              onClick={() => handleCopy(code, fieldId, 'Recovery code copied')}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  handleCopy(code, fieldId, 'Recovery code copied');
                                }
                              }}
                              className={`flex items-center justify-between p-2 rounded-lg bg-[#161412] border transition-colors cursor-pointer hover:border-white/40 ${
                                isFieldCopied ? 'border-[#10B981] text-[#10B981]' : 'border-white/10 text-white'
                              }`}
                            >
                              <span className="tracking-wider text-xs select-all">{code}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopy(code, fieldId, 'Recovery code copied');
                                }}
                                aria-label={isFieldCopied ? 'Recovery code copied' : 'Copy recovery code'}
                                className="p-1 rounded text-white/70 hover:text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
                                title="Copy recovery code"
                              >
                                {isFieldCopied ? (
                                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <EditableField
                        value={field.value || ''}
                        onSave={(next) => {
                          const updated = customFields.map((f, i) =>
                            i === index ? { ...f, value: next } : f,
                          );
                          return persistVaultFields({ fields: updated });
                        }}
                        onStartBlocked={
                          looksEncrypted(liveCredential.name) ? requestUnlockForEdit : undefined
                        }
                        onCopy={() => handleCopy(field.value || '', `custom-${index}`)}
                        isCopied={copied === `custom-${index}`}
                        className="text-xs"
                        ariaLabel={`Edit ${field.label || 'custom field'} value`}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {addingField && (
              <div className="flex flex-col gap-2 p-2.5 rounded-xl bg-black border border-[#6366F1]/60">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-white/50">
                    {isEnv ? 'Variable' : 'Field name'}
                  </label>
                  <input
                    autoFocus
                    value={newFieldLabel}
                    onChange={(e) => setNewFieldLabel(e.target.value)}
                    placeholder={isEnv ? 'API_KEY' : 'Label'}
                    aria-label="New field name"
                    className="w-full bg-[#161412] border border-white/20 focus:border-[#6366F1] rounded-lg px-2.5 py-1.5 font-mono text-xs text-white outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Value
                  </label>
                  <textarea
                    value={newFieldValue}
                    onChange={(e) => setNewFieldValue(e.target.value)}
                    rows={2}
                    placeholder="Value"
                    aria-label="New field value"
                    className="w-full resize-y min-h-[56px] bg-[#161412] border border-white/20 focus:border-[#6366F1] rounded-lg px-2.5 py-1.5 font-mono text-xs text-white outline-none break-all"
                  />
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAddingField(false);
                      setNewFieldLabel('');
                      setNewFieldValue('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-white/20 text-white/70 hover:text-white hover:border-white/40 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void commitAddField()}
                    aria-label={isEnv ? 'Save variable' : 'Save custom field'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#6366F1] hover:bg-[#5254E8] text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {isEnv ? 'Add variable' : 'Add field'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="mb-1.5">
              <span className={labelClass}>Notes</span>
            </div>
            <EditableField
              value={looksEncrypted(liveCredential.notes) ? '' : liveCredential.notes || ''}
              display={looksEncrypted(liveCredential.notes) ? '••••••••' : undefined}
              multiline
              onSave={(next) => persistVaultFields({ notes: next })}
              onStartBlocked={
                looksEncrypted(liveCredential.name) || looksEncrypted(liveCredential.notes)
                  ? requestUnlockForEdit
                  : undefined
              }
              onCopy={() => handleCopy(liveCredential.notes || credential.notes, 'notes')}
              isCopied={copied === 'notes'}
              className="whitespace-pre-wrap font-sans text-xs leading-relaxed"
              ariaLabel="Edit notes"
            />
          </div>

          {credential.tags && credential.tags.length > 0 && (
            <div>
              <div className="mb-1.5">
                <span className={labelClass}>Tags</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {credential.tags.map((tag: string, index: number) => (
                  <span
                    key={index}
                    className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-black border border-white/20 text-white inline-flex items-center gap-1.5"
                  >
                    <TagIcon size={10} className="text-[#10B981]" />
                    <span>{tag}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {attachments.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <span className={labelClass}>Attachments</span>
              {attachments.map((att: any, index: number) => {
                let fileUrl = '';
                try {
                  fileUrl = String(storage.getFileView(att.id, 'vault_attachments'));
                } catch {}
                return (
                  <div
                    key={att.id || index}
                    className="p-3.5 rounded-xl border border-white/20 bg-black"
                  >
                    <div className="flex justify-between items-start gap-2 mb-1">
                      <p className="text-xs font-bold text-white break-all">{att.name}</p>
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open attachment: ${att.name}`}
                        className="p-1 rounded-md text-[#10B981] hover:bg-[#161412] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/50 shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                    <p className="text-[0.72rem] text-white uppercase tracking-wide">
                      {(att.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <span className={`${labelClass} mb-2.5 flex items-center gap-1.5`}>
              <Info className="w-3.5 h-3.5 text-[#10B981]" />
              <span>Timestamps</span>
            </span>
            <div className="flex flex-col gap-1.5 text-xs text-white bg-black border border-white/20 rounded-xl p-3.5">
              {credential.createdAt && (
                <p className="flex justify-between gap-3">
                  <span className="font-medium uppercase tracking-wide text-[0.72rem]">Created</span>
                  <span className="font-bold">{formatDate(credential.createdAt)}</span>
                </p>
              )}
              {credential.updatedAt && (
                <p className="flex justify-between gap-3">
                  <span className="font-medium uppercase tracking-wide text-[0.72rem]">Updated</span>
                  <span className="font-bold">{formatDate(credential.updatedAt)}</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (inline) return content;

  return (
    <div className="fixed inset-0 z-50 flex justify-end overflow-hidden">
      <div className="absolute inset-0 bg-black/80 animate-in fade-in" onClick={onClose} />
      <div className="relative z-10 w-full sm:w-[480px] h-full bg-[#161412] border-l border-white/20 flex flex-col shadow-2xl animate-in slide-in-from-right duration-300">
        {content}
      </div>
    </div>
  );
}
