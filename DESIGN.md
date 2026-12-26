# Worth design direction

Worth is a private place to remember what someone tried, did and liked. Capture
should feel complete with a name alone. Notes, photos, dates, types, calls,
and rankings are optional context.

## Product constraints

Worth must operate at $0, including hosting, APIs and any model inference.
Features must fit within free usage limits without requiring a paid subscription
or metered paid service. Prefer on-device processing and the person's saved
records; personal suggestions must not depend on paid AI calls.

The product works across products, places, media, and experiences.
Sake and drinks illustrate the choice-making use case; they do not define the
app's categories or data requirements. Someone should be able to save a find,
recall their own opinion and choose what to try or choose again across domains.
Organization and descriptions stay optional, without required subcategory trees
or specialized questionnaires.

A complete redesign is permitted to serve this direction. The compositions
below describe the current implementation; update them and their contract when
adopting a replacement rather than treating the existing structure as permanent.

## Current references

The [reference index](art/ui-mocks/README.md) identifies the maintained compositions.
The [Home and collections polish](art/ui-mocks/home-collections/README.md) owns
the Home folder shelf and recent records. The [directory](art/ui-mocks/directory/README.md)
owns collection folders and their metadata.
The [build contract](art/ui-mocks/BUILD-CONTRACT.md) owns exact tokens, dimensions,
responsive behavior and motion. [VOICE.md](VOICE.md) owns copy and character rules.
Keep these documents about the current app; Git retains superseded designs and
completed implementation plans.

Most working pages use 36px desktop insets and direct headings. Home uses wider
insets and a larger heading above search. Factual statuses and access
roles sit below their titles. Settings links to its data sections; Help and policies
have expandable contents derived from their unchanged section headings. The landing,
public snapshots and offline entry retain their own navigation and composition.

## Everyday flow

The journal uses a deep green canvas with a darker navigation rail. Butter marks
the primary action and mint marks utilities. The shared palette also covers
secondary tools, offline pages, public views and dialogs. Cream still indicates
a record, opinion or preview. This keeps the illustrated folders recognizable
and gives personal photos the same prominence as built-in art.

Home pairs Your journal with a Calendar link to the existing month tool. It
opens today automatically and leaves filter changes for Apply. Search sits with Pick for me,
Want to try and Favorites. On Back, return
focus to the control that opened the next page. Keep unfinished search text in
tab memory for that Home visit. Add this name reuses the search in a new Unfiled
draft and waits for Save. Show the saved count and collection count when available.
Recently saved and its reminder come next. Group repeat visits before limiting
the list. Three or more recent records start in a gallery for visual recognition.
Sparse journals start in the list for easier reading. Either layout is available
with one action, and the choice lasts for the tab. Each item
opens its latest entry and names repeats from the recorded type or collection,
such as readings or viewings. Use that entry’s own order, edition or location
when its note is blank. On arrival, prefer a
distinct memory with a photo, note or order when available.
Link the most recently recorded Unfiled visit to its own history row.
A visit from one year ago can lead the reminder rotation.
A small thumbnail helps distinguish recent entries. Prefer the entry’s photo,
then its collection cover, illustration or monogram. Use a tray for Unfiled.
Above 1040px, the shelf uses the space beneath the reminder and Unfiled link
to keep up to four folders alongside recent entries. On smaller screens the
shelf follows the entries. Each folder shows a name and saved count. View all
opens the directory. The shelf scrolls horizontally on phones. Recently saved includes Unfiled
finds and keeps text labels beside the call faces. A cream reminder appears
beside Recently saved on desktop and above it on narrow screens when a record qualifies.
Reminders rotate between overall Favorites
(prefer those saved at least 90 days ago), Want to try and experiences in the last
30 days. Outside anniversaries, vary the starting category and record. Show another
cycles available categories only when a different reminder exists. Open the
reminder over Home, returning to the same search and reminder on Close or Back.
Label a Favorite's save date and distinguish it from a reaction on a dated entry. Draws reach the full matching archive, including
Unfiled and records beyond the first page. Refetches retain the exact record and
refresh its text; an ineligible record gives way to another. No call, visit reaction
or planned item becomes an overall Favorite. Someone can save without organizing
a collection. Use actual records and useful empty states, without sample private data.

More from your archive optionally opens the existing memory slot, including
recorded preferences. Its source stays selected
while refreshed calls update in place. Pull a memory remains explicit. Open the
result in the Home reader. Back from supporting records or this month restores
the open panel and the link that led there. Sparse
accounts use an invitation; aggregates use neutral artwork rather than an inferred call.

Search names result types Collections, Unfiled, Items and Experiences. Label unrated dated rows Experience. For a single character with active filters, offer to clear only the text.
Search highlights matching words in names and excerpts. Show the source, record
kind, saved call or plan and any archive status. Distinguish visit reactions from
overall calls. Match an overall call to the save date and a visit reaction to the
entered date. Keep one result for an Unfiled find and its original note when
both match, and separate results for later visits. Keep result categories next to the count and use a Filters sheet
on phones. Show results applies the draft, and chips let people remove a filter
without hiding the others.

Search invitations and no-match states use a small paper-and-magnifier illustration;
empty Insights uses an archive folder. These static decorative vectors extend the
existing quiet-state composition and palette without implying a saved photo or call.

Add item opens a compact composer with a single sticky Save action. Name is
required and the destination appears just below it. Change opens the list picker
and inline collection creation. Use the current active list when open, or Unfiled
from Home. The call and Want to try are optional, and Add note and Photo open
their own fields. The open note has one label row with Hide. A collapsed
draft offers Edit note. A blank call remains distinct from Meh. More details discloses
labels, capture tools, product context and an explicit dated experience. Collapsing
optional sections preserves entered values. Recovered details reopen visibly.

When Add matches a planned name in the selected collection, I tried it opens
an in-sheet review with the saved note and an optional call. The save marks the
original record Tried and clears Want to try. Back returns to the Add draft.
Want to try parks an unsaved call; reversing it restores that draft call. A plan
creates no visit. Quick review records the status and optional overall call.
A dated entry saves the date and any new note, photo or This time
reaction together. Only an explicit Also use as my overall call changes the
item opinion in this mode. The original note, photo and rank stay intact.
Unfiled can keep multiple dated entries. Filing moves them with their own
photos, the initial memory and original cover in one transaction. A reader
opens the same compact fields on a repeat. Known types and collection names
supply an optional detail and a relevant verb such as Read again or Watched
again. Other items use Add an entry.
Source suggestions expose their source
and details for review. Successful saves restore focus; interrupted saves retain
the exact payload, photo and account-scoped retry identity.

Home links directly to a draw in Discover, its Want to try tab and Search filtered to Favorites. Empty Discover leads with a first save and explains eligibility for picks. Offer Compare when two or more choices match. Discover browses actual
saved records across collections and Unfiled. Filters groups the optional collection
with Old favorites and Still on my list. Show results applies the draft. All saved,
Want to try and Favorites remain visible. Compare holds up to two records in selection
order across searches, filters and empty results. Keep both choices side by side
on phones. Show the saved note, latest visit, visit count and up to four recent
entries in chronological order. Each opens its dated record. An empty note can
show the saved version or the dated entry’s own order, version and location.
Picks temporarily hide the comparison.
Completing the pair or clearing its filters focuses both choices. A title in
the comparison or its results opens the reader over Discover. Back or Close
restores the link and the same pair. Clear removes both selections, returns
focus to search and keeps comparison mode active. Done leaves comparison mode. Search matches names, notes,
types, recorded brands and labels; people can search their own descriptive words.
Ruled rows show the actual call, plan, note and optional photo, with a link to the
read-first saved record. Open rows, old favorites and View item receipts over
Discover. Return to the same link, tab and results on Close or Back. Keep the
original destination on the link for opening in a separate tab. Paginated
results retain existing rows after a failed next page. Empty accounts receive a capture invitation, not invented suggestions.
Want to try uses compact bookmark rows with the name, collection and note preview.
I tried it opens the same review fields as Add in a phone bottom sheet. An explicit
save updates the original and returns to the filtered list with a View item receipt.
The note remains on the original record and an opinion stays optional.
Pick for me is the page's primary action; the shared rail/phone Add remains
available. It draws up to three existing Favorites or Want to try entries from
the full matching archive. Favorites picks require a Favorite without a pending
Want to try plan; Want to try picks require that explicit plan. Both exclude Meh,
Not again, archived and removed records. All saved combines those eligible sources.
Each card explains its actual call or plan and any literal search match.
Older plans and older Favorites have a modest advantage within each draw.
A pick can link to its latest entry or a Favorite in the same collection
with a matching word in an order or note. A saved date works without history. Show other
picks prefers unshown eligible records before reusing a previous pick when fewer
than three alternatives remain. Small pools show their actual count and disable
another draw when all are shown. Pick links open the shared reader over Discover.
Back or Close restores the current draw in order, with its filters, scroll and
focus intact. Filters leave picks immediately; See all matches
returns to browsing with those filters intact. Picks run on explicit requests,
without predictive claims, external catalogs, paid inference or new storage.
The [Save and choose reference](art/ui-mocks/choose-and-save/README.md) owns these
compositions.

Paste link, Photo text and Barcode sit inside More details. Pasting a full
http/https address into an empty or selected Name suggests a name from its path
and retains its visible source. Suggestions are reviewed before saving. Photo
recognition stays on-device and never implies an attachment. ISBN lookup sends
only the code to Open Library after Look up book. Supplied book details append
to existing notes. Unapplied source text and code suggestions recover with the
account-scoped item draft; the standalone capture routes remain available.

Matching saved names appear while typing, with Open item, Add another experience
and an explicit separate-item choice. The selected item’s context and overall
call stay unchanged; a visit’s reaction is chosen separately. Collection name
capture uses the same matching rule. Pending inline captures retain their exact
payload and operation identity across retry/reload, even if the newly saved item
now appears as a match.

Unfiled pairs search with the matching find count. Each row shows a private
photo or blank slips, the saved name and any note, plan or overall call.
Open the row to read or use Edit directly. File in offers up to three named
collection covers. More opens the full chooser and New collection opens a
dialog with Create & file. Filing checks the destination for a duplicate before
moving anything. List every name and type match with the available photo, location,
note and visit history. Require a choice when several match. Compare locations, visit counts and calls. Require review before
merging into the existing item and offer a separate copy. Explain that Undo
separates the original in that collection. Each repeated visit has its own
editor and a recoverable Move to Trash action. Search keeps distinct visits
and separates visit reactions from overall calls in the filter sheet. The existing atomic
transfer keeps notes, context, calls, dated memories and photos intact. Lost
replies retain the filing receipt after the source disappears. Failed collection
creation checks for an already-created destination before posting another copy.

Primary navigation is Home, Collections, Discover and Look back. Search and Unfiled are utilities. Unfiled navigates to its own page.
Group the four destinations together so new collections never displace Discover
or Look back. Go to opens a searchable directory of pages, tools and collections
with Ctrl/Command K. The separate Search action looks inside saved entries.
Collection shortcuts sit together below the utilities. New collection stays
separate from the prominent Add item action. Collection success messages, saved-item and Trash recovery banners share one visible feedback slot and dismiss after six
seconds, pausing for hover, keyboard focus, pending Undo or recovery errors.
Opening a new save from its Home confirmation pauses that timer while reading.
An empty Home pairs a centered blank-slip invitation with a quieter optional
collection link. Show a labeled first-save button on both desktop and phones so a
new user can start directly from the invitation. Keep the same three-slip mark,
active navigation and folder markers across the app. Show keyboard hints for Add,
Go to and Search in the 192px rail. Phones keep Add centered in the persistent
bottom bar, with Search and the utility menu in the header.
Content, status panels and menus must clear that bar.

Look back, standalone Memories, Journal calendar, Period summary and Unfiled
share the wider working-page frame. Look back has underlined Memories, Insights
and Year in review tabs and a More tools menu. Keep the Experiences / Saved things switch,
search and Filters together. Unfiltered Experiences leads with the latest dated
entry and its own photo if available, followed by Earlier. Omit the photo area
when absent. The standalone timeline, saved names and filtered results group
rows by month. A collection cover can identify a row without a photo. Link
each entry to its original reader. When the default view has no experiences,
show saved things with a short explanation. Honor explicit modes and filters.

Insights can lead with one change of heart among the six most revisited items,
including Unfiled finds. Keep their original memory and later visits together
and link each reaction back to the entry where it was recorded.
Use at most the latest seven visits, all on distinct dates, with two or more
identical reactions on each side of one change. Show notes from the two entries on either side of the change when available.
Link to the dated entries and keep the rest of the history under the disclosure. Keep that item out of the other repeat sections. Overall calls never
supply missing visit reactions.

Show up to three groups under Your calls. A single control reveals the rest.
Each card pairs a cover with the leading count or tie, a proportional bar,
all three labeled call counts and a supporting-records link. Identify small
samples and show unrated counts separately. Keep repeat visits, older Favorites
distinct. Archive totals discloses the overall breakdown.

Journal calendar keeps a seven-column month grid at every width. Pair the
marked days with monthly totals and a linked agenda beside the grid or below
it on narrow screens. Period summary leads with the applied dates, collection
scope and two totals. Newly kept and Visits appear side by side
on wide screens and as tabs on narrow screens. Count the original dated memory
and each active repeat visit on Unfiled finds across the calendar, all-collections
period summary and year review. Open the matching entry. Keep private notes optional.
Open the calendar on today with archived collections excluded. Keep unfinished filter edits behind the month button until Apply. The next visit starts fresh after a successful change. Period summaries still require an explicit request.

[Everyday behavior](docs/EVERYDAY.md) and [memory/progress](docs/REMEMBER.md) define
these flows. Existing direct routes remain usable.

## Collections

Collections starts with illustrated folders and offers a compact list for longer
archives. Both show the same filtered results and remember the layout in the tab.
Keyboard browsing can move through previews on desktop without changing a call.
Search offers shortcuts to common filters and populated collections. Unfiled
combines text with All finds, Want to try or With photos.

The compact directory header shows New collection and actual counts. While searching, show matching folders out of the total and sum only their items. One toolbar groups Current/Archived and optional search/order.
Keep filters visible for more than three collections or an active query/nondefault
order, and through filtering for the rest of that visit. Mixed kinds have section
headings. A single kind needs no extra heading. Each folder shows a name and
item count above the artwork. Keep rank, favorite counts, update time and any
description below the folder. Preserve private covers and monograms.

A collection opens with a small illustrated folder, title, counts and name
capture. Keep All items / Want to try / Tried, search and call filters available
above the rows. Tried includes nonplanned records marked tried or carrying a
call or dated experience. Older names without any such signal stay in All items.
More filters holds the other existing views and specialized filters on desktop.
Phones open them in a Filters sheet. Show results applies the draft together.
Each applied sheet filter has a removable chip beside the result count. Removing
a type keeps the selected call. Favorite
appears only in the call filter; older saved Favorites views apply that filter.
View counts respect search and advanced filters, and call counts also respect the
selected view. The result summary includes Clear all. Settings,
sharing and More tools are contextual. Entry options discloses batch capture,
experiences, selection and saved views. Unranked items remain accessible. Wide
desktop selection uses a cream side slip, and 681–960px uses a native cream sheet.
On phones up to 680px, tapping a row opens the shared saved-item reader. Close,
Escape and browser Back return to the same collection scroll position and
filters. Focus returns to the row, or Filters if a saved opinion removes the row
from the results.
The desktop slip column remains present before and after selection, with a quiet
dashed outline and folder illustration when nothing is selected. Preview call buttons save only on deliberate
clicks and support clearing the current call; merely browsing writes nothing.
Edit and Add experience stay on the slip, while row Edit belongs in its options
menu, including Move to Trash with a confirmation and 30-day recovery. The wider
editor uses a 720px single column with name, useful details and note before a compact
optional call capsule. On phones, editing a saved item puts Name, Type and Private
note above a collapsed More details disclosure. Its summary previews saved detail
values. The disclosure contains the optional fields, with brand and custom details
near the top. The phone editor keeps its heading and Save changes within reach.
The editor's dark call capsule replaces its large cream rating card;
cream remains for saved-item previews. Save item creates a record, Save changes
updates it, and Move to Trash labels its recoverable deletion. Inline capture offers Quick save and
Save with details. Quick save stores only the name, without a call, plan or visit,
even when an older device draft contains a rating. Save with details opens the
existing editor with the typed name and writes nothing until Save item.
Its separate account-scoped details draft survives closing and reload; successful
saves clear the inline name and return focus. One
visible All calls / Favorite / Meh / Not again / No call row filters saved items.
Planned-item previews, readers and Home reminders open the same review dialog as
Discover. Choosing a call only changes the draft. An explicit save leaves Want to try
and preserves rank. The quick action creates no visit. Back cancels without writing. Remove from Want to try preserves the current call. Browsing still writes nothing.

Links to saved records open a read-first details dialog with saved text, context,
photos and experiences. Recently saved and the Home save confirmation open the reader
over Home. Close, Escape and browser Back preserve its position and restore
focus to the opener. When the confirmation has expired, focus returns to the
matching Recently saved row if it is still present. Name-only records opened from Home
use a compact reader; cream marks a recorded call and rank stays independent.
The reader header shows the source and type when available. A saved photo
sits beside the title, call and experiences on wide screens, then above them
on phones. Omit the image area for text-only records. Keep Edit and Add
experience in reach in the action footer when available.
The cream opinion card pairs the labeled character with the private note. All private readers offer Change opinion for tried items and Unfiled finds.
Compact unrated records offer Add opinion without an empty verdict. The inline
editor offers Favorite, Meh, Not again and No opinion. Save opinion updates the
call, and Cancel or closing the reader discards the draft.
Experiences start expanded below the Overall call. Each row opens the dated
entry and shows its date, optional labeled reaction, note and available thumbnail. Edit opens the
draft-aware editor. From Home, Discover, Search, Look back, Year in review or
a phone collection reader, Save changes restores that reader with the updated
record and confirms the save. Closing the editor returns without a confirmation.
A repeat opens history at the newly saved experience, including a backdated one. The collection reader still returns
to the same filters and scroll position when closed. A failed save keeps the
editor open with the attempted changes available to retry. Unfiled rows have
distinct View and Edit actions.
Other readers return focus to their row or the page heading.
Unfiled deep links clear when closed so refresh cannot reopen a dismissed record.
Name-only readers stay compact and omit empty history groups, while Add experience
remains available for collection records.

Create collection places its submit action immediately after the name
and suggestions, before Customize collection. This optional
group retains starters, templates, artwork, reusable details and description.
This deliberately brings the promised
name-only path into view on phones.
Lazy page loading keeps the signed-in navigation visible, and failed pages offer
Reload and a route back to Home.

Private uploaded covers take precedence over optional built-in artwork. Automatic
art uses exact starter-name matching or a monogram; explicit saved object/palette
choices remain available. Artwork never implies a call, a rank or a memory.

Optional product context sits under More details in Add; editors group item details
in their own disclosure. Product starters offer brand,
variant, size and price/currency; Places offers location. Other collections can
explicitly add product details. Name-only capture stays complete. Brand and size
reuse private custom details, and variants/prices reuse their existing storage.
Only filled facts appear on the selected slip. Brand filters and preference groups
use recorded details/calls, with supporting records and honest sample counts.

## Calls and personality

Rank describes comparison inside one collection. Favorite, Meh and Not again are
independent, reversible calls; no-call is separate. Never infer one from rank,
queue membership or a missing choice. Storage retains `favorite`, `meh`,
`would_not_again` and `null` throughout editors, filters, backups and summaries.

The slip shows one actual call, character and dry caption. No-call stays faceless
with an “Undecided.” heading and “Judgment deferred.” caption. Call buttons keep
text, pressed states and visible focus; color and expression are never the only indicators.

Matte butter, sage and clay characters have distinct soft silhouettes, fine ink
gestures and faint blush. Favorite has a taller pear shape and raises one hand
higher. Not again leans sideways with one hand raised. Meh keeps its sleepy
shrug. Large characters may react briefly and settle. Compact faces in rows and
Add stay still and keep their labels. Reduced motion disables character movement
and hover transforms.
Humor is about subjective taste, never habits, spending, bodies or performance.
Functional labels, errors, account access, privacy and deletion remain literal.

## Download choices

Lead with Back up with photos. The records-only JSON button must say it excludes photos in its accessible name. Keep Excel separate for spreadsheet use.

## Signed-out landing

A wordmark and Sign in sit above the headline and signup. Three decorative
faces follow “you try.” and “Find it again.” appears in butter. A stack of
Drinks, Movies and Midnight snacks folders sits to the right, with a labeled
example ticket in front. A visitor can set or clear the Cold brew call on the
ticket before opening any folder. It shares its state with the Drinks example.
The folders open their matching local example.
Color the selected example tab to match its folder. On narrow screens, fan the three
folders side by side below the centered headline and actions. Overlap their
lower edges with the ticket so all three ratings are visible before scrolling. Search the example across its three topics by name,
type or call. Keep call labels visible beside their faces. Desktop pairs the
index with the opinion slip. Phones put the index first.
Long names and category tabs wrap.

Demo edits remain local and transient. New names are unranked/no-call. No API
writes, invented testimonials, private-account fixtures or fabricated analytics.
Footer Help and policy links remain accessible before account creation.

## Historical activity

Keep archived training records in owner downloads and restores. Exclude them from the journal, navigation, discovery and summaries.

## Supporting tools and data ownership

Use the shared compact working-page frame for Search, capture, creation and
Settings. Optional tools disclose their complexity. Native dialogs
scroll within the viewport, preserve unfinished work and restore focus on close.
Search uses one Filters dialog on desktop and a bottom sheet on phones.
Visits keeps the existing search links. Avoid repeating a record type beside a labeled call. Applied filters appear
below the field as removable chips, with results immediately after them. Results
highlight matching saved words and can show a context value and note excerpt together.
Source/review tools pair dark input with cream reviewed output; phones stack them.
Original photos keep their aspect ratio and keyboard alternatives to manipulation.

Core capture, item, Unfiled, and experience dialogs keep their primary save
reachable on phones and compact touch screens. Save actions remain associated with
their form, show retry errors, and leave room for focused controls. Dialogs follow
the visible viewport when a keyboard reduces it. The item editor also keeps its Save
footer visible on desktop; other desktop actions retain their normal flow.

Settings leads with downloads and restore, followed by recovery and device cleanup.
Keep links to the sections visible alongside the controls on wide screens.
Separate records, spreadsheets and photo backups so their contents are clear
before download. Help has a searchable topic index and a way back to the top.
Excel and JSON scope, backup limits, restore preview and deletion consequences stay
visible. Worth-only deletion remains separate from shared-account deletion.

Public snapshots expose a fixed collection name and ranked titles/types. Calls,
notes, dates, history and private photos stay out. Booklets, cards, field guides
and other exports have explicit inclusion choices and exact previews; downloaded
copies cannot be revoked. Never broaden an existing link's privacy scope silently.
Ranking images keep their full-width title and cream ranked list. A compact,
matching built-in illustration sits above the title; private uploaded covers are
excluded. The optional image preview, download and native share use one prepared PNG.

Unfiled memories and photos transfer atomically when filed. Recognition stays
on-device; optional ISBN lookup requires a deliberate request. Offline copies and
private collaboration retain their documented account, conflict and recovery
boundaries. See [architecture](docs/ARCHITECTURE.md) and [capabilities](docs/FEATURES.md).

## Verification

Before changing a page, open its current reference. Compare desktop 1440 × 900 and
phone 390 × 780, plus 320, 430 and 768px for wrapping. Inspect actual data, empty/
loading/error states, keyboard focus, long names, native sheets and reduced motion.
Keep private review fixtures out of production. Explain deliberate deviations and
unavailable device checks; automated tests alone do not establish visual fidelity.
Use [quality checks](docs/QUALITY.md) for the current workflow and coverage.

## Year in review

Use the third Look back tab with a year selector and Preview share above a cream
slip. Keep the year, totals, repeat visits, Favorite finds and months in reading
order. Use the most revisited item’s photo or its latest available visit photo
from that year. Show up to three Favorite finds with their own photos. Stack
them on phones. Group months under Month by month when photos are present.
Without photos, keep all months visible. Link totals to Memories and names
to the original record. The share preview replaces the private slip with
the exact local image to download. Only the year and three totals leave the slip.
