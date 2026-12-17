import type { Context, Next } from 'hono'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'

import * as schema from '@/lib/db/schema'

export function createPostgresClient(connectionString: string) {
  return postgres(connectionString, {
    prepare: false, // Prevents prepare query caching issues across proxy layers
    max: 1,
    fetch_types: false, // Skip extra pg_type round-trips over Hyperdrive
    connect_timeout: 10,
    query_timeout: 15, // Fail fast in seconds instead of hitting Worker wallTime limits
    idle_timeout: 5,
  })
}

export function createDb(connectionString: string) {
  const client = createPostgresClient(connectionString)

  return drizzle(client, { schema })
}

export type Database = ReturnType<typeof createDb>

export async function closeDb(db: Database) {
  await db.$client?.end?.({ timeout: 5 }).catch(() => {})
}

function withDatabase(c: Context, next: Next) {
  const databaseUrl = c.env.HYPERDRIVE.connectionString

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set')
  }

  if (!c.get('db')) {
    c.set('db', createDb(databaseUrl))
  }

  return next()
}

export { withDatabase }
