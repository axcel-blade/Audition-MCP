import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PathPolicy } from "../../src/utils/paths.js";

describe("PathPolicy", () => {
  let dir: string;
  let policy: PathPolicy;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "paths-"));
    for (const name of ["allowed", "allowed-not", "outside"]) mkdirSync(join(dir, name));
    symlinkSync(join(dir, "outside"), join(dir, "allowed", "link"), "junction");
    policy = new PathPolicy([join(dir, "allowed")]);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("allows files inside an allowed folder", () => {
    expect(policy.resolve("a.json")).toBe(join(dir, "allowed", "a.json"));
    expect(policy.resolve("..a.json")).toBe(join(dir, "allowed", "..a.json"));
    expect(policy.resolve(join(dir, "allowed", "new", "a.json"))).toBe(join(dir, "allowed", "new", "a.json"));
  });

  it.each(["../a.json", "x/../../a.json", "../allowed-not/a.json", "link/a.json", "link/new/a.json", "\\\\server\\share\\a.json", "//server/share/a.json", "a\0.json", ""])(
    "blocks %j",
    (input) => expect(() => policy.resolve(input)).toThrow(expect.objectContaining({ code: "PATH_NOT_ALLOWED" })),
  );

  it("blocks absolute paths elsewhere, other extensions and missing files", () => {
    expect(() => policy.resolve(join(dir, "outside", "a.json"))).toThrow(expect.objectContaining({ code: "PATH_NOT_ALLOWED" }));
    expect(() => policy.resolve("a.exe", { extensions: [".json"] })).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }));
    expect(() => policy.resolve("no.json", { mustExist: true })).toThrow(expect.objectContaining({ code: "FILE_NOT_FOUND" }));
  });
});
