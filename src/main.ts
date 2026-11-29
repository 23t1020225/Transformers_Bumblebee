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
import { createTransformerRig } from './scene/transformerRig';
import { TransformersAudioEngine } from './scene/audioEngine';
import { loadGlbAsset, probeModelUrl, type ModelSlot } from './scene/glbLoader';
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
  THREE.MathUtils.lerp(44, 50, initialPortrait),
  window.innerWidth / window.innerHeight,
  0.1,
  120
);
const initCarPullback = 1 + initialPortrait * 0.72;
camera.position.set(4.35 * initCarPullback, 1.55 + initialPortrait * 0.55, 5.15 * initCarPullback);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 2.2;
controls.maxDistance = 21.0;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.set(0, 0.72 - initialPortrait * 0.24, 0.12);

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

// --- Scene Modules ---
const audio = new TransformersAudioEngine();
const materials = createTransformerMaterials('bumblebee');
const hangar = createHangarEnvironment(scene);
const rig = createTransformerRig(materials);
const dualEngine = new DualGlbTransformerEngine(materials);
let movieRig: TransformingGlbRig | null = null;

scene.add(rig.root);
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
    : 'Đang dùng xe demo dựng sẵn';
  btnRotCar.disabled = !car;
  btnClearCar.classList.toggle('hidden', !car);

  cardRobot.classList.toggle('loaded', Boolean(bot));
  nameRobot.textContent = bot
    ? `${bot.fileName} (${bot.parts.length} phần)`
    : 'Đang dùng robot demo dựng sẵn';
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
  } else {
    modeTagEl.textContent = 'Demo 3D';
    modeTagEl.classList.remove('dual-active');
    unitNameEl.textContent = 'B-127 Voltbee';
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
  if (movieActive && movieRig) {
    phaseReadoutEl.textContent = movieRig.getPhaseLabel(transformT);
  } else if (dualEngine.hasAnyAsset()) {
    phaseReadoutEl.textContent = dualEngine.getPhaseLabel(transformT);
  } else {
    phaseReadoutEl.textContent = rig.getPhaseLabel(transformT);
  }

  const supportsMask =
    movieActive || (!dualEngine.getAsset('robot') && !dualEngine.isSingleAnimatedMode());
  const supportsBlaster =
    movieActive ||
    (!dualEngine.getAsset('robot') && !dualEngine.isSingleAnimatedMode()) ||
    dualEngine.hasRiggedRobotBones();

  btnMask.classList.toggle('active', battleMask && supportsMask);
  btnMask.setAttribute('aria-pressed', String(battleMask && supportsMask));
  btnBlaster.classList.toggle('active', blasterMode && supportsBlaster);
  btnBlaster.setAttribute('aria-pressed', String(blasterMode && supportsBlaster));
  btnFire.classList.toggle('hidden', !blasterMode || transformT < 0.88 || !supportsBlaster);

  syncDualGlbDrawer();
}

function startTransform(toRobot: boolean) {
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

// --- Load Custom GLB Into Specific Slot (Car or Robot) ---
async function assignGlbToSlot(source: File | string, slot: ModelSlot, silent = false) {
  const displayName = typeof source === 'string' ? source.split('/').pop() || slot : source.name;
  if (typeof source !== 'string' && !/\.(glb|gltf)$/i.test(source.name)) {
    showToast('Vui lòng chọn file định dạng .glb hoặc .gltf');
    return;
  }
  if (!silent) {
    showToast(`Đang nạp ${displayName} vào slot ${slot === 'car' ? 'Xe (0%)' : 'Robot (100%)'}...`);
  }

  try {
    const asset = await loadGlbAsset(source, slot);
    dualEngine.setAsset(slot, asset, scanMode);

    if (!silent) {
      isAnimating = false;
      transformT = slot === 'car' ? 0 : 1;
      if (cameraMode === 'cinematic') userControllingCamera = false;
      showToast(`Đã nạp ${asset.fileName} — kéo thanh trượt hoặc bấm Space để xem!`);
    }
    syncHud();
  } catch (err) {
    console.error(err);
    if (!silent) {
      showToast(`Không thể đọc file ${displayName}. Hãy dùng định dạng .glb chuẩn từ Sketchfab/Blender.`);
    }
  }
}

// Auto-load authentic single-file animated transforming Bumblebee first!
async function autoLoadLocalModels() {
  const baseUrl = import.meta.env.BASE_URL;
  const unifiedModelUrl = `${baseUrl}models/bumblebee_transform.glb`;
  const camaroModelUrl = `${baseUrl}models/camaro.glb`;
  const robotModelUrl = `${baseUrl}models/bumblebee.glb`;

  const hasUnifiedTransform = await probeModelUrl(unifiedModelUrl);
  if (hasUnifiedTransform) {
    try {
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const loaded = await TransformingGlbRig.load(unifiedModelUrl, maxAniso);
      movieRig = loaded;
      movieRig.setLivery(currentLivery);
      movieRig.setAccentColor(LIVERIES[currentLivery].optic);
      movieRig.setScanMode(scanMode);
      scene.add(movieRig.root);
      syncHud();
      showToast('Đã nạp Bumblebee biến hình chuẩn phim (1 khung xương 86 khớp cơ khí)!');
      return;
    } catch (err) {
      console.error('Failed to load unified transforming GLB:', err);
    }
  }

  // Fallback to dual GLBs if unified transforming model is absent
  const [hasCar, hasBot] = await Promise.all([
    probeModelUrl(camaroModelUrl),
    probeModelUrl(robotModelUrl),
  ]);
  const tasks: Promise<void>[] = [];
  if (hasCar) tasks.push(assignGlbToSlot(camaroModelUrl, 'car', true));
  if (hasBot) tasks.push(assignGlbToSlot(robotModelUrl, 'robot', true));
  await Promise.all(tasks);
  syncHud();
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

inputGlbCar.addEventListener('change', () => {
  const f = inputGlbCar.files?.[0];
  if (f) void assignGlbToSlot(f, 'car');
  inputGlbCar.value = '';
});

inputGlbRobot.addEventListener('change', () => {
  const f = inputGlbRobot.files?.[0];
  if (f) void assignGlbToSlot(f, 'robot');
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
  dualEngine.setAsset('car', null, scanMode);
  syncHud();
  showToast(isMovieRigActive() ? 'Đã quay về Bumblebee biến hình chuẩn phim' : 'Đã gỡ file Xe .GLB');
});

btnClearRobot.addEventListener('click', () => {
  audio.playUiClick();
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
  const movieActive = isMovieRigActive();
  if (!movieActive && (dualEngine.getAsset('robot') || dualEngine.isSingleAnimatedMode())) {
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
  audio.playBlasterFire();
  let origin = new THREE.Vector3(0.85, 2.75, 1.35);
  if (isMovieRigActive() && movieRig) {
    origin = movieRig.fireBlaster();
  } else if (dualEngine.hasRiggedRobotBones()) {
    origin = dualEngine.fireBlaster();
  } else {
    rig.fireBlaster();
  }
  cameraShake = Math.max(cameraShake, 0.24);
  hangar.triggerImpactFlash(0.95);
  hangar.emitSparks(origin, 30, 4.8);
}

btnBlaster.addEventListener('click', () => {
  const movieActive = isMovieRigActive();
  const canBlaster =
    movieActive ||
    (!dualEngine.getAsset('robot') && !dualEngine.isSingleAnimatedMode()) ||
    dualEngine.hasRiggedRobotBones();
  if (!canBlaster) {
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
  const movieActive = isMovieRigActive();
  const canBlaster =
    movieActive ||
    (!dualEngine.getAsset('robot') && !dualEngine.isSingleAnimatedMode()) ||
    dualEngine.hasRiggedRobotBones();
  if (blasterMode && transformT >= 0.88 && canBlaster) {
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

// Smart Drag-and-Drop anywhere on viewport
function detectSlotFromName(name: string): ModelSlot {
  const lower = name.toLowerCase();
  if (/(camaro|car|veh|auto|xe|coupe|truck|chevy)/.test(lower)) return 'car';
  if (/(bee|robot|bot|mech|optimus|prime|autobot|decepticon)/.test(lower)) return 'robot';
  return transformT < 0.5 ? 'car' : 'robot';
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
  const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => /\.(glb|gltf)$/i.test(f.name));
  if (files.length === 0) return;

  for (const file of files) {
    const slot = detectSlotFromName(file.name);
    void assignGlbToSlot(file, slot);
  }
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
    if (!blasterMode || transformT < 0.88) {
      btnBlaster.click();
    } else {
      triggerBlasterShot();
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
  camera.fov = THREE.MathUtils.lerp(44, 50, pf);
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
    rig.root.visible = false;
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
  } else {
    const hasCarGlb = Boolean(dualEngine.getAsset('car'));
    const hasBotGlb = Boolean(dualEngine.getAsset('robot'));
    const singleAnim = dualEngine.isSingleAnimatedMode();

    if (singleAnim || (hasCarGlb && hasBotGlb)) {
      rig.root.visible = false;
    } else if (hasCarGlb && !hasBotGlb) {
      rig.root.visible = transformT > 0.36;
    } else if (!hasCarGlb && hasBotGlb) {
      rig.root.visible = transformT < 0.58;
    } else {
      rig.root.visible = true;
    }

    if (rig.root.visible) {
      rig.update({
        t: transformT,
        elapsed,
        dt,
        battleMask,
        blasterMode,
        onFootImpact: (pos) => {
          if (!hasBotGlb) {
            cameraShake = Math.max(cameraShake, 0.28);
            hangar.emitSparks(pos, 48, 4.4);
            hangar.triggerImpactFlash(1.1);
          }
        },
        onSparkEvent: (pos, count) => {
          if (!dualEngine.hasAnyAsset()) {
            hangar.emitSparks(pos, count ?? 22, 3.0);
          }
        },
      });
    }

    if (dualEngine.hasAnyAsset()) {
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
  }

  hangar.update(dt, elapsed, transformT, materials.getCurrentLivery().optic);

  if (!userControllingCamera && cameraMode !== 'free') {
    const pf = getPortraitFactor();
    if (cameraMode === 'cinematic') {
      const midArc = Math.sin(transformT * Math.PI);
      const idleOrbit = Math.sin(elapsed * 0.22) * (0.34 * (1 - pf * 0.45));
      const combatZoom = blasterMode && transformT > 0.88 ? 1 : 0;

      // On narrow portrait phones (pf > 0), smoothly pull camera back so the entire 4.6m Camaro (0%)
      // AND full head-to-feet + door-wings Robot (100%) fit 100% cleanly between top HUD & bottom dock!
      const portraitPullback = 1 + pf * THREE.MathUtils.lerp(0.74, 0.34, transformT);
      const baseX = THREE.MathUtils.lerp(4.2, 2.75, transformT) - midArc * 0.45 - combatZoom * 0.45 + idleOrbit;
      const baseY = THREE.MathUtils.lerp(1.48, 2.05, transformT) + midArc * 0.14 - combatZoom * 0.18;
      const baseZ = THREE.MathUtils.lerp(5.1, 9.25, transformT) + midArc * 0.35 - combatZoom * 0.65;

      desiredCamPos.set(
        baseX * portraitPullback,
        baseY + pf * THREE.MathUtils.lerp(0.55, 0.25, transformT),
        baseZ * portraitPullback
      );
      desiredTarget.set(
        combatZoom * 0.12,
        THREE.MathUtils.lerp(0.66, 1.38, transformT) + combatZoom * 0.08 - pf * THREE.MathUtils.lerp(0.24, 0.22, transformT),
        0.16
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
