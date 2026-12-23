import { describe, expect, it } from "vitest";
import { buildSession, type SessionClip, type SessionTrack } from "../../src/audition/session-file.js";

const clip: SessionClip = { path: "C:\\a & b\\voice.wav", start: 1, in: 0.5, out: 2.5, gain: -6, fadeIn: 0.25, fadeOut: 0.5 };
const track: SessionTrack = { name: "Voice", volume: 0, pan: -100, mute: false, solo: false, clips: [clip] };
const build = (tracks: SessionTrack[]) => buildSession({ name: "s.sesx", sampleRate: 48_000, mixVolume: 0, tracks });

describe("buildSession", () => {
  it("places, trims and fades clips in samples", () => {
    const xml = build([track]);
    expect(xml).toContain('startPoint="48000"');
    expect(xml).toContain('endPoint="144000"');
    expect(xml).toContain('sourceInPoint="24000" sourceOutPoint="120000"');
    expect(xml).toMatch(/<fadeIn [^>]*endPoint="12000"[^>]*startPoint="0"/);
    expect(xml).toMatch(/<fadeOut [^>]*endPoint="96000"[^>]*startPoint="72000"/);
    expect(xml).toMatch(/id="clipGain"[^>]*><parameter index="0" name="volume" parameterValue="0\.501187/);
    expect(xml).toContain('name="Pan" parameterValue="-100"');
  });

  it("escapes names and paths", () => {
    const xml = build([{ ...track, name: '<b> & "c"\u0000' }]);
    expect(xml).toContain("<name>&lt;b&gt; &amp; &quot;c&quot;</name>");
    expect(xml).toContain('absolutePath="C:\\a &amp; b\\voice.wav"');
  });

  it("lists each audio file once", () => {
    const xml = build([track, { ...track, clips: [clip, { ...clip, path: "C:\\other.wav" }] }]);
    expect(xml.match(/<file /g)).toHaveLength(2);
    expect(xml.match(/fileID="0"/g)).toHaveLength(2);
    expect(xml.match(/fileID="1"/g)).toHaveLength(1);
  });

  it("writes the equalizer in Audition's 0 to 1 scale", () => {
    const xml = build([{ ...track, eq: { highPass: 100, lowShelf: { frequency: 200, gain: 6 }, bands: [{ frequency: 1000, gain: -12, q: 2 }] } }]);
    expect(xml).toContain('name="High-Pass Filter Enable" parameterValue="1"');
    expect(xml).toContain('name="High-Pass Cutoff Frequency" parameterValue="0.003336113428"');
    expect(xml).toContain('name="Low Shelf Gain" parameterValue="0.5625"');
    expect(xml).toContain('name="EQ Band 1 Gain" parameterValue="0.375"');
    expect(xml).toContain('name="EQ Band 1 Q" parameterValue="0.0002"');
    expect(xml).toContain('name="EQ Band 2 Enable" parameterValue="0"');
    expect(build([track])).not.toContain("trackEQ");
  });

  it("keeps the level of centered tracks", () => {
    expect(build([track])).toContain('defaultPanModeLogarithmic="true"');
  });
});
