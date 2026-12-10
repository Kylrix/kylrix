'use client';

import { getPublicProductName } from '@/lib/config/product-client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileArchive,
  FileText,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { account } from '@/lib/data';
import { masterPassCrypto } from '@/lib/masterpass-crypto';
import { useSudo } from '@/context/SudoContext';
import { exportUserDataAction } from '@/lib/actions/data-transfer';
import {
  DEFAULT_EXPORT_CATEGORIES,
  EXPORT_CATEGORIES,
  EXPORT_CATEGORY_META,
  exportFileName,
  type ExportCategory,
  type KylrixExportBundle,
} from '@/lib/data-transfer/format';
import { decryptBundleSecrets, sealPlaintextBundleSecrets } from '@/lib/data-transfer/client-crypto';
import {
  bundleNeedsSealing,
  importExportBundle,
  importMarkdownSections,
  normalizeImportBundle,
  type ImportSummary,
} from '@/lib/data-transfer/import';
import {
  parseMarkdownSections,
  type MarkdownImportKind,
  type MarkdownSection,
} from '@/lib/data-transfer/markdown';
import { extractZipTextEntries, type ZipTextEntry } from '@/lib/data-transfer/zip';

type DataTransferDrawerProps = {
  embedded?: boolean;
  onClose: () => void;
};

type Tab = 'export' | 'import';

function downloadBundle(bundle: KylrixExportBundle, fileName: string) {
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

function totalRows(summary: ImportSummary): number {
  return summary.notes + summary.goals + summary.forms + summary.events + summary.secrets + summary.codes;
}

export default function DataTransferDrawer({ embedded = false, onClose }: DataTransferDrawerProps) {
  const { requestSudo } = useSudo();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<Tab>('export');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const [selected, setSelected] = useState<Set<ExportCategory>>(new Set(DEFAULT_EXPORT_CATEGORIES));
  const [exportDone, setExportDone] = useState<{ total: number; decrypted: boolean; partial: boolean } | null>(null);

  const [importFileName, setImportFileName] = useState('');
  const [zipEntries, setZipEntries] = useState<ZipTextEntry[]>([]);
  const [activeEntry, setActiveEntry] = useState(0);
  const [sections, setSections] = useState<MarkdownSection[]>([]);
  const [sectionKinds, setSectionKinds] = useState<Record<string, MarkdownImportKind>>({});
  const [bundlePreview, setBundlePreview] = useState<KylrixExportBundle | null>(null);
  const [importError, setImportError] = useState('');
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  const selectedCategories = useMemo(() => EXPORT_CATEGORIES.filter((category) => selected.has(category)), [selected]);

  const bundlePreviewTotal = useMemo(() => {
    if (!bundlePreview) return 0;
    const counts = bundlePreview.counts;
    return (
      (counts.notes || 0) +
      (counts.goals || 0) +
      (counts.forms || 0) +
      (counts.events || 0) +
      (counts.secrets || 0) +
      (counts.codes || 0)
    );
  }, [bundlePreview]);

  const markdownSelection = useMemo(
    () =>
      sections
        .map((section) => ({ ...section, suggestedKind: sectionKinds[section.id] ?? section.suggestedKind }))
        .filter((section) => section.suggestedKind !== 'skip'),
    [sections, sectionKinds],
  );
  const lowConfidenceCount = useMemo(
    () =>
      sections.filter(
        (section) => section.confidence === 'low' && (sectionKinds[section.id] ?? section.suggestedKind) !== 'skip',
      ).length,
    [sections, sectionKinds],
  );

  const toggleCategory = (category: ExportCategory) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  };

  const runExport = async () => {
    if (selectedCategories.length === 0) {
      toast.error('Pick at least one category to export.');
      return;
    }
    setBusy(true);
    setExportDone(null);
    setStatus('Collecting your data…');
    try {
      const jwt = await account.createJWT().then((res) => res?.jwt).catch(() => undefined);
      const { bundle } = await exportUserDataAction({ jwt, categories: selectedCategories });
      const total = Object.values(bundle.counts).reduce((sum, value) => sum + value, 0);
      const hasVaultData = selected.has('secrets') || selected.has('codes') || bundle.encrypted;

      const finish = async (allowDecrypt: boolean) => {
        let decrypted = false;
        let partial = false;
        if (allowDecrypt) {
          setStatus('Unlocking and decrypting…');
          try {
            const result = await decryptBundleSecrets(bundle);
            decrypted = result.decrypted > 0;
            partial = result.failed > 0;
          } catch {
            decrypted = false;
          }
        }
        downloadBundle(bundle, exportFileName(bundle, { encrypted: !allowDecrypt }));
        setExportDone({ total, decrypted, partial });
        toast.success(
          allowDecrypt && decrypted
            ? `Exported ${total} item${total === 1 ? '' : 's'} with secrets decrypted.`
            : `Exported ${total} item${total === 1 ? '' : 's'} (encrypted as stored).`,
        );
        setStatus('');
        setBusy(false);
      };

      if (!hasVaultData) {
        await finish(false);
        return;
      }

      if (masterPassCrypto.isVaultUnlocked()) {
        await finish(true);
        return;
      }

      setStatus('Unlock your vault to include readable secrets, or skip to export them encrypted.');
      requestSudo({
        intent: 'unlock',
        forcePrompt: true,
        onSuccess: () => {
          void finish(true);
        },
        onCancel: () => {
          void finish(false);
        },
      });
    } catch (error) {
      setStatus('');
      setBusy(false);
      toast.error((error as Error).message || 'Export failed.');
    }
  };

  const resetImport = () => {
    setZipEntries([]);
    setActiveEntry(0);
    setSections([]);
    setSectionKinds({});
    setBundlePreview(null);
    setSummary(null);
    setImportError('');
  };

  const loadText = (text: string, name: string) => {
    const trimmed = text.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        throw new Error('This JSON file could not be read.');
      }
      const bundle = normalizeImportBundle(parsed);
      if (!bundle) throw new Error(`This JSON file is not a ${getPublicProductName()} export.`);
      setBundlePreview(bundle);
      setSections([]);
      setSectionKinds({});
      return;
    }

    const parsed = parseMarkdownSections(trimmed, name.replace(/\.[^.]+$/, '') || 'Imported idea');
    if (parsed.sections.length === 0) throw new Error('No readable content was found in this file.');
    setSections(parsed.sections);
    setSectionKinds(
      Object.fromEntries(parsed.sections.map((section) => [section.id, section.suggestedKind])) as Record<
        string,
        MarkdownImportKind
      >,
    );
    setBundlePreview(null);
  };

  const handleFile = async (file: File) => {
    resetImport();
    setImportFileName(file.name);
    setBusy(true);
    setStatus('Reading file…');
    try {
      if (file.name.toLowerCase().endsWith('.zip')) {
        const entries = await extractZipTextEntries(await file.arrayBuffer());
        if (entries.length === 0) {
          throw new Error('No markdown, text, or JSON files were found in this ZIP.');
        }
        setZipEntries(entries);
        setActiveEntry(0);
        loadText(entries[0].text, entries[0].name);
      } else {
        loadText(await file.text(), file.name);
      }
    } catch (error) {
      setImportError((error as Error).message || 'Could not read this file.');
    } finally {
      setStatus('');
      setBusy(false);
    }
  };

  const pickEntry = (index: number) => {
    setActiveEntry(index);
    const entry = zipEntries[index];
    if (!entry) return;
    try {
      setImportError('');
      loadText(entry.text, entry.name);
    } catch (error) {
      setImportError((error as Error).message);
    }
  };

  const runBundleImport = async () => {
    if (!bundlePreview) return;
    setBusy(true);
    setSummary(null);
    try {
      if (bundleNeedsSealing(bundlePreview)) {
        if (!masterPassCrypto.isVaultUnlocked()) {
          setStatus('Unlock your vault to protect imported secrets…');
          const unlocked = await new Promise<boolean>((resolve) => {
            requestSudo({
              intent: 'unlock',
              forcePrompt: true,
              onSuccess: () => resolve(true),
              onCancel: () => resolve(false),
            });
          });
          if (!unlocked || !masterPassCrypto.isVaultUnlocked()) {
            throw new Error('Unlock your vault to import secrets, or import without the secrets category.');
          }
        }
        setStatus('Encrypting secrets…');
        await sealPlaintextBundleSecrets(bundlePreview);
      }
      const result = await importExportBundle(bundlePreview, (message, done, total) => {
        setStatus(total > 0 ? `${message} (${done}/${total})` : message);
      });
      setSummary(result);
      toast.success(
        result.failed > 0
          ? `Imported ${totalRows(result)} items with ${result.failed} problem${result.failed === 1 ? '' : 's'}.`
          : `Imported ${totalRows(result)} items.`,
      );
    } catch (error) {
      toast.error((error as Error).message || 'Import failed.');
    } finally {
      setStatus('');
      setBusy(false);
    }
  };

  const runMarkdownImport = async () => {
    if (markdownSelection.length === 0) {
      toast.error('Select at least one section to import.');
      return;
    }
    setBusy(true);
    setSummary(null);
    try {
      const result = await importMarkdownSections(markdownSelection, (message, done, total) => {
        setStatus(`${message} (${done}/${total})`);
      });
      setSummary(result);
      toast.success(`Imported ${totalRows(result)} item${totalRows(result) === 1 ? '' : 's'} from markdown.`);
    } catch (error) {
      toast.error((error as Error).message || 'Import failed.');
    } finally {
      setStatus('');
      setBusy(false);
    }
  };

  const shellClass = embedded
    ? 'flex h-full min-h-0 w-full flex-col bg-[#000000] overflow-hidden'
    : 'flex h-[100dvh] max-h-[100dvh] w-full flex-col bg-[#000000] overflow-hidden';

  return (
    <div className={shellClass}>
      <div className="shrink-0 px-5 py-4 border-b-2 border-white/15 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-black text-white font-clash m-0 truncate">Import &amp; Export</h2>
          <p className="text-xs text-white/50 font-medium mt-0.5 m-0">
            Move your data in or out — on your terms.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl bg-[#161412] border-2 border-white/20 text-white/80 hover:text-white hover:border-white/40 transition-colors"
          aria-label="Close"
        >
          <X size={16} />
        </button>
      </div>

      <div className="shrink-0 px-5 pt-4">
        <div className="flex gap-1.5 p-1 rounded-2xl bg-[#161412] border-2 border-white/15">
          {(['export', 'import'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={`flex-1 h-9 rounded-xl text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 ${
                tab === value ? 'bg-[#6366F1] text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              {value === 'export' ? <Download size={14} /> : <Upload size={14} />}
              {value === 'export' ? 'Export' : 'Import'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
        {tab === 'export' ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-mono uppercase tracking-wider text-white/40 font-bold m-0">
                Choose what to include
              </p>
              <button
                type="button"
                onClick={() =>
                  setSelected((current) =>
                    current.size === EXPORT_CATEGORIES.length ? new Set() : new Set(DEFAULT_EXPORT_CATEGORIES),
                  )
                }
                className="text-[11px] font-bold text-[#818CF8] hover:text-white"
              >
                {selected.size === EXPORT_CATEGORIES.length ? 'Clear all' : 'Select all'}
              </button>
            </div>

            <div className="space-y-2">
              {EXPORT_CATEGORIES.map((category) => {
                const meta = EXPORT_CATEGORY_META[category];
                const isOn = selected.has(category);
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => toggleCategory(category)}
                    className={`w-full flex items-start gap-3 p-3 rounded-2xl border-2 text-left transition-colors ${
                      isOn ? 'bg-[#161412] border-[#6366F1]/60' : 'bg-[#000000] border-white/15 hover:border-white/30'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                        isOn ? 'bg-[#6366F1] border-[#6366F1] text-white' : 'border-white/30 text-transparent'
                      }`}
                    >
                      <Check size={12} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-bold text-white">{meta.label}</span>
                      <span className="block text-[11px] text-white/45 leading-relaxed">{meta.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl border-2 border-white/15 bg-[#161412] p-3 flex items-start gap-2.5">
              <ShieldCheck size={15} className="text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-[11px] text-white/55 leading-relaxed m-0">
                Secrets and codes are protected by your MasterPass. Unlock when prompted to include readable
                values; skip and the file is exported exactly as stored, with an{' '}
                <span className="font-mono text-white/70">_encrypted</span> filename.
              </p>
            </div>

            {exportDone && (
              <div className="rounded-2xl border-2 border-emerald-500/30 bg-emerald-500/5 p-3 text-[11px] text-emerald-300 font-medium">
                Exported {exportDone.total} item{exportDone.total === 1 ? '' : 's'}
                {exportDone.decrypted ? ' with readable secrets.' : ' in their stored encrypted form.'}
                {exportDone.partial ? ' Some rows could not be decrypted and stayed encrypted.' : ''}
              </div>
            )}

            <button
              type="button"
              onClick={() => void runExport()}
              disabled={busy}
              className="w-full h-11 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] disabled:opacity-60 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all border-2 border-[#6366F1]"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              {busy ? 'Preparing…' : 'Export data'}
            </button>
          </>
        ) : (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.markdown,.txt,.zip,.json,text/markdown,application/zip,application/json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.currentTarget.value = '';
                if (file) void handleFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const file = event.dataTransfer.files?.[0];
                if (file) void handleFile(file);
              }}
              className="w-full rounded-2xl border-2 border-dashed border-white/25 hover:border-[#6366F1]/60 bg-[#161412] p-6 flex flex-col items-center gap-2 transition-colors"
            >
              <span className="w-10 h-10 rounded-2xl bg-[#6366F1]/10 border-2 border-[#6366F1]/30 text-[#818CF8] flex items-center justify-center">
                <Upload size={18} />
              </span>
              <span className="text-xs font-bold text-white">Choose a file or drop it here</span>
              <span className="text-[11px] text-white/45 text-center leading-relaxed">
                Markdown, text, ZIP archives, or a {getPublicProductName()} export JSON. ZIPs are unpacked on this device.
              </span>
            </button>

            {importFileName && (
              <p className="text-[11px] text-white/50 font-mono m-0 truncate">
                {importFileName}
                {zipEntries.length > 0 ? ` · ${zipEntries.length} readable file${zipEntries.length === 1 ? '' : 's'}` : ''}
              </p>
            )}

            {zipEntries.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {zipEntries.map((entry, index) => (
                  <button
                    key={`${entry.name}-${index}`}
                    type="button"
                    onClick={() => pickEntry(index)}
                    className={`px-2.5 py-1.5 rounded-lg border-2 text-[10px] font-bold flex items-center gap-1.5 transition-colors ${
                      index === activeEntry
                        ? 'bg-[#161412] border-[#6366F1]/60 text-white'
                        : 'bg-[#000000] border-white/15 text-white/55 hover:text-white'
                    }`}
                  >
                    {entry.name.toLowerCase().endsWith('.json') ? <FileArchive size={11} /> : <FileText size={11} />}
                    <span className="max-w-[160px] truncate">{entry.name}</span>
                  </button>
                ))}
              </div>
            )}

            {importError && (
              <div className="rounded-2xl border-2 border-rose-500/40 bg-rose-500/5 p-3 flex items-start gap-2 text-[11px] text-rose-300 font-medium">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                <span>{importError}</span>
              </div>
            )}

            {bundlePreview && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['Ideas', bundlePreview.counts.notes],
                      ['Goals', bundlePreview.counts.goals],
                      ['Forms', bundlePreview.counts.forms],
                      ['Events', bundlePreview.counts.events],
                      ['Secrets', bundlePreview.counts.secrets],
                      ['Codes', bundlePreview.counts.codes],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-[#161412] border-2 border-white/15 p-2.5">
                      <span className="block text-[9px] font-mono uppercase tracking-wider text-white/40 font-bold">
                        {label}
                      </span>
                      <span className="block text-xs font-mono text-white font-bold mt-0.5">{value}</span>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-white/50 leading-relaxed m-0">
                  {bundlePreview.plaintext || bundleNeedsSealing(bundlePreview)
                    ? 'This file contains readable secrets. You will be asked to unlock the vault so they can be re-protected before import.'
                    : 'This file keeps your existing encryption. No unlock is needed for the secrets.'}
                </p>
                <button
                  type="button"
                  onClick={() => void runBundleImport()}
                  disabled={busy || bundlePreviewTotal === 0}
                  className="w-full h-11 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] disabled:opacity-60 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all border-2 border-[#6366F1]"
                >
                  {busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                  {busy ? 'Importing…' : `Import ${bundlePreviewTotal} item${bundlePreviewTotal === 1 ? '' : 's'}`}
                </button>
              </div>
            )}

            {sections.length > 0 && (
              <div className="space-y-3">
                {lowConfidenceCount > 0 && (
                  <div className="rounded-2xl border-2 border-amber-500/40 bg-amber-500/5 p-3 flex items-start gap-2 text-[11px] text-amber-300 font-medium">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <span>
                      {lowConfidenceCount} section{lowConfidenceCount === 1 ? '' : 's'} could be an idea or a goal.
                      Confirm what each one should become before importing.
                    </span>
                  </div>
                )}
                <div className="space-y-2">
                  {sections.map((section) => {
                    const kind = sectionKinds[section.id] ?? section.suggestedKind;
                    return (
                      <div
                        key={section.id}
                        className={`rounded-2xl border-2 p-3 space-y-2 ${
                          kind === 'skip' ? 'border-white/10 opacity-50' : 'border-white/15 bg-[#161412]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white m-0 truncate">{section.title}</p>
                            <p className="text-[10px] text-white/40 m-0">
                              {section.body.length} chars
                              {section.taskCount > 0 ? ` · ${section.taskCount} task${section.taskCount === 1 ? '' : 's'}` : ''}
                              {section.confidence === 'low' ? ' · needs a decision' : ''}
                            </p>
                          </div>
                          <select
                            value={kind}
                            onChange={(event) =>
                              setSectionKinds((current) => ({
                                ...current,
                                [section.id]: event.target.value as MarkdownImportKind,
                              }))
                            }
                            className="h-8 rounded-lg bg-black border-2 border-white/20 text-[11px] font-bold text-white px-2"
                          >
                            <option value="note">Idea</option>
                            <option value="goal">Goal</option>
                            <option value="skip">Skip</option>
                          </select>
                        </div>
                        <p className="text-[11px] text-white/45 leading-relaxed m-0 line-clamp-3">
                          {section.body.slice(0, 220) || 'Empty section'}
                        </p>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => void runMarkdownImport()}
                  disabled={busy || markdownSelection.length === 0}
                  className="w-full h-11 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] disabled:opacity-60 text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all border-2 border-[#6366F1]"
                >
                  {busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                  {busy
                    ? 'Importing…'
                    : `Import ${markdownSelection.length} item${markdownSelection.length === 1 ? '' : 's'}`}
                </button>
              </div>
            )}

            {summary && (
              <div className="rounded-2xl border-2 border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1 text-[11px] text-emerald-300 font-medium">
                <p className="m-0">
                  Imported {totalRows(summary)} item{totalRows(summary) === 1 ? '' : 's'}
                  {summary.failed > 0 ? ` · ${summary.failed} skipped` : ''}.
                </p>
                {summary.errors.slice(0, 4).map((error, index) => (
                  <p key={index} className="m-0 text-rose-300/90">
                    {error}
                  </p>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {status && (
        <div className="shrink-0 px-5 py-3 border-t-2 border-white/15 bg-[#161412]">
          <p className="text-[11px] text-white/60 font-medium m-0 flex items-center gap-2">
            {busy && <Loader2 size={12} className="animate-spin" />}
            {status}
          </p>
        </div>
      )}
    </div>
  );
}
