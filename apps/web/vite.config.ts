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

// Dev runs on Node so `kylrix exec`-injected process.env is visible to server
// functions. The Cloudflare adapter is applied for build/deploy, where secrets
// come from Worker bindings instead of the process environment.
export default defineConfig(({ command }) => ({
  resolve: { tsconfigPaths: true },
  // The Start hydration entry reads this at module scope in the browser. The
  // plugin only emits a define when a basepath is configured, and an undefined
  // define is dropped by Vite, which leaves a bare `process.env` reference that
  // throws before hydration. Pin it so the router gets a real value.
  define: {
    'process.env.TSS_ROUTER_BASEPATH': '""',
  },
  plugins: [
    devtools(),
    ...(command === 'build' ? [cloudflare({ viteEnvironment: { name: 'ssr' } })] : []),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    startDefineFix(),
  ],
}))
