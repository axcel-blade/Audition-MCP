import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const SCRIPT = readFileSync("audition-scripts/bridge.jsx", "utf8");

/** Runs bridge.jsx with a video open: Audition lists its picture, its sound and the whole as three documents. */
function runWithVideo(op: string, args: object): any {
  const doc = (type: string, id: string) => ({ reflect: { name: type }, id, displayName: "clip", path: "C:\\clip.mp4", dirty: false });
  const picture = doc("Document", "picture");
  const sound = { ...doc("WaveDocument", "sound"), sampleRate: 48000, duration: 96000, isBusy: false };
  const video = { ...doc("CompoundDocument", "video"), subDocuments: [picture, sound] };
  const files: Record<string, string> = {};
  class File {
    encoding = "";
    constructor(public name: string) {}
    open() { return true; }
    write(text: string) { files[this.name] = text; }
    close() {}
    rename(name: string) { files[name] = files[this.name]!; }
  }
  const context = createContext({
    File,
    DocumentOpenParameter: class {},
    app: { version: "27.0.1", buildNumber: "2", documents: [picture, sound, video], activeDocument: sound, openDocument: () => video },
    AUDITION_MCP_REQUEST: { op, args, expiresAt: Date.now() + 1000, response: "response", started: "started" },
  });
  runInContext(SCRIPT, context);
  return JSON.parse(files.response!);
}

describe("bridge.jsx with a video", () => {
  it("opens and lists only its sound", () => {
    expect(runWithVideo("open", { path: "C:/clip.mp4" }).result).toMatchObject({ id: "sound", type: "waveform", duration: 2 });
    expect(runWithVideo("list", {}).result.map((d: { id: string }) => d.id)).toEqual(["sound"]);
    expect(runWithVideo("status", {}).result.documents).toBe(1);
  });

  it("does not save the sound over the video", () => {
    expect(runWithVideo("save", { id: "sound", path: null, format: null }).error.code).toBe("NO_PATH");
  });
});
