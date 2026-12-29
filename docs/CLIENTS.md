# Connecting MCP clients

Every client starts the same local server over stdio. Use full paths, and restart the client after changing its config.
Ready-made files are in [`examples/`](https://github.com/axcel-blade/Audition-MCP/tree/main/examples).

## Claude Desktop

Add this to `%APPDATA%\Claude\claude_desktop_config.json` on Windows and
`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS. On macOS write paths like `/Users/you/Audition-MCP/dist/index.js`.
`env` is optional ([CONFIGURATION.md](CONFIGURATION.md)):

```json
{
  "mcpServers": {
    "audition": {
      "command": "node",
      "args": ["C:/path/to/Audition-MCP/dist/index.js"],
      "env": {
        "ALLOWED_PATHS": "C:/Users/you/Documents/AuditionMCP"
      }
    }
  }
}
```

## Claude Code

```powershell
claude mcp add --scope user audition -- node C:/path/to/Audition-MCP/dist/index.js
```

## Cursor

Use the same JSON as Claude Desktop, in `~/.cursor/mcp.json`.

## VS Code

VS Code uses the key `servers` instead of `mcpServers`, with `"type": "stdio"` in the entry.

## Codex

In `~/.codex/config.toml`:

```toml
[mcp_servers.audition]
command = "node"
args = ["C:/path/to/Audition-MCP/dist/index.js"]
```

## Clients the installers configure

The one-line installers add the server to every client it finds: Claude Desktop, Claude Code, Cursor, Windsurf, VS Code and
VS Code Insiders, Cline, Roo Code, Gemini CLI and Codex. Other servers and settings are kept, and each changed file is first
backed up with the ending `.audition-mcp.bak`.
