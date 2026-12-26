# Everyday flow

The [directory](../directory/README.md) covers sparse and filtered collections.
The [shared page reference](../app-polish/README.md) covers headings and controls.
[Home](../home-collections/README.md) has a separate responsive composition.

| Flow           | Desktop                                               | Phone                                                 |
| -------------- | ----------------------------------------------------- | ----------------------------------------------------- |
| Home           | [Reference](../home-collections/home.html)            | [Reference](../home-collections/home.html)            |
| Add            | [Reference](../choose-and-save/index.html?screen=add) | [Reference](../choose-and-save/index.html?screen=add) |
| Unfiled memory | [Reference](../choose-and-save/index.html?screen=add) | [Reference](../choose-and-save/index.html?screen=add) |
| Collection     | [Reference](index.html?screen=collection)             | [Reference](index.html?screen=collection)             |

The editable [HTML](index.html) selects `?screen=collection`.

The illustrated header groups the collection identity and capture actions.
Ranked and unranked items each share a rounded panel. On desktop, focus a
title and use the up or down arrow to preview the next visible item. A saved
photo and experience history appear on the cream slip when available.
Selecting an item leaves its rank and call unchanged.
The default and `?screen=home` open the Home reference.
Legacy Add and Unfiled-memory links open the current
[Save and choose reference](../choose-and-save/README.md), which supersedes their
older compositions. Fixtures are synthetic and do not write data.
Desktop is 1440 × 900 and phone is 390 × 780 with natural page scrolling. A fixed
phone navigation bar appears at the viewport edge in full-page captures; the
running app includes content clearance and device safe areas.

The reference uses simple face placeholders; production retains the actual
reaction artwork, accessible icons and working account/settings links. Production
also retains real pending/error/retry states and existing advanced capabilities.
Capture is name-first; organization is optional. Phone item selection opens a
native sheet rather than stretching the list. Exact behavior is in the build contract and
[everyday flow guide](../../../docs/EVERYDAY.md).
