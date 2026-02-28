import { describe, expect, it } from 'vitest';
import { getHeroSpec } from '../../src/game/heroes';
import { CROSSFIRE_DEPOT_MAP, TRAINING_MAP, circleCollidesWithMap } from '../../src/game/map';
import { TacticalSimulation, getBotDifficultyTuning } from '../../src/game/simulation';
import { runDeterministicSimulation } from '../../src/game/testing/deterministic';
import type { TacticalMap } from '../../src/game/types';

const OPEN_DUEL_MAP: TacticalMap = {
  id: 'open-duel',
  name: 'Open Duel',
  bounds: {
    minX: -50,
    maxX: 50,
    minZ: -20,
    maxZ: 20
  },
  walls: [],
  playerSpawn: { x: 0, z: 0 },
  botSpawns: [{ x: 12, z: 0 }]
};

const CLOSE_DUEL_MAP: TacticalMap = {
  id: 'close-duel',
  name: 'Close Duel',
  bounds: {
    minX: -8,
    maxX: 8,
    minZ: -8,
    maxZ: 8
  },
  walls: [],
  playerSpawn: { x: 0, z: 0 },
  botSpawns: [{ x: 1.3, z: 0 }]
};

const OVERLAP_SPAWN_MAP: TacticalMap = {
  id: 'overlap-spawn',
  name: 'Overlap Spawn',
  bounds: {
    minX: -10,
    maxX: 10,
    minZ: -10,
    maxZ: 10
  },
  walls: [],
  playerSpawn: { x: 0, z: 0 },
  botSpawns: [{ x: 0, z: 0 }]
};

const PINCHED_OVERLAP_MAP: TacticalMap = {
  id: 'pinched-overlap',
  name: 'Pinched Overlap',
  bounds: {
    minX: -1,
    maxX: 1,
    minZ: -0.5,
    maxZ: 0.5
  },
  walls: [],
  playerSpawn: { x: -0.5, z: 0 },
  botSpawns: [{ x: -0.5, z: 0 }]
};

const THIN_WALL_TUNNEL_MAP: TacticalMap = {
  id: 'thin-wall-tunnel',
  name: 'Thin Wall Tunnel',
  bounds: {
    minX: -3,
    maxX: 3,
    minZ: -3,
    maxZ: 3
  },
  walls: [{ xMin: 0.1, xMax: 0.3, zMin: -2, zMax: 2 }],
  playerSpawn: { x: -1, z: 0 },
  botSpawns: []
};

const BODY_BLOCK_MAP: TacticalMap = {
  id: 'body-block',
  name: 'Body Block',
  bounds: {
    minX: -6,
    maxX: 6,
    minZ: -4,
    maxZ: 4
  },
  walls: [],
  playerSpawn: { x: 0, z: 0 },
  botSpawns: [{ x: 1.05, z: 0 }]
};

const THREE_BODY_OVERLAP_REGRESSION_MAP: TacticalMap = {
  id: 'three-body-overlap-regression',
  name: 'Three Body Overlap Regression',
  bounds: {
    minX: -6,
    maxX: 6,
    minZ: -6,
    maxZ: 6
  },
  walls: [],
  playerSpawn: { x: 0.5082957623526454, z: -1.989057115279138 },
  botSpawns: [
    { x: 0.5247639863286168, z: -1.7004265347961336 },
    { x: 0.7893225012812763, z: -2.1203950135037304 }
  ]
};

const WALL_PEEK_MAP: TacticalMap = {
  id: 'wall-peek',
  name: 'Wall Peek',
  bounds: {
    minX: -8,
    maxX: 8,
    minZ: -8,
    maxZ: 8
  },
  walls: [{ xMin: -0.6, xMax: 0.6, zMin: -1.3, zMax: 1.3 }],
  playerSpawn: { x: -6, z: 0 },
  botSpawns: [{ x: 6, z: 0 }]
};

describe('TacticalSimulation deterministic behavior', () => {
  it('produces identical event digest for same seed and input', () => {
    const inputScript = () => ({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: true,
      reload: false,
      switchWeapon: null
    });

    const a = runDeterministicSimulation({
      seed: 42,
      steps: 200,
      dt: 1 / 30,
      botCount: 1,
      roundSeconds: 120,
      map: OPEN_DUEL_MAP,
      botDifficulty: 'hard',
      inputScript
    });

    const b = runDeterministicSimulation({
      seed: 42,
      steps: 200,
      dt: 1 / 30,
      botCount: 1,
      roundSeconds: 120,
      map: OPEN_DUEL_MAP,
      botDifficulty: 'hard',
      inputScript
    });

    expect(a.eventDigest).toEqual(b.eventDigest);
    expect(a.eventDigest.length).toBeGreaterThan(0);
  });

  it('supports hit detection, death, and round-end victory', () => {
    const simulation = new TacticalSimulation({
      seed: 7,
      map: OPEN_DUEL_MAP,
      botCount: 1,
      roundSeconds: 120,
      playerHealth: 500,
      botDifficulty: 'easy'
    });

    let sawHit = false;
    let sawDeath = false;
    let sawRoundEnd = false;

    for (let step = 0; step < 1200; step += 1) {
      simulation.setInput({
        moveForward: 0,
        moveRight: 0,
        lookYaw: 0,
        fire: true,
        reload: false,
        switchWeapon: step === 0 ? 'shotgun' : null
      });

      const events = simulation.step(1 / 30);

      sawHit = sawHit || events.some((event) => event.type === 'hit' && event.actorId === 'player');
      sawDeath = sawDeath || events.some((event) => event.type === 'death' && event.targetId.startsWith('bot-'));
      sawRoundEnd = sawRoundEnd || events.some((event) => event.type === 'round-end' && event.result === 'victory');

      if (simulation.getSnapshot().roundOver) {
        break;
      }
    }

    const snapshot = simulation.getSnapshot();
    expect(sawHit).toBe(true);
    expect(sawDeath).toBe(true);
    expect(sawRoundEnd).toBe(true);
    expect(snapshot.roundOver).toBe(true);
    expect(snapshot.result).toBe('victory');
  });

  it('clamps bot count to the selected map spawn capacity', () => {
    const limitedMap: TacticalMap = {
      ...OPEN_DUEL_MAP,
      botSpawns: [{ x: 4, z: 2 }]
    };

    const simulation = new TacticalSimulation({
      map: limitedMap,
      botCount: 5
    });

    expect(simulation.getSnapshot().bots).toHaveLength(1);
  });

  it('keeps high-refresh timestep deltas instead of forcing a larger minimum', () => {
    const simulation = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 1,
      roundSeconds: 120
    });

    const before = simulation.getSnapshot().timeLeftSeconds;
    simulation.step(1 / 360);
    const after = simulation.getSnapshot().timeLeftSeconds;

    expect(before - after).toBeCloseTo(1 / 360, 6);
  });

  it('tracks hero ability cooldowns and emits ability events', () => {
    const simulation = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 0,
      heroId: 'vanguard'
    });

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null,
      abilityPrimary: true
    });
    const events = simulation.step(1 / 60);
    const snapshot = simulation.getSnapshot();

    expect(events.some((event) => event.type === 'ability' && event.slot === 'primary')).toBe(true);
    expect(snapshot.heroState.heroId).toBe('vanguard');
    expect(snapshot.heroState.primaryCooldownSeconds).toBeGreaterThan(0);
  });

  it('charges and consumes ultimate energy on activation', () => {
    const simulation = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 1,
      botDifficulty: 'easy',
      playerHealth: 5000,
      roundSeconds: 180,
      heroId: 'vanguard'
    });

    for (let i = 0; i < 4200; i += 1) {
      simulation.setInput({
        moveForward: 0,
        moveRight: 0,
        lookYaw: Math.PI,
        fire: false,
        reload: false,
        switchWeapon: null
      });
      simulation.step(1 / 60);
      const snapshot = simulation.getSnapshot();
      if (snapshot.roundOver || snapshot.heroState.ultimateCharge >= 100) {
        break;
      }
    }

    const chargedSnapshot = simulation.getSnapshot();
    expect(chargedSnapshot.heroState.ultimateCharge).toBeGreaterThanOrEqual(100);

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: Math.PI,
      fire: false,
      reload: false,
      switchWeapon: null,
      abilityUltimate: true
    });
    const events = simulation.step(1 / 60);
    const afterCast = simulation.getSnapshot();

    expect(events.some((event) => event.type === 'ability' && event.slot === 'ultimate')).toBe(true);
    expect(afterCast.heroState.ultimateCharge).toBeLessThan(5);
    expect(afterCast.heroState.ultimateActiveSeconds).toBeGreaterThan(0);
  });

  it('supports in-match hero swap and resets charged ultimate state', () => {
    const simulation = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 1,
      botDifficulty: 'easy',
      playerHealth: 5000,
      roundSeconds: 180,
      heroId: 'vanguard'
    });

    for (let i = 0; i < 900; i += 1) {
      simulation.setInput({
        moveForward: 0,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null
      });
      simulation.step(1 / 60);
    }
    const beforeSwap = simulation.getSnapshot();
    expect(beforeSwap.heroState.heroId).toBe('vanguard');
    expect(beforeSwap.heroState.ultimateCharge).toBeGreaterThan(10);

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null,
      switchHero: 'striker'
    });
    const events = simulation.step(1 / 60);
    const afterSwap = simulation.getSnapshot();

    expect(events.some((event) => event.type === 'hero-swap' && event.toHeroId === 'striker')).toBe(true);
    expect(afterSwap.heroState.heroId).toBe('striker');
    expect(afterSwap.heroState.ultimateCharge).toBe(0);
    expect(afterSwap.heroState.primaryCooldownSeconds).toBeGreaterThan(1);
    expect(afterSwap.heroState.secondaryCooldownSeconds).toBeGreaterThan(1.4);
    expect(afterSwap.player.maxHealth).toBe(getHeroSpec('striker').baseHealth);
  });

  it('drains and recovers sprint stamina based on input', () => {
    const simulation = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 1,
      playerHealth: 500,
      heroId: 'striker'
    });

    for (let i = 0; i < 120; i += 1) {
      simulation.setInput({
        moveForward: 1,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null,
        sprint: true
      });
      simulation.step(1 / 60);
    }
    const drained = simulation.getSnapshot().heroState.sprintStamina;

    for (let i = 0; i < 120; i += 1) {
      simulation.setInput({
        moveForward: 0,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null,
        sprint: false
      });
      simulation.step(1 / 60);
    }
    const recovered = simulation.getSnapshot().heroState.sprintStamina;

    expect(drained).toBeLessThan(100);
    expect(recovered).toBeGreaterThan(drained);
  });

  it('does not regenerate sprint stamina while sprint key remains held', () => {
    const simulation = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 1,
      playerHealth: 500,
      heroId: 'striker'
    });

    for (let i = 0; i < 220; i += 1) {
      simulation.setInput({
        moveForward: 1,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null,
        sprint: true
      });
      simulation.step(1 / 60);
    }
    const exhausted = simulation.getSnapshot().heroState.sprintStamina;

    for (let i = 0; i < 90; i += 1) {
      simulation.setInput({
        moveForward: 1,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null,
        sprint: true
      });
      simulation.step(1 / 60);
    }
    const stillHoldingSprint = simulation.getSnapshot().heroState.sprintStamina;

    expect(exhausted).toBeLessThan(5);
    expect(stillHoldingSprint).toBeLessThanOrEqual(exhausted + 1e-6);
  });

  it('applies crouch movement penalty and blocks jump while crouching', () => {
    const standing = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 1,
      playerHealth: 500,
      heroId: 'striker'
    });
    const crouching = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 1,
      playerHealth: 500,
      heroId: 'striker'
    });

    for (let i = 0; i < 45; i += 1) {
      standing.setInput({
        moveForward: 1,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null
      });
      standing.step(1 / 60);

      crouching.setInput({
        moveForward: 1,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null,
        crouch: true
      });
      crouching.step(1 / 60);
    }

    const standingSnapshot = standing.getSnapshot();
    const crouchSnapshot = crouching.getSnapshot();

    expect(crouchSnapshot.heroState.crouching).toBe(true);
    expect(crouchSnapshot.player.position.x).toBeLessThan(standingSnapshot.player.position.x);

    crouching.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null,
      crouch: true,
      jump: true
    });
    crouching.step(1 / 60);
    expect(crouching.getSnapshot().heroState.verticalOffset).toBe(0);
  });

  it('supports ADS movement penalty and aiming state', () => {
    const hipfire = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 0,
      playerHealth: 500,
      heroId: 'vanguard'
    });
    const ads = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 0,
      playerHealth: 500,
      heroId: 'vanguard'
    });

    for (let i = 0; i < 60; i += 1) {
      hipfire.setInput({
        moveForward: 1,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null
      });
      hipfire.step(1 / 60);

      ads.setInput({
        moveForward: 1,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        aim: true,
        reload: false,
        switchWeapon: null
      });
      ads.step(1 / 60);
    }

    const hipfireSnapshot = hipfire.getSnapshot();
    const adsSnapshot = ads.getSnapshot();
    expect(adsSnapshot.heroState.aiming).toBe(true);
    expect(adsSnapshot.player.position.x).toBeLessThan(hipfireSnapshot.player.position.x);
  });

  it('fires melee event, applies damage in range, and enforces cooldown', () => {
    const simulation = new TacticalSimulation({
      map: CLOSE_DUEL_MAP,
      botCount: 1,
      botDifficulty: 'easy',
      playerHealth: 5000,
      roundSeconds: 180,
      heroId: 'vanguard'
    });

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      melee: true,
      reload: false,
      switchWeapon: null
    });
    const firstEvents = simulation.step(1 / 60);
    const afterFirst = simulation.getSnapshot();
    const firstTargetHealth = afterFirst.bots[0]?.health ?? 0;

    expect(firstEvents.some((event) => event.type === 'melee' && event.actorId === 'player')).toBe(true);
    expect(firstEvents.some((event) => event.type === 'hit' && event.actorId === 'player')).toBe(true);
    expect(afterFirst.heroState.meleeCooldownSeconds).toBeGreaterThan(0.5);

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      melee: true,
      reload: false,
      switchWeapon: null
    });
    const secondEvents = simulation.step(1 / 60);
    const afterSecond = simulation.getSnapshot();

    expect(secondEvents.some((event) => event.type === 'melee')).toBe(false);
    expect(afterSecond.bots[0]?.health).toBe(firstTargetHealth);

    for (let i = 0; i < 45; i += 1) {
      simulation.setInput({
        moveForward: 0,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        melee: false,
        reload: false,
        switchWeapon: null
      });
      simulation.step(1 / 60);
    }

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      melee: true,
      reload: false,
      switchWeapon: null
    });
    const thirdEvents = simulation.step(1 / 60);
    expect(thirdEvents.some((event) => event.type === 'melee')).toBe(true);
  });

  it('supports jump arc with return to ground', () => {
    const simulation = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 1,
      playerHealth: 500,
      heroId: 'support'
    });

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null,
      jump: true
    });
    simulation.step(1 / 60);
    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null
    });
    simulation.step(1 / 60);
    const afterJump = simulation.getSnapshot().heroState.verticalOffset;

    for (let i = 0; i < 120; i += 1) {
      simulation.setInput({
        moveForward: 0,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null
      });
      simulation.step(1 / 60);
    }
    const landed = simulation.getSnapshot().heroState.verticalOffset;

    expect(afterJump).toBeGreaterThan(0);
    expect(landed).toBe(0);
  });

  it('lets support pulse clear active reload lock immediately', () => {
    const simulation = new TacticalSimulation({
      map: OPEN_DUEL_MAP,
      botCount: 1,
      playerHealth: 500,
      heroId: 'support'
    });

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: true,
      reload: false,
      switchWeapon: null
    });
    simulation.step(1 / 60);

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: true,
      switchWeapon: null
    });
    simulation.step(1 / 60);
    expect(simulation.getSnapshot().player.arsenal.rifle.reloadSecondsLeft).toBeGreaterThan(0);

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null,
      abilityPrimary: true
    });
    simulation.step(1 / 60);

    expect(simulation.getSnapshot().player.arsenal.rifle.reloadSecondsLeft).toBe(0);
  });

  it('uses training-map bot spawns that do not collide with walls', () => {
    for (const spawn of TRAINING_MAP.botSpawns) {
      expect(circleCollidesWithMap(spawn, 0.5, TRAINING_MAP)).toBe(false);
    }
  });

  it('spawns player and bots from the selected map', () => {
    const simulation = new TacticalSimulation({
      map: CROSSFIRE_DEPOT_MAP,
      botCount: 2
    });

    const snapshot = simulation.getSnapshot();
    expect(snapshot.player.position).toEqual(CROSSFIRE_DEPOT_MAP.playerSpawn);
    expect(snapshot.bots[0].position).toEqual(CROSSFIRE_DEPOT_MAP.botSpawns[0]);
    expect(snapshot.bots[1].position).toEqual(CROSSFIRE_DEPOT_MAP.botSpawns[1]);
  });

  it('exposes distinct tuning values across bot difficulties', () => {
    const easy = getBotDifficultyTuning('easy');
    const normal = getBotDifficultyTuning('normal');
    const hard = getBotDifficultyTuning('hard');

    expect(easy.moveSpeedMultiplier).toBeLessThan(normal.moveSpeedMultiplier);
    expect(normal.moveSpeedMultiplier).toBeLessThan(hard.moveSpeedMultiplier);
    expect(easy.reactionDelaySeconds).toBeGreaterThan(normal.reactionDelaySeconds);
    expect(normal.reactionDelaySeconds).toBeGreaterThan(hard.reactionDelaySeconds);
    expect(easy.aimJitter).toBeGreaterThan(hard.aimJitter);
    expect(easy.strafeHoldMinSeconds).toBeGreaterThan(normal.strafeHoldMinSeconds);
    expect(normal.strafeHoldMinSeconds).toBeGreaterThan(hard.strafeHoldMinSeconds);
    expect(easy.strafeHoldMaxSeconds).toBeGreaterThan(normal.strafeHoldMaxSeconds);
    expect(normal.strafeHoldMaxSeconds).toBeGreaterThan(hard.strafeHoldMaxSeconds);
    expect(easy.peekHoldMinSeconds).toBeGreaterThan(normal.peekHoldMinSeconds);
    expect(normal.peekHoldMinSeconds).toBeGreaterThan(hard.peekHoldMinSeconds);
    expect(easy.peekHoldMaxSeconds).toBeGreaterThan(normal.peekHoldMaxSeconds);
    expect(normal.peekHoldMaxSeconds).toBeGreaterThan(hard.peekHoldMaxSeconds);
    expect(easy.coverHoldMinSeconds).toBeGreaterThan(normal.coverHoldMinSeconds);
    expect(normal.coverHoldMinSeconds).toBeGreaterThan(hard.coverHoldMinSeconds);
    expect(easy.coverHoldMaxSeconds).toBeGreaterThan(normal.coverHoldMaxSeconds);
    expect(normal.coverHoldMaxSeconds).toBeGreaterThan(hard.coverHoldMaxSeconds);
  });

  it('separates overlapping fighters instead of leaving body intersections', () => {
    const simulation = new TacticalSimulation({
      map: OVERLAP_SPAWN_MAP,
      botCount: 1,
      roundSeconds: 60
    });

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null
    });

    simulation.step(1 / 60);
    const snapshot = simulation.getSnapshot();
    const player = snapshot.player;
    const bot = snapshot.bots[0];

    const distance = Math.hypot(player.position.x - bot.position.x, player.position.z - bot.position.z);
    expect(distance).toBeGreaterThanOrEqual(player.radius + bot.radius - 1e-3);
  });

  it('fully resolves overlap when one fighter starts pinned against a boundary', () => {
    const simulation = new TacticalSimulation({
      map: PINCHED_OVERLAP_MAP,
      botCount: 1,
      roundSeconds: 60
    });

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null
    });

    simulation.step(1 / 60);
    const snapshot = simulation.getSnapshot();
    const player = snapshot.player;
    const bot = snapshot.bots[0];

    const distance = Math.hypot(player.position.x - bot.position.x, player.position.z - bot.position.z);
    expect(distance).toBeGreaterThanOrEqual(player.radius + bot.radius - 1e-3);
  });

  it('prevents tunneling through thin walls on large frame deltas', () => {
    const simulation = new TacticalSimulation({
      map: THIN_WALL_TUNNEL_MAP,
      botCount: 0,
      roundSeconds: 60
    });

    simulation.setInput({
      moveForward: 1,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null
    });

    simulation.step(0.3);
    const snapshot = simulation.getSnapshot();
    expect(snapshot.player.position.x).toBeLessThanOrEqual(-0.399);
  });

  it('treats living fighters as movement blockers during movement resolution', () => {
    const simulation = new TacticalSimulation({
      map: BODY_BLOCK_MAP,
      botCount: 1,
      botDifficulty: 'easy',
      roundSeconds: 60
    });

    simulation.setInput({
      moveForward: 1,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null
    });

    simulation.step(0.1);
    const snapshot = simulation.getSnapshot();
    const player = snapshot.player;
    const bot = snapshot.bots[0];
    const distance = Math.hypot(player.position.x - bot.position.x, player.position.z - bot.position.z);

    expect(player.position.x).toBeLessThan(0.2);
    expect(distance).toBeGreaterThanOrEqual(player.radius + bot.radius - 1e-3);
  });

  it('resolves three-body clustered overlaps without persistent intersections', () => {
    const simulation = new TacticalSimulation({
      map: THREE_BODY_OVERLAP_REGRESSION_MAP,
      botCount: 2,
      botDifficulty: 'easy',
      roundSeconds: 60,
      seed: 1
    });

    simulation.setInput({
      moveForward: 0,
      moveRight: 0,
      lookYaw: 0,
      fire: false,
      reload: false,
      switchWeapon: null
    });

    for (let i = 0; i < 4; i += 1) {
      simulation.step(1 / 60);
    }

    const snapshot = simulation.getSnapshot();
    const fighters = [snapshot.player, ...snapshot.bots];
    for (let i = 0; i < fighters.length; i += 1) {
      for (let j = i + 1; j < fighters.length; j += 1) {
        const a = fighters[i];
        const b = fighters[j];
        const distance = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
        expect(distance).toBeGreaterThanOrEqual(a.radius + b.radius - 1e-3);
      }
    }
  });

  it('lets bots re-peek around cover instead of stalling behind walls', () => {
    const simulation = new TacticalSimulation({
      map: WALL_PEEK_MAP,
      botCount: 1,
      botDifficulty: 'normal',
      roundSeconds: 120,
      seed: 17,
      playerHealth: 300
    });

    let sawBotHit = false;
    for (let step = 0; step < 900; step += 1) {
      simulation.setInput({
        moveForward: 0,
        moveRight: 0,
        lookYaw: 0,
        fire: false,
        reload: false,
        switchWeapon: null
      });

      const events = simulation.step(1 / 60);
      sawBotHit = sawBotHit || events.some((event) => event.type === 'hit' && event.actorId.startsWith('bot-'));
      if (sawBotHit || simulation.getSnapshot().roundOver) {
        break;
      }
    }

    expect(sawBotHit).toBe(true);
  });
});
