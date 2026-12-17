import { createId } from '@paralleldrive/cuid2'
import { text } from 'drizzle-orm/pg-core'

export const cuid = (name = 'id') => text(name).$defaultFn(createId).primaryKey()

// Cache the compiled match function across request lifetimes (0ms CPU cost per request)
let cachedMatcher: ((origin: string) => boolean) | null = null
let cachedEnvString: string | null = null

export function getHostMatcher(rawEnv: string) {
  if (cachedMatcher && cachedEnvString === rawEnv) {
    return cachedMatcher
  }

  const hosts = (rawEnv || '')
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean)

  const exactHosts = new Set<string>()
  const wildcardDomains: string[] = []

  for (const host of hosts) {
    if (host.startsWith('*.')) {
      wildcardDomains.push(host.slice(2))
    } else {
      exactHosts.add(host)
    }
  }

  // Pure string comparison — 0ms Regex creation, zero CPU overhead
  cachedMatcher = (origin: string): boolean => {
    try {
      const hostname = new URL(origin).hostname

      // 1. O(1) Instant exact match check
      if (exactHosts.has(hostname)) return true

      // 2. Simple string end-matching for subdomains
      return wildcardDomains.some(
        (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
      )
    } catch {
      return false
    }
  }

  cachedEnvString = rawEnv
  return cachedMatcher
}

/** Extracts message, code, cause, and stack from thrown errors for structured logging. */
export function formatErrorDetails(err: unknown) {
  if (!(err instanceof Error)) {
    return { message: String(err), code: undefined, cause: undefined }
  }

  const errWithCode = err as Error & { code?: unknown }
  const cause =
    err.cause instanceof Error
      ? {
          message: err.cause.message,
          code: (err.cause as Error & { code?: unknown }).code,
        }
      : err.cause !== undefined
        ? String(err.cause)
        : undefined

  return {
    message: err.message,
    code: errWithCode.code,
    cause,
    stack: err.stack,
  }
}
