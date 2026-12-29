import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ToolError } from "../utils/errors.js";

const run = promisify(execFile);

export interface RunningAudition {
  pid: number;
  path: string;
}

let cached: RunningAudition | undefined;

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Parses "pid|path" lines and takes the first complete one. */
export function parseProcesses(output: string): RunningAudition | undefined {
  for (const line of output.split(/\r?\n/)) {
    const match = /^(\d+)\|(.+\.exe)$/i.exec(line.trim());
    if (match) return { pid: Number(match[1]), path: match[2]! };
  }
  return undefined;
}

/**
 * Finds the Audition the user has open. The server never starts Audition: with none open, the
 * command below would launch it.
 */
export async function findAudition(): Promise<RunningAudition> {
  if (process.platform !== "win32") {
    throw new ToolError("BRIDGE_UNAVAILABLE", "Audition's command line is used only on Windows. Remove AUDITION_CONNECTION=command.");
  }
  if (cached && alive(cached.pid)) return cached;
  // Oldest first: a short-lived second process may be passing on a script.
  const script = `Get-Process -Name 'Adobe Audition*' -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | Sort-Object StartTime | ForEach-Object { "$($_.Id)|$($_.Path)" }`;
  const { stdout } = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${script}`], {
    windowsHide: true,
    timeout: 20_000,
  });
  cached = parseProcesses(stdout);
  if (!cached) throw new ToolError("APP_NOT_RUNNING", "Audition is not open. Ask the user to start it, then try again.");
  return cached;
}
