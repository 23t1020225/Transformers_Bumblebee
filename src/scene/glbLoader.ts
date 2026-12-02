import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { sliceCarBodyIntoPanels, type SlicedCarPanel } from './carPanelSlicer';

export type ModelSlot = 'car' | 'robot';

export interface GlbFileEntry {
  file: File;
  relativePath?: string;
}

export interface GlbBundleSource {
  mainFile: File;
  mainPath?: string;
  companionFiles?: GlbFileEntry[];
}

export type GlbSource = File | string | GlbBundleSource;

export class ModelLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelLoadError';
  }
}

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
  slicedPanelsGroup: THREE.Group | null;
  slicedSourceMeshes: THREE.Mesh[];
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

export function stripBakedFloorPlanes(root: THREE.Object3D): number {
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

function safeDecodeUri(uri: string): string {
  try {
    return decodeURIComponent(uri);
  } catch {
    return uri;
  }
}

function normalizeRelPath(raw: string): string {
  const cleaned = safeDecodeUri(raw).split(/[?#]/)[0].replace(/\\/g, '/');
  const parts = cleaned.split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length > 0 && out[out.length - 1] !== '..') out.pop();
      else out.push('..');
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

function getDirPath(filePath: string): string {
  const norm = normalizeRelPath(filePath);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(0, idx) : '';
}

function getBaseName(filePath: string): string {
  const norm = normalizeRelPath(filePath);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isExternalRelativeUri(uri: unknown): uri is string {
  if (typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  return !/^(data:|https?:|blob:)/i.test(trimmed);
}

function isBundleSource(source: GlbSource): source is GlbBundleSource {
  return typeof source !== 'string' && !(source instanceof File);
}

function isFiniteVec3(v: THREE.Vector3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function isEffectivelyVisible(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    if (cur === stopAt) break;
    cur = cur.parent;
  }
  return true;
}

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'lightMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularMap',
  'specularColorMap',
  'specularIntensityMap',
  'transmissionMap',
  'thicknessMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
] as const;

export function disposeObjectTree(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mList) {
      if (!m || disposedMats.has(m)) continue;
      disposedMats.add(m);
      const record = m as unknown as Record<string, unknown>;
      for (const slot of TEXTURE_SLOTS) {
        const tex = record[slot];
        if (tex instanceof THREE.Texture && !disposedTex.has(tex)) {
          disposedTex.add(tex);
          tex.dispose();
        }
      }
      m.dispose();
    }
  });
}

export function validateRenderableScene(
  rawScene: THREE.Object3D | null | undefined,
  slot: ModelSlot | 'any',
  fileName: string
): { box: THREE.Box3; size: THREE.Vector3 } {
  if (!rawScene) {
    throw new ModelLoadError(`Mô hình ${fileName} không có scene hợp lệ.`);
  }

  rawScene.updateMatrixWorld(true);
  let renderableMeshCount = 0;
  const box = new THREE.Box3();
  const meshBox = new THREE.Box3();

  rawScene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    if (!isEffectivelyVisible(obj, rawScene)) return;
    const mesh = obj as THREE.Mesh;
    const geo = mesh.geometry;
    if (!geo) return;
    const posAttr = geo.getAttribute('position');
    if (!posAttr || posAttr.count === 0) return;
    const idxAttr = geo.getIndex();
    if (idxAttr && idxAttr.count === 0) return;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const hasVisibleMat = mats.some((m) => m && m.visible !== false);
    if (!hasVisibleMat) return;

    geo.computeBoundingBox();
    if (!geo.boundingBox || geo.boundingBox.isEmpty()) return;
    if (!isFiniteVec3(geo.boundingBox.min) || !isFiniteVec3(geo.boundingBox.max)) {
      throw new ModelLoadError(`Mô hình ${fileName} chứa tọa độ không hợp lệ (NaN/Infinity).`);
    }

    meshBox.copy(geo.boundingBox).applyMatrix4(mesh.matrixWorld);
    if (!meshBox.isEmpty() && isFiniteVec3(meshBox.min) && isFiniteVec3(meshBox.max)) {
      box.union(meshBox);
      renderableMeshCount++;
    }
  });

  if (renderableMeshCount === 0 || box.isEmpty() || !isFiniteVec3(box.min) || !isFiniteVec3(box.max)) {
    throw new ModelLoadError(
      `Mô hình ${fileName} rỗng hoặc không có mesh hiển thị được (bounding box không hợp lệ).`
    );
  }

  const size = new THREE.Vector3();
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z);
  const axisDim = slot === 'car' ? Math.max(size.x, size.z) : slot === 'robot' ? size.y : maxDim;
  if (!isFiniteVec3(size) || maxDim <= 1e-5 || axisDim <= 1e-5) {
    throw new ModelLoadError(
      `Mô hình ${fileName} có kích thước không hợp lệ (${size.x.toFixed(4)} × ${size.y.toFixed(4)} × ${size.z.toFixed(4)}).`
    );
  }

  return { box, size };
}

async function loadGltfWithExternalCheck(
  mainFile: File,
  mainPath: string,
  companionFiles: GlbFileEntry[],
  onProgress?: (percent: number) => void
): Promise<Awaited<ReturnType<GLTFLoader['loadAsync']>>> {
  const fileName = mainFile.name;
  const createdUrls: string[] = [];
  const handleProgress = (ev: ProgressEvent<EventTarget>) => {
    if (ev.lengthComputable && ev.total > 0) {
      onProgress?.(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
    }
  };

  try {
    const mainUrl = URL.createObjectURL(mainFile);
    createdUrls.push(mainUrl);

    if (!/\.gltf$/i.test(fileName)) {
      const res = await loader.loadAsync(mainUrl, handleProgress);
      onProgress?.(100);
      return res;
    }

    let parsed: {
      buffers?: Array<{ uri?: unknown }>;
      images?: Array<{ uri?: unknown }>;
    };
    try {
      parsed = JSON.parse(await mainFile.text());
    } catch {
      throw new ModelLoadError(`File ${fileName} không phải định dạng .gltf JSON hợp lệ.`);
    }

    const externalUris: string[] = [];
    const seenRawUris = new Set<string>();
    const collectUri = (uri: unknown) => {
      if (!isExternalRelativeUri(uri)) return;
      const trimmed = uri.trim();
      if (seenRawUris.has(trimmed)) return;
      seenRawUris.add(trimmed);
      externalUris.push(trimmed);
    };
    for (const buf of parsed.buffers ?? []) collectUri(buf?.uri);
    for (const img of parsed.images ?? []) collectUri(img?.uri);

    // Self-contained .gltf (no external .bin or texture image references) -> existing loader path!
    if (externalUris.length === 0) {
      const res = await loader.loadAsync(mainUrl, handleProgress);
      onProgress?.(100);
      return res;
    }

    // Build lookup tables for companion files (.bin + textures)
    const normalizedEntries = companionFiles.map((entry) => {
      const rel = normalizeRelPath(entry.relativePath || entry.file.webkitRelativePath || entry.file.name);
      return {
        file: entry.file,
        relLower: rel.toLowerCase(),
        baseLower: getBaseName(rel).toLowerCase(),
      };
    });

    const mainDir = getDirPath(mainPath || mainFile.webkitRelativePath || mainFile.name);
    const findCompanion = (uri: string): File | null => {
      const normUri = normalizeRelPath(uri).toLowerCase();
      const resolvedFromMain = normalizeRelPath(mainDir ? `${mainDir}/${uri}` : uri).toLowerCase();
      const base = getBaseName(uri).toLowerCase();

      // 1. Exact relative path from .gltf folder
      for (const e of normalizedEntries) {
        if (e.relLower === resolvedFromMain || e.relLower === normUri) return e.file;
      }
      // 2. Suffix path match (e.g. "textures/albedo.png" inside dropped root folder "mycar/textures/albedo.png")
      if (normUri) {
        const suffix = `/${normUri}`;
        for (const e of normalizedEntries) {
          if (e.relLower.endsWith(suffix)) return e.file;
        }
      }
      // 3. Basename fallback (supports flat multi-file <input multiple> selection!)
      for (const e of normalizedEntries) {
        if (e.baseLower === base) return e.file;
      }
      return null;
    };

    const missingFiles: string[] = [];
    const fileToBlobUrl = new Map<File, string>();
    const exactUrlMap = new Map<string, string>();
    const relPathMap = new Map<string, string>();
    const baseNameMap = new Map<string, string>();
    const baseUrl = THREE.LoaderUtils.extractUrlBase(mainUrl);

    for (const uri of externalUris) {
      const matched = findCompanion(uri);
      if (!matched) {
        missingFiles.push(safeDecodeUri(uri));
        continue;
      }
      let blobUrl = fileToBlobUrl.get(matched);
      if (!blobUrl) {
        blobUrl = URL.createObjectURL(matched);
        fileToBlobUrl.set(matched, blobUrl);
        createdUrls.push(blobUrl);
      }

      const decoded = safeDecodeUri(uri);
      const norm = normalizeRelPath(decoded).toLowerCase();
      const base = getBaseName(decoded).toLowerCase();

      exactUrlMap.set(uri, blobUrl);
      exactUrlMap.set(decoded, blobUrl);
      exactUrlMap.set(THREE.LoaderUtils.resolveURL(uri, baseUrl), blobUrl);
      exactUrlMap.set(THREE.LoaderUtils.resolveURL(decoded, baseUrl), blobUrl);
      if (norm) relPathMap.set(norm, blobUrl);
      if (base && !baseNameMap.has(base)) baseNameMap.set(base, blobUrl);
    }

    if (missingFiles.length > 0) {
      throw new ModelLoadError(
        `Thiếu file đi kèm cho ${fileName}: ${missingFiles.join(', ')} — vui lòng chọn hoặc kéo thả cùng file .bin và ảnh texture.`
      );
    }

    const manager = new THREE.LoadingManager();
    manager.setURLModifier((requestedUrl: string) => {
      if (requestedUrl === mainUrl) return mainUrl;
      const direct = exactUrlMap.get(requestedUrl);
      if (direct) return direct;

      const stripped = requestedUrl.startsWith(baseUrl)
        ? requestedUrl.slice(baseUrl.length)
        : requestedUrl;
      const norm = normalizeRelPath(stripped).toLowerCase();
      const byRel = relPathMap.get(norm);
      if (byRel) return byRel;

      const byBase = baseNameMap.get(getBaseName(stripped).toLowerCase());
      if (byBase) return byBase;

      return requestedUrl;
    });

    const bundleLoader = new GLTFLoader(manager);
    bundleLoader.setDRACOLoader(draco);
    bundleLoader.setMeshoptDecoder(MeshoptDecoder);
    const res = await bundleLoader.loadAsync(mainUrl, handleProgress);
    onProgress?.(100);
    return res;
  } finally {
    for (const u of createdUrls) {
      URL.revokeObjectURL(u);
    }
  }
}

export async function loadRawGltfSource(
  source: GlbSource,
  onProgress?: (percent: number) => void
): Promise<{ fileName: string; gltf: Awaited<ReturnType<GLTFLoader['loadAsync']>> }> {
  const isUrl = typeof source === 'string';
  const fileName = isUrl
    ? source.split('/').pop()?.split(/[?#]/)[0] || 'model.glb'
    : isBundleSource(source)
      ? source.mainFile.name
      : source.name;

  const gltf = isUrl
    ? await loader.loadAsync(source, (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress?.(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
        }
      })
    : isBundleSource(source)
      ? await loadGltfWithExternalCheck(
          source.mainFile,
          source.mainPath || source.mainFile.webkitRelativePath || source.mainFile.name,
          source.companionFiles ?? [],
          onProgress
        )
      : await loadGltfWithExternalCheck(
          source,
          source.webkitRelativePath || source.name,
          [],
          onProgress
        );

  onProgress?.(100);
  return { fileName, gltf };
}

export async function loadGlbAsset(
  source: GlbSource,
  slot: ModelSlot
): Promise<LoadedGlbAsset> {
  const isUrl = typeof source === 'string';
  const fileName = isUrl
    ? source.split('/').pop() || `${slot}.glb`
    : isBundleSource(source)
      ? source.mainFile.name
      : source.name;

  const gltf = isUrl
    ? await loader.loadAsync(source)
    : isBundleSource(source)
      ? await loadGltfWithExternalCheck(
          source.mainFile,
          source.mainPath || source.mainFile.webkitRelativePath || source.mainFile.name,
          source.companionFiles ?? []
        )
      : await loadGltfWithExternalCheck(
          source,
          source.webkitRelativePath || source.name,
          []
        );

  const wrapper = new THREE.Group();
  const modelRoot = new THREE.Group();
  wrapper.add(modelRoot);

  const rawScene = gltf.scene;
  if (!rawScene) {
    throw new ModelLoadError(`Mô hình ${fileName} không có scene hợp lệ.`);
  }
  modelRoot.add(rawScene);

  try {
    stripBakedFloorPlanes(rawScene);

    // Validate visible renderable meshes & finite non-empty bounding box BEFORE centering/grounding!
    let { box: rawBox, size: rawSize } = validateRenderableScene(rawScene, slot, fileName);

    let autoYaw = 0;
    if (slot === 'car' && rawSize.x > rawSize.z * 1.18) {
      rawScene.rotation.y = Math.PI / 2;
      const rotated = validateRenderableScene(rawScene, slot, fileName);
      rawBox = rotated.box;
      rawSize = rotated.size;
      autoYaw = 1;
    }

    const targetScale =
      slot === 'car'
        ? 4.75 / Math.max(rawSize.z, rawSize.x)
        : 4.28 / rawSize.y;
    if (!Number.isFinite(targetScale) || targetScale <= 0) {
      throw new ModelLoadError(`Mô hình ${fileName} có tỷ lệ kích thước không hợp lệ.`);
    }
    rawScene.scale.multiplyScalar(targetScale);

    const { box: scaledBox, size: scaledSize } = validateRenderableScene(rawScene, slot, fileName);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    if (!isFiniteVec3(scaledCenter)) {
      throw new ModelLoadError(`Mô hình ${fileName} có tâm bounding box không hợp lệ.`);
    }

    rawScene.position.x -= scaledCenter.x;
    rawScene.position.z -= scaledCenter.z;
    rawScene.position.y -= scaledBox.min.y;
    rawScene.updateMatrixWorld(true);

    const carNodes = slot === 'car' ? harvestCarNodes(rawScene) : [];

    // Slice monolithic car body meshes into 10 TRUE hinged anatomical Transformer panels
    // (split hood L/R, split bumper L/R, front fenders L/R, roof backpack, split rear legs L/R, chassis)
    // while keeping already-separate real Doors & 4 Wheels untouched!
    let slicedPanels: SlicedCarPanel[] = [];
    let slicedPanelsGroup: THREE.Group | null = null;
    let slicedSourceMeshes: THREE.Mesh[] = [];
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
      slicedPanelsGroup = sliced.panelsGroup;
      slicedSourceMeshes = sliced.sourceMeshes;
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
      disposeObjectTree(modelRoot);
    }

    return {
      slot,
      fileName,
      wrapper,
      modelRoot,
      parts,
      carNodes,
      slicedPanels,
      slicedPanelsGroup,
      slicedSourceMeshes,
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
  } catch (err) {
    disposeObjectTree(modelRoot);
    throw err;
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
