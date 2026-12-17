'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { getPublicProductName } from '@/lib/config/product-client';

const MCP_ENDPOINT = 'https://kylrix.tech/mcp';
const INSTALL_COMMAND = 'npm install -g @kylrix/cli';
const AGENT_SETUP_COMMAND = 'kylrix setup --agent';
const LOGIN_COMMAND = 'kylrix login';
const SELFHOST_COMMAND =
  'docker run -d --name kylrix -p 5003:3000 -v kylrix-data:/app/data -e BETTER_AUTH_SECRET=$(openssl rand -hex 32) ghcr.io/kylrix/kylrix:latest';
const CLI_SELFHOST_COMMAND = 'kylrix selfhost';

const ACCENT = {
  indigo: '#6366F1',
  emerald: '#10B981',
  amber: '#F59E0B',
  purple: '#A855F7',
};

const PILLARS = [
  {
    index: '01',
    title: 'Secrets stay home',
    body: 'Keys unlock in memory for one command, then vanish.',
    tag: 'local vault',
    accent: ACCENT.emerald,
  },
  {
    index: '02',
    title: 'One memory',
    body: 'Claude Code, Codex, and Cursor share the same thread.',
    tag: 'shared session',
    accent: ACCENT.indigo,
  },
  {
    index: '03',
    title: 'Yours to keep',
    body: 'Local-first, self-hostable, and fully offline.',
    tag: 'no lock-in',
    accent: ACCENT.purple,
  },
];

const SURFACES = [
  { name: 'Claude Code', accent: ACCENT.emerald },
  { name: 'Codex', accent: ACCENT.indigo },
  { name: 'Cursor', accent: ACCENT.purple },
  { name: 'VS Code', accent: ACCENT.amber },
  { name: 'MCP', accent: ACCENT.indigo },
  { name: 'REST', accent: ACCENT.emerald },
  { name: 'WebMCP', accent: ACCENT.purple },
];

const PLANS = [
  {
    name: 'Free',
    price: '$0',
    detail: 'Cloud sync, vault, MCP, personal workspace only',
    accent: ACCENT.emerald,
    tag: 'start here',
  },
  {
    name: 'Pro',
    price: '$10',
    detail: '20× API speed, unlimited workspaces & agent keys',
    accent: ACCENT.indigo,
    tag: 'most popular',
    featured: true,
  },
  {
    name: 'Teams',
    price: '$50',
    detail: 'Flat for the whole team — unlimited seats & collaborators, audit logs',
    accent: ACCENT.amber,
    tag: 'unlimited seats',
  },
];

function outlineStroke(color: string): React.CSSProperties {
  return { WebkitTextStroke: `1px ${color}`, color: 'transparent' };
}

function PlusMark({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden
      width="9"
      height="9"
      viewBox="0 0 9 9"
      className={`pointer-events-none absolute ${className}`}
    >
      <path d="M4.5 0v9M0 4.5h9" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
    </svg>
  );
}

function SectionLabel({
  index,
  children,
  accent = ACCENT.indigo,
}: {
  index: string;
  children: React.ReactNode;
  accent?: string;
}) {
  return (
    <p className="flex items-center gap-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.22em]">
      <span aria-hidden className="inline-block h-2 w-2" style={{ backgroundColor: accent }} />
      <span>
        {index} / {children}
      </span>
    </p>
  );
}

function InstallChip({
  compact = false,
  wrap = false,
  command = INSTALL_COMMAND,
  prefix = '$',
}: {
  compact?: boolean;
  wrap?: boolean;
  command?: string;
  prefix?: string;
}) {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }, [command]);

  return (
    <div
      className={`group flex w-full items-center justify-between gap-4 rounded-xl border border-white/20 bg-black transition-colors hover:border-[#6366F1] ${
        compact ? 'px-3 py-2.5' : 'px-4 py-3.5'
      }`}
    >
      <code
        className={`font-mono text-white ${compact ? 'text-[12px]' : 'text-[13px] sm:text-sm'} ${
          wrap ? 'whitespace-pre-wrap break-all text-left' : 'truncate'
        }`}
      >
        {prefix && <span className="mr-2 select-none text-[#6366F1]">{prefix}</span>}
        {command}
      </code>
      <button
        type="button"
        onClick={copy}
        className={`shrink-0 border-l border-white/15 pl-4 font-mono text-[10px] font-bold uppercase tracking-[0.18em] transition-colors ${
          copied ? 'text-[#10B981]' : 'text-[#6366F1] hover:text-white'
        }`}
        aria-label="Copy command or endpoint"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function Terminal() {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/20 bg-[#161412]">
      <div className="flex items-center justify-between border-b border-white/15 px-4 py-2.5">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white">
          mcp client
        </span>
        <span className="flex items-center gap-1.5" aria-hidden>
          <span className="h-[6px] w-[6px] rounded-full" style={{ backgroundColor: ACCENT.emerald }} />
          <span className="h-[6px] w-[6px] rounded-full" style={{ backgroundColor: ACCENT.indigo }} />
          <span className="h-[6px] w-[6px] rounded-full" style={{ backgroundColor: ACCENT.purple }} />
        </span>
      </div>
      <div className="m-3 rounded-xl border border-white/10 bg-black px-4 py-5 font-mono text-[11.5px] leading-[1.95] text-white sm:text-[12.5px]">
        <p><span className="mr-2 text-[#6366F1]">→</span>connect {MCP_ENDPOINT}</p>
        <p>
          <span className="mr-2 text-[#10B981]">✓</span>
          OAuth consent · workspace ready
        </p>
        <p>
          <span className="mr-2 text-[#10B981]">✓</span>
          100+ tools across memory, goals &amp; vault
        </p>
        <p>
          <span className="mr-2 text-[#10B981]">✓</span>
          Claude Code · Codex · Cursor · VS Code
        </p>
        <p className="pt-1 text-white/55">
          <span className="mr-2 text-[#6366F1]">$</span>
          prefer the CLI?
          <span className="ml-2 text-white/35">kylrix setup --agent</span>
        </p>
        <p>
          <span className="mr-2 text-[#10B981]">✓</span>
          MCP configured · vault sealed
        </p>
        <p className="pt-1">
          <span className="mr-2 text-[#6366F1]">$</span>
          <span className="inline-block h-3.5 w-[7px] animate-pulse bg-white align-middle" />
        </p>
      </div>
      <div className="flex items-center justify-between border-t border-white/10 px-4 py-2.5 font-mono text-[9px] font-bold uppercase tracking-[0.18em]">
        <span className="text-[#10B981]">local</span>
        <span aria-hidden>·</span>
        <span className="text-[#6366F1]">sealed</span>
        <span aria-hidden>·</span>
        <span>yours</span>
      </div>
    </div>
  );
}

function SealRow({
  accent,
  label,
  value,
  last = false,
}: {
  accent: string;
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 px-4 py-3 ${last ? '' : 'border-b border-white/10'}`}
    >
      <span className="flex items-center gap-2.5 text-[12.5px] leading-tight">
        <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
        {label}
      </span>
      <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-[0.16em]" style={{ color: accent }}>
        {value}
      </span>
    </div>
  );
}

export default function LandingPage() {
  const productName = getPublicProductName();
  return (
    <div className="min-h-screen select-text bg-black font-satoshi text-white">
      {/* HERO */}
      <section className="border-b border-white/10">
        <div aria-hidden className="h-[2px] w-full" style={{ backgroundColor: ACCENT.indigo }} />
        <div className="relative mx-auto max-w-[1200px] border-x border-white/10">
          <PlusMark className="-left-[5px] top-0" />
          <PlusMark className="-right-[5px] top-0" />
          <div className="grid lg:grid-cols-[1fr_460px] lg:divide-x lg:divide-white/10">
            <div className="px-5 pb-12 pt-12 sm:px-8 sm:pb-16 sm:pt-14 lg:pr-14">
              <p className="flex items-center gap-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.22em]">
                <span aria-hidden className="h-2 w-2" style={{ backgroundColor: ACCENT.indigo }} />
                Private keys · shared memory
              </p>

              <h1 className="mt-7 font-clash text-[clamp(2.5rem,6.2vw,5.2rem)] font-semibold leading-[0.96] tracking-[-0.03em]">
                Zero knowledge
                <br />
                <span style={{ color: ACCENT.indigo }}>secrets.</span>
                <br />
                Memory that
                <br />
                follows agents.
              </h1>

              <p className="mt-7 max-w-[38ch] text-[14.5px] leading-[1.7] sm:text-[15px]">
                Keys that unlock only on your machine. One memory that follows you into every tool.
              </p>

              <div className="mt-8 max-w-[500px] space-y-3">
                <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#161412]">
                  <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 font-mono text-[9px] font-bold uppercase tracking-[0.18em]">
                    <span>01 / Connect with MCP</span>
                    <span style={{ color: ACCENT.emerald }}>recommended</span>
                  </div>
                  <div className="space-y-2 p-3">
                    <InstallChip compact command={MCP_ENDPOINT} prefix="" />
                    <p className="px-1 pt-1 font-mono text-[9px] leading-[1.7] text-white/50">
                      Paste this Streamable HTTP endpoint into Claude Code, Codex, Cursor, or VS
                      Code. OAuth opens in your browser on first connect — no install or token
                      needed.
                    </p>
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#161412]">
                  <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 font-mono text-[9px] font-bold uppercase tracking-[0.18em]">
                    <span>02 / CLI setup</span>
                    <span style={{ color: ACCENT.indigo }}>optional</span>
                  </div>
                  <div className="space-y-2 p-3">
                    <InstallChip compact command={INSTALL_COMMAND} />
                    <InstallChip compact command={AGENT_SETUP_COMMAND} />
                    <InstallChip compact command={LOGIN_COMMAND} />
                    <p className="px-1 pt-1 font-mono text-[9px] leading-[1.7] text-white/50">
                      Prefer the terminal? Setup prints a full guide and configures local agents.
                      No agent? Run <span className="text-white/75">kylrix login</span> instead of
                      step 2.
                    </p>
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#161412]">
                  <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 font-mono text-[9px] font-bold uppercase tracking-[0.18em]">
                    <span>03 / Self-host</span>
                    <span style={{ color: ACCENT.amber }}>two commands</span>
                  </div>
                  <div className="space-y-2 p-3">
                    <InstallChip compact wrap command={SELFHOST_COMMAND} />
                    <InstallChip compact command={CLI_SELFHOST_COMMAND} />
                    <p className="px-1 pt-1 font-mono text-[9px] leading-[1.7] text-white/50">
                      Run the Docker one-liner, or let the CLI pull and run the same image.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em]">
                  <span>
                    <span className="mr-2 text-[#10B981]">·</span>MCP · OAuth or PAT
                  </span>
                  <span>
                    CLI optional · node 18+<span className="ml-2 text-[#F59E0B]">·</span>
                  </span>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em]">
                <a href="#memory" className="group inline-flex items-center gap-2 text-[#6366F1] transition-opacity hover:opacity-70">
                  How memory works
                  <span className="transition-transform group-hover:translate-x-1" aria-hidden>→</span>
                </a>
                <a
                  href="https://github.com/Kylrix/kylrix"
                  target="_blank"
                  rel="noreferrer"
                  className="transition-opacity hover:opacity-60"
                >
                  Source · AGPL-3.0
                </a>
              </div>
            </div>

            <div className="flex flex-col justify-center px-5 pb-12 sm:px-8 lg:px-10 lg:py-14">
              <div className="mb-3 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-[0.2em]">
                <span>It works in one take</span>
                <span className="text-[#6366F1]" aria-hidden>↓</span>
              </div>
              <Terminal />
              <div className="mt-3 overflow-hidden rounded-2xl border border-white/15 bg-[#161412]">
                <SealRow accent={ACCENT.emerald} label="Vault sealed on this device" value="sealed" />
                <SealRow accent={ACCENT.indigo} label="Memory shared with every agent" value="always" last />
              </div>
              <p className="mt-4 font-mono text-[10px] font-bold uppercase tracking-[0.14em]">
                <span className="mr-2 text-[#6366F1]">→</span>
                Plaintext never leaves the device
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* THE GAP */}
      <section className="border-b border-white/10 bg-[#161412]">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 py-12 sm:px-8 sm:py-16">
          <div className="grid gap-6 lg:grid-cols-[180px_1fr] lg:items-start">
            <SectionLabel index="01" accent={ACCENT.amber}>The gap</SectionLabel>
            <div>
              <p className="max-w-[30ch] font-clash text-[clamp(1.5rem,3.2vw,2.6rem)] font-medium leading-[1.1] tracking-[-0.02em]">
                Agents write the code. They can’t hold a secret — or carry context across tools.
              </p>
              <p className="mt-4 font-clash text-[clamp(1.5rem,3.2vw,2.6rem)] font-medium leading-[1.1] tracking-[-0.02em]" style={{ color: ACCENT.indigo }}>
                Until now.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* PILLARS */}
      <section className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 py-8 sm:px-8">
          <div className="grid divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/15 md:grid-cols-3 md:divide-x md:divide-y-0">
            {PILLARS.map((pillar) => (
              <article
                key={pillar.index}
                className="relative bg-[#161412] px-5 py-8 sm:px-7"
                style={{ borderTop: `2px solid ${pillar.accent}` }}
              >
                <span
                  className="font-clash text-[42px] font-semibold leading-none"
                  style={outlineStroke(pillar.accent)}
                >
                  {pillar.index}
                </span>
                <h2 className="mt-5 font-clash text-[19px] font-semibold leading-snug tracking-[-0.01em] sm:text-[21px]">
                  {pillar.title}
                </h2>
                <p className="mt-2.5 text-[13px] leading-relaxed">{pillar.body}</p>
                <p
                  className="mt-6 font-mono text-[9px] font-bold uppercase tracking-[0.2em]"
                  style={{ color: pillar.accent }}
                >
                  {pillar.tag}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* MEMORY */}
      <section id="memory" className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 py-12 sm:px-8 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[1fr_440px] lg:gap-16">
            <div>
              <SectionLabel index="02">Shared memory</SectionLabel>
              <h2 className="mt-5 max-w-[18ch] font-clash text-[clamp(1.9rem,3.8vw,3.2rem)] font-semibold leading-[1.02] tracking-[-0.025em]">
                Start on your phone.
                <br />
                Finish in the terminal.
              </h2>
              <p className="mt-5 max-w-[42ch] text-[13.5px] leading-[1.75]">
                Pick up the same conversation in every tool. Your transcripts stay on your machine.
              </p>

              <div className="mt-8 grid grid-cols-3 divide-x divide-white/10 overflow-hidden rounded-xl border border-white/10">
                {[
                  { value: '1', label: 'memory', accent: ACCENT.emerald },
                  { value: '∞', label: 'threads', accent: ACCENT.indigo },
                  { value: 'REST·MCP', label: 'any harness', accent: ACCENT.purple },
                ].map((stat, i) => (
                  <div key={stat.label} className={`py-4 ${i === 0 ? 'pr-3' : 'px-3'} ${i === 2 ? 'pr-0' : ''}`}>
                    <p
                      className={`font-clash font-semibold leading-none ${i === 2 ? 'text-[15px]' : 'text-[26px]'}`}
                      style={{ color: stat.accent }}
                    >
                      {stat.value}
                    </p>
                    <p className="mt-2 font-mono text-[9px] font-bold uppercase tracking-[0.16em]">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-center">
              <div className="space-y-3">
                <div className="ml-auto w-[90%] rounded-2xl border border-white/15 border-l-2 bg-[#161412] p-4" style={{ borderLeftColor: ACCENT.indigo }}>
                  <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em]" style={{ color: ACCENT.indigo }}>
                    You · web app
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed">We need a passkey fallback before Friday.</p>
                </div>
                <div className="mr-auto w-[90%] rounded-2xl border border-white/15 border-l-2 bg-[#161412] p-4" style={{ borderLeftColor: ACCENT.emerald }}>
                  <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em]" style={{ color: ACCENT.emerald }}>
                    Codex · terminal
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed">Picked it up. Scoped the branch and linked the diff.</p>
                </div>
                <div className="ml-auto w-[90%] rounded-2xl border border-white/15 border-l-2 bg-[#161412] p-4" style={{ borderLeftColor: ACCENT.purple }}>
                  <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em]" style={{ color: ACCENT.purple }}>
                    Claude Code · terminal
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed">Tests pass. Rollout notes are in the workspace.</p>
                </div>
              </div>
              <div className="mt-4 rounded-xl border border-white/15 border-l-2 bg-black px-4 py-3 font-mono text-[10.5px] leading-relaxed" style={{ borderLeftColor: ACCENT.indigo }}>
                <p><span className="mr-2 text-[#10B981]">GET</span>/api/v1/agents/sessions?scope=all</p>
                <p className="mt-1"><span className="mr-2 text-[#F59E0B]">POST</span>/api/v1/agents/sessions/:id/messages</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SURFACES */}
      <section id="surfaces" className="border-b border-white/10 bg-[#161412]">
        <div className="mx-auto max-w-[1200px] border-x border-white/10">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-white/10 px-5 py-5 sm:px-8">
            <SectionLabel index="03" accent={ACCENT.purple}>Works with what you use</SectionLabel>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em]">No extension required</p>
          </div>
          <div className="px-5 pb-6 sm:px-8">
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-3 lg:grid-cols-4">
              {SURFACES.map((surface) => (
                <div
                  key={surface.name}
                  className="group flex items-center gap-2.5 bg-black px-5 py-7 transition-colors hover:bg-[#1C1917] sm:px-7"
                >
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 shrink-0 rounded-full transition-transform group-hover:scale-150"
                    style={{ backgroundColor: surface.accent }}
                  />
                  <span className="font-clash text-[17px] font-medium tracking-[-0.01em] transition-colors group-hover:text-[#6366F1] sm:text-[19px]">
                    {surface.name}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 bg-black px-5 py-7 sm:px-7">
                <span className="font-mono text-[9px] font-bold uppercase tracking-[0.18em]">
                  Same memory
                  <br />
                  everywhere
                </span>
                <span className="text-[#6366F1]" aria-hidden>↗</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 py-12 sm:px-8 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <SectionLabel index="04" accent={ACCENT.emerald}>Pricing</SectionLabel>
              <h2 className="mt-4 font-clash text-[clamp(1.8rem,3.2vw,2.6rem)] font-semibold leading-[1.05] tracking-[-0.02em]">
                Sync is free.
                <br />
                Pro is $10.
              </h2>
            </div>
            <Link
              href="/pricing"
              className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#6366F1] transition-opacity hover:opacity-70"
            >
              Compare plans →
            </Link>
          </div>

          <div className="mt-8 grid gap-3 md:grid-cols-3">
            {PLANS.map((plan) => (
              <Link
                key={plan.name}
                href="/pricing"
                className={`group relative flex flex-col justify-between rounded-2xl border bg-[#161412] p-5 transition-colors hover:bg-[#1C1917] sm:p-6 ${
                  plan.featured ? 'border-[#6366F1]' : 'border-white/10'
                }`}
                style={{ borderTop: `2px solid ${plan.accent}` }}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em]">{plan.name}</span>
                    <span
                      className="rounded-full border px-2 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-[0.14em]"
                      style={{
                        color: plan.featured ? ACCENT.indigo : plan.accent,
                        borderColor: plan.featured ? ACCENT.indigo : 'rgba(255,255,255,0.2)',
                      }}
                    >
                      {plan.tag}
                    </span>
                  </div>
                  <p className="mt-4 font-clash text-[38px] font-semibold leading-none tracking-[-0.03em]">
                    {plan.price}
                    {plan.price !== '$0' && (
                      <span className="ml-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em]">/mo</span>
                    )}
                  </p>
                  <p className="mt-3 text-[12.5px] leading-relaxed">{plan.detail}</p>
                </div>
                <p className="mt-8 flex items-center justify-between font-mono text-[9px] font-bold uppercase tracking-[0.16em]">
                  <span style={{ color: plan.accent }}>{plan.name === 'Free' ? 'Start with MCP' : 'Choose plan'}</span>
                  <span className="transition-transform group-hover:translate-x-1" aria-hidden>→</span>
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* CLOSE */}
      <section className="border-b border-white/10 bg-[#161412]">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 py-16 text-center sm:px-8 sm:py-24">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em]">
            <span className="mr-2 text-[#6366F1]">+</span>
            Start in under a minute
          </p>
          <h2 className="mx-auto mt-4 max-w-[24ch] font-clash text-[clamp(2rem,4.6vw,3.8rem)] font-semibold leading-[1.02] tracking-[-0.03em]">
            One endpoint to an agent. Two commands to self-host.
          </h2>

          <div className="mx-auto mt-9 max-w-[480px] space-y-6 text-left">
            <div>
              <div className="mb-2 flex items-center justify-between gap-3 font-mono text-[9px] font-bold uppercase tracking-[0.2em]">
                <span>01 / Connect with MCP</span>
                <span style={{ color: ACCENT.emerald }}>recommended</span>
              </div>
              <div className="space-y-2">
                <InstallChip compact command={MCP_ENDPOINT} prefix="" />
              </div>
              <p className="mt-2 font-mono text-[9px] leading-[1.7] text-white/50">
                Add the hosted endpoint as a Streamable HTTP server in Claude Code, Codex, Cursor,
                or VS Code. OAuth opens on first connect.
              </p>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-3 font-mono text-[9px] font-bold uppercase tracking-[0.2em]">
                <span>02 / CLI setup</span>
                <span style={{ color: ACCENT.indigo }}>optional</span>
              </div>
              <div className="space-y-2">
                <InstallChip compact command={INSTALL_COMMAND} />
                <InstallChip compact command={AGENT_SETUP_COMMAND} />
                <InstallChip compact command={LOGIN_COMMAND} />
              </div>
              <p className="mt-2 font-mono text-[9px] leading-[1.7] text-white/50">
                Optional terminal setup or local stdio bridge. No agent? Run{' '}
                <span className="text-white/75">kylrix login</span> instead of step 2.
              </p>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-3 font-mono text-[9px] font-bold uppercase tracking-[0.2em]">
                <span>03 / Self-host</span>
                <span style={{ color: ACCENT.amber }}>two commands</span>
              </div>
              <div className="space-y-2">
                <InstallChip compact wrap command={SELFHOST_COMMAND} />
                <InstallChip compact command={CLI_SELFHOST_COMMAND} />
              </div>
              <p className="mt-2 font-mono text-[9px] leading-[1.7] text-white/50">
                Docker one-liner, or let the CLI pull and run the same image ·{' '}
                <Link href="https://github.com/Kylrix/kylrix/blob/master/SELFHOST.md" className="underline underline-offset-2 hover:text-white">
                  self-host guide
                </Link>
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-7 gap-y-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em]">
            <Link href="/app" className="text-[#6366F1] transition-opacity hover:opacity-70">Open the web app →</Link>
            <Link href="/pricing" className="transition-opacity hover:opacity-60">Compare plans →</Link>
          </div>
        </div>
      </section>

      <footer>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-center gap-3">
            <img src="/logo.svg" alt="" width={22} height={22} />
            <span className="font-clash text-sm font-semibold tracking-tight">{productName}</span>
            <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em]">AGPL-3.0</span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-[9.5px] font-bold uppercase tracking-[0.16em]">
            <Link href="/pricing" className="hover:underline">Pricing</Link>
            <a href="https://github.com/Kylrix/kylrix" target="_blank" rel="noreferrer" className="hover:underline">GitHub</a>
            <a href="https://github.com/Kylrix/kylrix/blob/master/docs/api.md" target="_blank" rel="noreferrer" className="hover:underline">API</a>
            <Link href="/privacy-policy" className="hover:underline">Privacy</Link>
            <Link href="/terms-of-service" className="hover:underline">Terms</Link>
          </nav>
          <p className="flex items-center gap-2 font-mono text-[9.5px] font-bold uppercase tracking-[0.16em]">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: ACCENT.purple }} />
            Built to be self-hosted
          </p>
        </div>
      </footer>
    </div>
  );
}
