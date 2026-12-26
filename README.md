# Worth

See the [app-session rollout](DEPLOY.md#account-migration) for the HTTPS pilot and the local legacy preview.

[![Check and deploy](https://github.com/aiden-jang/worth/actions/workflows/ci.yml/badge.svg)](https://github.com/aiden-jang/worth/actions/workflows/ci.yml)

[Worth](https://worth.aidenjang.com) is a private taste journal. Remember what’s worth repeating.
Save a name, add notes or photos, compare favorites and revisit past experiences.
Discover brings back old favorites and lets you compare two saves. Look back
includes a private year in review with a downloadable totals-only card.
Earlier workout records remain available in Settings through JSON and Excel.
Try the signed-out example without saving anything.

![Worth Home with example entries](public/screenshots/app-desktop.png)

## Run locally

Use Node 22.22.2 and pnpm 9.15.0.

```sh
pnpm install --frozen-lockfile
pnpm run db:migrate:local
pnpm dev
```

Open [Worth](http://localhost:34300) with Accounts running on port 34100.
For a local preview without Accounts, run `node tests/fake-auth.mjs` in a second terminal
and open [preview login](http://localhost:34100/preview-login). Stop the stub before testing real sign-in.

Install Chromium once with `pnpm exec playwright install chromium`. Run `pnpm check`
for the full suite. Pushes to `main` deploy automatically after checks pass.

## Guides

- [Features](docs/FEATURES.md) · [Design references](art/ui-mocks/README.md)
- [Contributing](CONTRIBUTING.md) · [Architecture](docs/ARCHITECTURE.md) · [Testing](docs/QUALITY.md)
- [Deployment and recovery](DEPLOY.md) · [Security](SECURITY.md) · [Analytics](docs/ANALYTICS.md)
