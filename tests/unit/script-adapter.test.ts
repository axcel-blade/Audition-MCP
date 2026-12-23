import { readFileSync, writeFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { ScriptAdapter } from "../../src/audition/script-adapter.js";
import { parseProcesses } from "../../src/audition/process.js";

interface Request {
  op: string;
  args: unknown;
  expiresAt: number;
  response: string;
  started: string;
}

/** Reads the request the way Audition does: by running the script. */
function readRequest(script: string): { request: Request; bridge: string } {
  let bridge = "";
  const context = createContext({ $: { evalFile: (file: { path: string }) => (bridge = file.path) }, File: function (this: { path: string }, path: string) { this.path = path; } });
  runInContext(readFileSync(script, "utf8"), context);
  return { request: (context as unknown as { AUDITION_MCP_REQUEST: Request }).AUDITION_MCP_REQUEST, bridge };
}

describe("ScriptAdapter", () => {
  it("passes arguments unchanged, whatever they contain", async () => {
    const name = 'x"); app.quit(); ("\\ \u2028 ünï 音';
    let seen: Request | undefined;
    let source = "";
    const adapter = new ScriptAdapter(async (script) => {
      source = readFileSync(script, "utf8");
      const { request, bridge } = readRequest(script);
      expect(bridge).toMatch(/audition-scripts\/bridge\.jsx$/);
      seen = request;
      writeFileSync(request.response, JSON.stringify({ ok: true, result: { id: "1" } }));
      return () => undefined;
    });
    await expect(adapter.run("open", { path: name }, 1000)).resolves.toEqual({ id: "1" });
    expect(JSON.parse(JSON.stringify(seen))).toMatchObject({ op: "open", args: { path: name } });
    expect(source).toMatch(/^[\x20-\x7e\n]*$/);
  });

  it("returns Audition's errors with their code", async () => {
    const adapter = new ScriptAdapter(async (script) => {
      writeFileSync(readRequest(script).request.response, JSON.stringify({ ok: false, error: { code: "NOT_FOUND", message: "gone" } }));
      return () => undefined;
    });
    await expect(adapter.run("status", {}, 1000)).rejects.toMatchObject({ code: "NOT_FOUND", message: "gone" });
  });

  it("withdraws a script that never started", async () => {
    let path = "";
    let stopped = false;
    const adapter = new ScriptAdapter(async (script) => {
      path = script;
      return () => (stopped = true);
    });
    await expect(adapter.run("status", {}, 60)).rejects.toMatchObject({ code: "BRIDGE_TIMEOUT" });
    expect(stopped).toBe(true);
    expect(readFileSync(path, "utf8")).not.toContain("evalFile");
  });

  it("says so when the outcome is unknown", async () => {
    const adapter = new ScriptAdapter(async (script) => {
      writeFileSync(readRequest(script).request.started, "1");
      return () => undefined;
    });
    await expect(adapter.run("status", {}, 60)).rejects.toMatchObject({ code: "OUTCOME_UNKNOWN" });
  });
});

it("finds the first complete process line", () => {
  expect(parseProcesses("\r\n")).toBeUndefined();
  expect(parseProcesses("12|\r\n34|C:\\Program Files\\Adobe\\Adobe Audition 2027\\Adobe Audition.exe\r\n")).toEqual({
    pid: 34,
    path: "C:\\Program Files\\Adobe\\Adobe Audition 2027\\Adobe Audition.exe",
  });
});
