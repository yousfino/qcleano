# Customer properties

The API follows the legacy Add Property and My Properties flows for the address and property-type fields. It uses the existing customer bearer session and selects rows by the authenticated customer ID.

| Endpoint | Behaviour |
| --- | --- |
| `POST /properties` | Create a property using optional `label` and `propertyType`, and a required `address` |
| `GET /properties` | List properties for the signed-in customer |
| `GET /properties/:id` | Retrieve an owned property. Unknown or other customers' IDs return 404 |

The address includes `streetAddress`, `suburb`, an Australian `state`, and a four-digit string `postcode` so a leading zero is preserved. Latitude and longitude may be supplied together. Properties without coordinates can be saved, and the booking API requires coordinates before quoting. The address validation checks format. Address lookup, postcode serviceability, edits and deactivation remain separate work.

Apply migration `003` with the existing database migration command. Existing records remain usable and may have a null address. Run the [PostgreSQL integration suites](booking-flow.md#integration-test-on-windows) to verify creation, owner-only access, validation, and quoting on a saved property.

For final visual verification, compare Add Property and My Properties with the legacy screens in the project Google Drive. Preserve screen structure, styling, and visual assets where permission and platform requirements allow. Record deliberate differences when implementing the screens.

## Expo property screens

The signed-in screen opens My properties. Add property follows the legacy field order, with the location action first and the property label, type, street, suburb, state, and postcode next. The screens use the legacy blue and navy palette, white surface, and 12-pixel control corners. Location runs after tapping Use current location, using foreground permission and native reverse geocoding. Review the autofilled Australian address before saving. If the address lookup fails, enter the address manually after the coordinates are set.

The list and form cover new properties. Editing, removal, and legacy serviceability messages require further API work. Final visual comparison with the legacy screens, including typography and card icons, remains pending on devices.

### Verify on the Android emulator

1. Apply migration `003` and start the local API as described in [Android emulator without SMS billing](customer-sign-in.md#android-emulator-without-sms-billing). Start Metro using your existing Android emulator configuration.
2. Sign in with the terminal code. Confirm My properties loads. Tap Add property and use Android Emulator Extended Controls to set a synthetic Australian location such as Darwin (`-12.46, 130.84`).
3. Tap Use current location and grant foreground location access. Confirm the location is set. Enter a synthetic property label and address, select NT, and use postcode `0800`. Save and check that the list shows the new property.
4. Close and reopen the app. Confirm the session and property list restore. Sign out and use a different synthetic number to confirm the new account has its own list.

The mobile contract tests run with `pnpm --filter @qcleano/mobile test`. Native location permissions and reverse geocoding require emulator or device verification.
