# Quality and visitor review

Run `pnpm check` before a direct commit to main. It runs the dependency audit,
formatting, lint, unused-code detection, unit/component/migrated-D1 tests,
TypeScript, the production build, and the browser journeys. Node and pnpm versions
are pinned in `.nvmrc` and `package.json`.

CI builds once and passes that artifact to two browser shards and deployment.
Browser preparation points the hosted runner’s Azure Ubuntu mirror entry to the
[main Ubuntu archive](https://documentation.ubuntu.com/project/how-ubuntu-is-made/concepts/package-archive/)
before installing the same Playwright dependencies. This avoids observed multi-minute
font-download retries; package signature verification remains enabled. The edit is
conditional on the runner’s mirror-list file existing.

There is no extra browser-status job. CodeQL runs separately through GitHub’s
configured scanning. Inspect the results for the pushed commit, rather than a
previous green run. Failure artifacts last seven days. When a browser shard
passes on retry, its first-attempt screenshots and error contexts are kept in
`worth-browser-retry-1` or `worth-browser-retry-2` for three days when available.
Deployment finishes with a [read-only check against the tested build](../DEPLOY.md).

## Browser and visual review

The default browser suite covers desktop Chromium at 1440 × 900 and touch-enabled
Chromium at 390 × 780. The responsive matrix also checks 320, 430 and 768px.
Browser APIs are intercepted with synthetic archives; offline tests additionally
exercise the built Worker and service worker. These fixtures do not enter the
production bundle and do not establish that production authentication works.

Test offline reading against the built Worker. The dev server does not cache
development modules for disconnected use. Prepare a copy while signed in, then
open `/offline/` without a connection. Check that private APIs and media stay out
of CacheStorage and that account changes lock the copy.

The browser shards also set `WORTH_CHOICES_QA` and retain the compact
Add and Choose captures as `worth-choice-review-1` / `worth-choice-review-2`
artifacts for three days, including successful runs. Inspect those desktop and
phone images against the maintained Save and choose reference before release.
The same artifacts retain `picks-*` captures for Pick for me, with synthetic
Favorites and Want to try examples and their visible reasons.
Captures use only synthetic records and never enter Git or the production bundle.

The populated-account journeys use 25 lists, 360 saved names, 694 dated entries,
97 workouts and 12 Unfiled finds. They cover name-only capture, older search
pages and retry, JSON/Excel
downloads and explicit restore preview. The migrated-D1 tests use the same
synthetic archive for actual JSON export/restore and scoped search pagination.
The busy-archive pass also uses 1,000 finds concentrated in one collection and 156
historical workouts. It checks bounded row rendering, older matches,
visible-only bulk selection and delayed/lost-reply capture.
Its migrated-D1 test verifies complete records and insight counts independently
of the display window. Optional `WORTH_BUSY_QA` output stays in a temporary folder;
local timings describe that run rather than a production speed guarantee.

To capture a new local review, set `WORTH_CAPTURE_UI` to a temporary output directory when running
the responsive, capsule, offline or private-space cases. Responsive captures go
to that run’s `test-results/` directory; the other three use named subdirectories
under the requested location. Feature-specific `WORTH_*_QA` flags remain available
in their respective tests. Keep generated sets, traces and reports local or in
short-lived CI artifacts. Commit authored references and curated README/installation
images only. Earlier run evidence remains in Git history.

Read the current [design contract](../art/ui-mocks/BUILD-CONTRACT.md) and relevant
reference before changing a primary page. Compare desktop and phone captures with
the reference at the same width. Inspect reflow, text wrapping, touch targets,
keyboard focus, reduced motion, and empty/loading/error states. Summarize findings
and unavailable checks in the change description.

Use the existing accessibility checks as regression coverage. An automated scan
does not verify spoken announcements, logical reading order, a native share sheet
or usability for a real visitor.

Mobile save cases exercise short windows and resized/panned visual viewports,
focused-field clearance, retry errors and nested confirmations. These browser
simulations do not replace physical iPhone/Android keyboard checks.

## Complete interface pass

The Home and collections design continues through the shared working-page frame,
readers, editors and public pages. The visual review uses isolated synthetic records
at the contract's desktop and phone sizes, with the narrow-width checks alongside
the existing browser journeys. The maintained composition sources are listed in
the [reference index](../art/ui-mocks/README.md).

| Area           | Pages and states reviewed                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Archive        | Home, directory, archived/current controls, collection, new collection, ranked display                     |
| Recall         | Look back Memories/Insights/Year in review, direct Memories, search, Unfiled, record readers/editors       |
| Discover       | Old favorites, older plans, two-record comparison and a private draw                                       |
| Capture        | Web capture and signed-out review, quick picks, photo text, barcode/ISBN, receipt directory/review/detail  |
| Archive tools  | Calendar, period summary, boards, connections, field guide                                                 |
| Private copies | Capsule directory/creation/closed/opened views, shared spaces, space detail and invitations                |
| Ownership      | Settings downloads/restore/Trash/offline/device/deletion/account sections, confirmations and recovery      |
| Public/device  | Landing and local example, Help, Privacy, Terms, missing pages, public ranking/expired links, offline copy |

Settings section links and document contents are covered by browser checks. Help
and policy text retain their full wording and update dates. Signed-in missing
pages use the existing shell rather than repeating public navigation and footers.
The standalone offline entry retains its separate account, encryption and sync
boundaries. No private review fixtures are added to the production archive.

Home and Discover cases cover stable source selection, refreshed counts, source links, focus,
filter recovery and narrow layouts. Migrated-D1 tests exercise private Home evidence
and verify original photo bytes after record restoration in an isolated local database.

Saved-record cases cover read-only search/recall links, explicit Edit with draft
recovery, same-page Unfiled navigation after capture, legacy link recovery,
closing deep links, and focus return. Shell cases delay or fail a page's code to
verify that navigation stays available during loading and Home can recover from
failure. Creation checks keep the name-only submit action before optional sections.

## Visitor journeys

Use a local synthetic account for the following pass:

1. Open the signed-out landing. Try a name and a call in its labeled example;
   confirm it does not save private records. Open Help and the policy links.
2. Enter an empty archive. Create a list and Quick save only a name without a call.
   Open Save with details with a typed name, close it without writing, then save a
   note and explicit call. Check that a legacy draft rating cannot enter Quick save.
   Add another
   immediately, preview it without writes, then use Edit to clear and save a call.
   Rank independently from the row options, and find the record again.
3. Search and open a result. Return with Back, open/close navigation with a
   keyboard, and check that the browser tab identifies the destination.
4. Open Move to Trash from a row, cancel, then confirm and Undo. Verify the six-second
   notice timeout, hover/focus pauses and recovery after the notice disappears.
   Edit a note, cancel a destructive confirmation, then try again. Simulate a
   failed save and confirm the text remains; retry without duplicating records.
5. Preview a public snapshot before creating its link. Check the signed-out
   snapshot excludes private notes, photos and history, then revoke it.
6. Export a records file, preview a restore, and reject a broken file. Check
   Trash recovery and account/device-copy isolation using disposable local data.
7. Open Year in review, check a month against its timeline, then verify that
   the share preview contains only totals and the year.
8. Prepare an offline text copy, disconnect, queue a capture, and explicitly
   review sync after reconnecting. A local queued request must not look saved.

## External checks

Before claiming device verification, test an actual iPhone and Android browser:
sign-in return, keyboard/scrolling, uploads, downloads, offline preparation and
native image sharing. Check VoiceOver or TalkBack, not only an automated scan.
Use a disposable account with permission; never make production data as a smoke
test without authorization. Fresh-visitor observation and provider recovery/alert
delivery remain manual checks described in [release and recovery](../DEPLOY.md#recovery-procedure).

Capture-assistance cases cover source suggestions inside Add, explicit public ISBN
lookup, appending notes, unapplied source recovery, duplicate-name experience paths,
inline capture lost-reply recovery and direct Unfiled filing. Filing cases retain
memory/photo ownership and exact retry identity after the source disappears, with
an explicit separate-copy choice and collection creation followed by filing.

Collection checks verify one visible saved-item call filter, search/view-scoped
counts, Clear all and compatibility with older Favorites presets. Capture checks
verify the single global Save action, immediately accessible opinions/notes/photos,
optional organization, retained collapsed details, source metadata and frozen retry
payloads. The collection's inline Quick save retains its separate name-only contract.
Choose checks cover cross-category source links, distinct plans/opinions, literal
search, filter recovery, empty accounts and pagination retry without lost results.
Pick journeys cover explicit requests, reasons, another draw, source/view/search
scope, small pools, retry, cancellation, late results, reflow and read-only behavior.
The production SQL tests cover full-archive sampling, literal words and wildcards,
owner/Unfiled scope, archived/removed records, excluded calls, bounded previous
IDs, invalid combinations and the separation of visit reactions from overall calls.
The in-process SQLite route checks also exercise type, brand and label searches,
literal wildcard characters and owner/archive scope. Reader checks
repeat Escape, Close and backdrop dismissal across query refreshes, ensuring the
Unfiled URL clears and the reader stays closed. Shared feedback checks cover
message replacement, Undo cleanup, six-second expiry and independent hover/focus
pauses. The idle preview preserves its column without a cream placeholder card.
Planning/reminder coverage checks Want to try capture and draft-call
reversal, in-place reviews without invented visit dates, preserved notes/ranks,
Unfiled revision/retry behavior, and the distinction between tried and name-only
records. Reminder cases cover category rotation, exact-record refresh, removed
plans, sparse archives, older pages and partial source failures. The in-process
SQLite reminder tests run production route SQL, including owner/archive scope,
Want to try, exact IDs and recent-experience filters. Migrated D1 and desktop/phone
browser runs remain separate integration and visual checks; SQLite/unit passes
do not claim those checks succeeded.
