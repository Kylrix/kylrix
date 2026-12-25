function keyBytesFromInput(key: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  return new Uint8Array(key)
}

async function importAesKey(key: Uint8Array<ArrayBuffer>, usage: KeyUsage[]) {
  return crypto.subtle.importKey('raw', key, { name: 'AES-GCM' }, false, usage)
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

export async function encryptInboxContent(
  content: string,
  key: Uint8Array<ArrayBuffer>,
  aad: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const aesKey = await importAesKey(keyBytesFromInput(key), ['encrypt'])
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(aad),
    },
    aesKey,
    new TextEncoder().encode(content),
  )
  return `inbox-aes-gcm:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(ciphertext))}`
}

export async function decryptInboxContent(
  payload: string,
  key: Uint8Array<ArrayBuffer>,
  aad: string,
): Promise<string | null> {
  const prefix = 'inbox-aes-gcm:'
  if (!payload.startsWith(prefix)) return payload
  const parts = payload.slice(prefix.length).split(':')
  if (parts.length !== 2) return null
  try {
    const iv = base64ToBytes(parts[0])
    const data = base64ToBytes(parts[1])
    const aesKey = await importAesKey(keyBytesFromInput(key), ['decrypt'])
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: new TextEncoder().encode(aad),
      },
      aesKey,
      data,
    )
    return new TextDecoder().decode(plain)
  } catch {
    return null
  }
}
