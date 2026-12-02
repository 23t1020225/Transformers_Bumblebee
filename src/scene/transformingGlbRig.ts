import * as THREE from 'three';
import type { LiveryId } from './materials';
import {
  disposeObjectTree,
  loadRawGltfSource,
  ModelLoadError,
  stripBakedFloorPlanes,
  validateRenderableScene,
  type GlbSource,
} from './glbLoader';
import { OptimusTruckDetails, type OptimusTruckMetrics } from './optimusTruckDetails';
import type {
  ModelClipPatterns,
  ModelRigProfile,
  TransformDirection,
} from '../config/modelsCatalog';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutBack(x: number): number {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export interface TransformingGlbCapabilities {
  hasTransformAnimation: boolean;
  hasBattleMask: boolean;
  hasBlaster: boolean;
  isBumblebeeRemaster: boolean;
  initialPoseT: number; // 0 for transforming or car-shaped static models, 1 for tall robot-shaped static models
}

export interface TransformingGlbLoadOptions {
  maxAnisotropy?: number;
  onProgress?: (percent: number) => void;
  profile?: ModelRigProfile;
  transformDirection?: TransformDirection;
  yawOffsetDeg?: number;
  targetRobotHeight?: number;
  maxVehicleLength?: number;
  vehicleLabel?: string;
  robotLabel?: string;
  clipPatterns?: ModelClipPatterns;
}

export interface TransformingGlbUpdateOptions {
  t: number; // 0 = Vehicle Alt-Mode, 1 = Robot Mode
  dt: number;
  elapsed: number;
  battleMask: boolean;
  blasterMode: boolean;
  sparksEnabled: boolean;
  onFootImpact?: (worldPos: THREE.Vector3) => void;
  onSparkBurst?: (worldPos: THREE.Vector3, count?: number, spread?: number) => void;
}

const LIVERY_TINTS: Record<LiveryId, number> = {
  bumblebee: 0xffffff, // Keep authentic model textures untouched on default swatch!
  crimson: 0xff928a,
  stealth: 0x626a78,
  silver: 0xdce6f2,
  cobalt: 0x8cc2ff,
};

/**
 * Capability-Aware Single-File Transforming GLB Engine.
 * - Preserves 100% authentic Bumblebee B-127 behavior (86-bone `transform_v`, `vehicle_idle01`,
 *   `idle01`, `Bone_mask_026` battle mask + cyan optic glow, `Bone_gun_065` Stinger Plasma Cannon).
 * - Safely loads ANY future transforming or static `.glb` / `.gltf` (Optimus Prime, Megatron,
 *   Decepticons, custom rigs) with automatic clip detection, transform direction detection,
 *   podium/chandelier safe scaling, capability-gated combat features, and leak-free GPU disposal.
 */
export class TransformingGlbRig {
  public readonly root = new THREE.Group();
  public readonly wrapper = new THREE.Group();
  public readonly modelRoot = new THREE.Group();
  public readonly fileName: string;
  public readonly capabilities: TransformingGlbCapabilities;
  public readonly boneCount: number;
  public readonly clipNames: string[];
  public calibratedRobotHeight = 4.15;

  private readonly rawScene: THREE.Group;
  private readonly isOptimusRemaster: boolean;
  private optimusTruckDetails: OptimusTruckDetails | null = null;
  private readonly mixer: THREE.AnimationMixer;
  private readonly vehicleAction: THREE.AnimationAction | null = null;
  private readonly robotIdleAction: THREE.AnimationAction | null = null;
  private readonly transformAction: THREE.AnimationAction | null = null;
  private readonly transformDuration: number = 1.333;
  private transformIsRobotToCar: boolean = true;

  private readonly vehicleLabel: string;
  private readonly robotLabel: string;
  private readonly targetRobotHeight: number;
  private readonly maxVehicleLength: number;
  private readonly extraYawRad: number;

  private readonly bones = new Map<string, THREE.Object3D>();
  private readonly mainMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly mainMaterialBaseColors = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  private readonly originalWireframes = new Map<THREE.Material, boolean>();
  private readonly tfInternalLimbsMeshes: THREE.Object3D[] = [];
  private readonly tfUnderbodyTuckedMeshes: THREE.Object3D[] = [];
  private readonly movieBeeHeroBodyMeshes: THREE.Object3D[] = [];
  private readonly movieBeeHeroHeadMeshes: THREE.Object3D[] = [];
  private readonly camaroXenonMeshes: THREE.Mesh[] = [];
  private readonly camaroTailMeshes: THREE.Mesh[] = [];

  // Grounding & centering offsets measured in both Vehicle (0%) and Robot (100%) poses
  private readonly carOffset = new THREE.Vector3();
  private readonly botOffset = new THREE.Vector3();
  private baseModelYaw = 0;

  // Key skeleton references
  private readonly spineBone: THREE.Object3D | null;
  private readonly spine1Bone: THREE.Object3D | null;
  private readonly neckBone: THREE.Object3D | null;
  private readonly headBone: THREE.Object3D | null;
  private readonly maskBone: THREE.Object3D | null;
  private readonly lClavicle: THREE.Object3D | null;
  private readonly lUpperArm: THREE.Object3D | null;
  private readonly lForearm: THREE.Object3D | null;
  private readonly rClavicle: THREE.Object3D | null;
  private readonly rUpperArm: THREE.Object3D | null;
  private readonly rForearm: THREE.Object3D | null;
  private readonly rHandBone: THREE.Object3D | null;
  private readonly rHandAuxBone: THREE.Object3D | null;
  private readonly gunBone: THREE.Object3D | null;
  private readonly muzzleNode: THREE.Object3D | null;
  private readonly lThigh: THREE.Object3D | null;
  private readonly lCalf: THREE.Object3D | null;
  private readonly lFoot: THREE.Object3D | null;
  private readonly rThigh: THREE.Object3D | null;
  private readonly rCalf: THREE.Object3D | null;
  private readonly rFoot: THREE.Object3D | null;

  // Bind-pose transforms for built-in mask & gun
  private readonly maskBasePos = new THREE.Vector3(0.1126, 0.0213, 0);
  private readonly maskBaseScale = new THREE.Vector3(1, 1, 1);
  private readonly maskFoldStartQuat = new THREE.Quaternion(0.707107, 0.707107, 0, 0);
  private readonly maskDeployedQuat = new THREE.Quaternion(0.707107, 0.707107, 0, 0);
  private readonly maskOpticLight: THREE.PointLight;
  private readonly gunBasePos = new THREE.Vector3(0.193, 0, 0);

  // Attached plasma cannon glow / muzzle FX & world-space projectiles
  private readonly muzzleGlowCore: THREE.Mesh;
  private readonly muzzleFlashMesh: THREE.Mesh;
  private readonly muzzleLight: THREE.PointLight;
  private readonly barrelHaloRing: THREE.Mesh;
  private readonly plasmaBolt: THREE.Mesh;
  private readonly shockRingA: THREE.Mesh;
  private readonly shockRingB: THREE.Mesh;
  private readonly shockMatA: THREE.MeshBasicMaterial;
  private readonly shockMatB: THREE.MeshBasicMaterial;
  private readonly boltVelocity = new THREE.Vector3();
  private readonly boltAimDir = new THREE.Vector3(0, 0, 1);

  // Runtime state
  private maskBlend = 0;
  private blasterBlend = 0;
  private recoil = 0;
  private muzzleFlashLife = 0;
  private boltLife = 0;
  private prevT = 0;
  private yawQuarterTurns = 0;

  // Saved pure-animation snapshots for bones modified procedurally (mask & blaster stance)
  // so Three.js PropertyMixer's constant-track cache (quantized/Meshopt GLBs) never accumulates!
  private readonly proceduralBoneSnapshots: Array<{
    bone: THREE.Object3D;
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    scale: THREE.Vector3;
  }> = [];
  private proceduralBonesDirty = false;

  // Reusable scratch math objects (zero per-frame GC churn)
  private readonly tmpV1 = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpV3 = new THREE.Vector3();
  private readonly tmpQ1 = new THREE.Quaternion();
  private readonly tmpQ2 = new THREE.Quaternion();
  private readonly tmpQ3 = new THREE.Quaternion();
  private readonly tmpQ4 = new THREE.Quaternion();
  private readonly worldX = new THREE.Vector3(1, 0, 0);
  private readonly worldY = new THREE.Vector3(0, 1, 0);
  private readonly worldZ = new THREE.Vector3(0, 0, 1);

  private constructor(
    fileName: string,
    rawScene: THREE.Group,
    animations: THREE.AnimationClip[],
    options: TransformingGlbLoadOptions = {}
  ) {
    this.fileName = fileName;
    this.rawScene = rawScene;
    this.clipNames = animations.map((c) => c.name || 'unnamed');
    this.vehicleLabel = options.vehicleLabel || 'Chế độ Xe';
    this.robotLabel = options.robotLabel || fileName.replace(/\.(glb|gltf)$/i, '');
    this.targetRobotHeight = Math.min(4.48, Math.max(2.6, options.targetRobotHeight ?? 4.15));
    this.maxVehicleLength = Math.min(5.25, Math.max(3.2, options.maxVehicleLength ?? 5.05));
    this.extraYawRad = THREE.MathUtils.degToRad(options.yawOffsetDeg ?? 0);

    const maxAnisotropy = options.maxAnisotropy ?? 8;

    this.root.add(this.wrapper);
    this.wrapper.add(this.modelRoot);
    this.modelRoot.add(this.rawScene);

    // Strip oversized flat floor planes baked into third-party GLBs (skips skinned meshes)
    stripBakedFloorPlanes(this.rawScene);

    // Quick pre-scan to know whether this is the remastered Movie 2007 Bumblebee GLB
    let detectedRemasterLayers = false;
    let boneCounter = 0;
    this.rawScene.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) boneCounter++;
      if (obj.name) {
        this.bones.set(obj.name, obj);
        if (/^(MovieBee_Hero_Body|TF_Internal_Limbs|TF_Underbody_Tucked)/i.test(obj.name)) {
          detectedRemasterLayers = true;
        }
      }
    });
    this.boneCount = boneCounter;
    const isBumblebeeRemaster =
      options.profile === 'bumblebee-remaster' || detectedRemasterLayers;
    const isOptimusRemaster = options.profile === 'optimus-remaster';
    this.isOptimusRemaster = isOptimusRemaster;

    // 1. Clean up meshes, enable anisotropic crispness & tune PBR clearcoat/env intensity
    this.rawScene.traverse((obj) => {
      // Always hide baked AR shadow card; only hide Symbol_DC/AB on Bumblebee remaster so Decepticon GLBs keep chest insignias!
      if (
        isBumblebeeRemaster
          ? /(^shadow$|shadow_arshadow|symbol_dc)/i.test(obj.name)
          : /(^shadow$|shadow_arshadow)/i.test(obj.name)
      ) {
        obj.visible = false;
      }

      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

      const shouldHideByMat = matList.some((m) =>
        isBumblebeeRemaster
          ? /(arshadow|symbol_dc|symbol_ab|symbol_black)/i.test(m?.name || '')
          : /(arshadow)/i.test(m?.name || '')
      );
      if (shouldHideByMat) {
        mesh.visible = false;
        return;
      }

      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        mesh.frustumCulled = false;
      }

      // Track transplanted hero sub-layers (Bumblebee remaster only)
      const nCheck = `${mesh.name} ${mesh.parent?.name || ''}`;
      if (/TF_Underbody_Tucked/i.test(nCheck)) {
        this.tfUnderbodyTuckedMeshes.push(mesh);
        mesh.visible = false;
      } else if (/TF_Internal_Limbs/i.test(nCheck)) {
        this.tfInternalLimbsMeshes.push(mesh);
      } else if (/MovieBee_Hero_Body/i.test(nCheck)) {
        this.movieBeeHeroBodyMeshes.push(mesh);
        mesh.visible = false;
      } else if (/MovieBee_Hero_Head/i.test(nCheck)) {
        this.movieBeeHeroHeadMeshes.push(mesh);
      } else if (/Camaro_XenonLights/i.test(nCheck)) {
        this.camaroXenonMeshes.push(mesh);
      } else if (/Camaro_RedTaillights/i.test(nCheck)) {
        this.camaroTailMeshes.push(mesh);
      }

      for (const mat of matList) {
        if (!mat) continue;
        if ('wireframe' in mat) {
          this.originalWireframes.set(mat, Boolean((mat as THREE.MeshStandardMaterial).wireframe));
        }
        if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const sm = mat as THREE.MeshStandardMaterial;
          const isFixedHardware =
            /CamaroSS_(AlloyRim|TireRubber|BrakeRotor|BremboCaliper|ChevyCap|MirrorGlass|ChromeExhaust|DarkGrille|SmokedHeadlight|XenonHeadlight|RedTaillight)|BattleMask_VisorOptic|MovieBee_Optics|MovieBee_Endo|^(boli|luntai|material|qingtianzhu_nengyuanbao)/i.test(
              sm.name
            );
          if (isBumblebeeRemaster) {
            sm.envMapIntensity = /TireRubber/i.test(sm.name)
              ? 0.55
              : /AlloyRim|BrakeRotor|ChromeExhaust|MirrorGlass/i.test(sm.name)
                ? 1.9
                : 1.55;
          } else if (isOptimusRemaster) {
            sm.envMapIntensity = /^boli$/i.test(sm.name)
              ? 2.35
              : /^(chetou|cheshen|cheshen_0)$/i.test(sm.name)
                ? 1.72
                : /^luntai$/i.test(sm.name)
                  ? 1.45
                  : 1.68;
          } else {
            sm.envMapIntensity = Math.max(sm.envMapIntensity ?? 1, 1.25);
          }

          const phys = sm as THREE.MeshPhysicalMaterial;
          const texSlots = [
            sm.map,
            sm.normalMap,
            sm.roughnessMap,
            sm.metalnessMap,
            sm.aoMap,
            sm.emissiveMap,
            phys.clearcoatMap,
          ];
          for (const tex of texSlots) {
            if (tex) {
              tex.anisotropy = Math.max(tex.anisotropy || 1, maxAnisotropy);
              tex.needsUpdate = true;
            }
          }
          sm.needsUpdate = true;
          if (!isFixedHardware && !this.mainMaterials.includes(sm)) {
            this.mainMaterials.push(sm);
            this.mainMaterialBaseColors.set(sm, sm.color.clone());
          }
        }
      }
    });

    // Validate visible renderable meshes exist AFTER stripping shadow/floor planes
    validateRenderableScene(this.rawScene, 'any', fileName);

    // 2. Resolve key skeleton bones (tolerant of space-vs-underscore GLTFLoader sanitization)
    this.spineBone = this.findBone(/^Bip001[ _]Spine_/i);
    this.spine1Bone = this.findBone(/^Bip001[ _]Spine1/i);
    this.neckBone = this.findBone(/^Bip001[ _]Neck/i);
    this.headBone = this.findBone(/^Bip001[ _]Head/i);
    this.maskBone = this.findBone(/^Bone_mask/i);
    this.lClavicle = this.findBone(/^Bip001[ _]L[ _]Clavicle/i);
    this.lUpperArm = this.findBone(/^Bip001[ _]L[ _]UpperArm/i);
    this.lForearm = this.findBone(/^Bip001[ _]L[ _]Forearm/i);
    this.rClavicle = this.findBone(/^Bip001[ _]R[ _]Clavicle/i);
    this.rUpperArm = this.findBone(/^Bip001[ _]R[ _]UpperArm/i);
    this.rForearm = this.findBone(/^Bip001[ _]R[ _]Forearm/i);
    this.rHandBone = this.findBone(/^Bip001[ _]R[ _]Hand/i);
    this.rHandAuxBone = this.findBone(/^Bone[ _]R[ _]Hand/i);
    this.gunBone = this.findBone(/^Bone_gun/i);
    this.muzzleNode = this.findBone(/^dummy_attack_long/i);
    this.lThigh = this.findBone(/^Bip001[ _]L[ _]Thigh/i);
    this.lCalf = this.findBone(/^Bip001[ _]L[ _]Calf/i);
    this.lFoot = this.findBone(/^Bip001[ _]L[ _]Foot/i);
    this.rThigh = this.findBone(/^Bip001[ _]R[ _]Thigh/i);
    this.rCalf = this.findBone(/^Bip001[ _]R[ _]Calf/i);
    this.rFoot = this.findBone(/^Bip001[ _]R[ _]Foot/i);

    this.maskOpticLight = new THREE.PointLight(0x38d9ff, 0, 1.85, 2.0);
    if (this.maskBone) {
      this.maskBasePos.copy(this.maskBone.position);
      this.maskBaseScale.copy(this.maskBone.scale);
      const baseQ = this.maskBone.quaternion.clone().normalize();
      const foldUp = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -1.08);
      const tiltBack = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.13);
      this.maskFoldStartQuat.copy(foldUp).multiply(baseQ).normalize();
      this.maskDeployedQuat.copy(tiltBack).multiply(baseQ).normalize();

      // Subtle cyan optic light well in front of visor so it casts a gentle combat glow without washing out the yellow nose bridge
      this.maskOpticLight.position.set(0.42, 0.01, 0);
      this.maskBone.add(this.maskOpticLight);
    }
    if (this.gunBone) {
      this.gunBasePos.copy(this.gunBone.position);
    }

    const trackedBones = [
      this.spineBone,
      this.spine1Bone,
      this.neckBone,
      this.headBone,
      this.maskBone,
      this.lClavicle,
      this.lUpperArm,
      this.lForearm,
      this.rClavicle,
      this.rUpperArm,
      this.rForearm,
      this.rHandBone,
      this.rHandAuxBone,
      this.gunBone,
      this.lThigh,
      this.lCalf,
      this.lFoot,
      this.rThigh,
      this.rCalf,
      this.rFoot,
    ];
    const seenBones = new Set<THREE.Object3D>();
    for (const bone of trackedBones) {
      if (!bone || seenBones.has(bone)) continue;
      seenBones.add(bone);
      this.proceduralBoneSnapshots.push({
        bone,
        pos: bone.position.clone(),
        quat: bone.quaternion.clone(),
        scale: bone.scale.clone(),
      });
    }

    // 3. Setup AnimationMixer & intelligently classify clips (`vehicle_idle`, `idle`, `transform`)
    this.mixer = new THREE.AnimationMixer(this.rawScene);

    const patterns = options.clipPatterns;
    let vehicleClip =
      animations.find((c) =>
        (patterns?.vehicleIdle ?? /^(vehicle|car|alt)_?idle|drive/i).test(c.name)
      ) || null;
    let robotIdleClip =
      animations.find((c) =>
        (patterns?.robotIdle ?? /^(robot_?)?idle0?1$|^idle/i).test(c.name)
      ) || null;
    let transformClip =
      animations.find((c) =>
        (
          patterns?.transform ??
          /transform|morph|convert|change[ _-]?(mode|form)|car_?to_?bot|bot_?to_?car/i
        ).test(c.name)
      ) || null;

    // Fallback classification when clip names are generic (e.g. "Take 001", "ArmatureAction", "Animation")
    if (!transformClip && animations.length > 0) {
      const candidate =
        animations.find((c) => c !== vehicleClip && c !== robotIdleClip && c.duration > 0.05) ||
        null;
      if (candidate) {
        const looksLikeIdleOnly = /(idle|breathe|stand|walk|run|loop|turntable)/i.test(candidate.name);
        if (!looksLikeIdleOnly && this.clipShowsTransformationChange(candidate)) {
          transformClip = candidate;
        } else if (!robotIdleClip) {
          robotIdleClip = candidate;
        }
      }
    }

    if (vehicleClip) {
      this.vehicleAction = this.mixer.clipAction(vehicleClip);
      this.vehicleAction.setLoop(THREE.LoopRepeat, Infinity);
      this.vehicleAction.enabled = true;
      this.vehicleAction.setEffectiveWeight(0);
      this.vehicleAction.play();
    }
    if (robotIdleClip) {
      this.robotIdleAction = this.mixer.clipAction(robotIdleClip);
      this.robotIdleAction.setLoop(THREE.LoopRepeat, Infinity);
      this.robotIdleAction.enabled = true;
      this.robotIdleAction.setEffectiveWeight(0);
      this.robotIdleAction.play();
    }
    if (transformClip) {
      this.transformDuration = Math.max(0.01, transformClip.duration);
      this.transformAction = this.mixer.clipAction(transformClip);
      this.transformAction.setLoop(THREE.LoopOnce, 1);
      this.transformAction.clampWhenFinished = true;
      this.transformAction.enabled = true;
      this.transformAction.paused = true;
      this.transformAction.setEffectiveWeight(1);
      this.transformAction.play();

      // Resolve transform direction (`car-to-bot` vs `bot-to-car`)
      const dirPref = options.transformDirection ?? (isBumblebeeRemaster ? 'bot-to-car' : 'auto');
      if (dirPref === 'bot-to-car') {
        this.transformIsRobotToCar = true;
      } else if (dirPref === 'car-to-bot') {
        this.transformIsRobotToCar = false;
      } else {
        this.transformIsRobotToCar = this.autoDetectTransformIsRobotToCar();
      }
    }

    const hasTransformAnimation = Boolean(this.transformAction && this.transformDuration > 0.02);

    // 4. Calibrate scale, facing direction (+Z forward) & exact floor grounding for BOTH Car & Robot!
    const initialPoseT = this.calibrateScaleFacingAndGrounding(
      isBumblebeeRemaster,
      hasTransformAnimation
    );

    // 4b. Mount millimeter-fitted 1987 Freightliner FLA 3D hardware kit directly onto the
    //     calibrated real 0% GLB truck (Bullbar + LED pods, FREIGHTLINER crest, 5 amber roof lights,
    //     twin chrome air horns, West-Coast mirrors, quarter fenders, DOT mudflaps & 4 rear taillights!)
    if (isOptimusRemaster) {
      this.buildOptimusTruckPrecisionKit(initialPoseT);
    }

    this.capabilities = {
      hasTransformAnimation,
      hasBattleMask: Boolean(this.maskBone),
      hasBlaster: Boolean(this.gunBone),
      isBumblebeeRemaster,
      initialPoseT,
    };

    // 5. Attach glowing plasma muzzle core, barrel halo ring & flash right onto `Bone_gun` (only if gunBone exists)
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x5ef2ff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.muzzleGlowCore = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), glowMat);
    this.muzzleGlowCore.visible = false;

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x38dcff,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.barrelHaloRing = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.125, 24), haloMat);
    this.barrelHaloRing.rotation.y = Math.PI / 2;
    this.barrelHaloRing.visible = false;

    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xc2fbff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.muzzleFlashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), flashMat);
    this.muzzleFlashMesh.visible = false;

    this.muzzleLight = new THREE.PointLight(0x4ae8ff, 0, 6.5, 1.8);

    if (this.gunBone) {
      const muzzleMount = new THREE.Group();
      muzzleMount.position.set(0.64, 0, 0);
      muzzleMount.add(this.muzzleGlowCore);
      muzzleMount.add(this.barrelHaloRing);
      muzzleMount.add(this.muzzleFlashMesh);
      muzzleMount.add(this.muzzleLight);
      this.gunBone.add(muzzleMount);
    }

    // 6. World-space Plasma Bolt + Dual Expanding Cyan Shockwave Rings
    const boltGeo = new THREE.CapsuleGeometry(0.085, 0.78, 8, 16);
    boltGeo.rotateX(Math.PI / 2);
    this.plasmaBolt = new THREE.Mesh(
      boltGeo,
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

    this.shockMatA = new THREE.MeshBasicMaterial({
      color: 0x4ae8ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockRingA = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.24, 28), this.shockMatA);
    this.shockRingA.visible = false;
    this.root.add(this.shockRingA);

    this.shockMatB = new THREE.MeshBasicMaterial({
      color: 0xbef9ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockRingB = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.16, 28), this.shockMatB);
    this.shockRingB.visible = false;
    this.root.add(this.shockRingB);

    // Initialize at default pose
    this.applyAnimationWeights(initialPoseT, 0);
    this.prevT = initialPoseT;
  }

  public static async load(
    source: GlbSource,
    optionsOrAniso: number | TransformingGlbLoadOptions = 8,
    onProgressLegacy?: (percent: number) => void
  ): Promise<TransformingGlbRig> {
    const opts: TransformingGlbLoadOptions =
      typeof optionsOrAniso === 'number'
        ? { maxAnisotropy: optionsOrAniso, onProgress: onProgressLegacy }
        : optionsOrAniso;

    const { fileName, gltf } = await loadRawGltfSource(source, opts.onProgress);
    if (!gltf.scene) {
      throw new ModelLoadError(`Mô hình ${fileName} không có scene hợp lệ.`);
    }

    try {
      return new TransformingGlbRig(fileName, gltf.scene, gltf.animations || [], opts);
    } catch (err) {
      disposeObjectTree(gltf.scene);
      throw err;
    }
  }

  private findBone(pattern: RegExp): THREE.Object3D | null {
    for (const [name, obj] of this.bones) {
      if (pattern.test(name)) return obj;
    }
    return null;
  }

  private isVisibleUpToRaw(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      if (cur === this.rawScene) return true;
      cur = cur.parent;
    }
    return true;
  }

  /**
   * Computes a true skinned-mesh world bounding box by sampling vertex positions via
   * SkinnedMesh.applyBoneTransform (Three.js Box3.setFromObject only reads bind-pose bounds!).
   */
  private computeSkinnedWorldBox(): THREE.Box3 {
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const v = new THREE.Vector3();

    this.rawScene.traverse((obj) => {
      if (!this.isVisibleUpToRaw(obj)) return;
      const sm = obj as THREE.SkinnedMesh;
      if (sm.isSkinnedMesh && sm.geometry?.attributes?.position) {
        const posAttr = sm.geometry.attributes.position;
        const step = Math.max(1, Math.floor(posAttr.count / 1400));
        for (let i = 0; i < posAttr.count; i += step) {
          v.fromBufferAttribute(posAttr, i);
          sm.applyBoneTransform(i, v);
          v.applyMatrix4(sm.matrixWorld);
          if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) {
            box.expandByPoint(v);
          }
        }
      } else if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).geometry?.attributes?.position) {
        const mesh = obj as THREE.Mesh;
        const posAttr = mesh.geometry.attributes.position;
        const step = Math.max(1, Math.floor(posAttr.count / 240));
        for (let i = 0; i < posAttr.count; i += step) {
          v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
          if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) {
            box.expandByPoint(v);
          }
        }
      }
    });

    if (box.isEmpty()) {
      box.setFromObject(this.rawScene);
    }
    return box;
  }

  private sampleClipBoundsAt(clip: THREE.AnimationClip, timeSec: number): THREE.Vector3 {
    const tempAction = this.mixer.clipAction(clip);
    tempAction.setLoop(THREE.LoopOnce, 1);
    tempAction.clampWhenFinished = true;
    tempAction.enabled = true;
    tempAction.paused = true;
    tempAction.setEffectiveWeight(1);
    tempAction.play();
    tempAction.time = THREE.MathUtils.clamp(timeSec, 0.0005, Math.max(0.001, clip.duration - 0.0005));
    this.mixer.update(0);
    const size = new THREE.Vector3();
    this.computeSkinnedWorldBox().getSize(size);
    tempAction.stop();
    this.mixer.uncacheAction(clip);
    return size;
  }

  private clipShowsTransformationChange(clip: THREE.AnimationClip): boolean {
    if (clip.duration <= 0.05) return false;
    const s0 = this.sampleClipBoundsAt(clip, 0.001);
    const s1 = this.sampleClipBoundsAt(clip, Math.max(0.002, clip.duration - 0.001));
    const h0 = Math.max(s0.y, 1e-4);
    const h1 = Math.max(s1.y, 1e-4);
    const aspect0 = h0 / Math.max(s0.x, s0.z, 1e-4);
    const aspect1 = h1 / Math.max(s1.x, s1.z, 1e-4);
    const heightRatio = Math.max(h0 / h1, h1 / h0);
    const aspectRatio = Math.max(aspect0 / aspect1, aspect1 / aspect0);
    return heightRatio > 1.24 || aspectRatio > 1.28;
  }

  private autoDetectTransformIsRobotToCar(): boolean {
    if (!this.transformAction) return false;
    this.vehicleAction?.setEffectiveWeight(0);
    this.robotIdleAction?.setEffectiveWeight(0);
    this.transformAction.setEffectiveWeight(1);

    this.transformAction.time = 0.001;
    this.mixer.update(0);
    const sStart = new THREE.Vector3();
    this.computeSkinnedWorldBox().getSize(sStart);

    this.transformAction.time = Math.max(0.002, this.transformDuration - 0.001);
    this.mixer.update(0);
    const sEnd = new THREE.Vector3();
    this.computeSkinnedWorldBox().getSize(sEnd);

    const aspectStart = sStart.y / Math.max(sStart.x, sStart.z, 1e-4);
    const aspectEnd = sEnd.y / Math.max(sEnd.x, sEnd.z, 1e-4);
    return aspectStart > aspectEnd * 1.1 || sStart.y > sEnd.y * 1.15;
  }

  private measureCarAndBotOffsets() {
    if (this.movieBeeHeroBodyMeshes.length > 0 || this.tfInternalLimbsMeshes.length > 0) {
      for (const m of this.movieBeeHeroBodyMeshes) m.visible = false;
      for (const m of this.tfUnderbodyTuckedMeshes) m.visible = false;
      for (const m of this.tfInternalLimbsMeshes) m.visible = true;
    }

    this.applyAnimationWeights(0, 0);
    const savedGunScale = this.gunBone ? this.gunBone.scale.clone() : null;
    if (this.gunBone) this.gunBone.scale.setScalar(0.0005);
    const carBox = this.computeSkinnedWorldBox();
    if (this.gunBone && savedGunScale) this.gunBone.scale.copy(savedGunScale);
    const carCenter = new THREE.Vector3();
    carBox.getCenter(carCenter);
    this.carOffset.set(-carCenter.x, -carBox.min.y, -carCenter.z);

    if (this.movieBeeHeroBodyMeshes.length > 0 || this.tfInternalLimbsMeshes.length > 0) {
      for (const m of this.movieBeeHeroBodyMeshes) m.visible = true;
      for (const m of this.tfInternalLimbsMeshes) m.visible = false;
      for (const m of this.tfUnderbodyTuckedMeshes) m.visible = false;
    }
    this.applyAnimationWeights(1, 0);
    const botBox = this.computeSkinnedWorldBox();
    const botCenter = new THREE.Vector3();
    botBox.getCenter(botCenter);
    this.botOffset.set(-botCenter.x, -botBox.min.y, -botCenter.z);
    const botH = botBox.max.y - botBox.min.y;
    if (Number.isFinite(botH) && botH > 1.0) {
      this.calibratedRobotHeight = botH;
    }

    if (this.movieBeeHeroBodyMeshes.length > 0 || this.tfInternalLimbsMeshes.length > 0) {
      for (const m of this.movieBeeHeroBodyMeshes) m.visible = false;
      for (const m of this.tfUnderbodyTuckedMeshes) m.visible = false;
      for (const m of this.tfInternalLimbsMeshes) m.visible = true;
    }
  }

  private calibrateScaleFacingAndGrounding(
    isBumblebeeRemaster: boolean,
    hasTransformAnimation: boolean
  ): number {
    this.rawScene.scale.setScalar(1);
    this.modelRoot.position.set(0, 0, 0);
    this.modelRoot.rotation.set(0, 0, 0);

    // 1. Measure raw dimensions in Robot (1) & Car (0) poses
    this.applyAnimationWeights(1, 0);
    const rawBotSize = new THREE.Vector3();
    this.computeSkinnedWorldBox().getSize(rawBotSize);

    this.applyAnimationWeights(0, 0);
    const rawCarSize = new THREE.Vector3();
    this.computeSkinnedWorldBox().getSize(rawCarSize);

    let initialPoseT = 0;
    let scale = 1;

    if (isBumblebeeRemaster) {
      // Preserve exact Bumblebee B-127 calibrated scale!
      scale = this.targetRobotHeight / Math.max(rawBotSize.y, 0.5);
      initialPoseT = 0;
    } else if (hasTransformAnimation) {
      const scaleByBot = this.targetRobotHeight / Math.max(rawBotSize.y, 0.2);
      const carMaxXZ = Math.max(rawCarSize.x, rawCarSize.z, 0.2);
      const scaleByCar = this.maxVehicleLength / carMaxXZ;
      scale = Math.min(scaleByBot, scaleByCar);
      initialPoseT = 0;
    } else {
      // Static or idle-only GLB: classify car-like vs tall robot-like proportions
      const maxXZ = Math.max(rawBotSize.x, rawBotSize.z, 0.001);
      const isVehicleShape = rawBotSize.y < maxXZ * 0.68;
      if (isVehicleShape) {
        scale = Math.min(4.75 / maxXZ, 2.8 / Math.max(rawBotSize.y, 0.2));
        initialPoseT = 0;
      } else {
        scale = Math.min(
          this.targetRobotHeight / Math.max(rawBotSize.y, 0.2),
          this.maxVehicleLength / maxXZ
        );
        initialPoseT = 1;
      }
    }

    if (!Number.isFinite(scale) || scale <= 0) {
      throw new ModelLoadError(`Mô hình ${this.fileName} có tỷ lệ kích thước không hợp lệ.`);
    }
    this.rawScene.scale.setScalar(scale);

    // 2. Align facing direction (+Z forward)
    this.applyAnimationWeights(initialPoseT, 0);
    this.root.updateMatrixWorld(true);
    const frontBumper = this.findBone(/^Bone_frontbumper/i);
    const rearBumperL = this.findBone(/^Bone_rearbumper_L/i);
    const rearBumperR = this.findBone(/^Bone_rearbumper_R/i);

    let autoYaw = 0;
    if (frontBumper && (rearBumperL || rearBumperR)) {
      const fPos = frontBumper.getWorldPosition(new THREE.Vector3());
      const rPos = new THREE.Vector3();
      if (rearBumperL && rearBumperR) {
        rPos
          .copy(rearBumperL.getWorldPosition(new THREE.Vector3()))
          .add(rearBumperR.getWorldPosition(new THREE.Vector3()))
          .multiplyScalar(0.5);
      } else {
        (rearBumperL || rearBumperR)!.getWorldPosition(rPos);
      }
      const fwd = fPos.sub(rPos);
      fwd.y = 0;
      if (fwd.lengthSq() > 0.001) {
        const rawAngle = Math.atan2(fwd.x, fwd.z);
        const snappedAngle = Math.round(rawAngle / (Math.PI / 2)) * (Math.PI / 2);
        autoYaw = -snappedAngle;
      }
    } else if (initialPoseT === 0 && rawCarSize.x > rawCarSize.z * 1.18) {
      // Vehicle long axis is along X -> rotate 90 deg so vehicle points along stage +Z
      autoYaw = Math.PI / 2;
    }

    this.baseModelYaw = autoYaw + this.extraYawRad;
    this.modelRoot.rotation.y = this.baseModelYaw;

    // 3. Measure exact Vehicle (0%) & Robot (100%) floor grounding offsets
    this.measureCarAndBotOffsets();
    return initialPoseT;
  }

  private buildOptimusTruckPrecisionKit(initialPoseT: number) {
    this.applyAnimationWeights(0, 0);
    this.modelRoot.position.copy(this.carOffset);
    this.modelRoot.rotation.y = this.baseModelYaw;
    this.root.updateMatrixWorld(true);

    const invWrapper = this.wrapper.matrixWorld.clone().invert();
    const v = new THREE.Vector3();

    const sampleVertices = (mesh: THREE.Mesh, targetCount: number, cb: (pt: THREE.Vector3) => void) => {
      const posAttr = mesh.geometry?.attributes?.position;
      if (!posAttr) return;
      const sm = mesh as THREE.SkinnedMesh;
      const step = Math.max(1, Math.floor(posAttr.count / targetCount));
      for (let i = 0; i < posAttr.count; i += step) {
        v.fromBufferAttribute(posAttr, i);
        if (sm.isSkinnedMesh) sm.applyBoneTransform(i, v);
        v.applyMatrix4(mesh.matrixWorld).applyMatrix4(invWrapper);
        if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) {
          cb(v);
        }
      }
    };

    const frontGlassBox = new THREE.Box3();
    const sideGlassBox = new THREE.Box3();
    const chetouPts: THREE.Vector3[] = [];
    const cheshenPts: THREE.Vector3[] = [];
    const wheelList: Array<{ cx: number; cy: number; cz: number; r: number; outerX: number }> = [];

    this.rawScene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh || !this.isVisibleUpToRaw(obj)) return;
      const mesh = obj as THREE.Mesh;
      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const matNames = matList.map((m) => m?.name || '');

      if (matNames.includes('boli')) {
        const isSide = /boli04|boli007/i.test(mesh.name);
        sampleVertices(mesh, 400, (pt) => {
          if (isSide) sideGlassBox.expandByPoint(pt);
          else frontGlassBox.expandByPoint(pt);
        });
      }
      if (matNames.includes('chetou')) {
        sampleVertices(mesh, 360, (pt) => {
          chetouPts.push(pt.clone());
        });
      }
      if (matNames.includes('cheshen') || matNames.includes('cheshen_0')) {
        sampleVertices(mesh, 360, (pt) => {
          cheshenPts.push(pt.clone());
        });
      }
      if (matNames.includes('luntai')) {
        const wb = new THREE.Box3();
        sampleVertices(mesh, 400, (pt) => wb.expandByPoint(pt));
        if (!wb.isEmpty()) {
          const wc = new THREE.Vector3();
          const ws = new THREE.Vector3();
          wb.getCenter(wc);
          wb.getSize(ws);
          const outerX = Math.max(Math.abs(wb.min.x), Math.abs(wb.max.x));
          wheelList.push({
            cx: wc.x,
            cy: wc.y,
            cz: wc.z,
            r: Math.max(ws.y, ws.z) * 0.5,
            outerX,
          });
        }
      }
    });

    if (frontGlassBox.isEmpty() || chetouPts.length === 0 || wheelList.length === 0) return;

    // Cluster wheels into 3 axles sorted front (+Z) -> middle -> rear (-Z)
    const axles: Array<typeof wheelList> = [];
    for (const w of wheelList) {
      let bucket = axles.find((b) => Math.abs(b[0].cz - w.cz) < 0.38);
      if (!bucket) {
        bucket = [];
        axles.push(bucket);
      }
      bucket.push(w);
    }
    axles.sort((a, b) => b[0].cz - a[0].cz);
    const axleStats = (bucket: typeof wheelList) => {
      const n = bucket.length;
      return {
        z: bucket.reduce((s, w) => s + w.cz, 0) / n,
        y: bucket.reduce((s, w) => s + w.cy, 0) / n,
        r: bucket.reduce((s, w) => s + w.r, 0) / n,
        outerX: Math.max(...bucket.map((w) => w.outerX)),
      };
    };

    const frontAxle = axleStats(axles[0]);
    const midAxle = axleStats(axles[Math.min(1, axles.length - 1)]);
    const rearAxle = axleStats(axles[axles.length - 1]);

    const cabCenterX = (frontGlassBox.min.x + frontGlassBox.max.x) * 0.5;
    const frontGlassHalfW = (frontGlassBox.max.x - frontGlassBox.min.x) * 0.5;
    const sideBackZ = sideGlassBox.isEmpty() ? frontGlassBox.min.z - 0.55 : sideGlassBox.min.z;
    const sideFrontZ = sideGlassBox.isEmpty() ? frontGlassBox.max.z - 0.12 : sideGlassBox.max.z;
    const sideMinY = sideGlassBox.isEmpty() ? frontGlassBox.min.y : sideGlassBox.min.y;
    const sideMaxY = sideGlassBox.isEmpty() ? frontGlassBox.max.y : sideGlassBox.max.y;

    // Exact outer red cab body half-width (flush with side door windows, immune to mirror stubs/stacks!)
    const cabBodyHalfW = sideGlassBox.isEmpty()
      ? frontGlassHalfW + 0.1
      : Math.max(Math.abs(sideGlassBox.min.x - cabCenterX), Math.abs(sideGlassBox.max.x - cabCenterX)) + 0.022;

    // Measure cab roof top Y strictly inside front half of cab (excludes rear exhaust smokestacks!)
    let cabRoofY = frontGlassBox.max.y + 0.12;
    let bumperFrontZ = frontGlassBox.max.z + 0.04;
    let grilleFrontZ = frontGlassBox.max.z;
    let bumperBottomY = frontAxle.y - frontAxle.r * 0.38;

    let maxRoofFound = -Infinity;
    let maxBumperZ = -Infinity;
    let maxGrilleZ = -Infinity;
    for (const pt of chetouPts) {
      if (
        pt.z >= sideBackZ &&
        Math.abs(pt.x - cabCenterX) <= cabBodyHalfW * 0.96 &&
        pt.y <= frontGlassBox.max.y + 0.28
      ) {
        if (pt.y > maxRoofFound) maxRoofFound = pt.y;
      }
      if (pt.y <= frontGlassBox.min.y - 0.35 && Math.abs(pt.x - cabCenterX) <= cabBodyHalfW * 1.05) {
        if (pt.z > maxBumperZ) maxBumperZ = pt.z;
      }
      if (
        pt.y >= frontGlassBox.min.y - 0.35 &&
        pt.y <= frontGlassBox.min.y - 0.02 &&
        Math.abs(pt.x - cabCenterX) <= cabBodyHalfW * 0.5
      ) {
        if (pt.z > maxGrilleZ) maxGrilleZ = pt.z;
      }
    }
    if (Number.isFinite(maxRoofFound) && maxRoofFound > frontGlassBox.max.y) cabRoofY = maxRoofFound;
    if (Number.isFinite(maxBumperZ)) bumperFrontZ = maxBumperZ;
    if (Number.isFinite(maxGrilleZ)) grilleFrontZ = maxGrilleZ;

    let minBumperY = Infinity;
    for (const pt of chetouPts) {
      if (pt.z >= bumperFrontZ - 0.18 && Math.abs(pt.x - cabCenterX) <= cabBodyHalfW * 1.02) {
        if (pt.y < minBumperY) minBumperY = pt.y;
      }
    }
    if (Number.isFinite(minBumperY) && minBumperY > 0.08) bumperBottomY = minBumperY;

    // Rear blue chassis end measurements
    let chassisRearZ = rearAxle.z - rearAxle.r - 0.06;
    let chassisRearTopY = rearAxle.y + rearAxle.r * 0.85;
    let chassisRearMinY = rearAxle.y;
    let chassisRearHalfW = rearAxle.outerX - 0.04;

    if (cheshenPts.length > 0) {
      let minZ = Infinity;
      for (const pt of cheshenPts) {
        if (pt.z < minZ) minZ = pt.z;
      }
      if (Number.isFinite(minZ)) chassisRearZ = minZ;

      let maxTopY = -Infinity;
      let minRearY = Infinity;
      let maxAbsX = 0;
      for (const pt of cheshenPts) {
        if (pt.z <= chassisRearZ + 0.28) {
          if (pt.y > maxTopY) maxTopY = pt.y;
          if (pt.y < minRearY) minRearY = pt.y;
          const ax = Math.abs(pt.x - cabCenterX);
          if (ax > maxAbsX) maxAbsX = ax;
        }
      }
      if (Number.isFinite(maxTopY)) chassisRearTopY = maxTopY;
      if (Number.isFinite(minRearY)) chassisRearMinY = minRearY;
      if (maxAbsX > 0.2) chassisRearHalfW = maxAbsX;
    }

    const metrics: OptimusTruckMetrics = {
      cabRoofY,
      cabBodyHalfW,
      cabCenterX,
      bumperFrontZ,
      bumperBottomY,
      grilleFrontZ,
      frontGlassMinY: frontGlassBox.min.y,
      frontGlassMaxY: frontGlassBox.max.y,
      frontGlassFrontZ: frontGlassBox.max.z,
      frontGlassHalfW,
      sideGlassMinY: sideMinY,
      sideGlassMaxY: sideMaxY,
      sideGlassFrontZ: sideFrontZ,
      sideGlassBackZ: sideBackZ,
      frontWheelZ: frontAxle.z,
      frontWheelY: frontAxle.y,
      frontWheelR: frontAxle.r,
      midWheelZ: midAxle.z,
      midWheelY: midAxle.y,
      midWheelR: midAxle.r,
      rearWheelZ: rearAxle.z,
      rearWheelY: rearAxle.y,
      rearWheelR: rearAxle.r,
      rearTrackHalfX: rearAxle.outerX,
      chassisRearZ,
      chassisRearTopY,
      chassisRearHalfW,
      chassisRearMinY,
    };

    // Expose rounded calibration metrics on DOM attribute for zero-JS-eval verification
    if (typeof document !== 'undefined' && document.body) {
      const compact: Record<string, number> = {};
      for (const [k, val] of Object.entries(metrics)) {
        compact[k] = Number((val as number).toFixed(3));
      }
      document.body.dataset.optimusMetrics = JSON.stringify(compact);
    }

    this.optimusTruckDetails = new OptimusTruckDetails(metrics);
    this.wrapper.add(this.optimusTruckDetails.root);
    this.optimusTruckDetails.update(initialPoseT, 0);
  }

  public isTransformReversed(): boolean {
    return this.transformIsRobotToCar;
  }

  public setReverseTransform(reversed: boolean) {
    if (!this.transformAction || this.transformIsRobotToCar === reversed) return;
    this.restoreProceduralBones();
    this.transformIsRobotToCar = reversed;
    this.modelRoot.position.set(0, 0, 0);
    this.measureCarAndBotOffsets();
    this.applyAnimationWeights(this.prevT, 0);
  }

  private snapshotProceduralBones() {
    for (const s of this.proceduralBoneSnapshots) {
      s.pos.copy(s.bone.position);
      s.quat.copy(s.bone.quaternion);
      s.scale.copy(s.bone.scale);
    }
  }

  private restoreProceduralBones() {
    if (!this.proceduralBonesDirty) return;
    for (const s of this.proceduralBoneSnapshots) {
      s.bone.position.copy(s.pos);
      s.bone.quaternion.copy(s.quat);
      s.bone.scale.copy(s.scale);
    }
    this.proceduralBonesDirty = false;
  }

  private applyAnimationWeights(t: number, dt: number) {
    const tc = clamp01(t);

    if (this.transformAction) {
      const rawTime = this.transformIsRobotToCar
        ? (1 - tc) * this.transformDuration
        : tc * this.transformDuration;
      const clampedTime = THREE.MathUtils.clamp(rawTime, 0.0005, this.transformDuration - 0.0005);

      if (tc <= 0.01 && this.vehicleAction) {
        this.vehicleAction.setEffectiveWeight(1);
        this.transformAction.setEffectiveWeight(0);
        this.robotIdleAction?.setEffectiveWeight(0);
      } else if (tc < 0.045 && this.vehicleAction) {
        const w = clamp01((tc - 0.01) / 0.035);
        this.vehicleAction.setEffectiveWeight(1 - w);
        this.transformAction.setEffectiveWeight(w);
        this.transformAction.time = clampedTime;
        this.robotIdleAction?.setEffectiveWeight(0);
      } else if (tc >= 0.99 && this.robotIdleAction) {
        this.robotIdleAction.setEffectiveWeight(1);
        this.transformAction.setEffectiveWeight(0);
        this.vehicleAction?.setEffectiveWeight(0);
      } else if (tc > 0.955 && this.robotIdleAction) {
        const w = clamp01((0.99 - tc) / 0.035);
        this.robotIdleAction.setEffectiveWeight(1 - w);
        this.transformAction.setEffectiveWeight(w);
        this.transformAction.time = clampedTime;
        this.vehicleAction?.setEffectiveWeight(0);
      } else {
        this.vehicleAction?.setEffectiveWeight(0);
        this.robotIdleAction?.setEffectiveWeight(0);
        this.transformAction.setEffectiveWeight(1);
        this.transformAction.time = clampedTime;
      }
    } else if (this.robotIdleAction) {
      this.robotIdleAction.setEffectiveWeight(1);
      this.vehicleAction?.setEffectiveWeight(0);
    } else if (this.vehicleAction) {
      this.vehicleAction.setEffectiveWeight(1);
    }

    this.mixer.update(dt);
  }

  private rotateBoneWorldAxis(
    bone: THREE.Object3D | null,
    worldAxis: THREE.Vector3,
    angleRad: number
  ) {
    if (!bone || !bone.parent || Math.abs(angleRad) < 1e-5) return;
    bone.parent.updateWorldMatrix(true, false);
    const parentWorldQ = this.tmpQ1;
    bone.parent.getWorldQuaternion(parentWorldQ);

    const curWorldQ = this.tmpQ2.copy(parentWorldQ).multiply(bone.quaternion);
    const deltaWorldQ = this.tmpQ3.setFromAxisAngle(worldAxis, angleRad);
    const newWorldQ = deltaWorldQ.multiply(curWorldQ);

    bone.quaternion.copy(parentWorldQ).invert().multiply(newWorldQ);
  }

  private aimBoneLocalXToWorldDir(
    bone: THREE.Object3D | null,
    targetWorldDir: THREE.Vector3,
    weight: number
  ) {
    if (!bone || !bone.parent || weight <= 0.001) return;
    bone.parent.updateWorldMatrix(true, false);
    const parentWorldQ = this.tmpQ1;
    bone.parent.getWorldQuaternion(parentWorldQ);

    const curWorldQ = this.tmpQ2.copy(parentWorldQ).multiply(bone.quaternion);
    const curDirX = this.tmpV1.set(1, 0, 0).applyQuaternion(curWorldQ).normalize();
    const desiredDir = this.tmpV2.copy(targetWorldDir).normalize();

    const alignQ = this.tmpQ3.setFromUnitVectors(curDirX, desiredDir);
    const targetWorldQ = this.tmpQ4.copy(alignQ).multiply(curWorldQ);

    curWorldQ.slerp(targetWorldQ, clamp01(weight));
    bone.quaternion.copy(parentWorldQ).invert().multiply(curWorldQ);
  }

  public rotate90() {
    this.yawQuarterTurns = (this.yawQuarterTurns + 1) % 4;
    this.wrapper.rotation.y = this.yawQuarterTurns * (Math.PI / 2);
  }

  public setLivery(id: LiveryId) {
    const tint = LIVERY_TINTS[id] ?? 0xffffff;
    const tintColor = new THREE.Color(tint);
    for (const mat of this.mainMaterials) {
      const orig = this.mainMaterialBaseColors.get(mat);
      if (orig) {
        if (id === 'bumblebee') {
          mat.color.copy(orig);
        } else if (this.capabilities.isBumblebeeRemaster && !mat.map) {
          const liverySolid: Record<LiveryId, number> = {
            bumblebee: 0xf7cf12,
            crimson: 0xd62424,
            stealth: 0x252a33,
            silver: 0xd4dde8,
            cobalt: 0x2568dc,
          };
          mat.color.setHex(liverySolid[id] ?? 0xf7cf12);
        } else {
          mat.color.copy(orig).multiply(tintColor);
        }
      } else {
        mat.color.setHex(tint);
      }
    }
  }

  public setAccentColor(hex: number) {
    (this.muzzleGlowCore.material as THREE.MeshBasicMaterial).color.setHex(hex);
    (this.barrelHaloRing.material as THREE.MeshBasicMaterial).color.setHex(hex);
    this.muzzleLight.color.setHex(hex);
    this.maskOpticLight.color.setHex(hex);
    this.shockMatA.color.setHex(hex);
  }

  public setScanMode(enabled: boolean) {
    this.optimusTruckDetails?.setScanMode(enabled);
    this.originalWireframes.forEach((origWire, mat) => {
      if ('wireframe' in mat) {
        (mat as THREE.MeshStandardMaterial).wireframe = enabled ? true : origWire;
        mat.needsUpdate = true;
      }
    });
  }

  public getPhaseLabel(t: number): string {
    if (!this.capabilities.hasTransformAnimation) {
      return this.capabilities.initialPoseT > 0.5
        ? `${this.robotLabel} · Trưng bày Robot 3D`
        : `${this.vehicleLabel} · Trưng bày 3D`;
    }
    if (this.isOptimusRemaster) {
      if (t <= 0.015) return `Chế độ Xe · ${this.vehicleLabel}`;
      if (t < 0.28) return 'Nhịp 1 · Tách đầu kéo Freightliner, gập gương & chẻ khung gầm xanh';
      if (t < 0.56) return 'Nhịp 2 · Nâng ca-bin, xoay trục bánh đôi Alcoa thành chân & lộ lõi Matrix';
      if (t < 0.85) return 'Nhịp 3 · Khóa giáp ngực, đẩy ống xả vai & đùi titan';
      if (t < 0.985) return 'Nhịp 4 · Đóng kính ngực, nâng đầu & ổn định trọng tâm';
      return `Chế độ Robot · ${this.robotLabel}`;
    }
    if (t <= 0.015) return `Chế độ Xe · ${this.vehicleLabel}`;
    if (t < 0.28) return 'Nhịp 1 · Tách chốt thân xe, bung khớp & khung gầm';
    if (t < 0.56) return 'Nhịp 2 · Xoay khung sườn, gập vỏ giáp & đẩy chân cơ khí';
    if (t < 0.85) return 'Nhịp 3 · Đứng vươn cao, khóa giáp ngực & vai';
    if (t < 0.985) return 'Nhịp 4 · Khóa chốt đầu, ổn định trọng tâm & giáp lưng';
    return `Chế độ Robot · ${this.robotLabel}`;
  }

  public fireBlaster(): THREE.Vector3 {
    if (!this.capabilities.hasBlaster) {
      return new THREE.Vector3(0, 2.2, 0.8);
    }

    this.recoil = 1.0;
    this.muzzleFlashLife = 0.22;
    this.boltLife = 0.56;

    const origin = new THREE.Vector3(0.85, 2.75, 1.35);
    const aimDir = new THREE.Vector3(0.06, 0.04, 1.0).normalize();

    this.root.updateMatrixWorld(true);
    if (this.muzzleNode) {
      this.muzzleNode.getWorldPosition(origin);
    } else if (this.gunBone) {
      this.muzzleGlowCore.getWorldPosition(origin);
    }
    if (this.gunBone) {
      aimDir.set(1, 0, 0).transformDirection(this.gunBone.matrixWorld).normalize();
    }

    this.boltAimDir.copy(aimDir);
    this.boltVelocity.copy(aimDir).multiplyScalar(32.0);

    this.plasmaBolt.visible = true;
    this.plasmaBolt.position.copy(origin);
    this.plasmaBolt.lookAt(origin.clone().add(aimDir));

    this.shockRingA.visible = true;
    this.shockRingA.position.copy(origin);
    this.shockRingA.lookAt(origin.clone().add(aimDir));
    this.shockRingA.scale.setScalar(0.5);
    this.shockMatA.opacity = 0.92;

    this.shockRingB.visible = true;
    this.shockRingB.position.copy(origin).addScaledVector(aimDir, 0.22);
    this.shockRingB.lookAt(origin.clone().add(aimDir));
    this.shockRingB.scale.setScalar(0.35);
    this.shockMatB.opacity = 0.96;

    return origin;
  }

  public update(opts: TransformingGlbUpdateOptions) {
    const { t, dt, elapsed, battleMask, blasterMode, sparksEnabled, onFootImpact, onSparkBurst } =
      opts;

    // 0. Restore pure animation-evaluated transforms before mixer.update(dt) so Three.js
    //    PropertyMixer's constant-track cache never accumulates procedural bone edits!
    this.restoreProceduralBones();

    // 1. Evaluate artist-keyframed animation (`vehicle_idle`, `transform`, `idle`)
    this.applyAnimationWeights(t, dt);

    // Capture fresh pure animation transforms before applying procedural mask & blaster overrides
    this.snapshotProceduralBones();

    // 1b. Bumblebee remaster hero-layer swap & Camaro Xenon lights (only active when those meshes exist)
    if (
      this.movieBeeHeroBodyMeshes.length > 0 ||
      this.tfInternalLimbsMeshes.length > 0 ||
      this.tfUnderbodyTuckedMeshes.length > 0 ||
      this.movieBeeHeroHeadMeshes.length > 0
    ) {
      const showMovieHeroLimbs = t >= 0.42;
      for (const m of this.movieBeeHeroBodyMeshes) m.visible = showMovieHeroLimbs;
      for (const m of this.tfInternalLimbsMeshes) m.visible = !showMovieHeroLimbs;
      for (const m of this.tfUnderbodyTuckedMeshes) m.visible = t > 0.04 && !showMovieHeroLimbs;
      for (const m of this.movieBeeHeroHeadMeshes) m.visible = t > 0.12;
    }

    if (this.camaroXenonMeshes.length > 0) {
      const headIntensity =
        THREE.MathUtils.lerp(1.45, 1.85, clamp01(t)) + Math.sin(elapsed * 2.4) * 0.08;
      for (const m of this.camaroXenonMeshes) {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && 'emissiveIntensity' in mat) mat.emissiveIntensity = headIntensity;
      }
    }
    if (this.camaroTailMeshes.length > 0) {
      const tailIntensity = THREE.MathUtils.lerp(2.6, 0.45, clamp01(t));
      for (const m of this.camaroTailMeshes) {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && 'emissiveIntensity' in mat) mat.emissiveIntensity = tailIntensity;
      }
    }

    if (this.optimusTruckDetails) {
      this.optimusTruckDetails.update(t, elapsed);
    }

    // 2. Smoothly keep tires (t=0) and feet (t=1) grounded cleanly on y = 0.00.
    //    Only apply Bumblebee's +0.44 rad boxer idle counter-yaw on Bumblebee remaster!
    const groundBlend = this.capabilities.hasTransformAnimation
      ? easeInOutCubic(clamp01(t))
      : this.capabilities.initialPoseT;
    this.modelRoot.position.lerpVectors(this.carOffset, this.botOffset, groundBlend);
    if (this.capabilities.isBumblebeeRemaster) {
      const botFaceForward = easeInOutCubic(clamp01((t - 0.58) / 0.42));
      this.modelRoot.rotation.y = this.baseModelYaw + botFaceForward * 0.44;
    } else {
      this.modelRoot.rotation.y = this.baseModelYaw;
    }

    // 3. Emit localized steel-on-steel transformation sparks & ground impact thumps
    if (sparksEnabled && this.capabilities.hasTransformAnimation) {
      if ((this.prevT < 0.2 && t >= 0.2) || (this.prevT > 0.2 && t <= 0.2)) {
        onSparkBurst?.(new THREE.Vector3(-0.92, 0.72, 0.55), 28, 3.4);
        onSparkBurst?.(new THREE.Vector3(0.92, 0.72, 0.55), 28, 3.4);
      }
      if ((this.prevT < 0.42 && t >= 0.42) || (this.prevT > 0.42 && t <= 0.42)) {
        onSparkBurst?.(new THREE.Vector3(0, 1.35, 0.2), 34, 4.0);
      }
      if ((this.prevT < 0.58 && t >= 0.58) || (this.prevT > 0.58 && t <= 0.58)) {
        onFootImpact?.(new THREE.Vector3(0, 0.08, 0.15));
      }
      if ((this.prevT < 0.84 && t >= 0.84) || (this.prevT > 0.84 && t <= 0.84)) {
        onSparkBurst?.(new THREE.Vector3(0, 2.65, 0.28), 26, 2.8);
      }
    }
    this.prevT = t;

    // 4. Built-in Battle Mask (`Bone_mask_026`) — exact Bumblebee deployment + optic glow preserved!
    const maskTarget = this.capabilities.hasBattleMask && battleMask && t > 0.88 ? 1 : 0;
    this.maskBlend += (maskTarget - this.maskBlend) * Math.min(1, dt * 8.5);
    if (this.maskBone) {
      if (this.maskBlend > 0.002) {
        const m = clamp01(this.maskBlend);
        const foldP = easeInOutCubic(clamp01(m / 0.72));
        const clampP = easeInOutCubic(clamp01((m - 0.62) / 0.38));

        if (this.capabilities.isBumblebeeRemaster) {
          const lockAdvance = Math.sin(clampP * Math.PI) * 0.018;
          this.maskBone.quaternion.copy(this.maskFoldStartQuat).slerp(this.maskDeployedQuat, foldP);
          this.maskBone.position.set(
            THREE.MathUtils.lerp(0.21, 0.104, foldP),
            THREE.MathUtils.lerp(-0.048, -0.032, foldP) + lockAdvance,
            0
          );
          const sPop = THREE.MathUtils.lerp(0.22, 1.0, Math.min(1.015, easeOutBack(foldP)));
          this.maskBone.scale.set(1.38 * sPop, 0.9 * sPop, 1.25 * sPop);
        } else {
          const sPop = THREE.MathUtils.lerp(0.05, 1.0, Math.min(1.015, easeOutBack(foldP)));
          this.maskBone.position.copy(this.maskBasePos);
          this.maskBone.scale.copy(this.maskBaseScale).multiplyScalar(sPop);
        }

        const flare = Math.sin(clampP * Math.PI) * 0.55;
        const idlePulse = 0.88 + Math.sin(elapsed * 3.2) * 0.12;
        this.maskOpticLight.intensity = clampP > 0.02 ? 0.26 * clampP * idlePulse + flare : 0;
      } else {
        this.maskBone.scale.setScalar(0.001);
        this.maskOpticLight.intensity = 0;
      }
    }

    // 5. Built-in Arm Cannon (`Bone_gun_065`) + Full-Body Combat Attack Stance (ONLY if gunBone exists!)
    const blasterTarget = this.capabilities.hasBlaster && blasterMode && t > 0.88 ? 1 : 0;
    this.blasterBlend += (blasterTarget - this.blasterBlend) * Math.min(1, dt * 8.5);
    this.recoil = Math.max(0, this.recoil - dt * 5.2);
    this.muzzleFlashLife = Math.max(0, this.muzzleFlashLife - dt);

    const b = clamp01(this.blasterBlend);
    const bPose = easeInOutCubic(b);

    if (this.capabilities.hasBlaster && b > 0.002) {
      this.modelRoot.position.y -= bPose * 0.14;

      const recoilKick = this.recoil * 0.16;
      this.rotateBoneWorldAxis(this.spineBone, this.worldY, bPose * 0.14 - recoilKick * 0.3);
      this.rotateBoneWorldAxis(this.spineBone, this.worldX, bPose * 0.08 - recoilKick * 0.25);
      this.rotateBoneWorldAxis(this.spine1Bone, this.worldY, bPose * 0.16 - recoilKick * 0.35);
      this.rotateBoneWorldAxis(this.spine1Bone, this.worldX, bPose * 0.07 - recoilKick * 0.28);

      this.rotateBoneWorldAxis(this.neckBone, this.worldY, -bPose * 0.12);
      this.rotateBoneWorldAxis(this.headBone, this.worldY, -bPose * 0.14);
      this.rotateBoneWorldAxis(this.headBone, this.worldX, -bPose * 0.1);

      this.rotateBoneWorldAxis(this.lThigh, this.worldZ, bPose * 0.13);
      this.rotateBoneWorldAxis(this.lThigh, this.worldX, -bPose * 0.2);
      this.rotateBoneWorldAxis(this.lCalf, this.worldX, bPose * 0.28);
      this.rotateBoneWorldAxis(this.lFoot, this.worldX, -bPose * 0.08);

      this.rotateBoneWorldAxis(this.rThigh, this.worldZ, -bPose * 0.15);
      this.rotateBoneWorldAxis(this.rThigh, this.worldX, bPose * 0.16);
      this.rotateBoneWorldAxis(this.rCalf, this.worldX, bPose * 0.2);
      this.rotateBoneWorldAxis(this.rFoot, this.worldX, -bPose * 0.22);

      const leftGuardDir = this.tmpV3
        .set(0.76, -0.48, 0.44)
        .normalize()
        .applyQuaternion(this.wrapper.quaternion);
      this.aimBoneLocalXToWorldDir(this.lUpperArm, leftGuardDir, bPose * 0.82);
      const leftForearmDir = this.tmpV3
        .set(0.32, 0.36, 0.87)
        .normalize()
        .applyQuaternion(this.wrapper.quaternion);
      this.aimBoneLocalXToWorldDir(this.lForearm, leftForearmDir, bPose * 0.88);

      const aimSwayX = Math.sin(elapsed * 1.45) * 0.035;
      const aimSwayY = Math.cos(elapsed * 1.1) * 0.025 + this.recoil * 0.18;
      const forwardAim = this.tmpV3
        .set(0.14 + aimSwayX, 0.08 + aimSwayY, 1.0)
        .normalize()
        .applyQuaternion(this.wrapper.quaternion);

      this.rotateBoneWorldAxis(this.rClavicle, this.worldZ, -bPose * 0.14);
      this.aimBoneLocalXToWorldDir(this.rUpperArm, forwardAim, bPose * 0.95);
      this.aimBoneLocalXToWorldDir(this.rForearm, forwardAim, bPose);

      const handRetract = clamp01(b * 1.65);
      const handScale = THREE.MathUtils.lerp(1.0, 0.01, easeInOutCubic(handRetract));
      if (this.rHandBone) this.rHandBone.scale.setScalar(handScale);
      if (this.rHandAuxBone) this.rHandAuxBone.scale.setScalar(handScale);

      const gunDeploy = clamp01((b - 0.15) / 0.85);
      const gunScale = THREE.MathUtils.lerp(0.097, 1.08, Math.min(1.05, easeOutBack(gunDeploy)));
      if (this.gunBone) {
        this.gunBone.scale.setScalar(gunScale);
        this.gunBone.position.set(
          this.gunBasePos.x - this.recoil * 0.14,
          this.gunBasePos.y,
          this.gunBasePos.z
        );
      }

      const chargeVisible = gunDeploy > 0.35;
      const pulse = 0.88 + Math.sin(elapsed * 14) * 0.14;
      this.muzzleGlowCore.visible = chargeVisible;
      this.muzzleGlowCore.scale.setScalar((0.75 + gunDeploy * 0.45) * pulse + this.recoil * 0.65);

      this.barrelHaloRing.visible = chargeVisible;
      this.barrelHaloRing.scale.setScalar(
        0.85 + Math.sin(elapsed * 10) * 0.14 + this.recoil * 0.45
      );
      this.barrelHaloRing.rotation.x = elapsed * 3.5;

      this.muzzleLight.intensity = chargeVisible ? 3.2 * gunDeploy * pulse + this.recoil * 9.5 : 0;

      if (this.muzzleFlashLife > 0) {
        const fp = this.muzzleFlashLife / 0.22;
        this.muzzleFlashMesh.visible = true;
        this.muzzleFlashMesh.scale.setScalar(0.45 + fp * 2.1);
        (this.muzzleFlashMesh.material as THREE.MeshBasicMaterial).opacity = fp * 0.95;
      } else {
        this.muzzleFlashMesh.visible = false;
      }
    } else {
      if (this.gunBone && t < 0.65) {
        this.gunBone.scale.setScalar(0.0005);
      }
      this.muzzleGlowCore.visible = false;
      this.barrelHaloRing.visible = false;
      this.muzzleFlashMesh.visible = false;
      this.muzzleLight.intensity = 0;
    }

    if (this.proceduralBoneSnapshots.length > 0) {
      this.proceduralBonesDirty = true;
    }

    // 6. Advance fired plasma energy bolt & dual shockwave rings
    if (this.boltLife > 0) {
      this.boltLife -= dt;
      const progress = 1 - Math.max(0, this.boltLife) / 0.56;
      this.plasmaBolt.position.addScaledVector(this.boltVelocity, dt);

      const ringPA = clamp01(progress * 2.4);
      this.shockRingA.position.addScaledVector(this.boltAimDir, dt * 4.5);
      this.shockRingA.scale.setScalar(0.5 + ringPA * 3.8);
      this.shockMatA.opacity = (1 - ringPA) * 0.88;

      const ringPB = clamp01(progress * 3.1);
      this.shockRingB.position.addScaledVector(this.boltAimDir, dt * 7.2);
      this.shockRingB.scale.setScalar(0.4 + ringPB * 2.6);
      this.shockMatB.opacity = (1 - ringPB) * 0.96;

      if (this.boltLife <= 0) {
        this.plasmaBolt.visible = false;
        this.shockRingA.visible = false;
        this.shockRingB.visible = false;
      }
    }
  }

  public dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.rawScene);
    this.optimusTruckDetails?.dispose();
    this.optimusTruckDetails = null;
    disposeObjectTree(this.root);
    this.root.parent?.remove(this.root);
  }
}
