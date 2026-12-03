import { createId } from '@paralleldrive/cuid2'
import { and, asc, desc, eq, gte, lte, sql, type SQL } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'

import { auditLog, type AuditLogRow } from '@/lib/db/d1/audit.schema'

export function createAuditDb(d1: D1Database) {
  return drizzle(d1, { schema: { auditLog } })
}

export type AuditDatabase = ReturnType<typeof createAuditDb>

export interface AppendAuditLogInput {
  actorId: string
  actorUsername?: string | null
  actorRole: string
  action: string
  targetType: string
  targetId: string
  reportId?: string | null
  reason?: string | null
  beforeState?: Record<string, unknown> | null
  afterState?: Record<string, unknown> | null
  metadata?: Record<string, unknown> | null
}

export interface QueryAuditLogsFilters {
  actorId?: string
  action?: string
  targetType?: string
  targetId?: string
  reportId?: string
  from?: string
  to?: string
  limit?: number
  offset?: number
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue)
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
    const sorted: Record<string, unknown> = {}
    for (const [k, v] of entries) {
      sorted[k] = sortValue(v)
    }
    return sorted
  }
  return value
}

export function canonicalStringify(value: unknown): string {
  return JSON.stringify(sortValue(value))
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function computeAuditEntryHash(entry: {
  id: string
  actorId: string
  actorUsername: string | null
  actorRole: string
  action: string
  targetType: string
  targetId: string
  reportId: string | null
  reason: string | null
  beforeState: Record<string, unknown> | null
  afterState: Record<string, unknown> | null
  metadata: Record<string, unknown> | null
  prevHash: string | null
  createdAt: string
}): Promise<string> {
  return sha256Hex(canonicalStringify(entry))
}

export async function appendAuditLog(
  db: AuditDatabase,
  input: AppendAuditLogInput,
): Promise<AuditLogRow> {
  const [latest] = await db
    .select({ entryHash: auditLog.entryHash })
    .from(auditLog)
    .orderBy(desc(sql`rowid`))
    .limit(1)

  const id = createId()
  const createdAt = new Date().toISOString()
  const prevHash = latest?.entryHash ?? null

  const normalized = {
    id,
    actorId: input.actorId,
    actorUsername: input.actorUsername ?? null,
    actorRole: input.actorRole,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    reportId: input.reportId ?? null,
    reason: input.reason ?? null,
    beforeState: input.beforeState ?? null,
    afterState: input.afterState ?? null,
    metadata: input.metadata ?? null,
    prevHash,
    createdAt,
  }

  const entryHash = await computeAuditEntryHash(normalized)

  const [inserted] = await db
    .insert(auditLog)
    .values({
      ...normalized,
      entryHash,
    })
    .returning()

  return inserted
}

export async function queryAuditLogs(
  db: AuditDatabase,
  filters: QueryAuditLogsFilters = {},
): Promise<{ entries: AuditLogRow[]; total: number }> {
  const conditions: SQL[] = []

  if (filters.actorId) conditions.push(eq(auditLog.actorId, filters.actorId))
  if (filters.action) conditions.push(eq(auditLog.action, filters.action))
  if (filters.targetType) conditions.push(eq(auditLog.targetType, filters.targetType))
  if (filters.targetId) conditions.push(eq(auditLog.targetId, filters.targetId))
  if (filters.reportId) conditions.push(eq(auditLog.reportId, filters.reportId))
  if (filters.from) conditions.push(gte(auditLog.createdAt, filters.from))
  if (filters.to) conditions.push(lte(auditLog.createdAt, filters.to))

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100)
  const offset = Math.max(filters.offset ?? 0, 0)

  const [entries, countRows] = await Promise.all([
    db
      .select()
      .from(auditLog)
      .where(whereClause)
      .orderBy(desc(auditLog.createdAt), desc(sql`rowid`))
      .limit(limit)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)` })
      .from(auditLog)
      .where(whereClause),
  ])

  return {
    entries,
    total: Number(countRows[0]?.total ?? 0),
  }
}

export async function verifyAuditChain(
  db: AuditDatabase,
  limit?: number,
): Promise<{ valid: boolean; checked: number; brokenAtId?: string }> {
  const baseQuery = db
    .select()
    .from(auditLog)
    .orderBy(asc(sql`rowid`))

  const rows = limit ? await baseQuery.limit(limit) : await baseQuery

  let expectedPrevHash: string | null = null
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (row.prevHash !== expectedPrevHash) {
      return { valid: false, checked: i + 1, brokenAtId: row.id }
    }

    const expectedEntryHash = await computeAuditEntryHash({
      id: row.id,
      actorId: row.actorId,
      actorUsername: row.actorUsername ?? null,
      actorRole: row.actorRole,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      reportId: row.reportId ?? null,
      reason: row.reason ?? null,
      beforeState: row.beforeState ?? null,
      afterState: row.afterState ?? null,
      metadata: row.metadata ?? null,
      prevHash: row.prevHash ?? null,
      createdAt: row.createdAt,
    })

    if (row.entryHash !== expectedEntryHash) {
      return { valid: false, checked: i + 1, brokenAtId: row.id }
    }

    expectedPrevHash = row.entryHash
  }

  return { valid: true, checked: rows.length }
}
