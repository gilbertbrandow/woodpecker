import { describe, it, expect } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { BoardSurface } from '../BoardSurface'
import type { Orientation } from '../boardPage.helpers'
import { noop } from '../../../lib/noop'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const WHITE_IN_CHECK_FEN = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
const NO_FEEDBACK = { result: null, square: null, visible: false }

interface BoardProps {
  boardKey?: number
  fen?: string
  orientation?: Orientation
  hintSquare?: string | null
}

function Board({ boardKey = 1, fen = START_FEN, orientation = 'white', hintSquare = null }: BoardProps): React.ReactElement {
  return (
    <BoardSurface
      boardKey={boardKey}
      boardSize={400}
      fen={fen}
      orientation={orientation}
      dests={new Map([['e2', ['e3', 'e4']]])}
      lastMove={undefined}
      hintSquare={hintSquare}
      pendingPromotion={null}
      moveFeedback={NO_FEEDBACK}
      animationEnabled={false}
      onMove={noop}
      onPromotionSelect={noop}
      onPromotionCancel={noop}
    />
  )
}

type KeyedElement = HTMLElement & { cgKey?: string }

function visibleSquares(container: HTMLElement, className: string): string[] {
  return Array.from(container.querySelectorAll<KeyedElement>(`square.${className}`))
    .filter(el => el.style.display !== 'none')
    .map(el => el.cgKey ?? '')
    .sort()
}

function coordTexts(container: HTMLElement, kind: 'ranks' | 'files'): string[] {
  return Array.from(container.querySelectorAll(`coords.${kind} coord`)).map(el => el.textContent)
}

function shapeHashes(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('svg.cg-shapes g[cgHash]')).map(el => el.getAttribute('cgHash') ?? '')
}

describe('BoardSurface on chessground', () => {
  it('renders every piece with the type and colour classes the piece-set theme targets', async () => {
    const { container } = render(<Board />)
    await waitFor(() => { expect(container.querySelectorAll('cg-board piece')).toHaveLength(32); })

    expect(container.querySelectorAll('piece.pawn.white')).toHaveLength(8)
    expect(container.querySelectorAll('piece.king.black')).toHaveLength(1)
    expect(container.querySelectorAll('piece.knight.white')).toHaveLength(2)
  })

  it('keeps the coordinate order the alternating coordinate colours rely on', async () => {
    const { container } = render(<Board />)
    await waitFor(() => { expect(coordTexts(container, 'files')).toHaveLength(8); })

    expect(coordTexts(container, 'ranks')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8'])
    expect(coordTexts(container, 'files')).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    expect(container.querySelector('.cg-wrap')).toHaveClass('orientation-white')
  })

  it('flips the board and its coordinates for the black side', async () => {
    const { container } = render(<Board orientation="black" />)
    await waitFor(() => { expect(container.querySelector('.cg-wrap')).toHaveClass('orientation-black'); })

    expect(container.querySelector('coords.ranks')).toHaveClass('black')
    expect(container.querySelector('coords.files')).toHaveClass('black')
  })

  it('marks the king in check', async () => {
    const { container } = render(<Board fen={WHITE_IN_CHECK_FEN} />)
    await waitFor(() => { expect(visibleSquares(container, 'check')).toEqual(['e1']); })
  })

  it('clears the check mark when the next position has no check', async () => {
    const { container, rerender } = render(<Board fen={WHITE_IN_CHECK_FEN} />)
    await waitFor(() => { expect(visibleSquares(container, 'check')).toEqual(['e1']); })

    rerender(<Board fen={START_FEN} />)
    await waitFor(() => { expect(visibleSquares(container, 'check')).toEqual([]); })
  })

  it('draws the hint marker on the hint square and removes it again', async () => {
    const { container, rerender } = render(<Board hintSquare="e2" />)
    await waitFor(() => { expect(shapeHashes(container).some(hash => hash.includes('e2') && hash.includes('yellow'))).toBe(true); })

    rerender(<Board hintSquare={null} />)
    await waitFor(() => { expect(shapeHashes(container)).toEqual([]); })
  })

  it('ignores a hint that is not a board square', async () => {
    const { container } = render(<Board hintSquare="z9" />)
    await waitFor(() => { expect(container.querySelectorAll('cg-board piece')).toHaveLength(32); })

    expect(shapeHashes(container)).toEqual([])
  })

  it('replaces the board instead of stacking a second one when the board key changes', async () => {
    const { container, rerender } = render(<Board boardKey={1} />)
    await waitFor(() => { expect(container.querySelectorAll('cg-board')).toHaveLength(1); })

    rerender(<Board boardKey={2} fen={WHITE_IN_CHECK_FEN} />)
    await waitFor(() => { expect(visibleSquares(container, 'check')).toEqual(['e1']); })
    expect(container.querySelectorAll('cg-board')).toHaveLength(1)
  })

  it('removes the board from the page on unmount', async () => {
    const { container, unmount } = render(<Board />)
    await waitFor(() => { expect(container.querySelectorAll('cg-board')).toHaveLength(1); })

    unmount()
    expect(container.querySelector('cg-board')).toBeNull()
  })
})
