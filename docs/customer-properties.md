# Customer properties

The API follows the legacy Add Property and My Properties flows for the address and property-type fields. It uses the existing customer bearer session and selects rows by the authenticated customer ID.

| Endpoint | Behaviour |
| --- | --- |
| `POST /properties` | Create a property using optional `label` and `propertyType`, and a required `address` |
| `GET /properties` | List properties for the signed-in customer |
| `GET /properties/:id` | Retrieve an owned property. Unknown or other customers' IDs return 404 |

The address includes `streetAddress`, `suburb`, an Australian `state`, and a four-digit string `postcode` so a leading zero is preserved. Latitude and longitude may be supplied together. Properties without coordinates can be saved, and the booking API requires coordinates before quoting. The address validation checks format. Address lookup, postcode serviceability, edits and deactivation remain separate work.

Apply migration `003` with the existing database migration command. Existing records remain usable and may have a null address. Run the [PostgreSQL integration suites](booking-flow.md#integration-test-on-windows) to verify creation, owner-only access, validation, and quoting on a saved property.

For the final mobile UI, compare Add Property and My Properties with the legacy screens in the project Google Drive. Preserve screen structure, styling, and visual assets where permission and platform requirements allow. Record deliberate differences when implementing the screens.
