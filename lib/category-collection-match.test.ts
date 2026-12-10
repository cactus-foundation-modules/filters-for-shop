import { describe, expect, it } from 'vitest'
import {
  activeFilterKey,
  buildCategoryCollectionIndex,
  collectionCanonicalPath,
  collectionRedirectPath,
  matchCategoryCollection,
} from '@/modules/filters-for-shop/lib/category-collection-match'

// The index as the loader builds it: published, indexable, category-sourced
// collections only (draft and noindex never reach it - see the live test).
const index = buildCategoryCollectionIndex([
  { slug: 'black-office-chairs', sourceSlug: 'office-chairs', filters: [{ group: 'colour', filter: 'black' }] },
  {
    slug: 'grey-fabric-office-chairs',
    sourceSlug: 'office-chairs',
    filters: [{ group: 'colour', filter: 'grey' }, { group: 'upholstery', filter: 'fabric' }],
  },
  { slug: 'black-desks', sourceSlug: 'desks', filters: [{ group: 'colour', filter: 'black' }] },
  // Same filter set as black-office-chairs, listed later: never wins.
  { slug: 'black-office-chairs-again', sourceSlug: 'office-chairs', filters: [{ group: 'colour', filter: 'black' }] },
  // No filters: the bare category, never a match target.
  { slug: 'all-office-chairs', sourceSlug: 'office-chairs', filters: [] },
])

const match = (category: string, query: string) => matchCategoryCollection(index, category, new URLSearchParams(query))

describe('matchCategoryCollection', () => {
  it('matches an exact single filter', () => {
    expect(match('office-chairs', 'colour=black')).toBe('black-office-chairs')
  })

  it('matches an exact set of filters whatever the parameter order', () => {
    expect(match('office-chairs', 'colour=grey&upholstery=fabric')).toBe('grey-fabric-office-chairs')
    expect(match('office-chairs', 'upholstery=fabric&colour=grey')).toBe('grey-fabric-office-chairs')
  })

  it('leaves a superset alone', () => {
    expect(match('office-chairs', 'colour=black&price=100-250')).toBeNull()
    expect(match('office-chairs', 'colour=black,grey')).toBeNull()
    expect(match('office-chairs', 'colour=grey&upholstery=fabric&arms=fixed')).toBeNull()
  })

  it('leaves a subset alone', () => {
    expect(match('office-chairs', 'colour=grey')).toBeNull()
    expect(match('office-chairs', 'upholstery=fabric')).toBeNull()
  })

  it('ignores page, sort, view and tracking parameters when matching', () => {
    expect(match('office-chairs', 'colour=black&page=2')).toBe('black-office-chairs')
    expect(match('office-chairs', 'sort=price-asc&colour=black&view=list')).toBe('black-office-chairs')
    expect(match('office-chairs', 'utm_source=news&colour=black&gclid=abc&fbclid=def&UTM_Medium=x')).toBe('black-office-chairs')
  })

  it('does not match a collection sourced from a different category', () => {
    expect(match('desks', 'colour=black')).toBe('black-desks')
    expect(match('stools', 'colour=black')).toBeNull()
  })

  it('needs at least one active filter', () => {
    expect(match('office-chairs', '')).toBeNull()
    expect(match('office-chairs', 'page=3&sort=newest')).toBeNull()
    // An emptied group is nothing ticked.
    expect(match('office-chairs', 'colour=')).toBeNull()
  })

  it('folds repeats and spelling of the same set onto one key', () => {
    expect(activeFilterKey(new URLSearchParams('colour=black&colour=black'))).toBe(activeFilterKey(new URLSearchParams('colour=black')))
    expect(activeFilterKey(new URLSearchParams('colour=grey,black'))).toBe(activeFilterKey(new URLSearchParams('colour=black&colour=grey')))
    expect(match('office-chairs', 'colour=black,')).toBe('black-office-chairs')
  })
})

describe('collection addresses', () => {
  it('canonical keeps the page number and nothing else', () => {
    expect(collectionCanonicalPath('black-office-chairs', new URLSearchParams('colour=black&sort=newest'))).toBe('/black-office-chairs')
    expect(collectionCanonicalPath('black-office-chairs', new URLSearchParams('colour=black&page=3'))).toBe('/black-office-chairs?page=3')
    expect(collectionCanonicalPath('black-office-chairs', new URLSearchParams('colour=black&page=1'))).toBe('/black-office-chairs')
  })

  it('a redirect carries every non-filter parameter and drops the filters', () => {
    expect(collectionRedirectPath('black-office-chairs', new URLSearchParams('colour=black'))).toBe('/black-office-chairs')
    expect(collectionRedirectPath('black-office-chairs', new URLSearchParams('page=2&colour=black&sort=price-asc&utm_source=news')))
      .toBe('/black-office-chairs?page=2&sort=price-asc&utm_source=news')
  })
})
