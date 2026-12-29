import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import {
  DEFAULT_PROFILE_BANNER,
  PROFILE_BANNER_PRESETS,
  bannerBackground,
  formatProfileBannerCode,
  normalizeHexColor,
  parseProfileBannerCode,
  sameProfileBanner,
} from '../../lib/profile-banner'
import type { ProfileBannerStyle } from '../../lib/profile-banner'

function BannerColorField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (hex: string) => void
}) {
  const [text, setText] = useState(value)

  useEffect(() => {
    setText(value)
  }, [value])

  const commit = () => {
    const normalized = normalizeHexColor(text)
    if (normalized) {
      onChange(normalized)
      setText(normalized)
    } else {
      setText(value)
    }
  }

  return (
    <label className="flex flex-1 flex-col gap-1.5">
      <span className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
        {label}
      </span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value.toLowerCase()}
          onChange={(event) => {
            const next = normalizeHexColor(event.target.value)
            if (next) onChange(next)
          }}
          className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1"
          aria-label={`${label} color picker`}
        />
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            }
          }}
          maxLength={7}
          placeholder="#6366F1"
          spellCheck={false}
          autoCapitalize="none"
          className="h-9 w-full min-w-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 font-mono text-xs font-semibold text-white outline-none transition-all placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1]"
        />
      </div>
    </label>
  )
}

export function ProfileBannerEditor({
  value,
  onChange,
}: {
  value: ProfileBannerStyle
  onChange: (next: ProfileBannerStyle) => void
}) {
  const [codeText, setCodeText] = useState(formatProfileBannerCode(value))
  const [codeError, setCodeError] = useState<string | null>(null)

  useEffect(() => {
    setCodeText(formatProfileBannerCode(value))
    setCodeError(null)
  }, [value])

  const applyCode = () => {
    const parsed = parseProfileBannerCode(codeText)
    if (!parsed) {
      setCodeError('Use #RRGGBB or split(135deg, #6366F1, #4F46E5)')
      return
    }
    onChange(parsed)
    setCodeError(null)
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
            Profile banner
          </p>
          <p className="mt-0.5 text-[11px] leading-4 font-medium text-white">
            A two-tone split or solid color shown at the top of your public profile.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_PROFILE_BANNER)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] hover:text-white"
        >
          <RotateCcw size={11} />
          Reset
        </button>
      </div>

      <div
        className="h-20 w-full rounded-xl border border-[var(--ob-border)]"
        style={{ background: bannerBackground(value) }}
        aria-hidden="true"
      />

      <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-1">
        {(['split', 'solid'] as const).map((mode) => {
          const active = value.mode === mode
          return (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ ...value, mode })}
              className={`h-8 rounded-lg text-[11px] font-bold capitalize transition-all ${
                active
                  ? 'bg-[#6366F1] text-white shadow-sm'
                  : 'bg-[var(--ob-canvas)] text-white hover:text-white'
              }`}
            >
              {mode}
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {PROFILE_BANNER_PRESETS.map((preset) => {
          const active = sameProfileBanner(preset.style, value)
          return (
            <button
              key={preset.name}
              type="button"
              title={preset.name}
              aria-label={`${preset.name} banner`}
              onClick={() => onChange(preset.style)}
              className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-105 ${
                active ? 'border-white' : 'border-[var(--ob-border)]'
              }`}
              style={{ background: bannerBackground(preset.style) }}
            />
          )
        })}
      </div>

      {value.mode === 'split' ? (
        <>
          <div className="flex gap-3">
            <BannerColorField
              label="From"
              value={value.from}
              onChange={(from) => onChange({ ...value, from })}
            />
            <BannerColorField
              label="To"
              value={value.to}
              onChange={(to) => onChange({ ...value, to })}
            />
          </div>

          <label className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
                Direction
              </span>
              <span className="font-mono text-[10px] font-semibold text-white">
                {value.angle}°
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={360}
              step={1}
              value={value.angle}
              onChange={(event) => onChange({ ...value, angle: Number(event.target.value) })}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--ob-line)]"
              style={{ accentColor: '#6366F1' }}
            />
          </label>
        </>
      ) : (
        <BannerColorField
          label="Color"
          value={value.from}
          onChange={(from) => onChange({ ...value, from, to: from })}
        />
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold tracking-widest text-white uppercase">
            Banner code
          </span>
          {codeError && <span className="text-[10px] font-medium text-white">Check format</span>}
        </div>
        <div className="flex gap-2">
          <input
            value={codeText}
            onChange={(event) => {
              setCodeText(event.target.value)
              setCodeError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                applyCode()
              }
            }}
            placeholder="split(135deg, #6366F1, #4F46E5)"
            spellCheck={false}
            autoCapitalize="none"
            className="h-9 w-full min-w-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2.5 font-mono text-[11px] font-medium text-white outline-none transition-all placeholder:text-[var(--ob-text-strong)] focus:border-[#6366F1]"
          />
          <button
            type="button"
            onClick={applyCode}
            className="h-9 shrink-0 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 text-[11px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] hover:text-white"
          >
            Apply
          </button>
        </div>
        {codeError && (
          <span className="text-[10px] leading-4 font-medium text-white">{codeError}</span>
        )}
      </div>
    </div>
  )
}
