# Flight search

Flight shopping uses Amadeus Self-Service APIs for city/airport suggestions and
flight offers. The API credentials stay on the server; browser requests go
through `/api/flights/locations` and `/api/flights/search`.

## Configure Amadeus

1. Create an application in [Amadeus for Developers](https://developers.amadeus.com/).
2. In **My Apps**, open your app and copy its **API Key** to
   `AMADEUS_CLIENT_ID` (the client ID) and its **API Secret** to
   `AMADEUS_CLIENT_SECRET`. These are separate from your Amadeus account
   password. Do not put either value in a `NEXT_PUBLIC_` variable or commit it.
3. Keep `AMADEUS_ENV=test` for local development. Set
   `AMADEUS_ENV=production` only after Amadeus has approved live credentials.

Production deployments refuse to use the test environment. The test dataset is
limited and may return no offers for some routes or dates.

## Configure paid flight checkout

1. Create Stripe API keys at [Stripe Developers](https://dashboard.stripe.com/apikeys).
   Set the secret key in `STRIPE_SECRET_KEY` and the publishable key in
   `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`. Use test keys while developing.
2. Forward Stripe events locally with
   `stripe listen --forward-to localhost:3000/api/webhooks/stripe`, then set
   the printed signing secret in `STRIPE_WEBHOOK_SECRET`. Configure the same
   webhook endpoint in the production Stripe dashboard.
3. Apply the new booking table migration with `npm run db:migrate` before
   enabling flight checkout.

Roamora confirms the fare with Amadeus, places a card authorization with
Stripe, creates the Amadeus flight order, then captures the authorized payment.
If the fare changes, the authorization is released and the user must review
the new total. If a provider response is ambiguous, checkout asks the user to
contact support instead of risking a duplicate order.

Flight search and card checkout support USD, EUR, and GBP, using the currency
returned by Amadeus for the selected offer. Stripe's Payment Element follows
the browser locale for its card form. Other local payment methods are not
enabled in flight checkout because the booking flow requires card
authorization followed by capture only after Amadeus accepts the order. The
traveler form supports adults age 12 or older; child and infant bookings are
not implemented. Roamora does not store card numbers or security codes.

An accepted Amadeus order is not a promise that an airline ticket has been
issued. Live ticketing depends on Amadeus production approval and the applicable
consolidator/airline arrangements. Confirm those terms with Amadeus before
accepting live payments. Flight cancellation, changes, and refunds are not
implemented in this flow.

## Search behavior and limits

- Flexible search checks the selected departure date and up to three days on
  either side. Round-trip searches move the return date by the same offset so
  trip length remains unchanged.
- Multi-city search supports two to six dated flight legs in chronological
  order. Flexible-date windows are not combined with multi-city itineraries.
- When nearby airports are enabled, the selected location's IATA metropolitan
  city code is sent to Amadeus. This searches airports in that metro group; it
  is not a configurable-distance search across neighboring cities.
- Search results are quotes. Amadeus re-prices the signed server-issued offer
  before Stripe authorization and again before creating the flight order.
- Booking confirmations are stored in the database and can be opened with the
  private access link returned at checkout. Protect that link like a password.
- Use deployment-level rate limiting and monitor Amadeus quota because flexible
  searches make up to seven offer requests per user search.

Provider references:

- [Flight Offers Search API](https://raw.githubusercontent.com/amadeus4dev/amadeus-open-api-specification/main/spec/json/FlightOffersSearch_v2_swagger_specification.json)
- [Flight Offers Price API](https://raw.githubusercontent.com/amadeus4dev/amadeus-open-api-specification/main/spec/json/FlightOffersPrice_v1_swagger_specification.json)
- [Flight Create Orders API](https://raw.githubusercontent.com/amadeus4dev/amadeus-open-api-specification/main/spec/json/FlightCreateOrders_v1_swagger_specification.json)
- [Airport and City Search API](https://raw.githubusercontent.com/amadeus4dev/amadeus-open-api-specification/main/spec/json/AirportCitySearch_v1_swagger_specification.json)
