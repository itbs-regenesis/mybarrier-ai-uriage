import { defineConfig } from 'drizzle-kit';

// Used by `npm run db:generate` only. Migrations are applied by scripts/db-migrate.ts as the migrator role.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/server/db/schema.ts',
  out: './db/migrations',
  casing: 'snake_case',
  strict: true,
  verbose: true,
});
