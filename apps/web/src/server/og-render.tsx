import type { CSSProperties, ReactElement, ReactNode } from 'react'
import { ImageResponse } from 'workers-og'
import {
  CLASH_DISPLAY_600_B64,
  SATOSHI_500_B64,
  SATOSHI_700_B64,
} from './og-fonts'
import type { OgCardModel } from './og-data'

const WIDTH = 1200
const HEIGHT = 630
const WHITE = '#FFFFFF'

function decodeFont(base64: string): ArrayBuffer {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes.buffer
}

let cachedFonts: Array<{
  name: string
  data: ArrayBuffer
  weight: 500 | 600 | 700
  style: 'normal'
}> | null = null

function getFonts() {
  if (!cachedFonts) {
    cachedFonts = [
      { name: 'Clash Display', data: decodeFont(CLASH_DISPLAY_600_B64), weight: 600, style: 'normal' as const },
      { name: 'Satoshi', data: decodeFont(SATOSHI_500_B64), weight: 500, style: 'normal' as const },
      { name: 'Satoshi', data: decodeFont(SATOSHI_700_B64), weight: 700, style: 'normal' as const },
    ]
  }
  return cachedFonts
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const value = clean.length === 3
    ? clean.split('').map((char) => char + char).join('')
    : clean.padEnd(6, '0').slice(0, 6)
  const parsed = Number.parseInt(value, 16)
  if (!Number.isFinite(parsed)) return [168, 85, 247]
  return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255]
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${alpha})`
}

function fit(value: string, max: number): string {
  const trimmed = value.trim()
  if (trimmed.length <= max) return trimmed
  return `${trimmed.slice(0, max - 1).trimEnd()}…`
}

function uppercase(value: string): string {
  return value.toUpperCase()
}

function Grid() {
  const verticals = Array.from({ length: 15 }, (_, index) => 60 + index * 78)
  const horizontals = Array.from({ length: 8 }, (_, index) => 40 + index * 78)
  return (
    <div style={{ position: 'absolute', top: 0, left: 0, width: WIDTH, height: HEIGHT, display: 'flex' }}>
      {verticals.map((left) => (
        <div
          key={`v${left}`}
          style={{
            position: 'absolute',
            top: 0,
            left,
            width: 1,
            height: HEIGHT,
            backgroundColor: 'rgba(255,255,255,0.04)',
          }}
        />
      ))}
      {horizontals.map((top) => (
        <div
          key={`h${top}`}
          style={{
            position: 'absolute',
            top,
            left: 0,
            width: WIDTH,
            height: 1,
            backgroundColor: 'rgba(255,255,255,0.04)',
          }}
        />
      ))}
    </div>
  )
}

function BrandMark({ accentA, accentB }: { accentA: string; accentB: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: accentA,
          backgroundImage: `linear-gradient(135deg, ${accentA}, ${accentB})`,
          border: '1px solid rgba(255,255,255,0.24)',
          boxShadow: `0 10px 26px ${rgba(accentA, 0.42)}, inset 0 1px 0 rgba(255,255,255,0.35)`,
          color: WHITE,
          fontFamily: 'Clash Display',
          fontWeight: 600,
          fontSize: 23,
        }}
      >
        K
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 9 }}>
        <div
          style={{
            color: WHITE,
            fontFamily: 'Clash Display',
            fontWeight: 600,
            fontSize: 26,
            letterSpacing: -0.6,
          }}
        >
          Kylrix
        </div>
        <div style={{ color: WHITE, fontSize: 13, letterSpacing: 0.2 }}>
          kylrix.tech
        </div>
      </div>
    </div>
  )
}

function Pill({
  children,
  accentA,
  accentB,
}: {
  children: ReactNode
  accentA: string
  accentB: string
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 14px',
        borderRadius: 999,
        border: `1px solid ${rgba(accentB, 0.48)}`,
        backgroundColor: rgba(accentA, 0.12),
        backgroundImage: `linear-gradient(135deg, ${rgba(accentA, 0.26)}, rgba(255,255,255,0.04) 55%, ${rgba(accentB, 0.18)})`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.16), 0 12px 30px -14px ${rgba(accentA, 0.8)}`,
      }}
    >
      <div
        style={{
          width: 7,
          height: 7,
          borderRadius: 999,
          backgroundColor: accentB,
          boxShadow: `0 0 12px ${rgba(accentB, 0.95)}`,
        }}
      />
      <div
        style={{
          color: WHITE,
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: 1.5,
          fontFamily: 'Satoshi',
        }}
      >
        {children}
      </div>
    </div>
  )
}

function Chip({
  children,
  highlight,
  accentA,
  accentB,
}: {
  children: ReactNode
  highlight?: boolean
  accentA: string
  accentB: string
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        padding: '8px 14px',
        borderRadius: 999,
        border: highlight ? `1px solid ${rgba(accentB, 0.52)}` : '1px solid rgba(255,255,255,0.15)',
        backgroundColor: highlight ? rgba(accentA, 0.14) : 'rgba(0,0,0,0.55)',
        backgroundImage: highlight
          ? `linear-gradient(135deg, ${rgba(accentA, 0.28)}, ${rgba(accentB, 0.12)})`
          : 'linear-gradient(180deg, rgba(255,255,255,0.055), rgba(255,255,255,0.01))',
        boxShadow: highlight
          ? `inset 0 1px 0 rgba(255,255,255,0.18), 0 10px 24px -16px ${rgba(accentA, 0.85)}`
          : 'inset 0 1px 0 rgba(255,255,255,0.08)',
        color: WHITE,
        fontSize: 13,
        fontWeight: 500,
        fontFamily: 'Satoshi',
      }}
    >
      {children}
    </div>
  )
}

function PanelShell({
  label,
  badge,
  accentA,
  accentB,
  children,
}: {
  label: string
  badge: string
  accentA: string
  accentB: string
  children: ReactNode
}) {
  return (
    <div
      style={{
        width: 438,
        height: 484,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 26,
        border: '1px solid rgba(255,255,255,0.16)',
        backgroundColor: '#000000',
        backgroundImage: `linear-gradient(155deg, ${rgba(accentA, 0.16)} 0%, #050505 34%, #000000 100%)`,
        boxShadow: `0 34px 86px -34px ${rgba(accentA, 0.82)}, 0 0 0 1px ${rgba(accentB, 0.12)}, inset 0 1px 0 rgba(255,255,255,0.16)`,
        padding: 18,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '2px 4px 14px 4px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: 999,
              backgroundColor: accentB,
              boxShadow: `0 0 12px ${rgba(accentB, 0.95)}`,
            }}
          />
          <div
            style={{
              color: WHITE,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: 1.4,
              fontFamily: 'Satoshi',
            }}
          >
            {label}
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '5px 10px',
            borderRadius: 999,
            border: `1px solid ${rgba(accentA, 0.45)}`,
            backgroundColor: rgba(accentA, 0.12),
            backgroundImage: `linear-gradient(135deg, ${rgba(accentA, 0.24)}, rgba(255,255,255,0.03))`,
            boxShadow: `inset 0 1px 0 rgba(255,255,255,0.14), 0 8px 22px -14px ${rgba(accentB, 0.9)}`,
            color: WHITE,
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: 1.1,
            fontFamily: 'Satoshi',
          }}
        >
          {badge}
        </div>
      </div>
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 18,
          border: '1px solid rgba(255,255,255,0.11)',
          backgroundColor: '#161412',
          backgroundImage: `linear-gradient(180deg, ${rgba(accentA, 0.13)} 0%, rgba(255,255,255,0.015) 30%, rgba(0,0,0,0.2) 100%)`,
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08), 0 18px 40px -30px rgba(0,0,0,0.9)',
          padding: 18,
          overflow: 'hidden',
        }}
      >
        {children}
      </div>
    </div>
  )
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        color: WHITE,
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: 1.3,
        fontFamily: 'Satoshi',
      }}
    >
      {children}
    </div>
  )
}

function unavailablePanel(accentA: string, accentB: string) {
  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
      }}
    >
      <div
        style={{
          width: 78,
          height: 78,
          borderRadius: 999,
          border: `1px solid ${rgba(accentB, 0.42)}`,
          background: rgba(accentA, 0.14),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: WHITE,
          fontSize: 30,
          fontFamily: 'Clash Display',
        }}
      >
        *
      </div>
      <div style={{ color: WHITE, fontSize: 20, fontWeight: 700, fontFamily: 'Satoshi' }}>
        Private or unavailable
      </div>
      <div
        style={{
          color: WHITE,
          fontSize: 13,
          textAlign: 'center',
          maxWidth: 260,
          lineHeight: 1.5,
          fontFamily: 'Satoshi',
        }}
      >
        This link is private, removed, or belongs to another account.
      </div>
    </div>
  )
}

function IdeaPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const tags = data?.tags ?? []
  return (
    <PanelShell label="IDEA · SHARED NOTE" badge="PUBLIC" accentA={accent[0]} accentB={accent[1]}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: accent[0],
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: WHITE,
            fontFamily: 'Clash Display',
            fontSize: 18,
          }}
        >
          I
        </div>
        <SectionLabel>IDEA</SectionLabel>
      </div>
      <div
        style={{
          marginTop: 16,
          color: WHITE,
          fontFamily: 'Clash Display',
          fontSize: 24,
          lineHeight: 1.18,
          letterSpacing: -0.4,
        }}
      >
        {fit(model.title, 62)}
      </div>
      <div
        style={{
          marginTop: 12,
          color: WHITE,
          fontSize: 14,
          lineHeight: 1.5,
          fontFamily: 'Satoshi',
        }}
      >
        {fit(model.description, 120)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
        {(tags.length > 0 ? tags : ['notes', 'shared']).slice(0, 4).map((tag) => (
          <div
            key={tag}
            style={{
              padding: '6px 11px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.12)',
              background: '#000000',
              color: WHITE,
              fontSize: 12,
              fontFamily: 'Satoshi',
            }}
          >
            #{fit(tag, 18)}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ height: 1, background: '#2C2A28' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
            Captured in Kylrix
          </div>
          <div style={{ color: WHITE, fontSize: 11, fontWeight: 700, fontFamily: 'Satoshi' }}>
            Read the idea
          </div>
        </div>
      </div>
    </PanelShell>
  )
}

function GoalPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const status = data?.status ?? 'in_progress'
  const progress = status === 'done' ? 100 : status === 'in_progress' ? 62 : status === 'blocked' ? 34 : 12
  const statusLabel = status === 'done'
    ? 'Done'
    : status === 'in_progress'
      ? 'In progress'
      : status === 'blocked'
        ? 'Blocked'
        : 'To do'
  return (
    <PanelShell label="GOAL · TRACKER" badge={uppercase(statusLabel)} accentA={accent[0]} accentB={accent[1]}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionLabel>GOAL</SectionLabel>
        <div
          style={{
            padding: '5px 10px',
            borderRadius: 999,
            background: rgba(accent[0], 0.16),
            border: `1px solid ${rgba(accent[1], 0.34)}`,
            color: WHITE,
            fontSize: 11,
            fontWeight: 700,
            fontFamily: 'Satoshi',
          }}
        >
          {statusLabel}
        </div>
      </div>
      <div
        style={{
          marginTop: 14,
          color: WHITE,
          fontFamily: 'Clash Display',
          fontSize: 25,
          lineHeight: 1.16,
          letterSpacing: -0.4,
        }}
      >
        {fit(model.title, 56)}
      </div>
      <div
        style={{
          marginTop: 10,
          color: WHITE,
          fontSize: 13,
          lineHeight: 1.45,
          fontFamily: 'Satoshi',
        }}
      >
        {fit(model.description, 78)}
      </div>
      <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <SectionLabel>PROGRESS</SectionLabel>
          <div style={{ color: WHITE, fontSize: 11, fontWeight: 700, fontFamily: 'Satoshi' }}>
            {progress}%
          </div>
        </div>
        <div style={{ height: 9, borderRadius: 999, background: '#000000', display: 'flex' }}>
          <div
            style={{
              width: `${Math.round((progress / 100) * 360)}px`,
              height: 9,
              borderRadius: 999,
              background: accent[0],
            }}
          />
        </div>
      </div>
      <div style={{ marginTop: 'auto', display: 'flex', gap: 10 }}>
        {[
          `Priority: ${data?.priority ?? 'medium'}`,
          data?.dueDate ? `Due: ${fit(data.dueDate, 16)}` : 'No due date',
        ].map((item) => (
          <div
            key={item}
            style={{
              flex: 1,
              padding: '10px 11px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.09)',
              background: '#000000',
              color: WHITE,
              fontSize: 11,
              fontFamily: 'Satoshi',
            }}
          >
            {item}
          </div>
        ))}
      </div>
    </PanelShell>
  )
}

function FormPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const isPoll = Boolean(data?.isPoll)
  const isClosed = Boolean(data?.isClosed)

  if (isPoll) {
    const options = data?.pollOptions?.length
      ? data.pollOptions
      : [{ label: 'Option one' }, { label: 'Option two' }, { label: 'Option three' }]
    const publicVotes = Boolean(data?.pollPublicVotes)
    const totalVotes = data?.pollTotalVotes ?? 0
    const maxVotes = options.reduce((max, option) => Math.max(max, option.votes ?? 0), 0)
    const question = data?.pollQuestion || model.title
    const questions = data?.pollQuestions ?? 1
    return (
      <PanelShell
        label={isClosed ? 'POLL · CLOSED' : 'POLL · LIVE'}
        badge={isClosed ? 'CLOSED' : publicVotes ? 'PUBLIC' : 'VOTE'}
        accentA={accent[0]}
        accentB={accent[1]}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <SectionLabel>
            {questions > 1 ? `${questions} QUESTIONS` : 'POLL QUESTION'}
          </SectionLabel>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                backgroundColor: isClosed ? '#F59E0B' : '#22C55E',
                boxShadow: `0 0 10px ${isClosed ? 'rgba(245,158,11,0.9)' : 'rgba(34,197,94,0.9)'}`,
              }}
            />
            <div style={{ color: WHITE, fontSize: 10, fontFamily: 'Satoshi' }}>
              {publicVotes
                ? `${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'}`
                : 'Votes private'}
            </div>
          </div>
        </div>
        <div
          style={{
            marginTop: 10,
            color: WHITE,
            fontFamily: 'Clash Display',
            fontSize: 22,
            lineHeight: 1.16,
            letterSpacing: -0.4,
          }}
        >
          {fit(question, 64)}
        </div>
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {options.slice(0, 4).map((option, index) => {
            const votes = option.votes ?? 0
            const percent = Math.max(0, Math.min(100, option.percent ?? 0))
            const leading = publicVotes && maxVotes > 0 && votes === maxVotes
            const barWidth = Math.round((336 * percent) / 100)
            return (
              <div
                key={`${option.label}-${index}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  padding: publicVotes ? '9px 11px' : '10px 12px',
                  borderRadius: 12,
                  border: leading
                    ? `1px solid ${rgba(accent[0], 0.65)}`
                    : '1px solid rgba(255,255,255,0.09)',
                  backgroundColor: leading ? rgba(accent[0], 0.1) : '#000000',
                  backgroundImage: leading
                    ? `linear-gradient(135deg, ${rgba(accent[0], 0.2)}, rgba(0,0,0,0) 72%)`
                    : 'linear-gradient(180deg, rgba(255,255,255,0.035), rgba(255,255,255,0))',
                  boxShadow: leading ? `inset 0 1px 0 rgba(255,255,255,0.12)` : undefined,
                }}
              >
                {publicVotes ? (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <div
                          style={{
                            width: 13,
                            height: 13,
                            borderRadius: 999,
                            border: `1px solid ${rgba(accent[0], 0.75)}`,
                            backgroundColor: leading ? accent[0] : rgba(accent[0], 0.12),
                            boxShadow: leading ? `0 0 10px ${rgba(accent[0], 0.7)}` : undefined,
                          }}
                        />
                        <div style={{ color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>
                          {fit(option.label, 30)}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ color: WHITE, fontSize: 10, fontFamily: 'Satoshi' }}>
                          {votes}
                        </div>
                        <div
                          style={{
                            color: WHITE,
                            fontSize: 11,
                            fontWeight: 700,
                            fontFamily: 'Satoshi',
                          }}
                        >
                          {percent}%
                        </div>
                      </div>
                    </div>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 999,
                        backgroundColor: 'rgba(255,255,255,0.08)',
                        display: 'flex',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: barWidth,
                          height: 6,
                          borderRadius: 999,
                          backgroundImage: `linear-gradient(90deg, ${accent[0]}, ${accent[1]})`,
                          boxShadow: `0 0 12px ${rgba(accent[0], 0.55)}`,
                        }}
                      />
                    </div>
                  </>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <div
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 999,
                        border: `1px solid ${rgba(accent[0], 0.65)}`,
                        backgroundColor: rgba(accent[0], 0.12),
                      }}
                    />
                    <div style={{ color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>
                      {fit(option.label, 36)}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div
          style={{
            marginTop: 'auto',
            padding: '11px 16px',
            borderRadius: 12,
            backgroundImage: isClosed
              ? 'linear-gradient(135deg, #2A2725, #161412)'
              : `linear-gradient(135deg, ${accent[0]}, ${accent[1]})`,
            boxShadow: isClosed ? undefined : `0 12px 28px -10px ${rgba(accent[0], 0.75)}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: WHITE,
            fontSize: 13,
            fontWeight: 700,
            fontFamily: 'Satoshi',
          }}
        >
          {isClosed ? 'Poll closed' : publicVotes ? 'Vote & see results' : 'Cast your vote'}
        </div>
      </PanelShell>
    )
  }

  const fields = data?.fields?.length
    ? data.fields
    : [
        { label: 'Your name', type: 'text', required: true },
        { label: 'Your response', type: 'textarea', required: true },
      ]
  const responseCount = data?.responseCount ?? 0
  return (
    <PanelShell
      label={isClosed ? 'FORM · CLOSED' : 'FORM · PUBLIC'}
      badge={isClosed ? 'CLOSED' : 'OPEN'}
      accentA={accent[0]}
      accentB={accent[1]}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionLabel>RESPONSE FORM</SectionLabel>
        <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
          {responseCount > 0
            ? `${responseCount} ${responseCount === 1 ? 'response' : 'responses'}`
            : `${fields.length} ${fields.length === 1 ? 'field' : 'fields'}`}
        </div>
      </div>
      <div
        style={{
          marginTop: 12,
          color: WHITE,
          fontFamily: 'Clash Display',
          fontSize: 23,
          lineHeight: 1.16,
          letterSpacing: -0.4,
        }}
      >
        {fit(model.title, 52)}
      </div>
      <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 9 }}>
        {fields.slice(0, 4).map((field, index) => (
          <div
            key={`${field.label}-${index}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 12px',
              borderRadius: 11,
              border: '1px solid rgba(255,255,255,0.1)',
              backgroundColor: '#000000',
              backgroundImage: `linear-gradient(135deg, ${rgba(accent[index % 2], 0.12)}, rgba(255,255,255,0.02) 52%, rgba(0,0,0,0))`,
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
            }}
          >
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: field.type === 'checkbox' ? 5 : 999,
                border: `1px solid ${rgba(accent[1], 0.65)}`,
                backgroundColor: rgba(accent[0], 0.14),
                boxShadow: `inset 0 0 0 3px rgba(0,0,0,0.25)`,
              }}
            />
            <div style={{ flex: 1, color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>
              {fit(field.label, 30)}
            </div>
            {field.required ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  padding: '3px 7px',
                  borderRadius: 999,
                  border: `1px solid ${rgba(accent[0], 0.42)}`,
                  backgroundColor: rgba(accent[0], 0.12),
                  color: WHITE,
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: 0.4,
                  fontFamily: 'Satoshi',
                }}
              >
                REQUIRED
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <div
        style={{
          marginTop: 'auto',
          padding: '11px 16px',
          borderRadius: 12,
          backgroundImage: isClosed
            ? 'linear-gradient(135deg, #2A2725, #161412)'
            : `linear-gradient(135deg, ${accent[0]}, ${accent[1]})`,
          boxShadow: isClosed ? undefined : `0 12px 28px -10px ${rgba(accent[0], 0.75)}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: WHITE,
          fontSize: 13,
          fontWeight: 700,
          fontFamily: 'Satoshi',
        }}
      >
        {isClosed ? 'Form closed' : 'Open form'}
      </div>
    </PanelShell>
  )
}

function FlowPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const steps = data?.steps?.length ? data.steps : ['Trigger', 'Enrich & summarize', 'Deliver result']
  return (
    <PanelShell label="FLOW · AUTOMATION" badge={`${steps.length} STEPS`} accentA={accent[0]} accentB={accent[1]}>
      <SectionLabel>WORKFLOW</SectionLabel>
      <div
        style={{
          marginTop: 10,
          color: WHITE,
          fontFamily: 'Clash Display',
          fontSize: 23,
          lineHeight: 1.16,
          letterSpacing: -0.4,
        }}
      >
        {fit(model.title, 46)}
      </div>
      <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 9 }}>
        {steps.slice(0, 4).map((step, index) => (
          <div key={`${step}-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: 999,
                border: `1px solid ${rgba(accent[1], 0.5)}`,
                background: rgba(accent[0], 0.16),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: WHITE,
                fontSize: 11,
                fontWeight: 700,
                fontFamily: 'Satoshi',
              }}
            >
              {index + 1}
            </div>
            <div
              style={{
                flex: 1,
                padding: '10px 12px',
                borderRadius: 11,
                border: '1px solid rgba(255,255,255,0.09)',
                background: '#000000',
                color: WHITE,
                fontSize: 12,
                fontFamily: 'Satoshi',
              }}
            >
              {fit(step, 38)}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          marginTop: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <div style={{ width: 7, height: 7, borderRadius: 999, background: '#22C55E' }} />
          <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
            Ready to install
          </div>
        </div>
        <div
          style={{
            padding: '6px 11px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.12)',
            color: WHITE,
            fontSize: 11,
            fontFamily: 'Satoshi',
          }}
        >
          {data?.installs ?? 0} installs
        </div>
      </div>
    </PanelShell>
  )
}

function EventPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  return (
    <PanelShell label="EVENT · SHARED" badge="PUBLIC" accentA={accent[0]} accentB={accent[1]}>
      <div style={{ display: 'flex', gap: 16 }}>
        <div
          style={{
            width: 98,
            height: 112,
            borderRadius: 18,
            border: `1px solid ${rgba(accent[1], 0.38)}`,
            background: '#000000',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              color: WHITE,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: 1.8,
              fontFamily: 'Satoshi',
            }}
          >
            {data?.dateMonth ?? 'EVENT'}
          </div>
          <div
            style={{
              color: WHITE,
              fontFamily: 'Clash Display',
              fontSize: 46,
              lineHeight: 1.02,
            }}
          >
            {data?.dateDay ?? '--'}
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <SectionLabel>UPCOMING</SectionLabel>
          <div
            style={{
              marginTop: 9,
              color: WHITE,
              fontFamily: 'Clash Display',
              fontSize: 23,
              lineHeight: 1.16,
              letterSpacing: -0.4,
            }}
          >
            {fit(model.title, 40)}
          </div>
          <div style={{ marginTop: 9, color: WHITE, fontSize: 13, fontFamily: 'Satoshi' }}>
            {data?.dateTime || 'Save the date'}
          </div>
        </div>
      </div>
      <div
        style={{
          marginTop: 20,
          color: WHITE,
          fontSize: 13,
          lineHeight: 1.5,
          fontFamily: 'Satoshi',
        }}
      >
        {fit(model.description, 96)}
      </div>
      <div
        style={{
          marginTop: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '11px 13px',
          borderRadius: 12,
          border: '1px solid rgba(255,255,255,0.09)',
          background: '#000000',
        }}
      >
        <div style={{ color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>
          {data?.location ? fit(data.location, 38) : 'Event details on Kylrix'}
        </div>
        <div style={{ color: WHITE, fontSize: 11, fontWeight: 700, fontFamily: 'Satoshi' }}>
          View event
        </div>
      </div>
    </PanelShell>
  )
}

function CodePanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const digits = Math.max(4, Math.min(10, data?.codeDigits ?? 6))
  const period = Math.max(10, data?.codePeriod ?? 30)
  const groups = digits <= 6
    ? [Math.ceil(digits / 2), Math.floor(digits / 2)]
    : [Math.ceil(digits / 2), Math.floor(digits / 2)]
  return (
    <PanelShell label="AUTH CODE · TOTP" badge={`${period}s`} accentA={accent[0]} accentB={accent[1]}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionLabel>LIVE ONE-TIME CODE</SectionLabel>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ width: 6, height: 6, borderRadius: 999, background: '#22C55E' }} />
          <div style={{ color: WHITE, fontSize: 10, fontFamily: 'Satoshi' }}>
            LIVE
          </div>
        </div>
      </div>
      <div
        style={{
          marginTop: 12,
          color: WHITE,
          fontFamily: 'Clash Display',
          fontSize: 22,
          lineHeight: 1.16,
          letterSpacing: -0.4,
        }}
      >
        {fit(model.title, 42)}
      </div>
      <div
        style={{
          marginTop: 24,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: '22px 14px',
          borderRadius: 18,
          border: `1px solid ${rgba(accent[1], 0.36)}`,
          background: '#000000',
        }}
      >
        {groups.map((count, index) => (
          <div
            key={index}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: WHITE,
              fontFamily: 'Clash Display',
              fontSize: 42,
              letterSpacing: 4,
            }}
          >
            {Array.from({ length: count }, (_, dot) => (
              <div
                key={dot}
                style={{
                  width: 14,
                  height: 36,
                  borderRadius: 6,
                  background: index === 0 ? accent[1] : WHITE,
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <SectionLabel>REFRESHES</SectionLabel>
          <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
            every {period} seconds
          </div>
        </div>
        <div style={{ height: 8, borderRadius: 999, background: '#000000', display: 'flex' }}>
          <div
            style={{
              width: 220,
              height: 8,
              borderRadius: 999,
              background: accent[0],
            }}
          />
        </div>
      </div>
      <div
        style={{
          marginTop: 'auto',
          color: WHITE,
          fontSize: 11,
          fontFamily: 'Satoshi',
        }}
      >
        {fit(model.description, 86)}
      </div>
    </PanelShell>
  )
}

function VaultPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const itemType = data?.itemType ? fit(data.itemType, 20) : 'credential'
  return (
    <PanelShell label="VAULT · ENCRYPTED" badge="CLIENT-ENCRYPTED" accentA={accent[0]} accentB={accent[1]}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionLabel>SECRET ITEM</SectionLabel>
        <div
          style={{
            padding: '4px 9px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.12)',
            color: WHITE,
            fontSize: 10,
            fontWeight: 700,
            fontFamily: 'Satoshi',
          }}
        >
          {uppercase(itemType)}
        </div>
      </div>
      <div
        style={{
          marginTop: 12,
          color: WHITE,
          fontFamily: 'Clash Display',
          fontSize: 23,
          lineHeight: 1.16,
          letterSpacing: -0.4,
        }}
      >
        {fit(model.title, 40)}
      </div>
      <div style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {['Username', 'Secret', 'Recovery note'].map((field, index) => (
          <div
            key={field}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '13px 13px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.09)',
              background: '#000000',
            }}
          >
            <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
              {field}
            </div>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
              {Array.from({ length: 8 - index }, (_, dot) => (
                <div
                  key={dot}
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    background: index === 1 ? accent[1] : '#2C2A28',
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          marginTop: 'auto',
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: '11px 13px',
          borderRadius: 12,
          border: `1px solid ${rgba(accent[1], 0.3)}`,
          background: rgba(accent[0], 0.1),
        }}
      >
        <div
          style={{
            width: 22,
            height: 22,
            borderRadius: 7,
            border: `1px solid ${accent[1]}`,
            background: rgba(accent[0], 0.2),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: WHITE,
            fontSize: 11,
            fontFamily: 'Satoshi',
          }}
        >
          L
        </div>
        <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
          Decrypts in memory only
        </div>
      </div>
    </PanelShell>
  )
}

function ProfilePanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const initial = uppercase((data?.displayName || model.title || 'K').slice(0, 1))
  return (
    <PanelShell label="PROFILE · KYLRIX" badge="HUMAN" accentA={accent[0]} accentB={accent[1]}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div
          style={{
            width: 74,
            height: 74,
            borderRadius: 999,
            background: accent[0],
            border: '2px solid rgba(255,255,255,0.18)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: WHITE,
            fontFamily: 'Clash Display',
            fontSize: 34,
          }}
        >
          {initial}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div
            style={{
              color: WHITE,
              fontFamily: 'Clash Display',
              fontSize: 24,
              lineHeight: 1.15,
              letterSpacing: -0.4,
            }}
          >
            {fit(data?.displayName || model.title, 28)}
          </div>
          <div style={{ color: WHITE, fontSize: 13, fontWeight: 700, fontFamily: 'Satoshi' }}>
            @{fit(data?.username || 'kylrix', 26)}
          </div>
        </div>
      </div>
      <div
        style={{
          marginTop: 20,
          color: WHITE,
          fontSize: 13,
          lineHeight: 1.55,
          fontFamily: 'Satoshi',
        }}
      >
        {fit(data?.bio || model.description, 150)}
      </div>
      <div style={{ marginTop: 20, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {model.chips.slice(0, 3).map((chip, index) => (
          <div
            key={chip}
            style={{
              padding: '7px 12px',
              borderRadius: 999,
              border: index === 0 ? `1px solid ${rgba(accent[1], 0.4)}` : '1px solid rgba(255,255,255,0.12)',
              background: index === 0 ? rgba(accent[0], 0.14) : '#000000',
              color: WHITE,
              fontSize: 11,
              fontFamily: 'Satoshi',
            }}
          >
            {fit(chip, 24)}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
          Public profile on Kylrix
        </div>
        <div style={{ color: WHITE, fontSize: 11, fontWeight: 700, fontFamily: 'Satoshi' }}>
          View profile
        </div>
      </div>
    </PanelShell>
  )
}

function WorkspacePanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const initial = uppercase((model.title || 'W').slice(0, 1))
  const counts = data?.counts?.length ? data.counts : ['Ideas', 'Goals', 'Flows']
  const isInvite = model.kind === 'workspace-invite' || Boolean(data?.isInvite)
  const scope = data?.inviteScope || 'Read'
  return (
    <PanelShell
      label={isInvite ? 'WORKSPACE · INVITE' : 'WORKSPACE · SHARED'}
      badge={isInvite ? 'JOIN' : 'TEAM'}
      accentA={accent[0]}
      accentB={accent[1]}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            backgroundImage: `linear-gradient(135deg, ${accent[0]}, ${accent[1]})`,
            boxShadow: `0 12px 28px -12px ${rgba(accent[0], 0.85)}, inset 0 1px 0 rgba(255,255,255,0.3)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: WHITE,
            fontFamily: 'Clash Display',
            fontSize: 22,
          }}
        >
          {initial}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div
            style={{
              color: WHITE,
              fontFamily: 'Clash Display',
              fontSize: 22,
              lineHeight: 1.15,
              letterSpacing: -0.4,
            }}
          >
            {fit(model.title, 28)}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                backgroundColor: '#22C55E',
                boxShadow: '0 0 9px rgba(34,197,94,0.9)',
              }}
            />
            <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
              {isInvite ? `${scope} access invite` : 'Shared workspace'}
            </div>
          </div>
        </div>
      </div>
      <div
        style={{
          marginTop: 18,
          color: WHITE,
          fontSize: 13,
          lineHeight: 1.5,
          fontFamily: 'Satoshi',
        }}
      >
        {fit(data?.description || model.description, 100)}
      </div>
      <div style={{ marginTop: 18, display: 'flex', gap: 8 }}>
        {counts.slice(0, 3).map((item, index) => (
          <div
            key={`${item}-${index}`}
            style={{
              flex: 1,
              padding: '13px 10px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.1)',
              backgroundColor: '#000000',
              backgroundImage: `linear-gradient(145deg, ${rgba(accent[index % 2 === 0 ? 0 : 1], 0.16)}, rgba(255,255,255,0.02) 55%, rgba(0,0,0,0))`,
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
            }}
          >
            <div
              style={{
                width: 22,
                height: 22,
                borderRadius: 7,
                backgroundImage: `linear-gradient(135deg, ${rgba(accent[index % 2 === 0 ? 0 : 1], 0.45)}, ${rgba(accent[index % 2 === 0 ? 1 : 0], 0.16)})`,
                border: `1px solid ${rgba(accent[index % 2 === 0 ? 0 : 1], 0.55)}`,
              }}
            />
            <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
              {fit(item, 16)}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          marginTop: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {['A', 'B', 'C'].map((letter, index) => (
            <div
              key={letter}
              style={{
                width: 24,
                height: 24,
                borderRadius: 999,
                marginLeft: index === 0 ? 0 : -6,
                border: '2px solid #161412',
                backgroundImage: `linear-gradient(135deg, ${accent[index % 2]}, ${accent[(index + 1) % 2]})`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: WHITE,
                fontSize: 10,
                fontWeight: 700,
                fontFamily: 'Satoshi',
              }}
            >
              {letter}
            </div>
          ))}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '10px 14px',
            borderRadius: 12,
            backgroundImage: `linear-gradient(135deg, ${accent[0]}, ${accent[1]})`,
            boxShadow: `0 12px 26px -12px ${rgba(accent[0], 0.85)}`,
            color: WHITE,
            fontSize: 11,
            fontWeight: 700,
            fontFamily: 'Satoshi',
          }}
        >
          {isInvite ? 'Join workspace' : 'Open workspace'}
        </div>
      </div>
    </PanelShell>
  )
}

function AgentPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  return (
    <PanelShell label="AGENT INBOX · CHAT" badge="SHARED" accentA={accent[0]} accentB={accent[1]}>
      <SectionLabel>CONVERSATION</SectionLabel>
      <div
        style={{
          marginTop: 10,
          color: WHITE,
          fontFamily: 'Clash Display',
          fontSize: 21,
          lineHeight: 1.16,
          letterSpacing: -0.4,
        }}
      >
        {fit(model.title, 42)}
      </div>
      <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          style={{
            alignSelf: 'flex-end',
            maxWidth: 310,
            padding: '11px 13px',
            borderRadius: 14,
            border: '1px solid rgba(255,255,255,0.1)',
            background: '#000000',
            color: WHITE,
            fontSize: 12,
            lineHeight: 1.45,
            fontFamily: 'Satoshi',
          }}
        >
          {fit(data?.chatUser || 'Share this session from Kylrix.', 104)}
        </div>
        <div
          style={{
            alignSelf: 'flex-start',
            maxWidth: 330,
            padding: '11px 13px',
            borderRadius: 14,
            border: `1px solid ${rgba(accent[1], 0.32)}`,
            background: rgba(accent[0], 0.12),
            color: WHITE,
            fontSize: 12,
            lineHeight: 1.45,
            fontFamily: 'Satoshi',
          }}
        >
          {fit(data?.chatAssistant || model.description, 112)}
        </div>
      </div>
      <div
        style={{
          marginTop: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 12,
          borderTop: '1px solid #2C2A28',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <div
            style={{
              width: 22,
              height: 22,
              borderRadius: 7,
              background: accent[0],
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: WHITE,
              fontSize: 11,
              fontFamily: 'Clash Display',
            }}
          >
            K
          </div>
          <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
            Kylie · {data?.messageCount ?? 0} messages
          </div>
        </div>
        <div style={{ color: WHITE, fontSize: 11, fontWeight: 700, fontFamily: 'Satoshi' }}>
          Read chat
        </div>
      </div>
    </PanelShell>
  )
}

function SettingsPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const rows = data?.counts?.length ? data.counts : ['Profile', 'Agent keys', 'Billing']
  return (
    <PanelShell label="SETTINGS" badge="ACCOUNT" accentA={accent[0]} accentB={accent[1]}>
      <SectionLabel>PREFERENCES</SectionLabel>
      <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
        {rows.slice(0, 4).map((row, index) => (
          <div
            key={`${row}-${index}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '13px 13px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.09)',
              background: '#000000',
            }}
          >
            <div style={{ color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>
              {fit(row, 28)}
            </div>
            <div
              style={{
                width: 34,
                height: 18,
                borderRadius: 999,
                background: index < 2 ? accent[0] : '#2C2A28',
                display: 'flex',
                alignItems: 'center',
                justifyContent: index < 2 ? 'flex-end' : 'flex-start',
                padding: 2,
              }}
            >
              <div style={{ width: 14, height: 14, borderRadius: 999, background: WHITE }} />
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          marginTop: 'auto',
          color: WHITE,
          fontSize: 11,
          lineHeight: 1.5,
          fontFamily: 'Satoshi',
        }}
      >
        {fit(model.description, 108)}
      </div>
    </PanelShell>
  )
}

function TagsPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const tags = data?.tags?.length ? data.tags : ['product', 'design', 'engineering', 'docs', 'launch']
  return (
    <PanelShell label="TAGS" badge="ORGANIZE" accentA={accent[0]} accentB={accent[1]}>
      <SectionLabel>BROWSE BY TAG</SectionLabel>
      <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 9 }}>
        {tags.slice(0, 9).map((tag, index) => (
          <div
            key={`${tag}-${index}`}
            style={{
              padding: '9px 13px',
              borderRadius: 999,
              border: index % 3 === 0 ? `1px solid ${rgba(accent[1], 0.4)}` : '1px solid rgba(255,255,255,0.12)',
              background: index % 3 === 0 ? rgba(accent[0], 0.14) : '#000000',
              color: WHITE,
              fontSize: 13,
              fontFamily: 'Satoshi',
            }}
          >
            #{fit(tag, 16)}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', display: 'flex', gap: 8 }}>
        {['Ideas', 'Goals', 'Shared'].map((item) => (
          <div
            key={item}
            style={{
              flex: 1,
              padding: '11px 10px',
              borderRadius: 11,
              border: '1px solid rgba(255,255,255,0.09)',
              background: '#000000',
              color: WHITE,
              fontSize: 11,
              textAlign: 'center',
              fontFamily: 'Satoshi',
            }}
          >
            {item}
          </div>
        ))}
      </div>
    </PanelShell>
  )
}

function SearchPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const results = data?.counts?.length ? data.counts : ['Ideas', 'Goals', 'Events']
  return (
    <PanelShell label="SEARCH" badge="INSTANT" accentA={accent[0]} accentB={accent[1]}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '12px 14px',
          borderRadius: 12,
          border: `1px solid ${rgba(accent[1], 0.36)}`,
          background: rgba(accent[0], 0.1),
        }}
      >
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: 999,
            border: `2px solid ${rgba(accent[1], 0.9)}`,
          }}
        />
        <div style={{ color: WHITE, fontSize: 13, fontFamily: 'Satoshi' }}>
          Search your workspace…
        </div>
      </div>
      <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {results.slice(0, 4).map((item, index) => (
          <div
            key={`${item}-${index}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 13px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.09)',
              background: '#000000',
            }}
          >
            <div style={{ color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>
              {fit(item, 30)}
            </div>
            <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
              Open
            </div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
        {fit(model.description, 100)}
      </div>
    </PanelShell>
  )
}

function TrashPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const rows = data?.counts?.length ? data.counts : ['Recoverable', 'Restore', 'Purge']
  return (
    <PanelShell label="TRASH" badge="RECOVERY" accentA={accent[0]} accentB={accent[1]}>
      <SectionLabel>RECENTLY DELETED</SectionLabel>
      <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
        {rows.slice(0, 3).map((row, index) => (
          <div
            key={`${row}-${index}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '13px 13px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.09)',
              background: '#000000',
            }}
          >
            <div style={{ color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>
              {fit(row, 24)}
            </div>
            <div
              style={{
                padding: '5px 10px',
                borderRadius: 999,
                border: `1px solid ${rgba(accent[1], 0.35)}`,
                color: WHITE,
                fontSize: 10,
                fontWeight: 700,
                fontFamily: 'Satoshi',
              }}
            >
              RESTORE
            </div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
        {fit(model.description, 100)}
      </div>
    </PanelShell>
  )
}

function PlanPanel({ model }: { model: OgCardModel }) {
  const { accent } = model
  const plans = [
    { name: 'Free', price: '$0', note: 'Personal workspace' },
    { name: 'Pro', price: '$12', note: 'Unlimited flows & agents', featured: true },
    { name: 'Teams', price: '$60', note: 'Shared vault & roles' },
  ]
  return (
    <PanelShell label="PRICING" badge="PLANS" accentA={accent[0]} accentB={accent[1]}>
      <SectionLabel>CHOOSE YOUR PLAN</SectionLabel>
      <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
        {plans.map((plan) => (
          <div
            key={plan.name}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '13px 14px',
              borderRadius: 12,
              border: plan.featured
                ? `1px solid ${rgba(accent[1], 0.48)}`
                : '1px solid rgba(255,255,255,0.09)',
              background: plan.featured ? rgba(accent[0], 0.13) : '#000000',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ color: WHITE, fontSize: 13, fontWeight: 700, fontFamily: 'Satoshi' }}>
                {plan.name}
              </div>
              <div style={{ color: WHITE, fontSize: 10, fontFamily: 'Satoshi' }}>
                {plan.note}
              </div>
            </div>
            <div
              style={{
                color: WHITE,
                fontFamily: 'Clash Display',
                fontSize: 21,
              }}
            >
              {plan.price}
              <span style={{ fontSize: 11, fontFamily: 'Satoshi' }}>/mo</span>
            </div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
        {fit(model.description, 110)}
      </div>
    </PanelShell>
  )
}

function DocsPanel({ model }: { model: OgCardModel }) {
  const { accent } = model
  const lines = [
    { label: 'POST', value: '/api/v1/ideas', color: '#22C55E' },
    { label: 'GET', value: '/api/v1/goals', color: '#38BDF8' },
    { label: 'MCP', value: 'kylrix.tech/mcp', color: '#A78BFA' },
  ]
  return (
    <PanelShell label="DEVELOPERS · DOCS" badge="API" accentA={accent[0]} accentB={accent[1]}>
      <SectionLabel>BUILD WITH KYLRIX</SectionLabel>
      <div
        style={{
          marginTop: 14,
          padding: 14,
          borderRadius: 14,
          border: '1px solid rgba(255,255,255,0.1)',
          background: '#000000',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {lines.map((line) => (
          <div key={line.label} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 44,
                padding: '5px 0',
                borderRadius: 7,
                background: rgba(line.color, 0.16),
                border: `1px solid ${rgba(line.color, 0.36)}`,
                color: WHITE,
                fontSize: 9,
                fontWeight: 700,
                textAlign: 'center',
                fontFamily: 'Satoshi',
              }}
            >
              {line.label}
            </div>
            <div style={{ color: WHITE, fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }}>
              {line.value}
            </div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {model.chips.slice(0, 3).map((chip) => (
          <div
            key={chip}
            style={{
              padding: '7px 11px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.12)',
              background: '#000000',
              color: WHITE,
              fontSize: 11,
              fontFamily: 'Satoshi',
            }}
          >
            {fit(chip, 20)}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
        {fit(model.description, 100)}
      </div>
    </PanelShell>
  )
}

function SponsorPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const tiers = data?.counts?.length ? data.counts : ['Supporter', 'Patron', 'Maintainer']
  return (
    <PanelShell label="SPONSOR" badge="OPEN SOURCE" accentA={accent[0]} accentB={accent[1]}>
      <SectionLabel>SUPPORT KYLRIX</SectionLabel>
      <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 9 }}>
        {tiers.slice(0, 3).map((tier, index) => (
          <div
            key={`${tier}-${index}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '13px 14px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.1)',
              background: index === 1 ? rgba(accent[0], 0.12) : '#000000',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 7,
                  background: rgba(accent[index % 2], 0.2),
                  border: `1px solid ${rgba(accent[index % 2], 0.45)}`,
                }}
              />
              <div style={{ color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>
                {fit(tier, 26)}
              </div>
            </div>
            <div style={{ color: WHITE, fontSize: 10, fontFamily: 'Satoshi' }}>
              Tier 0{index + 1}
            </div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
        {fit(model.description, 106)}
      </div>
    </PanelShell>
  )
}

function CouponPanel({ model }: { model: OgCardModel }) {
  const { accent, data } = model
  const coupon = data?.coupon
  const discount = coupon?.discountPercent ?? 100
  const active = coupon?.active !== false
  const planLabel = coupon?.planLabel ?? 'Kylrix'
  const duration = coupon?.duration ?? '1 month'
  const statusLabel = coupon?.statusLabel ?? 'Active'
  const lifetime = Boolean(coupon?.lifetime)
  const headline = lifetime ? 'LIFETIME' : discount >= 100 ? 'FREE' : `${discount}%`
  const suffix = lifetime ? 'ACCESS' : discount >= 100 ? 'ACCESS' : 'OFF'
  return (
    <PanelShell
      label="ACCESS PASS · COUPON"
      badge={uppercase(statusLabel)}
      accentA={accent[0]}
      accentB={accent[1]}
    >
      <SectionLabel>YOUR KYLRIX PASS</SectionLabel>
      <div
        style={{
          marginTop: 12,
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 18,
          border: `1px solid ${rgba(accent[0], 0.55)}`,
          backgroundColor: '#000000',
          backgroundImage: `linear-gradient(135deg, ${rgba(accent[0], 0.34)} 0%, ${rgba(accent[1], 0.16)} 48%, rgba(0,0,0,0) 100%)`,
          boxShadow: `0 20px 46px -20px ${rgba(accent[0], 0.85)}, inset 0 1px 0 rgba(255,255,255,0.2)`,
          padding: 18,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div
            style={{
              color: WHITE,
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: 1.4,
              fontFamily: 'Satoshi',
            }}
          >
            KYLRIX ACCESS PASS
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                backgroundColor: active ? '#22C55E' : '#F59E0B',
                boxShadow: `0 0 10px ${active ? 'rgba(34,197,94,0.9)' : 'rgba(245,158,11,0.9)'}`,
              }}
            />
            <div style={{ color: WHITE, fontSize: 10, fontFamily: 'Satoshi' }}>
              {statusLabel}
            </div>
          </div>
        </div>
        <div
          style={{
            marginTop: 10,
            color: WHITE,
            fontSize: 12,
            fontFamily: 'Satoshi',
          }}
        >
          {fit(coupon?.title || model.title, 42)}
        </div>
        <div style={{ marginTop: 14, display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <div
            style={{
              color: WHITE,
              fontFamily: 'Clash Display',
              fontWeight: 600,
              fontSize: headline.length > 5 ? 40 : 54,
              lineHeight: 1,
              letterSpacing: -1.6,
            }}
          >
            {headline}
          </div>
          <div
            style={{
              color: WHITE,
              fontSize: 15,
              fontWeight: 700,
              letterSpacing: 1.2,
              fontFamily: 'Satoshi',
            }}
          >
            {suffix}
          </div>
        </div>
        <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '6px 10px',
              borderRadius: 999,
              border: `1px solid ${rgba(accent[1], 0.45)}`,
              backgroundColor: rgba(accent[1], 0.14),
              color: WHITE,
              fontSize: 11,
              fontWeight: 700,
              fontFamily: 'Satoshi',
            }}
          >
            {planLabel}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '6px 10px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.14)',
              backgroundColor: 'rgba(0,0,0,0.45)',
              color: WHITE,
              fontSize: 11,
              fontFamily: 'Satoshi',
            }}
          >
            {fit(duration, 20)}
          </div>
        </div>
      </div>
      <div style={{ marginTop: 14, display: 'flex', gap: 9 }}>
        {[
          { label: 'PLAN', value: planLabel },
          { label: 'DURATION', value: lifetime ? 'Lifetime' : duration },
        ].map((item) => (
          <div
            key={item.label}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
              padding: '11px 12px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.1)',
              backgroundColor: '#000000',
              backgroundImage: `linear-gradient(145deg, rgba(255,255,255,0.045), rgba(0,0,0,0))`,
            }}
          >
            <div
              style={{
                color: WHITE,
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: 1.1,
                fontFamily: 'Satoshi',
              }}
            >
              {item.label}
            </div>
            <div
              style={{
                color: WHITE,
                fontSize: 12,
                fontWeight: 700,
                fontFamily: 'Satoshi',
              }}
            >
              {fit(item.value, 22)}
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          marginTop: 'auto',
          padding: '11px 16px',
          borderRadius: 12,
          backgroundImage: active
            ? `linear-gradient(135deg, ${accent[0]}, ${accent[1]})`
            : 'linear-gradient(135deg, #2A2725, #161412)',
          boxShadow: active ? `0 12px 28px -10px ${rgba(accent[0], 0.8)}` : undefined,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: WHITE,
          fontSize: 13,
          fontWeight: 700,
          fontFamily: 'Satoshi',
        }}
      >
        {active ? 'Redeem access pass' : 'Pass unavailable'}
      </div>
    </PanelShell>
  )
}

function LegalPanel({ model }: { model: OgCardModel }) {
  const { accent } = model
  return (
    <PanelShell label="LEGAL · PLAIN LANGUAGE" badge="READ" accentA={accent[0]} accentB={accent[1]}>
      <SectionLabel>KYLRIX POLICY</SectionLabel>
      <div style={{ marginTop: 12, color: WHITE, fontFamily: 'Clash Display', fontSize: 22, lineHeight: 1.16 }}>
        {fit(model.title, 40)}
      </div>
      <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {[92, 78, 86, 62, 72].map((width, index) => (
          <div key={index} style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {index === 2 ? (
              <div
                style={{
                  width: 150,
                  height: 10,
                  borderRadius: 999,
                  background: rgba(accent[1], 0.38),
                }}
              />
            ) : null}
            <div
              style={{
                width: `${width}%`,
                height: 7,
                borderRadius: 999,
                background: '#2C2A28',
              }}
            />
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {model.chips.slice(0, 3).map((chip) => (
          <div
            key={chip}
            style={{
              padding: '6px 11px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.11)',
              background: '#000000',
              color: WHITE,
              fontSize: 10,
              fontFamily: 'Satoshi',
            }}
          >
            {fit(chip, 22)}
          </div>
        ))}
      </div>
    </PanelShell>
  )
}

function AuthPanel({ model }: { model: OgCardModel }) {
  const { accent } = model
  return (
    <PanelShell label="SECURE ACCESS" badge="ENCRYPTED" accentA={accent[0]} accentB={accent[1]}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 13,
            background: accent[0],
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: WHITE,
            fontFamily: 'Clash Display',
            fontSize: 21,
          }}
        >
          K
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ color: WHITE, fontSize: 15, fontWeight: 700, fontFamily: 'Satoshi' }}>
            Continue to Kylrix
          </div>
          <div style={{ color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
            Secrets agents never see · Persistent memory
          </div>
        </div>
      </div>
      <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 9 }}>
        {['Continue with passkey', 'Continue with email', 'Continue with OAuth'].map((label, index) => (
          <div
            key={label}
            style={{
              padding: '12px 14px',
              borderRadius: 12,
              border: index === 0 ? `1px solid ${rgba(accent[1], 0.45)}` : '1px solid rgba(255,255,255,0.1)',
              background: index === 0 ? rgba(accent[0], 0.14) : '#000000',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div
              style={{
                width: 18,
                height: 18,
                borderRadius: 6,
                border: `1px solid ${rgba(accent[1], 0.6)}`,
                background: rgba(accent[0], 0.16),
              }}
            />
            <div style={{ color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>{label}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 'auto', color: WHITE, fontSize: 11, fontFamily: 'Satoshi' }}>
        {fit(model.description, 108)}
      </div>
    </PanelShell>
  )
}

function VisualPanel({ model }: { model: OgCardModel }) {
  if (model.data?.unavailable) {
    return (
      <PanelShell
        label="KYLRIX · PRIVATE LINK"
        badge="NO ACCESS"
        accentA={model.accent[0]}
        accentB={model.accent[1]}
      >
        {unavailablePanel(model.accent[0], model.accent[1])}
      </PanelShell>
    )
  }
  switch (model.visual) {
    case 'idea':
      return <IdeaPanel model={model} />
    case 'goal':
      return <GoalPanel model={model} />
    case 'form':
      return <FormPanel model={model} />
    case 'flow':
      return <FlowPanel model={model} />
    case 'event':
      return <EventPanel model={model} />
    case 'code':
      return <CodePanel model={model} />
    case 'vault':
      return <VaultPanel model={model} />
    case 'workspace':
      return <WorkspacePanel model={model} />
    case 'profile':
      return <ProfilePanel model={model} />
    case 'agent':
      return <AgentPanel model={model} />
    case 'settings':
      return <SettingsPanel model={model} />
    case 'tags':
      return <TagsPanel model={model} />
    case 'search':
      return <SearchPanel model={model} />
    case 'trash':
      return <TrashPanel model={model} />
    case 'plan':
      return <PlanPanel model={model} />
    case 'docs':
      return <DocsPanel model={model} />
    case 'sponsor':
      return <SponsorPanel model={model} />
    case 'coupon':
      return <CouponPanel model={model} />
    case 'legal':
      return <LegalPanel model={model} />
    case 'auth':
      return <AuthPanel model={model} />
    default:
      return <VaultPanel model={model} />
  }
}

function Card({ model }: { model: OgCardModel }): ReactElement {
  const accentA = model.accent[0]
  const accentB = model.accent[1]
  const title = fit(model.title, 88)
  const headlineSize = title.length > 72 ? 36 : title.length > 54 ? 42 : title.length > 36 ? 50 : 60
  const maxDescription = title.length > 54 ? 118 : 156
  const description = fit(model.description, maxDescription)

  const rootStyle: CSSProperties = {
    width: WIDTH,
    height: HEIGHT,
    position: 'relative',
    display: 'flex',
    backgroundColor: '#161412',
    backgroundImage: 'linear-gradient(125deg, #1A1715 0%, #0B0A09 46%, #14110F 100%)',
    color: WHITE,
    fontFamily: 'Satoshi',
    overflow: 'hidden',
  }
  const contentStyle: CSSProperties = {
    position: 'relative',
    width: WIDTH,
    height: HEIGHT,
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 38,
    padding: '46px 54px',
  }
  const leftStyle: CSSProperties = {
    flex: 1,
    minWidth: 0,
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    paddingTop: 4,
    paddingBottom: 4,
  }

  return (
    <div style={rootStyle}>
      <div
        style={{
          position: 'absolute',
          top: -220,
          right: -140,
          width: 660,
          height: 660,
          borderRadius: 999,
          display: 'flex',
          backgroundImage: `radial-gradient(circle at 50% 50%, ${rgba(accentA, 0.36)} 0%, ${rgba(accentA, 0.12)} 38%, rgba(0,0,0,0) 70%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: -290,
          left: -200,
          width: 620,
          height: 620,
          borderRadius: 999,
          display: 'flex',
          backgroundImage: `radial-gradient(circle at 50% 50%, ${rgba(accentB, 0.24)} 0%, ${rgba(accentB, 0.07)} 40%, rgba(0,0,0,0) 72%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          display: 'flex',
          backgroundImage: `linear-gradient(115deg, ${rgba(accentA, 0.1)} 0%, rgba(0,0,0,0) 38%, ${rgba(accentB, 0.1)} 100%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 5,
          display: 'flex',
          backgroundImage: `linear-gradient(90deg, ${accentA}, ${accentB})`,
          boxShadow: `0 0 26px ${rgba(accentA, 0.55)}`,
        }}
      />
      <Grid />
      <div style={contentStyle}>
        <div style={leftStyle}>
          <BrandMark accentA={accentA} accentB={accentB} />
          <div style={{ marginTop: 22, display: 'flex' }}>
            <Pill accentA={accentA} accentB={accentB}>
              {fit(model.eyebrow, 38)}
            </Pill>
          </div>
          <div
            style={{
              marginTop: 16,
              color: WHITE,
              fontFamily: 'Clash Display',
              fontWeight: 600,
              fontSize: headlineSize,
              lineHeight: 1.05,
              letterSpacing: -1.6,
            }}
          >
            {title}
          </div>
          <div
            style={{
              marginTop: 14,
              color: WHITE,
              fontSize: 19,
              lineHeight: 1.44,
              maxWidth: 560,
              fontFamily: 'Satoshi',
            }}
          >
            {description}
          </div>
          <div style={{ marginTop: 20, display: 'flex', flexWrap: 'wrap', gap: 9 }}>
            {model.chips.slice(0, 4).map((chip, index) => (
              <Chip
                key={`${chip}-${index}`}
                highlight={index === 0}
                accentA={accentA}
                accentB={accentB}
              >
                {fit(chip, 30)}
              </Chip>
            ))}
          </div>
          <div
            style={{
              marginTop: 'auto',
              paddingTop: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  backgroundColor: accentB,
                  boxShadow: `0 0 12px ${rgba(accentB, 0.95)}`,
                }}
              />
              <div style={{ color: WHITE, fontSize: 12, fontFamily: 'Satoshi' }}>
                kylrix.tech · Secrets agents never see &amp; persistent memory
              </div>
            </div>
            <div
              style={{
                color: WHITE,
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: 1.2,
                fontFamily: 'Satoshi',
              }}
            >
              OPEN SOURCE · AGPL-3.0
            </div>
          </div>
        </div>
        <VisualPanel model={model} />
      </div>
    </div>
  )
}

export async function renderOgCard(model: OgCardModel): Promise<Response> {
  const response = new ImageResponse(<Card model={model} />, {
    width: WIDTH,
    height: HEIGHT,
    format: 'png',
    fonts: getFonts(),
  })
  const body = await response.arrayBuffer()
  return new Response(body, {
    status: response.status,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
    },
  })
}
