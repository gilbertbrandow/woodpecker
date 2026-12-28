import type * as React from 'react'
import { Skeleton } from '../../components/ui/skeleton'
import { BoardSurface } from './BoardSurface'
import { BoardPageShell } from './BoardPageShell'
import { computeBoardSize, MOBILE_HEADER_SLOT_CLASS } from './boardPage.helpers'
import { noop } from '../../lib/noop'

const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1'
const EMPTY_DESTS = new Map<string, string[]>()

function BoardLoadingCenter({ boardSize }: { boardSize: number }): React.ReactElement {
  return (
    <div className="flex shrink-0 flex-col">
      {/* Placeholder for the mobile header (attempt banner / MobileOverviewMetaBar) */}
      {/* eslint-disable-next-line woodpecker/no-style-prop -- board size is computed from the viewport at runtime */}
      <div className={MOBILE_HEADER_SLOT_CLASS} style={{ width: boardSize }}>
        <Skeleton className="h-full w-full" />
      </div>
      {/* eslint-disable-next-line woodpecker/no-style-prop -- board size is computed from the viewport at runtime */}
      <div className="relative shrink-0" style={{ width: boardSize, height: boardSize }}>
        <BoardSurface
          boardKey={0}
          boardSize={boardSize}
          fen={EMPTY_FEN}
          orientation="white"
          dests={EMPTY_DESTS}
          lastMove={undefined}
          hintSquare={null}
          pendingPromotion={null}
          moveFeedback={{ result: null, square: null, visible: false }}
          onMove={noop}
          onPromotionSelect={noop}
          onPromotionCancel={noop}
        />
      </div>
      <div className="mt-3 h-6" />
    </div>
  )
}

function BoardSkeletonLeft(): React.ReactElement {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}

function BoardSkeletonRight(): React.ReactElement {
  return (
    <div className="flex flex-1 flex-col gap-2">
      <Skeleton className="flex-1" />
      <div className="mt-auto flex flex-col gap-3 pt-3">
        <div className="flex gap-3">
          <Skeleton className="h-9 flex-1" />
          <Skeleton className="h-9 flex-1" />
        </div>
        <Skeleton className="h-9 w-full" />
      </div>
    </div>
  )
}

function BoardSkeletonMobileExtras(): React.ReactElement {
  return (
    <>
      <div className="mt-3 flex flex-col gap-2 pb-3">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-9 w-full" />
      </div>
      {/* Skeleton for the Stats & history drawer button */}
      <Skeleton className="h-10 w-full" />
    </>
  )
}

export function BoardPageSkeleton({ boardSize: boardSizeProp }: { boardSize?: number }): React.ReactElement {
  const boardSize = boardSizeProp ?? computeBoardSize()
  return (
    <BoardPageShell
      boardSize={boardSize}
      left={<BoardSkeletonLeft />}
      center={<BoardLoadingCenter boardSize={boardSize} />}
      right={<BoardSkeletonRight />}
      mobileExtras={<BoardSkeletonMobileExtras />}
    />
  )
}
