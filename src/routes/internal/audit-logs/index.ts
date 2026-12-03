import { Hono, type Context, type Next } from 'hono'
import { describeRoute, resolver, validator } from 'hono-openapi'
import { captureException } from '@sentry/hono/cloudflare'

import type { AppContext } from '@/types'
import {
  appendAuditLog,
  createAuditDb,
  queryAuditLogs,
  sha256Hex,
  verifyAuditChain,
} from '@/lib/helpers/audit-helper'
import {
  createAuditLogResponseSchema,
  createAuditLogSchema,
  listAuditLogsQuerySchema,
  listAuditLogsResponseSchema,
  verifyAuditChainResponseSchema,
  verifyAuditQuerySchema,
} from './schema'

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([sha256Hex(a), sha256Hex(b)])
  let diff = 0
  for (let i = 0; i < hashA.length; i++) {
    diff |= hashA.charCodeAt(i) ^ hashB.charCodeAt(i)
  }
  return diff === 0
}

async function requireAuditAuth(c: Context<AppContext>, next: Next) {
  const secret = c.env.AUDIT_API_SECRET
  if (!secret) {
    return c.json({ success: false, message: 'Audit service is not configured' }, 503)
  }

  const authHeader = c.req.header('authorization') ?? ''
  if (!authHeader.startsWith('Bearer ')) {
    return c.json({ success: false, message: 'Unauthorized' }, 401)
  }

  const token = authHeader.slice('Bearer '.length).trim()
  if (!token || !(await constantTimeEqual(token, secret))) {
    return c.json({ success: false, message: 'Unauthorized' }, 401)
  }

  await next()
}

const app = new Hono<AppContext>()

app.use('*', requireAuditAuth)

app.post(
  '/',
  describeRoute({
    description: 'Append an immutable moderator audit log entry to D1',
    responses: {
      201: {
        description: 'Audit log entry appended',
        content: {
          'application/json': { schema: resolver(createAuditLogResponseSchema) },
        },
      },
    },
  }),
  validator('json', createAuditLogSchema),
  async (c) => {
    const payload = c.req.valid('json')

    try {
      const db = createAuditDb(c.env.AUDIT_DB)
      const entry = await appendAuditLog(db, payload)
      return c.json({ success: true, entry }, 201)
    } catch (err) {
      captureException(err)
      return c.json({ success: false, message: 'Failed to append audit log' }, 500)
    }
  },
)

app.get(
  '/',
  describeRoute({
    description: 'Query immutable moderator audit log entries from D1',
    responses: {
      200: {
        description: 'Audit log entries fetched',
        content: {
          'application/json': { schema: resolver(listAuditLogsResponseSchema) },
        },
      },
    },
  }),
  validator('query', listAuditLogsQuerySchema),
  async (c) => {
    const filters = c.req.valid('query')

    try {
      const db = createAuditDb(c.env.AUDIT_DB)
      const result = await queryAuditLogs(db, filters)
      return c.json({ success: true, ...result }, 200)
    } catch (err) {
      captureException(err)
      return c.json({ success: false, message: 'Failed to query audit logs' }, 500)
    }
  },
)

app.get(
  '/verify',
  describeRoute({
    description: 'Verify SHA-256 hash chain integrity of the D1 audit log',
    responses: {
      200: {
        description: 'Verification result',
        content: {
          'application/json': { schema: resolver(verifyAuditChainResponseSchema) },
        },
      },
    },
  }),
  validator('query', verifyAuditQuerySchema),
  async (c) => {
    const { limit } = c.req.valid('query')

    try {
      const db = createAuditDb(c.env.AUDIT_DB)
      const result = await verifyAuditChain(db, limit)
      return c.json({ success: true, ...result }, 200)
    } catch (err) {
      captureException(err)
      return c.json({ success: false, message: 'Failed to verify audit chain' }, 500)
    }
  },
)

export { app as auditLogs }
