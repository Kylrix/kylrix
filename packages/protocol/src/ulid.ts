const ENCODING = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ENCODING_LEN = ENCODING.length;
const ULID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

type RandomSource = {
  getRandomValues?: (array: Uint8Array) => Uint8Array;
};

export type UlidRandomizer = (bytes: Uint8Array) => Uint8Array;

let fallbackRandomizer: UlidRandomizer | null = null;

/** Register a secure random source for runtimes that do not expose global Web Crypto. */
export function setUlidRandomizer(randomizer: UlidRandomizer | null): void {
  fallbackRandomizer = randomizer;
}

function fillRandomBytes(bytes: Uint8Array): void {
  const cryptoApi = (globalThis as { crypto?: RandomSource }).crypto;
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes);
    return;
  }
  if (fallbackRandomizer) {
    bytes.set(fallbackRandomizer(bytes));
    return;
  }
  throw new Error('Secure randomness is unavailable for ULID generation');
}

/**
 * Universally Unique Lexicographically Sortable Identifier (ULID).
 * 26 Crockford Base32 characters: 48-bit timestamp + 80 bits of secure randomness.
 */
export function ulid(seedTime: number = Date.now()): string {
  let time = Math.max(0, Math.floor(seedTime));
  let timeStr = '';
  for (let i = 0; i < 10; i += 1) {
    timeStr = ENCODING[time % ENCODING_LEN] + timeStr;
    time = Math.floor(time / ENCODING_LEN);
  }

  const bytes = new Uint8Array(16);
  fillRandomBytes(bytes);

  let randStr = '';
  for (let i = 0; i < 16; i += 1) {
    randStr += ENCODING[bytes[i] & 31];
  }

  return timeStr + randStr;
}

export function isUlid(value: unknown): value is string {
  return typeof value === 'string' && ULID_PATTERN.test(value);
}

/** Preserve a client-minted id when present; otherwise mint a ULID. */
export function resolveId(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed) return trimmed.slice(0, 128);
  }
  return ulid();
}
