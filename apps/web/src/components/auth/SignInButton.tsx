import { useLoginDrawer } from './LoginDrawerProvider'

export function SignInButton({
  className,
  label = 'Sign in',
}: {
  className?: string
  label?: string
}) {
  const { open } = useLoginDrawer()
  return (
    <button
      type="button"
      onClick={() => open()}
      className={
        className ??
        'rounded-xl bg-[var(--ob-primary)] px-4 py-2 text-sm font-semibold text-[var(--ob-on-primary)]'
      }
    >
      {label}
    </button>
  )
}
