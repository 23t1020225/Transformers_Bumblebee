import * as THREE from 'three';

export interface OptimusTruckMetrics {
  cabRoofY: number;
  cabBodyHalfW: number;
  cabCenterX: number;
  bumperFrontZ: number;
  bumperBottomY: number;
  grilleFrontZ: number;
  frontGlassMinY: number;
  frontGlassMaxY: number;
  frontGlassFrontZ: number;
  frontGlassHalfW: number;
  sideGlassMinY: number;
  sideGlassMaxY: number;
  sideGlassFrontZ: number;
  sideGlassBackZ: number;
  frontWheelZ: number;
  frontWheelY: number;
  frontWheelR: number;
  midWheelZ: number;
  midWheelY: number;
  midWheelR: number;
  rearWheelZ: number;
  rearWheelY: number;
  rearWheelR: number;
  rearTrackHalfX: number;
  chassisRearZ: number;
  chassisRearTopY: number;
  chassisRearHalfW: number;
  chassisRearMinY: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function createFreightlinerBadgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, c.width, c.height);

  // Outer polished chrome oval border
  const outerGrad = ctx.createLinearGradient(0, 12, 0, 148);
  outerGrad.addColorStop(0, '#ffffff');
  outerGrad.addColorStop(0.45, '#b8c3d0');
  outerGrad.addColorStop(0.55, '#647080');
  outerGrad.addColorStop(1, '#e6edf5');

  ctx.beginPath();
  ctx.ellipse(256, 80, 240, 64, 0, 0, Math.PI * 2);
  ctx.fillStyle = outerGrad;
  ctx.fill();

  // Recessed jet-black anodized nameplate core
  ctx.beginPath();
  ctx.ellipse(256, 80, 224, 52, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#10141a';
  ctx.fill();

  // Inner fine silver pinstripe oval
  ctx.beginPath();
  ctx.ellipse(256, 80, 214, 44, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#c8d2de';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Bold metallic FREIGHTLINER wordmark
  ctx.fillStyle = '#edf3fa';
  ctx.font = '900 44px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FREIGHTLINER', 256, 82);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createDotReflectiveTapeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 32;
  const ctx = c.getContext('2d')!;

  const segW = 64;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#e31b23' : '#f4f7fb';
    ctx.fillRect(i * segW, 0, segW, 32);
    // Subtle retro-reflective prismatic hatch lines
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,140,140,0.35)' : 'rgba(180,196,214,0.45)';
    ctx.lineWidth = 2;
    for (let x = i * segW; x < (i + 1) * segW; x += 10) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 12, 32);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = '#181c22';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 253, 29);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createBrushedAluminumRoughnessTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#484848';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = 54 + ((y * 37) % 34);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Precision millimeter-fitted 1987 Freightliner FLA8664T 3D hardware kit
 * mounted directly onto the calibrated real `optimus_transform.glb` truck at 0%.
 *
 * Every sub-assembly folds/retracts cleanly into its local parent surface during
 * `t ∈ [0.005, 0.055]` so the authentic 259-mesh GLB `"Change form"` transformation
 * runs untouched with zero floating geometry or pop-in artifacts.
 */
export class OptimusTruckDetails {
  public readonly root = new THREE.Group();

  private readonly frontBullbarGroup = new THREE.Group();
  private readonly roofHardwareGroup = new THREE.Group();
  private readonly leftDoorGroup = new THREE.Group();
  private readonly rightDoorGroup = new THREE.Group();
  private readonly quarterFendersGroup = new THREE.Group();
  private readonly rearTailGroup = new THREE.Group();

  private readonly amberRoofMat: THREE.MeshPhysicalMaterial;
  private readonly ledPodLensMat: THREE.MeshStandardMaterial;
  private readonly redTailMat: THREE.MeshPhysicalMaterial;
  private readonly whiteReverseMat: THREE.MeshPhysicalMaterial;

  private readonly mirrorPivotY: number;
  private readonly mirrorPivotZ: number;
  private readonly bullbarRestZ: number;
  private readonly roofRestY: number;
  private readonly rearRestZ: number;

  private readonly allMaterials: THREE.Material[] = [];

  constructor(m: OptimusTruckMetrics) {
    this.root.name = 'OptimusFreightlinerPrecisionKit';

    const brushedRoughTex = createBrushedAluminumRoughnessTexture();
    const badgeTex = createFreightlinerBadgeTexture();
    const dotTapeTex = createDotReflectiveTapeTexture();

    const brushedAlumMat = new THREE.MeshPhysicalMaterial({
      color: 0xd6dde6,
      metalness: 0.9,
      roughness: 0.25,
      roughnessMap: brushedRoughTex,
      clearcoat: 0.3,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.75,
    });

    const mirrorChromeMat = new THREE.MeshPhysicalMaterial({
      color: 0xeef3f9,
      metalness: 0.98,
      roughness: 0.08,
      clearcoat: 0.6,
      clearcoatRoughness: 0.06,
      envMapIntensity: 2.25,
    });

    const mirrorGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xcfdce8,
      metalness: 1.0,
      roughness: 0.03,
      envMapIntensity: 2.5,
    });

    const darkHousingMat = new THREE.MeshStandardMaterial({
      color: 0x161920,
      metalness: 0.55,
      roughness: 0.45,
      envMapIntensity: 1.1,
    });

    const rubberFlapMat = new THREE.MeshStandardMaterial({
      color: 0x14161a,
      metalness: 0.04,
      roughness: 0.9,
      envMapIntensity: 0.45,
    });

    const badgeMat = new THREE.MeshStandardMaterial({
      map: badgeTex,
      transparent: true,
      alphaTest: 0.15,
      metalness: 0.65,
      roughness: 0.25,
      envMapIntensity: 1.6,
    });

    const dotTapeMat = new THREE.MeshStandardMaterial({
      map: dotTapeTex,
      metalness: 0.25,
      roughness: 0.22,
      emissive: new THREE.Color(0x281010),
      emissiveIntensity: 0.25,
      envMapIntensity: 1.4,
    });

    this.amberRoofMat = new THREE.MeshPhysicalMaterial({
      color: 0xff9a1a,
      emissive: new THREE.Color(0xff7d00),
      emissiveIntensity: 2.1,
      metalness: 0.08,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });

    this.ledPodLensMat = new THREE.MeshStandardMaterial({
      color: 0xf4fbff,
      emissive: new THREE.Color(0xddf2ff),
      emissiveIntensity: 2.4,
      metalness: 0.1,
      roughness: 0.08,
    });

    this.redTailMat = new THREE.MeshPhysicalMaterial({
      color: 0xdc1414,
      emissive: new THREE.Color(0xff140c),
      emissiveIntensity: 2.5,
      metalness: 0.1,
      roughness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });

    this.whiteReverseMat = new THREE.MeshPhysicalMaterial({
      color: 0xf6f8fc,
      emissive: new THREE.Color(0xfff1d6),
      emissiveIntensity: 1.45,
      metalness: 0.1,
      roughness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
    });

    this.allMaterials.push(
      brushedAlumMat,
      mirrorChromeMat,
      mirrorGlassMat,
      darkHousingMat,
      rubberFlapMat,
      badgeMat,
      dotTapeMat,
      this.amberRoofMat,
      this.ledPodLensMat,
      this.redTailMat,
      this.whiteReverseMat
    );

    const addShadowMesh = (parent: THREE.Object3D, mesh: THREE.Mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    const cx = m.cabCenterX;
    const hw = m.cabBodyHalfW;

    // =========================================================================
    // 1. BRUSHED-ALUMINUM FRONT BULLBAR + 2 LED PODS + FREIGHTLINER OVAL CREST
    // =========================================================================
    const barZ = m.bumperFrontZ + 0.042;
    this.bullbarRestZ = 0;
    this.frontBullbarGroup.position.set(0, 0, 0);

    const apronY0 = Math.max(0.16, m.bumperBottomY - 0.005);
    const apronH = Math.min(0.28, (m.frontGlassMinY - apronY0) * 0.25);
    const apronCenterY = apronY0 + apronH * 0.5;
    const barHalfW = hw * 1.02;
    const innerPostX = hw * 0.37;
    const outerPostX = barHalfW - 0.022;
    const tubeR = 0.024;
    const headLightLowY = apronY0 + apronH + 0.055;
    const headLightHighY = headLightLowY + 0.21;
    const grilleTopBarY = m.frontGlassMinY - 0.22;
    const midBarY = THREE.MathUtils.lerp(apronY0 + apronH, grilleTopBarY, 0.48);

    // Lower brushed-aluminum apron plate hugging front bumper cleanly
    const apronPlate = new THREE.Mesh(
      new THREE.BoxGeometry(barHalfW * 2 - 0.04, apronH, 0.036),
      brushedAlumMat
    );
    apronPlate.position.set(cx, apronCenterY, barZ - 0.014);
    addShadowMesh(this.frontBullbarGroup, apronPlate);

    // Left & right swept-back side bumper wings
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.034, apronH, 0.13), brushedAlumMat);
      wing.position.set(cx + side * (barHalfW - 0.015), apronCenterY, barZ - 0.068);
      addShadowMesh(this.frontBullbarGroup, wing);
    }

    // Recessed tow-hook rectangular slot + twin chrome bolt bosses
    const towSlot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.048, 0.014), darkHousingMat);
    towSlot.position.set(cx, apronCenterY + 0.015, barZ + 0.004);
    this.frontBullbarGroup.add(towSlot);

    const boltGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.026, 12);
    boltGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const bolt = new THREE.Mesh(boltGeo, mirrorChromeMat);
      bolt.position.set(cx + side * 0.17, apronCenterY + 0.015, barZ + 0.012);
      addShadowMesh(this.frontBullbarGroup, bolt);
    }

    // Bottom horizontal tubular brushed-aluminum skid bar
    const horizTube = (len: number, r = tubeR) => {
      const g = new THREE.CylinderGeometry(r, r, len, 14);
      g.rotateZ(Math.PI / 2);
      return g;
    };

    const bottomRail = new THREE.Mesh(horizTube(barHalfW * 2.02, tubeR * 1.1), brushedAlumMat);
    bottomRail.position.set(cx, apronY0 + 0.012, barZ + 0.016);
    addShadowMesh(this.frontBullbarGroup, bottomRail);

    // 2 Tall central vertical uprights framing the horizontal slatted Freightliner grille
    const innerPostH = grilleTopBarY - apronY0 + 0.01;
    const innerPostGeo = new THREE.BoxGeometry(0.042, innerPostH, 0.062);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(innerPostGeo, brushedAlumMat);
      post.position.set(cx + side * innerPostX, apronY0 + innerPostH * 0.5, barZ + 0.01);
      addShadowMesh(this.frontBullbarGroup, post);

      // Clean rear mounting gusset tying upright into bumper/grille plane
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.038, 0.095), brushedAlumMat);
      strut.position.set(cx + side * innerPostX, grilleTopBarY - 0.02, barZ - 0.045);
      addShadowMesh(this.frontBullbarGroup, strut);
    }

    // Top horizontal crossbar connecting the two central grille uprights
    const topCrossbar = new THREE.Mesh(horizTube(innerPostX * 2 + 0.04, tubeR), brushedAlumMat);
    topCrossbar.position.set(cx, grilleTopBarY, barZ + 0.014);
    addShadowMesh(this.frontBullbarGroup, topCrossbar);

    // Mid horizontal crossbar across center grille (holds the 2 square LED aux pods!)
    const midCrossbar = new THREE.Mesh(horizTube(innerPostX * 2, tubeR * 0.92), brushedAlumMat);
    midCrossbar.position.set(cx, midBarY, barZ + 0.014);
    addShadowMesh(this.frontBullbarGroup, midCrossbar);

    // 2 Small square LED auxiliary light pods on the center crossbar (signature Freightliner Front detail!)
    for (const side of [-1, 1]) {
      const podX = cx + side * (innerPostX * 0.42);
      const podHousing = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.052, 0.048), darkHousingMat);
      podHousing.position.set(podX, midBarY + 0.038, barZ + 0.018);
      addShadowMesh(this.frontBullbarGroup, podHousing);

      const podLens = new THREE.Mesh(new THREE.PlaneGeometry(0.072, 0.036), this.ledPodLensMat);
      podLens.position.set(podX, midBarY + 0.038, barZ + 0.044);
      this.frontBullbarGroup.add(podLens);
    }

    // 2 Outer headlamp-guard uprights + upper/lower wraparound rails cleanly framing the real GLB xenon lights!
    const outerPostH = headLightHighY - apronY0 + 0.01;
    const outerPostGeo = new THREE.BoxGeometry(0.038, outerPostH, 0.056);
    const wingRailLen = outerPostX - innerPostX;
    for (const side of [-1, 1]) {
      const outerPost = new THREE.Mesh(outerPostGeo, brushedAlumMat);
      outerPost.position.set(cx + side * outerPostX, apronY0 + outerPostH * 0.5, barZ + 0.008);
      addShadowMesh(this.frontBullbarGroup, outerPost);

      const wingMidX = cx + side * ((innerPostX + outerPostX) * 0.5);
      const upperWingBar = new THREE.Mesh(horizTube(wingRailLen, tubeR * 0.9), brushedAlumMat);
      upperWingBar.position.set(wingMidX, headLightHighY, barZ + 0.012);
      addShadowMesh(this.frontBullbarGroup, upperWingBar);

      const lowerWingBar = new THREE.Mesh(horizTube(wingRailLen, tubeR * 0.9), brushedAlumMat);
      lowerWingBar.position.set(wingMidX, headLightLowY, barZ + 0.012);
      addShadowMesh(this.frontBullbarGroup, lowerWingBar);

      // Rear wraparound return bracket at headlight guard top
      const retBar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.11), brushedAlumMat);
      retBar.position.set(cx + side * outerPostX, headLightHighY, barZ - 0.048);
      addShadowMesh(this.frontBullbarGroup, retBar);
    }

    // Crisp FREIGHTLINER chrome oval emblem + upper chrome cab intake vent right above the slatted grille
    const crestZ = Math.max(m.grilleFrontZ, m.frontGlassFrontZ) + 0.022;
    const badgeY = THREE.MathUtils.lerp(grilleTopBarY, m.frontGlassMinY, 0.36);
    const badgePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.088), badgeMat);
    badgePlane.position.set(cx, badgeY, crestZ);
    this.frontBullbarGroup.add(badgePlane);

    // Classic horizontal-slat chrome fresh-air intake vent nestled between the twin windshield wipers
    const ventY = THREE.MathUtils.lerp(grilleTopBarY, m.frontGlassMinY, 0.78);
    const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.072, 0.022), mirrorChromeMat);
    ventFrame.position.set(cx, ventY, crestZ - 0.006);
    addShadowMesh(this.frontBullbarGroup, ventFrame);

    const ventCore = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.052, 0.024), darkHousingMat);
    ventCore.position.set(cx, ventY, crestZ - 0.004);
    this.frontBullbarGroup.add(ventCore);

    for (const slatDy of [-0.013, 0.0, 0.013]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.007, 0.026), mirrorChromeMat);
      slat.position.set(cx, ventY + slatDy, crestZ - 0.002);
      this.frontBullbarGroup.add(slat);
    }

    this.root.add(this.frontBullbarGroup);

    // =========================================================================
    // 2. 5 GLOWING AMBER DOT ROOF CLEARANCE LIGHTS + TWIN CHROME AIR HORNS
    // =========================================================================
    this.roofRestY = m.cabRoofY;
    this.roofHardwareGroup.position.set(0, this.roofRestY, 0);

    // Authentic DOT 1-3-1 clearance light spacing along front cab roof brow
    const lampFractions = [-0.74, -0.22, 0, 0.22, 0.74];
    const lampZ = m.frontGlassFrontZ - 0.065;
    const lampBaseGeo = new THREE.CylinderGeometry(0.022, 0.028, 0.016, 12);
    const lampDomeGeo = new THREE.SphereGeometry(0.022, 12, 10);
    lampDomeGeo.scale(1.0, 0.85, 1.45);

    for (const frac of lampFractions) {
      const lx = cx + frac * hw;
      const base = new THREE.Mesh(lampBaseGeo, mirrorChromeMat);
      base.position.set(lx, 0.008, lampZ);
      addShadowMesh(this.roofHardwareGroup, base);

      const dome = new THREE.Mesh(lampDomeGeo, this.amberRoofMat);
      dome.position.set(lx, 0.022, lampZ + 0.006);
      this.roofHardwareGroup.add(dome);
    }

    // Twin flared polished-chrome trumpet roof air horns (LatheGeometry bell)
    const hornPts = [
      new THREE.Vector2(0.009, 0.0),
      new THREE.Vector2(0.011, 0.14),
      new THREE.Vector2(0.015, 0.23),
      new THREE.Vector2(0.026, 0.29),
      new THREE.Vector2(0.044, 0.33),
      new THREE.Vector2(0.039, 0.33),
      new THREE.Vector2(0.019, 0.27),
      new THREE.Vector2(0.008, 0.16),
    ];
    const hornBellGeo = new THREE.LatheGeometry(hornPts, 18);
    hornBellGeo.rotateX(Math.PI / 2);

    const hornThroatGeo = new THREE.CircleGeometry(0.036, 14);
    const hornPedGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.048, 10);

    for (const side of [-1, 1]) {
      const hx = cx + side * (hw * 0.5);
      const hz = m.frontGlassFrontZ - 0.47;

      const bell = new THREE.Mesh(hornBellGeo, mirrorChromeMat);
      bell.position.set(hx, 0.046, hz);
      addShadowMesh(this.roofHardwareGroup, bell);

      const throat = new THREE.Mesh(hornThroatGeo, darkHousingMat);
      throat.position.set(hx, 0.046, hz + 0.322);
      this.roofHardwareGroup.add(throat);

      const pedFront = new THREE.Mesh(hornPedGeo, mirrorChromeMat);
      pedFront.position.set(hx, 0.022, hz + 0.22);
      addShadowMesh(this.roofHardwareGroup, pedFront);

      const pedRear = new THREE.Mesh(hornPedGeo, mirrorChromeMat);
      pedRear.position.set(hx, 0.02, hz + 0.04);
      addShadowMesh(this.roofHardwareGroup, pedRear);
    }

    this.root.add(this.roofHardwareGroup);

    // =========================================================================
    // 3. CHROME WEST-COAST SIDE MIRRORS + ROUND SPOTTERS + DUAL GRAB HANDLES
    // =========================================================================
    const mirrorH = Math.max(0.28, (m.sideGlassMaxY - m.sideGlassMinY) * 0.9);
    this.mirrorPivotY = (m.sideGlassMinY + m.sideGlassMaxY) * 0.5;
    this.mirrorPivotZ = m.sideGlassFrontZ + 0.02;

    const buildDoorKit = (side: 1 | -1, targetGroup: THREE.Group) => {
      // Pivot right at the outer cab door edge so mirror assembly folds flat cleanly during transform!
      targetGroup.position.set(cx + side * hw, this.mirrorPivotY, this.mirrorPivotZ);

      const outX = side * 0.158;
      const armLen = Math.abs(outX) + 0.04;
      const armGeo = horizTube(armLen, 0.0095);

      // Upper & lower chrome C-brackets
      const topArm = new THREE.Mesh(armGeo, mirrorChromeMat);
      topArm.position.set(side * (armLen * 0.5 - 0.015), mirrorH * 0.5 + 0.025, 0);
      addShadowMesh(targetGroup, topArm);

      const botArm = new THREE.Mesh(armGeo, mirrorChromeMat);
      botArm.position.set(side * (armLen * 0.5 - 0.015), -mirrorH * 0.5 - 0.025, 0);
      addShadowMesh(targetGroup, botArm);

      // Diagonal lower stabilizer strut
      const diagLen = Math.hypot(armLen * 0.9, 0.11);
      const diag = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0075, 0.0075, diagLen, 8),
        mirrorChromeMat
      );
      diag.position.set(side * (armLen * 0.44), -mirrorH * 0.5 - 0.075, 0);
      diag.rotation.z = side * 0.98;
      addShadowMesh(targetGroup, diag);

      // Vertical West-Coast mirror spindle rod
      const spindle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0085, 0.0085, mirrorH + 0.08, 10),
        mirrorChromeMat
      );
      spindle.position.set(outX, 0, 0);
      addShadowMesh(targetGroup, spindle);

      // Sculpted chrome West-Coast rectangular mirror housing
      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(0.106, mirrorH, 0.036),
        mirrorChromeMat
      );
      housing.position.set(outX - side * 0.008, 0, 0.005);
      addShadowMesh(targetGroup, housing);

      // Crisp reflective rear-facing glass pane
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.09, mirrorH - 0.024),
        mirrorGlassMat
      );
      glass.position.set(outX - side * 0.008, 0, -0.015);
      glass.rotation.y = Math.PI;
      targetGroup.add(glass);

      // Lower round convex spotter mirror housing + glass
      const spotY = -mirrorH * 0.5 - 0.075;
      const spotBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.046, 0.042, 0.02, 16),
        mirrorChromeMat
      );
      spotBack.rotation.x = Math.PI / 2;
      spotBack.position.set(outX - side * 0.01, spotY, 0.002);
      addShadowMesh(targetGroup, spotBack);

      const spotGlass = new THREE.Mesh(new THREE.CircleGeometry(0.04, 16), mirrorGlassMat);
      spotGlass.position.set(outX - side * 0.01, spotY, -0.01);
      spotGlass.rotation.y = Math.PI;
      targetGroup.add(spotGlass);

      // Twin vertical polished-chrome cab-entry grab handles mounted flush behind the door
      const doorBackRelZ = m.sideGlassBackZ - this.mirrorPivotZ;
      const handleLen = mirrorH * 1.45;
      const handleMidY = -mirrorH * 0.55;
      const handleBarGeo = new THREE.CylinderGeometry(0.009, 0.009, handleLen, 10);
      const standGeo = horizTube(0.036, 0.008);

      for (const dz of [-0.04, -0.18]) {
        const hz = doorBackRelZ + dz;
        const bar = new THREE.Mesh(handleBarGeo, mirrorChromeMat);
        bar.position.set(side * 0.028, handleMidY, hz);
        addShadowMesh(targetGroup, bar);

        for (const endY of [handleMidY + handleLen * 0.46, handleMidY - handleLen * 0.46]) {
          const stand = new THREE.Mesh(standGeo, mirrorChromeMat);
          stand.position.set(side * 0.012, endY, hz);
          addShadowMesh(targetGroup, stand);
        }
      }
    };

    buildDoorKit(1, this.leftDoorGroup);
    buildDoorKit(-1, this.rightDoorGroup);
    this.root.add(this.leftDoorGroup);
    this.root.add(this.rightDoorGroup);

    // =========================================================================
    // 4. CURVED BRUSHED-CHROME QUARTER FENDERS AHEAD OF FORWARD DRIVE AXLE
    // =========================================================================
    const fenderR = m.midWheelR + 0.058;
    const fenderW = 0.24;
    // Quarter arc hugging front-lower/upper quadrant ahead of forward drive tire (flush between fuel tank & blue fender!)
    const fenderGeo = new THREE.CylinderGeometry(
      fenderR,
      fenderR,
      fenderW,
      20,
      1,
      true,
      Math.PI * 0.01,
      Math.PI * 0.28
    );
    fenderGeo.rotateZ(Math.PI / 2);

    const fenderMat = new THREE.MeshPhysicalMaterial({
      color: 0xeaf1f8,
      metalness: 0.96,
      roughness: 0.1,
      clearcoat: 0.55,
      clearcoatRoughness: 0.06,
      side: THREE.DoubleSide,
      envMapIntensity: 2.25,
    });
    this.allMaterials.push(fenderMat);

    for (const side of [-1, 1]) {
      const fx = cx + side * (m.rearTrackHalfX - fenderW * 0.48);
      const fender = new THREE.Mesh(fenderGeo, fenderMat);
      fender.position.set(fx, m.midWheelY, m.midWheelZ);
      addShadowMesh(this.quarterFendersGroup, fender);

      // Slim lower mounting post linking quarter fender cleanly into blue frame
      const post = new THREE.Mesh(horizTube(0.18, 0.012), mirrorChromeMat);
      post.position.set(
        cx + side * (m.rearTrackHalfX - 0.16),
        m.midWheelY + 0.04,
        m.midWheelZ + fenderR * 0.97
      );
      addShadowMesh(this.quarterFendersGroup, post);
    }

    this.root.add(this.quarterFendersGroup);

    // =========================================================================
    // 5. REAR CHROME MUDFLAP HANGERS + DOT SAFETY TAPE + MUDFLAPS + 4 TAILLIGHTS
    // =========================================================================
    this.rearRestZ = m.chassisRearZ;
    this.rearTailGroup.position.set(0, 0, this.rearRestZ);

    const hangerY = Math.min(m.chassisRearTopY - 0.12, m.rearWheelY + m.rearWheelR * 0.65);
    const flapW = 0.26;
    const flapBottomY = 0.11;
    const flapH = Math.max(0.28, hangerY - flapBottomY);
    const flapCenterY = flapBottomY + flapH * 0.5;
    // Flush outer edge with rear tandem tires (`rearTrackHalfX`), zero lateral overhang!
    const flapCenterX = m.rearTrackHalfX - flapW * 0.52;
    const flapLocalZ = Math.min(0.09, Math.max(0.0, (m.rearWheelZ - m.rearWheelR - 0.07) - m.chassisRearZ));

    for (const side of [-1, 1]) {
      const fx = cx + side * flapCenterX;

      // Chrome horizontal mudflap hanger bar tucked cleanly under rear fender corner
      const hanger = new THREE.Mesh(new THREE.BoxGeometry(flapW + 0.02, 0.038, 0.032), mirrorChromeMat);
      hanger.position.set(fx, hangerY, flapLocalZ - 0.012);
      addShadowMesh(this.rearTailGroup, hanger);

      // Crisp Red/White DOT reflective conspicuity safety tape on rear face of hanger
      const tape = new THREE.Mesh(new THREE.PlaneGeometry(flapW + 0.008, 0.028), dotTapeMat);
      tape.position.set(fx, hangerY, flapLocalZ - 0.03);
      tape.rotation.y = Math.PI;
      this.rearTailGroup.add(tape);

      // Heavy matte black ribbed rubber mudflap hanging cleanly behind tandem dual tires
      const flap = new THREE.Mesh(new THREE.BoxGeometry(flapW, flapH, 0.016), rubberFlapMat);
      flap.position.set(fx, flapCenterY, flapLocalZ - 0.008);
      addShadowMesh(this.rearTailGroup, flap);
    }

    // 4 Round Chrome-Bezeled Rear Taillights across rear blue crossmember (2 Red Brake + 2 White Reverse)
    const lampY = THREE.MathUtils.lerp(m.chassisRearMinY, m.chassisRearTopY, 0.48);
    const bezelGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.028, 18);
    bezelGeo.rotateX(Math.PI / 2);
    const lensGeo = new THREE.CircleGeometry(0.036, 18);

    const tailSpecs: Array<{ x: number; mat: THREE.Material }> = [
      { x: cx - 0.25, mat: this.redTailMat },
      { x: cx - 0.12, mat: this.whiteReverseMat },
      { x: cx + 0.12, mat: this.whiteReverseMat },
      { x: cx + 0.25, mat: this.redTailMat },
    ];

    for (const spec of tailSpecs) {
      const bezel = new THREE.Mesh(bezelGeo, mirrorChromeMat);
      bezel.position.set(spec.x, lampY, -0.01);
      addShadowMesh(this.rearTailGroup, bezel);

      const lens = new THREE.Mesh(lensGeo, spec.mat);
      lens.position.set(spec.x, lampY, -0.026);
      lens.rotation.y = Math.PI;
      this.rearTailGroup.add(lens);
    }

    this.root.add(this.rearTailGroup);
  }

  public update(t: number, elapsed: number) {
    // Smooth mechanical retraction/folding into parent truck surfaces over t ∈ [0.005, 0.055]
    const p = easeInOutCubic(clamp01((t - 0.005) / 0.05));
    const keep = 1 - p;

    this.root.visible = keep > 0.015;
    if (!this.root.visible) return;

    // 1. Front Bullbar retracts smoothly into bumper plane
    this.frontBullbarGroup.position.z = this.bullbarRestZ - p * 0.14;
    this.frontBullbarGroup.scale.set(1 - p * 0.08, 1 - p * 0.22, Math.max(0.01, keep));

    // 2. Roof clearance lights & twin chrome air horns lower cleanly into roof panel
    this.roofHardwareGroup.position.y = this.roofRestY - p * 0.08;
    this.roofHardwareGroup.scale.set(1 - p * 0.15, Math.max(0.01, keep), 1 - p * 0.15);

    // 3. West-Coast side mirrors & grab handles fold flat inward against cab doors
    const mirrorFold = p * 1.38; // ~79 degrees inward fold
    this.leftDoorGroup.rotation.y = mirrorFold;
    this.rightDoorGroup.rotation.y = -mirrorFold;
    const mirrorScale = Math.max(0.01, keep);
    this.leftDoorGroup.scale.setScalar(mirrorScale);
    this.rightDoorGroup.scale.setScalar(mirrorScale);

    // 4. Quarter fenders & rear mudflaps/taillights tuck cleanly into rear blue frame
    this.quarterFendersGroup.scale.setScalar(Math.max(0.01, keep));
    this.rearTailGroup.position.z = this.rearRestZ + p * 0.12;
    this.rearTailGroup.scale.set(1 - p * 0.1, Math.max(0.01, keep), Math.max(0.01, keep));

    // Subtle realistic idle light shimmer
    const pulse = 0.94 + Math.sin(elapsed * 2.1) * 0.06;
    this.amberRoofMat.emissiveIntensity = 2.05 * keep * pulse;
    this.ledPodLensMat.emissiveIntensity = 2.35 * keep * pulse;
    this.redTailMat.emissiveIntensity = 2.45 * keep * pulse;
    this.whiteReverseMat.emissiveIntensity = 1.4 * keep;
  }

  public setScanMode(enabled: boolean) {
    for (const mat of this.allMaterials) {
      if ('wireframe' in mat) {
        (mat as THREE.MeshStandardMaterial).wireframe = enabled;
        mat.needsUpdate = true;
      }
    }
  }

  public dispose() {
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
    for (const mat of this.allMaterials) {
      const sm = mat as THREE.MeshStandardMaterial;
      sm.map?.dispose();
      sm.roughnessMap?.dispose();
      mat.dispose();
    }
    this.root.parent?.remove(this.root);
  }
}
