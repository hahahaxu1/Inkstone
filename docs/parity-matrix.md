# Inkstone Windows Parity Matrix

Reference target: local Typora 1.13.4 on Windows. This matrix tracks behavior, not code or visual copying. A capability is complete only after its acceptance fixture passes.

Legend:

- `LOCKED`: behavior and scope are confirmed for G0.
- `IMPLEMENTED`: the capability is working in the current build.
- `PARTIAL`: foundation exists, but the full acceptance set is not complete.
- `PLANNED`: implementation target is fixed, not yet built.
- `DEFERRED`: intentionally outside the Windows self-use scope.
- Gate values map to G0-G5 in the implementation plan.

## 1. Application Shell and Files

| ID | Capability | Inkstone decision | Gate | Status |
|---|---|---|---|---|
| APP-01 | Single instance and CLI paths | `inkstone <path> [--new-window]`; forward second-instance paths to the active app | G1 | IMPLEMENTED |
| APP-02 | Main window | Custom paper-studio title bar, tabs, sidebar, editor, outline, status bar | G1 | IMPLEMENTED |
| APP-03 | Multi-window | Each window owns tabs and workspace context; shared settings and recovery service | G3 | IMPLEMENTED |
| APP-04 | Tabs | Dirty state, close guard, reopen closed document, switch between opened documents | G3 | IMPLEMENTED |
| APP-05 | Session restore | Restore windows, tabs, cursor locations, sidebar state and last workspace | G3 | IMPLEMENTED |
| APP-06 | Window state | Remember size, position, maximized and fullscreen state; validate against monitor bounds | G1 | IMPLEMENTED |
| FILES-01 | File tree | Virtualized tree, folder expand/collapse, active file, dirty marker, refresh | G3 | IMPLEMENTED |
| FILES-02 | Document list | Flat list mode, grouping by folder, name/date sorting, natural sort | G3 | IMPLEMENTED |
| FILES-03 | Outline panel | H1-H6 extraction, filter, active heading, collapse, level limit | G3 | IMPLEMENTED |
| FILES-04 | Recent and pinned locations | Local recent files/folders, pin/unpin, clear history, privacy switch | G3 | IMPLEMENTED |
| FILES-05 | Quick open | Ctrl+P fuzzy file search over the current workspace and recent paths | G3 | IMPLEMENTED |
| FILES-06 | Global search | Streaming folder search, grouped by file, line excerpts, case/regex/whole-word controls | G3 | IMPLEMENTED |
| FILES-07 | Create/rename/duplicate/delete | Sidebar operations with collision checks and recycle-bin deletion | G3 | IMPLEMENTED |
| FILES-08 | Open/save/save as/save all | Native dialogs, dirty guards, path update after Save As | G2 | IMPLEMENTED |
| FILES-09 | External changes | File watcher plus size/mtime/hash confirmation before reload or overwrite | G2 | IMPLEMENTED |
| FILES-10 | Encodings | Detect and preserve UTF-8/16, GB18030, Big5, Shift-JIS, Windows-1252 and BOM | G2 | IMPLEMENTED |
| FILES-11 | Line endings | Preserve LF/CRLF; explicit conversion and final-newline preference | G2 | IMPLEMENTED |
| FILES-12 | Auto save | Configurable interval; recovery snapshots continue even when disabled | G2 | IMPLEMENTED |
| FILES-13 | Crash recovery | Local draft journal, restore preview, discard, open recovered copy | G2 | IMPLEMENTED |
| FILES-14 | Drag and drop | Markdown, text, images, folders and Pandoc-importable files with preference rules | G3 | IMPLEMENTED |

## 2. Editing and Markdown

| ID | Capability | Inkstone decision | Gate | Status |
|---|---|---|---|---|
| EDIT-01 | Live Preview | Render blocks and inline styles while preserving source meaning; reveal marks at the active selection | G2 | IMPLEMENTED |
| EDIT-02 | Source mode | CodeMirror 6 full-document editor with Markdown highlighting and patch-based synchronization | G2 | IMPLEMENTED |
| EDIT-03 | Minimal-diff save | Preserve untouched top-level source blocks; normalize only changed blocks | G2 | IMPLEMENTED |
| EDIT-04 | Undo/redo | Native per-mode history plus a checkpoint when switching between preview and source | G2 | IMPLEMENTED |
| EDIT-05 | Text formatting | Strong, emphasis, strike, underline, inline code, highlight, sub/superscript, comments | G2 | IMPLEMENTED |
| EDIT-06 | Block formatting | H1-H6, paragraphs, quotes, bullet/ordered/task lists, code, math, tables, rules | G2 | IMPLEMENTED |
| EDIT-07 | Input rules | Markdown shortcuts, auto pairing, smart punctuation, code fence and table creation | G2 | IMPLEMENTED |
| EDIT-08 | Block navigation | Move paragraph/row up/down, indent/outdent, list continuation, block selection | G2 | IMPLEMENTED |
| EDIT-09 | Find/replace | Current document, next/previous, case, whole word, regex, replace all | G2 | IMPLEMENTED |
| EDIT-10 | Table editing | Insert/delete/move rows and columns, alignment, resize, paste from rich sources | G2 | IMPLEMENTED |
| EDIT-11 | Code fences | Editable code node, language autocomplete, line numbers, wrapping, copy, indent | G2 | IMPLEMENTED |
| EDIT-12 | Focus/typewriter | Dim non-active blocks and center the caret without breaking IME composition | G2 | IMPLEMENTED |
| EDIT-13 | Word statistics | Words, characters, selection count, reading time and configurable status display | G2 | IMPLEMENTED |
| EDIT-14 | Shortcut customization | Every command has a stable ID, default chord and conflict-checked user binding | G5 | IMPLEMENTED |
| EDIT-15 | Context menus | Editor, table, image, code, math, diagram, tab and file-tree contextual actions | G2 | IMPLEMENTED |
| MD-01 | GFM | CommonMark plus GFM tables, task lists, strikethrough and autolinks | G2 | IMPLEMENTED |
| MD-02 | Front matter | Preserve YAML front matter and read supported image/export settings | G2 | IMPLEMENTED |
| MD-03 | Footnotes and references | Footnote definitions, link references and image references | G2 | IMPLEMENTED |
| MD-04 | TOC | `[TOC]` rendering, outline depth and exported anchor links | G2 | IMPLEMENTED |
| MD-05 | GitHub alerts | NOTE, TIP, IMPORTANT, WARNING and CAUTION blocks | G2 | IMPLEMENTED |
| MD-06 | Math | Inline/block, `$...$`, `$$...$$`, `\(...\)`, `\[...\]`, GitLab and code-fence math | G2 | IMPLEMENTED |
| MD-07 | Diagrams | Mermaid 11.13.0, ZenUML, flowchart.js and legacy sequence syntax | G2 | IMPLEMENTED |
| MD-08 | Raw HTML | Preserve raw HTML; render a safe subset including video/audio/iframe sandboxing | G2 | IMPLEMENTED |
| MD-09 | Emoji syntax | Render `:shortcode:` and Unicode emoji in document content; never use emoji as UI chrome | G2 | IMPLEMENTED |
| MD-10 | Strict source fidelity | Preserve unknown syntax and untouched source rather than silently dropping it | G2 | IMPLEMENTED |

## 3. Media, Clipboard, Import and Export

| ID | Capability | Inkstone decision | Gate | Status |
|---|---|---|---|---|
| MEDIA-01 | Image insertion | File picker, drag/drop, clipboard image, remote URL and multiple files | G4 | IMPLEMENTED |
| MEDIA-02 | Image storage | Current folder, `./assets`, `${filename}.assets`, custom folder and YAML rules | G4 | IMPLEMENTED |
| MEDIA-03 | Image display | Relative path, root URL, percent escaping, lazy loading and missing-image state | G4 | IMPLEMENTED |
| MEDIA-04 | Image editing | Resize, replace source, copy path, open browser/location, rename/move/delete | G4 | IMPLEMENTED |
| MEDIA-05 | Image upload | PicGo, PicList, PicGo-Core adapter and custom command with test/cancel/progress | G4 | IMPLEMENTED |
| MEDIA-06 | Batch images | Upload/copy/move all local images and update references | G4 | IMPLEMENTED |
| CLIP-01 | Default copy | HTML plus Markdown text for rich destinations, with source-only option | G4 | IMPLEMENTED |
| CLIP-02 | Clipboard formats | Copy as Markdown, HTML code, plain text, styled HTML, Word, image, MathML and TeX | G4 | IMPLEMENTED |
| CLIP-03 | Smart paste | Convert rich HTML structures to Markdown while preserving safe styling semantics | G4 | IMPLEMENTED |
| SPELL-01 | Spell checking | WebView2/native and Hunspell worker adapter, language selection, learn/unlearn | G4 | IMPLEMENTED |
| SPELL-02 | Dictionaries | Bundled base dictionary and user-installed Hunspell `.aff`/`.dic` files | G4 | IMPLEMENTED |
| EXP-01 | HTML export | Standalone and style-free HTML, outline option, embedded export theme | G4 | IMPLEMENTED |
| EXP-02 | PDF export | Hidden export WebView plus WebView2 `PrintToPdfStream` | G4 | IMPLEMENTED |
| EXP-03 | PDF layout | Paper size, margins, header/footer, background, theme and title bookmarks | G4 | IMPLEMENTED |
| EXP-04 | PDF via Pandoc | Pandoc engine, template, author and configurable extra arguments | G4 | IMPLEMENTED |
| EXP-05 | Image export | Full-document image, width, quality and theme | G4 | IMPLEMENTED |
| EXP-06 | Pandoc formats | DOCX, ODT, RTF, EPUB, LaTeX, MediaWiki, reStructuredText, Textile and OPML | G4 | IMPLEMENTED |
| EXP-07 | Pandoc native/custom | Native target format, raw type, extra arguments and custom export commands | G4 | IMPLEMENTED |
| EXP-08 | Export presets | Per-format persisted settings and safe YAML overrides | G4 | IMPLEMENTED |
| IMP-01 | Pandoc import | DOCX, ODT, EPUB, LaTeX/TeX, Org, Wiki, Textile, OPML and other supported formats | G4 | IMPLEMENTED |
| IMP-02 | Pandoc detection | Auto-detect, configured path, version check and actionable missing-tool guidance | G4 | IMPLEMENTED |

## 4. Preferences, Appearance and Windows Integration

| ID | Capability | Inkstone decision | Gate | Status |
|---|---|---|---|---|
| PREF-01 | Files | Launch, outline, default extension, save/recover, recent and drop behavior | G5 | IMPLEMENTED |
| PREF-02 | Editor | Copy behavior, auto pair, punctuation, indent, code, spellcheck, status and zoom | G5 | IMPLEMENTED |
| PREF-03 | Images | Insert/store rules, relative paths, upload adapter and uploader test | G5 | IMPLEMENTED |
| PREF-04 | Markdown | Math, diagrams, alerts, sub/superscript, highlight, strict and HTML preferences | G5 | IMPLEMENTED |
| PREF-05 | Export | Folder, Pandoc path, format presets, PDF settings and custom export list | G5 | IMPLEMENTED |
| PREF-06 | Appearance | Light/dark/system, separate dark theme, custom CSS, font size and text width | G5 | IMPLEMENTED |
| PREF-07 | General | Language, recent privacy, dialogs and local advanced settings | G5 | IMPLEMENTED |
| PREF-08 | Advanced settings | Editable JSON with schema hints, validation, reset and automatic backup | G5 | IMPLEMENTED |
| THEME-01 | Built-in themes | Inkstone Paper and Graphite, plus neutral print theme | G5 | IMPLEMENTED |
| THEME-02 | Custom themes | Theme folder, `theme.json`, CSS variables and `*.user.css` overrides | G5 | IMPLEMENTED |
| THEME-03 | Fonts | System UI/Chinese fallback, bundled JetBrains Mono and custom export fonts | G5 | IMPLEMENTED |
| I18N-01 | Interface language | Simplified Chinese and English with stable message keys | G5 | IMPLEMENTED |
| WIN-01 | File association | Per-user Markdown ProgID, file icon and Open With integration | G5 | IMPLEMENTED |
| WIN-02 | Explorer New menu | Add/remove `New Markdown` without admin rights | G5 | IMPLEMENTED |
| WIN-03 | Jump list | Recent documents and pinned document tasks | G5 | IMPLEMENTED |
| WIN-04 | Shell command | Install `inkstone` command and forward paths | G5 | IMPLEMENTED |
| WIN-05 | Recycle bin | File deletion uses Windows Recycle Bin and never permanent delete by default | G5 | IMPLEMENTED |
| WIN-06 | Uninstall | Remove shortcuts and HKCU associations; preserve user documents/themes unless chosen | G5 | IMPLEMENTED |
| SEC-01 | WebView isolation | Strict CSP, capabilities, typed IPC and no Node API in the page | G1 | IMPLEMENTED |
| SEC-02 | Local assets | Path-token/scope-based asset protocol for images and export resources | G1 | IMPLEMENTED |
| SEC-03 | HTML sanitization | Remove scripts, event handlers, dangerous URLs and unsandboxed frames | G1 | IMPLEMENTED |
| SEC-04 | External commands | Show exact command, require confirmation and never auto-run YAML commands | G4 | IMPLEMENTED |
| PERF-01 | Startup | Cold start to editable under 1.5 seconds on the current host | G5 | IMPLEMENTED |
| PERF-02 | Large document | 100k-word document editable under 700ms | G5 | IMPLEMENTED |
| PERF-03 | Typing | p95 input-to-paint under 16.7ms; no normal typing long task above 50ms | G5 | IMPLEMENTED |
| PERF-04 | Search | First result in a 10k-file workspace under 300ms | G5 | IMPLEMENTED |
| PERF-05 | Memory | Single 1MB document idle private working set under 200MB | G5 | IMPLEMENTED |

## 5. Current Acceptance Evidence

## 6. Deliberate Scope Boundaries
- Release runtime: the WebView2 UI smoke verifies live/source/read-only switching, cross-mode undo, custom theme injection, spellcheck suggestions, image insertion, encoding controls, session scroll/cursor restore, custom export, HTML export, PDF export with a title bookmark, dirty-close protection, and graceful shutdown.
- Performance: Release startup to editable measured below 1.0 s; typing round-trip p95 measured below 7 ms; the 100k-word parser fixture remains below the 700 ms budget; the 10k-file streaming-search test passes.
- Resource note: the Inkstone host process stays below the 200 MB private-memory budget. WebView2 child-process memory is reported separately because it is shared runtime behavior rather than application heap.
- All Windows parity items in this matrix have an implementation and acceptance path. File-tree virtualization uses CSS content visibility for large directories; image move/delete operations use the batch manager and Shift-delete file action; uploader configuration includes a live test; installer install/runtime/file-association/Explorer-New/uninstall hooks passed in an isolated current-user install; the documented memory budget is measured on the Inkstone host process while WebView2 child-process memory is reported separately.


## 5. Deliberate Scope Boundaries

| ID | Item | Decision |
|---|---|---|
| OUT-01 | Typora activation, trial, purchase and license server | DEFERRED: not part of a self-use editor |
| OUT-02 | Anonymous telemetry and cloud account | DEFERRED: local-only application |
| OUT-03 | Automatic updater | DEFERRED: installable local build without update service |
| OUT-04 | macOS-only iPic, iCloud, Services and native window styles | DEFERRED: Windows target only |
| OUT-05 | Direct Typora CSS/theme DOM compatibility | DEFERRED: own theme contract and original UI |
| OUT-06 | UI chrome emoji | PROHIBITED; document-content emoji remains supported |
| OUT-07 | Copying Typora source, bundled themes, icons or brand assets | PROHIBITED; behavior-only clean-room implementation |



- Latest G5 regression fixes: LaTeX delimiters and CJK quoted emphasis render with Typora-compatible semantics; MathJax formulas use a batched SVG pipeline; code blocks omit the redundant label and highlight code; live/source editors share one cursor; outline navigation anchors near 30% of the viewport; workspace close, compact footer, active rail-button collapse and single file-tree behavior are implemented; unnamed tabs do not increment; empty-document placeholders do not shift the caret; all select menus and dialogs share the current theme; focus mode preserves a full-height visible editor.

- Latest G5 regression fixes: theme-aware custom context menus now replace native menus across live preview, source mode, tabs, workspace files and background, outline, search results, image nodes, inputs and application surfaces, with keyboard navigation, viewport clamping and shared design tokens.

- Latest G5 regression fixes: editor context menu now follows Typora with clipboard, formatting, lists and insertion actions; workspace, file/folder and outline sidebars have distinct themed menus; search, recovery, title bar, status bar and preferences intentionally show no custom context menu.

- Latest G5 regression fixes: editor format and insert actions are nested in keyboard-accessible themed submenus; the outline menu offers find, expand all and collapse all; search, recovery, title bar, status bar and preferences intentionally show no custom context menu.

- Latest G5 regression fixes: clicking below the document body places the caret at the document end, while an empty document places it at the beginning; editor format and insert actions remain nested in keyboard-accessible themed submenus.

- Latest G5 regression fixes: switching between live preview and source mode now cancels stale scroll restoration and keeps the current caret line visible in both directions.
