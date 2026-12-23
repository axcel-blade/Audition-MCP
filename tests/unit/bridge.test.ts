import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AuditionBridge } from "../../src/audition/bridge.js";
import type { AuditionAdapter } from "../../src/audition/types.js";
import { ToolError } from "../../src/utils/errors.js";

const adapter = (run: (op: string) => unknown): AuditionAdapter => ({ source: "mock", run: (async (op: string) => run(op)) as AuditionAdapter["run"] });

describe("AuditionBridge", () => {
  it("runs one tool at a time, in order, and continues after a failure", async () => {
    let active = 0;
    const order: string[] = [];
    const bridge = new AuditionBridge(adapter(() => ({})), 1000);
    const work = (name: string) => async () => {
      expect(++active).toBe(1);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      order.push(name);
      if (name === "a") throw new Error("boom");
    };
    const results = await Promise.allSettled([bridge.exclusive(work("a")), bridge.exclusive(work("b"))]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
    expect(order).toEqual(["a", "b"]);
  });

  it("repeats an operation Audition was not ready for, but no other failure", async () => {
    let calls = 0;
    const ready = new AuditionBridge(adapter(() => {
      if (++calls < 3) throw new ToolError("RETRY", "busy");
      return { version: "1" };
    }), 2000);
    await expect(ready.run("status", {})).resolves.toEqual({ version: "1" });
    expect(calls).toBe(3);

    calls = 0;
    const broken = new AuditionBridge(adapter(() => {
      calls++;
      throw new ToolError("AUDITION_ERROR", "no");
    }), 2000);
    await expect(broken.run("status", {})).rejects.toMatchObject({ code: "AUDITION_ERROR" });
    expect(calls).toBe(1);
  });

  it("gives up on a document that stays busy", async () => {
    const bridge = new AuditionBridge(adapter(() => {
      throw new ToolError("RETRY", '"x" is busy.');
    }), 150);
    await expect(bridge.run("status", {})).rejects.toMatchObject({ code: "BRIDGE_TIMEOUT" });
  });

  it("waits until an effect is done and a file is written", async () => {
    const dir = mkdtempSync(join(tmpdir(), "bridge-"));
    const path = join(dir, "a.wav");
    let polls = 0;
    const bridge = new AuditionBridge(adapter(() => ({ busy: ++polls < 3 })), 2000);
    setTimeout(() => writeFileSync(path, ""), 300);
    try {
      await expect(bridge.written(path, "x")).resolves.toEqual({ busy: false });
      expect(polls).toBe(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
