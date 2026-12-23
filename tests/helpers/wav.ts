import { writeFileSync } from "node:fs";

/** Writes a 16-bit WAV file. `sample` gets the time in seconds and the channel, and returns -1 to 1. */
export function writeWav(path: string, seconds: number, sample: (time: number, channel: number) => number, sampleRate = 48_000, channels = 2): void {
  const frames = Math.round(seconds * sampleRate);
  const data = Buffer.alloc(frames * channels * 2);
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < channels; c++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample(f / sampleRate, c))) * 32767), (f * channels + c) * 2);
  }
  const head = Buffer.alloc(44);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8, "latin1");
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(sampleRate, 24);
  head.writeUInt32LE(sampleRate * channels * 2, 28);
  head.writeUInt16LE(channels * 2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36, "latin1");
  head.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([head, data]));
}

export const tone = (hz: number, level: number) => (time: number) => level * Math.sin(2 * Math.PI * hz * time);
