# Database migrations

Run pending migrations before deploying application code:

```powershell
npm run db:migrate
```

Add new schema changes in `scripts/migrations/` as the next contiguous
four-digit SQL file, for example
`0003_add_search_alerts.sql`. Put `-- migrate:statement` on its own line before
each SQL statement. The runner applies each file in one Neon transaction and
records its SHA-256 checksum in `roamora_schema_migrations`.

Applied migration files are immutable. If a deployed schema needs another
change, add a new migration instead of editing an applied file. The initial
migration is idempotent so an existing database can be baselined without
dropping or replacing its current tables.
