import { and, eq, inArray, or, sql, type SQL } from 'drizzle-orm'
import { captureException } from '@sentry/hono/cloudflare'

import { closeDb, createDb, getConnectionString, type Database } from '@/lib/db'
import { formatErrorDetails } from '@/lib/utils'
import { activity, badge, notification, userBadge } from '@/lib/db/schema'
import type { BadgeEvent, BadgeQueueMessage } from '@/lib/types'

/** Badge is active and within its optional time window. */
export function activeBadgeFilter() {
  return and(
    eq(badge.active, true),
    sql`(${badge.startsAt} IS NULL OR ${badge.startsAt} <= now())`,
    sql`(${badge.expiresAt} IS NULL OR ${badge.expiresAt} >= now())`,
  )
}

/**
 * Maps incoming badge event to SQL criteria matching against badge.criteria.
 */
export function buildCriteriaFilter(event: BadgeEvent): SQL | undefined {
  const filters: SQL[] = []

  // TAG_USED
  if ('tagSlugs' in event && event.tagSlugs && event.tagSlugs.length > 0) {
    filters.push(
      and(
        sql`${badge.criteria}->>'type' = 'TAG_USED'`,
        inArray(sql`${badge.criteria}->>'tagSlug'`, event.tagSlugs),
      )!,
    )
  }

  // STORY_PUBLISHED
  if (event.trigger === 'STORY_PUBLISHED') {
    filters.push(sql`${badge.criteria}->>'type' = 'STORY_PUBLISHED'`)
  }

  // Future events
  if (event.trigger === 'CHAPTER_PUBLISHED') {
    filters.push(sql`${badge.criteria}->>'type' = 'CHAPTER_PUBLISHED'`)
  }

  if (event.trigger === 'STORY_LIKED') {
    filters.push(sql`${badge.criteria}->>'type' = 'LIKE_RECEIVED'`)
  }

  if (event.trigger === 'USER_FOLLOWED') {
    filters.push(sql`${badge.criteria}->>'type' = 'USER_FOLLOWED'`)
  }

  if (filters.length === 0) return undefined
  return filters.length === 1 ? filters[0] : or(...filters)
}

/**
 * Builds the context JSONB stored in user_badge.
 */
export function buildAwardContext(
  event: BadgeEvent,
  criteria: Record<string, unknown>,
): Record<string, unknown> {
  const storyId = 'storyId' in event ? event.storyId : undefined

  switch (criteria.type) {
    case 'TAG_USED':
      return { storyId, tagSlug: criteria.tagSlug }
    case 'STORY_PUBLISHED':
      return { storyId }
    default:
      return storyId ? { storyId } : {}
  }
}

/**
 * Evaluates and awards all badges that match the given event.
 */
export async function evaluateBadges(db: Database, event: BadgeEvent) {
  const criteriaFilter = buildCriteriaFilter(event)
  if (!criteriaFilter) return []

  // Find all active badges whose criteria match this event
  const candidates = await db.select().from(badge).where(and(activeBadgeFilter(), criteriaFilter))

  if (candidates.length === 0) return []

  // Filter out already-earned badges
  const candidateIds = candidates.map((b) => b.id)
  const alreadyEarned = await db
    .select({ badgeId: userBadge.badgeId })
    .from(userBadge)
    .where(and(eq(userBadge.userId, event.userId), inArray(userBadge.badgeId, candidateIds)))

  const earnedSet = new Set(alreadyEarned.map((e) => e.badgeId))
  const newBadges = candidates.filter((b) => !earnedSet.has(b.id))

  if (newBadges.length === 0) return []

  // Award them
  await db
    .insert(userBadge)
    .values(
      newBadges.map((b) => ({
        userId: event.userId,
        badgeId: b.id,
        context: buildAwardContext(event, b.criteria as Record<string, unknown>),
      })),
    )
    .onConflictDoNothing()

  // Create an activity and a notification for each newly awarded collectible
  const storyId = 'storyId' in event ? event.storyId : null

  for (const newBadge of newBadges) {
    const awardContext = buildAwardContext(event, newBadge.criteria as Record<string, unknown>)
    const [createdActivity] = await db
      .insert(activity)
      .values({
        actorId: event.userId,
        verb: 'COLLECTIBLE_UNLOCKED',
        storyId,
        meta: {
          badgeId: newBadge.id,
          badgeName: newBadge.name,
          badgeSlug: newBadge.slug,
          badgeIcon: newBadge.icon,
          badgeCategory: newBadge.category,
          context: awardContext,
        },
      })
      .returning({ id: activity.id, createdAt: activity.createdAt })

    if (createdActivity) {
      await db
        .insert(notification)
        .values({
          ownerId: event.userId,
          activityId: createdActivity.id,
          createdAt: createdActivity.createdAt,
        })
        .onConflictDoNothing()
    }
  }

  return newBadges
}

/**
 * Worker Queue Consumer: Batch processor with in-batch deduplication and retries.
 */
export async function handleBadgeBatch(
  batch: MessageBatch<BadgeQueueMessage>,
  env: CloudflareBindings,
  _ctx?: ExecutionContext,
) {
  console.info('[badge-batch] start', { count: batch.messages.length })
  const db = createDb(getConnectionString(env))
  const processed = new Set<string>()

  try {
    for (const message of batch.messages) {
      try {
        const event = message.body
        if (!event || !event.trigger || !event.userId) {
          message.ack()
          continue
        }

        const storyId = 'storyId' in event ? event.storyId : ''
        const tagSlugs =
          'tagSlugs' in event && Array.isArray(event.tagSlugs)
            ? [...event.tagSlugs].sort().join(',')
            : ''
        const dedupeKey = `${event.trigger}:${event.userId}:${storyId}:${tagSlugs}`

        if (!processed.has(dedupeKey)) {
          await evaluateBadges(db, event)
          processed.add(dedupeKey)
        }
        message.ack()
      } catch (err) {
        const details = formatErrorDetails(err)
        console.error(`[badge-batch] message error: ${details.message}`, details)
        captureException(err)
        message.retry()
      }
    }
  } finally {
    await closeDb(db)
    console.info('[badge-batch] finished')
  }
}

/**
 * Worker Queue Producer: Enqueue badge event to the Cloudflare Queue.
 */
export async function enqueueBadgeEvent(queue: Queue<BadgeQueueMessage>, event: BadgeQueueMessage) {
  await queue.send(event)
}
