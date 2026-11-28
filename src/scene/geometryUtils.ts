import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Creates a smooth thickened lofted 3D shell from an array of cross-section polylines.
 * Each section is an array of [x, y, z] points (all sections must have the same length).
 * Produces crisp outer & inner surfaces plus stitched perimeter edge bevels — ideal for
 * curved automotive hoods, roofs, bumpers, fenders, and sweeping mecha armor blades.
 */
export function createLoftedShell(
  sections: [number, number, number][][],
  thickness = 0.032,
  invertNormal = false
): THREE.BufferGeometry {
  const rows = sections.length;
  const cols = sections[0].length;

  const grid: THREE.Vector3[][] = sections.map((sec) =>
    sec.map(([x, y, z]) => new THREE.Vector3(x, y, z))
  );

  // Estimate smooth vertex normals for outer surface
  const normals: THREE.Vector3[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => new THREE.Vector3())
  );
  const du = new THREE.Vector3();
  const dv = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const r0 = Math.max(0, r - 1);
      const r1 = Math.min(rows - 1, r + 1);
      const c0 = Math.max(0, c - 1);
      const c1 = Math.min(cols - 1, c + 1);
      du.subVectors(grid[r1][c], grid[r0][c]);
      dv.subVectors(grid[r][c1], grid[r][c0]);
      n.crossVectors(du, dv);
      if (n.lengthSq() < 1e-10) n.set(0, 1, 0);
      else n.normalize();
      if (invertNormal) n.negate();
      normals[r][c].copy(n);
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Layer 0: Outer surface (0 .. rows*cols - 1)
  for (let r = 0; r < rows; r++) {
    const u = r / Math.max(1, rows - 1);
    for (let c = 0; c < cols; c++) {
      const v = c / Math.max(1, cols - 1);
      const p = grid[r][c];
      positions.push(p.x, p.y, p.z);
      uvs.push(v, u);
    }
  }

  // Layer 1: Inner offset surface (rows*cols .. 2*rows*cols - 1)
  const offset = rows * cols;
  for (let r = 0; r < rows; r++) {
    const u = r / Math.max(1, rows - 1);
    for (let c = 0; c < cols; c++) {
      const v = c / Math.max(1, cols - 1);
      const p = grid[r][c];
      const nv = normals[r][c];
      positions.push(p.x - nv.x * thickness, p.y - nv.y * thickness, p.z - nv.z * thickness);
      uvs.push(v, u);
    }
  }

  const idx = (r: number, c: number) => r * cols + c;

  // Outer surface triangles
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = idx(r, c);
      const b = idx(r + 1, c);
      const d = idx(r, c + 1);
      const e = idx(r + 1, c + 1);
      if (!invertNormal) {
        indices.push(a, b, d, b, e, d);
      } else {
        indices.push(a, d, b, b, d, e);
      }
    }
  }

  // Inner surface triangles (reversed winding)
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = offset + idx(r, c);
      const b = offset + idx(r + 1, c);
      const d = offset + idx(r, c + 1);
      const e = offset + idx(r + 1, c + 1);
      if (!invertNormal) {
        indices.push(a, d, b, b, d, e);
      } else {
        indices.push(a, b, d, b, e, d);
      }
    }
  }

  // Stitch perimeter edges cleanly so the shell is watertight
  const stitchEdge = (edgePts: number[], flip: boolean) => {
    for (let i = 0; i < edgePts.length - 1; i++) {
      const a0 = edgePts[i];
      const b0 = edgePts[i + 1];
      const a1 = offset + a0;
      const b1 = offset + b0;
      if (flip !== invertNormal) {
        indices.push(a0, a1, b0, b0, a1, b1);
      } else {
        indices.push(a0, b0, a1, b0, b1, a1);
      }
    }
  };

  // Top edge (r = 0)
  const topEdge: number[] = [];
  for (let c = 0; c < cols; c++) topEdge.push(idx(0, c));
  stitchEdge(topEdge, false);

  // Bottom edge (r = rows - 1)
  const botEdge: number[] = [];
  for (let c = 0; c < cols; c++) botEdge.push(idx(rows - 1, c));
  stitchEdge(botEdge, true);

  // Left edge (c = 0)
  const leftEdge: number[] = [];
  for (let r = 0; r < rows; r++) leftEdge.push(idx(r, 0));
  stitchEdge(leftEdge, true);

  // Right edge (c = cols - 1)
  const rightEdge: number[] = [];
  for (let r = 0; r < rows; r++) rightEdge.push(idx(r, cols - 1));
  stitchEdge(rightEdge, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a sleek curved pointed mecha armor blade (used on Bumblebee's forearms,
 * thighs, shins, and shoulders to mirror the sharp sweeping organic movie silhouette).
 */
export function createCurvedArmorBlade(
  length: number,
  width: number,
  archDepth: number,
  thickness: number,
  taperTop = 0.45,
  taperBottom = 0.65
): THREE.BufferGeometry {
  const rows = 9;
  const cols = 7;
  const sections: [number, number, number][][] = [];

  for (let r = 0; r < rows; r++) {
    const u = r / (rows - 1); // 0 = bottom, 1 = top
    const y = (u - 0.5) * length;
    // Smooth organic width envelope (widest near middle, tapered cleanly at tips)
    const wProfile =
      u < 0.5
        ? THREE.MathUtils.lerp(taperBottom, 1.0, Math.sin(u * Math.PI))
        : THREE.MathUtils.lerp(taperTop, 1.0, Math.sin(u * Math.PI));
    const halfW = width * 0.5 * wProfile;
    const zCurve = Math.sin(u * Math.PI) * archDepth * 0.6;

    const rowPts: [number, number, number][] = [];
    for (let c = 0; c < cols; c++) {
      const v = c / (cols - 1); // 0..1 across width
      const s = (v - 0.5) * 2; // -1..1
      const x = s * halfW;
      // Curved wrap-around crest + subtle central crease ridge
      const z = zCurve + (1 - s * s) * archDepth + (1 - Math.abs(s)) * archDepth * 0.25;
      rowPts.push([x, y, z]);
    }
    sections.push(rowPts);
  }

  return createLoftedShell(sections, thickness, true);
}

/**
 * Builds a high-detail hydraulic cylinder piston (outer sleeve, chrome rod, bronze/steel end collars).
 */
export function createHydraulicPiston(
  length: number,
  radius: number,
  sleeveMat: THREE.Material,
  rodMat: THREE.Material,
  collarMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  const sleeveLen = length * 0.52;
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.48, radius * 1.48, sleeveLen, 14),
    sleeveMat
  );
  sleeve.position.y = -length * 0.22;
  sleeve.castShadow = true;
  g.add(sleeve);

  const collarTop = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.75, radius * 1.65, radius * 1.4, 14),
    collarMat
  );
  collarTop.position.y = sleeveLen * 0.5 - length * 0.22;
  g.add(collarTop);

  const collarBot = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.65, radius * 1.75, radius * 1.4, 14),
    collarMat
  );
  collarBot.position.y = -sleeveLen * 0.5 - length * 0.22;
  g.add(collarBot);

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length * 0.96, 12), rodMat);
  rod.castShadow = true;
  g.add(rod);

  // Spherical joint eyelets on both ends
  for (const sy of [-length * 0.48, length * 0.48]) {
    const eye = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.65, radius * 1.65, radius * 1.8, 12),
      sleeveMat
    );
    eye.rotation.z = Math.PI / 2;
    eye.position.y = sy;
    g.add(eye);
  }

  return g;
}

/**
 * Builds a Transformers-style mechanical rotary gear hub with outer teeth, bronze ring & recessed center cap.
 */
export function createGearHub(
  radius: number,
  width: number,
  steelMat: THREE.Material,
  darkMat: THREE.Material,
  accentMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  const core = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 18), darkMat);
  core.rotation.z = Math.PI / 2;
  core.castShadow = true;
  g.add(core);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.78, radius * 0.12, 8, 20), accentMat);
  ring.rotation.y = Math.PI / 2;
  ring.position.x = width * 0.46;
  g.add(ring);

  const ringOpp = ring.clone();
  ringOpp.position.x = -width * 0.46;
  g.add(ringOpp);

  const centerBolt = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.36, radius * 0.36, width * 1.16, 10),
    steelMat
  );
  centerBolt.rotation.z = Math.PI / 2;
  g.add(centerBolt);

  // Subtle mechanical perimeter teeth
  const toothCount = 10;
  for (let i = 0; i < toothCount; i++) {
    const a = (i / toothCount) * Math.PI * 2;
    const tooth = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.62, radius * 0.22, radius * 0.24),
      steelMat
    );
    tooth.position.set(0, Math.sin(a) * radius * 0.98, Math.cos(a) * radius * 0.98);
    tooth.rotation.x = -a;
    g.add(tooth);
  }

  return g;
}

export function makeRoundedBox(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  radius = 0.03,
  segments = 3
): THREE.Mesh {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, segments, radius), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function makeCylinder(
  rt: number,
  rb: number,
  h: number,
  mat: THREE.Material,
  seg = 18
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
