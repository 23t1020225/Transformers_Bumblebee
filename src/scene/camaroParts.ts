import * as THREE from 'three';
import type { TransformerMaterials } from './materials';
import { createLoftedShell, makeCylinder, makeRoundedBox } from './geometryUtils';

/**
 * Authentic 5th-Gen Chevrolet Camaro wide 5-spoke dark-gunmetal alloy wheel
 * with sculpted LatheGeometry rounded low-profile tire, brake rotor & red caliper.
 */
export function createCamaroWheel(mats: TransformerMaterials, side: -1 | 1): THREE.Group {
  const wheel = new THREE.Group();

  const tireProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.275, -0.105),
    new THREE.Vector2(0.325, -0.125),
    new THREE.Vector2(0.365, -0.122),
    new THREE.Vector2(0.378, -0.095),
    new THREE.Vector2(0.38, 0.0),
    new THREE.Vector2(0.378, 0.095),
    new THREE.Vector2(0.365, 0.122),
    new THREE.Vector2(0.325, 0.125),
    new THREE.Vector2(0.275, 0.105),
  ];
  const tireGeo = new THREE.LatheGeometry(tireProfile, 36);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMesh = new THREE.Mesh(tireGeo, mats.tire);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheel.add(tireMesh);

  const backDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.272, 0.272, 0.022, 24), mats.endoDark);
  backDisc.rotation.z = Math.PI / 2;
  backDisc.position.x = -side * 0.09;
  wheel.add(backDisc);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.276, 0.276, 0.21, 32, 1, true),
    mats.rim
  );
  barrel.rotation.z = Math.PI / 2;
  wheel.add(barrel);

  const rimLip = new THREE.Mesh(new THREE.TorusGeometry(0.274, 0.014, 10, 36), mats.endoSteel);
  rimLip.rotation.y = Math.PI / 2;
  rimLip.position.x = side * 0.104;
  wheel.add(rimLip);

  const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.026, 28), mats.endoSteel);
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = side * 0.005;
  wheel.add(rotor);

  const caliper = makeRoundedBox(0.065, 0.15, 0.088, mats.caliper, 0.018, 2);
  caliper.position.set(side * 0.032, 0.07, -0.145);
  wheel.add(caliper);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.086, 0.09, 20), mats.rim);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = side * 0.045;
  wheel.add(hub);

  const centerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.1, 16), mats.bowtieGold);
  centerCap.rotation.z = Math.PI / 2;
  centerCap.position.x = side * 0.048;
  wheel.add(centerCap);

  const spokeShape = new THREE.Shape();
  spokeShape.moveTo(-0.036, 0.048);
  spokeShape.lineTo(0.036, 0.048);
  spokeShape.lineTo(0.026, 0.272);
  spokeShape.lineTo(-0.026, 0.272);
  spokeShape.closePath();

  const spokeGeo = new THREE.ExtrudeGeometry(spokeShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  spokeGeo.center();

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new THREE.Group();
    arm.rotation.x = a;

    const spoke = new THREE.Mesh(spokeGeo, mats.rim);
    spoke.rotation.y = Math.PI / 2;
    spoke.rotation.z = side * 0.12;
    spoke.position.set(side * 0.072, 0.16, 0);
    spoke.castShadow = true;
    arm.add(spoke);

    const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.035, 8), mats.chrome);
    lug.rotation.z = Math.PI / 2;
    lug.position.set(side * 0.075, 0.056, 0);
    arm.add(lug);

    wheel.add(arm);
  }

  return wheel;
}

/**
 * Helper: G1-smooth Camaro front bumper plan-view contour (dZ/dX = 0 at x = 0 so left & right
 * halves kiss seamlessly with ZERO center crease!).
 */
function frontContourXZ(t: number, side: -1 | 1, zPush = 0): [number, number] {
  const angle = t * (Math.PI * 0.46);
  const wx = side * Math.sin(angle) * 0.965;
  // Pure cosine curve -> smooth horizontal tangent right across x = 0!
  const wz = 2.02 + Math.cos(angle) * 0.34 + zPush * Math.cos(angle * 0.65);
  return [wx, wz];
}

/**
 * Smoothly sculpted curved 5th-Gen Camaro front hood + open-slot curved wrap-around bumper
 * with 100% unobstructed recessed upper grille, glowing circular halo HID headlights,
 * golden bowtie crest, lower trapezoidal intake grille & round corner fog lights!
 *
 * Built around car world pivot: (side * 0.43, 0.56, 1.54).
 */
export function createCamaroFrontHalf(mats: TransformerMaterials, side: -1 | 1): THREE.Group {
  const g = new THREE.Group();
  const px = side * 0.43;
  const py = 0.56;
  const pz = 1.54;

  // --- 1. Compound-Curved Sculpted Camaro Hood Surface ---
  const hoodRows = 8;
  const hoodCols = 8;
  const hoodSections: [number, number, number][][] = [];

  for (let r = 0; r < hoodRows; r++) {
    const u = r / (hoodRows - 1);
    const wzBase = THREE.MathUtils.lerp(0.74, 2.34, u);
    const wyBase = THREE.MathUtils.lerp(0.905, 0.725, Math.pow(u, 1.06));
    const outerX = THREE.MathUtils.lerp(0.86, 0.84, Math.pow(u, 1.4));

    const row: [number, number, number][] = [];
    for (let c = 0; c < hoodCols; c++) {
      const v = c / (hoodCols - 1);
      const wx = side * v * outerX;
      const powerDome = Math.exp(-Math.pow(v / 0.48, 2.2)) * 0.036 * Math.sin(u * Math.PI * 0.92);
      const camber = Math.cos(v * Math.PI * 0.48) * 0.025;
      const noseCurve = -(1 - Math.cos(v * Math.PI * 0.45)) * 0.22 * Math.pow(u, 1.5);
      const wy = wyBase + powerDome + camber - Math.pow(v, 2.2) * 0.024;
      const wz = wzBase + noseCurve;
      row.push([wx - px, wy - py, wz - pz]);
    }
    hoodSections.push(row);
  }
  const hoodMesh = new THREE.Mesh(createLoftedShell(hoodSections, 0.032, side === -1), mats.paint);
  hoodMesh.castShadow = true;
  hoodMesh.receiveShadow = true;
  g.add(hoodMesh);

  // --- 2. Curved Glossy Black Camaro Rally Stripe hugging the hood surface ---
  const stripeSections: [number, number, number][][] = [];
  for (let r = 0; r < 7; r++) {
    const u = THREE.MathUtils.lerp(0.03, 0.94, r / 6);
    const wzBase = THREE.MathUtils.lerp(0.74, 2.34, u);
    const wyBase = THREE.MathUtils.lerp(0.905, 0.725, Math.pow(u, 1.06));
    const outerX = THREE.MathUtils.lerp(0.86, 0.84, Math.pow(u, 1.4));
    const vStart = THREE.MathUtils.lerp(0.055, 0.05, u);
    const vEnd = THREE.MathUtils.lerp(0.41, 0.34, u);

    const row: [number, number, number][] = [];
    for (let c = 0; c < 5; c++) {
      const v = THREE.MathUtils.lerp(vStart, vEnd, c / 4);
      const wx = side * v * outerX;
      const powerDome = Math.exp(-Math.pow(v / 0.48, 2.2)) * 0.036 * Math.sin(u * Math.PI * 0.92);
      const camber = Math.cos(v * Math.PI * 0.48) * 0.025;
      const noseCurve = -(1 - Math.cos(v * Math.PI * 0.45)) * 0.22 * Math.pow(u, 1.5);
      const wy = wyBase + powerDome + camber - Math.pow(v, 2.2) * 0.024 + 0.008;
      const wz = wzBase + noseCurve;
      row.push([wx - px, wy - py, wz - pz]);
    }
    stripeSections.push(row);
  }
  g.add(new THREE.Mesh(createLoftedShell(stripeSections, 0.006, side === -1), mats.stripe));

  // Helper to loft a G1-smooth curved front bumper band cleanly with inward thickness (-Z)
  function buildBumperBand(
    yTiers: [number, number][],
    tStart: number,
    tEnd: number,
    mat: THREE.Material,
    thickness = 0.035
  ): THREE.Mesh {
    const secs: [number, number, number][][] = [];
    const steps = 9;
    for (const [wy, zPush] of yTiers) {
      const row: [number, number, number][] = [];
      for (let c = 0; c < steps; c++) {
        const t = THREE.MathUtils.lerp(tStart, tEnd, c / (steps - 1));
        const [wx, wz] = frontContourXZ(t, side, zPush);
        row.push([wx - px, wy - py, wz - pz]);
      }
      secs.push(row);
    }
    // side === 1: du = (0,-1,0), dv = (+1,0,-), du x dv = (+,0,+Z) -> outward +Z!
    // side === -1: du = (0,-1,0), dv = (-1,0,-), du x dv = (-,0,-Z) -> needs invertNormal = true!
    const mesh = new THREE.Mesh(createLoftedShell(secs, thickness, side === -1), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // --- 3. Sculpted Open-Slot 3-Tier Curved Camaro Front Fascia (ZERO occlusion, ZERO Z-fighting!) ---
  // Tier A: Sleek upper nose brow overhanging the upper grille & halo headlights
  g.add(
    buildBumperBand(
      [
        [0.745, -0.015],
        [0.715, 0.018],
        [0.682, 0.015],
      ],
      0.0,
      1.0,
      mats.paint,
      0.045
    )
  );

  // Tier B: Prominent Camaro horizontal center bumper beam separating upper & lower grilles
  g.add(
    buildBumperBand(
      [
        [0.545, 0.005],
        [0.505, 0.036],
        [0.455, 0.032],
        [0.422, 0.008],
      ],
      0.0,
      1.0,
      mats.paint,
      0.05
    )
  );

  // Tier C: Sculpted lower chin lip & aerodynamic valence below lower intake
  g.add(
    buildBumperBand(
      [
        [0.275, 0.005],
        [0.228, 0.022],
        [0.188, -0.025],
      ],
      0.0,
      1.0,
      mats.paint,
      0.045
    )
  );

  // Curved outer wrap-around side cheek connecting upper/mid/lower bumper at fender corner
  g.add(
    buildBumperBand(
      [
        [0.71, 0.005],
        [0.58, 0.012],
        [0.44, 0.014],
        [0.25, 0.008],
      ],
      0.79,
      1.0,
      mats.paint,
      0.045
    )
  );

  // Curved lower outer fog-light cheek separating center lower intake from outer bumper corner
  g.add(
    buildBumperBand(
      [
        [0.44, 0.014],
        [0.35, 0.015],
        [0.255, 0.01],
      ],
      0.56,
      0.82,
      mats.paint,
      0.04
    )
  );

  // --- 4. 100% Unobstructed Recessed Black Louvered Camaro Upper Grille ---
  g.add(
    buildBumperBand(
      [
        [0.688, -0.032],
        [0.542, -0.032],
      ],
      0.0,
      0.81,
      mats.grille,
      0.03
    )
  );

  // --- 5. 100% Unobstructed Recessed Black Lower Trapezoidal Intake Grille ---
  g.add(
    buildBumperBand(
      [
        [0.426, -0.03],
        [0.272, -0.03],
      ],
      0.0,
      0.59,
      mats.grille,
      0.03
    )
  );

  // --- 6. Piercing Glowing Circular Halo HID Headlight inside outer upper grille pocket! ---
  const [hlX, hlZ] = frontContourXZ(0.66, side, -0.008);
  const lampGroup = new THREE.Group();
  lampGroup.position.set(hlX - px, 0.614 - py, hlZ - pz);
  lampGroup.rotation.y = side * 0.56;
  g.add(lampGroup);

  const lampHousing = makeCylinder(0.064, 0.072, 0.055, mats.endoDark, 22);
  lampHousing.rotation.x = Math.PI / 2;
  lampGroup.add(lampHousing);

  // Bright signature Camaro circular glowing halo ring!
  const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0095, 12, 28), mats.headlight);
  haloRing.position.z = 0.028;
  lampGroup.add(haloRing);

  // Central intense glowing HID projector bulb
  const projector = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 12), mats.headlight);
  projector.scale.set(1, 1, 0.55);
  projector.position.z = 0.025;
  lampGroup.add(projector);

  // Outer amber side-marker corner lens inside headlight recess
  const cornerTurn = makeRoundedBox(0.052, 0.026, 0.022, mats.bowtieGold, 0.006, 2);
  cornerTurn.position.set(side * 0.088, -0.014, 0.016);
  lampGroup.add(cornerTurn);

  // --- 7. Round Corner Fog Light clearly visible in lower outer bumper pocket! ---
  const [fgX, fgZ] = frontContourXZ(0.69, side, 0.016);
  const fogGroup = new THREE.Group();
  fogGroup.position.set(fgX - px, 0.345 - py, fgZ - pz);
  fogGroup.rotation.y = side * 0.58;
  g.add(fogGroup);

  const fogBezel = makeCylinder(0.048, 0.054, 0.038, mats.carbon, 18);
  fogBezel.rotation.x = Math.PI / 2;
  fogGroup.add(fogBezel);

  const fogLens = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.02, 16), mats.headlight);
  fogLens.rotation.x = Math.PI / 2;
  fogLens.position.z = 0.016;
  fogGroup.add(fogLens);

  // --- 8. Split Iconic Golden Camaro Bowtie Crest right on the Upper Grille Center ---
  const bowtieHalf = makeRoundedBox(0.092, 0.045, 0.032, mats.bowtieGold, 0.008, 2);
  bowtieHalf.position.set(side * 0.045 - px, 0.615 - py, 2.352 - pz);
  g.add(bowtieHalf);

  // --- 9. Detailed Mechanical Chest Sub-Frame visible inside when transformed ---
  const mechBack = makeRoundedBox(0.56, 0.24, 0.24, mats.endoDark, 0.03, 2);
  mechBack.position.set(0, -0.04, 0.16);
  g.add(mechBack);

  const chestStrut = makeCylinder(0.026, 0.026, 0.44, mats.chrome, 12);
  chestStrut.rotation.z = side * 0.48;
  chestStrut.position.set(-side * 0.16, -0.02, 0.04);
  g.add(chestStrut);

  return g;
}

/**
 * Smoothly arched 5th-Gen Camaro Front Fender with real circular wheel-well cutout,
 * flush outer X alignment matching the Door (`x = ±0.975`), and Autobot side badge.
 *
 * Car world pivot: (side * 0.90, 0.56, 1.42).
 */
export function createCamaroFrontFender(mats: TransformerMaterials, side: -1 | 1): THREE.Group {
  const g = new THREE.Group();

  const shape = new THREE.Shape();
  shape.moveTo(-0.71, -0.35);
  shape.lineTo(-0.42, -0.35);
  shape.absarc(0.0, -0.18, 0.415, Math.PI, 0, true);
  shape.lineTo(0.67, -0.34);
  shape.quadraticCurveTo(0.71, -0.06, 0.66, 0.155);
  shape.quadraticCurveTo(0.32, 0.285, -0.18, 0.328);
  shape.lineTo(-0.71, 0.345);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.028,
    bevelSegments: 4,
    curveSegments: 24,
  });
  extrudeGeo.rotateY(-Math.PI / 2);
  // Align outer surface flush at world x = ±0.978 (matching door & rear haunch!)
  const fenderMesh = new THREE.Mesh(extrudeGeo, mats.paint);
  fenderMesh.position.x = side === 1 ? 0.042 : -0.042 + 0.1;
  fenderMesh.castShadow = true;
  fenderMesh.receiveShadow = true;
  g.add(fenderMesh);

  const liner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.41, 0.41, 0.28, 22, 1, true, 0, Math.PI),
    mats.endoDark
  );
  liner.rotation.z = Math.PI / 2;
  liner.rotation.x = -Math.PI / 2;
  liner.position.set(-side * 0.08, -0.18, 0);
  g.add(liner);

  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.092, 0.092), mats.badgeDecal);
  badge.rotation.y = side * (Math.PI / 2);
  badge.position.set(side * 0.085, -0.02, -0.52);
  g.add(badge);

  const shoulderBracket = makeRoundedBox(0.16, 0.2, 0.4, mats.endoSteel, 0.025, 2);
  shoulderBracket.position.set(-side * 0.12, 0.06, 0.0);
  g.add(shoulderBracket);

  return g;
}

/**
 * Smoothly contoured 5th-Gen Camaro Door with sculpted muscular beltline crease,
 * flush door-to-fender & door-to-haunch seams, teardrop coupe side window,
 * and aerodynamic wing mirror.
 *
 * Car world pivot: (side * 0.94, 0.62, 0.0).
 */
export function createCamaroDoor(mats: TransformerMaterials, side: -1 | 1): THREE.Group {
  const g = new THREE.Group();

  const doorSections: [number, number, number][][] = [];
  const yProfile: [number, number][] = [
    [-0.40, -0.065],
    [-0.31, -0.005],
    [-0.12, 0.032],
    [0.08, 0.042],
    [0.24, 0.01],
    [0.295, -0.068],
  ];

  for (let r = 0; r < yProfile.length; r++) {
    const [ly, bulge] = yProfile[r];
    const row: [number, number, number][] = [];
    for (let c = 0; c < 6; c++) {
      const u = c / 5;
      // Extended slightly from -0.76 to +0.76 so door kisses front fender & rear haunch cleanly!
      const lz = THREE.MathUtils.lerp(-0.76, 0.76, u);
      const slightTaper = Math.sin(u * Math.PI) * 0.01;
      const lx = side * (bulge + slightTaper);
      row.push([lx, ly, lz]);
    }
    doorSections.push(row);
  }

  const doorMesh = new THREE.Mesh(createLoftedShell(doorSections, 0.072, side === 1), mats.paint);
  doorMesh.castShadow = true;
  doorMesh.receiveShadow = true;
  g.add(doorMesh);

  const skirt = makeRoundedBox(0.11, 0.075, 1.54, mats.carbon, 0.02, 2);
  skirt.position.set(-side * 0.03, -0.4, 0);
  g.add(skirt);

  // Teardrop Sloped Frameless Coupe Side Window extended back to meet C-pillar seamlessly!
  const winShape = new THREE.Shape();
  winShape.moveTo(-0.78, 0.0);
  winShape.lineTo(0.66, 0.0);
  winShape.quadraticCurveTo(0.32, 0.37, -0.14, 0.405);
  winShape.quadraticCurveTo(-0.56, 0.38, -0.82, 0.14);
  winShape.closePath();

  const winGeo = new THREE.ExtrudeGeometry(winShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 20,
  });
  winGeo.rotateY(-Math.PI / 2);

  const winGroup = new THREE.Group();
  winGroup.position.set(-side * 0.062, 0.285, -0.02);
  winGroup.rotation.z = side * 0.47;
  winGroup.add(new THREE.Mesh(winGeo, mats.glass));

  const trim = makeRoundedBox(0.036, 0.03, 1.44, mats.carbon, 0.008, 2);
  trim.position.set(0, 0.01, -0.06);
  winGroup.add(trim);
  g.add(winGroup);

  const handle = makeRoundedBox(0.038, 0.036, 0.14, mats.paint, 0.012, 2);
  handle.position.set(side * 0.048, 0.14, -0.34);
  g.add(handle);

  const mirrorStalk = makeRoundedBox(0.11, 0.034, 0.058, mats.carbon, 0.01, 2);
  mirrorStalk.position.set(side * 0.02, 0.31, 0.44);
  g.add(mirrorStalk);

  const mirrorPod = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), mats.paint);
  mirrorPod.scale.set(1.2, 0.72, 1.35);
  mirrorPod.position.set(side * 0.105, 0.34, 0.42);
  mirrorPod.castShadow = true;
  g.add(mirrorPod);

  const wingArm = makeRoundedBox(0.06, 0.15, 0.94, mats.endoDark, 0.02, 2);
  wingArm.position.set(-side * 0.08, 0.0, 0.02);
  g.add(wingArm);

  return g;
}

/**
 * Smoothly curved Fastback Greenhouse: Arched Dome Roof + Swept Curved Windshield +
 * Curved Fastback Rear Window + Muscular C-Pillars + Sealed Dark Cabin Liner.
 *
 * Car world pivot: (0, 1.08, -0.18).
 */
export function createCamaroRoof(mats: TransformerMaterials): THREE.Group {
  const g = new THREE.Group();
  const py = 1.08;
  const pz = -0.18;

  // 1. Arched Curved Coupe Roof Panel
  const roofSections: [number, number, number][][] = [];
  for (let r = 0; r < 6; r++) {
    const u = r / 5;
    const wz = THREE.MathUtils.lerp(-0.92, 0.18, u);
    const archY = 1.285 + Math.sin(u * Math.PI) * 0.038;
    const halfW = THREE.MathUtils.lerp(0.68, 0.7, u);

    const row: [number, number, number][] = [];
    for (let c = 0; c < 7; c++) {
      const s = (c / 6) * 2 - 1;
      const wx = s * halfW;
      const crown = (1 - s * s) * 0.042;
      row.push([wx, archY + crown - py, wz - pz]);
    }
    roofSections.push(row);
  }
  const roofMesh = new THREE.Mesh(createLoftedShell(roofSections, 0.038, false), mats.paint);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  g.add(roofMesh);

  // 2. Smoothly Curved Raked Windshield Glass
  const wsSections: [number, number, number][][] = [];
  for (let r = 0; r < 5; r++) {
    const u = r / 4;
    const wz = THREE.MathUtils.lerp(0.16, 0.86, u);
    const wy = THREE.MathUtils.lerp(1.28, 0.895, u) + Math.sin(u * Math.PI) * 0.025;
    const halfW = THREE.MathUtils.lerp(0.69, 0.82, u);

    const row: [number, number, number][] = [];
    for (let c = 0; c < 7; c++) {
      const s = (c / 6) * 2 - 1;
      const wx = s * halfW;
      const curveZ = -(s * s) * 0.085;
      const crownY = (1 - s * s) * 0.032;
      row.push([wx, wy + crownY - py, wz + curveZ - pz]);
    }
    wsSections.push(row);
  }
  g.add(new THREE.Mesh(createLoftedShell(wsSections, 0.024, false), mats.glass));

  // Painted A-Pillars + Roof Side Rails smoothly sweeping from hood cowl to C-pillars!
  for (const side of [-1, 1]) {
    const pillarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.81, 0.9 - py, 0.77 - pz),
      new THREE.Vector3(side * 0.74, 1.11 - py, 0.48 - pz),
      new THREE.Vector3(side * 0.68, 1.285 - py, 0.14 - pz),
      new THREE.Vector3(side * 0.67, 1.29 - py, -0.5 - pz),
      new THREE.Vector3(side * 0.66, 1.26 - py, -0.92 - pz),
    ]);
    const pillar = new THREE.Mesh(new THREE.TubeGeometry(pillarCurve, 20, 0.044, 8, false), mats.paint);
    pillar.castShadow = true;
    g.add(pillar);
  }

  // 3. Smoothly Curved Fastback Rear Glass
  const rgSections: [number, number, number][][] = [];
  for (let r = 0; r < 5; r++) {
    const u = r / 4;
    const wz = THREE.MathUtils.lerp(-0.9, -1.62, u);
    const wy = THREE.MathUtils.lerp(1.28, 0.925, u) + Math.sin(u * Math.PI) * 0.022;
    const halfW = THREE.MathUtils.lerp(0.64, 0.72, u);

    const row: [number, number, number][] = [];
    for (let c = 0; c < 7; c++) {
      const s = (c / 6) * 2 - 1;
      const wx = s * halfW;
      const curveZ = s * s * 0.06;
      const crownY = (1 - s * s) * 0.03;
      row.push([wx, wy + crownY - py, wz + curveZ - pz]);
    }
    rgSections.push(row);
  }
  g.add(new THREE.Mesh(createLoftedShell(rgSections, 0.024, true), mats.glass));

  // Muscular Wide Camaro C-Pillars + Sealed Quarter Window Surround (ZERO gap!)
  for (const side of [-1, 1]) {
    const cpSections: [number, number, number][][] = [];
    for (let r = 0; r < 6; r++) {
      const u = r / 5;
      const wz = THREE.MathUtils.lerp(-0.76, -1.62, u);
      const wy = THREE.MathUtils.lerp(1.27, 0.915, u);
      const innerX = side * THREE.MathUtils.lerp(0.64, 0.69, u);
      const outerX = side * THREE.MathUtils.lerp(0.73, 0.89, u);
      cpSections.push([
        [innerX, wy + 0.01 - py, wz - pz],
        [(innerX + outerX) * 0.5, wy - 0.02 - py, wz + 0.05 - pz],
        [outerX, wy - 0.05 - py, wz + 0.08 - pz],
      ]);
    }
    const cPillar = new THREE.Mesh(createLoftedShell(cpSections, 0.058, side === -1), mats.paint);
    cPillar.castShadow = true;
    g.add(cPillar);

    // Dark tinted rear quarter side glass bridging door window -> C-pillar cleanly!
    const qGlass = makeRoundedBox(0.03, 0.28, 0.44, mats.glass, 0.008, 2);
    qGlass.position.set(side * 0.77, 1.07 - py, -0.82 - pz);
    qGlass.rotation.z = side * 0.44;
    qGlass.rotation.y = side * 0.14;
    g.add(qGlass);
  }

  // Sculpted dark interior cabin liner (prevents seeing daylight through cabin windows!)
  const cabinCore = makeRoundedBox(1.22, 0.34, 1.38, mats.endoDark, 0.08, 2);
  cabinCore.position.set(0, 0.98 - py, -0.22 - pz);
  g.add(cabinCore);

  return g;
}

/**
 * Muscular Curved 5th-Gen Camaro Rear Quarter Haunch + Curved Arched Trunk Deck +
 * Twin Black Rally Stripes + Dual-Pylon Pedestal Wing Spoiler!
 *
 * Car world pivot: (side * 0.47, 0.62, -1.46).
 */
export function createCamaroRearHalf(mats: TransformerMaterials, side: -1 | 1): THREE.Group {
  const g = new THREE.Group();
  const px = side * 0.47;
  const py = 0.62;
  const pz = -1.46;

  const haunchShape = new THREE.Shape();
  haunchShape.moveTo(-0.75, -0.30);
  haunchShape.lineTo(-0.34, -0.34);
  haunchShape.absarc(0.1, -0.24, 0.415, Math.PI, 0, true);
  haunchShape.lineTo(0.75, -0.38);
  haunchShape.lineTo(0.75, 0.30);
  haunchShape.quadraticCurveTo(0.32, 0.37, -0.18, 0.34);
  haunchShape.quadraticCurveTo(-0.56, 0.31, -0.75, 0.24);
  haunchShape.closePath();

  const haunchGeo = new THREE.ExtrudeGeometry(haunchShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.048,
    bevelSize: 0.036,
    bevelSegments: 4,
    curveSegments: 24,
  });
  haunchGeo.rotateY(-Math.PI / 2);
  // Align outer surface flush at world x = ±0.978!
  const haunchMesh = new THREE.Mesh(haunchGeo, mats.paint);
  haunchMesh.position.set(side === 1 ? 0.455 : -0.455 + 0.22, 0, 0);
  haunchMesh.castShadow = true;
  haunchMesh.receiveShadow = true;
  g.add(haunchMesh);

  // Recessed Camaro rear brake-cooling gill vents cleanly proud of haunch (ZERO Z-fighting!)
  for (let i = 0; i < 3; i++) {
    const gill = makeRoundedBox(0.025, 0.14, 0.028, mats.carbon, 0.006, 2);
    gill.position.set(side * 0.515, -0.02 - i * 0.012, 0.56 - i * 0.062);
    gill.rotation.x = 0.22;
    g.add(gill);
  }

  // Smoothly Arched Rear Trunk Deck Half
  const deckSections: [number, number, number][][] = [];
  for (let r = 0; r < 5; r++) {
    const u = r / 4;
    const wz = THREE.MathUtils.lerp(-1.52, -2.23, u);
    const wy = THREE.MathUtils.lerp(0.94, 0.855, Math.pow(u, 1.2));
    const row: [number, number, number][] = [];
    for (let c = 0; c < 5; c++) {
      const v = c / 4;
      const wx = side * v * 0.86;
      const camber = Math.cos(v * Math.PI * 0.45) * 0.026;
      const rearCurve = (1 - Math.cos(v * Math.PI * 0.42)) * 0.12 * u;
      row.push([wx - px, wy + camber - py, wz + rearCurve - pz]);
    }
    deckSections.push(row);
  }
  const deckMesh = new THREE.Mesh(createLoftedShell(deckSections, 0.042, side === 1), mats.paint);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  g.add(deckMesh);

  // Glossy black rear trunk rally stripe half
  const rearStripe = makeRoundedBox(0.24, 0.018, 0.68, mats.stripe, 0.005, 2);
  rearStripe.position.set(side * 0.21 - px, 0.922 - py, -1.87 - pz);
  rearStripe.rotation.x = 0.12;
  g.add(rearStripe);

  // Authentic Raised Dual-Pylon Pedestal Camaro Wing Spoiler
  const spoilerBlade = makeRoundedBox(0.84, 0.045, 0.2, mats.paint, 0.018, 3);
  spoilerBlade.position.set(side * 0.42 - px, 0.96 - py, -2.14 - pz);
  spoilerBlade.rotation.x = -0.06;
  spoilerBlade.rotation.y = side * 0.04;
  g.add(spoilerBlade);

  const wingStripe = makeRoundedBox(0.24, 0.014, 0.202, mats.stripe, 0.004, 2);
  wingStripe.position.set(side * 0.21 - px, 0.985 - py, -2.14 - pz);
  wingStripe.rotation.x = -0.06;
  g.add(wingStripe);

  const pylon = makeRoundedBox(0.065, 0.1, 0.14, mats.paint, 0.012, 2);
  pylon.position.set(side * 0.56 - px, 0.9 - py, -2.12 - pz);
  g.add(pylon);

  return g;
}

/**
 * Smooth G1-continuous Wrap-Around 5th-Gen Camaro Rear Fascia Half with
 * 100% UNOBSTRUCTED Twin-Pair Glowing Rounded-Square Red Taillights in Chrome Bezels,
 * Golden Center Emblem, Carbon Lower Diffuser & Quad Chrome Exhaust Tips!
 *
 * Car world pivot: (side * 0.46, 0.46, -2.22).
 */
export function createCamaroRearBumperHalf(mats: TransformerMaterials, side: -1 | 1): THREE.Group {
  const g = new THREE.Group();
  const px = side * 0.46;
  const py = 0.46;
  const pz = -2.22;

  function rearContourXZ(t: number, zOff = 0): [number, number] {
    const angle = t * (Math.PI * 0.44);
    const wx = side * Math.sin(angle) * 0.955;
    const wz = -2.04 - Math.cos(angle) * 0.27 + zOff;
    return [wx, wz];
  }

  // Smooth wrap-around rear bumper fascia (inward thickness +Z so outer surface sits cleanly at wz!)
  const vProfile: [number, number][] = [
    [0.84, 0.015],
    [0.76, -0.025],
    [0.58, -0.032],
    [0.44, -0.015],
    [0.24, 0.025],
  ];
  const sections: [number, number, number][][] = [];
  for (const [wy, zOff] of vProfile) {
    const row: [number, number, number][] = [];
    for (let c = 0; c < 8; c++) {
      const t = c / 7;
      const [wx, wz] = rearContourXZ(t, zOff);
      row.push([wx - px, wy - py, wz - pz]);
    }
    sections.push(row);
  }
  // side === 1: du = (0,-1,0), dv = (+1,0,+), du x dv = (-,0,+Z) -> invertNormal = true makes outer normal -Z & thickness inward +Z!
  const bumperMesh = new THREE.Mesh(createLoftedShell(sections, 0.05, side === 1), mats.paint);
  bumperMesh.castShadow = true;
  bumperMesh.receiveShadow = true;
  g.add(bumperMesh);

  // Iconic Camaro Twin-Pair Rounded-Square Red Taillights mounted CLEARLY PROUD on outer fascia!
  for (const tPos of [0.4, 0.66]) {
    const [tx, tz] = rearContourXZ(tPos, -0.052);
    const lampUnit = new THREE.Group();
    lampUnit.position.set(tx - px, 0.695 - py, tz - pz);
    lampUnit.rotation.y = -side * (tPos * 0.52);

    const bezel = makeRoundedBox(0.195, 0.118, 0.048, mats.chrome, 0.024, 2);
    lampUnit.add(bezel);

    const innerDark = makeRoundedBox(0.17, 0.094, 0.056, mats.endoDark, 0.018, 2);
    innerDark.position.z = -0.006;
    lampUnit.add(innerDark);

    const redLens = makeRoundedBox(0.148, 0.074, 0.062, mats.taillight, 0.016, 2);
    redLens.position.z = -0.012;
    lampUnit.add(redLens);

    g.add(lampUnit);
  }

  // Split rear golden bowtie emblem cleanly proud at center rear panel
  const rearBadge = makeRoundedBox(0.078, 0.038, 0.032, mats.bowtieGold, 0.006, 2);
  rearBadge.position.set(side * 0.038 - px, 0.695 - py, -2.362 - pz);
  g.add(rearBadge);

  // Recessed black license plate bay in lower center rear
  const plateBay = makeRoundedBox(0.24, 0.12, 0.025, mats.endoDark, 0.008, 2);
  plateBay.position.set(side * 0.12 - px, 0.46 - py, -2.33 - pz);
  g.add(plateBay);

  // Glossy carbon lower rear valance diffuser
  const diffuser = makeRoundedBox(0.84, 0.18, 0.22, mats.carbon, 0.025, 2);
  diffuser.position.set(side * 0.42 - px, 0.30 - py, -2.23 - pz);
  g.add(diffuser);

  // Authentic Quad Chrome Exhaust Tips (2 per side!)
  for (const ex of [0.54, 0.665]) {
    const tipOuter = makeCylinder(0.044, 0.044, 0.16, mats.chrome, 16);
    tipOuter.rotation.x = Math.PI / 2;
    tipOuter.position.set(side * ex - px, 0.295 - py, -2.32 - pz);
    g.add(tipOuter);

    const tipInner = makeCylinder(0.033, 0.033, 0.168, mats.endoDark, 14);
    tipInner.rotation.x = Math.PI / 2;
    tipInner.position.set(side * ex - px, 0.295 - py, -2.322 - pz);
    g.add(tipInner);
  }

  return g;
}
