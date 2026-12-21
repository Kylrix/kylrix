import pc from 'picocolors';
import {
  isAgentEnclaveToken,
  validateAgentTokenInput,
} from '@/lib/security/zero-exposure';

export type AetTokenSource = 'flag' | 'env';

export interface ResolvedAetToken {
  token: string;
  source: AetTokenSource;
}

export interface AetTokenOptions {
  agentToken?: string;
  token?: string;
}

/**
 * Resolves an agent enclave token in the same precedence everywhere:
 * --agent-token, an AET passed through --token, then $KYLRIX_AGENT_KEY.
 * $KYLRIX_TOKEN is never treated as an AET.
 */
export function resolveAetToken(
  opts: AetTokenOptions = {},
  env: NodeJS.ProcessEnv = process.env,
): ResolvedAetToken | null {
  if (opts.agentToken !== undefined) {
    const token = String(opts.agentToken).trim();
    if (!isAgentEnclaveToken(token)) {
      const reason = validateAgentTokenInput(token);
      throw new Error(
        reason && reason !== 'Paste your agent key'
          ? reason
          : 'This does not look like an agent key. It should start with kyl_aet_',
      );
    }
    return { token, source: 'flag' };
  }
  if (opts.token && isAgentEnclaveToken(opts.token)) {
    return { token: opts.token.trim(), source: 'flag' };
  }
  const fromEnv = env.KYLRIX_AGENT_KEY?.trim();
  if (fromEnv && isAgentEnclaveToken(fromEnv)) {
    return { token: fromEnv, source: 'env' };
  }
  return null;
}

export function shouldUseAetMode(
  opts: AetTokenOptions = {},
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (opts.agentToken !== undefined) return true;
  if (opts.token && isAgentEnclaveToken(opts.token)) return true;
  return Boolean(env.KYLRIX_AGENT_KEY && isAgentEnclaveToken(env.KYLRIX_AGENT_KEY));
}

export function warnIfAetFromFlag(resolved: ResolvedAetToken | null): void {
  if (resolved?.source !== 'flag') return;
  console.warn(
    pc.yellow('Your agent key may be saved in shell history. Prefer: export KYLRIX_AGENT_KEY=…'),
  );
}

export function noAgentKeyMessage(): string {
  return 'No agent key found. Set KYLRIX_AGENT_KEY or pass --agent-token.';
}
