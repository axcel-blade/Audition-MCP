import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let folder: string | undefined;

/** A private temporary folder, removed when the server ends. */
export function tempFolder(): string {
  if (!folder) {
    const dir = mkdtempSync(join(tmpdir(), "audition-mcp-"));
    process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
    folder = dir;
  }
  return folder;
}
