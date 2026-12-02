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
import {
  CARD_ACCENT_PRESETS,
  createCustomModelCard,
  DEFAULT_SHOWCASE_CATALOG,
  resolveCardSource,
  type CardAccentPreset,
  type FactionId,
  type ShowcaseModelCard,
  type TransformDirection,
} from './config/modelsCatalog';

type CameraMode = 'cinematic' | 'closeup' | 'free';

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const unitBadge = document.querySelector('.unit-badge') as HTMLElement;
const unitNameEl = document.getElementById('unit-name') as HTMLElement;
const modeTagEl = document.getElementById('mode-tag') as HTMLElement;
const phaseReadoutEl = document.getElementById('phase-readout') as HTMLElement;
const modelCardsListEl = document.getElementById('model-cards-list') as HTMLElement;
const btnAddCard = document.getElementById('btn-add-card') as HTMLButtonElement;
const slider = document.getElementById('transform-slider') as HTMLInputElement;
const sliderFill = document.getElementById('slider-fill') as HTMLElement;
const progressValueEl = document.getElementById('progress-value') as HTMLElement;
const tickStartEl = document.getElementById('tick-start') as HTMLElement;
const tickEndEl = document.getElementById('tick-end') as HTMLElement;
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

const activeCardToolsEl = document.getElementById('active-card-tools') as HTMLElement;
const btnFlipTransform = document.getElementById('btn-flip-transform') as HTMLButtonElement;

const chkKinetic = document.getElementById('chk-kinetic') as HTMLInputElement;
const rowSingleAnim = document.getElementById('row-single-anim') as HTMLElement;
const chkSingleAnim = document.getElementById('chk-single-anim') as HTMLInputElement;
const sliderExposure = document.getElementById('slider-exposure') as HTMLInputElement;
const exposureValEl = document.getElementById('exposure-val') as HTMLElement;

// Add Card Modal elements
const addCardModal = document.getElementById('add-card-modal') as HTMLElement;
const btnCloseAddModal = document.getElementById('btn-close-add-modal') as HTMLButtonElement;
const btnCancelAddCard = document.getElementById('btn-cancel-add-card') as HTMLButtonElement;
const btnSubmitAddCard = document.getElementById('btn-submit-add-card') as HTMLButtonElement;
const formAddCard = document.getElementById('form-add-card') as HTMLFormElement;
const addCardFileBox = document.getElementById('add-card-file-box') as HTMLElement;
const inputCardFiles = document.getElementById('input-card-files') as HTMLInputElement;
const addCardFileLabel = document.getElementById('add-card-file-label') as HTMLElement;
const inputCardName = document.getElementById('input-card-name') as HTMLInputElement;
const inputCardSubtitle = document.getElementById('input-card-subtitle') as HTMLInputElement;
const factionButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-faction]'));
const addCardAccentGroup = document.getElementById('add-card-accent-group') as HTMLElement;
const selectCardDirection = document.getElementById('select-card-direction') as HTMLSelectElement;
const addCardErrorEl = document.getElementById('add-card-error') as HTMLElement;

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
camera.position.set(
  -4.35 * initCarPullback,
  1.72 + initialPortrait * 0.35,
  7.45 * initCarPullback
);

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

// --- Scene Modules ---
const audio = new TransformersAudioEngine();
const materials = createTransformerMaterials('bumblebee');
const hangar = createHangarEnvironment(scene);
const dualEngine = new DualGlbTransformerEngine(materials);
let movieRig: TransformingGlbRig | null = null;
let isInitialLoading = true;
let isSwitchingCard = false;
let loadingCardTitle = 'BUMBLEBEE B-127';

scene.add(dualEngine.root);

// --- Multi-Card Catalog State ---
const showcaseCards: ShowcaseModelCard[] = [...DEFAULT_SHOWCASE_CATALOG];
let activeCardId: string = showcaseCards[0].id;
let cardSwitchSeq = 0;

function getActiveCard(): ShowcaseModelCard {
  return showcaseCards.find((c) => c.id === activeCardId) ?? showcaseCards[0];
}

// --- Application State ---
let transformT = 0;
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

function supportsTransform(): boolean {
  if (isMovieRigActive()) return Boolean(movieRig?.capabilities.hasTransformAnimation);
  return dualEngine.hasAnyAsset();
}

function supportsMask(): boolean {
  return isMovieRigActive() && Boolean(movieRig?.capabilities.hasBattleMask);
}

function supportsBlaster(): boolean {
  if (isMovieRigActive()) return Boolean(movieRig?.capabilities.hasBlaster);
  if (dualEngine.isSingleAnimatedMode()) return false;
  return dualEngine.hasRiggedRobotBones();
}

function canFireBlasterNow(): boolean {
  return blasterMode && transformT >= 0.88 && supportsBlaster();
}

function updateStageLoader(progressPct?: number) {
  const showProgress = isInitialLoading || isSwitchingCard;
  if (!showProgress && hasAnyActiveGlb()) {
    stageLoader.classList.add('is-ready');
    return;
  }

  stageLoader.classList.remove('is-ready');
  if (showProgress) {
    loaderRing.classList.remove('hidden');
    loaderBarTrack.classList.remove('hidden');
    loaderPct.classList.remove('hidden');
    btnLoaderOpenGlb.classList.add('hidden');
    loaderTitle.textContent = loadingCardTitle.toUpperCase();
    if (typeof progressPct === 'number') {
      const clamped = Math.max(0, Math.min(100, Math.round(progressPct)));
      loaderBarFill.style.width = `${Math.max(6, clamped)}%`;
      loaderPct.textContent = `${clamped}%`;
      loaderStatus.textContent =
        clamped >= 100
          ? 'Đang giải mã & hiệu chỉnh khung xương 3D...'
          : 'Đang nạp mô hình 3D (.GLB / .GLTF)...';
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
function syncLiverySwatchButtons() {
  liveryGroup.querySelectorAll<HTMLButtonElement>('.swatch-btn').forEach((el) => {
    el.classList.toggle('active', el.dataset.livery === currentLivery);
  });
}

(Object.keys(LIVERIES) as LiveryId[]).forEach((id) => {
  const preset = LIVERIES[id];
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.livery = id;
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
      const activeCard = getActiveCard();
      movieRig.setAccentColor(id === 'bumblebee' ? activeCard.accentHex : preset.optic);
    }
    syncLiverySwatchButtons();
    showToast(`Màu sơn & năng lượng: ${preset.name}`);
  });
  liveryGroup.appendChild(btn);
});

// --- Multi-Card Bar Rendering & Race-Safe Card Switching ---
function applyCardBrandingToShowroom(card: ShowcaseModelCard) {
  hangar.setShowcaseIdentity({
    faction: card.faction,
    wallTitle: card.wallTitle,
    wallSubtitle: card.wallSubtitle,
    specTitle: card.specTitle,
    specSubtitle: card.specSubtitle,
    accentColor: card.swatchHex,
  });
}

function renderModelCardsBar() {
  modelCardsListEl.innerHTML = '';
  const dualActive = dualEngine.hasAnyAsset();

  for (const card of showcaseCards) {
    const isActive = !dualActive && card.id === activeCardId;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `model-card-pill ${card.faction}${isActive ? ' active' : ''}`;
    pill.style.setProperty('--card-accent', card.swatchHex);
    pill.setAttribute('aria-pressed', String(isActive));
    pill.title = `${card.name} (${card.faction === 'decepticon' ? 'Decepticon' : 'Autobot'})`;

    const dot = document.createElement('span');
    dot.className = 'card-dot';
    pill.appendChild(dot);

    const nameSpan = document.createElement('span');
    nameSpan.textContent = card.shortName;
    pill.appendChild(nameSpan);

    if (card.faction === 'decepticon') {
      const fTag = document.createElement('span');
      fTag.className = 'card-faction-tag';
      fTag.textContent = 'DC';
      pill.appendChild(fTag);
    }

    if (!card.isBuiltIn) {
      const removeBtn = document.createElement('span');
      removeBtn.className = 'card-remove-btn';
      removeBtn.setAttribute('role', 'button');
      removeBtn.setAttribute('tabindex', '0');
      removeBtn.setAttribute('aria-label', `Xóa thẻ ${card.name}`);
      removeBtn.title = `Xóa thẻ ${card.name}`;
      removeBtn.textContent = '×';
      const handleRemove = (ev: Event) => {
        ev.stopPropagation();
        ev.preventDefault();
        audio.playUiClick();
        removeCustomCard(card.id);
      };
      removeBtn.addEventListener('click', handleRemove);
      removeBtn.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') handleRemove(ev);
      });
      pill.appendChild(removeBtn);
    }

    pill.addEventListener('click', () => {
      audio.playUiClick();
      void selectShowcaseCard(card.id);
    });

    modelCardsListEl.appendChild(pill);
  }
}

async function loadAndCommitShowcaseCard(
  card: ShowcaseModelCard,
  opts: { isInitial?: boolean; commitToCatalog?: boolean } = {}
): Promise<void> {
  const seq = ++cardSwitchSeq;
  loadingCardTitle = card.name;
  if (opts.isInitial) {
    isInitialLoading = true;
  } else {
    isSwitchingCard = true;
  }
  updateStageLoader(0);

  const resolvedSource = resolveCardSource(card.source, import.meta.env.BASE_URL);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  try {
    const loaded = await TransformingGlbRig.load(resolvedSource, {
      maxAnisotropy: maxAniso,
      profile: card.profile ?? 'generic',
      transformDirection: card.transformDirection ?? 'auto',
      yawOffsetDeg: card.yawOffsetDeg ?? 0,
      targetRobotHeight: card.targetRobotHeight ?? 4.2,
      maxVehicleLength: card.maxVehicleLength ?? 5.05,
      vehicleLabel: card.vehicleLabel,
      robotLabel: card.robotLabel,
      clipPatterns: card.clipPatterns,
      onProgress: (pct) => {
        if (seq === cardSwitchSeq) {
          updateStageLoader(pct);
        }
      },
    });

    // Discard superseded/out-of-order loads cleanly without leaking GPU memory!
    if (seq !== cardSwitchSeq) {
      loaded.dispose();
      return;
    }

    // Clear Dual-GLB overrides so the chosen showcase card takes the stage immediately
    if (dualEngine.hasAnyAsset()) {
      slotUserControlled.car = true;
      slotUserControlled.robot = true;
      slotRequestSeq.car++;
      slotRequestSeq.robot++;
      dualEngine.setAsset('car', null, scanMode);
      dualEngine.setAsset('robot', null, scanMode);
    }

    // Dispose previous rig completely (releases geometries, materials & textures!)
    if (movieRig) {
      movieRig.dispose();
      movieRig = null;
    }

    if (opts.commitToCatalog && !showcaseCards.some((c) => c.id === card.id)) {
      showcaseCards.push(card);
    }

    movieRig = loaded;
    activeCardId = card.id;
    currentLivery = 'bumblebee';
    materials.setLivery('bumblebee');
    syncLiverySwatchButtons();

    movieRig.setLivery('bumblebee');
    movieRig.setAccentColor(card.accentHex);
    movieRig.setScanMode(scanMode);
    scene.add(movieRig.root);

    battleMask = false;
    blasterMode = false;
    isAnimating = false;
    engineRevFx = 0;
    transformT = movieRig.capabilities.initialPoseT;

    applyCardBrandingToShowroom(card);

    if (cameraMode === 'cinematic') {
      userControllingCamera = false;
    }

    if (opts.isInitial) {
      isInitialLoading = false;
    }
    isSwitchingCard = false;

    renderModelCardsBar();
    syncHud();
  } catch (err) {
    if (seq === cardSwitchSeq) {
      if (opts.isInitial) {
        isInitialLoading = false;
      }
      isSwitchingCard = false;
      updateStageLoader();
    }
    throw err;
  }
}

async function selectShowcaseCard(cardId: string) {
  const card = showcaseCards.find((c) => c.id === cardId);
  if (!card) return;

  // Clicking the active card while Dual-GLB is overriding simply clears Dual-GLB and restores this card
  if (card.id === activeCardId && movieRig && !isSwitchingCard) {
    if (dualEngine.hasAnyAsset()) {
      slotUserControlled.car = true;
      slotUserControlled.robot = true;
      slotRequestSeq.car++;
      slotRequestSeq.robot++;
      dualEngine.setAsset('car', null, scanMode);
      dualEngine.setAsset('robot', null, scanMode);
      applyCardBrandingToShowroom(card);
      renderModelCardsBar();
      syncHud();
      showToast(`Đã quay về thẻ ${card.name}`);
    }
    return;
  }

  try {
    await loadAndCommitShowcaseCard(card);
    const caps = movieRig?.capabilities;
    if (caps?.hasTransformAnimation) {
      showToast(`Đã chuyển sang ${card.name} — bấm Space hoặc kéo thanh trượt để biến hình!`);
    } else {
      showToast(`Đã chuyển sang ${card.name} (mô hình trưng bày 3D)`);
    }
  } catch (err) {
    console.error(err);
    const msg =
      err instanceof ModelLoadError
        ? err.message
        : `Không thể nạp thẻ ${card.name}. Mô hình hiện tại vẫn được giữ nguyên.`;
    showToast(msg);
  }
}

function removeCustomCard(cardId: string) {
  const idx = showcaseCards.findIndex((c) => c.id === cardId && !c.isBuiltIn);
  if (idx < 0) return;
  const [removed] = showcaseCards.splice(idx, 1);

  if (activeCardId === removed.id && showcaseCards.length > 0) {
    void selectShowcaseCard(showcaseCards[0].id);
    showToast(`Đã xóa thẻ "${removed.name}" và quay về ${showcaseCards[0].name}`);
  } else {
    renderModelCardsBar();
    showToast(`Đã xóa thẻ "${removed.name}"`);
  }
}

// --- UI Sync ---
function syncDualGlbDrawer() {
  const movieActive = isMovieRigActive();
  const activeCard = getActiveCard();
  const car = dualEngine.getAsset('car');
  const bot = dualEngine.getAsset('robot');
  const count = (car ? 1 : 0) + (bot ? 1 : 0);

  if (movieActive && movieRig) {
    slotCounterEl.textContent = '1/1';
    cardCar.classList.add('loaded');
    const rigDetail = movieRig.capabilities.hasTransformAnimation
      ? movieRig.boneCount > 0
        ? `Biến hình thật · ${movieRig.boneCount} khớp xương`
        : 'Biến hình thật · Animation .GLB'
      : movieRig.boneCount > 0
        ? `Mô hình 3D · ${movieRig.boneCount} khớp xương`
        : 'Mô hình 3D tĩnh';
    nameCar.textContent = `${movieRig.fileName} (${rigDetail})`;
    btnRotCar.disabled = false;
    btnClearCar.classList.add('hidden');

    cardRobot.classList.add('loaded');
    nameRobot.textContent = movieRig.capabilities.hasTransformAnimation
      ? 'Tích hợp sẵn trong 1 file biến hình'
      : 'Thẻ 1 file .GLB đơn (trưng bày 3D)';
    btnRotRobot.disabled = false;
    btnClearRobot.classList.add('hidden');

    activeCardToolsEl.classList.toggle('hidden', !movieRig.capabilities.hasTransformAnimation);
    rowSingleAnim.classList.add('hidden');

    modeTagEl.textContent = movieRig.capabilities.isBumblebeeRemaster
      ? 'Phim 3D'
      : movieRig.capabilities.hasTransformAnimation
        ? 'Biến hình'
        : 'Trưng bày';
    modeTagEl.classList.add('dual-active');
    unitNameEl.textContent = activeCard.name;
    return;
  }

  activeCardToolsEl.classList.add('hidden');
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
  } else if (isInitialLoading || isSwitchingCard) {
    modeTagEl.textContent = 'Đang nạp';
    modeTagEl.classList.remove('dual-active');
    unitNameEl.textContent = loadingCardTitle;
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

  const canTransform = supportsTransform();
  const isRobotSide = isAnimating ? animTargetT > 0.5 : transformT >= 0.5;
  btnTransformLabel.textContent = !canTransform
    ? 'Mô hình trưng bày'
    : isRobotSide
      ? 'Thu gọn thành Xe'
      : 'Biến hình Robot';
  btnTransform.classList.toggle('to-car', canTransform && isRobotSide);
  unitBadge.classList.toggle('robot-active', transformT > 0.5);

  const movieActive = isMovieRigActive();
  const activeCard = getActiveCard();
  btnTransform.disabled = !canTransform;
  slider.disabled = !canTransform;

  tickStartEl.textContent = movieActive
    ? activeCard.wallSubtitle
      ? `Xe ${activeCard.wallSubtitle}`
      : 'Dạng Xe'
    : 'Xe Camaro';
  tickEndEl.textContent = movieActive ? activeCard.shortName : 'Robot';

  if (movieActive && movieRig) {
    phaseReadoutEl.textContent = movieRig.getPhaseLabel(transformT);
  } else if (dualEngine.hasAnyAsset()) {
    phaseReadoutEl.textContent = dualEngine.getPhaseLabel(transformT);
  } else if (isInitialLoading || isSwitchingCard) {
    phaseReadoutEl.textContent = 'Đang nạp mô hình 3D .GLB...';
  } else {
    phaseReadoutEl.textContent = 'Chọn hoặc kéo thả file .GLB / .GLTF để bắt đầu';
  }

  const canMask = supportsMask();
  const canBlaster = supportsBlaster();

  btnMask.disabled = !canMask;
  btnMask.title = canMask
    ? 'Đóng/mở mặt nạ chiến đấu (M)'
    : 'Mô hình hiện tại không có khớp mặt nạ chiến đấu (Bone_mask)';
  btnMask.classList.toggle('active', battleMask && canMask);
  btnMask.setAttribute('aria-pressed', String(battleMask && canMask));

  btnBlaster.disabled = !canBlaster;
  btnBlaster.title = canBlaster
    ? 'Triển khai hoặc bắn pháo năng lượng (F)'
    : 'Mô hình hiện tại không có khớp pháo tay (Bone_gun)';
  btnBlaster.classList.toggle('active', blasterMode && canBlaster);
  btnBlaster.setAttribute('aria-pressed', String(blasterMode && canBlaster));
  btnFire.classList.toggle('hidden', !canFireBlasterNow());

  updateStageLoader();
  syncDualGlbDrawer();
}

function startTransform(toRobot: boolean) {
  if (!supportsTransform()) return;
  animStartT = transformT;
  animTargetT = toRobot ? 1 : 0;
  animElapsed = 0;
  engineRevFx = 0;
  const baseDur = isMovieRigActive()
    ? (getActiveCard().transformDurationSec ?? ANIM_DURATION)
    : ANIM_DURATION;
  currentAnimDuration = Math.max(0.35, Math.abs(animTargetT - animStartT) * baseDur);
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
    renderModelCardsBar();
    syncHud();
  } catch (err) {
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

// Auto-load default Showcase Catalog card (uses <link rel="preload"> with live progress!)
async function autoLoadLocalModels() {
  const baseUrl = import.meta.env.BASE_URL;
  const camaroModelUrl = `${baseUrl}models/camaro.glb`;
  const robotModelUrl = `${baseUrl}models/bumblebee.glb`;
  const defaultCard = showcaseCards[0];

  try {
    await loadAndCommitShowcaseCard(defaultCard, { isInitial: true });
    if (isMovieRigActive()) {
      showToast('Đã nạp Bumblebee biến hình chuẩn phim (1 khung xương 86 khớp cơ khí)!');
    }
    return;
  } catch (err) {
    console.warn('Unified transforming GLB unavailable, checking fallback dual GLBs:', err);
  }

  // Fallback to dual GLBs if unified transforming model is absent
  isInitialLoading = true;
  updateStageLoader();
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
    renderModelCardsBar();
    syncHud();
  }
}

// --- Add Card Modal Logic ---
let pendingCardEntries: GlbFileEntry[] = [];
let modalFaction: FactionId = 'autobot';
let modalAccent: CardAccentPreset = CARD_ACCENT_PRESETS[0];
let modalAccentUserPicked = false;

function renderModalAccentSwatches() {
  addCardAccentGroup.innerHTML = '';
  for (const preset of CARD_ACCENT_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `swatch-btn${preset.id === modalAccent.id ? ' active' : ''}`;
    btn.style.backgroundColor = preset.swatchHex;
    btn.title = preset.label;
    btn.setAttribute('aria-label', preset.label);
    btn.addEventListener('click', () => {
      audio.playUiClick();
      modalAccent = preset;
      modalAccentUserPicked = true;
      renderModalAccentSwatches();
    });
    addCardAccentGroup.appendChild(btn);
  }
}

function setModalFaction(faction: FactionId) {
  modalFaction = faction;
  factionButtons.forEach((b) => b.classList.toggle('active', b.dataset.faction === faction));
  if (!modalAccentUserPicked) {
    modalAccent =
      faction === 'decepticon'
        ? CARD_ACCENT_PRESETS.find((p) => p.id === 'violet') ?? CARD_ACCENT_PRESETS[0]
        : CARD_ACCENT_PRESETS[0];
    renderModalAccentSwatches();
  }
}

function setModalError(message: string | null) {
  if (!message) {
    addCardErrorEl.textContent = '';
    addCardErrorEl.classList.add('hidden');
  } else {
    addCardErrorEl.textContent = message;
    addCardErrorEl.classList.remove('hidden');
  }
}

function resetAddCardForm() {
  pendingCardEntries = [];
  inputCardFiles.value = '';
  addCardFileLabel.textContent = 'Chưa chọn file .glb / .gltf...';
  addCardFileBox.classList.remove('has-file');
  inputCardName.value = '';
  inputCardSubtitle.value = '';
  selectCardDirection.value = 'auto';
  modalAccentUserPicked = false;
  setModalFaction('autobot');
  setModalError(null);
  btnSubmitAddCard.disabled = false;
  btnSubmitAddCard.textContent = 'Thêm & Hiển thị';
}

function openAddCardModal() {
  setDrawerOpen(false);
  resetAddCardForm();
  addCardModal.classList.remove('hidden');
}

function closeAddCardModal() {
  addCardModal.classList.add('hidden');
  setModalError(null);
}

renderModalAccentSwatches();

btnAddCard.addEventListener('click', () => {
  audio.playUiClick();
  openAddCardModal();
});

btnCloseAddModal.addEventListener('click', () => {
  audio.playUiClick();
  closeAddCardModal();
});

btnCancelAddCard.addEventListener('click', () => {
  audio.playUiClick();
  closeAddCardModal();
});

addCardModal.addEventListener('click', (e) => {
  if (e.target === addCardModal) {
    closeAddCardModal();
  }
});

factionButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.playUiClick();
    setModalFaction((btn.dataset.faction as FactionId) || 'autobot');
  });
});

inputCardFiles.addEventListener('change', () => {
  const entries: GlbFileEntry[] = Array.from(inputCardFiles.files ?? []).map((file) => ({
    file,
    relativePath: file.webkitRelativePath || file.name,
  }));
  pendingCardEntries = entries;
  setModalError(null);

  const modelEntries = entries.filter((e) => /\.(glb|gltf)$/i.test(e.file.name));
  if (modelEntries.length === 0) {
    addCardFileBox.classList.remove('has-file');
    addCardFileLabel.textContent = 'Chưa chọn file .glb / .gltf...';
    if (entries.length > 0) {
      setModalError('Vui lòng chọn ít nhất 1 file định dạng .glb hoặc .gltf.');
    }
    return;
  }

  const mainEntry = modelEntries[modelEntries.length - 1];
  const companionCount = entries.length - 1;
  addCardFileBox.classList.add('has-file');
  addCardFileLabel.textContent =
    companionCount > 0
      ? `${mainEntry.file.name} (+${companionCount} file đi kèm)`
      : mainEntry.file.name;

  if (!inputCardName.value.trim()) {
    const cleanStem = mainEntry.file.name
      .replace(/\.(glb|gltf)$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanStem) {
      inputCardName.value = cleanStem
        .split(' ')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ')
        .slice(0, 28);
    }
  }
});

formAddCard.addEventListener('submit', (e) => {
  e.preventDefault();
  setModalError(null);

  const modelEntries = pendingCardEntries.filter((entry) => /\.(glb|gltf)$/i.test(entry.file.name));
  if (modelEntries.length === 0) {
    setModalError('Vui lòng chọn file .glb hoặc .gltf trước khi thêm thẻ.');
    return;
  }

  const mainEntry = modelEntries[modelEntries.length - 1];
  const source = makeGlbSourceFromEntries(mainEntry, pendingCardEntries);
  const newCard = createCustomModelCard({
    name: inputCardName.value,
    subtitle: inputCardSubtitle.value,
    faction: modalFaction,
    swatchHex: modalAccent.swatchHex,
    accentHex: modalAccent.accentHex,
    transformDirection: (selectCardDirection.value as TransformDirection) || 'auto',
    source,
    fileName: mainEntry.file.name,
  });

  btnSubmitAddCard.disabled = true;
  btnSubmitAddCard.textContent = 'Đang nạp 3D...';

  void (async () => {
    try {
      await loadAndCommitShowcaseCard(newCard, { commitToCatalog: true });
      closeAddCardModal();
      const caps = movieRig?.capabilities;
      showToast(
        caps?.hasTransformAnimation
          ? `Đã thêm thẻ "${newCard.name}" (có animation biến hình) vào Showroom!`
          : `Đã thêm thẻ "${newCard.name}" vào Showroom!`
      );
    } catch (err) {
      console.error(err);
      const msg =
        err instanceof ModelLoadError
          ? err.message
          : `Không thể nạp file ${mainEntry.file.name}. Vui lòng kiểm tra định dạng .glb/.gltf hợp lệ.`;
      setModalError(msg);
      showToast(msg);
    } finally {
      btnSubmitAddCard.disabled = false;
      btnSubmitAddCard.textContent = 'Thêm & Hiển thị';
    }
  })();
});

// --- Event Listeners ---
btnTransform.addEventListener('click', () => {
  if (!supportsTransform()) return;
  const goRobot = isAnimating ? animTargetT < 0.5 : transformT < 0.5;
  startTransform(goRobot);
});

slider.addEventListener('input', () => {
  if (!supportsTransform()) return;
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

btnFlipTransform.addEventListener('click', () => {
  if (!isMovieRigActive() || !movieRig || !movieRig.capabilities.hasTransformAnimation) return;
  audio.playUiClick();
  movieRig.setReverseTransform(!movieRig.isTransformReversed());
  showToast(
    movieRig.isTransformReversed()
      ? 'Đã đảo chiều animation: Robot (0s) → Xe'
      : 'Đã đảo chiều animation: Xe (0s) → Robot'
  );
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
  if (isMovieRigActive()) {
    applyCardBrandingToShowroom(getActiveCard());
  }
  renderModelCardsBar();
  syncHud();
  showToast(isMovieRigActive() ? `Đã quay về thẻ ${getActiveCard().name}` : 'Đã gỡ file Xe .GLB');
});

btnClearRobot.addEventListener('click', () => {
  audio.playUiClick();
  slotUserControlled.robot = true;
  slotRequestSeq.robot++;
  dualEngine.setAsset('robot', null, scanMode);
  if (isMovieRigActive()) {
    applyCardBrandingToShowroom(getActiveCard());
  }
  renderModelCardsBar();
  syncHud();
  showToast(isMovieRigActive() ? `Đã quay về thẻ ${getActiveCard().name}` : 'Đã gỡ file Robot .GLB');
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
  if (!supportsMask()) {
    showToast('Mặt nạ chiến đấu chỉ khả dụng với mô hình có khớp mặt nạ (Bone_mask)');
    return;
  }
  battleMask = !battleMask;
  if (battleMask && transformT < 0.9 && supportsTransform()) {
    startTransform(true);
    showToast('Đang biến hình và đóng mặt nạ chiến đấu');
  } else {
    audio.playBattleMask(battleMask);
  }
  syncHud();
});

function triggerBlasterShot() {
  let origin: THREE.Vector3;
  if (isMovieRigActive() && movieRig && movieRig.capabilities.hasBlaster) {
    origin = movieRig.fireBlaster();
  } else if (!isMovieRigActive() && dualEngine.hasRiggedRobotBones()) {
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
    showToast('Pháo năng lượng cần mô hình Robot có khớp pháo tay');
    return;
  }
  blasterMode = !blasterMode;
  if (blasterMode && transformT < 0.9 && supportsTransform()) {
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
  if (!addCardModal.classList.contains('hidden')) {
    if (e.key === 'Escape') {
      closeAddCardModal();
    }
    return;
  }
  if (
    (e.target instanceof HTMLInputElement && e.target.type !== 'range') ||
    e.target instanceof HTMLTextAreaElement ||
    e.target instanceof HTMLSelectElement
  ) {
    return;
  }

  if (e.code === 'Space') {
    if (!supportsTransform()) return;
    e.preventDefault();
    const goRobot = isAnimating ? animTargetT < 0.5 : transformT < 0.5;
    startTransform(goRobot);
  } else if (e.key === 'm' || e.key === 'M') {
    if (supportsMask()) btnMask.click();
  } else if (e.key === 'f' || e.key === 'F') {
    if (canFireBlasterNow()) {
      triggerBlasterShot();
    } else if (supportsBlaster()) {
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

  const activeAccentHex =
    movieActive && currentLivery === 'bumblebee'
      ? getActiveCard().accentHex
      : materials.getCurrentLivery().optic;
  hangar.update(dt, elapsed, transformT, activeAccentHex);

  if (!userControllingCamera && cameraMode !== 'free') {
    const pf = getPortraitFactor();
    if (cameraMode === 'cinematic') {
      const midArc = Math.sin(transformT * Math.PI);
      const idleOrbit = Math.sin(elapsed * 0.22) * (0.34 * (1 - pf * 0.45));
      const combatZoom = blasterMode && transformT > 0.88 && supportsBlaster() ? 1 : 0;

      const portraitPullback = 1 + pf * THREE.MathUtils.lerp(0.36, 0.28, transformT);
      const baseX =
        THREE.MathUtils.lerp(-4.35, 2.25, transformT) - midArc * 0.4 - combatZoom * 0.42 + idleOrbit;
      const baseY =
        THREE.MathUtils.lerp(1.72, 2.02, transformT) + midArc * 0.16 - combatZoom * 0.16;
      const baseZ =
        THREE.MathUtils.lerp(7.45, 9.25, transformT) + midArc * 0.45 - combatZoom * 0.6;

      desiredCamPos.set(
        baseX * portraitPullback,
        baseY + pf * THREE.MathUtils.lerp(0.35, 0.22, transformT),
        baseZ * portraitPullback
      );
      desiredTarget.set(
        combatZoom * 0.12,
        THREE.MathUtils.lerp(1.26, 1.56, transformT) +
          combatZoom * 0.06 -
          pf * THREE.MathUtils.lerp(0.14, 0.18, transformT),
        THREE.MathUtils.lerp(-0.1, 0.12, transformT)
      );
    } else if (cameraMode === 'closeup') {
      const sway = Math.sin(elapsed * 0.4) * 0.18;
      const closePullback = 1 + pf * 0.55;
      const botHeadY =
        movieActive && movieRig && !movieRig.capabilities.isBumblebeeRemaster
          ? movieRig.calibratedRobotHeight * 0.86
          : 3.22;
      const botCloseZ =
        movieActive && movieRig && !movieRig.capabilities.isBumblebeeRemaster ? 3.15 : 2.45;
      desiredCamPos.set(
        (THREE.MathUtils.lerp(2.55, 0.88, transformT) + sway) * closePullback,
        THREE.MathUtils.lerp(1.05, botHeadY + 0.04, transformT) + pf * 0.12,
        THREE.MathUtils.lerp(3.4, botCloseZ, transformT) * closePullback
      );
      desiredTarget.set(0, THREE.MathUtils.lerp(0.68, botHeadY, transformT) - pf * 0.14, 0.16);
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

renderModelCardsBar();
syncHud();
void autoLoadLocalModels();
animate();
