# Inkstone Design Gate

This folder contains the G0 visual review shell for Inkstone. It is intentionally independent from the production React/Tauri application.

## Open

Open `index.html` directly in a browser. Add `?review=1` to show the review controls.

Useful URL parameters:

- `concept=folio|studio|focus`
- `theme=light|dark`
- `state=editor|find|table|image|source|preferences|export`
- `review=1|0`

## Concepts

- Folio: the recommended paper-first layout with a compact title bar, collapsible file panel, 760px text column, and restrained contextual controls.
- Studio: a denser writing desk with a persistent workspace tree and a right-side outline.
- Focus: a nearly chrome-free writing surface with lightweight floating controls.

## Review Flow

1. Review all three concepts in both themes.
2. Use the review panel to open source mode, find/replace, table tools, image tools, preferences, and export.
3. Approve one concept and the design tokens.
4. Only after approval should the production frontend and Tauri desktop shell be created.

The UI chrome must never use emoji. Inline SVG line icons are the only icon language.
