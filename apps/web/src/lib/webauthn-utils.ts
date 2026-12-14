// Clear broken password manager extensions on PublicKeyCredential prototype.
if (
  typeof window !== 'undefined' &&
  (window as unknown as { PublicKeyCredential?: { prototype?: { toJSON?: unknown } } })
    .PublicKeyCredential &&
  (window as unknown as { PublicKeyCredential?: { prototype?: { toJSON?: unknown } } })
    .PublicKeyCredential?.prototype?.toJSON
) {
  try {
    delete (
      window as unknown as { PublicKeyCredential?: { prototype?: { toJSON?: unknown } } }
    ).PublicKeyCredential!.prototype!.toJSON
  } catch (error) {
    console.error('Failed to clean up WebAuthn prototype bindings:', error)
  }
}

function toUint8Array(
  buffer: ArrayBuffer | ArrayBufferView | null | undefined,
): Uint8Array | null {
  if (!buffer) return null
  if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer)
  if (ArrayBuffer.isView(buffer)) {
    return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  }
  return null
}

export function bufferToBase64Url(
  buffer: ArrayBuffer | ArrayBufferView | null | undefined,
): string {
  const bytes = toUint8Array(buffer)
  if (!bytes) return ''
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i])
  const base64 = btoa(binary)
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlToBuffer(base64url: string | null | undefined): ArrayBuffer {
  if (!base64url || typeof base64url !== 'string') return new ArrayBuffer(0)
  const padding = '='.repeat((4 - (base64url.length % 4)) % 4)
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + padding
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export function arrayBufferToBase64(
  buffer: ArrayBuffer | ArrayBufferView | null | undefined,
): string {
  const bytes = toUint8Array(buffer)
  if (!bytes) return ''
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

export function base64ToArrayBuffer(base64: string | null | undefined): ArrayBuffer {
  if (!base64 || typeof base64 !== 'string') return new ArrayBuffer(0)
  const normalized = base64.trim().replace(/-/g, '+').replace(/_/g, '/')
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(normalized + padding)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export function isWebAuthnGetAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'credentials' in navigator &&
    typeof navigator.credentials?.get === 'function'
  )
}

export function isWebAuthnSupported(): boolean {
  return typeof window !== 'undefined' && 'PublicKeyCredential' in window
}

/** Native WebAuthn assertion in the clean payload shape expected by the server verifier. */
export async function performNativePasskeyAuthentication(
  options: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!isWebAuthnGetAvailable()) {
    throw new Error('WebAuthn is not supported in this browser')
  }

  const publicKey: Record<string, unknown> = { ...options }
  publicKey.challenge = base64UrlToBuffer(options.challenge as string)

  const allowCreds = options.allowCredentials
  if (Array.isArray(allowCreds) && allowCreds.length > 0) {
    publicKey.allowCredentials = allowCreds.map((credential: Record<string, unknown>) => ({
      ...credential,
      id: base64UrlToBuffer(credential.id as string),
    }))
  } else {
    delete publicKey.allowCredentials
  }

  const assertion = await navigator.credentials.get({
    publicKey: publicKey as unknown as PublicKeyCredentialRequestOptions,
  })
  if (!assertion) {
    throw new Error('Authentication was not completed')
  }

  const credential = assertion as PublicKeyCredential
  const response = credential.response as AuthenticatorAssertionResponse

  const cleanPayload = {
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    type: credential.type,
    response: {
      authenticatorData: bufferToBase64Url(response.authenticatorData),
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      signature: bufferToBase64Url(response.signature),
      userHandle: response.userHandle ? bufferToBase64Url(response.userHandle) : null,
    },
    authenticatorAttachment: credential.authenticatorAttachment || null,
    clientExtensionResults: credential.getClientExtensionResults
      ? credential.getClientExtensionResults()
      : {},
  }

  return cleanPayload as unknown as Record<string, unknown>
}
