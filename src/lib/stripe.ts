import "server-only";

import Stripe from "stripe";

export class PaymentProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PaymentProviderError";
  }
}

let stripeClient: Stripe | undefined;

export function getStripeClient() {
  if (stripeClient) return stripeClient;
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new PaymentProviderError(
      "Stripe checkout is not configured. Add STRIPE_SECRET_KEY.",
      503,
    );
  }
  stripeClient = new Stripe(secretKey);
  return stripeClient;
}
