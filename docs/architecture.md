# Architecture

```mermaid
flowchart LR
  Admin["Next.js admin"] --> API["NestJS API"]
  Mobile["Expo mobile"] --> API
  API -. "Planned Prisma data access" .-> DB["PostgreSQL"]
```

The API is the authority for prices, access controls and booking transitions. The initial endpoint reports process liveness. The local database starts independently until the first migration. Package manifests record direct dependency versions and the workspace lockfile records resolved dependencies.

For the first booking flow, verify the source material for visible services, pricing and time selection. Test that archived services are hidden from new bookings, that an existing booking keeps its original quote, and that conflicting bookings follow the verified rules. Use integer AUD cents and store scheduling instants alongside the relevant service time zone. Verify daylight-saving boundaries against the service location. Record screen and transition parity against the reference before sign-off.

The workspace overrides Expo Fingerprint's `minimatch` dependency to 11.0.10 to address [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4), and [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w). Reassess the override when upgrading Expo.

See [Booking flow](booking-flow.md) for the verified quote rules and integration requirements.
