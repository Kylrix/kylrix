/**
 * @kylrix/sdk — the public client surface.
 *
 * Consumers (web app, React Native, Node/CLI) bring their own fetch, crypto,
 * and storage adapters. Never import DOM globals or React here.
 */

import { PROTOCOL_VERSION, type EntityKind } from '@kylrix/protocol';

export { PROTOCOL_VERSION };
export type { EntityKind };

export interface KylrixClientConfig {
  baseUrl: string;
  /** Called by the SDK to issue requests; lets consumers swap fetch on any runtime. */
  fetch?: typeof fetch;
  /** Bearer token (PAT/OAuth access token) or an async provider. */
  token?: string | (() => string | Promise<string>);
}

export function createKylrixClient(config: KylrixClientConfig) {
  const request = config.fetch ?? fetch;
  const resolveToken = async () => {
    if (typeof config.token === 'function') return config.token();
    return config.token;
  };

  return {
    config,
    protocolVersion: PROTOCOL_VERSION,
    async health(): Promise<{ ok: boolean }> {
      const token = await resolveToken();
      const response = await request(`${config.baseUrl}/api/v1/health`, {
        headers: token ? { authorization: `Bearer ${token}` } : undefined,
      });
      return { ok: response.ok };
    },
  };
}
