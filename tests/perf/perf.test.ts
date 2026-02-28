import { describe, expect, it } from 'vitest';
import { TacticalSimulation } from '../../src/game/simulation';

describe('simulation performance', () => {
  it('steps thousands of frames within CI budget', () => {
    const simulation = new TacticalSimulation({
      seed: 101,
      botCount: 5,
      roundSeconds: 120,
      playerHealth: 200
    });

    const start = performance.now();

    for (let step = 0; step < 5000; step += 1) {
      simulation.setInput({
        moveForward: Math.sin(step * 0.03),
        moveRight: Math.cos(step * 0.02),
        lookYaw: step * 0.01,
        fire: step % 2 === 0,
        reload: step % 97 === 0,
        switchWeapon: step % 200 === 0 ? 'pistol' : null
      });
      simulation.step(1 / 120);
      if (simulation.getSnapshot().roundOver) {
        break;
      }
    }

    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(3500);
  });
});
