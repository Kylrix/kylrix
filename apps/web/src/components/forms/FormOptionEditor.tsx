import { Plus, X } from 'lucide-react'

export function FormOptionEditor({
  value,
  onChange,
  surface = 'canvas',
  className = '',
}: {
  value: string[]
  onChange: (next: string[]) => void
  surface?: 'canvas' | 'surface'
  className?: string
}) {
  const rows = value.length > 0 ? value : ['']
  const inputClass =
    surface === 'surface'
      ? 'min-w-0 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-sm text-white outline-none placeholder:text-white focus:border-[#6366F1]'
      : 'min-w-0 flex-1 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2 text-sm text-white outline-none placeholder:text-white focus:border-[#6366F1]'

  const update = (index: number, text: string) => {
    onChange(rows.map((row, i) => (i === index ? text : row)))
  }

  const remove = (index: number) => {
    const next = rows.filter((_, i) => i !== index)
    onChange(next.length > 0 ? next : [''])
  }

  const add = () => onChange([...rows, ''])

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white">
          Options
        </span>
        <button
          type="button"
          onClick={add}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 text-[10px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)]"
        >
          <Plus size={11} />
          Add option
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="text-[11px] text-white">Add at least two options.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {rows.map((option, index) => (
            <div key={index} className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#6366F1]/30 bg-[#6366F1]/15 font-mono text-[10px] font-bold text-white">
                {index + 1}
              </span>
              <input
                value={option}
                onChange={(event) => update(index, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    add()
                  }
                }}
                maxLength={200}
                placeholder={`Option ${index + 1}`}
                aria-label={`Option ${index + 1}`}
                className={inputClass}
              />
              <button
                type="button"
                aria-label={`Remove option ${index + 1}`}
                onClick={() => remove(index)}
                className="rounded-lg border border-transparent p-1.5 text-white transition-colors hover:border-[var(--ob-border-strong)]"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
