import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  computeCrosshairGapPx,
  computeRenderViewport,
  isGameplayKey,
  isPrimaryFireButton,
  rotateWeapon,
  shouldSuppressGameplayKeyDefault,
  simulationYawToCameraYaw
} from '../../src/game/runtime/gameRuntime';

describe('runtime camera yaw mapping', () => {
  it('aligns simulation yaw 0 with +X camera forward', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.rotation.order = 'YXZ';
    camera.rotation.y = simulationYawToCameraYaw(0);

    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);

    expect(direction.x).toBeCloseTo(1, 6);
    expect(direction.z).toBeCloseTo(0, 6);
  });

  it('aligns simulation yaw PI/2 with +Z camera forward', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.rotation.order = 'YXZ';
    camera.rotation.y = simulationYawToCameraYaw(Math.PI / 2);

    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);

    expect(direction.x).toBeCloseTo(0, 6);
    expect(direction.z).toBeCloseTo(1, 6);
  });

  it('only treats left mouse button as fire input', () => {
    expect(isPrimaryFireButton(0)).toBe(true);
    expect(isPrimaryFireButton(1)).toBe(false);
    expect(isPrimaryFireButton(2)).toBe(false);
  });

  it('recognizes movement and weapon control keys for default-behavior suppression', () => {
    expect(isGameplayKey('w')).toBe(true);
    expect(isGameplayKey('ArrowUp')).toBe(true);
    expect(isGameplayKey('2')).toBe(true);
    expect(isGameplayKey('Shift')).toBe(true);
    expect(isGameplayKey('c')).toBe(true);
    expect(isGameplayKey('v')).toBe(true);
    expect(isGameplayKey('x')).toBe(true);
    expect(isGameplayKey('q')).toBe(true);
    expect(isGameplayKey('f')).toBe(true);
    expect(isGameplayKey(' ')).toBe(true);
    expect(isGameplayKey('Enter')).toBe(false);
  });

  it('does not suppress browser shortcuts that use modifier keys', () => {
    expect(shouldSuppressGameplayKeyDefault({ key: 'r' })).toBe(true);
    expect(shouldSuppressGameplayKeyDefault({ key: 'Shift', code: 'ShiftLeft' })).toBe(true);
    expect(shouldSuppressGameplayKeyDefault({ key: 'c', code: 'KeyC' })).toBe(true);
    expect(shouldSuppressGameplayKeyDefault({ key: 'v', code: 'KeyV' })).toBe(true);
    expect(shouldSuppressGameplayKeyDefault({ key: 'x', code: 'KeyX' })).toBe(true);
    expect(shouldSuppressGameplayKeyDefault({ key: 'q', code: 'KeyQ' })).toBe(true);
    expect(shouldSuppressGameplayKeyDefault({ key: 'f', code: 'KeyF' })).toBe(true);
    expect(shouldSuppressGameplayKeyDefault({ key: 'r', ctrlKey: true })).toBe(false);
    expect(shouldSuppressGameplayKeyDefault({ key: '1', metaKey: true })).toBe(false);
    expect(shouldSuppressGameplayKeyDefault({ key: 'ArrowUp', altKey: true })).toBe(false);
  });

  it('uses render target dimensions for aspect ratio when min-size clamps apply', () => {
    const viewport = computeRenderViewport(200, 900, 0.54);

    expect(viewport.width).toBe(320);
    expect(viewport.height).toBe(486);
    expect(viewport.aspect).toBeCloseTo(320 / 486, 6);
  });

  it('keeps aspect finite for zero-sized window measurements', () => {
    const viewport = computeRenderViewport(0, 0, 0.54);

    expect(viewport.width).toBe(320);
    expect(viewport.height).toBe(200);
    expect(Number.isFinite(viewport.aspect)).toBe(true);
    expect(viewport.aspect).toBeCloseTo(1.6, 6);
  });

  it('expands crosshair gap as movement and recoil increase', () => {
    const base = computeCrosshairGapPx(0, 0, 'rifle');
    const moving = computeCrosshairGapPx(1, 0, 'rifle');
    const firing = computeCrosshairGapPx(0, 0.04, 'rifle');

    expect(moving).toBeGreaterThan(base);
    expect(firing).toBeGreaterThan(moving);
  });

  it('keeps shotgun crosshair responsive to movement and recoil', () => {
    const base = computeCrosshairGapPx(0, 0, 'shotgun');
    const moving = computeCrosshairGapPx(1, 0, 'shotgun');
    const firing = computeCrosshairGapPx(0, 0.06, 'shotgun');

    expect(moving).toBeGreaterThan(base);
    expect(firing).toBeGreaterThan(base);
  });

  it('keeps crosshair gap within bounded range', () => {
    expect(computeCrosshairGapPx(-2, -1, 'pistol')).toBeGreaterThanOrEqual(7.2);
    expect(computeCrosshairGapPx(100, 100, 'shotgun')).toBeLessThanOrEqual(28.5);
  });

  it('cycles weapons deterministically for mouse wheel switching', () => {
    expect(rotateWeapon('pistol', 1)).toBe('rifle');
    expect(rotateWeapon('rifle', 1)).toBe('shotgun');
    expect(rotateWeapon('shotgun', 1)).toBe('sniper');
    expect(rotateWeapon('sniper', 1)).toBe('smg');
    expect(rotateWeapon('smg', 1)).toBe('pistol');
    expect(rotateWeapon('pistol', -1)).toBe('smg');
    expect(rotateWeapon('smg', -1)).toBe('sniper');
  });

  it('does not suppress Escape key default so browser can close dialogs', () => {
    // Escape is handled by the runtime's internal pause toggle, not via
    // shouldSuppressGameplayKeyDefault — browsers should keep its native behavior.
    expect(isGameplayKey('Escape')).toBe(false);
    expect(shouldSuppressGameplayKeyDefault({ key: 'Escape', code: 'Escape' })).toBe(false);
  });

  it('still suppresses gameplay keys when Escape is not involved', () => {
    // Sanity-check: normal gameplay keys remain suppressed post-pause implementation.
    expect(shouldSuppressGameplayKeyDefault({ key: 'r', code: 'KeyR' })).toBe(true);
    expect(shouldSuppressGameplayKeyDefault({ key: 'v', code: 'KeyV' })).toBe(true);
    expect(shouldSuppressGameplayKeyDefault({ key: 'f', code: 'KeyF' })).toBe(true);
  });
});
