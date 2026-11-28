import * as THREE from 'three';
import type { TransformerMaterials } from './materials';
import {
  createCurvedArmorBlade,
  createGearHub,
  createHydraulicPiston,
  makeCylinder,
  makeRoundedBox,
} from './geometryUtils';

export interface MovieHeadParts {
  group: THREE.Group;
  battleMask: THREE.Group;
  hornL: THREE.Group;
  hornR: THREE.Group;
}

/**
 * Movie-accurate curved Bumblebee head:
 * - Sculpted ovoid rounded yellow helmet dome (NOT boxy)
 * - Central crest ridge with Autobot forehead emblem
 * - Swept curved horn-ear blades
 * - Contoured metallic silver/dark faceplate with large expressive circular glowing cyan optics
 * - Iconic circular mechanical respirator mouth vent
 * - Segmented honeycombed sliding Movie Battle Mask
 */
export function createMovieBumblebeeHead(mats: TransformerMaterials): MovieHeadParts {
  const group = new THREE.Group();

  // Articulated cybernetic neck column with twin hydraulic neck tendons
  const neckCore = makeCylinder(0.11, 0.145, 0.24, mats.endoDark, 16);
  neckCore.position.y = -0.13;
  group.add(neckCore);

  for (const side of [-1, 1]) {
    const tendon = createHydraulicPiston(0.24, 0.018, mats.endoDark, mats.chrome, mats.bronze);
    tendon.position.set(side * 0.095, -0.12, 0.055);
    tendon.rotation.z = -side * 0.22;
    tendon.rotation.x = 0.15;
    group.add(tendon);
  }

  // Inner metallic skull sphere
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.195, 22, 18), mats.endoDark);
  skull.scale.set(0.96, 1.08, 1.02);
  skull.position.set(0, 0.14, -0.01);
  skull.castShadow = true;
  group.add(skull);

  // Smooth rounded yellow movie helmet dome (curved hemispherical cap)
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.218, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
    mats.paint
  );
  dome.scale.set(1.0, 0.98, 1.12);
  dome.position.set(0, 0.155, -0.01);
  dome.castShadow = true;
  group.add(dome);

  // Sculpted central forehead crest fin + Autobot forehead crest decal
  const crestBlade = new THREE.Mesh(
    createCurvedArmorBlade(0.32, 0.11, 0.055, 0.025, 0.55, 0.68),
    mats.paint
  );
  crestBlade.rotation.x = -Math.PI / 2 + 0.28;
  crestBlade.position.set(0, 0.34, 0.04);
  crestBlade.castShadow = true;
  group.add(crestBlade);

  const crestTrim = makeRoundedBox(0.068, 0.11, 0.032, mats.endoSteel, 0.01, 2);
  crestTrim.position.set(0, 0.275, 0.192);
  crestTrim.rotation.x = -0.22;
  group.add(crestTrim);

  const foreheadBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.054, 0.054), mats.badgeDecal);
  foreheadBadge.position.set(0, 0.278, 0.212);
  foreheadBadge.rotation.x = -0.22;
  group.add(foreheadBadge);

  // Curved aggressive yellow helmet brow plates overhanging the eyes
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(
      createCurvedArmorBlade(0.15, 0.075, 0.028, 0.02, 0.45, 0.65),
      mats.paint
    );
    brow.position.set(side * 0.092, 0.222, 0.175);
    brow.rotation.set(0.22, side * 0.32, Math.PI / 2 - side * 0.18);
    group.add(brow);

    // Sculpted curving yellow cheek-guards framing the silver faceplate
    const cheekArmor = new THREE.Mesh(
      createCurvedArmorBlade(0.22, 0.11, 0.045, 0.024, 0.48, 0.42),
      mats.paint
    );
    cheekArmor.position.set(side * 0.175, 0.095, 0.065);
    cheekArmor.rotation.set(0.15, side * 0.92, -side * 0.16);
    cheekArmor.castShadow = true;
    group.add(cheekArmor);

    // Mechanical ear turret drum
    const earHub = createGearHub(0.062, 0.052, mats.endoSteel, mats.endoDark, mats.bronze);
    earHub.position.set(side * 0.205, 0.17, -0.02);
    group.add(earHub);

    // Contoured metallic silver inner cheek bones
    const silverCheek = makeRoundedBox(0.085, 0.085, 0.09, mats.endoSteel, 0.025, 2);
    silverCheek.position.set(side * 0.095, 0.075, 0.145);
    silverCheek.rotation.y = side * 0.35;
    group.add(silverCheek);
  }

  // Swept-back curved Bumblebee horn-ear blades
  function makeHorn(side: -1 | 1): THREE.Group {
    const hg = new THREE.Group();
    hg.position.set(side * 0.155, 0.285, -0.04);
    const blade = new THREE.Mesh(
      createCurvedArmorBlade(0.32, 0.095, 0.032, 0.022, 0.22, 0.85),
      mats.paint
    );
    blade.position.set(side * 0.055, 0.12, -0.05);
    blade.rotation.set(-0.55, side * 0.32, -side * 0.38);
    blade.castShadow = true;
    hg.add(blade);

    const innerFin = makeRoundedBox(0.022, 0.2, 0.042, mats.endoDark, 0.008, 2);
    innerFin.position.set(side * 0.045, 0.1, -0.065);
    innerFin.rotation.set(-0.55, side * 0.32, -side * 0.38);
    hg.add(innerFin);
    return hg;
  }
  const hornL = makeHorn(-1);
  const hornR = makeHorn(1);
  group.add(hornL, hornR);

  // Silver nose bridge & recessed dark optical sockets
  const noseBridge = makeRoundedBox(0.046, 0.1, 0.07, mats.endoSteel, 0.014, 2);
  noseBridge.position.set(0, 0.145, 0.175);
  noseBridge.rotation.x = 0.18;
  group.add(noseBridge);

  // Large expressive movie Bumblebee circular/almond glowing cyan optical lenses!
  for (const side of [-1, 1]) {
    const bezel = makeCylinder(0.048, 0.052, 0.042, mats.endoDark, 18);
    bezel.rotation.x = Math.PI / 2;
    bezel.rotation.z = side * 0.16;
    bezel.position.set(side * 0.082, 0.158, 0.175);
    group.add(bezel);

    const eyeLens = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 14), mats.optic);
    eyeLens.scale.set(1.12, 0.92, 0.55);
    eyeLens.position.set(side * 0.082, 0.158, 0.194);
    group.add(eyeLens);
  }

  // Iconic circular metallic speaker/respirator mouth & sculpted chin guard
  const mouthHousing = makeCylinder(0.054, 0.058, 0.055, mats.endoDark, 18);
  mouthHousing.rotation.x = Math.PI / 2;
  mouthHousing.position.set(0, 0.038, 0.172);
  group.add(mouthHousing);

  const mouthRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 8, 18), mats.endoSteel);
  mouthRing.position.set(0, 0.038, 0.198);
  group.add(mouthRing);

  const chinPlate = makeRoundedBox(0.115, 0.068, 0.1, mats.paint, 0.02, 2);
  chinPlate.position.set(0, -0.025, 0.145);
  group.add(chinPlate);

  // --- Sliding Segmented Movie Battle Mask ---
  const battleMask = new THREE.Group();
  battleMask.position.set(0, 0.13, 0.21);
  group.add(battleMask);

  const maskBridge = makeRoundedBox(0.13, 0.23, 0.065, mats.endoDark, 0.022, 2);
  maskBridge.position.set(0, -0.02, 0.008);
  battleMask.add(maskBridge);

  for (const side of [-1, 1]) {
    // Sleek angled yellow insectoid battle cheek shields
    const maskSide = new THREE.Mesh(
      createCurvedArmorBlade(0.19, 0.11, 0.032, 0.02, 0.45, 0.5),
      mats.paint
    );
    maskSide.position.set(side * 0.105, -0.03, -0.015);
    maskSide.rotation.set(0, side * 0.52, -side * 0.12);
    battleMask.add(maskSide);

    // Fierce narrow glowing cyan combat visor slits
    const visorEye = makeRoundedBox(0.11, 0.032, 0.036, mats.optic, 0.008, 2);
    visorEye.position.set(side * 0.082, 0.038, 0.036);
    visorEye.rotation.z = -side * 0.24;
    visorEye.rotation.y = side * 0.26;
    battleMask.add(visorEye);
  }

  // Segmented metallic respirator grille on lower mask
  for (let i = 0; i < 3; i++) {
    const slat = makeRoundedBox(0.11 - i * 0.016, 0.018, 0.04, mats.chrome, 0.005, 2);
    slat.position.set(0, -0.06 - i * 0.026, 0.038);
    battleMask.add(slat);
  }

  return { group, battleMask, hornL, hornR };
}

/**
 * Wasp-waisted Movie Bumblebee Cybernetic Torso & Segmented Mechanical Spine:
 * Matches both front-center (exposed diagonal hydraulic abs, metallic waist, Energon core)
 * and rear 3/4 view (stacked mechanical dorsal spine plates & twin vertical back pistons).
 */
export function createMovieTorso(mats: TransformerMaterials): {
  torsoCore: THREE.Group;
  coreLens: THREE.Mesh;
  pelvis: THREE.Group;
} {
  const torsoCore = new THREE.Group();

  // Solid sculpted wasp-waist cybernetic core column (eliminates any see-through gaps behind ribs!)
  const spineCore = makeCylinder(0.29, 0.21, 1.12, mats.endoDark, 16);
  spineCore.scale.set(1.12, 1.0, 0.78);
  spineCore.position.set(0, 0.05, -0.02);
  torsoCore.add(spineCore);

  // Mechanical armored collar & neck base shroud so head nestles heroically into shoulders
  const neckCollar = makeCylinder(0.23, 0.32, 0.22, mats.endoSteel, 16);
  neckCollar.position.set(0, 0.68, 0.04);
  torsoCore.add(neckCollar);

  // Upper mechanical chest ribcage frame
  const upperChassis = makeRoundedBox(0.88, 0.56, 0.46, mats.endoDark, 0.05, 3);
  upperChassis.position.set(0, 0.36, -0.01);
  torsoCore.add(upperChassis);

  // Stacked interlocking dark & silver abdominal vertebrae (wasp-waisted tapered silhouette!)
  for (let i = 0; i < 4; i++) {
    const w = 0.54 - i * 0.045;
    const plate = makeRoundedBox(w, 0.095, 0.34 - i * 0.02, i % 2 === 0 ? mats.endoSteel : mats.endoDark, 0.022, 2);
    plate.position.set(0, -0.02 - i * 0.125, 0.04);
    plate.rotation.x = 0.1;
    torsoCore.add(plate);
  }

  // Iconic Movie Bumblebee Criss-Cross Diagonal Chrome Hydraulic Ab Pistons!
  for (const side of [-1, 1]) {
    const abPiston = createHydraulicPiston(0.56, 0.026, mats.endoDark, mats.chrome, mats.bronze);
    abPiston.position.set(side * 0.24, -0.14, 0.16);
    abPiston.rotation.z = side * 0.34;
    abPiston.rotation.x = -0.1;
    torsoCore.add(abPiston);

    const sideStrut = createHydraulicPiston(0.46, 0.022, mats.endoDark, mats.endoSteel, mats.bronze);
    sideStrut.position.set(side * 0.32, 0.02, 0.02);
    sideStrut.rotation.z = -side * 0.26;
    torsoCore.add(sideStrut);

    // Sculpted curved yellow collar armor pads flanking the neck (visible in front reference!)
    const collarPad = new THREE.Mesh(
      createCurvedArmorBlade(0.36, 0.18, 0.045, 0.028, 0.55, 0.72),
      mats.paint
    );
    collarPad.position.set(side * 0.36, 0.65, 0.06);
    collarPad.rotation.set(0.55, side * 0.38, Math.PI / 2 - side * 0.24);
    collarPad.castShadow = true;
    torsoCore.add(collarPad);

    // Exposed bronze/steel shoulder-yoke rotary gear drums
    const yokeGear = createGearHub(0.11, 0.14, mats.endoSteel, mats.endoDark, mats.bronze);
    yokeGear.position.set(side * 0.48, 0.52, -0.02);
    torsoCore.add(yokeGear);

    // Twin vertical chrome back pistons (matches top-right rear view!)
    const backPiston = createHydraulicPiston(0.72, 0.028, mats.endoDark, mats.chrome, mats.bronze);
    backPiston.position.set(side * 0.24, 0.06, -0.26);
    backPiston.rotation.z = side * 0.12;
    torsoCore.add(backPiston);
  }

  // Stacked Mechanical Dorsal Back Spine Fins (signature detail from top-right rear reference!)
  for (let i = 0; i < 6; i++) {
    const finW = 0.32 - Math.abs(i - 2) * 0.035;
    const fin = makeRoundedBox(finW, 0.11, 0.16, i % 2 === 0 ? mats.endoSteel : mats.endoDark, 0.02, 2);
    fin.position.set(0, 0.44 - i * 0.145, -0.26 - Math.sin((i / 5) * Math.PI) * 0.05);
    fin.rotation.x = -0.32;
    torsoCore.add(fin);
  }

  // Glowing Cyan Energon Core recessed in the sternum
  const coreHousing = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.032, 10, 24), mats.endoSteel);
  coreHousing.position.set(0, 0.32, 0.22);
  torsoCore.add(coreHousing);

  const coreLens = new THREE.Mesh(new THREE.OctahedronGeometry(0.115, 2), mats.energonCore);
  coreLens.scale.set(1, 1, 0.52);
  coreLens.position.set(0, 0.32, 0.22);
  torsoCore.add(coreLens);

  // --- Sculpted Athletic Pelvis / Hip Hub with Curved Yellow Hip-Skirt Blades ---
  const pelvis = new THREE.Group();

  const pelvisCore = makeRoundedBox(0.58, 0.26, 0.38, mats.endoDark, 0.04, 2);
  pelvis.add(pelvisCore);

  // Tapered athletic metallic silver/dark V-shaped pelvic codpiece (matches reference!)
  const codpiece = new THREE.Mesh(
    createCurvedArmorBlade(0.38, 0.26, 0.06, 0.038, 0.92, 0.36),
    mats.endoSteel
  );
  codpiece.position.set(0, -0.06, 0.18);
  codpiece.rotation.x = -0.14;
  codpiece.castShadow = true;
  pelvis.add(codpiece);

  const codTrim = makeRoundedBox(0.14, 0.18, 0.05, mats.endoDark, 0.015, 2);
  codTrim.position.set(0, -0.03, 0.22);
  pelvis.add(codTrim);

  // Rear metallic pelvic glute armor plates (visible in rear 3/4 view!)
  for (const side of [-1, 1]) {
    const rearHipPlate = new THREE.Mesh(
      createCurvedArmorBlade(0.28, 0.22, 0.05, 0.03, 0.72, 0.55),
      mats.paint
    );
    rearHipPlate.position.set(side * 0.2, -0.05, -0.2);
    rearHipPlate.rotation.set(0.22, Math.PI - side * 0.35, 0);
    pelvis.add(rearHipPlate);

    // Sleek angled yellow hip-skirt wing blades framing the waist-to-thigh transition
    const hipWing = new THREE.Mesh(
      createCurvedArmorBlade(0.34, 0.16, 0.042, 0.025, 0.85, 0.38),
      mats.paint
    );
    hipWing.position.set(side * 0.36, -0.02, 0.08);
    hipWing.rotation.set(0.12, side * 0.95, side * 0.28);
    hipWing.castShadow = true;
    pelvis.add(hipWing);

    // Heavy titanium hip ball-joint + bronze rotary hip gear
    const hipHub = createGearHub(0.125, 0.12, mats.endoSteel, mats.endoDark, mats.bronze);
    hipHub.position.set(side * 0.35, -0.12, 0);
    pelvis.add(hipHub);
  }

  return { torsoCore, coreLens, pelvis };
}

/**
 * Athletic Movie Bumblebee Mechanical Thigh (exposed dual-rod skeleton, chrome pistons,
 * bronze knee gear hub + sweeping pointed curved yellow outer-front thigh armor blade!).
 */
export function createMovieThigh(mats: TransformerMaterials, side: -1 | 1): THREE.Group {
  const th = new THREE.Group();

  // Sculpted solid dark cybernetic inner-thigh housing (removes empty gap behind yellow thigh blade)
  const mainBone = makeCylinder(0.125, 0.105, 0.84, mats.endoDark, 14);
  mainBone.scale.set(1.05, 1.0, 1.18);
  mainBone.position.set(side * 0.01, 0, 0.0);
  th.add(mainBone);

  const innerStrut = makeCylinder(0.055, 0.052, 0.78, mats.endoSteel, 12);
  innerStrut.position.set(-side * 0.09, 0, 0.05);
  th.add(innerStrut);

  // Exposed chrome hydraulic thigh shock piston
  const frontPiston = createHydraulicPiston(0.74, 0.026, mats.endoDark, mats.chrome, mats.bronze);
  frontPiston.position.set(-side * 0.03, 0.02, 0.12);
  frontPiston.rotation.z = side * 0.08;
  th.add(frontPiston);

  const rearPiston = createHydraulicPiston(0.68, 0.024, mats.endoDark, mats.chrome, mats.bronze);
  rearPiston.position.set(side * 0.06, -0.02, -0.11);
  th.add(rearPiston);

  // Iconic Movie Bumblebee Sweeping Pointed Curved Yellow Outer-Front Thigh Blade!
  const outerBlade = new THREE.Mesh(
    createCurvedArmorBlade(0.84, 0.34, 0.095, 0.034, 0.68, 0.32),
    mats.paint
  );
  outerBlade.position.set(side * 0.11, 0.06, 0.09);
  outerBlade.rotation.set(0.06, side * 0.56, -side * 0.06);
  outerBlade.castShadow = true;
  outerBlade.receiveShadow = true;
  th.add(outerBlade);

  // Secondary sculpted dark-steel inner-thigh armor trim
  const innerArmor = makeRoundedBox(0.12, 0.44, 0.22, mats.endoSteel, 0.025, 2);
  innerArmor.position.set(-side * 0.11, 0.04, 0.02);
  th.add(innerArmor);

  // Bronze & Steel Mechanical Knee Gear Hub at bottom of thigh
  const kneeGear = createGearHub(0.115, 0.26, mats.endoSteel, mats.endoDark, mats.bronze);
  kneeGear.position.set(0, -0.42, 0.02);
  th.add(kneeGear);

  return th;
}

/**
 * Movie-accurate Mechanical Lower Leg / Shin Inner Core (sweeping pointed yellow knee crest,
 * sculpted silver shin armor, hydraulic calf pistons, bronze ankle gear hub & split mecha toes!).
 * Designed to pair seamlessly with the transformed Camaro rear quarter panels & ankle wheels.
 */
export function createMovieShinCore(mats: TransformerMaterials, side: -1 | 1): THREE.Group {
  const g = new THREE.Group();

  // Internal heavy dual-beam mechanical shin frame
  const shinBone = makeCylinder(0.075, 0.065, 1.05, mats.endoDark, 14);
  g.add(shinBone);

  // Exposed dual chrome calf hydraulic pistons (rear & front)
  const frontPiston = createHydraulicPiston(0.86, 0.025, mats.endoDark, mats.chrome, mats.bronze);
  frontPiston.position.set(-side * 0.06, -0.04, 0.11);
  g.add(frontPiston);

  const rearPiston = createHydraulicPiston(0.76, 0.028, mats.endoDark, mats.chrome, mats.bronze);
  rearPiston.position.set(0, 0.04, -0.14);
  rearPiston.rotation.x = 0.12;
  g.add(rearPiston);

  // Iconic Sculpted Curved Silver Metallic Inner-Shin Armor Plate (prominent in front-center reference!)
  const silverShin = new THREE.Mesh(
    createCurvedArmorBlade(0.68, 0.34, 0.095, 0.036, 0.52, 0.65),
    mats.endoSteel
  );
  silverShin.position.set(-side * 0.06, -0.08, 0.14);
  silverShin.rotation.y = -side * 0.32;
  silverShin.castShadow = true;
  g.add(silverShin);

  // Iconic Movie Bumblebee Sharp Pointed Curved Yellow Knee Crest & Upper Shin Fin!
  const kneeCrest = new THREE.Mesh(
    createCurvedArmorBlade(0.56, 0.32, 0.11, 0.034, 0.26, 0.78),
    mats.paint
  );
  kneeCrest.position.set(side * 0.05, 0.36, 0.17);
  kneeCrest.rotation.set(-0.14, side * 0.25, 0);
  kneeCrest.castShadow = true;
  g.add(kneeCrest);

  // Sweeping Curved Yellow Outer-Lower Calf Cowling Blade
  const outerCalf = new THREE.Mesh(
    createCurvedArmorBlade(0.62, 0.3, 0.09, 0.032, 0.68, 0.45),
    mats.paint
  );
  outerCalf.position.set(side * 0.14, -0.1, 0.06);
  outerCalf.rotation.set(0.05, side * 0.85, 0);
  outerCalf.castShadow = true;
  g.add(outerCalf);

  // Exposed Bronze-Gold Ankle Rotary Gear Hub (signature movie detail above foot!)
  const ankleGear = createGearHub(0.11, 0.28, mats.endoSteel, mats.endoDark, mats.bronze);
  ankleGear.position.set(0, -0.48, 0.02);
  g.add(ankleGear);

  return g;
}

/**
 * Movie Bumblebee Articulated Split Mecha Foot (curved twin yellow toe shields,
 * exposed bronze/chrome ankle shock dampers, dark steel sole & stabilizing heel claw).
 */
export function createMovieFoot(mats: TransformerMaterials, side: -1 | 1): THREE.Group {
  const g = new THREE.Group();

  // Heavy dark mechanical sole base (bottom sits cleanly at y = -0.14 local -> y = 0 world!)
  const sole = makeRoundedBox(0.36, 0.1, 0.42, mats.endoDark, 0.025, 2);
  sole.position.set(0, -0.09, 0.02);
  g.add(sole);

  // Ankle yoke bridge & twin bronze/chrome shock links
  const ankleBridge = makeRoundedBox(0.26, 0.18, 0.24, mats.endoSteel, 0.03, 2);
  ankleBridge.position.set(0, 0.04, -0.02);
  g.add(ankleBridge);

  for (const sx of [-0.12, 0.12]) {
    const shock = createHydraulicPiston(0.24, 0.018, mats.endoDark, mats.chrome, mats.bronze);
    shock.position.set(sx, 0.06, 0.14);
    shock.rotation.x = 0.55;
    g.add(shock);
  }

  // Sculpted Split Twin Curved Yellow Front Toe Armor Claws (matches all 3 reference views!)
  for (const tx of [-0.145, 0.145]) {
    const toeCore = makeRoundedBox(0.16, 0.11, 0.38, mats.endoDark, 0.022, 2);
    toeCore.position.set(tx, -0.085, 0.28);
    toeCore.rotation.y = tx > 0 ? -0.14 : 0.14;
    g.add(toeCore);

    const toeShield = new THREE.Mesh(
      createCurvedArmorBlade(0.34, 0.17, 0.065, 0.028, 0.48, 0.85),
      mats.paint
    );
    toeShield.position.set(tx, -0.02, 0.26);
    toeShield.rotation.set(-Math.PI / 2 + 0.34, tx > 0 ? -0.14 : 0.14, 0);
    toeShield.castShadow = true;
    g.add(toeShield);
  }

  // Rear heavy stabilizing mechanical heel spur
  const heel = makeRoundedBox(0.24, 0.12, 0.32, mats.endoSteel, 0.025, 2);
  heel.position.set(side * 0.02, -0.08, -0.24);
  g.add(heel);

  return g;
}

export interface MovieArmParts {
  shoulder: THREE.Group;
  upperArm: THREE.Group;
  forearm: THREE.Group;
  hand: THREE.Group;
  cannonBarrel?: THREE.Group;
  muzzleFlash?: THREE.Mesh;
}

/**
 * Movie Bumblebee Articulated Arm with:
 * - Spherical dark-steel shoulder ball & bronze gear hub
 * - Mechanical bicep with chrome hydraulic piston + curved yellow bicep plate
 * - Sweeping pointed curved yellow aerodynamic Forearm Wing-Shield (iconic in all 3 reference views!)
 * - Articulated 5-finger metallic cybernetic hand
 * - Convertible multi-ringed Stinger Plasma Blaster Cannon on Right Arm
 */
export function createMovieArm(
  mats: TransformerMaterials,
  side: -1 | 1,
  isBlasterArm: boolean
): MovieArmParts {
  const shoulder = new THREE.Group();

  // Heavy spherical mechanical shoulder joint + bronze gear collar
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.175, 20, 16), mats.endoDark);
  ball.castShadow = true;
  shoulder.add(ball);

  const shoulderGear = createGearHub(0.14, 0.18, mats.endoSteel, mats.endoDark, mats.bronze);
  shoulderGear.position.set(side * 0.05, 0.02, 0);
  shoulder.add(shoulderGear);

  // Curved arched yellow upper-shoulder cap blade (sits cleanly over the shoulder ball)
  const shoulderCap = new THREE.Mesh(
    createCurvedArmorBlade(0.42, 0.34, 0.11, 0.032, 0.62, 0.72),
    mats.paint
  );
  shoulderCap.position.set(side * 0.16, 0.14, 0.01);
  shoulderCap.rotation.set(0.08, side * 1.15, -side * 0.58);
  shoulderCap.castShadow = true;
  shoulder.add(shoulderCap);

  const upperArm = new THREE.Group();
  shoulder.add(upperArm);

  // Cybernetic bicep core + chrome hydraulic cylinder + curved yellow outer bicep armor
  const bicepBone = makeCylinder(0.078, 0.072, 0.58, mats.endoDark, 14);
  bicepBone.position.set(0, -0.34, 0);
  upperArm.add(bicepBone);

  const bicepPiston = createHydraulicPiston(0.5, 0.022, mats.endoDark, mats.chrome, mats.bronze);
  bicepPiston.position.set(-side * 0.08, -0.34, 0.07);
  upperArm.add(bicepPiston);

  const bicepPlate = new THREE.Mesh(
    createCurvedArmorBlade(0.42, 0.24, 0.075, 0.028, 0.72, 0.52),
    mats.paint
  );
  bicepPlate.position.set(side * 0.09, -0.33, 0.02);
  bicepPlate.rotation.y = side * 1.15;
  bicepPlate.castShadow = true;
  upperArm.add(bicepPlate);

  // Exposed mechanical rotary elbow gear hub
  const elbowHub = createGearHub(0.098, 0.2, mats.endoSteel, mats.endoDark, mats.bronze);
  elbowHub.position.set(0, -0.66, 0);
  upperArm.add(elbowHub);

  // --- Forearm & Sweeping Pointed Wing-Blade Shield ---
  const forearm = new THREE.Group();
  forearm.position.set(0, -0.66, 0);
  upperArm.add(forearm);

  const forearmBone = makeCylinder(0.072, 0.064, 0.58, mats.endoDark, 14);
  forearmBone.position.set(0, -0.32, 0.01);
  forearm.add(forearmBone);

  const forearmPiston = createHydraulicPiston(0.48, 0.02, mats.endoDark, mats.chrome, mats.bronze);
  forearmPiston.position.set(-side * 0.06, -0.31, 0.085);
  forearm.add(forearmPiston);

  // ICONIC MOVIE BUMBLEBEE SWEEPING POINTED YELLOW FOREARM SHIELD! (Clearly visible in all 3 reference views!)
  const forearmShield = new THREE.Mesh(
    createCurvedArmorBlade(0.92, 0.34, 0.105, 0.034, 0.24, 0.28),
    mats.paint
  );
  forearmShield.position.set(side * 0.14, -0.26, 0.04);
  forearmShield.rotation.set(0.08, side * 1.32, -side * 0.14);
  forearmShield.castShadow = true;
  forearmShield.receiveShadow = true;
  forearm.add(forearmShield);

  // Circular bronze/steel mechanical hub detail mounted on the outer forearm shield (matches reference!)
  const shieldDial = createGearHub(0.072, 0.055, mats.endoSteel, mats.endoDark, mats.bronze);
  shieldDial.position.set(side * 0.22, -0.25, 0.05);
  forearm.add(shieldDial);

  // --- Articulated 5-Finger Cybernetic Hand ---
  const hand = new THREE.Group();
  hand.position.set(0, -0.64, 0.02);
  forearm.add(hand);

  const wrist = makeCylinder(0.065, 0.062, 0.08, mats.endoSteel, 14);
  hand.add(wrist);

  const palm = makeRoundedBox(0.14, 0.16, 0.19, mats.endoSteel, 0.028, 2);
  palm.position.set(0, -0.1, 0);
  hand.add(palm);

  const knuckleArmor = makeRoundedBox(0.04, 0.075, 0.18, mats.paint, 0.012, 2);
  knuckleArmor.position.set(side * 0.075, -0.13, 0);
  hand.add(knuckleArmor);

  // 4 articulated segmented mechanical fingers
  for (let f = 0; f < 4; f++) {
    const fz = -0.072 + f * 0.048;
    const upperFinger = makeRoundedBox(0.032, 0.095, 0.034, mats.endoDark, 0.008, 2);
    upperFinger.position.set(side * 0.032, -0.21, fz);
    upperFinger.rotation.z = -side * 0.22;
    hand.add(upperFinger);

    const lowerFinger = makeRoundedBox(0.028, 0.08, 0.03, mats.endoSteel, 0.007, 2);
    lowerFinger.position.set(-side * 0.004, -0.275, fz);
    lowerFinger.rotation.z = -side * 0.72;
    hand.add(lowerFinger);
  }

  const thumb = makeRoundedBox(0.038, 0.12, 0.042, mats.endoSteel, 0.01, 2);
  thumb.position.set(-side * 0.072, -0.145, 0.088);
  thumb.rotation.set(0.45, 0, side * 0.42);
  hand.add(thumb);

  // --- Convertible Multi-Segment Movie Stinger Plasma Cannon (matches top-right rear view!) ---
  let cannonBarrel: THREE.Group | undefined;
  let muzzleFlash: THREE.Mesh | undefined;

  if (isBlasterArm) {
    cannonBarrel = new THREE.Group();
    cannonBarrel.position.set(0, -0.5, 0.02);
    forearm.add(cannonBarrel);

    const mainShroud = makeCylinder(0.155, 0.13, 0.56, mats.endoDark, 16);
    mainShroud.position.y = -0.24;
    cannonBarrel.add(mainShroud);

    const ribbedCollar = makeCylinder(0.17, 0.165, 0.14, mats.endoSteel, 16);
    ribbedCollar.position.y = -0.08;
    cannonBarrel.add(ribbedCollar);

    // Side curved armor stabilizer fins flanking the barrel
    for (const sx of [-1, 1]) {
      const fin = makeRoundedBox(0.045, 0.42, 0.12, mats.paint, 0.014, 2);
      fin.position.set(sx * 0.155, -0.22, 0);
      cannonBarrel.add(fin);
    }

    // Glowing plasma induction rings + bright internal plasma chamber
    for (const py of [-0.18, -0.31, -0.44]) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.016, 10, 20), mats.blasterGlow);
      coil.rotation.x = Math.PI / 2;
      coil.position.y = py;
      cannonBarrel.add(coil);
    }

    const coreBeam = makeCylinder(0.068, 0.068, 0.48, mats.blasterGlow, 14);
    coreBeam.position.y = -0.26;
    cannonBarrel.add(coreBeam);

    muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 16, 14),
      new THREE.MeshBasicMaterial({
        color: 0x9cf4ff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    muzzleFlash.position.y = -0.58;
    muzzleFlash.scale.setScalar(0.001);
    cannonBarrel.add(muzzleFlash);

    cannonBarrel.scale.setScalar(0.001);
  }

  return { shoulder, upperArm, forearm, hand, cannonBarrel, muzzleFlash };
}
