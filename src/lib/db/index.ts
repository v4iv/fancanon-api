import type { Context, Next } from 'hono'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'

import * as schema from '@/lib/db/schema'

type DbEnv = {
  DIRECT_URL?: string
  DATABASE_URL?: string
  HYPERDRIVE?: { connectionString: string }
}

/** Resolves the Postgres connection string, preferring DIRECT_URL over pooled/Hyperdrive URLs. */
export function getConnectionString(env: DbEnv): string {
  const connectionString = env.DIRECT_URL || env.DATABASE_URL || env.HYPERDRIVE?.connectionString

  if (!connectionString) {
    throw new Error('Database connection string is not set')
  }

  return connectionString
}

function inferSslOption(connectionString: string): 'prefer' | undefined {
  try {
    const url = new URL(connectionString)
    if (url.searchParams.has('sslmode') || url.searchParams.has('ssl')) {
      return undefined
    }
    const host = url.hostname.toLowerCase()
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.hyperdrive.local')) {
      return undefined
    }
    return 'prefer'
  } catch {
    return undefined
  }
}

export function createPostgresClient(connectionString: string) {
  const ssl = inferSslOption(connectionString)

  return postgres(connectionString, {
    prepare: false, // Prevents prepare query caching issues across proxy layers
    max: 1,
    fetch_types: false, // Skip extra pg_type round-trips
    connect_timeout: 10,
    query_timeout: 8, // Fail fast in seconds instead of hitting Worker wallTime limits
    cancel_timeout: 2,
    idle_timeout: 5,
    ...(ssl ? { ssl } : {}),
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
  const databaseUrl = getConnectionString(c.env)

  if (!c.get('db')) {
    c.set('db', createDb(databaseUrl))
  }

  return next()
}

export { withDatabase }
