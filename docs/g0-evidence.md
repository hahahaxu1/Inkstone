# G0 Evidence and Decision Log

## Target Identity

- Installed Typora version: 1.13.4, from `resources/package.json`.
- Electron runtime string: 35.6.0, from the installation's `version` file.
- Windows host: Windows 10 Pro reporting build 26200, AMD Ryzen 5 7500F, WebView2 Runtime 158.0.4370.33.
- Inkstone target: Windows 10 22H2 and Windows 11 x64, user-scoped installation.

## Static Evidence Collected

- `resources/locales/Base.lproj` contains 296 menu keys, 481 panel keys, 153 front-end message keys and 61 welcome keys. Keys were used to enumerate capability areas, not copied into Inkstone.
- The preference bundle exposes 88 distinct configuration keys across Files, Editor, Images, Markdown, Export, Appearance and General.
- The installed locale set contains 38 languages. Inkstone intentionally ships Chinese and English only.
- The local documentation confirms GFM, YAML, tables, task lists, footnotes, links, images, math, diagrams, source mode, custom themes, custom shortcuts, autosave and Pandoc import/export workflows.
- The 1.13 changelog records MathJax 4 and Mermaid 11.13.0. Both versions are available and are pinned as behavioral references.
- Export format inventory includes HTML, style-free HTML, PDF, image, DOCX, ODT, RTF, EPUB, LaTeX, MediaWiki, reStructuredText, Textile, OPML, Pandoc native, alternate Markdown specifications and custom commands.
- Resource inspection shows local MathJax, Mermaid, ZenUML, PDF and diagram assets. These are not reused as Inkstone assets.
- User themes are CSS files plus related fonts/images. Inkstone will use an original DOM and theme contract, so direct Typora theme compatibility is not promised.

## REA Status

- REA 6.7.0 is registered for Codex. The active tool list in this session does not expose the REA MCP tools.
- The REA CLI fallback completed an application-graph run over selected readable JavaScript sources. It inventoried the application and reported explicit coverage limitations; the preferences bundle hit a worker heap constraint.
- The main process ships as V8 cached bytecode (`atom.compiled.dist.jsc`). No behavior claim in this document depends on decompiling that bytecode.
- Static observations are treated as evidence of shipped resources and strings only. Runtime behavior still requires isolated-app observation or fixture comparison.
- No Typora code, theme CSS, icon font or image asset is copied into this repository.

## Observations, Inferences and Unknowns

### Observations

- The application is Electron-based and uses local renderer assets, CodeMirror-era source editing, MathJax 4, Mermaid 11.13.0 and external Pandoc integration.
- Preferences include separate image insertion and uploader workflows, export presets, custom shortcuts, spell checking, recent-location privacy and crash recovery.
- Windows-specific functionality includes file associations, Explorer new-document integration, command-line opening and local file-system behavior.

### Inferences

- A Tauri application can match the Windows-facing behavior while reducing process and packaging overhead if heavy renderers are isolated and lazy-created.
- Original UI can preserve the same workflow model without reproducing Typora's DOM or built-in visual themes.
- Mermaid and MathJax should be rendered in a lazy hidden WebView because both can block the editing surface during parse/layout.

### Unknowns to Validate in Later Gates

- Exact focus-mode opacity, caret centering thresholds and source-marker reveal timing require runtime comparison.
- Exact behavior of malformed HTML, nested table/list combinations and unknown Markdown extensions must be captured with fixtures.
- Typora's precise PDF pagination and bookmark layout cannot be guaranteed by browser APIs alone; page-level and content-level acceptance fixtures are required.
- Uploader command behavior differs among PicGo, PicList and custom tools; adapters need live smoke tests when installed.
- Long-document behavior above 100k words must be profiled before making any broader claim.

## G0 Decisions

- Product name: Inkstone, with the Chinese display name `砚`.
- UI direction: paper-studio, original design, 44px command bar, collapsible workspace panel, 760px reading column and restrained contextual tools.
- Three concepts are available for review: Folio, Studio and Focus. Folio is recommended.
- UI languages: Simplified Chinese and English.
- UI chrome must contain no emoji or emoji-style colored icons. Markdown document content remains free to use Unicode emoji and shortcodes.
- The production frontend must not start until the three-concept design and interactive shell are approved.
- Theme and settings compatibility with Typora is intentionally not required; Markdown compatibility is required.

## G0 Exit Criteria

- All Windows-relevant feature areas have an ID and target gate in `docs/parity-matrix.md`.
- The design shell renders Light and Dark states for all concepts plus source, find, table, image, preferences and export states.
- Screenshot capture runs in an isolated Edge profile, closes all project-related processes and removes its temporary profile.
- The UI emoji guard passes.
- A comprehensive Markdown fixture exists for parser, editor and export work.

