import * as THREE from 'three';

export type SlicedCarPanelRole =
  | 'hoodL'
  | 'hoodR'
  | 'frontBumperL'
  | 'frontBumperR'
  | 'fenderFL'
  | 'fenderFR'
  | 'roofPack'
  | 'rearLegL'
  | 'rearLegR'
  | 'chassisCore';

export interface SlicedCarPanel {
  role: SlicedCarPanelRole;
  pivot: THREE.Group; // Positioned at true mechanical hinge point in car wrapper space!
  basePos: THREE.Vector3;
  side: -1 | 0 | 1;
}

const PANEL_PIVOTS: Record<SlicedCarPanelRole, [number, number, number]> = {
  // Pivot coordinates in normalized grounded Camaro space (length ~4.75m along Z, facing +Z, ground y=0)
  hoodL: [0.32, 0.86, 1.35],
  hoodR: [-0.32, 0.86, 1.35],
  frontBumperL: [0.42, 0.44, 1.98],
  frontBumperR: [-0.42, 0.44, 1.98],
  fenderFL: [0.88, 0.62, 1.35],
  fenderFR: [-0.88, 0.62, 1.35],
  roofPack: [0.0, 1.08, -0.52],
  rearLegL: [0.48, 0.56, -0.78],
  rearLegR: [-0.48, 0.56, -0.78],
  chassisCore: [0.0, 0.42, 0.0],
};

function classifyTriangle(wx: number, wy: number, wz: number): SlicedCarPanelRole {
  // 1. Rear half of car (behind cabin B-pillar) splits cleanly down x = 0 into Left & Right Legs!
  if (wz <= -0.62) {
    // Keep fastback rear glass/upper roof overhang with roofPack if high & forward
    if (wy > 0.96 && wz > -1.25 && Math.abs(wx) < 0.76) {
      return 'roofPack';
    }
    return wx >= 0 ? 'rearLegL' : 'rearLegR';
  }

  // 2. Cabin roof, windshield & A/C pillars -> hinged backpack!
  if (wy > 0.86 && wz <= 0.85 && wz > -0.62) {
    return 'roofPack';
  }

  // 3. Front end (ahead of windshield cowl z > 0.52):
  if (wz > 0.52) {
    // Outer front wheel-arch fenders peel up into shoulder pauldrons!
    if (Math.abs(wx) > 0.64 && wz < 1.92) {
      return wx >= 0 ? 'fenderFL' : 'fenderFR';
    }
    // Lower front bumper, grille, headlights & chin splitter split down x = 0!
    if (wz > 1.56 && wy <= 0.72) {
      return wx >= 0 ? 'frontBumperL' : 'frontBumperR';
    }
    // Upper hood + racing stripes split down x = 0 into left & right angled Camaro chest pods!
    if (wy > 0.64) {
      return wx >= 0 ? 'hoodL' : 'hoodR';
    }
    // Front lower corner cheek goes with front bumper half
    return wx >= 0 ? 'frontBumperL' : 'frontBumperR';
  }

  // 4. Remaining mid-underbody rocker/sill frame
  return 'chassisCore';
}

export interface CarPanelSliceResult {
  panelsGroup: THREE.Group;
  panels: SlicedCarPanel[];
  sourceMeshes: THREE.Mesh[];
}

export function setCarPanelSliceMode(
  panelsGroup: THREE.Group | null,
  sourceMeshes: THREE.Mesh[],
  useSlicedPanels: boolean
): void {
  if (panelsGroup) {
    panelsGroup.visible = useSlicedPanels;
  }
  for (const mesh of sourceMeshes) {
    mesh.visible = !useSlicedPanels;
  }
}

/**
 * Slices monolithic car body meshes (e.g. Camaro SS 2009 `Object_0` yellow body shell,
 * `Object_1` black trim, `Object_18` glass, `Object_19` lights) into 10 TRUE hinged
 * anatomical Transformer panels while preserving 100% of original vertex buffers, UVs,
 * normals, and PBR materials! Already-separate nodes (real Doors & 4 Wheels) are left
 * untouched so they keep their own real door hinges and wheel hubs.
 */
export function sliceCarBodyIntoPanels(
  modelRoot: THREE.Group,
  preservedNodes: Set<THREE.Object3D>
): CarPanelSliceResult {
  modelRoot.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(modelRoot.matrixWorld).invert();

  const panelsGroup = new THREE.Group();
  const panelMap = new Map<SlicedCarPanelRole, SlicedCarPanel>();

  const roles: SlicedCarPanelRole[] = [
    'hoodL',
    'hoodR',
    'frontBumperL',
    'frontBumperR',
    'fenderFL',
    'fenderFR',
    'roofPack',
    'rearLegL',
    'rearLegR',
    'chassisCore',
  ];

  for (const role of roles) {
    const [px, py, pz] = PANEL_PIVOTS[role];
    const pivot = new THREE.Group();
    pivot.name = `sliced_${role}`;
    pivot.position.set(px, py, pz);
    panelsGroup.add(pivot);

    const side: -1 | 0 | 1 = role.endsWith('L') ? 1 : role.endsWith('R') ? -1 : 0;
    panelMap.set(role, {
      role,
      pivot,
      basePos: new THREE.Vector3(px, py, pz),
      side,
    });
  }

  // Helper: check if mesh lives inside an already-separate preserved node (real Doors / Wheels)
  const isPreserved = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (preservedNodes.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  // Collect all visible monolithic body meshes to slice
  const bodyMeshes: THREE.Mesh[] = [];
  modelRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    if (!obj.visible) return;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (isPreserved(obj)) return;
    bodyMeshes.push(obj as THREE.Mesh);
  });

  const sourceMeshes: THREE.Mesh[] = [];
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const relMat = new THREE.Matrix4();

  for (const mesh of bodyMeshes) {
    const srcGeo = mesh.geometry as THREE.BufferGeometry;
    const posAttr = srcGeo.getAttribute('position');
    if (!posAttr) continue;

    // Matrix transforming mesh local vertices -> normalized grounded car space (modelRoot local!)
    relMat.multiplyMatrices(invRoot, mesh.matrixWorld);

    const indexAttr = srcGeo.getIndex();
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
    if (triCount === 0) continue;

    // Partition triangle indices across the 10 anatomical panel buckets
    const buckets = new Map<SlicedCarPanelRole, number[]>();
    for (const r of roles) buckets.set(r, []);

    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(posAttr, i0).applyMatrix4(relMat);
      vB.fromBufferAttribute(posAttr, i1).applyMatrix4(relMat);
      vC.fromBufferAttribute(posAttr, i2).applyMatrix4(relMat);

      const cx = (vA.x + vB.x + vC.x) / 3;
      const cy = (vA.y + vB.y + vC.y) / 3;
      const cz = (vA.z + vB.z + vC.z) / 3;

      const role = classifyTriangle(cx, cy, cz);
      const list = buckets.get(role)!;
      list.push(i0, i1, i2);
    }

    // Create lightweight index-only sub-meshes sharing the original vertex attributes (ZERO VRAM bloat!)
    for (const [role, idxList] of buckets) {
      if (idxList.length === 0) continue;

      const subGeo = new THREE.BufferGeometry();
      for (const attrName of Object.keys(srcGeo.attributes)) {
        subGeo.setAttribute(attrName, srcGeo.attributes[attrName]);
      }
      const maxIdx = posAttr.count;
      const idxArray = maxIdx > 65535 ? new Uint32Array(idxList) : new Uint16Array(idxList);
      subGeo.setIndex(new THREE.BufferAttribute(idxArray, 1));

      // Place mesh inside its panel's hinge pivot with exact inverse pivot offset so 0% pose is 100% seamless!
      const panel = panelMap.get(role)!;
      const subMesh = new THREE.Mesh(subGeo, mesh.material);
      subMesh.castShadow = true;
      subMesh.receiveShadow = true;

      // Apply original relative transform shifted by -panel.basePos
      const shiftedMat = new THREE.Matrix4()
        .makeTranslation(-panel.basePos.x, -panel.basePos.y, -panel.basePos.z)
        .multiply(relMat);
      subMesh.matrixAutoUpdate = false;
      subMesh.matrix.copy(shiftedMat);
      subMesh.matrixWorldNeedsUpdate = true;

      // Double-sided rendering on sliced exterior shells prevents seeing hollow backfaces when panels swing open!
      const mList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mList) {
        if (m) {
          m.side = THREE.DoubleSide;
          m.needsUpdate = true;
        }
      }

      panel.pivot.add(subMesh);
    }

    // Hide the original uncut monolithic mesh (replaced 1:1 by the 10 seamless hinged panels!)
    mesh.visible = false;
    sourceMeshes.push(mesh);
  }

  const activePanels = Array.from(panelMap.values()).filter((p) => p.pivot.children.length > 0);
  return { panelsGroup, panels: activePanels, sourceMeshes };
}
