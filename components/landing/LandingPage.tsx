'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';

const INSTALL_COMMAND = 'npm i -g @kylrix/cli';

const SURFACES = ['Claude Code', 'Codex', 'Cursor', 'VS Code', 'MCP', 'REST API', 'WebMCP'];

function InstallCommand({ command = INSTALL_COMMAND }: { command?: string }) {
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
    <div className="flex w-full max-w-xl items-stretch rounded-2xl border border-white/20 bg-black">
      <code className="flex-1 truncate px-4 py-4 font-mono text-sm text-white sm:text-base">
        <span className="text-[#818CF8]">$</span> {command}
      </code>
      <button
        type="button"
        onClick={copy}
        aria-label="Copy install command"
        className="shrink-0 border-l border-white/20 px-4 font-mono text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#6366F1]"
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function TerminalProof() {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/20 bg-black">
      <div className="flex items-center gap-2 border-b border-white/20 px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
        <span className="ml-2 font-mono text-[11px] font-bold uppercase tracking-wider text-white">terminal</span>
      </div>
      <div className="space-y-3 px-4 py-5 font-mono text-[12px] leading-relaxed sm:text-[13px]">
        <p className="text-white">
          <span className="text-[#818CF8]">$</span> npm i -g @kylrix/cli
        </p>
        <p className="text-white">
          <span className="text-[#818CF8]">$</span> kylrix login
        </p>
        <p className="text-white">
          <span className="text-[#10B981]">✓</span> Signed in. Local vault ready.
        </p>
        <p className="text-white">
          <span className="text-[#818CF8]">$</span> kylrix agents connect --claude-code
        </p>
        <p className="text-white">
          <span className="text-[#10B981]">✓</span> Agent key verified — 4 secrets granted
        </p>
        <p className="text-white">
          <span className="text-[#10B981]">✓</span> Session memory connected — scope: all
        </p>
        <p className="text-white">
          <span className="text-[#818CF8]">$</span> <span className="inline-block h-4 w-2 animate-pulse bg-white align-middle" />
        </p>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-[#161412] font-satoshi text-white">
      <div className="mx-auto max-w-6xl px-5 pb-20 pt-6 sm:px-8 sm:pt-10">
        {/* Hero */}
        <section className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <div>
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              Open source · Local-first · Self-hostable
            </p>
            <h1 className="font-clash text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              Zero knowledge secrets and persistent memory for agents
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed sm:text-lg">
              Give Claude Code, Codex, and Cursor a private vault and one shared memory. Your keys unlock
              only on your machine — never on our servers.
            </p>

            <div className="mt-8">
              <InstallCommand />
              <p className="mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.14em]">
                Install once · Works with your current agent
              </p>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/app"
                className="inline-flex h-11 items-center justify-center rounded-xl bg-[#6366F1] px-5 text-sm font-bold text-white transition-opacity hover:opacity-90"
              >
                Open the web app
              </Link>
              <a
                href="https://github.com/Kylrix/kylrix"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center justify-center rounded-xl border border-white/20 px-5 text-sm font-bold text-white transition-colors hover:bg-black"
              >
                View the source
              </a>
              <Link
                href="/pricing"
                className="inline-flex h-11 items-center justify-center px-2 text-sm font-bold text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
              >
                Pricing
              </Link>
            </div>
          </div>

          <div className="space-y-4">
            <TerminalProof />
            <div className="rounded-2xl border border-white/20 bg-black p-4">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white">
                Works with
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {SURFACES.map((surface) => (
                  <span
                    key={surface}
                    className="rounded-lg border border-white/20 px-2.5 py-1 font-mono text-[11px] font-bold text-white"
                  >
                    {surface}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Pillars */}
        <section className="mt-20 grid gap-4 md:grid-cols-3" aria-label="What Kylrix gives your agents">
          <article className="rounded-2xl border border-white/20 bg-black p-6">
            <span className="mb-4 block h-2 w-2 rounded-full bg-[#10B981]" />
            <h2 className="font-clash text-lg font-semibold">Your keys never leave</h2>
            <p className="mt-2 text-sm leading-relaxed">
              Secrets unlock in memory on your device. The server stores only a sealed envelope it cannot
              open, even if asked to.
            </p>
          </article>
          <article className="rounded-2xl border border-white/20 bg-black p-6">
            <span className="mb-4 block h-2 w-2 rounded-full bg-[#6366F1]" />
            <h2 className="font-clash text-lg font-semibold">One memory, every agent</h2>
            <p className="mt-2 text-sm leading-relaxed">
              Sessions live in a workspace or your personal space — infinite, and readable or writable by
              Claude Code, Codex, and MCP.
            </p>
          </article>
          <article className="rounded-2xl border border-white/20 bg-black p-6">
            <span className="mb-4 block h-2 w-2 rounded-full bg-[#A855F7]" />
            <h2 className="font-clash text-lg font-semibold">Runs where you do</h2>
            <p className="mt-2 text-sm leading-relaxed">
              Local-first by default, self-hostable end to end, and usable offline. Your data is never
              trapped in one company.
            </p>
          </article>
        </section>

        {/* Cross-surface memory */}
        <section className="mt-20 rounded-3xl border border-white/20 bg-black p-6 sm:p-10">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#818CF8]">
                Shared session memory
              </p>
              <h2 className="mt-3 font-clash text-2xl font-semibold sm:text-3xl">
                Start on your phone. Finish in the terminal.
              </h2>
              <p className="mt-4 max-w-lg text-sm leading-relaxed sm:text-base">
                Type an idea in the web app. Later, your agent opens the same session, reads the
                conversation, and replies in thread — so context stops dying between tools.
              </p>
              <p className="mt-3 max-w-lg text-sm leading-relaxed">
                Only session info and messages cross the boundary. Full tool transcripts stay where they
                belong: on your machine.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <code className="rounded-lg border border-white/20 px-3 py-2 font-mono text-xs">
                  GET /api/v1/agents/sessions?scope=all
                </code>
                <code className="rounded-lg border border-white/20 px-3 py-2 font-mono text-xs">
                  POST /sessions/:id/messages
                </code>
              </div>
            </div>
            <div className="space-y-3">
              <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm border border-[#6366F1] bg-[#161412] px-4 py-3">
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#818CF8]">
                  You · web app
                </p>
                <p className="mt-1 text-sm">We need to add passkey fallback before Friday.</p>
              </div>
              <div className="mr-auto max-w-[85%] rounded-2xl rounded-bl-sm border border-white/20 px-4 py-3">
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#10B981]">
                  Codex · terminal
                </p>
                <p className="mt-1 text-sm">
                  Picked it up. Scoped the change, opened a branch, and linked it to this session.
                </p>
              </div>
              <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm border border-white/20 px-4 py-3">
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                  Claude Code · terminal
                </p>
                <p className="mt-1 text-sm">Tests pass. I left the rollout notes in the workspace.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing strip */}
        <section className="mt-20 grid gap-4 md:grid-cols-[1.2fr_1fr]" aria-label="Pricing">
          <div className="rounded-2xl border border-white/20 bg-black p-6 sm:p-8">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#10B981]">
              Start free
            </p>
            <h2 className="mt-3 font-clash text-2xl font-semibold">The CLI costs nothing.</h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed">
              Local vault, local MCP server, unlimited ideas, goals, and agent sessions. Pro adds cloud
              sync, cloud vault backup, unlimited workspaces and agent keys, and faster API limits.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link
                href="/pricing"
                className="inline-flex h-11 items-center justify-center rounded-xl border border-white/20 px-5 text-sm font-bold text-white transition-colors hover:bg-[#161412]"
              >
                Compare plans
              </Link>
              <p className="font-mono text-xs font-bold uppercase tracking-wider">
                Free · Pro $10/mo · Teams $50/mo
              </p>
            </div>
          </div>
          <div className="rounded-2xl border border-[#6366F1] bg-black p-6 sm:p-8">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#818CF8]">
              Ship it
            </p>
            <h2 className="mt-3 font-clash text-xl font-semibold">One command to start.</h2>
            <p className="mt-2 text-sm leading-relaxed">
              Install the CLI, sign in, and connect the agent you already use. No migration required.
            </p>
            <div className="mt-5">
              <InstallCommand />
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-20 flex flex-col gap-6 border-t border-white/20 pt-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo.svg" width={32} height={32} alt="Kylrix logo" />
            <span className="font-clash text-sm font-semibold">Kylrix</span>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-[11px] font-bold uppercase tracking-wider">
            <Link href="/pricing" className="hover:underline">
              Pricing
            </Link>
            <a href="https://github.com/Kylrix/kylrix" target="_blank" rel="noreferrer" className="hover:underline">
              GitHub
            </a>
            <a href="https://github.com/Kylrix/kylrix/blob/master/docs/api.md" target="_blank" rel="noreferrer" className="hover:underline">
              API
            </a>
            <Link href="/privacy-policy" className="hover:underline">
              Privacy
            </Link>
            <Link href="/terms-of-service" className="hover:underline">
              Terms
            </Link>
          </nav>
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider">AGPL-3.0-or-later</p>
        </footer>
      </div>
    </main>
  );
}
