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

## Expo booking request

My properties shows **Book cleaning** for active addresses with coordinates. The flow follows the legacy cleaning-type, add-on, and maximum-price review sequence using its blue and navy palette. The Expo implementation combines cleaning type and add-ons on one screen and starts from a saved property. Scheduling, checkout, dispatch, and final device visual comparison remain pending.

`GET /services` lists active services for the authenticated customer. A zero per-room price indicates a flat add-on. Review shows the server's frozen quote, including the maximum travel allowance. Confirmation creates a pending booking. If the confirmation response is lost, the app attempts to recover the booking via `GET /bookings/by-quote/:quoteId`. That lookup is restricted to the quote owner.

### Verify on the Android emulator

Start the local API and Metro using the existing [local SMS instructions](customer-sign-in.md#android-emulator-without-sms-billing). Use your disposable `qcleano_test` database. If it has no catalog entries, run this from the repo root in PowerShell to insert synthetic examples:

```powershell
@'
INSERT INTO services (id, name, room_price_cents, base_price_cents)
VALUES ('00000000-0000-4000-8000-000000000901', 'Test deep cleaning', 1, 49),
       ('00000000-0000-4000-8000-000000000902', 'Test oven add-on', 0, 250)
ON CONFLICT (id) DO NOTHING;
INSERT INTO pricing (version, maximum_travel_fee_cents, rounding_cents)
VALUES (1, 0, 1) ON CONFLICT (singleton) DO NOTHING;
'@ | docker compose exec -T postgres psql -U qcleano -d qcleano_test -v ON_ERROR_STOP=1
```

1. Sign in, open My properties, and tap Book cleaning on a saved property. Select Test deep cleaning, set one room, and select Test oven add-on.
2. Tap Review quote. The service subtotal should be AUD 3.00. The maximum total reflects the active pricing configuration and may include a travel allowance.
3. Tap Confirm booking. Expect Booking requested, status Pending, and a booking ID.
4. Run `pnpm --filter @qcleano/mobile test` for the client contract tests. The PostgreSQL integration suite exercises active catalog visibility and confirms that the booking receipt is accessible only to the owner.
