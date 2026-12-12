/**
 * Single password policy for the human account (Better Auth credentials) and
 * the self-provisioned vault master password, which are kept identical.
 * Managed-keychain passwords are machine-generated and never use this floor.
 */
export const ACCOUNT_PASSWORD_MIN_LENGTH = 16;

export function validateAccountPassword(password: string): string | null {
  if (!password || password.length < ACCOUNT_PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${ACCOUNT_PASSWORD_MIN_LENGTH} characters.`;
  }
  return null;
}
