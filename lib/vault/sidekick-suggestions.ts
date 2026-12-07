/**
 * Local-only "Vault Sidekick" recommendations.
 *
 * Everything here is deterministic and computed on-device from already-cached
 * rows. No network calls, no AI requests, no telemetry. Passwords are compared
 * in memory only and are never included in suggestion text.
 */

import { isWeakPassword } from './audit';

export type VaultSuggestionSeverity = 'critical' | 'recommended' | 'tip';

export interface VaultSuggestion {
  id: string;
  severity: VaultSuggestionSeverity;
  title: string;
  detail: string;
}

export interface SidekickCredentialInput {
  id: string;
  name?: string;
  username?: string;
  password?: string;
  url?: string;
  notes?: string;
  isEnv?: boolean;
  isPublic?: boolean;
  isGuest?: boolean;
  updatedAt?: string;
  createdAt?: string;
}

export interface SidekickTotpInput {
  id: string;
  issuer?: string;
  accountName?: string;
}

const SEVERITY_ORDER: Record<VaultSuggestionSeverity, number> = {
  critical: 0,
  recommended: 1,
  tip: 2,
};

const STALE_DAYS = 180;
const MIN_LONG_PASSWORD = 12;

function ageInDays(iso?: string, now = Date.now()): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t) || t <= 0) return null;
  return Math.floor((now - t) / 86_400_000);
}

function normalize(value?: string): string {
  return (value || '').trim().toLowerCase();
}

function credentialMatchesTotp(
  credential: SidekickCredentialInput,
  totp: SidekickTotpInput,
): boolean {
  const account = normalize(totp.accountName);
  if (account && normalize(credential.username) === account) return true;
  const issuer = normalize(totp.issuer);
  if (issuer.length < 2) return false;
  const haystack = `${normalize(credential.url)} ${normalize(credential.name)}`;
  return haystack.includes(issuer);
}

function sortSuggestions(list: VaultSuggestion[]): VaultSuggestion[] {
  return [...list].sort((a, b) => {
    const bySeverity = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    return bySeverity !== 0 ? bySeverity : a.title.localeCompare(b.title);
  });
}

export function computeCredentialSuggestions(input: {
  credential: SidekickCredentialInput;
  others: SidekickCredentialInput[];
  totps: SidekickTotpInput[];
  vaultUnlocked: boolean;
  now?: number;
}): VaultSuggestion[] {
  const { credential, others, totps, vaultUnlocked, now = Date.now() } = input;
  const out: VaultSuggestion[] = [];
  const password = vaultUnlocked ? credential.password : undefined;
  const isEnv = Boolean(credential.isEnv);

  if (password) {
    const reused = others.filter(
      (other) => other.id !== credential.id && other.password && other.password === password,
    );
    if (reused.length > 0) {
      out.push({
        id: 'reused-password',
        severity: 'critical',
        title: 'The same password protects other secrets',
        detail: `${reused.length + 1} saved secrets share this password. If one site leaks, the others are exposed too — give each one its own password.`,
      });
    }

    const weakness = isWeakPassword(password);
    if (weakness.weak) {
      out.push({
        id: 'weak-password',
        severity: 'critical',
        title: 'This password is easy to guess',
        detail: `It is ${weakness.reasons.join(', ')}. A long mix of words, numbers and symbols is much harder to break.`,
      });
    } else if (password.length < MIN_LONG_PASSWORD) {
      out.push({
        id: 'short-password',
        severity: 'recommended',
        title: 'A longer password would be stronger',
        detail: `This one is ${password.length} characters. ${MIN_LONG_PASSWORD}+ characters gives you a large safety margin with no extra effort.`,
      });
    }
  }

  const days = ageInDays(credential.updatedAt || credential.createdAt, now);
  if (days !== null && days >= STALE_DAYS) {
    out.push({
      id: 'stale-secret',
      severity: 'recommended',
      title: 'This secret is due for a refresh',
      detail: `It has not changed in ${Math.floor(days / 30)} months. Rotating old passwords limits the damage from leaks you may never hear about.`,
    });
  }

  if (credential.url && /^http:\/\//i.test(credential.url.trim())) {
    out.push({
      id: 'insecure-url',
      severity: 'recommended',
      title: 'This website link is not secure',
      detail: 'The saved address starts with http:// instead of https://. Update it to the secure version so you are not signing in over an unprotected connection.',
    });
  }

  if (credential.isPublic || credential.isGuest) {
    out.push({
      id: 'shared-publicly',
      severity: 'recommended',
      title: 'This secret is shared outside your locker',
      detail: 'Public sharing is on for this item. If it was meant to stay private, turn sharing off in the share menu.',
    });
  }

  // Account/recovery fields may still be encrypted while locked — never claim
  // they are missing just because we cannot read them.
  if (vaultUnlocked && !isEnv && !credential.username && !credential.isPublic) {
    out.push({
      id: 'missing-account',
      severity: 'tip',
      title: 'Add the account name',
      detail: 'Saving the username or email makes this entry easier to find, autofill and match with its one-time code.',
    });
  }

  if (vaultUnlocked && !isEnv && !credential.notes) {
    out.push({
      id: 'missing-recovery-notes',
      severity: 'tip',
      title: 'Keep recovery details here',
      detail: 'Add backup codes or the steps you used to set this account up. Future-you will thank present-you the day access breaks.',
    });
  }

  if (vaultUnlocked && totps.length > 0 && (credential.username || credential.url)) {
    const hasMatchingCode = totps.some((totp) => credentialMatchesTotp(credential, totp));
    if (!hasMatchingCode) {
      out.push({
        id: 'missing-one-time-code',
        severity: 'tip',
        title: 'No one-time code saved for this login',
        detail: 'You already keep one-time codes for other accounts. Adding one here would protect this login even if the password is stolen.',
      });
    }
  }

  if (!vaultUnlocked) {
    out.push({
      id: 'locked-vault',
      severity: 'tip',
      title: 'Unlock your vault for a deeper review',
      detail: 'Password age, strength and reuse checks run only after unlock, and they still never leave this device.',
    });
  }

  return sortSuggestions(out);
}

export function computeTotpSuggestions(input: {
  totp: SidekickTotpInput;
  totps: SidekickTotpInput[];
  credentials: SidekickCredentialInput[];
  vaultUnlocked: boolean;
}): VaultSuggestion[] {
  const { totp, totps, credentials, vaultUnlocked } = input;
  const out: VaultSuggestion[] = [];
  const issuer = normalize(totp.issuer);
  const account = normalize(totp.accountName);

  // Labels may still be encrypted while locked — only judge them once readable.
  if (!issuer && vaultUnlocked) {
    out.push({
      id: 'totp-missing-name',
      severity: 'tip',
      title: 'Give this code a name',
      detail: 'A service name makes codes easy to pick out at a glance, especially when you are in a hurry.',
    });
  }

  if (!account && vaultUnlocked) {
    out.push({
      id: 'totp-missing-account',
      severity: 'tip',
      title: 'Add the account name',
      detail: 'Save which account this code belongs to so codes never get mixed up between services.',
    });
  }

  if (issuer && account) {
    const duplicates = totps.filter(
      (other) =>
        other.id !== totp.id &&
        normalize(other.issuer) === issuer &&
        normalize(other.accountName) === account,
    );
    if (duplicates.length > 0) {
      out.push({
        id: 'totp-duplicate',
        severity: 'recommended',
        title: 'More than one code exists for this account',
        detail: `${duplicates.length + 1} saved codes share this service and account. Remove the extras so you always scan the one that still works.`,
      });
    }
  }

  if (issuer || account) {
    const match = credentials.find((credential) => credentialMatchesTotp(credential, totp));
    if (!match && credentials.length > 0 && vaultUnlocked) {
      out.push({
        id: 'totp-missing-login',
        severity: 'recommended',
        title: 'No saved login for this code',
        detail: 'Keep the login beside its one-time code. That way recovery details, the password and the code stay in one place.',
      });
    }
    if (match && vaultUnlocked && !match.notes) {
      out.push({
        id: 'totp-login-missing-notes',
        severity: 'tip',
        title: 'The related login has no backup details',
        detail: 'Add recovery codes or setup notes to the matching login so a lost device does not lock you out.',
      });
    }
  }

  if (!vaultUnlocked) {
    out.push({
      id: 'locked-vault',
      severity: 'tip',
      title: 'Unlock your vault for a deeper review',
      detail: 'Cross-checks with your saved logins run only after unlock, and they still never leave this device.',
    });
  }

  return sortSuggestions(out);
}
