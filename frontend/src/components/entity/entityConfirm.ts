import type { Concept } from '../ConceptIcon'

export type ConfirmKind = 'lock' | 'delete' | 'clear' | 'abort'

interface ConfirmCopy {
  title: (noun: string) => string
  description: (noun: string, name: string) => string
  action: string
  destructive: boolean
  done: (concept: Concept) => string
}

export const CONFIRM_COPY: Record<ConfirmKind, ConfirmCopy> = {
  lock: {
    title: (noun) => `Lock this ${noun}?`,
    description: (noun) => `Locking is permanent. After this, the ${noun} can no longer change.`,
    action: 'Lock',
    destructive: false,
    done: (concept) => `${concept} locked`,
  },
  delete: {
    title: (noun) => `Delete this ${noun}?`,
    description: (_noun, name) => `"${name}" is removed for good. This cannot be undone.`,
    action: 'Delete',
    destructive: true,
    done: (concept) => `${concept} deleted`,
  },
  clear: {
    title: () => 'Clear all puzzles?',
    description: (_noun, name) => `Every puzzle is removed from "${name}". The configuration stays, so you can fill a fresh set.`,
    action: 'Clear puzzles',
    destructive: true,
    done: () => 'Puzzles cleared',
  },
  abort: {
    title: (noun) => `Abort this ${noun}?`,
    description: (noun) => `This cannot be undone. Finished runs are kept, and the ${noun} is marked as aborted.`,
    action: 'Abort',
    destructive: true,
    done: (concept) => `${concept} aborted`,
  },
}
