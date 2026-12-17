import { auth } from '@/lib/auth'
import type { Database } from '@/lib/db'

export type AppBindings = CloudflareBindings & {
  AUDIT_DB: D1Database
  AUDIT_API_SECRET: string
  DIRECT_URL?: string
}

export type AppContext = {
  Bindings: AppBindings
  Variables: {
    db: Database
    user: typeof auth.$Infer.Session.user | null
    session: typeof auth.$Infer.Session.session | null
  }
}
