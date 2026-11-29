import './styles/main.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import {
  createAutomotiveEnvMap,
  createTransformerMaterials,
  LIVERIES,
  type LiveryId,
} from './scene/materials';
import { createHangarEnvironment } from './scene/environment';
import { TransformersAudioEngine } from './scene/audioEngine';
import {
  loadGlbAsset,
  ModelLoadError,
  probeModelUrl,
  type GlbFileEntry,
  type GlbSource,
  type ModelSlot,
} from './scene/glbLoader';
import { DualGlbTransformerEngine } from './scene/dualGlbEngine';
import { TransformingGlbRig } from './scene/transformingGlbRig';

type CameraMode = 'cinematic' | 'closeup' | 'free';

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const unitBadge = document.querySelector('.unit-badge') as HTMLElement;
const unitNameEl = document.getElementById('unit-name') as HTMLElement;
const modeTagEl = document.getElementById('mode-tag') as HTMLElement;
const phaseReadoutEl = document.getElementById('phase-readout') as HTMLElement;
const slider = document.getElementById('transform-slider') as HTMLInputElement;
const sliderFill = document.getElementById('slider-fill') as HTMLElement;
const progressValueEl = document.getElementById('progress-value') as HTMLElement;
const btnTransform = document.getElementById('btn-transform') as HTMLButtonElement;
const btnTransformLabel = document.getElementById('btn-transform-label') as HTMLElement;
const liveryGroup = document.getElementById('livery-group') as HTMLElement;
const btnMask = document.getElementById('btn-mask') as HTMLButtonElement;
const btnBlaster = document.getElementById('btn-blaster') as HTMLButtonElement;
const btnFire = document.getElementById('btn-fire') as HTMLButtonElement;
const btnScan = document.getElementById('btn-scan') as HTMLButtonElement;
const btnSound = document.getElementById('btn-sound') as HTMLButtonElement;
const iconSoundOn = document.getElementById('icon-sound-on') as HTMLElement;
const iconSoundOff = document.getElementById('icon-sound-off') as HTMLElement;
const dropOverlay = document.getElementById('drop-overlay') as HTMLElement;
const stageLoader = document.getElementById('stage-loader') as HTMLElement;
const loaderRing = document.getElementById('loader-ring') as HTMLElement;
const loaderTitle = document.getElementById('loader-title') as HTMLElement;
const loaderStatus = document.getElementById('loader-status') as HTMLElement;
const loaderBarTrack = document.getElementById('loader-bar-track') as HTMLElement;
const loaderBarFill = document.getElementById('loader-bar-fill') as HTMLElement;
const loaderPct = document.getElementById('loader-pct') as HTMLElement;
const btnLoaderOpenGlb = document.getElementById('btn-loader-open-glb') as HTMLButtonElement;
const toastEl = document.getElementById('toast') as HTMLElement;
const camButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cam]'));

// GLB Studio Manager Drawer elements
const btnGlbDrawer = document.getElementById('btn-glb-drawer') as HTMLButtonElement;
const btnCloseDrawer = document.getElementById('btn-close-drawer') as HTMLButtonElement;
const glbDrawer = document.getElementById('glb-drawer') as HTMLElement;
const slotCounterEl = document.getElementById('slot-counter') as HTMLElement;

const cardCar = document.getElementById('card-car') as HTMLElement;
const nameCar = document.getElementById('name-car') as HTMLElement;
const inputGlbCar = document.getElementById('input-glb-car') as HTMLInputElement;
const btnRotCar = document.getElementById('btn-rot-car') as HTMLButtonElement;
const btnClearCar = document.getElementById('btn-clear-car') as HTMLButtonElement;

const cardRobot = document.getElementById('card-robot') as HTMLElement;
const nameRobot = document.getElementById('name-robot') as HTMLElement;
const inputGlbRobot = document.getElementById('input-glb-robot') as HTMLInputElement;
const btnRotRobot = document.getElementById('btn-rot-robot') as HTMLButtonElement;
const btnClearRobot = document.getElementById('btn-clear-robot') as HTMLButtonElement;

const chkKinetic = document.getElementById('chk-kinetic') as HTMLInputElement;
const rowSingleAnim = document.getElementById('row-single-anim') as HTMLElement;
const chkSingleAnim = document.getElementById('chk-single-anim') as HTMLInputElement;
const sliderExposure = document.getElementById('slider-exposure') as HTMLInputElement;
const exposureValEl = document.getElementById('exposure-val') as HTMLElement;

// --- Three.js Renderer, Scene & Automotive Studio Lightbox Environment ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.environment = createAutomotiveEnvMap(renderer);
scene.environmentIntensity = 0.88;

function getPortraitFactor(): number {
  const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
  // 0 on desktop/landscape (aspect >= 1.05), smoothly ramps to ~1 on narrow portrait phones (360-430px wide)
  return THREE.MathUtils.clamp((1.05 - aspect) / 0.62, 0, 1);
}

const initialPortrait = getPortraitFactor();
const camera = new THREE.PerspectiveCamera(
  THREE.MathUtils.lerp(45, 52, initialPortrait),
  window.innerWidth / window.innerHeight,
  0.1,
  120
);
const initCarPullback = 1 + initialPortrait * 0.36;
camera.position.set(-4.35 * initCarPullback, 1.72 + initialPortrait * 0.35, 7.45 * initCarPullback);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 2.2;
controls.maxDistance = 12.4;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.set(0, 1.26 - initialPortrait * 0.14, -0.1);

// --- Post-Processing Pipeline (Crisp High-Threshold Bloom) ---
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.34,
  0.36,
  1.85
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// --- Scene Modules (100% GLB-Driven — zero procedural demo vehicle) ---
const audio = new TransformersAudioEngine();
const materials = createTransformerMaterials('bumblebee');
const hangar = createHangarEnvironment(scene);
const dualEngine = new DualGlbTransformerEngine(materials);
let movieRig: TransformingGlbRig | null = null;
let isInitialLoading = true;

scene.add(dualEngine.root);

// --- Application State ---
let transformT = 0; // 0 = Camaro Vehicle, 1 = Bumblebee Robot
let isAnimating = false;
let animStartT = 0;
let animTargetT = 0;
let animElapsed = 0;
let currentAnimDuration = 4.15;
const ANIM_DURATION = 4.15;

let currentLivery: LiveryId = 'bumblebee';
let battleMask = false;
let blasterMode = false;
let scanMode = false;
let kineticExplode = true;
let cameraMode: CameraMode = 'cinematic';
let userControllingCamera = false;
let cameraShake = 0;
let engineRevFx = 0;
let toastTimer = 0;

function isMovieRigActive(): boolean {
  return Boolean(movieRig) && !dualEngine.hasAnyAsset();
}

function hasAnyActiveGlb(): boolean {
  return isMovieRigActive() || dualEngine.hasAnyAsset();
}

function updateStageLoader(progressPct?: number) {
  if (hasAnyActiveGlb()) {
    stageLoader.classList.add('is-ready');
    return;
  }

  stageLoader.classList.remove('is-ready');
  if (isInitialLoading) {
    loaderRing.classList.remove('hidden');
    loaderBarTrack.classList.remove('hidden');
    loaderPct.classList.remove('hidden');
    btnLoaderOpenGlb.classList.add('hidden');
    loaderTitle.textContent = 'BUMBLEBEE B-127';
    if (typeof progressPct === 'number') {
      const clamped = Math.max(0, Math.min(100, Math.round(progressPct)));
      loaderBarFill.style.width = `${Math.max(6, clamped)}%`;
      loaderPct.textContent = `${clamped}%`;
      loaderStatus.textContent =
        clamped >= 100
          ? 'Đang giải mã & dựng khung xương 86 khớp...'
          : 'Đang nạp mô hình 3D (.GLB)...';
    }
  } else {
    loaderRing.classList.add('hidden');
    loaderBarTrack.classList.add('hidden');
    loaderPct.classList.add('hidden');
    btnLoaderOpenGlb.classList.remove('hidden');
    loaderTitle.textContent = 'CHƯA CÓ MÔ HÌNH .GLB';
    loaderStatus.textContent = 'Chọn hoặc kéo thả file .GLB / .GLTF vào màn hình để hiển thị 3D';
  }
}

function supportsBlaster(): boolean {
  if (isMovieRigActive()) return true;
  if (dualEngine.isSingleAnimatedMode()) return false;
  return dualEngine.hasRiggedRobotBones();
}

function canFireBlasterNow(): boolean {
  return blasterMode && transformT >= 0.88 && supportsBlaster();
}

// Per-slot monotonic request counters & user-ownership flags so stale/auto loads never overwrite newer user actions!
const slotRequestSeq: Record<ModelSlot, number> = { car: 0, robot: 0 };
const slotUserControlled: Record<ModelSlot, boolean> = { car: false, robot: false };

function showToast(message: string) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 3600);
}

// --- Build Paint Livery Swatches ---
(Object.keys(LIVERIES) as LiveryId[]).forEach((id) => {
  const preset = LIVERIES[id];
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `swatch-btn${id === 'bumblebee' ? ' active' : ''}`;
  btn.style.backgroundColor = preset.swatch;
  btn.title = preset.name;
  btn.setAttribute('aria-label', preset.name);
  btn.addEventListener('click', () => {
    audio.playUiClick();
    currentLivery = id;
    materials.setLivery(id);
    dualEngine.setAccentColor(preset.optic);
    if (movieRig) {
      movieRig.setLivery(id);
      movieRig.setAccentColor(preset.optic);
    }
    liveryGroup.querySelectorAll('.swatch-btn').forEach((el) => el.classList.remove('active'));
    btn.classList.add('active');
    showToast(`Màu sơn & năng lượng: ${preset.name}`);
  });
  liveryGroup.appendChild(btn);
});

// --- UI Sync ---
function syncDualGlbDrawer() {
  const movieActive = isMovieRigActive();
  const car = dualEngine.getAsset('car');
  const bot = dualEngine.getAsset('robot');
  const count = (car ? 1 : 0) + (bot ? 1 : 0);

  if (movieActive && movieRig) {
    slotCounterEl.textContent = '1/1';
    cardCar.classList.add('loaded');
    nameCar.textContent = `${movieRig.fileName} (Biến hình thật · 86 khớp xương)`;
    btnRotCar.disabled = false;
    btnClearCar.classList.add('hidden');

    cardRobot.classList.add('loaded');
    nameRobot.textContent = 'Tích hợp sẵn trong 1 file biến hình';
    btnRotRobot.disabled = false;
    btnClearRobot.classList.add('hidden');

    rowSingleAnim.classList.add('hidden');
    modeTagEl.textContent = 'Phim 3D';
    modeTagEl.classList.add('dual-active');
    unitNameEl.textContent = 'Bumblebee B-127';
    return;
  }

  slotCounterEl.textContent = `${count}/2`;
  cardCar.classList.toggle('loaded', Boolean(car));
  nameCar.textContent = car
    ? `${car.fileName} (${car.parts.length} phần)`
    : 'Chưa nạp file Xe .GLB';
  btnRotCar.disabled = !car;
  btnClearCar.classList.toggle('hidden', !car);

  cardRobot.classList.toggle('loaded', Boolean(bot));
  nameRobot.textContent = bot
    ? `${bot.fileName} (${bot.parts.length} phần)`
    : 'Chưa nạp file Robot .GLB';
  btnRotRobot.disabled = !bot;
  btnClearRobot.classList.toggle('hidden', !bot);

  const singleAnimAvailable =
    count === 1 && Boolean((car && car.hasEmbeddedAnimation) || (bot && bot.hasEmbeddedAnimation));
  rowSingleAnim.classList.toggle('hidden', !singleAnimAvailable);
  if (!singleAnimAvailable) {
    chkSingleAnim.checked = false;
    dualEngine.setSingleAnimatedMode(false);
  }

  if (count === 2) {
    modeTagEl.textContent = 'Dual GLB';
    modeTagEl.classList.add('dual-active');
    unitNameEl.textContent = 'Transformers Studio';
  } else if (count === 1) {
    modeTagEl.textContent = 'Hybrid GLB';
    modeTagEl.classList.add('dual-active');
    unitNameEl.textContent = 'B-127 Hybrid';
  } else if (isInitialLoading) {
    modeTagEl.textContent = 'Đang nạp';
    modeTagEl.classList.remove('dual-active');
    unitNameEl.textContent = 'Bumblebee B-127';
  } else {
    modeTagEl.textContent = 'Chờ .GLB';
    modeTagEl.classList.remove('dual-active');
    unitNameEl.textContent = 'Transformers 3D';
  }
}

function syncHud() {
  const pct = Math.round(transformT * 100);
  slider.value = String(Math.round(transformT * 1000));
  sliderFill.style.width = `${pct}%`;
  progressValueEl.textContent = `${pct}%`;

  const isRobotSide = isAnimating ? animTargetT > 0.5 : transformT >= 0.5;
  btnTransformLabel.textContent = isRobotSide ? 'Thu gọn thành Xe' : 'Biến hình Robot';
  btnTransform.classList.toggle('to-car', isRobotSide);
  unitBadge.classList.toggle('robot-active', transformT > 0.5);

  const movieActive = isMovieRigActive();
  const hasModel = hasAnyActiveGlb();
  btnTransform.disabled = !hasModel;
  slider.disabled = !hasModel;

  if (movieActive && movieRig) {
    phaseReadoutEl.textContent = movieRig.getPhaseLabel(transformT);
  } else if (dualEngine.hasAnyAsset()) {
    phaseReadoutEl.textContent = dualEngine.getPhaseLabel(transformT);
  } else if (isInitialLoading) {
    phaseReadoutEl.textContent = 'Đang nạp mô hình 3D .GLB...';
  } else {
    phaseReadoutEl.textContent = 'Chọn hoặc kéo thả file .GLB / .GLTF để bắt đầu';
  }

  const supportsMask = movieActive;
  const canBlaster = supportsBlaster();

  btnMask.classList.toggle('active', battleMask && supportsMask);
  btnMask.setAttribute('aria-pressed', String(battleMask && supportsMask));
  btnBlaster.classList.toggle('active', blasterMode && canBlaster);
  btnBlaster.setAttribute('aria-pressed', String(blasterMode && canBlaster));
  btnFire.classList.toggle('hidden', !canFireBlasterNow());

  updateStageLoader();
  syncDualGlbDrawer();
}

function startTransform(toRobot: boolean) {
  if (!hasAnyActiveGlb()) return;
  animStartT = transformT;
  animTargetT = toRobot ? 1 : 0;
  animElapsed = 0;
  engineRevFx = 0;
  currentAnimDuration = Math.max(0.35, Math.abs(animTargetT - animStartT) * ANIM_DURATION);
  isAnimating = true;
  if (!toRobot) {
    battleMask = false;
    blasterMode = false;
  }
  audio.playTransformSequence(toRobot, animStartT);
  if (cameraMode === 'cinematic') {
    userControllingCamera = false;
  }
  syncHud();
}

function setCameraMode(mode: CameraMode) {
  cameraMode = mode;
  userControllingCamera = mode === 'free';
  camButtons.forEach((b) => b.classList.toggle('active', b.dataset.cam === mode));
}

function setDrawerOpen(open: boolean) {
  glbDrawer.classList.toggle('hidden', !open);
  btnGlbDrawer.setAttribute('aria-expanded', String(open));
  btnGlbDrawer.classList.toggle('active', open);
}

function getSourceDisplayName(source: GlbSource, slot: ModelSlot): string {
  if (typeof source === 'string') return source.split('/').pop() || slot;
  return source instanceof File ? source.name : source.mainFile.name;
}

// --- Load Custom GLB/glTF Into Specific Slot (Car or Robot) ---
async function assignGlbToSlot(source: GlbSource, slot: ModelSlot, isAutoLoad = false) {
  const displayName = getSourceDisplayName(source, slot);
  if (typeof source !== 'string' && !/\.(glb|gltf)$/i.test(displayName)) {
    if (!isAutoLoad) {
      showToast('Vui lòng chọn file định dạng .glb hoặc .gltf');
    }
    return;
  }

  // Auto-load must always yield to user-selected or user-cleared slots (even if auto-load starts later!)
  if (isAutoLoad && slotUserControlled[slot]) {
    return;
  }

  if (!isAutoLoad) {
    slotUserControlled[slot] = true;
  }
  const reqId = ++slotRequestSeq[slot];

  if (!isAutoLoad) {
    showToast(`Đang nạp ${displayName} vào slot ${slot === 'car' ? 'Xe (0%)' : 'Robot (100%)'}...`);
  }

  try {
    const asset = await loadGlbAsset(source, slot);

    // Discard stale or superseded loads (e.g., newer file selected, slot cleared, or auto-load superseded by user!)
    if (reqId !== slotRequestSeq[slot] || (isAutoLoad && slotUserControlled[slot])) {
      asset.dispose();
      return;
    }

    dualEngine.setAsset(slot, asset, scanMode);

    if (!isAutoLoad) {
      isAnimating = false;
      transformT = slot === 'car' ? 0 : 1;
      if (cameraMode === 'cinematic') userControllingCamera = false;
      showToast(`Đã nạp ${asset.fileName} — kéo thanh trượt hoặc bấm Space để xem!`);
    }
    syncHud();
  } catch (err) {
    // Ignore errors from superseded/cancelled requests
    if (reqId !== slotRequestSeq[slot] || (isAutoLoad && slotUserControlled[slot])) {
      return;
    }
    console.error(err);
    if (!isAutoLoad) {
      const msg =
        err instanceof ModelLoadError
          ? err.message
          : `Không thể đọc file ${displayName}. Hãy dùng định dạng .glb/.gltf hợp lệ từ Sketchfab/Blender.`;
      showToast(msg);
    }
  }
}

// Auto-load authentic single-file animated transforming Bumblebee directly (uses <link rel="preload"> with live progress!)
async function autoLoadLocalModels() {
  const baseUrl = import.meta.env.BASE_URL;
  const unifiedModelUrl = `${baseUrl}models/bumblebee_transform.glb`;
  const camaroModelUrl = `${baseUrl}models/camaro.glb`;
  const robotModelUrl = `${baseUrl}models/bumblebee.glb`;

  isInitialLoading = true;
  updateStageLoader(0);

  try {
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const loaded = await TransformingGlbRig.load(unifiedModelUrl, maxAniso, (pct) => {
      updateStageLoader(pct);
    });
    movieRig = loaded;
    movieRig.setLivery(currentLivery);
    movieRig.setAccentColor(LIVERIES[currentLivery].optic);
    movieRig.setScanMode(scanMode);
    scene.add(movieRig.root);
    isInitialLoading = false;
    syncHud();
    if (isMovieRigActive()) {
      showToast('Đã nạp Bumblebee biến hình chuẩn phim (1 khung xương 86 khớp cơ khí)!');
    }
    return;
  } catch (err) {
    console.warn('Unified transforming GLB unavailable, checking fallback dual GLBs:', err);
  }

  // Fallback to dual GLBs if unified transforming model is absent (each slot independently yields to user actions)
  try {
    const [hasCar, hasBot] = await Promise.all([
      slotUserControlled.car ? Promise.resolve(false) : probeModelUrl(camaroModelUrl),
      slotUserControlled.robot ? Promise.resolve(false) : probeModelUrl(robotModelUrl),
    ]);
    const tasks: Promise<void>[] = [];
    if (hasCar && !slotUserControlled.car) tasks.push(assignGlbToSlot(camaroModelUrl, 'car', true));
    if (hasBot && !slotUserControlled.robot) tasks.push(assignGlbToSlot(robotModelUrl, 'robot', true));
    await Promise.all(tasks);
  } finally {
    isInitialLoading = false;
    syncHud();
  }
}

// --- Event Listeners ---
btnTransform.addEventListener('click', () => {
  const goRobot = isAnimating ? animTargetT < 0.5 : transformT < 0.5;
  startTransform(goRobot);
});

slider.addEventListener('input', () => {
  isAnimating = false;
  transformT = Number(slider.value) / 1000;
  audio.playScrubTick(transformT);
  syncHud();
});

btnGlbDrawer.addEventListener('click', () => {
  audio.playUiClick();
  setDrawerOpen(glbDrawer.classList.contains('hidden'));
});

btnCloseDrawer.addEventListener('click', () => {
  audio.playUiClick();
  setDrawerOpen(false);
});

btnLoaderOpenGlb.addEventListener('click', () => {
  audio.playUiClick();
  setDrawerOpen(true);
});

function makeGlbSourceFromEntries(
  target: GlbFileEntry,
  allEntries: GlbFileEntry[]
): GlbSource {
  if (/\.gltf$/i.test(target.file.name)) {
    return {
      mainFile: target.file,
      mainPath: target.relativePath || target.file.webkitRelativePath || target.file.name,
      companionFiles: allEntries,
    };
  }
  return target.file;
}

function handleSlotInputFiles(files: FileList | null, slot: ModelSlot) {
  const allEntries: GlbFileEntry[] = Array.from(files ?? []).map((file) => ({
    file,
    relativePath: file.webkitRelativePath || file.name,
  }));
  if (allEntries.length === 0) return;

  const modelEntries = allEntries.filter((e) => /\.(glb|gltf)$/i.test(e.file.name));
  if (modelEntries.length === 0) {
    showToast('Vui lòng chọn file định dạng .glb hoặc .gltf (có thể chọn kèm .bin và ảnh texture)');
    return;
  }

  const latest = modelEntries[modelEntries.length - 1];
  void assignGlbToSlot(makeGlbSourceFromEntries(latest, allEntries), slot);
}

inputGlbCar.addEventListener('change', () => {
  handleSlotInputFiles(inputGlbCar.files, 'car');
  inputGlbCar.value = '';
});

inputGlbRobot.addEventListener('change', () => {
  handleSlotInputFiles(inputGlbRobot.files, 'robot');
  inputGlbRobot.value = '';
});

btnRotCar.addEventListener('click', () => {
  audio.playUiClick();
  if (isMovieRigActive() && movieRig) {
    movieRig.rotate90();
  } else {
    dualEngine.getAsset('car')?.rotate90();
  }
});

btnRotRobot.addEventListener('click', () => {
  audio.playUiClick();
  if (isMovieRigActive() && movieRig) {
    movieRig.rotate90();
  } else {
    dualEngine.getAsset('robot')?.rotate90();
  }
});

btnClearCar.addEventListener('click', () => {
  audio.playUiClick();
  slotUserControlled.car = true;
  slotRequestSeq.car++;
  dualEngine.setAsset('car', null, scanMode);
  syncHud();
  showToast(isMovieRigActive() ? 'Đã quay về Bumblebee biến hình chuẩn phim' : 'Đã gỡ file Xe .GLB');
});

btnClearRobot.addEventListener('click', () => {
  audio.playUiClick();
  slotUserControlled.robot = true;
  slotRequestSeq.robot++;
  dualEngine.setAsset('robot', null, scanMode);
  syncHud();
  showToast(isMovieRigActive() ? 'Đã quay về Bumblebee biến hình chuẩn phim' : 'Đã gỡ file Robot .GLB');
});

chkKinetic.addEventListener('change', () => {
  kineticExplode = chkKinetic.checked;
});

chkSingleAnim.addEventListener('change', () => {
  dualEngine.setSingleAnimatedMode(chkSingleAnim.checked);
  syncHud();
});

sliderExposure.addEventListener('input', () => {
  const val = Number(sliderExposure.value) / 100;
  renderer.toneMappingExposure = val;
  exposureValEl.textContent = val.toFixed(2);
});

btnMask.addEventListener('click', () => {
  if (!isMovieRigActive()) {
    showToast('Mặt nạ chiến đấu hỗ trợ cho Bumblebee chuẩn phim mặc định');
    return;
  }
  battleMask = !battleMask;
  if (battleMask && transformT < 0.9) {
    startTransform(true);
    showToast('Đang biến hình và đóng mặt nạ chiến đấu');
  } else {
    audio.playBattleMask(battleMask);
  }
  syncHud();
});

function triggerBlasterShot() {
  let origin: THREE.Vector3;
  if (isMovieRigActive() && movieRig) {
    origin = movieRig.fireBlaster();
  } else if (dualEngine.hasRiggedRobotBones()) {
    origin = dualEngine.fireBlaster();
  } else {
    return;
  }
  audio.playBlasterFire();
  cameraShake = Math.max(cameraShake, 0.24);
  hangar.triggerImpactFlash(0.95);
  hangar.emitSparks(origin, 30, 4.8);
}

btnBlaster.addEventListener('click', () => {
  if (!supportsBlaster()) {
    showToast('Pháo năng lượng cần mô hình Robot có khung xương');
    return;
  }
  blasterMode = !blasterMode;
  if (blasterMode && transformT < 0.9) {
    startTransform(true);
    showToast('Biến hình Robot & triển khai Pháo tay Stinger Plasma!');
  } else {
    audio.playCannonDeploy(blasterMode);
    if (blasterMode && cameraMode === 'cinematic') {
      userControllingCamera = false;
    }
  }
  syncHud();
});

btnFire.addEventListener('click', () => {
  if (canFireBlasterNow()) {
    triggerBlasterShot();
  }
});

btnScan.addEventListener('click', () => {
  audio.playUiClick();
  scanMode = !scanMode;
  materials.setScanMode(scanMode);
  dualEngine.setScanMode(scanMode);
  movieRig?.setScanMode(scanMode);
  btnScan.classList.toggle('active', scanMode);
  btnScan.setAttribute('aria-pressed', String(scanMode));
});

btnSound.addEventListener('click', () => {
  const next = !audio.isEnabled();
  audio.setEnabled(next);
  btnSound.classList.toggle('active', next);
  btnSound.setAttribute('aria-pressed', String(next));
  iconSoundOn.classList.toggle('hidden', !next);
  iconSoundOff.classList.toggle('hidden', next);
  if (next) audio.playUiClick();
});

camButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    setCameraMode(btn.dataset.cam as CameraMode);
  });
});

controls.addEventListener('start', () => {
  userControllingCamera = true;
});

// Smart Drag-and-Drop anywhere on viewport (checks robot/autobot cleanly before "auto" so Autobot.glb -> Robot!)
function detectSlotFromName(name: string): ModelSlot {
  const base = name.replace(/\.(glb|gltf)$/i, '').toLowerCase();
  if (/(autobot|decepticon|robot|mech|optimus|prime|bumblebee)/.test(base)) return 'robot';
  if (/(camaro|car|veh|auto(?!bot)|xe|coupe|truck|chevy)/.test(base)) return 'car';
  if (/(bee|bot)/.test(base)) return 'robot';
  return transformT < 0.5 ? 'car' : 'robot';
}

async function readWebkitEntryTree(entry: FileSystemEntry): Promise<GlbFileEntry[]> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    return await new Promise<GlbFileEntry[]>((resolve) => {
      fileEntry.file(
        (file) => resolve([{ file, relativePath: entry.fullPath.replace(/^\/+/, '') || file.name }]),
        () => resolve([])
      );
    });
  }
  if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const children: FileSystemEntry[] = [];
    while (true) {
      const batch = await new Promise<FileSystemEntry[]>((resolve) => {
        reader.readEntries(resolve, () => resolve([]));
      });
      if (batch.length === 0) break;
      children.push(...batch);
    }
    const nested = await Promise.all(children.map((c) => readWebkitEntryTree(c)));
    return nested.flat();
  }
  return [];
}

async function collectDroppedFiles(dt: DataTransfer | null): Promise<GlbFileEntry[]> {
  if (!dt) return [];
  // Snapshot synchronously before any await (browsers clear DataTransfer after drop handler returns!)
  const fallbackFiles: GlbFileEntry[] = Array.from(dt.files ?? []).map((file) => ({
    file,
    relativePath: file.webkitRelativePath || file.name,
  }));
  const items = Array.from(dt.items ?? []);
  const entries = items
    .map((item) => item.webkitGetAsEntry?.() ?? null)
    .filter((e): e is FileSystemEntry => e !== null);

  if (entries.length > 0) {
    const nested = await Promise.all(entries.map((entry) => readWebkitEntryTree(entry)));
    const flat = nested.flat();
    if (flat.length > 0) return flat;
  }

  return fallbackFiles;
}

let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragover', (e) => {
  e.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add('hidden');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  const dt = e.dataTransfer;
  void (async () => {
    const allEntries = await collectDroppedFiles(dt);
    if (allEntries.length === 0) return;

    const modelEntries = allEntries.filter((entry) => /\.(glb|gltf)$/i.test(entry.file.name));
    if (modelEntries.length === 0) {
      showToast('Vui lòng thả file định dạng .glb hoặc .gltf (kèm .bin và texture nếu dùng .gltf)');
      return;
    }

    for (const entry of modelEntries) {
      const slot = detectSlotFromName(entry.file.name);
      void assignGlbToSlot(makeGlbSourceFromEntries(entry, allEntries), slot);
    }
  })();
});

// Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return;
  if (e.code === 'Space') {
    e.preventDefault();
    const goRobot = isAnimating ? animTargetT < 0.5 : transformT < 0.5;
    startTransform(goRobot);
  } else if (e.key === 'm' || e.key === 'M') {
    btnMask.click();
  } else if (e.key === 'f' || e.key === 'F') {
    if (canFireBlasterNow()) {
      triggerBlasterShot();
    } else {
      btnBlaster.click();
    }
  } else if (e.key === 'x' || e.key === 'X') {
    btnScan.click();
  } else if (e.key === 'r' || e.key === 'R') {
    setCameraMode('cinematic');
    userControllingCamera = false;
  }
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pf = getPortraitFactor();
  camera.fov = THREE.MathUtils.lerp(45, 52, pf);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.resolution.set(w, h);
});

// --- Main 60fps Animation Loop ---
const clock = new THREE.Clock();
const desiredCamPos = new THREE.Vector3();
const desiredTarget = new THREE.Vector3();

function mechanicalTransformEase(x: number): number {
  // Weighted mechanical curve: smooth start/stop without rushing through the dramatic 20%–80% folding middle!
  const cubic = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  return x * 0.58 + cubic * 0.42;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  if (isAnimating) {
    animElapsed += dt;
    const u = Math.min(1, animElapsed / currentAnimDuration);
    transformT = THREE.MathUtils.lerp(animStartT, animTargetT, mechanicalTransformEase(u));
    if (u >= 1) {
      transformT = animTargetT;
      isAnimating = false;
      // The exact instant Robot -> Car completes, unleash the real Chevrolet Camaro V8 exhaust roar + chassis rumble!
      if (animTargetT === 0 && animStartT > 0.25) {
        audio.playCamaroEngineRoar();
        engineRevFx = 2.6;
        cameraShake = Math.max(cameraShake, 0.14);
        hangar.triggerImpactFlash(0.65);
      }
    }
    syncHud();
  }

  const movieActive = isMovieRigActive();
  if (movieRig) {
    movieRig.root.visible = movieActive;
  }
  dualEngine.root.visible = !movieActive && dualEngine.hasAnyAsset();

  if (movieActive && movieRig) {
    movieRig.update({
      t: transformT,
      dt,
      elapsed,
      battleMask,
      blasterMode,
      sparksEnabled: kineticExplode,
      onFootImpact: (pos) => {
        cameraShake = Math.max(cameraShake, 0.24);
        hangar.emitSparks(pos, 42, 4.2);
        hangar.triggerImpactFlash(1.0);
      },
      onSparkBurst: (pos, count, spread) => {
        hangar.emitSparks(pos, count ?? 26, spread ?? 3.4);
        hangar.triggerImpactFlash(0.65);
      },
    });
    // Subtle authentic V8 torque-rock chassis rumble right as the Camaro engine roars to life!
    if (engineRevFx > 0) {
      engineRevFx = Math.max(0, engineRevFx - dt);
      const revEnv = Math.sin(Math.min(1, engineRevFx / 2.6) * Math.PI);
      movieRig.wrapper.rotation.z = Math.sin(elapsed * 42) * 0.011 * revEnv;
      movieRig.wrapper.position.y = Math.abs(Math.sin(elapsed * 34)) * 0.012 * revEnv;
    } else {
      movieRig.wrapper.rotation.z = 0;
      movieRig.wrapper.position.y = 0;
    }
  } else if (dualEngine.hasAnyAsset()) {
    dualEngine.update({
      t: transformT,
      dt,
      elapsed,
      kineticExplode,
      blasterMode,
      onFootImpact: (pos) => {
        cameraShake = Math.max(cameraShake, 0.3);
        hangar.emitSparks(pos, 56, 4.8);
        hangar.triggerImpactFlash(1.2);
      },
      onSparkBurst: (pos, count, spread) => {
        hangar.emitSparks(pos, count ?? 36, spread ?? 4.2);
        hangar.triggerImpactFlash(0.8);
      },
    });
  }

  hangar.update(dt, elapsed, transformT, materials.getCurrentLivery().optic);

  if (!userControllingCamera && cameraMode !== 'free') {
    const pf = getPortraitFactor();
    if (cameraMode === 'cinematic') {
      const midArc = Math.sin(transformT * Math.PI);
      const idleOrbit = Math.sin(elapsed * 0.22) * (0.34 * (1 - pf * 0.45));
      const combatZoom = blasterMode && transformT > 0.88 ? 1 : 0;

      // Flagship Showroom hero framing:
      // 0% Camaro matches exact 3/4 front-right showcase shot (chandelier + arch + wall logo + full reflected bronze podium above dock!)
      // 100% Robot glides smoothly into heroic front-right combat frame with retracted chandelier overhead!
      const portraitPullback = 1 + pf * THREE.MathUtils.lerp(0.36, 0.28, transformT);
      const baseX = THREE.MathUtils.lerp(-4.35, 2.25, transformT) - midArc * 0.4 - combatZoom * 0.42 + idleOrbit;
      const baseY = THREE.MathUtils.lerp(1.72, 2.02, transformT) + midArc * 0.16 - combatZoom * 0.16;
      const baseZ = THREE.MathUtils.lerp(7.45, 9.25, transformT) + midArc * 0.45 - combatZoom * 0.6;

      desiredCamPos.set(
        baseX * portraitPullback,
        baseY + pf * THREE.MathUtils.lerp(0.35, 0.22, transformT),
        baseZ * portraitPullback
      );
      desiredTarget.set(
        combatZoom * 0.12,
        THREE.MathUtils.lerp(1.26, 1.56, transformT) + combatZoom * 0.06 - pf * THREE.MathUtils.lerp(0.14, 0.18, transformT),
        THREE.MathUtils.lerp(-0.1, 0.12, transformT)
      );
    } else if (cameraMode === 'closeup') {
      const sway = Math.sin(elapsed * 0.4) * 0.18;
      const closePullback = 1 + pf * 0.55;
      desiredCamPos.set(
        (THREE.MathUtils.lerp(2.55, 0.88, transformT) + sway) * closePullback,
        THREE.MathUtils.lerp(1.05, 3.24, transformT) + pf * 0.12,
        THREE.MathUtils.lerp(3.4, 2.45, transformT) * closePullback
      );
      desiredTarget.set(0, THREE.MathUtils.lerp(0.68, 3.2, transformT) - pf * 0.14, 0.16);
    }

    const lerpRate = Math.min(1, dt * 3.4);
    camera.position.lerp(desiredCamPos, lerpRate);
    controls.target.lerp(desiredTarget, lerpRate);
  }

  if (cameraShake > 0.002) {
    camera.position.x += (Math.random() - 0.5) * cameraShake;
    camera.position.y += (Math.random() - 0.5) * cameraShake * 0.85;
    cameraShake = Math.max(0, cameraShake - dt * 1.45);
  }

  controls.update();
  composer.render();
}

syncHud();
void autoLoadLocalModels();
animate();
