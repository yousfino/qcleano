# Booking flow

The legacy customer flow requests a quote for a property before creating a booking. The quote stores a service snapshot and an upper price bound. Cleaner matching supplies the travel distance used later in the flow.

| Rule | Behaviour |
| --- | --- |
| Service selections | At least one selection. Room counts are non-negative integers. A flat add-on has a zero per-room rate. |
| Visibility | Inactive services are excluded from new quotes. A quote issued before a service is hidden remains usable until expiry. |
| Service subtotal | Sum each base price plus its per-room rate multiplied by the room count. |
| Quote maximum | Add the configured maximum travel fee to the subtotal, then round half up to the configured increment. Amounts are represented in AUD cents. |
| Snapshot | Freeze service names, quantities, unit prices, pricing version and totals when issuing the quote. |
| Quote use | Limit use to the original customer and property. Reject consumed quotes and quotes at or beyond the 30-minute expiry. |

Run `pnpm --filter @qcleano/api test` to verify the calculation, rounding, bounds, visibility, price snapshot and quote checks.

Before connecting the admin and mobile screens, derive the visit timezone from the property address and verify service hours, minimum lead time and daylight-saving boundaries. Verify screen parity and exercise the flow on an Android emulator and an iPhone before beta.

## PostgreSQL booking API

The API uses the `pg` driver and versioned SQL migrations so the quote lock, ownership constraint and uniqueness constraint are directly visible in the code. Set `DATABASE_URL` in the process environment before starting the API. Omit it when only running the existing health-check demo.

| Endpoint | JSON body | Result |
| --- | --- | --- |
| `POST /booking-quotes` | `propertyId` and `selections` containing `serviceId` and `roomCount` | Stored quote snapshot and maximum price |
| `POST /bookings` | `propertyId` and `quoteId` | Pending booking with its stored quote |

Both endpoints require an opaque bearer session issued to a customer. The session table stores SHA-256 token hashes and expiration timestamps. The [customer sign-in API](customer-sign-in.md) verifies SMS codes and issues customer sessions. Property creation and owner-only lookup are available through the [customer properties API](customer-properties.md). Property edits, catalog administration, scheduling, and dispatch remain separate integration work. The API currently records unscheduled pending bookings. The quote maximum is an upper bound, and the API initiates no payments.

The API checks property ownership, active status and coordinates. Booking creation locks the quote row before checking expiry and prior use. A unique constraint on the booking's quote ID provides a database-level guarantee, and the booking references its persisted price snapshot.

### Integration test on Windows

Start Docker Desktop and run from the repository root. Use a disposable `qcleano_test` database. Replace `LOCAL_URL_ENCODED_PASSWORD` in the URL with the percent-encoded value of your local Compose password.

```powershell
docker compose up -d --wait
docker compose exec -T postgres createdb -U qcleano qcleano_test
$env:DATABASE_URL = 'postgresql://qcleano:LOCAL_URL_ENCODED_PASSWORD@127.0.0.1:55432/qcleano_test'
pnpm --filter @qcleano/api db:migrate
pnpm --filter @qcleano/api test:integration
Remove-Item Env:DATABASE_URL
```

Run `createdb` only the first time. The migration can run again safely. The booking integration test creates synthetic records, checks authentication and ownership, and verifies that eight concurrent HTTP requests create exactly one booking at the frozen price.
