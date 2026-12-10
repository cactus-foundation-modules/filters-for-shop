import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildCategoryCollectionIndex } from '@/modules/filters-for-shop/lib/category-collection-match'

const snapshot = {
  index: buildCategoryCollectionIndex([
    { slug: 'black-office-chairs', sourceSlug: 'office-chairs', filters: [{ group: 'colour', filter: 'black' }] },
  ]),
  redirect: false,
}

vi.mock('@/modules/filters-for-shop/lib/db/category-collection-index', () => ({
  getCategoryCollectionSnapshot: async () => snapshot,
}))

import { filtersCategoryCanonical } from '@/modules/filters-for-shop/lib/category-canonical-provider'

const ask = (categorySlug: string, query: string) =>
  filtersCategoryCanonical.resolve({ categorySlug, searchParams: new URLSearchParams(query) })

describe('filtersCategoryCanonical', () => {
  beforeEach(() => {
    snapshot.redirect = false
  })

  it('with the setting off, only the canonical changes', async () => {
    expect(await ask('office-chairs', 'colour=black&page=2&sort=newest')).toEqual({
      canonicalPath: '/black-office-chairs?page=2',
      redirectTo: null,
    })
  })

  it('with the setting on, sends the shopper to the collection with page and sort', async () => {
    snapshot.redirect = true
    expect(await ask('office-chairs', 'colour=black&page=2&sort=newest')).toEqual({
      canonicalPath: '/black-office-chairs?page=2',
      redirectTo: '/black-office-chairs?page=2&sort=newest',
    })
  })

  it('declines when nothing matches, setting on or off', async () => {
    expect(await ask('office-chairs', 'colour=black&price=100-250')).toBeNull()
    snapshot.redirect = true
    expect(await ask('office-chairs', 'colour=grey')).toBeNull()
    expect(await ask('desks', 'colour=black')).toBeNull()
  })
})
