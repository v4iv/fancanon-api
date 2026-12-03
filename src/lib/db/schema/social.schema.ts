import { relations, sql } from 'drizzle-orm'
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'

import { cuid } from '@/lib/utils'
import type { DuplicateReportEntry, ReportContentSnapshot } from '@/lib/types'
import { chapter, story, user } from '@/lib/db/schema'

export const reportStatusEnum = pgEnum('report_status', [
  'PENDING',
  'REVIEWING',
  'RESOLVED',
  'REJECTED',
  'APPEALED',
])

export const reportPriorityEnum = pgEnum('report_priority', ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'])

export const reportTargetTypeEnum = pgEnum('report_target_type', [
  'STORY',
  'CHAPTER',
  'COMMENT',
  'USER',
])

export const like = pgTable(
  'like',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storyId: text('story_id')
      .notNull()
      .references(() => story.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.storyId],
    }),
    index('like_story_id_idx').on(table.storyId),
  ],
)

export const readLater = pgTable(
  'read_later',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    storyId: text('story_id')
      .notNull()
      .references(() => story.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.storyId],
    }),
    index('read_later_story_id_idx').on(table.storyId),
  ],
)

export const follow = pgTable(
  'follow',
  {
    followerId: text('follower_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    followeeId: text('followee_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({
      columns: [table.followerId, table.followeeId],
    }),
    index('follow_followee_id_idx').on(table.followeeId),
  ],
)

export const bookmark = pgTable(
  'bookmark',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapter.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.chapterId],
    }),
    index('bookmark_chapter_id_idx').on(table.chapterId),
  ],
)

export const comment = pgTable(
  'comment',
  {
    id: cuid(),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapter.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    parentId: text('parent_id').references((): AnyPgColumn => comment.id, {
      onDelete: 'cascade',
    }),
    content: text('content').notNull(),
    likeCount: integer('like_count').default(0).notNull(),
    replyCount: integer('reply_count').default(0).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('comment_chapter_id_idx').on(table.chapterId),
    index('comment_author_id_idx').on(table.authorId),
    index('comment_parent_id_idx').on(table.parentId),
  ],
)

export const commentLike = pgTable(
  'comment_like',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    commentId: text('comment_id')
      .notNull()
      .references(() => comment.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.commentId],
    }),
    index('comment_like_comment_id_idx').on(table.commentId),
  ],
)

export const report = pgTable(
  'report',
  {
    id: cuid(),
    reportedById: text('reported_by_id').references(() => user.id),
    targetType: reportTargetTypeEnum('target_type').notNull(),
    targetId: text('target_id').notNull(),
    reason: text('reason').notNull(),
    description: text('description'),
    status: reportStatusEnum('status').default('PENDING').notNull(),
    priority: reportPriorityEnum('priority').default('MEDIUM').notNull(),
    reportCount: integer('report_count').default(1).notNull(),
    duplicateReports: jsonb('duplicate_reports')
      .$type<DuplicateReportEntry[]>()
      .default([])
      .notNull(),
    contentSnapshot: jsonb('content_snapshot').$type<ReportContentSnapshot>().notNull(),
    assignedToId: text('assigned_to_id').references(() => user.id),
    resolutionNotes: text('resolution_notes'),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('report_status_idx').on(table.status),
    index('report_priority_idx').on(table.priority),
    index('report_target_idx').on(table.targetType, table.targetId),
    index('report_assigned_to_idx').on(table.assignedToId),
    uniqueIndex('report_active_target_unique_idx')
      .on(table.targetType, table.targetId)
      .where(sql`${table.status} IN ('PENDING', 'REVIEWING', 'APPEALED')`),
  ],
)

export const history = pgTable(
  'history',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => chapter.id, { onDelete: 'cascade' }),
    storyId: text('story_id') // denormalized — avoids a join through chapter for "distinct stories in history" queries
      .notNull()
      .references(() => story.id, { onDelete: 'cascade' }),
    lastViewedAt: timestamp('last_viewed_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.chapterId] }),
    index('history_user_last_viewed_idx').on(table.userId, table.lastViewedAt),
  ],
)

/* -------------------------------------------------------------------------- */
/*                                  Relations                                 */
/* -------------------------------------------------------------------------- */

export const likeRelations = relations(like, ({ one }) => ({
  user: one(user, {
    fields: [like.userId],
    references: [user.id],
  }),
  story: one(story, {
    fields: [like.storyId],
    references: [story.id],
  }),
}))

export const readLaterRelations = relations(readLater, ({ one }) => ({
  user: one(user, {
    fields: [readLater.userId],
    references: [user.id],
  }),
  story: one(story, {
    fields: [readLater.storyId],
    references: [story.id],
  }),
}))

export const followRelations = relations(follow, ({ one }) => ({
  follower: one(user, {
    fields: [follow.followerId],
    references: [user.id],
    relationName: 'following',
  }),
  followee: one(user, {
    fields: [follow.followeeId],
    references: [user.id],
    relationName: 'followers',
  }),
}))

export const bookmarkRelations = relations(bookmark, ({ one }) => ({
  user: one(user, {
    fields: [bookmark.userId],
    references: [user.id],
  }),

  chapter: one(chapter, {
    fields: [bookmark.chapterId],
    references: [chapter.id],
  }),
}))

export const commentRelations = relations(comment, ({ one, many }) => ({
  chapter: one(chapter, {
    fields: [comment.chapterId],
    references: [chapter.id],
  }),

  author: one(user, {
    fields: [comment.authorId],
    references: [user.id],
  }),

  parent: one(comment, {
    fields: [comment.parentId],
    references: [comment.id],
    relationName: 'replies',
  }),

  replies: many(comment, {
    relationName: 'replies',
  }),

  likes: many(commentLike),
}))

export const commentLikeRelations = relations(commentLike, ({ one }) => ({
  user: one(user, {
    fields: [commentLike.userId],
    references: [user.id],
  }),

  comment: one(comment, {
    fields: [commentLike.commentId],
    references: [comment.id],
  }),
}))

export const reportRelations = relations(report, ({ one }) => ({
  reportedBy: one(user, {
    fields: [report.reportedById],
    references: [user.id],
    relationName: 'reports',
  }),

  assignedTo: one(user, {
    fields: [report.assignedToId],
    references: [user.id],
    relationName: 'reports_assigned',
  }),
}))

export const historyRelations = relations(history, ({ one }) => ({
  user: one(user, { fields: [history.userId], references: [user.id] }),
  chapter: one(chapter, {
    fields: [history.chapterId],
    references: [chapter.id],
  }),
  story: one(story, { fields: [history.storyId], references: [story.id] }),
}))
