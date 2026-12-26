import "server-only";

import { FlightProviderError, postAmadeusJson, signFlightOffer, verifyFlightOfferToken } from "./amadeus";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export type PricedFlightOffer = {
  offer: Record<string, unknown>;
  amount: number;
  currency: string;
  bookingToken: string;
};

export async function priceFlightOffer(token: unknown): Promise<PricedFlightOffer> {
  const selectedOffer = verifyFlightOfferToken(token);
  const response = await postAmadeusJson(
    "/v1/shopping/flight-offers/pricing",
    {
      data: {
        type: "flight-offers-pricing",
        flightOffers: [selectedOffer],
      },
    },
  );
  if (
    !isRecord(response) ||
    !isRecord(response.data) ||
    !Array.isArray(response.data.flightOffers) ||
    !isRecord(response.data.flightOffers[0])
  ) {
    throw new FlightProviderError(
      "Amadeus returned an invalid fare confirmation.",
      502,
    );
  }

  const offer = response.data.flightOffers[0];
  const price = isRecord(offer.price) ? offer.price : {};
  const value = price.grandTotal ?? price.total;
  const amount = typeof value === "string" ? Number(value) : NaN;
  const currency = price.currency;
  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    typeof currency !== "string" ||
    !/^[A-Z]{3}$/.test(currency)
  ) {
    throw new FlightProviderError(
      "Amadeus returned an invalid fare amount.",
      502,
    );
  }

  return {
    offer,
    amount,
    currency,
    bookingToken: signFlightOffer(offer),
  };
}

export function isRecordValue(value: unknown): value is Record<string, unknown> {
  return isRecord(value);
}
