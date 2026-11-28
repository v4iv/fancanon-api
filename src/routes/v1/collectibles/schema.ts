import * as v from 'valibot'

import { BadgeSchema } from '@/lib/types'

export const evaluateBadgeRequestSchema = v.variant('trigger', [
  v.object({
    trigger: v.literal('STORY_PUBLISHED'),
    storyId: v.string(),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
  v.object({
    trigger: v.literal('STORY_EDITED'),
    storyId: v.string(),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
  v.object({
    trigger: v.literal('CHAPTER_PUBLISHED'),
    storyId: v.string(),
    chapterId: v.optional(v.string()),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
  v.object({
    trigger: v.literal('STORY_LIKED'),
    storyId: v.string(),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
  v.object({
    trigger: v.literal('USER_FOLLOWED'),
    targetUserId: v.string(),
    tagSlugs: v.optional(v.array(v.string()), []),
  }),
])

export type EvaluateBadgeRequest = v.InferOutput<typeof evaluateBadgeRequestSchema>

export const evaluateBadgeResponseSchema = v.object({
  success: v.boolean(),
  queued: v.boolean(),
  message: v.optional(v.string()),
})

export const badgesResponseSchema = v.object({
  success: v.boolean(),
  badges: v.array(BadgeSchema),
})
