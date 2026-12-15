import { PgDialect } from 'drizzle-orm/pg-core'
import { describe, expect, it, vi } from 'vitest'

import {
  getReadableChapter,
  publicFeedStoryFilter,
  publicStoryFilter,
  publishedChapterFilter,
  readableChapterFilter,
  readableStoryFilter,
} from '@/lib/helpers/story-helper'

const dialect = new PgDialect()

describe('story-helper visibility & status filters', () => {
  it('publicStoryFilter restricts to story.visibility = PUBLIC', () => {
    const query = dialect.sqlToQuery(publicStoryFilter())
    expect(query.sql).toContain('"story"."visibility" = $1')
    expect(query.params).toEqual(['PUBLIC'])
  })

  it('publicFeedStoryFilter restricts to PUBLIC stories with chapterCount > 0', () => {
    const query = dialect.sqlToQuery(publicFeedStoryFilter())
    expect(query.sql).toContain('"story"."visibility" = $1')
    expect(query.sql).toContain('"story"."chapter_count" > $2')
    expect(query.params).toEqual(['PUBLIC', 0])
  })

  it('publishedChapterFilter restricts to chapter.visibility = PUBLIC and chapter.status = PUBLISHED', () => {
    const query = dialect.sqlToQuery(publishedChapterFilter())
    expect(query.sql).toContain('"chapter"."visibility" = $1')
    expect(query.sql).toContain('"chapter"."status" = $2')
    expect(query.params).toEqual(['PUBLIC', 'PUBLISHED'])
  })

  it('readableStoryFilter falls back to publicStoryFilter for anonymous viewers', () => {
    expect(dialect.sqlToQuery(readableStoryFilter())).toEqual(
      dialect.sqlToQuery(publicStoryFilter()),
    )
    expect(dialect.sqlToQuery(readableStoryFilter(''))).toEqual(
      dialect.sqlToQuery(publicStoryFilter()),
    )
  })

  it('readableStoryFilter allows non-quarantined unlisted stories for their own author', () => {
    const query = dialect.sqlToQuery(readableStoryFilter('usr_author'))
    expect(query.sql).toContain('"story"."visibility" = $1')
    expect(query.sql).toContain('"story"."author_id" = $2')
    expect(query.sql).toContain('"story"."visibility" <> $3')
    expect(query.params).toEqual(['PUBLIC', 'usr_author', 'QUARANTINED'])
  })

  it('readableChapterFilter falls back to publishedChapterFilter for anonymous viewers', () => {
    expect(dialect.sqlToQuery(readableChapterFilter())).toEqual(
      dialect.sqlToQuery(publishedChapterFilter()),
    )
    expect(dialect.sqlToQuery(readableChapterFilter(''))).toEqual(
      dialect.sqlToQuery(publishedChapterFilter()),
    )
  })

  it('readableChapterFilter allows non-quarantined draft/beta chapters for their own author', () => {
    const query = dialect.sqlToQuery(readableChapterFilter('usr_author'))
    expect(query.sql).toContain('"chapter"."visibility" = $1')
    expect(query.sql).toContain('"chapter"."status" = $2')
    expect(query.sql).toContain('"chapter"."author_id" = $3')
    expect(query.sql).toContain('"chapter"."visibility" <> $4')
    expect(query.params).toEqual(['PUBLIC', 'PUBLISHED', 'usr_author', 'QUARANTINED'])
  })

  it('getReadableChapter returns null when no matching readable chapter is found and returns row when found', async () => {
    let rows: Array<{ storyId: string; authorId: string }> = []
    const limit = vi.fn(async () => rows)
    const where = vi.fn(() => ({ limit }))
    const innerJoin = vi.fn(() => ({ where }))
    const from = vi.fn(() => ({ innerJoin }))
    const select = vi.fn(() => ({ from }))
    const mockDb = { select } as never

    expect(await getReadableChapter(mockDb, 'ch_missing', 'usr_1')).toBeNull()

    rows = [{ storyId: 'sty_1', authorId: 'usr_author' }]
    expect(await getReadableChapter(mockDb, 'ch_1', 'usr_1')).toEqual({
      storyId: 'sty_1',
      authorId: 'usr_author',
    })
  })
})
