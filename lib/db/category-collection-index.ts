import { prisma } from '@/lib/db/prisma'
import {
  buildCategoryCollectionIndex,
  type CategoryCollectionEntry,
  type CategoryCollectionIndex,
} from '@/modules/filters-for-shop/lib/category-collection-match'

// Every published, indexable, category-sourced collection with its filter set,
// plus the "send shoppers there" switch: what the category canonical provider
// reads on every filtered category view.
//
// Cached per instance for a minute, the same way lib/db/matching.ts caches
// filter matches: a few hundred rows that change only when the owner edits a
// collection, a filter or the settings, each of which clears it (see the
// invalidate calls in collections.ts, filters.ts and settings.ts). A request
// arriving while a load is in flight shares it; a failed load is not kept.

export type CategoryCollectionSnapshot = {
  index: CategoryCollectionIndex
  redirect: boolean
}

const TTL_MS = 60_000
let cached: { at: number; value: Promise<CategoryCollectionSnapshot> } | null = null

export function invalidateCategoryCollectionIndex(): void {
  cached = null
}

export async function getCategoryCollectionSnapshot(): Promise<CategoryCollectionSnapshot> {
  const now = Date.now()
  if (cached && now - cached.at < TTL_MS) return cached.value
  const value = load()
  const entry = { at: now, value }
  cached = entry
  value.catch(() => {
    if (cached === entry) cached = null
  })
  return value
}

async function load(): Promise<CategoryCollectionSnapshot> {
  const [rows, settings] = await Promise.all([
    prisma.$queryRaw<Array<{ slug: string; source_slug: string; group_slug: string; filter_slug: string }>>`
      SELECT c."slug", c."source_slug", g."slug" AS "group_slug", f."slug" AS "filter_slug"
      FROM "flt_collections" c
      JOIN "flt_collection_filters" cf ON cf."collection_id" = c."id"
      JOIN "flt_filters" f ON f."id" = cf."filter_id"
      JOIN "flt_groups" g ON g."id" = f."group_id"
      WHERE c."status" = 'PUBLISHED' AND c."noindex" = false
        AND c."source_type" = 'CATEGORY' AND c."source_slug" IS NOT NULL
      ORDER BY c."position", c."slug", cf."position"
    `,
    prisma.$queryRaw<Array<Record<string, unknown>>>`SELECT * FROM "flt_settings" WHERE "id" = 'singleton' LIMIT 1`,
  ])

  const bySlug = new Map<string, CategoryCollectionEntry & { filters: Array<{ group: string; filter: string }> }>()
  for (const row of rows) {
    const entry = bySlug.get(row.slug) ?? { slug: row.slug, sourceSlug: row.source_slug, filters: [] }
    entry.filters.push({ group: row.group_slug, filter: row.filter_slug })
    bySlug.set(row.slug, entry)
  }
  return {
    index: buildCategoryCollectionIndex([...bySlug.values()]),
    // Undefined until migration 008 has run on this install: off.
    redirect: settings[0]?.redirect_to_collection === true,
  }
}
