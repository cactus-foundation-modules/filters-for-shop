// Does this filtered category page show exactly what a published filter
// collection shows?
//
// /shop/categories/office-chairs?colour=black and /black-office-chairs (a
// collection sourced from office-chairs with the one filter Black) list the
// same products. Left alone, the filtered category named the bare category as
// its canonical while the collection, in the sitemap, named itself: two
// indexable-looking pages carrying one list, and the wrong one called the main
// page. When the active filters are EXACTLY a collection's filters, the
// category page now names the collection instead (and, if the owner asks,
// sends the shopper there).
//
// Exact means exact. A superset (Black plus a price band) is a narrower list
// than the collection; a subset is a wider one. Either way the bare category
// stays the canonical, as it always has.
//
// The query string is read the way the filter panel writes it (lib/preselect.ts
// selectionFromParams): one parameter per filter group, named by the group's
// slug, holding a comma-separated list of filter slugs. Parameter order, value
// order and repeats do not matter. Parameters that never define a collection -
// the page, the sort, the view, tracking tags - are left out of the comparison
// and carried along on a redirect.
//
// Pure, so every case is testable without a database.
import { pageFromParams, withPageParam } from '@/modules/shop/lib/page-href'

/** Parameters that never pick products, so never take part in a match. */
const IGNORED_PARAMS = new Set(['page', 'sort', 'view', 'gclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid', 'dclid', 'mc_cid', 'mc_eid'])

export function isIgnoredParam(key: string): boolean {
  const k = key.toLowerCase()
  return IGNORED_PARAMS.has(k) || k.startsWith('utm_')
}

/** One collection as the matcher needs it: where it lives, what it is sourced
 *  from, and the (group slug, filter slug) pairs it arrives with. */
export type CategoryCollectionEntry = {
  slug: string
  sourceSlug: string
  filters: ReadonlyArray<{ group: string; filter: string }>
}

/** category slug -> (filter-set key -> collection slug). */
export type CategoryCollectionIndex = Map<string, Map<string, string>>

function tokenKey(tokens: Iterable<string>): string {
  return [...new Set(tokens)].sort().join('&')
}

function token(group: string, filter: string): string {
  return `${encodeURIComponent(group)}=${encodeURIComponent(filter)}`
}

/** The filter-set key of the request's active filters, or null when none are
 *  active (a bare or merely paged/sorted category has nothing to match). */
export function activeFilterKey(params: URLSearchParams): string | null {
  const tokens: string[] = []
  for (const [key, value] of params) {
    if (isIgnoredParam(key)) continue
    // `?colour=` is a group deliberately emptied: nothing ticked in it.
    for (const part of value.split(',')) {
      const filter = part.trim()
      if (filter) tokens.push(token(key, filter))
    }
  }
  return tokens.length > 0 ? tokenKey(tokens) : null
}

/** Index published collections by source category and filter set. Entries come
 *  in the owner's order, so where two collections share a filter set the one
 *  listed first wins - the same one the collections list shows first. */
export function buildCategoryCollectionIndex(entries: ReadonlyArray<CategoryCollectionEntry>): CategoryCollectionIndex {
  const index: CategoryCollectionIndex = new Map()
  for (const entry of entries) {
    if (entry.filters.length === 0) continue
    const key = tokenKey(entry.filters.map((f) => token(f.group, f.filter)))
    const forCategory = index.get(entry.sourceSlug) ?? new Map<string, string>()
    if (!forCategory.has(key)) forCategory.set(key, entry.slug)
    index.set(entry.sourceSlug, forCategory)
  }
  return index
}

/** The collection whose filters are exactly this request's, on this category. */
export function matchCategoryCollection(
  index: CategoryCollectionIndex,
  categorySlug: string,
  params: URLSearchParams,
): string | null {
  const forCategory = index.get(categorySlug)
  if (!forCategory) return null
  const key = activeFilterKey(params)
  if (!key) return null
  return forCategory.get(key) ?? null
}

/** The collection's canonical for this request: its own address, on the same
 *  page. Collections paginate with the same `?page=` and canonical each page to
 *  itself (app/root/[slug]/page.tsx), so page 3 of the filtered category is
 *  page 3 of the collection. */
export function collectionCanonicalPath(collectionSlug: string, params: URLSearchParams): string {
  return `/${collectionSlug}${withPageParam('', pageFromParams(params))}`
}

/** Where a redirect lands: the collection, carrying every parameter that is
 *  not a filter (page, sort, view, tracking tags) exactly as it arrived. */
export function collectionRedirectPath(collectionSlug: string, params: URLSearchParams): string {
  const kept = new URLSearchParams()
  for (const [key, value] of params) if (isIgnoredParam(key)) kept.append(key, value)
  const qs = kept.toString()
  return `/${collectionSlug}${qs ? `?${qs}` : ''}`
}
