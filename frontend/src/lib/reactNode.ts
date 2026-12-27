import type * as React from 'react'

export function rendersContent(node: React.ReactNode): boolean {
  return node !== null && node !== undefined && typeof node !== 'boolean' && node !== ''
}
