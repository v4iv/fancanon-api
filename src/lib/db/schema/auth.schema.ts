import { relations, sql } from 'drizzle-orm'
import { pgTable, text, timestamp, boolean, integer, index, uniqueIndex } from 'drizzle-orm/pg-core'

import {
  activity,
  bookmark,
  category,
  chapter,
  comment,
  commentLike,
  fandom,
  feedItem,
  follow,
  like,
  notification,
  readLater,
  report,
  story,
  userBadge,
} from '@/lib/db/schema'

export const user = pgTable(
  'user',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').default(false).notNull(),
    image: text('image'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    role: text('role'),
    banned: boolean('banned').default(false),
    banReason: text('ban_reason'),
    banExpires: timestamp('ban_expires'),
    username: text('username').unique(),
    displayUsername: text('display_username'),
    explicitConsentAt: timestamp('explicit_consent_at'),
    explicitConsentVersion: integer('explicit_consent_version'),
  },
  (table) => [
    index('user_search_idx').using(
      'gin',
      sql`to_tsvector('english', coalesce(${table.username}, '') || ' ' || coalesce(${table.name}, ''))`,
    ),
    index('user_username_trgm_idx').using('gin', sql`coalesce(${table.username}, '') gin_trgm_ops`),
    index('user_name_trgm_idx').using('gin', sql`coalesce(${table.name}, '') gin_trgm_ops`),
  ],
)

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    impersonatedBy: text('impersonated_by'),
  },
  (table) => [index('session_userId_idx').on(table.userId)],
)

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    issuer: text('issuer'),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at'),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex('account_issuer_accountId_uidx').on(table.issuer, table.accountId),
    index('account_userId_idx').on(table.userId),
  ],
)

export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)],
)

/* -------------------------------------------------------------------------- */
/*                                  Relations                                 */
/* -------------------------------------------------------------------------- */

export const userRelations = relations(user, ({ many }) => ({
  // better-auth
  sessions: many(session),
  accounts: many(account),

  // Story
  stories: many(story),
  chapters: many(chapter),
  fandoms: many(fandom),
  categories: many(category),

  // Social
  likes: many(like),
  readLaters: many(readLater),
  bookmarks: many(bookmark),
  comments: many(comment),
  commentLikes: many(commentLike),

  // Follow
  followers: many(follow, {
    relationName: 'followers',
  }),

  following: many(follow, {
    relationName: 'following',
  }),

  // Feed
  feedItems: many(feedItem),
  notifications: many(notification),
  activityActor: many(activity, {
    relationName: 'activity_actor',
  }),
  activityActorTarget: many(activity, {
    relationName: 'activity_target',
  }),

  // Reports
  reports: many(report, {
    relationName: 'reports',
  }),
  reportsReceived: many(report, {
    relationName: 'reports_received',
  }),
  reportsResolved: many(report, {
    relationName: 'reports_resolved',
  }),

  // collectibles
  userBadges: many(userBadge),
}))

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}))

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}))
