# Flight search

Flight shopping uses Duffel for place suggestions, live offer requests, offer
refresh, and order creation. The access token stays on the server; browser
requests go through `/api/flights/locations` and `/api/flights/search`.

## Configure Duffel

1. Create a Duffel account and a developer test token in **Developers → Access
   tokens**. Set it as `DUFFEL_ACCESS_TOKEN` in your local `.env` file. Keep it
   server-only and never commit it.
2. Test tokens start with `duffel_test_`. They exercise the integration but do
   not provide representative schedules or prices. Use a live token
   (`duffel_live_`) only after Duffel verifies and enables your account.
3. Live production booking also needs a funded Duffel balance because ROAMORA
   creates the airline order using Duffel's balance payment method. Confirm
   live access, funding, fees, and ticketing support with Duffel before taking
   customer payments.

## Configure flight checkout

Flight checkout requires Stripe, the booking database, and `SESSION_SECRET`.
The flow refreshes the Duffel offer, authorizes the customer's card with
Stripe, creates and pays the Duffel order from the Duffel balance, then captures
the Stripe authorization. If order creation fails, ROAMORA releases the card
authorization. If the Duffel order response is ambiguous, checkout tells the
customer not to retry and to contact support.

Use Stripe test keys while developing. Forward Stripe events locally with
`stripe listen --forward-to localhost:3000/api/webhooks/stripe`, then configure
the printed signing secret as `STRIPE_WEBHOOK_SECRET`. Apply the flight booking
table migration with `npm run db:migrate` before enabling flight checkout or
cancellation.

Flight search and card checkout support USD, EUR, and GBP. The traveler form
supports adults age 12 or older. Roamora does not store card numbers or security
codes. Flight cancellation requests first show the airline's Duffel refund
quote; the customer must confirm it before the airline order is cancelled.
ROAMORA automatically refunds the card only when Duffel returns the money to
the Duffel balance. Other refund methods, airline credits, and flight changes
need support assistance.

## Search behavior and limits

- Flexible search checks the selected departure date and up to three days on
  either side. Round-trip searches shift the return date by the same offset.
- Multi-city search supports two to six dated flight legs in chronological
  order. Flexible-date windows are not combined with multi-city itineraries.
- Nearby-airport search uses the selected location's metropolitan city code.
- Search results are quotes. ROAMORA retrieves the selected Duffel offer again
  before Stripe authorization and before creating the flight order.
- Booking confirmations are stored in the database and use a private access
  link. Protect that link like a password.
- Use deployment-level rate limiting and monitor Duffel usage because flexible
  searches can make up to seven offer requests per user search.

Provider references:

- [Duffel offer requests](https://duffel.com/docs/api/offer-requests/create-offer-request)
- [Duffel offers](https://duffel.com/docs/api/offers)
- [Duffel order creation](https://duffel.com/docs/api/v2/orders/create-order)
- [Duffel order cancellation quote and confirmation](https://duffel.com/docs/guides/cancelling-an-order)
- [Duffel places](https://duffel.com/docs/api/v2/places/get-place-suggestions)
