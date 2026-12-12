'use client';

import React, { useState } from 'react';
import { Activity, Lock, Sparkles, Loader2 } from 'lucide-react';
import { useSubscription } from '@/context/subscription/SubscriptionContext';
import { billingTierLabel } from '@/lib/subscription/tier-resolution';
import { isSelfHostedDeployment } from '@/lib/deployment/surface';
import { BillingDrawer } from '@/components/overlays/BillingDrawer';
import AuditLogPanel from '@/components/admin/AuditLogPanel';

export function AuditLogsTab() {
  const { currentTier, isLoading } = useSubscription();
  // Organization audit trails are a Teams/Org capability. Lifetime is a
  // Pro-equivalent plan and deliberately does not unlock this tab.
  const hasAuditAccess = currentTier === 'TEAMS' || currentTier === 'ORG' || isSelfHostedDeployment();
  const [billingDrawerOpen, setBillingDrawerOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="p-12 text-center text-white/40 text-xs font-mono flex items-center justify-center gap-2">
        <Loader2 size={18} className="animate-spin text-[#6366F1]" />
        <span>Checking plan access...</span>
      </div>
    );
  }

  if (!hasAuditAccess) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-black font-clash text-white tracking-tight flex items-center gap-2">
            <Activity className="text-[#6366F1]" size={22} />
            <span>Audit Logs</span>
          </h2>
          <p className="text-xs text-white/40 font-semibold mt-1">
            Trace collaboration, workspace, security, and plan activity across your account.
          </p>
        </div>

        <div className="bg-[#000000] border-2 border-white/20 rounded-[28px] p-6 md:p-8 shadow-2xl relative overflow-hidden">
          <div className="absolute -top-16 -right-16 w-48 h-48 bg-[#6366F1]/10 rounded-full pointer-events-none" />

          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
            <div className="space-y-3 max-w-xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#6366F1]/10 border border-[#6366F1]/30 text-[#818CF8] text-[10px] font-mono font-bold uppercase tracking-wider">
                <Lock size={12} />
                <span>Teams Plan Exclusive</span>
              </div>

              <h3 className="text-lg font-black text-white font-clash tracking-tight">
                Audit Logs are unlocked with Teams
              </h3>

              <p className="text-xs text-white/60 leading-relaxed font-medium">
                See collaborator invites, workspace changes, API key activity, and plan events in one
                trail. Organization audit history is included with the{' '}
                <span className="text-white font-bold">Teams</span> and{' '}
                <span className="text-white font-bold">Organization</span> plans. Team creation and
                collaborator sharing remain free on every plan.
              </p>
            </div>

            <div className="flex flex-col items-center gap-3 w-full md:w-auto shrink-0">
              <button
                type="button"
                onClick={() => setBillingDrawerOpen(true)}
                className="w-full md:w-auto h-12 px-6 rounded-xl bg-[#6366F1] hover:bg-[#5254E8] text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_0_20px_rgba(99,102,241,0.35)] border-2 border-[#6366F1]"
              >
                <Sparkles size={16} />
                <span>Upgrade to Teams Plan</span>
              </button>
              <span className="text-[10px] text-white/40 font-mono">
                Current Plan: {billingTierLabel(currentTier)}
              </span>
            </div>
          </div>
        </div>

        {billingDrawerOpen && (
          <BillingDrawer isOpen={billingDrawerOpen} onClose={() => setBillingDrawerOpen(false)} />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-black font-clash text-white tracking-tight flex items-center gap-2">
          <Activity className="text-[#6366F1]" size={22} />
          <span>Audit Logs</span>
        </h2>
        <p className="text-xs text-white/40 font-semibold mt-1">
          Trace collaboration, workspace, security, and plan activity across your account.
        </p>
      </div>

      <AuditLogPanel title="Team Audit Log" />
    </div>
  );
}
