import "server-only";
import { duffelGet, FlightProviderError, signFlightOffer, verifyFlightOfferToken } from "./duffel";

function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
export type PricedFlightOffer = { offer: Record<string, unknown>; amount: number; currency: string; bookingToken: string };

export async function priceFlightOffer(token: unknown): Promise<PricedFlightOffer> {
  const selected = verifyFlightOfferToken(token);
  if (typeof selected.id !== "string") throw new FlightProviderError("The selected flight offer is invalid.", 400);
  const response = await duffelGet(`/air/offers/${encodeURIComponent(selected.id)}`);
  if (!isRecord(response) || !isRecord(response.data)) throw new FlightProviderError("Duffel returned an invalid fare confirmation.", 502);
  const offer = response.data;
  const amount = typeof offer.total_amount === "string" ? Number(offer.total_amount) : NaN;
  const currency = offer.total_currency;
  if (!Number.isFinite(amount) || amount <= 0 || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) throw new FlightProviderError("Duffel returned an invalid fare amount.", 502);
  return { offer, amount, currency, bookingToken: signFlightOffer(offer) };
}

export function isRecordValue(value: unknown): value is Record<string, unknown> { return isRecord(value); }
