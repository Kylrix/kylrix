const PLACEHOLDER_CARDS = [0, 1, 2, 3, 4, 5]

export function RoutePending() {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="h-7 w-36 rounded-lg bg-[var(--ob-surface)]" />
          <div className="mt-2 h-4 w-64 max-w-[70vw] rounded bg-[var(--ob-surface)]" />
        </div>
        <div className="h-9 w-28 rounded-xl bg-[var(--ob-surface)]" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {PLACEHOLDER_CARDS.map((index) => (
          <div
            key={index}
            className="h-36 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-surface)]"
          />
        ))}
      </div>
    </div>
  )
}
