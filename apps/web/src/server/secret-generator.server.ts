import { randomInt } from 'node:crypto'

export type SecretGenerateSpec = {
  length?: number | string
  charset?: string
  alphabet?: string
  uppercase?: boolean | string
  lowercase?: boolean | string
  digits?: boolean | string
  symbols?: boolean | string
  excludeAmbiguous?: boolean | string
  prefix?: string
  suffix?: string
}

const DEFAULT_SECRET_LENGTH = 24
const MAX_SECRET_LENGTH = 512
const MAX_AFFIX_LENGTH = 128

const LOWERCASE = 'abcdefghijklmnopqrstuvwxyz'
const UPPERCASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const DIGITS = '0123456789'
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.<>?'
const BASE64URL = `${UPPERCASE}${LOWERCASE}${DIGITS}-_`
const HEX_LOWER = '0123456789abcdef'
const HEX_UPPER = '0123456789ABCDEF'
const AMBIGUOUS = new Set(['0', 'O', 'o', '1', 'l', 'I', '|'])

function boolOption(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (['true', '1', 'yes', 'on'].includes(normalized)) return true
    if (['false', '0', 'no', 'off'].includes(normalized)) return false
  }
  return fallback
}

function textOption(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function filterAlphabet(chars: string, excludeAmbiguous: boolean): string {
  const seen = new Set<string>()
  let output = ''
  for (const char of chars) {
    if (excludeAmbiguous && AMBIGUOUS.has(char)) continue
    if (seen.has(char)) continue
    seen.add(char)
    output += char
  }
  return output
}

function pick(chars: string): string {
  return chars[randomInt(chars.length)] ?? ''
}

function shuffle(chars: string[]): void {
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1)
    const current = chars[index]
    chars[index] = chars[swapIndex]
    chars[swapIndex] = current
  }
}

export function generateSecret(spec?: SecretGenerateSpec | boolean | null): string {
  if (spec !== undefined && spec !== null && spec !== false && spec !== true && typeof spec !== 'object') {
    throw new Error('Secret generation options must be an object')
  }
  const options: SecretGenerateSpec =
    spec && typeof spec === 'object' ? spec : {}
  const rawLength = options.length
  const length =
    rawLength === undefined || rawLength === ''
      ? DEFAULT_SECRET_LENGTH
      : Number(rawLength)
  if (!Number.isInteger(length)) {
    throw new Error('Secret length must be an integer')
  }
  if (length < 1 || length > MAX_SECRET_LENGTH) {
    throw new Error(`Secret length must be between 1 and ${MAX_SECRET_LENGTH}`)
  }
  const prefix = textOption(options.prefix)
  const suffix = textOption(options.suffix)
  if (prefix.length > MAX_AFFIX_LENGTH || suffix.length > MAX_AFFIX_LENGTH) {
    throw new Error(`Secret prefix and suffix must be ${MAX_AFFIX_LENGTH} characters or fewer`)
  }
  if (prefix.length + suffix.length >= length) {
    throw new Error('Secret length must be greater than the combined prefix and suffix length')
  }
  const coreLength = length - prefix.length - suffix.length
  const excludeAmbiguous = boolOption(options.excludeAmbiguous, false)
  const alphabetOption = textOption(options.alphabet)
  const charsetOption = textOption(options.charset).trim().toLowerCase()

  if (alphabetOption.length > 0) {
    const alphabet = filterAlphabet(alphabetOption, excludeAmbiguous)
    if (alphabet.length === 0) {
      throw new Error('Custom alphabet must contain at least one character')
    }
    const chars: string[] = []
    for (let index = 0; index < coreLength; index += 1) chars.push(pick(alphabet))
    return `${prefix}${chars.join('')}${suffix}`
  }

  const directAlphabet =
    charsetOption === 'hex' || charsetOption === 'hex_lower' || charsetOption === 'hex-lower'
      ? HEX_LOWER
      : charsetOption === 'hex_upper' || charsetOption === 'hex-upper'
        ? HEX_UPPER
        : charsetOption === 'base64url' ||
            charsetOption === 'base64-url' ||
            charsetOption === 'urlsafe' ||
            charsetOption === 'url-safe'
          ? BASE64URL
          : charsetOption === 'custom'
            ? ''
            : null

  if (charsetOption === 'custom') {
    throw new Error('alphabet is required when charset is custom')
  }
  if (directAlphabet !== null) {
    const alphabet = filterAlphabet(directAlphabet, excludeAmbiguous)
    if (alphabet.length === 0) {
      throw new Error('Selected charset has no usable characters')
    }
    const chars: string[] = []
    for (let index = 0; index < coreLength; index += 1) chars.push(pick(alphabet))
    return `${prefix}${chars.join('')}${suffix}`
  }

  let lower = true
  let upper = true
  let digits = true
  let symbols = true
  switch (charsetOption) {
    case '':
    case 'full':
    case 'ascii':
    case 'all':
    case 'password':
    case 'secret':
      break
    case 'alphanumeric':
    case 'alnum':
      symbols = false
      break
    case 'letters':
    case 'alpha':
      digits = false
      symbols = false
      break
    case 'lowercase':
    case 'lower':
      upper = false
      digits = false
      symbols = false
      break
    case 'uppercase':
    case 'upper':
      lower = false
      digits = false
      symbols = false
      break
    case 'digits':
    case 'numeric':
    case 'numbers':
      lower = false
      upper = false
      symbols = false
      break
    default:
      throw new Error(
        'Unknown charset preset. Use full, alphanumeric, letters, lowercase, uppercase, digits, hex, base64url, or custom',
      )
  }
  if (options.lowercase !== undefined) lower = boolOption(options.lowercase, lower)
  if (options.uppercase !== undefined) upper = boolOption(options.uppercase, upper)
  if (options.digits !== undefined) digits = boolOption(options.digits, digits)
  if (options.symbols !== undefined) symbols = boolOption(options.symbols, symbols)

  const classes: string[] = []
  if (lower) classes.push(filterAlphabet(LOWERCASE, excludeAmbiguous))
  if (upper) classes.push(filterAlphabet(UPPERCASE, excludeAmbiguous))
  if (digits) classes.push(filterAlphabet(DIGITS, excludeAmbiguous))
  if (symbols) classes.push(filterAlphabet(SYMBOLS, excludeAmbiguous))
  const activeClasses = classes.filter(Boolean)
  if (activeClasses.length === 0) {
    throw new Error('Select at least one character class')
  }
  if (coreLength < activeClasses.length) {
    throw new Error(
      `Secret length must be at least ${activeClasses.length + prefix.length + suffix.length} to include every selected character class`,
    )
  }
  const alphabet = activeClasses.join('')
  const chars: string[] = activeClasses.map((charset) => pick(charset))
  while (chars.length < coreLength) chars.push(pick(alphabet))
  shuffle(chars)
  return `${prefix}${chars.join('')}${suffix}`
}
