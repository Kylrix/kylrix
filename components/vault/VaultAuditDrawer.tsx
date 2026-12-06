'use client';

import { useEffect, useRef, useState } from 'react';
import { Drawer } from '@/lib/openbricks/primitives';
import { ShieldCheck, X, RefreshCw, AlertTriangle, CheckCircle2, Info, Search } from 'lucide-react';
import { analyzeVaultPasswords, checkBreachedPasswords, breachFindings, type AuditItem, type AuditResult } from '@/lib/vault/audit';

const SEVERITY_ICON = {
  critical: <AlertTriangle size={16} className="text-[#FF453A] shrink-0" />,
  warning: <AlertTriangle size={16} className="text-[#F59E0B] shrink-0" />,
  info: <Info size={16} className="text-white/50 shrink-0" />,
};

function scoreColor(score: number): string {
  if (score >= 80) return '#10B981';
  if (score >= 50) return '#F59E0B';
  return '#FF453A';
}

export default function VaultAuditDrawer({
  open,
  onClose,
  credentials,
  workspace,
}: {
  open: boolean;
  onClose: () => void;
  credentials: any[];
  workspace?: any;
}) {
  const [result, setResult] = useState<AuditResult | null>(null);
  const [running, setRunning] = useState(false);
  const [breachRunning, setBreachRunning] = useState(false);
  const [breachDone, setBreachDone] = useState(false);
  const itemsRef = useRef<AuditItem[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRunning(true);
    setResult(null);
    setBreachDone(false);

    (async () => {
      const items: AuditItem[] = [];
      try {
        const { looksEncrypted } = await import('@/lib/masterpass-crypto');
        const { unwrapCredentialDek, decryptCredentialField } = await import('@/lib/vault/credential-decrypt');
        const rows = (credentials || []).slice(0, 300);
        for (const cred of rows) {
          if (cred?.isEnv) continue;
          try {
            let dekKey: CryptoKey | null = null;
            if (cred?.dek) dekKey = await unwrapCredentialDek(cred.dek, workspace);
            const decrypt = async (val: any): Promise<string> => {
              if (!val || typeof val !== 'string') return '';
              if (!looksEncrypted(val)) return val;
              try { return await decryptCredentialField(val, dekKey, workspace); } catch { return ''; }
            };
            const password = await decrypt(cred?.password);
            const name = (await decrypt(cred?.name)) || cred?.title || 'Secret';
            if (password) items.push({ id: cred.$id || cred.id, name, password });
          } catch {}
        }
      } catch {}
      if (cancelled) return;
      itemsRef.current = items;
      setResult(analyzeVaultPasswords(items));
      setRunning(false);
    })();

    return () => { cancelled = true; };
  }, [open, credentials, workspace]);

  const runBreachCheck = async () => {
    if (breachRunning) return;
    setBreachRunning(true);
    try {
      const items = itemsRef.current;
      const breaches = await checkBreachedPasswords(items.map((i) => i.password));
      const base = analyzeVaultPasswords(items);
      const breachedCount = items.filter((i) => (breaches.get(i.password) || 0) > 0).length;
      const score = Math.max(0, base.score - breachedCount * 15);
      setResult({
        ...base,
        score,
        findings: [...breachFindings(items, breaches), ...base.findings],
      });
      setBreachDone(true);
    } finally {
      setBreachRunning(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      keepMounted={false}
      disablePortal={true}
      PaperProps={{
        sx: {
          bgcolor: '#000000',
          width: { xs: '100vw', sm: 420 },
          maxWidth: '100vw',
          height: '100vh',
          borderLeft: '1px solid rgba(255,255,255,0.08)',
          p: { xs: 2, sm: 3 },
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
          overflowX: 'hidden',
        },
      }}
    >
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2.5">
          <ShieldCheck size={20} className="text-[#10B981]" />
          <h2 className="text-lg font-black text-white font-clash">Security Check</h2>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-colors" aria-label="Close">
          <X size={16} />
        </button>
      </div>

      <p className="text-white/50 text-xs font-medium mb-5 leading-relaxed">
        Your secrets are analyzed on this device only. Nothing is uploaded, and your passwords are never shown here.
      </p>

      {running ? (
        <div className="flex flex-col items-center justify-center flex-1 gap-3 text-white/60">
          <RefreshCw size={22} className="animate-spin text-[#10B981]" />
          <span className="text-sm font-bold">Analyzing your secrets…</span>
        </div>
      ) : result ? (
        <div className="flex flex-col gap-4 flex-1 overflow-y-auto min-h-0">
          <div className="rounded-2xl border-2 border-white/10 bg-[#161412] p-5 flex items-center gap-4">
            <div
              className="w-16 h-16 rounded-2xl border-2 flex items-center justify-center font-clash font-black text-2xl shrink-0"
              style={{ borderColor: scoreColor(result.score), color: scoreColor(result.score) }}
            >
              {result.score}
            </div>
            <div className="min-w-0">
              <div className="text-white font-black font-clash text-base leading-tight">
                {result.score >= 80 ? 'Great shape' : result.score >= 50 ? 'Needs attention' : 'At risk'}
              </div>
              <div className="text-white/50 text-xs font-medium mt-1 leading-relaxed">
                {result.analyzed} of {result.total} secrets analyzed
              </div>
            </div>
          </div>

          {!breachDone && (
            <button
              onClick={runBreachCheck}
              disabled={breachRunning || result.analyzed === 0}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#161412] border-2 border-[#10B981]/40 text-[#10B981] font-black text-xs hover:bg-[#10B981]/10 transition-colors disabled:opacity-40"
            >
              {breachRunning ? <RefreshCw size={15} className="animate-spin" /> : <Search size={15} />}
              {breachRunning ? 'Checking public breach records…' : 'Check against public breach database'}
            </button>
          )}

          {result.findings.map((finding, idx) => (
            <div key={idx} className="rounded-2xl border-2 border-white/10 bg-[#161412] p-4 flex flex-col gap-2">
              <div className="flex items-start gap-2.5">
                {SEVERITY_ICON[finding.severity]}
                <div className="min-w-0">
                  <div className="text-white font-extrabold text-sm leading-snug">{finding.title}</div>
                  <div className="text-white/50 text-xs font-medium mt-1 leading-relaxed">{finding.detail}</div>
                </div>
              </div>
              {finding.itemNames.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pl-7">
                  {finding.itemNames.slice(0, 8).map((name, i) => (
                    <span key={i} className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-white/70 text-[0.68rem] font-bold truncate max-w-[180px]">
                      {name}
                    </span>
                  ))}
                  {finding.itemNames.length > 8 && (
                    <span className="px-2 py-0.5 text-white/40 text-[0.68rem] font-bold">+{finding.itemNames.length - 8} more</span>
                  )}
                </div>
              )}
            </div>
          ))}

          {result.findings.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-white/60">
              <CheckCircle2 size={28} className="text-[#10B981]" />
              <span className="text-sm font-bold">No issues found. Well done.</span>
            </div>
          )}
        </div>
      ) : null}
    </Drawer>
  );
}
