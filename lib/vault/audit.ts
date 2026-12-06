/**
 * Local-only vault health audit. Passwords are analyzed in memory only and are
 * never persisted, logged, or transmitted. Breach checks use k-anonymity: only
 * the first 5 hex chars of the SHA-1 fingerprint leave the device.
 */

export interface AuditItem {
  id: string;
  name: string;
  password: string;
}

export interface AuditFinding {
  severity: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  itemNames: string[];
}

export interface AuditResult {
  total: number;
  analyzed: number;
  score: number;
  findings: AuditFinding[];
}

const COMMON_PASSWORDS = new Set([
  'password', '123456', '12345678', '1234', 'qwerty', 'abc123', 'football',
  'monkey', 'letmein', 'dragon', '111111', 'baseball', 'iloveyou', 'trustno1',
  'sunshine', 'master', 'welcome', 'shadow', 'ashley', 'michael', 'ninja',
  'mustang', 'password1', 'admin', 'superman', 'batman', 'login', 'princess',
  'solo', 'starwars', 'whatever', 'donald', 'flower', 'hottie', 'loveme',
  'zaq1zaq1', 'qazwsx', 'freedom', 'charlie', 'pepper', 'hockey', 'killer',
]);

export function isWeakPassword(password: string): { weak: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (password.length < 8) reasons.push('shorter than 8 characters');
  if (COMMON_PASSWORDS.has(password.toLowerCase())) reasons.push('a very common password');
  if (/^[a-z]+$/.test(password)) reasons.push('only lowercase letters');
  if (/^[0-9]+$/.test(password) && password.length < 10) reasons.push('only numbers');
  if (/^(.)\1+$/.test(password)) reasons.push('one repeated character');
  return { weak: reasons.length > 0, reasons };
}

export function analyzeVaultPasswords(items: AuditItem[]): AuditResult {
  const analyzedItems = items.filter((i) => i.password && i.password.length > 0);
  const findings: AuditFinding[] = [];
  let score = 100;

  const byPassword = new Map<string, AuditItem[]>();
  for (const item of analyzedItems) {
    const list = byPassword.get(item.password) || [];
    list.push(item);
    byPassword.set(item.password, list);
  }

  const reusedGroups = Array.from(byPassword.entries()).filter(([, list]) => list.length > 1);
  for (const [, list] of reusedGroups) {
    const extras = list.length - 1;
    score -= extras * 8;
    findings.push({
      severity: 'warning',
      title: `Same password used ${list.length} times`,
      detail: `One password protects ${list.length} different secrets. If one service is breached, the rest fall with it.`,
      itemNames: list.map((i) => i.name),
    });
  }

  const weakItems = analyzedItems.filter((i) => isWeakPassword(i.password).weak);
  if (weakItems.length > 0) {
    score -= weakItems.length * 5;
    findings.push({
      severity: 'warning',
      title: `${weakItems.length} weak password${weakItems.length === 1 ? '' : 's'}`,
      detail: 'These passwords are easy to guess or crack. Replace them with longer, unique ones.',
      itemNames: weakItems.map((i) => i.name),
    });
  }

  if (analyzedItems.length === 0) {
    findings.push({
      severity: 'info',
      title: 'No passwords to analyze',
      detail: 'Add secrets with passwords to get a security score.',
      itemNames: [],
    });
  }

  findings.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'critical' ? -1 : b.severity === 'critical' ? 1 : a.severity === 'warning' ? -1 : 1));
  return { total: items.length, analyzed: analyzedItems.length, score: Math.max(0, Math.min(100, score)), findings };
}

async function sha1Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** k-anonymity breach lookup: only the 5-char SHA-1 prefix is sent. Returns password → breach count. */
export async function checkBreachedPasswords(passwords: string[]): Promise<Map<string, number>> {
  const unique = Array.from(new Set(passwords.filter((p) => p && p.length > 0)));
  const results = new Map<string, number>();
  await Promise.all(unique.map(async (password) => {
    try {
      const hash = (await sha1Hex(password)).toUpperCase();
      const prefix = hash.slice(0, 5);
      const suffix = hash.slice(5);
      const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
        headers: { 'Add-Padding': 'true' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.text();
      for (const line of body.split('\n')) {
        const [suf, count] = line.trim().split(':');
        if (suf && suf.toUpperCase() === suffix) {
          results.set(password, parseInt(count, 10) || 1);
          return;
        }
      }
      results.set(password, 0);
    } catch {
      results.set(password, -1);
    }
  }));
  return results;
}

export function breachFindings(items: AuditItem[], breaches: Map<string, number>): AuditFinding[] {
  const breached = items.filter((i) => (breaches.get(i.password) || 0) > 0);
  const unknown = items.filter((i) => breaches.get(i.password) === -1);
  const findings: AuditFinding[] = [];
  if (breached.length > 0) {
    const total = breached.reduce((sum, i) => sum + (breaches.get(i.password) || 0), 0);
    findings.push({
      severity: 'critical',
      title: `${breached.length} password${breached.length === 1 ? ' has' : 's have'} appeared in public data breaches`,
      detail: `These passwords are already public in known breach dumps (${total.toLocaleString()} sightings). Change them as soon as possible.`,
      itemNames: breached.map((i) => i.name),
    });
  } else if (unknown.length === 0) {
    findings.push({
      severity: 'info',
      title: 'No breached passwords found',
      detail: 'None of your passwords appeared in the public breach database checked.',
      itemNames: [],
    });
  }
  if (unknown.length > 0) {
    findings.push({
      severity: 'info',
      title: 'Some passwords could not be checked',
      detail: 'The breach database did not respond for these secrets. Try again later.',
      itemNames: unknown.map((i) => i.name),
    });
  }
  return findings;
}
