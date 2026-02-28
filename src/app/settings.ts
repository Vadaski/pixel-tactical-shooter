import { getMapById, TRAINING_MAP } from '../game/map';
import { sanitizeHeroId } from '../game/heroes';
import type { AttachmentId, BotDifficulty, HeroId, WeaponId } from '../game/types';
import { ATTACHMENT_IDS } from '../game/weapons';

export interface UserSettings {
  botCount: number;
  roundSeconds: number;
  mouseSensitivity: number;
  sfxVolume: number;
  mapId: string;
  botDifficulty: BotDifficulty;
  heroId: HeroId;
  renderScale: number;
  attachments: Record<WeaponId, AttachmentId | null>;
  waveMode: boolean;
  telemetryEnabled: boolean;
}

export const RENDER_SCALE_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: 'Low (0.5×)', value: 0.5 },
  { label: 'Medium (0.75×)', value: 0.75 },
  { label: 'High (1.0×)', value: 1.0 }
];

export const DEFAULT_SETTINGS: UserSettings = {
  botCount: 3,
  roundSeconds: 90,
  mouseSensitivity: 0.0025,
  sfxVolume: 0.45,
  mapId: TRAINING_MAP.id,
  botDifficulty: 'normal',
  heroId: 'vanguard',
  renderScale: 0.75,
  attachments: {
    pistol: null,
    rifle: null,
    shotgun: null,
    sniper: null,
    smg: null,
  },
  waveMode: false,
  telemetryEnabled: false,
};

const SETTINGS_STORAGE_KEY = 'pixel-shooter-settings-v1';

export function loadSettings(storage: Storage | null = safeStorage()): UserSettings {
  if (!storage) {
    return { ...DEFAULT_SETTINGS };
  }

  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SETTINGS };
    }

    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: UserSettings, storage: Storage | null = safeStorage()): void {
  if (!storage) {
    return;
  }

  try {
    const sanitized = sanitizeSettings(settings);
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage exceptions in restricted browsing modes.
  }
}

export function sanitizeSettings(input: Partial<UserSettings>): UserSettings {
  const mapId = sanitizeMapId(input.mapId);
  const map = getMapById(mapId) ?? TRAINING_MAP;
  return {
    botCount: clampInt(input.botCount, DEFAULT_SETTINGS.botCount, 1, Math.max(1, map.botSpawns.length)),
    roundSeconds: clampInt(input.roundSeconds, DEFAULT_SETTINGS.roundSeconds, 30, 300),
    mouseSensitivity: clamp(input.mouseSensitivity, DEFAULT_SETTINGS.mouseSensitivity, 0.0008, 0.009),
    sfxVolume: clamp(input.sfxVolume, DEFAULT_SETTINGS.sfxVolume, 0, 1),
    mapId,
    botDifficulty: sanitizeBotDifficulty(input.botDifficulty),
    heroId: sanitizeHeroId(input.heroId),
    renderScale: sanitizeRenderScale(input.renderScale),
    attachments: sanitizeAttachments(input.attachments),
    waveMode: typeof input.waveMode === 'boolean' ? input.waveMode : DEFAULT_SETTINGS.waveMode,
    telemetryEnabled: typeof input.telemetryEnabled === 'boolean' ? input.telemetryEnabled : DEFAULT_SETTINGS.telemetryEnabled,
  };
}

function sanitizeRenderScale(value: number | undefined): number {
  if (!Number.isFinite(value) || (value as number) <= 0) {
    return DEFAULT_SETTINGS.renderScale;
  }
  const allowed = RENDER_SCALE_OPTIONS.map((o) => o.value);
  return allowed.includes(value as number) ? (value as number) : DEFAULT_SETTINGS.renderScale;
}

function safeStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function clamp(value: number | undefined, fallback: number, min: number, max: number): number {
  const normalized = Number.isFinite(value) ? (value as number) : fallback;
  return Math.max(min, Math.min(max, normalized));
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  return Math.floor(clamp(value, fallback, min, max));
}

function sanitizeMapId(mapId: string | undefined): string {
  if (!mapId) {
    return DEFAULT_SETTINGS.mapId;
  }
  const map = getMapById(mapId);
  return map ? map.id : DEFAULT_SETTINGS.mapId;
}

export function exportSettingsToJson(settings: UserSettings): string {
  return JSON.stringify(settings, null, 2);
}

export interface ImportResult {
  ok: boolean;
  settings?: UserSettings;
  error?: string;
}

export function importSettingsFromJson(json: string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: "Invalid JSON" };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "Expected a JSON object" };
  }

  const obj = parsed as Record<string, unknown>;
  const requiredKeys: ReadonlyArray<keyof UserSettings> = [
    "botCount",
    "roundSeconds",
    "mouseSensitivity",
    "sfxVolume",
    "mapId",
    "botDifficulty",
    "heroId",
    "renderScale",
    "attachments",
  ];

  for (const key of requiredKeys) {
    if (!(key in obj)) {
      return { ok: false, error: `Missing field: ${key}` };
    }
  }

  return { ok: true, settings: sanitizeSettings(obj as Partial<UserSettings>) };
}

function sanitizeAttachmentId(value: unknown): AttachmentId | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && (ATTACHMENT_IDS as string[]).includes(value)) {
    return value as AttachmentId;
  }
  return null;
}

function sanitizeAttachments(
  value: Partial<Record<WeaponId, AttachmentId | null>> | undefined
): Record<WeaponId, AttachmentId | null> {
  const defaults = DEFAULT_SETTINGS.attachments;
  if (!value || typeof value !== 'object') return { ...defaults };
  return {
    pistol: sanitizeAttachmentId(value.pistol),
    rifle: sanitizeAttachmentId(value.rifle),
    shotgun: sanitizeAttachmentId(value.shotgun),
    sniper: sanitizeAttachmentId(value.sniper),
    smg: sanitizeAttachmentId(value.smg),
  };
}

function sanitizeBotDifficulty(value: BotDifficulty | undefined): BotDifficulty {
  switch (value) {
    case 'easy':
    case 'normal':
    case 'hard':
      return value;
    default:
      return DEFAULT_SETTINGS.botDifficulty;
  }
}
