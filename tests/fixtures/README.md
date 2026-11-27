# Fixture Policy

The fixtures in this directory are behavioral contracts for Inkstone. They are original test content and must not include Typora source, bundled themes, icon fonts or other proprietary assets.

## Comprehensive fixture

`markdown/comprehensive.md` covers GFM, YAML front matter, lists, tasks, code fences, math delimiters, tables, images, raw HTML, video, diagrams, footnotes, references and TOC. It is the shared input for parser, editor, HTML, PDF and Pandoc regression tests.

## Minimal-diff fixture

`markdown/minimal-diff/before.md` contains deliberately irregular spacing. A test edits only the paragraph with the typo. `expected-after.md` verifies that every untouched top-level block remains byte-for-byte unchanged.

## Export fixture

`export/format-matrix.json` lists required output formats and the minimum semantic assertions for each. PDF assertions may inspect page count, text extraction and bookmark structure. Pandoc formats require Pandoc on the test host; tests must report a skip with a clear reason when it is absent.

## Image fixture

`assets/inkstone-test-plate.svg` is an original deterministic local image used to test relative image resolution and export embedding.

## Test hygiene

- Use a fresh temporary directory per run.
- Never edit a fixture in place.
- Close browser/WebDriver/WebView processes in `finally` and verify project-scoped process count is zero.
- Remove only verified project temporary directories.
