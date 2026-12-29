import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { PROJECT_ROOT } from "../config/index.js";
import { BRIDGE_FOLDER, userData } from "./panel-adapter.js";

const EXTENSION = "com.axcelblade.auditionmcp";
/** Files of the panel, and where they are in audition-scripts/. */
const FILES: Record<string, string> = {
  "CSXS/manifest.xml": "panel/CSXS/manifest.xml",
  "index.html": "panel/index.html",
  "panel.js": "panel/panel.js",
  "bridge.jsx": "bridge.jsx",
};
/** The version of Adobe's extension system in current Audition versions. */
const CSXS = "CSXS.12";

/** Copies the panel, with the script it runs, to the user's extensions folder of Adobe applications. */
export function installPanel(base = userData()): string {
  const target = join(base, "Adobe", "CEP", "extensions", EXTENSION);
  rmSync(target, { recursive: true, force: true });
  // Not cpSync: on Windows, Node.js 22 copies to the wrong folder when the path has letters such as "ü".
  for (const [to, from] of Object.entries(FILES)) {
    mkdirSync(dirname(join(target, to)), { recursive: true });
    copyFileSync(join(PROJECT_ROOT, "audition-scripts", from), join(target, to));
  }
  return target;
}

export function removePanel(base = userData()): boolean {
  const target = join(base, "Adobe", "CEP", "extensions", EXTENSION);
  const existed = existsSync(target);
  rmSync(target, { recursive: true, force: true });
  return existed;
}

/** The commands that let Adobe applications load panels without an Adobe-trusted signature, which this panel lacks. */
export function unsignedPanelsCommand(platform = process.platform): [string, string[]] {
  return platform === "darwin"
    ? ["/usr/bin/defaults", ["write", `com.adobe.${CSXS}`, "PlayerDebugMode", "1"]]
    : ["reg.exe", ["add", `HKCU\\Software\\Adobe\\${CSXS}`, "/v", "PlayerDebugMode", "/t", "REG_SZ", "/d", "1", "/f"]];
}

/** "install-panel [--allow-unsigned]" and "remove-panel" on the command line. Returns the text to show. */
export function panelCommand(args: string[]): string | undefined {
  if (args[0] === "remove-panel") return removePanel() ? "The panel was removed. Restart Audition." : "The panel was not installed.";
  if (args[0] !== "install-panel") return undefined;
  if (process.platform !== "darwin" && process.platform !== "win32") throw new Error("Audition runs only on macOS and Windows.");
  const lines = [`Panel installed: ${installPanel()}`];
  mkdirSync(BRIDGE_FOLDER, { recursive: true, mode: 0o700 }); // so that the panel is ready before the server first runs
  const [file, params] = unsignedPanelsCommand();
  if (args.includes("--allow-unsigned")) {
    execFileSync(file, params, { stdio: "ignore" });
    lines.push("Adobe applications may now load unsigned panels.");
  } else {
    lines.push(
      "Audition loads this panel only if Adobe applications may load unsigned panels. That applies to every panel you install, so use only ones you trust.",
      `To allow it, add --allow-unsigned, or run: ${[file, ...params].join(" ")}`,
    );
  }
  lines.push("Restart Audition, then open Window > Extensions > Audition MCP and keep it open.");
  return lines.join("\n");
}
