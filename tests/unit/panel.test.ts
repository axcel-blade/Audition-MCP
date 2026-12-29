import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { settingsFolder } from "../../src/audition/favorites.js";
import { installPanel, removePanel, unsignedPanelsCommand } from "../../src/audition/install-panel.js";
import { PanelAdapter, userData } from "../../src/audition/panel-adapter.js";
import { loadConfig } from "../../src/config/index.js";

const PANEL = readFileSync("audition-scripts/panel/panel.js", "utf8");
const BRIDGE = readFileSync("audition-scripts/bridge.jsx", "utf8");

let dir: string;
let root: string;
let timers: NodeJS.Timeout[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "panel test ü-"));
  root = join(dir, ".audition-mcp", "bridge");
  timers = [];
});
afterEach(() => {
  timers.forEach(clearInterval);
  rmSync(dir, { recursive: true, force: true });
});

/** CEP's file functions report errors as numbers. */
const attempt = (work: () => unknown) => {
  try {
    return { err: 0, data: work() };
  } catch {
    return { err: 1, data: "" };
  }
};

/** Runs the real panel.js and bridge.jsx, with stand-ins for CEP and Audition. */
function openPanel(options: { scriptFails?: boolean; hangs?: boolean } = {}): void {
  class File {
    encoding = "";
    name: string;
    constructor(public path: string) {
      this.name = path.replace(/^.*\//, "");
    }
    open() { return true; }
    write(text: string) { writeFileSync(this.path, text); }
    close() {}
    rename(name: string) { renameSync(this.path, this.path.replace(/[^/]*$/, name)); }
  }
  const evalScript = (source: string, done: (result: string) => void) => {
    if (options.hangs) return;
    if (options.scriptFails) return void setTimeout(() => done("EvalScript error."), 1);
    const audition: Record<string, unknown> = { File, app: { version: "27.0.1", buildNumber: "2", documents: [], activeDocument: null } };
    const context = createContext(audition);
    audition.$ = { evalFile: (file: File) => (expect(file.name).toBe("bridge.jsx"), runInContext(BRIDGE, context)) };
    runInContext(source, context);
    setTimeout(() => done("undefined"), 1);
  };
  const url = (path: string) => encodeURI(`file://${/^[A-Za-z]:/.test(path) ? "/" : ""}${path.replaceAll("\\", "/")}`);
  const window = {
    cep: {
      fs: {
        readdir: (p: string) => attempt(() => readdirSync(p)),
        readFile: (p: string) => attempt(() => readFileSync(p, "utf8")),
        writeFile: (p: string, text: string) => attempt(() => writeFileSync(p, text)),
        deleteFile: (p: string) => attempt(() => unlinkSync(p)),
        rename: (a: string, b: string) => attempt(() => renameSync(a, b)),
        stat: (p: string) => attempt(() => statSync(p)),
      },
    },
    __adobe_cep__: { getSystemPath: (name: string) => url(name === "userData" ? join(dir, "AppData", "Roaming") : join(dir, "extension")), evalScript },
  };
  runInContext(PANEL, createContext({
    window,
    document: { getElementById: () => ({}) },
    setInterval: (work: () => void, ms: number) => timers.push(setInterval(work, Math.min(ms, 20))),
  }));
}

describe("panel", () => {
  it("runs operations in Audition and cleans up", async () => {
    openPanel();
    const adapter = new PanelAdapter(root);
    await expect(adapter.run("status", {}, 3000)).resolves.toMatchObject({ version: "27.0.1", documents: 0 });
    await expect(adapter.run("describe", { id: '"); app.quit(); (" \u2028 音' }, 3000)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(readdirSync(join(root, "requests"))).toEqual([]);
    expect(readdirSync(join(root, "responses"))).toEqual([]);
  });

  it("runs only operations from the list, and ignores other files", async () => {
    openPanel();
    const adapter = new PanelAdapter(root);
    await expect(adapter.run("toString" as "status", {}, 3000)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    writeFileSync(join(root, "requests", "evil.json"), JSON.stringify({ op: "status", args: {}, expiresAt: Date.now() + 9999 }));
    await adapter.run("status", {}, 3000);
    expect(existsSync(join(root, "requests", "evil.json"))).toBe(true);
  });

  it("reports a script that Audition cannot run", async () => {
    openPanel({ scriptFails: true });
    await expect(new PanelAdapter(root).run("status", {}, 3000)).rejects.toMatchObject({ code: "AUDITION_ERROR" });
  });

  it("says that nothing changed when Audition never started the script", async () => {
    openPanel({ hangs: true });
    await expect(new PanelAdapter(root).run("status", {}, 400)).rejects.toMatchObject({ code: "BRIDGE_TIMEOUT" });
  });

  it("withdraws a request that the panel did not take", async () => {
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, "status.json"), JSON.stringify({ protocol: 1, time: Date.now() }));
    await expect(new PanelAdapter(root).run("status", {}, 100)).rejects.toMatchObject({ code: "BRIDGE_TIMEOUT" });
    expect(readdirSync(join(root, "requests"))).toEqual([]);
  });

  it("asks for the panel when it is closed or of another version", async () => {
    await expect(new PanelAdapter(root).run("status", {}, 100)).rejects.toMatchObject({ code: "APP_NOT_RUNNING" });
    writeFileSync(join(root, "status.json"), JSON.stringify({ protocol: 2, time: Date.now() }));
    await expect(new PanelAdapter(root).run("status", {}, 100)).rejects.toMatchObject({ code: "BRIDGE_UNAVAILABLE" });
  });

  it("installs the panel with its script, and removes it", () => {
    const target = installPanel(dir);
    expect(target).toBe(join(dir, "Adobe", "CEP", "extensions", "com.axcelblade.auditionmcp"));
    for (const file of ["CSXS/manifest.xml", "index.html", "panel.js", "bridge.jsx"]) expect(existsSync(join(target, file)), file).toBe(true);
    expect(removePanel(dir)).toBe(true);
    expect(removePanel(dir)).toBe(false);
  });
});

describe("platforms", () => {
  it("uses the command on Windows and the panel on macOS", () => {
    expect(loadConfig({}, "win32").connection).toBe("command");
    expect(loadConfig({}, "darwin").connection).toBe("panel");
    expect(loadConfig({ AUDITION_CONNECTION: "panel" }, "win32").connection).toBe("panel");
  });

  it("knows Adobe's folders", () => {
    expect(userData("darwin", {}, "/Users/a")).toBe(join("/Users/a", "Library", "Application Support"));
    expect(userData("win32", { APPDATA: "C:\\R" }, "C:\\U")).toBe("C:\\R");
    expect(settingsFolder("darwin", {}, "/Users/a")).toBe(join("/Users/a", "Library", "Preferences"));
    expect(settingsFolder("win32", { APPDATA: "C:\\R" }, "C:\\U")).toBe("C:\\R");
    expect(unsignedPanelsCommand("darwin")[1]).toEqual(["write", "com.adobe.CSXS.12", "PlayerDebugMode", "1"]);
  });
});
