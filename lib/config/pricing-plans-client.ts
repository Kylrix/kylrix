/**
 * Client-safe pricing plan snapshot (inlined at build time via next.config.js).
 */

export type PublicPricingPlan = {
  index: number;
  name: string;
  description: string;
  priceUsd: number;
  ledgerKey: string;
  exclusiveFeatures: Array<{ id: string; label: string }>;
};

export function getPublicPricingPlans(): PublicPricingPlan[] {
  const raw = process.env.NEXT_PUBLIC_PRICING_PLANS_JSON;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as PublicPricingPlan[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Client plans with Pro/Teams fallback when build JSON is empty. */
export function getPublicPricingPlansOrDefault(): PublicPricingPlan[] {
  const plans = getPublicPricingPlans();
  if (plans.length > 0) return plans;
  return [
    {
      index: 1,
      name: 'Free',
      description: 'Universal Cloud Sync & Zero-Knowledge Vault',
      priceUsd: 0,
      ledgerKey: 'FREE',
      exclusiveFeatures: [
        { id: 'sync', label: 'Universal Cloud Sync across Web, CLI, VS Code, Discord, Telegram' },
        { id: 'vault', label: 'Full Zero-Knowledge Vault' },
        { id: 'workspaces', label: 'Unlimited workspaces · personal & agentic' },
        { id: 'agent_keys', label: 'Unlimited agent keys' },
        { id: 'tools', label: '30 requests/min · 500 requests/day for API, MCP & agents' },
        { id: 'sharing', label: 'Unlimited share links & collaborators' },
      ],
    },
    {
      index: 2,
      name: 'Pro',
      description: '20x API speed, in-app AI agents & unlimited agent keys',
      priceUsd: 10,
      ledgerKey: 'PRO',
      exclusiveFeatures: [
        { id: 'high_speed_api', label: '20x API speed (600/min, 50k calls/day)' },
        { id: 'unlimited_agent_keys', label: 'Unlimited Agent Keys' },
        { id: 'sudo_window', label: '2-Hour Sudo Window' },
        { id: 'flows', label: 'Background Webhook Flows' },
        { id: 'ai', label: 'Intelligent AI Sidekick & Agents' },
      ],
    },
    {
      index: 3,
      name: 'Teams',
      description: 'Flat $50/mo for the whole team — unlimited seats, 3,000/min, audit logs',
      priceUsd: 50,
      ledgerKey: 'TEAMS',
      exclusiveFeatures: [
        { id: 'teams_rpm', label: '3,000 requests/min (500k calls/day)' },
        { id: 'team_roles', label: 'Unlimited team roles & collaborators (no per-seat pricing)' },
        { id: 'shared_vaults', label: 'Shared Zero-Knowledge Vaults' },
        { id: 'audit_logs', label: 'Team audit logs' },
        { id: 'projects', label: 'Projects & team workspaces' },
        { id: 'group_hangouts', label: 'Group hangouts & channels' },
      ],
    },
  ];
}
