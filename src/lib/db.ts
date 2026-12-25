import "server-only";

import { neon } from "@neondatabase/serverless";
import type { NeonQueryFunction } from "@neondatabase/serverless";

let database: NeonQueryFunction<false, false> | undefined;

export function hasDatabaseConnection() {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getDatabase() {
  if (database) return database;

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is required. Add your Neon connection string to .env.",
    );
  }

  database = neon(connectionString);
  return database;
}
