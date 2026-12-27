import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { rendersContent } from '../reactNode'

describe('rendersContent', () => {
  it('is false for nodes React renders as nothing', () => {
    expect(rendersContent(null)).toBe(false)
    expect(rendersContent(undefined)).toBe(false)
    expect(rendersContent(false)).toBe(false)
    expect(rendersContent(true)).toBe(false)
    expect(rendersContent('')).toBe(false)
  })

  it('is true for text, numbers including zero, and elements', () => {
    expect(rendersContent('x')).toBe(true)
    expect(rendersContent(0)).toBe(true)
    expect(rendersContent(createElement('span'))).toBe(true)
  })
})
