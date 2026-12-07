'use client';

import { useCallback, useEffect, useState } from 'react';
import { Drawer } from '@/lib/openbricks/primitives';
import { Zap, X, Trash2, Plus, Bell, FileText } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  listRules,
  saveRules,
  type AutomationRule,
  type RuleTrigger,
  type RuleAction,
} from '@/lib/rules/engine';
import { ulid } from '@/lib/utils/ulid';

const TRIGGER_OPTIONS: { value: RuleTrigger['type']; label: string }[] = [
  { value: 'goal_due_soon', label: 'A goal is due soon' },
  { value: 'goal_overdue', label: 'A goal becomes overdue' },
  { value: 'vault_idle', label: 'A secret has not been updated for a while' },
];

const ACTION_OPTIONS: { value: RuleAction['type']; label: string }[] = [
  { value: 'notify', label: 'Send me a notification' },
  { value: 'create_note', label: 'Create a note' },
];

function triggerLabel(trigger: RuleTrigger): string {
  if (trigger.type === 'goal_due_soon') return `Goal due within ${trigger.hours || 24}h`;
  if (trigger.type === 'goal_overdue') return 'Goal overdue';
  return `Secret idle for ${trigger.days || 90} days`;
}

export default function RulesDrawer({ open, onClose, userId }: { open: boolean; onClose: () => void; userId: string }) {
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState<RuleTrigger['type']>('goal_overdue');
  const [hours, setHours] = useState(24);
  const [days, setDays] = useState(90);
  const [actionType, setActionType] = useState<RuleAction['type']>('notify');
  const [message, setMessage] = useState('');

  const reload = useCallback(async () => {
    setRules(await listRules(userId));
  }, [userId]);

  useEffect(() => {
    if (open) void reload();
  }, [open, reload]);

  const toggleRule = async (rule: AutomationRule) => {
    const next = rules.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled, lastFiredKey: undefined } : r));
    setRules(next);
    await saveRules(userId, next);
  };

  const deleteRule = async (rule: AutomationRule) => {
    const next = rules.filter((r) => r.id !== rule.id);
    setRules(next);
    await saveRules(userId, next);
    toast.success('Rule deleted');
  };

  const createRule = async () => {
    if (!name.trim()) {
      toast.error('Give the rule a name');
      return;
    }
    const trigger: RuleTrigger =
      triggerType === 'goal_due_soon'
        ? { type: 'goal_due_soon', hours: Math.max(1, hours) }
        : triggerType === 'vault_idle'
          ? { type: 'vault_idle', days: Math.max(7, days) }
          : { type: 'goal_overdue' };
    const action: RuleAction =
      actionType === 'notify'
        ? { type: 'notify', message: message.trim() || `Automation: ${name.trim()}` }
        : { type: 'create_note', noteTitle: message.trim() || name.trim() };
    const rule: AutomationRule = {
      id: `rule_${ulid()}`,
      name: name.trim(),
      enabled: true,
      trigger,
      action,
      createdAt: Date.now(),
    };
    const next = [rule, ...rules];
    setRules(next);
    await saveRules(userId, next);
    setCreating(false);
    setName('');
    setMessage('');
    toast.success('Rule created');
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      keepMounted={false}
      disablePortal={true}
      PaperProps={{
        sx: {
          bgcolor: '#000000',
          width: { xs: '100vw', sm: 420 },
          maxWidth: '100vw',
          height: '100vh',
          borderLeft: '1px solid rgba(255,255,255,0.08)',
          p: { xs: 2, sm: 3 },
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
          overflowX: 'hidden',
        },
      }}
    >
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2.5">
          <Zap size={20} className="text-[#A855F7]" />
          <h2 className="text-lg font-black text-white font-clash">Automation Rules</h2>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-colors" aria-label="Close">
          <X size={16} />
        </button>
      </div>

      <p className="text-white/50 text-xs font-medium mb-5 leading-relaxed">
        Rules run on this device and check your local data. They never send your information anywhere.
      </p>

      <div className="flex flex-col gap-3 flex-1 overflow-y-auto min-h-0">
        {!creating && (
          <button
            onClick={() => setCreating(true)}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#A855F7]/10 border-2 border-[#A855F7]/40 text-[#A855F7] font-black text-xs hover:bg-[#A855F7]/20 transition-colors"
          >
            <Plus size={15} />
            New Rule
          </button>
        )}

        {creating && (
          <div className="rounded-2xl border-2 border-[#A855F7]/30 bg-[#161412] p-4 flex flex-col gap-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Rule name (e.g. Nudge me about overdue goals)"
              className="w-full px-3 py-2.5 rounded-xl bg-black border-2 border-white/10 text-white text-sm font-bold placeholder:text-white/30 focus:border-[#A855F7]/60 outline-none"
            />
            <div className="flex flex-col gap-1.5">
              <label className="text-white/40 text-[0.68rem] font-black uppercase tracking-wider">When</label>
              <select
                value={triggerType}
                onChange={(e) => setTriggerType(e.target.value as RuleTrigger['type'])}
                className="px-3 py-2.5 rounded-xl bg-black border-2 border-white/10 text-white text-sm font-bold outline-none focus:border-[#A855F7]/60"
              >
                {TRIGGER_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              {triggerType === 'goal_due_soon' && (
                <div className="flex items-center gap-2 text-white/60 text-xs font-bold">
                  within
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={hours}
                    onChange={(e) => setHours(parseInt(e.target.value) || 24)}
                    className="w-20 px-2 py-1.5 rounded-lg bg-black border-2 border-white/10 text-white text-xs font-bold outline-none focus:border-[#A855F7]/60"
                  />
                  hours
                </div>
              )}
              {triggerType === 'vault_idle' && (
                <div className="flex items-center gap-2 text-white/60 text-xs font-bold">
                  after
                  <input
                    type="number"
                    min={7}
                    max={3650}
                    value={days}
                    onChange={(e) => setDays(parseInt(e.target.value) || 90)}
                    className="w-20 px-2 py-1.5 rounded-lg bg-black border-2 border-white/10 text-white text-xs font-bold outline-none focus:border-[#A855F7]/60"
                  />
                  days
                </div>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-white/40 text-[0.68rem] font-black uppercase tracking-wider">Then</label>
              <select
                value={actionType}
                onChange={(e) => setActionType(e.target.value as RuleAction['type'])}
                className="px-3 py-2.5 rounded-xl bg-black border-2 border-white/10 text-white text-sm font-bold outline-none focus:border-[#A855F7]/60"
              >
                {ACTION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <input
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={actionType === 'notify' ? 'Notification message' : 'Note title'}
                className="w-full px-3 py-2.5 rounded-xl bg-black border-2 border-white/10 text-white text-sm font-bold placeholder:text-white/30 focus:border-[#A855F7]/60 outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => void createRule()}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#A855F7] hover:bg-[#9333EA] text-white font-black text-xs transition-colors"
              >
                Create Rule
              </button>
              <button
                onClick={() => setCreating(false)}
                className="px-4 py-2.5 rounded-xl bg-[#161412] border-2 border-white/10 text-white/60 hover:text-white font-black text-xs transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {rules.length === 0 && !creating ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-white/50">
            <Zap size={26} className="text-[#A855F7]/50" />
            <span className="text-sm font-bold text-center px-6">No rules yet. Create one to automate reminders and notes.</span>
          </div>
        ) : (
          rules.map((rule) => (
            <div key={rule.id} className="rounded-2xl border-2 border-white/10 bg-[#161412] p-4 flex flex-col gap-2.5">
              <div className="flex items-start gap-2.5">
                <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${rule.enabled ? 'bg-[#10B981]' : 'bg-white/20'}`} />
                <div className="min-w-0 flex-1">
                  <div className="text-white font-extrabold text-sm leading-snug">{rule.name}</div>
                  <div className="text-white/50 text-xs font-medium mt-1 leading-relaxed flex items-center gap-1.5 flex-wrap">
                    <span className="text-[#A855F7] font-bold">{triggerLabel(rule.trigger)}</span>
                    <span>→</span>
                    <span className="flex items-center gap-1">
                      {rule.action.type === 'notify' ? <Bell size={12} /> : <FileText size={12} />}
                      {rule.action.type === 'notify' ? 'Notify me' : 'Create a note'}
                    </span>
                  </div>
                  {rule.action.type === 'notify' && rule.action.message && (
                    <div className="text-white/40 text-[0.7rem] font-medium mt-1 italic truncate">&ldquo;{rule.action.message}&rdquo;</div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 pl-4">
                <button
                  onClick={() => void toggleRule(rule)}
                  className={`px-3 py-1.5 rounded-lg font-black text-[0.68rem] transition-colors ${
                    rule.enabled
                      ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                      : 'bg-white/5 text-white/40 border border-white/10'
                  }`}
                >
                  {rule.enabled ? 'ON' : 'OFF'}
                </button>
                <button
                  onClick={() => void deleteRule(rule)}
                  className="p-1.5 rounded-lg text-white/40 hover:text-[#FF453A] hover:bg-[#FF453A]/10 transition-colors"
                  aria-label="Delete rule"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </Drawer>
  );
}
