# Troubleshooting

Run `scripts\diagnostics.ps1` (macOS: `bash scripts/diagnostics.sh`) first. For more detail, set `LOG_LEVEL=debug` and read the newest file in `logs/`.

| Problem | What to do |
|---|---|
| The client does not list the server | Use full paths in its config, check that `dist/index.js` exists, and restart the client |
| `BRIDGE_UNAVAILABLE` | The panel belongs to another version of the server: run `install-panel` again and restart Audition. Or `AUDITION_CONNECTION=command` is set on macOS: remove it. |
| macOS: `APP_NOT_RUNNING`, but Audition is open | Open **Window > Extensions > Audition MCP** and keep it open |
| macOS: the menu has no Audition MCP | Install the panel, allow unsigned panels, and restart Audition ([INSTALLATION.md](INSTALLATION.md#macos-panel)) |
| `APP_NOT_RUNNING` | Start Audition, wait until its window is open, and try again |
| `BRIDGE_TIMEOUT` | Close any open dialog in Audition. Nothing was changed. |
| `OUTCOME_UNKNOWN` | The work took longer than `AUDITION_TIMEOUT_MS` and may still finish. Check the document, and raise the value for long files. |
| `COMMAND_UNAVAILABLE` | Audition does not allow the command right now. Check that the document and range are right. |
| `SAMPLE_RATE_MISMATCH` | Convert the file to the session's sample rate with `export_audio`, then open the new file |
| A favorite is missing from `list_favorites` | Restart Audition, which then writes its list of favorites to disk |
| `PATH_NOT_ALLOWED` | Add the folder to `ALLOWED_PATHS` |
| Results say `MOCK` | Remove `AUDITION_ADAPTER=mock` from the client's `env` and from `.env` |
