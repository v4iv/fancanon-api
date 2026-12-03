import * as v from 'valibot'

export const AUDIT_TARGET_TYPES = [
  'REPORT',
  'STORY',
  'CHAPTER',
  'COMMENT',
  'USER',
  'TAG',
  'FANDOM',
  'BADGE',
] as const

export const AUDIT_ACTIONS = [
  'REPORT_CLAIMED',
  'REPORT_PRIORITY_CHANGED',
  'REPORT_RESOLVED',
  'REPORT_REJECTED',
  'REPORT_APPEALED',
  'STORY_HIDDEN',
  'STORY_UNHIDDEN',
  'STORY_DELETED',
  'STORY_METADATA_EDITED',
  'CHAPTER_HIDDEN',
  'CHAPTER_UNHIDDEN',
  'CHAPTER_DELETED',
  'COMMENT_DELETED',
  'USER_BANNED',
  'USER_UNBANNED',
  'USER_ROLE_CHANGED',
  'TAG_CREATED',
  'TAG_UPDATED',
  'TAG_MERGED',
  'TAG_WRANGLED',
  'TAG_DELETED',
  'FANDOM_CREATED',
  'FANDOM_UPDATED',
  'FANDOM_MERGED',
  'FANDOM_DELETED',
  'BADGE_CREATED',
  'BADGE_UPDATED',
  'BADGE_AWARDED',
  'BADGE_REVOKED',
  'BADGE_DELETED',
] as const

const jsonRecordSchema = v.nullable(v.record(v.string(), v.unknown()))

export const createAuditLogSchema = v.object({
  actorId: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  actorUsername: v.optional(v.nullable(v.string())),
  actorRole: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  action: v.picklist(AUDIT_ACTIONS),
  targetType: v.picklist(AUDIT_TARGET_TYPES),
  targetId: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  reportId: v.optional(v.nullable(v.string())),
  reason: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(2000)))),
  beforeState: v.optional(jsonRecordSchema),
  afterState: v.optional(jsonRecordSchema),
  metadata: v.optional(jsonRecordSchema),
})

export const listAuditLogsQuerySchema = v.object({
  actorId: v.optional(v.string()),
  action: v.optional(v.picklist(AUDIT_ACTIONS)),
  targetType: v.optional(v.picklist(AUDIT_TARGET_TYPES)),
  targetId: v.optional(v.string()),
  reportId: v.optional(v.string()),
  from: v.optional(v.string()),
  to: v.optional(v.string()),
  limit: v.optional(
    v.pipe(
      v.string(),
      v.transform(Number),
      v.number(),
      v.integer(),
      v.minValue(1),
      v.maxValue(100),
    ),
  ),
  offset: v.optional(
    v.pipe(v.string(), v.transform(Number), v.number(), v.integer(), v.minValue(0)),
  ),
})

export const verifyAuditQuerySchema = v.object({
  limit: v.optional(
    v.pipe(
      v.string(),
      v.transform(Number),
      v.number(),
      v.integer(),
      v.minValue(1),
      v.maxValue(10000),
    ),
  ),
})

export const auditLogEntrySchema = v.object({
  id: v.string(),
  actorId: v.string(),
  actorUsername: v.nullable(v.string()),
  actorRole: v.string(),
  action: v.string(),
  targetType: v.string(),
  targetId: v.string(),
  reportId: v.nullable(v.string()),
  reason: v.nullable(v.string()),
  beforeState: jsonRecordSchema,
  afterState: jsonRecordSchema,
  metadata: jsonRecordSchema,
  prevHash: v.nullable(v.string()),
  entryHash: v.string(),
  createdAt: v.string(),
})

export const createAuditLogResponseSchema = v.object({
  success: v.boolean(),
  entry: auditLogEntrySchema,
})

export const listAuditLogsResponseSchema = v.object({
  success: v.boolean(),
  entries: v.array(auditLogEntrySchema),
  total: v.number(),
})

export const verifyAuditChainResponseSchema = v.object({
  success: v.boolean(),
  valid: v.boolean(),
  checked: v.number(),
  brokenAtId: v.optional(v.string()),
})
