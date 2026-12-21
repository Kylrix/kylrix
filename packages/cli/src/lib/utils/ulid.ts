import { createRequire } from 'node:module';
import { setUlidRandomizer, ulid as sharedUlid } from '@kylrix/protocol';

let nodeFallbackRegistered = false;

function ensureNodeRandomizer(): void {
  if (nodeFallbackRegistered) return;
  nodeFallbackRegistered = true;
  setUlidRandomizer((bytes) => {
    const requireFunc = createRequire(import.meta.url);
    const nodeCrypto = requireFunc('node:crypto') as typeof import('node:crypto');
    bytes.set(nodeCrypto.randomBytes(bytes.length));
    return bytes;
  });
}

/** ULID backed by the shared @kylrix/protocol generator. */
export function ulid(seedTime: number = Date.now()): string {
  ensureNodeRandomizer();
  return sharedUlid(seedTime);
}

/** Drop-in Appwrite ID replacement */
export const ID = {
  unique: () => ulid(),
  custom: (val: string) => val,
};
