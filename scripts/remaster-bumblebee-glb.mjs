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

function encodePngRgba(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const dstRow = y * (stride + 1);
    const srcRow = y * stride;
    raw[dstRow] = 1;
    for (let x = 0; x < stride; x++) {
      const left = x >= 4 ? rgba[srcRow + x - 4] : 0;
      raw[dstRow + 1 + x] = (rgba[srcRow + x] - left) & 0xff;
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
  ihdr[8] = 8; ihdr[9] = 6;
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

function buildTf2KPbrMaps(tfBaseImg, beeBodyImg, beeEndoImg, tfGltf, tfBin, tfVehWorld) {
  const W = 2048, H = 2048;
  console.log('Generating 2K (2048x2048) PBR Maps + 3D-to-UV Camaro SS Racing Stripes, Mail-Slot Scoop, Quarter Windows & License Pocket...');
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

  // --- 3D-to-UV Vehicle-Space Decal Rasterizer (bakes exact camaro.glb Photos 1-4 details flush onto TF's own UV skin!) ---
  // Decal codes: 0=none, 1=clear-to-RallyYellow (erases narrower old hood stripes), 2=gloss-black racing stripe,
  // 3=hood mail-slot dark scoop, 4=triangular rear quarter glass, 5=rear black license plate recess, 6=unify front door glass
  const decalMask = new Uint8Array(W * H);
  // Dedicated 2K Movie Battle Mask Visor Optic maps (baked 100% flush onto Bone_mask_026's own dark visor UV island!)
  const maskVisorFlag = new Uint8Array(W * H); // 1 = dark visor region on Bone_mask_026
  const maskVisorGlow = new Float32Array(W * H); // 0..1 glowing electric-blue binocular optic + iris ring intensity
  const maskVisorHex = new Float32Array(W * H);  // 0..1 subtle micro-honeycomb tactical visor grid
  {
    const prim = tfGltf.meshes[0].primitives[0];
    const pAcc = readAccessorFlat(tfGltf, tfBin, prim.attributes.POSITION);
    const nAcc = readAccessorFlat(tfGltf, tfBin, prim.attributes.NORMAL);
    const uvAcc = readAccessorFlat(tfGltf, tfBin, prim.attributes.TEXCOORD_0);
    const jAcc = readAccessorFlat(tfGltf, tfBin, prim.attributes.JOINTS_0);
    const wAcc = readAccessorFlat(tfGltf, tfBin, prim.attributes.WEIGHTS_0);
    const iAcc = readAccessorFlat(tfGltf, tfBin, prim.indices);
    const ibms = readAccessorFlat(tfGltf, tfBin, tfGltf.skins[0].inverseBindMatrices);
    const joints = tfGltf.skins[0].joints;
    const skinM = joints.map((ni, ji) =>
      tfVehWorld[ni].clone().multiply(new THREE.Matrix4().fromArray(ibms.data.subarray(ji * 16, ji * 16 + 16)))
    );
    const skinNrm = skinM.map((m) => new THREE.Matrix3().getNormalMatrix(m));
    const ibmMask = new THREE.Matrix4().fromArray(ibms.data.subarray(27 * 16, 27 * 16 + 16));

    // Only bake onto true exterior Camaro panels (plus j0=27 original Battle Mask visor optics!)
    const stripeJoints = new Set([27, 70, 71, 72, 73, 80, 81, 82, 83, 84, 85, 11, 21, 13, 23]);
    const vPos = new Float32Array(pAcc.count * 3);
    const vNrm = new Float32Array(pAcc.count * 3);
    const vMaskPos = new Float32Array(pAcc.count * 3);
    const tv = new THREE.Vector3(), tn = new THREE.Vector3();
    for (let i = 0; i < pAcc.count; i++) {
      const ji = jAcc.data[i * 4];
      tv.set(pAcc.data[i * 3], pAcc.data[i * 3 + 1], pAcc.data[i * 3 + 2]).applyMatrix4(skinM[ji]);
      tn.set(nAcc.data[i * 3], nAcc.data[i * 3 + 1], nAcc.data[i * 3 + 2]).applyMatrix3(skinNrm[ji]).normalize();
      vPos[i * 3] = tv.x; vPos[i * 3 + 1] = tv.y; vPos[i * 3 + 2] = tv.z;
      vNrm[i * 3] = tn.x; vNrm[i * 3 + 1] = tn.y; vNrm[i * 3 + 2] = tn.z;
      if (ji === 27) {
        tv.set(pAcc.data[i * 3], pAcc.data[i * 3 + 1], pAcc.data[i * 3 + 2]).applyMatrix4(ibmMask);
        vMaskPos[i * 3] = tv.x; vMaskPos[i * 3 + 1] = tv.y; vMaskPos[i * 3 + 2] = tv.z;
      }
    }

    for (let t = 0; t < iAcc.data.length; t += 3) {
      const i0 = iAcc.data[t], i1 = iAcc.data[t + 1], i2 = iAcc.data[t + 2];
      const j0 = jAcc.data[i0 * 4];
      if (!stripeJoints.has(j0) || wAcc.data[i0 * 4] < 0.5) continue;

      const u0 = uvAcc.data[i0 * 2] * W, vv0 = uvAcc.data[i0 * 2 + 1] * H;
      const u1 = uvAcc.data[i1 * 2] * W, vv1 = uvAcc.data[i1 * 2 + 1] * H;
      const u2 = uvAcc.data[i2 * 2] * W, vv2 = uvAcc.data[i2 * 2 + 1] * H;

      const minX = Math.max(0, Math.floor(Math.min(u0, u1, u2)) - 1);
      const maxX = Math.min(W - 1, Math.ceil(Math.max(u0, u1, u2)) + 1);
      const minY = Math.max(0, Math.floor(Math.min(vv0, vv1, vv2)) - 1);
      const maxY = Math.min(H - 1, Math.ceil(Math.max(vv0, vv1, vv2)) + 1);

      const denom = (vv1 - vv2) * (u0 - u2) + (u2 - u1) * (vv0 - vv2);
      if (Math.abs(denom) < 1e-4) continue;
      const invD = 1 / denom;

      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const cx = px + 0.5, cy = py + 0.5;
          const b0 = ((vv1 - vv2) * (cx - u2) + (u2 - u1) * (cy - vv2)) * invD;
          const b1 = ((vv2 - vv0) * (cx - u2) + (u0 - u2) * (cy - vv2)) * invD;
          const b2 = 1 - b0 - b1;
          if (b0 < -0.02 || b1 < -0.02 || b2 < -0.02) continue;

          const wx = b0 * vPos[i0 * 3] + b1 * vPos[i1 * 3] + b2 * vPos[i2 * 3];
          const wy = b0 * vPos[i0 * 3 + 1] + b1 * vPos[i1 * 3 + 1] + b2 * vPos[i2 * 3 + 1];
          const wz = b0 * vPos[i0 * 3 + 2] + b1 * vPos[i1 * 3 + 2] + b2 * vPos[i2 * 3 + 2];
          const nx = b0 * vNrm[i0 * 3] + b1 * vNrm[i1 * 3] + b2 * vNrm[i2 * 3];
          const ny = b0 * vNrm[i0 * 3 + 1] + b1 * vNrm[i1 * 3 + 1] + b2 * vNrm[i2 * 3 + 1];
          const nz = b0 * vNrm[i0 * 3 + 2] + b1 * vNrm[i1 * 3 + 2] + b2 * vNrm[i2 * 3 + 2];
          const ax = Math.abs(wx);
          const pi = py * W + px;

          // 0. Original Artist-Sculpted Battle Mask (`j0 === 27`): bake Movie 2007 glowing electric-blue
          //    honeycomb combat visor optics 100% flush onto the mask's own dark visor UV pixels!
          if (j0 === 27) {
            const mx = b0 * vMaskPos[i0 * 3] + b1 * vMaskPos[i1 * 3] + b2 * vMaskPos[i2 * 3];
            const my = b0 * vMaskPos[i0 * 3 + 1] + b1 * vMaskPos[i1 * 3 + 1] + b2 * vMaskPos[i2 * 3 + 1];
            const mz = b0 * vMaskPos[i0 * 3 + 2] + b1 * vMaskPos[i1 * 3 + 2] + b2 * vMaskPos[i2 * 3 + 2];
            const amz = Math.abs(mz);
            if (mx > 0.102 && my > -0.075 && my < 0.125 && amz > 0.030 && amz < 0.118) {
              maskVisorFlag[pi] = 1;
              // Crisp micro-honeycomb tactical mesh across both dark smoked visor lenses
              const hx = amz * 165;
              const hy = my * 165;
              const hexWave =
                Math.abs(Math.sin(hx * Math.PI)) *
                Math.abs(Math.sin((hy + 0.5 * Math.floor(hx)) * Math.PI));
              maskVisorHex[pi] = hexWave < 0.24 ? 1.0 : 0.0;

              // Fierce Movie 2007 Bumblebee glowing binocular electric-blue optic lens + cybernetic iris ring
              // angled subtly upward along the V-visor sweep!
              const dz = amz - 0.072;
              const dy = my - (0.018 + dz * 0.42);
              const rEye = Math.hypot(dz / 1.15, dy / 0.88);
              // Bright pupil core + razor-sharp cybernetic iris ring + soft halo glow through smoked visor!
              const core = Math.exp(-(rEye * rEye) / (0.0155 * 0.0155));
              const irisRing = Math.exp(-Math.pow((rEye - 0.0245) / 0.0042, 2)) * 0.92;
              const outerHalo = Math.exp(-(rEye * rEye) / (0.044 * 0.044)) * 0.30;
              maskVisorGlow[pi] = Math.max(maskVisorGlow[pi], clamp(core + irisRing + outerHalo, 0, 1));
            }
            continue;
          }

          // 1. Front Bumper Top Nose (j0 === 70): erase old TF narrow hood-stripe stub to pure Rally Yellow
          //    and paint the iconic centered horizontal black Camaro SS Mail-Slot Intake Scoop (Photo 1 & 2!)
          if (j0 === 70 && ny > 0.35 && wy >= 0.386 && wz >= 1.23 && wz <= 1.412 && ax <= 0.34) {
            if (ax <= 0.145 && wz >= 1.332 && wz <= 1.388 && wy >= 0.398 && wy <= 0.436) {
              decalMask[pi] = 3; // Sleek black mail-slot intake scoop!
            } else {
              decalMask[pi] = 1; // Clean pure Rally Yellow nose lip between hood & grille!
            }
            continue;
          }

          // 2. Continuous Wide Dual Black Racing Stripes + Crisp Thin Outer Pinstripes (Photos 1, 2, 3, 4!)
          //    - Hood (j0===71, z: 0.56..1.27)
          //    - Roof (j0===81 exclusively so windshield j0===82 stays 100% clean glass!)
          //    - Trunk deck (j0===85, plus narrow upper trunk bridge on j0===84 behind rear glass)
          const onHood = j0 === 71 && ny > 0.45 && wy > 0.38 && wz >= 0.56 && wz <= 1.275;
          const onRoof =
            (j0 === 81 && ny > 0.55 && wy > 0.59 && wz >= -0.205 && wz <= 0.365) ||
            (j0 === 84 && ny > 0.72 && wy >= 0.652 && wz >= -0.21);
          const onTrunk =
            (j0 === 85 && ny > 0.45 && wy > 0.435 && wz >= -1.048 && wz <= -0.76) ||
            (j0 === 84 && ny > 0.65 && wy < 0.54 && wz <= -0.735);

          if (onHood || onRoof || onTrunk) {
            // Slight sporty flare at front hood & rear trunk matching camaro.glb Photos 1 & 4
            const flare = onTrunk ? clamp((-0.74 - wz) * 0.12, 0, 0.036) : onHood ? clamp((1.24 - wz) * 0.03, 0, 0.02) : 0;
            const inner = 0.066 + flare * 0.35;
            const outer = 0.210 + flare;
            const pinIn = outer + 0.015;
            const pinOut = pinIn + 0.015;
            const pin2In = pinOut + 0.012;
            const pin2Out = pin2In + 0.012;

            const inMainStripe = ax >= inner && ax <= outer;
            // Outer straight black hood accent strip matching Photo 1 & Photo 3!
            const inHoodOuterAccent = onHood && ax >= 0.258 && ax <= 0.282 && wz >= 0.57 && wz <= 0.98;
            const inTrunkPin = onTrunk && ((ax >= pinIn && ax <= pinOut) || (ax >= pin2In && ax <= pin2Out));

            if (inMainStripe || inHoodOuterAccent || inTrunkPin) {
              decalMask[pi] = 2; // Deep gloss-black Camaro SS racing stripe!
            } else if (ax < 0.35) {
              decalMask[pi] = 1; // Clear ALL original narrower TF stripes on Hood, Roof & Trunk center cleanly to pure Rally Yellow!
            }
            continue;
          }

          // 3. Seamless Continuous Camaro Side Greenhouse: Front Door Glass (j0=72/73) + Rear Quarter Window (j0=84)!
          //    Matches camaro.glb Photo 3: ZERO yellow B-pillar gap, identical top roofline arch (y=0.641 -> 0.516),
          //    identical bottom beltline (y=0.476 -> 0.514), and identical glossy obsidian tinted glass shade!
          if ((j0 === 72 || j0 === 73) && Math.abs(nx) > 0.35 && wy >= 0.474 && wy <= 0.650 && ax >= 0.33 && ax <= 0.468 && wz >= -0.185 && wz <= 0.42) {
            // Skip original door mirror cluster protruding outward near front of door (ax > 0.455 && wz > 0.30)
            if (!(ax > 0.455 && wz > 0.30)) {
              decalMask[pi] = 6; // Unify non-yellow front door window glass to matching glossy obsidian!
              continue;
            }
          }
          if (j0 === 84 && Math.abs(nx) > 0.48 && ax >= 0.32 && wz >= -0.46 && wz <= -0.115 && wy >= 0.472 && wy <= 0.652) {
            // Exact slanted B-pillar seam where Bone_frontdoor_L/R meets Bone_trunk_02_083:
            // bottom (y=0.476) is at z=-0.171, top (y=0.642) is at z=-0.125!
            const tY = clamp((wy - 0.476) / (0.642 - 0.476), 0, 1);
            const zSeam = -0.171 + tY * (-0.125 - (-0.171));
            const zRearTip = -0.448;
            const uWin = (wz - zRearTip) / (zSeam - zRearTip); // 0 at rear tip, 1 right at door-glass seam!
            if (uWin >= 0.0 && uWin <= 1.06) {
              const uClamped = clamp(uWin, 0, 1);
              // Bottom beltline flows seamlessly from door glass y=0.476 -> gently sweeping up to y=0.514 at rear tip
              const minWinY = 0.476 + Math.pow(1 - uClamped, 1.35) * 0.038;
              // Top roofline flows seamlessly from door glass y=0.641 -> smooth fastback curve down to y=0.516 at rear tip
              const maxWinY = 0.516 + Math.pow(uClamped, 0.78) * (0.641 - 0.516);
              if (wy >= minWinY && wy <= maxWinY) {
                decalMask[pi] = 4; // Matching glossy obsidian rear quarter glass, ZERO yellow gap!
                continue;
              }
            }
          }

          // 4. Recessed Black Rear License Plate Pocket (Photo 4!)
          if ((j0 === 11 || j0 === 21) && nz < -0.50 && ax <= 0.138 && wy >= 0.205 && wy <= 0.320 && wz < -0.975) {
            decalMask[pi] = 5;
          }
        }
      }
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
      const dm = decalMask[pi];

      const inTaillight = ux1024 >= 542 && ux1024 <= 665 && uy1024 >= 638 && uy1024 <= 680;
      const isTaillight = dm === 0 && inTaillight && (h <= 22 || h >= 338) && s > 0.55 && v > 0.42;
      const isOrigYellow = !isTaillight && h >= 26 && h <= 66 && s >= 0.36 && v >= 0.16;
      const isAutobotRed = maskVisorFlag[pi] === 1 && (h <= 28 || h >= 330) && s > 0.35 && v > 0.22;
      const isMaskVisorGlass = maskVisorFlag[pi] === 1 && !isOrigYellow && !isAutobotRed && v < 0.42;
      const isUnifiedFrontGlass = dm === 6 && !isOrigYellow && !isTaillight;
      const isYellowPaint = dm === 1 || ((dm === 0 || dm === 6) && isOrigYellow);
      const isGlassOrStripe =
        dm === 2 || dm === 3 || dm === 4 || dm === 5 || isUnifiedFrontGlass || (!isYellowPaint && !isTaillight && v < 0.115 && s < 0.3);
      const isChrome = dm === 0 && !isYellowPaint && !isTaillight && !isMaskVisorGlass && s < 0.16 && v >= 0.62;

      let outR = r, outG = g, outB = b;
      let ao = clamp(0.88 + (lum[pi] - blur2[pi]) * 1.4, 0.35, 1.0);
      let roughness = 0.42, metallic = 0.25, clearcoat = 0.0;
      let emR = 0, emG = 0, emB = 0, hVal = 0.6;

      if (isMaskVisorGlass) {
        // Movie 2007 Bumblebee Combat Visor: sleek dark-sapphire smoked glass + subtle micro-honeycomb grid
        // + razor-sharp glowing electric-blue binocular optic iris & core (ZERO white blowout!)
        const glow = maskVisorGlow[pi];
        const hex = maskVisorHex[pi];
        const gridLit = hex * (0.12 + glow * 0.55);
        outR = clamp(6 + glow * 55 + gridLit * 14, 0, 255);
        outG = clamp(16 + glow * 175 + gridLit * 65, 0, 255);
        outB = clamp(32 + glow * 225 + gridLit * 105, 0, 255);
        // Emissive tuned cleanly for emissiveStrength=2.6 so optics blaze crisp electric-blue/cyan without blooming white!
        emR = clamp(Math.round(glow * 32 + hex * glow * 10), 0, 255);
        emG = clamp(Math.round(glow * 155 + hex * (8 + glow * 35)), 0, 255);
        emB = clamp(Math.round(glow * 235 + hex * (18 + glow * 55)), 0, 255);
        metallic = 0.35;
        roughness = 0.04;
        clearcoat = 1.0;
        ao = 1.0;
        hVal = 0.58 + hex * 0.06;
      } else if (isTaillight) {
        // Realistic dark ruby red Camaro quad taillights matching Photo 4!
        outR = 210; outG = 22; outB = 18; emR = 175; emG = 16; emB = 10;
        roughness = 0.1; metallic = 0.12; clearcoat = 1.0; ao = 1.0;
      } else if (dm === 2 || dm === 3 || dm === 4 || dm === 5 || isUnifiedFrontGlass) {
        // Crisp 3D-to-UV baked Camaro SS glossy racing stripes, mail-slot scoop, seamless front+rear obsidian side glass & license plate box!
        const isSideGlass = dm === 4 || isUnifiedFrontGlass;
        outR = isSideGlass ? 10 : 14;
        outG = isSideGlass ? 12 : 15;
        outB = isSideGlass ? 16 : 18;
        metallic = isSideGlass ? 0.36 : 0.14;
        roughness = isSideGlass ? 0.04 : dm === 2 ? 0.10 : 0.38;
        clearcoat = isSideGlass || dm === 2 ? 1.0 : 0.15;
        ao = dm === 3 || dm === 5 ? 0.45 : 0.94;
        hVal = dm === 3 || dm === 5 ? 0.32 : 0.60;
      } else if (isYellowPaint) {
        sampleMirroredBilinear(beeBodyImg, x * 0.35, y * 0.35, armorSample);
        const aLum = (armorSample[0] * 0.3 + armorSample[1] * 0.59 + armorSample[2] * 0.11) / 255;
        const flake = (hash2D(x, y) - 0.5) * 5.5;
        const seamDark = dm === 1 ? 1.0 : clamp(1.0 + Math.min(0, lum[pi] - blur2[pi]) * 1.6, 0.64, 1.0);
        const wear = 0.96 + aLum * 0.07;
        // Pure Bright Camaro Rally Yellow matching Photos 1-4 (no dark orange or green cast!)
        const baseR = dm === 1 ? 246 : r;
        const baseG = dm === 1 ? 202 : g;
        const baseB = dm === 1 ? 24 : b;
        outR = clamp(baseR * 1.02 * seamDark * wear + flake, 0, 255);
        outG = clamp(baseG * 0.98 * seamDark * wear + flake * 0.85, 0, 255);
        outB = clamp(baseB * 0.24 * seamDark + Math.max(0, flake * 0.15), 0, 255);
        metallic = 0.34;
        roughness = clamp(0.12 + (1 - seamDark) * 0.18, 0.10, 0.30);
        clearcoat = clamp(0.98 - (1 - seamDark) * 0.25, 0.70, 1.0);
        hVal = 0.60; // showroom liquid-smooth clearcoat!
      } else if (isGlassOrStripe) {
        outR = clamp(r * 0.45 + 4, 4, 28);
        outG = clamp(g * 0.48 + 5, 5, 32);
        outB = clamp(b * 0.58 + 8, 8, 40);
        metallic = 0.28; roughness = 0.04; clearcoat = 1.0; hVal = 0.60;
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
        // Match bright Camaro Rally Yellow from Photos 1-4 seamlessly!
        outR = clamp(r * 1.04, 0, 255);
        outG = clamp(g * 1.00, 0, 255);
        outB = clamp(b * 0.25, 0, 255);
        metallic = 0.34;
        roughness = clamp(0.14 + (1 - ao) * 0.22, 0.11, 0.38);
        clearcoat = 0.94;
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

// High-res 512x512 Movie 2007 Bumblebee Mechanical Camera-Lens Optics
// Faithful to bumblebee.glb's round electric-blue glowing iris (`Eyes_1`) with
// aspect-compensated circular bezel, radial Cybertronian shutter blades, expressive
// pupil collar, upper-brow shading, convex glass catchlight, and crisp alpha mask
// so the underlying rectangular card corners never show!
function generateMovieBeeOpticsPbr() {
  const W = 512, H = 512;
  const baseRgba = new Uint8Array(W * H * 4);
  const emRgb = new Uint8Array(W * H * 3);
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H; // 0 = top of eye (under brow), 1 = bottom
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      // Eye quads in bumblebee.glb are ~1.38:1 (wider than tall); compensate so lens is a true circle!
      const dx = (u - 0.5) * 1.38;
      const dy = (v - 0.5) * 1.0;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      const pi = y * W + x;
      const o4 = pi * 4;
      const o3 = pi * 3;

      // Crisp circular silhouette mask (r <= 0.485); hides rectangular quad corners cleanly!
      const alpha = Math.round((1 - smoothstep(0.478, 0.490, r)) * 255);
      if (alpha === 0) {
        baseRgba[o4] = 8; baseRgba[o4 + 1] = 12; baseRgba[o4 + 2] = 18; baseRgba[o4 + 3] = 0;
        emRgb[o3] = 0; emRgb[o3 + 1] = 0; emRgb[o3 + 2] = 0;
        continue;
      }

      // Gentle upper-eyelid / brow shadow over top arc so optics feel deeply set & expressive
      const browShade = 1.0 - 0.36 * smoothstep(-0.08, -0.44, dy);

      let br = 12, bg = 16, bb = 24;
      let er = 0, eg = 0, eb = 0;

      if (r >= 0.415) {
        // 1. Dark machined titanium/gunmetal outer camera-lens housing bezel
        const notch = 0.5 + 0.5 * Math.cos(ang * 16);
        const groove = 0.5 + 0.5 * Math.cos((r - 0.415) * 190);
        const metal = (18 + notch * 10 + groove * 8) * browShade;
        br = metal * 0.85;
        bg = metal * 0.96;
        bb = metal * 1.18;
      } else if (r >= 0.378) {
        // 2. Deep sapphire-cobalt outer containment ring with 24 micro optical ticks
        const t = (r - 0.378) / (0.415 - 0.378);
        const tick = 0.78 + 0.22 * Math.cos(ang * 24);
        const ringGlow = (1 - t * 0.65) * tick * browShade;
        br = 8 + 14 * ringGlow;
        bg = 38 + 58 * ringGlow;
        bb = 96 + 110 * ringGlow;
        er = 4 * ringGlow;
        eg = 42 * ringGlow;
        eb = 115 * ringGlow;
      } else if (r >= 0.168) {
        // 3. Signature Movie 2007 Bumblebee Electric-Blue Mechanical Iris (from bumblebee.glb Eyes_1)
        const t = (r - 0.168) / (0.378 - 0.168); // 0 = inner bright cyan, 1 = outer deep blue
        // Radial Cybertronian iris blades (24 fine striations + 8 primary aperture segments)
        const fineStriations = 0.88 + 0.12 * Math.cos(ang * 24 + r * 6);
        const primaryPetals = 0.90 + 0.10 * Math.cos(ang * 8);
        // Two fine concentric mechanical shutter tracks inside the iris
        const darkTrackOuter = 1.0 - 0.34 * Math.exp(-Math.pow((r - 0.322) / 0.0085, 2));
        const brightRingMid = 1.0 + 0.16 * Math.exp(-Math.pow((r - 0.242) / 0.009, 2));
        const innerFlare = Math.exp(-Math.pow((r - 0.182) / 0.032, 2)) * 0.24;
        const pattern = fineStriations * primaryPetals * darkTrackOuter * brightRingMid;

        // Smooth vibrant cerulean-to-cyan gradient (saturated, NEVER washed-out flat white!)
        const cR = (105 * (1 - t) + 10 * t) * pattern + innerFlare * 110;
        const cG = (242 * (1 - t) + 128 * t) * pattern + innerFlare * 40;
        const cB = (255 * (1 - t) + 245 * t) * pattern;

        br = cR * browShade;
        bg = cG * browShade;
        bb = cB * browShade;

        // Balanced emissive so iris keeps crisp blue/cyan color detail below bloom blowout!
        const emScale = (0.78 - t * 0.30) * browShade;
        er = cR * emScale * 0.72;
        eg = cG * emScale * 0.94;
        eb = cB * emScale * 1.02;
      } else if (r >= 0.108) {
        // 4. Precision dark-sapphire aperture shutter collar (expressive pupil ring!)
        const hexMod = 0.5 + 0.5 * Math.cos(ang * 6);
        const rimInner = Math.exp(-Math.pow((r - 0.112) / 0.008, 2));
        const rimOuter = Math.exp(-Math.pow((r - 0.164) / 0.008, 2));
        const rim = Math.max(rimInner * 0.95, rimOuter * 0.65);

        br = (8 + hexMod * 6 + rim * 70) * browShade;
        bg = (30 + hexMod * 12 + rim * 195) * browShade;
        bb = (68 + hexMod * 18 + rim * 230) * browShade;
        er = (4 + rim * 55) * browShade;
        eg = (28 + rim * 165) * browShade;
        eb = (74 + rim * 205) * browShade;
      } else {
        // 5. Focused glowing optic center core (matches bright luminous heart of bee_eye_tex.png!)
        const t = r / 0.108;
        const coreWhite = Math.exp(-Math.pow(r / 0.056, 2));
        br = 68 + 182 * coreWhite;
        bg = 218 + 37 * coreWhite;
        bb = 255;
        // Softly peaks right at the pinpoint center for a delicate, realistic optic sparkle
        const emBoost = 0.72 + 0.28 * (1 - t);
        er = (48 + 175 * coreWhite) * emBoost;
        eg = (198 + 54 * coreWhite) * emBoost;
        eb = 255 * emBoost;
      }

      // 6. Subtle curved glass specular catchlight (upper-left + tiny lower-right bounce)
      const glintA = Math.exp(-Math.pow((dx + 0.13) / 0.052, 2) - Math.pow((dy + 0.14) / 0.038, 2)) * 0.55;
      const glintB = Math.exp(-Math.pow((dx - 0.17) / 0.032, 2) - Math.pow((dy - 0.16) / 0.026, 2)) * 0.24;
      const glint = (glintA + glintB) * (1 - smoothstep(0.36, 0.42, r));
      br += glint * 220;
      bg += glint * 245;
      bb += glint * 255;
      er += glint * 140;
      eg += glint * 185;
      eb += glint * 210;

      baseRgba[o4] = Math.round(clamp(br, 0, 255));
      baseRgba[o4 + 1] = Math.round(clamp(bg, 0, 255));
      baseRgba[o4 + 2] = Math.round(clamp(bb, 0, 255));
      baseRgba[o4 + 3] = alpha;

      emRgb[o3] = Math.round(clamp(er, 0, 255));
      emRgb[o3 + 1] = Math.round(clamp(eg, 0, 255));
      emRgb[o3 + 2] = Math.round(clamp(eb, 0, 255));
    }
  }

  return {
    basePng: encodePngRgba(W, H, baseRgba),
    emissivePng: encodePngRgb(W, H, emRgb),
  };
}

// ============================================================================
// 4. PN-TRIANGLES CURVED SUBDIVISION + SPLIT INTO CAR PANELS & INTERNAL LIMBS
// ============================================================================
function subdivideAndSplitTfBody(gltf, bin, meshIdx, tfVehWorld) {
  const prim = gltf.meshes[meshIdx].primitives[0];
  const posAcc = readAccessorFlat(gltf, bin, prim.attributes.POSITION);
  const nrmAcc = readAccessorFlat(gltf, bin, prim.attributes.NORMAL);
  const uvAcc = readAccessorFlat(gltf, bin, prim.attributes.TEXCOORD_0);
  const jntAcc = readAccessorFlat(gltf, bin, prim.attributes.JOINTS_0);
  const wgtAcc = readAccessorFlat(gltf, bin, prim.attributes.WEIGHTS_0);
  const idxAcc = readAccessorFlat(gltf, bin, prim.indices);

  const origPos = posAcc.data, origNrm = nrmAcc.data, origUv = uvAcc.data;
  const origJnt = jntAcc.data, origWgt = wgtAcc.data, origIdx = idxAcc.data;

  // Evaluate exact vertex Y in `vehicle_idle01` so any folded internal-limb geometry hanging below
  // the Camaro door rocker sill (y < 0.092) can be split into `TF_Underbody_Tucked` for a 100% razor-flat sill!
  const ibms = readAccessorFlat(gltf, bin, gltf.skins[0].inverseBindMatrices);
  const joints = gltf.skins[0].joints;
  const skinM = joints.map((ni, ji) =>
    tfVehWorld[ni].clone().multiply(new THREE.Matrix4().fromArray(ibms.data.subarray(ji * 16, ji * 16 + 16)))
  );
  const vehY = new Float32Array(posAcc.count);
  const tv = new THREE.Vector3();
  for (let i = 0; i < posAcc.count; i++) {
    const ji = origJnt[i * 4];
    tv.set(origPos[i * 3], origPos[i * 3 + 1], origPos[i * 3 + 2]).applyMatrix4(skinM[ji]);
    vehY[i] = tv.y;
  }

  // Strip low-poly wheels (replaced by 4 real Camaro SS wheels) AND old TF head (replaced by real Movie 2007 Head from bumblebee.glb!)
  // NOTE: KEEP joint 27 (exact original artist-sculpted Bone_mask_026 Battle Mask!) & joint 66 (Bone_gun_065 Stinger Cannon!)
  const stripJoints = new Set([12, 22, 77, 79, 26]);

  // Joints representing REAL CAR EXTERIOR PANELS + Mask + Gun (ALWAYS visible 0% -> 100%!)
  const carExteriorJoints = new Set([
    11, 13, 21, 23, // rearbumper L/R, fender L/R
    27, // Bone_mask_026 (Original Artist-Sculpted Battle Mask!)
    66, // Bone_gun_065 (Stinger Arm Cannon!)
    70, 71, 72, 73, 74, 75, 76, 78, // frontbumper, bonnet, doors L/R, headlights L/R, sidegarnish L/R
    80, 81, 82, 83, 84, 85, // roof 01/02/03, trunk 01/02/03
  ]);

  const exteriorTris = [];
  const internalLimbTris = [];
  const underbodyTuckedTris = [];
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
    if (isExt) {
      exteriorTris.push(i0, i1, i2);
    } else {
      const minY = Math.min(vehY[i0], vehY[i1], vehY[i2]);
      if (minY < 0.094) underbodyTuckedTris.push(i0, i1, i2);
      else internalLimbTris.push(i0, i1, i2);
    }
  }
  console.log(
    `TF body split: ${exteriorTris.length / 3} car-exterior tris, ${internalLimbTris.length / 3} internal-upper tris, ${underbodyTuckedTris.length / 3} underbody-tucked tris, ${stripped} stripped (wheels+old head)`
  );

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
    underbodyTucked: runPNSubdivide(underbodyTuckedTris),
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

  // Helper to bake a crisp 3D circular projector/fog lens directly into a car bone's exact local space!
  function buildXenonLensOnBone(name, tfBoneNodeIdx, vehPos, radius, yawRad, matRole = 'xenonGlow') {
    const segs = 24;
    const boneInv = tfVehWorld[tfBoneNodeIdx].clone().invert();
    const lensW = new THREE.Matrix4()
      .makeTranslation(vehPos[0], vehPos[1], vehPos[2])
      .multiply(new THREE.Matrix4().makeRotationY(yawRad));
    const totalM = boneInv.multiply(lensW);
    const nrmMat = new THREE.Matrix3().getNormalMatrix(totalM);

    const outPos = [], outNrm = [], outIdx = [];
    const v = new THREE.Vector3(), n = new THREE.Vector3(0, 0, 1).applyMatrix3(nrmMat).normalize();

    // Center vertex (slightly domed forward +0.008 so lens catches studio highlight cleanly without z-fighting)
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
      matRole,
      pos: new Float32Array(outPos),
      nrm: new Float32Array(outNrm),
      idx: new Uint32Array(outIdx),
    };
  }

  // Helper to sculpt a sleek Rally-Yellow vertical Camaro rear diffuser fin (matching Photo 4!)
  // baked directly onto `Bone_rearbumper_L_010` (node 20) or `Bone_rearbumper_R_020` (node 30)!
  function buildRearDiffuserFinOnBone(name, tfBoneNodeIdx, vehX) {
    const boneInv = tfVehWorld[tfBoneNodeIdx].clone().invert();
    const nrmMat = new THREE.Matrix3().getNormalMatrix(boneInv);
    // Curve matches exact TF rear valence slope cleanly & flush (no bottom overhang!)
    const curveBack = Math.abs(vehX) * 0.14;
    const yBot = 0.114, yTop = 0.188;
    const zInTop = -1.005 + curveBack, zOutTop = -1.050 + curveBack;
    const zInBot = -0.950 + curveBack, zOutBot = -1.015 + curveBack;
    const hwIn = 0.015, hwOut = 0.010; // chunky sculpted Rally-Yellow vertical fins matching Photo 4!

    const corners = [
      [vehX - hwIn, yBot, zInBot],   // 0: inner-left-bot
      [vehX + hwIn, yBot, zInBot],   // 1: inner-right-bot
      [vehX + hwIn, yTop, zInTop],   // 2: inner-right-top
      [vehX - hwIn, yTop, zInTop],   // 3: inner-left-top
      [vehX - hwOut, yBot, zOutBot], // 4: outer(-Z)-left-bot
      [vehX + hwOut, yBot, zOutBot], // 5: outer(-Z)-right-bot
      [vehX + hwOut, yTop, zOutTop], // 6: outer(-Z)-right-top
      [vehX - hwOut, yTop, zOutTop], // 7: outer(-Z)-left-top
    ];
    // Strict CCW outward-facing triangle winding for every face so bright Rally Yellow clearcoat catches studio light!
    const faces = [
      { idx: [4, 7, 6, 5], n: [0, 0, -1] }, // outer rear-facing vertical edge (-Z)
      { idx: [0, 4, 7, 3], n: [-1, 0, 0] }, // left vertical flank (-X)
      { idx: [1, 2, 6, 5], n: [1, 0, 0] },  // right vertical flank (+X)
      { idx: [0, 1, 5, 4], n: [0, -1, 0] }, // bottom bevel (-Y)
      { idx: [3, 7, 6, 2], n: [0, 1, 0] },  // top fillet (+Y)
      { idx: [0, 3, 2, 1], n: [0, 0, 1] },  // inner backing (+Z)
    ];

    const outPos = [], outNrm = [], outIdx = [];
    const v = new THREE.Vector3(), n = new THREE.Vector3();
    for (const f of faces) {
      const base = outPos.length / 3;
      n.set(f.n[0], f.n[1], f.n[2]).applyMatrix3(nrmMat).normalize();
      for (const ci of f.idx) {
        const c = corners[ci];
        v.set(c[0], c[1], c[2]).applyMatrix4(boneInv);
        outPos.push(v.x, v.y, v.z);
        outNrm.push(n.x, n.y, n.z);
      }
      outIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return {
      name,
      tfBoneNodeIdx,
      matRole: 'mirrorPaint',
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
    // 4 Sculpted Rally-Yellow Vertical Rear Diffuser Fins between Twin Exhausts (Photo 4!)
    buildRearDiffuserFinOnBone('Camaro_DiffuserFin_L1', 20, 0.066),
    buildRearDiffuserFinOnBone('Camaro_DiffuserFin_L2', 20, 0.184),
    buildRearDiffuserFinOnBone('Camaro_DiffuserFin_R1', 30, -0.066),
    buildRearDiffuserFinOnBone('Camaro_DiffuserFin_R2', 30, -0.184),
    // Recessed Smoked HID Headlights (sleek dark-crystal look matching Photo 2!) & Crisp Circular Lower Fog Lamps!
    buildXenonLensOnBone('Camaro_SmokedHeadlight_L', 95, [0.332, 0.348, 1.320], 0.025, 0.24, 'smokedHeadlight'),
    buildXenonLensOnBone('Camaro_SmokedHeadlight_R', 96, [-0.332, 0.348, 1.320], 0.025, -0.24, 'smokedHeadlight'),
    buildXenonLensOnBone('Camaro_XenonLights_FogL', 95, [0.352, 0.194, 1.350], 0.023, 0.26, 'xenonGlow'),
    buildXenonLensOnBone('Camaro_XenonLights_FogR', 96, [-0.352, 0.194, 1.350], 0.023, -0.26, 'xenonGlow'),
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
          const rawU = uvAcc.data[vi * 2];
          const rawV = uvAcc.data[vi * 2 + 1];
          // Eye quads in bumblebee.glb store V in [1..2] (2=top, 1=bottom); normalize cleanly to [0..1] (0=top, 1=bottom)
          outUv.push(rawU, beeMeshIdx === 3 ? clamp(2.0 - rawV, 0, 1) : rawV);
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
// 6b. SCULPT FULL-WRAP MOVIE 2007 BUMBLEBEE BATTLE MASK ON `Bone_mask_026`
//     (Wraps 170 deg ear-to-ear, helmet brow to chin, sealed inner titanium shell,
//      sculpted Rally-Yellow brow/nose/cheek/chin armor + glowing cyan visor optics!)
// ============================================================================
function buildFullWrapBattleMask(tfGltf, tfBin, retargetedHeadParts) {
  const tfIbms = readAccessorFlat(tfGltf, tfBin, tfGltf.skins[0].inverseBindMatrices);
  const ibmHead = new THREE.Matrix4().fromArray(tfIbms.data.subarray(26 * 16, 26 * 16 + 16));
  const maskNodeIdx = tfGltf.skins[0].joints[27]; // node 36 = Bone_mask_026
  const maskNode = tfGltf.nodes[maskNodeIdx];

  // Exact deployed local transform of Bone_mask_026 inside Bip001 Head (1:1 bind pose = no distortion!)
  const maskBindInHead = new THREE.Matrix4().compose(
    new THREE.Vector3(...(maskNode.translation || [0.1126, 0.0213, 0])),
    new THREE.Quaternion(...(maskNode.rotation || [0.7071063, 0.7071072, 0, 0])).normalize(),
    new THREE.Vector3(1, 1, 1)
  );
  const headToMaskLocal = maskBindInHead.clone().invert();
  const nrmHeadToMask = new THREE.Matrix3().getNormalMatrix(headToMaskLocal);

  // Sample exact inner face surface (MovieBee_Hero_Head prims 0 & 2 = face endo + eyes, skipping outer ear-pods!)
  // to build a smooth analytical + empirical radial envelope R(x, |theta|) guaranteeing ZERO clipping & ZERO side gap!
  const NX = 18, NT = 15;
  const xMin = -0.015, xMax = 0.245;
  const tMax = 1.50; // +/-86 deg wrap (reaches smoothly behind the front lip of both yellow ear-pods!)
  const rGrid = new Float32Array(NX * NT).fill(0.115);

  const tv = new THREE.Vector3();
  for (const part of retargetedHeadParts) {
    // Include face endo (0), eyes (2), and ONLY front helmet brow (1 when |theta| < 0.85) so side ear-pods stay external!
    const isHelmet = part.beeMeshIdx === 2;
    for (let i = 0; i < part.posF32.length; i += 3) {
      tv.set(part.posF32[i], part.posF32[i + 1], part.posF32[i + 2]).applyMatrix4(ibmHead);
      if (tv.x < xMin - 0.02 || tv.x > xMax + 0.02 || tv.y < -0.02) continue;
      const th = Math.atan2(Math.abs(tv.z), Math.max(tv.y, 1e-4));
      if (th > tMax + 0.08) continue;
      if (isHelmet && th > 0.78 && tv.x < 0.19) continue; // let mask cheek plates tuck cleanly behind yellow ear-pods!
      const rad = Math.hypot(tv.y, tv.z);
      const ix = clamp(Math.round(((tv.x - xMin) / (xMax - xMin)) * (NX - 1)), 0, NX - 1);
      const it = clamp(Math.round((th / tMax) * (NT - 1)), 0, NT - 1);
      if (rad > rGrid[ix * NT + it]) rGrid[ix * NT + it] = rad;
    }
  }

  // Smooth the radial envelope gently so armor plates have liquid-smooth automotive curvature while NEVER dipping below head surface!
  const smoothR = new Float32Array(rGrid);
  for (let pass = 0; pass < 3; pass++) {
    const tmp = new Float32Array(smoothR);
    for (let ix = 0; ix < NX; ix++) {
      for (let it = 0; it < NT; it++) {
        let sum = 0, wSum = 0;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dt = -1; dt <= 1; dt++) {
            const nx = clamp(ix + dx, 0, NX - 1), nt = clamp(it + dt, 0, NT - 1);
            const w = dx === 0 && dt === 0 ? 4 : 1;
            sum += tmp[nx * NT + nt] * w;
            wSum += w;
          }
        }
        const avg = sum / wSum;
        // Keep strictly >= original head surface + safety cushion so ZERO face vertex can ever poke out!
        smoothR[ix * NT + it] = Math.max(rGrid[ix * NT + it], avg);
      }
    }
  }

  function sampleHeadR(x, absTheta) {
    const fx = clamp((x - xMin) / (xMax - xMin), 0, 1) * (NX - 1);
    const ft = clamp(absTheta / tMax, 0, 1) * (NT - 1);
    const x0 = Math.floor(fx), x1 = Math.min(NX - 1, x0 + 1), wx = fx - x0;
    const t0 = Math.floor(ft), t1 = Math.min(NT - 1, t0 + 1), wt = ft - t0;
    const r00 = smoothR[x0 * NT + t0], r01 = smoothR[x0 * NT + t1];
    const r10 = smoothR[x1 * NT + t0], r11 = smoothR[x1 * NT + t1];
    return (r00 * (1 - wt) + r01 * wt) * (1 - wx) + (r10 * (1 - wt) + r11 * wt) * wx;
  }

  // Cylindrical-spherical solid armor-shell builder in HeadLocal space -> converted directly to Bone_mask_026 local space!
  // Builds a closed thick 3D armor plate with LIQUID-SMOOTH shared-vertex normals on the outer surface + crisp beveled edges!
  function buildContouredShell(uSteps, vSteps, evalPointFn, thickness = 0.011) {
    const outPos = [], outNrm = [], outIdx = [];
    const outerPts = [], innerPts = [];

    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      for (let iv = 0; iv <= vSteps; iv++) {
        const v = iv / vSteps;
        const { x, theta, rOffset, bevelIn = 0 } = evalPointFn(u, v);
        // Smooth chamfered bevel along outer perimeter edges so armor plates look machined & automotive-grade
        const edge = Math.min(u, 1 - u, v, 1 - v);
        const rimTaper = edge < 0.12 ? Math.pow(1 - edge / 0.12, 1.6) * (thickness * 0.45) : 0;
        const baseR = sampleHeadR(x, Math.abs(theta));
        const rOut = baseR + rOffset - rimTaper - bevelIn;
        const rIn = Math.max(0.06, baseR + rOffset - thickness);

        const c = Math.cos(theta), s = Math.sin(theta);
        outerPts.push(new THREE.Vector3(x, rOut * c, rOut * s));
        innerPts.push(new THREE.Vector3(x, rIn * c, rIn * s));
      }
    }

    const row = vSteps + 1;
    const gridCount = (uSteps + 1) * row;

    // 1. SMOOTH SHARED-VERTEX OUTER SURFACE (zero faceted polygon look — liquid clearcoat automotive finish!)
    const outerAccN = Array.from({ length: gridCount }, () => new THREE.Vector3());
    const outerTris = [];
    for (let iu = 0; iu < uSteps; iu++) {
      for (let iv = 0; iv < vSteps; iv++) {
        const i00 = iu * row + iv, i01 = i00 + 1;
        const i10 = (iu + 1) * row + iv, i11 = i10 + 1;
        for (const [a, b, c] of [[i00, i01, i11], [i00, i11, i10]]) {
          let v1 = b, v2 = c;
          const nH = outerPts[v1].clone().sub(outerPts[a]).cross(outerPts[v2].clone().sub(outerPts[a]));
          if (nH.lengthSq() < 1e-12) continue;
          const midY = (outerPts[a].y + outerPts[v1].y + outerPts[v2].y) / 3;
          const midZ = (outerPts[a].z + outerPts[v1].z + outerPts[v2].z) / 3;
          if (nH.y * midY + nH.z * midZ < 0) {
            const tmp = v1; v1 = v2; v2 = tmp;
            nH.negate();
          }
          outerAccN[a].add(nH); outerAccN[v1].add(nH); outerAccN[v2].add(nH);
          outerTris.push([a, v1, v2]);
        }
      }
    }
    const outerBase = outPos.length / 3;
    for (let i = 0; i < gridCount; i++) {
      const pM = outerPts[i].clone().applyMatrix4(headToMaskLocal);
      const nH = outerAccN[i].lengthSq() > 1e-12 ? outerAccN[i].clone().normalize() : new THREE.Vector3(0, 1, 0);
      const nM = nH.applyMatrix3(nrmHeadToMask).normalize();
      outPos.push(pM.x, pM.y, pM.z);
      outNrm.push(nM.x, nM.y, nM.z);
    }
    for (const [a, b, c] of outerTris) {
      outIdx.push(outerBase + a, outerBase + b, outerBase + c);
    }

    // 2. INNER BACKING & CRISP BEVELED PERIMETER WALLS
    function pushTri(a, b, c, radialSign = 0) {
      let v1 = b, v2 = c;
      const nH = v1.clone().sub(a).cross(v2.clone().sub(a));
      if (nH.lengthSq() < 1e-12) return;
      nH.normalize();
      if (radialSign !== 0) {
        const midY = (a.y + v1.y + v2.y) / 3;
        const midZ = (a.z + v1.z + v2.z) / 3;
        if ((nH.y * midY + nH.z * midZ) * radialSign < 0) {
          const tmp = v1; v1 = v2; v2 = tmp;
          nH.negate();
        }
      }
      const base = outPos.length / 3;
      const nM = nH.clone().applyMatrix3(nrmHeadToMask).normalize();
      for (const pH of [a, v1, v2]) {
        const pM = pH.clone().applyMatrix4(headToMaskLocal);
        outPos.push(pM.x, pM.y, pM.z);
        outNrm.push(nM.x, nM.y, nM.z);
      }
      outIdx.push(base, base + 1, base + 2);
    }
    function pushQuad(p0, p1, p2, p3, radialSign = 0) {
      pushTri(p0, p1, p2, radialSign);
      pushTri(p0, p2, p3, radialSign);
    }

    for (let iu = 0; iu < uSteps; iu++) {
      for (let iv = 0; iv < vSteps; iv++) {
        const i00 = iu * row + iv, i01 = i00 + 1;
        const i10 = (iu + 1) * row + iv, i11 = i10 + 1;
        pushQuad(innerPts[i00], innerPts[i10], innerPts[i11], innerPts[i01], -1);
      }
    }
    for (let iv = 0; iv < vSteps; iv++) {
      pushQuad(innerPts[iv], innerPts[iv + 1], outerPts[iv + 1], outerPts[iv]);
      const top = uSteps * row + iv;
      pushQuad(outerPts[top], outerPts[top + 1], innerPts[top + 1], innerPts[top]);
    }
    for (let iu = 0; iu < uSteps; iu++) {
      const l0 = iu * row, l1 = (iu + 1) * row;
      pushQuad(outerPts[l0], outerPts[l1], innerPts[l1], innerPts[l0]);
      const r0 = iu * row + vSteps, r1 = (iu + 1) * row + vSteps;
      pushQuad(innerPts[r0], innerPts[r1], outerPts[r1], outerPts[r0]);
    }

    return {
      pos: new Float32Array(outPos),
      nrm: new Float32Array(outNrm),
      idx: new Uint32Array(outIdx),
    };
  }

  function mergeGeos(list) {
    let pLen = 0, iLen = 0;
    for (const g of list) { pLen += g.pos.length; iLen += g.idx.length; }
    const pos = new Float32Array(pLen), nrm = new Float32Array(pLen), idx = new Uint32Array(iLen);
    let pOff = 0, iOff = 0, vBase = 0;
    for (const g of list) {
      pos.set(g.pos, pOff); nrm.set(g.nrm, pOff);
      for (let k = 0; k < g.idx.length; k++) idx[iOff + k] = g.idx[k] + vBase;
      pOff += g.pos.length; iOff += g.idx.length; vBase += g.pos.length / 3;
    }
    return { pos, nrm, idx };
  }

  // --- 1. SEALED FULL-FACE DARK TITANIUM SUB-SHELL (170 deg wrap ear-to-ear, jaw to forehead -> ZERO gap anywhere!) ---
  const darkParts = [];
  darkParts.push(
    buildContouredShell(
      14,
      24,
      (u, v) => {
        const theta = (v * 2 - 1) * 1.48; // -85 deg .. +85 deg (reaches cleanly behind yellow ear-pods!)
        const absT = Math.abs(theta);
        // Smooth sculpted silhouette following Bumblebee's jawline up toward temples & forehead crown
        const xBot = -0.008 + Math.pow(absT / 1.48, 1.8) * 0.038;
        const xTop = 0.242 - Math.pow(absT / 1.48, 1.5) * 0.042;
        const x = xBot + u * (xTop - xBot);
        // Slightly recessed around eye visor band for armored depth!
        const inVisor = x > 0.095 && x < 0.165 && absT > 0.16 && absT < 0.92;
        const rOffset = inVisor ? 0.012 : 0.015;
        return { x, theta, rOffset };
      },
      0.012
    )
  );
  // 3 Sculpted Dark Gunmetal Respirator Vent Louvers across the center mouth/chin!
  for (const vx of [0.020, 0.038, 0.056]) {
    darkParts.push(
      buildContouredShell(
        2,
        10,
        (u, v) => ({
          x: vx + u * 0.011,
          theta: (v * 2 - 1) * 0.34,
          rOffset: 0.029 - u * 0.003,
        }),
        0.009
      )
    );
  }

  // --- 2. SCULPTED RALLY-YELLOW ARMORED FACEPLATE, FULL-WRAP CHEEKS, NOSE RIDGE, BROW HORNS & CHIN MANDIBLE ---
  const yellowParts = [];

  // 2a. Central Sculpted Nose Bridge & Forehead Crest (locks seamlessly into helmet forehead crown!)
  yellowParts.push(
    buildContouredShell(
      12,
      8,
      (u, v) => {
        const x = 0.068 + u * (0.246 - 0.068);
        // Narrow sleek V-bridge between the eyes, flaring wider at top forehead crown and lower nose tip
        const width = u < 0.35 ? 0.16 + (0.35 - u) * 0.22 : u > 0.72 ? 0.16 + (u - 0.72) * 0.55 : 0.16;
        const theta = (v * 2 - 1) * width;
        const crestRidge = (1 - Math.abs(v * 2 - 1)) * 0.007;
        return { x, theta, rOffset: 0.025 + crestRidge };
      },
      0.013
    )
  );

  // 2b. Full-Wrap Lower Chin & Jaw Mandible Guard (wraps -84..+84 deg straight into lower side ear-pods!)
  yellowParts.push(
    buildContouredShell(
      7,
      20,
      (u, v) => {
        const theta = (v * 2 - 1) * 1.46;
        const absT = Math.abs(theta);
        const xBot = -0.012 + Math.pow(absT / 1.46, 1.9) * 0.044;
        // Dips down slightly across center mouth to reveal the 3 dark gunmetal respirator vents, rises high over both cheeks!
        const cheekRise = clamp((absT - 0.32) / 0.50, 0, 1) * 0.056;
        const xTop = 0.022 + cheekRise + (absT > 0.85 ? (absT - 0.85) * 0.025 : 0);
        const x = xBot + u * (xTop - xBot);
        const chinPoint = Math.max(0, 1 - absT / 0.45) * 0.008;
        return { x, theta, rOffset: 0.026 + chinPoint };
      },
      0.013
    )
  );

  // 2c. Left & Right Full-Wrap Cheek & Temple Side Armor Plates (bridges seamlessly from eye-bottom & brow ALL THE WAY BACK into yellow ear-pods & temple rails!)
  for (const side of [-1, 1]) {
    // Swept Cheekbone & Side-Temple Armor Shield (azimuth 22 deg -> 86 deg!)
    yellowParts.push(
      buildContouredShell(
        10,
        14,
        (u, v) => {
          const absT = 0.34 + v * (1.49 - 0.34); // 19.5 deg .. 85.4 deg (tucks cleanly behind yellow side ear-pod!)
          const theta = side * absT;
          // Front part forms sleek angled cheekplate under eye visor; rear part sweeps high up to seal the ENTIRE temple!
          const tSide = clamp((absT - 0.65) / 0.55, 0, 1);
          const xBot = 0.032 + Math.pow(absT / 1.49, 1.5) * 0.022;
          const xTop = 0.095 + tSide * 0.115 - Math.max(0, absT - 1.25) * 0.04;
          const x = xBot + u * (xTop - xBot);
          // Smooth sculpted cheekbone flare tapering cleanly toward ear-pod
          const flare = Math.sin(clamp(v, 0, 1) * Math.PI) * 0.005;
          return { x, theta, rOffset: 0.025 + flare };
        },
        0.012
      )
    );

    // Swept Upper Eyebrow / Helmet-Lock Hood Plate (frames top of each glowing visor eye & seals forehead-to-temple!)
    yellowParts.push(
      buildContouredShell(
        7,
        12,
        (u, v) => {
          const absT = 0.14 + v * (1.42 - 0.14);
          const theta = side * absT;
          // Fierce downward-angled Movie Bumblebee brow scowl over the eye visor!
          const xBot = 0.148 + Math.sin(v * Math.PI * 0.72) * 0.026 - (1 - v) * 0.012;
          const xTop = 0.244 - Math.pow(absT / 1.42, 1.6) * 0.045;
          const x = xBot + u * (xTop - xBot);
          return { x, theta, rOffset: 0.026 + (1 - u) * 0.004 };
        },
        0.012
      )
    );
  }

  // --- 3. DUAL FIERCE GLOWING CYAN COMBAT VISOR OPTIC LENSES (fills both recessed eye sockets crisply!) ---
  const opticParts = [];
  for (const side of [-1, 1]) {
    opticParts.push(
      buildContouredShell(
        6,
        10,
        (u, v) => {
          // Angled fierce bee-eye combat visor spanning 12 deg -> 50 deg right over Bumblebee's natural eyes!
          const absT = 0.21 + v * (0.84 - 0.21);
          const theta = side * absT;
          const arch = Math.sin(v * Math.PI);
          const xBot = 0.098 + v * 0.014 - arch * 0.006;
          const xTop = 0.132 + v * 0.028 + arch * 0.010;
          const x = xBot + u * (xTop - xBot);
          // Domed armored visor lens protruding slightly out of dark titanium visor bed
          const dome = Math.sin(u * Math.PI) * arch * 0.005;
          return { x, theta, rOffset: 0.019 + dome };
        },
        0.006
      )
    );
  }

  const parts = [
    { name: 'BattleMask_DarkShell', tfBoneNodeIdx: maskNodeIdx, matRole: 'darkCarbon', ...mergeGeos(darkParts) },
    { name: 'BattleMask_YellowArmor', tfBoneNodeIdx: maskNodeIdx, matRole: 'mirrorPaint', ...mergeGeos(yellowParts) },
    { name: 'BattleMask_CyanVisor', tfBoneNodeIdx: maskNodeIdx, matRole: 'maskVisorOptic', ...mergeGeos(opticParts) },
  ];
  const totTris = parts.reduce((s, p) => s + p.idx.length / 3, 0);
  console.log(`Sculpted Full-Wrap Movie 2007 Battle Mask on Bone_mask_026 (${totTris} tris, 170deg ear-to-ear wrap + cyan visor optics!)`);
  return parts;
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

  // 1. Evaluate `vehicle_idle01` exact bone world matrices first (used by 2K 3D-to-UV decal baker, underbody sill split & Camaro bone grafts!)
  const tfVehWorld = evalTfAnimWorld(tf.gltf, tf.bin, 0);

  // 2. Generate 2K Camaro exterior PBR maps (with flush Hood/Roof/Trunk stripes, mail-slot scoop, triangular quarter glass & license pocket!)
  const tfPbr = buildTf2KPbrMaps(tfBaseImg, beeBodyImg, beeEndoImg, tf.gltf, tf.bin, tfVehWorld);
  console.log('Generating 1K Rally-Yellow + Metallic Titanium PBR maps for transplanted bumblebee.glb meshes...');
  const beeBodyPbr = buildBee1KPbrSet(beeBodyImg, false);
  const beeEndoPbr = buildBee1KPbrSet(beeEndoImg, true);
  const beeLegsPbr = buildBee1KPbrSet(beeLegsImg, false);

  // 3. Curved PN-Subdivide TF body split into CarExteriorPanels + TF_Internal_Limbs + TF_Underbody_Tucked (for razor-flat 0% sill!)
  const { carExterior, internalLimbs, underbodyTucked } = subdivideAndSplitTfBody(tf.gltf, tf.bin, 0, tfVehWorld);

  // 4. Extract high-poly Camaro SS wheels + exterior parts (Mirrors, Bowties, Exhausts, 4 Rear Diffuser Fins, Recessed HID Headlights & Fog Lamps!)
  const camaroWheelParts = extractCamaroWheel(camaro.gltf, camaro.bin);
  const camaroBoneGrafts = extractCamaroBoneGrafts(camaro.gltf, camaro.bin, tfVehWorld);

  // 5. Retarget REAL Movie 2007 bumblebee.glb (Head+Eyes + Full Hero Endoskeleton/Arms/5-Fingered Hands/Legs/Feet!) onto TF's 86 bones!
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
      const opticPbr = generateMovieBeeOpticsPbr();
      const optBaseT = addPngTex(opticPbr.basePng, 'MovieBee_Optics_Base');
      const optEmT = addPngTex(opticPbr.emissivePng, 'MovieBee_Optics_Emissive');
      const idx = gltf.materials.length;
      gltf.materials.push({
        name: 'MovieBee_Optics_CyanGlow',
        doubleSided: true,
        alphaMode: 'MASK',
        alphaCutoff: 0.5,
        pbrMetallicRoughness: {
          baseColorTexture: { index: optBaseT },
          metallicFactor: 0.22,
          roughnessFactor: 0.08,
        },
        emissiveTexture: { index: optEmT },
        emissiveFactor: [1.0, 1.0, 1.0],
        extensions: {
          KHR_materials_clearcoat: { clearcoatFactor: 1.0, clearcoatRoughnessFactor: 0.03 },
          KHR_materials_emissive_strength: { emissiveStrength: 1.95 },
        },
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
      // Iconic Camaro SS Golden-Yellow Brembo caliper matching Photo 3 of camaro.glb!
      pbrMetallicRoughness: { baseColorFactor: [0.98, 0.74, 0.06, 1], metallicFactor: 0.38, roughnessFactor: 0.18 },
      extensions: { KHR_materials_clearcoat: { clearcoatFactor: 1.0, clearcoatRoughnessFactor: 0.06 } },
    },
    cap: {
      name: 'CamaroSS_ChevyCap',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.98, 0.76, 0.16, 1], metallicFactor: 0.82, roughnessFactor: 0.18 },
    },
    mirrorPaint: {
      name: 'CamaroSS_MirrorPaint',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.97, 0.81, 0.07, 1], metallicFactor: 0.34, roughnessFactor: 0.12 },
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
    smokedHeadlight: {
      name: 'CamaroSS_SmokedHeadlight',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.24, 0.30, 0.38, 1], metallicFactor: 0.72, roughnessFactor: 0.10 },
      emissiveFactor: [0.32, 0.44, 0.58],
      extensions: {
        KHR_materials_clearcoat: { clearcoatFactor: 1.0, clearcoatRoughnessFactor: 0.04 },
        KHR_materials_emissive_strength: { emissiveStrength: 0.72 },
      },
    },
    xenonGlow: {
      name: 'CamaroSS_XenonHeadlight',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.74, 0.84, 0.94, 1], metallicFactor: 0.18, roughnessFactor: 0.08 },
      emissiveFactor: [0.68, 0.82, 0.96],
      extensions: { KHR_materials_emissive_strength: { emissiveStrength: 1.45 } },
    },
    taillightGlow: {
      name: 'CamaroSS_RedTaillight',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.95, 0.08, 0.05, 1], metallicFactor: 0.1, roughnessFactor: 0.08 },
      emissiveFactor: [1.0, 0.1, 0.05],
      extensions: { KHR_materials_emissive_strength: { emissiveStrength: 3.2 } },
    },
    maskVisorOptic: {
      name: 'BattleMask_VisorOptic',
      doubleSided: true,
      // Crisp electric-cyan armored combat visor (clear saturated cyan glow, zero white bloom washout!)
      pbrMetallicRoughness: { baseColorFactor: [0.06, 0.54, 0.92, 1], metallicFactor: 0.25, roughnessFactor: 0.08 },
      emissiveFactor: [0.10, 0.78, 1.0],
      extensions: {
        KHR_materials_clearcoat: { clearcoatFactor: 1.0, clearcoatRoughnessFactor: 0.04 },
        KHR_materials_emissive_strength: { emissiveStrength: 1.75 },
      },
    },
  };
  for (const [role, def] of Object.entries(camMatDefs)) {
    camMats[role] = gltf.materials.length;
    gltf.materials.push(def);
  }
  camMats.beeOptics = beeMatByOrigIdx[3];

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

  // Skinned Mesh A2: `TF_Underbody_Tucked` (folded internal robot chassis pieces that hung below the 0% Camaro rocker sill;
  // hidden while parked at 0%..4% for a 100% razor-flat Camaro profile, revealed seamlessly once transformation begins!)
  const underbodyMeshIdx = gltf.meshes.length;
  gltf.meshes.push({ name: 'TF_Underbody_Tucked', primitives: [makeSkinnedPrim(underbodyTucked, 0)] });
  const underbodyNodeIdx = gltf.nodes.length;
  gltf.nodes.push({
    name: 'TF_Underbody_Tucked',
    mesh: underbodyMeshIdx,
    skin: 0,
    rotation: gltf.nodes[107].rotation,
  });
  skinParentNode.children.push(underbodyNodeIdx);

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

  // Graft all real camaro.glb exterior parts (Mirrors, Bowties, Exhausts, 4 Rear Diffuser Fins, Recessed Headlights & Fog Lamps!) onto their animated car bones!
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
