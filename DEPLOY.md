# Deploy Worth

Target: `https://worth.aidenjang.com`. The app uses one Cloudflare Worker, one D1 database, and the existing `accounts.aidenjang.com` session. It has no R2 binding or external font request. Cloudflare's Free limits are usage limits, not an unlimited-storage guarantee. Check the [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) before importing a large archive.

## First deploy

Do this from the repository root after signing in with Wrangler and confirming that `aidenjang.com` is on the same Cloudflare account:

1. The configured `worth` D1 database already has its ID in `wrangler.jsonc`. Confirm it belongs to the intended account; do not create a replacement database for a routine deploy.
2. Run `pnpm run db:migrate:remote`. It applies pending schema migrations before the Worker starts serving data.
3. Build with `pnpm run check`. For a first deployment, if Wrangler says the custom domain cannot attach before a Worker version exists, temporarily remove the `routes` block from `wrangler.jsonc`, run `pnpm exec wrangler deploy`, restore the block, and run `pnpm exec wrangler deploy` again. Do not leave the route removed in Git.
4. Confirm `https://worth.aidenjang.com/api/health` returns `{"status":"ok"}` and `/api/me` returns `{"user":null}` while signed out.
5. Sign in through `accounts.aidenjang.com`, create a test list, add an item and photo, rank it, open Show List, create a share, view that link signed out, and revoke it.

## Account migration

Aiden owns the pilot. The pre-migration revision is `358c570`. The deployment run identifies
the exact build. Install the pinned 0.3.0 SDK and keep the private `ACCOUNTS` binding pointed
at `aidenjang-auth` with entrypoint `WorthSessions`. Keep query redaction and the Worker-first
routes for both the API and auth handlers. No paid service is required.

Ship the dual build with `APP_SESSIONS=legacy` first. This mode validates older app access
through Accounts and tags the lookup with the app name and SDK version. Then set
`APP_SESSIONS=isolated` in the Worker configuration and rebuild. Sign in on HTTPS using a
disposable account. Confirm that the same private collection appears, capture drafts survive
cancellation and an unavailable service, logout stays local, and a confirmed Accounts
logout revokes the remaining app sessions. Check a different account cannot open the archive
or retry the first account’s saves. Record the deployed revision and smoke result.

If the pilot fails during coexistence, explicitly roll back the flag and build before
retiring the domain cookie. Avoid automatic fallback when Accounts cannot resolve a user.
After retirement use a verified isolated build for rollback.

## Routine deploys

Pushing a verified commit to `main` is the normal release path. CI runs core checks,
builds once, browser-tests that artifact, then applies pending migrations and deploys
the same complete `dist/` output. The deploy job is serialized and runs a read-only
live smoke check afterward. Both browser shards and the core job must pass before deployment.

For an intentional operator release, `pnpm run deploy` runs the full local check,
applies remote D1 migrations, then deploys. `pnpm run deploy:only` builds and releases
without the full checks. `pnpm run release:built` requires an already verified complete
build and runs migrations plus Wrangler with `dist/worth/wrangler.json`; it is used by CI.
Use `pnpm run deploy`, not pnpm's unrelated built-in `pnpm deploy` command.

Before the first automated deployment, add these repository secrets in GitHub Actions:

- `CLOUDFLARE_API_TOKEN`: scoped to the Cloudflare account. It needs Workers Scripts Edit and D1 Edit. Give it Workers Routes Edit for `aidenjang.com` if the custom domain route needs to be created or changed. Wrangler infers the account from this scoped token.

Do not store the token in the repo.

`pnpm run db:migrate:local` changes only the local D1. `pnpm run db:migrate:remote` changes production D1. Neither command runs automatically in `pnpm run dev`.

## Data and privacy

The production D1 database is the source of truth. D1 photos are private BLOBs capped at 900 KB each, not public assets. Public links contain ranked names and types only, expire after seven days, and can be revoked. Back up D1 before destructive schema changes. Deleting a list first moves it to 30-day Trash. Permanent list removal cascades to its items, logs, photos, and shares through database foreign keys.

Do not switch this to R2 just to make uploads easier without revisiting the $0 requirement. R2 requires a subscription setup and can bill overages even though it has a free allowance. If the D1 free limits become too small, make an explicit storage and budget decision rather than letting the app drift into paid usage.

## Release verification

Keep the entire build together, including OCR assets, licenses and the generated
service worker for `/offline/`. CI runs `pnpm run verify:live --built` after deployment.
It checks health, signed-out identity, private export protection, policy routes,
static assets, security headers and share indexing without creating records.
The `--built` option also checks the live page's asset paths and compares its
initial scripts, styles and offline worker byte for byte with the tested
`dist/client` artifact. The worker lists the lazy assets. Individual lazy
files and Worker server code are outside this comparison. The homepage and
build check allow four attempts with five seconds between attempts for propagation.
Use `pnpm run verify:live` for a smoke check without a matching local build.
A failed smoke check marks the job as failed. It cannot undo deployments or migrations.

Use [the verification guide](docs/QUALITY.md) for browser coverage and device checks.
Exercise destructive operations only on disposable staging data.

## Operational protection

- API responses have no-store caching and restrictive security headers. Static
  assets use `public/_headers` for CSP, anti-framing, MIME and referrer protection.
- Authenticated writes are limited to 120 per account per minute. Backup, restore
  and all-data deletion share a six-per-minute limit. Errors return Retry-After.
  Counters older than two minutes are removed on subsequent limited requests.
  This does not establish dashboard-level DDoS/WAF rules or replace them.
- Worker observability is enabled in `wrangler.jsonc`. Application errors log the
  request path and error message, not intentional record/photo dumps. Inspect
  Cloudflare's errors, CPU, D1 storage and quota metrics when investigating a failure.
- Configure provider alerts in the authenticated Cloudflare dashboard and verify
  a test reaches its destination. Logs alone do not send alerts. Use an external
  uptime check as well: traffic-based error alerts cannot detect an idle outage.

## Recovery procedure

Verify the actual Cloudflare account plan, D1 Time Travel retention and available
bookmarks before relying on recovery: [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).
This repository does not prove that a production recovery drill has succeeded.

For a safe provider recovery rehearsal, create a separate, unbound D1 database
within the account's existing allowance. Seed only synthetic records with two
owners, a photo relationship and known image bytes. Save its current bookmark,
change the fixture, and verify those changes. Save an undo bookmark, restore that
test database to its original bookmark, then compare the record values,
ownership, relationship and exact image bytes. Verify the database name before
every write or restore. Remove the temporary database after the drill with
operator approval. Time Travel restores a database in place; it does not clone a
production bookmark into a different database. This rehearsal checks the provider
mechanism, not the live application's full schema or signed-in recovery journey.

For an incident:

1. Pause shipping; inspect the deployment, errors and affected data. Obtain an
   export of the current database before any recovery that could overwrite data.
2. With Cloudflare authenticated, inspect `wrangler d1 time-travel info worth`.
   Record the pre-incident bookmark and the current bookmark. Use a separate
   database for a recovery rehearsal when possible.
3. Restore production only with explicit operator approval of the bookmark and
   the records that could be lost: `wrangler d1 time-travel restore worth --bookmark=<verified-bookmark>`.
   This is a database-wide operation, not an individual user's undo button.
4. Verify schema compatibility, ownership boundaries and representative records
   and photos. Run the live smoke check; test account access before resuming writes.

Rolling back a Worker version does not roll back D1 migrations. Use additive
migrations and compatible application versions. Backups and recovery copies may
retain deleted records for the provider retention window; public links must remain
revoked after any restoration. Review all shares if restoring an older database.

Use a compatible build or fix forward. Older Workers that bypass active views can
expose trashed records and merged originals. Preserve reset markers and owner
epoch checks so queued offline writes cannot recreate deleted data.

## User data portability and deletion

Settings offers records-only JSON and photo-inclusive JSON backups. Exports use
schema version 12 for archives containing separate Unfiled entries and 11 otherwise.
Apply migrations through 0031 before serving these routes. The active visits
view excludes individually trashed visits. Filing transfers them to log Trash
with the original recovery deadline. Avoid rolling back to a Worker
that files finds without moving their entries. Restore accepts versions 1–12 and rejects unsupported future
formats. Restore is
validated, previewed and atomic, creates fresh private list/record IDs, preserves
calls/ranks/notes/measurements and relationships, and does not recreate shares.
Limits: 32 MB file, 5,000 total records, 500 lists, 200 photos/covers. Files above
these limits need an operator-assisted transfer, not silent truncation. D1 limits
inform the chunk sizes: [D1 limits](https://developers.cloudflare.com/d1/platform/limits/).
The records-only export remains available for larger archives; it excludes photos.

Worth deletion is implemented inside Worth and leaves the shared account and other
apps alone. Accounts offers self-service identity export and deletion on its account
page. Identity deletion does not cascade to Worth or the other apps. To remove both,
export any wanted data and remove Worth's data before deleting the Accounts identity;
recreating an account with the same email creates a different user ID and does not
restore access to the old data. Verify both removals separately.
Do not email anyone or delete their data merely as a verification exercise.

## Remaining external verification

- Confirm the exact merged commit has passing core/browser/security checks, deployment and live smoke checks.
- Real signed-in phone session, session expiration, photos, export and share revocation.
- Authenticated Cloudflare plan, recovery availability, alerting and edge abuse controls.
- Requests covering both Worth data and the Accounts identity: verify each removal separately.
