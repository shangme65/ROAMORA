# Features Your Website Needs

The features below are arranged by implementation priority. Build and validate each phase before moving to the next one.

## 1. MVP: Core Booking Experience

These features are required for the website to provide a usable end-to-end booking experience.

### Flight search and comparison

- One-way, round-trip, and multi-city journeys (Duffel multi-city search supports 2–6 legs; see [FLIGHT_SEARCH.md](./FLIGHT_SEARCH.md))
- Economy, premium economy, business, and first class
- Passenger count and traveler types
- Stops, airlines, baggage, departure times, and duration filters
- Flexible dates and nearby-airport searches (Duffel; ±3 days and metro-area airports; see [FLIGHT_SEARCH.md](./FLIGHT_SEARCH.md))
- Date or route-based price calendar
- Flight-order booking through Duffel with Stripe card authorization and capture after provider acceptance; live ticket issuance depends on Duffel production access and supplier arrangements (see [FLIGHT_SEARCH.md](./FLIGHT_SEARCH.md))
- Flight cancellation quotes with traveler confirmation and Stripe refunds when the airline refund returns to the Duffel balance; unsupported refund methods need support assistance.

### Hotel and private-home search

- Destination, check-in/check-out, guests, and rooms
- Property types: hotel, apartment, villa, house, cabin, or room
- Price, rating, amenities, guest capacity, and room filters
- Map and list views
- Free-cancellation and pay-later filters
- Flexible-date and "Anywhere" discovery

The current search uses Roamora's seeded stay catalog and PostgreSQL nightly
inventory, not a third-party lodging supplier. Flexible searches check the
selected dates and up to three days on either side; map markers show approximate
regions rather than exact property addresses.

### Listing and property detail pages

- High-resolution photos and video
- Exact location with a privacy-safe map
- Room and bed configuration
- Amenities and house rules
- Cancellation and refund policies
- Taxes, cleaning fees, and all mandatory charges
- Price breakdown before checkout
- Verified reviews with category scores
- Host or hotel response history
- Similar properties and nearby attractions

### Booking and payment

- Secure checkout with card and digital wallet support
- Flight and stay payments use Stripe Elements with server-side price checks. Stay payments require an active room hold and are finalized idempotently by the booking API or Stripe webhook; cancellation refunds are sent through Stripe.
- Multiple currencies and localized payment methods
- Automatic currency conversion with clear exchange rates
- Booking hold or instant confirmation
- Refundable and non-refundable options
- Voucher and discount-code support
- Price and availability validation before payment
- Fraud prevention and secure payment-token storage
- Payment splitting or installment options where suitable (not yet implemented)

### Traveler accounts and trip management

- Account creation and guest checkout
- Saved searches and favorite properties
- Price-drop and availability alerts (stay-specific; checked hourly by a scheduled processor; see [TRAVEL_ALERTS.md](./TRAVEL_ALERTS.md))
- Complete trip dashboard
- Flight, hotel, and home bookings in one itinerary
- Mobile boarding passes and booking vouchers
- Downloadable calendar events
- Booking modifications and cancellations
- Refund tracking
- Shared trip planning for groups

### Trust and reviews

- Verified booking reviews only
- Separate scores for cleanliness, location, comfort, communication, and value
- Review moderation and abuse reporting
- Identity verification for hosts and guests
- Fraud detection and suspicious-payment alerts
- Clear dispute and refund processes
- Safety and emergency information
- Responsible travel and accessibility information

### Basic international usability

- Multiple currencies and localized payment methods
- Regional currencies and tax formats
- Localized dates, addresses, and phone numbers
- Accessibility compliant with WCAG principles
- Fast mobile experience with limited bandwidth support

### Core operations and technology

- Real-time inventory and availability APIs
- Search caching and fast response times
- Automated notifications through email, SMS, and push
- Customer-support ticketing and chat
- SEO-friendly destination and property pages
- Multi-region hosting and backup systems
- GDPR, PCI DSS, and other applicable compliance controls
- Detailed audit logs and booking reconciliation
- Secure API access

## 2. Phase 2: Growth and Differentiation

Build these features after the MVP is stable and the core booking flow has been validated.

### Personalized travel discovery

- Dynamic flight-and-hotel bundles
- AI-powered trip planning
- Flexible-date and "Anywhere" recommendations
- Price-drop alerts
- Personalized travel recommendations

### Group and trip-planning tools

- Group trip planning
- Shared trip planning for groups
- Offline itineraries

### Expanded inventory

- Local experiences and transportation
- Virtual property tours

### Partner and loyalty tools

- Host and hotel management portals
- Loyalty program

### Advanced partner operations

- Hotel and property onboarding
- Room, rate, availability, and inventory management
- Calendar synchronization
  - Staff can import public HTTPS iCalendar feeds into room availability and share a private read-only feed of confirmed Roamora bookings. Each imported event blocks one room; external feeds are refreshed on demand, and recurring events are not supported.
- Commission and payout management
- Host messaging and booking requests
- Property performance dashboard
- Airline and travel-provider API integrations
- Automated booking confirmations and notifications
- Partner quality and compliance monitoring

### Business intelligence

- Analytics and conversion tracking
- Dynamic pricing and promotion engine
- Content moderation

## 3. Phase 3: Global Expansion

Add these capabilities when the platform is ready to expand into additional countries and regions.

### Localization and regional support

- 30-plus languages, starting with major global languages
- Localized regional marketplaces
- Local payment methods
- Right-to-left support where needed
- Country-specific payment options
- Local customer-support hours
- Localized dates, addresses, and phone numbers

### International travel support

- Clear visa, entry, and passport requirements
- Regional host verification
- Dynamic tax and fee handling
- Insurance and travel protection

### Specialized markets

- Corporate travel
- Carbon-emission estimates

## 4. Recommended Implementation Order

Use this sequence to reduce risk and validate the product in stages.

### First: prove the core booking flow

1. Flight search and comparison
2. Hotel and private-home search
3. Listing and property detail pages
4. Secure checkout and payment
5. Booking confirmation and cancellation
   - Flight orders show Duffel cancellation quotes before confirmation and refund the card when Duffel returns money to the balance; airline credits and unsupported refund destinations require support.
6. Traveler accounts and trip dashboard
   - The signed-in traveler dashboard combines upcoming and past stay and flight bookings; flight cards open their private confirmation itinerary.

### Second: establish trust and operating reliability

1. Verified reviews and moderation
2. Identity verification and fraud prevention
3. Cancellation and refund policies
4. Real-time inventory and availability
5. Automated email, SMS, and push notifications
6. Customer support and dispute handling
7. Audit logs, reconciliation, and compliance controls
   - Current foundation: redacted application audit events and internal booking/refund consistency checks.
   - External payment settlement matching requires a real payment-provider integration; this foundation is not a compliance certification.

### Third: improve conversion and retention

1. Saved searches and favorites
2. Price-drop and availability alerts
3. Flexible-date and nearby-airport search
   - Implemented with Duffel place suggestions and offer queries across a ±3-day window.
4. Multiple currencies and localized payment methods
   - Flight search and card checkout support USD, EUR, and GBP; non-card local payment methods remain unavailable in the flight authorization/capture flow.
5. Dynamic flight-and-hotel bundles
   - Initial trip builder compares a combined USD estimate; flight and stay remain separate bookings with independent availability checks, payments, and confirmations.
6. Loyalty program
   - Account dashboard awards 100 points per confirmed, paid booking made after enrollment; balance and recent activity are visible, with redemption deferred.
7. Personalized recommendations
   - Account dashboard ranks catalog stays using saved destinations, favorites, and confirmed stay history; prices and availability are verified when opening a property.

### Fourth: grow the supply side

1. Hotel and property onboarding
   - Signed-in accounts can submit a property for staff review; approval does not publish or make the property bookable.
2. Room, rate, and availability management
   - Staff can set date-range room capacity and USD nightly rates for public catalog stays; searches, quotes, stay pages, checkout, and price alerts use the date-specific rates.
3. Calendar synchronization
4. Host and hotel management portals
   - Signed-in partners can open an approved-property dashboard, view associated bookings, and update inventory/rates for staff-mapped catalog stays.
5. Commission and payout management
   - Approved-property hosts can view commission earned, payouts recorded, and balance by currency. Staff can configure the agreed commission rate and basis or record a completed external payout with its reference; no payment is initiated by this ledger.
6. Partner quality monitoring
   - Staff can review per-property average approved rating, published-review reports, booking cancellations, and threshold signals; the snapshot does not take automatic enforcement action.

### Fifth: expand internationally

1. Major-language localization
   - The flight and stay search landing pages have a persistent language selector for English, Spanish, French, German, Portuguese, and Japanese, with translated navigation and primary search copy. Other pages and detailed search controls still need translation.
2. Regional payment methods
   - Stay checkout uses Stripe’s automatic payment-method selection for supported currencies; available methods depend on Stripe account configuration, currency, and customer location. Flight checkout remains card-based because it authorizes before provider booking and capture.
3. Localized tax and fee handling
4. Regional host verification
   - Partner applications record the property's ISO country code. Hosts must pass the existing staff-reviewed identity check before changing inventory; staff can compare the property region with the document country.
5. Local customer support
   - The account support area accepts tickets anytime and displays staffed hours plus current open/closed status using a configured IANA timezone and local weekday/time schedule. See [SUPPORT_HOURS.md](./SUPPORT_HOURS.md).
6. Visa, entry, and passport information
   - A traveler guide links to current European Commission and Portugal government guidance for Schengen visa policy, passport and entry documents, short-stay calculation, and visa application steps. The site does not make eligibility decisions.

### Sixth: expand adjacent travel products

1. Local experiences and transportation
   - A Lisbon discovery guide links to official destination, metro, municipal transit, and rail information. Roamora does not sell these tickets or display live availability and prices.
2. Corporate travel
   - Signed-in travelers can submit a corporate trip-planning request with company, route, dates, and headcount to the support queue. This intake does not book travel, apply approval policy, or issue invoices.
3. Insurance and travel protection
   - A traveler-facing checklist explains common policy areas and links to official EHIC information. Roamora does not sell or underwrite insurance or make coverage determinations.
4. Carbon-emission estimates
   - Flight search displays per-traveler indicative emissions for supported routes using Duffel airport coordinates and 2026 UK Government factors. Stay and ground-transport emissions are not included; see [CARBON_ESTIMATES.md](./CARBON_ESTIMATES.md).
5. AI-powered trip planning
   - Signed-in travelers can request a preference-based draft itinerary at `/trips/planner`; requires server-side `OPENAI_API_KEY` configuration. It does not book or verify live details. See [AI_TRIP_PLANNING.md](./AI_TRIP_PLANNING.md).
