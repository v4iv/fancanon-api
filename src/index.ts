import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { sentry, withSentry } from '@sentry/hono/cloudflare'
import { openAPIRouteHandler } from 'hono-openapi'

import { AppContext } from '@/types'
import { formatErrorDetails, getHostMatcher } from '@/lib/utils'
import { uwu } from './lib/assets/uwu'
import { auth } from '@/lib/auth'
import { handleFanoutBatch } from '@/lib/helpers/feed-helper'
import { handleBadgeBatch } from '@/lib/helpers/collectible-helper'
import type { BadgeQueueMessage, FanoutQueueMessage } from '@/lib/types'
import { tags } from '@/routes/v1/tags'
import { user } from '@/routes/v1/user'
import { feed } from '@/routes/v1/feed'
import { search } from '@/routes/v1/search'
import { stories } from '@/routes/v1/stories'
import { fandoms } from '@/routes/v1/fandoms'
import { history } from '@/routes/v1/history'
import { chapters } from '@/routes/v1/chapters'
import { comments } from '@/routes/v1/comments'
import { analytics } from '@/routes/v1/analytics'
import { dashboard } from '@/routes/v1/dashboard'
import { notifications } from '@/routes/v1/notifications'
import { collectibles } from '@/routes/v1/collectibles'
import { auditLogs } from '@/routes/internal/audit-logs'

const app = new Hono<AppContext>()

app.use(
  sentry(app, (env) => ({
    dsn: env.SENTRY_DSN,
    dataCollection: {
      // To disable sending user data and HTTP bodies, uncomment the lines below. For more info visit:
      // https://docs.sentry.io/platforms/javascript/guides/hono/configuration/options/#dataCollection
      // userInfo: false,
      // httpBodies: [],
    },

    // Set tracesSampleRate to 1.0 to capture 100%
    // of spans for tracing.
    tracesSampleRate: 0.1,
  })),
)

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return err.getResponse()
  }

  const details = formatErrorDetails(err)
  console.error(
    `[api] unhandled error (${c.req.method} ${c.req.path}): ${details.message}`,
    details,
  )
  return c.json({ success: false, message: 'Internal Server Error' }, 500)
})

// cors
app.use('*', async (c, next) => {
  const isAllowedHost = getHostMatcher(c.env?.ALLOWED_HOSTS ?? '')

  const corsMiddlewareHandler = cors({
    origin: (origin) => {
      // Reject missing origin in CORS
      if (!origin) return null

      // Allow localhost in local dev
      if (origin.startsWith('http://localhost:')) return origin

      // Check matcher against ALLOWED_HOSTS
      if (isAllowedHost(origin)) return origin

      return null
    },
    credentials: true,
    maxAge: 86400,
  })

  return corsMiddlewareHandler(c, next)
})

// strict origin guard for /v1/* data routes
app.use('/v1/*', async (c, next) => {
  // Allow preflight OPTIONS requests to be resolved by CORS middleware
  if (c.req.method === 'OPTIONS') {
    return next()
  }

  const origin = c.req.header('origin')
  const isAllowedHost = getHostMatcher(c.env?.ALLOWED_HOSTS ?? '')
  const isLocalDev = origin && origin.startsWith('http://localhost:')

  // Rejects direct address bar visits, api.fancanon.com, and unauthorized domains
  if (!origin || (!isLocalDev && !isAllowedHost(origin))) {
    return c.json({ success: false, message: 'Forbidden: Access denied' }, 403)
  }

  await next()
})

// session & user middleware
app.use('/v1/*', async (c, next) => {
  const session = await auth(c.env).api.getSession({
    headers: c.req.raw.headers,
  })

  if (!session) {
    c.set('user', null)
    c.set('session', null)
    await next()
    return
  }

  c.set('user', session.user)
  c.set('session', session.session)

  await next()
})

// better-auth route handler
app.on(['GET', 'POST'], '/api/auth/*', (c) => {
  return auth(c.env).handler(c.req.raw)
})

// home
app.get('/', (c) => {
  return c.body(uwu, 200, {
    'Content-Type': 'image/svg+xml',
  })
})

// routes
app.route('/v1/tags', tags)
app.route('/v1/user', user)
app.route('/v1/feed', feed)
app.route('/v1/search', search)
app.route('/v1/stories', stories)
app.route('/v1/fandoms', fandoms)
app.route('/v1/history', history)
app.route('/v1/chapters', chapters)
app.route('/v1/comments', comments)
app.route('/v1/analytics', analytics)
app.route('/v1/dashboard', dashboard)
app.route('/v1/notifications', notifications)
app.route('/v1/collectibles', collectibles)
app.route('/v1/badges', collectibles)
app.route('/internal/audit-logs', auditLogs)

// OpenAPI spec to be consumed by Scalar/Swagger
app.get(
  '/openapi',
  openAPIRouteHandler(app, {
    documentation: {
      info: {
        title: 'Fancanon API Documentation',
        version: '1.0.0',
        description: 'API documentation for Fancanon',
      },
      servers: [
        { url: 'http://localhost:8787', description: 'Local Server' },
        { url: 'https://api.fancanon.com', description: 'Production Server' },
      ],
    },
  }),
)

const handler: ExportedHandler<CloudflareBindings, unknown> = {
  fetch: app.fetch,
  async queue(batch, env, ctx) {
    if (batch.queue === 'fancanon-badge-queue') {
      await handleBadgeBatch(batch as MessageBatch<BadgeQueueMessage>, env, ctx)
    } else if (batch.queue === 'fancanon-fanout-queue') {
      await handleFanoutBatch(batch as MessageBatch<FanoutQueueMessage>, env, ctx)
    }
  },
}

export { app }

export default withSentry(
  (env: CloudflareBindings) => ({
    dsn: env.SENTRY_DSN,
    tracesSampleRate: 0.1,
  }),
  handler,
)
