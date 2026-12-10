import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Client } from 'pg'
import {
  connectionUri,
  createTestDatabase,
  createTestRole,
  dropStaleTestObjects,
  dropTestDatabase,
  dropTestRole,
  testServerFromEnv,
  type TestRole,
  type TestServer,
} from '@/lib/backup/test-database'

// The collection-match index's raw SQL, executed by a real Postgres: which
// collections may ever be named as a filtered category's canonical. Draft and
// noindex pages, pages sourced from anything but a category, and pages with no
// filters must never reach it; the owner's switch must read back; and an admin
// edit must show at once rather than after the minute's cache.
//
// Gated like the other live suites (RUN_LEDGER_GUARDS or RUN_FILTERS_SQL): it
// needs the OVH server, makes cactus_rt_* databases, and drops them afterwards.
const ENABLED = process.env.RUN_LEDGER_GUARDS === '1' || process.env.RUN_FILTERS_SQL === '1'
if (ENABLED) {
  try {
    ;(process as unknown as { loadEnvFile: (path: string) => void }).loadEnvFile('.env')
  } catch {
    // No .env - testServerFromEnv below fails the suite loudly rather than here.
  }
}
const suite = ENABLED ? describe : describe.skip

suite('filter collection index for category canonicals, against a real database', () => {
  let server: TestServer
  let role: TestRole
  let client: Client
  const databaseName = `cactus_rt_fltcanon_${process.pid}`
  const roleName = `cactus_rt_role_fltcanon_${process.pid}`

  let snapshotModule: typeof import('./category-collection-index')
  let collections: typeof import('./collections')
  let settings: typeof import('./settings')
  let provider: typeof import('../category-canonical-provider')

  beforeAll(async () => {
    server = testServerFromEnv()
    await dropStaleTestObjects(server)
    role = await createTestRole(server, roleName)
    await createTestDatabase(server, databaseName, role)

    const uri = connectionUri(server, databaseName, role)
    client = new Client({ connectionString: `${uri}&uselibpqcompat=true` })
    await client.connect()
    await client.query('CREATE EXTENSION IF NOT EXISTS pgcrypto')

    await client.query(readFileSync(join(process.cwd(), 'prisma', 'migrations', '20260626000000_init', 'migration.sql'), 'utf8'))
    for (const name of ['shop', 'shop-variations', 'filters-for-shop']) {
      const dir = join(process.cwd(), 'modules', name, 'migrations')
      for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
        await client.query(readFileSync(join(dir, file), 'utf8'))
      }
    }
    // 008 a second time, as an install that already has it would.
    await client.query(readFileSync(join(process.cwd(), 'modules', 'filters-for-shop', 'migrations', '008_redirect_to_collection.sql'), 'utf8'))

    process.env.DATABASE_URL = uri
    snapshotModule = await import('./category-collection-index')
    collections = await import('./collections')
    settings = await import('./settings')
    provider = await import('../category-canonical-provider')

    await client.query(`
      INSERT INTO "flt_groups" ("id","name","slug") VALUES ('g-colour','Colour','colour'),('g-uph','Upholstery','upholstery');
      INSERT INTO "flt_filters" ("id","group_id","label","slug") VALUES
        ('f-black','g-colour','Black','black'),('f-grey','g-colour','Grey','grey'),('f-fabric','g-uph','Fabric','fabric');
    `)
  }, 300_000)

  afterAll(async () => {
    await import('@/lib/db/prisma')
      .then((module) => module.prisma.$disconnect())
      .catch(() => undefined)
    await client?.end().catch(() => undefined)
    if (server) {
      await dropTestDatabase(server, databaseName).catch(() => undefined)
      await dropTestRole(server, roleName).catch(() => undefined)
    }
  }, 120_000)

  beforeEach(async () => {
    await client.query('DELETE FROM "flt_collections"')
    await client.query(`UPDATE "flt_settings" SET "redirect_to_collection" = false`)
    snapshotModule.invalidateCategoryCollectionIndex()
  })

  async function collection(slug: string, opts: { status?: string; noindex?: boolean; sourceType?: string; source?: string; filters: string[]; position?: number }): Promise<void> {
    await client.query(
      `INSERT INTO "flt_collections" ("id","name","slug","status","noindex","source_type","source_slug","position") VALUES ($1,$1,$1,$2,$3,$4,$5,$6)`,
      [slug, opts.status ?? 'PUBLISHED', opts.noindex ?? false, opts.sourceType ?? 'CATEGORY', opts.source ?? 'office-chairs', opts.position ?? 0],
    )
    for (const [i, f] of opts.filters.entries()) {
      await client.query(`INSERT INTO "flt_collection_filters" ("collection_id","filter_id","position") VALUES ($1,$2,$3)`, [slug, f, i])
    }
  }

  const ask = (category: string, query: string) => provider.filtersCategoryCanonical.resolve({ categorySlug: category, searchParams: new URLSearchParams(query) })

  it('names a published collection with exactly the active filters, in either parameter order', async () => {
    await collection('black-office-chairs', { filters: ['f-black'] })
    await collection('grey-fabric-office-chairs', { filters: ['f-fabric', 'f-grey'], position: 1 })
    expect(await ask('office-chairs', 'colour=black')).toEqual({ canonicalPath: '/black-office-chairs', redirectTo: null })
    expect(await ask('office-chairs', 'colour=grey&upholstery=fabric')).toMatchObject({ canonicalPath: '/grey-fabric-office-chairs' })
    expect(await ask('office-chairs', 'upholstery=fabric&colour=grey')).toMatchObject({ canonicalPath: '/grey-fabric-office-chairs' })
  })

  it('never names a draft, a noindex page, another category\'s page, a non-category page or one with no filters', async () => {
    await collection('draft-black', { status: 'DRAFT', filters: ['f-black'] })
    await collection('hidden-black', { noindex: true, filters: ['f-black'] })
    await collection('black-desks', { source: 'desks', filters: ['f-black'] })
    await collection('black-everything', { sourceType: 'ALL', source: 'office-chairs', filters: ['f-grey'] })
    await collection('all-office-chairs', { filters: [] })
    expect(await ask('office-chairs', 'colour=black')).toBeNull()
    expect(await ask('office-chairs', 'colour=grey')).toBeNull()
    expect(await ask('office-chairs', '')).toBeNull()
    expect(await ask('desks', 'colour=black')).toMatchObject({ canonicalPath: '/black-desks' })
  })

  it('reads the redirect switch, and an admin change shows at once', async () => {
    await collection('black-office-chairs', { filters: ['f-black'] })
    expect((await ask('office-chairs', 'colour=black&sort=newest'))?.redirectTo).toBeNull()

    await settings.updateSettings({ redirectToCollection: true })
    expect((await settings.getSettings()).redirectToCollection).toBe(true)
    expect(await ask('office-chairs', 'colour=black&sort=newest')).toEqual({
      canonicalPath: '/black-office-chairs',
      redirectTo: '/black-office-chairs?sort=newest',
    })

    // Unpublishing through the admin's own writer clears the cached index.
    await collections.updateCollection('black-office-chairs', { status: 'DRAFT' })
    expect(await ask('office-chairs', 'colour=black')).toBeNull()
  })
})
