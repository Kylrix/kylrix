'use client';

export type ZipTextEntry = { name: string; text: string };

const TEXT_EXTENSIONS = ['.md', '.markdown', '.txt', '.json'];

function readU16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readU32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

function findEndOfCentralDirectory(view: DataView): number {
  const minOffset = Math.max(0, view.byteLength - 66_000);
  for (let offset = view.byteLength - 22; offset >= minOffset; offset -= 1) {
    if (readU32(view, offset) === 0x06054b50) return offset;
  }
  return -1;
}

export function isTextEntry(name: string): boolean {
  const lower = name.toLowerCase();
  return TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Minimal in-browser ZIP reader. Handles the stored and deflate methods that
 * every mainstream archiver emits, without a third-party dependency.
 */
export async function extractZipTextEntries(buffer: ArrayBuffer): Promise<ZipTextEntry[]> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const eocd = findEndOfCentralDirectory(view);
  if (eocd < 0) throw new Error('This file is not a valid ZIP archive.');

  const entryCount = readU16(view, eocd + 10);
  let cursor = readU32(view, eocd + 16);
  const entries: ZipTextEntry[] = [];

  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > bytes.length || readU32(view, cursor) !== 0x02014b50) break;

    const method = readU16(view, cursor + 10);
    const compressedSize = readU32(view, cursor + 20);
    const nameLength = readU16(view, cursor + 28);
    const extraLength = readU16(view, cursor + 30);
    const commentLength = readU16(view, cursor + 32);
    const localOffset = readU32(view, cursor + 42);
    const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith('/') || name.startsWith('__MACOSX/') || !isTextEntry(name)) continue;
    if (localOffset + 30 > bytes.length || readU32(view, localOffset) !== 0x04034b50) continue;

    const localNameLength = readU16(view, localOffset + 26);
    const localExtraLength = readU16(view, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);

    let payload: Uint8Array;
    if (method === 0) {
      payload = compressed;
    } else if (method === 8) {
      payload = await inflateRaw(compressed);
    } else {
      continue;
    }

    entries.push({ name, text: new TextDecoder().decode(payload) });
  }

  return entries;
}
