#!/usr/bin/env bash
# Checks the runtime, Audition, the Audition MCP panel, the Claude Desktop config and the latest log.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SUP="$HOME/Library/Application Support"

echo "Node.js: $(node -v 2>/dev/null || echo 'not found')"
echo "pnpm: $(pnpm -v 2>/dev/null || echo 'not found (run: corepack enable)')"
if [[ -f "$ROOT/dist/index.js" ]]; then echo "Server: $(node "$ROOT/dist/index.js" --version)"; else echo "Server: not built (run: pnpm build)"; fi

APPS=(/Applications/Adobe\ Audition*/Adobe\ Audition*.app)
if [[ -d "${APPS[0]}" ]]; then printf 'Audition: %s\n' "${APPS[@]}"; else echo "Audition: not found in /Applications"; fi
if pgrep -f "MacOS/Adobe Audition" >/dev/null; then echo "Audition: running"; else echo "Audition: not running"; fi

if [[ -f "$SUP/Adobe/CEP/extensions/com.axcelblade.auditionmcp/bridge.jsx" ]]; then echo "Panel: installed"; else echo "Panel: not installed (run: node \"$ROOT/dist/index.js\" install-panel)"; fi
if [[ "$(defaults read com.adobe.CSXS.12 PlayerDebugMode 2>/dev/null)" == "1" ]]; then echo "Unsigned panels: allowed"; else echo "Unsigned panels: not allowed, so Audition does not load the panel (docs/INSTALLATION.md)"; fi

STATUS="$HOME/.audition-mcp/bridge/status.json"
if [[ ! -f "$STATUS" ]]; then
  echo "Connection: the panel has never run. Open Window > Extensions > Audition MCP in Audition."
elif node -e 'const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.exit(Date.now() - s.time < 10000 ? 0 : 1)' "$STATUS"; then
  echo "Connection: ok"
else
  echo "Connection: no recent sign of the panel. Open Window > Extensions > Audition MCP in Audition and close any dialog."
fi

if grep -q '"audition"' "$SUP/Claude/claude_desktop_config.json" 2>/dev/null; then echo "Claude Desktop: configured"; else echo "Claude Desktop: no \"audition\" server entry"; fi
LATEST="$(ls -t "$ROOT"/logs/*.log 2>/dev/null | head -n 1)"
if [[ -n "$LATEST" ]]; then echo "Log: $LATEST"; tail -n 5 "$LATEST"; else echo "Log: none yet"; fi
