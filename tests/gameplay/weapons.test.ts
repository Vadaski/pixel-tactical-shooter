import { describe, expect, it } from 'vitest';
import { TacticalSimulation } from '../../src/game/simulation';
import type { TacticalMap, WeaponId } from '../../src/game/types';
import { WEAPONS } from '../../src/game/weapons';

const RANGE_MAP: TacticalMap = {
  id: 'range',
  name: 'Range',
  bounds: {
    minX: -100,
    maxX: 100,
    minZ: -30,
    maxZ: 30
  },
  walls: [],
  playerSpawn: { x: 0, z: 0 },
  botSpawns: [{ x: 80, z: 0 }]
};

function countShots(weapon: WeaponId): number {
  const simulation = new TacticalSimulation({
    seed: 5,
    map: RANGE_MAP,
    botCount: 1,
    roundSeconds: 999,
    playerHealth: 999
  });

  let shots = 0;

  for (let step = 0; step < 120; step += 1) {
    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: true,
      reload: false,
      switchWeapon: step === 0 ? weapon : null
    });

    const events = simulation.step(1 / 60);
    shots += events.filter((event) => event.type === 'fire' && event.actorId === 'player').length;
  }

  return shots;
}

describe('weapon differentiation', () => {
  it('maintains differentiated fire rates', () => {
    const pistolShots = countShots('pistol');
    const rifleShots = countShots('rifle');
    const shotgunShots = countShots('shotgun');

    expect(rifleShots).toBeGreaterThan(pistolShots);
    expect(pistolShots).toBeGreaterThan(shotgunShots);
  });

  it('defines differentiated damage and spread characteristics', () => {
    expect(WEAPONS.rifle.damage).toBeLessThan(WEAPONS.pistol.damage);
    expect(WEAPONS.shotgun.pellets).toBeGreaterThan(WEAPONS.rifle.pellets);
    expect(WEAPONS.shotgun.spread).toBeGreaterThan(WEAPONS.rifle.spread);
    expect(WEAPONS.rifle.fireRate).toBeGreaterThan(WEAPONS.pistol.fireRate);
  });
});
