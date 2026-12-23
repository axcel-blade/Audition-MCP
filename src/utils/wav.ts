import { open, type FileHandle } from "node:fs/promises";

export interface WavInfo {
  sampleRate: number;
  channels: number;
  bitDepth: number;
  float: boolean;
  dataStart: number;
  dataLength: number;
}

const UNKNOWN_SIZE = 0xffffffff;

export async function readWavHeader(file: FileHandle): Promise<WavInfo> {
  const { size } = await file.stat();
  const head = Buffer.alloc(12);
  await file.read(head, 0, 12, 0);
  const id = head.toString("latin1", 0, 4);
  if ((id !== "RIFF" && id !== "RF64") || head.toString("latin1", 8, 12) !== "WAVE") throw new Error("Not a WAV file");
  let format: Omit<WavInfo, "dataStart" | "dataLength"> | undefined;
  let largeData: number | undefined;
  for (let at = 12; at + 8 <= size; ) {
    const chunk = Buffer.alloc(8);
    await file.read(chunk, 0, 8, at);
    const name = chunk.toString("latin1", 0, 4);
    const length = chunk.readUInt32LE(4);
    if (name === "ds64") {
      const body = Buffer.alloc(16);
      await file.read(body, 0, 16, at + 8);
      largeData = Number(body.readBigUInt64LE(8));
    } else if (name === "fmt ") {
      const body = Buffer.alloc(Math.min(length, 40));
      await file.read(body, 0, body.length, at + 8);
      const tag = body.readUInt16LE(0);
      const kind = tag === 0xfffe && body.length >= 26 ? body.readUInt16LE(24) : tag;
      if (kind !== 1 && kind !== 3) throw new Error(`WAV encoding ${kind} is not supported`);
      format = { float: kind === 3, channels: body.readUInt16LE(2), sampleRate: body.readUInt32LE(4), bitDepth: body.readUInt16LE(14) };
    } else if (name === "data") {
      if (!format) throw new Error("The WAV file has no format chunk");
      const dataStart = at + 8;
      const wanted = length === UNKNOWN_SIZE && largeData !== undefined ? largeData : length;
      return { ...format, dataStart, dataLength: Math.min(wanted, size - dataStart) };
    }
    at += 8 + length + (length % 2);
  }
  throw new Error("The WAV file has no audio data");
}

function reader({ float, bitDepth }: WavInfo): (b: Buffer, at: number) => number {
  if (float && bitDepth === 32) return (b, at) => b.readFloatLE(at);
  if (!float && bitDepth === 32) return (b, at) => b.readInt32LE(at) / 2 ** 31;
  if (!float && bitDepth === 24) return (b, at) => b.readIntLE(at, 3) / 2 ** 23;
  if (!float && bitDepth === 16) return (b, at) => b.readInt16LE(at) / 2 ** 15;
  if (!float && bitDepth === 8) return (b, at) => (b.readUInt8(at) - 128) / 128;
  throw new Error(`${bitDepth}-bit WAV files are not supported`);
}

/** Calls `frame` with the samples of all channels, one moment at a time. The array is reused. */
export async function forEachFrame(path: string, start: (info: WavInfo) => (frame: Float64Array) => void): Promise<WavInfo> {
  const file = await open(path, "r");
  try {
    const info = await readWavHeader(file);
    const read = reader(info);
    const width = info.bitDepth / 8;
    const frameSize = width * info.channels;
    const buffer = Buffer.alloc(frameSize * 65536);
    const values = new Float64Array(info.channels);
    const visit = start(info);
    const end = info.dataStart + info.dataLength;
    for (let at = info.dataStart; at + frameSize <= end; ) {
      const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, end - at), at);
      const whole = bytesRead - (bytesRead % frameSize);
      if (whole === 0) break;
      for (let f = 0; f < whole; f += frameSize) {
        for (let c = 0; c < info.channels; c++) values[c] = read(buffer, f + c * width);
        visit(values);
      }
      at += whole;
    }
    return info;
  } finally {
    await file.close();
  }
}
