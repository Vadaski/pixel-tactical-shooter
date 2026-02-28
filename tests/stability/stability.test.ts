import { describe, expect, it } from 'vitest';
import { withFailSafe } from '../../src/core/safe';
import { TacticalSimulation } from '../../src/game/simulation';

describe('stability and fail-safe behavior', () => {
  it('captures runtime exceptions without throwing', () => {
    let captured = '';

    expect(() => {
      withFailSafe(
        'test-scope',
        (context) => {
          captured = `${context.scope}`;
        },
        () => {
          throw new Error('boom');
        }
      );
    }).not.toThrow();

    expect(captured).toBe('test-scope');
  });

  it('sanitizes non-finite player input and keeps stepping', () => {
    const simulation = new TacticalSimulation();

    simulation.setInput({
      moveForward: Number.NaN,
      moveRight: Number.POSITIVE_INFINITY,
      lookYaw: Number.NaN,
      fire: true,
      reload: false,
      switchWeapon: null
    });

    expect(() => simulation.step(1 / 60)).not.toThrow();

    const snapshot = simulation.getSnapshot();
    expect(Number.isFinite(snapshot.player.position.x)).toBe(true);
    expect(Number.isFinite(snapshot.player.position.z)).toBe(true);
  });

  it('does not corrupt state when step receives NaN delta time', () => {
    const simulation = new TacticalSimulation();

    simulation.step(Number.NaN);

    expect(Number.isFinite(simulation.getSnapshot().timeLeftSeconds)).toBe(true);
  });

  it('normalizes non-finite round settings at construction time', () => {
    const simulation = new TacticalSimulation({ roundSeconds: Number.NaN });
    const snapshot = simulation.getSnapshot();

    expect(Number.isFinite(snapshot.timeLeftSeconds)).toBe(true);
    expect(snapshot.timeLeftSeconds).toBeGreaterThan(0);
  });
});
