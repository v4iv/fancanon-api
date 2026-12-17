import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { describeRoute, resolver, validator } from 'hono-openapi'
import { captureException } from '@sentry/hono/cloudflare'

import { AppContext } from '@/types'
import { withDatabase } from '@/lib/db'
import { formatErrorDetails } from '@/lib/utils'
import { badge, story } from '@/lib/db/schema'
import {
  activeBadgeFilter,
  enqueueBadgeEvent,
  evaluateBadges,
} from '@/lib/helpers/collectible-helper'
import type { BadgeEvent } from '@/lib/types'
import {
  badgesResponseSchema,
  evaluateBadgeRequestSchema,
  evaluateBadgeResponseSchema,
} from './schema'

const app = new Hono<AppContext>()

app.get(
  '/',
  describeRoute({
    description: 'Fetch all active collectible badges available to be earned.',
    responses: {
      200: {
        description: 'Successful response',
        content: {
          'application/json': { schema: resolver(badgesResponseSchema) },
        },
      },
    },
  }),
  withDatabase,
  async (c) => {
    const db = c.get('db')
    try {
      const activeBadges = await db.select().from(badge).where(activeBadgeFilter())

      return c.json({ success: true, badges: activeBadges }, { status: 200 })
    } catch (err) {
      captureException(err)
      return c.json({ success: false, badges: [] }, { status: 500 })
    }
  },
)

app.post(
  '/evaluate',
  describeRoute({
    description: 'Enqueues badge evaluation for an author event (publish, edit, etc.).',
    responses: {
      200: {
        description: 'Badge evaluation successfully enqueued',
        content: {
          'application/json': { schema: resolver(evaluateBadgeResponseSchema) },
        },
      },
      401: { description: 'Unauthorized' },
      403: { description: 'Forbidden' },
      500: { description: 'Unexpected Error' },
    },
  }),
  validator('json', evaluateBadgeRequestSchema),
  withDatabase,
  async (c) => {
    const payload = c.req.valid('json')
    const user = c.get('user')
    if (!user) {
      return c.json({ success: false, queued: false, message: 'Unauthorized' }, { status: 401 })
    }

    const db = c.get('db')

    // If storyId is present, verify the user owns the story
    if ('storyId' in payload && payload.storyId) {
      const storyRow = await db.query.story.findFirst({
        where: eq(story.id, payload.storyId),
        columns: { authorId: true },
      })

      if (!storyRow || storyRow.authorId !== user.id) {
        return c.json({ success: false, queued: false, message: 'Forbidden' }, { status: 403 })
      }
    }

    const badgeEvent: BadgeEvent = {
      ...payload,
      userId: user.id,
    } as BadgeEvent

    try {
      if (c.env.BADGE_QUEUE) {
        await enqueueBadgeEvent(c.env.BADGE_QUEUE, badgeEvent)
      } else {
        // Fallback when queue binding is not present in local or standalone testing
        c.executionCtx.waitUntil(evaluateBadges(db, badgeEvent))
      }

      return c.json({ success: true, queued: true }, { status: 200 })
    } catch (err) {
      const details = formatErrorDetails(err)
      console.error(`[collectibles/evaluate] error: ${details.message}`, details)
      captureException(err)
      return c.json({ success: false, queued: false, message: 'Unexpected Error' }, { status: 500 })
    }
  },
)

export { app as collectibles }
