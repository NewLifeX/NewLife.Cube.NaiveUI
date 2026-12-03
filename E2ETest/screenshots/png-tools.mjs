/**
 * README 截图体积优化：PNG 解码 → 中位切分调色板量化（≤256 色）→ 调色板 PNG 重编码。
 *
 * 只依赖 Node 内置 zlib，不引入第三方包。桌面截图在 deviceScaleFactor=2 下
 * 物理像素接近 700 万，直接保存常超过 400KB；调色板量化可压到 1/5 左右，
 * 而界面的平涂色与 2 倍超采样让肉眼几乎无差别。
 */
import fs from 'node:fs';
import zlib from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  name.copy(out, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([name, data])), 8 + data.length);
  return out;
}

/** 解码 8 位 RGB/RGBA 非隔行 PNG */
export function decodePng(file) {
  const buf = fs.readFileSync(file);
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('not a png');

  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0)
    throw new Error(`unsupported png ${bitDepth}/${colorType}/${interlace}`);

  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const data = Buffer.alloc(width * height * bpp);
  let prev = Buffer.alloc(stride);
  let rp = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++];
    const line = raw.subarray(rp, rp + stride);
    rp += stride;
    const cur = data.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      switch (filter) {
        case 0:
          break;
        case 1:
          v = (v + a) & 0xff;
          break;
        case 2:
          v = (v + b) & 0xff;
          break;
        case 3:
          v = (v + ((a + b) >> 1)) & 0xff;
          break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
          break;
        }
        default:
          throw new Error(`bad filter ${filter}`);
      }
      cur[x] = v;
    }
    prev = cur;
  }
  return { width, height, bpp, data };
}

/** 编码 8 位调色板 PNG（每行 filter 0，zlib 最高压缩） */
export function encodePalettePng(width, height, indices, palette) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 3;
  const plte = Buffer.alloc(palette.length * 3);
  palette.forEach((color, i) => {
    plte[i * 3] = color[0];
    plte[i * 3 + 1] = color[1];
    plte[i * 3 + 2] = color[2];
  });
  const raw = Buffer.alloc(height * (width + 1));
  for (let y = 0; y < height; y++) indices.copy(raw, y * (width + 1) + 1, y * width, (y + 1) * width);
  const idat = zlib.deflateSync(raw, { level: 9, memLevel: 9 });
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 中位切分量化：5 位直方图 + 3D LUT 最近色映射 */
export function quantize(img, maxColors = 256) {
  const { width, height, bpp, data } = img;
  const counts = new Uint32Array(32768);
  const sumR = new Float64Array(32768);
  const sumG = new Float64Array(32768);
  const sumB = new Float64Array(32768);
  for (let i = 0; i < width * height; i++) {
    const p = i * bpp;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    counts[k]++;
    sumR[k] += r;
    sumG[k] += g;
    sumB[k] += b;
  }

  const buckets = [];
  for (let k = 0; k < 32768; k++) if (counts[k]) buckets.push(k);

  const stats = (list) => {
    let rMin = 255;
    let rMax = 0;
    let gMin = 255;
    let gMax = 0;
    let bMin = 255;
    let bMax = 0;
    let total = 0;
    for (const k of list) {
      const n = counts[k];
      const r = sumR[k] / n;
      const g = sumG[k] / n;
      const b = sumB[k] / n;
      if (r < rMin) rMin = r;
      if (r > rMax) rMax = r;
      if (g < gMin) gMin = g;
      if (g > gMax) gMax = g;
      if (b < bMin) bMin = b;
      if (b > bMax) bMax = b;
      total += n;
    }
    return { list, rMin, rMax, gMin, gMax, bMin, bMax, total };
  };

  let boxes = [stats(buckets)];
  while (boxes.length < maxColors) {
    let target = -1;
    let targetScore = 0;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.list.length < 2) continue;
      const range = Math.max(box.rMax - box.rMin, box.gMax - box.gMin, box.bMax - box.bMin);
      const score = range * Math.log2(1 + box.total);
      if (score > targetScore) {
        targetScore = score;
        target = i;
      }
    }
    if (target < 0) break;

    const box = boxes[target];
    const dr = box.rMax - box.rMin;
    const dg = box.gMax - box.gMin;
    const db = box.bMax - box.bMin;
    const axis = dr >= dg && dr >= db ? 0 : dg >= db ? 1 : 2;
    const sums = (k) => (axis === 0 ? sumR[k] : axis === 1 ? sumG[k] : sumB[k]) / counts[k];
    const sorted = box.list.slice().sort((a, b) => sums(a) - sums(b));
    const half = box.total / 2;
    let acc = 0;
    let cut = 0;
    for (let i = 0; i < sorted.length - 1; i++) {
      acc += counts[sorted[i]];
      if (acc >= half) {
        cut = i + 1;
        break;
      }
    }
    // 同一取值区间无法按值切分时退化为按位置切分，保证循环一定前进
    if (cut <= 0 || cut >= sorted.length) cut = Math.floor(sorted.length / 2);
    if (cut <= 0 || cut >= sorted.length) break;

    boxes.splice(target, 1, stats(sorted.slice(0, cut)), stats(sorted.slice(cut)));
  }

  const palette = boxes.map((box) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let total = 0;
    for (const k of box.list) {
      r += sumR[k];
      g += sumG[k];
      b += sumB[k];
      total += counts[k];
    }
    return [Math.round(r / total), Math.round(g / total), Math.round(b / total)];
  });

  const lut = new Uint8Array(32768);
  for (let k = 0; k < 32768; k++) {
    const r = ((k >> 10) & 31) * 8 + 4;
    const g = ((k >> 5) & 31) * 8 + 4;
    const b = (k & 31) * 8 + 4;
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i];
      const dr = r - p[0];
      const dg = g - p[1];
      const db = b - p[2];
      const d = dr * dr + dg * dg + db * db;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    }
    lut[k] = best;
  }

  const indices = Buffer.alloc(width * height);
  for (let i = 0; i < width * height; i++) {
    const p = i * bpp;
    indices[i] = lut[((data[p] >> 3) << 10) | ((data[p + 1] >> 3) << 5) | (data[p + 2] >> 3)];
  }
  return { palette, indices };
}

/**
 * 把已保存的截图压缩到体积上限以内。
 *
 * @param file PNG 路径（原地覆盖）
 * @param maxBytes 体积上限
 * @returns 最终字节数
 */
export function shrinkPng(file, maxBytes = 400 * 1024) {
  const original = fs.statSync(file).size;
  if (original <= maxBytes) return original;

  const image = decodePng(file);
  for (const colors of [256, 192, 128, 96, 64]) {
    const { palette, indices } = quantize(image, colors);
    const out = encodePalettePng(image.width, image.height, indices, palette);
    if (out.length <= maxBytes || colors === 64) {
      fs.writeFileSync(file, out);
      return out.length;
    }
  }
  return fs.statSync(file).size;
}
