# Shared page layouts

Check the desktop references at 1440 × 900 and phone references at 390 × 780.
The examples use synthetic data and save nothing.

| Pattern          | Desktop                                               | Phone                                                 |
| ---------------- | ----------------------------------------------------- | ----------------------------------------------------- |
| Home             | [Reference](../home-collections/home.html)            | [Reference](../home-collections/home.html)            |
| Collection       | [Reference](../everyday/index.html?screen=collection) | [Reference](../everyday/index.html?screen=collection) |
| Activity         | [Reference](activity-desktop.png)                     | [Reference](activity-phone.png)                       |
| Search           | [Reference](index.html?screen=search)                 | [Reference](index.html?screen=search)                 |
| Look back        | [Reference](recall-desktop.png)                       | [Reference](recall-phone.png)                         |
| Settings         | [Reference](settings-desktop.png)                     | [Reference](settings-phone.png)                       |
| Capture/review   | [Reference](capture-desktop.png)                      | [Reference](capture-phone.png)                        |
| Supporting forms | [Reference](tools-desktop.png)                        | [Reference](tools-phone.png)                          |

Home uses the [folder layout](../home-collections/README.md) and its own title scale and insets.
The [HTML](index.html) uses `?screen=collection`, `activity`, `search`,
`reader`, `collection-reader`, `item-edit`, `collection-filters`, `recall`, `settings`, `capture` or `tools`. These are composition patterns, not
replacement content: privacy explanations, export limits, optional controls,
real counts, account links, errors and pending states remain in production.
Use the editable Search reference for removable phone chips, the filter sheet,
matching clues and labeled calls. On a phone, select Filters to see the sheet.
Show results applies the selections without running searches while editing the sheet.
Keep result types visible above the matching rows.

The [mobile collection filters](index.html?screen=collection-filters) reference
shows the Filters sheet, removable Junmai ginjo chip and direct Not again filter.
The [collection reference](../everyday/README.md) owns the folder header, tabs and preview column.

The [saved-item reader](index.html?screen=reader) shows the Edit action in the footer,
the shared opinion and private note card, and the expandable experience history.
The [phone collection reader](index.html?screen=collection-reader) adds the
inline Change opinion action. Open it from Plum Lantern with Junmai ginjo and
Not again selected. Close returns to the same filtered collection.

The [phone item editor](index.html?screen=item-edit) keeps Name, Type and Private
note above More details. Edit the sample note and choose Save changes to see the
updated reader. The app uses its existing private photo manager and labeled
custom-detail controls inside the disclosure.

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
expandable contents links. Running pages retain their full text. Settings adds
section links for downloads, restore, Trash, offline data, device cleanup, deletion
and account help. Other page headers omit redundant introductions; factual access,
status and source context stays below the title. The [landing](../taste-cabinet/landing-cabinet/README.md)
pairs the headline with a stack of folders.

Phone utility menus sit 84px plus the device safe area above the viewport bottom,
with 20px side insets and internal scrolling. This keeps long saved-view forms
clear of the persistent navigation. Desktop menus remain anchored to their trigger.

Unfiled uses its full page with the shared compact heading and count divider.
On phones, the heading and action stack with a 16px gap and no extra
action margin. The saved count has 16px of breathing room above one divider. Empty
content uses 24px vertical padding, 112px artwork (64px on phones), and the shared
compact text/action spacing. Empty lists reserve no extra space below the artwork.

The capture workflow and verification limits are in [quality checks](../../../docs/QUALITY.md).

Collection creation groups optional disclosures into one compact, ruled stack.
Editor paragraphs use the form's grid gap rather than adding browser margins;
record fields share the 14px labels and 12px corners used by other working forms.
On wider screens, collection settings use the available width for artwork choices
instead of stacking them in a narrow column beside unused space.
