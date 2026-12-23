import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { ToolError } from "./errors.js";

/** Real location of a path that may not exist yet: resolves links in the part that does exist. */
function realPath(path: string): string {
  if (existsSync(path)) return realpathSync.native(path);
  const parent = dirname(path);
  return parent === path ? path : join(realPath(parent), basename(path));
}

/**
 * File-system sandbox. Every path supplied by an MCP client must sit inside one of the allowed
 * folders. Blocks traversal (..), other drives, network shares and links that lead outside.
 */
export class PathPolicy {
  readonly allowedRoots: readonly string[];

  constructor(roots: string[]) {
    if (roots.length === 0) throw new Error("PathPolicy requires at least one allowed folder");
    this.allowedRoots = roots.map((r) => resolve(r));
  }

  /** Resolve a client path. Relative paths start at the first allowed folder. */
  resolve(input: string, opts: { extensions?: string[]; mustExist?: boolean } = {}): string {
    if (!input || input.includes("\0")) throw new ToolError("PATH_NOT_ALLOWED", "Invalid path");
    if (/^[\\/]{2}/.test(input)) throw new ToolError("PATH_NOT_ALLOWED", "Network paths are not allowed");
    const full = resolve(this.allowedRoots[0]!, input);
    const real = realPath(full);
    const inside = this.allowedRoots.some((root) => {
      const rel = relative(realPath(root), real);
      return rel === "" || (!/^\.\.(?:[\\/]|$)/.test(rel) && !isAbsolute(rel));
    });
    if (!inside) {
      throw new ToolError("PATH_NOT_ALLOWED", `Path is outside the allowed folders: ${full}`, { allowedRoots: this.allowedRoots });
    }
    const ext = extname(full).toLowerCase();
    if (opts.extensions && !opts.extensions.includes(ext)) {
      throw new ToolError("VALIDATION_ERROR", `File extension ${ext || "(none)"} not allowed; expected ${opts.extensions.join(", ")}`);
    }
    if (opts.mustExist && !existsSync(full)) throw new ToolError("FILE_NOT_FOUND", `File not found: ${full}`);
    return full;
  }

  /** Resolve an output path, refuse to overwrite unless asked, and create its folder. */
  resolveOutput(input: string, opts: { extensions?: string[]; overwrite?: boolean } = {}): string {
    const full = this.resolve(input, opts);
    if (existsSync(full) && !opts.overwrite) {
      throw new ToolError("FILE_EXISTS", `File already exists: ${full}. Pass overwrite: true to replace it.`);
    }
    mkdirSync(dirname(full), { recursive: true });
    return full;
  }
}
