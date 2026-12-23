import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { Identicon } from '../Identicon'

const PRO_RING = 'var(--ob-primary)'

export function IdentityAvatar({
  src,
  alt = '',
  fallback,
  verified,
  pro,
  size = 40,
  verifiedSize = 16,
  borderRadius = '50%',
  isPreview,
  userId,
  displayName,
  username,
  accountName,
  email,
  className,
}: {
  src?: string | null
  alt?: string
  fallback?: string
  verified?: boolean
  pro?: boolean
  size?: number
  verifiedSize?: number
  borderRadius?: string | number
  isPreview?: boolean
  userId?: string | null
  displayName?: string | null
  username?: string | null
  accountName?: string | null
  email?: string | null
  className?: string
}) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  const showImage = Boolean(src) && !failed
  const seed =
    userId ||
    username ||
    displayName ||
    accountName ||
    email ||
    fallback ||
    alt ||
    'kylrix_user'
  const radius = typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius
  const innerSize = Math.max(1, size - (pro ? 4 : 0))
  const innerRadius =
    radius === '50%'
      ? '50%'
      : `calc(${radius} - ${pro ? '2px' : '0px'})`

  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center ${className ?? ''}`}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        padding: isPreview ? 2 : pro ? 2 : 0,
        border: isPreview ? '2px dotted var(--ob-primary)' : undefined,
        background: isPreview
          ? 'var(--ob-canvas)'
          : pro
            ? PRO_RING
            : undefined,
        boxShadow: pro ? '0 0 0 1px var(--ob-border)' : undefined,
      }}
    >
      {showImage ? (
        <img
          src={src as string}
          alt={alt}
          onError={() => setFailed(true)}
          className="block h-full w-full object-cover"
          style={{ borderRadius: innerRadius }}
        />
      ) : (
        <Identicon
          seed={seed}
          size={innerSize}
          borderRadius={innerRadius}
          style={{ border: '1px solid var(--ob-border)' }}
        />
      )}
      {verified && (
        <CheckCircle2
          size={verifiedSize}
          className="absolute bottom-0 right-0 rounded-full bg-[var(--ob-canvas)] text-white"
        />
      )}
    </span>
  )
}
