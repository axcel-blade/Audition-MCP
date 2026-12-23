import { readFile } from "node:fs/promises";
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

/** Audition cannot list its favorites to scripts, so they are read from its settings folder. */
export async function readFavorites(version: string, appData = process.env.APPDATA ?? ""): Promise<string[]> {
  const file = join(appData, "Adobe", "Audition", version.split(".").slice(0, 2).join("."), "Favorites.xml");
  try {
    return parseFavorites(await readFile(file, "utf8"));
  } catch {
    throw new ToolError("FILE_NOT_FOUND", `Audition's list of favorites was not found: ${file}`);
  }
}
