// Synthetic test pictures for local screenshots and upload tests: flat colour and simple shapes only. No text, no real logos, no
// stock photography, so nothing here can be mistaken for a real business. Test fixtures only; never shipped.
import { crc32, deflateSync } from 'node:zlib';

type Painter = (x: number, y: number, w: number, h: number) => [number, number, number];

export function syntheticPng(w: number, h: number, paint: Painter): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y, w, h);
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const mix = (a: number[], b: number[], t: number): [number, number, number] => [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * t)) as [number, number, number];

/** A square mark: a coloured square with a lighter ring and a dot. */
export const logoPng = (base: number[], accent: number[]) =>
  syntheticPng(480, 480, (x, y, w, h) => {
    const d = Math.hypot(x - w / 2, y - h / 2) / (w / 2);
    if (d < 0.22) return [255, 255, 255];
    if (d > 0.5 && d < 0.62) return accent as [number, number, number];
    return base as [number, number, number];
  });

/** A wide banner: diagonal gradient with a soft band. */
export const coverPng = (a: number[], b: number[]) =>
  syntheticPng(1600, 400, (x, y, w, h) => {
    const t = (x / w) * 0.8 + (y / h) * 0.2;
    const band = Math.abs(((x + y * 1.4) % 260) - 130) < 14 ? 0.12 : 0;
    return mix(a, b, Math.min(1, t + band));
  });

/** A 4:3 photo stand-in: vertical gradient with a block and a circle. */
export const photoPng = (sky: number[], ground: number[], tone: number[]) =>
  syntheticPng(1200, 900, (x, y, w, h) => {
    const t = y / h;
    if (Math.hypot(x - w * 0.72, y - h * 0.3) < h * 0.14) return [250, 244, 226];
    if (x > w * 0.12 && x < w * 0.5 && y > h * 0.45 && y < h * 0.82) return tone as [number, number, number];
    return mix(sky, ground, t);
  });
