import type { GlbSource } from '../scene/glbLoader';

export type FactionId = 'autobot' | 'decepticon';
export type TransformDirection = 'auto' | 'car-to-bot' | 'bot-to-car';
export type ModelRigProfile = 'bumblebee-remaster' | 'optimus-remaster' | 'generic';

export interface ModelClipPatterns {
  transform?: RegExp;
  vehicleIdle?: RegExp;
  robotIdle?: RegExp;
}

export interface ShowcaseModelCard {
  id: string;
  name: string;
  shortName: string;
  wallTitle: string;
  wallSubtitle: string;
  specTitle: string;
  specSubtitle: string;
  vehicleLabel: string;
  robotLabel: string;
  faction: FactionId;
  accentHex: number;
  swatchHex: string;
  source: GlbSource;
  isBuiltIn?: boolean;
  profile?: ModelRigProfile;
  transformDirection?: TransformDirection;
  transformDurationSec?: number;
  yawOffsetDeg?: number;
  targetRobotHeight?: number;
  maxVehicleLength?: number;
  clipPatterns?: ModelClipPatterns;
}

export interface CardAccentPreset {
  id: string;
  label: string;
  swatchHex: string;
  accentHex: number;
}

export const CARD_ACCENT_PRESETS: CardAccentPreset[] = [
  { id: 'gold', label: 'Vàng Autobot', swatchHex: '#f4b400', accentHex: 0xf4b400 },
  { id: 'cyan', label: 'Xanh Energon', swatchHex: '#38d9ff', accentHex: 0x38d9ff },
  { id: 'crimson', label: 'Đỏ Optimus', swatchHex: '#e63946', accentHex: 0xe63946 },
  { id: 'violet', label: 'Tím Decepticon', swatchHex: '#9b6bff', accentHex: 0x9b6bff },
  { id: 'silver', label: 'Bạc Titan', swatchHex: '#c8d4e3', accentHex: 0xc8d4e3 },
];

/**
 * Danh sách thẻ mô hình mặc định của Showroom.
 * Để thêm nhân vật mới vĩnh viễn vào web:
 * 1. Đặt file .glb (đã nén bằng `npm run optimize-glb -- public/models/ten_file.glb`) vào `public/models/`
 * 2. Thêm 1 object mới vào mảng bên dưới (xem mẫu Optimus Prime / Megatron đang comment sẵn).
 */
export const DEFAULT_SHOWCASE_CATALOG: ShowcaseModelCard[] = [
  {
    id: 'bumblebee-b127',
    name: 'Bumblebee B-127',
    shortName: 'B-127',
    wallTitle: 'B-127',
    wallSubtitle: 'CAMARO',
    specTitle: 'CAMARO CONCEPT',
    specSubtitle: 'B-127 AUTOBOT · TRANSFORMING SHOWCASE',
    vehicleLabel: 'Chevrolet Camaro Concept',
    robotLabel: 'Bumblebee B-127',
    faction: 'autobot',
    accentHex: 0x38d9ff,
    swatchHex: '#f4b400',
    source: 'models/bumblebee_transform.glb',
    isBuiltIn: true,
    profile: 'bumblebee-remaster',
    transformDirection: 'bot-to-car',
    targetRobotHeight: 4.15,
    maxVehicleLength: 5.05,
  },
  {
    id: 'optimus-prime',
    name: 'Optimus Prime',
    shortName: 'Optimus',
    wallTitle: 'OPTIMUS',
    wallSubtitle: 'FREIGHTLINER',
    specTitle: 'FREIGHTLINER FLA',
    specSubtitle: 'OPTIMUS PRIME · AUTOBOT COMMANDER',
    vehicleLabel: 'Freightliner FLA Cabover',
    robotLabel: 'Optimus Prime',
    faction: 'autobot',
    accentHex: 0x38d9ff,
    swatchHex: '#e63946',
    source: 'models/optimus_transform.glb',
    isBuiltIn: true,
    profile: 'optimus-remaster',
    transformDirection: 'car-to-bot',
    transformDurationSec: 5.8,
    targetRobotHeight: 4.35,
    maxVehicleLength: 5.05,
    clipPatterns: {
      transform: /change[ _-]?form|transform/i,
    },
  },
  /* --- MẪU THÊM NHÂN VẬT MỚI (chỉ cần bỏ comment khi đã có file .glb trong public/models/) ---
  {
    id: 'megatron-decepticon',
    name: 'Megatron',
    shortName: 'Megatron',
    wallTitle: 'D-16',
    wallSubtitle: 'DECEPTICON',
    specTitle: 'CYBERTRONIAN JET',
    specSubtitle: 'MEGATRON · DECEPTICON LEADER',
    vehicleLabel: 'Cybertronian Alt-Mode',
    robotLabel: 'Megatron',
    faction: 'decepticon',
    accentHex: 0x9b6bff,
    swatchHex: '#9b6bff',
    source: 'models/megatron_transform.glb',
    isBuiltIn: true,
    profile: 'generic',
    transformDirection: 'auto',
    targetRobotHeight: 4.42,
    maxVehicleLength: 5.05,
  },
  */
];

export function resolveCardSource(source: GlbSource, baseUrl: string): GlbSource {
  if (typeof source !== 'string') return source;
  if (/^(https?:|blob:|data:|\/)/i.test(source)) return source;
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${source.replace(/^\/+/, '')}`;
}

export interface CreateCustomCardParams {
  name: string;
  subtitle?: string;
  faction: FactionId;
  swatchHex: string;
  accentHex: number;
  transformDirection: TransformDirection;
  source: GlbSource;
  fileName: string;
}

function cleanFileStem(fileName: string): string {
  return fileName
    .replace(/\.(glb|gltf)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createCustomModelCard(params: CreateCustomCardParams): ShowcaseModelCard {
  const fallbackStem = cleanFileStem(params.fileName) || 'Custom Mech';
  const displayName = params.name.trim() || fallbackStem;
  const subRaw = params.subtitle?.trim() || (params.faction === 'decepticon' ? 'DECEPTICON' : 'AUTOBOT');
  const shortName =
    displayName.length > 16 ? `${displayName.slice(0, 15).trim()}…` : displayName;
  const wallTitle = displayName.toUpperCase().slice(0, 14);
  const wallSubtitle = subRaw.toUpperCase().slice(0, 18);
  const factionLabel = params.faction === 'decepticon' ? 'DECEPTICON' : 'AUTOBOT';

  return {
    id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: displayName,
    shortName,
    wallTitle,
    wallSubtitle,
    specTitle: wallSubtitle || wallTitle,
    specSubtitle: `${wallTitle} · ${factionLabel} SHOWCASE`,
    vehicleLabel: params.subtitle?.trim() || `${displayName} · Dạng 0%`,
    robotLabel: displayName,
    faction: params.faction,
    accentHex: params.accentHex,
    swatchHex: params.swatchHex,
    source: params.source,
    isBuiltIn: false,
    profile: 'generic',
    transformDirection: params.transformDirection,
    targetRobotHeight: 4.25,
    maxVehicleLength: 5.05,
  };
}
