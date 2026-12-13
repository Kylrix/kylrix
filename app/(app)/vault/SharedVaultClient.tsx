'use client';

/**
 * SharedVaultClient — Public read-only view for a shared password credential.
 *
 * Flow:
 *  1. Fetches the public credential row (server already validated isPublic).
 *  2. Decrypts all encrypted fields using the DEK fragment from the URL.
 *  3. Renders name, username, password (masked) with copy buttons.
 *  4. Shows a warning banner that this page is accessible to anyone with the link.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield,
  Copy,
  Eye,
  EyeOff,
  Globe,
  ExternalLink,
  CheckCircle2,
  Lock,
  AlertTriangle} from 'lucide-react';
import { SharedWorkspaceBar } from '@/components/common/SharedWorkspaceBar';
import ObjectComments from '@/components/comments/ObjectComments';

interface SharedVaultClientProps {
  credentialId: string;
  dekFragment?: string; // URL-encoded base64 raw AES-GCM 256 key
}

interface DecryptedCredential {
  $id: string;
  name: string;
  username: string | null;
  password: string | null;
  url: string | null;
  notes: string | null;
  customFields: Array<{ id: string; label: string; value: string }>;
  itemType: string;
  isEnv?: boolean;
  $createdAt?: string;
  $updatedAt?: string;
}


const DEK_IV_SIZE = 16;

async function importDek(dekFragment: string): Promise<CryptoKey> {
  const rawString = atob(decodeDekFragment(dekFragment));
  const raw = Uint8Array.from(rawString, (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}

async function decryptWithDek(ciphertext: string, dek: CryptoKey): Promise<string> {
  try {
    // Format: base64(iv + ciphertext) — matches ecosystemSecurity.decryptWithKey
    const buf = Uint8Array.from(atob(ciphertext), (c) => c.charCodeAt(0));
    const iv = buf.slice(0, DEK_IV_SIZE);
    const data = buf.slice(DEK_IV_SIZE);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, dek, data);
    return new TextDecoder().decode(plain);
  } catch (e) {
    console.error('Decryption error:', e);
    return '[DECRYPTION_FAILED]';
  }
}

import { looksEncrypted } from '@/lib/masterpass-crypto';
import { decodeDekFragment } from '@/lib/share/dek-fragment';
import { getPublicProductName } from '@/lib/config/product-client';
import { normalizeCustomFields, formatEnvText, extractRecoveryCodes } from '@/lib/vault/parse-env';

export default function SharedVaultClient({ credentialId, dekFragment, rawCredential }: SharedVaultClientProps & { rawCredential: any }) {
  const [credential, setCredential] = useState<DecryptedCredential | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  // New share links carry the DEK in the URL fragment (#key) so it never
  // reaches servers or logs; legacy /id/key path links still work.
  const [keyFragment, setKeyFragment] = useState<string | undefined>(dekFragment);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash.replace(/^#/, '');
    if (hash) setKeyFragment(hash);
  }, []);

  const copyToClipboard = useCallback(async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(field);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // ignore
    }
  }, []);

  const processAndSetCredential = useCallback(async (raw: any): Promise<DecryptedCredential> => {
    const rawId = raw.$id || raw.id || credentialId;
    const rawTitle = String(raw.name || raw.title || '');
    if (!keyFragment) {
      return {
        $id: rawId,
        name: looksEncrypted(rawTitle) ? 'Shared Secret' : (rawTitle || 'Shared Item'),
        username: null,
        password: null,
        url: null,
        notes: null,
        customFields: [],
        itemType: raw.itemType || raw.type || 'login',
        isEnv: Boolean(raw.isEnv),
        $createdAt: raw.$createdAt || raw.createdAt,
        $updatedAt: raw.$updatedAt || raw.updatedAt,
      };
    }

    const dek = await importDek(keyFragment);
    const decrypt = async (val: string | null | undefined): Promise<string | null> => {
      if (!val) return null;
      if (!looksEncrypted(val)) return val;
      return decryptWithDek(val, dek);
    };

    const customFieldsRaw = await decrypt(raw.customFields);
    return {
      $id: rawId,
      name: (await decrypt(raw.name || raw.title)) || 'Shared Item',
      username: await decrypt(raw.username),
      password: await decrypt(raw.password || raw.encryptedData),
      url: await decrypt(raw.url),
      notes: await decrypt(raw.notes),
      customFields: normalizeCustomFields(customFieldsRaw),
      itemType: raw.itemType || raw.type || 'login',
      isEnv: Boolean(raw.isEnv),
      $createdAt: raw.$createdAt || raw.createdAt,
      $updatedAt: raw.$updatedAt || raw.updatedAt,
    };
  }, [credentialId, keyFragment]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const { SharedOfflineSubstrate } = await import('@/lib/share/shared-offline-substrate');
        const { getCurrentUserSnapshot } = await import('@/lib/data');
        const currentUser = getCurrentUserSnapshot();

        await SharedOfflineSubstrate.syncSharedRoute<any>({
          kind: 'vault',
          id: credentialId,
          currentUserId: currentUser?.$id,
          initialData: rawCredential,
          onLocalHit: async (cachedRaw) => {
            if (cancelled) return;
            try {
              const processed = await processAndSetCredential(cachedRaw);
              setCredential(processed);
              setLoading(false);
            } catch {}
          },
          fetchRemote: async () => {
            const { ApiResources } = await import('@/lib/api/resources');
            return await ApiResources.getPublicVaultItem(credentialId, {
              exposeCiphertext: true,
            }).catch(() => null);
          },
          onRemoteSuccess: async (freshRaw) => {
            if (cancelled) return;
            try {
              const processed = await processAndSetCredential(freshRaw);
              setCredential(processed);
              setError(null);
            } catch (err: any) {
              setError(err?.message || 'Decryption failed');
            } finally {
              setLoading(false);
            }
          },
          onAccessRevoked: (reason) => {
            if (cancelled) return;
            setError(reason === 'not-found' ? 'Shared credential not found or deleted.' : 'Access to this credential was revoked.');
            setCredential(null);
            setLoading(false);
          },
        });
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Unknown error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [credentialId, rawCredential, processAndSetCredential]);

  // ── Live Realtime Listener ──────────────────────────────────────────────────
  useEffect(() => {
    if (!credentialId) return;
    let unsub: any;

    void (async () => {
      try {
        const { realtime } = await import('@/lib/data');
        const { SharedOfflineSubstrate } = await import('@/lib/share/shared-offline-substrate');

        const channels = [
          `credentials:${credentialId}`,
          `doc:${credentialId}`,
          `row:${credentialId}`,
          'credentials',
          `databases.turso.collections.credentials.documents.${credentialId}`,
        ];

        unsub = realtime.subscribe(channels, async (response: any) => {
          const payload = response.payload;
          const targetId = payload?.$id || payload?.id;
          if (targetId && targetId !== credentialId) return;

          const isDelete = response.events?.some((e: string) => e.endsWith('.delete'));

          if (isDelete || payload?.isTrash || payload?.isDeleted) {
            setError('This credential is no longer available.');
            setCredential(null);
            void SharedOfflineSubstrate.evictShared('vault', credentialId);
            return;
          }

          if (payload && (payload.name || payload.title || payload.password || payload.encryptedData)) {
            try {
              const processed = await processAndSetCredential(payload);
              setCredential(processed);
              setError(null);
            } catch {}
          }

          try {
            const { ApiResources } = await import('@/lib/api/resources');
            const fresh = await ApiResources.getPublicVaultItem(credentialId, {
              exposeCiphertext: true,
            }).catch(() => null);
            const source = fresh || payload;
            if (source) {
              const processed = await processAndSetCredential(source);
              setCredential(processed);
              setError(null);
              void SharedOfflineSubstrate.saveShared('vault', credentialId, source);
            }
          } catch {}
        });
      } catch {}
    })();

    return () => {
      if (typeof unsub === 'function') unsub();
      else if (unsub?.unsubscribe) unsub.unsubscribe();
    };
  }, [credentialId, processAndSetCredential]);

  if (loading) {
    return (
      <div className="shared-vault-wrap">
        <div className="shared-vault-card loading-shimmer">
          <div className="shimmer-line wide" />
          <div className="shimmer-line medium" />
          <div className="shimmer-line narrow" />
        </div>
        <style>{sharedVaultStyles}</style>
      </div>
    );
  }

  if (error) {
    return (
      <div className="shared-vault-wrap">
        <div className="shared-vault-card error-card">
          <AlertTriangle size={40} strokeWidth={1.5} className="error-icon" />
          <h2>Link Unavailable</h2>
          <p>{error}</p>
        </div>
        <style>{sharedVaultStyles}</style>
      </div>
    );
  }

  if (!credential) return null;

  const customFieldsFormatted = credential.customFields?.map((f) => ({
    label: f.label,
    value: f.value,
  }));

  return (
    <div className="shared-vault-wrap flex-col">
      <div className="w-full max-w-[480px]">
        <SharedWorkspaceBar
          objectType="credential"
          itemData={{
            title: credential.name,
            content: credential.notes || undefined,
            fields: [
              ...(credential.username ? [{ label: 'Username', value: credential.username }] : []),
              ...(credential.url ? [{ label: 'Website', value: credential.url }] : []),
              ...(customFieldsFormatted || []),
            ],
            id: credential.$id,
          }}
        />
      </div>

      <div className="shared-vault-card">
        {/* Header */}
        <div className="svc-header">
          <div className="svc-icon-wrap">
            {credential.url ? (
              <img
                src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(credential.url)}&sz=64`}
                alt=""
                className="svc-favicon"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            ) : (
              <Lock size={28} strokeWidth={1.5} />
            )}
          </div>
          <div className="svc-title-block">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 className="svc-name">{credential.name}</h1>
              <button className="svc-btn icon-btn" onClick={() => copyToClipboard(credential.name!, 'title')} title="Copy title">
                {copied === 'title' ? <CheckCircle2 size={14} className="copied" /> : <Copy size={14} />}
              </button>
            </div>
            <span className="svc-badge">
              <Globe size={11} />
              {credential.isEnv || (credential.customFields?.length && !credential.password)
                ? 'Shared Env'
                : 'Shared Secret'}
            </span>
          </div>
        </div>

        {/* Warning */}
        <div className="svc-warning">
          <Shield size={14} />
          <span>Anyone with this link can view these credentials.</span>
        </div>

        {!keyFragment && (
          <div className="svc-warning">
            <Lock size={14} />
            <span>This link is missing its decryption key. Ask the owner for a fresh share link.</span>
          </div>
        )}

        {/* Fields */}
        <div className="svc-fields">
          {credential.url && (
            <div className="svc-field">
              <label>Website</label>
              <div className="svc-field-value">
                <span>{credential.url}</span>
                <div className="svc-actions">
                  <a href={credential.url} target="_blank" rel="noopener noreferrer" className="svc-btn icon-btn" title="Open">
                    <ExternalLink size={14} />
                  </a>
                  <button className="svc-btn icon-btn" onClick={() => copyToClipboard(credential.url!, 'url')} title="Copy">
                    {copied === 'url' ? <CheckCircle2 size={14} className="copied" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            </div>
          )}

          {credential.username && (
            <div className="svc-field">
              <label>Username</label>
              <div className="svc-field-value">
                <span>{credential.username}</span>
                <button className="svc-btn icon-btn" onClick={() => copyToClipboard(credential.username!, 'username')} title="Copy">
                  {copied === 'username' ? <CheckCircle2 size={14} className="copied" /> : <Copy size={14} />}
                </button>
              </div>
            </div>
          )}

          {credential.password && (
            <div className="svc-field">
              <label>Password</label>
              <div className="svc-field-value">
                <span className="password-val">
                  {showPassword ? credential.password : '•'.repeat(Math.min(credential.password.length, 20))}
                </span>
                <div className="svc-actions">
                  <button className="svc-btn icon-btn" onClick={() => setShowPassword((p) => !p)} title="Toggle visibility">
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button className="svc-btn icon-btn" onClick={() => copyToClipboard(credential.password!, 'password')} title="Copy">
                    {copied === 'password' ? <CheckCircle2 size={14} className="copied" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            </div>
          )}

          {credential.notes && (
            <div className="svc-field">
              <label>Notes</label>
              <div className="svc-field-value notes-val">
                <span>{credential.notes}</span>
              </div>
            </div>
          )}

          {credential.customFields?.length > 0 && (
            <div className="svc-field">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label style={{ margin: 0 }}>
                  {credential.isEnv || (!credential.password && !credential.username) ? 'Variables' : 'Custom Fields'}
                </label>
                {(credential.isEnv || (!credential.password && !credential.username)) && (
                  <button
                    className="svc-btn"
                    onClick={() => copyToClipboard(formatEnvText(credential.customFields), 'all-envs')}
                    title="Copy all variables as .env"
                    style={{
                      fontSize: '11px',
                      padding: '4px 8px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      borderRadius: '8px',
                      border: '1px solid var(--ob-border-strong)',
                      background: 'rgba(var(--ob-ink-rgb), 0.06)',
                      color: copied === 'all-envs' ? 'var(--ob-success)' : 'var(--ob-text-strong)',
                      cursor: 'pointer',
                    }}
                  >
                    {copied === 'all-envs' ? (
                      <>
                        <CheckCircle2 size={12} className="copied" />
                        <span>Copied .env</span>
                      </>
                    ) : (
                      <>
                        <Copy size={12} />
                        <span>Copy .env</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              <div className="svc-custom-fields">
                {credential.customFields.map((field, index) => {
                  const recoveryCodes = extractRecoveryCodes(field.value);
                  const isRecovery = recoveryCodes.length > 0;

                  return (
                    <div key={field.id || index} className="svc-custom-row">
                      <span className="svc-custom-key" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{field.label || `Field ${index + 1}`}</span>
                        {isRecovery && (
                          <span style={{ fontSize: '10px', color: 'var(--ob-success)', background: 'rgba(16,185,129,0.15)', padding: '2px 6px', borderRadius: '4px', border: '1px solid rgba(16,185,129,0.3)' }}>
                            Recovery Codes ({recoveryCodes.length})
                          </span>
                        )}
                      </span>
                      {isRecovery ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', background: 'var(--ob-canvas)', padding: '8px', borderRadius: '12px', border: '1px solid var(--ob-border-strong)' }}>
                          {recoveryCodes.map((code, codeIdx) => {
                            const fieldId = `cf-${index}-code-${codeIdx}`;
                            return (
                              <div
                                key={codeIdx}
                                onClick={() => copyToClipboard(code, fieldId)}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '8px 10px',
                                  background: 'var(--ob-surface)',
                                  borderRadius: '8px',
                                  border: copied === fieldId ? '1px solid var(--ob-success)' : '1px solid rgba(var(--ob-ink-rgb), 0.1)',
                                  cursor: 'pointer',
                                }}
                              >
                                <span className="password-val" style={{ fontSize: '12px', flex: 1, letterSpacing: '0.05em' }}>{code}</span>
                                <button
                                  className="svc-btn icon-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    copyToClipboard(code, fieldId);
                                  }}
                                  title="Copy code"
                                >
                                  {copied === fieldId ? (
                                    <CheckCircle2 size={14} className="copied" />
                                  ) : (
                                    <Copy size={14} />
                                  )}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="svc-field-value">
                          <span className="password-val">{field.value || '—'}</span>
                          <button
                            className="svc-btn icon-btn"
                            onClick={() => copyToClipboard(field.value || '', `cf-${index}`)}
                            title="Copy"
                          >
                            {copied === `cf-${index}` ? (
                              <CheckCircle2 size={14} className="copied" />
                            ) : (
                              <Copy size={14} />
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Timestamps */}
        {(credential.$createdAt || credential.$updatedAt) && (
          <div className="svc-timestamps">
            {credential.$createdAt && (
              <div className="svc-timestamp-row">
                <span className="svc-timestamp-label">Created</span>
                <span className="svc-timestamp-value">
                  {new Date(credential.$createdAt).toLocaleString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            )}
            {credential.$updatedAt && credential.$updatedAt !== credential.$createdAt && (
              <div className="svc-timestamp-row">
                <span className="svc-timestamp-label">Updated</span>
                <span className="svc-timestamp-value">
                  {new Date(credential.$updatedAt).toLocaleString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="svc-footer">
          <span>Secured by</span>
          <a href="https://kylrix.space" target="_blank" rel="noopener noreferrer" className="svc-brand">
            {getPublicProductName()} Vault
          </a>
        </div>
      </div>
      <div className="w-full max-w-[480px] mt-8">
        <ObjectComments resourceType="vault" resourceId={credentialId} />
      </div>
      <style>{sharedVaultStyles}</style>
    </div>
  );
}

const sharedVaultStyles = `
  .shared-vault-wrap {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 16px;
    background: var(--ob-surface);
  }

  .shared-vault-card {
    width: 100%;
    max-width: 480px;
    background: var(--ob-canvas);
    border: 1px solid var(--ob-border-strong);
    border-radius: 20px;
    padding: 28px;
  }

  .svc-header {
    display: flex;
    align-items: center;
    gap: 16px;
    margin-bottom: 20px;
  }

  .svc-icon-wrap {
    width: 52px;
    height: 52px;
    background: rgba(var(--ob-ink-rgb), 0.06);
    border-radius: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    overflow: hidden;
    color: var(--ob-text-muted);
  }

  .svc-favicon {
    width: 32px;
    height: 32px;
    object-fit: contain;
  }

  .svc-title-block {
    min-width: 0;
  }

  .svc-name {
    font-size: 20px;
    font-weight: 700;
    color: var(--ob-text-strong);
    margin: 0 0 6px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .svc-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    font-weight: 500;
    color: var(--ob-text-muted);
    background: rgba(var(--ob-ink-rgb), 0.06);
    border-radius: 20px;
    padding: 3px 10px;
    letter-spacing: 0.02em;
  }

  .svc-warning {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--ob-warning);
    background: rgba(212,162,74,0.08);
    border: 1px solid rgba(212,162,74,0.15);
    border-radius: 10px;
    padding: 10px 14px;
    margin-bottom: 24px;
  }

  .svc-fields {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin-bottom: 28px;
  }

  .svc-field label {
    display: block;
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--ob-text-strong);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    margin-bottom: 6px;
  }

  .svc-field-value {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: var(--ob-surface);
    border: 1px solid var(--ob-border-strong);
    border-radius: 12px;
    padding: 10px 12px;
    min-height: 42px;
  }

  .svc-field-value span {
    font-size: 14px;
    color: var(--ob-text-strong);
    word-break: break-all;
    flex: 1;
    min-width: 0;
  }

  .svc-field-value.notes-val {
    flex-direction: column;
    align-items: flex-start;
  }

  .svc-custom-fields {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .svc-custom-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .svc-custom-key {
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--ob-text-strong);
    font-family: ui-monospace, monospace;
    letter-spacing: 0.02em;
  }

  .password-val {
    font-family: ui-monospace, 'Courier New', monospace;
    letter-spacing: 0.05em;
  }

  .svc-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .svc-btn {
    background: none;
    border: none;
    cursor: pointer;
    color: var(--ob-text-subtle);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 4px;
    border-radius: 6px;
    transition: color 0.15s, background 0.15s;
  }

  .svc-btn:hover {
    color: var(--ob-text-strong);
    background: rgba(var(--ob-ink-rgb), 0.06);
  }

  .copied {
    color: #4ade80 !important;
  }

  .svc-timestamps {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 14px;
    background: rgba(var(--ob-ink-rgb), 0.02);
    border: 1px solid rgba(var(--ob-ink-rgb), 0.05);
    border-radius: 12px;
    margin-bottom: 24px;
  }

  .svc-timestamp-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    line-height: 1.4;
  }

  .svc-timestamp-label {
    color: var(--ob-text-subtle);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  .svc-timestamp-value {
    color: var(--ob-text-muted);
    font-weight: 500;
  }

  .svc-footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    font-size: 12px;
    color: var(--ob-text-subtle);
    border-top: 1px solid rgba(var(--ob-ink-rgb), 0.05);
    padding-top: 20px;
  }

  .svc-brand {
    color: var(--ob-text-muted);
    font-weight: 600;
    text-decoration: none;
    transition: color 0.15s;
  }

  .svc-brand:hover { color: var(--ob-text-strong); }

  /* Error card */
  .error-card {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 48px 32px;
  }

  .error-card h2 {
    font-size: 20px;
    font-weight: 700;
    color: var(--ob-text-strong);
    margin: 0;
  }

  .error-card p {
    font-size: 14px;
    color: var(--ob-text-muted);
    margin: 0;
    max-width: 300px;
    line-height: 1.6;
  }

  .error-icon { color: var(--ob-text-muted); }

  /* Shimmer loading */
  .loading-shimmer {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 40px 32px;
  }

  .shimmer-line {
    height: 14px;
    background: linear-gradient(90deg, rgba(var(--ob-ink-rgb), 0.04) 25%, rgba(var(--ob-ink-rgb), 0.08) 50%, rgba(var(--ob-ink-rgb), 0.04) 75%);
    background-size: 200% 100%;
    border-radius: 8px;
    animation: shimmer 1.5s infinite;
  }

  .shimmer-line.wide { width: 100%; height: 20px; }
  .shimmer-line.medium { width: 70%; }
  .shimmer-line.narrow { width: 45%; }

  @keyframes shimmer {
    0% { background-position: 200% 0; }
    100% { background-position: -200% 0; }
  }
`;
