import type * as React from 'react'
import { cn } from '../lib/utils'
import {
  AVATAR_COLOR_BG_CLASSES,
  AVATAR_PIECE_URLS,
  resolveAvatarDefaults,
  type AvatarPiece,
  type AvatarColor,
  type AvatarStyle,
} from '../lib/avatar'
import { PIECE_SETS } from '../lib/themes'

interface DefaultAvatarProps {
  username: string
  piece?: AvatarPiece
  color?: AvatarColor
  pieceStyle?: AvatarStyle
  className?: string
}

export function DefaultAvatar({ username, piece, color, pieceStyle, className }: DefaultAvatarProps): React.ReactElement {
  const resolved =
    piece !== undefined && color !== undefined
      ? { piece, color, style: pieceStyle ?? 'alpha' }
      : resolveAvatarDefaults(username)

  const pieceKey = `${resolved.piece[0]}${resolved.piece[1].toUpperCase()}`
  const pieceSet = PIECE_SETS.find(s => s.id === resolved.style)
  const pieceUrl = pieceSet?.pieces[pieceKey] ?? AVATAR_PIECE_URLS[resolved.piece]

  return (
    <div
      className={cn('shrink-0 rounded-full overflow-hidden flex items-center justify-center', AVATAR_COLOR_BG_CLASSES[resolved.color], className)}
      aria-label={`${username}'s avatar`}
      role="img"
    >
      <img
        src={pieceUrl}
        alt=""
        aria-hidden="true"
        className="h-3/4 w-3/4 object-contain"
      />
    </div>
  )
}
