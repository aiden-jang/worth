# Worth visual build contract

## Maintained references

Use the [reference index](README.md) for shared app composition, the collections
directory, everyday flows, landing and specialized tools. Open the relevant source
before implementing. These rules describe one current design, rather than a chain
of historical overrides. [DESIGN.md](../../DESIGN.md) explains the product flow;
[VOICE.md](../../VOICE.md) governs language and character behavior. The approved
app-wide copy pass uses shorter wording, shared call captions and sparse dry
asides; it deliberately supersedes reference-image wording while keeping their
composition, typography and controls.

## Shared system

| Element                      | Target                                                                   |
| ---------------------------- | ------------------------------------------------------------------------ |
| Canvas / panel / raised      | `#181915` / `#20211c` / `#292a23`                                        |
| Text / secondary             | `#f0ecdf` / `#aaa99b`                                                    |
| Cream slip / dark muted text | `#eae5d5` / `#626456`                                                    |
| Primary action               | Butter `#e8dc9d` with dark text                                          |
| Rules / strong rules         | `#38392f` / `#737566`                                                    |
| Typography                   | Existing DM Sans, mostly 400–500; DM Mono for structural metadata        |
| Working-page title           | 48px desktop / 36px phone, weight 500, 1.1 line height, -0.04em tracking |
| Section heading              | Generally 24px desktop / 22px phone                                      |
| Labels / fields              | 14px sentence-case labels; 15px desktop / 16px phone fields              |
| Controls                     | 12px corners; ordinary action targets at least 44px                      |
| Cards / dialogs              | 22px corners; specialized directory phone cards 18px                     |
| Desktop navigation           | 192px rail                                                               |
| Content insets               | 36px desktop, 28px narrow desktop, 20px phone                            |
| Header spacing               | Start 40px desktop / 24px phone down; 28px / 24px after headers          |

Use flat fills without paper textures, gradients, gloss or fake analytics. Cream
panels have dark ink and visible focus. Compact labels remain readable; never
shrink user text to force a fit. Uploaded private covers take precedence over art.

`src/workspace.css` owns connected page framing and title rhythm. Import it after
connected app styles; keep screen-specific composition in its own stylesheet.
The standalone offline entry owns its CSS. Public Help/policy and offline titles
use the same readable scale under their own headers. Ranked displays, public
snapshots, printable objects and the signed-out landing retain presentation sizing.

Most working pages use the shared title scale. Home has its own title and insets
for the folder layout. Collections, Choose and Search use 3.8vw titles clamped to
44–56px with 1.05 line height and -0.061em tracking. Use 37px on phones with
-0.055em tracking. These pages use up to 1200px of content with 44px insets,
28px below 1180px, 20px on phones and 16px below 366px. Align the active tab
with a 2px butter underline. Preserve 44px targets and visible focus. Omit redundant introductions above page titles. Place
saved status, access role, board kind and receipt context below the title.
Settings has links to its existing sections.
Help and policies retain their complete wording and dates, with an optional contents
list derived from their headings. The [reading reference](app-polish/reading.html)
defines that shared composition. Public, offline, reader and editor titles use
the same -0.04em tracking while preserving their own presentation sizes.

## Navigation and capture

Home, Collections and Look back are primary. Search, Unfiled and account navigation
remain accessible utilities. Phones keep primary links and Add in a safe-area
bottom bar. Content, status panels and dialogs must remain usable above it.

Add opens a compact name-first native composer with one Save action. Saving to
appears beneath Name. Change opens the destination and collection creation. The
optional call, Want to try, Add note, Add labels and Photo are immediately accessible. More
details opens product context and an explicit dated experience.
Its destination is the current active list when open, otherwise Unfiled. A name
is sufficient. Collapsing a section preserves values, and recovered details
reopen visibly.
Activity capture retains its explicit date. New collection creation keeps the
draft. New names are tried by default. Want to try disables calls and parks an
unsaved call until reversed. Only the explicit dated experience control records
a visit. Never infer a dated experience from a name, image or save timestamp, or
an overall call from a visit reaction. Source suggestions remain reviewed. The
[Save and choose reference](choose-and-save/README.md) owns the composer and
supersedes the older split Quick save / Save with details flow for global Add.
Use a 538px maximum width on desktop and a full-width sheet with rounded
top corners on phones. Show a folder or Unfiled marker next to the destination.
Put the call and plan control on one line above the three labeled faces. Keep
four optional actions in one row on desktop and two rows on phones. Place
Paste link, Photo text and Barcode below them. Keep Save full-width in a
sticky footer on desktop and phone.

Planned name matches in the selected collection show I tried it as their primary
action. The review replaces the fields within Add, shows the saved note, and
leaves the call optional. Its save action marks the original item Tried and clears
Want to try. Back restores the Add draft. The save preserves notes, rank and
visit history. A newly selected call replaces the saved call.

Home groups Browse choices, Want to try and Favorites with archive search.
Want to try opens the selected tab in Choose. Favorites opens filtered Search.
Search shows matching words in saved names and excerpts, with the matching type
or context value and note excerpt available together. Keep opinion characters labeled.
On phones, Filters sits beside the search field and opens a bottom sheet with
collection, tried status, call and result type. Show results applies changes once.
Applied filters appear as removable chips. Results stay directly below them.
Dismissal restores focus to Filters. Collection, tried status and call filters
can be used with an empty query.
At 350px and below, omit the decorative search icon to give the query more room.
Search uses a 994px maximum width. Keep result types and count beneath the
search field and filters. Separate results with fine rules. Begin each row with
the collection folder or Unfiled or archive icon. Follow with the name, marked
excerpt and labeled call or plan. Put the source and kind underneath on phones.
Keep visit reactions distinct from the overall call.

Choose pairs its title and saved count with Pick for me. Group All saved /
Want to try / Favorites with search and the optional collection filter. On
narrow screens, show the fields above the tabs. Use ruled rows with a thumbnail
or small folder, source, name, original note and labeled call or plan. Reserve
the card grid for picks. Use three columns on wide screens, two below 1180px
and one at 680px and below. Each card has a large cover above its name,
context and reason. Inputs remain 16px on phones. Search uses recorded words.
Keep Unfiled, pagination, source-reader links, empty/loading/error states and
retry intact. No sample records enter production.

Want to try browsing uses single-column bookmark rows with a collection, note
preview and a quiet I tried it action. Search and Pick for me remain available.
The row displays metadata from the saved choices result. Type and photos are
available in the saved item, and the review shows the full note and saved type.
The review sits at the bottom on phones and uses Add's optional call fields and
explicit save action. Saving removes the plan from the list and opens a receipt
with View item. The original note stays in place.

Choose's header uses Pick for me in place of its duplicate Add action; shared
Add remains in the rail and phone bar. The existing tabs also scope picks:
All saved combines eligible Favorites and plans, Favorites picks a Favorite
without a pending plan, and Want to try uses explicit plans. Exclude Meh, Not again,
archived, merged and removed sources. Draw at most three records from the full
matching archive, including Unfiled. Each card adds a ruled, 14px reason block
with a plain Why this pick label, its saved call/plan and the literal search term
when present. Preserve the original source link, note, photo and call. Opening
a pick uses the shared reader over Choose. Back or Close returns to the same
draw in order and preserves the filters, scroll position and source-link focus.

Show other picks prefers records outside the previous draw, reusing eligible
records only when fewer than three alternatives remain. Show actual pool counts;
disable another draw when all matches are shown. See all matches restores browsing
with the same criteria. Changing a word, collection or view immediately leaves
picks and cancels its request. Explicit draws and retries alone start picks;
focus the result region on success and return to Pick for me when browsing resumes.
Loading, retry and empty states never widen a scope or invent suggestions.
The Save and choose reference's `?screen=picks` composition owns this extension.

The item editor is a 720px single column on wider screens. Below 681px, the
[saved-item editor reference](app-polish/index.html?screen=item-edit) puts Name,
Type and Private note first. More details starts collapsed and summarizes values
such as a brand and the number of saved custom details. Keep optional fields
available in that disclosure, with a compact dark call capsule for opinions.
The editor preserves the save footer. Save item creates, Save changes updates,
and Move to Trash identifies recoverable deletion.

An Unfiled find holds one optional experience and private photo. Filing transfers
these atomically. Interrupted saves preserve exact retry identities and device
drafts; name-only capture, older clients and older backup files remain supported.
Keep all three source actions labeled. Expand one inset panel at a time, keep the original
Name and Save controls, and retain source text in the same account-scoped draft.
Photo text/barcode reading stays on-device; only a deliberate ISBN lookup contacts
Open Library. Recognition does not attach a photo. Existing-name choices are inline,
leave saved calls intact, and require an explicit choice before a separate copy.
Unfiled pairs the first three destinations with a More picker and New collection.
On phones the 44px choices wrap below the find. Duplicate warnings and errors
remain inline. Pending filing recovery retains its existing identity and controls.
After a transfer, offer Open filed record.
These are intentional usability refinements to the maintained Add and working-page
compositions, using their existing colors, typography, field sizes and mobile Save
footer. Phone inputs use 16px text. Native dialogs scroll inside the viewport and retain
focus return, outside/Escape dismissal and unsaved-change protection.

Phone collection, entry and recall menus use 20px side insets and 84px plus the
safe area of bottom clearance. Height is bounded by the smaller of 480px or the
available space below the header; long forms scroll internally. Desktop menus
stay anchored to their trigger.

## Working pages

The [Home reference](home-collections/home.html) uses a 1200px maximum width
with 44px desktop insets, 28px below 1180px and 20px at 680px and below. Its
heading uses 4vw clamped to 44–58px, weight 500, 1.06 line height and -0.062em
tracking. Phones use 37px with -0.055em tracking. Search uses 16px type.

Show up to four folders in one row with 16px gaps. Name and count sit above
the illustrated cover, private photo or monogram. Match the tab, folder and
rail marker to the artwork. Use sage `#bec7ad`, clay `#cdb0a4` or butter
`#d8cf9d`. Covers with gold backgrounds use `#dcd093` to blend into the
folder. Private photos keep their own frame. Keep View all in the section
heading. At 1040px and below the choice links move under search and
the shelf uses two columns. At 680px and below only the shelf scrolls sideways,
with 12px gaps and 20px edge clearance. Keep every folder keyboard accessible.

Below the shelf, Recent includes Unfiled. It uses 18px names and visible
call labels, with 17px names on phones. A cream reminder and utility links
occupy the right column, stacking after Recent at 1040px and below. Show
another spans the reminder's bottom edge. More from your archive opens the
memory, preference or exercise panel below both columns. Empty accounts keep
their invitations without any sample data.

The collections directory uses one header with real counts, New collection and a
quiet New activity action. One toolbar groups Current/Archived with search/order
when there are more than three collections or an active query/nondefault order.
Keep opened filters available for that visit through filtering/archive changes.
Only mixed kinds need section headings.

The [directory](directory/README.md) uses four columns, three below 1180px and
two at 1040px and below. Use 16px column gaps, 11px on phones. A folder shows
the name at 23px and item count above the artwork, with rank, favorites, update
time and optional description below. Phone names use 19px. Preserve private
photo framing, wrap long names and stack filters on the narrowest screens.

A collection opens with the folder, name and counts next to quick capture.
Place the capture field and actions below the title on smaller screens. Put
All items / Want to try / Tried above the call filters. Separate the saved rows
with fine rules. Give each row a rank, name, optional type, labeled call or plan
and an options button. Use 19px names and 75px minimum rows on desktop, 17px
and 65px on phones. Tried includes marked records, calls and experiences
and excludes plans. Desktop More filters holds other views and specialized
filters. Phones group Search, Filters and the entry and collection menus
on the back-link row. Filters opens the shared bottom sheet. Type, Brand or maker and Rank come first. More options holds other
views, labels, stamps, order, dates and visits. Show results applies draft values
together. The button count and removable chips describe applied sheet filters.
The call row remains independent. Removing Junmai ginjo keeps Not again selected.
Settings, sharing and More tools are contextual; Entry options holds
batch, experiences, selection and saved views. Inline capture offers
Quick save and Save with details.
Quick save stores a name without a call, Want to try or an experience; ignore
unsubmitted legacy draft calls while retaining exact pending request retries.
Save with details opens the existing editor with the name filled in and waits for
an explicit save. Preserve its separate details/photo draft and return input focus
after a confirmed save. Desktop places the input and actions in one row; phones
put the full-width input above two equal actions. Do not show inline call
choices or a New item options disclosure. Wide desktop selection uses a cream side slip,
and 681–960px uses a native cream sheet without moving list rows. At 680px and
below, open the [collection reader](app-polish/index.html?screen=collection-reader)
over the existing list. Close, Escape and Back restore the scroll position,
selected filters and row focus. When the saved call excludes the row, return focus
to Filters. Reserve 29% of the desktop grid for the cream slip, at least 300px,
or 275px below 1180px. The idle state has a dashed outline and folder icon.
Selecting, clearing selection, saving and filtering never resize the row column.
Preview calls save on an explicit click and can clear; browse selection writes
nothing. Keep View details, Edit and Add experience on the slip. Row Edit moves
into the options menu, alongside experience, rank, notes, queues and Move to Trash.
Trash requires confirmation and keeps the existing 30-day recovery. Direct call
filters remain visible as one row for saved items. Favorite has no second browse
view; older saved Favorites presets normalize to All items plus the Favorite
filter. View counts respect search and advanced filters; call counts also respect
the selected view. The result summary has a count and Clear all.
Unranked items stay accessible. Controls retain their 44px minimum targets.

Sidebar collection links nest beneath Collections, Add item moves below
the wordmark, and Unfiled uses its full page. Collection success, saved-item and Trash recovery banners occupy one visible feedback slot and dismiss after six
seconds, pausing on hover/focus and during pending or failed Undo. The Home reminder
mixes older overall Favorites (90 days, with a recent-favorite fallback),
Want to try and the last 30 days of experiences.
Unfiled and older pages are eligible. A visit starts with a random category and
record; Show another cycles available categories. Refreshes retain the exact
record while it remains eligible. No-call, Meh and visit reactions never become
Favorites. Planned items offer I tried it in reminders, previews and readers:
choosing a call or using Mark as tried clears Want to try. The existing opinion
is preserved when a new call is left blank. A dated experience and ranking stay
independent.
The visible tabs, optional More from your archive and Customize collection groups
are intentional simplifications of the reference's default controls; the shared
tokens, phone sizes, cream cards and dark canvas remain authoritative.

Saved-record links and phone collection rows use the same read-first semantics:
a native details dialog shows saved information and an explicit Edit action.
Show collection and type above the saved name and rank. A photo, when present,
sits to the left of the details in the 860px desktop reader and above them at
960px and below. Omit empty photo space. On phones the full-width bottom sheet
keeps Edit and Add experience in a sticky footer when available. The cream card contains the character, labeled call and
private note. The note is shown as written and supplies the supporting copy.
On phones, tried items opened from a collection add Change opinion on the card.
The inline editor has three labeled characters and a separate No opinion choice.
Only Save opinion writes the change. Cancel or Escape dismisses the inline editor
and returns focus to Change opinion. Closing the reader discards the opinion draft.
Experiences start expanded below the card on phones and keep their individual visit links.
The phone reader stays near the top as Experiences opens and closes.
Group the card and experiences in reading order.
After a confirmed mobile save from Edit, return to the updated saved-item reader
with save feedback. Keep failed edits in the editor with their draft available.
Recent and the Home save confirmation open the reader over Home and restore
position and focus on close. The name-only Home reader stays compact, with the
cream slip reserved for a saved call.
Unfiled rows expose View and Edit separately. Readers preserve notes, context,
photo captions, individual sets and measurements without inferring missing values.
Legacy editor links and draft recovery remain supported. The name-only creation
action deliberately precedes Customize collection / Activity options, keeping it
visible on phones. Those groups retain starters, templates, artwork and details.
Empty activity invitations precede optional tools; Resume is primary when a
workout is active. Navigation remains available while page code loads.

Item editors use the single column and compact dark call capsule defined above.
Illustrated cream slips
belong to saved-item previews and readers. Collection ordering remains independent.
Product details are labeled optional once per group. The item editor's Save footer
stays visible inside the scrolling dialog on desktop and phone, with Saved /
Unsaved changes feedback. Other desktop form actions retain their normal flow.

Large collection sections and expanded past workouts initially draw 50 rows, with
Show more to reveal the next 50. This deliberately extends the small reference
examples to bound rendering as archives grow. Search, counts, ranking, progress
and exports still use the full records. Select visible applies to drawn rows;
newly revealed rows receive keyboard focus. Overview shows at most three recent visits. View all expands the archive,
and reviewing a finished workout reveals its original row.

Look back, Memories, Activity calendar, Period summary and Unfiled share the
1200px working area, 3.8vw titles clamped to 44–56px and 37px phone titles.
At 365px and below allow 33px titles and 16px side insets. A seven-column
calendar can use the side padding to keep 44px targets at 320px.

The [Look back reference](app-polish/index.html?screen=recall) pairs the latest
unfiltered experience with earlier records. Keep the search field visible and
group the full journal by month. Insights starts with three preference groups,
with ties, unrated entries and supporting records available. Separate activity
progress from opinion counts. More tools preserves all existing routes.

Keep date controls explicit before showing the month or a
[period summary](app-polish/index.html?screen=tools). Pair the calendar with the
selected day’s agenda. The summary separates new saves from dated logs. On
phones place the agenda below the grid and use tabs for the two records lists.
Private notes start hidden.

Search, creation, readers and other tools use the shared working-page
scale. Search and personal names wrap; clearing search restores focus. Empty
states use faceless paper or neutral objects, factual guidance and a useful action.
Creation is name-first with optional description/artwork and a live preview;
the optional Choose a starter disclosure fills only the name, closes on selection
and returns focus to Name. Existing descriptions, private covers and artwork choices
stay intact. No invented records, ranks or descriptions.

Settings presents downloads and restore first. Backup scope/limits, exact restore
preview, device cleanup and deletion consequences remain visible. Sharing has a
cream snapshot preview before Create link. Existing public links keep their fixed
collection-name/ranked-title/type scope, without calls, notes, photos or history.

## Identity and motion

Favorite, Meh, Not again and no-call remain optional, reversible and independent
of rank and queue membership. Use one actual call face/caption on the slip, plain
labeled buttons and accessible pressed states. No-call uses an “Undecided.” heading
and “Judgment deferred.” caption, without a reaction face. Small row indicators
remain static.

The Home Favorite reminder uses a deeper butter fill `#dfcb7e` and `#8f7846`
for the limbs to stand out on cream.
Other large characters use matte butter `#e4d79a`, sage `#d4dac3` or clay `#e3c2b5`,
matching body strokes, fine ink features and faint blush. Favorite is tall and
pear-shaped, with one hand raised higher and a small warm heart. Meh slouches.
Not again leans sideways and raises one hand. Large illustrations may have tiny
feet. Keep expression and text alongside color. In Add, stack each
static face above its label in a dark inset control.

Call choices share one `#dedaca` capsule track and dark selected segment. The pill
slides in 280ms and disappears for no-call. Large arrival reactions last 800ms;
one blink finishes within 3.2 seconds. Hands/heart settle earlier. Hover may add a
small lean; reduced motion disables character and hover transforms. No loops.

Capture focus highlights the group in butter without hiding outlines. Selected
rows have a raised olive surface with a butter rank. Keep hover and keyboard
focus distinct from selection. On Home, folders rise 3px on hover or keyboard focus with a fine pointer.
Illustrations scale from 1.32 to 1.4. Private photos keep their framing.
Directory folders rise slightly on fine-pointer hover. Touch and reduced
motion keep them still. Factual confirmation panels use a 180ms entrance. Dialogs and mounted
slips may settle over 200ms with a 6px rise, disabled for reduced motion.

## Signed-out landing

The [signed-out landing](taste-cabinet/landing-cabinet/landing.html) uses
a wordmark and Sign in header with a divider. The hero splits 48/52 between
left-aligned copy and artwork. Maximum width is 1232px with 56px insets,
32px at 1040px and below. Set the headline to 8vw capped at 108px, weight
500, 0.96 line height and -0.065em tracking. Three decorative faces follow
“you try.” on the same line. Set “Find it again.” in butter below them.
Keep signup and Try the example together.

Stack the butter snack bag, clay movie ticket and sage cup folders from back
to front. The labeled Cold brew / EXAMPLE Meh slip overlaps the lower right.
Scale the entire composition with its container. At 800px and below center
the headline and actions, then show the stack at up to 480px wide. Use 20px
insets and 14.6vw type capped at 78px with -0.062em tracking. Keep example
captions separate from private content. The example searches Drinks, Movies
and Midnight snacks together by name, category, type or call.

The working example keeps call labels visible beside each face at every width.
Let long names and category tabs wrap. Never add private records, testimonials
or fabricated counts. Desktop pairs the index with a 340px slip, reduced to
300px at 900px and below. At 680px and below, the slip follows the index.
Pointer selection can reveal the changed slip on phones. Keyboard activation
preserves focus and reduced motion scrolls immediately. Demo edits remain
transient, with no API writes. New names remain unranked/no-call. Signup
precedes the example on phones.

## Artwork and exercise tools

Automatic artwork uses exact starter-name matches or monogram fallback. Explicit
objects and Sage/Clay/Butter choices persist per collection; private photos show
first. Pickers use three equal columns, 8px gaps and 44px labeled controls.

Exercise entries store ordered sets with positive integer reps, optional
nonnegative weight and explicit kg/lb. Blank weight is bodyweight. Keep the
set number, prior sets with units, reps, weight and the 44px remove control in
a shared grid. Use 12px gaps on desktop and 5–6px on phones. Add set copies the
last draft set. Repeat copies measurements into a new dated draft and clears
the note. Preserve legacy aggregate measurements.

The [workout reference](taste-cabinet/workouts/README.md) owns the six activity
screens. Overview, Routines and Progress use the activity name and selected
underline. The signed-in canvas stays dark. Use 22px surfaces, butter actions,
sage checks and small illustrated passes. Use the same data on every screen.

Lead with Resume and Finish. Past filters never hide an active visit.
The weekly overview includes today and the previous six local dates. Visit
setup and Save as routine stay in its menu. Highlight the next pending exercise.
The desktop timer rail becomes a compact sticky bar when space is tight.
Keep restart, pause, resume and adding 15 seconds available while logging.
The native set editor preserves focus, draft recovery and confirmation on
discard. Its save controls remain within reach while scrolling.

Progress compares four or twelve complete seven-day windows ending today.
Include only finished visits. The twelve-week chart scrolls on phones to keep
every bar reachable. The exercise chart shows up to six recent entries with
a link to the complete history. A finish recap counts saved entries and their
actual sets, distinguishes skipped or unlogged exercises, and compares reps
only at the same weight and unit. Keep incomplete totals explicit.

A workout is an explicit named/date visit; same-day visits remain separate.
Editing its date updates attached entries; removing grouping preserves exercises.
Previous matching uses trimmed/case-normalized names in the current list, excludes
the edited record/current visit/future records and respects same-day order. Copying
previous sets explicitly copies original units; replacing filled drafts confirms.

Routines hold a name and 1–40 unique ordered exercise names. Starting snapshots
planned names into a fresh visit, never completed logs or measurements. A pending
exercise opens with blank sets and last time as reference. Only saved entries
supply actual totals. Routine edits/deletion preserve prior visits; Save as routine
opens an editable draft. Keep owner scoping, backup support and conflict recovery.

Read-only exercise history opens without losing an editor draft; nested Close or
Escape does not close the parent. The scrolling modal is at most 840px wide, or
viewport minus 24px on phones, with a 200px plot and readable HTML axes/dates.
Points are accessible buttons with date/value/unit/order and phone touch targets.
They represent individual entries rather than daily averages or elapsed-time
spacing. Total reps sums sets, Top weight takes their maximum. Keep kg/lb
separate; bodyweight, missing units and aggregate-only entries break weight lines.
Zero is numeric, not missing. Preserve exact sets, notes and honest empty states.

## Verification

Use isolated synthetic fixtures. Open the named current reference, then compare
1440 × 900 desktop and 390 × 780 phone captures. Check 320, 430 and 768px reflow,
long names, keyboard focus, reduced motion, empty/loading/error states, all calls,
clearing Meh, name-only capture and call/rank independence. Verify direct navigation
and returning Home after lazy pages load. Real records/timestamps may vary; data
and functionality must never be removed to imitate a mock.

Keep captures in ignored local output following [quality checks](../../docs/QUALITY.md).
Explain deliberate deviations and unavailable device checks. Passing automated
checks alone does not establish visual fidelity.
