/**
 * Single password policy for the human account (Better Auth credentials) and
 * the self-provisioned vault master password, which are kept identical.
 * Managed-keychain passwords are machine-generated and never use this floor.
 */
export const ACCOUNT_PASSWORD_MIN_LENGTH = 16;

export type PasswordIdentity = {
  email?: string | null;
  username?: string | null;
  name?: string | null;
};

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'passw0rd',
  '12345678',
  '123456789',
  '1234567890',
  'qwertyui',
  'qwertyuiop',
  'masterpassword',
  'admin123',
  'letmein1',
  'iloveyou',
  'welcome1',
  'changeme',
]);

function normalizeIdentityPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function validateAccountPassword(
  password: string,
  identity: PasswordIdentity = {},
): string | null {
  if (!password || password.length < ACCOUNT_PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${ACCOUNT_PASSWORD_MIN_LENGTH} characters.`;
  }

  const lowered = password.trim().toLowerCase();
  if (COMMON_PASSWORDS.has(lowered)) {
    return 'Password is too common or easy to guess.';
  }

  const normalizedPassword = normalizeIdentityPart(lowered);
  const candidates = new Set<string>();

  const email = identity.email?.trim().toLowerCase() || '';
  if (email) {
    candidates.add(normalizeIdentityPart(email));
    const local = email.split('@')[0];
    if (local) candidates.add(normalizeIdentityPart(local));
  }
  if (identity.username) candidates.add(normalizeIdentityPart(identity.username));
  if (identity.name) {
    candidates.add(normalizeIdentityPart(identity.name));
    for (const token of identity.name.trim().toLowerCase().split(/\s+/)) {
      candidates.add(normalizeIdentityPart(token));
    }
  }

  for (const candidate of candidates) {
    if (candidate.length >= 3 && normalizedPassword.includes(candidate)) {
      return 'Password must not contain your name, username, or email.';
    }
  }

  return null;
}
