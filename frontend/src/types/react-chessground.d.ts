declare module 'react-chessground' {
  import type { ComponentType, Ref } from 'react'
  import type { DrawShape } from 'chessground/draw'

  type Color = 'white' | 'black'

  export interface ReactChessgroundHandle {
    cg: { set: (config: { drawable?: { shapes?: DrawShape[] } }) => void }
  }

  export interface ReactChessgroundAutoShape {
    orig: string
    dest?: string
    brush?: string
  }

  export interface ReactChessgroundProps {
    ref?: Ref<ReactChessgroundHandle>
    width?: number
    height?: number
    fen?: string
    orientation?: Color
    turnColor?: Color
    coordinates?: boolean
    movable?: {
      color?: Color
      dests?: Map<string, string[]>
      showDests?: boolean
      free?: boolean
      events?: { after?: (orig: string, dest: string) => void }
    }
    draggable?: { showGhost?: boolean }
    lastMove?: string[]
    check?: Color | boolean
    animation?: { enabled?: boolean; duration?: number }
    highlight?: { lastMove?: boolean; check?: boolean }
    premovable?: { enabled?: boolean }
    drawable?: {
      enabled?: boolean
      visible?: boolean
      eraseOnClick?: boolean
      defaultSnapToValidMove?: boolean
      autoShapes?: ReactChessgroundAutoShape[]
      onChange?: (shapes: DrawShape[]) => void
    }
  }

  type ReactChessgroundComponent = ComponentType<ReactChessgroundProps>

  const ReactChessground: ReactChessgroundComponent | { default: ReactChessgroundComponent }
  export default ReactChessground
}
