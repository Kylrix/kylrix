'use client';

/**
 * SharedTotpClient — Public read-only view for a shared TOTP secret.
 *
 * Two modes driven by the URL key segment:
 *  A. Seed Share  → /vault/totp/[id]/[dekBase64]
 *     Decrypts secretKey, shows live TOTP code with countdown.
 *  B. Temp 60s   → /vault/totp/[id]/temp/[base64EncodedParams]
 *     Params: { seed: string, start: number, digits: number, step: number, algo: string }
 *     No decryption needed — seed already in plaintext, code derived from start time.
 *     Valid only within 90 seconds of the start timestamp.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Shield, Copy, Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { SharedWorkspaceBar } from '@/components/common/SharedWorkspaceBar';
import { getPublicProductName } from '@/lib/config/product-client';
import ObjectComments from '@/components/comments/ObjectComments';

interface SharedTotpClientProps {
  totpId: string;
  keySegments?: string[]; // URL catch-all key segments: [dekBase64] or ['temp', base64Params]
}

interface TempTotpParams {
  seed: string;       // plaintext TOTP secret
  start: number;      // unix timestamp (ms) when the 60-second window started
  digits: number;
  step: number;       // usually 30
  algo: string;       // SHA1, SHA256, SHA512
}

const DEK_IV_SIZE = 16;

// ----- TOTP computation (RFC 6238) -----
async function computeTotpCode(secret: string, algo: string, digits: number, step: number, t?: number): Promise<string> {
  const now = t ?? Date.now();
  const counter = Math.floor(now / 1000 / step);

  // base32 decode
  const base32Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleanSecret = secret.toUpperCase().replace(/=+$/, '').replace(/\s/g, '');
  let bits = 0;
  let bitsCount = 0;
  const bytes: number[] = [];
  for (const ch of cleanSecret) {
    const val = base32Chars.indexOf(ch);
    if (val < 0) continue;
    bits = (bits << 5) | val;
    bitsCount += 5;
    if (bitsCount >= 8) {
      bytes.push((bits >>> (bitsCount - 8)) & 0xff);
      bitsCount -= 8;
    }
  }
  const keyBytes = new Uint8Array(bytes);

  // counter → 8 bytes big-endian
  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  view.setUint32(4, counter & 0xffffffff, false);
  view.setUint32(0, Math.floor(counter / 0x100000000) & 0xffffffff, false);

  const algoName = algo.toUpperCase().includes('256') ? 'SHA-256' : algo.toUpperCase().includes('512') ? 'SHA-512' : 'SHA-1';
  const cryptoKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: algoName }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, counterBuf);
  const hmac = new Uint8Array(sig);

  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = ((hmac[offset] & 0x7f) << 24) |
               ((hmac[offset + 1] & 0xff) << 16) |
               ((hmac[offset + 2] & 0xff) << 8) |
               (hmac[offset + 3] & 0xff);
  return String(code % Math.pow(10, digits)).padStart(digits, '0');
}

function secondsLeft(step: number): number {
  return step - Math.floor((Date.now() / 1000) % step);
}

function decodeBase64Safe(str: string): string {
  try {
    return atob(decodeDekFragment(str));
  } catch {
    return '';
  }
}

async function importDek(dekFragment: string): Promise<CryptoKey> {
  const rawString = atob(decodeDekFragment(dekFragment));
  const raw = Uint8Array.from(rawString, (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}

async function decryptWithDek(ciphertext: string, dek: CryptoKey): Promise<string> {
  try {
    const buf = Uint8Array.from(atob(ciphertext), (c) => c.charCodeAt(0));
    const iv = buf.slice(0, DEK_IV_SIZE);
    const data = buf.slice(DEK_IV_SIZE);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, dek, data);
    return new TextDecoder().decode(plain);
  } catch (e) {
    console.error('Decryption failed:', e);
    throw new Error('Decryption failed — the key may be invalid or expired.');
  }
}

import { looksEncrypted } from '@/lib/masterpass-crypto';
import { decodeDekFragment } from '@/lib/share/dek-fragment';

// ─── Main Component ───────────────────────────────────────────────────────────

export default function SharedTotpClient({ totpId, keySegments, rawTotp }: SharedTotpClientProps & { rawTotp: any }) {
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'error'; message: string }
    | { kind: 'expired'; message: string }
    | { kind: 'ready'; label: string; code: string; digits: number; step: number; seed: string; algo: string; isTemp: boolean; tempExpiry?: number }
  >({ kind: 'loading' });

  const [code, setCode] = useState('');
  const [secsLeft, setSecsLeft] = useState(30);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // New share links carry the DEK in the URL fragment (#key); the fragment is
  // never sent to servers, logs, or caches. Legacy path segments still work.
  const [hashKey, setHashKey] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash.replace(/^#/, '');
    if (hash) setHashKey(hash);
  }, []);

  const startLive = useCallback((seed: string, digits: number, step: number, algo: string, tempExpiry?: number) => {
    async function tick() {
      if (tempExpiry && Date.now() > tempExpiry) {
        setState({ kind: 'expired', message: 'This temporary code has expired.' });
        if (timerRef.current) clearInterval(timerRef.current);
        return;
      }
      const c = await computeTotpCode(seed, algo, digits, step);
      setCode(c);
      setSecsLeft(secondsLeft(step));
    }

    tick();
    timerRef.current = setInterval(tick, 1000);
  }, []);

  useEffect(() => {
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  const processAndSetTotp = useCallback(async (raw: any) => {
    // Legacy standard-base64 DEKs can be split across segments by '/'; rejoin.
    const dekRaw = hashKey && hashKey !== 'temp'
      ? hashKey
      : keySegments && keySegments.length > 0 && keySegments[0] !== 'temp'
        ? keySegments.join('/')
        : undefined;
    let secretKey = raw?.secretKey || raw?.encryptedSecret;
    let issuer = raw?.issuer || '';
    let accountName = raw?.accountName || raw?.account || '';
    const digits = raw?.digits || 6;
    const step = raw?.period || raw?.step || 30;
    const algo = raw?.algorithm || 'SHA1';

    if (dekRaw) {
      const dek = await importDek(dekRaw);
      if (secretKey && looksEncrypted(secretKey)) secretKey = await decryptWithDek(secretKey, dek);
      if (issuer && looksEncrypted(issuer)) issuer = await decryptWithDek(issuer, dek);
      if (accountName && looksEncrypted(accountName)) accountName = await decryptWithDek(accountName, dek);
    } else if (secretKey && looksEncrypted(secretKey)) {
      throw new Error('This share link is missing its decryption key. Ask for a new link.');
    }

    if (!secretKey) throw new Error('Could not retrieve TOTP seed from this link.');
    if (looksEncrypted(issuer)) issuer = '';
    if (looksEncrypted(accountName)) accountName = '';
    const label = [issuer, accountName].filter(Boolean).join(' · ') || 'Shared TOTP';

    setState({ kind: 'ready', label, code: '', digits, step, seed: secretKey, algo, isTemp: false });
    startLive(secretKey, digits, step, algo);
  }, [keySegments, hashKey, startLive]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setState({ kind: 'loading' });

      try {
        // ── Mode B: Temp 60s ────────────────────────────────────────────
        if (keySegments && keySegments[0] === 'temp' && keySegments[1]) {
          // Legacy standard-base64 params can contain '/', splitting the path
          // into extra segments; rejoin before decoding.
          const decoded = decodeBase64Safe(keySegments.slice(1).join('/'));
          if (!decoded) throw new Error('Invalid temp token format.');
          const params: TempTotpParams = JSON.parse(decoded);
          if (!params.seed || !params.start) throw new Error('Malformed temp token.');

          const expiry = params.start + 90_000; // 90-second window
          if (Date.now() > expiry) {
            if (!cancelled) setState({ kind: 'expired', message: 'This 60-second code has expired. Ask for a new link.' });
            return;
          }

          if (!cancelled) {
            setState({
              kind: 'ready',
              label: 'Temporary TOTP Code',
              code: '',
              digits: params.digits || 6,
              step: params.step || 30,
              seed: params.seed,
              algo: params.algo || 'SHA1',
              isTemp: true,
              tempExpiry: expiry});
            startLive(params.seed, params.digits || 6, params.step || 30, params.algo || 'SHA1', expiry);
          }
          return;
        }

        // ── Mode A: Seed DEK share ──────────────────────────────────────
        const { SharedOfflineSubstrate } = await import('@/lib/share/shared-offline-substrate');
        const { getCurrentUserSnapshot } = await import('@/lib/data');
        const currentUser = getCurrentUserSnapshot();

        await SharedOfflineSubstrate.syncSharedRoute<any>({
          kind: 'vault',
          id: totpId,
          currentUserId: currentUser?.$id,
          initialData: rawTotp,
          onLocalHit: async (cachedRaw) => {
            if (cancelled) return;
            try {
              await processAndSetTotp(cachedRaw);
            } catch {}
          },
          fetchRemote: async () => {
            const { ApiResources } = await import('@/lib/api/resources');
            return await ApiResources.getPublicTotpSecret(totpId).catch(() => null);
          },
          onRemoteSuccess: async (freshRaw) => {
            if (cancelled) return;
            try {
              await processAndSetTotp(freshRaw);
            } catch (err: any) {
              setState({ kind: 'error', message: err?.message || 'Decryption failed' });
            }
          },
          onAccessRevoked: (reason) => {
            if (cancelled) return;
            setState({ kind: 'error', message: reason === 'not-found' ? 'Shared TOTP secret not found or deleted.' : 'Access to this TOTP secret was revoked.' });
          },
        });
      } catch (err: any) {
        if (!cancelled) setState({ kind: 'error', message: err.message || 'Unknown error.' });
      }
    }

    load();
    return () => { cancelled = true; };
  }, [totpId, keySegments, rawTotp, processAndSetTotp, startLive]);

  // ── Live Realtime Listener ──────────────────────────────────────────────────
  useEffect(() => {
    if (!totpId) return;
    let unsub: any;

    void (async () => {
      try {
        const { realtime } = await import('@/lib/data');
        const { SharedOfflineSubstrate } = await import('@/lib/share/shared-offline-substrate');

        const channels = [
          `totpSecrets:${totpId}`,
          `doc:${totpId}`,
          `row:${totpId}`,
          'totpSecrets',
          `databases.turso.collections.totpSecrets.documents.${totpId}`,
        ];

        unsub = realtime.subscribe(channels, async (response: any) => {
          const payload = response.payload;
          const targetId = payload?.$id || payload?.id;
          if (targetId && targetId !== totpId) return;

          const isDelete = response.events?.some((e: string) => e.endsWith('.delete'));

          if (isDelete || payload?.isTrash || payload?.isDeleted) {
            setState({ kind: 'error', message: 'This TOTP secret is no longer available.' });
            void SharedOfflineSubstrate.evictShared('vault', totpId);
            return;
          }

          if (payload && (payload.secretKey || payload.encryptedSecret || payload.account || payload.accountName)) {
            try {
              await processAndSetTotp(payload);
            } catch {}
          }

          try {
            const { ApiResources } = await import('@/lib/api/resources');
            const fresh = await ApiResources.getPublicTotpSecret(totpId).catch(() => null);
            const source = fresh || payload;
            if (source) {
              await processAndSetTotp(source);
              void SharedOfflineSubstrate.saveShared('vault', totpId, source);
            }
          } catch {}
        });
      } catch {}
    })();

    return () => {
      if (typeof unsub === 'function') unsub();
      else if (unsub?.unsubscribe) unsub.unsubscribe();
    };
  }, [totpId, processAndSetTotp]);

  const [copiedTitle, setCopiedTitle] = useState(false);

  const copyCode = useCallback(async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /**/ }
  }, [code]);

  const copyTitle = useCallback(async () => {
    if (state.kind !== 'ready' || !state.label) return;
    try {
      await navigator.clipboard.writeText(state.label);
      setCopiedTitle(true);
      setTimeout(() => setCopiedTitle(false), 2000);
    } catch { /**/ }
  }, [state]);

  if (state.kind === 'loading') {
    return (
      <div className="shared-totp-wrap">
        <div className="shared-totp-card shimmer-card">
          <div className="shimmer-line wide" style={{ height: 20 }} />
          <div className="code-placeholder" />
          <div className="shimmer-line narrow" style={{ marginTop: 8 }} />
        </div>
        <style>{styles}</style>
      </div>
    );
  }

  if (state.kind === 'error' || state.kind === 'expired') {
    return (
      <div className="shared-totp-wrap">
        <div className="shared-totp-card error-card">
          <AlertTriangle size={40} strokeWidth={1.5} className="err-icon" />
          <h2>{state.kind === 'expired' ? 'Code Expired' : 'Unavailable'}</h2>
          <p>{state.message}</p>
        </div>
        <style>{styles}</style>
      </div>
    );
  }

  const progress = secsLeft / state.step;
  const urgent = secsLeft <= 5;

  return (
    <div className="shared-totp-wrap flex-col">
      <div className="w-full max-w-[400px]">
        <SharedWorkspaceBar
          objectType="totp"
          itemData={{
            title: state.label,
            content: code ? `Active Code: ${code} (${secsLeft}s remaining)` : undefined,
            id: totpId,
            fields: [
              { label: 'Algorithm', value: state.algo },
              { label: 'Digits', value: String(state.digits) },
              { label: 'Step', value: `${state.step}s` },
            ],
          }}
        />
      </div>

      <div className="shared-totp-card">
        {/* Header */}
        <div className="stc-header">
          <Shield size={18} strokeWidth={1.5} className="stc-shield" />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 className="stc-label">{state.label}</h1>
              <button 
                type="button" 
                onClick={copyTitle} 
                title="Copy title" 
                style={{ background: 'none', border: 'none', color: 'var(--ob-text-muted)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', padding: '2px' }}
              >
                {copiedTitle ? <CheckCircle2 size={14} style={{ color: 'var(--ob-success)' }} /> : <Copy size={14} />}
              </button>
            </div>
            {state.isTemp && (
              <span className="stc-temp-badge">Temporary · Expires soon</span>
            )}
          </div>
        </div>

        {/* Warning */}
        <div className="stc-warning">
          <AlertTriangle size={13} />
          <span>Anyone with this link can see this code.</span>
        </div>

        {/* Code Display */}
        <div className="stc-code-wrap">
          <div className={`stc-code ${urgent ? 'urgent' : ''}`}>
            {code ? code.match(/.{1,3}/g)?.join(' ') : '------'}
          </div>
          <button className="stc-copy-btn" onClick={copyCode} title="Copy code">
            {copied ? <CheckCircle2 size={18} className="copied-icon" /> : <Copy size={18} />}
          </button>
        </div>

        {/* Countdown ring */}
        <div className="stc-timer-row">
          <div className="stc-ring-wrap">
            <svg viewBox="0 0 36 36" className="stc-ring">
              <circle cx="18" cy="18" r="15.9" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="2.5" />
              <circle
                cx="18" cy="18" r="15.9"
                fill="none"
                stroke={urgent ? '#ef4444' : '#6366f1'}
                strokeWidth="2.5"
                strokeDasharray={`${progress * 100} 100`}
                strokeLinecap="round"
                transform="rotate(-90 18 18)"
                style={{ transition: 'stroke-dasharray 1s linear, stroke 0.3s' }}
              />
            </svg>
            <span className={`stc-secs ${urgent ? 'urgent-text' : ''}`}>{secsLeft}</span>
          </div>
          <span className="stc-timer-label">
            <Clock size={12} />
            seconds remaining
          </span>
        </div>

        {/* Footer */}
        <div className="stc-footer">
          <span>Secured by</span>
          <a href="https://kylrix.space" target="_blank" rel="noopener noreferrer" className="stc-brand">
            {getPublicProductName()} Vault
          </a>
        </div>
      </div>
      {!state.isTemp && (
        <div className="w-full max-w-[400px] mt-8">
          <ObjectComments resourceType="totp" resourceId={totpId} />
        </div>
      )}
      <style>{styles}</style>
    </div>
  );
}

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=JetBrains+Mono:wght@500;700&display=swap');

  .shared-totp-wrap {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 16px;
    background: var(--ob-canvas);
    font-family: 'Inter', system-ui, sans-serif;
  }

  .shared-totp-card {
    width: 100%;
    max-width: 400px;
    background: var(--ob-surface);
    border: 1px solid rgba(var(--ob-ink-rgb), 0.08);
    border-radius: 20px;
    padding: 32px;
    box-shadow: 0 0 60px rgba(0,0,0,0.6), 0 0 0 1px rgba(var(--ob-ink-rgb), 0.04) inset;
  }

  .stc-header {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 18px;
  }

  .stc-shield {
    color: #6366f1;
    margin-top: 2px;
    flex-shrink: 0;
  }

  .stc-label {
    font-size: 17px;
    font-weight: 700;
    color: var(--ob-text-strong);
    margin: 0 0 4px;
    line-height: 1.3;
  }

  .stc-temp-badge {
    font-size: 11px;
    font-weight: 500;
    color: var(--ob-warning);
    background: rgba(212,162,74,0.12);
    border-radius: 20px;
    padding: 2px 9px;
  }

  .stc-warning {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 12px;
    color: var(--ob-warning);
    background: rgba(212,162,74,0.08);
    border: 1px solid rgba(212,162,74,0.15);
    border-radius: 10px;
    padding: 9px 13px;
    margin-bottom: 28px;
  }

  .stc-code-wrap {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 22px;
  }

  .stc-code {
    font-family: 'JetBrains Mono', 'Courier New', monospace;
    font-size: 36px;
    font-weight: 700;
    color: var(--ob-text-strong);
    letter-spacing: 0.12em;
    transition: color 0.3s;
    flex: 1;
  }

  .stc-code.urgent {
    color: var(--ob-danger);
    animation: pulse 1s ease-in-out infinite;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.7; }
  }

  .stc-copy-btn {
    background: rgba(var(--ob-ink-rgb), 0.06);
    border: 1px solid rgba(var(--ob-ink-rgb), 0.08);
    border-radius: 10px;
    color: var(--ob-text-muted);
    cursor: pointer;
    width: 42px;
    height: 42px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background 0.15s, color 0.15s;
    flex-shrink: 0;
  }

  .stc-copy-btn:hover {
    background: rgba(var(--ob-ink-rgb), 0.1);
    color: var(--ob-text-strong);
  }

  .copied-icon { color: #4ade80; }

  .stc-timer-row {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 28px;
  }

  .stc-ring-wrap {
    position: relative;
    width: 44px;
    height: 44px;
    flex-shrink: 0;
  }

  .stc-ring {
    width: 44px;
    height: 44px;
  }

  .stc-secs {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 700;
    color: var(--ob-text-muted);
    font-family: 'JetBrains Mono', monospace;
  }

  .stc-secs.urgent-text { color: var(--ob-danger); }

  .stc-timer-label {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 13px;
    color: var(--ob-text-subtle);
  }

  .stc-footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    font-size: 12px;
    color: var(--ob-text-subtle);
    border-top: 1px solid rgba(var(--ob-ink-rgb), 0.05);
    padding-top: 20px;
  }

  .stc-brand {
    color: var(--ob-text-muted);
    font-weight: 600;
    text-decoration: none;
  }

  .stc-brand:hover { color: var(--ob-text-strong); }

  /* Error */
  .error-card {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 40px 24px;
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
    max-width: 280px;
    line-height: 1.6;
  }

  .err-icon { color: var(--ob-text-muted); }

  /* Shimmer */
  .shimmer-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    padding: 40px 32px;
  }

  .shimmer-line {
    height: 14px;
    background: linear-gradient(90deg, rgba(var(--ob-ink-rgb), 0.04) 25%, rgba(var(--ob-ink-rgb), 0.08) 50%, rgba(var(--ob-ink-rgb), 0.04) 75%);
    background-size: 200% 100%;
    border-radius: 8px;
    animation: shimmer 1.5s infinite;
  }

  .shimmer-line.wide { width: 100%; }
  .shimmer-line.narrow { width: 50%; }

  .code-placeholder {
    width: 180px;
    height: 44px;
    border-radius: 10px;
    background: linear-gradient(90deg, rgba(var(--ob-ink-rgb), 0.04) 25%, rgba(var(--ob-ink-rgb), 0.08) 50%, rgba(var(--ob-ink-rgb), 0.04) 75%);
    background-size: 200% 100%;
    animation: shimmer 1.5s infinite;
  }

  @keyframes shimmer {
    0% { background-position: 200% 0; }
    100% { background-position: -200% 0; }
  }
`;
