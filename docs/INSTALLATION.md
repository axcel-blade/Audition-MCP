# Installation

## Requirements

| Component | Version |
|---|---|
| Audition | Tested with 27.0. Other versions may work. |
| Windows | 10 or 11. macOS is not supported ([why](LIMITATIONS.md)). |
| Node.js | 20.12 or later |
| pnpm | 10, through `corepack enable` |

## One-line installer

Read a script before you run it. In PowerShell:

```powershell
irm https://axcel-blade.github.io/Audition-MCP/install.ps1 | iex
```

The installer downloads the latest release, checks its SHA-256, and installs it to `%LOCALAPPDATA%\AuditionMCP`. It then adds the server to the [MCP clients it finds](CLIENTS.md).
It also installs Node.js and pnpm if they are missing, with winget and npm.

## From source

```powershell
git clone https://github.com/axcel-blade/Audition-MCP.git
cd Audition-MCP
corepack enable
pnpm install
pnpm build
```

Then add the server to your [MCP client](CLIENTS.md).

## Check it

Open Audition, restart your MCP client and ask: *"Check the Audition status."* If it fails, run `scripts\diagnostics.ps1`
and see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
