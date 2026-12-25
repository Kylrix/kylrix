import { useEffect, useRef, useState } from 'react'
import { Fingerprint } from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useSidebarPanel } from '../sidebar/NativeSidebar'
import {
  SIDEBAR_INPUT,
  SidebarCard,
  SidebarFrame,
  SidebarGhostButton,
  SidebarLabel,
  SidebarPrimaryButton,
} from '../sidebar/SidebarChrome'
import { SettingsSwitch } from './SidebarChoiceField'
import { useVaultSession } from '../vault/vault-session-context'
import { performPasskeyRegistration } from '../../lib/passkey-client'
import { isWebAuthnSupported } from '../../lib/webauthn-utils'
import {
  registerPasskey,
  updatePasskey,
} from '../../server/passkeys'

export type PasskeySidebarTarget =
  | { mode: 'add' }
  | { mode: 'rename'; credentialId: string; currentName: string }

function isPasskeyPromptCancelled(error: unknown): boolean {
  if (
    error instanceof DOMException &&
    (error.name === 'AbortError' || error.name === 'NotAllowedError')
  ) {
    return true
  }
  const record = error as { name?: unknown; message?: unknown } | null
  const text = [record?.name, record?.message]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .toLowerCase()
  return /cancel|not allowed|notallowed|dismiss|abort|not completed/.test(text)
}

export function PasskeySidebar({
  open,
  target,
  userId,
  onClose,
  onSaved,
}: {
  open: boolean
  target: PasskeySidebarTarget | null
  userId: string
  onClose: () => void
  onSaved: (notice: string) => void
}) {
  useSidebarPanel(open && target !== null, {
    key: 'passkey-edit',
    width: 440,
    presentation: 'bottom',
    mobileHeight: 58,
    onClose,
    render: (api) =>
      target ? (
        <PasskeyEditContent
          api={api}
          target={target}
          userId={userId}
          onSaved={onSaved}
        />
      ) : null,
  })
  return null
}

function PasskeyEditContent({
  api,
  target,
  userId,
  onSaved,
}: {
  api: SidebarLayerApi
  target: PasskeySidebarTarget
  userId: string
  onSaved: (notice: string) => void
}) {
  const { requireVaultUnlocked, refreshKeychain } = useVaultSession()
  const isAdd = target.mode === 'add'
  const [name, setName] = useState(isAdd ? 'This device' : target.currentName)
  const [useForLogin, setUseForLogin] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [supported, setSupported] = useState(true)
  const savingRef = useRef(false)

  useEffect(() => {
    setSupported(isWebAuthnSupported())
  }, [])

  useEffect(() => {
    setName(isAdd ? 'This device' : target.currentName)
    setUseForLogin(true)
    setError(null)
    setBusy(false)
  }, [isAdd, target.mode === 'rename' ? target.credentialId : 'add'])

  const save = () => {
    if (savingRef.current) return
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Give your passkey a name.')
      return
    }
    if (isAdd && !supported) {
      setError('Passkeys are not supported in this browser.')
      return
    }
    savingRef.current = true
    setBusy(true)
    setError(null)

    if (target.mode === 'rename') {
      void (async () => {
        try {
          await updatePasskey({ data: { credentialId: target.credentialId, name: trimmed } })
          await refreshKeychain().catch(() => [])
          onSaved('Passkey renamed.')
          api.close()
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : 'Could not rename the passkey.')
          setBusy(false)
        } finally {
          savingRef.current = false
        }
      })()
      return
    }

    requireVaultUnlocked(
      'Unlock your vault to add a passkey',
      async (mekBytes) => {
        try {
          const registration = await performPasskeyRegistration({
            userId,
            name: trimmed,
            mek: mekBytes,
          })
          await registerPasskey({
            data: {
              registrationResponse: registration.registrationResponse,
              expectedChallenge: registration.expectedChallenge,
              hostname: window.location.hostname,
              hostHeader: window.location.host,
              name: trimmed,
              useForLogin,
              wrappedKey: registration.wrappedKey,
              prf: registration.prfEnabled,
            },
          })
          await refreshKeychain().catch(() => [])
          onSaved('Passkey added.')
          api.close()
        } catch (caught) {
          if (isPasskeyPromptCancelled(caught)) {
            setBusy(false)
            return
          }
          setError(caught instanceof Error ? caught.message : 'Could not add your passkey.')
          setBusy(false)
        } finally {
          savingRef.current = false
        }
      },
      () => {
        savingRef.current = false
        setBusy(false)
      },
    )
  }

  const icon = <Fingerprint size={15} />

  return (
    <SidebarFrame
      icon={icon}
      accent="#8B5CF6"
      title={isAdd ? 'Add a passkey' : 'Rename passkey'}
      subtitle={isAdd ? 'Use this device to sign in or unlock' : 'Choose a name you will recognize'}
      onClose={() => api.close()}
      footer={
        <div className="flex items-center justify-end gap-2">
          <SidebarGhostButton onClick={() => api.close()} disabled={busy}>
            Cancel
          </SidebarGhostButton>
          <SidebarPrimaryButton
            accent="#8B5CF6"
            onClick={save}
            disabled={busy || !name.trim() || (isAdd && !supported)}
            className="text-white"
          >
            {busy
              ? isAdd
                ? 'Waiting for your device…'
                : 'Saving…'
              : isAdd
                ? 'Create passkey'
                : 'Save name'}
          </SidebarPrimaryButton>
        </div>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <SidebarLabel>Passkey name</SidebarLabel>
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setError(null)
            }}
            placeholder="e.g. This laptop"
            maxLength={80}
            autoFocus
            disabled={busy}
            className={SIDEBAR_INPUT}
          />
        </label>

        {isAdd && (
          <SidebarCard className="flex items-start gap-2.5">
            <SettingsSwitch
              checked={useForLogin}
              label="Also use this passkey to sign in"
              onChange={setUseForLogin}
              disabled={busy}
            />
            <span className="text-xs leading-5 text-white">
              Also use this passkey to sign in. Turn this off to use it only for unlocking your
              vault.
            </span>
          </SidebarCard>
        )}

        {isAdd && (
          <p className="text-xs leading-5 text-white">
            Vault unlock requires a passkey with PRF support, such as a built-in device passkey in
            a current browser.
          </p>
        )}

        {isAdd && !supported && (
          <p className="text-xs text-white">Passkeys are not supported in this browser.</p>
        )}

        {error && (
          <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-white">
            {error}
          </p>
        )}
      </form>
    </SidebarFrame>
  )
}
