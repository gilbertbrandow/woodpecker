import * as React from 'react'
import { useEffect, useCallback, useLayoutEffect } from 'react'
import { Chess } from 'chess.js'
import type { Api } from '@lichess-org/chessground/api'
import type { DrawShape } from '@lichess-org/chessground/draw'
import { Check, X } from 'lucide-react'
import { Chessground } from './Chessground'
import { isBoardKey, toBoardKeys, toDests } from './chessgroundKeys'
import { snapBoardSize, type Orientation, type PendingPromotion, type MoveFeedbackResult } from './boardPage.helpers'
import { resolvePieceSet } from '../../lib/themes'
import { cn } from '../../lib/utils'

type CheckColor = 'white' | 'black' | false


const SQUARE_LEFT_CLASSES = ['left-0', 'left-[12.5%]', 'left-[25%]', 'left-[37.5%]', 'left-[50%]', 'left-[62.5%]', 'left-[75%]', 'left-[87.5%]'] as const
const SQUARE_TOP_CLASSES = ['top-0', 'top-[12.5%]', 'top-[25%]', 'top-[37.5%]', 'top-[50%]', 'top-[62.5%]', 'top-[75%]', 'top-[87.5%]'] as const

interface PromotionPickerProps {
  pending: PendingPromotion
  orientation: Orientation
  pieceUrls: Record<string, string>
  onSelect: (piece: 'q' | 'r' | 'b' | 'n') => void
  onCancel: () => void
}

function PromotionPicker({ pending, orientation, pieceUrls, onSelect, onCancel }: PromotionPickerProps): React.ReactElement {
  const fileIndex = pending.dest.charCodeAt(0) - 97
  const colIndex = orientation === 'white' ? fileIndex : 7 - fileIndex
  const colorPrefix = orientation === 'white' ? 'w' : 'b'

  useEffect(() => {
    const handler = (e: KeyboardEvent): void => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', handler)
    return () => { window.removeEventListener('keydown', handler); }
  }, [onCancel])

  const pieces: { piece: 'q' | 'r' | 'b' | 'n'; label: string; pieceKey: string }[] = [
    { piece: 'q', label: 'Queen', pieceKey: `${colorPrefix}Q` },
    { piece: 'r', label: 'Rook', pieceKey: `${colorPrefix}R` },
    { piece: 'b', label: 'Bishop', pieceKey: `${colorPrefix}B` },
    { piece: 'n', label: 'Knight', pieceKey: `${colorPrefix}N` },
  ]

  return (
    <div
      role="presentation"
      className="absolute inset-0 z-10 bg-background/70"
      onClick={(e) => { if (e.target === e.currentTarget) onCancel() }}
      onContextMenu={(e) => { e.preventDefault(); onCancel() }}
    >
      <div
        className={cn('absolute top-0 flex h-1/2 w-[12.5%] flex-col', SQUARE_LEFT_CLASSES[colIndex])}
      >
        {pieces.map(({ piece, label, pieceKey }) => (
          <button
            key={piece}
            type="button"
            className="promotion-square flex h-1/4 w-full shrink-0 items-center justify-center"
            onClick={() => { onSelect(piece); }}
          >
            {pieceUrls[pieceKey] ? (
              <img
                src={pieceUrls[pieceKey]}
                alt={label}
                draggable={false}
                className="h-full w-full"
              />
            ) : (
              <span className="text-sm font-semibold">{piece.toUpperCase()}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

interface MoveFeedbackBadgeProps {
  result: MoveFeedbackResult
  square: string
  orientation: Orientation
}

function MoveFeedbackBadge({ result, square, orientation }: MoveFeedbackBadgeProps): React.ReactElement | null {
  if (square.length !== 2) return null

  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1])
  if (Number.isNaN(rank) || file < 0 || file > 7 || rank < 1 || rank > 8) return null

  const col = orientation === 'white' ? file : 7 - file
  const row = orientation === 'white' ? 8 - rank : rank - 1
  const isCorrect = result === 'correct'

  return (
    <div
      className={cn('pointer-events-none absolute z-20 h-[12.5%] w-[12.5%]', SQUARE_LEFT_CLASSES[col], SQUARE_TOP_CLASSES[row])}
    >
      <div
        className={`absolute right-[6%] top-[6%] flex h-[38%] w-[38%] items-center justify-center rounded-full border shadow-sm ${
          isCorrect
            ? 'border-emerald-300/90 bg-emerald-500/85 text-white'
            : 'border-red-300/90 bg-red-500/85 text-white'
        }`}
      >
        {isCorrect ? <Check className="h-[65%] w-[65%]" strokeWidth={3} /> : <X className="h-[65%] w-[65%]" strokeWidth={3} />}
      </div>
    </div>
  )
}

export interface BoardSurfaceProps {
  boardKey: number
  boardSize: number
  fen: string
  orientation: Orientation
  dests: Map<string, string[]>
  lastMove: [string, string] | undefined
  hintSquare: string | null
  pendingPromotion: PendingPromotion | null
  pieceSetId?: string
  moveFeedback: {
    result: MoveFeedbackResult | null
    square: string | null
    visible: boolean
  }
  animationEnabled?: boolean
  animationDuration?: number
  onMove: (orig: string, dest: string) => void
  onPromotionSelect: (piece: 'q' | 'r' | 'b' | 'n') => void
  onPromotionCancel: () => void
}

export function BoardSurface({
  boardKey,
  boardSize,
  fen,
  orientation,
  dests,
  lastMove,
  hintSquare,
  pendingPromotion,
  pieceSetId,
  moveFeedback,
  animationEnabled = true,
  animationDuration = 150,
  onMove,
  onPromotionSelect,
  onPromotionCancel,
}: BoardSurfaceProps): React.ReactElement {
  const pieceUrls = React.useMemo(() => resolvePieceSet(pieceSetId ?? '').pieces, [pieceSetId])
  const cgRef = React.useRef<Api | null>(null)
  const drawnShapesRef = React.useRef<DrawShape[]>([])
  const prevBoardKeyRef = React.useRef(boardKey)
  const prevFenRef = React.useRef(fen)

  const handleDrawableChange = useCallback((shapes: DrawShape[]) => {
    drawnShapesRef.current = shapes
  }, [])

  useLayoutEffect(() => {
    if (prevBoardKeyRef.current !== boardKey || prevFenRef.current !== fen) {
      prevBoardKeyRef.current = boardKey
      prevFenRef.current = fen
      drawnShapesRef.current = []
    }
    cgRef.current?.set({ drawable: { shapes: drawnShapesRef.current } })
  })

  const check = React.useMemo((): CheckColor => {
    try {
      const chess = new Chess(fen)
      if (!chess.inCheck()) return false
      return chess.turn() === 'w' ? 'white' : 'black'
    } catch {
      return false
    }
  }, [fen])

  const renderedSize = snapBoardSize(boardSize, window.devicePixelRatio)

  return (
    // eslint-disable-next-line woodpecker/no-style-prop -- board size is computed from the viewport at runtime
    <div className="chess-board-container relative shrink-0" style={{ width: renderedSize, height: renderedSize }}>
      <Chessground
        key={boardKey}
        apiRef={cgRef}
        config={{
          fen,
          orientation,
          turnColor: orientation,
          coordinates: true,
          movable: {
            color: orientation,
            dests: toDests(dests),
            showDests: true,
            free: false,
            events: { after: onMove },
          },
          draggable: { showGhost: true },
          lastMove: lastMove ? toBoardKeys(lastMove) : undefined,
          check,
          animation: { enabled: animationEnabled, duration: animationDuration },
          highlight: { lastMove: true, check: true },
          premovable: { enabled: false },
          drawable: {
            enabled: true,
            visible: true,
            eraseOnMovablePieceClick: false,
            defaultSnapToValidMove: false,
            autoShapes: hintSquare !== null && isBoardKey(hintSquare) ? [{ orig: hintSquare, brush: 'yellow' }] : [],
            onChange: handleDrawableChange,
          },
        }}
      />
      {pendingPromotion && (
        <PromotionPicker
          pending={pendingPromotion}
          orientation={orientation}
          pieceUrls={pieceUrls}
          onSelect={onPromotionSelect}
          onCancel={onPromotionCancel}
        />
      )}
      {moveFeedback.visible && moveFeedback.result && moveFeedback.square && (
        <MoveFeedbackBadge
          result={moveFeedback.result}
          square={moveFeedback.square}
          orientation={orientation}
        />
      )}
    </div>
  )
}
