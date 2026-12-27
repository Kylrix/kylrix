import { useMemo } from 'react'
import {
  ArrowLeftRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Circle,
  GitCompareArrows,
  Hash,
  ListChecks,
  PieChart,
  Sparkles,
  TrendingUp,
  Type,
} from 'lucide-react'
import type { SidebarLayerApi } from '../sidebar/NativeSidebar'
import { useNativeSidebar } from '../sidebar/NativeSidebar'
import { SidebarCard, SidebarFrame, SidebarGhostButton } from '../sidebar/SidebarChrome'
import { useSidebarChoice } from '../settings/SidebarChoiceField'
import { formatDateLabel, formatRelativeTime } from '../../lib/format'
import type { FormField, FormResponse } from '../../server/forms'
import {
  buildCrossTab,
  buildFormInsights,
  FIELD_KIND_LABELS,
} from '../../lib/forms-insights'
import type {
  CrossTabResult,
  DistributionEntry,
  FieldAnalytics,
  FormInsights,
  InsightFieldKind,
  InsightHighlight,
} from '../../lib/forms-insights'

const CHART_COLORS = [
  '#6366F1',
  '#22C55E',
  '#F59E0B',
  '#EC4899',
  '#38BDF8',
  '#A855F7',
  '#14B8A6',
  '#F43F5E',
  '#F97316',
  '#84CC16',
]

const TONE_COLORS: Record<InsightHighlight['tone'], string> = {
  indigo: '#6366F1',
  emerald: '#22C55E',
  amber: '#F59E0B',
  pink: '#EC4899',
  sky: '#38BDF8',
  purple: '#A855F7',
}

function colorAt(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length]
}

function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—'
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(rounded)
}

function fieldLabel(field: FormField): string {
  return field.label || 'Untitled question'
}

function kindIcon(kind: InsightFieldKind, size = 13) {
  switch (kind) {
    case 'choice':
    case 'multi':
      return <ListChecks size={size} />
    case 'numeric':
      return <Hash size={size} />
    case 'date':
      return <Calendar size={size} />
    default:
      return <Type size={size} />
  }
}

function kindAccent(kind: InsightFieldKind): string {
  switch (kind) {
    case 'choice':
      return '#6366F1'
    case 'multi':
      return '#A855F7'
    case 'numeric':
      return '#38BDF8'
    case 'date':
      return '#F59E0B'
    default:
      return '#22C55E'
  }
}

function StatTile({
  label,
  value,
  detail,
  accent = '#6366F1',
  onClick,
}: {
  label: string
  value: string
  detail?: string
  accent?: string
  onClick?: () => void
}) {
  const content = (
    <>
      <span className="font-mono text-[9px] font-bold tracking-wider text-white uppercase">
        {label}
      </span>
      <span
        className="mt-1 block truncate text-xl leading-tight font-black text-white [font-family:var(--font-display)]"
        style={{ color: accent }}
      >
        {value}
      </span>
      {detail && (
        <span className="mt-0.5 block truncate text-[10px] leading-4 font-medium text-white">
          {detail}
        </span>
      )}
    </>
  )
  const className =
    'flex w-full flex-col rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3 text-left transition-colors'
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={`${className} cursor-pointer hover:border-[var(--ob-border-strong)]`}
    >
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  )
}

function DistributionBars({
  entries,
  showPercent = true,
  maxRows,
  compact = false,
}: {
  entries: DistributionEntry[]
  showPercent?: boolean
  maxRows?: number
  compact?: boolean
}) {
  const visible = maxRows ? entries.slice(0, maxRows) : entries
  if (visible.length === 0) {
    return <p className="py-4 text-center text-[11px] text-white">No data yet.</p>
  }
  const maxValue = Math.max(...visible.map((entry) => entry.value), 1)
  return (
    <div className={compact ? 'flex flex-col gap-1.5' : 'flex flex-col gap-2.5'}>
      {visible.map((entry, index) => {
        const color = colorAt(index)
        const width = Math.max((entry.value / maxValue) * 100, entry.value > 0 ? 3 : 0)
        return (
          <div key={`${entry.label}-${index}`} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`min-w-0 flex-1 truncate font-semibold text-white ${
                  compact ? 'text-[11px]' : 'text-xs'
                }`}
              >
                {entry.label}
              </span>
              <span className="shrink-0 font-mono text-[10px] font-bold text-white">
                {entry.value}
                {showPercent ? ` · ${formatNumber(entry.percent, 1)}%` : ''}
              </span>
            </div>
            <div
              className={`w-full overflow-hidden rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)] ${
                compact ? 'h-2' : 'h-2.5'
              }`}
            >
              <div
                className="h-full rounded-full transition-[width]"
                style={{ width: `${width}%`, backgroundColor: color }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function DonutChart({
  entries,
  centerLabel,
  centerDetail,
}: {
  entries: DistributionEntry[]
  centerLabel: string
  centerDetail?: string
}) {
  const visible = entries.filter((entry) => entry.value > 0)
  const total = visible.reduce((sum, entry) => sum + entry.value, 0)
  if (visible.length === 0 || total === 0) {
    return <p className="py-6 text-center text-[11px] text-white">No responses to chart yet.</p>
  }
  let cursor = 0
  const stops = visible
    .map((entry, index) => {
      const start = (cursor / total) * 100
      cursor += entry.value
      const end = (cursor / total) * 100
      return `${colorAt(entries.indexOf(entry))} ${start}% ${end}%`
    })
    .join(', ')
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div
        className="relative flex h-36 w-36 shrink-0 items-center justify-center rounded-full"
        style={{ background: `conic-gradient(${stops})` }}
      >
        <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full border border-[var(--ob-border)] bg-[var(--ob-canvas)] text-center">
          <span className="text-lg leading-tight font-black text-white">{centerLabel}</span>
          {centerDetail && (
            <span className="mt-0.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
              {centerDetail}
            </span>
          )}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {entries.map((entry, index) => (
          <div key={`${entry.label}-${index}`} className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: colorAt(index) }}
            />
            <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white">
              {entry.label}
            </span>
            <span className="shrink-0 font-mono text-[10px] font-bold text-white">
              {entry.value} · {formatNumber(entry.percent, 1)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ActivityChart({ insights }: { insights: FormInsights }) {
  const max = Math.max(...insights.activity.map((point) => point.count), 1)
  const hasData = insights.activity.some((point) => point.count > 0)
  if (!hasData) {
    return <p className="py-6 text-center text-[11px] text-white">No activity yet.</p>
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-28 items-end gap-1">
        {insights.activity.map((point) => (
          <div key={point.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="font-mono text-[8px] font-bold text-white">
              {point.count > 0 ? point.count : ''}
            </span>
            <div className="flex w-full flex-1 items-end">
              <div
                className="w-full rounded-t-md border border-[#6366F1]/40 bg-[#6366F1]/70"
                style={{
                  height: point.count > 0 ? `${Math.max((point.count / max) * 100, 8)}%` : '0%',
                }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-1">
        {insights.activity.map((point, index) => (
          <span
            key={point.date}
            className="min-w-0 flex-1 truncate text-center font-mono text-[8px] text-white"
          >
            {index % 2 === 0 ? point.label : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

function FieldPreview({
  analytics,
}: {
  analytics: FieldAnalytics
}) {
  if (analytics.answered === 0) {
    return <p className="text-[11px] text-white">No answers yet.</p>
  }
  if (analytics.kind === 'numeric' && analytics.numeric) {
    const stats = analytics.numeric
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm font-black text-white">
            Avg {formatNumber(stats.average)}
          </span>
          <span className="font-mono text-[10px] text-white">
            median {formatNumber(stats.median)} · {formatNumber(stats.min)}–{formatNumber(stats.max)}
          </span>
        </div>
        <DistributionBars entries={stats.buckets} maxRows={4} compact showPercent={false} />
      </div>
    )
  }
  if (analytics.kind === 'text' && analytics.text) {
    const text = analytics.text
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm font-black text-white">
            {analytics.uniqueAnswers} {analytics.uniqueAnswers === 1 ? 'unique answer' : 'unique answers'}
          </span>
          <span className="font-mono text-[10px] text-white">
            avg {text.averageLength} chars
          </span>
        </div>
        {text.topTerms.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {text.topTerms.slice(0, 5).map((entry, index) => (
              <span
                key={entry.term}
                className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold text-white"
                style={{
                  borderColor: `color-mix(in srgb, ${colorAt(index)} 40%, transparent)`,
                  backgroundColor: `color-mix(in srgb, ${colorAt(index)} 14%, transparent)`,
                }}
              >
                {entry.term}
                <span className="font-mono text-[9px]">{entry.count}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-white">Short answers only.</p>
        )}
      </div>
    )
  }
  if (analytics.kind === 'date' && analytics.date) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm font-black text-white">
            {analytics.date.latest ? formatDateLabel(analytics.date.latest) : '—'}
          </span>
          <span className="font-mono text-[10px] text-white">
            earliest {analytics.date.earliest ? formatDateLabel(analytics.date.earliest) : '—'}
          </span>
        </div>
        <DistributionBars entries={analytics.distribution} maxRows={3} compact />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {analytics.consensus && (
        <p className="truncate text-[11px] font-bold text-white">
          Top: {analytics.consensus.label} ({formatNumber(analytics.consensus.percent, 1)}%)
        </p>
      )}
      <DistributionBars entries={analytics.distribution} maxRows={3} compact />
    </div>
  )
}

function FieldInsightSidebar({
  api,
  analytics,
  totalResponses,
}: {
  api: SidebarLayerApi
  analytics: FieldAnalytics
  totalResponses: number
}) {
  const { field, kind } = analytics
  const accent = kindAccent(kind)
  return (
    <SidebarFrame
      icon={kindIcon(kind, 15)}
      accent={accent}
      title={fieldLabel(field)}
      subtitle={`${FIELD_KIND_LABELS[kind]} · ${analytics.answered} of ${totalResponses} answered`}
      onClose={() => api.close()}
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-2">
          <StatTile label="Answered" value={String(analytics.answered)} detail={`${Math.round((analytics.answered / Math.max(totalResponses, 1)) * 100)}%`} accent={accent} />
          <StatTile label="Skipped" value={String(analytics.skipped)} accent="#F59E0B" />
          <StatTile label="Unique" value={String(analytics.uniqueAnswers)} accent="#22C55E" />
        </div>

        {analytics.kind === 'numeric' && analytics.numeric && analytics.numeric.count > 0 && (
          <>
            <SidebarCard className="flex flex-col gap-3">
              <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                Distribution
              </span>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5">
                  <p className="font-mono text-[9px] text-white uppercase">Median</p>
                  <p className="mt-0.5 text-base font-black text-white">
                    {formatNumber(analytics.numeric.median)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5">
                  <p className="font-mono text-[9px] text-white uppercase">Min</p>
                  <p className="mt-0.5 text-base font-black text-white">
                    {formatNumber(analytics.numeric.min)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5">
                  <p className="font-mono text-[9px] text-white uppercase">Max</p>
                  <p className="mt-0.5 text-base font-black text-white">
                    {formatNumber(analytics.numeric.max)}
                  </p>
                </div>
              </div>
              <DistributionBars entries={analytics.numeric.buckets} />
            </SidebarCard>
            <SidebarCard className="flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] tracking-wider text-white uppercase">Average</p>
                <p className="text-xl font-black text-white">
                  {formatNumber(analytics.numeric.average)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono text-[10px] tracking-wider text-white uppercase">Total</p>
                <p className="text-sm font-bold text-white">
                  {formatNumber(analytics.numeric.sum)}
                </p>
              </div>
            </SidebarCard>
          </>
        )}

        {(analytics.kind === 'choice' || analytics.kind === 'multi') && (
          <>
            {analytics.distribution.some((entry) => entry.value > 0) && (
              <SidebarCard className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                    Breakdown
                  </span>
                  <span className="font-mono text-[10px] text-white">
                    {analytics.kind === 'multi' ? '% chose each option' : '% of respondents'}
                  </span>
                </div>
                <DonutChart
                  entries={analytics.distribution}
                  centerLabel={`${analytics.answered}`}
                  centerDetail="answers"
                />
              </SidebarCard>
            )}
            <SidebarCard className="flex flex-col gap-3">
              <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                {analytics.kind === 'multi' ? 'Option counts' : 'Votes by option'}
              </span>
              <DistributionBars entries={analytics.distribution} />
            </SidebarCard>
          </>
        )}

        {analytics.kind === 'date' && (
          <>
            <SidebarCard className="flex flex-col gap-2">
              <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                Date range
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5">
                  <p className="font-mono text-[9px] text-white uppercase">Earliest</p>
                  <p className="mt-0.5 text-sm font-black text-white">
                    {analytics.date?.earliest ? formatDateLabel(analytics.date.earliest) : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5">
                  <p className="font-mono text-[9px] text-white uppercase">Latest</p>
                  <p className="mt-0.5 text-sm font-black text-white">
                    {analytics.date?.latest ? formatDateLabel(analytics.date.latest) : '—'}
                  </p>
                </div>
              </div>
            </SidebarCard>
            <SidebarCard className="flex flex-col gap-3">
              <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                Date distribution
              </span>
              <DistributionBars
                entries={analytics.distribution.map((entry) => ({
                  ...entry,
                  label: formatDateLabel(entry.label),
                }))}
              />
            </SidebarCard>
          </>
        )}

        {analytics.kind === 'text' && analytics.text && (
          <>
            <SidebarCard className="flex flex-col gap-2">
              <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                Text character
              </span>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5">
                  <p className="font-mono text-[9px] text-white uppercase">Avg length</p>
                  <p className="mt-0.5 text-base font-black text-white">
                    {analytics.text.averageLength}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5">
                  <p className="font-mono text-[9px] text-white uppercase">Longest</p>
                  <p className="mt-0.5 text-base font-black text-white">
                    {analytics.text.maxLength}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-2.5">
                  <p className="font-mono text-[9px] text-white uppercase">Unique</p>
                  <p className="mt-0.5 text-base font-black text-white">
                    {analytics.uniqueAnswers}
                  </p>
                </div>
              </div>
            </SidebarCard>
            <SidebarCard className="flex flex-col gap-3">
              <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                Top terms
              </span>
              {analytics.text.topTerms.length > 0 ? (
                <DistributionBars
                  showPercent={false}
                  entries={analytics.text.topTerms.slice(0, 8).map((entry) => ({
                    label: entry.term,
                    value: entry.count,
                    percent: 0,
                  }))}
                />
              ) : (
                <p className="text-[11px] text-white">No recurring terms detected.</p>
              )}
            </SidebarCard>
            <SidebarCard className="flex flex-col gap-2.5">
              <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                Popular answers
              </span>
              {analytics.text.topAnswers.map((answer, index) => (
                <div
                  key={`${answer.text}-${index}`}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] px-3 py-2"
                >
                  <p className="min-w-0 flex-1 text-xs leading-5 break-words whitespace-pre-wrap text-white">
                    {answer.text}
                  </p>
                  <span className="shrink-0 rounded-lg border border-[var(--ob-border)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                    {answer.count}×
                  </span>
                </div>
              ))}
            </SidebarCard>
          </>
        )}
      </div>
    </SidebarFrame>
  )
}

function OverviewInsightSidebar({
  api,
  insights,
}: {
  api: SidebarLayerApi
  insights: FormInsights
}) {
  return (
    <SidebarFrame
      icon={<Sparkles size={15} />}
      accent="#6366F1"
      title="Response overview"
      subtitle={`${insights.totalResponses} ${insights.totalResponses === 1 ? 'response' : 'responses'} · ${Math.round(insights.completionRate)}% completion`}
      onClose={() => api.close()}
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <StatTile label="Responses" value={String(insights.totalResponses)} accent="#6366F1" />
          <StatTile
            label="Complete"
            value={String(insights.fullyCompleted)}
            detail={`${insights.partialResponses} partial`}
            accent="#22C55E"
          />
          <StatTile
            label="Avg answered"
            value={`${insights.averageAnswered}/${insights.totalFields}`}
            accent="#38BDF8"
          />
          <StatTile
            label="Latest"
            value={insights.latestResponseAt ? formatRelativeTime(insights.latestResponseAt) : '—'}
            detail={insights.firstResponseAt ? `first ${formatDateLabel(insights.firstResponseAt)}` : undefined}
            accent="#F59E0B"
          />
        </div>

        <SidebarCard className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
              Activity · last 14 days
            </span>
            {insights.peakDay && insights.peakDay.count > 0 && (
              <span className="font-mono text-[9px] font-bold text-white">
                Peak {insights.peakDay.label} · {insights.peakDay.count}
              </span>
            )}
          </div>
          <ActivityChart insights={insights} />
        </SidebarCard>

        <SidebarCard className="flex flex-col gap-3">
          <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
            Completion by question
          </span>
          <div className="flex flex-col gap-2">
            {insights.fields.map((entry) => {
              const pct = insights.totalResponses > 0
                ? Math.round((entry.answered / insights.totalResponses) * 100)
                : 0
              return (
                <div key={entry.field.id} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white">
                      {fieldLabel(entry.field)}
                    </span>
                    <span className="shrink-0 font-mono text-[9px] font-bold text-white">
                      {entry.answered}/{insights.totalResponses}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full border border-[var(--ob-border)] bg-[var(--ob-surface)]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: kindAccent(entry.kind) }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </SidebarCard>
      </div>
    </SidebarFrame>
  )
}

function CrosstabView({ result }: { result: Extract<CrossTabResult, { type: 'crosstab' }> }) {
  if (result.total === 0) {
    return (
      <SidebarCard className="py-8 text-center">
        <p className="text-sm font-bold text-white">Not enough paired answers</p>
        <p className="mt-1 text-xs text-white">
          Responses need answers to both questions to compare them.
        </p>
      </SidebarCard>
    )
  }
  const maxCount = Math.max(
    ...result.categoriesA.flatMap((a) =>
      result.categoriesB.map((b) => result.counts[a]?.[b] ?? 0),
    ),
    1,
  )
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <StatTile
          label="Paired answers"
          value={String(result.total)}
          accent="#6366F1"
        />
        <StatTile
          label={result.strongest ? `${result.strongest.percent}%` : '—'}
          value={result.strongest ? `${result.strongest.a} × ${result.strongest.b}` : 'No pairs'}
          detail={result.strongest ? `${result.strongest.count} responses` : undefined}
          accent="#22C55E"
        />
      </div>
      <SidebarCard className="flex items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] tracking-wider text-white uppercase">Relationship</p>
          <p className="mt-0.5 text-sm font-black text-white">{result.association.label}</p>
        </div>
        <span className="rounded-lg border border-[#6366F1]/40 bg-[#6366F1]/15 px-2 py-1 font-mono text-[10px] font-bold text-white">
          V = {result.association.score.toFixed(2)}
        </span>
      </SidebarCard>
      <SidebarCard className="flex flex-col gap-2 overflow-x-auto">
        <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
          {fieldLabel(result.fieldA)} × {fieldLabel(result.fieldB)}
        </span>
        <table className="w-full min-w-[420px] border-collapse text-left">
          <thead>
            <tr>
              <th className="border-b border-[var(--ob-border)] px-2 py-2 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                {fieldLabel(result.fieldA)}
              </th>
              {result.categoriesB.map((category) => (
                <th
                  key={category}
                  className="max-w-[120px] border-b border-[var(--ob-border)] px-2 py-2 align-bottom font-mono text-[9px] font-bold tracking-wider text-white uppercase"
                >
                  <span className="line-clamp-2 break-words">{category}</span>
                </th>
              ))}
              <th className="border-b border-[var(--ob-border)] px-2 py-2 text-right font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {result.categoriesA.map((row) => (
              <tr key={row}>
                <th className="max-w-[150px] border-b border-[var(--ob-border)] px-2 py-2 align-top text-xs font-bold text-white">
                  <span className="line-clamp-2 break-words">{row}</span>
                </th>
                {result.categoriesB.map((column) => {
                  const count = result.counts[row]?.[column] ?? 0
                  const intensity = count > 0 ? 0.1 + (count / maxCount) * 0.55 : 0
                  return (
                    <td
                      key={column}
                      className="border-b border-[var(--ob-border)] px-2 py-2 text-center font-mono text-[11px] font-bold text-white"
                      style={{
                        backgroundColor: count > 0
                          ? `rgba(99,102,241,${intensity.toFixed(2)})`
                          : undefined,
                      }}
                    >
                      {count > 0 ? count : '·'}
                    </td>
                  )
                })}
                <td className="border-b border-[var(--ob-border)] px-2 py-2 text-right font-mono text-[11px] font-bold text-white">
                  {result.rowTotals[row] ?? 0}
                </td>
              </tr>
            ))}
            <tr>
              <th className="px-2 py-2 text-xs font-bold text-white">Total</th>
              {result.categoriesB.map((column) => (
                <td
                  key={column}
                  className="px-2 py-2 text-center font-mono text-[11px] font-bold text-white"
                >
                  {result.colTotals[column] ?? 0}
                </td>
              ))}
              <td className="px-2 py-2 text-right font-mono text-[11px] font-bold text-white">
                {result.total}
              </td>
            </tr>
          </tbody>
        </table>
      </SidebarCard>
      {result.strongest && (
        <SidebarCard className="text-xs leading-5 text-white">
          <span className="font-bold">Key combination:</span>{' '}
          {result.strongest.a} + {result.strongest.b} appears in {result.strongest.count} of{' '}
          {result.total} paired responses ({result.strongest.percent}%).
        </SidebarCard>
      )}
    </div>
  )
}

function ScatterPlot({ result }: { result: Extract<CrossTabResult, { type: 'numeric-numeric' }> }) {
  if (result.points.length === 0) {
    return <p className="py-6 text-center text-[11px] text-white">No paired numeric answers.</p>
  }
  const minX = Math.min(...result.points.map((point) => point.x))
  const maxX = Math.max(...result.points.map((point) => point.x))
  const minY = Math.min(...result.points.map((point) => point.y))
  const maxY = Math.max(...result.points.map((point) => point.y))
  const spanX = maxX - minX || 1
  const spanY = maxY - minY || 1
  const width = 360
  const height = 190
  const pad = 16
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full overflow-visible"
      role="img"
      aria-label="Scatter plot of paired numeric answers"
    >
      <line
        x1={pad}
        y1={height - pad}
        x2={width - pad}
        y2={height - pad}
        stroke="rgba(255,255,255,0.2)"
      />
      <line x1={pad} y1={pad} x2={pad} y2={height - pad} stroke="rgba(255,255,255,0.2)" />
      {result.points.map((point, index) => {
        const cx = pad + ((point.x - minX) / spanX) * (width - pad * 2)
        const cy = height - pad - ((point.y - minY) / spanY) * (height - pad * 2)
        return (
          <circle
            key={index}
            cx={cx}
            cy={cy}
            r={4}
            fill="#6366F1"
            fillOpacity={0.75}
            stroke="#fff"
            strokeWidth={0.75}
          />
        )
      })}
    </svg>
  )
}

function NumericNumericView({ result }: { result: Extract<CrossTabResult, { type: 'numeric-numeric' }> }) {
  const correlation = result.correlation
  const strength =
    correlation === null
      ? 'Not enough variation'
      : Math.abs(correlation) >= 0.7
        ? 'Strong'
        : Math.abs(correlation) >= 0.4
          ? 'Moderate'
          : Math.abs(correlation) >= 0.2
            ? 'Weak'
            : 'No clear'
  const direction =
    correlation === null ? '' : correlation > 0 ? 'positive' : correlation < 0 ? 'negative' : ''
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <StatTile
          label="Correlation"
          value={correlation === null ? '—' : correlation.toFixed(2)}
          detail={`${strength} ${direction}`.trim()}
          accent="#6366F1"
        />
        <StatTile label="Paired points" value={String(result.points.length)} accent="#22C55E" />
      </div>
      <SidebarCard className="flex flex-col gap-2">
        <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
          {fieldLabel(result.fieldA)} (x) · {fieldLabel(result.fieldB)} (y)
        </span>
        <ScatterPlot result={result} />
        <div className="flex items-center justify-between font-mono text-[9px] text-white">
          <span>avg x {formatNumber(result.averageX)}</span>
          <span>avg y {formatNumber(result.averageY)}</span>
        </div>
      </SidebarCard>
      {correlation !== null && Math.abs(correlation) >= 0.4 && (
        <SidebarCard className="text-xs leading-5 text-white">
          Higher {fieldLabel(result.fieldA)} tends to align with{' '}
          {correlation > 0 ? 'higher' : 'lower'} {fieldLabel(result.fieldB)}.
        </SidebarCard>
      )}
    </div>
  )
}

function ComparisonInsightSidebar({
  api,
  result,
}: {
  api: SidebarLayerApi
  result: CrossTabResult
}) {
  return (
    <SidebarFrame
      icon={<GitCompareArrows size={15} />}
      accent="#6366F1"
      title="Compare fields"
      subtitle={`${fieldLabel(result.fieldA)} × ${fieldLabel(result.fieldB)}`}
      onClose={() => api.close()}
    >
      <div className="flex flex-col gap-3">
        {result.type === 'crosstab' && <CrosstabView result={result} />}

        {result.type === 'numeric-by-category' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2">
              <StatTile
                label="Overall average"
                value={formatNumber(result.overallAverage)}
                detail={fieldLabel(result.numericField)}
                accent="#38BDF8"
              />
              <StatTile
                label="Categories"
                value={String(result.categories.length)}
                detail={fieldLabel(result.categoryField)}
                accent="#22C55E"
              />
            </div>
            <SidebarCard className="flex flex-col gap-3">
              <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                Average {fieldLabel(result.numericField)} by {fieldLabel(result.categoryField)}
              </span>
              {result.categories.length === 0 ? (
                <p className="py-4 text-center text-[11px] text-white">No paired answers.</p>
              ) : (
                <>
                  <DistributionBars
                    entries={result.categories.map((category) => ({
                      label: `${category.category} (${category.count})`,
                      value: Math.round(category.average * 100) / 100,
                      percent: 0,
                    }))}
                    showPercent={false}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {result.categories.map((category) => (
                      <span
                        key={category.category}
                        className="rounded-lg border border-[var(--ob-border)] bg-[var(--ob-surface)] px-2 py-1 font-mono text-[9px] font-bold text-white"
                      >
                        {category.category}: {formatNumber(category.min)}–{formatNumber(category.max)}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </SidebarCard>
          </div>
        )}

        {result.type === 'numeric-numeric' && <NumericNumericView result={result} />}

        {result.type === 'text-summary' && (
          <div className="flex flex-col gap-3">
            {result.groups.length > 0 && (
              <SidebarCard className="flex flex-col gap-3">
                <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                  Text grouped by {fieldLabel(result.categoryField!)}
                </span>
                {result.groups.map((group) => (
                  <div
                    key={group.category}
                    className="flex flex-col gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-surface)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-white">{group.category}</span>
                      <span className="shrink-0 font-mono text-[9px] font-bold text-white">
                        {group.count} · avg {group.averageLength} chars
                      </span>
                    </div>
                    {group.topTerms.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {group.topTerms.map((term, index) => (
                          <span
                            key={term.term}
                            className="inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold text-white"
                            style={{
                              borderColor: `color-mix(in srgb, ${colorAt(index)} 40%, transparent)`,
                              backgroundColor: `color-mix(in srgb, ${colorAt(index)} 14%, transparent)`,
                            }}
                          >
                            {term.term}
                            <span className="font-mono text-[9px]">{term.count}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {group.samples.length > 0 && (
                      <div className="flex flex-col gap-1">
                        {group.samples.map((sample, index) => (
                          <p
                            key={index}
                            className="line-clamp-2 text-[11px] leading-4 text-white"
                          >
                            “{sample}”
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </SidebarCard>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { field: result.fieldA, terms: result.termsA },
                { field: result.fieldB, terms: result.termsB },
              ].map(({ field, terms }) => (
                <SidebarCard key={field.id} className="flex flex-col gap-2">
                  <span className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
                    Top terms · {fieldLabel(field)}
                  </span>
                  {terms.length > 0 ? (
                    <DistributionBars
                      entries={terms.map((term) => ({
                        label: term.term,
                        value: term.count,
                        percent: 0,
                      }))}
                      showPercent={false}
                      compact
                    />
                  ) : (
                    <p className="text-[11px] text-white">No recurring terms.</p>
                  )}
                </SidebarCard>
              ))}
            </div>
          </div>
        )}
      </div>
    </SidebarFrame>
  )
}

function HighlightIcon({ highlight }: { highlight: InsightHighlight }) {
  if (highlight.kind === 'completion') return <CheckCircle2 size={15} />
  if (highlight.kind === 'consensus') return <PieChart size={15} />
  if (highlight.kind === 'numeric') return <BarChart3 size={15} />
  if (highlight.kind === 'text') return <Type size={15} />
  return <TrendingUp size={15} />
}

export function FormQuickInsights({
  fields,
  responses,
}: {
  fields: FormField[]
  responses: FormResponse[]
}) {
  const sidebar = useNativeSidebar()
  const openChoice = useSidebarChoice()
  const insights = useMemo(
    () => buildFormInsights(fields, responses),
    [fields, responses],
  )
  const fieldAnalyticsById = useMemo(() => {
    const map = new Map<string, FieldAnalytics>()
    for (const entry of insights.fields) map.set(entry.field.id, entry)
    return map
  }, [insights])

  const openOverviewDetail = () => {
    sidebar.push({
      key: 'form-insight-overview',
      width: 560,
      presentation: 'bottom',
      mobileHeight: 92,
      render: (api) => <OverviewInsightSidebar api={api} insights={insights} />,
    })
  }

  const openFieldDetail = (fieldId: string) => {
    const analytics = fieldAnalyticsById.get(fieldId)
    if (!analytics) return
    sidebar.push({
      key: `form-insight-field-${fieldId}`,
      width: 560,
      presentation: 'bottom',
      mobileHeight: 92,
      render: (api) => (
        <FieldInsightSidebar
          api={api}
          analytics={analytics}
          totalResponses={insights.totalResponses}
        />
      ),
    })
  }

  const openComparison = (fieldAId: string, fieldBId: string) => {
    const fieldA = fields.find((field) => field.id === fieldAId)
    const fieldB = fields.find((field) => field.id === fieldBId)
    if (!fieldA || !fieldB) return
    const result = buildCrossTab(fieldA, fieldB, responses)
    sidebar.push({
      key: `form-insight-compare-${fieldAId}-${fieldBId}`,
      width: 640,
      presentation: 'bottom',
      mobileHeight: 92,
      render: (api) => <ComparisonInsightSidebar api={api} result={result} />,
    })
  }

  const startCompare = () => {
    if (fields.length < 2) return
    const options = fields.map((field) => {
      const analytics = fieldAnalyticsById.get(field.id)
      return {
        value: field.id,
        label: fieldLabel(field),
        meta: `${FIELD_KIND_LABELS[analytics?.kind ?? 'text']}`,
        description: `${analytics?.answered ?? 0} answered${field.required ? ' · required' : ''}`,
        icon: kindIcon(analytics?.kind ?? 'text', 14),
      }
    })
    openChoice({
      title: 'Choose first field',
      subtitle: 'Pick a question to compare',
      options,
      value: '',
      searchable: true,
      searchPlaceholder: 'Search questions',
      onSelect: (fieldAId) => {
        const fieldA = fields.find((field) => field.id === fieldAId)
        if (!fieldA) return
        const secondOptions = options.filter((option) => option.value !== fieldAId)
        window.setTimeout(() => {
          openChoice({
            title: 'Choose second field',
            subtitle: `Compare “${fieldLabel(fieldA)}” with…`,
            options: secondOptions,
            value: '',
            searchable: true,
            searchPlaceholder: 'Search questions',
            onSelect: (fieldBId) => {
              window.setTimeout(() => openComparison(fieldAId, fieldBId), 0)
            },
          })
        }, 0)
      },
    })
  }

  const handleHighlight = (highlight: InsightHighlight) => {
    if (highlight.fieldId) {
      openFieldDetail(highlight.fieldId)
      return
    }
    openOverviewDetail()
  }

  if (responses.length === 0) {
    return (
      <SidebarCard className="flex flex-col items-center gap-2 py-8 text-center">
        <Sparkles size={20} className="text-white" />
        <p className="text-sm font-bold text-white">Quick insights</p>
        <p className="max-w-[260px] text-xs leading-5 text-white">
          Submit responses and offline insights — distributions, averages, themes and field
          comparisons — will appear here automatically.
        </p>
      </SidebarCard>
    )
  }

  const topChoice = insights.fields
    .filter(
      (entry) =>
        (entry.kind === 'choice' || entry.kind === 'multi') &&
        entry.answered > 0 &&
        entry.consensus,
    )
    .sort((a, b) => (b.consensus?.percent ?? 0) - (a.consensus?.percent ?? 0))[0]

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#6366F1]/30 bg-[#6366F1]/15 text-white"
          >
            <Sparkles size={14} />
          </span>
          <div>
            <p className="text-sm leading-tight font-black text-white [font-family:var(--font-display)]">
              Quick insights
            </p>
            <p className="font-mono text-[9px] font-bold tracking-wider text-white uppercase">
              Offline · instant · private
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={startCompare}
          disabled={fields.length < 2}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-2.5 py-1.5 text-[10px] font-bold text-white transition-colors hover:border-[var(--ob-border-strong)] disabled:opacity-40"
        >
          <ArrowLeftRight size={12} />
          Compare
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <StatTile
          label="Responses"
          value={String(insights.totalResponses)}
          detail={insights.latestResponseAt ? `latest ${formatRelativeTime(insights.latestResponseAt)}` : undefined}
          accent="#6366F1"
          onClick={openOverviewDetail}
        />
        <StatTile
          label="Completion"
          value={`${Math.round(insights.completionRate)}%`}
          detail={`${insights.fullyCompleted} complete`}
          accent="#22C55E"
          onClick={openOverviewDetail}
        />
        <StatTile
          label="Top choice"
          value={topChoice?.consensus ? `${formatNumber(topChoice.consensus.percent, 1)}%` : '—'}
          detail={topChoice?.consensus ? topChoice.consensus.label : 'No choice fields'}
          accent="#A855F7"
          onClick={topChoice ? () => openFieldDetail(topChoice.field.id) : openOverviewDetail}
        />
        <StatTile
          label="Questions"
          value={String(insights.totalFields)}
          detail={`${insights.averageAnswered} avg answered`}
          accent="#F59E0B"
          onClick={openOverviewDetail}
        />
      </div>

      <div className="flex flex-col gap-2">
        {insights.highlights.map((highlight) => {
          const tone = TONE_COLORS[highlight.tone]
          return (
            <button
              key={highlight.id}
              type="button"
              onClick={() => handleHighlight(highlight)}
              className="flex w-full items-start gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3 text-left transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <span
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
                style={{
                  borderColor: `color-mix(in srgb, ${tone} 40%, transparent)`,
                  backgroundColor: `color-mix(in srgb, ${tone} 16%, transparent)`,
                  color: tone,
                }}
              >
                <HighlightIcon highlight={highlight} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs leading-5 font-bold text-white">
                  {highlight.title}
                </span>
                <span className="mt-0.5 block text-[11px] leading-4 text-white">
                  {highlight.body}
                </span>
              </span>
              <ChevronRight size={14} className="mt-1 shrink-0 text-white" />
            </button>
          )
        })}
      </div>

      <div className="flex flex-col gap-2">
        <p className="font-mono text-[10px] font-bold tracking-wider text-white uppercase">
          Question breakdown
        </p>
        {insights.fields.map((analytics, index) => {
          const accent = kindAccent(analytics.kind)
          const pct =
            insights.totalResponses > 0
              ? Math.round((analytics.answered / insights.totalResponses) * 100)
              : 0
          return (
            <button
              key={analytics.field.id}
              type="button"
              onClick={() => openFieldDetail(analytics.field.id)}
              className="flex w-full flex-col gap-2.5 rounded-2xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] p-3 text-left transition-colors hover:border-[var(--ob-border-strong)]"
            >
              <div className="flex items-start gap-2">
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border font-mono text-[9px] font-bold text-white"
                  style={{
                    borderColor: `color-mix(in srgb, ${accent} 40%, transparent)`,
                    backgroundColor: `color-mix(in srgb, ${accent} 16%, transparent)`,
                  }}
                >
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-white">
                    {fieldLabel(analytics.field)}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[9px] font-bold tracking-wider text-white uppercase">
                    {kindIcon(analytics.kind, 10)}
                    {FIELD_KIND_LABELS[analytics.kind]} · {analytics.answered}/{insights.totalResponses} answered ({pct}%)
                  </p>
                </div>
                <ChevronRight size={14} className="mt-0.5 shrink-0 text-white" />
              </div>
              <FieldPreview analytics={analytics} />
            </button>
          )
        })}
      </div>

      {fields.length < 2 && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-[10px] text-white">
          <Circle size={8} />
          Add more than one question to unlock field comparisons.
        </div>
      )}
      {fields.length >= 2 && responses.length === 1 && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--ob-border)] bg-[var(--ob-canvas)] px-3 py-2 text-[10px] text-white">
          <Circle size={8} />
          Comparisons improve as more responses arrive.
        </div>
      )}
      <div className="flex justify-end">
        <SidebarGhostButton onClick={openOverviewDetail}>
          <BarChart3 size={12} /> Full overview
        </SidebarGhostButton>
      </div>
    </div>
  )
}
