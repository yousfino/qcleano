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

The pricing module implements the rows above. Run `pnpm --filter @qcleano/api test` to verify the calculation, rounding, bounds, visibility, price snapshot and quote checks. The inputs are trusted domain records. Request validation, authentication and property-coordinate checks belong at the application boundary.

Before exposing booking endpoints, add authenticated roles, customer-owned properties and PostgreSQL persistence. Consume a persisted quote and create the booking in one transaction with a uniqueness constraint on the booking's quote ID. Add a concurrent-consumption integration test. Store the visit timezone from the property address and verify service hours, minimum lead time and daylight-saving boundaries before connecting the admin and mobile screens. Verify screen parity and exercise the flow on an Android emulator and an iPhone before beta.
