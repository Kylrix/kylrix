'use client';
import { ulid } from '@/lib/utils/ulid';
import { KYLRIX_CONFIG } from '@/lib/data';
import { compressImageToWebP, validateFileUploadLimit } from '@/lib/storage/framework';

const BUCKET = KYLRIX_CONFIG.BUCKETS.APP_LOGOS;
const MAX_BYTES = 1 * 1024 * 1024;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read logo'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Compress an OAuth app logo on the client and return an inline data URL.
 * Logos stay with the app record, so no external file bucket is required.
 */
export async function uploadOAuthAppLogo(file: File): Promise<{
  fileId: string;
  logoUri: string;
}> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Logo must be an image');
  }

  let compressed = await compressImageToWebP(file, 512, 0.72);
  if (compressed.size > MAX_BYTES) {
    compressed = await compressImageToWebP(file, 256, 0.55);
  }
  if (compressed.size > MAX_BYTES) {
    throw new Error('Logo is still over 1MB after compression. Try a smaller image.');
  }

  validateFileUploadLimit(compressed, BUCKET);

  return { fileId: ulid(), logoUri: await blobToDataUrl(compressed) };
}
