import type * as React from 'react'
import { BoardSurface } from './BoardSurface'
import { BoardResizeHandle } from './BoardResizeHandle'
import { SessionAttemptStrip } from '../../components/SessionAttemptStrip'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip'
import type { BoardSurfaceProps } from './BoardSurface'
import type { BoardState, BoardPageActions } from './useBoardPageController'
import type { SessionAttemptHistoryItem } from '../../context/solveSession'
import { rendersContent } from '../../lib/reactNode'
import { MOBILE_HEADER_SLOT_CLASS } from './boardPage.helpers'

interface BoardCenterColumnProps {
  board: BoardState
  actions: BoardPageActions
  attemptHistory: SessionAttemptHistoryItem[]
  runId: string
  activeAttemptId?: number | null
  stripInteractive?: boolean
  pulseActive?: boolean
  boardAnimationEnabled?: boolean
  mobileHeader?: React.ReactNode
  mobileExtras?: React.ReactNode
  timerBar?: { leftPct: number; color: string; tooltipText: string } | null
  overlay?: React.ReactNode
  spectateLabel?: React.ReactNode
  pieceSetId?: string
  animationDuration?: number
}

export function BoardCenterColumn({
  board,
  actions,
  attemptHistory,
  runId,
  activeAttemptId,
  stripInteractive = true,
  pulseActive = false,
  boardAnimationEnabled = true,
  mobileHeader,
  mobileExtras,
  timerBar,
  overlay,
  spectateLabel,
  pieceSetId,
  animationDuration,
}: BoardCenterColumnProps): React.ReactElement {
  const boardSurfaceProps: BoardSurfaceProps = {
    boardKey: board.boardKey,
    boardSize: board.boardSize,
    fen: board.fen,
    orientation: board.orientation,
    dests: board.dests,
    lastMove: board.lastMove,
    hintSquare: board.hintSquare,
    pendingPromotion: board.pendingPromotion,
    pieceSetId,
    moveFeedback: board.moveFeedback,
    animationEnabled: boardAnimationEnabled,
    animationDuration,
    onMove: actions.handleUserMove,
    onPromotionSelect: actions.onPromotionPieceSelected,
    onPromotionCancel: actions.onPromotionCancel,
  }

  return (
    // eslint-disable-next-line woodpecker/no-style-prop -- board size is computed from the viewport at runtime
    <div className="flex shrink-0 flex-col" style={{ width: board.boardSize }}>
      {/* eslint-disable-next-line woodpecker/no-style-prop -- board size is computed from the viewport at runtime */}
      <div className={MOBILE_HEADER_SLOT_CLASS} style={{ width: board.boardSize }}>
        {mobileHeader}
      </div>
      {/* eslint-disable-next-line woodpecker/no-style-prop -- board size is computed from the viewport at runtime */}
      <div className="relative shrink-0" style={{ width: board.boardSize }}>
        {rendersContent(spectateLabel) && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex -translate-y-1/2 justify-center">
            <div className="pointer-events-auto">{spectateLabel}</div>
          </div>
        )}
        {timerBar && (
          <Tooltip delayDuration={100}>
            <TooltipTrigger asChild>
              <div className="absolute inset-x-0 bottom-[calc(100%-3px)] h-3 cursor-default overflow-hidden rounded-t-[4px]">
                <div
                  className="ml-auto h-full rounded-l-[4px] transition-[width,background-color] duration-100 ease-linear"
                  // eslint-disable-next-line woodpecker/no-style-prop -- width and color track the live solve timer
                  style={{ width: `${timerBar.leftPct}%`, backgroundColor: timerBar.color }}
                />
              </div>
            </TooltipTrigger>
            <TooltipContent>{timerBar.tooltipText}</TooltipContent>
          </Tooltip>
        )}
        <BoardSurface {...boardSurfaceProps} />
        {overlay}
        <BoardResizeHandle boardSize={board.boardSize} onResize={actions.resizeBoard} onCommit={actions.commitBoardResize} />
      </div>
      <div className="mt-3 flex h-6 items-center gap-2">
        <div className="min-w-0 flex-1">
          <SessionAttemptStrip items={attemptHistory} runId={runId} activeAttemptId={activeAttemptId} interactive={stripInteractive} pulseActive={pulseActive} noMargin />
        </div>
      </div>
      {rendersContent(mobileExtras) && (
        <div className="lg:hidden">
          {mobileExtras}
        </div>
      )}
    </div>
  )
}
