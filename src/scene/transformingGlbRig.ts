import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { LiveryId } from './materials';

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

export interface TransformingGlbUpdateOptions {
  t: number; // 0 = Camaro Vehicle, 1 = Bumblebee Robot
  dt: number;
  elapsed: number;
  battleMask: boolean;
  blasterMode: boolean;
  sparksEnabled: boolean;
  onFootImpact?: (worldPos: THREE.Vector3) => void;
  onSparkBurst?: (worldPos: THREE.Vector3, count?: number, spread?: number) => void;
}

const sharedLoader = new GLTFLoader();
const sharedDraco = new DRACOLoader();
sharedDraco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
sharedLoader.setDRACOLoader(sharedDraco);
sharedLoader.setMeshoptDecoder(MeshoptDecoder);

const LIVERY_TINTS: Record<LiveryId, number> = {
  bumblebee: 0xffffff, // Keep authentic movie Bumblebee yellow texture untouched!
  crimson: 0xff928a,
  stealth: 0x626a78,
  silver: 0xdce6f2,
  cobalt: 0x8cc2ff,
};

/**
 * Authentic Single-File Transforming Bumblebee Engine (`bumblebee_transform.glb`).
 * Drives the real 86-bone, 212-channel `transform_v` mechanical folding animation,
 * official `vehicle_idle01` and `idle01` loops, built-in `Bone_mask_026` battle mask,
 * and built-in `Bone_gun_065` right-forearm Stinger Cannon with full-body combat stance!
 */
export class TransformingGlbRig {
  public readonly root = new THREE.Group();
  public readonly wrapper = new THREE.Group();
  public readonly modelRoot = new THREE.Group();
  public readonly fileName: string;

  private readonly rawScene: THREE.Group;
  private readonly mixer: THREE.AnimationMixer;
  private readonly vehicleAction: THREE.AnimationAction | null = null;
  private readonly robotIdleAction: THREE.AnimationAction | null = null;
  private readonly transformAction: THREE.AnimationAction | null = null;
  private readonly transformDuration: number = 1.333;
  private readonly transformIsRobotToCar: boolean = true;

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
  private readonly bipRoot: THREE.Object3D | null;
  private readonly pelvisBone: THREE.Object3D | null;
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
    maxAnisotropy = 8
  ) {
    this.fileName = fileName;
    this.rawScene = rawScene;

    this.root.add(this.wrapper);
    this.wrapper.add(this.modelRoot);
    this.modelRoot.add(this.rawScene);

    // 1. Clean up meshes, enable 16x anisotropic crispness & tune PBR clearcoat/env intensity
    this.rawScene.traverse((obj) => {
      if (obj.name) {
        this.bones.set(obj.name, obj);
      }

      // Hide baked AR shadow card and Decepticon decals (for unremastered fallback GLBs)
      if (/(^shadow$|shadow_arshadow|symbol_dc)/i.test(obj.name)) {
        obj.visible = false;
      }

      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const matList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

      const shouldHideByMat = matList.some((m) =>
        /(arshadow|symbol_dc|symbol_ab|symbol_black)/i.test(m?.name || '')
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

      // Track transplanted hero sub-layers so 0% Camaro is 100% spotless and Robot reveals real Movie 2007 sculpt!
      const nCheck = `${mesh.name} ${mesh.parent?.name || ''}`;
      if (/TF_Underbody_Tucked/i.test(nCheck)) {
        this.tfUnderbodyTuckedMeshes.push(mesh);
        mesh.visible = false; // stays hidden while parked at 0% so Camaro side sill is 100% razor-flat!
      } else if (/TF_Internal_Limbs/i.test(nCheck)) {
        this.tfInternalLimbsMeshes.push(mesh);
      } else if (/MovieBee_Hero_Body/i.test(nCheck)) {
        this.movieBeeHeroBodyMeshes.push(mesh);
        mesh.visible = false; // stays hidden inside closed 0% Camaro!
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
            /CamaroSS_(AlloyRim|TireRubber|BrakeRotor|BremboCaliper|ChevyCap|MirrorGlass|ChromeExhaust|DarkGrille|SmokedHeadlight|XenonHeadlight|RedTaillight)|BattleMask_VisorOptic|MovieBee_Optics|MovieBee_Endo/i.test(
              sm.name
            );
          sm.envMapIntensity = /TireRubber/i.test(sm.name)
            ? 0.55
            : /AlloyRim|BrakeRotor|ChromeExhaust|MirrorGlass/i.test(sm.name)
              ? 1.9
              : 1.55;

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

    // 2. Resolve key skeleton bones (tolerant of space-vs-underscore GLTFLoader sanitization)
    this.bipRoot = this.findBone(/^Bip001_00$/i) || this.findBone(/^Bip001$/i);
    this.pelvisBone = this.findBone(/^Bip001[ _]Pelvis/i);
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
      // Exact original artist-sculpted Bone_mask_026:
      // - maskFoldStartQuat: hinged up into forehead helmet crown (-62 deg) for movie-style fold-down deploy!
      // - maskDeployedQuat: tilted cleanly (-7.5 deg) so top brow tucks flush under helmet dome & cheeks lock into ear-pods!
      this.maskBasePos.copy(this.maskBone.position);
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

    // 3. Setup AnimationMixer & bind clips (`vehicle_idle01`, `transform_v`, `idle01`)
    this.mixer = new THREE.AnimationMixer(this.rawScene);

    const vehicleClip = animations.find((c) => /^vehicle_idle/i.test(c.name)) || null;
    const robotIdleClip = animations.find((c) => /^idle0?1$/i.test(c.name)) || null;
    const transformClip =
      animations.find((c) => /transform/i.test(c.name)) || animations[0] || null;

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
    }

    // 4. Calibrate scale, facing direction (+Z forward) & exact floor grounding for BOTH Car & Robot!
    this.calibrateScaleFacingAndGrounding();

    // 5. Attach glowing plasma muzzle core, barrel halo ring & flash right onto `dummy_attack_long_01_066`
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
    // Align ring normal along local +X of gunBone (or +Z of muzzle)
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
      // Attach directly to gunBone at the muzzle offset (+0.635 along local +X) so orientation is exact!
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
    boltGeo.rotateX(Math.PI / 2); // Align capsule length along local +Z for lookAt()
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

    // Initialize at Car pose (t = 0)
    this.applyAnimationWeights(0, 0);
  }

  public static async load(
    urlOrFile: string | File,
    maxAnisotropy = 8,
    onProgress?: (percent: number) => void
  ): Promise<TransformingGlbRig> {
    const isFile = typeof urlOrFile !== 'string';
    const fileName = isFile ? urlOrFile.name : urlOrFile.split('/').pop() || 'bumblebee_transform.glb';
    const url = isFile ? URL.createObjectURL(urlOrFile) : urlOrFile;
    try {
      const gltf = await sharedLoader.loadAsync(url, (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress?.(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
        }
      });
      onProgress?.(100);
      return new TransformingGlbRig(fileName, gltf.scene, gltf.animations || [], maxAnisotropy);
    } finally {
      if (isFile) URL.revokeObjectURL(url);
    }
  }

  private findBone(pattern: RegExp): THREE.Object3D | null {
    for (const [name, obj] of this.bones) {
      if (pattern.test(name)) return obj;
    }
    return null;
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
      if (!obj.visible) return;
      const sm = obj as THREE.SkinnedMesh;
      if (sm.isSkinnedMesh && sm.geometry?.attributes?.position) {
        const posAttr = sm.geometry.attributes.position;
        const step = Math.max(1, Math.floor(posAttr.count / 1400));
        for (let i = 0; i < posAttr.count; i += step) {
          v.fromBufferAttribute(posAttr, i);
          sm.applyBoneTransform(i, v);
          v.applyMatrix4(sm.matrixWorld);
          box.expandByPoint(v);
        }
      } else if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).geometry?.attributes?.position) {
        // Include rigid bone-attached high-poly Camaro SS wheel meshes so tires ground cleanly on y = 0!
        const mesh = obj as THREE.Mesh;
        const posAttr = mesh.geometry.attributes.position;
        const step = Math.max(1, Math.floor(posAttr.count / 240));
        for (let i = 0; i < posAttr.count; i += step) {
          v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
          box.expandByPoint(v);
        }
      }
    });
    return box;
  }

  private calibrateScaleFacingAndGrounding() {
    // 1. Evaluate Robot Idle pose to normalize height (~4.15m) and measure forward facing
    this.applyAnimationWeights(1, 0);
    const rawBotBox = this.computeSkinnedWorldBox();
    const rawBotSize = new THREE.Vector3();
    rawBotBox.getSize(rawBotSize);

    const scale = 4.15 / Math.max(rawBotSize.y, 0.5);
    this.rawScene.scale.setScalar(scale);

    // Check facing direction in Vehicle mode (frontbumper vs midpoint of rearbumper L & R)
    this.applyAnimationWeights(0, 0);
    this.root.updateMatrixWorld(true);
    const frontBumper = this.findBone(/^Bone_frontbumper/i);
    const rearBumperL = this.findBone(/^Bone_rearbumper_L/i);
    const rearBumperR = this.findBone(/^Bone_rearbumper_R/i);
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
        // Snap facing yaw to exact 90-degree axis so Camaro & Robot align cleanly on stage +Z!
        const rawAngle = Math.atan2(fwd.x, fwd.z);
        const snappedAngle = Math.round(rawAngle / (Math.PI / 2)) * (Math.PI / 2);
        this.baseModelYaw = -snappedAngle;
        this.modelRoot.rotation.y = this.baseModelYaw;
      }
    }

    // Measure exact Vehicle (0%) floor & center offset (keep MovieBee_Hero_Body & TF_Underbody_Tucked hidden in Car mode
    // so tires ground 100% flush on y = 0.00!)
    for (const m of this.movieBeeHeroBodyMeshes) m.visible = false;
    for (const m of this.tfUnderbodyTuckedMeshes) m.visible = false;
    for (const m of this.tfInternalLimbsMeshes) m.visible = true;
    this.applyAnimationWeights(0, 0);
    const savedGunScale = this.gunBone ? this.gunBone.scale.clone() : null;
    if (this.gunBone) this.gunBone.scale.setScalar(0.0005);
    const carBox = this.computeSkinnedWorldBox();
    if (this.gunBone && savedGunScale) this.gunBone.scale.copy(savedGunScale);
    const carCenter = new THREE.Vector3();
    carBox.getCenter(carCenter);
    this.carOffset.set(-carCenter.x, -carBox.min.y, -carCenter.z);

    // Measure exact Robot (100%) floor & center offset (with real Movie 2007 Bumblebee hero body active!)
    for (const m of this.movieBeeHeroBodyMeshes) m.visible = true;
    for (const m of this.tfInternalLimbsMeshes) m.visible = false;
    for (const m of this.tfUnderbodyTuckedMeshes) m.visible = false;
    this.applyAnimationWeights(1, 0);
    const botBox = this.computeSkinnedWorldBox();
    const botCenter = new THREE.Vector3();
    botBox.getCenter(botCenter);
    this.botOffset.set(-botCenter.x, -botBox.min.y, -botCenter.z);

    // Restore initial Car visibility
    for (const m of this.movieBeeHeroBodyMeshes) m.visible = false;
    for (const m of this.tfUnderbodyTuckedMeshes) m.visible = false;
    for (const m of this.tfInternalLimbsMeshes) m.visible = true;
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
      // `transform_v` goes Robot (0.0s) -> Car (1.333s), so t=0 maps to duration, t=1 maps to 0!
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
    }

    this.mixer.update(dt);
  }

  /**
   * Rotates any bone by an incremental angle around a WORLD-SPACE axis (modelRoot frame),
   * independent of 3ds Max Biped / Blender / Maya local bone roll conventions!
   */
  private rotateBoneWorldAxis(bone: THREE.Object3D | null, worldAxis: THREE.Vector3, angleRad: number) {
    if (!bone || !bone.parent || Math.abs(angleRad) < 1e-5) return;
    bone.parent.updateWorldMatrix(true, false);
    const parentWorldQ = this.tmpQ1;
    bone.parent.getWorldQuaternion(parentWorldQ);

    const curWorldQ = this.tmpQ2.copy(parentWorldQ).multiply(bone.quaternion);
    const deltaWorldQ = this.tmpQ3.setFromAxisAngle(worldAxis, angleRad);
    const newWorldQ = deltaWorldQ.multiply(curWorldQ);

    bone.quaternion.copy(parentWorldQ).invert().multiply(newWorldQ);
  }

  /**
   * Aims a bone's local `+X` axis (standard 3ds Max Bip001 bone length axis) cleanly toward
   * `targetWorldDir` blended by `weight ∈ [0, 1]`. Guaranteed never to twist or invert!
   */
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

    // Slerp smoothly in world space, then convert back to parent-local space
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
        // Preserve solid-color PBR materials (Rally Yellow mirrors, rear diffuser fins, battle mask armor!)
        // when bumblebee default tint (0xffffff) is active, and tint cleanly for other liveries!
        if (id === 'bumblebee') {
          mat.color.copy(orig);
        } else if (!mat.map) {
          // For untextured solid yellow paint materials, replace with rich livery swatch color directly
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
    this.originalWireframes.forEach((origWire, mat) => {
      if ('wireframe' in mat) {
        (mat as THREE.MeshStandardMaterial).wireframe = enabled ? true : origWire;
        mat.needsUpdate = true;
      }
    });
  }

  public getPhaseLabel(t: number): string {
    if (t <= 0.015) return 'Chế độ Xe · Chevrolet Camaro Concept';
    if (t < 0.28) return 'Nhịp 1 · Tách chốt thân xe, bung cửa cánh & bánh xe';
    if (t < 0.56) return 'Nhịp 2 · Xoay khung sườn, gập mui xe & đẩy chân cơ khí';
    if (t < 0.85) return 'Nhịp 3 · Đứng vươn cao, khóa giáp ngực & vai Camaro';
    if (t < 0.985) return 'Nhịp 4 · Khóa chốt đầu, xòe cánh cửa lưng & ổn định';
    return 'Chế độ Robot · Bumblebee B-127';
  }

  public fireBlaster(): THREE.Vector3 {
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
      // Local +X of Bone_gun_065 points straight down the plasma cannon barrel!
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
    const { t, dt, elapsed, battleMask, blasterMode, sparksEnabled, onFootImpact, onSparkBurst } = opts;

    // 0. Restore pure animation-evaluated transforms before mixer.update(dt) so Three.js
    //    PropertyMixer's constant-track cache never accumulates procedural bone edits!
    this.restoreProceduralBones();

    // 1. Evaluate real 86-bone artist-keyframed animation (`vehicle_idle01` / `transform_v` / `idle01`)
    this.applyAnimationWeights(t, dt);

    // Capture fresh pure animation transforms before applying procedural mask & blaster overrides
    this.snapshotProceduralBones();

    // 1b. Seamlessly reveal folded underbody pieces once car begins unfolding (t > 0.04) so 0% Camaro side
    // rocker sill is 100% razor-flat & spotless, then swap internal limb layer -> full 23.6k-tri Movie 2007
    // `bumblebee.glb` sculpt at t >= 0.42! All car exterior panels, stripes, 4 Camaro SS wheels, mirrors,
    // diffuser fins, bowties & exhausts belong 100% to `bumblebee_transform.glb` from 0% -> 100%!
    const showMovieHeroLimbs = t >= 0.42;
    for (const m of this.movieBeeHeroBodyMeshes) m.visible = showMovieHeroLimbs;
    for (const m of this.tfInternalLimbsMeshes) m.visible = !showMovieHeroLimbs;
    for (const m of this.tfUnderbodyTuckedMeshes) m.visible = t > 0.04 && !showMovieHeroLimbs;
    // Keep Movie 2007 Head hidden only inside closed 0% car (visible the moment hood starts lifting at t > 0.12!)
    for (const m of this.movieBeeHeroHeadMeshes) m.visible = t > 0.12;

    // Live automotive lighting: sleek smoked HID headlights & round fog lamps in Car mode (matching Photo 2!)
    const headIntensity = THREE.MathUtils.lerp(1.45, 1.85, clamp01(t)) + Math.sin(elapsed * 2.4) * 0.08;
    for (const m of this.camaroXenonMeshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && 'emissiveIntensity' in mat) mat.emissiveIntensity = headIntensity;
    }
    const tailIntensity = THREE.MathUtils.lerp(2.6, 0.45, clamp01(t));
    for (const m of this.camaroTailMeshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && 'emissiveIntensity' in mat) mat.emissiveIntensity = tailIntensity;
    }

    // 2. Smoothly keep tires (t=0) and feet (t=1) grounded cleanly on y = 0.00,
    // and gently counter-yaw Bumblebee's natural -37.6deg boxer idle stance (+0.44rad) so he faces heroically forward!
    const groundBlend = easeInOutCubic(clamp01(t));
    this.modelRoot.position.lerpVectors(this.carOffset, this.botOffset, groundBlend);
    const botFaceForward = easeInOutCubic(clamp01((t - 0.58) / 0.42));
    this.modelRoot.rotation.y = this.baseModelYaw + botFaceForward * 0.44;

    // 3. Emit localized steel-on-steel transformation sparks & ground impact thumps synced to the 3.85s audio crashes
    if (sparksEnabled) {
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

    // 4. Exact Original Artist-Sculpted Battle Mask (`Bone_mask_026`) — shifted cleanly down to enclose
    //    the entire face + movie 2-stage helmet fold-down & pneumatic lock-in animation + cyan visor ignition!
    const maskTarget = battleMask && t > 0.88 ? 1 : 0;
    this.maskBlend += (maskTarget - this.maskBlend) * Math.min(1, dt * 8.5);
    if (this.maskBone) {
      if (this.maskBlend > 0.002) {
        const m = clamp01(this.maskBlend);
        // Stage 1 (0 -> 0.70): hinges & slides smoothly down from forehead helmet crown over face
        const foldP = easeInOutCubic(clamp01(m / 0.72));
        // Stage 2 (0.65 -> 1.0): crisp pneumatic lock-in clamp backward into exact ear-pod seal!
        const clampP = easeInOutCubic(clamp01((m - 0.62) / 0.38));
        const lockAdvance = Math.sin(clampP * Math.PI) * 0.018; // subtle forward clearance before final snap-lock

        this.maskBone.quaternion.copy(this.maskFoldStartQuat).slerp(this.maskDeployedQuat, foldP);
        // Shifted lower (x: 0.104) so top brow tucks flush under helmet dome & curved chin covers 100% of jaw!
        this.maskBone.position.set(
          THREE.MathUtils.lerp(0.21, 0.104, foldP),
          THREE.MathUtils.lerp(-0.048, -0.032, foldP) + lockAdvance,
          0
        );
        const sPop = THREE.MathUtils.lerp(0.22, 1.0, Math.min(1.015, easeOutBack(foldP)));
        this.maskBone.scale.set(1.38 * sPop, 0.9 * sPop, 1.25 * sPop);

        // Subtle electric-cyan visor ignition flare on lock-in, settling into a clean non-glaring glow
        const flare = Math.sin(clampP * Math.PI) * 0.55;
        const idlePulse = 0.88 + Math.sin(elapsed * 3.2) * 0.12;
        this.maskOpticLight.intensity = clampP > 0.02 ? (0.26 * clampP * idlePulse + flare) : 0;
      } else {
        // Keep stowed mask tucked invisibly inside helmet when disabled
        this.maskBone.scale.setScalar(0.001);
        this.maskOpticLight.intensity = 0;
      }
    }

    // 5. Built-in Official Stinger Arm Cannon (`Bone_gun_065`) + Full-Body Combat Attack Stance!
    const blasterTarget = blasterMode && t > 0.88 ? 1 : 0;
    this.blasterBlend += (blasterTarget - this.blasterBlend) * Math.min(1, dt * 8.5);
    this.recoil = Math.max(0, this.recoil - dt * 5.2);
    this.muzzleFlashLife = Math.max(0, this.muzzleFlashLife - dt);

    const b = clamp01(this.blasterBlend);
    const bPose = easeInOutCubic(b);

    if (b > 0.002) {
      // --- A. Full-body heroic combat attack stance (world-axis rotations -> guaranteed clean alignment!) ---
      // Drop into grounded combat crouch slightly so stance looks powerful & rooted
      this.modelRoot.position.y -= bPose * 0.14;

      // Heroic torso combat twist: rotate right cannon shoulder forward toward camera (+Y moves -X forward to +Z!)
      // and lean aggressively forward (+X tilts upper body toward +Z)
      const recoilKick = this.recoil * 0.16;
      this.rotateBoneWorldAxis(this.spineBone, this.worldY, bPose * 0.14 - recoilKick * 0.3);
      this.rotateBoneWorldAxis(this.spineBone, this.worldX, bPose * 0.08 - recoilKick * 0.25);
      this.rotateBoneWorldAxis(this.spine1Bone, this.worldY, bPose * 0.16 - recoilKick * 0.35);
      this.rotateBoneWorldAxis(this.spine1Bone, this.worldX, bPose * 0.07 - recoilKick * 0.28);

      // Counter-turn head slightly so Bumblebee's optics lock straight down the plasma cannon sightline!
      this.rotateBoneWorldAxis(this.neckBone, this.worldY, -bPose * 0.12);
      this.rotateBoneWorldAxis(this.headBone, this.worldY, -bPose * 0.14);
      this.rotateBoneWorldAxis(this.headBone, this.worldX, -bPose * 0.1);

      // Braced athletic battle legs (wide combat stance, left leg forward, right leg braced back!)
      this.rotateBoneWorldAxis(this.lThigh, this.worldZ, bPose * 0.13);
      this.rotateBoneWorldAxis(this.lThigh, this.worldX, -bPose * 0.2);
      this.rotateBoneWorldAxis(this.lCalf, this.worldX, bPose * 0.28);
      this.rotateBoneWorldAxis(this.lFoot, this.worldX, -bPose * 0.08);

      this.rotateBoneWorldAxis(this.rThigh, this.worldZ, -bPose * 0.15);
      this.rotateBoneWorldAxis(this.rThigh, this.worldX, bPose * 0.16);
      this.rotateBoneWorldAxis(this.rCalf, this.worldX, bPose * 0.2);
      this.rotateBoneWorldAxis(this.rFoot, this.worldX, -bPose * 0.22);

      // Left arm raised into protective combat guard / counterbalance stance!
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

      // Right shoulder & forearm: AIM STRAIGHT FORWARD TOWARD TARGET (+Z, slight heroic camera angle + tracking sway)!
      const aimSwayX = Math.sin(elapsed * 1.45) * 0.035;
      const aimSwayY = Math.cos(elapsed * 1.1) * 0.025 + this.recoil * 0.18;
      const forwardAim = this.tmpV3
        .set(0.14 + aimSwayX, 0.08 + aimSwayY, 1.0)
        .normalize()
        .applyQuaternion(this.wrapper.quaternion);

      this.rotateBoneWorldAxis(this.rClavicle, this.worldZ, -bPose * 0.14);
      this.aimBoneLocalXToWorldDir(this.rUpperArm, forwardAim, bPose * 0.95);
      this.aimBoneLocalXToWorldDir(this.rForearm, forwardAim, bPose);

      // --- B. Transform Right Hand -> Real Sculpted Stinger Plasma Cannon (`Bone_gun_065`)! ---
      // Step 1: Retract right hand + fingers smoothly inside the forearm cuff
      const handRetract = clamp01(b * 1.65);
      const handScale = THREE.MathUtils.lerp(1.0, 0.01, easeInOutCubic(handRetract));
      if (this.rHandBone) {
        this.rHandBone.scale.setScalar(handScale);
      }
      if (this.rHandAuxBone) {
        this.rHandAuxBone.scale.setScalar(handScale);
      }

      // Step 2: Morph `Bone_gun_065` out of the forearm from tiny hidden 0.097 -> full 1.08 movie Stinger Cannon!
      const gunDeploy = clamp01((b - 0.15) / 0.85);
      const gunScale = THREE.MathUtils.lerp(0.097, 1.08, Math.min(1.05, easeOutBack(gunDeploy)));
      if (this.gunBone) {
        this.gunBone.scale.setScalar(gunScale);
        // Physical barrel kickback along local -X when firing!
        this.gunBone.position.set(
          this.gunBasePos.x - this.recoil * 0.14,
          this.gunBasePos.y,
          this.gunBasePos.z
        );
      }

      // Step 3: Muzzle cyan plasma charge & firing starburst right at barrel mouth!
      const chargeVisible = gunDeploy > 0.35;
      const pulse = 0.88 + Math.sin(elapsed * 14) * 0.14;
      this.muzzleGlowCore.visible = chargeVisible;
      this.muzzleGlowCore.scale.setScalar((0.75 + gunDeploy * 0.45) * pulse + this.recoil * 0.65);

      this.barrelHaloRing.visible = chargeVisible;
      this.barrelHaloRing.scale.setScalar(0.85 + Math.sin(elapsed * 10) * 0.14 + this.recoil * 0.45);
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
      // Keep stowed Stinger Cannon tucked invisibly in Car/Mid-Transform so it NEVER hangs beneath the Camaro door sill!
      if (this.gunBone && t < 0.65) {
        this.gunBone.scale.setScalar(0.0005);
      }
      this.muzzleGlowCore.visible = false;
      this.barrelHaloRing.visible = false;
      this.muzzleFlashMesh.visible = false;
      this.muzzleLight.intensity = 0;
    }

    this.proceduralBonesDirty = true;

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
    this.rawScene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      }
    });
  }
}
