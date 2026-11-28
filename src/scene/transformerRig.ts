import * as THREE from 'three';
import type { TransformerMaterials } from './materials';
import {
  createCamaroDoor,
  createCamaroFrontFender,
  createCamaroFrontHalf,
  createCamaroRearBumperHalf,
  createCamaroRearHalf,
  createCamaroRoof,
  createCamaroWheel,
} from './camaroParts';
import {
  createMovieArm,
  createMovieBumblebeeHead,
  createMovieFoot,
  createMovieShinCore,
  createMovieThigh,
  createMovieTorso,
} from './mechaAnatomy';

export interface RigUpdateOptions {
  t: number; // 0 = Chevrolet Camaro, 1 = Movie Bumblebee Robot
  elapsed: number;
  dt: number;
  battleMask: boolean;
  blasterMode: boolean;
  onFootImpact?: (pos: THREE.Vector3) => void;
  onSparkEvent?: (pos: THREE.Vector3, count?: number) => void;
}

export interface TransformerRig {
  root: THREE.Group;
  update: (opts: RigUpdateOptions) => void;
  fireBlaster: () => void;
  getPhaseLabel: (t: number) => string;
}

interface Pose {
  pos: [number, number, number];
  rot: [number, number, number];
  scale?: [number, number, number];
}

interface AnimatedPart {
  obj: THREE.Object3D;
  car: Pose;
  bot: Pose;
  t0: number;
  t1: number;
  popOffset?: [number, number, number];
  popRot?: [number, number, number];
  bounce?: number;
  hideInCar?: boolean;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function remap(t: number, t0: number, t1: number): number {
  return clamp01((t - t0) / Math.max(0.0001, t1 - t0));
}

function easeMechanical(x: number, bounce = 0.03): number {
  const c = clamp01(x);
  const base = c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
  const overshoot = Math.sin(c * Math.PI) * Math.pow(c, 2) * bounce;
  return base + overshoot;
}

export function createTransformerRig(mats: TransformerMaterials): TransformerRig {
  const root = new THREE.Group();
  const animatedParts: AnimatedPart[] = [];

  // =========================================================================
  // A. CURVED 5TH-GEN CHEVROLET CAMARO EXTERIOR PANELS (Transform into Armor!)
  // =========================================================================

  // 1. Split Curved Camaro Front Hood + Wrap Bumper + Halo Headlights -> Movie V-Chest!
  const frontL = createCamaroFrontHalf(mats, -1);
  const frontR = createCamaroFrontHalf(mats, 1);
  root.add(frontL, frontR);

  animatedParts.push(
    {
      obj: frontL,
      car: { pos: [-0.43, 0.56, 1.54], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [-0.40, 2.94, 0.25], rot: [0.32, -0.32, -0.34], scale: [0.66, 0.72, 0.52] },
      t0: 0.15,
      t1: 0.8,
      popOffset: [-0.42, 0.45, 0.36],
      popRot: [-0.24, -0.25, 0.22],
      bounce: 0.045,
    },
    {
      obj: frontR,
      car: { pos: [0.43, 0.56, 1.54], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [0.40, 2.94, 0.25], rot: [0.32, 0.32, 0.34], scale: [0.66, 0.72, 0.52] },
      t0: 0.15,
      t1: 0.8,
      popOffset: [0.42, 0.45, 0.36],
      popRot: [-0.24, 0.25, -0.22],
      bounce: 0.045,
    }
  );

  // 2. Arched Front Fenders -> Sweeping Curved Shoulder Pauldrons
  const fenderL = createCamaroFrontFender(mats, -1);
  const fenderR = createCamaroFrontFender(mats, 1);
  root.add(fenderL, fenderR);

  animatedParts.push(
    {
      obj: fenderL,
      car: { pos: [-0.90, 0.56, 1.42], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [-1.14, 3.28, -0.02], rot: [0.16, -0.34, 0.46], scale: [0.74, 0.74, 0.56] },
      t0: 0.24,
      t1: 0.84,
      popOffset: [-0.52, 0.5, 0.16],
      popRot: [0, 0, 0.35],
      bounce: 0.045,
    },
    {
      obj: fenderR,
      car: { pos: [0.90, 0.56, 1.42], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [1.14, 3.28, -0.02], rot: [0.16, 0.34, -0.46], scale: [0.74, 0.74, 0.56] },
      t0: 0.24,
      t1: 0.84,
      popOffset: [0.52, 0.5, 0.16],
      popRot: [0, 0, -0.35],
      bounce: 0.045,
    }
  );

  // 3. Curved Camaro Doors + Teardrop Windows -> Iconic Steeply Swept V-Wings!
  const doorL = createCamaroDoor(mats, -1);
  const doorR = createCamaroDoor(mats, 1);
  root.add(doorL, doorR);

  animatedParts.push(
    {
      obj: doorL,
      car: { pos: [-0.94, 0.62, 0.0], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [-0.96, 3.62, -0.48], rot: [0.58, 0.88, 0.22], scale: [0.82, 0.82, 0.82] },
      t0: 0.04,
      t1: 0.78,
      popOffset: [-0.65, 0.38, -0.15],
      popRot: [0.22, 0.65, 0.2],
      bounce: 0.055,
    },
    {
      obj: doorR,
      car: { pos: [0.94, 0.62, 0.0], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [0.96, 3.62, -0.48], rot: [0.58, -0.88, -0.22], scale: [0.82, 0.82, 0.82] },
      t0: 0.04,
      t1: 0.78,
      popOffset: [0.65, 0.38, -0.15],
      popRot: [0.22, -0.65, -0.2],
      bounce: 0.055,
    }
  );

  // 4. Curved Fastback Greenhouse (Roof + Windshield + Rear Glass) -> Compact Upper Back Shroud
  const roofPack = createCamaroRoof(mats);
  root.add(roofPack);

  animatedParts.push({
    obj: roofPack,
    car: { pos: [0, 1.08, -0.18], rot: [0, 0, 0], scale: [1, 1, 1] },
    bot: { pos: [0, 3.04, -0.36], rot: [-1.42, 0, 0], scale: [0.54, 0.56, 0.5] },
    t0: 0.14,
    t1: 0.76,
    popOffset: [0, 0.64, -0.34],
    popRot: [-0.32, 0, 0],
  });

  // 5. Muscular Rear Quarter Haunches + Trunk + Pedestal Spoiler -> Outer Calf Armor Shells
  const rearL = createCamaroRearHalf(mats, -1);
  const rearR = createCamaroRearHalf(mats, 1);
  root.add(rearL, rearR);

  animatedParts.push(
    {
      obj: rearL,
      car: { pos: [-0.47, 0.62, -1.46], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [-0.58, 0.80, -0.14], rot: [1.48, 0.28, 0.1], scale: [0.46, 0.52, 0.56] },
      t0: 0.18,
      t1: 0.62,
      popOffset: [-0.32, 0.3, -0.18],
      popRot: [0.22, 0, -0.15],
      bounce: 0.03,
    },
    {
      obj: rearR,
      car: { pos: [0.47, 0.62, -1.46], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [0.58, 0.80, -0.14], rot: [1.48, -0.28, -0.1], scale: [0.46, 0.52, 0.56] },
      t0: 0.18,
      t1: 0.62,
      popOffset: [0.32, 0.3, -0.18],
      popRot: [0.22, 0, 0.15],
      bounce: 0.03,
    }
  );

  // 6. Curved Rear Bumper + Quad Taillights + Quad Exhausts -> Lower Heel Cowling
  const rearBumperL = createCamaroRearBumperHalf(mats, -1);
  const rearBumperR = createCamaroRearBumperHalf(mats, 1);
  root.add(rearBumperL, rearBumperR);

  animatedParts.push(
    {
      obj: rearBumperL,
      car: { pos: [-0.46, 0.46, -2.22], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [-0.64, 0.34, -0.16], rot: [-0.22, 0.24, 0], scale: [0.42, 0.46, 0.52] },
      t0: 0.22,
      t1: 0.64,
      popOffset: [-0.26, 0.32, -0.12],
      popRot: [0.5, 0, 0],
    },
    {
      obj: rearBumperR,
      car: { pos: [0.46, 0.46, -2.22], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [0.64, 0.34, -0.16], rot: [-0.22, -0.24, 0], scale: [0.42, 0.46, 0.52] },
      t0: 0.22,
      t1: 0.64,
      popOffset: [0.26, 0.32, -0.12],
      popRot: [0.5, 0, 0],
    }
  );

  // 7. Four Authentic 5-Spoke Camaro Wheels (Rear wheels tuck cleanly at Robot ankles!)
  const wheelFL = createCamaroWheel(mats, -1);
  const wheelFR = createCamaroWheel(mats, 1);
  const wheelRL = createCamaroWheel(mats, -1);
  const wheelRR = createCamaroWheel(mats, 1);
  root.add(wheelFL, wheelFR, wheelRL, wheelRR);

  animatedParts.push(
    {
      obj: wheelFL,
      car: { pos: [-0.88, 0.375, 1.42], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [-0.56, 3.16, -0.34], rot: [0.2, 0.48, 0.24], scale: [0.62, 0.62, 0.62] },
      t0: 0.2,
      t1: 0.8,
      popOffset: [-0.44, 0.46, 0.22],
      popRot: [2.4, 0, 0],
    },
    {
      obj: wheelFR,
      car: { pos: [0.88, 0.375, 1.42], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [0.56, 3.16, -0.34], rot: [0.2, -0.48, -0.24], scale: [0.62, 0.62, 0.62] },
      t0: 0.2,
      t1: 0.8,
      popOffset: [0.44, 0.46, 0.22],
      popRot: [2.4, 0, 0],
    },
    {
      obj: wheelRL,
      car: { pos: [-0.88, 0.375, -1.36], rot: [0, 0, 0], scale: [1, 1, 1] },
      // Matches rear 3/4 movie Bumblebee reference: rear wheel locked cleanly at rear ankle/heel!
      bot: { pos: [-0.74, 0.35, -0.2], rot: [0, 0.28, -0.1], scale: [0.72, 0.72, 0.72] },
      t0: 0.18,
      t1: 0.64,
      popOffset: [-0.36, 0.24, -0.1],
      popRot: [-2.2, 0, 0],
    },
    {
      obj: wheelRR,
      car: { pos: [0.88, 0.375, -1.36], rot: [0, 0, 0], scale: [1, 1, 1] },
      bot: { pos: [0.74, 0.35, -0.2], rot: [0, -0.28, 0.1], scale: [0.72, 0.72, 0.72] },
      t0: 0.18,
      t1: 0.64,
      popOffset: [0.36, 0.24, -0.1],
      popRot: [-2.2, 0, 0],
    }
  );

  // Subtle Dark Underbody Chassis Pan (keeps car undercarriage clean & solid at t = 0)
  const underbody = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 3.6), mats.endoDark);
  underbody.castShadow = true;
  root.add(underbody);
  animatedParts.push({
    obj: underbody,
    car: { pos: [0, 0.26, -0.02], rot: [0, 0, 0], scale: [1, 1, 1] },
    bot: { pos: [0, 2.75, -0.12], rot: [Math.PI / 2, 0, 0], scale: [0.22, 0.22, 0.18] },
    t0: 0.08,
    t1: 0.55,
  });

  // =========================================================================
  // B. MOVIE BUMBLEBEE HYPER-DETAILED CYBERNETIC ANATOMY & HEAD
  // =========================================================================

  // 8. Wasp-Waist Cybernetic Torso, Dorsal Spine, Diagonal Pistons & Pelvis
  const { torsoCore, coreLens, pelvis } = createMovieTorso(mats);
  root.add(torsoCore, pelvis);

  animatedParts.push(
    {
      obj: torsoCore,
      car: { pos: [0, 0.52, 0.12], rot: [Math.PI / 2, 0, 0], scale: [0.42, 0.42, 0.35] },
      bot: { pos: [0, 2.74, 0.0], rot: [0.06, 0, 0], scale: [1, 1, 1] },
      t0: 0.08,
      t1: 0.68,
      popOffset: [0, 0.24, 0],
      hideInCar: true,
    },
    {
      obj: pelvis,
      car: { pos: [0, 0.44, -0.25], rot: [0, 0, 0], scale: [0.45, 0.45, 0.45] },
      bot: { pos: [0, 2.14, 0.02], rot: [0, 0, 0], scale: [1, 1, 1] },
      t0: 0.08,
      t1: 0.62,
      popOffset: [0, 0.2, 0],
      hideInCar: true,
    }
  );

  // 9. Athletic Mechanical Thighs with Pointed Curved Yellow Outer Blades
  const thighL = createMovieThigh(mats, -1);
  const thighR = createMovieThigh(mats, 1);
  root.add(thighL, thighR);

  animatedParts.push(
    {
      obj: thighL,
      car: { pos: [-0.36, 0.48, -0.68], rot: [Math.PI / 2, 0, 0], scale: [0.46, 0.46, 0.46] },
      bot: { pos: [-0.46, 1.66, 0.04], rot: [-0.08, 0.14, -0.12], scale: [1, 1, 1] },
      t0: 0.12,
      t1: 0.58,
      popOffset: [-0.14, 0.22, 0.12],
      hideInCar: true,
    },
    {
      obj: thighR,
      car: { pos: [0.36, 0.48, -0.68], rot: [Math.PI / 2, 0, 0], scale: [0.46, 0.46, 0.46] },
      bot: { pos: [0.46, 1.66, 0.04], rot: [-0.08, -0.14, 0.12], scale: [1, 1, 1] },
      t0: 0.12,
      t1: 0.58,
      popOffset: [0.14, 0.22, 0.12],
      hideInCar: true,
    }
  );

  // 10. Mechanical Lower Shins (Silver Shin Guards, Sharp Yellow Knee Crests & Ankle Gears)
  const shinCoreL = createMovieShinCore(mats, -1);
  const shinCoreR = createMovieShinCore(mats, 1);
  root.add(shinCoreL, shinCoreR);

  animatedParts.push(
    {
      obj: shinCoreL,
      car: { pos: [-0.42, 0.48, -1.24], rot: [Math.PI / 2, 0, 0], scale: [0.42, 0.42, 0.42] },
      bot: { pos: [-0.60, 0.74, 0.02], rot: [0.06, 0.18, 0.06], scale: [1, 1, 1] },
      t0: 0.18,
      t1: 0.62,
      popOffset: [-0.22, 0.24, -0.1],
      hideInCar: true,
    },
    {
      obj: shinCoreR,
      car: { pos: [0.42, 0.48, -1.24], rot: [Math.PI / 2, 0, 0], scale: [0.42, 0.42, 0.42] },
      bot: { pos: [0.60, 0.74, 0.02], rot: [0.06, -0.18, -0.06], scale: [1, 1, 1] },
      t0: 0.18,
      t1: 0.62,
      popOffset: [0.22, 0.24, -0.1],
      hideInCar: true,
    }
  );

  // 11. Articulated Split-Toe Movie Bumblebee Feet (Bottom soles touch y = 0.00!)
  const footL = createMovieFoot(mats, -1);
  const footR = createMovieFoot(mats, 1);
  root.add(footL, footR);

  animatedParts.push(
    {
      obj: footL,
      car: { pos: [-0.42, 0.42, -1.78], rot: [0.6, 0, 0], scale: [0.38, 0.38, 0.38] },
      bot: { pos: [-0.64, 0.14, 0.06], rot: [0, 0.22, 0], scale: [1, 1, 1] },
      t0: 0.26,
      t1: 0.63,
      popOffset: [-0.2, 0.26, 0.04],
      hideInCar: true,
    },
    {
      obj: footR,
      car: { pos: [0.42, 0.42, -1.78], rot: [0.6, 0, 0], scale: [0.38, 0.38, 0.38] },
      bot: { pos: [0.64, 0.14, 0.06], rot: [0, -0.22, 0], scale: [1, 1, 1] },
      t0: 0.26,
      t1: 0.63,
      popOffset: [0.2, 0.26, 0.04],
      hideInCar: true,
    }
  );

  // 12. Movie Bumblebee Arms with Sweeping Forearm Wing-Shields & Right Stinger Plasma Blaster
  const armL = createMovieArm(mats, -1, false);
  const armR = createMovieArm(mats, 1, true);
  root.add(armL.shoulder, armR.shoulder);

  animatedParts.push(
    {
      obj: armL.shoulder,
      car: { pos: [-0.42, 0.48, 0.56], rot: [1.45, 0, 0.25], scale: [0.38, 0.38, 0.38] },
      bot: { pos: [-0.98, 3.18, 0.04], rot: [0.14, 0.12, -0.22], scale: [1, 1, 1] },
      t0: 0.4,
      t1: 0.88,
      popOffset: [-0.46, 0.18, 0.26],
      bounce: 0.045,
      hideInCar: true,
    },
    {
      obj: armR.shoulder,
      car: { pos: [0.42, 0.48, 0.56], rot: [1.45, 0, -0.25], scale: [0.38, 0.38, 0.38] },
      bot: { pos: [0.98, 3.18, 0.04], rot: [0.14, -0.12, 0.22], scale: [1, 1, 1] },
      t0: 0.4,
      t1: 0.88,
      popOffset: [0.46, 0.18, 0.26],
      bounce: 0.045,
      hideInCar: true,
    }
  );

  // 13. Curved Ovoid Movie Bumblebee Head + Animated Battle Mask
  const headData = createMovieBumblebeeHead(mats);
  root.add(headData.group);

  animatedParts.push({
    obj: headData.group,
    car: { pos: [0, 0.62, 0.24], rot: [0.75, 0, 0], scale: [0.22, 0.22, 0.22] },
    bot: { pos: [0, 3.58, 0.11], rot: [0.02, 0, 0], scale: [1, 1, 1] },
    t0: 0.68,
    t1: 0.98,
    popOffset: [0, 0.18, -0.06],
    bounce: 0.055,
    hideInCar: true,
  });

  // 14. Glowing Plasma Energy Bolt Projectile
  const plasmaBolt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 1.5, 10),
    new THREE.MeshBasicMaterial({
      color: 0x9cf6ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  plasmaBolt.rotation.x = Math.PI / 2;
  plasmaBolt.visible = false;
  root.add(plasmaBolt);

  // State trackers
  let prevT = 0;
  let maskBlend = 0;
  let blasterBlend = 0;
  let fireTimer = 0;
  const boltVelocity = new THREE.Vector3();
  let boltLife = 0;
  const worldPosTmp = new THREE.Vector3();

  function fireBlaster() {
    fireTimer = 0.55;
    boltLife = 0.55;
    if (armR.muzzleFlash) {
      armR.muzzleFlash.getWorldPosition(worldPosTmp);
      plasmaBolt.position.copy(worldPosTmp);
    } else {
      plasmaBolt.position.set(1.05, 2.85, 1.35);
    }
    boltVelocity.set(0.0, 0.04, 36.0);
    plasmaBolt.visible = true;
  }

  function getPhaseLabel(t: number): string {
    if (t <= 0.01) return 'Chế độ Xe · Chevrolet Camaro Concept';
    if (t < 0.28) return 'Giai đoạn 1 · Tách vỏ giáp & mở khớp thủy lực';
    if (t < 0.63) return 'Giai đoạn 2 · Triển khai khung chân & đáp trụ';
    if (t < 0.86) return 'Giai đoạn 3 · Khóa ngực chữ V, cánh cửa & tay';
    if (t < 0.99) return 'Giai đoạn 4 · Nâng đầu & kích hoạt quang học';
    return 'Chế độ Robot · Bumblebee B-127 sẵn sàng chiến đấu';
  }

  function update(opts: RigUpdateOptions) {
    const { t, elapsed, dt, battleMask, blasterMode, onFootImpact, onSparkEvent } = opts;

    if (prevT < 0.62 && t >= 0.62) {
      onFootImpact?.(new THREE.Vector3(0, 0.06, 0.1));
    }
    if ((prevT < 0.8 && t >= 0.8) || (prevT > 0.22 && t <= 0.22)) {
      onSparkEvent?.(new THREE.Vector3(0, 2.8 * t + 0.4, 0.35), 26);
    }
    prevT = t;

    for (const part of animatedParts) {
      const localP = remap(t, part.t0, part.t1);
      if (part.hideInCar) {
        part.obj.visible = t > 0.035;
      }
      const eased = easeMechanical(localP, part.bounce ?? 0.025);
      const popArc = Math.sin(localP * Math.PI);

      const px =
        THREE.MathUtils.lerp(part.car.pos[0], part.bot.pos[0], eased) +
        (part.popOffset?.[0] ?? 0) * popArc;
      const py =
        THREE.MathUtils.lerp(part.car.pos[1], part.bot.pos[1], eased) +
        (part.popOffset?.[1] ?? 0) * popArc;
      const pz =
        THREE.MathUtils.lerp(part.car.pos[2], part.bot.pos[2], eased) +
        (part.popOffset?.[2] ?? 0) * popArc;
      part.obj.position.set(px, py, pz);

      const rx =
        THREE.MathUtils.lerp(part.car.rot[0], part.bot.rot[0], eased) +
        (part.popRot?.[0] ?? 0) * popArc;
      const ry =
        THREE.MathUtils.lerp(part.car.rot[1], part.bot.rot[1], eased) +
        (part.popRot?.[1] ?? 0) * popArc;
      const rz =
        THREE.MathUtils.lerp(part.car.rot[2], part.bot.rot[2], eased) +
        (part.popRot?.[2] ?? 0) * popArc;
      part.obj.rotation.set(rx, ry, rz);

      const cs = part.car.scale ?? [1, 1, 1];
      const bs = part.bot.scale ?? [1, 1, 1];
      part.obj.scale.set(
        THREE.MathUtils.lerp(cs[0], bs[0], eased),
        THREE.MathUtils.lerp(cs[1], bs[1], eased),
        THREE.MathUtils.lerp(cs[2], bs[2], eased)
      );
    }

    // Athletic combat arm bend
    const armDeploy = easeMechanical(remap(t, 0.48, 0.9), 0.03);
    armL.forearm.rotation.set(THREE.MathUtils.lerp(-1.25, -0.58, armDeploy), 0, 0.18 * armDeploy);

    // Smooth Battle Mask deployment
    const targetMask = battleMask && t > 0.85 ? 1 : 0;
    maskBlend = THREE.MathUtils.lerp(maskBlend, targetMask, Math.min(1, dt * 11));
    headData.battleMask.position.y = THREE.MathUtils.lerp(0.32, 0.13, maskBlend);
    headData.battleMask.position.z = THREE.MathUtils.lerp(0.1, 0.21, maskBlend);
    headData.battleMask.scale.setScalar(THREE.MathUtils.lerp(0.01, 1.0, maskBlend));
    headData.battleMask.visible = maskBlend > 0.02;

    // Right-Arm Stinger Plasma Blaster aim & recoil
    const targetBlaster = blasterMode && t > 0.88 ? 1 : 0;
    blasterBlend = THREE.MathUtils.lerp(blasterBlend, targetBlaster, Math.min(1, dt * 8));
    const recoil = fireTimer > 0 ? Math.sin((fireTimer / 0.55) * Math.PI) * 0.24 : 0;

    armR.shoulder.rotation.x += THREE.MathUtils.lerp(0, -1.36 - recoil, blasterBlend);
    armR.shoulder.rotation.z += THREE.MathUtils.lerp(0, -0.14, blasterBlend);
    armR.forearm.rotation.set(
      THREE.MathUtils.lerp(THREE.MathUtils.lerp(-1.25, -0.58, armDeploy), -0.14 + recoil * 0.65, blasterBlend),
      0,
      -0.18 * armDeploy * (1 - blasterBlend)
    );
    armR.hand.scale.setScalar(Math.max(0.001, 1 - blasterBlend * 1.15));
    armR.hand.visible = blasterBlend < 0.88;

    if (armR.cannonBarrel) {
      armR.cannonBarrel.scale.setScalar(Math.max(0.001, blasterBlend));
      armR.cannonBarrel.visible = blasterBlend > 0.02;
    }

    if (fireTimer > 0) fireTimer = Math.max(0, fireTimer - dt);
    const flashFactor = fireTimer > 0.35 ? (fireTimer - 0.35) / 0.2 : 0;
    mats.blasterGlow.emissiveIntensity = 0.2 + blasterBlend * 3.0 + flashFactor * 8.5;
    if (armR.muzzleFlash) {
      const ms = flashFactor > 0.01 ? 0.5 + flashFactor * 1.5 : 0.001;
      armR.muzzleFlash.scale.setScalar(ms);
      armR.muzzleFlash.visible = flashFactor > 0.01;
    }

    if (boltLife > 0) {
      boltLife -= dt;
      plasmaBolt.position.addScaledVector(boltVelocity, dt);
      if (boltLife <= 0) plasmaBolt.visible = false;
    }

    // Living idle animations (V8 purr in Car Mode, breathing + door-wing flex + alert head scan in Robot Mode)
    const carWeight = clamp01(1 - t * 4);
    const botWeight = clamp01((t - 0.85) / 0.15);

    if (carWeight > 0.01) {
      root.position.y = Math.sin(elapsed * 26) * 0.0018 * carWeight;
      mats.headlight.emissiveIntensity = 2.9 + Math.sin(elapsed * 2.2) * 0.3;
    } else {
      root.position.y = 0;
    }

    if (botWeight > 0.01) {
      const breathe = Math.sin(elapsed * 1.85) * botWeight;
      torsoCore.position.y += breathe * 0.024;
      frontL.position.y += breathe * 0.028;
      frontR.position.y += breathe * 0.028;
      fenderL.position.y += breathe * 0.022;
      fenderR.position.y += breathe * 0.022;
      armL.shoulder.position.y += breathe * 0.022;
      armR.shoulder.position.y += breathe * 0.022;

      doorL.rotation.z += Math.sin(elapsed * 1.85 - 0.6) * 0.032 * botWeight;
      doorR.rotation.z -= Math.sin(elapsed * 1.85 - 0.6) * 0.032 * botWeight;

      headData.group.position.y += breathe * 0.024;
      headData.group.rotation.y += Math.sin(elapsed * 0.72) * 0.16 * botWeight;
      headData.group.rotation.x += Math.sin(elapsed * 1.1) * 0.032 * botWeight;

      headData.hornL.rotation.z = Math.sin(elapsed * 2.2) * 0.03 * botWeight;
      headData.hornR.rotation.z = -Math.sin(elapsed * 2.2) * 0.03 * botWeight;
    }

    const opticPower = easeMechanical(remap(t, 0.84, 0.99), 0);
    mats.optic.emissiveIntensity = opticPower * (3.5 + Math.sin(elapsed * 4.2) * 0.45);
    mats.energonCore.emissiveIntensity = (0.35 + t * 3.1) + Math.sin(elapsed * 3.1) * 0.55;
    coreLens.rotation.z = elapsed * (0.6 + t * 1.6);
  }

  return {
    root,
    update,
    fireBlaster,
    getPhaseLabel,
  };
}
