import { publicOrigin } from './public-origin'

/** Origin for absolute URLs in robots.txt / sitemap.xml. */
function siteBase(request: Request): string {
  return publicOrigin(request)
}

const ALLOWED = [
  '/',
  '/pricing',
  '/docs',
  '/docs/*',
  '/remote-mcp',
  '/terms-of-service',
  '/privacy-policy',
  '/refund-policy',
  '/.well-known/*',
  '/.well-known/agent.json',
  '/.well-known/ai-plugin.json',
]

const DISALLOWED = [
  '/app/',
  '/idea/',
  '/flow/',
  '/flows/',
  '/goal/',
  '/goals/',
  '/form/',
  '/forms/',
  '/events/',
  '/workspaces/',
  '/vault/',
  '/settings/',
  '/admin',
  '/admin/',
  '/api/',
  '/billing/',
  '/u/',
  '/*?*ref=*',
]

const AI_AGENTS = [
  'GPTBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-Web',
  'AnthropicAI',
  'PerplexityBot',
  'cohere-ai',
  'Google-Extended',
  'Applebot-Extended',
]

const SCRAPERS = ['Bytespider', 'PetalBot', 'Scrapy', 'CCBot']

function block(lines: string[]): string {
  return lines.map((line) => `${line}\n`).join('')
}

export function robotsTxt(request: Request): Response {
  const site = siteBase(request)
  const body =
    block(['User-agent: *', ...ALLOWED.map((path) => `Allow: ${path}`), ...DISALLOWED.map((path) => `Disallow: ${path}`)]) +
    '\n' +
    block([
      ...AI_AGENTS.map((agent) => `User-agent: ${agent}`),
      ...ALLOWED.map((path) => `Allow: ${path}`),
      'Disallow: /app/',
      'Disallow: /vault/',
      'Disallow: /settings/',
      'Disallow: /admin',
      'Disallow: /admin/',
      'Disallow: /billing/',
      'Disallow: /*?*ref=*',
    ]) +
    '\n' +
    block([...SCRAPERS.map((agent) => `User-agent: ${agent}`), 'Disallow: /']) +
    `\nSitemap: ${site}/sitemap.xml\n`
  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=86400',
    },
  })
}

const SITEMAP_ENTRIES: { path: string; change: string; priority: string }[] = [
  { path: '', change: 'daily', priority: '1.0' },
  { path: '/pricing', change: 'weekly', priority: '0.8' },
  { path: '/remote-mcp', change: 'monthly', priority: '0.6' },
  { path: '/sponsor', change: 'monthly', priority: '0.4' },
  { path: '/terms-of-service', change: 'monthly', priority: '0.3' },
  { path: '/privacy-policy', change: 'monthly', priority: '0.3' },
  { path: '/refund-policy', change: 'monthly', priority: '0.3' },
]

export function sitemapXml(request: Request): Response {
  const site = siteBase(request)
  const now = new Date().toISOString()
  const urls = SITEMAP_ENTRIES.map(
    (entry) =>
      `  <url>\n    <loc>${site}${entry.path}</loc>\n    <lastmod>${now}</lastmod>\n    <changefreq>${entry.change}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`,
  ).join('\n')
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
  return new Response(body, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=86400',
    },
  })
}
