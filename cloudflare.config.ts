import { bindings, defineConfig, triggers } from 'cf/config'

/**
 * Secret-like files were detected but not read or migrated: .dev.vars, .env, .env.example. Only `secrets.required` entries are migrated.
 * @see https://developers.cloudflare.com/workers/configuration/secrets/
 */

export default defineConfig({
  worker: {
    name: 'fancanon-api',
    compatibilityDate: '2026-07-16',
    compatibilityFlags: ['nodejs_compat', 'nodejs_compat_populate_process_env'],
    entrypoint: 'src/index.ts',
    workersDev: true,
    previewUrls: true,
    observability: {
      enabled: true,
      headSamplingRate: 1,
    },
    triggers: [
      triggers.queue({
        maxBatchSize: 10,
        maxBatchTimeout: 5,
        maxRetries: 3,
        name: 'fancanon-fanout-queue',
      }),
      triggers.queue({
        maxBatchSize: 10,
        maxBatchTimeout: 5,
        maxRetries: 3,
        name: 'fancanon-badge-queue',
      }),
    ],
    env: {
      AUDIT_DB: bindings.d1({
        name: 'fancanon-audit-log',
        id: '7469db4a-9a65-41e0-88a9-be1cee964db0',
      }),
      HYPERDRIVE: bindings.hyperdrive({
        id: '0436bf780f3d4e48994dfff31287caf3',
        dev: {
          connectionString: 'postgres://root:mysecretpassword@localhost:5432/local',
        },
      }),
      FANOUT_QUEUE: bindings.queue({
        name: 'fancanon-fanout-queue',
      }),
      BADGE_QUEUE: bindings.queue({
        name: 'fancanon-badge-queue',
      }),
    },
  },
})
