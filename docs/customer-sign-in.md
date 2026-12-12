# Customer sign-in

Qcleano uses the legacy customer SMS sign-in sequence. The server accepts Australian mobile numbers such as `04…` and international numbers with a country code. The first successful verification creates a customer account. Existing customer accounts are reused. Staff accounts cannot use this route.

| Endpoint | Request | Result |
| --- | --- | --- |
| `POST /auth/otp/request` | JSON with `phone` | Code sent by SMS, with expiry and resend timing in the response |
| `POST /auth/otp/verify` | JSON with `phone` and a six-digit string `code` | Opaque bearer token, expiry in seconds and customer ID |
| `GET /auth/session` | Bearer token in the `Authorization` header | Validates the current session and returns the customer ID |
| `POST /auth/logout` | Bearer token in the `Authorization` header | Revokes the presented customer session |

Codes expire after five minutes. The server accepts five attempts per challenge, enforces a 60-second resend cooldown, and limits requests to 10 per phone per day and 20 per direct source IP per hour. Forwarded headers supplied by the client are ignored. Requests and verification use PostgreSQL locks so concurrent requests cannot bypass limits or issue two sessions from one code. Codes are stored as keyed hashes and session tokens as SHA-256 hashes. Sessions expire after 24 hours. Users can request a fresh code to sign in again.

## Test on Windows

Follow the [booking integration instructions](booking-flow.md#integration-test-on-windows) with your existing disposable `qcleano_test` database. Run the migrations again to apply `002`. The same `test:integration` command runs the booking and sign-in suites. The sign-in suite supplies an in-memory SMS adapter with a fresh test key. It verifies first and returning customer sign-in, cooldown, concurrent verification, attempt limits, expiry, failed delivery, staff rejection, booking API access and logout. It sends no SMS.

## Configure live SMS

Set the migration and runtime database configuration before starting the API. Set `CUSTOMER_OTP_HMAC_KEY` to 32 independently generated random bytes represented as 64 hex characters. Configure `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, and `TWILIO_MESSAGING_SERVICE_SID` in the API process environment. Compose's root `.env` is used by Compose and is not loaded automatically by the API. Keep these values server-side. The [Twilio Messages resource](https://www.twilio.com/docs/messaging/api/message-resource) documents the Messaging Service sender pool.

Before enabling live access, verify Australian SMS delivery and sender setup, use TLS, and configure edge request limits and SMS spend limits. A reverse proxy can cause many users to share a direct source IP bucket. Account for this when configuring the deployment. Schedule retention cleanup of expired sessions and challenges older than the daily rate-limit window. Confirm that secret rotation intentionally invalidates outstanding codes and resets source-IP counters.

Account recovery and deletion UI remain follow-up work. No real SMS delivery has been exercised by this branch's automated tests.

## Expo device verification

The app uses the phone and verification code screens, cooldown, session restore, and logout. It keeps session tokens in Expo SecureStore and checks them against `GET /auth/session` at launch and when returning to the foreground. Production builds require an HTTPS API origin.

1. Run the database migrations and start the API with the server-side settings above. Use an SMS test recipient you control and a Twilio Messaging Service configured to deliver to that number.
2. In `apps/mobile/.env`, set `EXPO_PUBLIC_API_ORIGIN` to your API origin. For the Android emulator, use `http://10.0.2.2:4000` and start the API bound to an interface the emulator can reach. For your iPhone, use an HTTPS staging API reachable from the phone. Use a matching Expo client or development build with Expo SecureStore.
3. Run `pnpm --filter @qcleano/mobile dev`. Request a code, try an incorrect code, then verify the correct one. Restart the app to verify session restore. Sign out and restart again to verify the phone screen returns.

Run `pnpm --filter @qcleano/mobile test` to test the client without SMS or native devices. The mobile sign-in UI ends at the signed-in state until the customer screens are connected.

## Android emulator without SMS billing

Use a disposable local PostgreSQL database. Add these variables to the ignored `apps/api/.env.local` alongside `DATABASE_URL` and a generated `CUSTOMER_OTP_HMAC_KEY`:

```dotenv
NODE_ENV=development
CUSTOMER_SMS_DELIVERY=local
API_HOST=127.0.0.1
```

Start the API with `node --env-file=apps/api/.env.local apps/api/dist/main.js` after building and migrating. Use `http://10.0.2.2:4000` as the mobile API origin. Request a code for a synthetic number such as `0400 000 000` and read the six digits in the API terminal. This path exercises sign-in and session restore without calling Twilio. The local mode rejects production and non-loopback bindings.
