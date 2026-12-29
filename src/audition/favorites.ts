import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { ToolError } from "../utils/errors.js";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) =>
    dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name!] ?? all));

/** The names in Audition's Favorites.xml, where each favorite has a "Name" entry followed by its settings. */
export function parseFavorites(xml: string): string[] {
  const names = [...xml.matchAll(/<key>Name<\/key>\s*<ustring>([^<]+)<\/ustring>\s*<\/prop\.pair>\s*<prop\.pair>\s*<key>Settings<\/key>/g)];
  return [...new Set(names.map((m) => unescapeXml(m[1]!)))];
}

/** Where Audition keeps the settings of each version. */
export function settingsFolder(platform = process.platform, env = process.env, home = homedir()): string {
  return platform === "darwin" ? join(home, "Library", "Preferences") : (env.APPDATA ?? "");
}

/** Audition cannot list its favorites to scripts, so they are read from its settings folder. */
export async function readFavorites(version: string, settings = settingsFolder()): Promise<string[]> {
  const file = join(settings, "Adobe", "Audition", version.split(".").slice(0, 2).join("."), "Favorites.xml");
  try {
    return parseFavorites(await readFile(file, "utf8"));
  } catch {
    throw new ToolError("FILE_NOT_FOUND", `Audition's list of favorites was not found: ${file}`);
  }
}
