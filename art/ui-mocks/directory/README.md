# Collections directory

The grid pairs each illustrated folder with its own dark caption. The layout
buttons switch to a compact list with the same name, count, updated time,
description and available cover action. Changing layout keeps the current
search and order. It lasts until the tab reloads. Try [List view](index.html?state=populated&layout=list).

Use the illustrated folders from [Home](../home-collections/README.md)
with additional metadata below each folder. All fixtures are synthetic.

| State               | Desktop                                 | Phone                                   |
| ------------------- | --------------------------------------- | --------------------------------------- |
| One collection      | [Reference](index.html?state=sparse)    | [Reference](index.html?state=sparse)    |
| Several collections | [Reference](index.html?state=populated) | [Reference](index.html?state=populated) |
| Archived            | [Reference](index.html?state=archived)  | [Reference](index.html?state=archived)  |
| Empty               | [Reference](index.html?state=empty)     | [Reference](index.html?state=empty)     |

The [HTML](index.html) uses `?state=sparse`, `populated`, `archived` or `empty`.
Viewports are 1440 × 900 and 390 × 780. The sidebar and bottom navigation are
simplified placeholders; production retains working icons, account links, safe
areas and the established first-use starter choices.

Use one header with factual counts, a primary New collection action, followed by one toolbar. Current/Archived remain available.
Search the [populated example](index.html?state=populated) for “Places” to see
the filtered summary. Count matching folders and their items, excluding other
folders. Return keyboard focus to the opened folder when navigating back.
Search and ordering appear for more than three collections, or while a saved
query/nondefault order needs to stay reachable. Once shown, controls stay open for that directory visit, so clearing or
changing filters does not shift the toolbar or lose focus.

Use four columns on wide screens, three below 1180px and two at 1040px
and below. Group the name and item count above the artwork. Put ranking,
favorites, update time and the optional description below. Preserve private
cover framing and let long names wrap. Keep phone inputs at 16px and tap
targets at least 44px. Preserve visible focus and reduced-motion support.

The capture workflow and verification limits are in [quality checks](../../../docs/QUALITY.md).
