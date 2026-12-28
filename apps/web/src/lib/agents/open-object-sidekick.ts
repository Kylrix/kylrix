export const OPEN_OBJECT_SIDEKICK_EVENT = 'kylrix:open-object-sidekick'

export type ObjectSidekickTargetType =
  | 'form'
  | 'flow'
  | 'idea'
  | 'goal'
  | 'event'
  | 'vault'
  | 'totp'
  | 'feed'

export type OpenObjectSidekickDetail = {
  targetType: ObjectSidekickTargetType
  targetId: string
  title?: string | null
  workspaceId?: string | null
  nonce: number
}

let nonce = 0

export function openObjectSidekick(
  input: Omit<OpenObjectSidekickDetail, 'nonce'>,
) {
  if (typeof window === 'undefined') return
  nonce += 1
  window.dispatchEvent(
    new CustomEvent<OpenObjectSidekickDetail>(OPEN_OBJECT_SIDEKICK_EVENT, {
      detail: { ...input, nonce },
    }),
  )
}
