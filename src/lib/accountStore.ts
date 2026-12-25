import "server-only";

import {
  createHmac,
  randomBytes,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { getDatabase } from "./db";

const scryptAsync = promisify(scrypt);

export type SavedSearch = {
  id: string;
  destination: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms: number;
  propertyType: string;
  createdAt: string;
};

export type TravelerAccount = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  favorites: string[];
  savedSearches: SavedSearch[];
  createdAt: string;
};

type DbAccountRow = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  password_hash: string;
  password_salt: string;
  created_at: string;
};

type DbSavedSearchRow = {
  id: string;
  destination: string;
  check_in: string;
  check_out: string;
  guests: number;
  rooms: number;
  property_type: string;
  created_at: string;
};

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET is required in production.",
    );
  }
  return "roamora-development-session-secret";
}

async function hashPassword(password: string, salt: string) {
  const result = await scryptAsync(password, salt, 64);
  return (result as Buffer).toString("hex");
}

function signToken(randomToken: string) {
  return createHmac("sha256", getSessionSecret())
    .update(randomToken)
    .digest("hex");
}

function isValidSessionToken(token: string) {
  const [randomToken, signature] = token.split(".");
  if (!randomToken || !signature || signature.length !== 64) return false;
  const expected = Buffer.from(signToken(randomToken), "hex");
  const supplied = Buffer.from(signature, "hex");
  return (
    expected.length === supplied.length &&
    timingSafeEqual(expected, supplied)
  );
}

function mapAccount(
  row: DbAccountRow,
  favorites: string[],
  savedSearches: SavedSearch[],
): TravelerAccount {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    passwordHash: row.password_hash,
    passwordSalt: row.password_salt,
    favorites,
    savedSearches,
    createdAt: row.created_at,
  };
}

function mapSavedSearch(row: DbSavedSearchRow): SavedSearch {
  return {
    id: row.id,
    destination: row.destination,
    checkIn: row.check_in,
    checkOut: row.check_out,
    guests: row.guests,
    rooms: row.rooms,
    propertyType: row.property_type,
    createdAt: row.created_at,
  };
}

async function getAccountById(id: string) {
  const sql = getDatabase();
  const accountRows = (await sql`
    SELECT
      id, first_name, last_name, email, password_hash,
      password_salt, created_at::text AS created_at
    FROM accounts
    WHERE id = ${id}
    LIMIT 1
  `) as DbAccountRow[];
  if (!accountRows[0]) return undefined;

  const favoriteRows = (await sql`
    SELECT stay_slug
    FROM favorites
    WHERE account_id = ${id}
    ORDER BY created_at ASC
  `) as { stay_slug: string }[];
  const searchRows = (await sql`
    SELECT
      id, destination, check_in::text AS check_in,
      check_out::text AS check_out, guests, rooms,
      property_type, created_at::text AS created_at
    FROM saved_searches
    WHERE account_id = ${id}
    ORDER BY created_at DESC
    LIMIT 10
  `) as DbSavedSearchRow[];

  return mapAccount(
    accountRows[0],
    favoriteRows.map((row) => row.stay_slug),
    searchRows.map(mapSavedSearch),
  );
}

export async function createAccount(input: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}) {
  const sql = getDatabase();
  const passwordSalt = randomBytes(16).toString("hex");
  const passwordHash = await hashPassword(input.password, passwordSalt);
  const accountId = randomUUID();
  const normalizedEmail = input.email.trim().toLowerCase();

  const rows = (await sql`
    INSERT INTO accounts (
      id, first_name, last_name, email, password_hash, password_salt
    ) VALUES (
      ${accountId}, ${input.firstName.trim()}, ${input.lastName.trim()},
      ${normalizedEmail}, ${passwordHash}, ${passwordSalt}
    )
    ON CONFLICT (email) DO NOTHING
    RETURNING
      id, first_name, last_name, email, password_hash,
      password_salt, created_at::text AS created_at
  `) as DbAccountRow[];

  if (!rows[0]) return undefined;
  return mapAccount(rows[0], [], []);
}

export async function authenticateAccount(email: string, password: string) {
  const sql = getDatabase();
  const rows = (await sql`
    SELECT
      id, first_name, last_name, email, password_hash,
      password_salt, created_at::text AS created_at
    FROM accounts
    WHERE email = ${email.trim().toLowerCase()}
    LIMIT 1
  `) as DbAccountRow[];
  if (!rows[0]) return undefined;

  const suppliedHash = await hashPassword(password, rows[0].password_salt);
  const storedHash = Buffer.from(rows[0].password_hash, "hex");
  const suppliedBuffer = Buffer.from(suppliedHash, "hex");
  if (
    storedHash.length !== suppliedBuffer.length ||
    !timingSafeEqual(storedHash, suppliedBuffer)
  ) {
    return undefined;
  }

  return getAccountById(rows[0].id);
}

export async function createSession(accountId: string) {
  const sql = getDatabase();
  const randomToken = randomBytes(32).toString("hex");
  const token = `${randomToken}.${signToken(randomToken)}`;
  const expiresAt = new Date(
    Date.now() + 7 * 24 * 60 * 60 * 1000,
  ).toISOString();

  await sql`
    INSERT INTO sessions (token, account_id, expires_at)
    VALUES (${token}, ${accountId}, ${expiresAt})
  `;
  return { token, expiresAt };
}

export async function getSessionAccount(token?: string) {
  if (!token || !isValidSessionToken(token)) return undefined;

  const sql = getDatabase();
  const rows = (await sql`
    SELECT account_id
    FROM sessions
    WHERE token = ${token} AND expires_at > NOW()
    LIMIT 1
  `) as { account_id: string }[];
  if (!rows[0]) return undefined;
  return getAccountById(rows[0].account_id);
}

export async function deleteSession(token?: string) {
  if (!token) return;
  const sql = getDatabase();
  await sql`DELETE FROM sessions WHERE token = ${token}`;
}

export async function addFavorite(accountId: string, staySlug: string) {
  const sql = getDatabase();
  await sql`
    INSERT INTO favorites (account_id, stay_slug)
    VALUES (${accountId}, ${staySlug})
    ON CONFLICT (account_id, stay_slug) DO NOTHING
  `;
  return getAccountById(accountId);
}

export async function removeFavorite(accountId: string, staySlug: string) {
  const sql = getDatabase();
  await sql`
    DELETE FROM favorites
    WHERE account_id = ${accountId} AND stay_slug = ${staySlug}
  `;
  return getAccountById(accountId);
}

export async function addSavedSearch(
  accountId: string,
  search: Omit<SavedSearch, "id" | "createdAt">,
) {
  const sql = getDatabase();
  const searchId = randomUUID();
  await sql`
    INSERT INTO saved_searches (
      id, account_id, destination, check_in, check_out,
      guests, rooms, property_type
    ) VALUES (
      ${searchId}, ${accountId}, ${search.destination},
      ${search.checkIn}, ${search.checkOut}, ${search.guests},
      ${search.rooms}, ${search.propertyType}
    )
  `;
  await sql`
    DELETE FROM saved_searches
    WHERE id IN (
      SELECT id
      FROM saved_searches
      WHERE account_id = ${accountId}
      ORDER BY created_at DESC
      OFFSET 10
    )
  `;
  return getAccountById(accountId);
}

export async function removeSavedSearch(accountId: string, searchId: string) {
  const sql = getDatabase();
  await sql`
    DELETE FROM saved_searches
    WHERE account_id = ${accountId} AND id = ${searchId}
  `;
  return getAccountById(accountId);
}
