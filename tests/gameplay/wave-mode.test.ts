import { describe, expect, it } from "vitest";
import { TacticalSimulation } from "../../src/game/simulation";
import type { MatchEvent, TacticalMap } from "../../src/game/types";

/** Bots spawn in a tight corridor along x-axis so they can be hit by a fixed-yaw player. */
const WAVE_MAP: TacticalMap = {
  id: "wave-arena",
  name: "Wave Arena",
  bounds: { minX: -50, maxX: 50, minZ: -2, maxZ: 2 },
  walls: [],
  playerSpawn: { x: 0, z: 0 },
  botSpawns: [
    { x: 8, z: 0 },
    { x: 10, z: 0 },
    { x: 12, z: 0 },
    { x: 14, z: 0 },
    { x: 16, z: 0 },
    { x: 18, z: 0 },
    { x: 20, z: 0 },
    { x: 22, z: 0 },
  ],
};

const IDLE_INPUT = {
  moveForward: 0,
  moveRight: 0,
  lookYaw: 0,
  fire: false,
  reload: false,
  switchWeapon: null as null,
};

function killAllBots(sim: TacticalSimulation): MatchEvent[] {
  const allEvents: MatchEvent[] = [];
  for (let i = 0; i < 6000; i += 1) {
    sim.setInput({
      ...IDLE_INPUT,
      fire: true,
      reload: i % 60 === 59,
    });
    const events = sim.step(1 / 30);
    allEvents.push(...events);
    const snap = sim.getSnapshot();
    if (snap.bots.every((b) => !b.alive)) {
      break;
    }
    if (snap.roundOver) {
      break;
    }
  }
  return allEvents;
}

describe("Wave mode", () => {
  it("starts at wave 1 with waveMode off", () => {
    const sim = new TacticalSimulation({
      map: WAVE_MAP,
      botCount: 1,
      roundSeconds: 120,
      playerHealth: 5000,
      botDifficulty: "easy",
    });
    expect(sim.getSnapshot().waveNumber).toBe(1);
  });

  it("ends round on all-bots-eliminated when waveMode is off", () => {
    const sim = new TacticalSimulation({
      seed: 7,
      map: WAVE_MAP,
      botCount: 1,
      roundSeconds: 120,
      playerHealth: 5000,
      botDifficulty: "easy",
    });

    killAllBots(sim);
    const snap = sim.getSnapshot();
    expect(snap.roundOver).toBe(true);
    expect(snap.result).toBe("victory");
  });

  it("does not end round when all bots die in wave mode — waits for next wave", () => {
    const sim = new TacticalSimulation({
      seed: 7,
      map: WAVE_MAP,
      botCount: 1,
      roundSeconds: 120,
      playerHealth: 5000,
      botDifficulty: "easy",
      waveMode: true,
    });

    killAllBots(sim);
    const snap = sim.getSnapshot();
    // Round should NOT be over — wave mode keeps going
    expect(snap.roundOver).toBe(false);
    expect(snap.waveNumber).toBe(1);
  });

  it("spawns a new wave after 3-second delay", () => {
    const sim = new TacticalSimulation({
      seed: 7,
      map: WAVE_MAP,
      botCount: 1,
      roundSeconds: 120,
      playerHealth: 5000,
      botDifficulty: "easy",
      waveMode: true,
    });

    // Kill all bots first
    killAllBots(sim);
    expect(sim.getSnapshot().bots.every((b) => !b.alive)).toBe(true);

    // Advance 2.9 seconds — should not have spawned yet
    for (let i = 0; i < 87; i += 1) {
      sim.setInput(IDLE_INPUT);
      sim.step(1 / 30);
    }
    // Still wave 1
    expect(sim.getSnapshot().waveNumber).toBe(1);

    // Advance past 3 seconds
    let waveStartEvent: MatchEvent | undefined;
    for (let i = 0; i < 10; i += 1) {
      sim.setInput(IDLE_INPUT);
      const events = sim.step(1 / 30);
      const found = events.find((e) => e.type === "wave-start");
      if (found) {
        waveStartEvent = found;
        break;
      }
    }

    expect(waveStartEvent).toBeDefined();
    expect(waveStartEvent!.type).toBe("wave-start");
    if (waveStartEvent!.type === "wave-start") {
      expect(waveStartEvent!.waveNumber).toBe(2);
      expect(waveStartEvent!.botCount).toBe(2);
    }

    const snap = sim.getSnapshot();
    expect(snap.waveNumber).toBe(2);
    expect(snap.bots.length).toBe(2);
    expect(snap.bots.every((b) => b.alive)).toBe(true);
    expect(snap.roundOver).toBe(false);
  });

  it("wave-start event reports increasing bot count per wave", () => {
    const sim = new TacticalSimulation({
      seed: 42,
      map: WAVE_MAP,
      botCount: 1,
      roundSeconds: 600,
      playerHealth: 99999,
      botDifficulty: "easy",
      waveMode: true,
    });

    // Wave 1: 1 bot
    expect(sim.getSnapshot().bots.length).toBe(1);

    // Kill wave 1 and wait for wave 2
    killAllBots(sim);
    let wave2Event: MatchEvent | undefined;
    for (let i = 0; i < 120; i += 1) {
      sim.setInput(IDLE_INPUT);
      const events = sim.step(1 / 30);
      const found = events.find((e) => e.type === "wave-start");
      if (found) {
        wave2Event = found;
        break;
      }
    }

    expect(wave2Event).toBeDefined();
    expect(wave2Event!.type).toBe("wave-start");
    if (wave2Event!.type === "wave-start") {
      // Wave 2: base 1 + (wave 2 - 1) = 2 bots
      expect(wave2Event!.waveNumber).toBe(2);
      expect(wave2Event!.botCount).toBe(2);
    }
    expect(sim.getSnapshot().bots.length).toBe(2);

    // Kill wave 2 and wait for wave 3
    killAllBots(sim);
    let wave3Event: MatchEvent | undefined;
    for (let i = 0; i < 120; i += 1) {
      sim.setInput(IDLE_INPUT);
      const events = sim.step(1 / 30);
      const found = events.find((e) => e.type === "wave-start");
      if (found) {
        wave3Event = found;
        break;
      }
    }

    expect(wave3Event).toBeDefined();
    expect(wave3Event!.type).toBe("wave-start");
    if (wave3Event!.type === "wave-start") {
      // Wave 3: base 1 + (wave 3 - 1) = 3 bots
      expect(wave3Event!.waveNumber).toBe(3);
      expect(wave3Event!.botCount).toBe(3);
    }
    expect(sim.getSnapshot().bots.length).toBe(3);
  });

  it("ends round by timer in wave mode with victory result", () => {
    const sim = new TacticalSimulation({
      seed: 7,
      map: WAVE_MAP,
      botCount: 1,
      roundSeconds: 30,
      playerHealth: 99999,
      botDifficulty: "easy",
      waveMode: true,
    });

    // Run until time expires (30s round, stepping at 1/30 = need ~900+ steps)
    for (let i = 0; i < 1200; i += 1) {
      sim.setInput(IDLE_INPUT);
      sim.step(1 / 30);
      if (sim.getSnapshot().roundOver) break;
    }

    const snap = sim.getSnapshot();
    expect(snap.roundOver).toBe(true);
    expect(snap.result).toBe("victory");
    expect(snap.resultReason).toBe("time-expired");
  });

  it("ends round by player death in wave mode", () => {
    const sim = new TacticalSimulation({
      seed: 7,
      map: WAVE_MAP,
      botCount: 3,
      roundSeconds: 120,
      playerHealth: 1,
      botDifficulty: "hard",
      waveMode: true,
    });

    // Run until round ends
    for (let i = 0; i < 3000; i += 1) {
      sim.setInput(IDLE_INPUT);
      sim.step(1 / 30);
      if (sim.getSnapshot().roundOver) break;
    }

    const snap = sim.getSnapshot();
    expect(snap.roundOver).toBe(true);
    expect(snap.result).toBe("defeat");
    expect(snap.resultReason).toBe("player-eliminated");
  });

  it("emits wave-start event with correct payload", () => {
    const sim = new TacticalSimulation({
      seed: 42,
      map: WAVE_MAP,
      botCount: 1,
      roundSeconds: 300,
      playerHealth: 99999,
      botDifficulty: "easy",
      waveMode: true,
    });

    killAllBots(sim);
    expect(sim.getSnapshot().bots.every((b) => !b.alive)).toBe(true);

    // Wait for wave (3-second delay = ~90 steps at 1/30)
    const allEvents: MatchEvent[] = [];
    for (let i = 0; i < 150; i += 1) {
      sim.setInput(IDLE_INPUT);
      allEvents.push(...sim.step(1 / 30));
    }

    const waveEvents = allEvents.filter((e) => e.type === "wave-start");
    expect(waveEvents.length).toBe(1);
    const we = waveEvents[0];
    expect(we.type).toBe("wave-start");
    if (we.type === "wave-start") {
      expect(we.waveNumber).toBe(2);
      expect(we.botCount).toBe(2);
    }
  });
});
