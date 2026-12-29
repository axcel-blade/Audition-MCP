# Installation

## Requirements

| Component | Version |
|---|---|
| Audition | Tested with 27.0. Other versions may work. |
| Windows or macOS | Windows 10 or 11, or a macOS version your Audition supports. macOS is untested in Audition ([limitations](LIMITATIONS.md)). |
| Node.js | 20.12 or later |
| pnpm | 10, through `corepack enable` |

## One-line installer

Read a script before you run it.

Windows (PowerShell):

```powershell
irm https://axcel-blade.github.io/Audition-MCP/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Audition-MCP/install.sh | bash
```

The installer downloads the latest release, checks its SHA-256, and installs it to `%LOCALAPPDATA%\AuditionMCP` or
`~/Library/Application Support/AuditionMCP`. It then adds the server to the [MCP clients it finds](CLIENTS.md).
It also installs Node.js and pnpm if they are missing, with winget and npm, or Homebrew and npm.
On macOS it also installs the [panel](#macos-panel).

## From source

```powershell
git clone https://github.com/axcel-blade/Audition-MCP.git
cd Audition-MCP
corepack enable
pnpm install
pnpm build
```

Then add the server to your [MCP client](CLIENTS.md).

## macOS panel

On macOS the server reaches Audition through a small panel. The macOS installer sets it up. From source, run:

```bash
node dist/index.js install-panel
```

The panel has no signature that Adobe trusts. Audition loads it only when Adobe applications may load unsigned panels (`PlayerDebugMode`).
**This applies to every panel in every Adobe application, so use only panels you trust.** The installer asks before it changes this. To do it
yourself:

```bash
defaults write com.adobe.CSXS.12 PlayerDebugMode 1
```

Then restart Audition, open **Window > Extensions > Audition MCP**, and keep the panel open. To undo both steps:

```bash
node dist/index.js remove-panel
defaults delete com.adobe.CSXS.12 PlayerDebugMode
```

## Check it

Open Audition, restart your MCP client and ask: *"Check the Audition status."* If it fails, run `scripts\diagnostics.ps1`
(macOS: `bash scripts/diagnostics.sh`) and see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Uninstall

Quit your AI clients first. The installer also removes what it installed.

Windows (PowerShell):

```powershell
& ([scriptblock]::Create((irm https://axcel-blade.github.io/Audition-MCP/install.ps1))) -Uninstall
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Audition-MCP/install.sh | bash -s -- --uninstall
```

This removes the install folder, its `audition` entries in your MCP clients, and its panel in Audition. Client entries that start another copy of the server
stay, and so do your documents, files in the install folder's `output`, Node.js and pnpm. For a custom folder, add
`-InstallDir` (macOS: `--dir`).

If you installed from source, remove the `audition` entry from your clients and what the server put in Audition, then delete the project folder.
