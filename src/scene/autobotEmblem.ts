import * as THREE from 'three';

type Pt2 = [number, number];

interface PlateSpec {
  pts: Pt2[];
  holes: Pt2[][];
}

// Official Transformers Autobot insignia contours extracted from source 3D crest (`Symbol_AB`)
const SHIELD_CONTOUR: Pt2[] = [
  [-0.9995, 0.9494],
  [-0.8406, 0.2755],
  [-0.7941, 0.2413],
  [-0.7485, -0.3895],
  [-0.3118, -0.8308],
  [0.3118, -0.8308],
  [0.7485, -0.3895],
  [0.7941, 0.2413],
  [0.8406, 0.2755],
  [0.9995, 0.9494],
  [0.5274, 0.9485],
  [0.3851, 1.0045],
  [0.2025, 1.0473],
  [0, 1.0641],
  [-0.2025, 1.0473],
  [-0.3851, 1.0045],
  [-0.5274, 0.9485],
];

const CREST_PLATES: PlateSpec[] = [
  // Left lower cheek plate
  {
    pts: [
      [-0.5381, 0.024],
      [-0.5407, 0.1287],
      [-0.7078, 0.2568],
      [-0.6639, -0.3511],
      [-0.3874, -0.63],
      [-0.3874, -0.067],
    ],
    holes: [],
  },
  // Center nose bridge
  {
    pts: [
      [0, 0.3574],
      [-0.1846, 0.4654],
      [-0.1067, 0.0736],
      [-0.1067, -0.3142],
      [0.1067, -0.3142],
      [0.1067, 0.0736],
      [0.1846, 0.4654],
    ],
    holes: [],
  },
  // Left brow / temple wing with twin angular speed slits
  {
    pts: [
      [-0.7631, 0.3267],
      [-0.4901, 0.1263],
      [-0.1433, 0.1313],
      [-0.2134, 0.5002],
      [-0.5527, 0.7369],
      [-0.5857, 0.8615],
      [-0.8893, 0.8621],
    ],
    holes: [
      [
        [-0.3031, 0.2608],
        [-0.5915, 0.3933],
        [-0.5948, 0.4235],
        [-0.3064, 0.2874],
      ],
      [
        [-0.6331, 0.5938],
        [-0.3344, 0.4552],
        [-0.3332, 0.4233],
        [-0.6288, 0.559],
      ],
    ],
  },
  // Arched forehead crown with inverted triangle center notch
  {
    pts: [
      [-0.3591, 0.9211],
      [-0.5395, 0.8501],
      [-0.5106, 0.7452],
      [0, 0.3914],
      [0.5106, 0.7452],
      [0.5395, 0.8501],
      [0.3591, 0.9211],
      [0.1889, 0.961],
      [0, 0.9767],
      [-0.1889, 0.961],
    ],
    holes: [
      [
        [-0.1855, 0.7608],
        [-0.1534, 0.7732],
        [-0.0745, 0.7841],
        [0, 0.7862],
        [0.0745, 0.7841],
        [0.1534, 0.7732],
        [0.1855, 0.7608],
        [0, 0.6367],
      ],
    ],
  },
  // Chin trapezoid block
  {
    pts: [
      [0.1376, -0.5054],
      [-0.1376, -0.5054],
      [-0.2386, -0.7445],
      [0.2386, -0.7445],
    ],
    holes: [],
  },
  // Mid-face / jaw armor plate
  {
    pts: [
      [-0.1323, 0.0356],
      [-0.3566, -0.0634],
      [-0.3566, -0.653],
      [-0.2644, -0.7515],
      [-0.1585, -0.4744],
      [0.1585, -0.4744],
      [0.2644, -0.7515],
      [0.3566, -0.653],
      [0.3566, -0.0634],
      [0.1323, 0.0356],
      [0.1323, -0.3346],
      [-0.1323, -0.3346],
    ],
    holes: [],
  },
  // Right lower cheek plate
  {
    pts: [
      [0.7078, 0.2568],
      [0.5407, 0.1287],
      [0.5381, 0.024],
      [0.3874, -0.067],
      [0.3874, -0.63],
      [0.6639, -0.3511],
    ],
    holes: [],
  },
  // Right brow / temple wing with twin angular speed slits
  {
    pts: [
      [0.4901, 0.1263],
      [0.7631, 0.3267],
      [0.8893, 0.8621],
      [0.5857, 0.8615],
      [0.5527, 0.7369],
      [0.2134, 0.5002],
      [0.1433, 0.1313],
    ],
    holes: [
      [
        [0.5915, 0.3933],
        [0.3031, 0.2608],
        [0.3064, 0.2874],
        [0.5948, 0.4235],
      ],
      [
        [0.3344, 0.4552],
        [0.6331, 0.5938],
        [0.6288, 0.559],
        [0.3332, 0.4233],
      ],
    ],
  },
];

function makeShape(pts: Pt2[], holes: Pt2[][] = []): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  for (const h of holes) {
    const path = new THREE.Path();
    path.moveTo(h[0][0], h[0][1]);
    for (let i = 1; i < h.length; i++) {
      path.lineTo(h[i][0], h[i][1]);
    }
    path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

function createBrushedGoldMetalTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#f3d88e');
  grad.addColorStop(0.35, '#d1a243');
  grad.addColorStop(0.68, '#b4832b');
  grad.addColorStop(1, '#e8c46e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed-brass hairline finish
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(255, 248, 226, 0.08)' : 'rgba(65, 42, 12, 0.07)';
    ctx.fillRect(0, y, size, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Builds a true 3D beveled metallic Autobot wall emblem (satin jet-black shield backing
 * + 8 brushed champagne-gold sculpted crest plates with authentic cut-through forehead & temple slits).
 */
export function createAutobotWallEmblem(scale = 0.62): THREE.Group {
  const emblemGroup = new THREE.Group();

  // 1. Satin jet-black anodized outer shield backplate
  const shieldShape = makeShape(SHIELD_CONTOUR);
  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 1,
  });
  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0x121316,
    metalness: 0.42,
    roughness: 0.42,
    envMapIntensity: 0.6,
  });
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.castShadow = true;
  shieldMesh.receiveShadow = true;
  emblemGroup.add(shieldMesh);

  // 2. Sculpted beveled brushed champagne-gold crest plates mounted proud in front of the black shield
  const goldTex = createBrushedGoldMetalTexture();
  const goldMat = new THREE.MeshStandardMaterial({
    map: goldTex,
    color: 0xe6c470,
    metalness: 0.88,
    roughness: 0.22,
    envMapIntensity: 1.45,
  });

  const plateShapes = CREST_PLATES.map((p) => makeShape(p.pts, p.holes));
  const platesGeo = new THREE.ExtrudeGeometry(plateShapes, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 1,
  });
  const platesMesh = new THREE.Mesh(platesGeo, goldMat);
  platesMesh.position.z = 0.056;
  platesMesh.castShadow = true;
  platesMesh.receiveShadow = true;
  emblemGroup.add(platesMesh);

  // Subtle architectural wall drop-shadow silhouette just behind the shield
  const shadowGeo = new THREE.ShapeGeometry(shieldShape);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      color: 0x161412,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    })
  );
  shadowMesh.position.set(0.045, -0.045, -0.016);
  emblemGroup.add(shadowMesh);

  emblemGroup.scale.setScalar(scale);
  return emblemGroup;
}

// Official Transformers Decepticon insignia contours extracted from source 3D crest (`Symbol_DC`)
const DECEPTICON_SHIELD_CONTOUR: Pt2[] = [
  [-0.6477, -0.5242],
  [0, -0.8859],
  [0.6477, -0.5242],
  [0.8697, 1.0713],
  [0.7663, 1.1095],
  [0.5274, 0.7363],
  [0.3134, 0.6658],
  [0.3893, 1.0807],
  [0.2925, 1.12],
  [0.0084, 0.6955],
  [-0.0084, 0.6955],
  [-0.2925, 1.12],
  [-0.3893, 1.0807],
  [-0.3134, 0.6658],
  [-0.5274, 0.7363],
  [-0.7663, 1.1095],
  [-0.8697, 1.0713],
];

const DECEPTICON_CREST_PLATES: PlateSpec[] = [
  // Center crown horn plate with forehead triangle notch
  {
    pts: [
      [-0.0513, 0.6153],
      [-0.2872, 0.9677],
      [-0.1488, 0.2118],
      [0, 0.066],
      [0.1488, 0.2118],
      [0.2872, 0.9677],
      [0.0513, 0.6153],
    ],
    holes: [
      [
        [0, 0.3434],
        [-0.0342, 0.4516],
        [0.0342, 0.4516],
      ],
    ],
  },
  // Main winged faceplate with twin fierce angular eye cutouts
  {
    pts: [
      [-0.5345, 0.4831],
      [-0.2009, 0.3683],
      [-0.2414, 0.5578],
      [-0.5796, 0.6691],
      [-0.7758, 0.9753],
      [-0.6676, 0.1905],
      [0, -0.7472],
      [0.6676, 0.1905],
      [0.7758, 0.9753],
      [0.5796, 0.6691],
      [0.2414, 0.5578],
      [0.2009, 0.3683],
      [0.5345, 0.4831],
      [0.531, 0.4637],
      [0.1968, 0.3487],
      [0.1702, 0.2246],
      [0.5089, 0.341],
      [0.5055, 0.3217],
      [0.1714, 0.2068],
      [0, 0.0451],
      [-0.1714, 0.2068],
      [-0.5055, 0.3217],
      [-0.5089, 0.341],
      [-0.1702, 0.2246],
      [-0.1968, 0.3487],
      [-0.531, 0.4637],
    ],
    holes: [
      [
        [-0.1424, -0.1586],
        [-0.4235, 0.1123],
        [-0.0727, -0.0055],
      ],
      [
        [0.4235, 0.1123],
        [0.1424, -0.1586],
        [0.0727, -0.0055],
      ],
    ],
  },
  // Left lower jaw fang plate
  {
    pts: [
      [-0.6601, 0.1547],
      [-0.5738, -0.4729],
      [0.0016, -0.7815],
    ],
    holes: [],
  },
  // Right lower jaw fang plate
  {
    pts: [
      [0.6601, 0.1547],
      [-0.0016, -0.7815],
      [0.5738, -0.4729],
    ],
    holes: [],
  },
];

function createBrushedVioletTitaniumTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#c8b0f6');
  grad.addColorStop(0.35, '#8f63de');
  grad.addColorStop(0.68, '#6940b5');
  grad.addColorStop(1, '#b699f0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed-titanium hairline finish
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(244, 236, 255, 0.08)' : 'rgba(28, 12, 54, 0.08)';
    ctx.fillRect(0, y, size, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Builds a true 3D beveled metallic Decepticon wall emblem (satin jet-black shield backing
 * + 4 brushed violet-titanium sculpted crest plates with authentic forehead & angular eye cutouts).
 */
export function createDecepticonWallEmblem(scale = 0.62): THREE.Group {
  const emblemGroup = new THREE.Group();

  const shieldShape = makeShape(DECEPTICON_SHIELD_CONTOUR);
  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 1,
  });
  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0x111018,
    metalness: 0.45,
    roughness: 0.4,
    envMapIntensity: 0.65,
  });
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.castShadow = true;
  shieldMesh.receiveShadow = true;
  emblemGroup.add(shieldMesh);

  const violetTex = createBrushedVioletTitaniumTexture();
  const violetMat = new THREE.MeshStandardMaterial({
    map: violetTex,
    color: 0xb190f2,
    metalness: 0.86,
    roughness: 0.22,
    envMapIntensity: 1.48,
  });

  const plateShapes = DECEPTICON_CREST_PLATES.map((p) => makeShape(p.pts, p.holes));
  const platesGeo = new THREE.ExtrudeGeometry(plateShapes, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 1,
  });
  const platesMesh = new THREE.Mesh(platesGeo, violetMat);
  platesMesh.position.z = 0.056;
  platesMesh.castShadow = true;
  platesMesh.receiveShadow = true;
  emblemGroup.add(platesMesh);

  const shadowGeo = new THREE.ShapeGeometry(shieldShape);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      color: 0x16121e,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  shadowMesh.position.set(0.045, -0.045, -0.016);
  emblemGroup.add(shadowMesh);

  emblemGroup.scale.setScalar(scale);
  return emblemGroup;
}
