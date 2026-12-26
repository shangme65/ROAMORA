import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

type AmadeusConfig = {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
};

type CachedToken = {
  accessToken: string;
  expiresAt: number;
  configKey: string;
};

export class FlightProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "FlightProviderError";
  }
}

let cachedToken: CachedToken | undefined;
let tokenRequest:
  | { configKey: string; promise: Promise<string> }
  | undefined;

function getConfig(): AmadeusConfig {
  const clientId = process.env.AMADEUS_CLIENT_ID?.trim();
  const clientSecret = process.env.AMADEUS_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new FlightProviderError(
      "Live flight search is not configured. Add Amadeus API credentials.",
      503,
    );
  }

  const environment = process.env.AMADEUS_ENV?.trim() || "test";
  if (environment !== "test" && environment !== "production") {
    throw new FlightProviderError(
      "AMADEUS_ENV must be set to test or production.",
      503,
    );
  }
  if (process.env.NODE_ENV === "production" && environment !== "production") {
    throw new FlightProviderError(
      "Set AMADEUS_ENV=production to enable live flight search in production.",
      503,
    );
  }

  return {
    baseUrl:
      environment === "production"
        ? "https://api.amadeus.com"
        : "https://test.api.amadeus.com",
    clientId,
    clientSecret,
  };
}

function configKey(config: AmadeusConfig) {
  return `${config.baseUrl}:${config.clientId}`;
}

async function requestJson(
  url: URL,
  init: RequestInit,
  operation: "token" | "provider",
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new FlightProviderError(
      "The flight search provider could not be reached. Please try again.",
      502,
    );
  }

  if (!response.ok) {
    if (operation === "token" || response.status === 401) {
      throw new FlightProviderError(
        "Amadeus rejected the API credentials. Check the configured environment and keys.",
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
      "Amadeus could not complete this request.",
      response.status >= 500 ? 502 : 422,
    );
  }

  try {
    return (await response.json()) as unknown;
  } catch {
    throw new FlightProviderError(
      "The flight search provider returned an invalid response.",
      502,
    );
  }
}

async function requestAccessToken(config: AmadeusConfig) {
  const url = new URL("/v1/security/oauth2/token", config.baseUrl);
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
  const payload = await requestJson(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    },
    "token",
  );
  if (
    !payload ||
    typeof payload !== "object" ||
    !("access_token" in payload) ||
    typeof payload.access_token !== "string" ||
    !("expires_in" in payload) ||
    typeof payload.expires_in !== "number"
  ) {
    throw new FlightProviderError(
      "Amadeus returned an invalid authentication response.",
      502,
    );
  }

  const accessToken = payload.access_token;
  cachedToken = {
    accessToken,
    expiresAt: Date.now() + payload.expires_in * 1000,
    configKey: configKey(config),
  };
  return accessToken;
}

async function getAccessToken(config: AmadeusConfig) {
  const key = configKey(config);
  if (
    cachedToken?.configKey === key &&
    cachedToken.expiresAt > Date.now() + 30_000
  ) {
    return cachedToken.accessToken;
  }

  if (tokenRequest?.configKey !== key) {
    tokenRequest = {
      configKey: key,
      promise: requestAccessToken(config),
    };
  }

  const currentRequest = tokenRequest;
  try {
    return await currentRequest.promise;
  } finally {
    if (tokenRequest === currentRequest) tokenRequest = undefined;
  }
}

export async function getAmadeusJson(
  path: string,
  parameters: Record<string, string>,
) {
  const config = getConfig();
  const url = new URL(path, config.baseUrl);
  for (const [key, value] of Object.entries(parameters)) {
    url.searchParams.set(key, value);
  }

  const accessToken = await getAccessToken(config);
  return requestJson(
    url,
    { headers: { Authorization: `Bearer ${accessToken}` } },
    "provider",
  );
}

export async function postAmadeusJson(path: string, body: unknown) {
  const config = getConfig();
  const url = new URL(path, config.baseUrl);
  const accessToken = await getAccessToken(config);
  return requestJson(
    url,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/vnd.amadeus+json",
      },
      body: JSON.stringify(body),
    },
    "provider",
  );
}

function getOfferSigningSecret() {
  const secret = process.env.AMADEUS_CLIENT_SECRET?.trim();
  if (!secret) {
    throw new FlightProviderError(
      "Live flight booking is not configured. Add Amadeus API credentials.",
      503,
    );
  }
  return secret;
}

export function signFlightOffer(offer: Record<string, unknown>) {
  const payload = Buffer.from(
    JSON.stringify({ offer, expiresAt: Date.now() + 15 * 60_000 }),
  ).toString("base64url");
  const signature = createHmac("sha256", getOfferSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyFlightOfferToken(token: unknown) {
  if (typeof token !== "string" || token.length > 100_000) {
    throw new FlightProviderError("The selected flight offer has expired.", 400);
  }
  const [payload, signature, ...extra] = token.split(".");
  if (!payload || !signature || extra.length > 0) {
    throw new FlightProviderError("The selected flight offer is invalid.", 400);
  }
  const expected = createHmac("sha256", getOfferSigningSecret())
    .update(payload)
    .digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, "base64url");
  } catch {
    throw new FlightProviderError("The selected flight offer is invalid.", 400);
  }
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    throw new FlightProviderError("The selected flight offer is invalid.", 400);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new FlightProviderError("The selected flight offer is invalid.", 400);
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("offer" in parsed) ||
    typeof parsed.offer !== "object" ||
    parsed.offer === null ||
    !("expiresAt" in parsed) ||
    typeof parsed.expiresAt !== "number" ||
    parsed.expiresAt <= Date.now()
  ) {
    throw new FlightProviderError("The selected flight offer has expired.", 400);
  }
  return parsed.offer as Record<string, unknown>;
}
