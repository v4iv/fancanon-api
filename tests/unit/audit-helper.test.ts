import { describe, expect, it, vi } from 'vitest'

import type { AuditLogRow } from '@/lib/db/d1/audit.schema'
import {
  appendAuditLog,
  canonicalStringify,
  computeAuditEntryHash,
  verifyAuditChain,
} from '@/lib/helpers/audit-helper'
import { app } from '@/index'

function createInMemoryAuditDb(rows: AuditLogRow[] = []) {
  const db = {
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        orderBy: vi.fn(() => {
          const orderedAsc = [...rows]
          const orderedDesc = [...rows].reverse()
          const result = Object.assign(Promise.resolve(orderedAsc), {
            limit: vi.fn(async (n: number) => orderedDesc.slice(0, n)),
          })
          return result
        }),
      })),
    })),
    insert: vi.fn(() => ({
      values: vi.fn((val: AuditLogRow) => ({
        returning: vi.fn(async () => {
          rows.push(val)
          return [val]
        }),
      })),
    })),
  }

  return db as never
}

describe('audit-helper & /internal/audit-logs', () => {
  it('canonicalStringify sorts object keys deterministically', () => {
    const a = canonicalStringify({ b: 2, a: { y: 1, x: 2 } })
    const b = canonicalStringify({ a: { x: 2, y: 1 }, b: 2 })
    expect(a).toBe(b)
  })

  it('appends chained entries and verifies an intact chain', async () => {
    const rows: AuditLogRow[] = []
    const db = createInMemoryAuditDb(rows)

    const first = await appendAuditLog(db, {
      actorId: 'mod_1',
      actorUsername: 'modone',
      actorRole: 'moderator',
      action: 'REPORT_CLAIMED',
      targetType: 'REPORT',
      targetId: 'rep_1',
      reportId: 'rep_1',
      beforeState: { status: 'PENDING', assignedToId: null },
      afterState: { status: 'REVIEWING', assignedToId: 'mod_1' },
    })

    const second = await appendAuditLog(db, {
      actorId: 'mod_1',
      actorUsername: 'modone',
      actorRole: 'moderator',
      action: 'REPORT_RESOLVED',
      targetType: 'REPORT',
      targetId: 'rep_1',
      reportId: 'rep_1',
      reason: 'Removed violating chapter',
      beforeState: { status: 'REVIEWING' },
      afterState: { status: 'RESOLVED' },
    })

    expect(first.prevHash).toBeNull()
    expect(second.prevHash).toBe(first.entryHash)
    expect(first.entryHash).toMatch(/^[0-9a-f]{64}$/)

    const check = await verifyAuditChain(db)
    expect(check).toEqual({ valid: true, checked: 2 })
  })

  it('detects tampering when an entry payload is modified', async () => {
    const rows: AuditLogRow[] = []
    const db = createInMemoryAuditDb(rows)

    await appendAuditLog(db, {
      actorId: 'mod_1',
      actorRole: 'moderator',
      action: 'USER_BANNED',
      targetType: 'USER',
      targetId: 'user_9',
      reason: 'Harassment',
    })

    const second = await appendAuditLog(db, {
      actorId: 'admin_1',
      actorRole: 'admin',
      action: 'USER_UNBANNED',
      targetType: 'USER',
      targetId: 'user_9',
      reason: 'Appeal accepted',
    })

    // Tamper with the first row's reason
    rows[0].reason = 'Tampered reason'

    const expectedSecondHash = await computeAuditEntryHash({
      id: second.id,
      actorId: second.actorId,
      actorUsername: second.actorUsername,
      actorRole: second.actorRole,
      action: second.action,
      targetType: second.targetType,
      targetId: second.targetId,
      reportId: second.reportId,
      reason: second.reason,
      beforeState: second.beforeState,
      afterState: second.afterState,
      metadata: second.metadata,
      prevHash: second.prevHash,
      createdAt: second.createdAt,
    })
    expect(second.entryHash).toBe(expectedSecondHash)

    const check = await verifyAuditChain(db)
    expect(check).toEqual({
      valid: false,
      checked: 1,
      brokenAtId: rows[0].id,
    })
  })

  it('rejects /internal/audit-logs requests without a valid bearer secret', async () => {
    const mockEnv = {
      ALLOWED_HOSTS: 'fancanon.com',
      AUDIT_API_SECRET: 'super-secret-token',
    } as never

    const unauth = await app.request('/internal/audit-logs', { method: 'GET' }, mockEnv)
    expect(unauth.status).toBe(401)

    const wrong = await app.request(
      '/internal/audit-logs',
      {
        method: 'GET',
        headers: { Authorization: 'Bearer wrong-token' },
      },
      mockEnv,
    )
    expect(wrong.status).toBe(401)

    const unconfigured = await app.request(
      '/internal/audit-logs',
      {
        method: 'GET',
        headers: { Authorization: 'Bearer super-secret-token' },
      },
      { ALLOWED_HOSTS: 'fancanon.com' } as never,
    )
    expect(unconfigured.status).toBe(503)
  })
})
