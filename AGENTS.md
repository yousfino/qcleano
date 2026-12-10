# Qcleano project instructions

Qcleano is an Australian home-cleaning booking platform. This monorepo contains the Next.js admin dashboard, the NestJS API, and the Expo customer app. The API owns booking, pricing, and authorisation rules. PostgreSQL stores persistent data.

- Create a dedicated branch for each task. Open a pull request with the changes, verification results, and clear local test steps. Wait for the project owner to review before merging or starting the next feature.
- Use the existing Qcleano screens, workflows, and business rules as the reference for the rebuild. Verify behaviour against the reference and document deliberate changes for security, accessibility, or release requirements.
- Keep credentials, signing keys, customer data, and restricted legacy materials out of the repository and logs. Use synthetic test data. Keep environment files ignored and add safe placeholders to example files when new configuration is needed.
- Add tests for changed behaviour and regressions. Cover booking and pricing invariants at the API and database layers as they are implemented. Run the relevant checks, builds, and smoke tests before asking for review. Record native device coverage and pending verification.
- Update setup documentation, dependency and tool requirements, diagrams, and release procedures when changes affect them. Document bugs with repro steps, expected and actual behaviour, and redacted evidence.
- Verify applicable Australian, Apple App Store, and Google Play requirements before release. Document review evidence for privacy, account deletion, physical-service payments, and customer-facing AUD totals. Verify signed builds in beta before production promotion.

See [Contributing](CONTRIBUTING.md), [Architecture](docs/architecture.md), and [Release readiness](docs/release.md).
