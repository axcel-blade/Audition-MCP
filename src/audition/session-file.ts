/** Writes Audition session files (.sesx, version 1.9), which are XML. */

export interface EqBand {
  frequency: number;
  gain: number;
  q?: number;
}

export interface SessionEq {
  highPass?: number;
  lowPass?: number;
  lowShelf?: { frequency: number; gain: number };
  highShelf?: { frequency: number; gain: number };
  bands?: EqBand[];
}

export interface SessionClip {
  path: string;
  name?: string;
  start: number;
  in: number;
  out: number;
  gain: number;
  fadeIn: number;
  fadeOut: number;
}

export interface SessionTrack {
  name: string;
  volume: number;
  pan: number;
  mute: boolean;
  solo: boolean;
  eq?: SessionEq;
  clips: SessionClip[];
}

export interface Session {
  name: string;
  sampleRate: number;
  mixVolume: number;
  tracks: SessionTrack[];
}

const MIX_ID = 10000;
export const EQ_BANDS = 5;

const escapeXml = (text: string) =>
  text
    // Control characters are not allowed in XML at all.
    .replace(/[^\t\n\r\u0020-\ufffd]/g, "")
    .replace(/[&<>"\t\n\r]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? `&#${c.charCodeAt(0)};`);
const amplitude = (db: number) => 10 ** (db / 20);
const num = (value: number) => String(Number(value.toFixed(12)));
const param = (index: number, name: string, value: number) => `<parameter index="${index}" name="${name}" parameterValue="${num(value)}"/>`;

const component = (id: string, type: string, name: string, params: string, powered = true) =>
  `<component componentID="Audition.${type}" id="${id}" name="${name}" powered="${powered}">${params}</component>`;

/** Volume, mute and pan, which tracks and clips store the same way. Pan is written as -100 to 100. */
function mixer(prefix: string, gain: number, pan: number, mute: boolean): string {
  return (
    component(prefix === "clip" ? "clipGain" : `${prefix}Fader`, "Fader", "volume", param(0, "volume", amplitude(gain)) + param(1, "static gain", 1)) +
    component(`${prefix}Mute`, "Mute", "Mute", param(1, "mute", mute ? 1 : 0)) +
    component(`${prefix}Pan`, "StereoPanner", "StereoPanner", param(0, "Pan", pan))
  );
}

// Audition stores these settings as 0 to 1. The ranges were measured with test tones; Q is the number Audition shows.
const eqFrequency = (hz: number) => (hz - 20) / 23980;
const eqGain = (db: number) => db / 96 + 0.5;
const eqQ = (q: number) => q / 10000;

function equalizer(eq: SessionEq): string {
  const params: string[] = [];
  const add = (index: number, name: string, value: number) => params.push(param(index, name, value));
  add(0, "Low Shelf Frequency", eqFrequency(eq.lowShelf?.frequency ?? 40));
  add(1, "Low Shelf Gain", eqGain(eq.lowShelf?.gain ?? 0));
  add(2, "High Shelf Frequency", eqFrequency(eq.highShelf?.frequency ?? 18000));
  add(3, "High Shelf Gain", eqGain(eq.highShelf?.gain ?? 0));
  const defaults = [50, 200, 800, 3200, 12800];
  for (let i = 0; i < EQ_BANDS; i++) {
    const band = eq.bands?.[i];
    const at = 4 + i * 4;
    const name = `EQ Band ${i + 1}`;
    add(at, `${name} Center Frequency`, eqFrequency(band?.frequency ?? defaults[i]!));
    add(at + 1, `${name} Q`, eqQ(band?.q ?? 2));
    add(at + 2, `${name} Gain`, eqGain(band?.gain ?? 0));
    add(at + 3, `${name} Enable`, band ? 1 : 0);
  }
  add(24, "Gain", 2 / 3); // 0 dB
  add(25, "ConstantQ", 1);
  add(29, "Low Shelf Enable", eq.lowShelf ? 1 : 0);
  add(30, "High Shelf Enable", eq.highShelf ? 1 : 0);
  add(37, "High-Pass Filter Enable", eq.highPass ? 1 : 0);
  add(38, "High-Pass Cutoff Frequency", eqFrequency(eq.highPass ?? 20));
  add(39, "High-Pass Slope", 0.4);
  add(40, "Low-Pass Filter Enable", eq.lowPass ? 1 : 0);
  add(41, "Low-Pass Cutoff Frequency", eqFrequency(eq.lowPass ?? 20000));
  add(42, "Low-Pass Slope", 0.4);
  add(43, "Bypass", 0);
  return component("trackEQ", "EQ", "EQ", params.join(""));
}

/*
 * mixingOptionState: with logarithmic panning a centered track keeps its level. Audition's default
 * for new sessions lowers it by 3 dB, so a volume of 0 dB would not mean "unchanged".
 */
const heading = (name: string) => `<trackParameters trackHeight="134" trackHue="-1" trackMinimized="false"><name>${escapeXml(name)}</name></trackParameters>`;

export function buildSession(session: Session): string {
  const samples = (seconds: number) => Math.round(seconds * session.sampleRate);
  const files = new Map<string, number>();
  let clipId = 0;
  let end = 0;

  const clip = (c: SessionClip, order: number): string => {
    if (!files.has(c.path)) files.set(c.path, files.size);
    const [start, from, to] = [samples(c.start), samples(c.in), samples(c.out)];
    const length = to - from;
    end = Math.max(end, start + length);
    const fade = (tag: string, a: number, b: number) => `<${tag} crossFadeLinkType="linkedAsymmetric" endPoint="${b}" shape="0" startPoint="${a}" type="log"/>`;
    return (
      `<audioClip clipAutoCrossfade="true" crossFadeHeadClipID="-1" crossFadeTailClipID="-1" endPoint="${start + length}" fileID="${files.get(c.path)}" hue="-1" id="${clipId++}" ` +
      `lockedInTime="false" looped="false" name="${escapeXml(c.name ?? c.path.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, ""))}" offline="false" select="false" ` +
      `sourceInPoint="${from}" sourceOutPoint="${to}" startPoint="${start}" zOrder="${order}">` +
      mixer("clip", c.gain, 0, false) +
      fade("fadeIn", 0, samples(c.fadeIn)) +
      fade("fadeOut", length - samples(c.fadeOut), length) +
      `</audioClip>`
    );
  };

  const track = (t: SessionTrack, i: number): string =>
    `<audioTrack automationLaneOpenState="false" id="${MIX_ID + 1 + i}" index="${i + 1}" select="false" visible="true">${heading(t.name)}` +
    `<trackAudioParameters audioChannelType="stereo" automationMode="1" monitoring="false" recordArmed="false" solo="${t.solo}" soloSafe="false">` +
    `<trackOutput outputID="${MIX_ID}" type="trackID"/><trackInput inputID="-1"/>${mixer("track", t.volume, t.pan, t.mute)}${t.eq ? equalizer(t.eq) : ""}</trackAudioParameters>` +
    `${t.clips.map(clip).join("\n")}</audioTrack>`;

  const tracks = session.tracks.map(track).join("\n");
  const media = [...files].map(([path, id]) => `<file absolutePath="${escapeXml(path)}" id="${id}" mediaHandler="AmioWav"/>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<!DOCTYPE sesx>
<sesx version="1.9">
<session appBuild="27.0" appVersion="27.0" audioChannelType="stereo" bitDepth="32" duration="${Math.max(end, samples(30))}" sampleRate="${session.sampleRate}">
<name>${escapeXml(session.name)}</name>
<tracks>
${tracks}
<masterTrack automationLaneOpenState="false" id="${MIX_ID}" index="${session.tracks.length + 1}" select="false" visible="true">${heading("Mix")}<trackAudioParameters audioChannelType="stereo" automationMode="1" monitoring="false" recordArmed="false" solo="false" soloSafe="true">${mixer("track", session.mixVolume, 0, false)}</trackAudioParameters></masterTrack>
</tracks>
<sessionState ctiPosition="0" smpteStart="0"><mixingOptionState defaultPanModeLogarithmic="true" panPower="-3" playOverlappingClips="false"/></sessionState>
</session>
<files>
${media}
</files>
</sesx>
`;
}
