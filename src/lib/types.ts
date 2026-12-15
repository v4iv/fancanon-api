import * as v from 'valibot'

import { Languages } from '@/lib/constants'
import {
  activityVerbEnum,
  chapterStatusEnum,
  collectibleCategoryEnum,
  contentRatingEnum,
  reportPriorityEnum,
  reportStatusEnum,
  reportTargetTypeEnum,
  tagTypeEnum,
  visibilityEnum,
} from '@/lib/db/schema'

export const ContentRatingSchema = v.picklist(contentRatingEnum.enumValues)
export const TagTypeSchema = v.picklist(tagTypeEnum.enumValues)
export const VisibilitySchema = v.picklist(visibilityEnum.enumValues)
export const ChapterStatusSchema = v.picklist(chapterStatusEnum.enumValues)
export const LanguageSchema = v.enum(Languages)
export const CompletionSchema = v.picklist(['any', 'ongoing', 'completed'])
export const ReportStatusSchema = v.picklist(reportStatusEnum.enumValues)
export const ReportPrioritySchema = v.picklist(reportPriorityEnum.enumValues)
export const ReportTargetTypeSchema = v.picklist(reportTargetTypeEnum.enumValues)

export type VisibilityType = v.InferOutput<typeof VisibilitySchema>
export type ChapterStatusType = v.InferOutput<typeof ChapterStatusSchema>

export type ReportStatus = v.InferOutput<typeof ReportStatusSchema>
export type ReportPriority = v.InferOutput<typeof ReportPrioritySchema>
export type ReportTargetType = v.InferOutput<typeof ReportTargetTypeSchema>

export const DuplicateReportEntrySchema = v.object({
  reason: v.string(),
  description: v.nullable(v.string()),
  reportedAt: v.string(),
})

export type DuplicateReportEntry = v.InferOutput<typeof DuplicateReportEntrySchema>

export const ReportContentSnapshotSchema = v.variant('targetType', [
  v.object({
    targetType: v.literal('STORY'),
    id: v.string(),
    authorId: v.string(),
    title: v.string(),
    description: v.nullable(v.string()),
    contentRating: v.string(),
    language: v.string(),
    updatedAt: v.string(),
  }),
  v.object({
    targetType: v.literal('CHAPTER'),
    id: v.string(),
    storyId: v.string(),
    authorId: v.string(),
    chapterIndex: v.nullable(v.number()),
    title: v.string(),
    content: v.string(),
    updatedAt: v.string(),
  }),
  v.object({
    targetType: v.literal('COMMENT'),
    id: v.string(),
    chapterId: v.string(),
    authorId: v.string(),
    parentId: v.nullable(v.string()),
    content: v.string(),
    updatedAt: v.string(),
  }),
  v.object({
    targetType: v.literal('USER'),
    id: v.string(),
    name: v.string(),
    username: v.nullable(v.string()),
    displayUsername: v.nullable(v.string()),
    image: v.nullable(v.string()),
    updatedAt: v.string(),
  }),
])

export type ReportContentSnapshot = v.InferOutput<typeof ReportContentSnapshotSchema>

export const UserSchema = v.object({
  id: v.string(),
  name: v.string(),
  email: v.string(),
  emailVerified: v.boolean(),
  image: v.optional(v.nullable(v.string())),
  username: v.optional(v.nullable(v.string())),
  displayUsername: v.optional(v.nullable(v.string())),
  explicitConsentAt: v.optional(v.nullable(v.date())),
  explicitConsentVersion: v.optional(v.nullable(v.number())),
  createdAt: v.date(),
  updatedAt: v.date(),
})

export type UserType = v.InferOutput<typeof UserSchema>

export const StorySchema = v.object({
  id: v.string(),
  authorId: v.string(),
  title: v.string(),
  description: v.string(),
  contentRating: ContentRatingSchema,
  language: LanguageSchema,
  completed: v.boolean(),
  likeCount: v.number(),
  wordCount: v.number(),
  viewCount: v.number(),
  chapterCount: v.number(),
  commentCount: v.number(),
  readLaterCount: v.number(),
  meta: v.nullable(v.any()),
  score: v.number(),
  author: v.pick(UserSchema, ['id', 'username']),
  tags: v.array(
    v.object({
      tag: v.object({
        id: v.string(),
        name: v.string(),
        slug: v.string(),
        type: TagTypeSchema,
      }),
    }),
  ),
  fandoms: v.array(
    v.object({
      fandom: v.object({
        id: v.string(),
        name: v.string(),
        slug: v.string(),
      }),
    }),
  ),
  likes: v.array(
    v.object({
      userId: v.string(),
      storyId: v.string(),
    }),
  ),
  readLaters: v.array(
    v.object({
      userId: v.string(),
      storyId: v.string(),
    }),
  ),
  createdAt: v.date(),
  updatedAt: v.date(),
})

export type StoryType = v.InferOutput<typeof StorySchema>

export const ChapterEmbedSchema = v.object({
  provider: v.picklist(['spotify', 'apple-music']),
  url: v.pipe(v.string(), v.url()),
})

export type ChapterEmbedType = v.InferOutput<typeof ChapterEmbedSchema>

export const FanoutMessageSchema = v.object({
  activityId: v.string(),
  actorId: v.optional(v.string()),
  storyId: v.optional(v.string()),
})

export type FanoutQueueMessage = v.InferOutput<typeof FanoutMessageSchema>

export const CollectibleCategorySchema = v.picklist(collectibleCategoryEnum.enumValues)

export const BadgeSchema = v.object({
  id: v.string(),
  name: v.string(),
  slug: v.string(),
  description: v.nullable(v.string()),
  icon: v.nullable(v.string()),
  category: CollectibleCategorySchema,
  criteria: v.any(),
  active: v.boolean(),
  startsAt: v.nullable(v.date()),
  expiresAt: v.nullable(v.date()),
  createdAt: v.date(),
  updatedAt: v.date(),
})

export type BadgeType = v.InferOutput<typeof BadgeSchema>

export const BadgeEventSchema = v.variant('trigger', [
  v.object({
    trigger: v.literal('STORY_PUBLISHED'),
    userId: v.string(),
    storyId: v.string(),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
  v.object({
    trigger: v.literal('STORY_EDITED'),
    userId: v.string(),
    storyId: v.string(),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
  v.object({
    trigger: v.literal('CHAPTER_PUBLISHED'),
    userId: v.string(),
    storyId: v.string(),
    chapterId: v.optional(v.string()),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
  v.object({
    trigger: v.literal('STORY_LIKED'),
    userId: v.string(),
    storyId: v.string(),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
  v.object({
    trigger: v.literal('USER_FOLLOWED'),
    userId: v.string(),
    targetUserId: v.string(),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
])

export type BadgeEvent = v.InferOutput<typeof BadgeEventSchema>
export type BadgeQueueMessage = BadgeEvent

export const ChapterSchema = v.object({
  id: v.string(),
  storyId: v.string(),
  authorId: v.string(),
  title: v.optional(v.string()),
  chapterIndex: v.number(),
  content: v.string(),
  embed: ChapterEmbedSchema,
  viewCount: v.number(),
  author: v.object({
    id: v.string(),
    username: v.string(),
    image: v.string(),
    name: v.string(),
  }),
  bookmarks: v.array(
    v.object({
      userId: v.string(),
      chapterId: v.string(),
    }),
  ),
  createdAt: v.date(),
  updatedAt: v.date(),
})

export type ChapterType = v.InferOutput<typeof ChapterSchema>

export type CommentType = {
  id: string
  chapterId: string
  authorId: string
  parentId: string | null
  content: string
  likeCount: number
  replyCount: number
  author: Pick<UserType, 'id' | 'name' | 'image' | 'username'>
  likes: { userId: string; commentId: string }[]
  depth: number
  replies: CommentType[]
  createdAt: Date
  updatedAt: Date
}

// GenericSchema Annotation: Applied to CommentSchema so TypeScript can resolve self-referential recursive schemas cleanly.
export const CommentSchema: v.GenericSchema<CommentType> = v.object({
  id: v.string(),
  chapterId: v.string(),
  authorId: v.string(),
  parentId: v.nullable(v.string()),
  content: v.string(),
  likeCount: v.number(),
  replyCount: v.number(),
  author: v.pick(UserSchema, ['id', 'image', 'name', 'username']),
  likes: v.array(
    v.object({
      userId: v.string(),
      commentId: v.string(),
    }),
  ),
  depth: v.number(),
  replies: v.array(v.lazy(() => CommentSchema)),
  createdAt: v.date(),
  updatedAt: v.date(),
})

export const StatsSchema = v.object({
  totalStories: v.number(),
  totalChapters: v.number(),
  totalLikes: v.number(),
  totalViews: v.number(),
  totalComments: v.number(),
  totalReadLaters: v.number(),
})

export type StatsType = v.InferOutput<typeof StatsSchema>

// TODO: complete Notification Schema
export const NotificationSchema = v.object({
  id: v.string(),
  verb: v.picklist(activityVerbEnum.enumValues),
})
