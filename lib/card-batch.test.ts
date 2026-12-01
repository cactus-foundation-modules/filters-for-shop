import { describe, expect, it } from 'vitest'
import { nextCardBatch } from '@/modules/filters-for-shop/lib/card-batch'

const ids = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `p${from + i}`)

describe('nextCardBatch', () => {
  it('asks for the first unloaded ids in window order, capped at the page size', () => {
    expect(nextCardBatch(ids(0, 10), new Set(['p0', 'p2']), new Set(), 3)).toEqual(['p1', 'p3', 'p4'])
  })

  it('never asks again for ids already in flight when the window grows', () => {
    // A sorted page: nothing in the opening window was server-rendered, so the
    // first batch is p0-p23. The window grows to 48 before it lands.
    const first = nextCardBatch(ids(0, 24), new Set(), new Set(), 24)
    expect(first).toEqual(ids(0, 24))
    const second = nextCardBatch(ids(0, 48), new Set(), new Set(first), 24)
    expect(second).toEqual(ids(24, 48))
    expect(second.some((id) => first.includes(id))).toBe(false)
  })

  it('asks for nothing while the whole window is loaded or on its way', () => {
    expect(nextCardBatch(ids(0, 4), new Set(['p0', 'p1']), new Set(['p2', 'p3']), 24)).toEqual([])
  })

  it('treats a nonsense page size as one', () => {
    expect(nextCardBatch(ids(0, 4), new Set(), new Set(), Number.NaN)).toEqual(['p0'])
  })
})
