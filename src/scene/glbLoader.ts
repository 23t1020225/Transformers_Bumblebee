import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { sliceCarBodyIntoPanels, type SlicedCarPanel } from './carPanelSlicer';

export type ModelSlot = 'car' | 'robot';

export type CarPartRole =
  | 'doorL'
  | 'doorR'
  | 'wheelFL'
  | 'wheelFR'
  | 'wheelRL'
  | 'wheelRR'
  | 'frontTrim'
  | 'rearTrim'
  | 'body';

export interface CarRigNodeMeta {
  node: THREE.Object3D;
  role: CarPartRole;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  baseScale: THREE.Vector3;
  side: -1 | 1; // -1 = -X (right of car facing +Z), +1 = +X (left of car facing +Z)
}

export interface MeshTransformMeta {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  baseScale: THREE.Vector3;
  explodeDir: THREE.Vector3;
  spinEuler: THREE.Euler;
  tStart: number;
  tEnd: number;
}

export interface RiggedBoneMeta {
  bone: THREE.Bone;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  baseScale: THREE.Vector3;
}

export interface LoadedGlbAsset {
  slot: ModelSlot;
  fileName: string;
  wrapper: THREE.Group;
  modelRoot: THREE.Group;
  parts: MeshTransformMeta[];
  carNodes: CarRigNodeMeta[];
  slicedPanels: SlicedCarPanel[];
  bones: Map<string, RiggedBoneMeta>;
  eyeMaterials: THREE.MeshStandardMaterial[];
  materials: THREE.Material[];
  originalWireframes: Map<THREE.Material, boolean>;
  mixer: THREE.AnimationMixer | null;
  clipDuration: number;
  hasEmbeddedAnimation: boolean;
  yawQuarterTurns: number;
  rotate90: () => void;
  setScanMode: (enabled: boolean) => void;
  dispose: () => void;
}

const loader = new GLTFLoader();
const draco = new DRACOLoader();
draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
loader.setDRACOLoader(draco);
loader.setMeshoptDecoder(MeshoptDecoder);

function hashSeed(str: string, idx: number): number {
  let h = 2166136261 ^ idx;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function stripBakedFloorPlanes(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const meshStats: { mesh: THREE.Mesh; dx: number; dy: number; dz: number; maxXZ: number }[] = [];

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    const box = new THREE.Box3().setFromObject(mesh);
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    box.getSize(size);
    meshStats.push({
      mesh,
      dx: size.x,
      dy: size.y,
      dz: size.z,
      maxXZ: Math.max(size.x, size.z),
    });
  });

  if (meshStats.length < 2) return 0;

  const sortedMax = meshStats.map((s) => s.maxXZ).sort((a, b) => b - a);
  const referenceMax = sortedMax[1] || sortedMax[0];

  let removed = 0;
  for (const s of meshStats) {
    const isPaperFlat = s.dy <= s.maxXZ * 0.015;
    const isWayOversized = s.maxXZ > referenceMax * 2.4;
    const nameLooksLikeFloor = /^(ground|floor|plane|shadow_?plane|backdrop|stage_?floor)/i.test(
      s.mesh.name
    );

    if ((isPaperFlat && isWayOversized) || (isPaperFlat && nameLooksLikeFloor)) {
      s.mesh.visible = false;
      s.mesh.parent?.remove(s.mesh);
      removed++;
    }
  }
  return removed;
}

/**
 * Identifies semantic vehicle groups inside a car GLB (real hinged doors, 4 wheels,
 * front grille/vents, rear exhausts) so the transformation swings REAL doors open &
 * articulates REAL wheels like in the Transformers movie!
 */
function harvestCarNodes(rawScene: THREE.Object3D): CarRigNodeMeta[] {
  rawScene.updateMatrixWorld(true);
  const result: CarRigNodeMeta[] = [];
  const claimed = new Set<THREE.Object3D>();
  const center = new THREE.Vector3();

  const tryClaim = (obj: THREE.Object3D, role: CarPartRole) => {
    // Skip if an ancestor is already claimed
    let p = obj.parent;
    while (p) {
      if (claimed.has(p)) return;
      p = p.parent;
    }
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    box.getCenter(center);
    claimed.add(obj);
    result.push({
      node: obj,
      role,
      basePos: obj.position.clone(),
      baseQuat: obj.quaternion.clone(),
      baseScale: obj.scale.clone(),
      side: center.x >= 0 ? 1 : -1,
    });
  };

  rawScene.traverse((obj) => {
    const name = obj.name || '';
    if (/^Door/i.test(name)) {
      const box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()) {
        box.getCenter(center);
        tryClaim(obj, center.x >= 0 ? 'doorL' : 'doorR');
      }
    } else if (/^Wheel/i.test(name)) {
      const box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()) {
        box.getCenter(center);
        const isFront = center.z >= 0;
        const isLeft = center.x >= 0;
        const role: CarPartRole = isFront
          ? isLeft
            ? 'wheelFL'
            : 'wheelFR'
          : isLeft
            ? 'wheelRL'
            : 'wheelRR';
        tryClaim(obj, role);
      }
    } else if (/^(FrontVent|ChevyLogo_Big|LightSet)/i.test(name)) {
      tryClaim(obj, 'frontTrim');
    } else if (/^(Exhaust)/i.test(name)) {
      tryClaim(obj, 'rearTrim');
    }
  });

  return result;
}

export async function loadGlbAsset(
  source: File | string,
  slot: ModelSlot
): Promise<LoadedGlbAsset> {
  const isFile = typeof source !== 'string';
  const fileName = isFile ? source.name : source.split('/').pop() || `${slot}.glb`;
  const url = isFile ? URL.createObjectURL(source) : source;

  try {
    const gltf = await loader.loadAsync(url);
    const wrapper = new THREE.Group();
    const modelRoot = new THREE.Group();
    wrapper.add(modelRoot);

    const rawScene = gltf.scene;
    modelRoot.add(rawScene);

    stripBakedFloorPlanes(rawScene);

    rawScene.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(rawScene);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    let autoYaw = 0;
    if (slot === 'car' && rawSize.x > rawSize.z * 1.18) {
      rawScene.rotation.y = Math.PI / 2;
      rawScene.updateMatrixWorld(true);
      rawBox.setFromObject(rawScene);
      rawBox.getSize(rawSize);
      autoYaw = 1;
    }

    const targetScale =
      slot === 'car'
        ? 4.75 / Math.max(rawSize.z, rawSize.x, 0.001)
        : 4.28 / Math.max(rawSize.y, 0.001);
    rawScene.scale.multiplyScalar(targetScale);

    rawScene.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(rawScene);
    const scaledCenter = new THREE.Vector3();
    const scaledSize = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    scaledBox.getSize(scaledSize);

    rawScene.position.x -= scaledCenter.x;
    rawScene.position.z -= scaledCenter.z;
    rawScene.position.y -= scaledBox.min.y;
    rawScene.updateMatrixWorld(true);

    const carNodes = slot === 'car' ? harvestCarNodes(rawScene) : [];

    // Slice monolithic car body meshes into 10 TRUE hinged anatomical Transformer panels
    // (split hood L/R, split bumper L/R, front fenders L/R, roof backpack, split rear legs L/R, chassis)
    // while keeping already-separate real Doors & 4 Wheels untouched!
    let slicedPanels: SlicedCarPanel[] = [];
    if (slot === 'car') {
      const preserved = new Set<THREE.Object3D>();
      for (const cn of carNodes) {
        if (
          cn.role === 'doorL' ||
          cn.role === 'doorR' ||
          cn.role === 'wheelFL' ||
          cn.role === 'wheelFR' ||
          cn.role === 'wheelRL' ||
          cn.role === 'wheelRR'
        ) {
          preserved.add(cn.node);
        }
      }
      const sliced = sliceCarBodyIntoPanels(modelRoot, preserved);
      modelRoot.add(sliced.panelsGroup);
      slicedPanels = sliced.panels;
    }

    const parts: MeshTransformMeta[] = [];
    const bones = new Map<string, RiggedBoneMeta>();
    const eyeMaterials: THREE.MeshStandardMaterial[] = [];
    const matSet = new Set<THREE.Material>();
    const originalWireframes = new Map<THREE.Material, boolean>();
    const meshCenterWorld = new THREE.Vector3();
    const modelMidY = Math.max(0.5, scaledSize.y * 0.5);

    let meshIdx = 0;
    rawScene.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        const bone = obj as THREE.Bone;
        bones.set(bone.name, {
          bone,
          basePos: bone.position.clone(),
          baseQuat: bone.quaternion.clone(),
          baseScale: bone.scale.clone(),
        });
      }

      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const isEyeMesh = /eye|optic|visor/i.test(mesh.name);
      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

      for (const m of matList) {
        if (!m) continue;
        matSet.add(m);
        if ('envMapIntensity' in m) {
          const sm = m as THREE.MeshStandardMaterial;
          sm.envMapIntensity = Math.max(sm.envMapIntensity ?? 1, 1.35);
          if (isEyeMesh) {
            sm.emissive = new THREE.Color(0x4ae8ff);
            sm.emissiveIntensity = 3.8;
            eyeMaterials.push(sm);
          }
        }
        if ('wireframe' in m) {
          originalWireframes.set(m, Boolean((m as THREE.MeshStandardMaterial).wireframe));
        }
      }

      const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
      if (!isSkinned) {
        const mb = new THREE.Box3().setFromObject(mesh);
        mb.getCenter(meshCenterWorld);

        const seedA = hashSeed(mesh.name || 'part', meshIdx * 3 + 1);
        const seedB = hashSeed(mesh.name || 'part', meshIdx * 3 + 2);
        const seedC = hashSeed(mesh.name || 'part', meshIdx * 3 + 3);

        const dirWorld = new THREE.Vector3(
          meshCenterWorld.x * 1.1 + (seedA - 0.5) * 0.4,
          (meshCenterWorld.y - modelMidY) * 0.55 + (slot === 'car' ? 1.15 : 0.4),
          meshCenterWorld.z * 0.85 + (seedB - 0.5) * 0.4
        );
        if (dirWorld.lengthSq() < 0.04) dirWorld.set(seedA - 0.5, 1, seedB - 0.5);
        const travelMeters = 1.2 + seedC * 1.35;
        dirWorld.normalize();

        const parentInv = new THREE.Matrix4();
        const parentScale = new THREE.Vector3(1, 1, 1);
        if (mesh.parent) {
          mesh.parent.updateMatrixWorld(true);
          parentInv.copy(mesh.parent.matrixWorld).invert();
          mesh.parent.getWorldScale(parentScale);
        }
        const localDir = dirWorld.clone().transformDirection(parentInv);
        const invScale = 1 / Math.max(0.0001, (parentScale.x + parentScale.y + parentScale.z) / 3);
        localDir.multiplyScalar(travelMeters * invScale);

        const heightNorm = THREE.MathUtils.clamp(meshCenterWorld.y / Math.max(0.5, scaledSize.y), 0, 1);
        const tStart =
          slot === 'car'
            ? 0.04 + heightNorm * 0.14 + seedA * 0.08
            : 0.36 + heightNorm * 0.22 + seedA * 0.06;
        const tEnd =
          slot === 'car'
            ? Math.min(0.6, tStart + 0.32)
            : Math.min(0.98, tStart + 0.32);

        parts.push({
          mesh,
          basePos: mesh.position.clone(),
          baseQuat: mesh.quaternion.clone(),
          baseScale: mesh.scale.clone(),
          explodeDir: localDir,
          spinEuler: new THREE.Euler(
            (seedA - 0.5) * 2.2,
            (seedB - 0.5) * 2.4,
            (seedC - 0.5) * 2.0
          ),
          tStart,
          tEnd,
        });
      }

      meshIdx++;
    });

    let mixer: THREE.AnimationMixer | null = null;
    let clipDuration = 0;
    if (gltf.animations && gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(rawScene);
      const clip = gltf.animations[0];
      clipDuration = Math.max(clip.duration, 0.001);
      const action = mixer.clipAction(clip);
      action.play();
    }

    let yawQuarterTurns = autoYaw;

    function rotate90() {
      yawQuarterTurns = (yawQuarterTurns + 1) % 4;
      wrapper.rotation.y = (yawQuarterTurns - autoYaw) * (Math.PI / 2);
    }

    function setScanMode(enabled: boolean) {
      originalWireframes.forEach((origWire, mat) => {
        if ('wireframe' in mat) {
          (mat as THREE.MeshStandardMaterial).wireframe = enabled ? true : origWire;
          mat.needsUpdate = true;
        }
      });
    }

    function dispose() {
      mixer?.stopAllAction();
      rawScene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          const mList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mList.forEach((m) => m?.dispose());
        }
      });
    }

    return {
      slot,
      fileName,
      wrapper,
      modelRoot,
      parts,
      carNodes,
      slicedPanels,
      bones,
      eyeMaterials,
      materials: Array.from(matSet),
      originalWireframes,
      mixer,
      clipDuration,
      hasEmbeddedAnimation: Boolean(mixer),
      yawQuarterTurns,
      rotate90,
      setScanMode,
      dispose,
    };
  } finally {
    if (isFile) URL.revokeObjectURL(url);
  }
}

export async function probeModelUrl(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-15' } });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    return !ct.includes('text/html');
  } catch {
    return false;
  }
}
