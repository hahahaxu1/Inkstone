# G1 Application Foundation

## Status

G1 is implemented and verified on 2026-11-25. The application builds and runs as a Tauri 2 Windows desktop app.

## Toolchain

- Visual Studio Build Tools 17.14.45 at `D:\dev\ide\vs2022-buildtools`
- MSVC 14.44.35207
- Windows SDK 10.0.26100 under `C:\Program Files (x86)\Windows Kits\10`
- Rust 1.100.0 MSVC at `D:\dev\lang\rust`
- Node.js 24.19.0
- Tauri 2.12.7
- WebView2 Runtime 158.0.4370.33
- React 19.3.1, Vite 8.3.8, TypeScript 7.0.2, Zustand 5.1.0

The project-local wrappers are:

```powershell
npm run tauri:windows -- dev
npm run tauri:windows -- build --debug --no-bundle
npm run verify
```

## Implemented Runtime Foundation

- Tauri custom-title-bar window with no document title in the title bar.
- Custom in-window menus, tabs, sidebar, status bar and preferences UI.
- Single-instance process forwarding for Markdown and text paths.
- Native open/save dialogs with Markdown and text filters.
- UTF-8, UTF-16, GB18030, Big5, Shift-JIS, Windows-1252 and IBM866 decoding support.
- BOM detection and preservation.
- LF/CRLF detection, editing normalization and save conversion.
- SHA-256 document revisions and stale-file conflict detection.
- Atomic file replacement through the `atomicwrites` crate.
- Read-only-file detection and visible warning state.
- Tab close and whole-window close protection for dirty documents.
- Automatic recovery snapshots while a document remains dirty.
- Recovery draft list, restore and discard flows.
- Settings persistence under `%APPDATA%\Inkstone` and local recovery state under `%LOCALAPPDATA%\Inkstone`.
- Test-only `INKSTONE_DATA_ROOT` override for isolated desktop verification.
- Automatic save timer foundation.
- Simplified Chinese and English message foundation.
- Light, dark and system theme handling with persisted preference.
- Custom Window-state and single-instance Tauri plugins.
- Original application icons generated from the Inkstone geometric mark.
- UI emoji guard scanning both `design/` and production `src/`.

## Command Surface

The Rust backend currently exposes:

- `get_app_paths`
- `get_settings`
- `update_settings`
- `reset_settings`
- `open_document`
- `save_document`
- `save_recovery_snapshot`
- `get_recovery_drafts`
- `get_recovery_draft`
- `discard_recovery`

Typed payloads live in `src/lib/types.ts` and the corresponding Serde structures under `src-tauri/src`.

## Desktop Verification Performed

- Opened the compiled Tauri app with a project-local isolated data root.
- Verified the blank centered title-bar drag region.
- Entered Chinese Markdown content through the real WebView2 editor.
- Verified dirty-state updates and status counts.
- Verified automatic recovery file creation after the configured interval.
- Saved an untitled document through the native Windows Save dialog.
- Verified the saved file is UTF-8 without BOM and uses LF.
- Verified the old recovery snapshot is removed after save.
- Verified settings were written with the selected theme.
- Opened a second CRLF file through the single-instance CLI path and confirmed CRLF preservation.
- Verified preferences UI, appearance UI and recovery UI.
- Verified tab and window close guards with real unsaved content.
- Smoke-tested the optimized release executable with an isolated data root and verified a live `Inkstone` window.\n- Killed the isolated app process trees and removed all temporary runtime data.

## Automated Verification

- `npm run build:web`: passed.
- `npm test`: 10 tests passed.
- Rust tests: 13 tests passed.
- `cargo clippy --all-targets -- -D warnings`: passed.
- UI emoji guard: passed across production and design sources.
- Debug and optimized Tauri executables built successfully at `src-tauri\target\debug\inkstone.exe` and `src-tauri\target\release\inkstone.exe`.

## Deferred To Later Gates

- ProseMirror schema, Live Preview and source-mode integration: G2.
- Full Markdown syntax rendering, tables, math, Mermaid and code fences: G2.
- Workspace folder tree, global search, outline service and session restore: G3.
- Image workflows, clipboard richness, spellchecker dictionaries and export: G4.
- Full preference matrix, keybinding editor, themes, localization and installer integration: G5.
- PDF, Pandoc and custom export flows: G4.



## UI Refinements

- Increased title bar, tab, sidebar, status-bar, dialog and control typography for readability.
- Raised the default document font size to 17px.
- Kept the light/dark toggle in the right-side action cluster and vertically centered it within the title bar.
- Removed all focus outlines and shadows from the editor surface.
- Added a theme-aware custom vertical scrollbar pinned to the far right edge of the editor.
- Routed normal close and quit actions through the unsaved-document guard, then destroy the native window after the guard is resolved.
- Verified the final Release build starts and exits normally within five seconds when there are no unsaved changes.
