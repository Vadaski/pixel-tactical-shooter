import { describe, expect, it } from 'vitest';
import { CROSSFIRE_DEPOT_MAP, TRAINING_MAP } from '../../src/game/map';
import { NavigationMachine } from '../../src/app/navigation';
import { DEFAULT_SETTINGS, loadSettings, sanitizeSettings, saveSettings } from '../../src/app/settings';

describe('UI state primitives', () => {
  it('enforces navigation transitions', () => {
    const nav = new NavigationMachine();

    expect(nav.current).toBe('menu');
    expect(nav.transition('round-end')).toBe(false);
    expect(nav.transition('tutorial')).toBe(true);
    expect(nav.transition('settings')).toBe(true);
    expect(nav.transition('playing')).toBe(true);
    expect(nav.transition('tutorial')).toBe(false);
  });

  it('supports forced transitions for system-level screen changes', () => {
    const nav = new NavigationMachine();

    nav.force('round-end');
    expect(nav.current).toBe('round-end');

    nav.force('menu');
    expect(nav.current).toBe('menu');
  });

  it('sanitizes user settings ranges', () => {
    const sanitized = sanitizeSettings({
      botCount: 999,
      roundSeconds: -1,
      mouseSensitivity: 2,
      sfxVolume: -5,
      mapId: 'unknown-map',
      botDifficulty: 'impossible' as never,
      heroId: 'ghost' as never
    });

    expect(sanitized.botCount).toBe(5);
    expect(sanitized.roundSeconds).toBe(30);
    expect(sanitized.mouseSensitivity).toBe(0.009);
    expect(sanitized.sfxVolume).toBe(0);
    expect(sanitized.mapId).toBe(TRAINING_MAP.id);
    expect(sanitized.botDifficulty).toBe('normal');
    expect(sanitized.heroId).toBe('vanguard');
  });

  it('retains default settings shape', () => {
    expect(DEFAULT_SETTINGS).toEqual({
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
    });
  });

  it('falls back to defaults when storage access throws', () => {
    const storage = {
      getItem() {
        throw new DOMException('blocked', 'SecurityError');
      }
    } as unknown as Storage;

    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('ignores storage write errors', () => {
    const storage = {
      setItem() {
        throw new DOMException('blocked', 'SecurityError');
      }
    } as unknown as Storage;

    expect(() => saveSettings(DEFAULT_SETTINGS, storage)).not.toThrow();
  });

  it('falls back when window.localStorage getter throws', () => {
    const existingWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    try {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {}
      });
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new Error('blocked');
        }
      });

      expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
      expect(() => saveSettings(DEFAULT_SETTINGS)).not.toThrow();
    } finally {
      if (existingWindowDescriptor) {
        Object.defineProperty(globalThis, 'window', existingWindowDescriptor);
      } else {
        Reflect.deleteProperty(globalThis, 'window');
      }
    }
  });

  it('normalizes non-finite settings to safe defaults', () => {
    const sanitized = sanitizeSettings({
      botCount: Number.NaN,
      roundSeconds: Number.NaN,
      mouseSensitivity: Number.NaN,
      sfxVolume: Number.NaN
    });

    expect(sanitized).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid map and difficulty values', () => {
    const sanitized = sanitizeSettings({
      mapId: TRAINING_MAP.id,
      botDifficulty: 'hard'
    });

    expect(sanitized.mapId).toBe(TRAINING_MAP.id);
    expect(sanitized.botDifficulty).toBe('hard');
  });

  it('clamps bot count to selected map spawn capacity', () => {
    const sanitized = sanitizeSettings({
      mapId: CROSSFIRE_DEPOT_MAP.id,
      botCount: 999
    });

    expect(sanitized.mapId).toBe(CROSSFIRE_DEPOT_MAP.id);
    expect(sanitized.botCount).toBe(CROSSFIRE_DEPOT_MAP.botSpawns.length);
  });
});
