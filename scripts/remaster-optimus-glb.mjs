#!/usr/bin/env node
/**
 * Hyper-Detailed Photorealistic Movie-Grade PBR Remaster for Optimus Prime (`optimus_transform.glb`).
 * Calibrated directly against BOTH the 4-view Freightliner FLA Truck reference sheet
 * AND all 4 high-res Bumblebee (2018) / ROTB Optimus Prime Robot turnaround photos (Front, 3/4, Side, Back):
 *
 *   - 3x3 Unsharp Mask sharpening + 1.55x Normal Map relief boost for crisp rivets, seams & bolts
 *   - True Sobel Edge-Detection metallic silver micro-chipping along painted crimson & cobalt panel edges
 *   - Deepened crevice AO darkening inside panel lines, vents & mechanical joints
 *   - Bright satin brushed titanium-steel thighs, hip blocks, pelvis & back armor (#8d96a3..#b2bbc8)
 *     contrasted sharply against oiled dark carbon-gunmetal endoskeleton (#20242c)
 *   - Oiled gunmetal-titanium mechanical hands/fists with silver knuckle edge wear (replacing blue fists)
 *   - Gleaming brushed stainless chrome shoulder smokestacks & perforated heatshields
 *   - Bright satin white-silver shoulder bands & razor-sharp Autobot shoulder crests
 *   - Deep automotive crimson clearcoat armor & deep industrial metallic cobalt-navy lower legs/helmet
 *   - Matte vulcanized charcoal rubber tires (roughness 0.88) + bright Alcoa mirror-chrome rims (metal 0.95)
 *   - Deep smoked mirror-gloss windshields & chest glass (`boli`)
 *   - Piercing luminous electric-cyan Autobot optical lenses (`eye_eye_0` + `qingtianzhu_tou`, strength 4.6)
 *   - Glowing cyan-white Matrix of Leadership core + glowing warm-white Freightliner headlights
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BACKUP_DIR = path.resolve('scripts', '.glb-backups');
const OUT_RAW_GLB = path.resolve('public', 'models', 'optimus_transform.glb');

// ============================================================================
// 1. ZERO-DEPENDENCY LOSSLESS PNG CODEC (Node built-in zlib, supports 1/2/4/8-bit)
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
  const pa = Math.abs(p - a),
    pb = Math.abs(p - b),
    pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(buf) {
  let width = 0,
    height = 0,
    bitDepth = 0,
    colorType = 0,
    palette = null;
  const idats = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idats.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8 && bitDepth !== 1 && bitDepth !== 2 && bitDepth !== 4) {
    throw new Error(`Unsupported PNG bitDepth=${bitDepth}`);
  }
  const raw = zlib.inflateSync(Buffer.concat(idats));
  if (bitDepth < 8) {
    const rowBytes = Math.ceil((width * bitDepth) / 8);
    const recon = new Uint8Array(height * rowBytes);
    let rOff = 0;
    for (let y = 0; y < height; y++) {
      const filter = raw[rOff++];
      const rowStart = y * rowBytes;
      for (let x = 0; x < rowBytes; x++) {
        const val = raw[rOff++];
        const a = x >= 1 ? recon[rowStart + x - 1] : 0;
        const b = y > 0 ? recon[rowStart - rowBytes + x] : 0;
        const c = x >= 1 && y > 0 ? recon[rowStart - rowBytes + x - 1] : 0;
        let out = val;
        if (filter === 1) out = (val + a) & 0xff;
        else if (filter === 2) out = (val + b) & 0xff;
        else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff;
        else if (filter === 4) out = (val + paethPredictor(a, b, c)) & 0xff;
        recon[rowStart + x] = out;
      }
    }
    const rgba = new Uint8Array(width * height * 4);
    const mask = (1 << bitDepth) - 1;
    const perByte = 8 / bitDepth;
    for (let y = 0; y < height; y++) {
      const rowStart = y * rowBytes;
      for (let x = 0; x < width; x++) {
        const byte = recon[rowStart + Math.floor(x / perByte)];
        const shift = 8 - bitDepth * ((x % perByte) + 1);
        const idxVal = (byte >>> shift) & mask;
        const o = (y * width + x) * 4;
        if (colorType === 3 && palette) {
          const pi = idxVal * 3;
          rgba[o] = palette[pi];
          rgba[o + 1] = palette[pi + 1];
          rgba[o + 2] = palette[pi + 2];
          rgba[o + 3] = 255;
        } else {
          const g = Math.round((idxVal / mask) * 255);
          rgba[o] = rgba[o + 1] = rgba[o + 2] = g;
          rgba[o + 3] = 255;
        }
      }
    }
    return { width, height, data: rgba };
  }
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
      rgba[o] = recon[o];
      rgba[o + 1] = recon[o + 1];
      rgba[o + 2] = recon[o + 2];
      rgba[o + 3] = recon[o + 3];
    } else if (colorType === 2) {
      const s = i * 3;
      rgba[o] = recon[s];
      rgba[o + 1] = recon[s + 1];
      rgba[o + 2] = recon[s + 2];
      rgba[o + 3] = 255;
    } else if (colorType === 3 && palette) {
      const pi = recon[i] * 3;
      rgba[o] = palette[pi];
      rgba[o + 1] = palette[pi + 1];
      rgba[o + 2] = palette[pi + 2];
      rgba[o + 3] = 255;
    } else if (colorType === 4) {
      const s = i * 2;
      rgba[o] = rgba[o + 1] = rgba[o + 2] = recon[s];
      rgba[o + 3] = recon[s + 1];
    } else {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = recon[i];
      rgba[o + 3] = 255;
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
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ============================================================================
// 2. IMAGE PROCESSING KERNELS (UNSHARP, SOBEL EDGE WEAR, NORMAL BOOST, GRAIN)
// ============================================================================
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function hash2d(x, y) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function brushedGrain(x, y, scaleX = 0.08, scaleY = 1.0) {
  const gx = Math.floor(x * scaleX);
  const gy = Math.floor(y * scaleY);
  return (hash2d(gx, gy) - 0.5) * 2;
}

function microScratchNoise(x, y) {
  // Multi-scale anisotropic scratch texture for authentic ILM battle-worn metal edge chipping
  const a = hash2d(Math.floor(x * 0.35), Math.floor(y * 0.35));
  const b = hash2d(Math.floor(x * 0.14), Math.floor(y * 0.65));
  return a * 0.6 + b * 0.4;
}

function rgbToHsv(r, g, b) {
  const rn = r / 255,
    gn = g / 255,
    bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  return { h, s, v: max };
}

function sharpenRgbaToRgb(rgba, width, height, amount = 0.62) {
  const out = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < height - 1 ? y + 1 : height - 1;
    for (let x = 0; x < width; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < width - 1 ? x + 1 : width - 1;
      const cIdx = (y * width + x) * 4;
      const lIdx = (y * width + xm) * 4;
      const rIdx = (y * width + xp) * 4;
      const uIdx = (ym * width + x) * 4;
      const dIdx = (yp * width + x) * 4;
      const oIdx = (y * width + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        const c = rgba[cIdx + ch];
        const avg =
          (rgba[lIdx + ch] + rgba[rIdx + ch] + rgba[uIdx + ch] + rgba[dIdx + ch]) * 0.25;
        out[oIdx + ch] = clamp255(c + (c - avg) * amount);
      }
    }
  }
  return out;
}

/**
 * Computes a Sobel edge-energy map (0..1) from sharp baseColor + optional normal map
 * so painted armor panel edges receive realistic bare brushed-aluminum battle wear!
 */
function computeEdgeMap(rgb, normRgba, width, height) {
  const edge = new Float32Array(width * height);
  const lumAt = (x, y) => {
    const p = (y * width + x) * 3;
    return (rgb[p] * 0.3 + rgb[p + 1] * 0.59 + rgb[p + 2] * 0.11) / 255;
  };
  const hasNorm = Boolean(normRgba && normRgba.length === width * height * 4);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const gx =
        -lumAt(x - 1, y - 1) +
        lumAt(x + 1, y - 1) -
        2 * lumAt(x - 1, y) +
        2 * lumAt(x + 1, y) -
        lumAt(x - 1, y + 1) +
        lumAt(x + 1, y + 1);
      const gy =
        -lumAt(x - 1, y - 1) -
        2 * lumAt(x, y - 1) -
        lumAt(x + 1, y - 1) +
        lumAt(x - 1, y + 1) +
        2 * lumAt(x, y + 1) +
        lumAt(x + 1, y + 1);
      let e = Math.hypot(gx, gy);
      if (hasNorm) {
        const nIdx = (y * width + x) * 4;
        const nx = (normRgba[nIdx] / 255) * 2 - 1;
        const ny = (normRgba[nIdx + 1] / 255) * 2 - 1;
        // Steep normal bevel ridges also receive subtle metallic highlight wear!
        e = Math.max(e, Math.hypot(nx, ny) * 0.85);
      }
      edge[y * width + x] = clamp01(e);
    }
  }
  return edge;
}

function boostNormalMap(rgba, width, height, strength = 1.55) {
  const out = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const s = i * 4;
    const o = i * 3;
    let nx = (rgba[s] / 255) * 2 - 1;
    let ny = (rgba[s + 1] / 255) * 2 - 1;
    let nz = (rgba[s + 2] / 255) * 2 - 1;
    nx *= strength;
    ny *= strength;
    const len = Math.hypot(nx, ny, Math.max(0.05, nz)) || 1;
    nx /= len;
    ny /= len;
    nz = Math.max(0.05, nz) / len;
    out[o] = clamp255((nx * 0.5 + 0.5) * 255);
    out[o + 1] = clamp255((ny * 0.5 + 0.5) * 255);
    out[o + 2] = clamp255((nz * 0.5 + 0.5) * 255);
  }
  return out;
}

function blendEdgeChip(r, g, b, rough, metal, edgeVal, x, y, strength = 0.55) {
  if (edgeVal < 0.24) return { r, g, b, rough, metal };
  const n = microScratchNoise(x, y);
  const chip = clamp01(((edgeVal - 0.24) / 0.45) * (0.45 + n * 0.85) * strength);
  if (chip <= 0.04) return { r, g, b, rough, metal };
  // Bare brushed aluminum/steel paint-chip glints along beveled armor seams!
  return {
    r: clamp255(r + (206 - r) * chip),
    g: clamp255(g + (212 - g) * chip),
    b: clamp255(b + (222 - b) * chip),
    rough: rough + (0.22 - rough) * chip,
    metal: metal + (0.9 - metal) * chip,
  };
}

function deepenCreviceAo(r, g, b, origAo) {
  const aoN = origAo / 255;
  const darkened = aoN < 0.78 ? Math.pow(aoN / 0.78, 1.55) * 0.78 : aoN;
  const mult = 0.62 + 0.38 * darkened;
  return {
    r: clamp255(r * mult),
    g: clamp255(g * mult),
    b: clamp255(b * mult),
    ao: clamp255(darkened * 255),
  };
}

// Shared rich movie crimson, royal-cobalt, bright brushed titanium & oiled gunmetal shaders
function gradeMovieCrimson(r, g, b, lum, grain) {
  const shade = clamp01(r / 255);
  const edgeTint = clamp01((g + b) / 360);
  const rr = 18 + Math.pow(shade, 1.15) * 176 + edgeTint * 48 + grain * 4;
  const gg = 4 + Math.pow(shade, 1.32) * 20 + edgeTint * 52 + grain * 2;
  const bb = 5 + Math.pow(shade, 1.32) * 24 + edgeTint * 54 + grain * 2;
  if (lum > 185 && g > 140 && b > 140) {
    return [clamp255(r * 0.92), clamp255(g * 0.92), clamp255(b * 0.94)];
  }
  return [clamp255(rr), clamp255(gg), clamp255(bb)];
}

function gradeMovieCobalt(r, g, b, grain) {
  const shade = clamp01(b / 255);
  const edgeWear = clamp01(r / 170);
  const rr = 10 + Math.pow(shade, 1.24) * 22 + edgeWear * 38 + grain * 3;
  const gg = 24 + Math.pow(shade, 1.18) * 56 + edgeWear * 42 + grain * 3;
  const bb = 50 + Math.pow(shade, 1.1) * 116 + edgeWear * 36 + grain * 4;
  return [clamp255(rr), clamp255(gg), clamp255(bb)];
}

// Brighter brushed satin titanium-steel for Thighs, Hip Blocks, Pelvis & Back Plates (matches all 4 Robot photos!)
function gradeSatinTitaniumArmor(lum, grain) {
  const t = clamp01(lum / 255);
  const base = 74 + Math.pow(t, 1.05) * 118 + grain * 8;
  return [clamp255(base * 0.96), clamp255(base * 0.98), clamp255(base * 1.03)];
}

// Dark oiled carbon-gunmetal for intricate inner skeleton, spine, biceps, fingers & actuators
function gradeDarkOiledGunmetal(lum, grain) {
  const t = clamp01(lum / 255);
  const base = 22 + Math.pow(t, 1.25) * 92 + grain * 6;
  return [clamp255(base * 0.95), clamp255(base * 0.98), clamp255(base * 1.05)];
}

// Gleaming brushed stainless chrome / pearl-aluminum for smokestacks, shoulder stripe, fuel tanks & faceplate
function gradeSatinAluminum(lum, grain) {
  const t = clamp01(lum / 255);
  const base = 76 + Math.pow(t, 0.9) * 158 + grain * 6;
  return [clamp255(base * 0.97), clamp255(base * 0.99), clamp255(base * 1.02)];
}

// ============================================================================
// 3. LOAD ORIGINAL UNTOUCHED OPTIMUS GLB & REMASTER EVERY TEXTURE & MATERIAL
// ============================================================================
const backups = fs
  .readdirSync(BACKUP_DIR)
  .filter((f) => f.startsWith('optimus_transform_') && f.endsWith('.glb'))
  .sort();
if (backups.length === 0) {
  console.error('Không tìm thấy bản gốc trong scripts/.glb-backups/');
  process.exit(1);
}
const origPath = path.join(BACKUP_DIR, backups[0]);
console.log('Reading untouched original GLB:', origPath);

const origBuf = fs.readFileSync(origPath);
const jsonLen = origBuf.readUInt32LE(12);
const gltf = JSON.parse(origBuf.toString('utf8', 20, 20 + jsonLen));
const binChunkStart = 20 + jsonLen;
const binLen = origBuf.readUInt32LE(binChunkStart);
const origBin = origBuf.subarray(binChunkStart + 8, binChunkStart + 8 + binLen);

function getImgBuffer(imgIdx) {
  const img = gltf.images[imgIdx];
  const bv = gltf.bufferViews[img.bufferView];
  const off = bv.byteOffset || 0;
  return origBin.subarray(off, off + bv.byteLength);
}

const replacedImages = new Map();
const appendedImages = [];

function addNewTextureFromPng(name, pngBuf) {
  const imgIdx = gltf.images.length + appendedImages.length;
  appendedImages.push({ name, buf: pngBuf });
  const texIdx = gltf.textures.length;
  gltf.textures.push({ sampler: 0, source: imgIdx });
  return texIdx;
}

function getMatImg(mat, slot) {
  const pbr = mat.pbrMetallicRoughness || {};
  let texInfo = null;
  if (slot === 'base') texInfo = pbr.baseColorTexture;
  else if (slot === 'mr') texInfo = pbr.metallicRoughnessTexture;
  else if (slot === 'normal') texInfo = mat.normalTexture;
  if (!texInfo) return null;
  return gltf.textures[texInfo.index]?.source ?? null;
}

const extSet = new Set(gltf.extensionsUsed || []);
extSet.add('KHR_materials_clearcoat');
extSet.add('KHR_materials_emissive_strength');
extSet.delete('KHR_materials_specular');
gltf.extensionsUsed = Array.from(extSet);

function processMaterial(matIdx, config) {
  const mat = gltf.materials[matIdx];
  const pbr = (mat.pbrMetallicRoughness = mat.pbrMetallicRoughness || {});
  const baseImgIdx = getMatImg(mat, 'base');
  const mrImgIdx = getMatImg(mat, 'mr');
  const normImgIdx = getMatImg(mat, 'normal');

  console.log(`Remastering Mat[${matIdx}] "${mat.name}"...`);

  if (mat.extensions) {
    delete mat.extensions.KHR_materials_specular;
  }

  let normDec = null;
  if (normImgIdx !== null) {
    normDec = decodePng(getImgBuffer(normImgIdx));
    if (!replacedImages.has(normImgIdx) && config.normalBoost) {
      const nSharp = boostNormalMap(normDec.data, normDec.width, normDec.height, config.normalBoost);
      replacedImages.set(normImgIdx, encodePngRgb(normDec.width, normDec.height, nSharp));
    }
  }

  if (baseImgIdx !== null && config.remasterPixels) {
    const baseDec = decodePng(getImgBuffer(baseImgIdx));
    const { width: w, height: h } = baseDec;
    const sharpRgb = sharpenRgbaToRgb(baseDec.data, w, h, config.sharpen ?? 0.62);
    const edgeMap = config.edgeWear
      ? computeEdgeMap(
          sharpRgb,
          normDec && normDec.width === w && normDec.height === h ? normDec.data : null,
          w,
          h
        )
      : null;

    let origMrDec = null;
    if (mrImgIdx !== null) {
      origMrDec = decodePng(getImgBuffer(mrImgIdx));
    }

    const outBase = new Uint8Array(w * h * 3);
    const outOrm = new Uint8Array(w * h * 3);
    const outEmissive = config.hasEmissive ? new Uint8Array(w * h * 3) : null;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const p3 = idx * 3;
        const r = sharpRgb[p3];
        const g = sharpRgb[p3 + 1];
        const b = sharpRgb[p3 + 2];

        let origAo = 255;
        if (origMrDec && origMrDec.width === w && origMrDec.height === h) {
          origAo = origMrDec.data[idx * 4];
        }
        const edgeVal = edgeMap ? edgeMap[idx] : 0;

        const res = config.remasterPixels(x, y, w, h, r, g, b, origAo, edgeVal);
        outBase[p3] = res.r;
        outBase[p3 + 1] = res.g;
        outBase[p3 + 2] = res.b;

        outOrm[p3] = clamp255(res.ao ?? origAo);
        outOrm[p3 + 1] = clamp255((res.rough ?? 0.32) * 255);
        outOrm[p3 + 2] = clamp255((res.metal ?? 0.5) * 255);

        if (outEmissive && res.emR !== undefined) {
          outEmissive[p3] = clamp255(res.emR);
          outEmissive[p3 + 1] = clamp255(res.emG);
          outEmissive[p3 + 2] = clamp255(res.emB);
        }
      }
    }

    replacedImages.set(baseImgIdx, encodePngRgb(w, h, outBase));

    const ormPng = encodePngRgb(w, h, outOrm);
    if (mrImgIdx !== null && !config.forceNewOrm) {
      replacedImages.set(mrImgIdx, ormPng);
    } else {
      const newOrmTex = addNewTextureFromPng(`${mat.name}_orm`, ormPng);
      pbr.metallicRoughnessTexture = { index: newOrmTex };
      mat.occlusionTexture = { index: newOrmTex, strength: 0.88 };
    }
    if (mat.occlusionTexture) {
      mat.occlusionTexture.strength = config.aoStrength ?? 0.88;
    }

    pbr.metallicFactor = 1.0;
    pbr.roughnessFactor = 1.0;

    if (outEmissive) {
      const emTex = addNewTextureFromPng(`${mat.name}_emissive`, encodePngRgb(w, h, outEmissive));
      mat.emissiveTexture = { index: emTex };
      mat.emissiveFactor = [1, 1, 1];
      mat.extensions = mat.extensions || {};
      mat.extensions.KHR_materials_emissive_strength = {
        emissiveStrength: config.emissiveStrength ?? 2.4,
      };
    }
  }

  if (config.clearcoat !== undefined) {
    mat.extensions = mat.extensions || {};
    mat.extensions.KHR_materials_clearcoat = {
      clearcoatFactor: config.clearcoat,
      clearcoatRoughnessFactor: config.clearcoatRough ?? 0.1,
    };
  }
  if (config.postMaterial) {
    config.postMaterial(mat, pbr);
  }
}

// --- MAT 0: qingtianzhu_nengyuanbao01 (Matrix of Leadership Housing & Crystal!) ---
processMaterial(0, {
  sharpen: 0.5,
  normalBoost: 1.4,
  hasEmissive: true,
  emissiveStrength: 3.0,
  clearcoat: 0.45,
  clearcoatRough: 0.14,
  remasterPixels: (x, y, _w, _h, r, g, b, origAo) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const { s } = rgbToHsv(r, g, b);
    const grain = brushedGrain(x, y, 0.14, 1.0);
    if ((r > 165 && g > 65 && b < 75) || (r > 130 && b > 140 && g < 70)) {
      return {
        r: 120,
        g: 234,
        b: 255,
        ao: 255,
        rough: 0.12,
        metal: 0.2,
        emR: 110,
        emG: 230,
        emB: 255,
      };
    }
    if (lum > 145 && s < 0.35) {
      const [nr, ng, nb] = gradeSatinAluminum(lum, grain);
      return { r: nr, g: ng, b: nb, ao: origAo, rough: 0.2, metal: 0.9 };
    }
    const [nr, ng, nb] = gradeDarkOiledGunmetal(lum, grain);
    return { r: nr, g: ng, b: nb, ao: origAo, rough: 0.34, metal: 0.86 };
  },
});

// --- MAT 1: qingtianzhu_nengyuanbao02 (Matrix Inner Spark Crystal) ---
processMaterial(1, {
  postMaterial: (mat, pbr) => {
    pbr.baseColorFactor = [0.45, 0.94, 1.0, 1.0];
    pbr.metallicFactor = 0.15;
    pbr.roughnessFactor = 0.12;
    mat.emissiveFactor = [0.35, 0.88, 1.0];
    mat.extensions = mat.extensions || {};
    mat.extensions.KHR_materials_emissive_strength = { emissiveStrength: 3.4 };
  },
});

// --- MAT 2: qingtianzhu_shenti (Robot Torso, Chest, Hip Blocks, Pelvis & Back Thrusters) ---
processMaterial(2, {
  sharpen: 0.68,
  normalBoost: 1.55,
  edgeWear: true,
  clearcoat: 0.72,
  clearcoatRough: 0.12,
  remasterPixels: (x, y, _w, _h, r, g, b, origAo, edgeVal) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const { s } = rgbToHsv(r, g, b);
    const grain = brushedGrain(x, y, 0.09, 1.0);
    if (lum < 10) return { r, g, b, ao: origAo, rough: 0.5, metal: 0.5 };

    // Red torso/chest/back armor + authentic silver battle-wear edge chipping!
    if (r > g + 30 && r > b + 30 && s > 0.32) {
      const [cr, cg, cb] = gradeMovieCrimson(r, g, b, lum, grain);
      const chipped = blendEdgeChip(cr, cg, cb, 0.23, 0.48, edgeVal, x, y, 0.55);
      const aoed = deepenCreviceAo(chipped.r, chipped.g, chipped.b, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: chipped.rough, metal: chipped.metal };
    }

    // Blue pelvis/chest accent -> deep metallic cobalt-navy + edge chipping
    if (b > r + 24 && b > g + 10 && s > 0.26) {
      const [cr, cg, cb] = gradeMovieCobalt(r, g, b, grain);
      const chipped = blendEdgeChip(cr, cg, cb, 0.24, 0.54, edgeVal, x, y, 0.5);
      const aoed = deepenCreviceAo(chipped.r, chipped.g, chipped.b, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: chipped.rough, metal: chipped.metal };
    }

    // Bright satin titanium hip blocks, waist armor & back spine plates (high-contrast against dark endo!)
    if (lum > 118) {
      const [nr, ng, nb] = gradeSatinTitaniumArmor(lum, grain);
      const chipped = blendEdgeChip(nr, ng, nb, 0.28, 0.72, edgeVal, x, y, 0.35);
      const aoed = deepenCreviceAo(chipped.r, chipped.g, chipped.b, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: chipped.rough, metal: chipped.metal };
    }

    // Intricate dark oiled carbon-gunmetal abdomen pistons, waist joints & back thrusters
    const [nr, ng, nb] = gradeDarkOiledGunmetal(lum, grain);
    const aoed = deepenCreviceAo(nr, ng, nb, origAo);
    return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.34, metal: 0.86 };
  },
});

// --- MAT 3: qingtianzhu_tui (Robot Thighs, Knees, Shins & Steel-Toed Feet) ---
processMaterial(3, {
  sharpen: 0.68,
  normalBoost: 1.58,
  edgeWear: true,
  clearcoat: 0.68,
  clearcoatRough: 0.12,
  remasterPixels: (x, y, _w, _h, r, g, b, origAo, edgeVal) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const { s } = rgbToHsv(r, g, b);
    const grain = brushedGrain(x, y, 0.11, 1.0);
    if (lum < 10) return { r, g, b, ao: origAo, rough: 0.5, metal: 0.5 };

    // Deep royal-navy metallic lower leg/shin armor + crisp silver battle-wear chipping (Images 1-4!)
    if (b > r + 22 && b > g + 8 && s > 0.24) {
      const [cr, cg, cb] = gradeMovieCobalt(r, g, b, grain);
      const chipped = blendEdgeChip(cr, cg, cb, 0.24, 0.54, edgeVal, x, y, 0.6);
      const aoed = deepenCreviceAo(chipped.r, chipped.g, chipped.b, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: chipped.rough, metal: chipped.metal };
    }

    // Bright satin brushed titanium-silver thighs, knee side blocks & back leg armor (Images 1-4!)
    if (lum > 116) {
      const [nr, ng, nb] = gradeSatinTitaniumArmor(lum, grain);
      const chipped = blendEdgeChip(nr, ng, nb, 0.28, 0.72, edgeVal, x, y, 0.38);
      const aoed = deepenCreviceAo(chipped.r, chipped.g, chipped.b, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: chipped.rough, metal: chipped.metal };
    }

    // Dark oiled carbon-gunmetal inner leg pistons, shin ribbed radiator grilles & ankle frame
    const [nr, ng, nb] = gradeDarkOiledGunmetal(lum, grain);
    const aoed = deepenCreviceAo(nr, ng, nb, origAo);
    return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.34, metal: 0.86 };
  },
});

// --- MAT 4: qingtianzhu_shoubi (Robot Shoulders, Autobot Crest, Chrome Stacks, Forearms & GUNMETAL HANDS!) ---
processMaterial(4, {
  sharpen: 0.7,
  normalBoost: 1.56,
  edgeWear: true,
  clearcoat: 0.72,
  clearcoatRough: 0.12,
  remasterPixels: (x, y, w, h, r, g, b, origAo, edgeVal) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const { s } = rgbToHsv(r, g, b);
    const grain = brushedGrain(x, y, 0.11, 1.0);
    if (lum < 10) return { r, g, b, ao: origAo, rough: 0.5, metal: 0.5 };

    // Red shoulder & forearm armor + realistic bare-steel edge chipping!
    if (r > g + 30 && r > b + 30 && s > 0.32) {
      const [cr, cg, cb] = gradeMovieCrimson(r, g, b, lum, grain);
      const chipped = blendEdgeChip(cr, cg, cb, 0.23, 0.48, edgeVal, x, y, 0.58);
      const aoed = deepenCreviceAo(chipped.r, chipped.g, chipped.b, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: chipped.rough, metal: chipped.metal };
    }

    // HANDS & FINGERS (previously blue on bottom-right of shoubi UV) -> Articulated Oiled Gunmetal Steel (Images 1-4!)
    if (b > r + 20 && b > g + 6 && s > 0.22) {
      const [nr, ng, nb] = gradeDarkOiledGunmetal(lum * 1.15, grain);
      const chipped = blendEdgeChip(nr, ng, nb, 0.3, 0.86, edgeVal, x, y, 0.48);
      const aoed = deepenCreviceAo(chipped.r, chipped.g, chipped.b, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: chipped.rough, metal: chipped.metal };
    }

    // Perforated Smokestack Heatshield on shoulder (lower-left-center UV: x 0.20..0.43, y 0.70..0.94) -> Bright Brushed Chrome!
    if (x > w * 0.2 && x < w * 0.43 && y > h * 0.7 && y < h * 0.94 && lum > 55) {
      const [nr, ng, nb] = gradeSatinAluminum(Math.min(255, lum * 1.25), grain);
      const aoed = deepenCreviceAo(nr, ng, nb, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.2, metal: 0.9 };
    }

    // Bright Crisp Satin White-Silver Autobot Shoulder Crest & Horizontal Shoulder Band (lower half UV, Images 2 & 3!)
    if (y > h * 0.55 && lum > 138 && s < 0.16) {
      const [nr, ng, nb] = gradeSatinAluminum(Math.min(255, lum * 1.1), grain);
      const aoed = deepenCreviceAo(nr, ng, nb, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.24, metal: 0.58 };
    }

    // Upper-arm silver trim plates vs dark oiled carbon-gunmetal bicep/elbow actuators
    if (lum > 142) {
      const [nr, ng, nb] = gradeSatinTitaniumArmor(lum, grain);
      const aoed = deepenCreviceAo(nr, ng, nb, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.28, metal: 0.78 };
    }
    const [nr, ng, nb] = gradeDarkOiledGunmetal(lum, grain);
    const aoed = deepenCreviceAo(nr, ng, nb, origAo);
    return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.34, metal: 0.88 };
  },
});

// --- MAT 5: metal (Mechanical Inner Skeleton & Spine Greebles) ---
processMaterial(5, {
  sharpen: 0.68,
  normalBoost: 1.55,
  remasterPixels: (x, y, _w, _h, r, g, b, origAo) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const grain = brushedGrain(x, y, 0.14, 1.0);
    const [nr, ng, nb] =
      lum > 135 ? gradeSatinTitaniumArmor(lum, grain) : gradeDarkOiledGunmetal(lum, grain);
    const aoed = deepenCreviceAo(nr, ng, nb, origAo);
    return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.31, metal: 0.88 };
  },
});

// --- MAT 6: qingtianzhu_tou (Optimus Head: Metallic Cobalt Helmet, Brushed Silver Faceplate & Bright Cyan Optics!) ---
processMaterial(6, {
  sharpen: 0.65,
  normalBoost: 1.48,
  edgeWear: true,
  hasEmissive: true,
  emissiveStrength: 3.4,
  clearcoat: 0.74,
  clearcoatRough: 0.1,
  remasterPixels: (x, y, _w, _h, r, g, b, origAo, edgeVal) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const { s } = rgbToHsv(r, g, b);
    const grain = brushedGrain(x, y, 0.15, 1.0);
    if (lum < 10) return { r, g, b, ao: origAo, rough: 0.5, metal: 0.5 };
    // Luminous electric-cyan Autobot eye backing
    if (r > g + 42 && r > b + 42 && s > 0.4) {
      return {
        r: 95,
        g: 240,
        b: 255,
        ao: 255,
        rough: 0.08,
        metal: 0.1,
        emR: 78,
        emG: 232,
        emB: 255,
      };
    }
    // Deep metallic cobalt-navy helmet & ear antennae + crisp micro edge-wear
    if (b > r + 22 && b > g + 8 && s > 0.24) {
      const [cr, cg, cb] = gradeMovieCobalt(r, g, b, grain);
      const chipped = blendEdgeChip(cr, cg, cb, 0.22, 0.6, edgeVal, x, y, 0.45);
      const aoed = deepenCreviceAo(chipped.r, chipped.g, chipped.b, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: chipped.rough, metal: chipped.metal };
    }
    // Bright gleaming brushed satin titanium faceplate & forehead crest
    if (lum > 140) {
      const [nr, ng, nb] = gradeSatinAluminum(lum, grain);
      const aoed = deepenCreviceAo(nr, ng, nb, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.22, metal: 0.84 };
    }
    const [nr, ng, nb] = gradeDarkOiledGunmetal(lum, grain);
    const aoed = deepenCreviceAo(nr, ng, nb, origAo);
    return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.3, metal: 0.86 };
  },
});

// --- MAT 7 & 10: cheshen & cheshen_0 (Truck Rear Blue Chassis, Polished Aluminum Fuel Tanks, Fifth Wheel) ---
processMaterial(7, {
  sharpen: 0.62,
  normalBoost: 1.5,
  edgeWear: true,
  clearcoat: 0.68,
  clearcoatRough: 0.13,
  remasterPixels: (x, y, _w, _h, r, g, b, origAo, edgeVal) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const { s } = rgbToHsv(r, g, b);
    const grain = brushedGrain(x, y, 0.1, 1.0);
    if (lum < 10) return { r, g, b, ao: origAo, rough: 0.5, metal: 0.5 };
    if (b > r + 22 && b > g + 8 && s > 0.24) {
      const [cr, cg, cb] = gradeMovieCobalt(r, g, b, grain);
      const chipped = blendEdgeChip(cr, cg, cb, 0.24, 0.48, edgeVal, x, y, 0.42);
      return { r: chipped.r, g: chipped.g, b: chipped.b, ao: origAo, rough: chipped.rough, metal: chipped.metal };
    }
    if (r > 175 && g > 125 && b < 85) {
      return { r: 235, g: 158, b: 28, ao: 255, rough: 0.18, metal: 0.2 };
    }
    if (lum > 148 && s < 0.18) {
      const [nr, ng, nb] = gradeSatinAluminum(lum, grain);
      return { r: nr, g: ng, b: nb, ao: origAo, rough: 0.2, metal: 0.92 };
    }
    const [nr, ng, nb] = gradeDarkOiledGunmetal(lum, grain);
    return { r: nr, g: ng, b: nb, ao: origAo, rough: 0.38, metal: 0.82 };
  },
});

{
  const m7 = gltf.materials[7];
  const m10 = gltf.materials[10];
  m10.pbrMetallicRoughness.metallicRoughnessTexture = {
    ...m7.pbrMetallicRoughness.metallicRoughnessTexture,
  };
  m10.pbrMetallicRoughness.metallicFactor = 1.0;
  m10.pbrMetallicRoughness.roughnessFactor = 1.0;
  m10.extensions = {
    KHR_materials_clearcoat: { clearcoatFactor: 0.68, clearcoatRoughnessFactor: 0.13 },
  };
}

// --- MAT 8: chetou (2048x2048 Truck Cab Red Enamel, Pearl-Silver Stripe, Freightliner Slatted Grille, Chrome Stacks & Headlights!) ---
processMaterial(8, {
  sharpen: 0.78,
  normalBoost: 1.8,
  edgeWear: true,
  hasEmissive: true,
  emissiveStrength: 2.05,
  clearcoat: 0.94,
  clearcoatRough: 0.05,
  remasterPixels: (x, y, w, h, r, g, b, origAo, edgeVal) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const { s } = rgbToHsv(r, g, b);
    const grain = brushedGrain(x, y, 0.08, 1.0);
    if (lum < 10) return { r, g, b, ao: origAo, rough: 0.5, metal: 0.5 };

    // 1. Replace coarse wireframe radiator grids with RAZOR-SHARP Horizontal Brushed-Chrome Freightliner Slats!
    const inGrilleBL = x >= 57 && x <= 341 && y >= 1393 && y <= 1603;
    const inGrilleBM = x >= 1340 && x <= 1433 && y >= 1466 && y <= 1602;
    const inGrilleTR = x >= 1540 && x <= 1739 && y >= 601 && y <= 861;
    if (inGrilleBL || inGrilleBM || inGrilleTR) {
      const pitch = inGrilleBM ? 7 : 9;
      const py = y % pitch;
      // Crisp horizontal chrome slat (top bright bevel -> mid brushed aluminum -> deep jet-black radiator core!)
      if (py < 2) {
        return { r: 246, g: 250, b: 255, ao: 255, rough: 0.13, metal: 0.92 };
      }
      if (py < 5) {
        const sl = clamp255(178 + grain * 10);
        return { r: sl, g: clamp255(sl * 1.02), b: clamp255(sl * 1.05), ao: 240, rough: 0.21, metal: 0.9 };
      }
      // Deep jet-black radiator core shadow between slats
      return { r: 9, g: 11, b: 14, ao: 75, rough: 0.72, metal: 0.38 };
    }

    // 2. Crisp glowing white-warm xenon Freightliner headlamps
    if (y < h * 0.24 && x > w * 0.45 && x < w * 0.78 && r > 150 && g > 120 && b < 85) {
      return {
        r: 255,
        g: 249,
        b: 236,
        ao: 255,
        rough: 0.08,
        metal: 0.1,
        emR: 255,
        emG: 242,
        emB: 212,
      };
    }

    // 3. Rich deep clearcoated Freightliner crimson enamel + fine Sobel edge-wear
    if (r > g + 30 && r > b + 30 && s > 0.32) {
      const [cr, cg, cb] = gradeMovieCrimson(r, g, b, lum, grain);
      const chipped = blendEdgeChip(cr, cg, cb, 0.16, 0.36, edgeVal, x, y, 0.36);
      const aoed = deepenCreviceAo(chipped.r, chipped.g, chipped.b, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: chipped.rough, metal: chipped.metal };
    }

    // 4. Gleaming brushed stainless chrome exhaust pipes & perforated smokestack heatshields
    if (x > w * 0.7 && y > h * 0.55 && lum > 58 && s < 0.16) {
      const [nr, ng, nb] = gradeSatinAluminum(Math.min(255, lum * 1.32), grain);
      const aoed = deepenCreviceAo(nr, ng, nb, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.16, metal: 0.92 };
    }

    // 5. Crisp bright brushed pearl-aluminum cab racing stripe & Autobot logo (gleaming metallic vs crimson!)
    if (lum > 164 && s < 0.16) {
      const [nr, ng, nb] = gradeSatinAluminum(Math.min(255, lum * 1.14), grain);
      const aoed = deepenCreviceAo(nr, ng, nb, origAo);
      return { r: aoed.r, g: aoed.g, b: aoed.b, ao: aoed.ao, rough: 0.19, metal: 0.72 };
    }

    // 6. Satin brushed chrome grille surround, bumper & steps
    if (lum > 136 && s < 0.16) {
      const [nr, ng, nb] = gradeSatinAluminum(Math.min(255, lum * 1.08), grain);
      return { r: nr, g: ng, b: nb, ao: origAo, rough: 0.18, metal: 0.88 };
    }

    const [nr, ng, nb] = gradeDarkOiledGunmetal(lum, grain);
    return { r: nr, g: ng, b: nb, ao: origAo, rough: 0.34, metal: 0.84 };
  },
});

// --- MAT 9: luntai (1024x1024 — Matte Deep-Lug Charcoal Rubber Tires + TRUE 10-Hole Alcoa Polished Chrome Rims!) ---
processMaterial(9, {
  sharpen: 0.78,
  normalBoost: 1.65,
  remasterPixels: (x, y, _w, _h, r, g, b, origAo) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const grain = brushedGrain(x, y, 0.18, 0.18);

    // Paint authentic 10-hole Alcoa Polished Chrome Truck Rim directly onto exact UV rim disc (cx=383, cy=641.5, R=194)!
    const rdx = x - 383;
    const rdy = y - 641.5;
    const rDist = Math.hypot(rdx, rdy);
    if (rDist <= 193) {
      const rn = rDist / 193;
      const ang = Math.atan2(rdy, rdx);
      const radialSheen = 0.88 + 0.12 * Math.cos(ang * 2 - 0.7);

      // Outer bead lip chrome highlight ring
      if (rn > 0.91) {
        const v = clamp255(212 * radialSheen + grain * 5);
        return { r: v, g: clamp255(v * 1.01), b: clamp255(v * 1.03), ao: 255, rough: 0.15, metal: 0.88 };
      }
      // Stepped deep-dish recessed shadow line
      if (rn > 0.84 && rn <= 0.875) {
        return { r: 78, g: 84, b: 92, ao: 170, rough: 0.28, metal: 0.85 };
      }

      // 10 authentic Alcoa circular ventilation hand-holes at r = 128 (rn ≈ 0.663)
      for (let k = 0; k < 10; k++) {
        const ha = (k / 10) * Math.PI * 2;
        const hd = Math.hypot(rdx - Math.cos(ha) * 128, rdy - Math.sin(ha) * 128);
        if (hd < 17.5) {
          return { r: 16, g: 18, b: 22, ao: 70, rough: 0.65, metal: 0.4 };
        }
        if (hd < 21) {
          return { r: 238, g: 243, b: 250, ao: 255, rough: 0.14, metal: 0.9 };
        }
      }

      // 10 gleaming 3D-shaded chrome lug nuts at r = 74 (rn ≈ 0.383)
      for (let k = 0; k < 10; k++) {
        const la = ((k + 0.5) / 10) * Math.PI * 2;
        const ld = Math.hypot(rdx - Math.cos(la) * 74, rdy - Math.sin(la) * 74);
        if (ld < 8.5) {
          return { r: 242, g: 246, b: 252, ao: 255, rough: 0.14, metal: 0.9 };
        }
        if (ld < 11.5) {
          return { r: 42, g: 46, b: 54, ao: 130, rough: 0.38, metal: 0.8 };
        }
      }

      // Center machined chrome axle hub flange (r < 50)
      if (rDist < 50) {
        if (rDist > 45) return { r: 48, g: 52, b: 60, ao: 150, rough: 0.35, metal: 0.82 };
        const dome = clamp255((182 + (1 - rDist / 50) * 68) * radialSheen);
        return { r: dome, g: clamp255(dome * 1.01), b: clamp255(dome * 1.03), ao: 255, rough: 0.14, metal: 0.88 };
      }

      // Main gleaming Alcoa brushed-chrome wheel dish face
      const dish = clamp255((204 + (1 - Math.abs(rn - 0.55)) * 38) * radialSheen + grain * 5);
      return { r: dish, g: clamp255(dish * 1.01), b: clamp255(dish * 1.03), ao: 255, rough: 0.17, metal: 0.82 };
    }

    if (lum < 8) return { r: 10, g: 11, b: 13, ao: 220, rough: 0.88, metal: 0.02 };
    // Remaining bright chrome hub/lug caps on right side of luntai UV
    if (lum >= 118) {
      const [nr, ng, nb] = gradeSatinAluminum(Math.min(255, lum * 1.14), grain);
      return { r: nr, g: ng, b: nb, ao: origAo, rough: 0.16, metal: 0.84 };
    }
    // Deep vulcanized matte charcoal rubber tire tread & sidewall (high-contrast tread lugs!)
    const rb = clamp255(15 + Math.pow(lum / 118, 1.08) * 46 + grain * 4);
    return {
      r: rb,
      g: clamp255(rb * 1.01),
      b: clamp255(rb * 1.03),
      ao: origAo,
      rough: 0.88,
      metal: 0.02,
    };
  },
});

// --- MAT 11: metal_0 (Brushed Titanium Hardware) ---
processMaterial(11, {
  postMaterial: (_mat, pbr) => {
    pbr.baseColorFactor = [0.54, 0.58, 0.64, 1.0];
    pbr.metallicFactor = 0.86;
    pbr.roughnessFactor = 0.28;
  },
});

// --- MAT 12: material (`eye_eye_0` — Piercing Luminous Electric-Cyan Autobot Camera-Lens Optics!) ---
processMaterial(12, {
  sharpen: 0.55,
  normalBoost: 1.4,
  hasEmissive: true,
  emissiveStrength: 4.6,
  clearcoat: 0.85,
  clearcoatRough: 0.05,
  remasterPixels: (x, y, w, h, r, g, b, origAo) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const grain = brushedGrain(x, y, 0.16, 1.0);
    const dx = x - w * 0.5;
    const dy = y - h * 0.808;
    const dist = Math.hypot(dx, dy);
    if (dist < w * 0.12 && (r > g + 35 || dist < w * 0.082)) {
      const rn = dist / (w * 0.092);
      if (rn < 0.3) {
        return {
          r: 65,
          g: 215,
          b: 255,
          ao: 255,
          rough: 0.05,
          metal: 0.08,
          emR: 80,
          emG: 225,
          emB: 255,
        };
      }
      if (rn < 0.88) {
        const ring = 0.86 + 0.14 * Math.cos(Math.atan2(dy, dx) * 16);
        return {
          r: clamp255(115 * ring),
          g: clamp255(245 * ring),
          b: 255,
          ao: 255,
          rough: 0.05,
          metal: 0.08,
          emR: clamp255(105 * ring),
          emG: clamp255(240 * ring),
          emB: 255,
        };
      }
      return {
        r: 175,
        g: 250,
        b: 255,
        ao: 255,
        rough: 0.08,
        metal: 0.25,
        emR: 145,
        emG: 242,
        emB: 255,
      };
    }
    const [nr, ng, nb] = gradeDarkOiledGunmetal(lum, grain);
    return { r: nr, g: ng, b: nb, ao: origAo, rough: 0.28, metal: 0.88 };
  },
});

// --- MAT 13: boli (512x512 — Deep Smoked Mirror-Gloss Windshields & Chest Glass!) ---
processMaterial(13, {
  sharpen: 0.45,
  normalBoost: 1.25,
  clearcoat: 1.0,
  clearcoatRough: 0.03,
  remasterPixels: (_x, _y, _w, _h, r, g, b, origAo) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const glass = clamp01(lum / 185);
    return {
      r: clamp255(8 + glass * 18),
      g: clamp255(12 + glass * 24),
      b: clamp255(17 + glass * 32),
      ao: origAo,
      rough: lum < 35 ? 0.52 : 0.04,
      metal: lum < 35 ? 0.1 : 0.16,
    };
  },
});

// ============================================================================
// 4. REBUILD CLEAN GLB BINARY CHUNK WITH REMASTERED PNG IMAGES
// ============================================================================
const binChunks = [origBin];
let cursor = origBin.length;
function appendBufferView(buf) {
  const pad = (4 - (cursor % 4)) % 4;
  if (pad > 0) {
    binChunks.push(Buffer.alloc(pad));
    cursor += pad;
  }
  const bvIdx = gltf.bufferViews.length;
  gltf.bufferViews.push({
    buffer: 0,
    byteOffset: cursor,
    byteLength: buf.length,
  });
  binChunks.push(buf);
  cursor += buf.length;
  return bvIdx;
}

for (const [imgIdx, pngBuf] of replacedImages.entries()) {
  const bvIdx = appendBufferView(pngBuf);
  gltf.images[imgIdx].bufferView = bvIdx;
  gltf.images[imgIdx].mimeType = 'image/png';
}

for (const item of appendedImages) {
  const bvIdx = appendBufferView(item.buf);
  gltf.images.push({
    name: item.name,
    bufferView: bvIdx,
    mimeType: 'image/png',
  });
}

const binPad = (4 - (cursor % 4)) % 4;
if (binPad > 0) {
  binChunks.push(Buffer.alloc(binPad));
  cursor += binPad;
}
const newBin = Buffer.concat(binChunks);
gltf.buffers[0].byteLength = newBin.length;

let newJsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
const jsonPad = (4 - (newJsonBuf.length % 4)) % 4;
if (jsonPad > 0) {
  newJsonBuf = Buffer.concat([newJsonBuf, Buffer.alloc(jsonPad, 0x20)]);
}

const totalLength = 12 + 8 + newJsonBuf.length + 8 + newBin.length;
const header = Buffer.alloc(12);
header.write('glTF', 0, 4, 'ascii');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalLength, 8);

const jsonHdr = Buffer.alloc(8);
jsonHdr.writeUInt32LE(newJsonBuf.length, 0);
jsonHdr.write('JSON', 4, 4, 'ascii');

const binHdr = Buffer.alloc(8);
binHdr.writeUInt32LE(newBin.length, 0);
binHdr.write('BIN\0', 4, 4, 'ascii');

const outGlb = Buffer.concat([header, jsonHdr, newJsonBuf, binHdr, newBin]);
fs.writeFileSync(OUT_RAW_GLB, outGlb);
console.log(
  `Remastered GLB written: ${OUT_RAW_GLB} (${(outGlb.length / 1048576).toFixed(2)} MB before WebP/Meshopt)`
);
