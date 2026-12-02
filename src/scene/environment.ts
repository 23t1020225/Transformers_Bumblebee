import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { createAutobotWallEmblem, createDecepticonWallEmblem } from './autobotEmblem';
import type { FactionId } from '../config/modelsCatalog';

export interface ShowroomBrandIdentity {
  faction: FactionId;
  wallTitle: string;
  wallSubtitle: string;
  specTitle: string;
  specSubtitle: string;
  accentColor: string;
}

export interface HangarEnvironment {
  group: THREE.Group;
  update: (dt: number, elapsed: number, transformT: number, accentHex: number) => void;
  emitSparks: (origin: THREE.Vector3, count?: number, spread?: number) => void;
  triggerImpactFlash: (intensity?: number) => void;
  setShowcaseIdentity: (identity: ShowroomBrandIdentity) => void;
}

// ============================================================================
// PROCEDURAL LUXURY ARCHITECTURAL SHOWROOM TEXTURES (MATCHING SKETCH EXACTLY)
// ============================================================================

function createMarbleFloorTextures() {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  // Warm polished ivory-cream gallery stone base (exact champagne-cream tone of sketch)
  ctx.fillStyle = '#e2dbd0';
  ctx.fillRect(0, 0, size, size);

  let seed = 4207;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 85; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 55 + rand() * 165;
    const grad = ctx.createRadialGradient(x, y, 8, x, y, r);
    const warm = rand() > 0.42;
    grad.addColorStop(0, warm ? 'rgba(198, 182, 158, 0.28)' : 'rgba(248, 244, 236, 0.26)');
    grad.addColorStop(1, 'rgba(226, 219, 208, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Organic travertine/marble veining
  for (let v = 0; v < 30; v++) {
    ctx.beginPath();
    let vx = rand() * size;
    let vy = rand() * size;
    ctx.moveTo(vx, vy);
    const angle = rand() * Math.PI * 2;
    for (let step = 0; step < 9; step++) {
      vx += Math.cos(angle + (rand() - 0.5) * 0.85) * (35 + rand() * 48);
      vy += Math.sin(angle + (rand() - 0.5) * 0.85) * (35 + rand() * 48);
      ctx.lineTo(vx, vy);
    }
    ctx.strokeStyle = `rgba(170, 154, 134, ${0.14 + rand() * 0.14})`;
    ctx.lineWidth = 1.2 + rand() * 2.4;
    ctx.stroke();
  }

  // Large architectural marble tile grout lines
  const half = size / 2;
  ctx.strokeStyle = 'rgba(145, 132, 114, 0.30)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, half - 2, half - 2);
  ctx.strokeRect(half + 1, 1, half - 2, half - 2);
  ctx.strokeRect(1, half + 1, half - 2, half - 2);
  ctx.strokeRect(half + 1, half + 1, half - 2, half - 2);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#404040';
  rCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 36; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rad = 36 + rand() * 90;
    const g = rCtx.createRadialGradient(x, y, 4, x, y, rad);
    g.addColorStop(0, rand() > 0.5 ? 'rgba(30,30,30,0.45)' : 'rgba(88,88,88,0.35)');
    g.addColorStop(1, 'rgba(64,64,64,0)');
    rCtx.fillStyle = g;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(9, 9);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(9, 9);

  return { colorMap, roughnessMap };
}

function createGalleryWallTexture(withSunbeams = false): THREE.CanvasTexture {
  const W = 2048;
  const H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Clean architectural warm-white wall panels
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#ded9cf');
  bg.addColorStop(0.1, '#efece5');
  bg.addColorStop(0.76, '#ebe7df');
  bg.addColorStop(1, '#d7d1c6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal daylight shafts falling across left half of back wall from left glass windows
  if (withSunbeams) {
    ctx.save();
    for (const [sx, sw, alpha] of [
      [260, 210, 0.14],
      [540, 175, 0.11],
      [780, 145, 0.08],
    ]) {
      const g = ctx.createLinearGradient(sx, 0, sx + 220, H * 0.85);
      g.addColorStop(0, `rgba(255, 253, 248, ${alpha})`);
      g.addColorStop(1, 'rgba(255, 253, 248, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx + sw, 0);
      ctx.lineTo(sx + sw + 340, H * 0.88);
      ctx.lineTo(sx + 340, H * 0.88);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Razor-sharp vertical architectural reveal seams (exact spacing of sketch)
  const panelCount = 11;
  for (let i = 1; i < panelCount; i++) {
    const sx = (i / panelCount) * W;
    ctx.fillStyle = 'rgba(20, 22, 26, 0.84)';
    ctx.fillRect(sx - 2, 0, 4, H);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.fillRect(sx + 2, 0, 2, H);
  }

  // Signature crisp black recessed shadow-gap reveal at top ceiling junction & bottom plinth
  ctx.fillStyle = 'rgba(18, 18, 20, 0.92)';
  ctx.fillRect(0, 0, W, 22);
  ctx.fillStyle = 'rgba(28, 26, 24, 0.78)';
  ctx.fillRect(0, H - 18, W, 18);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createBrushedChampagneTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Radial brushed champagne-taupe metallic sheen (exact warm metallic gradient of sketch!)
  const g = ctx.createRadialGradient(cx, cy, 18, cx, cy, 256);
  g.addColorStop(0, '#c8b69d');
  g.addColorStop(0.45, '#b29e83');
  g.addColorStop(0.8, '#8d7a62');
  g.addColorStop(1, '#5d4f3e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Subtle anisotropic brushed highlight wedges
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 2) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a + 0.55);
    const wg = ctx.createLinearGradient(-120, 0, 120, 0);
    wg.addColorStop(0, 'rgba(255, 246, 232, 0)');
    wg.addColorStop(0.5, 'rgba(255, 246, 232, 0.14)');
    wg.addColorStop(1, 'rgba(255, 246, 232, 0)');
    ctx.fillStyle = wg;
    ctx.fillRect(-120, 0, 240, 256);
    ctx.restore();
  }

  for (let r = 10; r < 252; r += 3) {
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(255,244,226,0.07)' : 'rgba(38,28,18,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function fitCanvasFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight: string,
  family: string
): number {
  let size = maxSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 4;
  }
  return Math.max(minSize, size);
}

function createBrandWallSignTexture(title = 'B-127', subtitle = 'CAMARO'): THREE.CanvasTexture {
  const W = 1280;
  const H = 448;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);

  const cleanTitle = (title || 'B-127').trim().toUpperCase();
  const cleanSubRaw = (subtitle || 'SHOWCASE').trim().toUpperCase();
  const formattedSub =
    cleanSubRaw.length <= 10 && !cleanSubRaw.includes('  ')
      ? cleanSubRaw.split('').join(' ')
      : cleanSubRaw;

  const fontFamily = '"Chakra Petch", "Segoe UI", system-ui, sans-serif';
  const titleSize = fitCanvasFont(ctx, cleanTitle, W - 76, 206, 86, '700', fontFamily);
  const subSize = fitCanvasFont(ctx, formattedSub, W - 84, 92, 46, '700', fontFamily);

  // Bold 3D Brushed Dark-Chrome Wall Lettering
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // Extruded wall shadow pass
  ctx.fillStyle = 'rgba(16, 16, 18, 0.28)';
  ctx.font = `700 ${titleSize}px ${fontFamily}`;
  ctx.fillText(cleanTitle, 38, 174);
  ctx.font = `700 ${subSize}px ${fontFamily}`;
  ctx.fillText(formattedSub, 46, 314);

  // Brushed dark-chrome metallic gradient
  const textGrad = ctx.createLinearGradient(0, 62, 0, 365);
  textGrad.addColorStop(0, '#6c727a');
  textGrad.addColorStop(0.32, '#22252b');
  textGrad.addColorStop(0.56, '#4c525b');
  textGrad.addColorStop(1, '#16181c');

  ctx.fillStyle = textGrad;
  ctx.font = `700 ${titleSize}px ${fontFamily}`;
  ctx.fillText(cleanTitle, 26, 162);
  ctx.strokeStyle = 'rgba(255, 250, 238, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.strokeText(cleanTitle, 26, 162);

  ctx.fillStyle = textGrad;
  ctx.font = `700 ${subSize}px ${fontFamily}`;
  ctx.fillText(formattedSub, 34, 302);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createSpecCardTexture(
  specTitle = 'CAMARO CONCEPT',
  specSubtitle = 'B-127 AUTOBOT · TRANSFORMING SHOWCASE',
  accentColor = '#c89a2c'
): THREE.CanvasTexture {
  const W = 512;
  const H = 320;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f3f0ea';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = accentColor || '#c89a2c';
  ctx.fillRect(32, 30, 84, 5);

  const cleanTitle = (specTitle || 'SHOWCASE').trim().toUpperCase();
  const cleanSub = (specSubtitle || 'TRANSFORMING SHOWCASE').trim().toUpperCase();

  ctx.fillStyle = '#1b1d22';
  const titleFontSize = fitCanvasFont(
    ctx,
    cleanTitle,
    W - 64,
    28,
    18,
    '700',
    '"Chakra Petch", system-ui, sans-serif'
  );
  ctx.font = `700 ${titleFontSize}px "Chakra Petch", system-ui, sans-serif`;
  ctx.fillText(cleanTitle, 32, 72);

  ctx.fillStyle = '#6c665f';
  const subFontSize = fitCanvasFont(
    ctx,
    cleanSub,
    W - 64,
    14,
    11,
    '600',
    '"Be Vietnam Pro", system-ui, sans-serif'
  );
  ctx.font = `600 ${subFontSize}px "Be Vietnam Pro", system-ui, sans-serif`;
  ctx.fillText(cleanSub, 32, 98);

  // Subtle horizontal text lines on left + clean circular badge emblem on right (matching sketch!)
  ctx.fillStyle = 'rgba(42, 40, 38, 0.38)';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(32, 134 + i * 24, i === 5 ? 180 : 250 - (i % 2) * 32, 5);
  }

  // Right emblem circle with sleek coupe silhouette
  ctx.strokeStyle = '#25272c';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(396, 184, 62, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(350, 194);
  ctx.lineTo(368, 178);
  ctx.lineTo(392, 168);
  ctx.lineTo(426, 172);
  ctx.lineTo(444, 188);
  ctx.lineTo(442, 198);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(374, 198, 9, 0, Math.PI * 2);
  ctx.arc(422, 198, 9, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWindowCityBackdropTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#cddae6');
  sky.addColorStop(0.58, '#e2e9ef');
  sky.addColorStop(1, '#c8d0d8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  let seed = 8081;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  let bx = 0;
  while (bx < W) {
    const bw = 62 + Math.floor(rand() * 98);
    const bh = 210 + Math.floor(rand() * 255);
    const topY = H - bh;
    const shade = 158 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${shade - 8}, ${shade}, ${shade + 12})`;
    ctx.fillRect(bx, topY, bw, bh);

    // Modern architectural glass curtain-wall grid
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    for (let wy = topY + 12; wy < H - 10; wy += 16) {
      ctx.fillRect(bx + 6, wy, bw - 12, 6);
    }
    ctx.strokeStyle = 'rgba(85, 100, 116, 0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, topY, bw, bh);
    bx += bw + 10 + Math.floor(rand() * 22);
  }

  // Daylight soft aerial haze
  const veil = ctx.createLinearGradient(0, 0, 0, H);
  veil.addColorStop(0, 'rgba(238, 243, 248, 0.28)');
  veil.addColorStop(1, 'rgba(226, 228, 232, 0.40)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createUnderPodiumGlowTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(cx, cy, 162, cx, cy, 254);
  g.addColorStop(0, 'rgba(255, 226, 174, 0)');
  g.addColorStop(0.3, 'rgba(255, 236, 196, 0.92)');
  g.addColorStop(0.56, 'rgba(255, 218, 158, 0.42)');
  g.addColorStop(1, 'rgba(255, 210, 145, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 254, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSparkSprite(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(255, 230, 170, 0.85)');
  grad.addColorStop(1, 'rgba(255, 180, 60, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

// ============================================================================
// CUSTOM ESPRESSO-BRONZE MIRROR PODIUM REFLECTOR SHADER (LINEAR HDR CLEAN)
// ============================================================================
const PodiumMirrorReflectorShader = {
  name: 'PodiumMirrorReflectorShader',
  uniforms: {
    color: { value: new THREE.Color(0xe8d9c4) },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uIntensity: { value: 0.62 },
    uBlur: { value: 0.001 },
    uFadeStart: { value: 3.85 },
    uFadeEnd: { value: 4.30 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorldPos;

    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPosition.xyz;
      vUv = textureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uIntensity;
    uniform float uBlur;
    uniform float uFadeStart;
    uniform float uFadeEnd;
    varying vec4 vUv;
    varying vec3 vWorldPos;

    void main() {
      vec2 projUv = vUv.xy / max(vUv.w, 0.0001);
      float dist = length(vWorldPos.xz);
      float edgeFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, dist);
      if (edgeFade <= 0.002) discard;

      float b = uBlur * (0.65 + dist * 0.05);
      vec3 acc = texture2D(tDiffuse, projUv).rgb * 0.38;
      acc += texture2D(tDiffuse, projUv + vec2( b,  0.0)).rgb * 0.11;
      acc += texture2D(tDiffuse, projUv + vec2(-b,  0.0)).rgb * 0.11;
      acc += texture2D(tDiffuse, projUv + vec2( 0.0,  b)).rgb * 0.11;
      acc += texture2D(tDiffuse, projUv + vec2( 0.0, -b)).rgb * 0.11;
      acc += texture2D(tDiffuse, projUv + vec2( b * 0.7,  b * 0.7)).rgb * 0.045;
      acc += texture2D(tDiffuse, projUv + vec2(-b * 0.7,  b * 0.7)).rgb * 0.045;
      acc += texture2D(tDiffuse, projUv + vec2( b * 0.7, -b * 0.7)).rgb * 0.045;
      acc += texture2D(tDiffuse, projUv + vec2(-b * 0.7, -b * 0.7)).rgb * 0.045;

      vec3 refl = min(acc * color, vec3(1.42));

      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      float ndv = clamp(viewDir.y, 0.0, 1.0);
      float fresnel = mix(0.56, 1.0, pow(1.0 - ndv, 2.1));

      float alpha = clamp(uIntensity * fresnel * edgeFade, 0.0, 0.80);
      gl_FragColor = vec4(refl, alpha);
    }
  `,
};

// ============================================================================
// SCULPTURAL SWEPT CURVED ARCHITECTURAL ARCH (EXACT LEFT RIBBON OF SKETCH!)
// ============================================================================
function buildSculpturalArch(
  curve: THREE.CatmullRomCurve3,
  depthZ: number,
  thicknessXY: number,
  segments = 56
): THREE.BufferGeometry {
  const pts = curve.getPoints(segments);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zAxis = new THREE.Vector3(0, 0, 1);
  const tangent = new THREE.Vector3();
  const normalXY = new THREE.Vector3();

  const hz = depthZ * 0.5;
  const ht = thicknessXY * 0.5;
  const profile: Array<[number, number]> = [
    [-ht, -hz],
    [ht, -hz],
    [ht, hz],
    [-ht, hz],
  ];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    curve.getTangent(u, tangent).normalize();
    normalXY.crossVectors(tangent, zAxis).normalize();

    const p = pts[i];
    for (let j = 0; j < 4; j++) {
      const [pn, pz] = profile[j];
      positions.push(
        p.x + normalXY.x * pn,
        p.y + normalXY.y * pn,
        p.z + pz
      );
      uvs.push(j / 4, u);
    }
  }

  for (let i = 0; i < segments; i++) {
    const r0 = i * 4;
    const r1 = (i + 1) * 4;
    for (let j = 0; j < 4; j++) {
      const jn = (j + 1) % 4;
      indices.push(r0 + j, r0 + jn, r1 + jn, r0 + j, r1 + jn, r1 + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Curved sculptural matte-white spec pedestal following podium arc (exact sketch shape!)
function buildCurvedSpecPedestal(
  rInner: number,
  rOuter: number,
  arcAngle: number,
  hBack: number,
  hFront: number,
  segs = 18
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number]
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let i = 0; i < segs; i++) {
    const a0 = -arcAngle * 0.5 + (i / segs) * arcAngle;
    const a1 = -arcAngle * 0.5 + ((i + 1) / segs) * arcAngle;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    const bi0: [number, number, number] = [c0 * rInner, 0, s0 * rInner];
    const bi1: [number, number, number] = [c1 * rInner, 0, s1 * rInner];
    const bo0: [number, number, number] = [c0 * rOuter, 0, s0 * rOuter];
    const bo1: [number, number, number] = [c1 * rOuter, 0, s1 * rOuter];

    const ti0: [number, number, number] = [c0 * rInner, hBack, s0 * rInner];
    const ti1: [number, number, number] = [c1 * rInner, hBack, s1 * rInner];
    const to0: [number, number, number] = [c0 * rOuter, hFront, s0 * rOuter];
    const to1: [number, number, number] = [c1 * rOuter, hFront, s1 * rOuter];

    // Outer curved front wall, inner curved back wall, sloped top reading surface
    pushQuad(bo0, bo1, to1, to0);
    pushQuad(bi1, bi0, ti0, ti1);
    pushQuad(to0, to1, ti1, ti0);

    if (i === 0) pushQuad(bi0, bo0, to0, ti0);
    if (i === segs - 1) pushQuad(bo1, bi1, ti1, to1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface SparkParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ChandelierTierRef {
  tierGroup: THREE.Group;
  cables: THREE.Mesh[];
  baseY: number;
  retractedY: number;
  halfH: number;
}

// ============================================================================
// FLAGSHIP SHOWROOM B-127 CAMARO (MATCHED TO APPROVED CONCEPT SKETCH!)
// ============================================================================
export function createHangarEnvironment(scene: THREE.Scene): HangarEnvironment {
  const group = new THREE.Group();
  scene.add(group);

  // Align showroom architectural axes cleanly perpendicular to the default 0% hero camera (-4.3, 1.54, 7.3)
  // so left = glass curtain windows + curved white twin-LED arch, right-center = Autobot B-127 wall + spec pedestal!
  const showroomRoom = new THREE.Group();
  showroomRoom.rotation.y = -0.53;
  group.add(showroomRoom);

  scene.background = new THREE.Color(0xdfd9cf);
  const fog = new THREE.FogExp2(0xdfd9cf, 0.0085);
  scene.fog = fog;

  // ==========================================================================
  // 1. POLISHED WARM IVORY-CREAM MARBLE GALLERY FLOOR (y = -0.15m)
  // ==========================================================================
  const { colorMap: marbleColor, roughnessMap: marbleRough } = createMarbleFloorTextures();
  const galleryFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshStandardMaterial({
      map: marbleColor,
      roughnessMap: marbleRough,
      roughness: 0.25,
      metalness: 0.06,
      envMapIntensity: 0.72,
    })
  );
  galleryFloor.rotation.x = -Math.PI / 2;
  galleryFloor.position.y = -0.15;
  galleryFloor.receiveShadow = true;
  showroomRoom.add(galleryFloor);

  // ==========================================================================
  // 2. FLOATING ESPRESSO-BRONZE MIRROR SHOWCASE PODIUM (r = 4.35m, y = 0.0m)
  // ==========================================================================
  const podiumGroup = new THREE.Group();
  showroomRoom.add(podiumGroup);

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(4.06, 4.02, 0.065, 80),
    new THREE.MeshStandardMaterial({ color: 0x161210, metalness: 0.65, roughness: 0.45 })
  );
  plinth.position.y = -0.118;
  podiumGroup.add(plinth);

  // Warm golden-white hover glow spilling outward onto the marble floor beneath the podium lip
  const underGlowPlaneMat = new THREE.MeshBasicMaterial({
    map: createUnderPodiumGlowTexture(),
    color: 0xffecd2,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const underGlowPlane = new THREE.Mesh(new THREE.PlaneGeometry(11.0, 11.0), underGlowPlaneMat);
  underGlowPlane.rotation.x = -Math.PI / 2;
  underGlowPlane.position.y = -0.146;
  underGlowPlane.renderOrder = 1;
  podiumGroup.add(underGlowPlane);

  // Continuous glowing warm-white underside hover LED ring tucked right under the podium lip
  const underLedMat = new THREE.MeshStandardMaterial({
    color: 0xfffaf0,
    emissive: 0xffe4b5,
    emissiveIntensity: 1.78,
    roughness: 0.14,
  });
  const underLedRing = new THREE.Mesh(new THREE.TorusGeometry(4.28, 0.034, 14, 128), underLedMat);
  underLedRing.rotation.x = Math.PI / 2;
  underLedRing.position.y = -0.104;
  podiumGroup.add(underLedRing);

  // Main liquid espresso-bronze mirror podium deck (deep rich dark bronze for vivid Camaro reflection!)
  const podiumSideMat = new THREE.MeshStandardMaterial({
    color: 0x1d1611,
    metalness: 0.78,
    roughness: 0.24,
    envMapIntensity: 0.75,
  });
  const podiumTopMat = new THREE.MeshStandardMaterial({
    color: 0x0d0907,
    metalness: 0.42,
    roughness: 0.12,
    envMapIntensity: 0.42,
  });
  const podiumDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(4.35, 4.38, 0.088, 96),
    [podiumSideMat, podiumTopMat, podiumSideMat]
  );
  podiumDeck.position.y = -0.046;
  podiumDeck.receiveShadow = true;
  podiumDeck.castShadow = true;
  podiumGroup.add(podiumDeck);

  // Fine brushed champagne-bronze top rim bezel
  const podiumRimBezel = new THREE.Mesh(
    new THREE.TorusGeometry(4.34, 0.015, 10, 128),
    new THREE.MeshStandardMaterial({ color: 0x947e63, metalness: 0.88, roughness: 0.22 })
  );
  podiumRimBezel.rotation.x = Math.PI / 2;
  podiumRimBezel.position.y = -0.002;
  podiumGroup.add(podiumRimBezel);

  // Real-time crisp planar Reflector scoped cleanly to the espresso-bronze podium surface!
  const reflector = new Reflector(new THREE.CircleGeometry(4.28, 96), {
    shader: PodiumMirrorReflectorShader,
    color: 0xdcc8ad,
    textureWidth: 768,
    textureHeight: 768,
    clipBias: 0.003,
    multisample: 2,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0.0015;
  reflector.renderOrder = 2;
  const reflMat = reflector.material as THREE.ShaderMaterial;
  reflMat.uniforms.uIntensity.value = 0.68;
  reflMat.transparent = true;
  reflMat.depthWrite = false;
  podiumGroup.add(reflector);

  // Crisp flush white circular LED outline ring on the dark bronze podium surface (r = 3.16m matching sketch!)
  const innerLedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfffaf0,
    emissiveIntensity: 1.72,
    roughness: 0.1,
  });
  const innerLedRing = new THREE.Mesh(new THREE.TorusGeometry(3.16, 0.022, 12, 128), innerLedMat);
  innerLedRing.rotation.x = Math.PI / 2;
  innerLedRing.position.y = 0.004;
  podiumGroup.add(innerLedRing);

  // ==========================================================================
  // 3. RECESSED CHAMPAGNE CEILING CANOPY + TELESCOPIC 3-TIER CHANDELIER RINGS
  //    (Car 0%: iconic low gallery framing y = 3.74m..5.40m matching sketch!
  //     Robot 100%: smoothly telescopes upward on cables to y = 5.02m+ clear!)
  // ==========================================================================
  const ceilingY = 6.18;
  const soffitY = 6.08;
  const ceilingGroup = new THREE.Group();
  showroomRoom.add(ceilingGroup);

  const ceilingWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf2eee7,
    emissive: 0xe6e0d6,
    emissiveIntensity: 0.42,
    roughness: 0.72,
    metalness: 0.02,
  });
  const mainCeiling = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), ceilingWhiteMat);
  mainCeiling.rotation.x = Math.PI / 2;
  mainCeiling.position.y = ceilingY;
  ceilingGroup.add(mainCeiling);

  const champagneTex = createBrushedChampagneTexture();
  const champagneSoffitMat = new THREE.MeshStandardMaterial({
    map: champagneTex,
    color: 0xdccab2,
    emissive: 0x5c4d3c,
    emissiveIntensity: 0.25,
    metalness: 0.68,
    roughness: 0.28,
    envMapIntensity: 1.15,
  });
  const canopyRimMat = new THREE.MeshStandardMaterial({
    color: 0x9b8870,
    metalness: 0.74,
    roughness: 0.28,
    envMapIntensity: 1.05,
  });
  const matteBlackRingMat = new THREE.MeshStandardMaterial({
    color: 0x0a0b0d,
    metalness: 0.08,
    roughness: 0.76,
    envMapIntensity: 0.22,
  });
  const warmGoldInnerMat = new THREE.MeshStandardMaterial({
    color: 0xd4b27c,
    emissive: 0x5c4624,
    emissiveIntensity: 0.22,
    metalness: 0.8,
    roughness: 0.26,
    side: THREE.BackSide,
    envMapIntensity: 1.15,
  });
  const ceilingLedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfffaf0,
    emissiveIntensity: 1.66,
    roughness: 0.1,
  });

  // Wide recessed circular champagne-bronze canopy (r = 4.68m, bottom LED halo at y = 5.42m)
  const canopyDisc = new THREE.Mesh(new THREE.CircleGeometry(4.56, 96), champagneSoffitMat);
  canopyDisc.rotation.x = Math.PI / 2;
  canopyDisc.position.y = soffitY;
  ceilingGroup.add(canopyDisc);

  const canopyOuterWall = new THREE.Mesh(
    new THREE.CylinderGeometry(4.78, 4.78, 0.76, 96, 1, true),
    canopyRimMat
  );
  canopyOuterWall.position.y = 5.8;
  ceilingGroup.add(canopyOuterWall);

  const canopyInnerWall = new THREE.Mesh(
    new THREE.CylinderGeometry(4.54, 4.54, 0.76, 96, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x9c8a72,
      metalness: 0.76,
      roughness: 0.28,
      side: THREE.BackSide,
    })
  );
  canopyInnerWall.position.y = 5.8;
  ceilingGroup.add(canopyInnerWall);

  // Thick continuous glowing white LED halo ring flush on bottom rim of champagne canopy
  const canopyHaloRing = new THREE.Mesh(new THREE.TorusGeometry(4.66, 0.088, 16, 128), ceilingLedMat);
  canopyHaloRing.rotation.x = Math.PI / 2;
  canopyHaloRing.position.y = 5.42;
  ceilingGroup.add(canopyHaloRing);

  // 3 Stepped Concentric Black + Champagne-Gold + White-LED Chandelier Rings (telescopic!)
  const tierConfigs = [
    { r: 2.66, h: 0.34, baseY: 4.54, retractedY: 5.54, tube: 0.048 },
    { r: 1.94, h: 0.30, baseY: 4.14, retractedY: 5.26, tube: 0.042 },
    { r: 1.28, h: 0.26, baseY: 3.76, retractedY: 5.02, tube: 0.036 },
  ];
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x18181a, metalness: 0.7, roughness: 0.4 });
  const unitCableGeo = new THREE.CylinderGeometry(0.009, 0.009, 1.0, 6);
  const chandelierTiers: ChandelierTierRef[] = [];

  for (const cfg of tierConfigs) {
    const tierGroup = new THREE.Group();
    tierGroup.position.y = cfg.baseY;
    ceilingGroup.add(tierGroup);

    // Matte jet-black outer band
    const outerBand = new THREE.Mesh(
      new THREE.CylinderGeometry(cfg.r, cfg.r, cfg.h, 80, 1, true),
      matteBlackRingMat
    );
    tierGroup.add(outerBand);

    // Brushed champagne-gold inner face
    const innerBand = new THREE.Mesh(
      new THREE.CylinderGeometry(cfg.r - 0.11, cfg.r - 0.11, cfg.h, 80, 1, true),
      warmGoldInnerMat
    );
    tierGroup.add(innerBand);

    // Sealed top trim lip
    const topCap = new THREE.Mesh(
      new THREE.RingGeometry(cfg.r - 0.11, cfg.r, 80),
      matteBlackRingMat
    );
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = cfg.h * 0.5;
    tierGroup.add(topCap);

    // Bright continuous white bottom LED ring
    const ledRing = new THREE.Mesh(
      new THREE.TorusGeometry(cfg.r - 0.055, cfg.tube, 14, 96),
      ceilingLedMat
    );
    ledRing.rotation.x = Math.PI / 2;
    ledRing.position.y = -cfg.h * 0.5;
    tierGroup.add(ledRing);

    // 6 thin black suspension cables anchored to soffitY (scale dynamically during telescopic lift!)
    const cables: THREE.Mesh[] = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.25;
      const cable = new THREE.Mesh(unitCableGeo, cableMat);
      const len = Math.max(0.05, soffitY - (cfg.baseY + cfg.h * 0.5));
      cable.scale.set(1, len, 1);
      cable.position.set(
        Math.cos(a) * (cfg.r - 0.055),
        soffitY - len * 0.5,
        Math.sin(a) * (cfg.r - 0.055)
      );
      ceilingGroup.add(cable);
      cables.push(cable);
    }

    chandelierTiers.push({
      tierGroup,
      cables,
      baseY: cfg.baseY,
      retractedY: cfg.retractedY,
      halfH: cfg.h * 0.5,
    });
  }

  // ==========================================================================
  // 4. BOLD SWEEPING WHITE CURVED ARCH + TWIN RECESSED LED LINES (LEFT SIDE)
  //    (Curves gracefully from left marble floor into ceiling right next to canopy!)
  // ==========================================================================
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-6.15, -0.15, -2.55),
    new THREE.Vector3(-5.55, 1.95, -2.8),
    new THREE.Vector3(-4.55, 4.15, -2.55),
    new THREE.Vector3(-3.05, 5.95, -1.95),
  ]);
  const archWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1eee8,
    roughness: 0.38,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const archRibbon = new THREE.Mesh(buildSculpturalArch(archCurve, 2.05, 0.36, 56), archWhiteMat);
  archRibbon.castShadow = true;
  archRibbon.receiveShadow = true;
  showroomRoom.add(archRibbon);

  // Twin parallel glowing white LED strips inlaid on the front/inner face of the arch (matching sketch!)
  for (const offsetZ of [-0.36, 0.36]) {
    const ledPts = archCurve.getPoints(48).map((p, idx, arr) => {
      const u = idx / (arr.length - 1);
      const t = archCurve.getTangent(u).normalize();
      const inward = new THREE.Vector3(t.y, -t.x, 0).normalize();
      return p.clone().addScaledVector(inward, 0.19).add(new THREE.Vector3(0, 0, offsetZ));
    });
    const ledCurve = new THREE.CatmullRomCurve3(ledPts);
    const ledTube = new THREE.Mesh(new THREE.TubeGeometry(ledCurve, 56, 0.025, 8, false), ceilingLedMat);
    showroomRoom.add(ledTube);
  }

  // ==========================================================================
  // 5. ENCLOSING LUXURY MATTE-WHITE GALLERY WALLS + AUTOBOT B-127 FEATURE WALL
  //    + LEFT PANORAMIC GLASS SHOWROOM WINDOWS + RIGHT BRONZE WOOD TRIM
  // ==========================================================================
  const backWallTex = createGalleryWallTexture(true);
  const sideWallTex = createGalleryWallTexture(false);
  const backWallMat = new THREE.MeshStandardMaterial({
    map: backWallTex,
    roughness: 0.62,
    metalness: 0.04,
  });
  const sideWallMat = new THREE.MeshStandardMaterial({
    map: sideWallTex,
    roughness: 0.65,
    metalness: 0.04,
  });

  const wallH = ceilingY + 0.15;
  const wallCenterY = wallH * 0.5 - 0.15;

  // Main rear feature gallery wall (z_room = -8.2, x = -5.2..+11.0 so left glass window bay shines right behind the curved arch!)
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(16.2, wallH), backWallMat);
  backWall.position.set(2.9, wallCenterY, -8.2);
  backWall.receiveShadow = true;
  showroomRoom.add(backWall);

  // Right luxury gallery wall (x_room = +10.8) + warm bronze-wood corner trim panel (matching sketch right edge!)
  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(22.4, wallH), sideWallMat);
  rightWall.position.set(10.8, wallCenterY, 2.9);
  rightWall.rotation.y = -Math.PI / 2;
  showroomRoom.add(rightWall);

  const rightWoodTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, wallH, 0.45),
    new THREE.MeshStandardMaterial({ color: 0x6f5945, roughness: 0.44, metalness: 0.25 })
  );
  rightWoodTrim.position.set(10.35, wallCenterY, -7.98);
  showroomRoom.add(rightWoodTrim);

  // Front enclosing gallery wall behind camera (z_room = +13.8) so 360° orbit is 100% enclosed!
  const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(24, wallH), sideWallMat);
  frontWall.position.set(0.2, wallCenterY, 13.8);
  frontWall.rotation.y = Math.PI;
  showroomRoom.add(frontWall);

  // True 3D Beveled Metallic Wall Emblems (Autobot + Decepticon official crest geometry!) centered cleanly inside panel 4..5
  const autobotEmblem = createAutobotWallEmblem(0.58);
  autobotEmblem.position.set(1.42, 2.28, -8.18);
  showroomRoom.add(autobotEmblem);

  const decepticonEmblem = createDecepticonWallEmblem(0.58);
  decepticonEmblem.position.set(1.42, 2.28, -8.18);
  decepticonEmblem.visible = false;
  showroomRoom.add(decepticonEmblem);

  // Crisp Brushed Dark-Chrome Wall Sign mounted beside the 3D Faction Emblem!
  let brandSignTex = createBrandWallSignTexture('B-127', 'CAMARO');
  const brandSignMat = new THREE.MeshStandardMaterial({
    map: brandSignTex,
    transparent: true,
    roughness: 0.28,
    metalness: 0.48,
    depthWrite: false,
  });
  const brandSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.54), brandSignMat);
  brandSign.position.set(4.52, 2.32, -8.13);
  showroomRoom.add(brandSign);

  // Left Panoramic Glass Curtain Window Wall (x_room = -9.6) with daylight glass-tower skyline
  const windowBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(22.8, wallH),
    new THREE.MeshBasicMaterial({ map: createWindowCityBackdropTexture() })
  );
  windowBackdrop.position.set(-10.1, wallCenterY, 2.6);
  windowBackdrop.rotation.y = Math.PI / 2;
  showroomRoom.add(windowBackdrop);

  // Crisp dark anodized aluminum showroom window mullions (vertical + horizontal grid)
  const mullionMat = new THREE.MeshStandardMaterial({
    color: 0x22262c,
    metalness: 0.8,
    roughness: 0.3,
  });
  for (let z = -8.0; z <= 13.4; z += 2.38) {
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, wallH, 0.085), mullionMat);
    vBar.position.set(-9.65, wallCenterY, z);
    showroomRoom.add(vBar);
  }
  for (const hy of [0.06, 2.05, 4.1, 6.08]) {
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 22.4), mullionMat);
    hBar.position.set(-9.65, hy, 2.6);
    showroomRoom.add(hBar);
  }

  // Rear-left recessed window extension & mullions shining right behind the sweeping white arch!
  const cornerWindowBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, wallH),
    new THREE.MeshBasicMaterial({ map: createWindowCityBackdropTexture() })
  );
  cornerWindowBackdrop.position.set(-7.6, wallCenterY, -8.35);
  showroomRoom.add(cornerWindowBackdrop);
  for (const vx of [-8.8, -7.2, -5.6]) {
    const vRear = new THREE.Mesh(new THREE.BoxGeometry(0.085, wallH, 0.14), mullionMat);
    vRear.position.set(vx, wallCenterY, -8.22);
    showroomRoom.add(vRear);
  }
  for (const hy of [0.06, 2.05, 4.1, 6.08]) {
    const hRear = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.08, 0.12), mullionMat);
    hRear.position.set(-7.6, hy, -8.22);
    showroomRoom.add(hRear);
  }

  // ==========================================================================
  // 6. SCULPTED CURVED MATTE-WHITE SPEC PEDESTAL (EXACT FRONT-RIGHT RIM MONOLITH!)
  // ==========================================================================
  const pedestalGroup = new THREE.Group();
  // Oriented cleanly along the front-right outer rim of the r=4.35m podium (angle ~ +0.58 rad in room space!)
  pedestalGroup.rotation.y = -0.58;
  showroomRoom.add(pedestalGroup);

  const pedMat = new THREE.MeshStandardMaterial({
    color: 0xf1eee8,
    roughness: 0.32,
    metalness: 0.05,
  });
  const pedGeo = buildCurvedSpecPedestal(3.62, 4.18, 0.34, 0.82, 0.62, 16);
  const pedMesh = new THREE.Mesh(pedGeo, pedMat);
  pedMesh.position.y = -0.002;
  pedMesh.castShadow = true;
  pedMesh.receiveShadow = true;
  pedestalGroup.add(pedMesh);

  // Printed spec plaque flush on top slope of curved pedestal
  let specCardTex = createSpecCardTexture(
    'CAMARO CONCEPT',
    'B-127 AUTOBOT · TRANSFORMING SHOWCASE',
    '#c89a2c'
  );
  const specPlaqueMat = new THREE.MeshStandardMaterial({
    map: specCardTex,
    roughness: 0.38,
    metalness: 0.04,
  });
  const specPlaque = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.50), specPlaqueMat);
  specPlaque.position.set(3.9, 0.728, 0);
  specPlaque.rotation.set(0, Math.PI / 2, 0);
  specPlaque.rotateX(-Math.PI / 2 + 0.345);
  pedestalGroup.add(specPlaque);

  let lastIdentityKey = 'autobot|B-127|CAMARO|CAMARO CONCEPT|B-127 AUTOBOT · TRANSFORMING SHOWCASE|#c89a2c';

  function setShowcaseIdentity(identity: ShowroomBrandIdentity) {
    const key = [
      identity.faction,
      identity.wallTitle,
      identity.wallSubtitle,
      identity.specTitle,
      identity.specSubtitle,
      identity.accentColor,
    ].join('|');
    if (key === lastIdentityKey) return;
    lastIdentityKey = key;

    const isDecepticon = identity.faction === 'decepticon';
    autobotEmblem.visible = !isDecepticon;
    decepticonEmblem.visible = isDecepticon;

    const nextWallTex = createBrandWallSignTexture(identity.wallTitle, identity.wallSubtitle);
    brandSignMat.map = nextWallTex;
    brandSignMat.needsUpdate = true;
    brandSignTex.dispose();
    brandSignTex = nextWallTex;

    const nextSpecTex = createSpecCardTexture(
      identity.specTitle,
      identity.specSubtitle,
      identity.accentColor
    );
    specPlaqueMat.map = nextSpecTex;
    specPlaqueMat.needsUpdate = true;
    specCardTex.dispose();
    specCardTex = nextSpecTex;
  }

  // ==========================================================================
  // 7. HIGH-KEY LUXURY SHOWROOM LIGHTING RIG (BALANCED FOR CAR 0% <-> ROBOT 100%)
  // ==========================================================================
  const hemiLight = new THREE.HemisphereLight(0xf9f5ee, 0x6f6457, 0.98);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffaf2, 2.1);
  keyLight.position.set(-5.2, 9.6, 6.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 26;
  keyLight.shadow.camera.left = -6.8;
  keyLight.shadow.camera.right = 6.8;
  keyLight.shadow.camera.top = 7.5;
  keyLight.shadow.camera.bottom = -4.5;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  group.add(keyLight);

  // Bright soft daylight streaming from left showroom glass windows
  const windowFill = new THREE.DirectionalLight(0xe4f0ff, 0.85);
  windowFill.position.set(-9.5, 4.8, -1.8);
  group.add(windowFill);

  // Warm champagne architectural rim from rear-right
  const amberRim = new THREE.SpotLight(0xffe0b8, 7.2, 24, Math.PI / 2.6, 0.85, 1.4);
  amberRim.position.set(7.2, 4.8, -5.2);
  amberRim.target.position.set(0, 1.5, 0);
  group.add(amberRim);
  group.add(amberRim.target);

  // Overhead chandelier downlight casting crisp highlights across hood, roof & robot shoulders
  const chandelierLight = new THREE.PointLight(0xfff6e8, 5.4, 18, 1.45);
  chandelierLight.position.set(0, 4.6, 0);
  group.add(chandelierLight);

  // Clean neutral-white front bounce fill
  const frontFill = new THREE.PointLight(0xf8faff, 3.8, 16, 1.65);
  frontFill.position.set(2.4, 1.6, 5.4);
  group.add(frontFill);

  const coreBounce = new THREE.PointLight(0xfff4e2, 1.15, 11, 1.8);
  coreBounce.position.set(0, 1.2, 0.8);
  group.add(coreBounce);

  // ==========================================================================
  // 8. TRANSFORMATION MECHANICAL SPARKS SYSTEM
  // ==========================================================================
  const sparkSprite = createSparkSprite();
  const maxSparks = 140;
  const sparks: SparkParticle[] = [];
  const sparkPositions = new Float32Array(maxSparks * 3);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: 0xffc857,
    map: sparkSprite,
    size: 0.2,
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  group.add(sparkPoints);

  let impactFlash = 0;

  function emitSparks(origin: THREE.Vector3, count = 28, spread = 3.2) {
    for (let i = 0; i < count; i++) {
      if (sparks.length >= maxSparks) sparks.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.1 + Math.random() * spread;
      sparks.push({
        x: origin.x + (Math.random() - 0.5) * 0.4,
        y: origin.y + Math.random() * 0.25,
        z: origin.z + (Math.random() - 0.5) * 0.4,
        vx: Math.cos(angle) * speed,
        vy: 1.4 + Math.random() * 3.4,
        vz: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.55,
      });
    }
  }

  function triggerImpactFlash(intensity = 1.0) {
    impactFlash = Math.max(impactFlash, intensity);
  }

  const warmLed = new THREE.Color(0xfffaf0);
  const warmUnderLed = new THREE.Color(0xffe4b5);
  const carBg = new THREE.Color(0xdfd9cf);
  const botBg = new THREE.Color(0xc2beb7);
  const tmpColor = new THREE.Color();
  const tmpAccent = new THREE.Color();

  function update(dt: number, elapsed: number, transformT: number, accentHex: number) {
    const t = Math.max(0, Math.min(1, transformT));
    const liftEase = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    tmpAccent.setHex(accentHex);

    // 1. Telescopic 3-tier chandelier hoist: hangs low like the sketch at 0% Car,
    //    smoothly retracts upward along its cables at 100% Robot for generous wing headroom!
    for (const tier of chandelierTiers) {
      const y = THREE.MathUtils.lerp(tier.baseY, tier.retractedY, liftEase);
      tier.tierGroup.position.y = y;
      const cableLen = Math.max(0.05, soffitY - (y + tier.halfH));
      for (const c of tier.cables) {
        c.scale.y = cableLen;
        c.position.y = soffitY - cableLen * 0.5;
      }
    }
    chandelierLight.position.y = THREE.MathUtils.lerp(4.45, 5.45, liftEase);

    // 2. Luxury bright ivory gallery at 0% Car <-> subtly richer Robot showcase contrast at 100%
    tmpColor.copy(carBg).lerp(botBg, t * 0.58);
    (scene.background as THREE.Color).copy(tmpColor);
    fog.color.copy(tmpColor);

    hemiLight.intensity = THREE.MathUtils.lerp(0.98, 0.76, t);
    keyLight.intensity = THREE.MathUtils.lerp(2.1, 1.95, t);
    chandelierLight.intensity = THREE.MathUtils.lerp(5.4, 4.6, t) + impactFlash * 2.4;

    // Subtle LED warmth shift (crisp luxury warm-white for Car, gentle cyan tint for Robot!)
    const pulse = 1.66 + Math.sin(elapsed * (1.7 + t * 1.3)) * 0.1 + impactFlash * 2.2;
    tmpColor.copy(warmLed).lerp(tmpAccent.clone().lerp(warmLed, 0.52), t * 0.65);
    innerLedMat.emissive.copy(tmpColor);
    innerLedMat.emissiveIntensity = pulse;

    tmpColor.copy(warmUnderLed).lerp(tmpAccent.clone().lerp(warmLed, 0.62), t * 0.45);
    underLedMat.emissive.copy(tmpColor);
    underLedMat.emissiveIntensity = 1.74 + impactFlash * 1.5;
    underGlowPlaneMat.color.copy(tmpColor);

    ceilingLedMat.emissiveIntensity = 1.62 + impactFlash * 0.75;

    coreBounce.color.setHex(0xfff4e2);
    coreBounce.position.y = THREE.MathUtils.lerp(0.68, 2.45, t);
    coreBounce.intensity = 0.35 + t * 1.15 + impactFlash * 6.5;

    impactFlash = Math.max(0, impactFlash - dt * 3.4);

    // 3. Mechanical sparks physics
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        sparks.splice(i, 1);
        continue;
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.02) {
        p.y = 0.02;
        p.vy *= -0.35;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
    }

    const sAttr = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < maxSparks; i++) {
      if (i < sparks.length) {
        sAttr.setXYZ(i, sparks[i].x, sparks[i].y, sparks[i].z);
      } else {
        sAttr.setXYZ(i, 0, -50, 0);
      }
    }
    sAttr.needsUpdate = true;
  }

  return {
    group,
    update,
    emitSparks,
    triggerImpactFlash,
    setShowcaseIdentity,
  };
}
