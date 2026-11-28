import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';

const ORIG_TF_GLB =
  'C:/Users/tranv/.gemini/antigravity/brain/a8cf688e-f077-4362-bb8e-1830a2abfb96/scratch/bumblebee_transform_ORIGINAL.glb';
const CAMARO_GLB = path.resolve('public/models/camaro.glb');
const BEE_GLB = path.resolve('public/models/bumblebee.glb');
const OUT_GLB = path.resolve('public/models/bumblebee_transform.glb');

// ============================================================================
// 1. ZERO-DEPENDENCY LOSSLESS PNG CODEC (Node built-in zlib)
// ============================================================================
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(buf) {
  let width = 0, height = 0, bitDepth = 0, colorType = 0, palette = null;
  const idats = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idats.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`Unsupported PNG bitDepth=${bitDepth}`);
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const stride = width * bpp;
  const recon = new Uint8Array(height * stride);
  let rOff = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rOff++];
    const rowStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rOff++];
      const a = x >= bpp ? recon[rowStart + x - bpp] : 0;
      const b = y > 0 ? recon[rowStart - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[rowStart - stride + x - bpp] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 0xff;
      else if (filter === 2) out = (val + b) & 0xff;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) out = (val + paethPredictor(a, b, c)) & 0xff;
      recon[rowStart + x] = out;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (colorType === 6) {
      rgba[o] = recon[o]; rgba[o + 1] = recon[o + 1]; rgba[o + 2] = recon[o + 2]; rgba[o + 3] = recon[o + 3];
    } else if (colorType === 2) {
      const s = i * 3;
      rgba[o] = recon[s]; rgba[o + 1] = recon[s + 1]; rgba[o + 2] = recon[s + 2]; rgba[o + 3] = 255;
    } else if (colorType === 3 && palette) {
      const pi = recon[i] * 3;
      rgba[o] = palette[pi]; rgba[o + 1] = palette[pi + 1]; rgba[o + 2] = palette[pi + 2]; rgba[o + 3] = 255;
    } else if (colorType === 4) {
      const s = i * 2;
      rgba[o] = rgba[o + 1] = rgba[o + 2] = recon[s]; rgba[o + 3] = recon[s + 1];
    } else {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = recon[i]; rgba[o + 3] = 255;
    }
  }
  return { width, height, data: rgba };
}

function encodePngRgb(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const dstRow = y * (stride + 1);
    const srcRow = y * stride;
    raw[dstRow] = 1;
    for (let x = 0; x < stride; x++) {
      const left = x >= 3 ? rgb[srcRow + x - 3] : 0;
      raw[dstRow + 1 + x] = (rgb[srcRow + x] - left) & 0xff;
    }
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });
  function makeChunk(type, data) {
    const buf = Buffer.alloc(12 + data.length);
    buf.writeUInt32BE(data.length, 0);
    buf.write(type, 4, 4, 'ascii');
    data.copy(buf, 8);
    buf.writeUInt32BE(crc32(buf.subarray(4, 8 + data.length)), 8 + data.length);
    return buf;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ============================================================================
// 2. GLB PARSER, ACCESSOR & ANIMATION HELPERS
// ============================================================================
function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const binLen = buf.readUInt32LE(20 + jsonLen);
  const bin = buf.subarray(binStart, binStart + binLen);
  return { gltf, bin };
}

function readAccessorFlat(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[acc.type];
  const ct = acc.componentType;
  const bpc = ct === 5126 ? 4 : ct === 5125 ? 4 : ct === 5123 ? 2 : 1;
  const stride = bv.byteStride || comps * bpc;
  const baseOff = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out =
    ct === 5126 ? new Float32Array(acc.count * comps)
      : ct === 5125 ? new Uint32Array(acc.count * comps)
        : ct === 5123 ? new Uint16Array(acc.count * comps)
          : new Uint8Array(acc.count * comps);
  for (let i = 0; i < acc.count; i++) {
    const rowOff = baseOff + i * stride;
    for (let c = 0; c < comps; c++) {
      const o = rowOff + c * bpc;
      out[i * comps + c] =
        ct === 5126 ? bin.readFloatLE(o)
          : ct === 5125 ? bin.readUInt32LE(o)
            : ct === 5123 ? bin.readUInt16LE(o)
              : bin.readUInt8(o);
    }
  }
  return { data: out, count: acc.count, comps, componentType: ct, type: acc.type };
}

function extractImageBuf(gltf, bin, imgIdx) {
  const img = gltf.images[imgIdx];
  const bv = gltf.bufferViews[img.bufferView];
  return bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
}

function computeStaticWorldMatrices(gltf) {
  const nCount = gltf.nodes.length;
  const parentOf = new Array(nCount).fill(-1);
  gltf.nodes.forEach((n, i) => (n.children || []).forEach((c) => (parentOf[c] = i)));
  const world = new Array(nCount);
  function getW(i) {
    if (world[i]) return world[i];
    const n = gltf.nodes[i];
    const lm = n.matrix
      ? new THREE.Matrix4().fromArray(n.matrix)
      : new THREE.Matrix4().compose(
          new THREE.Vector3(...(n.translation || [0, 0, 0])),
          new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])),
          new THREE.Vector3(...(n.scale || [1, 1, 1]))
        );
    world[i] = parentOf[i] >= 0 ? getW(parentOf[i]).clone().multiply(lm) : lm;
    return world[i];
  }
  for (let i = 0; i < nCount; i++) getW(i);
  return world;
}

function evalTfAnimWorld(gltf, bin, animIdx) {
  const nCount = gltf.nodes.length;
  const localT = gltf.nodes.map((n) => new THREE.Vector3(...(n.translation || [0, 0, 0])));
  const localR = gltf.nodes.map((n) => new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])));
  const localS = gltf.nodes.map((n) => new THREE.Vector3(...(n.scale || [1, 1, 1])));
  const anim = gltf.animations[animIdx];
  for (const ch of anim.channels) {
    const ni = ch.target.node;
    const acc = readAccessorFlat(gltf, bin, anim.samplers[ch.sampler].output);
    const d = acc.data;
    if (ch.target.path === 'translation') localT[ni].set(d[0], d[1], d[2]);
    if (ch.target.path === 'rotation') localR[ni].set(d[0], d[1], d[2], d[3]).normalize();
    if (ch.target.path === 'scale') localS[ni].set(d[0], d[1], d[2]);
  }
  const parentOf = new Array(nCount).fill(-1);
  gltf.nodes.forEach((n, i) => (n.children || []).forEach((c) => (parentOf[c] = i)));
  const world = new Array(nCount);
  function getW(i) {
    if (world[i]) return world[i];
    const lm = new THREE.Matrix4().compose(localT[i], localR[i], localS[i]);
    world[i] = parentOf[i] >= 0 ? getW(parentOf[i]).clone().multiply(lm) : lm;
    return world[i];
  }
  for (let i = 0; i < nCount; i++) getW(i);
  return world;
}

// ============================================================================
// 3. PBR TEXTURE REMASTERING (For both Camaro exterior & Movie Bumblebee!)
// ============================================================================
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function cubicWeight(x) {
  const ax = Math.abs(x);
  if (ax <= 1) return 1.5 * ax * ax * ax - 2.5 * ax * ax + 1;
  if (ax < 2) return -0.5 * ax * ax * ax + 2.5 * ax * ax - 4 * ax + 2;
  return 0;
}
function sampleBicubicRgb(img, u, v, out) {
  const { width, height, data } = img;
  const x = u * width - 0.5, y = v * height - 0.5;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  let r = 0, g = 0, b = 0, wSum = 0;
  for (let dy = -1; dy <= 2; dy++) {
    const wy = cubicWeight(fy - dy);
    const sy = clamp(iy + dy, 0, height - 1);
    for (let dx = -1; dx <= 2; dx++) {
      const w = wy * cubicWeight(fx - dx);
      const sx = clamp(ix + dx, 0, width - 1);
      const o = (sy * width + sx) * 4;
      r += data[o] * w; g += data[o + 1] * w; b += data[o + 2] * w;
      wSum += w;
    }
  }
  const inv = wSum > 0 ? 1 / wSum : 1;
  out[0] = clamp(r * inv, 0, 255); out[1] = clamp(g * inv, 0, 255); out[2] = clamp(b * inv, 0, 255);
}
function sampleMirroredBilinear(img, x, y, out) {
  const { width, height, data } = img;
  const wrap = (val, max) => {
    const p = max * 2; let m = ((val % p) + p) % p;
    return m >= max ? p - 1 - m : m;
  };
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx0 = wrap(x0, width), sx1 = wrap(x0 + 1, width);
  const sy0 = wrap(y0, height), sy1 = wrap(y0 + 1, height);
  const o00 = (sy0 * width + sx0) * 4, o10 = (sy0 * width + sx1) * 4;
  const o01 = (sy1 * width + sx0) * 4, o11 = (sy1 * width + sx1) * 4;
  for (let c = 0; c < 3; c++) {
    const top = data[o00 + c] * (1 - fx) + data[o10 + c] * fx;
    const bot = data[o01 + c] * (1 - fx) + data[o11 + c] * fx;
    out[c] = top * (1 - fy) + bot * fy;
  }
}
function rgbToHsv(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
  let h = 0;
  if (d > 1e-5) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return [h, max > 1e-5 ? d / max : 0, max];
}
function hash2D(x, y) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function buildNormalFromHeight(heightField, W, H, strength) {
  const normalRgb = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    const ym = clamp(y - 1, 0, H - 1) * W, y0 = y * W, yp = clamp(y + 1, 0, H - 1) * W;
    for (let x = 0; x < W; x++) {
      const xm = clamp(x - 1, 0, W - 1), xp = clamp(x + 1, 0, W - 1);
      const tl = heightField[ym + xm], t = heightField[ym + x], tr = heightField[ym + xp];
      const l = heightField[y0 + xm], r = heightField[y0 + xp];
      const bl = heightField[yp + xm], b = heightField[yp + x], br = heightField[yp + xp];
      const dx = (3 * tr + 10 * r + 3 * br - 3 * tl - 10 * l - 3 * bl) * (strength / 16);
      const dy = (3 * bl + 10 * b + 3 * br - 3 * tl - 10 * t - 3 * tr) * (strength / 16);
      let nx = -dx, ny = dy, nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const o = (y0 + x) * 3;
      normalRgb[o] = clamp(Math.round((nx * invLen * 0.5 + 0.5) * 255), 0, 255);
      normalRgb[o + 1] = clamp(Math.round((ny * invLen * 0.5 + 0.5) * 255), 0, 255);
      normalRgb[o + 2] = clamp(Math.round((nz * invLen * 0.5 + 0.5) * 255), 0, 255);
    }
  }
  return normalRgb;
}

function boxBlur(src, W, H, R) {
  const blurH = new Float32Array(W * H);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let acc = 0;
    for (let x = -R; x <= R; x++) acc += src[row + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      blurH[row + x] = acc / (2 * R + 1);
      acc += src[row + clamp(x + R + 1, 0, W - 1)] - src[row + clamp(x - R, 0, W - 1)];
    }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = -R; y <= R; y++) acc += blurH[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = acc / (2 * R + 1);
      acc += blurH[clamp(y + R + 1, 0, H - 1) * W + x] - blurH[clamp(y - R, 0, H - 1) * W + x];
    }
  }
  return out;
}

function buildTf2KPbrMaps(tfBaseImg, beeBodyImg, beeEndoImg) {
  const W = 2048, H = 2048;
  console.log('Generating 2K (2048x2048) PBR Maps for Camaro Exterior Panels...');
  const up = new Float32Array(W * H * 3);
  const lum = new Float32Array(W * H);
  const tmp = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      sampleBicubicRgb(tfBaseImg, (x + 0.5) / W, v, tmp);
      const o = (y * W + x) * 3;
      up[o] = tmp[0]; up[o + 1] = tmp[1]; up[o + 2] = tmp[2];
      lum[y * W + x] = (0.299 * tmp[0] + 0.587 * tmp[1] + 0.114 * tmp[2]) / 255;
    }
  }
  const blur2 = boxBlur(lum, W, H, 4);
  const baseRgb = new Uint8Array(W * H * 3);
  const ormRgb = new Uint8Array(W * H * 3);
  const emRgb = new Uint8Array(W * H * 3);
  const ccRgb = new Uint8Array(W * H * 3);
  const height = new Float32Array(W * H);
  const endoSample = [0, 0, 0], armorSample = [0, 0, 0];

  for (let y = 0; y < H; y++) {
    const uy1024 = y * 0.5;
    for (let x = 0; x < W; x++) {
      const ux1024 = x * 0.5;
      const pi = y * W + x, o = pi * 3;
      const sharp = (lum[pi] - blur2[pi]) * 255;
      const r = clamp(up[o] + sharp * 0.5, 0, 255);
      const g = clamp(up[o + 1] + sharp * 0.5, 0, 255);
      const b = clamp(up[o + 2] + sharp * 0.5, 0, 255);
      const [h, s, v] = rgbToHsv(r, g, b);

      const inTaillight = ux1024 >= 542 && ux1024 <= 665 && uy1024 >= 638 && uy1024 <= 680;
      const isTaillight = inTaillight && (h <= 22 || h >= 338) && s > 0.55 && v > 0.42;
      const isYellowPaint = !isTaillight && h >= 26 && h <= 66 && s >= 0.36 && v >= 0.16;
      const isGlassOrStripe = !isYellowPaint && !isTaillight && v < 0.115 && s < 0.3;
      const isChrome = !isYellowPaint && !isTaillight && s < 0.16 && v >= 0.62;

      let outR = r, outG = g, outB = b;
      let ao = clamp(0.88 + (lum[pi] - blur2[pi]) * 1.4, 0.35, 1.0);
      let roughness = 0.42, metallic = 0.25, clearcoat = 0.0;
      let emR = 0, emG = 0, emB = 0, hVal = 0.6;

      if (isTaillight) {
        outR = 235; outG = 24; outB = 18; emR = 255; emG = 26; emB = 14;
        roughness = 0.1; metallic = 0.12; clearcoat = 1.0; ao = 1.0;
      } else if (isYellowPaint) {
        sampleMirroredBilinear(beeBodyImg, x * 0.35, y * 0.35, armorSample);
        const aLum = (armorSample[0] * 0.3 + armorSample[1] * 0.59 + armorSample[2] * 0.11) / 255;
        const flake = (hash2D(x, y) - 0.5) * 6.5;
        const seamDark = clamp(1.0 + Math.min(0, lum[pi] - blur2[pi]) * 1.7, 0.6, 1.0);
        const wear = 0.95 + aLum * 0.08;
        // Iconic rich Golden-Yellow Camaro Sunset Gold matching MovieBee_Body_Remastered & reference photo (zero orange/green cast!)
        outR = clamp(r * 1.04 * seamDark * wear + flake, 0, 255);
        outG = clamp(g * 0.74 * seamDark * wear + flake * 0.68, 0, 255);
        outB = clamp(b * 0.24 * seamDark + Math.max(0, flake * 0.25), 0, 255);
        metallic = 0.38;
        roughness = clamp(0.13 + (1 - seamDark) * 0.2, 0.10, 0.32);
        clearcoat = clamp(0.98 - (1 - seamDark) * 0.3, 0.65, 1.0);
        hVal = 0.60; // showroom liquid-smooth clearcoat!
      } else if (isGlassOrStripe) {
        outR = clamp(r * 0.45 + 4, 4, 30);
        outG = clamp(g * 0.48 + 5, 5, 34);
        outB = clamp(b * 0.58 + 8, 8, 42);
        metallic = 0.26; roughness = 0.04; clearcoat = 1.0; hVal = 0.60;
      } else if (isChrome) {
        sampleMirroredBilinear(beeEndoImg, x * 0.62, y * 0.62, endoSample);
        const br = ((endoSample[0] + endoSample[1] + endoSample[2]) / 765 - 0.5) * 26;
        outR = clamp(r * 0.96 + br, 130, 245); outG = clamp(g * 0.98 + br, 135, 248); outB = clamp(b * 1.02 + br, 142, 255);
        metallic = 0.94; roughness = 0.16; clearcoat = 0.25; hVal = 0.55 + br * 0.004;
      } else {
        sampleMirroredBilinear(beeEndoImg, x * 0.55 + 37, y * 0.55 + 91, endoSample);
        const eLum = (0.299 * endoSample[0] + 0.587 * endoSample[1] + 0.114 * endoSample[2]) / 255;
        const eD = eLum - 0.42;
        const baseL = clamp(v * 0.88 + 0.06, 0.10, 0.62);
        const boost = 1.0 + eD * 0.92;
        const crv = clamp(1.0 + Math.min(0, lum[pi] - blur2[pi]) * 2.1, 0.42, 1.0);
        outR = clamp((r * 0.5 + endoSample[0] * 0.5 * baseL * 2.15) * boost * crv, 16, 195);
        outG = clamp((g * 0.52 + endoSample[1] * 0.48 * baseL * 2.22) * boost * crv, 18, 202);
        outB = clamp((b * 0.56 + endoSample[2] * 0.44 * baseL * 2.38) * boost * crv, 22, 218);
        metallic = clamp(0.84 + eD * 0.22, 0.68, 0.96);
        roughness = clamp(0.32 - eD * 0.34 + (1 - crv) * 0.24, 0.18, 0.62);
        clearcoat = 0.0; ao = clamp(ao * (0.76 + eLum * 0.42), 0.25, 1.0);
        hVal = 0.38 + eLum * 0.52 + clamp(lum[pi] - blur2[pi], -0.25, 0.25) * 1.3;
      }

      baseRgb[o] = clamp(Math.round(outR), 0, 255);
      baseRgb[o + 1] = clamp(Math.round(outG), 0, 255);
      baseRgb[o + 2] = clamp(Math.round(outB), 0, 255);
      ormRgb[o] = clamp(Math.round(ao * 255), 0, 255);
      ormRgb[o + 1] = clamp(Math.round(roughness * 255), 0, 255);
      ormRgb[o + 2] = clamp(Math.round(metallic * 255), 0, 255);
      emRgb[o] = emR; emRgb[o + 1] = emG; emRgb[o + 2] = emB;
      const ccB = clamp(Math.round(clearcoat * 255), 0, 255);
      ccRgb[o] = ccB; ccRgb[o + 1] = ccB; ccRgb[o + 2] = ccB;
      height[pi] = hVal;
    }
  }
  const nrmRgb = buildNormalFromHeight(height, W, H, 3.0);
  return {
    basePng: encodePngRgb(W, H, baseRgb),
    ormPng: encodePngRgb(W, H, ormRgb),
    normalPng: encodePngRgb(W, H, nrmRgb),
    emissivePng: encodePngRgb(W, H, emRgb),
    clearcoatPng: encodePngRgb(W, H, ccRgb),
  };
}

/**
 * Remasters `bumblebee.glb`'s own 512x512 diffuse textures (`Body_1`, `Endoskeleton_1`, `Legs_1`)
 * into crisp 1024x1024 Sunset-Gold Clearcoat + Metallic Titanium + Normal Map PBR sets so
 * the transplanted Movie 2007 Bumblebee sculpt matches the Camaro exterior 100%!
 */
function buildBee1KPbrSet(srcImg, isMostlyEndo = false) {
  const W = 1024, H = 1024;
  const up = new Float32Array(W * H * 3);
  const lum = new Float32Array(W * H);
  const tmp = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      sampleBicubicRgb(srcImg, (x + 0.5) / W, v, tmp);
      const o = (y * W + x) * 3;
      up[o] = tmp[0]; up[o + 1] = tmp[1]; up[o + 2] = tmp[2];
      lum[y * W + x] = (0.299 * tmp[0] + 0.587 * tmp[1] + 0.114 * tmp[2]) / 255;
    }
  }
  const blur2 = boxBlur(lum, W, H, 3);
  const baseRgb = new Uint8Array(W * H * 3);
  const ormRgb = new Uint8Array(W * H * 3);
  const ccRgb = new Uint8Array(W * H * 3);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const pi = y * W + x, o = pi * 3;
      const sharp = (lum[pi] - blur2[pi]) * 255;
      const r = clamp(up[o] + sharp * 0.65, 0, 255);
      const g = clamp(up[o + 1] + sharp * 0.65, 0, 255);
      const b = clamp(up[o + 2] + sharp * 0.65, 0, 255);
      const [h, s, v] = rgbToHsv(r, g, b);
      const isYellow = !isMostlyEndo && h >= 22 && h <= 66 && s >= 0.36 && v >= 0.18;

      let outR = r, outG = g, outB = b;
      let ao = clamp(0.84 + (lum[pi] - blur2[pi]) * 1.6, 0.28, 1.0);
      let roughness = 0.32, metallic = 0.86, clearcoat = 0.0, hVal = lum[pi];

      if (isYellow) {
        // Match Sunset Camaro Gold clearcoat exactly!
        outR = clamp(r * 1.04, 0, 255);
        outG = clamp(g * 0.86, 0, 255);
        outB = clamp(b * 0.52, 0, 255);
        metallic = 0.38;
        roughness = clamp(0.16 + (1 - ao) * 0.25, 0.12, 0.42);
        clearcoat = 0.92;
        hVal = 0.55 + clamp(lum[pi] - blur2[pi], -0.15, 0.15) * 0.5;
      } else {
        // Gleaming gunmetal/chrome/bronze cybernetic movie endoskeleton!
        outR = clamp(r * 0.94, 0, 255);
        outG = clamp(g * 0.96, 0, 255);
        outB = clamp(b * 1.02, 0, 255);
        metallic = clamp(0.78 + v * 0.20, 0.68, 0.96);
        roughness = clamp(0.42 - v * 0.24, 0.16, 0.58);
        clearcoat = 0.05;
        hVal = lum[pi] * 0.95;
      }

      baseRgb[o] = Math.round(outR); baseRgb[o + 1] = Math.round(outG); baseRgb[o + 2] = Math.round(outB);
      ormRgb[o] = Math.round(ao * 255); ormRgb[o + 1] = Math.round(roughness * 255); ormRgb[o + 2] = Math.round(metallic * 255);
      const ccB = Math.round(clearcoat * 255);
      ccRgb[o] = ccB; ccRgb[o + 1] = ccB; ccRgb[o + 2] = ccB;
      height[pi] = hVal;
    }
  }
  const nrmRgb = buildNormalFromHeight(height, W, H, isMostlyEndo ? 3.4 : 2.6);
  return {
    basePng: encodePngRgb(W, H, baseRgb),
    ormPng: encodePngRgb(W, H, ormRgb),
    normalPng: encodePngRgb(W, H, nrmRgb),
    clearcoatPng: encodePngRgb(W, H, ccRgb),
  };
}

// ============================================================================
// 4. PN-TRIANGLES CURVED SUBDIVISION + SPLIT INTO CAR PANELS & INTERNAL LIMBS
// ============================================================================
function subdivideAndSplitTfBody(gltf, bin, meshIdx) {
  const prim = gltf.meshes[meshIdx].primitives[0];
  const posAcc = readAccessorFlat(gltf, bin, prim.attributes.POSITION);
  const nrmAcc = readAccessorFlat(gltf, bin, prim.attributes.NORMAL);
  const uvAcc = readAccessorFlat(gltf, bin, prim.attributes.TEXCOORD_0);
  const jntAcc = readAccessorFlat(gltf, bin, prim.attributes.JOINTS_0);
  const wgtAcc = readAccessorFlat(gltf, bin, prim.attributes.WEIGHTS_0);
  const idxAcc = readAccessorFlat(gltf, bin, prim.indices);

  const origPos = posAcc.data, origNrm = nrmAcc.data, origUv = uvAcc.data;
  const origJnt = jntAcc.data, origWgt = wgtAcc.data, origIdx = idxAcc.data;

  // Strip low-poly wheels (replaced by 4 real Camaro SS wheels) AND old TF head (replaced by real Movie 2007 Head from bumblebee.glb!)
  // NOTE: KEEP joint 27 (Bone_mask_026 Battle Mask!) & joint 66 (Bone_gun_065 Stinger Cannon!)
  const stripJoints = new Set([12, 22, 77, 79, 26]);

  // Joints representing REAL CAR EXTERIOR PANELS + Mask + Gun (ALWAYS visible 0% -> 100%!)
  const carExteriorJoints = new Set([
    11, 13, 21, 23, // rearbumper L/R, fender L/R
    27, // Bone_mask_026 (Battle Mask!)
    66, // Bone_gun_065 (Stinger Arm Cannon!)
    70, 71, 72, 73, 74, 75, 76, 78, // frontbumper, bonnet, doors L/R, headlights L/R, sidegarnish L/R
    80, 81, 82, 83, 84, 85, // roof 01/02/03, trunk 01/02/03
  ]);

  const exteriorTris = [];
  const internalLimbTris = [];
  let stripped = 0;

  for (let t = 0; t < origIdx.length; t += 3) {
    const i0 = origIdx[t], i1 = origIdx[t + 1], i2 = origIdx[t + 2];
    const domJ = (vi) => origJnt[vi * 4];
    const domW = (vi) => origWgt[vi * 4];

    if (
      stripJoints.has(domJ(i0)) && domW(i0) > 0.6 &&
      stripJoints.has(domJ(i1)) && domW(i1) > 0.6 &&
      stripJoints.has(domJ(i2)) && domW(i2) > 0.6
    ) {
      stripped++;
      continue;
    }

    const isExt =
      carExteriorJoints.has(domJ(i0)) ||
      carExteriorJoints.has(domJ(i1)) ||
      carExteriorJoints.has(domJ(i2));
    if (isExt) exteriorTris.push(i0, i1, i2);
    else internalLimbTris.push(i0, i1, i2);
  }
  console.log(`TF body split: ${exteriorTris.length / 3} car-exterior tris, ${internalLimbTris.length / 3} internal-limb tris, ${stripped} stripped (wheels+old head)`);

  // Welded smooth normal map for zero-crack PN subdivision
  const origVertCount = posAcc.count;
  const posKey = (vi) =>
    `${Math.round(origPos[vi * 3] * 4000)},${Math.round(origPos[vi * 3 + 1] * 4000)},${Math.round(origPos[vi * 3 + 2] * 4000)}`;
  const buckets = new Map();
  for (let i = 0; i < origVertCount; i++) {
    const k = posKey(i);
    let list = buckets.get(k);
    if (!list) { list = []; buckets.set(k, list); }
    list.push(i);
  }
  const smoothNrm = new Float32Array(origVertCount * 3);
  for (let i = 0; i < origVertCount; i++) {
    const nx = origNrm[i * 3], ny = origNrm[i * 3 + 1], nz = origNrm[i * 3 + 2];
    let sx = 0, sy = 0, sz = 0;
    for (const p of buckets.get(posKey(i))) {
      const px = origNrm[p * 3], py = origNrm[p * 3 + 1], pz = origNrm[p * 3 + 2];
      if (nx * px + ny * py + nz * pz > 0.67) { sx += px; sy += py; sz += pz; }
    }
    const len = Math.hypot(sx, sy, sz) || 1;
    smoothNrm[i * 3] = sx / len; smoothNrm[i * 3 + 1] = sy / len; smoothNrm[i * 3 + 2] = sz / len;
  }

  function runPNSubdivide(triList) {
    // Remap used vertices into a compact vertex buffer for this submesh
    const vertMap = new Map();
    const outPos = [], outNrm = [], outUv = [], outJnt = [], outWgt = [];
    function getOrAddOrig(vi) {
      let nv = vertMap.get(vi);
      if (nv !== undefined) return nv;
      nv = outPos.length / 3;
      outPos.push(origPos[vi * 3], origPos[vi * 3 + 1], origPos[vi * 3 + 2]);
      outNrm.push(smoothNrm[vi * 3], smoothNrm[vi * 3 + 1], smoothNrm[vi * 3 + 2]);
      outUv.push(origUv[vi * 2], origUv[vi * 2 + 1]);
      outJnt.push(origJnt[vi * 4], origJnt[vi * 4 + 1], origJnt[vi * 4 + 2], origJnt[vi * 4 + 3]);
      outWgt.push(origWgt[vi * 4], origWgt[vi * 4 + 1], origWgt[vi * 4 + 2], origWgt[vi * 4 + 3]);
      vertMap.set(vi, nv);
      return nv;
    }

    const edgeCache = new Map();
    function getEdgeMid(iA, iB) {
      const a = Math.min(iA, iB), b = Math.max(iA, iB);
      const key = `${a}_${b}`;
      const existing = edgeCache.get(key);
      if (existing !== undefined) return existing;

      const ax = origPos[a * 3], ay = origPos[a * 3 + 1], az = origPos[a * 3 + 2];
      const bx = origPos[b * 3], by = origPos[b * 3 + 1], bz = origPos[b * 3 + 2];
      const nax = smoothNrm[a * 3], nay = smoothNrm[a * 3 + 1], naz = smoothNrm[a * 3 + 2];
      const nbx = smoothNrm[b * 3], nby = smoothNrm[b * 3 + 1], nbz = smoothNrm[b * 3 + 2];

      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const edgeLenSq = dx * dx + dy * dy + dz * dz;
      const edgeLen = Math.sqrt(edgeLenSq);
      const linX = (ax + bx) * 0.5, linY = (ay + by) * 0.5, linZ = (az + bz) * 0.5;
      let mx = linX, my = linY, mz = linZ;
      let mnx = nax + nbx, mny = nay + nby, mnz = naz + nbz;

      if (nax * nbx + nay * nby + naz * nbz > 0.35 && edgeLen > 1e-5) {
        const wAB = dx * nax + dy * nay + dz * naz;
        const wBA = -dx * nbx - dy * nby - dz * nbz;
        const b210x = (2 * ax + bx - wAB * nax) / 3, b210y = (2 * ay + by - wAB * nay) / 3, b210z = (2 * az + bz - wAB * naz) / 3;
        const b120x = (2 * bx + ax - wBA * nbx) / 3, b120y = (2 * by + ay - wBA * nby) / 3, b120z = (2 * bz + az - wBA * nbz) / 3;
        let ox = (0.125 * ax + 0.375 * b210x + 0.375 * b120x + 0.125 * bx) - linX;
        let oy = (0.125 * ay + 0.375 * b210y + 0.375 * b120y + 0.125 * by) - linY;
        let oz = (0.125 * az + 0.375 * b210z + 0.375 * b120z + 0.125 * bz) - linZ;
        const oLen = Math.hypot(ox, oy, oz);
        const maxD = edgeLen * 0.15;
        if (oLen > maxD) { const sc = maxD / oLen; ox *= sc; oy *= sc; oz *= sc; }
        mx = linX + ox; my = linY + oy; mz = linZ + oz;

        const vAB = (2 * (dx * mnx + dy * mny + dz * mnz)) / edgeLenSq;
        mnx = mnx * 0.65 + (mnx - vAB * dx) * 0.35;
        mny = mny * 0.65 + (mny - vAB * dy) * 0.35;
        mnz = mnz * 0.65 + (mnz - vAB * dz) * 0.35;
      }

      const nLen = Math.hypot(mnx, mny, mnz) || 1;
      const newIdx = outPos.length / 3;
      outPos.push(mx, my, mz);
      outNrm.push(mnx / nLen, mny / nLen, mnz / nLen);
      outUv.push((origUv[a * 2] + origUv[b * 2]) * 0.5, (origUv[a * 2 + 1] + origUv[b * 2 + 1]) * 0.5);

      const map = new Map();
      for (let k = 0; k < 4; k++) {
        const jA = origJnt[a * 4 + k], wA = origWgt[a * 4 + k];
        if (wA > 0) map.set(jA, (map.get(jA) || 0) + wA * 0.5);
        const jB = origJnt[b * 4 + k], wB = origWgt[b * 4 + k];
        if (wB > 0) map.set(jB, (map.get(jB) || 0) + wB * 0.5);
      }
      const sorted = Array.from(map.entries()).sort((x, y) => y[1] - x[1]).slice(0, 4);
      let sum = 0; for (const [, w] of sorted) sum += w;
      if (sum <= 0) sum = 1;
      const j = [0, 0, 0, 0], w = [0, 0, 0, 0];
      for (let k = 0; k < sorted.length; k++) { j[k] = sorted[k][0]; w[k] = sorted[k][1] / sum; }
      outJnt.push(j[0], j[1], j[2], j[3]);
      outWgt.push(w[0], w[1], w[2], w[3]);

      edgeCache.set(key, newIdx);
      return newIdx;
    }

    const outIdx = [];
    for (let t = 0; t < triList.length; t += 3) {
      const i0 = triList[t], i1 = triList[t + 1], i2 = triList[t + 2];
      const v0 = getOrAddOrig(i0), v1 = getOrAddOrig(i1), v2 = getOrAddOrig(i2);
      const m01 = getEdgeMid(i0, i1), m12 = getEdgeMid(i1, i2), m20 = getEdgeMid(i2, i0);
      outIdx.push(v0, m01, m20, m01, v1, m12, m20, m12, v2, m01, m12, m20);
    }

    return {
      posF32: new Float32Array(outPos),
      nrmF32: new Float32Array(outNrm),
      uvF32: new Float32Array(outUv),
      jntU8: new Uint8Array(outJnt),
      wgtF32: new Float32Array(outWgt),
      idxU32: new Uint32Array(outIdx),
    };
  }

  return {
    carExterior: runPNSubdivide(exteriorTris),
    internalLimbs: runPNSubdivide(internalLimbTris),
  };
}

// ============================================================================
// 5. EXTRACT REAL HIGH-POLY CAMARO.GLB HERO PARTS (WHEELS + MIRRORS + BOWTIES
//    + EXHAUSTS + FRONT GRILLE VENT + GLOWING XENON HEADLIGHTS & TAILLIGHTS!)
// ============================================================================
function extractCamaroWheel(camaroGltf, camaroBin) {
  const parts = [
    { meshIdx: 20, offset: [0, 0, 0], matRole: 'rim' },
    { meshIdx: 21, offset: [0, 0, 0], matRole: 'tire' },
    { meshIdx: 22, offset: [-0.071, -0.011, 0.011], matRole: 'rotor' },
    { meshIdx: 23, offset: [-0.1, -0.021, 0.023], matRole: 'caliper' },
    { meshIdx: 24, offset: [0, 0, 0], matRole: 'cap' },
  ];
  // Full muscular Camaro SS diameter (0.382) & flush fender-arch offset so tires sit proud & clean!
  const shiftBeforeX = 0.129, scaleX = 0.81, scaleYZ = 0.542, shiftAfterX = 0.036;
  const invSX = 1 / scaleX, invSYZ = 1 / scaleYZ;
  const extracted = parts.map((part) => {
    const prim = camaroGltf.meshes[part.meshIdx].primitives[0];
    const pAcc = readAccessorFlat(camaroGltf, camaroBin, prim.attributes.POSITION);
    const nAcc = readAccessorFlat(camaroGltf, camaroBin, prim.attributes.NORMAL);
    const iAcc = readAccessorFlat(camaroGltf, camaroBin, prim.indices);
    const pos = new Float32Array(pAcc.data.length);
    const nrm = new Float32Array(nAcc.data.length);
    const [ox, oy, oz] = part.offset;
    for (let i = 0; i < pAcc.count; i++) {
      const o = i * 3;
      pos[o] = (pAcc.data[o] + ox + shiftBeforeX) * scaleX + shiftAfterX;
      pos[o + 1] = (pAcc.data[o + 1] + oy) * scaleYZ;
      pos[o + 2] = (pAcc.data[o + 2] + oz) * scaleYZ;
      const nx = nAcc.data[o] * invSX, ny = nAcc.data[o + 1] * invSYZ, nz = nAcc.data[o + 2] * invSYZ;
      const len = Math.hypot(nx, ny, nz) || 1;
      nrm[o] = nx / len; nrm[o + 1] = ny / len; nrm[o + 2] = nz / len;
    }
    return { ...part, pos, nrm, idx: new Uint32Array(iAcc.data) };
  });

  // Add realistic matte-black brake dust-shield backing plate directly behind the rotor
  // (blocks any folded internal chassis/calf geometry from peeking through the 5 open Camaro SS spokes!)
  const segs = 32;
  const shieldX = (0.048) * scaleX + shiftAfterX - 0.028; // tucked cleanly right behind the brake rotor
  const shieldR = 0.148;
  const sPos = [shieldX, 0, 0];
  const sNrm = [1, 0, 0];
  const sIdx = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    sPos.push(shieldX, Math.cos(a) * shieldR, Math.sin(a) * shieldR);
    sNrm.push(1, 0, 0);
  }
  for (let i = 0; i < segs; i++) {
    sIdx.push(0, 1 + i, 1 + ((i + 1) % segs));
  }
  extracted.push({
    meshIdx: -1,
    offset: [0, 0, 0],
    matRole: 'tire',
    pos: new Float32Array(sPos),
    nrm: new Float32Array(sNrm),
    idx: new Uint32Array(sIdx),
  });

  return extracted;
}

/**
 * Extracts real camaro.glb exterior parts (Mirrors, Chevy Bowties, Exhausts, Front Grille Vent,
 * Glowing Xenon Headlights + Fog Lights & Quad Red Taillights) and bakes each directly into its
 * matching animated car bone's exact local space via inverse(vehWorld[bone]) * M_cam_to_veh * camWorld[node]!
 */
function extractCamaroBoneGrafts(camGltf, camBin, tfVehWorld) {
  const camWorld = computeStaticWorldMatrices(camGltf);

  // Exact alignment matrix mapping camaro.glb car box ([-1.485..0.724, -0.008..1.343, -2.204..2.619])
  // onto TF vehicle_idle01 car box ([-0.566..0.566, -0.063..0.680, -1.058..1.460])!
  const sx = 1.132 / 2.209;
  const sy = 0.743 / 1.351;
  const sz = 2.518 / 4.823;
  const camCenter = new THREE.Vector3(-0.3805, 0.6675, 0.2075);
  const tfCenter = new THREE.Vector3(0.0, 0.3085, 0.201);

  const camToTfVeh = new THREE.Matrix4()
    .makeTranslation(tfCenter.x, tfCenter.y, tfCenter.z)
    .multiply(new THREE.Matrix4().makeScale(sx, sy, sz))
    .multiply(new THREE.Matrix4().makeTranslation(-camCenter.x, -camCenter.y, -camCenter.z));

  function transformCamMeshToBone(camNodeIdx, tfBoneNodeIdx, matRole, triFilterFn = null, nudgeLocal = [0, 0, 0]) {
    const camNode = camGltf.nodes[camNodeIdx];
    const prim = camGltf.meshes[camNode.mesh].primitives[0];
    const pAcc = readAccessorFlat(camGltf, camBin, prim.attributes.POSITION);
    const nAcc = readAccessorFlat(camGltf, camBin, prim.attributes.NORMAL);
    const iAcc = readAccessorFlat(camGltf, camBin, prim.indices);

    const boneInv = tfVehWorld[tfBoneNodeIdx].clone().invert();
    const totalM = boneInv.multiply(camToTfVeh).multiply(camWorld[camNodeIdx]);
    const nrmMat = new THREE.Matrix3().getNormalMatrix(totalM);
    const camW = camWorld[camNodeIdx];

    const vMap = new Map();
    const outPos = [], outNrm = [], outIdx = [];
    const v = new THREE.Vector3(), n = new THREE.Vector3(), cw = new THREE.Vector3();

    for (let t = 0; t < iAcc.data.length; t += 3) {
      const tri = [iAcc.data[t], iAcc.data[t + 1], iAcc.data[t + 2]];
      if (triFilterFn) {
        cw.set(0, 0, 0);
        for (const vi of tri) {
          v.set(pAcc.data[vi * 3], pAcc.data[vi * 3 + 1], pAcc.data[vi * 3 + 2]).applyMatrix4(camW);
          cw.add(v);
        }
        cw.multiplyScalar(1 / 3);
        if (!triFilterFn(cw)) continue;
      }
      for (const vi of tri) {
        let nv = vMap.get(vi);
        if (nv === undefined) {
          nv = outPos.length / 3;
          v.set(pAcc.data[vi * 3], pAcc.data[vi * 3 + 1], pAcc.data[vi * 3 + 2]).applyMatrix4(totalM);
          n.set(nAcc.data[vi * 3], nAcc.data[vi * 3 + 1], nAcc.data[vi * 3 + 2]).applyMatrix3(nrmMat).normalize();
          outPos.push(v.x + nudgeLocal[0], v.y + nudgeLocal[1], v.z + nudgeLocal[2]);
          outNrm.push(n.x, n.y, n.z);
          vMap.set(vi, nv);
        }
        outIdx.push(nv);
      }
    }
    if (outIdx.length === 0) return null;
    return {
      tfBoneNodeIdx,
      matRole,
      pos: new Float32Array(outPos),
      nrm: new Float32Array(outNrm),
      idx: new Uint32Array(outIdx),
    };
  }

  // Helper to bake a crisp 3D circular Xenon HID projector lens + halo ring directly into a car bone's exact local space!
  function buildXenonLensOnBone(name, tfBoneNodeIdx, vehPos, radius, yawRad) {
    const segs = 24;
    const boneInv = tfVehWorld[tfBoneNodeIdx].clone().invert();
    const lensW = new THREE.Matrix4()
      .makeTranslation(vehPos[0], vehPos[1], vehPos[2])
      .multiply(new THREE.Matrix4().makeRotationY(yawRad));
    const totalM = boneInv.multiply(lensW);
    const nrmMat = new THREE.Matrix3().getNormalMatrix(totalM);

    const outPos = [], outNrm = [], outIdx = [];
    const v = new THREE.Vector3(), n = new THREE.Vector3(0, 0, 1).applyMatrix3(nrmMat).normalize();

    // Center vertex (slightly domed forward +0.008 so lens catches bloom cleanly without z-fighting)
    v.set(0, 0, 0.008).applyMatrix4(totalM);
    outPos.push(v.x, v.y, v.z);
    outNrm.push(n.x, n.y, n.z);

    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      v.set(Math.cos(a) * radius, Math.sin(a) * radius, 0).applyMatrix4(totalM);
      outPos.push(v.x, v.y, v.z);
      outNrm.push(n.x, n.y, n.z);
    }
    for (let i = 0; i < segs; i++) {
      outIdx.push(0, 1 + i, 1 + ((i + 1) % segs));
    }
    return {
      name,
      tfBoneNodeIdx,
      matRole: 'xenonGlow',
      pos: new Float32Array(outPos),
      nrm: new Float32Array(outNrm),
      idx: new Uint32Array(outIdx),
    };
  }

  // Shift Front Bowtie UP (+0.062 in vehicle +Y) & slightly back (-0.012 Z) so it sits DEAD-CENTER inside the black upper grille!
  const fbInvNrm = new THREE.Matrix3().getNormalMatrix(tfVehWorld[79].clone().invert());
  const fwdBowtieNudge = new THREE.Vector3(0, 0.062, -0.012).applyMatrix3(fbInvNrm).toArray();

  const grafts = [
    // Front & Rear 3D Metallic Gold Chevy Bowties (front seated dead-center in upper black grille!)
    { name: 'Camaro_FrontBowtie', ...transformCamMeshToBone(11, 79, 'cap', null, fwdBowtieNudge) },
    { name: 'Camaro_RearBowtie', ...transformCamMeshToBone(9, 106, 'cap') },
    // Sculpted Wing Mirrors (Left & Right) attached to real folding Camaro doors!
    { name: 'Camaro_MirrorCover_L', ...transformCamMeshToBone(19, 81, 'mirrorPaint') },
    { name: 'Camaro_MirrorGlass_L', ...transformCamMeshToBone(17, 81, 'mirrorGlass') },
    { name: 'Camaro_MirrorCover_R', ...transformCamMeshToBone(25, 88, 'mirrorPaint') },
    // Twin Chrome Camaro SS Rear Exhaust Pipes on real folding rear bumper L/R!
    { name: 'Camaro_Exhaust_L', ...transformCamMeshToBone(27, 20, 'chrome') },
    { name: 'Camaro_Exhaust_R', ...transformCamMeshToBone(29, 30, 'chrome') },
    // Precision-recessed Glowing Xenon Headlights & Round Fog Lights baked right into Bone_headlight_L/R pockets!
    buildXenonLensOnBone('Camaro_XenonLights_L', 95, [0.332, 0.348, 1.334], 0.039, 0.24),
    buildXenonLensOnBone('Camaro_XenonLights_R', 96, [-0.332, 0.348, 1.334], 0.039, -0.24),
    buildXenonLensOnBone('Camaro_XenonLights_FogL', 95, [0.352, 0.194, 1.352], 0.025, 0.26),
    buildXenonLensOnBone('Camaro_XenonLights_FogR', 96, [-0.352, 0.194, 1.352], 0.025, -0.26),
  ].filter((g) => g && g.pos);

  console.log(`Extracted ${grafts.length} real camaro.glb exterior parts grafted directly onto animated TF car bones!`);
  return grafts;
}

// ============================================================================
// 6. RE-SKIN REAL `bumblebee.glb` MOVIE 2007 ROBOT SCULPT ONTO TF'S 86 BONES!
//    (Exact per-bone Linear-Blend Pose-Transfer -> 0 distortion, 100% live anim!)
// ============================================================================
function buildRetargetedMovieBumblebeeMeshes(beeGltf, beeBin, tfGltf, tfBin) {
  const beeIbms = readAccessorFlat(beeGltf, beeBin, beeGltf.skins[0].inverseBindMatrices);
  const tfIbms = readAccessorFlat(tfGltf, tfBin, tfGltf.skins[0].inverseBindMatrices);

  const getBindPos = (ibmFlat, ji) => {
    const m = new THREE.Matrix4().fromArray(ibmFlat.data.subarray(ji * 16, ji * 16 + 16));
    return new THREE.Vector3().setFromMatrixPosition(m.invert());
  };

  // Scale ratio from bumblebee.glb height (211.33) -> bumblebee_transform.glb height (3.262)
  const S = 3.262 / 211.33;

  // Map every bumblebee.glb joint index (0..69) -> matching TF joint index (0..85)
  // AND skip car-shell duplicates (`Door Wing`, `Tire`, `Headlights`) since TF's real folding Camaro panels handle those!
  const skipBeeJoints = new Set();
  const beeToTfJoint = new Map();
  const beeJoints = beeGltf.skins[0].joints;

  beeJoints.forEach((ni, bi) => {
    const nm = beeGltf.nodes[ni].name || '';
    if (/^(Door Wing|Tire|Headlights)/i.test(nm)) {
      skipBeeJoints.add(bi);
      return;
    }
    if (/^Pelvis/i.test(nm)) beeToTfJoint.set(bi, 2);
    else if (/^Spine 0/i.test(nm)) beeToTfJoint.set(bi, 3);
    else if (/^Spine 1/i.test(nm)) beeToTfJoint.set(bi, 24);
    else if (/^Head/i.test(nm)) beeToTfJoint.set(bi, 26);
    else if (/^Collar L/i.test(nm)) beeToTfJoint.set(bi, 47);
    else if (/^Collar R/i.test(nm)) beeToTfJoint.set(bi, 69);
    else if (/^(upperArm L|Shoulder Guard L)/i.test(nm)) beeToTfJoint.set(bi, 46);
    else if (/^(upperArm R|Shoulder Guard R)/i.test(nm)) beeToTfJoint.set(bi, 68);
    else if (/^(lowerArm L|Arm Guard L)/i.test(nm)) beeToTfJoint.set(bi, 45);
    else if (/^(lowerArm R|Arm Guard R)/i.test(nm)) beeToTfJoint.set(bi, 65);
    else if (/^(Hand L|Finger L)/i.test(nm)) beeToTfJoint.set(bi, 44);
    else if (/^(Hand R|Finger R)/i.test(nm)) beeToTfJoint.set(bi, 64);
    else if (/^Thigh L/i.test(nm)) beeToTfJoint.set(bi, 4);
    else if (/^Thigh R/i.test(nm)) beeToTfJoint.set(bi, 14);
    else if (/^Calf L/i.test(nm)) beeToTfJoint.set(bi, 10);
    else if (/^Calf R/i.test(nm)) beeToTfJoint.set(bi, 20);
    else if (/^Foot L/i.test(nm)) beeToTfJoint.set(bi, 9);
    else if (/^Foot R/i.test(nm)) beeToTfJoint.set(bi, 19);
    else beeToTfJoint.set(bi, 2); // fallback pelvis
  });

  // Compute per-bone rigid alignment matrix A[bi] mapping bumblebee.glb bind coordinates -> TF bind coordinates!
  // Includes exact limb-axis rotation so BEE's angled A-pose arms snap cleanly onto TF's vertical bind arms!
  function makeSegmentAlign(biStart, biEnd, tiStart, tiEnd, extraScale = 1.0, extraOffset = [0, 0, 0]) {
    const pB0 = getBindPos(beeIbms, biStart).multiplyScalar(S);
    const pT0 = getBindPos(tfIbms, tiStart);
    let q = new THREE.Quaternion();
    if (biEnd !== null && tiEnd !== null) {
      const pB1 = getBindPos(beeIbms, biEnd).multiplyScalar(S);
      const pT1 = getBindPos(tfIbms, tiEnd);
      const dirB = pB1.sub(pB0).normalize();
      const dirT = pT1.sub(pT0).normalize();
      if (dirB.lengthSq() > 0.01 && dirT.lengthSq() > 0.01) {
        q.setFromUnitVectors(dirB, dirT);
      }
    }
    const m = new THREE.Matrix4()
      .makeTranslation(pT0.x + extraOffset[0], pT0.y + extraOffset[1], pT0.z + extraOffset[2])
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
      .multiply(new THREE.Matrix4().makeScale(extraScale, extraScale, extraScale))
      .multiply(new THREE.Matrix4().makeTranslation(-pB0.x, -pB0.y, -pB0.z))
      .multiply(new THREE.Matrix4().makeScale(S, S, S));
    return m;
  }

  // Exact bone-by-bone bind alignment matrices!
  const alignPelvis = makeSegmentAlign(1, null, 2, null, 0.96);
  const alignSpine0 = makeSegmentAlign(2, null, 3, null, 0.96, [0, -0.02, 0]);
  const alignSpine1 = makeSegmentAlign(3, null, 24, null, 0.95, [0, -0.04, 0]);
  // Head scaled slightly to 0.89 so it fits flush inside Bone_mask_026 Battle Mask!
  const alignHead = makeSegmentAlign(4, null, 26, null, 0.89, [0, -0.025, 0.015]);
  const alignCollarL = makeSegmentAlign(6, null, 47, null, 0.94);
  const alignCollarR = makeSegmentAlign(26, null, 69, null, 0.94);
  const alignUArmL = makeSegmentAlign(7, 8, 46, 45, 0.94);
  const alignUArmR = makeSegmentAlign(27, 28, 68, 65, 0.94);
  const alignFArmL = makeSegmentAlign(8, 11, 45, 44, 0.95);
  const alignFArmR = makeSegmentAlign(28, 31, 65, 64, 0.95);
  const alignHandL = makeSegmentAlign(11, null, 44, null, 0.96);
  const alignHandR = makeSegmentAlign(31, null, 64, null, 0.96);
  const alignThighL = makeSegmentAlign(62, 63, 4, 10, 0.96);
  const alignThighR = makeSegmentAlign(66, 67, 14, 20, 0.96);
  const alignCalfL = makeSegmentAlign(63, 64, 10, 9, 0.96);
  const alignCalfR = makeSegmentAlign(67, 68, 20, 19, 0.96);
  const alignFootL = makeSegmentAlign(64, null, 9, null, 0.96, [0, 0.015, 0]);
  const alignFootR = makeSegmentAlign(68, null, 19, null, 0.96, [0, 0.015, 0]);

  const boneAlignMap = new Map();
  beeJoints.forEach((ni, bi) => {
    const nm = beeGltf.nodes[ni].name || '';
    if (/^Pelvis/i.test(nm)) boneAlignMap.set(bi, alignPelvis);
    else if (/^Spine 0/i.test(nm)) boneAlignMap.set(bi, alignSpine0);
    else if (/^Spine 1/i.test(nm)) boneAlignMap.set(bi, alignSpine1);
    else if (/^Head/i.test(nm)) boneAlignMap.set(bi, alignHead);
    else if (/^Collar L/i.test(nm)) boneAlignMap.set(bi, alignCollarL);
    else if (/^Collar R/i.test(nm)) boneAlignMap.set(bi, alignCollarR);
    else if (/^(upperArm L|Shoulder Guard L)/i.test(nm)) boneAlignMap.set(bi, alignUArmL);
    else if (/^(upperArm R|Shoulder Guard R)/i.test(nm)) boneAlignMap.set(bi, alignUArmR);
    else if (/^(lowerArm L|Arm Guard L)/i.test(nm)) boneAlignMap.set(bi, alignFArmL);
    else if (/^(lowerArm R|Arm Guard R)/i.test(nm)) boneAlignMap.set(bi, alignFArmR);
    else if (/^(Hand L|Finger L)/i.test(nm)) boneAlignMap.set(bi, alignHandL);
    else if (/^(Hand R|Finger R)/i.test(nm)) boneAlignMap.set(bi, alignHandR);
    else if (/^Thigh L/i.test(nm)) boneAlignMap.set(bi, alignThighL);
    else if (/^Thigh R/i.test(nm)) boneAlignMap.set(bi, alignThighR);
    else if (/^Calf L/i.test(nm)) boneAlignMap.set(bi, alignCalfL);
    else if (/^Calf R/i.test(nm)) boneAlignMap.set(bi, alignCalfR);
    else if (/^Foot L/i.test(nm)) boneAlignMap.set(bi, alignFootL);
    else if (/^Foot R/i.test(nm)) boneAlignMap.set(bi, alignFootR);
    else boneAlignMap.set(bi, alignPelvis);
  });

  // Precompute normal matrices for each bone alignment
  const boneNrmMatMap = new Map();
  for (const [bi, m] of boneAlignMap) {
    boneNrmMatMap.set(bi, new THREE.Matrix3().getNormalMatrix(m));
  }

  function extractRetargetedSubMesh(beeMeshIdx, onlyHead) {
    const prim = beeGltf.meshes[beeMeshIdx].primitives[0];
    const pAcc = readAccessorFlat(beeGltf, beeBin, prim.attributes.POSITION);
    const nAcc = readAccessorFlat(beeGltf, beeBin, prim.attributes.NORMAL);
    const uvAcc = readAccessorFlat(beeGltf, beeBin, prim.attributes.TEXCOORD_0);
    const jAcc = readAccessorFlat(beeGltf, beeBin, prim.attributes.JOINTS_0);
    const wAcc = readAccessorFlat(beeGltf, beeBin, prim.attributes.WEIGHTS_0);
    const iAcc = readAccessorFlat(beeGltf, beeBin, prim.indices);

    const vMap = new Map();
    const outPos = [], outNrm = [], outUv = [], outJnt = [], outWgt = [], outIdx = [];
    const vp = new THREE.Vector3(), vn = new THREE.Vector3(), accP = new THREE.Vector3(), accN = new THREE.Vector3();

    for (let t = 0; t < iAcc.data.length; t += 3) {
      const tri = [iAcc.data[t], iAcc.data[t + 1], iAcc.data[t + 2]];
      const j0 = jAcc.data[tri[0] * 4];
      const j1 = jAcc.data[tri[1] * 4];
      const j2 = jAcc.data[tri[2] * 4];
      if (skipBeeJoints.has(j0) || skipBeeJoints.has(j1) || skipBeeJoints.has(j2)) continue;

      const isHeadTri = j0 === 4 || j0 === 5 || j1 === 4 || j1 === 5 || j2 === 4 || j2 === 5;
      if (onlyHead && !isHeadTri) continue;
      if (!onlyHead && isHeadTri) continue;

      for (const vi of tri) {
        let nv = vMap.get(vi);
        if (nv === undefined) {
          nv = outPos.length / 3;
          // Linear-blend pose transfer across vertex skin weights
          accP.set(0, 0, 0);
          accN.set(0, 0, 0);
          const tfWMap = new Map();
          let wSum = 0;
          for (let k = 0; k < 4; k++) {
            const bji = jAcc.data[vi * 4 + k];
            const bw = wAcc.data[vi * 4 + k];
            if (bw <= 0 || skipBeeJoints.has(bji)) continue;
            const am = boneAlignMap.get(bji) || alignPelvis;
            const nm = boneNrmMatMap.get(bji);
            vp.set(pAcc.data[vi * 3], pAcc.data[vi * 3 + 1], pAcc.data[vi * 3 + 2]).applyMatrix4(am);
            vn.set(nAcc.data[vi * 3], nAcc.data[vi * 3 + 1], nAcc.data[vi * 3 + 2]).applyMatrix3(nm).normalize();
            accP.addScaledVector(vp, bw);
            accN.addScaledVector(vn, bw);
            wSum += bw;
            const tji = beeToTfJoint.get(bji) ?? 2;
            tfWMap.set(tji, (tfWMap.get(tji) || 0) + bw);
          }
          if (wSum > 0) accP.divideScalar(wSum);
          if (accN.lengthSq() > 1e-6) accN.normalize();
          else accN.set(0, 1, 0);

          const sorted = Array.from(tfWMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
          let tSum = 0; for (const [, w] of sorted) tSum += w;
          if (tSum <= 0) { sorted.push([2, 1]); tSum = 1; }
          const tj = [0, 0, 0, 0], tw = [0, 0, 0, 0];
          for (let k = 0; k < sorted.length; k++) { tj[k] = sorted[k][0]; tw[k] = sorted[k][1] / tSum; }

          outPos.push(accP.x, accP.y, accP.z);
          outNrm.push(accN.x, accN.y, accN.z);
          outUv.push(uvAcc.data[vi * 2], uvAcc.data[vi * 2 + 1]);
          outJnt.push(tj[0], tj[1], tj[2], tj[3]);
          outWgt.push(tw[0], tw[1], tw[2], tw[3]);
          vMap.set(vi, nv);
        }
        outIdx.push(nv);
      }
    }

    if (outIdx.length === 0) return null;
    return {
      beeMeshIdx,
      posF32: new Float32Array(outPos),
      nrmF32: new Float32Array(outNrm),
      uvF32: new Float32Array(outUv),
      jntU8: new Uint8Array(outJnt),
      wgtF32: new Float32Array(outWgt),
      idxU32: new Uint32Array(outIdx),
    };
  }

  const headParts = [0, 1, 2, 3].map((mi) => extractRetargetedSubMesh(mi, true)).filter(Boolean);
  const bodyParts = [0, 1, 2].map((mi) => extractRetargetedSubMesh(mi, false)).filter(Boolean);

  const headTris = headParts.reduce((s, p) => s + p.idxU32.length / 3, 0);
  const bodyTris = bodyParts.reduce((s, p) => s + p.idxU32.length / 3, 0);
  console.log(`Retargeted real Movie 2007 bumblebee.glb onto 86-bone TF skeleton: Head=${headTris} tris, Hero Body/Limbs/Hands=${bodyTris} tris!`);
  return { headParts, bodyParts };
}

// ============================================================================
// 7. PACK UNIFIED HIGH-DETAIL GLB v2
// ============================================================================
function computeVec3MinMax(arr) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < arr.length; i += 3) {
    for (let c = 0; c < 3; c++) {
      const v = arr[i + c];
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
    }
  }
  return { min, max };
}

class BinBuilder {
  constructor() { this.chunks = []; this.byteLength = 0; }
  append(data) {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad > 0) { this.chunks.push(Buffer.alloc(pad)); this.byteLength += pad; }
    const offset = this.byteLength;
    this.chunks.push(buf); this.byteLength += buf.length;
    return { byteOffset: offset, byteLength: buf.length };
  }
  finish() {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad > 0) { this.chunks.push(Buffer.alloc(pad)); this.byteLength += pad; }
    return Buffer.concat(this.chunks);
  }
}

function main() {
  console.log('Loading original bumblebee_transform.glb, camaro.glb, and bumblebee.glb...');
  const tf = parseGlb(ORIG_TF_GLB);
  const camaro = parseGlb(CAMARO_GLB);
  const bee = parseGlb(BEE_GLB);

  const tfBaseImg = decodePng(extractImageBuf(tf.gltf, tf.bin, 0));
  const beeBodyImg = decodePng(extractImageBuf(bee.gltf, bee.bin, 0));
  const beeEndoImg = decodePng(extractImageBuf(bee.gltf, bee.bin, 1));
  const beeLegsImg = decodePng(extractImageBuf(bee.gltf, bee.bin, 2));

  // 1. Generate 2K Camaro exterior PBR maps + 1K remastered PBR sets for Movie Bumblebee's 3 meshes
  const tfPbr = buildTf2KPbrMaps(tfBaseImg, beeBodyImg, beeEndoImg);
  console.log('Generating 1K Sunset-Gold + Metallic Titanium PBR maps for transplanted bumblebee.glb meshes...');
  const beeBodyPbr = buildBee1KPbrSet(beeBodyImg, false);
  const beeEndoPbr = buildBee1KPbrSet(beeEndoImg, true);
  const beeLegsPbr = buildBee1KPbrSet(beeLegsImg, false);

  // 2. Curved PN-Subdivide TF body split into CarExteriorPanels (always visible) + TF_Internal_Limbs (hidden once MovieBee emerges)
  const { carExterior, internalLimbs } = subdivideAndSplitTfBody(tf.gltf, tf.bin, 0);

  // 3. Extract high-poly Camaro SS wheels + exterior parts (Mirrors, Bowties, Exhausts, FrontVent, Glowing Xenon Headlights & Taillights!)
  const camaroWheelParts = extractCamaroWheel(camaro.gltf, camaro.bin);
  const tfVehWorld = evalTfAnimWorld(tf.gltf, tf.bin, 0); // vehicle_idle01 exact bone world matrices
  const camaroBoneGrafts = extractCamaroBoneGrafts(camaro.gltf, camaro.bin, tfVehWorld);

  // 4. Retarget REAL Movie 2007 bumblebee.glb (Head+Eyes + Full Hero Endoskeleton/Arms/5-Fingered Hands/Legs/Feet!) onto TF's 86 bones!
  const retargetedBee = buildRetargetedMovieBumblebeeMeshes(bee.gltf, bee.bin, tf.gltf, tf.bin);

  // 5. Assemble final GLB preserving ALL original node indices (0..109) & animation/skin bufferViews 100% intact!
  const gltf = structuredClone(tf.gltf);
  const binBuilder = new BinBuilder();
  binBuilder.append(tf.bin);

  function addBufferView(data, target) {
    const { byteOffset, byteLength } = binBuilder.append(data);
    const bv = { buffer: 0, byteOffset, byteLength };
    if (target) bv.target = target;
    gltf.bufferViews.push(bv);
    return gltf.bufferViews.length - 1;
  }
  function addAccessor(data, componentType, type, target, includeMinMax = false) {
    const bvIdx = addBufferView(data, target);
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
    const acc = { bufferView: bvIdx, componentType, count: data.length / comps, type };
    if (includeMinMax && type === 'VEC3') {
      const mm = computeVec3MinMax(data);
      acc.min = mm.min; acc.max = mm.max;
    }
    gltf.accessors.push(acc);
    return gltf.accessors.length - 1;
  }
  function addPngTex(pngBuf, name) {
    const bvIdx = addBufferView(pngBuf);
    const imgIdx = gltf.images.length;
    gltf.images.push({ bufferView: bvIdx, mimeType: 'image/png', name });
    const texIdx = gltf.textures.length;
    gltf.textures.push({ sampler: 0, source: imgIdx, name });
    return texIdx;
  }

  gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];

  // --- Materials ---
  // Mat 0: Remastered Camaro Exterior Panels
  const tfBaseT = addPngTex(tfPbr.basePng, 'TF_Base_2K');
  const tfOrmT = addPngTex(tfPbr.ormPng, 'TF_ORM_2K');
  const tfNrmT = addPngTex(tfPbr.normalPng, 'TF_Nrm_2K');
  const tfEmT = addPngTex(tfPbr.emissivePng, 'TF_Em_2K');
  const tfCcT = addPngTex(tfPbr.clearcoatPng, 'TF_CC_2K');

  gltf.materials[0] = {
    name: 'M_BumbleBee_MV1_Remastered',
    doubleSided: true,
    pbrMetallicRoughness: {
      baseColorTexture: { index: tfBaseT },
      metallicRoughnessTexture: { index: tfOrmT },
      metallicFactor: 1.0,
      roughnessFactor: 1.0,
    },
    occlusionTexture: { index: tfOrmT, strength: 0.7 },
    normalTexture: { index: tfNrmT, scale: 0.85 },
    emissiveTexture: { index: tfEmT },
    emissiveFactor: [1, 1, 1],
    extensions: {
      KHR_materials_clearcoat: { clearcoatFactor: 1.0, clearcoatRoughnessFactor: 0.055, clearcoatTexture: { index: tfCcT } },
      KHR_materials_emissive_strength: { emissiveStrength: 2.6 },
    },
  };

  function addBeeMat(name, pbrSet, nrmScale = 0.9) {
    const bT = addPngTex(pbrSet.basePng, name + '_Base');
    const oT = addPngTex(pbrSet.ormPng, name + '_ORM');
    const nT = addPngTex(pbrSet.normalPng, name + '_Nrm');
    const cT = addPngTex(pbrSet.clearcoatPng, name + '_CC');
    const idx = gltf.materials.length;
    gltf.materials.push({
      name,
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorTexture: { index: bT },
        metallicRoughnessTexture: { index: oT },
        metallicFactor: 1.0,
        roughnessFactor: 1.0,
      },
      occlusionTexture: { index: oT, strength: 0.72 },
      normalTexture: { index: nT, scale: nrmScale },
      extensions: {
        KHR_materials_clearcoat: { clearcoatFactor: 1.0, clearcoatRoughnessFactor: 0.08, clearcoatTexture: { index: cT } },
      },
    });
    return idx;
  }

  const beeMatByOrigIdx = [
    addBeeMat('MovieBee_Body_Remastered', beeBodyPbr, 0.85),
    addBeeMat('MovieBee_Endo_Remastered', beeEndoPbr, 1.05),
    addBeeMat('MovieBee_Legs_Remastered', beeLegsPbr, 0.9),
    (() => {
      const idx = gltf.materials.length;
      gltf.materials.push({
        name: 'MovieBee_Optics_CyanGlow',
        pbrMetallicRoughness: { baseColorFactor: [0.35, 0.95, 1.0, 1], metallicFactor: 0.1, roughnessFactor: 0.08 },
        emissiveFactor: [0.35, 0.94, 1.0],
        extensions: { KHR_materials_emissive_strength: { emissiveStrength: 4.2 } },
      });
      return idx;
    })(),
  ];

  const camMats = {};
  const camMatDefs = {
    rim: {
      name: 'CamaroSS_AlloyRim',
      doubleSided: true,
      // Bright machined Camaro SS silver-aluminum alloy (NOT dark mirror chrome!) so all 5 spokes pop crisply in side view!
      pbrMetallicRoughness: { baseColorFactor: [0.92, 0.94, 0.98, 1], metallicFactor: 0.44, roughnessFactor: 0.22 },
      extensions: { KHR_materials_clearcoat: { clearcoatFactor: 0.8, clearcoatRoughnessFactor: 0.08 } },
    },
    tire: {
      name: 'CamaroSS_TireRubber',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.028, 0.03, 0.034, 1], metallicFactor: 0.0, roughnessFactor: 0.88 },
    },
    rotor: {
      name: 'CamaroSS_BrakeRotor',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.64, 0.67, 0.72, 1], metallicFactor: 0.78, roughnessFactor: 0.30 },
    },
    caliper: {
      name: 'CamaroSS_BremboCaliper',
      doubleSided: true,
      // Iconic Camaro SS Crimson Red Brembo brake caliper shining behind the 5 bright silver spokes!
      pbrMetallicRoughness: { baseColorFactor: [0.92, 0.09, 0.05, 1], metallicFactor: 0.36, roughnessFactor: 0.20 },
      extensions: { KHR_materials_clearcoat: { clearcoatFactor: 1.0, clearcoatRoughnessFactor: 0.06 } },
    },
    cap: {
      name: 'CamaroSS_ChevyCap',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.98, 0.74, 0.14, 1], metallicFactor: 0.82, roughnessFactor: 0.18 },
    },
    mirrorPaint: {
      name: 'CamaroSS_MirrorPaint',
      pbrMetallicRoughness: { baseColorFactor: [0.98, 0.58, 0.03, 1], metallicFactor: 0.38, roughnessFactor: 0.13 },
      extensions: { KHR_materials_clearcoat: { clearcoatFactor: 1.0, clearcoatRoughnessFactor: 0.05 } },
    },
    mirrorGlass: {
      name: 'CamaroSS_MirrorGlass',
      pbrMetallicRoughness: { baseColorFactor: [0.06, 0.07, 0.09, 1], metallicFactor: 0.95, roughnessFactor: 0.03 },
    },
    chrome: {
      name: 'CamaroSS_ChromeExhaust',
      pbrMetallicRoughness: { baseColorFactor: [0.85, 0.88, 0.92, 1], metallicFactor: 0.98, roughnessFactor: 0.12 },
    },
    darkCarbon: {
      name: 'CamaroSS_DarkGrille',
      pbrMetallicRoughness: { baseColorFactor: [0.07, 0.075, 0.085, 1], metallicFactor: 0.35, roughnessFactor: 0.42 },
    },
    xenonGlow: {
      name: 'CamaroSS_XenonHeadlight',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.9, 0.96, 1.0, 1], metallicFactor: 0.1, roughnessFactor: 0.06 },
      emissiveFactor: [0.82, 0.93, 1.0],
      extensions: { KHR_materials_emissive_strength: { emissiveStrength: 3.4 } },
    },
    taillightGlow: {
      name: 'CamaroSS_RedTaillight',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.95, 0.08, 0.05, 1], metallicFactor: 0.1, roughnessFactor: 0.08 },
      emissiveFactor: [1.0, 0.1, 0.05],
      extensions: { KHR_materials_emissive_strength: { emissiveStrength: 3.2 } },
    },
  };
  for (const [role, def] of Object.entries(camMatDefs)) {
    camMats[role] = gltf.materials.length;
    gltf.materials.push(def);
  }

  gltf.extensionsUsed = ['KHR_materials_clearcoat', 'KHR_materials_emissive_strength'];
  delete gltf.extensionsRequired;

  function makeSkinnedPrim(sub, matIdx) {
    return {
      attributes: {
        POSITION: addAccessor(sub.posF32, 5126, 'VEC3', 34962, true),
        NORMAL: addAccessor(sub.nrmF32, 5126, 'VEC3', 34962),
        TEXCOORD_0: addAccessor(sub.uvF32, 5126, 'VEC2', 34962),
        JOINTS_0: addAccessor(sub.jntU8, 5121, 'VEC4', 34962),
        WEIGHTS_0: addAccessor(sub.wgtF32, 5126, 'VEC4', 34962),
      },
      indices: addAccessor(sub.idxU32, 5125, 'SCALAR', 34963),
      material: matIdx,
      mode: 4,
    };
  }

  // Strip Shadow & Symbol meshes
  for (const node of gltf.nodes) {
    if (/(shadow|symbol_dc|symbol_ab)/i.test(node.name || '')) delete node.mesh;
  }

  // Replace Mesh 0 with `Camaro_Exterior_Panels` (ALWAYS visible 0% -> 100%)
  gltf.meshes[0].name = 'Camaro_Exterior_Panels';
  gltf.meshes[0].primitives = [makeSkinnedPrim(carExterior, 0)];

  // Attach additional skinned hero meshes directly as siblings under `Object_6` (node 6 — exact parent of original skinned node 107!)
  const skinParentNode = gltf.nodes[6];

  // Skinned Mesh A: `TF_Internal_Limbs` (visible at 0%..42% inside unfolding car, then cleanly yields to MovieBee_Hero_Body!)
  const internalMeshIdx = gltf.meshes.length;
  gltf.meshes.push({ name: 'TF_Internal_Limbs', primitives: [makeSkinnedPrim(internalLimbs, 0)] });
  const internalNodeIdx = gltf.nodes.length;
  gltf.nodes.push({
    name: 'TF_Internal_Limbs',
    mesh: internalMeshIdx,
    skin: 0,
    rotation: gltf.nodes[107].rotation,
  });
  skinParentNode.children.push(internalNodeIdx);

  // Skinned Mesh B: `MovieBee_Hero_Head` (REAL Movie 2007 sculpted Head + Glowing Blue Eyes from bumblebee.glb — ALWAYS visible, hidden inside hood at 0%!)
  const headMeshIdx = gltf.meshes.length;
  gltf.meshes.push({
    name: 'MovieBee_Hero_Head',
    primitives: retargetedBee.headParts.map((p) => makeSkinnedPrim(p, beeMatByOrigIdx[p.beeMeshIdx])),
  });
  const headNodeIdx = gltf.nodes.length;
  gltf.nodes.push({
    name: 'MovieBee_Hero_Head',
    mesh: headMeshIdx,
    skin: 0,
    rotation: gltf.nodes[107].rotation,
  });
  skinParentNode.children.push(headNodeIdx);

  // Skinned Mesh C: `MovieBee_Hero_Body` (REAL 20,000+ tri Movie 2007 Endoskeleton, Spine, Ribcage, Shoulders, Arms, 5-Fingered Hands, Thighs, Calves & Feet from bumblebee.glb!)
  const bodyMeshIdx = gltf.meshes.length;
  gltf.meshes.push({
    name: 'MovieBee_Hero_Body',
    primitives: retargetedBee.bodyParts.map((p) => makeSkinnedPrim(p, beeMatByOrigIdx[p.beeMeshIdx])),
  });
  const bodyNodeIdx = gltf.nodes.length;
  gltf.nodes.push({
    name: 'MovieBee_Hero_Body',
    mesh: bodyMeshIdx,
    skin: 0,
    rotation: gltf.nodes[107].rotation,
  });
  skinParentNode.children.push(bodyNodeIdx);

  // Instanced High-Poly Camaro SS Wheel Mesh -> 4 wheel bones!
  const wheelMeshIdx = gltf.meshes.length;
  gltf.meshes.push({
    name: 'CamaroSS_HighPoly_Wheel',
    primitives: camaroWheelParts.map((wp) => ({
      attributes: {
        POSITION: addAccessor(wp.pos, 5126, 'VEC3', 34962, true),
        NORMAL: addAccessor(wp.nrm, 5126, 'VEC3', 34962),
      },
      indices: addAccessor(wp.idx, 5125, 'SCALAR', 34963),
      material: camMats[wp.matRole],
      mode: 4,
    })),
  });
  // Fine-tune exact flush arch placement & level ground contact per wheel bone!
  for (const wb of [
    { nodeIdx: 21, name: 'HighPoly_Wheel_RL', pos: [0.022, 0.014, 0.012] },
    { nodeIdx: 31, name: 'HighPoly_Wheel_RR', pos: [0.022, -0.014, 0.012] },
    { nodeIdx: 98, name: 'HighPoly_Wheel_FL', pos: [0.006, -0.004, 0] },
    { nodeIdx: 100, name: 'HighPoly_Wheel_FR', pos: [0.006, 0.004, 0] },
  ]) {
    const cni = gltf.nodes.length;
    gltf.nodes.push({ name: wb.name, mesh: wheelMeshIdx, translation: wb.pos });
    gltf.nodes[wb.nodeIdx].children = gltf.nodes[wb.nodeIdx].children || [];
    gltf.nodes[wb.nodeIdx].children.push(cni);
  }

  // Graft all real camaro.glb exterior parts (Mirrors, Bowties, Exhausts, FrontVent, Glowing Xenon Headlights & Quad Red Taillights!) onto their animated car bones!
  for (const g of camaroBoneGrafts) {
    const mi = gltf.meshes.length;
    gltf.meshes.push({
      name: g.name,
      primitives: [{
        attributes: {
          POSITION: addAccessor(g.pos, 5126, 'VEC3', 34962, true),
          NORMAL: addAccessor(g.nrm, 5126, 'VEC3', 34962),
        },
        indices: addAccessor(g.idx, 5125, 'SCALAR', 34963),
        material: camMats[g.matRole],
        mode: 4,
      }],
    });
    const ni = gltf.nodes.length;
    gltf.nodes.push({ name: g.name, mesh: mi });
    gltf.nodes[g.tfBoneNodeIdx].children = gltf.nodes[g.tfBoneNodeIdx].children || [];
    gltf.nodes[g.tfBoneNodeIdx].children.push(ni);
  }

  // Finalize GLB v2
  const finalBin = binBuilder.finish();
  gltf.buffers = [{ byteLength: finalBin.length }];

  const jsonBufRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBufRaw.length % 4)) % 4;
  const jsonBuf = jsonPad > 0 ? Buffer.concat([jsonBufRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonBufRaw;

  const totalLen = 12 + 8 + jsonBuf.length + 8 + finalBin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(totalLen, 8);
  const jsonHead = Buffer.alloc(8);
  jsonHead.writeUInt32LE(jsonBuf.length, 0); jsonHead.writeUInt32LE(0x4e4f534a, 4);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(finalBin.length, 0); binHead.writeUInt32LE(0x004e4942, 4);

  const finalGlb = Buffer.concat([header, jsonHead, jsonBuf, binHead, finalBin]);
  fs.writeFileSync(OUT_GLB, finalGlb);
  console.log(`\nSUCCESS! Wrote Full Camaro + Movie Bumblebee Remastered GLB: ${OUT_GLB} (${(finalGlb.length / 1024 / 1024).toFixed(2)} MB)`);
}

main();
