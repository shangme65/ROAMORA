import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  throw new Error(
    "DATABASE_URL is required. Add your Neon connection string before running migrations.",
  );
}

const sql = neon(connectionString);
const migrationDirectory = join(dirname(fileURLToPath(import.meta.url)), "migrations");
const historyTable = "roamora_schema_migrations";

await sql`
  CREATE TABLE IF NOT EXISTS roamora_schema_migrations (
    version TEXT PRIMARY KEY,
    checksum TEXT NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

async function getAppliedMigration(version) {
  const rows = await sql`
    SELECT checksum
    FROM roamora_schema_migrations
    WHERE version = ${version}
    LIMIT 1
  `;
  return rows[0];
}

const migrationFiles = (await readdir(migrationDirectory, {
  withFileTypes: true,
}))
  .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
  .map((entry) => entry.name)
  .sort();

if (migrationFiles.length === 0) {
  throw new Error(`No SQL migrations found in ${migrationDirectory}.`);
}

for (const [index, fileName] of migrationFiles.entries()) {
  const match = fileName.match(/^(\d{4})_[a-z0-9_]+\.sql$/);
  if (!match || Number(match[1]) !== index + 1) {
    throw new Error(
      `Invalid migration sequence at ${fileName}; use four-digit, contiguous names such as 0002_add_feature.sql.`,
    );
  }

  const version = fileName.slice(0, -4);
  const migrationPath = join(migrationDirectory, fileName);
  const contents = await readFile(migrationPath, "utf8");
  const markerPattern = /^-- migrate:statement[ \t]*$/gm;
  const markerCount = (contents.match(markerPattern) ?? []).length;
  const statements = contents
    .split(/^-- migrate:statement[ \t]*\r?$/m)
    .map((statement) => statement.trim())
    .filter(Boolean);
  if (markerCount === 0 || statements.length !== markerCount) {
    throw new Error(
      `${fileName} must contain one -- migrate:statement marker per SQL statement.`,
    );
  }

  const checksum = createHash("sha256").update(contents).digest("hex");
  const applied = await getAppliedMigration(version);
  if (applied) {
    if (applied.checksum !== checksum) {
      throw new Error(
        `${fileName} differs from the applied migration checksum. Do not edit applied migrations; add a new migration file.`,
      );
    }
    console.log(`Already applied ${fileName}.`);
    continue;
  }

  try {
    await sql.transaction((transaction) => [
      transaction`SELECT pg_advisory_xact_lock(918273645)`,
      ...statements.map((statement) => transaction.query(statement)),
      transaction`
        INSERT INTO roamora_schema_migrations (version, checksum)
        VALUES (${version}, ${checksum})
      `,
    ]);
  } catch (error) {
    const concurrentApplication = await getAppliedMigration(version);
    if (concurrentApplication?.checksum === checksum) {
      console.log(`Already applied ${fileName} by another migration runner.`);
      continue;
    }
    const message =
      error instanceof Error ? error.message : "Unknown database error";
    throw new Error(
      `${fileName} failed and its transaction was rolled back: ${message}`,
      { cause: error },
    );
  }

  console.log(`Applied ${fileName} (${statements.length} statements).`);
}

console.log(`${historyTable} is up to date.`);
