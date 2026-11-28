import * as THREE from 'three';

export type LiveryId = 'bumblebee' | 'crimson' | 'stealth' | 'silver' | 'cobalt';

export interface LiveryPreset {
  id: LiveryId;
  name: string;
  swatch: string;
  paint: number;
  paintMetalness: number;
  paintRoughness: number;
  stripe: number;
  accent: number;
  optic: number;
  caliper: number;
}

export const LIVERIES: Record<LiveryId, LiveryPreset> = {
  bumblebee: {
    id: 'bumblebee',
    name: 'Vàng Bumblebee',
    swatch: '#f5a600',
    paint: 0xf4a300, // Rich warm movie Camaro Sunset-Gold yellow!
    paintMetalness: 0.72,
    paintRoughness: 0.18,
    stripe: 0x0d1015,
    accent: 0xffbf24,
    optic: 0x4ae8ff,
    caliper: 0xd92626,
  },
  crimson: {
    id: 'crimson',
    name: 'Đỏ Chiến Binh',
    swatch: '#cc1d28',
    paint: 0xc81b27,
    paintMetalness: 0.8,
    paintRoughness: 0.16,
    stripe: 0x0e1015,
    accent: 0xff3b47,
    optic: 0x45e8ff,
    caliper: 0xf5b700,
  },
  stealth: {
    id: 'stealth',
    name: 'Đen Bóng Đêm',
    swatch: '#1c212b',
    paint: 0x181d26,
    paintMetalness: 0.72,
    paintRoughness: 0.28,
    stripe: 0xf5a600,
    accent: 0xffa61a,
    optic: 0xff9d1c,
    caliper: 0xf5a600,
  },
  silver: {
    id: 'silver',
    name: 'Bạc Titan',
    swatch: '#c8d2de',
    paint: 0xc7d1de,
    paintMetalness: 0.9,
    paintRoughness: 0.15,
    stripe: 0x161c26,
    accent: 0xe2ecf8,
    optic: 0x4ae8ff,
    caliper: 0xd92626,
  },
  cobalt: {
    id: 'cobalt',
    name: 'Xanh Cybertron',
    swatch: '#185ed8',
    paint: 0x1655cc,
    paintMetalness: 0.8,
    paintRoughness: 0.17,
    stripe: 0xe8eff8,
    accent: 0x4c95ff,
    optic: 0x5ef4ff,
    caliper: 0xf5b700,
  },
};

/**
 * Generates an automotive-studio PMREM environment texture with sweeping curved
 * overhead softboxes and cool/warm horizon light ribbons so curved Camaro paint
 * and chrome robot joints reflect realistic cinema highlights.
 */
export function createAutomotiveEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060a12);

  // Balanced automotive studio softboxes (silky reflections WITHOUT triggering white bloom washout!)
  const topMain = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 4.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.38, 1.34, 1.28) })
  );
  topMain.position.set(0, 9.5, 1.5);
  topMain.rotation.x = Math.PI / 2;
  envScene.add(topMain);

  // Twin longitudinal automotive tunnel light strips
  for (const sx of [-7.5, 7.5]) {
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 22),
      new THREE.MeshBasicMaterial({
        color: sx < 0 ? new THREE.Color(0.62, 1.05, 1.38) : new THREE.Color(1.4, 1.05, 0.65),
      })
    );
    strip.position.set(sx, 5.8, 0);
    strip.rotation.x = Math.PI / 2;
    strip.rotation.y = sx < 0 ? 0.45 : -0.45;
    envScene.add(strip);
  }

  // Side studio bounce cards (give crisp horizontal horizon reflection along Camaro doors!)
  for (const sx of [-11, 11]) {
    const sideCard = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 2.2),
      new THREE.MeshBasicMaterial({
        color: sx < 0 ? new THREE.Color(0.42, 0.78, 1.1) : new THREE.Color(1.12, 0.88, 0.56),
      })
    );
    sideCard.position.set(sx, 2.3, 0);
    sideCard.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    envScene.add(sideCard);
  }

  // Front fill reflector card
  const frontCard = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 3.0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 1.05, 1.2) })
  );
  frontCard.position.set(0, 4.2, 11);
  frontCard.rotation.y = Math.PI;
  envScene.add(frontCard);

  // Dark floor bounce
  const floorBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshBasicMaterial({ color: 0x0c121b })
  );
  floorBounce.position.y = -3.0;
  floorBounce.rotation.x = -Math.PI / 2;
  envScene.add(floorBounce);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return rt.texture;
}

function createCarbonTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0e1117';
  ctx.fillRect(0, 0, 128, 128);

  const cell = 6;
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 128; x += cell) {
      const diag = ((x + y) / cell) % 2 === 0;
      ctx.fillStyle = diag ? '#1a202a' : '#0a0d12';
      ctx.fillRect(x, y, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrushedMetalBump(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 112 + Math.floor(Math.random() * 32);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 256, 1);
  }
  // Subtle micro-panel seams & rivets for cybernetic metal feel
  ctx.strokeStyle = 'rgba(40,40,40,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 110, 110);
  ctx.strokeRect(132, 132, 114, 114);
  for (let i = 0; i < 450; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const len = 14 + Math.random() * 64;
    const v = 90 + Math.floor(Math.random() * 80);
    ctx.fillStyle = `rgba(${v},${v},${v},0.3)`;
    ctx.fillRect(x, y, len, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createGrilleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#06080b';
  ctx.fillRect(0, 0, 256, 128);
  // 5th-gen Camaro horizontal louvered bar grille + subtle mesh
  ctx.fillStyle = '#1d222c';
  for (let y = 8; y < 128; y += 16) {
    ctx.fillRect(0, y, 256, 5);
    ctx.fillStyle = '#2f3746';
    ctx.fillRect(0, y, 256, 1.5);
    ctx.fillStyle = '#1d222c';
  }
  ctx.fillStyle = '#11151d';
  for (let x = 0; x < 256; x += 24) {
    ctx.fillRect(x, 0, 3, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAutobotBadgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  // Geometric metallic Autobot-inspired crest badge
  ctx.fillStyle = '#141820';
  ctx.strokeStyle = '#d4dce8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(22, 18);
  ctx.lineTo(106, 18);
  ctx.lineTo(114, 56);
  ctx.lineTo(94, 110);
  ctx.lineTo(64, 118);
  ctx.lineTo(34, 110);
  ctx.lineTo(14, 56);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner brow, eyes & cheek facets
  ctx.fillStyle = '#c8d2e0';
  ctx.fillRect(54, 22, 20, 26);
  ctx.beginPath();
  ctx.moveTo(26, 48);
  ctx.lineTo(54, 58);
  ctx.lineTo(48, 70);
  ctx.lineTo(28, 62);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(102, 48);
  ctx.lineTo(74, 58);
  ctx.lineTo(80, 70);
  ctx.lineTo(100, 62);
  ctx.closePath();
  ctx.fill();

  // Jaw grill bars
  ctx.fillRect(46, 82, 36, 6);
  ctx.fillRect(50, 94, 28, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface TransformerMaterials {
  paint: THREE.MeshPhysicalMaterial;
  stripe: THREE.MeshPhysicalMaterial;
  carbon: THREE.MeshStandardMaterial;
  endoDark: THREE.MeshStandardMaterial;
  endoSteel: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  tire: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  caliper: THREE.MeshStandardMaterial;
  grille: THREE.MeshStandardMaterial;
  bowtieGold: THREE.MeshStandardMaterial;
  badgeDecal: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  optic: THREE.MeshStandardMaterial;
  energonCore: THREE.MeshStandardMaterial;
  blasterGlow: THREE.MeshStandardMaterial;
  setLivery: (id: LiveryId) => void;
  setScanMode: (enabled: boolean) => void;
  getCurrentLivery: () => LiveryPreset;
}

export function createTransformerMaterials(initialLivery: LiveryId = 'bumblebee'): TransformerMaterials {
  const carbonTex = createCarbonTexture();
  const brushedBump = createBrushedMetalBump();
  const grilleTex = createGrilleTexture();
  const badgeTex = createAutobotBadgeTexture();

  const preset = LIVERIES[initialLivery];
  let currentLivery = preset;
  let scanEnabled = false;

  const paint = new THREE.MeshPhysicalMaterial({
    color: preset.paint,
    metalness: preset.paintMetalness,
    roughness: preset.paintRoughness,
    clearcoat: 1.0,
    clearcoatRoughness: 0.055,
    reflectivity: 1.0,
    envMapIntensity: 1.55,
  });

  const stripe = new THREE.MeshPhysicalMaterial({
    color: preset.stripe,
    metalness: 0.45,
    roughness: 0.16,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
  });

  const carbon = new THREE.MeshStandardMaterial({
    color: 0x161a21,
    map: carbonTex,
    metalness: 0.42,
    roughness: 0.36,
    envMapIntensity: 1.15,
  });

  const endoDark = new THREE.MeshStandardMaterial({
    color: 0x1d222b,
    metalness: 0.88,
    roughness: 0.38,
    bumpMap: brushedBump,
    bumpScale: 0.01,
    envMapIntensity: 1.35,
  });

  const endoSteel = new THREE.MeshStandardMaterial({
    color: 0x6f7a8b,
    metalness: 0.94,
    roughness: 0.24,
    bumpMap: brushedBump,
    bumpScale: 0.008,
    envMapIntensity: 1.65,
  });

  const chrome = new THREE.MeshStandardMaterial({
    color: 0xeef3f9,
    metalness: 1.0,
    roughness: 0.08,
    envMapIntensity: 2.0,
  });

  // Warm bronze-brass mechanical joint hubs (distinctive in movie Bumblebee's ankles, knees & spine!)
  const bronze = new THREE.MeshStandardMaterial({
    color: 0xc28a3e,
    metalness: 0.9,
    roughness: 0.25,
    envMapIntensity: 1.5,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x070d16,
    metalness: 0.22,
    roughness: 0.04,
    opacity: 0.9,
    transparent: true,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.2,
  });

  const tire = new THREE.MeshStandardMaterial({
    color: 0x111317,
    metalness: 0.06,
    roughness: 0.84,
    bumpMap: brushedBump,
    bumpScale: 0.012,
  });

  // Reference Camaro dark satin gunmetal 5-spoke wheels
  const rim = new THREE.MeshStandardMaterial({
    color: 0x3b424f,
    metalness: 0.92,
    roughness: 0.22,
    envMapIntensity: 1.7,
  });

  const caliper = new THREE.MeshStandardMaterial({
    color: preset.caliper,
    metalness: 0.58,
    roughness: 0.25,
  });

  const grille = new THREE.MeshStandardMaterial({
    color: 0x161a20,
    map: grilleTex,
    metalness: 0.72,
    roughness: 0.38,
  });

  const bowtieGold = new THREE.MeshStandardMaterial({
    color: 0xf4bd38,
    metalness: 0.92,
    roughness: 0.16,
    envMapIntensity: 1.8,
  });

  const badgeDecal = new THREE.MeshStandardMaterial({
    map: badgeTex,
    transparent: true,
    metalness: 0.8,
    roughness: 0.22,
  });

  const headlight = new THREE.MeshStandardMaterial({
    color: 0xf4fcff,
    emissive: 0xaeeeff,
    emissiveIntensity: 3.1,
    roughness: 0.08,
    metalness: 0.1,
  });

  const taillight = new THREE.MeshStandardMaterial({
    color: 0xff1e1e,
    emissive: 0xff1818,
    emissiveIntensity: 2.6,
    roughness: 0.12,
    metalness: 0.1,
  });

  const optic = new THREE.MeshStandardMaterial({
    color: preset.optic,
    emissive: preset.optic,
    emissiveIntensity: 3.8,
    roughness: 0.06,
    metalness: 0.1,
  });

  const energonCore = new THREE.MeshStandardMaterial({
    color: 0xb8f6ff,
    emissive: preset.optic,
    emissiveIntensity: 3.4,
    roughness: 0.08,
    metalness: 0.1,
  });

  const blasterGlow = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: preset.optic,
    emissiveIntensity: 0.2,
    roughness: 0.08,
    metalness: 0.1,
  });

  function applyPaintStyle() {
    if (scanEnabled) {
      paint.color.setHex(0x28c8ff);
      paint.emissive.setHex(0x0b5d80);
      paint.emissiveIntensity = 0.65;
      paint.transparent = true;
      paint.opacity = 0.2;
      paint.wireframe = true;
      paint.depthWrite = false;

      stripe.transparent = true;
      stripe.opacity = 0.16;
      stripe.wireframe = true;
      stripe.depthWrite = false;

      glass.opacity = 0.14;
      glass.wireframe = true;
    } else {
      paint.color.setHex(currentLivery.paint);
      paint.metalness = currentLivery.paintMetalness;
      paint.roughness = currentLivery.paintRoughness;
      paint.emissive.setHex(0x000000);
      paint.emissiveIntensity = 0;
      paint.transparent = false;
      paint.opacity = 1.0;
      paint.wireframe = false;
      paint.depthWrite = true;

      stripe.color.setHex(currentLivery.stripe);
      stripe.transparent = false;
      stripe.opacity = 1.0;
      stripe.wireframe = false;
      stripe.depthWrite = true;

      glass.opacity = 0.9;
      glass.wireframe = false;
    }
    paint.needsUpdate = true;
    stripe.needsUpdate = true;
    glass.needsUpdate = true;
  }

  function setLivery(id: LiveryId) {
    const next = LIVERIES[id];
    if (!next) return;
    currentLivery = next;
    caliper.color.setHex(next.caliper);
    optic.color.setHex(next.optic);
    optic.emissive.setHex(next.optic);
    energonCore.emissive.setHex(next.optic);
    blasterGlow.emissive.setHex(next.optic);
    applyPaintStyle();
  }

  function setScanMode(enabled: boolean) {
    scanEnabled = enabled;
    applyPaintStyle();
  }

  return {
    paint,
    stripe,
    carbon,
    endoDark,
    endoSteel,
    chrome,
    bronze,
    glass,
    tire,
    rim,
    caliper,
    grille,
    bowtieGold,
    badgeDecal,
    headlight,
    taillight,
    optic,
    energonCore,
    blasterGlow,
    setLivery,
    setScanMode,
    getCurrentLivery: () => currentLivery,
  };
}
