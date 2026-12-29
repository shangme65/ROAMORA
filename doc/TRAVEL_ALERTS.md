# Travel alerts

Travelers can create price-drop and availability alerts for a stay and date
range. Alerts use the current listed nightly rate in `src/data/stays.ts` and
availability from `stay_inventory`, active holds, and confirmed bookings.
Price alerts therefore detect catalog rate changes; they are not connected to a
live supplier pricing feed. Availability is checked against the app's inventory
records.

## Scheduled processing

Set `ALERTS_CRON_SECRET` to a long random value in the deployment environment.
Configure the hosting provider or an external scheduler to call this endpoint
once per hour:

```text
GET https://<your-app-host>/api/alerts/process
Authorization: Bearer <ALERTS_CRON_SECRET>
```

The endpoint also accepts `POST`. Each invocation claims up to 25 due alerts;
additional due alerts are picked up on later invocations. Failed alerts are
released for retry and reported with an HTTP 500 response. Keep the secret out
of source control and scheduler logs.

Users can create alerts on a stay page and manage them from
`/account#travel-alerts`. Alert events are always recorded in the in-app
notification feed. Email, SMS, and browser push use the traveler's notification
preferences and the corresponding provider configuration.
