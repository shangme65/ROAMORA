import type { Stay } from "../data/stays";

export const stayCurrencyRates = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
} as const;

export type StayCurrency = keyof typeof stayCurrencyRates;

export function calculateStayPrice(input: {
  stay: Pick<Stay, "price" | "cleaningFee" | "taxRate">;
  nights: number;
  rooms: number;
  currency: StayCurrency;
  voucher?: string;
}) {
  const subtotal = input.stay.price * input.nights * input.rooms;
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
