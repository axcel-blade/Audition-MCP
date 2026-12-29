# Architecture

```
AI client ──stdio──> MCP server ──> bridge (queue, retries) ──> adapter ──script file or panel──> Audition
```

A tool call is checked against its schema and turned into one or more operations. The bridge runs one tool at a time, so the steps
of two tools never mix.

## How the server reaches Audition

Both ways run the same script, `audition-scripts/bridge.jsx`.

### Windows: command line

Audition runs a script when its program is started again with `/C es.processFile "<file>"`. The second process passes the file to
the open Audition and ends. For each operation the adapter:

1. finds the open Audition. With none open it stops, because the command would start one.
2. writes a small script with the request to a private temporary folder. The script loads `audition-scripts/bridge.jsx`.
3. waits for the response file, then deletes both files.

### macOS: panel

Nothing documents that command for macOS, and guessing could start a second Audition. Extension panels are Adobe's documented way to run scripts,
so `audition-scripts/panel/` is one. Server and panel exchange files in `~/Library/Application Support/AuditionMCP-bridge`:

1. The panel writes `status.json` every second. The server checks that it is recent and has the same protocol version.
2. The server writes `requests/<id>.json`. The panel claims it by deleting it, and has Audition run `bridge.jsx`.
3. `bridge.jsx` writes `responses/<id>.json`, which the server reads and deletes.

After a timeout the server deletes the request. If the panel had already started it, the error is `OUTCOME_UNKNOWN`.

### Both

`bridge.jsx` runs only the operations in its own list. Each request has an expiry time, so a script that Audition reads late, for
example after a dialog was closed, does nothing.

Audition updates its active document and commands only after a script ends. An operation that must first switch documents therefore
answers `RETRY`, and the bridge sends it again. Effects, saves and mixdowns also continue after the script, so the bridge waits
until the document is no longer busy.

## Sessions

Audition's scripts cannot set volume, pan, EQ or fades. `create_session` writes them into a `.sesx` file
(`src/audition/session-file.ts`) and opens it. Tools for open sessions use scripts.

## Measurements

`analyze_audio` lets Audition write a temporary WAV copy, which includes unsaved edits. The server measures it: loudness follows
ITU-R BS.1770-4.

## Code

| Path | Purpose |
|---|---|
| `src/index.ts` | Command line entry |
| `src/server.ts` | Builds the MCP server |
| `src/audition/types.ts` | The operations the server may run, and the adapter interface |
| `src/audition/script-adapter.ts`, `process.ts` | Connection on Windows |
| `src/audition/panel-adapter.ts`, `install-panel.ts` | Connection on macOS, and the panel's installer |
| `src/audition/mock-adapter.ts` | Simulated Audition for tests |
| `src/audition/bridge.ts` | Queue, retries and waiting |
| `src/audition/session-file.ts`, `favorites.ts` | Audition's session files and its list of favorites |
| `src/mcp/` | Tools, resources and prompts |
| `src/schemas/` | Inputs shared by several tools |
| `src/config/` | Settings from the environment and `.env` |
| `src/utils/` | Errors, logging, the folder allowlist, WAV files and loudness |
| `audition-scripts/bridge.jsx` | Runs inside Audition |
| `audition-scripts/panel/` | The panel that passes requests to `bridge.jsx` |

## Results

A successful call returns `ok`, `tool`, `source` (`audition` or `mock`), `data` and `warnings`. A failed call returns `ok: false` and an
`error` with a `code` from `src/utils/errors.ts` and a `message`. Logs go to stderr and `logs/`, because stdout carries the protocol.
