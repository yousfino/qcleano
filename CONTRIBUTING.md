# Contributing

Start each task from updated main on its own branch. Open a pull request with scope, behaviour changes, test instructions, verification results and known issues. Request review before merging. Record design decisions and operations changes in the relevant docs. Record confirmed bugs with environment, repro steps, expected and actual behaviour, and redacted evidence.

Add tests alongside changed behaviour. Use HTTP integration tests for API contracts, PostgreSQL integration tests for transactional rules, browser tests for admin journeys and native device tests for customer journeys. Run the critical booking and payment journeys against staging before promoting a release.

Keep production data, tokens, signing keys and legacy files out of commits, issues and build logs. Review the staged diff before pushing.
