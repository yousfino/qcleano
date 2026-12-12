# Customer sign-in

Qcleano uses the legacy customer SMS sign-in sequence. The server accepts Australian mobile numbers such as `04…` and international numbers with a country code. The first successful verification creates a customer account. Existing customer accounts are reused. Staff accounts cannot use this route.

| Endpoint | Request | Result |
| --- | --- | --- |
| `POST /auth/otp/request` | JSON with `phone` | Code sent by SMS, with expiry and resend timing in the response |
| `POST /auth/otp/verify` | JSON with `phone` and a six-digit string `code` | Opaque bearer token, expiry in seconds and customer ID |
| `POST /auth/logout` | Bearer token in the `Authorization` header | Revokes the presented customer session |

Codes expire after five minutes. The server accepts five attempts per challenge, enforces a 60-second resend cooldown, and limits requests to 10 per phone per day and 20 per direct source IP per hour. Forwarded headers supplied by the client are ignored. Requests and verification use PostgreSQL locks so concurrent requests cannot bypass limits or issue two sessions from one code. Codes are stored as keyed hashes and session tokens as SHA-256 hashes. Sessions expire after 24 hours. Users can request a fresh code to sign in again.

## Test on Windows

Follow the [booking integration instructions](booking-flow.md#integration-test-on-windows) with your existing disposable `qcleano_test` database. Run the migrations again to apply `002`. The same `test:integration` command runs the booking and sign-in suites. The sign-in suite supplies an in-memory SMS adapter with a fresh test key. It verifies first and returning customer sign-in, cooldown, concurrent verification, attempt limits, expiry, failed delivery, staff rejection, booking API access and logout. It sends no SMS.

## Configure live SMS

Set the migration and runtime database configuration before starting the API. Set `CUSTOMER_OTP_HMAC_KEY` to 32 independently generated random bytes represented as 64 hex characters. Configure `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, and `TWILIO_MESSAGING_SERVICE_SID` in the API process environment. Compose's root `.env` is used by Compose and is not loaded automatically by the API. Keep these values server-side. The [Twilio Messages resource](https://www.twilio.com/docs/messaging/api/message-resource) documents the Messaging Service sender pool.

Before enabling live access, verify Australian SMS delivery and sender setup, use TLS, and configure edge request limits and SMS spend limits. A reverse proxy can cause many users to share a direct source IP bucket. Account for this when configuring the deployment. Schedule retention cleanup of expired sessions and challenges older than the daily rate-limit window. Confirm that secret rotation intentionally invalidates outstanding codes and resets source-IP counters.

The Expo sign-in screens, secure token storage, account recovery and deletion UI are follow-up work. No real SMS delivery has been exercised by this branch's automated tests.
