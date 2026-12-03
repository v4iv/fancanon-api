import 'dotenv/config'
import { defineConfig } from 'drizzle-kit'

export default process.env.D1_LOCAL_DB_PATH
  ? defineConfig({
      schema: './src/lib/db/d1/audit.schema.ts',
      dialect: 'sqlite',
      dbCredentials: {
        url: process.env.D1_LOCAL_DB_PATH,
      },
      verbose: true,
      strict: true,
    })
  : defineConfig({
      schema: './src/lib/db/d1/audit.schema.ts',
      dialect: 'sqlite',
      driver: 'd1-http',
      dbCredentials: {
        accountId: process.env.CLOUDFLARE_ACCOUNT_ID!,
        databaseId: process.env.CLOUDFLARE_D1_DATABASE_ID!,
        token: process.env.CLOUDFLARE_D1_TOKEN!,
      },
      verbose: true,
      strict: true,
    })
