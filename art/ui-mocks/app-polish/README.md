# Shared page layouts

Check the desktop references at 1440 × 900 and phone references at 390 × 780.
The examples use synthetic data and save nothing.

| Pattern        | Desktop                                               | Phone                                                 |
| -------------- | ----------------------------------------------------- | ----------------------------------------------------- |
| Home           | [Reference](../home-collections/home.html)            | [Reference](../home-collections/home.html)            |
| Collection     | [Reference](../everyday/index.html?screen=collection) | [Reference](../everyday/index.html?screen=collection) |
| Search         | [Reference](index.html?screen=search)                 | [Reference](index.html?screen=search)                 |
| Look back      | [Reference](index.html?screen=recall)                 | [Reference](index.html?screen=recall)                 |
| Year in review | [Reference](index.html?screen=year)                   | [Reference](index.html?screen=year)                   |
| Settings       | [Reference](index.html?screen=settings)               | [Reference](index.html?screen=settings)               |
| Capture/review | [Reference](capture-desktop.png)                      | [Reference](capture-phone.png)                        |
| Period summary | [Reference](index.html?screen=tools)                  | [Reference](index.html?screen=tools)                  |

Home uses the [folder layout](../home-collections/README.md) and its own title scale and insets.
The [HTML](index.html) uses `?screen=collection`, `year`, `search`,
`reader`, `collection-reader`, `item-edit`, `collection-filters`, `recall`, `settings`, `capture` or `tools`. These are composition patterns, not
replacement content: privacy explanations, export limits, optional controls,
real counts, account links, errors and pending states remain in production.
Use Collections and Experiences in Search. With one character and a filter, offer to clear the text while keeping filters.
On an empty Search screen, Favorites, Want to try and No call start filtered
searches. Up to four populated current collections offer a starting point
when the name of the item escapes you. Each shortcut uses the same removable
filters as the sheet. Results share a rounded panel within each result type.

Use the editable Search reference for removable chips, the filter sheet,
matching clues and labeled calls. Filters opens the same controls on desktop and phone.
Show results applies the selections without running searches while editing the sheet.
Use Visits for dated records and keep result types visible above the matching rows.
Closing an opened record returns to the matching result, preserving the filters.

The [mobile collection filters](index.html?screen=collection-filters) reference
shows the Filters sheet, removable Junmai ginjo chip and direct Not again filter.
The [collection reference](../everyday/README.md) owns the folder header, tabs and preview column.

The [saved-item reader](index.html?screen=reader) shows the Edit action in the footer,
the Overall call and a full-width private note on one cream slip, and the expandable
experience history. A corner icon marks a single unannotated photo that can be
opened in full. Captioned photos and sets keep their full framing.
Each entry shows the date and any recorded reaction, note and thumbnail. When
there is no note, use that entry’s order, version and location. Four or more
experiences offer newest or oldest first, across all pages of the history. Open
the row to read the full entry. Omit missing images and reactions. Editing from
a journal result returns to this same reader on desktop and phone. Saving a
repeat reveals its row in date order.
The [collection reader](index.html?screen=collection-reader) demonstrates the
inline Change opinion action shared by all eligible readers. Open it from Plum Lantern with Junmai ginjo and
Not again selected. Close returns to the same filtered collection.

The [phone item editor](index.html?screen=item-edit) keeps Name, Type and Private
note above More details in a bottom sheet. Edit the sample note and choose Save changes to see the
updated reader. The app uses its existing private photo manager and labeled
custom-detail controls inside the disclosure. On desktop, the note and call
come before the optional item details. Both editors share Add’s bookmark and
illustrated call choices.

## Shared rules

- Most signed-in working pages share 48px desktop / 36px phone titles, weight 500,
  1.1 line height and -0.04em tracking. Remove inherited narrow title caps.
- Desktop content starts 40px down with 36px side insets. Phones
  start 24px below their header with 20px insets. Headers have 28px / 24px below.
- Functional labels use 14px sentence-case DM Sans. Inputs are 15px desktop /
  16px phone, at least 44px high, with 12px corners and visible keyboard focus.
- Body text stays 15px with readable 1.6 line spacing; section titles are 24px
  desktop / 22px phone. Small metadata stays secondary, without replacing labels.
- Keep one primary action; quiet return links wrap below the heading on phones.
  Native menus, dialogs and sheets keep their keyboard and scrolling behavior.
- Empty states pair modest artwork with an invitation.
- Settings starts with downloads and restore, followed by recovery and device
  housekeeping. Destructive actions and their consequences remain explicit.
- Content clears the persistent phone navigation; sparse pages do not gain a
  second screen of blank minimum height. Honor reduced motion.

The cabinet palette, original artwork, reaction system and directory composition
remain. Show list, public snapshots and printable/exported objects keep their
presentation layouts. Public policy/help and the separate offline entry share
readable type and controls while retaining their own navigation and privacy copy.
Reference icons and artwork are schematic; production keeps its actual assets.

The [reading reference](reading.html), [desktop](reading-desktop.png) and
[phone](reading-phone.png) define Help and policy typography, update metadata and
expandable contents links. These stay within reach on wider screens and Help
includes a topic filter for its long index. Running pages retain their full text.
[Settings](index.html?screen=settings) puts download formats and recovery first.
Its section index stays alongside the panels on wide screens and wraps above
them on phones. It also links to offline data, capture and shortcuts, device
cleanup, deletion and account help. Action feedback appears where it applies. Other page headers omit redundant introductions; factual access,
status and source context stays below the title. The [landing](../taste-cabinet/landing-cabinet/README.md)
pairs the headline with a stack of folders.

Phone utility menus sit 84px plus the device safe area above the viewport bottom,
with 20px side insets and internal scrolling. This keeps long saved-view forms
clear of the persistent navigation. Desktop menus remain anchored to their trigger.

Look back, Memories, Insights, Journal calendar, Period summary and Unfiled use
the wider Home insets with 44–56px titles and 37px on phones. At 365px and
below, use 33px titles. Keep the latest experience’s photo with its caption,
then use dated rows. If there are only saves, show them on arrival.
Insights can feature one change in visit reactions above Your calls.
The private year review pairs the most revisited record with its photo and
stacks Favorite finds on phones. The private monthly index jumps to the
selected month's saved records and visits. In Memories, the call selector
uses the selected date basis. Nonzero call counts in Insights lead to matching
records, while the full supporting list still includes unrated entries. Only totals and the year appear on the PNG.
On return, focus the original memory or review link and reveal its month if needed.
Place the selected day below the calendar on phones.
Period totals stay together when the record columns switch to tabs.

Unfiled keeps the find count beside search and filing actions beside each find.
All finds, Want to try and With photos narrow the text matches. Photos include
the find itself and later visits. Keep the filing choices with the related
find when the layout stacks on a phone.
Let the destination choices wrap below the find on phones. More and New
collection open the same picker with focus on the requested action.

The capture workflow and verification limits are in [quality checks](../../../docs/QUALITY.md).

Collection creation groups optional disclosures into one compact, ruled stack.
Editor paragraphs use the form's grid gap rather than adding browser margins;
record fields share the 14px labels and 12px corners used by other working forms.
On wider screens, collection settings use the available width for artwork choices
instead of stacking them in a narrow column beside unused space.
