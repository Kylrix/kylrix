import { useEffect, useState } from 'react'
import { Loader2, Search, X } from 'lucide-react'
import { IdentityAvatar } from './IdentityAvatar'
import { useLiveUserSearch } from '../../lib/local-first/user-search'
import type { UserSearchResult } from '../../server/user-search'

const INPUT_CLASS =
  'h-11 w-full rounded-[14px] border border-white/[0.18] bg-[#161412] pl-10 pr-10 text-sm font-semibold text-white outline-none transition-colors placeholder:text-[var(--ob-text-muted)] focus:border-[#6366F1] focus:ring-2 focus:ring-[#6366F1]/20 [font-family:var(--font-satoshi)] disabled:cursor-not-allowed disabled:opacity-55'

export function LiveUserSearchInput({
  id,
  value,
  onChange,
  onSelect,
  placeholder = 'Search by name or @username',
  autoFocus,
  disabled,
  maxResults = 8,
  className = '',
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  onSelect: (user: UserSearchResult) => void
  placeholder?: string
  autoFocus?: boolean
  disabled?: boolean
  maxResults?: number
  className?: string
}) {
  const { results, loading, error, query, minLength } = useLiveUserSearch(value, {
    limit: maxResults,
    enabled: !disabled,
  })
  const [dismissed, setDismissed] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  useEffect(() => {
    setActiveIndex(-1)
  }, [value])

  useEffect(() => {
    if (activeIndex >= results.length) {
      setActiveIndex(results.length > 0 ? results.length - 1 : -1)
    }
  }, [activeIndex, results.length])

  const visible = !dismissed && value.trim().length > 0
  const choose = (user: UserSearchResult) => {
    onSelect(user)
    setDismissed(true)
    setActiveIndex(-1)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!visible) return
    if (event.key === 'ArrowDown' && results.length > 0) {
      event.preventDefault()
      setDismissed(false)
      setActiveIndex((index) => (index + 1) % results.length)
      return
    }
    if (event.key === 'ArrowUp' && results.length > 0) {
      event.preventDefault()
      setDismissed(false)
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1))
      return
    }
    if (event.key === 'Enter' && activeIndex >= 0 && activeIndex < results.length) {
      event.preventDefault()
      choose(results[activeIndex])
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      setDismissed(true)
      setActiveIndex(-1)
    }
  }

  const showEmpty = visible && !loading && !error && results.length === 0
  const showError = visible && !loading && error && results.length === 0

  return (
    <div className={`flex flex-col ${className}`}>
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--ob-text-muted)]"
        />
        <input
          id={id}
          value={value}
          onChange={(event) => {
            setDismissed(false)
            onChange(event.target.value)
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          disabled={disabled}
          className={INPUT_CLASS}
        />
        {loading ? (
          <Loader2
            size={15}
            className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 animate-spin text-[var(--ob-text-muted)]"
          />
        ) : value ? (
          <button
            type="button"
            onClick={() => {
              onChange('')
              setDismissed(false)
              setActiveIndex(-1)
            }}
            disabled={disabled}
            aria-label="Clear search"
            className="absolute top-1/2 right-3 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-lg border border-white/[0.1] bg-[var(--ob-surface)] text-white transition-colors hover:border-white/25"
          >
            <X size={13} />
          </button>
        ) : null}
      </div>

      {visible && (
        <div className="ob-depth-card mt-2 overflow-hidden rounded-[16px] border border-white/[0.16] bg-[var(--ob-canvas)]">
          {results.length > 0 ? (
            <div className="flex flex-col">
              {results.map((user, index) => {
                const active = index === activeIndex
                return (
                  <button
                    key={user.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(user)}
                    className={`flex w-full cursor-pointer items-center gap-3 border-b border-white/[0.07] px-3 py-2.5 text-left transition-colors last:border-b-0 ${
                      active ? 'bg-[#6366F1]/[0.16]' : 'bg-[var(--ob-surface)] hover:bg-[#6366F1]/[0.12]'
                    }`}
                  >
                    <IdentityAvatar
                      src={user.image}
                      userId={user.id}
                      displayName={user.name}
                      username={user.username}
                      size={34}
                      borderRadius={11}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[13px] font-black leading-tight text-white">
                          {user.name}
                        </span>
                        {user.isSelf && (
                          <span className="shrink-0 rounded-md border border-white/[0.16] bg-[var(--ob-canvas)] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.08em] text-white">
                            You
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] font-medium text-[var(--ob-text-muted)]">
                        {user.username ? `@${user.username}` : 'No username'}
                      </span>
                    </span>
                    <span className="shrink-0 text-[9px] font-extrabold uppercase tracking-[0.1em] text-[var(--ob-text-muted)]">
                      Select
                    </span>
                  </button>
                )
              })}
            </div>
          ) : showError ? (
            <p className="m-0 px-3.5 py-3 text-xs leading-5 font-medium text-[#FCA5A5]">
              {error}
            </p>
          ) : showEmpty ? (
            <p className="m-0 px-3.5 py-3 text-xs leading-5 font-medium text-[var(--ob-text-muted)]">
              {query.length < minLength
                ? `Keep typing to search accounts.`
                : `No accounts match “${value.trim()}”. You can still use an exact username or ID.`}
            </p>
          ) : loading ? (
            <p className="m-0 flex items-center gap-2 px-3.5 py-3 text-xs font-medium text-[var(--ob-text-muted)]">
              <Loader2 size={13} className="animate-spin" />
              Searching live accounts…
            </p>
          ) : null}
          {error && results.length > 0 && (
            <p className="m-0 border-t border-white/[0.07] px-3.5 py-2 text-[11px] font-medium text-[#FCA5A5]">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
