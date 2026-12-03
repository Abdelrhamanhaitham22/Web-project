# Contributing

## Branches

- `main` contains reviewed, stable work.
- `develop` is the shared integration branch.
- Create a short-lived branch from `develop` for each change, for example `feature/frontend-home`, `feature/auth-register`, or `fix/cart-quantity`.
- Do not push feature work directly to `main`.

## Pull requests

1. Keep each pull request focused on one feature or fix.
2. Open pull requests against `develop` and request review from the relevant feature owner.
3. Describe the change, note any API/schema impact, and include the manual or automated verification performed.
4. Resolve review feedback and merge only after the checks applicable to that phase pass.
5. Promote a reviewed release from `develop` to `main` through a pull request.

## Commits

Use a short conventional prefix and an imperative summary:

```text
feat: add book catalog page
fix: prevent duplicate used listing purchases
docs: document order API
refactor: centralize request validation
test: cover condition grading boundaries
```

## Shared implementation rules

- Follow the agreed API contract and database schema in `docs/`.
- Keep secrets in local environment files; commit only example files with placeholder values.
- Keep the browser application in HTML, CSS, and vanilla JavaScript. Use the native Fetch API for backend requests.
- Document API, schema, and decision changes in the same pull request that introduces them.

