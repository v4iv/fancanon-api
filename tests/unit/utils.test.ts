import { describe, expect, it } from 'vitest'
import { getConnectionString } from '@/lib/db'
import { formatErrorDetails, getHostMatcher } from '@/lib/utils'

describe('getHostMatcher', () => {
  it('matches exact hostnames', () => {
    const matcher = getHostMatcher('fancanon.com, localhost')
    expect(matcher('https://fancanon.com')).toBe(true)
    expect(matcher('http://localhost:5173')).toBe(true)
    expect(matcher('https://other.com')).toBe(false)
  })

  it('matches wildcard subdomains with *.domain.com', () => {
    const matcher = getHostMatcher('*.fancanon.com')
    expect(matcher('https://api.fancanon.com')).toBe(true)
    expect(matcher('https://staging.api.fancanon.com')).toBe(true)
    expect(matcher('https://fancanon.com')).toBe(true)
    expect(matcher('https://notfancanon.com')).toBe(false)
    expect(matcher('https://evil-fancanon.com')).toBe(false)
  })

  it('handles spaces and empty segments gracefully in rawEnv', () => {
    const matcher = getHostMatcher('  fancanon.com ,  , *.fancanon.com  ')
    expect(matcher('https://fancanon.com')).toBe(true)
    expect(matcher('https://preview.fancanon.com')).toBe(true)
    expect(matcher('https://external.org')).toBe(false)
  })

  it('returns false for invalid or malformed origin URLs', () => {
    const matcher = getHostMatcher('fancanon.com')
    expect(matcher('not-a-valid-url')).toBe(false)
    expect(matcher('')).toBe(false)
  })
})

describe('formatErrorDetails', () => {
  it('extracts message, code, and nested cause from Errors', () => {
    const cause = Object.assign(new Error('CANCEL_UNANSWERED'), { code: 'CANCEL_UNANSWERED' })
    const err = Object.assign(new Error('Failed query'), { code: 'QUERY_TIMEOUT', cause })

    const details = formatErrorDetails(err)
    expect(details.message).toBe('Failed query')
    expect(details.code).toBe('QUERY_TIMEOUT')
    expect(details.cause).toEqual({
      message: 'CANCEL_UNANSWERED',
      code: 'CANCEL_UNANSWERED',
    })
  })

  it('handles non-Error thrown values', () => {
    expect(formatErrorDetails('boom')).toEqual({
      message: 'boom',
      code: undefined,
      cause: undefined,
    })
  })
})

describe('getConnectionString', () => {
  it('prefers DIRECT_URL over DATABASE_URL and HYPERDRIVE', () => {
    expect(
      getConnectionString({
        DIRECT_URL: 'postgres://direct',
        DATABASE_URL: 'postgres://pooler',
        HYPERDRIVE: { connectionString: 'postgres://hyperdrive' },
      }),
    ).toBe('postgres://direct')
  })

  it('falls back to DATABASE_URL then HYPERDRIVE', () => {
    expect(
      getConnectionString({
        DATABASE_URL: 'postgres://pooler',
        HYPERDRIVE: { connectionString: 'postgres://hyperdrive' },
      }),
    ).toBe('postgres://pooler')

    expect(
      getConnectionString({
        HYPERDRIVE: { connectionString: 'postgres://hyperdrive' },
      }),
    ).toBe('postgres://hyperdrive')
  })

  it('throws when no connection string is configured', () => {
    expect(() => getConnectionString({})).toThrow('Database connection string is not set')
  })
})
