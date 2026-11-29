import * as THREE from 'three';
import type { LoadedGlbAsset, ModelSlot, RiggedBoneMeta } from './glbLoader';
import { setCarPanelSliceMode } from './carPanelSlicer';
import type { TransformerMaterials } from './materials';
import { createCurvedArmorBlade, createHydraulicPiston, makeCylinder, makeRoundedBox } from './geometryUtils';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function remap(t: number, t0: number, t1: number): number {
  return clamp01((t - t0) / Math.max(0.0001, t1 - t0));
}

function easeOutBack(x: number): number {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * High-detail Movie Bumblebee Stinger Plasma Cannon attached DIRECTLY onto his
 * real rigged `lowerArm_R_021` bone (+Y local points straight out through the wrist!).
 * Built in Bumblebee's native bone units (~42 units long, ~11 units radius) so it scales
 * seamlessly with the robot and replaces his retracted right hand when `Pháo tay` activates!
 */
interface StingerCannonRig {
  root: THREE.Group;
  barrelSlide: THREE.Group;
  cowlingL: THREE.Group;
  cowlingR: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  chargeLight: THREE.PointLight;
}

function createStingerArmCannon(mats: TransformerMaterials): StingerCannonRig {
  const root = new THREE.Group();
  // Aligned right over the wrist end of lowerArm_R_021 (Hand_R is at y = +34.5)
  root.position.set(0.5, 24.5, -1.2);

  // Heavy mechanical receiver collar wrapping around the forearm cuff
  const cuff = makeCylinder(10.2, 11.4, 15.0, mats.endoDark, 18);
  cuff.position.y = 4.0;
  root.add(cuff);

  const mechRing = makeCylinder(11.6, 11.6, 4.2, mats.endoSteel, 18);
  mechRing.position.y = 10.5;
  root.add(mechRing);

  // Twin side bronze/chrome hydraulic recoil actuators flanking receiver
  for (const side of [-1, 1]) {
    const piston = createHydraulicPiston(20, 1.35, mats.endoDark, mats.chrome, mats.bronze);
    piston.position.set(side * 10.8, 13.0, 0);
    root.add(piston);
  }

  // Sliding Plasma Cannon Barrel (physically kicks backward along -Y when firing!)
  const barrelSlide = new THREE.Group();
  barrelSlide.position.y = 12.0;
  root.add(barrelSlide);

  // Dark gunmetal inner receiver barrel + cooling ribs
  const innerBarrel = makeCylinder(7.6, 8.8, 28.0, mats.endoDark, 20);
  innerBarrel.position.y = 13.0;
  barrelSlide.add(innerBarrel);

  for (const ry of [4.0, 9.0, 14.0, 19.0]) {
    const rib = makeCylinder(9.2, 9.2, 1.6, mats.endoSteel, 20);
    rib.position.y = ry;
    barrelSlide.add(rib);
  }

  // Glowing cyan Energon plasma chamber + 3 induction rings around the core
  const plasmaCore = makeCylinder(4.8, 5.2, 27.0, mats.blasterGlow, 16);
  plasmaCore.position.y = 14.5;
  barrelSlide.add(plasmaCore);

  for (const cy of [12.0, 18.5, 24.5]) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(8.6, 1.15, 10, 24), mats.blasterGlow);
    coil.rotation.x = Math.PI / 2;
    coil.position.y = cy;
    barrelSlide.add(coil);
  }

  // Heavy machined emitter crown + 4 angular emitter prongs at muzzle tip
  const muzzleCrown = makeCylinder(8.2, 7.6, 5.5, mats.endoSteel, 16);
  muzzleCrown.position.y = 26.5;
  barrelSlide.add(muzzleCrown);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const prong = makeRoundedBox(2.4, 8.5, 3.2, mats.endoDark, 0.5, 2);
    prong.position.set(Math.cos(a) * 7.8, 29.0, Math.sin(a) * 7.8);
    prong.rotation.y = -a;
    barrelSlide.add(prong);
  }

  // Iconic Movie Bumblebee Split Curved Yellow Camaro Cannon Armor Cowlings (flare open when deployed!)
  const cowlingGeo = createCurvedArmorBlade(26.0, 11.5, 4.2, 1.8, 0.52, 0.78);
  const cowlingL = new THREE.Group();
  cowlingL.position.set(8.2, 9.0, 0);
  const cowMeshL = new THREE.Mesh(cowlingGeo, mats.paint);
  cowMeshL.position.set(1.8, 9.0, 0);
  cowMeshL.rotation.y = Math.PI / 2;
  cowMeshL.castShadow = true;
  cowlingL.add(cowMeshL);
  root.add(cowlingL);

  const cowlingR = new THREE.Group();
  cowlingR.position.set(-8.2, 9.0, 0);
  const cowMeshR = new THREE.Mesh(cowlingGeo, mats.paint);
  cowMeshR.position.set(-1.8, 9.0, 0);
  cowMeshR.rotation.y = -Math.PI / 2;
  cowMeshR.castShadow = true;
  cowlingR.add(cowMeshR);
  root.add(cowlingR);

  // Upper sleek yellow sight/crest rail along top of cannon
  const topRail = makeRoundedBox(4.8, 22.0, 3.6, mats.paint, 0.9, 2);
  topRail.position.set(0, 16.5, 8.8);
  barrelSlide.add(topRail);

  // Exact muzzle emitter point (+Y local tip of cannon barrel!)
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 33.5, 0);
  barrelSlide.add(muzzlePoint);

  // Intense starburst muzzle flash right at muzzle mouth
  const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(9.5, 16, 14),
    new THREE.MeshBasicMaterial({
      color: 0xaaf8ff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  muzzleFlash.position.set(0, 33.5, 0);
  muzzleFlash.scale.setScalar(0.001);
  barrelSlide.add(muzzleFlash);

  // Local cyan plasma light illuminating Bumblebee's forearm & yellow chest armor!
  const chargeLight = new THREE.PointLight(0x4ae8ff, 0, 5.5, 1.8);
  chargeLight.position.set(0, 34.0, 0);
  barrelSlide.add(chargeLight);

  root.visible = false;
  return { root, barrelSlide, cowlingL, cowlingR, muzzlePoint, muzzleFlash, chargeLight };
}

export interface DualGlbUpdateOptions {
  t: number;
  dt: number;
  elapsed: number;
  kineticExplode: boolean;
  blasterMode: boolean;
  onFootImpact?: (pos: THREE.Vector3) => void;
  onSparkBurst?: (pos: THREE.Vector3, count?: number, spread?: number) => void;
}

export class DualGlbTransformerEngine {
  public readonly root = new THREE.Group();
  private carAsset: LoadedGlbAsset | null = null;
  private robotAsset: LoadedGlbAsset | null = null;
  private singleAnimatedMode = false;

  private readonly mats: TransformerMaterials;
  private stingerCannon: StingerCannonRig | null = null;

  // --- Plasma Projectile + Expanding Shockwave Rings (fired along exact cannon barrel axis!) ---
  private readonly plasmaBolt: THREE.Mesh;
  private readonly shockRingA: THREE.Mesh;
  private readonly shockRingB: THREE.Mesh;
  private readonly shockMatA: THREE.MeshBasicMaterial;
  private readonly shockMatB: THREE.MeshBasicMaterial;
  private blasterBlend = 0;
  private fireTimer = 0;
  private boltLife = 0;
  private readonly boltVelocity = new THREE.Vector3();
  private readonly boltAimDir = new THREE.Vector3(0, 0, 1);

  // Reusable scratch objects
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpWorldPos = new THREE.Vector3();
  private readonly tmpWorldPos2 = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private prevT = 0;

  constructor(mats: TransformerMaterials) {
    this.mats = mats;

    // Bright elongated plasma energy bolt
    this.plasmaBolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.045, 1.85, 12),
      new THREE.MeshBasicMaterial({
        color: 0xaaf8ff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.plasmaBolt.visible = false;
    this.root.add(this.plasmaBolt);

    // Dual expanding cyan plasma shockwave rings emitted from cannon mouth on fire!
    this.shockMatA = new THREE.MeshBasicMaterial({
      color: 0x6ef2ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockMatB = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockRingA = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 10, 32), this.shockMatA);
    this.shockRingB = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 10, 28), this.shockMatB);
    this.shockRingA.visible = false;
    this.shockRingB.visible = false;
    this.root.add(this.shockRingA, this.shockRingB);
  }

  public setAsset(slot: ModelSlot, asset: LoadedGlbAsset | null, scanMode: boolean) {
    if (slot === 'car') {
      if (this.carAsset) {
        this.root.remove(this.carAsset.wrapper);
        this.carAsset.dispose();
      }
      this.carAsset = asset;
    } else {
      if (this.robotAsset) {
        this.root.remove(this.robotAsset.wrapper);
        this.robotAsset.dispose();
      }
      this.stingerCannon = null;
      this.robotAsset = asset;

      // Mount the sculpted Movie Stinger Plasma Cannon directly onto Bumblebee's real right forearm bone!
      if (asset) {
        const lowerArmR = this.findBone(asset, /^lowerArm[ _]R/i);
        if (lowerArmR) {
          this.stingerCannon = createStingerArmCannon(this.mats);
          lowerArmR.bone.add(this.stingerCannon.root);
        }
      }
    }

    if (asset) {
      this.root.add(asset.wrapper);
      if (scanMode) asset.setScanMode(true);
    }

    this.setSingleAnimatedMode(false);
  }

  public getAsset(slot: ModelSlot): LoadedGlbAsset | null {
    return slot === 'car' ? this.carAsset : this.robotAsset;
  }

  public hasAnyAsset(): boolean {
    return Boolean(this.carAsset || this.robotAsset);
  }

  public hasRiggedRobotBones(): boolean {
    return Boolean(this.robotAsset && this.robotAsset.bones.size >= 10);
  }

  public setSingleAnimatedMode(enabled: boolean) {
    const wasEnabled = this.singleAnimatedMode;
    this.singleAnimatedMode = enabled;

    if (this.carAsset) {
      if (enabled) {
        // Reset procedural/sliced transforms ONCE on entering embedded-animation mode,
        // then show original animated meshes & hide static sliced panels!
        this.resetAssetParts(this.carAsset);
        setCarPanelSliceMode(
          this.carAsset.slicedPanelsGroup,
          this.carAsset.slicedSourceMeshes,
          false
        );
        if (this.carAsset.mixer) {
          this.carAsset.mixer.setTime(0);
        }
      } else {
        if (wasEnabled && this.carAsset.mixer) {
          this.carAsset.mixer.setTime(0);
        }
        this.resetAssetParts(this.carAsset);
        // Restore sliced panels & hide original monolithic car body for panel-splitting transformation!
        setCarPanelSliceMode(
          this.carAsset.slicedPanelsGroup,
          this.carAsset.slicedSourceMeshes,
          true
        );
      }
    }

    if (this.robotAsset) {
      if (enabled) {
        this.resetAssetParts(this.robotAsset);
        if (this.robotAsset.mixer) {
          this.robotAsset.mixer.setTime(0);
        }
      } else if (wasEnabled) {
        if (this.robotAsset.mixer) {
          this.robotAsset.mixer.setTime(0);
        }
        this.resetAssetParts(this.robotAsset);
      }
    }
  }

  public isSingleAnimatedMode(): boolean {
    return this.singleAnimatedMode;
  }

  public setScanMode(enabled: boolean) {
    this.carAsset?.setScanMode(enabled);
    this.robotAsset?.setScanMode(enabled);
  }

  public setAccentColor(hex: number) {
    this.shockMatA.color.setHex(hex);
    if (this.stingerCannon) {
      this.stingerCannon.chargeLight.color.setHex(hex);
    }
    if (this.robotAsset) {
      for (const em of this.robotAsset.eyeMaterials) {
        em.emissive.setHex(hex);
      }
    }
  }

  /**
   * Fires a high-velocity plasma bolt & dual expanding shockwave rings straight along
   * the exact world-space barrel axis of Bumblebee's right Stinger Plasma Cannon!
   */
  public fireBlaster(): THREE.Vector3 {
    this.fireTimer = 0.58;
    this.boltLife = 0.58;

    if (this.stingerCannon && this.robotAsset) {
      this.robotAsset.wrapper.updateMatrixWorld(true);
      this.stingerCannon.barrelSlide.getWorldPosition(this.tmpWorldPos2);
      this.stingerCannon.muzzlePoint.getWorldPosition(this.tmpWorldPos);
      this.boltAimDir.subVectors(this.tmpWorldPos, this.tmpWorldPos2);
      if (this.boltAimDir.lengthSq() < 1e-6) this.boltAimDir.set(0, 0, 1);
      else this.boltAimDir.normalize();
    } else {
      this.tmpWorldPos.set(-0.6, 2.7, 1.4);
      this.boltAimDir.set(0, 0, 1);
    }

    this.plasmaBolt.position.copy(this.tmpWorldPos);
    this.plasmaBolt.quaternion.setFromUnitVectors(this.tmpUp, this.boltAimDir);
    this.plasmaBolt.visible = true;
    this.boltVelocity.copy(this.boltAimDir).multiplyScalar(38.0);

    // Align expanding shockwave rings perpendicular to the barrel aim vector
    this.shockRingA.position.copy(this.tmpWorldPos);
    this.shockRingA.lookAt(this.tmpWorldPos.clone().add(this.boltAimDir));
    this.shockRingA.scale.setScalar(0.5);
    this.shockRingA.visible = true;

    this.shockRingB.position.copy(this.tmpWorldPos);
    this.shockRingB.lookAt(this.tmpWorldPos.clone().add(this.boltAimDir));
    this.shockRingB.scale.setScalar(0.4);
    this.shockRingB.visible = true;

    return this.tmpWorldPos.clone();
  }

  private findBone(asset: LoadedGlbAsset | null, pattern: RegExp): RiggedBoneMeta | null {
    if (!asset) return null;
    for (const [name, meta] of asset.bones) {
      if (pattern.test(name)) return meta;
    }
    return null;
  }

  private rotateBone(meta: RiggedBoneMeta | null, rx: number, ry: number, rz: number) {
    if (!meta) return;
    this.tmpEuler.set(rx, ry, rz, 'XYZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    meta.bone.quaternion.copy(meta.baseQuat).multiply(this.tmpQuat);
  }

  private resetAssetParts(asset: LoadedGlbAsset) {
    asset.wrapper.position.set(0, 0, 0);
    asset.wrapper.rotation.x = 0;
    asset.wrapper.rotation.z = 0;
    asset.wrapper.scale.set(1, 1, 1);
    for (const p of asset.parts) {
      p.mesh.position.copy(p.basePos);
      p.mesh.quaternion.copy(p.baseQuat);
      p.mesh.scale.copy(p.baseScale);
      p.mesh.visible = true;
    }
    for (const n of asset.carNodes) {
      n.node.position.copy(n.basePos);
      n.node.quaternion.copy(n.baseQuat);
      n.node.scale.copy(n.baseScale);
      n.node.visible = true;
    }
    for (const sp of asset.slicedPanels) {
      sp.pivot.position.copy(sp.basePos);
      sp.pivot.rotation.set(0, 0, 0);
      sp.pivot.scale.set(1, 1, 1);
      sp.pivot.visible = true;
    }
    for (const b of asset.bones.values()) {
      b.bone.position.copy(b.basePos);
      b.bone.quaternion.copy(b.baseQuat);
      b.bone.scale.copy(b.baseScale);
    }
  }

  /**
   * TRUE ANATOMICAL PANEL-SPLITTING CAMARO TRANSFORMATION:
   * Every single part of the real 400k-triangle Chevrolet Camaro SS physically splits along real
   * seams and folds into its matching Bumblebee body region:
   * - Real Doors (Door_11 / Door.001_14) -> Swing sky-high into Bumblebee's V-Wings!
   * - Split Hood L/R (with racing stripes!) -> Split right down x=0, lift & tilt into V-Chest!
   * - Split Front Bumper/Grille/Headlights L/R -> Split down x=0 & fold under chest (Video 1 @ 00:02!)
   * - Front Fenders L/R -> Peel wide outward & up into Shoulder Pauldrons as Arms burst out!
   * - Real Front Wheels FL/FR -> Flip up & over onto Bumblebee's hunched back/shoulders!
   * - Roof & Windshield -> Hinge backward & fold flat onto his dorsal spine!
   * - Split Rear Quarter Haunches & Trunk L/R -> Split down x=0 & rotate 75° down into Left/Right Legs!
   * - Real Rear Wheels RL/RR -> Fold down with the rear legs into his calves/ankles!
   */
  private updateCarMovieTransform(asset: LoadedGlbAsset, t: number, elapsed: number) {
    setCarPanelSliceMode(asset.slicedPanelsGroup, asset.slicedSourceMeshes, true);
    if (t >= 0.58) {
      asset.wrapper.visible = false;
      return;
    }
    asset.wrapper.visible = true;

    const idlePurr = t < 0.012 ? Math.sin(elapsed * 26) * 0.0018 : 0;
    // Keep car wrapper grounded & stable while EVERY individual panel articulates on its own true hinge!
    asset.wrapper.position.set(0, idlePurr, 0);
    asset.wrapper.rotation.x = 0;
    asset.wrapper.rotation.z = 0;
    asset.wrapper.scale.set(1, 1, 1);

    // Helper: smooth mechanical panel tuck-in once panel arrives cleanly onto Bumblebee's matching armor
    const lockScale = (startFade: number, endFade: number) =>
      Math.max(0.001, 1 - easeInOutCubic(remap(t, startFade, endFade)));

    // --- 1. Articulate the 10 REAL SLICED CAMARO BODY PANELS ---
    for (const sp of asset.slicedPanels) {
      const p = sp.pivot;
      const s = sp.side; // +1 = Left (+X), -1 = Right (-X), 0 = Center
      p.visible = true;

      switch (sp.role) {
        case 'hoodL':
        case 'hoodR': {
          // Stage A (0.02->0.22): Hood cracks UP & SPLITS visibly right down the center seam (x = 0)!
          // Stage B (0.18->0.48): Tilts sharply forward-inward into Bumblebee's angled V-chest pods!
          const crack = easeOutBack(remap(t, 0.02, 0.22));
          const foldChest = easeInOutCubic(remap(t, 0.16, 0.48));
          const fade = lockScale(0.42, 0.56);
          if (fade <= 0.01) {
            p.visible = false;
            break;
          }
          p.position.set(
            sp.basePos.x + s * (crack * 0.24 + foldChest * 0.08),
            sp.basePos.y + crack * 0.24 + foldChest * 0.34,
            sp.basePos.z - foldChest * 0.72
          );
          p.rotation.set(
            -crack * 0.28 + foldChest * 1.05,
            -s * foldChest * 0.38,
            s * (crack * 0.12 + foldChest * 0.28)
          );
          p.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.65, foldChest) * fade);
          break;
        }

        case 'frontBumperL':
        case 'frontBumperR': {
          // Splits right down the Chevy bowtie center (x = 0), folds INWARD & UNDER Bumblebee's hunched chest
          // (exact visual match to Video 1 @ 00:02 & Video 2 @ 00:04!)
          const split = easeOutBack(remap(t, 0.04, 0.24));
          const foldUnder = easeInOutCubic(remap(t, 0.18, 0.48));
          const fade = lockScale(0.42, 0.56);
          if (fade <= 0.01) {
            p.visible = false;
            break;
          }
          p.position.set(
            sp.basePos.x + s * (split * 0.26 - foldUnder * 0.08),
            sp.basePos.y - split * 0.06 + foldUnder * 0.52,
            sp.basePos.z + split * 0.12 - foldUnder * 1.18
          );
          p.rotation.set(
            foldUnder * 0.55,
            -s * (split * 0.16 + foldUnder * 0.36),
            s * (split * 0.14 + foldUnder * 0.32)
          );
          p.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.68, foldUnder) * fade);
          break;
        }

        case 'fenderFL':
        case 'fenderFR': {
          // Front wheel-arch fenders PEEL WIDE OUTWARD & UPWARD into Shoulder Pauldrons
          // clearing the exact opening where Bumblebee's arms burst out and slam onto the floor!
          const peel = easeOutBack(remap(t, 0.05, 0.28));
          const toShoulder = easeInOutCubic(remap(t, 0.18, 0.46));
          const fade = lockScale(0.38, 0.52);
          if (fade <= 0.01) {
            p.visible = false;
            break;
          }
          p.position.set(
            sp.basePos.x + s * (peel * 0.42 - toShoulder * 0.16),
            sp.basePos.y + peel * 0.32 + toShoulder * 0.72,
            sp.basePos.z - toShoulder * 0.85
          );
          p.rotation.set(
            -peel * 0.25 + toShoulder * 0.45,
            s * peel * 0.32,
            -s * (peel * 0.55 + toShoulder * 0.38)
          );
          p.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.64, toShoulder) * fade);
          break;
        }

        case 'roofPack': {
          // Cabin roof + windshield + fastback glass HINGE UP & FLIP BACK onto Bumblebee's hunched spine!
          const lift = easeInOutCubic(remap(t, 0.08, 0.38));
          const fade = lockScale(0.36, 0.50);
          if (fade <= 0.01) {
            p.visible = false;
            break;
          }
          p.position.set(
            sp.basePos.x,
            sp.basePos.y + Math.sin(lift * Math.PI * 0.75) * 0.45 + lift * 0.15,
            sp.basePos.z - lift * 0.22
          );
          p.rotation.set(-lift * 1.15, 0, 0);
          p.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.58, lift) * fade);
          break;
        }

        case 'rearLegL':
        case 'rearLegR': {
          // Rear trunk + quarter haunches + rear bumper SPLIT RIGHT DOWN x = 0 AND FOLD DOWNWARD
          // ON HIP PIVOTS into Bumblebee's crouching Left & Right Legs!
          const splitRear = easeOutBack(remap(t, 0.06, 0.24));
          const foldLegs = easeInOutCubic(remap(t, 0.14, 0.44));
          const fade = lockScale(0.36, 0.50);
          if (fade <= 0.01) {
            p.visible = false;
            break;
          }
          p.position.set(
            sp.basePos.x + s * (splitRear * 0.32 - foldLegs * 0.12),
            sp.basePos.y + Math.sin(foldLegs * Math.PI) * 0.36 - foldLegs * 0.08,
            sp.basePos.z + foldLegs * 0.58
          );
          // Positive X rotation swings the -Z rear body downward into vertical leg/shin alignment!
          p.rotation.set(
            foldLegs * 1.28,
            s * (splitRear * 0.18 + foldLegs * 0.22),
            -s * splitRear * 0.14
          );
          p.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.62, foldLegs) * fade);
          break;
        }

        case 'chassisCore': {
          // Central underbody lifts backward & up cleanly into crouched pelvis (never pokes under split front bumper)
          const liftCore = easeInOutCubic(remap(t, 0.06, 0.38));
          const fade = lockScale(0.30, 0.42);
          if (fade <= 0.01) {
            p.visible = false;
            break;
          }
          p.position.set(sp.basePos.x, sp.basePos.y + liftCore * 0.55, sp.basePos.z - liftCore * 0.35);
          p.rotation.set(liftCore * 0.52, 0, 0);
          p.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.45, liftCore) * fade);
          break;
        }
      }
    }

    // --- 2. Articulate the ALREADY-SEPARATE Real Hinged Camaro Doors & 4 Real Wheels ---
    for (const item of asset.carNodes) {
      item.node.position.copy(item.basePos);
      item.node.quaternion.copy(item.baseQuat);
      item.node.scale.copy(item.baseScale);
      item.node.visible = true;

      if (item.role === 'doorL' || item.role === 'doorR') {
        // Real Camaro doors with glass & side mirrors swing wide & SKYWARD into Bumblebee's towering wings!
        const doorSwing = easeOutBack(remap(t, 0.01, 0.25));
        const wingSweep = easeInOutCubic(remap(t, 0.20, 0.48));
        const fade = lockScale(0.44, 0.58);
        if (fade <= 0.01) {
          item.node.visible = false;
          continue;
        }
        const s = item.side;
        this.tmpEuler.set(
          -doorSwing * 0.52 - wingSweep * 0.18,
          s * (doorSwing * 1.12 + wingSweep * 0.16),
          -s * (doorSwing * 0.92 + wingSweep * 0.2)
        );
        this.tmpQuat.setFromEuler(this.tmpEuler);
        item.node.quaternion.copy(item.baseQuat).multiply(this.tmpQuat);
        item.node.position.set(
          item.basePos.x + s * (doorSwing * 0.22 - wingSweep * 0.12),
          item.basePos.y + doorSwing * 0.56 + wingSweep * 0.55,
          item.basePos.z - wingSweep * 0.42
        );
        item.node.scale.copy(item.baseScale).multiplyScalar(fade);
      } else if (item.role === 'wheelFL' || item.role === 'wheelFR') {
        // Real Front Wheels flip UPWARD & OVER onto Bumblebee's hunched shoulders/back (Video 1 @ 00:02-00:03!)
        const wp = easeInOutCubic(remap(t, 0.1, 0.44));
        const fade = lockScale(0.40, 0.54);
        if (fade <= 0.01) {
          item.node.visible = false;
          continue;
        }
        item.node.position.set(
          item.basePos.x + item.side * (Math.sin(wp * Math.PI) * 0.42 - wp * 0.28),
          item.basePos.y + wp * 1.38,
          item.basePos.z - wp * 1.15
        );
        this.tmpEuler.set(wp * 2.2, item.side * wp * 0.45, -item.side * wp * 1.18);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        item.node.quaternion.copy(item.baseQuat).multiply(this.tmpQuat);
        item.node.scale.copy(item.baseScale).multiplyScalar(fade);
      } else if (item.role === 'wheelRL' || item.role === 'wheelRR') {
        // Real Rear Wheels fold forward-inward alongside the split rear legs straight into Bumblebee's calves!
        const wp = easeInOutCubic(remap(t, 0.12, 0.44));
        const fade = lockScale(0.36, 0.50);
        if (fade <= 0.01) {
          item.node.visible = false;
          continue;
        }
        item.node.position.set(
          item.basePos.x - item.side * wp * 0.22,
          item.basePos.y + Math.sin(wp * Math.PI) * 0.25 + wp * 0.08,
          item.basePos.z + wp * 1.05
        );
        this.tmpEuler.set(-wp * 1.8, item.side * wp * 0.35, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        item.node.quaternion.copy(item.baseQuat).multiply(this.tmpQuat);
        item.node.scale.copy(item.baseScale).multiplyScalar(fade);
      } else {
        // Any remaining minor node (already covered by sliced panels) stays hidden once slicing is active
        if (asset.slicedPanels.length > 0) item.node.visible = false;
      }
    }
  }

  /**
   * VIDEO-MATCHED 70-BONE BUMBLEBEE TRANSFORMATION + FULL COMBAT ATTACK STANCE + STINGER CANNON:
   * - Beat 2 (t: 0.22 -> 0.50): 4-POINT GORILLA PUSH-UP CROUCH ON FLOOR!
   *   Torso horizontal low over the ground, BOTH ARMS planted wide & straight down onto asphalt with sparks,
   *   door wings towering skyward, head tilted UP staring right at camera with glowing blue eyes igniting early!
   * - Beat 3 (t: 0.50 -> 0.80): STAGGERED ASYMMETRICAL PUSH-UP & STAND-UP!
   *   Arms push powerfully off the ground, Left leg swings forward & plants first (0.46->0.72), Right leg drives
   *   up second (0.54->0.80), hoisting the pelvis & torso powerfully upright into full 4.28m towering stature!
   * - Beat 4 (t: 0.76 -> 1.00): CHEST HEADLIGHTS, SHOULDER GUARDS & DOOR WINGS SNAP-LOCK INTO HEROIC REVEAL!
   */
  private animateMovieBumblebee(
    asset: LoadedGlbAsset,
    t: number,
    dt: number,
    elapsed: number,
    blasterMode: boolean
  ) {
    for (const b of asset.bones.values()) {
      b.bone.position.copy(b.basePos);
      b.bone.quaternion.copy(b.baseQuat);
      b.bone.scale.copy(b.baseScale);
    }

    // --- Video-Matched Beat Envelopes ---
    // gorillaCrouch: 1 during Beat 2 (t <= 0.48), smoothly pushes upright to 0 across Beat 3 (0.48 -> 0.82)
    const riseProgress = easeInOutCubic(remap(t, 0.48, 0.82));
    const gorilla = 1 - riseProgress;

    // Staggered asymmetrical leg stand-up (Left leg steps & plants first, Right leg follows!)
    const standLegL = easeInOutCubic(remap(t, 0.44, 0.72));
    const standLegR = easeInOutCubic(remap(t, 0.54, 0.82));
    const coilLegL = 1 - standLegL;
    const coilLegR = 1 - standLegR;

    // Arms: burst outward (0.20 -> 0.34), stay PLANTED pushing off the floor (0.34 -> 0.58),
    // then swing cleanly into heroic stance as torso rises (0.58 -> 0.88)
    const armPlantEnvelope = Math.sin(remap(t, 0.18, 0.78) * Math.PI);
    const armPush = easeInOutCubic(clamp01(gorilla * 1.15));

    // Door wings start SKY-HIGH matching the Camaro's open scissor doors, then lock smoothly into V-wings (0.70 -> 0.95)
    const wingSettle = easeOutBack(remap(t, 0.68, 0.95));
    const wingSkyHigh = Math.max(-0.1, 1 - wingSettle);

    // Chest headlights & shoulder guards snap-lock tightly in Beat 4 (0.72 -> 0.96)
    const chestLock = easeOutBack(remap(t, 0.70, 0.96));
    const chestUnfold = Math.max(-0.1, 1 - chestLock);

    const botReady = remap(t, 0.88, 1.0);

    // Smooth combat attack-stance & Stinger Cannon deployment blend
    const targetBlaster = blasterMode && t > 0.88 ? 1 : 0;
    this.blasterBlend = THREE.MathUtils.lerp(this.blasterBlend, targetBlaster, Math.min(1, dt * 7.5));
    const atk = easeInOutCubic(this.blasterBlend);

    if (this.fireTimer > 0) this.fireTimer = Math.max(0, this.fireTimer - dt);
    const recoil = this.fireTimer > 0 ? Math.sin((this.fireTimer / 0.58) * Math.PI) : 0;

    const breathe = Math.sin(elapsed * 1.85) * botReady;
    const headScan = Math.sin(elapsed * 0.72) * 0.14 * botReady * (1 - atk);

    // --- Pelvis: Low Gorilla Crouch (~0.92m high) -> Asymmetrical Push-Up Rise -> Full Standing / Attack Crouch ---
    const pelvis = this.findBone(asset, /^Pelvis/i);
    // Subtle asymmetrical hip shift during staggered left-then-right step-up (0.46 -> 0.80)
    const stepShift = Math.sin(remap(t, 0.44, 0.82) * Math.PI);
    if (pelvis) {
      // Pelvis local Z = World Y! Drop -54 bone units during 4-point gorilla crouch so fists plant cleanly with zero shin clipping!
      pelvis.bone.position.z = pelvis.basePos.z - (gorilla * 54.0 + atk * 13.5);
      // Slight forward weight shift over planted fists during gorilla push-up
      pelvis.bone.position.y = pelvis.basePos.y - gorilla * 12.0 + atk * 5.0;
      pelvis.bone.position.x = pelvis.basePos.x + stepShift * 6.5;
      this.rotateBone(pelvis, gorilla * 0.54, stepShift * 0.16 - atk * 0.18, -stepShift * 0.08);
    }
    asset.wrapper.position.y = breathe * 0.012;
    asset.wrapper.rotation.x = 0;

    // --- Spine & Head: Horizontal Hunched Beast Looking Up With Glowing Blue Eyes (Video 2 @ 00:05!) ---
    const spine0 = this.findBone(asset, /^Spine[ _]0/i);
    const spine1 = this.findBone(asset, /^Spine[ _]1/i);
    const head = this.findBone(asset, /^Head_/i);

    // Total forward hunch in gorilla stance: Pelvis(0.54) + Spine0(0.42) + Spine1(0.32) = 1.28 rad (~73° horizontal!)
    this.rotateBone(
      spine0,
      gorilla * 0.42 + atk * 0.16 - recoil * 0.08 + breathe * 0.024,
      -stepShift * 0.14 + atk * 0.28,
      -atk * 0.06
    );
    this.rotateBone(
      spine1,
      gorilla * 0.32 + atk * 0.08 - recoil * 0.16 - breathe * 0.018,
      -stepShift * 0.1 + atk * 0.22 - recoil * 0.12,
      0
    );
    // ICONIC VIDEO MOMENT: While torso is hunched horizontal (+1.28 rad), Head tilts UP (-1.05 rad)
    // staring right into the camera with igniting cyan optics, then settles into proud upright stance!
    this.rotateBone(
      head,
      -gorilla * 1.05 - atk * 0.14 + breathe * 0.02,
      headScan + stepShift * 0.12 - atk * 0.38,
      atk * 0.06
    );

    // --- Door Wings: Towering Sky-High From Open Camaro Doors -> Snap Into V-Wings! ---
    const wingL = this.findBone(asset, /^Door[ _]Wing[ _]L/i);
    const wingR = this.findBone(asset, /^Door[ _]Wing[ _]R/i);
    const wingBotL = this.findBone(asset, /^Door[ _]Wing[ _]Bottom[ _]L/i);
    const wingBotR = this.findBone(asset, /^Door[ _]Wing[ _]Bottom[ _]R/i);
    const wingFlutter = Math.sin(elapsed * 1.85 - 0.5) * 0.045 * botReady;

    this.rotateBone(
      wingL,
      wingSkyHigh * 0.36 + atk * 0.14,
      -wingSkyHigh * 0.45 - atk * 0.22,
      wingSkyHigh * 0.48 + atk * 0.24 + wingFlutter
    );
    this.rotateBone(
      wingR,
      wingSkyHigh * 0.36 + atk * 0.14,
      wingSkyHigh * 0.45 + atk * 0.22,
      -wingSkyHigh * 0.48 - atk * 0.24 - wingFlutter
    );
    this.rotateBone(wingBotL, 0, -wingSkyHigh * 0.35 - atk * 0.15, wingSkyHigh * 0.38 + atk * 0.18 + wingFlutter * 0.6);
    this.rotateBone(wingBotR, 0, wingSkyHigh * 0.35 + atk * 0.15, -wingSkyHigh * 0.38 - atk * 0.18 - wingFlutter * 0.6);

    // --- Chest Camaro Headlights, Front Tires & Shoulder Guards ---
    const hlL = this.findBone(asset, /^Headlights[ _]L/i);
    const hlR = this.findBone(asset, /^Headlights[ _]R/i);
    const shL = this.findBone(asset, /^Shoulder[ _]Guard[ _]L/i);
    const shR = this.findBone(asset, /^Shoulder[ _]Guard[ _]R/i);

    this.rotateBone(hlL, chestUnfold * 0.42, -chestUnfold * 0.48, -chestUnfold * 0.22);
    this.rotateBone(hlR, chestUnfold * 0.42, chestUnfold * 0.48, chestUnfold * 0.22);
    this.rotateBone(shL, 0, 0, chestUnfold * 0.55 - atk * 0.16 - breathe * 0.025);
    this.rotateBone(shR, 0, 0, -chestUnfold * 0.55 + atk * 0.28 + breathe * 0.025);

    // --- BOTH ARMS: Slam Wide & Straight Down to Asphalt (4-Point Push-Up!), Push Up, Then Guard / Cannon! ---
    const collarL = this.findBone(asset, /^Collar[ _]L/i);
    const uArmL = this.findBone(asset, /^upperArm[ _]L/i);
    const lArmL = this.findBone(asset, /^lowerArm[ _]L/i);
    const armGuardL = this.findBone(asset, /^Arm[ _]Guard[ _]L/i);

    // When spine is pitched +1.28 rad forward, rotating upperArm by +1.22 rad points arm STRAIGHT DOWN to floor!
    // +rz on upperArm L flares left arm wide OUTWARD (+X); -rz on upperArm R flares right arm wide OUTWARD (-X)!
    this.rotateBone(collarL, armPush * 0.22, -atk * 0.18, -armPush * 0.18 - atk * 0.12);
    this.rotateBone(
      uArmL,
      armPush * 1.26 - atk * 0.36 + breathe * 0.022,
      armPush * 0.18 + atk * 0.24,
      armPush * 0.34 - atk * 0.34
    );
    this.rotateBone(
      lArmL,
      -armPlantEnvelope * 0.28 + atk * 0.92,
      -atk * 0.18,
      -armPush * 0.18 + atk * 0.16
    );
    this.rotateBone(armGuardL, 0, 0, armPush * 0.22 + atk * 0.18);

    // Clench Left Fingers during BOTH push-up fist slam AND combat attack stance!
    const leftFistCurl = Math.max(armPush * 0.85, atk * 0.95);
    for (let f = 0; f <= 3; f++) {
      const fBase = this.findBone(asset, new RegExp(`^Finger[ _]L[ _]${f}_`, 'i'));
      const fMid = this.findBone(asset, new RegExp(`^Finger[ _]L[ _]${f}1_`, 'i'));
      this.rotateBone(fBase, 0, 0, f === 0 ? -leftFistCurl * 0.55 : leftFistCurl);
      this.rotateBone(fMid, 0, 0, leftFistCurl * 0.95);
    }

    const collarR = this.findBone(asset, /^Collar[ _]R/i);
    const uArmR = this.findBone(asset, /^upperArm[ _]R/i);
    const lArmR = this.findBone(asset, /^lowerArm[ _]R/i);
    const armGuardR = this.findBone(asset, /^Arm[ _]Guard[ _]R/i);
    const handR = this.findBone(asset, /^Hand[ _]R/i);

    this.rotateBone(collarR, armPush * 0.22, atk * 0.22, armPush * 0.18 + atk * 0.14);
    this.rotateBone(
      uArmR,
      armPush * 1.26 + atk * 1.48 + recoil * 0.34 + breathe * 0.022,
      -armPush * 0.18 - atk * 0.26,
      -armPush * 0.34 - atk * 0.16
    );
    this.rotateBone(
      lArmR,
      -armPlantEnvelope * 0.28 - atk * 0.08 - recoil * 0.18,
      0,
      armPush * 0.18
    );
    this.rotateBone(armGuardR, 0, 0, -armPush * 0.22 - atk * 0.24);

    // Right hand: clenched fist while pushing off asphalt -> open/retracted into Stinger Plasma Cannon in Attack Mode!
    const handRetract = remap(this.blasterBlend, 0.0, 0.58);
    const rightFistCurl = Math.max(armPush * 0.85, handRetract * 1.15);
    for (let f = 0; f <= 3; f++) {
      const fBase = this.findBone(asset, new RegExp(`^Finger[ _]R[ _]${f}_`, 'i'));
      this.rotateBone(fBase, 0, 0, -rightFistCurl);
    }
    if (handR) {
      const hs = Math.max(0.001, 1 - easeInOutCubic(handRetract));
      handR.bone.scale.copy(handR.baseScale).multiplyScalar(hs);
      handR.bone.position.y = handR.basePos.y - handRetract * 12.0;
    }

    // Deploy Sculpted Stinger Plasma Cannon straight out of right forearm!
    if (this.stingerCannon) {
      const cannonDeploy = easeOutBack(remap(this.blasterBlend, 0.28, 1.0));
      const active = this.blasterBlend > 0.24;
      this.stingerCannon.root.visible = active;
      if (active) {
        const sc = Math.max(0.01, Math.min(1.05, cannonDeploy));
        this.stingerCannon.root.scale.set(sc, sc, sc);
        this.stingerCannon.root.position.y = THREE.MathUtils.lerp(13.0, 24.5, clamp01(cannonDeploy));

        const cowOpen = clamp01(cannonDeploy) * 0.22 + recoil * 0.12;
        this.stingerCannon.cowlingL.rotation.z = -cowOpen;
        this.stingerCannon.cowlingR.rotation.z = cowOpen;
        this.stingerCannon.barrelSlide.position.y = 12.0 - recoil * 8.5;

        const flashSpike = this.fireTimer > 0.36 ? (this.fireTimer - 0.36) / 0.22 : 0;
        this.mats.blasterGlow.emissiveIntensity =
          0.3 + clamp01(cannonDeploy) * 3.2 + flashSpike * 9.0 + Math.sin(elapsed * 14) * 0.35;

        const ms = flashSpike > 0.01 ? 0.55 + flashSpike * 1.65 : 0.001;
        this.stingerCannon.muzzleFlash.scale.setScalar(ms);
        this.stingerCannon.muzzleFlash.visible = flashSpike > 0.01;
        this.stingerCannon.chargeLight.intensity = clamp01(cannonDeploy) * 3.2 + flashSpike * 14.0;
      }
    }

    // --- Grounded Legs: Coiled Sprinter Crouch -> Staggered Step-Up (Left then Right!) -> Wide Attack Stance! ---
    const thighL = this.findBone(asset, /^Thigh[ _]L/i);
    const calfL = this.findBone(asset, /^Calf[ _]L/i);
    const footL = this.findBone(asset, /^Foot[ _]L/i);
    const thighR = this.findBone(asset, /^Thigh[ _]R/i);
    const calfR = this.findBone(asset, /^Calf[ _]R/i);
    const footR = this.findBone(asset, /^Foot[ _]R/i);

    // Extra forward knee drive arc as each leg steps forward under the rising body!
    const stepArcL = Math.sin(standLegL * Math.PI) * 0.38;
    const stepArcR = Math.sin(standLegR * Math.PI) * 0.34;

    this.rotateBone(
      thighL,
      coilLegL * 1.05 + stepArcL + atk * 0.42,
      -atk * 0.12,
      coilLegL * 0.22 + atk * 0.24
    );
    this.rotateBone(calfL, -coilLegL * 1.85 - stepArcL * 0.7 - atk * 0.54, 0, 0);
    this.rotateBone(footL, coilLegL * 0.75 + atk * 0.14, 0, -coilLegL * 0.14 - atk * 0.16);

    this.rotateBone(
      thighR,
      coilLegR * 0.85 + stepArcR - atk * 0.3,
      atk * 0.18,
      -coilLegR * 0.22 - atk * 0.24
    );
    this.rotateBone(calfR, -coilLegR * 1.72 - stepArcR * 0.65 - atk * 0.3, 0, 0);
    this.rotateBone(footR, coilLegR * 0.72 + atk * 0.52, 0, coilLegR * 0.14 + atk * 0.16);

    // --- Cyan Optics Ignite EARLY Right During the Low Gorilla Crouch (Video 2 @ 00:05!) ---
    const opticPower = easeInOutCubic(remap(t, 0.38, 0.58));
    for (const em of asset.eyeMaterials) {
      em.emissiveIntensity = opticPower * (3.8 + atk * 1.9 + Math.sin(elapsed * 4.4) * 0.45);
    }

    // --- Advance Flying Plasma Bolt & Expanding Muzzle Shockwave Rings ---
    if (this.boltLife > 0) {
      this.boltLife -= dt;
      const progress = 1 - Math.max(0, this.boltLife) / 0.58;
      this.plasmaBolt.position.addScaledVector(this.boltVelocity, dt);

      const ringP = clamp01(progress * 2.4);
      this.shockRingA.position.addScaledVector(this.boltAimDir, dt * 4.5);
      this.shockRingA.scale.setScalar(0.5 + ringP * 3.8);
      this.shockMatA.opacity = (1 - ringP) * 0.85;

      const ringPB = clamp01(progress * 3.1);
      this.shockRingB.position.addScaledVector(this.boltAimDir, dt * 7.2);
      this.shockRingB.scale.setScalar(0.4 + ringPB * 2.6);
      this.shockMatB.opacity = (1 - ringPB) * 0.95;

      if (this.boltLife <= 0) {
        this.plasmaBolt.visible = false;
        this.shockRingA.visible = false;
        this.shockRingB.visible = false;
      }
    }
  }

  private updateRobotMovieTransform(
    asset: LoadedGlbAsset,
    t: number,
    dt: number,
    elapsed: number,
    kineticExplode: boolean,
    blasterMode: boolean
  ) {
    // Bumblebee's dense cybernetic skeleton is ALREADY coiled inside the car's engine bay & cabin
    // the moment the hood & bumper crack open at t = 0.07 -> ZERO hollow empty shell!
    if (t <= 0.065) {
      asset.wrapper.visible = false;
      if (this.stingerCannon) this.stingerCannon.root.visible = false;
      return;
    }
    asset.wrapper.visible = true;

    if (asset.mixer && t > 0.82) {
      asset.mixer.update(dt);
    }

    if (asset.bones.size >= 10) {
      const emerge = easeInOutCubic(remap(t, 0.07, 0.42));
      asset.wrapper.scale.set(
        THREE.MathUtils.lerp(0.44, 1.0, emerge),
        THREE.MathUtils.lerp(0.42, 1.0, emerge),
        THREE.MathUtils.lerp(0.46, 1.0, emerge)
      );
      asset.modelRoot.rotation.y = 0;
      this.animateMovieBumblebee(asset, t, dt, elapsed, blasterMode);
    } else if (asset.parts.length >= 4 && kineticExplode) {
      asset.wrapper.scale.setScalar(1);
      asset.modelRoot.rotation.y = 0;
      for (const p of asset.parts) {
        const lp = remap(t, p.tStart, p.tEnd);
        if (lp <= 0.005) {
          p.mesh.visible = false;
          continue;
        }
        p.mesh.visible = true;
        const inv = 1 - easeOutBack(lp);
        p.mesh.position.copy(p.basePos).addScaledVector(p.explodeDir, Math.max(-0.08, inv) * 0.55);
        const spinFactor = 1 - easeInOutCubic(lp);
        this.tmpEuler.set(p.spinEuler.x * spinFactor, p.spinEuler.y * spinFactor, p.spinEuler.z * spinFactor);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        p.mesh.quaternion.copy(p.baseQuat).multiply(this.tmpQuat);
        const popScale = lp < 0.3 ? remap(lp, 0.0, 0.3) : 1;
        p.mesh.scale.copy(p.baseScale).multiplyScalar(Math.max(0.001, popScale));
      }
    } else {
      const enter = easeOutBack(remap(t, 0.32, 0.92));
      asset.wrapper.scale.setScalar(Math.max(0.001, enter));
    }
  }

  public update(opts: DualGlbUpdateOptions) {
    const { t, dt, elapsed, kineticExplode, blasterMode, onFootImpact, onSparkBurst } = opts;

    if (this.singleAnimatedMode) {
      const single = this.carAsset || this.robotAsset;
      if (single && single.mixer) {
        if (single.slot === 'car') {
          setCarPanelSliceMode(single.slicedPanelsGroup, single.slicedSourceMeshes, false);
        }
        single.wrapper.visible = true;
        single.mixer.setTime(clamp01(t) * single.clipDuration * 0.999);
      }
      this.prevT = t;
      return;
    }

    // Video-matched spark bursts:
    // 1. Both fists slam onto the asphalt at t = 0.34 (Video 2 @ 00:04!) -> twin wide ground spark showers!
    // 2. Left & right legs stomp during push-up stand at t = 0.62 -> ground stomp + camera thump!
    // 3. Chest & door-wing hydraulic lock-in at t = 0.84!
    if (kineticExplode) {
      if ((this.prevT < 0.34 && t >= 0.34) || (this.prevT > 0.34 && t <= 0.34)) {
        onSparkBurst?.(new THREE.Vector3(-1.35, 0.08, 0.55), 34, 4.2);
        onSparkBurst?.(new THREE.Vector3(1.35, 0.08, 0.55), 34, 4.2);
      }
      if ((this.prevT < 0.46 && t >= 0.46) || (this.prevT > 0.46 && t <= 0.46)) {
        onSparkBurst?.(new THREE.Vector3(-1.25, 0.06, 0.35), 22, 3.2);
        onSparkBurst?.(new THREE.Vector3(1.25, 0.06, 0.35), 22, 3.2);
      }
      if (this.prevT < 0.64 && t >= 0.64) {
        onFootImpact?.(new THREE.Vector3(0, 0.06, 0.25));
      }
      if (this.prevT < 0.86 && t >= 0.86) {
        onSparkBurst?.(new THREE.Vector3(0, 2.95, 0.3), 20, 2.6);
      }
    }
    this.prevT = t;

    if (this.carAsset) {
      this.updateCarMovieTransform(this.carAsset, t, elapsed);
    }
    if (this.robotAsset) {
      this.updateRobotMovieTransform(this.robotAsset, t, dt, elapsed, kineticExplode, blasterMode);
    }
  }

  public getPhaseLabel(t: number): string {
    const carLabel = this.carAsset
      ? this.carAsset.fileName.replace(/\.(glb|gltf)$/i, '')
      : 'Camaro B-127';
    const botLabel = this.robotAsset
      ? this.robotAsset.fileName.replace(/\.(glb|gltf)$/i, '')
      : 'Bumblebee B-127';

    if (this.singleAnimatedMode) {
      return `Animation GLB trực tiếp · ${Math.round(t * 100)}%`;
    }
    if (t <= 0.01) return `Chế độ Xe · ${carLabel}`;
    if (t < 0.26) return 'Nhịp 1 · Bung 2 cửa cánh cắt kéo & mở chốt đầu xe';
    if (t < 0.52) return 'Nhịp 2 · Chống 2 tay xuống sàn & bật sáng mắt xanh';
    if (t < 0.82) return 'Nhịp 3 · Đẩy tay bật dậy & đạp trụ đứng vươn cao';
    if (t < 0.99) return 'Nhịp 4 · Khóa đèn ngực, xòe cánh lưng & định hình';
    return `Chế độ Robot · ${botLabel}`;
  }
}
