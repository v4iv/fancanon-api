import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const auditLog = sqliteTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    actorId: text('actor_id').notNull(),
    actorUsername: text('actor_username'),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    reportId: text('report_id'),
    reason: text('reason'),
    beforeState: text('before_state', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    afterState: text('after_state', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    metadata: text('metadata', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    prevHash: text('prev_hash'),
    entryHash: text('entry_hash').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('audit_log_created_at_idx').on(table.createdAt),
    index('audit_log_actor_id_idx').on(table.actorId, table.createdAt),
    index('audit_log_target_idx').on(table.targetType, table.targetId, table.createdAt),
    index('audit_log_report_id_idx').on(table.reportId),
    index('audit_log_action_idx').on(table.action, table.createdAt),
  ],
)

export type AuditLogRow = typeof auditLog.$inferSelect
export type NewAuditLogRow = typeof auditLog.$inferInsert
