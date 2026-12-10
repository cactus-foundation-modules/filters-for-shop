// The `shop.category-canonical` provider. Shop asks whether a category page's
// active filters name a page this module publishes; this answers with the
// filter collection whose filters are EXACTLY those, on that category, if one
// is PUBLISHED and indexable (lib/category-collection-match.ts says why exact).
//
// On a match the collection's own address becomes the category page's
// canonical, on the same page number. With the "Send shoppers to the matching
// collection page" setting on, the shopper is sent there too, carrying the
// page, sort and any tracking tags. No match, and shop keeps the bare category.
//
// Only this direction. A collection page keeps its own self-referencing
// canonical (app/root/[slug]/page.tsx), and ticking more filters there changes
// nothing about it.
//
// Server-safe: runs inside shop's generateMetadata and page render, reading a
// per-instance cached index (lib/db/category-collection-index.ts).
import type { ShopCategoryCanonicalProvider } from '@/modules/shop/lib/category-canonical'
import { getCategoryCollectionSnapshot } from '@/modules/filters-for-shop/lib/db/category-collection-index'
import {
  collectionCanonicalPath,
  collectionRedirectPath,
  matchCategoryCollection,
} from '@/modules/filters-for-shop/lib/category-collection-match'

export const filtersCategoryCanonical: ShopCategoryCanonicalProvider = {
  async resolve({ categorySlug, searchParams }) {
    const { index, redirect } = await getCategoryCollectionSnapshot()
    const collection = matchCategoryCollection(index, categorySlug, searchParams)
    if (!collection) return null
    return {
      canonicalPath: collectionCanonicalPath(collection, searchParams),
      redirectTo: redirect ? collectionRedirectPath(collection, searchParams) : null,
    }
  },
}
