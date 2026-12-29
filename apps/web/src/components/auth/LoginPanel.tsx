import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, X } from 'lucide-react'
import { AuthForm } from './AuthForm'
import type { AuthStep } from './AuthForm'

export function LoginPanel({
  inline = false,
  onClose,
  onSuccess,
  initialEmail,
  isAddAccount = false,
}: {
  inline?: boolean
  onClose?: () => void
  onSuccess?: () => void
  initialEmail?: string
  isAddAccount?: boolean
}) {
  const [step, setStep] = useState<AuthStep>('initial')

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[var(--ob-surface)]">
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--ob-border)] bg-[var(--ob-panel)] px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          {step !== 'initial' && (
            <button
              type="button"
              onClick={() => setStep((current) => (current === 'otp' ? 'email' : 'initial'))}
              aria-label="Back"
              className="cursor-pointer rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1.5 text-white transition-all hover:border-[var(--ob-border-strong)] hover:text-white"
            >
              <ArrowLeft className="h-[18px] w-[18px]" />
            </button>
          )}
          <h3 className="m-0 truncate text-xl leading-tight font-black tracking-tight text-white [font-family:var(--font-display)]">
            {isAddAccount ? 'Add another account' : 'Continue to Kylrix'}
          </h3>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] text-white transition-all hover:border-[var(--ob-border-strong)] hover:text-white"
          >
            <X className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--ob-surface)] px-5 py-5">
        <AuthForm
          step={step}
          onStepChange={setStep}
          onSuccess={onSuccess}
          initialEmail={initialEmail}
          isAddAccount={isAddAccount}
        />
      </div>

      <div className="shrink-0 border-t border-[var(--ob-border)] bg-[var(--ob-panel)] px-5 py-3">
        <p className="text-center text-[10px] leading-normal font-medium text-white">
          <span className="mb-1 block">
            <Link
              to="/pricing"
              onClick={inline ? undefined : onClose}
              className="text-white underline transition-colors hover:text-white"
            >
              Plans &amp; Pricing
            </Link>
          </span>
          By continuing, you agree to our{' '}
          <Link
            to="/terms-of-service"
            onClick={inline ? undefined : onClose}
            className="text-white underline transition-colors hover:text-white"
          >
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link
            to="/privacy-policy"
            onClick={inline ? undefined : onClose}
            className="text-white underline transition-colors hover:text-white"
          >
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </div>
  )
}
