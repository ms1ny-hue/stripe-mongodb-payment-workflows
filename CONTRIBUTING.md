# Contributing

Contributions that improve the existing example, its accuracy, and its reproducibility are welcome. For a proposed change, open an issue or pull request with the intended behavior, the current behavior, a minimal reproducer, and a small, focused diff.

## Local checks

Prerequisites: Node.js 22.9+, npm.

```sh
npm ci
npm test
npm run reconcile
npm run explain
```

Run the relevant checks before opening a pull request. Report any checks you could not run and why. For provider or framework changes, identify the tested version and link to the current official documentation.

## Project boundaries

Reconciliation rules, synthetic fixtures, exception explanations and account-scoped evidence. Keep account isolation and rule authority intact; no real order data, secrets or hosted service credentials. Do not add unrelated services, paid dependencies, or production deployment scripts to a focused change. Use synthetic fixtures, clearly distinguish browser-only simulations from actual provider SDK behavior, and describe any external prerequisites.

Security-sensitive findings should follow [SECURITY.md](SECURITY.md), rather than a public issue.
