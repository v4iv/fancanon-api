import { describe, expect, it } from 'vitest'
import * as v from 'valibot'

import {
  activeBadgeFilter,
  buildAwardContext,
  buildCriteriaFilter,
} from '@/lib/helpers/collectible-helper'
import { BadgeEventSchema, type BadgeEvent } from '@/lib/types'

describe('Collectible Helper & Badge Evaluation', () => {
  describe('Criteria Filtering', () => {
    it('builds criteria filter for STORY_PUBLISHED event', () => {
      const event: BadgeEvent = {
        trigger: 'STORY_PUBLISHED',
        userId: 'usr_123',
        storyId: 'sty_123',
        tagSlugs: [],
      }

      const filter = buildCriteriaFilter(event)
      expect(filter).toBeDefined()
    })

    it('builds criteria filter for TAG_USED when tagSlugs are provided', () => {
      const event: BadgeEvent = {
        trigger: 'STORY_EDITED',
        userId: 'usr_123',
        storyId: 'sty_123',
        tagSlugs: ['angst', 'fluff'],
      }

      const filter = buildCriteriaFilter(event)
      expect(filter).toBeDefined()
    })

    it('returns combined or-filter when both STORY_PUBLISHED and tagSlugs are present', () => {
      const event: BadgeEvent = {
        trigger: 'STORY_PUBLISHED',
        userId: 'usr_123',
        storyId: 'sty_123',
        tagSlugs: ['alternate-universe'],
      }

      const filter = buildCriteriaFilter(event)
      expect(filter).toBeDefined()
    })

    it('returns undefined when no criteria match the event', () => {
      const event: BadgeEvent = {
        trigger: 'STORY_EDITED',
        userId: 'usr_123',
        storyId: 'sty_123',
        tagSlugs: [],
      }

      const filter = buildCriteriaFilter(event)
      expect(filter).toBeUndefined()
    })
  })

  describe('Award Context Building', () => {
    it('builds context for TAG_USED criteria', () => {
      const event: BadgeEvent = {
        trigger: 'STORY_PUBLISHED',
        userId: 'usr_123',
        storyId: 'sty_456',
        tagSlugs: ['angst'],
      }

      const context = buildAwardContext(event, { type: 'TAG_USED', tagSlug: 'angst' })
      expect(context).toEqual({ storyId: 'sty_456', tagSlug: 'angst' })
    })

    it('builds context for STORY_PUBLISHED criteria', () => {
      const event: BadgeEvent = {
        trigger: 'STORY_PUBLISHED',
        userId: 'usr_123',
        storyId: 'sty_456',
        tagSlugs: [],
      }

      const context = buildAwardContext(event, { type: 'STORY_PUBLISHED' })
      expect(context).toEqual({ storyId: 'sty_456' })
    })
  })

  describe('Active Badge Filter', () => {
    it('generates activeBadgeFilter SQL condition', () => {
      const filter = activeBadgeFilter()
      expect(filter).toBeDefined()
    })
  })

  describe('BadgeEventSchema Validation', () => {
    it('validates a valid STORY_PUBLISHED event', () => {
      const valid = {
        trigger: 'STORY_PUBLISHED',
        userId: 'usr_test',
        storyId: 'sty_test',
        tagSlugs: ['fluff'],
      }

      expect(v.parse(BadgeEventSchema, valid)).toEqual(valid)
    })

    it('validates a valid STORY_EDITED event with optional tagSlugs defaulting to empty array', () => {
      const input = {
        trigger: 'STORY_EDITED',
        userId: 'usr_test',
        storyId: 'sty_test',
      }

      const parsed = v.parse(BadgeEventSchema, input)
      expect(parsed.trigger).toBe('STORY_EDITED')
      expect(parsed.tagSlugs).toEqual([])
    })

    it('rejects an event with missing required fields', () => {
      expect(() =>
        v.parse(BadgeEventSchema, {
          trigger: 'STORY_PUBLISHED',
          userId: 'usr_test',
          // missing storyId
        }),
      ).toThrow()
    })
  })
})
