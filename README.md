# Audition MCP

[![CI](https://github.com/axcel-blade/Audition-MCP/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/axcel-blade/Audition-MCP/actions/workflows/ci.yml)
[![CD](https://github.com/axcel-blade/Audition-MCP/actions/workflows/cd.yml/badge.svg)](https://github.com/axcel-blade/Audition-MCP/actions/workflows/cd.yml)
[![Latest release](https://img.shields.io/github/v/release/axcel-blade/Audition-MCP?display_name=tag&logo=github)](https://github.com/axcel-blade/Audition-MCP/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-c4f82a)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-20.12%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/packaging-pnpm-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Audition](https://img.shields.io/badge/Audition-27.0-00E4BB)](https://www.adobe.com/products/audition.html)
[![MCP](https://img.shields.io/badge/protocol-MCP-555)](docs/ARCHITECTURE.md)
[![Local only](https://img.shields.io/badge/bridge-local%20script-555)](SECURITY.md)

An MCP server that lets AI assistants (Claude Desktop, Claude Code, Cursor, any MCP client) work in **Adobe Audition** on Windows and macOS:
measure and edit recordings, apply effects, build multitrack sessions and export them.
This project is not affiliated with Adobe.

```
AI client ──stdio──> MCP server ──script file (Windows) or panel (macOS)──> Audition (open on your computer)
```

> **macOS is untested in Audition.** Its panel was tested in Audition on Windows only. Reports are welcome ([test report](docs/TEST_REPORT.md)).

No network port is opened. On Windows nothing is installed in Audition; on macOS a small panel is. The server uses the Audition you have open and never starts it.

## Install

You need Audition, Node.js 20.12+ and pnpm.

Windows (PowerShell):

```powershell
irm https://axcel-blade.github.io/Audition-MCP/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Audition-MCP/install.sh | bash
```

Then open Audition (on macOS also **Window > Extensions > Audition MCP**), restart your AI client and ask: *"Check the Audition status."*
To install from source, see [docs/INSTALLATION.md](docs/INSTALLATION.md).

## Tools

| Area | Tools |
|---|---|
| Files | `audition_status`, `list_documents`, `get_document`, `open_file`, `save_document`, `export_audio`, `close_document` |
| Waveform | `analyze_audio`, `edit_audio`, `list_favorites`, `apply_favorite`, `undo`, `add_markers`, `delete_markers`, `transport` |
| Multitrack | `create_session`, `add_track`, `update_track`, `remove_track`, `add_clip`, `edit_clip`, `mixdown` |

Effects are applied through Audition's Favorites. Volume, pan, EQ and fades of a session are set when it is created;
Audition does not let scripts change them later ([limitations](docs/LIMITATIONS.md)). Every input is described in [docs/TOOLS.md](docs/TOOLS.md).

## Documentation

- **Start:** [Installation](docs/INSTALLATION.md), [Clients](docs/CLIENTS.md), [Configuration](docs/CONFIGURATION.md), [Examples](docs/EXAMPLES.md), [Troubleshooting](docs/TROUBLESHOOTING.md)
- **Reference:** [Tools](docs/TOOLS.md), [Supported features](docs/SUPPORTED_FEATURES.md), [Limitations](docs/LIMITATIONS.md)
- **Project:** [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), [Development](docs/DEVELOPMENT.md), [Testing](docs/TESTING.md), [Test report](docs/TEST_REPORT.md)
- **Community:** [Contributing](CONTRIBUTING.md), [Support](SUPPORT.md), [Report a vulnerability](SECURITY.md)

## License

[MIT](LICENSE)
