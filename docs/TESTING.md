# Testing

`pnpm test` runs everything that does not need Audition:

| Folder | What it covers |
|---|---|
| `tests/unit/` | Settings, the queue, timeouts, the macOS panel with a simulated Audition, session files, WAV files and loudness |
| `tests/integration/` | Tools, resources and prompts, from an MCP client to the mock |
| `tests/security/` | The folder allowlist |

## In Audition

The mock cannot show how Audition behaves, so test every new or changed tool in the real application too.

```powershell
pnpm build
pnpm test:e2e
```

Open Audition first, on macOS with the Audition MCP panel. On Windows, `AUDITION_CONNECTION=panel` tests the panel too. The test starts the built server, makes its own short audio files in a temporary folder, uses every tool, and
measures the results. It works only in documents it creates and closes them. Write the results in [TEST_REPORT.md](TEST_REPORT.md).
