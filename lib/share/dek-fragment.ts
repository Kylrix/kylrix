/**
 * Single encoding for the DEK path segment on public share links.
 *
 * Producers must emit URL-safe base64 without padding (no `+`, `/`, `=`) so the
 * fragment survives path routing; consumers must accept URL-safe, standard,
 * padded, and percent-encoded variants so older links keep working.
 */

export function encodeDekFragment(rawBase64: string): string {
  return rawBase64.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeDekFragment(fragment: string): string {
  let value = fragment.trim();
  try {
    value = decodeURIComponent(value);
  } catch {}
  value = value.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '+');
  const pad = (4 - (value.length % 4)) % 4;
  return value + '='.repeat(pad);
}
