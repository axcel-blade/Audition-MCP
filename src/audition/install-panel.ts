import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT } from "../config/index.js";
import { userData } from "./panel-adapter.js";

const EXTENSION = "com.axcelblade.auditionmcp";
/** The version of Adobe's extension system in current Audition versions. */
const CSXS = "CSXS.12";

/** Copies the panel, with the script it runs, to the user's extensions folder of Adobe applications. */
export function installPanel(base = userData()): string {
  const target = join(base, "Adobe", "CEP", "extensions", EXTENSION);
  rmSync(target, { recursive: true, force: true });
  cpSync(join(PROJECT_ROOT, "audition-scripts", "panel"), target, { recursive: true });
  copyFileSync(join(PROJECT_ROOT, "audition-scripts", "bridge.jsx"), join(target, "bridge.jsx"));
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
