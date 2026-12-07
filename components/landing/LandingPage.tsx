'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/auth/AuthContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';

const INSTALL_COMMAND = 'npm i -g @kylrix/cli';

const SURFACES = ['Claude Code', 'Codex', 'Cursor', 'VS Code', 'MCP', 'REST', 'WebMCP'];

const PILLARS = [
  {
    index: '01',
    title: 'Secrets stay on your machine',
    body: 'Credentials unlock locally, in memory, for the length of one command. The server stores a sealed envelope it cannot open — even if asked to.',
    accent: '#10B981',
  },
  {
    index: '02',
    title: 'One memory across every agent',
    body: 'Sessions live in a workspace or your personal space. Infinite threads, readable and writable by Claude Code, Codex, MCP, and the web app.',
    accent: '#6366F1',
  },
  {
    index: '03',
    title: 'Yours to run, yours to keep',
    body: 'Local-first by default, self-hostable end to end, usable offline. No lock-in, no rented intelligence, no data trapped in someone else’s cloud.',
    accent: '#A855F7',
  },
];

function InstallChip({ compact = false }: { compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_COMMAND);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }, []);

  return (
    <div
      className={`group flex w-full items-center justify-between gap-4 border border-white/15 bg-[#0A0A0A] transition-colors hover:border-white/30 ${
        compact ? 'px-3 py-2.5' : 'px-4 py-3.5'
      }`}
    >
      <code className={`truncate font-mono text-white ${compact ? 'text-[12px]' : 'text-[13px] sm:text-sm'}`}>
        <span className="mr-2 select-none text-[#818CF8]">$</span>
        {INSTALL_COMMAND}
      </code>
      <button
        type="button"
        onClick={copy}
        className={`shrink-0 border-l border-white/15 pl-4 font-mono text-[10px] font-bold uppercase tracking-[0.18em] transition-colors ${
          copied ? 'text-[#10B981]' : 'text-white hover:text-[#818CF8]'
        }`}
        aria-label="Copy install command"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function LandingNav() {
  const { user } = useAuth();
  const { open: openUnified } = useUnifiedDrawer();

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-black">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 sm:px-8">
        <Link href="/?landing=1" className="flex items-center gap-3" aria-label="Kylrix home">
          <img src="/logo.svg" alt="" width={26} height={26} />
          <span className="font-clash text-[17px] font-semibold tracking-tight text-white">Kylrix</span>
        </Link>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-8 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white md:flex"
        >
          <a href="#secrets" className="transition-opacity hover:opacity-60">Secrets</a>
          <a href="#memory" className="transition-opacity hover:opacity-60">Memory</a>
          <a href="#surfaces" className="transition-opacity hover:opacity-60">Surfaces</a>
          <Link href="/pricing" className="transition-opacity hover:opacity-60">Pricing</Link>
        </nav>

        <div className="flex items-center gap-3">
          {!user && (
            <button
              type="button"
              onClick={() => openUnified('login')}
              className="hidden font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white transition-opacity hover:opacity-60 sm:block"
            >
              Sign in
            </button>
          )}
          <Link
            href="/app"
            className="inline-flex h-9 items-center justify-center bg-white px-4 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-black transition-colors hover:bg-[#6366F1] hover:text-white"
          >
            Open app
          </Link>
        </div>
      </div>
    </header>
  );
}

function Terminal() {
  return (
    <div className="border border-white/15 bg-[#0A0A0A]">
      <div className="flex items-center justify-between border-b border-white/15 px-4 py-2.5">
        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white">
          fresh shell
        </span>
        <span className="flex items-center gap-1.5" aria-hidden>
          <span className="h-[6px] w-[6px] rounded-full bg-[#10B981]" />
          <span className="h-[6px] w-[6px] rounded-full bg-white/25" />
          <span className="h-[6px] w-[6px] rounded-full bg-white/25" />
        </span>
      </div>
      <div className="space-y-2.5 px-4 py-5 font-mono text-[11.5px] leading-relaxed text-white sm:text-[12.5px]">
        <p><span className="mr-2 text-[#818CF8]">$</span>npm i -g @kylrix/cli</p>
        <p><span className="mr-2 text-[#818CF8]">$</span>kylrix login</p>
        <p>
          <span className="mr-2 text-[#10B981]">✓</span>
          Account connected · vault sealed locally
        </p>
        <p><span className="mr-2 text-[#818CF8]">$</span>kylrix agents connect --claude-code</p>
        <p>
          <span className="mr-2 text-[#10B981]">✓</span>
          4 secrets granted · plaintext never leaves this device
        </p>
        <p>
          <span className="mr-2 text-[#10B981]">✓</span>
          Session memory linked · scope: all
        </p>
        <p className="pt-1">
          <span className="mr-2 text-[#818CF8]">$</span>
          <span className="inline-block h-3.5 w-[7px] animate-pulse bg-white align-middle" />
        </p>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-screen select-text bg-black font-satoshi text-white">
      <LandingNav />

      {/* HERO */}
      <section className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 sm:px-8">
          <div className="grid gap-14 py-16 sm:py-20 lg:grid-cols-[1fr_420px] lg:gap-20 lg:py-28">
            <div>
              <p className="flex items-center gap-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.22em]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" aria-hidden />
                Zero knowledge secrets · persistent memory
              </p>

              <h1 className="mt-7 font-clash text-[clamp(2.6rem,6.4vw,5.4rem)] font-semibold leading-[0.98] tracking-[-0.03em]">
                Zero knowledge
                <br />
                secrets.
                <br />
                Memory that
                <br />
                follows agents.
              </h1>

              <p className="mt-8 max-w-[46ch] text-[15px] leading-[1.75] sm:text-base">
                Give Claude Code, Codex, and Cursor the two things they are missing: keys that never
                leave your machine, and one session memory that survives every tool you switch to.
              </p>

              <div className="mt-9 max-w-[520px]">
                <InstallChip />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em]">
                  <span>npm · node 18+</span>
                  <span>macOS / Linux / Windows</span>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em]">
                <a href="#memory" className="group inline-flex items-center gap-2 transition-opacity hover:opacity-60">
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

            <div className="flex flex-col justify-center">
              <div className="mb-3 flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-[0.2em]">
                <span>It works in one take</span>
                <span aria-hidden>↓</span>
              </div>
              <Terminal />
              <p className="mt-4 max-w-[420px] text-[12px] leading-relaxed">
                Secrets decrypt in RAM for exactly one command, then are wiped. Your agent never sees a
                key, and neither do we.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* STATEMENT */}
      <section className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 py-16 sm:px-8 sm:py-24">
          <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em]">The gap</p>
            <p className="max-w-[34ch] font-clash text-[clamp(1.7rem,3.4vw,2.9rem)] font-medium leading-[1.12] tracking-[-0.02em]">
              Agents can write code. They still can’t hold a secret or remember yesterday.
            </p>
          </div>
        </div>
      </section>

      {/* PILLARS */}
      <section id="secrets" className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10">
          <div className="grid divide-y divide-white/10 md:grid-cols-3 md:divide-x md:divide-y-0">
            {PILLARS.map((pillar) => (
              <article key={pillar.index} className="px-6 py-10 sm:px-8 sm:py-12">
                <div className="flex items-center gap-3">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: pillar.accent }} aria-hidden />
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.22em]">{pillar.index}</span>
                </div>
                <h2 className="mt-6 font-clash text-xl font-semibold leading-snug tracking-[-0.01em] sm:text-[22px]">
                  {pillar.title}
                </h2>
                <p className="mt-3 text-[13.5px] leading-[1.75]">{pillar.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* MEMORY */}
      <section id="memory" className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 py-16 sm:px-8 sm:py-24">
          <div className="grid gap-14 lg:grid-cols-[1fr_440px] lg:gap-20">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em]">Shared session memory</p>
              <h2 className="mt-5 max-w-[18ch] font-clash text-[clamp(2rem,4vw,3.4rem)] font-semibold leading-[1.02] tracking-[-0.025em]">
                Start on your phone. Finish in the terminal.
              </h2>
              <p className="mt-6 max-w-[48ch] text-[14.5px] leading-[1.75]">
                Jot a decision in the web app. Later, your agent opens the same session, reads the
                conversation, and replies in thread. Context stops dying every time you switch tools.
              </p>
              <p className="mt-4 max-w-[48ch] text-[14.5px] leading-[1.75]">
                Only session info and messages move. Your full transcripts stay exactly where they belong:
                on your machine.
              </p>

              <dl className="mt-9 border-t border-white/10">
                {[
                  ['Session', 'One durable thread. Infinite per workspace, personal when unlinked.'],
                  ['Scope', 'All sessions always visible — switching workspaces can never hide one.'],
                  ['Access', 'REST and MCP. Any harness can read and reply; no account needed beyond yours.'],
                ].map(([term, value]) => (
                  <div key={term} className="grid gap-1 border-b border-white/10 py-3.5 sm:grid-cols-[96px_1fr] sm:gap-6">
                    <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.18em]">{term}</dt>
                    <dd className="text-[13px] leading-relaxed">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="flex flex-col justify-center">
              <div className="space-y-3">
                <div className="ml-auto w-[88%] border border-[#6366F1] bg-[#0A0A0A] p-4">
                  <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#818CF8]">
                    You · web app
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed">We need a passkey fallback before Friday.</p>
                </div>
                <div className="mr-auto w-[88%] border border-white/15 bg-[#0A0A0A] p-4">
                  <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#10B981]">
                    Codex · terminal
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed">
                    Picked it up from the session. Scoped the branch and linked the diff.
                  </p>
                </div>
                <div className="ml-auto w-[88%] border border-white/15 bg-[#0A0A0A] p-4">
                  <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em]">Claude Code · terminal</p>
                  <p className="mt-2 text-[13px] leading-relaxed">
                    Tests pass. Rollout notes are in the workspace.
                  </p>
                </div>
              </div>
              <div className="mt-5 border border-white/15 bg-black px-3 py-2.5 font-mono text-[10.5px]">
                <p>GET /api/v1/agents/sessions?scope=all</p>
                <p className="mt-1">POST /api/v1/agents/sessions/:id/messages</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SURFACES */}
      <section id="surfaces" className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-white/10 px-5 py-5 sm:px-8">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em]">Works with what you already use</p>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em]">No extension required</p>
          </div>
          <div className="grid grid-cols-2 divide-x divide-y divide-white/10 sm:grid-cols-3 lg:grid-cols-4">
            {SURFACES.map((surface) => (
              <div key={surface} className="px-5 py-7 sm:px-8">
                <span className="font-clash text-lg font-medium tracking-[-0.01em] sm:text-xl">{surface}</span>
              </div>
            ))}
            <div className="flex items-center px-5 py-7 sm:px-8">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em]">Same memory everywhere</span>
            </div>
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 py-16 sm:px-8 sm:py-20">
          <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-end">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em]">Pricing</p>
              <h2 className="mt-5 font-clash text-[clamp(1.9rem,3.4vw,2.9rem)] font-semibold leading-[1.05] tracking-[-0.02em]">
                The CLI is free.
                <br />
                The cloud is $10.
              </h2>
            </div>
            <div className="border-t border-white/10">
              {[
                ['Free', '$0', 'Local vault, local MCP, unlimited ideas, goals & sessions'],
                ['Pro', '$10/mo', 'Cloud sync, vault backup, unlimited workspaces & agent keys'],
                ['Teams', '$50/mo', 'Shared vaults, team roles, audit logs, higher API limits'],
              ].map(([name, price, detail]) => (
                <Link
                  key={name}
                  href="/pricing"
                  className="group flex items-baseline justify-between gap-4 border-b border-white/10 py-4 transition-opacity hover:opacity-60"
                >
                  <span className="w-14 shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.16em]">{name}</span>
                  <span className="w-20 shrink-0 font-clash text-lg font-medium">{price}</span>
                  <span className="hidden flex-1 text-[12.5px] leading-relaxed sm:block">{detail}</span>
                  <span className="ml-auto transition-transform group-hover:translate-x-1 sm:ml-0" aria-hidden>→</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CLOSE */}
      <section className="border-b border-white/10">
        <div className="mx-auto max-w-[1200px] border-x border-white/10 px-5 py-20 text-center sm:px-8 sm:py-28">
          <h2 className="mx-auto max-w-[22ch] font-clash text-[clamp(2.1rem,5vw,4rem)] font-semibold leading-[1.02] tracking-[-0.03em]">
            Install once. Every agent remembers.
          </h2>
          <div className="mx-auto mt-10 max-w-[460px] text-left">
            <InstallChip />
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-7 gap-y-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em]">
            <Link href="/app" className="transition-opacity hover:opacity-60">Open the web app →</Link>
            <Link href="/pricing" className="transition-opacity hover:opacity-60">Compare plans →</Link>
          </div>
        </div>
      </section>

      <footer>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-center gap-3">
            <img src="/logo.svg" alt="" width={22} height={22} />
            <span className="font-clash text-sm font-semibold tracking-tight">Kylrix</span>
            <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em]">AGPL-3.0</span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-[9.5px] font-bold uppercase tracking-[0.16em]">
            <Link href="/pricing" className="hover:underline">Pricing</Link>
            <a href="https://github.com/Kylrix/kylrix" target="_blank" rel="noreferrer" className="hover:underline">GitHub</a>
            <a href="https://github.com/Kylrix/kylrix/blob/master/docs/api.md" target="_blank" rel="noreferrer" className="hover:underline">API</a>
            <Link href="/privacy-policy" className="hover:underline">Privacy</Link>
            <Link href="/terms-of-service" className="hover:underline">Terms</Link>
          </nav>
          <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em]">Built to be self-hosted</p>
        </div>
      </footer>
    </div>
  );
}
