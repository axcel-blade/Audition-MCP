import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { parseFavorites, readFavorites } from "../../src/audition/favorites.js";
import { analyzeWav } from "../../src/utils/loudness.js";
import { tone, writeWav } from "../helpers/wav.js";

const dir = mkdtempSync(join(tmpdir(), "analysis-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const options = { threshold: -50, minDuration: 0.5 };

describe("analyzeWav", () => {
  // EBU Tech 3341, test signal 1: a stereo 1 kHz sine at -23 dBFS measures -23 LUFS.
  it.each([48_000, 44_100])("measures the EBU reference tone at %i Hz", async (rate) => {
    const path = join(dir, `${rate}.wav`);
    writeWav(path, 5, tone(1000, 10 ** (-23 / 20)), rate);
    const result = await analyzeWav(path, options);
    expect(result.loudness).toBeCloseTo(-23, 1);
    expect(result.peak).toBeCloseTo(-23, 1);
    expect(result.rms).toBeCloseTo(-26, 1);
    expect(result).toMatchObject({ duration: 5, sampleRate: rate, channels: 2, clippedSamples: 0, silences: [] });
  });

  it("ignores quiet passages when it measures loudness", async () => {
    const path = join(dir, "gate.wav");
    writeWav(path, 8, (t) => tone(1000, 10 ** ((t < 4 ? -23 : -45) / 20))(t));
    expect((await analyzeWav(path, options)).loudness).toBeCloseTo(-23, 0);
  });

  it("finds silences and clipping", async () => {
    const path = join(dir, "gaps.wav");
    writeWav(path, 3, (t) => (t >= 1 && t < 1.8 ? 0 : t >= 2.4 ? 0 : 1));
    const result = await analyzeWav(path, options);
    expect(result.silences).toHaveLength(2);
    expect(result.silences[0]!.start).toBeCloseTo(1, 3);
    expect(result.silences[0]!.end).toBeCloseTo(1.8, 3);
    expect(result.silences[1]!.end).toBeCloseTo(3, 3);
    expect(result.clippedSamples).toBeGreaterThan(0);
  });

  it("handles digital silence and rejects other files", async () => {
    const path = join(dir, "zero.wav");
    writeWav(path, 1, () => 0);
    expect(await analyzeWav(path, options)).toMatchObject({ peak: null, rms: null, loudness: null, silences: [{ start: 0, end: 1 }] });
    writeFileSync(path, "this is not a wave file");
    await expect(analyzeWav(path, options)).rejects.toThrow("Not a WAV file");
  });
});

describe("favorites", () => {
  const entry = (name: string) =>
    `<prop.pair><key>${name}</key><prop.list><prop.pair>\n<key>Name</key>\n<ustring>${name}</ustring>\n</prop.pair>\n<prop.pair>\n<key>Settings</key><prop.list></prop.list></prop.pair></prop.list></prop.pair>`;

  it("reads the names only", () => {
    expect(parseFavorites(entry("Fade In") + entry("Rock &amp; Roll &#252;") + "<key>Name</key><ustring>Other</ustring></prop.pair>")).toEqual(["Fade In", "Rock & Roll ü"]);
  });

  it("explains a missing list", async () => {
    await expect(readFavorites("27.0.1", dir)).rejects.toMatchObject({ code: "FILE_NOT_FOUND" });
  });
});
