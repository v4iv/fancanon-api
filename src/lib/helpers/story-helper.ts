import { and, eq, gt, inArray, isNull, ne, or, type SQL } from 'drizzle-orm'

import type { Database } from '@/lib/db'
import {
  activity,
  category,
  chapter,
  fandom,
  feedItem,
  history,
  like,
  notification,
  readLater,
  story,
} from '@/lib/db/schema'

type DbTransaction = Parameters<Parameters<Database['transaction']>[0]>[0]

export function publicStoryFilter(): SQL {
  return eq(story.visibility, 'PUBLIC')
}

export function publicFeedStoryFilter(): SQL {
  return and(publicStoryFilter(), gt(story.chapterCount, 0))!
}

export function publishedChapterFilter(): SQL {
  return and(eq(chapter.visibility, 'PUBLIC'), eq(chapter.status, 'PUBLISHED'))!
}

/**
 * Direct read filter for a story: public for everyone, plus unlisted stories for their own author.
 * Quarantined stories are hidden from direct reader routes regardless of viewer.
 */
export function readableStoryFilter(viewerId?: string): SQL {
  if (!viewerId) return publicStoryFilter()
  return or(
    publicStoryFilter(),
    and(eq(story.authorId, viewerId), ne(story.visibility, 'QUARANTINED')),
  )!
}

/**
 * Direct read filter for a chapter: public+published for everyone, plus draft/beta/unlisted
 * chapters for their own author unless quarantined.
 */
export function readableChapterFilter(viewerId?: string): SQL {
  if (!viewerId) return publishedChapterFilter()
  return or(
    publishedChapterFilter(),
    and(eq(chapter.authorId, viewerId), ne(chapter.visibility, 'QUARANTINED')),
  )!
}

export function visibleFeedItemWhere(db: Database, ownerId: string): SQL {
  const visibleActivities = db
    .select({ id: activity.id })
    .from(activity)
    .leftJoin(story, eq(story.id, activity.storyId))
    .leftJoin(chapter, eq(chapter.id, activity.chapterId))
    .where(
      and(
        or(isNull(activity.storyId), publicFeedStoryFilter()),
        or(isNull(activity.chapterId), publishedChapterFilter()),
      ),
    )

  return and(eq(feedItem.ownerId, ownerId), inArray(feedItem.activityId, visibleActivities))!
}

export function visibleNotificationWhere(db: Database, ownerId: string): SQL {
  const visibleActivities = db
    .select({ id: activity.id })
    .from(activity)
    .leftJoin(story, eq(story.id, activity.storyId))
    .leftJoin(chapter, eq(chapter.id, activity.chapterId))
    .where(
      and(
        or(isNull(activity.storyId), readableStoryFilter(ownerId)),
        or(isNull(activity.chapterId), readableChapterFilter(ownerId)),
      ),
    )

  return and(
    eq(notification.ownerId, ownerId),
    inArray(notification.activityId, visibleActivities),
  )!
}

export function visibleHistoryWhere(db: Database, userId: string): SQL {
  const readableChapters = db
    .select({ id: chapter.id })
    .from(chapter)
    .innerJoin(story, eq(story.id, chapter.storyId))
    .where(and(readableStoryFilter(userId), readableChapterFilter(userId)))

  return and(eq(history.userId, userId), inArray(history.chapterId, readableChapters))!
}

export function publicStoryIds(db: Database) {
  return db.select({ id: story.id }).from(story).where(publicStoryFilter())
}

export function readableStoryIds(db: Database, storyId: string, viewerId?: string) {
  return db
    .select({ id: story.id })
    .from(story)
    .where(and(eq(story.id, storyId), readableStoryFilter(viewerId)))
}

export async function getReadableChapter(db: Database, chapterId: string, viewerId?: string) {
  const [row] = await db
    .select({ storyId: chapter.storyId, authorId: chapter.authorId })
    .from(chapter)
    .innerJoin(story, eq(story.id, chapter.storyId))
    .where(
      and(
        eq(chapter.id, chapterId),
        readableStoryFilter(viewerId),
        readableChapterFilter(viewerId),
      ),
    )
    .limit(1)

  return row ?? null
}

export async function getOrCreateOriginalContentFandom(tx: DbTransaction): Promise<string> {
  let categoryRow = await tx.query.category.findFirst({
    where: eq(category.slug, 'others'),
    columns: { id: true },
  })

  if (!categoryRow) {
    const [created] = await tx
      .insert(category)
      .values({
        name: 'Others',
        description: 'All other fanfictions.',
        slug: 'others',
      })
      .onConflictDoNothing()
      .returning({ id: category.id })
    categoryRow =
      created ??
      (await tx.query.category.findFirst({
        where: eq(category.slug, 'others'),
        columns: { id: true },
      }))!
  }

  let fandomRow = await tx.query.fandom.findFirst({
    where: eq(fandom.slug, 'original-content'),
    columns: { id: true },
  })

  if (!fandomRow) {
    const [created] = await tx
      .insert(fandom)
      .values({
        name: 'Original Content',
        description: 'Original content created by the community.',
        slug: 'original-content',
        categoryId: categoryRow.id,
      })
      .onConflictDoNothing()
      .returning({ id: fandom.id })
    fandomRow =
      created ??
      (await tx.query.fandom.findFirst({
        where: eq(fandom.slug, 'original-content'),
        columns: { id: true },
      }))!
  }

  return fandomRow.id
}

/**
 * Canonical `with` shape for hydrating a story into the app's `StoryType`
 * (author, tags, fandoms, and the current user's like/readLater rows).
 * Reuse this anywhere a full story needs hydrating instead of re-declaring
 * the object inline — currently duplicated in the trending route, worth
 * swapping that over to this too.
 */
export function storyWithForUser(userId: string) {
  return {
    author: { columns: { id: true, name: true, username: true, image: true } },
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
  }
}
