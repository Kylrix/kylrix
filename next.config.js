const _webpack = require('webpack');
const _path = require('path');

function buildPublicPricingPlansJson() {
  try {
    const { serializePricingPlansForClient: _serializePricingPlansForClient } = require('./lib/config/pricing-plans');
    return _serializePricingPlansForClient();
  } catch {
    return '[]';
  }
}

/** @type {import('next').NextConfig} */
const _nextConfig = {
  turbopack: {
    root: _path.resolve(__dirname),
  },
  env: {
    NEXT_PUBLIC_SELFHOSTED: process.env.SELFHOSTED === 'true' ? 'true' : 'false',
    NEXT_PUBLIC_AUTH_EMAIL_PASSWORD_SIGNUP:
      process.env.AUTH_EMAIL_PASSWORD_SIGNUP === 'true' ? 'true' : 'false',
    NEXT_PUBLIC_AUTH_PASSKEY_SIGNUP:
      process.env.AUTH_PASSKEY_SIGNUP === 'true' ? 'true' : 'false',
    NEXT_PUBLIC_AUTH_PASSWORDLESS_MODE:
      process.env.AUTH_PASSWORDLESS_MODE === 'true' ? 'true' : 'false',
    NEXT_PUBLIC_PRODUCT_NAME: process.env.NAME || process.env.PRODUCT_NAME || 'Kylrix',
    NEXT_PUBLIC_NAME: process.env.NAME || process.env.PRODUCT_NAME || 'Kylrix',
    NEXT_PUBLIC_PRICING_TIERS_ENABLED:
      (process.env.PRICING_TIERS_ENABLED ?? process.env.ENABLE_PRICING_TIERS) === 'true'
        ? 'true'
        : 'false',
    NEXT_PUBLIC_KYLRIX_CLOUD:
      (process.env.KYLRIX_CLOUD ?? process.env.NEXT_PUBLIC_KYLRIX_CLOUD) === 'true'
        ? 'true'
        : 'false',
    NEXT_PUBLIC_PRICING_PLANS_JSON: buildPublicPricingPlansJson(),
    NEXT_PUBLIC_FEEDBACK_FORM_ID: process.env.NEXT_PUBLIC_FEEDBACK_FORM_ID || '',
  },
  // Standalone output produces a self-contained server in .next/standalone (for Docker self-hosting)
  // On Vercel, serverless function bundling handles dependencies natively, so output should be undefined to avoid redundant function storage overhead.
  output: process.env.VERCEL ? undefined : 'standalone',
  // Keep the native libsql/SQLite driver out of the bundler so file-backed
  // databases work in the self-hosted standalone image.
  serverExternalPackages: ['@libsql/client', 'libsql'],
  typescript: {
    tsconfigPath: './tsconfig.json',
    ignoreBuildErrors: false,
  },
  experimental: {
    taint: true,
    optimizePackageImports: [
      'lucide-react',
      'lodash',
      'date-fns',
      '@better-auth/passkey',
      '@better-auth/oauth-provider',
      '@scure/bip39',
      'viem'],
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        crypto: false,
        fs: false,
        path: false,
        stream: false,
        'stream/web': false,
        child_process: false,
        net: false,
        tls: false,
      };
      // Strip 'node:' prefix from imports to prevent UnhandledSchemeError
      config.plugins.push(
        new _webpack.NormalModuleReplacementPlugin(/^node:/, (resource) => {
          resource.request = resource.request.replace(/^node:/, '');
        })
      );
    }
    return config;
  },
  async redirects() {
    return [
      {
        source: '/note',
        destination: '/app',
        permanent: true,
      },
      {
        source: '/note/:path*',
        destination: '/app/:path*',
        permanent: true,
      },
      {
        source: '/send',
        destination: '/app',
        permanent: true,
      },
      {
        source: '/send/:noteId',
        destination: '/idea/:noteId',
        permanent: true,
      },
      {
        source: '/send/:noteId/:key*',
        destination: '/idea/:noteId/:key*',
        permanent: true,
      },
      {
        source: '/app/shared/:noteId',
        destination: '/idea/:noteId',
        permanent: true,
      },
      {
        source: '/app/shared/:noteId/:key*',
        destination: '/idea/:noteId/:key*',
        permanent: true,
      },
      {
        source: '/app/notes',
        destination: '/app',
        permanent: true,
      },
      {
        source: '/app/notes/:path*',
        destination: '/app/:path*',
        permanent: true,
      },
      {
        source: '/app/:id/opengraph-image',
        destination: '/idea/:id/opengraph-image',
        permanent: true,
      },
      {
        source: '/vault/dashboard',
        destination: '/vault',
        permanent: true,
      },
      {
        source: '/vault/dashboard/:path*',
        destination: '/vault/:path*',
        permanent: true,
      },
      {
        source: '/flow/goal/:id',
        destination: '/goal/:id',
        permanent: true,
      },
      {
        source: '/flow/goal/:id/:path*',
        destination: '/goal/:id/:path*',
        permanent: true,
      },
      {
        source: '/flow/goals',
        destination: '/goals',
        permanent: true,
      },
      {
        source: '/flow/goals/:path*',
        destination: '/goals/:path*',
        permanent: true,
      },
      {
        source: '/flow/forms',
        destination: '/forms',
        permanent: true,
      },
      {
        source: '/flow/forms/:path*',
        destination: '/forms/:path*',
        permanent: true,
      },
      {
        source: '/flow/form/:id',
        destination: '/form/:id',
        permanent: true,
      },
      {
        source: '/flow/form/:id/:path*',
        destination: '/form/:id/:path*',
        permanent: true,
      },
      {
        source: '/flow/events',
        destination: '/events',
        permanent: true,
      },
      {
        source: '/flow/events/:path*',
        destination: '/events/:path*',
        permanent: true,
      },
      {
        source: '/flow/event/:id',
        destination: '/events/:id',
        permanent: true,
      },
      {
        source: '/flow/event/:id/:path*',
        destination: '/events/:id/:path*',
        permanent: true,
      },
      {
        source: '/flow/tasks',
        destination: '/goals',
        permanent: true,
      },
      {
        source: '/flow/tasks/:path*',
        destination: '/goals/:path*',
        permanent: true,
      },
      {
        source: '/flow',
        destination: '/flows',
        permanent: true,
      },
      {
        source: '/workflows',
        destination: '/flows',
        permanent: true,
      },
      {
        source: '/workflows/:path*',
        destination: '/flows',
        permanent: true,
      },
      {
        source: '/projects/workflows',
        destination: '/flows',
        permanent: true,
      },
      {
        source: '/projects/workflows/:path*',
        destination: '/flows',
        permanent: true,
      },
      {
        source: '/projects',
        destination: '/app',
        permanent: true,
      },
      {
        source: '/projects/:projectId',
        destination: '/workspace/:projectId',
        permanent: true,
      },
      {
        source: '/projects/:projectId/:path+',
        destination: '/workspace/:projectId',
        permanent: true,
      },
      {
        source: '/project/:projectId',
        destination: '/workspace/:projectId',
        permanent: true,
      },
      {
        source: '/project/:projectId/:path+',
        destination: '/workspace/:projectId',
        permanent: true,
      },
      {
        source: '/workspaces',
        destination: '/app',
        permanent: true,
      },
      {
        source: '/workspaces/:projectId',
        destination: '/workspace/:projectId',
        permanent: true,
      },
      {
        source: '/workspaces/:projectId/:path+',
        destination: '/workspace/:projectId',
        permanent: true,
      },
      {
        source: '/workspace',
        destination: '/app',
        permanent: true,
      },
      {
        source: '/workspace/:projectId/:path+',
        destination: '/workspace/:projectId',
        permanent: true,
      },
      {
        source: '/accounts/settings',
        destination: '/settings',
        permanent: true,
      },
      {
        source: '/accounts/settings/:path*',
        destination: '/settings',
        permanent: true,
      },
      {
        source: '/accounts/billing',
        destination: '/settings',
        permanent: true,
      },
      {
        source: '/accounts/login',
        destination: '/',
        permanent: true,
      },
      {
        source: '/accounts',
        destination: '/',
        permanent: true,
      },
      {
        source: '/accounts/subscription/pro/checkout',
        destination: '/billing/checkout',
        permanent: true,
      },
      {
        source: '/accounts/subscription/pro/checkout/:path*',
        destination: '/billing/checkout',
        permanent: true,
      },
      {
        source: '/accounts/pro/success',
        destination: '/billing/success',
        permanent: true,
      },
      {
        source: '/accounts/coupon/:id',
        destination: '/billing/coupon/:id',
        permanent: true,
      },
      {
        source: '/accounts/admin',
        destination: '/settings?section=admin',
        permanent: false,
      },
      {
        source: '/accounts/admin/:path*',
        destination: '/settings?section=admin',
        permanent: false,
      },
      {
        source: '/accounts/handoff',
        destination: '/',
        permanent: true,
      },
      {
        source: '/accounts/resume',
        destination: '/',
        permanent: true,
      },
      {
        source: '/accounts/silent-check',
        destination: '/',
        permanent: true,
      },
      {
        source: '/accounts/referral/:username',
        destination: '/r/:username',
        permanent: true,
      },
      {
        source: '/accounts/api/pro/notify',
        destination: '/billing/api/pro/notify',
        permanent: false,
      },
      {
        source: '/connect/post/:id*',
        destination: '/moment/:id*',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src 'self' https: wss: blob: data:; media-src 'self' data: blob: https:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self';",
          },
        ],
      },
      {
        source: '/(idea|flow|flows|goal|goals|form|forms|vault|workspaces|app|settings|moment)/:path*',
        headers: [
          {
            // Share links carry decryption material in the URL (fragment or
            // legacy path). Never leak the URL to third parties via Referer.
            key: 'Referrer-Policy',
            value: 'no-referrer',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow, noarchive',
          },
          {
            key: 'Cache-Control',
            value: 'private, no-cache, no-store, max-age=0, must-revalidate',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
        ],
      },
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-cache, no-store, max-age=0, must-revalidate',
          },
          {
            key: 'Pragma',
            value: 'no-cache',
          },
        ],
      },
    ];
  },
};

module.exports = _nextConfig;
