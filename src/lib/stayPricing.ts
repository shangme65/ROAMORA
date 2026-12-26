import type { Stay } from "../data/stays";

export const stayCurrencyRates = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
} as const;

export type StayCurrency = keyof typeof stayCurrencyRates;

export function getAverageNightlyRate(nightlyRates: number[]) {
  if (
    nightlyRates.length === 0 ||
    nightlyRates.some((rate) => !Number.isFinite(rate) || rate <= 0)
  ) {
    throw new Error("At least one valid nightly rate is required.");
  }
  return (
    Math.round(
      (nightlyRates.reduce((total, rate) => total + rate, 0) /
        nightlyRates.length) *
        100,
    ) / 100
  );
}

export function calculateStayPrice(input: {
  stay: Pick<Stay, "price" | "cleaningFee" | "taxRate">;
  nights: number;
  rooms: number;
  currency: StayCurrency;
  voucher?: string;
  nightlyRates?: number[];
}) {
  if (
    !Number.isInteger(input.nights) ||
    input.nights < 1 ||
    !Number.isInteger(input.rooms) ||
    input.rooms < 1 ||
    (input.nightlyRates !== undefined &&
      (input.nightlyRates.length !== input.nights ||
        input.nightlyRates.some(
          (rate) => !Number.isFinite(rate) || rate <= 0,
        )))
  ) {
    throw new Error("Stay pricing inputs are invalid.");
  }

  const subtotal =
    (input.nightlyRates
      ? input.nightlyRates.reduce((total, rate) => total + rate, 0)
      : input.stay.price * input.nights) * input.rooms;
  const taxes = Math.round(subtotal * input.stay.taxRate);
  const cleaningFee = input.stay.cleaningFee;
  const discount =
    input.voucher?.trim().toUpperCase() === "ROAMORA10"
      ? Math.round(subtotal * 0.1)
      : 0;
  const totalUsd = subtotal + cleaningFee + taxes - discount;
  const total = Math.round(totalUsd * stayCurrencyRates[input.currency] * 100) / 100;

  return { subtotal, cleaningFee, taxes, discount, totalUsd, total };
}
