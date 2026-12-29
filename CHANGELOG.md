# Changelog

## Unreleased

## 1.1.1 — 2026-12-29

- The website shows the steps after installing under both Windows and macOS.

## 1.1.0 — 2026-12-29

- The website has instructions to uninstall, for Windows and macOS.
- The installers can remove Audition MCP again: `-Uninstall` on Windows, `--uninstall` on macOS.
- macOS support, **not yet tested in Audition on a Mac**: a panel that connects the server to Audition, a one-line installer, diagnostics and
  client configs. Commands `install-panel` and `remove-panel`, and the setting `AUDITION_CONNECTION`.

## 1.0.2 — 2026-12-23

### Fixed

- The Windows installer now works on a computer with the default PowerShell script policy, where installing pnpm was blocked.
- The installers install pnpm 10, the version the project uses, instead of the newest one.
- The Windows installer keeps the PATH entries of the current session after it installs a program.
- The Windows installer asks for Node.js 20.12 or later, like the rest of the project, instead of 20.

## 1.0.1 — 2026-12-23

- The website has the same design as the other MCP projects, with install steps.

## 1.0.0 — 2026-12-23

- 22 tools for Adobe Audition on Windows: open, save and export audio, measure loudness, peaks and silence, edit ranges,
  apply favorites, set markers, control playback, and build, edit and mix down multitrack sessions.
- Prompts `clean_up_recording` and `podcast_session`, and the resource `audition://documents`.
- Installer for Windows, and the documentation site.
