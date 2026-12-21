import { useMemo, useState } from 'react'

export const TITLE_LIMITS = {
  idea: 206,
  goal: 206,
  event: 206,
  form: 200,
  flow: 200,
  agent: 120,
  vault: 200,
  totp: 120,
} as const

const AUTO_TITLE_WORDS = 8
const AUTO_TITLE_CHARS = 48

function stripLeadingMarkdown(line: string): string {
  return line
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/, '')
    .trim()
}

export function deriveAutoTitle(source: string, maxLength: number): string {
  const line = source
    .split(/\r?\n/)
    .map((entry) =>
      stripLeadingMarkdown(entry)
        .replace(/[*_`~]+/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .find(Boolean)
  if (!line) return ''
  const words = line.split(' ')
  const charLimit = Math.max(1, Math.min(maxLength, AUTO_TITLE_CHARS))
  const picked: string[] = []
  let length = 0
  for (const word of words) {
    if (picked.length >= AUTO_TITLE_WORDS) break
    if (picked.length > 0 && length + 1 + word.length > charLimit) break
    picked.push(picked.length === 0 && word.length > maxLength ? word.slice(0, maxLength) : word)
    length = picked.length === 1 ? picked[0].length : length + 1 + word.length
    if (word.length > charLimit && picked.length === 1) break
  }
  return picked.join(' ').trim()
}

export function useAutoTitle(source: string, maxLength: number) {
  const derived = useMemo(() => deriveAutoTitle(source, maxLength), [source, maxLength])
  const [manual, setManual] = useState<string | null>(null)
  const visible = manual !== null || source.trim().length > 0
  const title = manual !== null ? manual : derived
  const setTitle = (value: string) => setManual(value.slice(0, maxLength))
  const resetTitle = () => setManual(null)
  return { title, visible, isManual: manual !== null, setTitle, resetTitle }
}
