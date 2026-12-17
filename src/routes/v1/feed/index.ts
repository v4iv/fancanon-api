import { Hono } from 'hono'
import * as v from 'valibot'
// import { sValidator as validator } from '@hono/standard-validator'
import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import { describeRoute, resolver, validator } from 'hono-openapi'
import { captureException } from '@sentry/hono/cloudflare'

import { AppContext } from '@/types'
import { withDatabase } from '@/lib/db'
import { formatErrorDetails } from '@/lib/utils'
import { LIKES_WEIGHT, READ_LATER_WEIGHT, TRENDING_GRAVITY } from '@/lib/constants'
import {
  activity,
  category,
  fandom,
  feedItem,
  like,
  readLater,
  story,
  storyFandom,
} from '@/lib/db/schema'
import {
  buildStoryFilterSql,
  fanoutActivity,
  getRankedStories,
  hydrateRankedStories,
} from '@/lib/helpers/feed-helper'
import {
  publicFeedStoryFilter,
  storyWithForUser,
  visibleFeedItemWhere,
} from '@/lib/helpers/story-helper'
import {
  fanoutRequestSchema,
  fanoutResponseSchema,
  feedParamSchema,
  feedQuerySchema,
  feedResponseSchema,
  indicatorResponseSchema,
  requestSchema,
  userFeedResponseSchema,
} from './schema'

const app = new Hono<AppContext>()

app.get(
  '/',
  describeRoute({
    description: "Fetches a paginated list of the user's feed",
    responses: {
      200: {
        description: 'Successful response',
        content: {
          'application/json': { schema: resolver(userFeedResponseSchema) },
        },
      },
    },
  }),
  validator('query', feedQuerySchema),
  withDatabase,
  async (c) => {
    const { page, limit } = c.req.valid('query')

    const user = c.get('user')

    if (!user) {
      return c.json({ success: false }, { status: 401 })
    }

    const userId = user.id
    const db = c.get('db')

    const offset = (page - 1) * limit

    try {
      const feedWhere = visibleFeedItemWhere(db, userId)
      const items = await db.query.feedItem.findMany({
        where: feedWhere,
        orderBy: (fi, { desc }) => desc(fi.createdAt),
        limit,
        offset,
        with: {
          activity: {
            columns: { id: true, verb: true, createdAt: true },
            with: {
              // activity.storyId is populated for both verbs (denormalized, same
              // reasoning as history.storyId — avoids a join through chapter for
              // CHAPTER_PUBLISHED). chapter is only present for CHAPTER_PUBLISHED.
              story: { with: storyWithForUser(userId) },
              chapter: { columns: { id: true, title: true, chapterIndex: true, createdAt: true } },
            },
          },
        },
      })

      const feed = items.map((item) => ({
        feedItemId: item.id,
        verb: item.activity.verb,
        story: item.activity.story,
        chapter: item.activity.chapter,
        seenAt: item.seenAt,
        createdAt: item.createdAt,
      }))

      const [{ count: totalCount }] = await db
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(feedItem)
        .where(feedWhere)

      const totalPages = Math.max(1, Math.ceil(totalCount / limit))
      const hasMore = page < totalPages
      const nextPage = hasMore ? page + 1 : null

      return c.json(
        {
          success: true,
          feed,
          currentPage: page,
          next: nextPage,
          totalPages,
          hasMore,
        },
        { status: 200 },
      )
    } catch (err) {
      captureException(err)
      return c.json({ success: false }, { status: 500 })
    }
  },
)

app.get(
  '/new',
  describeRoute({
    description:
      'Fetches a paginated list of the most recently published stories sorted by creation date.',
    responses: {
      200: {
        description: 'Successful response',
        content: {
          'application/json': { schema: resolver(feedResponseSchema) },
        },
      },
    },
  }),
  validator('query', feedQuerySchema),
  withDatabase,
  async (c) => {
    const { page, limit } = c.req.valid('query')

    const db = c.get('db')

    const user = c.get('user')
    const userId = user?.id ?? ''
    const offset = (page - 1) * limit

    try {
      const latest = await db.query.story.findMany({
        where: publicFeedStoryFilter(),
        orderBy: desc(story.createdAt),
        limit,
        offset,
        with: storyWithForUser(userId),
      })

      const [{ count: totalCount }] = await db
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(story)
        .where(publicFeedStoryFilter())

      const totalPages = Math.ceil(totalCount / limit)
      const hasMore = page < totalPages
      const nextPage = hasMore ? page + 1 : null

      return c.json(
        {
          success: true,
          stories: latest,
          currentPage: page,
          next: nextPage,
          totalPages,
          hasMore,
        },
        { status: 200 },
      )
    } catch (err) {
      captureException(err)
      return c.json({ success: false }, { status: 500 })
    }
  },
)

app.get(
  '/hot',
  describeRoute({
    description:
      'Fetches globally trending stories ordered by a Hacker-News-style time-decay score. Score is calculated using weighted user interactions (likes, read laters) relative to story age.',
    responses: {
      200: {
        description: 'Successful response',
        content: {
          'application/json': { schema: resolver(feedResponseSchema) },
        },
      },
    },
  }),
  validator('query', feedQuerySchema),
  withDatabase,
  async (c) => {
    const { page, limit } = c.req.valid('query')

    const db = c.get('db')

    const user = c.get('user')
    const userId = user?.id ?? ''
    const offset = (page - 1) * limit

    try {
      // rank = score / (age_in_hours + 2) ^ gravity — Hacker-News-style decay.
      // No hard time cutoff: a story that goes viral weeks after publishing
      // can still surface, decay alone determines what's "hot" right now.
      const weightedScore = sql`(${story.likeCount} * ${LIKES_WEIGHT} + ${story.readLaterCount} * ${READ_LATER_WEIGHT})`

      const rankedStories = await getRankedStories({
        db,
        extraWhere: gt(story.chapterCount, 0),
        scoreSql: weightedScore,
        gravity: TRENDING_GRAVITY,
        limit,
        offset,
      })

      if (rankedStories.length === 0) {
        return c.json({
          success: true,
          stories: [],
          currentPage: page,
          next: null,
          totalPages: 1,
          hasMore: false,
        })
      }

      const storyIds = rankedStories.map((s) => s.id)
      const scoreMap = Object.fromEntries(rankedStories.map((s) => [s.id, s.score]))

      const stories = await db.query.story.findMany({
        where: and(inArray(story.id, storyIds), publicFeedStoryFilter()),
        with: {
          author: { columns: { id: true, username: true } },
          tags: {
            columns: {},
            with: {
              tag: { columns: { id: true, name: true, slug: true, type: true } },
            },
          },
          fandoms: {
            columns: {},
            with: { fandom: { columns: { id: true, name: true, slug: true } } },
          },
          likes: {
            where: eq(like.userId, userId),
            columns: { userId: true, storyId: true },
          },
          readLaters: {
            where: eq(readLater.userId, userId),
            columns: { userId: true, storyId: true },
          },
        },
      })

      const storyMap = new Map(stories.map((s) => [s.id, s]))
      const sortedStories = storyIds
        .map((id) => {
          const s = storyMap.get(id)
          return s ? { ...s, score: scoreMap[id] } : null
        })
        .filter((s) => s !== null)

      const [{ count: totalCount }] = await db
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(story)
        .where(publicFeedStoryFilter())

      const totalPages = Math.ceil(totalCount / limit)
      const hasMore = page < totalPages
      const nextPage = hasMore ? page + 1 : null

      return c.json(
        {
          success: true,
          stories: sortedStories,
          currentPage: page,
          next: nextPage,
          totalPages,
          hasMore,
        },
        { status: 200 },
      )
    } catch (err) {
      captureException(err)
      return c.json({ success: false }, { status: 500 })
    }
  },
)

app.get(
  '/indicator',
  describeRoute({
    description: 'Get the feed item indicator with unseen feed item count.',
    responses: {
      200: {
        description: 'Successful response',
        content: {
          'application/json': { schema: resolver(indicatorResponseSchema) },
        },
      },
    },
  }),
  withDatabase,
  async (c) => {
    const user = c.get('user')

    if (!user) {
      return c.json({ success: false }, { status: 401 })
    }

    const userId = user.id
    const db = c.get('db')

    try {
      const [{ count: unseenCount }] = await db
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(feedItem)
        .where(and(visibleFeedItemWhere(db, userId), isNull(feedItem.seenAt)))

      return c.json({ success: true, unseenCount }, { status: 200 })
    } catch (err) {
      captureException(err)
      return c.json({ success: false }, { status: 500 })
    }
  },
)

app.post(
  '/',
  describeRoute({
    description: 'Mark feed items as seen',
    responses: {
      200: {
        description: 'Successful response',
        content: {
          'application/json': { schema: resolver(v.object({ success: v.boolean() })) },
        },
      },
    },
  }),
  validator('json', requestSchema),
  withDatabase,
  async (c) => {
    const { feedItemIds } = c.req.valid('json')

    const user = c.get('user')

    if (!user) {
      return c.json({ success: false }, { status: 401 })
    }

    if (feedItemIds.length === 0) {
      return c.json({ success: true }, { status: 200 })
    }

    const userId = user.id
    const db = c.get('db')

    try {
      await db
        .update(feedItem)
        .set({ seenAt: new Date() })
        .where(
          and(
            inArray(feedItem.id, feedItemIds),
            eq(feedItem.ownerId, userId),
            isNull(feedItem.seenAt),
          ),
        )

      return c.json({ success: true }, { status: 200 })
    } catch (err) {
      captureException(err)
      return c.json({ success: false }, { status: 500 })
    }
  },
)

app.post(
  '/fanout',
  describeRoute({
    description:
      'Enqueues a background fanout job to deliver an activity to followers of the author, story likers, and read-later users.',
    responses: {
      200: {
        description: 'Activity fanout job successfully enqueued',
        content: {
          'application/json': { schema: resolver(fanoutResponseSchema) },
        },
      },
      401: {
        description: 'Unauthorized',
      },
      403: {
        description: 'Forbidden',
      },
      404: {
        description: 'Activity not found',
      },
      500: {
        description: 'Unexpected Error',
      },
    },
  }),
  validator('json', fanoutRequestSchema),
  withDatabase,
  async (c) => {
    const { activityId } = c.req.valid('json')
    const user = c.get('user')
    if (!user) {
      return c.json({ success: false, queued: false, message: 'Unauthorized' }, { status: 401 })
    }

    const db = c.get('db')

    // Verify the authenticated user owns the activity
    const activityRow = await db.query.activity.findFirst({
      where: eq(activity.id, activityId),
      columns: { actorId: true },
    })

    if (!activityRow) {
      return c.json(
        { success: false, queued: false, message: 'Activity not found' },
        { status: 404 },
      )
    }

    if (activityRow.actorId !== user.id) {
      return c.json({ success: false, queued: false, message: 'Forbidden' }, { status: 403 })
    }

    try {
      if (c.env.FANOUT_QUEUE) {
        await c.env.FANOUT_QUEUE.send({ activityId })
      } else {
        // Fallback for environments where Queue binding is not provisioned
        c.executionCtx.waitUntil(fanoutActivity(db, activityId))
      }

      return c.json({ success: true, queued: true }, { status: 200 })
    } catch (err) {
      const details = formatErrorDetails(err)
      console.error(`[feed/fanout] error: ${details.message}`, details)
      captureException(err)
      return c.json({ success: false, queued: false, message: 'Unexpected Error' }, { status: 500 })
    }
  },
)

app.get(
  '/:slug',
  describeRoute({
    description:
      'Fetches a decay-ranked trending feed for stories within a specific category. Supports additional filtering by language, completion status, and content rating.',
    responses: {
      200: {
        description: 'Successful response',
        content: {
          'application/json': { schema: resolver(feedResponseSchema) },
        },
      },
    },
  }),
  validator('param', feedParamSchema),
  validator('query', feedQuerySchema),
  withDatabase,
  async (c) => {
    const { page, limit, completion, languages, ratings } = c.req.valid('query')
    const { slug } = c.req.valid('param')

    const db = c.get('db')

    const categoryRow = await db.query.category.findFirst({
      where: eq(category.slug, slug),
      columns: { id: true },
    })

    if (!categoryRow) {
      return c.json({ success: false }, { status: 404 })
    }

    const user = c.get('user')
    const userId = user?.id ?? ''
    const offset = (page - 1) * limit

    // stories whose fandom belongs to this category — merged across every
    // fandom in the category, ranked as one decay-sorted list (not grouped
    // or sorted per-fandom)
    const categoryExists = sql`EXISTS (
		SELECT 1 FROM story_fandom sf
		JOIN fandom f ON f.id = sf.fandom_id
		WHERE sf.story_id = ${story.id} AND f.category_id = ${categoryRow.id}
	)`

    const filterWhere = buildStoryFilterSql({
      languages,
      contentRating: ratings,
      completion,
    })

    const combinedWhere = and(
      gt(story.chapterCount, 0),
      categoryExists,
      ...(filterWhere ? [filterWhere] : []),
    )!

    try {
      const hotRows = await getRankedStories({
        db,
        extraWhere: combinedWhere,
        limit,
        offset,
      })

      const sortedStories = await hydrateRankedStories(
        db,
        hotRows.map((r) => r.id),
        Object.fromEntries(hotRows.map((r) => [r.id, r.score])),
        userId,
      )

      const [{ count: totalCount }] = await db
        .select({
          count: sql<number>`count(distinct ${story.id})`.mapWith(Number),
        })
        .from(story)
        .innerJoin(storyFandom, eq(storyFandom.storyId, story.id))
        .innerJoin(fandom, eq(fandom.id, storyFandom.fandomId))
        .where(
          and(
            publicFeedStoryFilter(),
            filterWhere
              ? and(eq(fandom.categoryId, categoryRow.id), filterWhere)
              : eq(fandom.categoryId, categoryRow.id),
          ),
        )

      const totalPages = Math.ceil(totalCount / limit)
      const hasMore = page < totalPages
      const nextPage = hasMore ? page + 1 : null

      return c.json(
        {
          success: true,
          stories: sortedStories,
          totalCount,
          currentPage: page,
          next: nextPage,
          totalPages,
          hasMore,
        },
        { status: 200 },
      )
    } catch (err) {
      captureException(err)
      return c.json({ success: false }, { status: 500 })
    }
  },
)

export { app as feed }
