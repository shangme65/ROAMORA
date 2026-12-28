import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

export class FlightProviderError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "FlightProviderError";
  }
}

function getToken() {
  const token = process.env.DUFFEL_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new FlightProviderError(
      "Flight search is not configured. Add a Duffel access token.",
      503,
    );
  }
  if (process.env.NODE_ENV === "production" && !token.startsWith("duffel_live_")) {
    throw new FlightProviderError(
      "Production flight search requires a Duffel live access token.",
      503,
    );
  }
  return token;
}

async function request(path: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(new URL(path, "https://api.duffel.com"), {
      ...init,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Duffel-Version": "v2",
        Authorization: `Bearer ${getToken()}`,
        ...init.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new FlightProviderError(
      "The flight search provider could not be reached. Please try again.",
      502,
    );
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new FlightProviderError(
        "Duffel rejected the access token or this account is not enabled for this operation.",
        503,
      );
    }
    if (response.status === 429) {
      throw new FlightProviderError(
        "Flight search is temporarily rate limited. Please try again shortly.",
        503,
      );
    }
    throw new FlightProviderError(
      "Duffel could not complete this flight request.",
      response.status >= 500 ? 502 : 422,
    );
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new FlightProviderError("Duffel returned an invalid response.", 502);
  }
}

export async function duffelGet(path: string, params: Record<string, string> = {}) {
  const url = new URL(path, "https://api.duffel.com");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return request(`${url.pathname}${url.search}`);
}

export async function duffelPost(path: string, body: unknown, params: Record<string, string> = {}) {
  const url = new URL(path, "https://api.duffel.com");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return request(`${url.pathname}${url.search}`, { method: "POST", body: JSON.stringify(body) });
}

function getSigningSecret() {
  const secret = process.env.SESSION_SECRET?.trim() || process.env.DUFFEL_ACCESS_TOKEN?.trim();
  if (!secret) throw new FlightProviderError("Set SESSION_SECRET to protect flight offers.", 503);
  return secret;
}

export function signFlightOffer(offer: Record<string, unknown>) {
  const payload = Buffer.from(JSON.stringify({ offer, expiresAt: Date.now() + 15 * 60_000 })).toString("base64url");
  const signature = createHmac("sha256", getSigningSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyFlightOfferToken(token: unknown) {
  if (typeof token !== "string" || token.length > 100_000) throw new FlightProviderError("The selected flight offer has expired.", 400);
  const [payload, signature, ...extra] = token.split(".");
  if (!payload || !signature || extra.length) throw new FlightProviderError("The selected flight offer is invalid.", 400);
  const expected = createHmac("sha256", getSigningSecret()).update(payload).digest();
  let supplied: Buffer;
  try { supplied = Buffer.from(signature, "base64url"); } catch { throw new FlightProviderError("The selected flight offer is invalid.", 400); }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw new FlightProviderError("The selected flight offer is invalid.", 400);
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { throw new FlightProviderError("The selected flight offer is invalid.", 400); }
  if (!parsed || typeof parsed !== "object" || !("offer" in parsed) || !parsed.offer || typeof parsed.offer !== "object" || !("expiresAt" in parsed) || typeof parsed.expiresAt !== "number" || parsed.expiresAt <= Date.now()) throw new FlightProviderError("The selected flight offer has expired.", 400);
  return parsed.offer as Record<string, unknown>;
}
