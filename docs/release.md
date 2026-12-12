# Release readiness

## Requirements to verify before submission

| Gate | Evidence |
| --- | --- |
| Apple privacy and review | In-app privacy policy, accurate App Privacy disclosures, reviewer instructions and working review access. Include in-app deletion when users can create accounts. Verify against the [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/). |
| Google Play user data | Publish the privacy policy, match Data safety disclosures to the production build and provide in-app and public web deletion paths when accounts can be created. See [Google Play User Data](https://support.google.com/googleplay/android-developer/answer/10144311). |
| Purchase flow | Use a payment processor for in-home cleaning under the [Apple physical services rule](https://developer.apple.com/app-store/review/guidelines/#goods-and-services-outside-of-the-app) and the [Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738). Test the displayed AUD total, unavoidable fees, cancellations, refunds and retries. See [ACCC price displays](https://www.accc.gov.au/consumers/pricing/price-displays). |
| Australian privacy | Confirm which obligations apply to the operating entity. Document collection, vendors, retention, deletion, access and cross-border disclosures against the [OAIC guidance](https://www.oaic.gov.au/privacy/australian-privacy-principles/australian-privacy-principles-guidelines). |
| Native release | Verify current iOS and Android submission requirements, signing, permissions, accessibility, production URLs and reviewer access on release builds. |

## Delivery gates

Pull requests run frozen installs, static checks, tests and builds. Future native delivery uses isolated staging services, TestFlight and Play testing tracks with production promotion gated on passing smoke tests and manual release approval. Before opening beta, exercise booking, payment, account deletion and restore procedures using synthetic data. Keep deployment credentials scoped to the release environment. Record build identifiers, configuration, database migration compatibility, rollback steps and the release owner before promotion.

Authentication, authorisation, request validation, payment webhooks and retention controls belong with the features they protect. The bootstrap serves a liveness endpoint and displays its status. It handles no customer data.

## Deployment accounts

Use the existing Apple Developer and Google Play developer accounts for signing and beta distribution. Use the Bluehost-managed domain for application and API DNS and preserve the Zoho mail records. Claim application identifiers and configure DNS during deployment.

Use the existing Stripe account's testing environment for fake cards on staging, with separate API keys and webhook signing secrets from the live application. Keep live credentials scoped to production when real payments are enabled. See [Stripe testing environments](https://docs.stripe.com/testing).

The SMS integration already uses Twilio. Verify Australian delivery and expected cost per verification before enabling it. Evaluate the Expo push service first for notifications and check delivery requirements and costs against expected usage before introducing another provider.
