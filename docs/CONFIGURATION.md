# Configuration

## Settings

All are optional. Set them in your MCP client's `env` block, or in a `.env` file in the project folder (see `.env.example`).
The client's values win.

| Variable | Default | Purpose |
|---|---|---|
| `AUDITION_ADAPTER` | `auto` | `auto` uses the real Audition. `mock` simulates it, for testing. |
| `AUDITION_CONNECTION` | `auto` | How to reach Audition: `command` (Windows only) or `panel`. `auto` picks `command` on Windows and `panel` on macOS. |
| `AUDITION_TIMEOUT_MS` | `60000` | How long to wait for each step in Audition. Raise it for effects or mixdowns of very long files. |
| `ALLOWED_PATHS` | `~/Documents/AuditionMCP` | Folders the server may read and write, separated by `;` |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `LOG_DIR` | `logs` | Log folder, relative to the project folder |

To add the server to a client, see [CLIENTS.md](CLIENTS.md).

## Installer options

| Windows | macOS | Environment variable | Effect |
|---|---|---|---|
| `-Version 1.0.0` | `--version 1.0.0` | `AUDITION_MCP_VERSION` | Install that version |
| `-InstallDir D:\Tools\AuditionMCP` | `--dir ~/tools/audition` | `AUDITION_MCP_DIR` | Install folder |
| `-Archive file.zip` | `--archive file.zip` | | Install from a local release ZIP |
| `-NoClients` | `--no-clients` | `AUDITION_MCP_CONFIGURE_CLIENTS=0` | Leave MCP client configs alone |
| `-Uninstall` | `--uninstall` | `AUDITION_MCP_UNINSTALL=1` | Remove Audition MCP ([details](INSTALLATION.md#uninstall)) |
| | `--no-panel` | `AUDITION_MCP_INSTALL_PANEL=0` | Do not install the panel |
| | `--allow-unsigned` | `AUDITION_MCP_ALLOW_UNSIGNED=1` | Let Adobe applications load unsigned panels, without asking |

The install folder's contents are replaced on every run, except `.env` (on Windows also `output` and `logs`). Use a folder of its own.
