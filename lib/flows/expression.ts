/**
 * Minimal, side-effect-free expression + template engine for flow conditions and params.
 * Flows are declarative plugins: conditions may only read `object`, `actor`, `workspace`,
 * `config`, `event`, `inbox` paths and compare them. No calls, assignments, or statements.
 */

const ALLOWED_ROOTS = new Set(['object', 'actor', 'workspace', 'config', 'event', 'inbox', 'flow', 'steps']);
const FORBIDDEN = /[;{}]|=>|\b(function|class|new|import|require|eval|globalThis|window|document|process|fetch|XMLHttpRequest)\b/;

function getPath(scope: Record<string, any>, path: string): unknown {
  if (!path) return undefined;
  let current: any = scope;
  for (const key of path.split('.')) {
    if (current == null) return undefined;
    current = current[key];
  }
  return current;
}

function resolveToken(token: string, scope: Record<string, any>): unknown {
  if (token === 'true') return true;
  if (token === 'false') return false;
  if (token === 'null') return null;
  if (token === 'undefined') return undefined;
  if (/^-?\d+(\.\d+)?$/.test(token)) return Number(token);
  if ((token.startsWith('"') && token.endsWith('"')) || (token.startsWith("'") && token.endsWith("'"))) {
    return token.slice(1, -1);
  }
  const root = token.split('.')[0];
  if (!ALLOWED_ROOTS.has(root)) return undefined;
  return getPath(scope, token);
}

/**
 * Evaluates a condition expression. Fails closed (false) on anything outside the
 * supported grammar, and defaults to true when no condition was supplied.
 */
export function evaluateCondition(condition: string | null | undefined, scope: Record<string, any>): boolean {
  const expr = String(condition || '').trim();
  if (!expr) return true;
  if (expr.length > 240 || FORBIDDEN.test(expr)) return false;
  if (!/^[\sA-Za-z0-9_.$'"<>=!&|()+\-*/%?:,[\]]+$/.test(expr)) return false;

  // Support a||b, a&&b and !a by splitting into simple comparisons.
  try {
    return Boolean(evaluateBoolean(expr, scope));
  } catch {
    return false;
  }
}

function evaluateBoolean(expr: string, scope: Record<string, any>): boolean {
  const orParts = splitTopLevel(expr, '||');
  if (orParts.length > 1) return orParts.some((p) => evaluateBoolean(p, scope));
  const andParts = splitTopLevel(expr, '&&');
  if (andParts.length > 1) return andParts.every((p) => evaluateBoolean(p, scope));
  const trimmed = stripParens(expr.trim());
  if (trimmed.startsWith('!')) return !evaluateBoolean(trimmed.slice(1), scope);
  const match = trimmed.match(/^(.+?)\s*(===|!==|==|!=|>=|<=|>|<)\s*(.+)$/);
  if (!match) return Boolean(resolveToken(trimmed, scope));
  const left = resolveToken(match[1].trim(), scope) as any;
  const right = resolveToken(match[3].trim(), scope) as any;
  switch (match[2]) {
    case '===':
      return left === right;
    case '!==':
      return left !== right;
    case '==':
      // eslint-disable-next-line eqeqeq
      return left == right;
    case '!=':
      // eslint-disable-next-line eqeqeq
      return left != right;
    case '>=':
      return left >= right;
    case '<=':
      return left <= right;
    case '>':
      return left > right;
    case '<':
      return left < right;
    default:
      return false;
  }
}

function splitTopLevel(expr: string, operator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (depth === 0 && expr.startsWith(operator, i)) {
      parts.push(expr.slice(start, i));
      i += operator.length - 1;
      start = i + 1;
    }
  }
  parts.push(expr.slice(start));
  return parts;
}

function stripParens(expr: string): string {
  let out = expr;
  while (out.startsWith('(') && out.endsWith(')')) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

/** Replaces `{{object.title}}` tokens in strings, arrays, and plain objects. */
export function interpolateParams<T = unknown>(value: T, scope: Record<string, any>): T {
  if (typeof value === 'string') {
    return value.replace(/\{\{\s*([A-Za-z0-9_.$]+)\s*\}\}/g, (_m, path: string) => {
      const resolved = resolveToken(path, scope);
      if (resolved == null) return '';
      if (typeof resolved === 'object') {
        try { return JSON.stringify(resolved); } catch { return ''; }
      }
      return String(resolved);
    }) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((v) => interpolateParams(v, scope)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = interpolateParams(v, scope);
    }
    return out as unknown as T;
  }
  return value;
}
