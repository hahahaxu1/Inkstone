# Inkstone G0 Design Review

## Recommended Direction

Folio is the recommended concept. It keeps the writing page dominant, makes the workspace persistent but quiet, and reveals table, image and formatting controls only in context.

## Concept Comparison

### Folio

![Folio light editor](screenshots/folio-light-editor.png)

![Folio dark editor](screenshots/folio-dark-editor.png)

- Best balance of focus and file management.
- Stable 44px command bar, 272px collapsible sidebar, 760px text column and 28px status bar.
- Contextual tools float without becoming a permanent toolbar.

### Studio

![Studio light editor](screenshots/studio-light-editor.png)

![Studio dark editor](screenshots/studio-dark-editor.png)

- Adds a persistent right outline and a wider file panel.
- Suitable for long documents and frequent structural navigation.
- More information density, slightly less immersive than Folio.

### Focus

![Focus light editor](screenshots/focus-light-editor.png)

![Focus dark editor](screenshots/focus-dark-editor.png)

- Hides the rail, sidebar and tab strip by default.
- Uses a floating command cluster and a paper sheet on the canvas.
- Most immersive, but file switching requires an extra action.

## State Coverage

### Source mode

![Source mode](screenshots/folio-light-source.png)

### Find and replace

![Find and replace](screenshots/folio-light-find.png)

### Table tools

![Table tools](screenshots/folio-light-table.png)

### Image tools

![Image tools](screenshots/folio-light-image.png)

### Preferences

![Preferences](screenshots/folio-light-preferences.png)

### Export

![Export](screenshots/folio-light-export.png)

## Interactive Shell

Open `index.html`. Add `?review=1` to expose the concept, theme and state controls. Keyboard shortcuts are listed inside the review panel.

## Design Decisions To Freeze After Approval

- Selected concept.
- Accent hue and light/dark surface values in `design-tokens.json`.
- Command bar height, sidebar width and paper column width.
- Whether Studio keeps the right outline permanently or only at wide widths.
- Whether Focus keeps the menu labels visible at reduced opacity.
- Font policy for Chinese document text.

## Current Recommendation

Approve Folio with the current light and dark palettes, keep Studio as an available layout option, and reserve Focus as a future distraction-free mode. This uses one visual system while preserving all three working postures.


## Approved Revision

The approved production direction removes the document title from the centered title-bar region. Tabs and breadcrumbs carry document identity; the center remains a quiet drag region. The refreshed design screenshots reflect this change.
