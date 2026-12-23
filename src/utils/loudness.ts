import { forEachFrame } from "./wav.js";

export interface Analysis {
  duration: number;
  sampleRate: number;
  channels: number;
  /** Highest sample, in dBFS. Null for digital silence. */
  peak: number | null;
  rms: number | null;
  /** Integrated loudness in LUFS (ITU-R BS.1770-4). Null when too short or too quiet to measure. */
  loudness: number | null;
  /** Samples at full scale. */
  clippedSamples: number;
  silences: { start: number; end: number }[];
}

export interface SilenceOptions {
  threshold: number;
  minDuration: number;
}

type Filter = (x: number) => number;

function biquad(b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Filter {
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  };
}

/** The K-weighting of BS.1770, computed for any sample rate. */
function kWeighting(rate: number): Filter {
  const k1 = Math.tan((Math.PI * 1681.974450955533) / rate);
  const q1 = 0.7071752369554196;
  const vh = 10 ** (3.999843853973347 / 20);
  const vb = vh ** 0.4996667741545416;
  const shelf = biquad(vh + (vb * k1) / q1 + k1 * k1, 2 * (k1 * k1 - vh), vh - (vb * k1) / q1 + k1 * k1, 1 + k1 / q1 + k1 * k1, 2 * (k1 * k1 - 1), 1 - k1 / q1 + k1 * k1);
  const k2 = Math.tan((Math.PI * 38.13547087602444) / rate);
  const q2 = 0.5003270373238773;
  const a0 = 1 + k2 / q2 + k2 * k2;
  const highPass = biquad(a0, -2 * a0, a0, a0, 2 * (k2 * k2 - 1), 1 - k2 / q2 + k2 * k2);
  return (x) => highPass(shelf(x));
}

/** In 5.1 the LFE channel does not count, and the surround channels count more. */
const weights = (channels: number) => (channels === 6 ? [1, 1, 1, 0, 1.41, 1.41] : Array<number>(channels).fill(1));
const db = (value: number) => (value > 0 ? Math.round(20 * Math.log10(value) * 100) / 100 : null);
const lufs = (energy: number) => -0.691 + 10 * Math.log10(energy);
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Loudness of 100 ms steps, measured in overlapping 400 ms blocks with the two gates of BS.1770. */
function integrated(steps: number[]): number | null {
  const blocks: number[] = [];
  for (let i = 3; i < steps.length; i++) blocks.push((steps[i]! + steps[i - 1]! + steps[i - 2]! + steps[i - 3]!) / 4);
  const audible = blocks.filter((e) => lufs(e) > -70);
  if (!audible.length) return null;
  const gate = lufs(mean(audible)) - 10;
  const loud = audible.filter((e) => lufs(e) > gate);
  return Math.round(lufs(mean(loud)) * 100) / 100;
}

export async function analyzeWav(path: string, silence: SilenceOptions): Promise<Analysis> {
  let [peak, sum, frames, clipped] = [0, 0, 0, 0];
  const steps: number[] = [];
  const silences: Analysis["silences"] = [];
  let quietFrom = 0;
  const limit = 10 ** (silence.threshold / 20);

  const info = await forEachFrame(path, ({ channels, sampleRate }) => {
    const filters = Array.from({ length: channels }, () => kWeighting(sampleRate));
    const weight = weights(channels);
    const stepLength = Math.round(sampleRate / 10);
    let energy = 0;
    return (frame) => {
      let loudest = 0;
      for (let c = 0; c < channels; c++) {
        const x = frame[c]!;
        const size = Math.abs(x);
        if (size > loudest) loudest = size;
        if (size >= 0.99996) clipped++;
        sum += x * x;
        const y = filters[c]!(x);
        energy += weight[c]! * y * y;
      }
      if (loudest > peak) peak = loudest;
      if (loudest > limit) {
        if ((frames - quietFrom) / sampleRate >= silence.minDuration) silences.push({ start: quietFrom / sampleRate, end: frames / sampleRate });
        quietFrom = frames + 1;
      }
      frames++;
      if (frames % stepLength === 0) {
        steps.push(energy / stepLength);
        energy = 0;
      }
    };
  });
  const { sampleRate, channels } = info;
  if (frames > 0 && (frames - quietFrom) / sampleRate >= silence.minDuration) silences.push({ start: quietFrom / sampleRate, end: frames / sampleRate });
  return {
    duration: frames / sampleRate,
    sampleRate,
    channels,
    peak: db(peak),
    rms: frames ? db(Math.sqrt(sum / (frames * channels))) : null,
    loudness: integrated(steps),
    clippedSamples: clipped,
    silences,
  };
}
