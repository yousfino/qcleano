# Qcleano

Australian home-cleaning booking platform. This branch establishes the local development and CI baseline.

## Quick start

Install Node 24.22.3, pnpm 11.25.0 and Docker with Compose v2. Start at the repository root.

```sh
pnpm install --frozen-lockfile
cp .env.example .env
cp apps/mobile/.env.example apps/mobile/.env
```

Set a local-only `POSTGRES_PASSWORD` in the root `.env`, then run:

```sh
docker compose up -d --wait
pnpm dev
```

- PostgreSQL: connect from the host at `127.0.0.1:55432`. Inside the Compose network, use `postgres:5432`.
- API: open http://127.0.0.1:4000/health and expect `{"status":"ok"}`.
- Admin: open http://localhost:3000 and expect **API connected**.
- Mobile: the Expo app opens at customer sign-in. Follow the [device verification guide](docs/customer-sign-in.md#expo-device-verification) to exercise SMS and session restore. Open the Expo project in an SDK-compatible iOS simulator or Android emulator. Use `http://127.0.0.1:4000` for the iOS simulator and `http://10.0.2.2:4000` for the standard Android emulator. Restart Expo after editing its env file. For a physical device on a trusted LAN, set the origin to the workstation's LAN address and run the API with `API_HOST=0.0.0.0`. Android devices may require a debug build or a trusted HTTPS endpoint where cleartext HTTP is blocked.
- Run `pnpm check`, `pnpm build` and `pnpm smoke` to repeat CI checks. Stop the API and reload the dashboard to check its unavailable state.

See [Architecture](docs/architecture.md), [Booking API and integration tests](docs/booking-flow.md), [Customer sign-in](docs/customer-sign-in.md), [Release readiness](docs/release.md) and [Contributing](CONTRIBUTING.md).
