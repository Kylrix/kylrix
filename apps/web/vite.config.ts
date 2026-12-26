import { readFileSync } from 'node:fs'
import path from 'node:path'
import { builtinModules } from 'node:module'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'

// Vite 8 dev does not apply `define` replacements to modules served raw from
// node_modules, which is how Start's framework packages are loaded. Without
// this, `process.env.TSS_SERVER_FN_BASE` (read at module scope by every
// createClientRpc stub) and `process.env.TSS_ROUTER_BASEPATH` survive into the
// browser and throw before hydration. Builds apply `define` normally.
function startDefineFix(): Plugin {
  const replacements: Record<string, string> = {
    'process.env.TSS_SERVER_FN_BASE': '"/_serverFn/"',
    'process.env.TSS_ROUTER_BASEPATH': '""',
    'process.env.TSS_DEV_SERVER': '"true"',
    'process.env.TSS_SHELL': '"false"',
    'process.env.TSS_INLINE_CSS_ENABLED': '"false"',
  }
  return {
    name: 'kylrix:start-define-fix',
    apply: 'serve',
    transform(code) {
      let output = code
      for (const [token, value] of Object.entries(replacements)) {
        if (output.includes(token)) output = output.replaceAll(token, value)
      }
      return output === code ? undefined : output
    },
  }
}

// Server modules with plain helper exports leak into the client graph, which
// pulls server-only passkey packages into the browser bundle. Importing
// @better-auth/passkey evaluates @simplewebauthn/server -> @peculiar/x509 ->
// tsyringe, which throws at module scope without reflect-metadata and aborts
// hydration before click handlers attach.
function serverOnlyClientStubs(): Plugin {
  const stubPrefix = '\0kylrix-server-only-stub:'
  const atRestServerFile = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    'src/server/at-rest.ts',
  )
  const atRestClientStub = `
    const unavailable = () => {
      throw new Error('At-rest encryption is server-only')
    }
    export const setAtRestRootKey = unavailable
    export const isAtRestEncrypted = () => false
    export const isCurrentAtRestEncrypted = () => false
    export const isLegacyAtRestEncrypted = () => false
    export const encryptAtRestValue = unavailable
    export const decryptAtRestValue = unavailable
    export const decryptNullableAtRestValue = unavailable
  `
  const stubs: Record<string, string> = {
    '@better-auth/passkey': `
      const unavailable = () => {
        throw new Error('Passkey server plugin is unavailable in the browser')
      }
      export const passkey = unavailable
      export default { passkey: unavailable }
    `,
    '@simplewebauthn/server': `
      const unavailable = () => {
        throw new Error('WebAuthn server verification is unavailable in the browser')
      }
      export const generateAuthenticationOptions = unavailable
      export const generateRegistrationOptions = unavailable
      export const verifyAuthenticationResponse = unavailable
      export const verifyRegistrationResponse = unavailable
      export const supportedCOSEAlgorithmIdentifiers = []
      export default {
        generateAuthenticationOptions,
        generateRegistrationOptions,
        verifyAuthenticationResponse,
        verifyRegistrationResponse,
      }
    `,
  }
  return {
    name: 'kylrix:server-only-client-stubs',
    enforce: 'pre',
    resolveId(source, importer) {
      if (this.environment.name !== 'client') return null
      if (source in stubs) return `${stubPrefix}${source}`
      if (!importer || !source.startsWith('.')) return null
      const importerPath = importer.split('?')[0]
      const resolved = path.resolve(path.dirname(importerPath), source)
      const resolvedFile = resolved.endsWith('.ts') ? resolved : `${resolved}.ts`
      if (resolvedFile === atRestServerFile) return `${stubPrefix}server/at-rest`
      return null
    },
    load(id) {
      if (!id.startsWith(stubPrefix)) return null
      const key = id.slice(stubPrefix.length)
      if (key === 'server/at-rest') return atRestClientStub
      return stubs[key] ?? null
    },
  }
}

// GO_ARCH routes all server-side RPC through the Go backend. Wrapping the
// provider-side createServerRpc catches both HTTP /_serverFn calls and
// in-process SSR route-loader calls without touching the client bundle.
function goArchServerRpc(): Plugin {
  const virtualId = '\0kylrix-go-arch-server-rpc'
  const originalFile = fileURLToPath(import.meta.resolve('@tanstack/react-start/server-rpc'))
  const wrapperFile = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    'src/server/go-arch/server-rpc.ts',
  )
  return {
    name: 'kylrix:go-arch-server-rpc',
    enforce: 'pre',
    resolveId(source) {
      if (this.environment?.name === 'client') return null
      if (source === '@tanstack/react-start/server-rpc') return virtualId
      return null
    },
    load(id) {
      if (id !== virtualId) return null
      return [
        `import { createServerRpc as __kylrixOriginalCreateServerRpc } from ${JSON.stringify(originalFile)}`,
        `import { wrapServerRpc } from ${JSON.stringify(wrapperFile)}`,
        'export const createServerRpc = (meta, splitImportFn) => wrapServerRpc(__kylrixOriginalCreateServerRpc, meta, splitImportFn)',
      ].join('\n')
    },
  }
}

// `workers-og` ships Cloudflare-style default wasm imports
// (`import wasm from './*.wasm'`) that must resolve to a WebAssembly.Module.
// Node's SSR loader cannot import bare `.wasm` files, so compile those assets
// into the server graph for dev and the portable self-host Node build.
function workersOgWasm(selfHostBuild: boolean): Plugin {
  const prefix = '\0kylrix-wasm-module:'
  return {
    name: 'kylrix:workers-og-wasm',
    enforce: 'pre',
    apply: (_config, env) => env.command === 'serve' || selfHostBuild,
    resolveId(source, importer) {
      if (this.environment.name !== 'ssr') return null
      if (!importer || !source.endsWith('.wasm')) return null
      if (!importer.replace(/\\/g, '/').includes('/workers-og/')) return null
      return `${prefix}${path.resolve(path.dirname(importer), source)}`
    },
    load(id) {
      if (!id.startsWith(prefix)) return null
      const filePath = id.slice(prefix.length)
      const base64 = readFileSync(filePath).toString('base64')
      return [
        `const bytes = Buffer.from(${JSON.stringify(base64)}, 'base64')`,
        'export default new WebAssembly.Module(bytes)',
      ].join('\n')
    },
  }
}

// Guarantee the Node self-host bundle lands at dist/server/index.js regardless
// of the default SSR entry naming.
function selfHostServerEntry(): Plugin {
  return {
    name: 'kylrix:selfhost-server-entry',
    apply: 'build',
    configEnvironment(name) {
      if (name !== 'ssr') return
      return {
        build: {
          rolldownOptions: {
            output: {
              entryFileNames: 'index.js',
              chunkFileNames: 'assets/[name]-[hash].js',
              assetFileNames: 'assets/[name]-[hash][extname]',
            },
          },
        },
      }
    },
  }
}

// Dev and the Node self-host build run without the Cloudflare runtime, where
// the `cloudflare:workers` module does not exist, so stub the base class used
// by exported Durable Objects.
function cloudflareWorkersDevShim(selfHostBuild: boolean): Plugin {
  const stubId = '\0kylrix-cloudflare-workers-dev'
  return {
    name: 'kylrix:cloudflare-workers-dev-shim',
    apply: (_config, env) => env.command === 'serve' || selfHostBuild,
    resolveId(source) {
      if (source === 'cloudflare:workers') return stubId
      return null
    },
    load(id) {
      if (id !== stubId) return null
      return `
        export class DurableObject {
          constructor(ctx, env) {
            this.ctx = ctx
            this.env = env
          }
        }
      `
    },
  }
}

// Dev runs on Node so `kylrix exec`-injected process.env is visible to server
// functions. The Cloudflare adapter is applied for build/deploy, where secrets
// come from Worker bindings instead of the process environment.
export default defineConfig(({ command }) => {
  // SELFHOST_BUILD=1 produces a portable Node server bundle instead of a
  // Cloudflare Worker. Both targets compile the same src/server.ts entry.
  const selfHostBuild = command === 'build' && process.env.SELFHOST_BUILD === '1'
  return {
    resolve: { tsconfigPaths: true },
    // The Start hydration entry reads this at module scope in the browser. The
    // plugin only emits a define when a basepath is configured, and an undefined
    // define is dropped by Vite, which leaves a bare `process.env` reference that
    // throws before hydration. Pin it so the router gets a real value.
    define: {
      'process.env.TSS_ROUTER_BASEPATH': '""',
      ...(selfHostBuild ? { 'import.meta.env.VITE_SELFHOSTED': '"true"' } : {}),
    },
    environments: {
      ...(command === 'serve' || selfHostBuild
        ? { ssr: { resolve: { noExternal: ['workers-og'] } } }
        : {}),
      client: {
        build: {
          rolldownOptions: {
            treeshake: {
              moduleSideEffects(id: string) {
                const normalized = id.replace(/\\/g, '/')
                if (normalized.includes('/src/server/')) return false
                if (normalized.includes('tanstack-start-import-protection:')) return false
                if (normalized.includes('__vite-browser-external')) return false
                if (normalized.includes('kylrix-server-only-stub:')) return false
                return true
              },
            },
            onLog(level, log, defaultHandler) {
              const message = typeof log === 'string' ? log : log.message
              if (level === 'warn' && message.includes('has been externalized for browser compatibility')) {
                const importer = message.match(/imported by "([^"]+)"/)?.[1] ?? ''
                const normalized = importer.replace(/\\/g, '/')
                // Server-module imports are already intercepted and verified by
                // TanStack Start's importProtection guard below; its diagnostic
                // resolve still emits Vite's externalization warning.
                if (normalized.includes('/src/server/') || normalized.includes('/src/routes/api/')) return
                throw new Error(`[client-boundary] ${message}`)
              }
              defaultHandler(level, log)
            },
          },
        },
      },
    },
    plugins: [
      devtools(),
      ...(command === 'build' && !selfHostBuild
        ? [cloudflare({ viteEnvironment: { name: 'ssr' } })]
        : []),
      tailwindcss(),
      tanstackStart({
        importProtection: {
          behavior: 'error',
          client: {
            specifiers: [
              /^node:/,
              new RegExp(
                `^(?:${builtinModules.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`,
              ),
              /^@libsql\//,
              /^drizzle-orm(?:\/|$)/,
              /^better-auth(?:\/(?!react$|client(?:\/|$)).+)?$/,
              /^@better-auth\/(?!.*\/client(?:\/|$)).*$/,
              /^@kelviq\/node-sdk(?:\/|$)/,
              /^ioredis(?:\/|$)/,
              /^redis(?:\/|$)/,
              /^@simplewebauthn\/server(?:\/|$)/,
              /^workers-og(?:\/|$)/,
            ],
            files: [
              'src/server/db/**',
              'src/server/auth.ts',
              'src/server/env-key.ts',
              'src/server/seal-keys.ts',
              'src/server/at-rest.ts',
              'src/server/at-rest-init.ts',
              'src/server/at-rest-backfill.ts',
              'src/server/auth-policy.ts',
            ],
          },
        },
      }),
      viteReact(),
      startDefineFix(),
      cloudflareWorkersDevShim(selfHostBuild),
      ...(selfHostBuild ? [selfHostServerEntry()] : []),
      workersOgWasm(selfHostBuild),
      goArchServerRpc(),
      serverOnlyClientStubs(),
    ],
  }
})
