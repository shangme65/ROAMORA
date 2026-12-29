# Notification providers

## Resend email

Roamora sends email through Resend's HTTPS API.

Create the required values:

1. Sign in to Resend and create an API key:
   - https://resend.com/api-keys
2. Verify a sending domain:
   - https://resend.com/domains
   - Add the DNS records Resend provides to the domain registrar/DNS provider.
3. Set `RESEND_FROM_EMAIL` to an allowed sender, for example
   `Roamora <notifications@example.com>`.
   The domain must be verified and the address must satisfy Resend's sender rules.

Environment variables:

```env
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=Roamora <notifications@example.com>
```

Keep `RESEND_API_KEY` secret. It should not be prefixed with `NEXT_PUBLIC_` or
committed to Git.

## SMS

No SMS provider is implemented directly yet. To use SMS, configure:

- `SMS_WEBHOOK_URL`: HTTPS endpoint owned by the SMS provider or integration
- `SMS_WEBHOOK_TOKEN`: bearer credential for that endpoint

The SMS webhook receives JSON with `channel`, `recipient`, `body`, and
`eventType`.

## Push

No push provider is implemented directly yet. To use push, configure:

- `PUSH_WEBHOOK_URL`: HTTPS endpoint for the push integration
- `PUSH_WEBHOOK_TOKEN`: bearer credential for that endpoint

The push webhook receives JSON with `channel`, `recipient`, `body`, and
`eventType`.
