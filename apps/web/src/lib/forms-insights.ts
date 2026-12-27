import type { FormField, FormResponse } from '../server/forms'

export type InsightFieldKind = 'choice' | 'multi' | 'numeric' | 'date' | 'text'

export type DistributionEntry = {
  label: string
  value: number
  percent: number
}

export type NumericStats = {
  count: number
  average: number
  median: number
  min: number
  max: number
  sum: number
  buckets: DistributionEntry[]
}

export type TextStats = {
  averageLength: number
  maxLength: number
  topTerms: Array<{ term: string; count: number }>
  topAnswers: Array<{ text: string; count: number }>
}

export type DateStats = {
  earliest: string | null
  latest: string | null
}

export type FieldAnalytics = {
  field: FormField
  kind: InsightFieldKind
  answered: number
  skipped: number
  distribution: DistributionEntry[]
  uniqueAnswers: number
  numeric?: NumericStats
  text?: TextStats
  date?: DateStats
  consensus?: DistributionEntry | null
}

export type InsightHighlight = {
  id: string
  kind: 'completion' | 'consensus' | 'numeric' | 'text' | 'trend'
  title: string
  body: string
  tone: 'indigo' | 'emerald' | 'amber' | 'pink' | 'sky' | 'purple'
  fieldId?: string
}

export type ActivityPoint = {
  date: string
  label: string
  count: number
}

export type FormInsights = {
  totalResponses: number
  totalFields: number
  averageAnswered: number
  completionRate: number
  fullyCompleted: number
  partialResponses: number
  firstResponseAt: string | null
  latestResponseAt: string | null
  activity: ActivityPoint[]
  peakDay: ActivityPoint | null
  fields: FieldAnalytics[]
  highlights: InsightHighlight[]
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'have', 'will', 'your', 'they',
  'there', 'their', 'about', 'would', 'could', 'should', 'what', 'when', 'where', 'which',
  'been', 'were', 'was', 'are', 'but', 'not', 'you', 'our', 'out', 'all', 'can', 'has',
  'had', 'his', 'her', 'its', 'into', 'more', 'very', 'just', 'also', 'than', 'then',
  'them', 'some', 'such', 'only', 'over', 'really', 'like', 'because', 'how', 'who',
  'why', 'did', 'does', 'doing', 'done', 'get', 'got', 'make', 'made', 'one', 'two',
  'use', 'used', 'using', 'per', 'via', 'too', 'off', 'any', 'each', 'few', 'most',
  'other', 'own', 'same', 'too', 's', 't', 're', 've', 'll', 'd', 'm',
])

export function fieldKind(field: FormField): InsightFieldKind {
  switch (field.type) {
    case 'radio':
    case 'select':
      return 'choice'
    case 'checkbox':
      return 'multi'
    case 'number':
      return 'numeric'
    case 'date':
      return 'date'
    default:
      return 'text'
  }
}

export const FIELD_KIND_LABELS: Record<InsightFieldKind, string> = {
  choice: 'Single choice',
  multi: 'Multiple choice',
  numeric: 'Number',
  date: 'Date',
  text: 'Text',
}

function answerOf(response: FormResponse, fieldId: string): string {
  const raw = response.answers?.[fieldId]
  return typeof raw === 'string' ? raw.trim() : ''
}

function splitMulti(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle]
  return (sorted[middle - 1] + sorted[middle]) / 2
}

function wordsFrom(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\s-]+/gu, ' ')
    .split(/\s+/)
    .map((word) => word.replace(/^['-]+|['-]+$/g, ''))
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word))
}

function formatDateLabel(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00Z`)
  if (!Number.isFinite(date.getTime())) return dateKey
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date)
}

function toActivity(responses: FormResponse[]): ActivityPoint[] {
  const counts = new Map<string, number>()
  for (const response of responses) {
    const dateKey = String(response.createdAt ?? '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue
    counts.set(dateKey, (counts.get(dateKey) ?? 0) + 1)
  }
  if (counts.size === 0) return []
  const allDates = [...counts.keys()].sort()
  const latest = new Date(`${allDates[allDates.length - 1]}T00:00:00Z`)
  const points: ActivityPoint[] = []
  for (let offset = 13; offset >= 0; offset -= 1) {
    const day = new Date(latest)
    day.setUTCDate(latest.getUTCDate() - offset)
    const key = day.toISOString().slice(0, 10)
    points.push({ date: key, label: formatDateLabel(key), count: counts.get(key) ?? 0 })
  }
  return points
}

function distributionFromCounts(
  counts: Map<string, number>,
  total: number,
  includeOrder: string[] = [],
): DistributionEntry[] {
  const labels = [...includeOrder]
  for (const key of counts.keys()) if (!labels.includes(key)) labels.push(key)
  const entries = labels.map((label) => {
    const value = counts.get(label) ?? 0
    return {
      label,
      value,
      percent: total > 0 ? Math.round((value / total) * 1000) / 10 : 0,
    }
  })
  return entries.sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value
    const left = includeOrder.indexOf(a.label)
    const right = includeOrder.indexOf(b.label)
    if (left >= 0 && right >= 0) return left - right
    return a.label.localeCompare(b.label)
  })
}

function buildFieldAnalytics(
  field: FormField,
  responses: FormResponse[],
): FieldAnalytics {
  const kind = fieldKind(field)
  const totalResponses = responses.length
  const values = responses
    .map((response) => answerOf(response, field.id))
    .filter((value) => value.length > 0)
  const answered = values.length
  const skipped = Math.max(totalResponses - answered, 0)

  if (kind === 'numeric') {
    const numbers = values
      .map((value) => Number(value.replace(/,/g, '')))
      .filter((value) => Number.isFinite(value))
    const uniqueAnswers = new Set(numbers.map((value) => String(value))).size
    if (numbers.length === 0) {
      return {
        field,
        kind,
        answered: 0,
        skipped: totalResponses,
        distribution: [],
        uniqueAnswers: 0,
        numeric: {
          count: 0,
          average: 0,
          median: 0,
          min: 0,
          max: 0,
          sum: 0,
          buckets: [],
        },
      }
    }
    const min = Math.min(...numbers)
    const max = Math.max(...numbers)
    const sum = numbers.reduce((total, value) => total + value, 0)
    const average = sum / numbers.length
    const counts = new Map<string, number>()
    const distinct = [...new Set(numbers)].sort((a, b) => a - b)
    if (distinct.length <= 6 || min === max) {
      for (const number of numbers) {
        const key = String(Math.round(number * 100) / 100)
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    } else {
      const bucketCount = 5
      const width = (max - min) / bucketCount
      for (const number of numbers) {
        const index = Math.min(bucketCount - 1, Math.floor((number - min) / width))
        const start = min + index * width
        const end = index === bucketCount - 1 ? max : min + (index + 1) * width
        const key = `${Math.round(start * 100) / 100} – ${Math.round(end * 100) / 100}`
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    }
    const buckets = [...counts.entries()]
      .map(([label, value]) => ({
        label,
        value,
        percent: Math.round((value / numbers.length) * 1000) / 10,
      }))
      .sort((a, b) => Number(a.label.split(' – ')[0]) - Number(b.label.split(' – ')[0]))
    const topBucket = [...buckets].sort((a, b) => b.value - a.value)[0] ?? null
    return {
      field,
      kind,
      answered,
      skipped,
      distribution: buckets,
      uniqueAnswers,
      numeric: {
        count: numbers.length,
        average,
        median: median(numbers),
        min,
        max,
        sum,
        buckets,
      },
      consensus: topBucket,
    }
  }

  if (kind === 'text') {
    const uniqueCounts = new Map<string, number>()
    const termCounts = new Map<string, number>()
    let maxLength = 0
    let totalLength = 0
    for (const value of values) {
      uniqueCounts.set(value, (uniqueCounts.get(value) ?? 0) + 1)
      totalLength += value.length
      if (value.length > maxLength) maxLength = value.length
      for (const word of wordsFrom(value)) {
        termCounts.set(word, (termCounts.get(word) ?? 0) + 1)
      }
    }
    const topTerms = [...termCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([term, count]) => ({ term, count }))
    const topAnswers = [...uniqueCounts.entries()]
      .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
      .slice(0, 5)
      .map(([text, count]) => ({ text, count }))
    const maxTermCount = topTerms[0]?.count ?? 0
    const distribution: DistributionEntry[] = topTerms.slice(0, 6).map((entry) => ({
      label: entry.term,
      value: entry.count,
      percent: maxTermCount > 0 ? Math.round((entry.count / maxTermCount) * 100) : 0,
    }))
    return {
      field,
      kind,
      answered,
      skipped,
      distribution,
      uniqueAnswers: uniqueCounts.size,
      text: {
        averageLength: values.length > 0 ? Math.round(totalLength / values.length) : 0,
        maxLength,
        topTerms,
        topAnswers,
      },
      consensus: topTerms[0]
        ? {
            label: topTerms[0].term,
            value: topTerms[0].count,
            percent:
              answered > 0 ? Math.round((topTerms[0].count / answered) * 1000) / 10 : 0,
          }
        : null,
    }
  }

  if (kind === 'date') {
    const counts = new Map<string, number>()
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
    const sortedDates = [...counts.keys()].sort()
    const distribution = [...counts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([label, value]) => ({
        label,
        value,
        percent: answered > 0 ? Math.round((value / answered) * 1000) / 10 : 0,
      }))
    const top = [...distribution].sort((a, b) => b.value - a.value)[0] ?? null
    return {
      field,
      kind,
      answered,
      skipped,
      distribution,
      uniqueAnswers: counts.size,
      date: {
        earliest: sortedDates[0] ?? null,
        latest: sortedDates[sortedDates.length - 1] ?? null,
      },
      consensus: top,
    }
  }

  if (kind === 'multi') {
    const counts = new Map<string, number>()
    let selectionsTotal = 0
    for (const value of values) {
      const selections = splitMulti(value)
      selectionsTotal += selections.length
      for (const option of new Set(selections)) {
        counts.set(option, (counts.get(option) ?? 0) + 1)
      }
    }
    const distribution = distributionFromCounts(counts, answered, field.options)
    const top = distribution.find((entry) => entry.value > 0) ?? null
    return {
      field,
      kind,
      answered,
      skipped,
      distribution,
      uniqueAnswers: new Set(values).size,
      consensus: top,
    }
  }

  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  const distribution = distributionFromCounts(counts, answered, field.options)
  const top = distribution.find((entry) => entry.value > 0) ?? null
  return {
    field,
    kind,
    answered,
    skipped,
    distribution,
    uniqueAnswers: counts.size,
    consensus: top,
  }
}

export function buildFormInsights(
  fields: FormField[],
  responses: FormResponse[],
): FormInsights {
  const totalResponses = responses.length
  const totalFields = fields.length
  const fieldAnalytics = fields.map((field) => buildFieldAnalytics(field, responses))
  const answeredCounts = responses.map(
    (response) =>
      fields.filter((field) => answerOf(response, field.id).length > 0).length,
  )
  const averageAnswered =
    totalResponses > 0
      ? answeredCounts.reduce((total, count) => total + count, 0) / totalResponses
      : 0
  const completionRate =
    totalFields > 0 && totalResponses > 0
      ? Math.round((averageAnswered / totalFields) * 1000) / 10
      : 0
  const fullyCompleted = answeredCounts.filter((count) => totalFields > 0 && count >= totalFields).length
  const partialResponses = totalResponses - fullyCompleted
  const timestamps = responses
    .map((response) => response.createdAt)
    .filter(Boolean)
    .sort()
  const firstResponseAt = timestamps[0] ?? null
  const latestResponseAt = timestamps[timestamps.length - 1] ?? null
  const activity = toActivity(responses)
  const peakDay = [...activity].sort((a, b) => b.count - a.count)[0] ?? null

  const highlights: InsightHighlight[] = []
  if (totalResponses > 0) {
    highlights.push({
      id: 'completion',
      kind: 'completion',
      title: `${Math.round(completionRate)}% average completion`,
      body:
        fullyCompleted > 0
          ? `${fullyCompleted} of ${totalResponses} responses answered every question.`
          : `${totalResponses} ${totalResponses === 1 ? 'response has' : 'responses have'} been collected so far.`,
      tone: completionRate >= 80 ? 'emerald' : completionRate >= 50 ? 'amber' : 'pink',
    })
  }

  const choiceWithData = fieldAnalytics
    .filter((entry) => (entry.kind === 'choice' || entry.kind === 'multi') && entry.answered > 0 && entry.consensus)
    .sort((a, b) => (b.consensus?.percent ?? 0) - (a.consensus?.percent ?? 0))
  if (choiceWithData.length > 0) {
    const top = choiceWithData[0]
    const lead = top.consensus!
    highlights.push({
      id: `consensus-${top.field.id}`,
      kind: 'consensus',
      title: `“${lead.label}” leads ${top.field.label}`,
      body: `${lead.percent}% chose it (${lead.value} of ${top.answered} answered).`,
      tone: 'indigo',
      fieldId: top.field.id,
    })
  }

  const numericWithData = fieldAnalytics.find(
    (entry) => entry.kind === 'numeric' && entry.numeric && entry.numeric.count > 0,
  )
  if (numericWithData?.numeric) {
    const stats = numericWithData.numeric
    highlights.push({
      id: `numeric-${numericWithData.field.id}`,
      kind: 'numeric',
      title: `Average ${numericWithData.field.label}: ${Math.round(stats.average * 100) / 100}`,
      body: `Responses range from ${Math.round(stats.min * 100) / 100} to ${Math.round(stats.max * 100) / 100} across ${stats.count} ${stats.count === 1 ? 'answer' : 'answers'}.`,
      tone: 'sky',
      fieldId: numericWithData.field.id,
    })
  }

  const textWithTerms = fieldAnalytics
    .filter((entry) => entry.kind === 'text' && entry.text && entry.text.topTerms.length > 0)
    .sort((a, b) => (b.text!.topTerms[0]?.count ?? 0) - (a.text!.topTerms[0]?.count ?? 0))[0]
  if (textWithTerms?.text && textWithTerms.text.topTerms[0]?.count > 1) {
    const term = textWithTerms.text.topTerms[0]
    highlights.push({
      id: `text-${textWithTerms.field.id}`,
      kind: 'text',
      title: `“${term.term}” is the top theme in ${textWithTerms.field.label}`,
      body: `Mentioned ${term.count} times across ${textWithTerms.answered} ${textWithTerms.answered === 1 ? 'answer' : 'answers'}.`,
      tone: 'purple',
      fieldId: textWithTerms.field.id,
    })
  }

  if (peakDay && peakDay.count > 0 && totalResponses > 1) {
    highlights.push({
      id: 'peak-day',
      kind: 'trend',
      title: `Peak activity on ${peakDay.label}`,
      body: `${peakDay.count} ${peakDay.count === 1 ? 'response' : 'responses'} arrived on your busiest day.`,
      tone: 'amber',
    })
  }

  return {
    totalResponses,
    totalFields,
    averageAnswered: Math.round(averageAnswered * 10) / 10,
    completionRate,
    fullyCompleted,
    partialResponses,
    firstResponseAt,
    latestResponseAt,
    activity,
    peakDay,
    fields: fieldAnalytics,
    highlights: highlights.slice(0, 6),
  }
}

export type CrossTabResult =
  | {
      type: 'crosstab'
      fieldA: FormField
      fieldB: FormField
      categoriesA: string[]
      categoriesB: string[]
      counts: Record<string, Record<string, number>>
      rowTotals: Record<string, number>
      colTotals: Record<string, number>
      total: number
      strongest: { a: string; b: string; count: number; percent: number } | null
      association: { score: number; label: string }
    }
  | {
      type: 'numeric-by-category'
      fieldA: FormField
      fieldB: FormField
      categoryField: FormField
      numericField: FormField
      categories: Array<{
        category: string
        count: number
        average: number
        min: number
        max: number
      }>
      overallAverage: number
    }
  | {
      type: 'numeric-numeric'
      fieldA: FormField
      fieldB: FormField
      points: Array<{ x: number; y: number }>
      correlation: number | null
      averageX: number
      averageY: number
    }
  | {
      type: 'text-summary'
      fieldA: FormField
      fieldB: FormField
      categoryField: FormField | null
      numericField: FormField | null
      groups: Array<{
        category: string
        count: number
        averageLength: number
        topTerms: Array<{ term: string; count: number }>
        samples: string[]
      }>
      termsA: Array<{ term: string; count: number }>
      termsB: Array<{ term: string; count: number }>
    }

function isCategoricalField(field: FormField): boolean {
  const kind = fieldKind(field)
  return kind === 'choice' || kind === 'multi' || kind === 'date'
}

function categoricalValue(field: FormField, response: FormResponse): string {
  const value = answerOf(response, field.id)
  if (!value) return ''
  if (fieldKind(field) === 'multi') {
    return splitMulti(value).sort((a, b) => a.localeCompare(b)).join(' + ')
  }
  return value
}

function topTermsFromValues(values: string[], limit = 6): Array<{ term: string; count: number }> {
  const counts = new Map<string, number>()
  for (const value of values) {
    for (const word of wordsFrom(value)) {
      counts.set(word, (counts.get(word) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term, count]) => ({ term, count }))
}

function narrowCategories(
  values: string[],
  maxCategories = 8,
): { categories: string[]; map: Map<string, string> } {
  const counts = new Map<string, number>()
  for (const value of values) {
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const categories = sorted.slice(0, maxCategories).map(([value]) => value)
  const map = new Map<string, string>()
  for (const [value] of sorted) {
    map.set(value, categories.includes(value) ? value : 'Other')
  }
  if (sorted.length > maxCategories && !categories.includes('Other')) categories.push('Other')
  return { categories, map }
}

function associationLabel(score: number): string {
  if (score >= 0.5) return 'Strong relationship'
  if (score >= 0.3) return 'Moderate relationship'
  if (score >= 0.15) return 'Slight relationship'
  return 'No clear relationship'
}

export function buildCrossTab(
  fieldA: FormField,
  fieldB: FormField,
  responses: FormResponse[],
): CrossTabResult {
  const kindA = fieldKind(fieldA)
  const kindB = fieldKind(fieldB)

  if (kindA === 'numeric' && kindB === 'numeric') {
    const points: Array<{ x: number; y: number }> = []
    for (const response of responses) {
      const rawX = answerOf(response, fieldA.id).replace(/,/g, '')
      const rawY = answerOf(response, fieldB.id).replace(/,/g, '')
      if (!rawX || !rawY) continue
      const x = Number(rawX)
      const y = Number(rawY)
      if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y })
    }
    const averageX = points.length > 0 ? points.reduce((sum, point) => sum + point.x, 0) / points.length : 0
    const averageY = points.length > 0 ? points.reduce((sum, point) => sum + point.y, 0) / points.length : 0
    let correlation: number | null = null
    if (points.length > 1) {
      let covariance = 0
      let varianceX = 0
      let varianceY = 0
      for (const point of points) {
        const dx = point.x - averageX
        const dy = point.y - averageY
        covariance += dx * dy
        varianceX += dx * dx
        varianceY += dy * dy
      }
      if (varianceX > 0 && varianceY > 0) {
        correlation = covariance / Math.sqrt(varianceX * varianceY)
      }
    }
    return {
      type: 'numeric-numeric',
      fieldA,
      fieldB,
      points,
      correlation,
      averageX,
      averageY,
    }
  }

  if ((kindA === 'numeric') !== (kindB === 'numeric')) {
    const numericField = kindA === 'numeric' ? fieldA : fieldB
    const otherField = kindA === 'numeric' ? fieldB : fieldA
    if (isCategoricalField(otherField)) {
      const groups = new Map<string, number[]>()
      for (const response of responses) {
        const category = categoricalValue(otherField, response)
        const rawNumber = answerOf(response, numericField.id).replace(/,/g, '')
        if (!category || !rawNumber) continue
        const value = Number(rawNumber)
        if (!Number.isFinite(value)) continue
        const list = groups.get(category) ?? []
        list.push(value)
        groups.set(category, list)
      }
      const categories = [...groups.entries()]
        .map(([category, values]) => ({
          category,
          count: values.length,
          average: values.reduce((sum, value) => sum + value, 0) / values.length,
          min: Math.min(...values),
          max: Math.max(...values),
        }))
        .sort((a, b) => b.average - a.average)
      const allValues = [...groups.values()].flat()
      return {
        type: 'numeric-by-category',
        fieldA,
        fieldB,
        categoryField: otherField,
        numericField,
        categories,
        overallAverage:
          allValues.length > 0
            ? allValues.reduce((sum, value) => sum + value, 0) / allValues.length
            : 0,
      }
    }
  }

  const textField = kindA === 'text' ? fieldA : kindB === 'text' ? fieldB : null
  const otherField = textField === fieldA ? fieldB : fieldA
  if (textField) {
    const valuesA = responses.map((response) => answerOf(response, fieldA.id)).filter(Boolean)
    const valuesB = responses.map((response) => answerOf(response, fieldB.id)).filter(Boolean)
    if (isCategoricalField(otherField)) {
      const groups = new Map<string, string[]>()
      for (const response of responses) {
        const category = categoricalValue(otherField, response)
        const text = answerOf(response, textField.id)
        if (!category || !text) continue
        const list = groups.get(category) ?? []
        list.push(text)
        groups.set(category, list)
      }
      const grouped = [...groups.entries()]
        .sort((a, b) => b[1].length - a[1].length)
        .slice(0, 8)
        .map(([category, texts]) => ({
          category,
          count: texts.length,
          averageLength: Math.round(texts.reduce((sum, text) => sum + text.length, 0) / texts.length),
          topTerms: topTermsFromValues(texts, 4),
          samples: texts.slice(0, 2),
        }))
      return {
        type: 'text-summary',
        fieldA,
        fieldB,
        categoryField: otherField,
        numericField: null,
        groups: grouped,
        termsA: topTermsFromValues(valuesA, 8),
        termsB: topTermsFromValues(valuesB, 8),
      }
    }
    return {
      type: 'text-summary',
      fieldA,
      fieldB,
      categoryField: null,
      numericField: null,
      groups: [],
      termsA: topTermsFromValues(valuesA, 8),
      termsB: topTermsFromValues(valuesB, 8),
    }
  }

  const rows: Array<{ a: string; b: string }> = []
  const rawA: string[] = []
  const rawB: string[] = []
  for (const response of responses) {
    const a = categoricalValue(fieldA, response)
    const b = categoricalValue(fieldB, response)
    if (!a || !b) continue
    rows.push({ a, b })
    rawA.push(a)
    rawB.push(b)
  }
  const narrowedA = narrowCategories(rawA)
  const narrowedB = narrowCategories(rawB)
  const counts: Record<string, Record<string, number>> = {}
  const rowTotals: Record<string, number> = {}
  const colTotals: Record<string, number> = {}
  for (const category of narrowedA.categories) {
    counts[category] = {}
    rowTotals[category] = 0
    for (const other of narrowedB.categories) counts[category][other] = 0
  }
  for (const category of narrowedB.categories) colTotals[category] = 0
  for (const row of rows) {
    const a = narrowedA.map.get(row.a) ?? 'Other'
    const b = narrowedB.map.get(row.b) ?? 'Other'
    if (!counts[a]) {
      counts[a] = {}
      rowTotals[a] = 0
    }
    if (counts[a][b] === undefined) counts[a][b] = 0
    counts[a][b] += 1
    rowTotals[a] += 1
    colTotals[b] = (colTotals[b] ?? 0) + 1
  }
  const total = rows.length
  let best: { a: string; b: string; count: number; percent: number } | null = null
  let chiSquare = 0
  for (const a of narrowedA.categories) {
    for (const b of narrowedB.categories) {
      const observed = counts[a]?.[b] ?? 0
      if (observed > 0) {
        const candidate = {
          a,
          b,
          count: observed,
          percent: total > 0 ? Math.round((observed / total) * 1000) / 10 : 0,
        }
        if (!best || candidate.count > best.count) best = candidate
      }
      const expected = total > 0 ? ((rowTotals[a] ?? 0) * (colTotals[b] ?? 0)) / total : 0
      if (expected > 0) {
        const diff = observed - expected
        chiSquare += (diff * diff) / expected
      }
    }
  }
  const minDimension = Math.min(
    Math.max(narrowedA.categories.length - 1, 0),
    Math.max(narrowedB.categories.length - 1, 0),
  )
  const score =
    total > 0 && minDimension > 0
      ? Math.min(1, Math.sqrt(chiSquare / (total * minDimension)))
      : 0
  return {
    type: 'crosstab',
    fieldA,
    fieldB,
    categoriesA: narrowedA.categories,
    categoriesB: narrowedB.categories,
    counts,
    rowTotals,
    colTotals,
    total,
    strongest: best,
    association: { score: Math.round(score * 100) / 100, label: associationLabel(score) },
  }
}
