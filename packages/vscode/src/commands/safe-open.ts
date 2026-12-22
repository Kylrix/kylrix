import * as vscode from 'vscode';

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  );
}

/**
 * Server responses and API payloads can influence these URLs. Only open
 * browser-safe http(s) targets so a malicious or compromised response cannot
 * trigger arbitrary local protocol handlers via `vscode.env.openExternal`.
 */
export function isSafeExternalUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length > 4096) return false;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:') return true;
    if (url.protocol === 'http:') return isLoopbackHost(url.hostname);
    return false;
  } catch {
    return false;
  }
}

export async function openSafeExternalUrl(raw: unknown): Promise<boolean> {
  if (!isSafeExternalUrl(raw)) return false;
  await vscode.env.openExternal(vscode.Uri.parse(raw));
  return true;
}
