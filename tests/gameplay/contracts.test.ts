import { describe, expect, it } from "vitest";
import {
  createContract,
  createTracker,
  evaluateContract,
  formatContractHud,
  pickRandomContract,
  updateTracker,
} from "../../src/game/contracts";
import type { MatchEvent } from "../../src/game/types";

// ---------------------------------------------------------------------------
// Factory helpers
// ---------------------------------------------------------------------------

function headshotHit(targetId: string): MatchEvent {
  return { type: "hit", actorId: "player", targetId, damage: 100, remainingHealth: 0, headshot: true };
}

function bodyHit(targetId: string): MatchEvent {
  return { type: "hit", actorId: "player", targetId, damage: 50, remainingHealth: 50, headshot: false };
}

function meleeEvent(): MatchEvent {
  return { type: "melee", actorId: "player" };
}

function meleeHit(targetId: string): MatchEvent {
  return { type: "hit", actorId: "player", targetId, damage: 80, remainingHealth: 0, headshot: false };
}

function deathEvent(actorId: string, targetId: string): MatchEvent {
  return { type: "death", actorId, targetId };
}

// ---------------------------------------------------------------------------
// createContract
// ---------------------------------------------------------------------------

describe("createContract", () => {
  it("creates headshot-hunter contracts at each tier", () => {
    const easy = createContract("headshot-hunter", "easy");
    expect(easy.kind).toBe("headshot-hunter");
    expect(easy.target).toBe(3);
    expect(easy.bonus).toBe(250);

    const hard = createContract("headshot-hunter", "hard");
    expect(hard.target).toBe(8);
    expect(hard.bonus).toBe(600);
  });

  it("creates blade-master contracts at each tier", () => {
    const easy = createContract("blade-master", "easy");
    expect(easy.target).toBe(2);

    const medium = createContract("blade-master", "medium");
    expect(medium.target).toBe(4);
  });

  it("creates survivor contracts at each tier", () => {
    const easy = createContract("survivor", "easy");
    expect(easy.target).toBe(45);

    const hard = createContract("survivor", "hard");
    expect(hard.target).toBe(90);
  });

  it("creates kill-pace contracts", () => {
    const kp = createContract("kill-pace", "medium");
    expect(kp.kind).toBe("kill-pace");
    expect(kp.target).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// Headshot Hunter tracking
// ---------------------------------------------------------------------------

describe("headshot-hunter contract tracking", () => {
  it("counts headshot kills correctly", () => {
    const tracker = createTracker();
    const contract = createContract("headshot-hunter", "easy"); // target: 3

    // Headshot hit + kill on bot-1
    updateTracker(tracker, [headshotHit("bot-1"), deathEvent("player", "bot-1")], 0);
    expect(tracker.headshotKills).toBe(1);

    // Headshot hit + kill on bot-2
    updateTracker(tracker, [headshotHit("bot-2"), deathEvent("player", "bot-2")], 0);
    expect(tracker.headshotKills).toBe(2);

    // Body hit + kill on bot-3 — should NOT count as headshot kill
    updateTracker(tracker, [bodyHit("bot-3"), deathEvent("player", "bot-3")], 0);
    expect(tracker.headshotKills).toBe(2);

    // One more headshot kill
    updateTracker(tracker, [headshotHit("bot-4"), deathEvent("player", "bot-4")], 0);
    expect(tracker.headshotKills).toBe(3);

    const progress = evaluateContract(contract, tracker);
    expect(progress.completed).toBe(true);
    expect(progress.current).toBe(3);
  });

  it("does not count bot-on-bot headshot kills", () => {
    const tracker = createTracker();

    // Bot kills another bot — should not affect player tracker
    const botHit: MatchEvent = {
      type: "hit",
      actorId: "bot-1",
      targetId: "bot-2",
      damage: 100,
      remainingHealth: 0,
      headshot: true,
    };
    updateTracker(tracker, [botHit, deathEvent("bot-1", "bot-2")], 0);
    expect(tracker.headshotKills).toBe(0);
  });

  it("tracks last headshot status per target", () => {
    const tracker = createTracker();

    // First body hit, then headshot on same target
    updateTracker(tracker, [bodyHit("bot-1")], 0);
    updateTracker(tracker, [headshotHit("bot-1"), deathEvent("player", "bot-1")], 0);
    expect(tracker.headshotKills).toBe(1);
  });

  it("overrides headshot with body hit if body hit comes last", () => {
    const tracker = createTracker();

    // Headshot first, then body hit, then kill
    updateTracker(tracker, [headshotHit("bot-1"), bodyHit("bot-1"), deathEvent("player", "bot-1")], 0);
    expect(tracker.headshotKills).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Blade Master tracking
// ---------------------------------------------------------------------------

describe("blade-master contract tracking", () => {
  it("counts melee kills correctly", () => {
    const tracker = createTracker();
    const contract = createContract("blade-master", "easy"); // target: 2

    // Melee event → hit → kill
    updateTracker(tracker, [meleeEvent(), meleeHit("bot-1"), deathEvent("player", "bot-1")], 0);
    expect(tracker.meleeKills).toBe(1);

    // Another melee kill
    updateTracker(tracker, [meleeEvent(), meleeHit("bot-2"), deathEvent("player", "bot-2")], 0);
    expect(tracker.meleeKills).toBe(2);

    const progress = evaluateContract(contract, tracker);
    expect(progress.completed).toBe(true);
  });

  it("does not count ranged kills as melee", () => {
    const tracker = createTracker();

    // Normal ranged kill
    updateTracker(tracker, [bodyHit("bot-1"), deathEvent("player", "bot-1")], 0);
    expect(tracker.meleeKills).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Survivor tracking
// ---------------------------------------------------------------------------

describe("survivor contract tracking", () => {
  it("accumulates survival time while alive", () => {
    const tracker = createTracker();
    const contract = createContract("survivor", "easy"); // target: 45s

    // Simulate 45 ticks of 1 second each
    for (let i = 0; i < 45; i++) {
      updateTracker(tracker, [], 1);
    }

    expect(tracker.survivalSeconds).toBeCloseTo(45);
    const progress = evaluateContract(contract, tracker);
    expect(progress.completed).toBe(true);
  });

  it("resets survival time on player death", () => {
    const tracker = createTracker();
    const contract = createContract("survivor", "easy"); // target: 45s

    // Survive 30 seconds
    for (let i = 0; i < 30; i++) {
      updateTracker(tracker, [], 1);
    }
    expect(tracker.survivalSeconds).toBeCloseTo(30);

    // Player dies
    updateTracker(tracker, [deathEvent("bot-1", "player")], 0);
    expect(tracker.survivalSeconds).toBe(0);
    expect(tracker.alive).toBe(false);

    // Time does not accumulate when dead
    updateTracker(tracker, [], 1);
    expect(tracker.survivalSeconds).toBe(0);

    const progress = evaluateContract(contract, tracker);
    expect(progress.failed).toBe(true);
    expect(progress.completed).toBe(false);
  });

  it("does not fail on bot death", () => {
    const tracker = createTracker();

    updateTracker(tracker, [deathEvent("player", "bot-1")], 0);
    expect(tracker.alive).toBe(true);
    expect(tracker.survivalSeconds).toBe(0); // dt was 0
  });
});

// ---------------------------------------------------------------------------
// formatContractHud
// ---------------------------------------------------------------------------

describe("formatContractHud", () => {
  it("shows completion label with bonus", () => {
    const contract = createContract("headshot-hunter", "easy");
    const hud = formatContractHud({ def: contract, current: 3, completed: true, failed: false });
    expect(hud.label).toContain("Complete");
    expect(hud.label).toContain("+250");
    expect(hud.progress).toBe(1);
  });

  it("shows failure label for survivor", () => {
    const contract = createContract("survivor", "medium");
    const hud = formatContractHud({ def: contract, current: 30, completed: false, failed: true });
    expect(hud.label).toContain("Failed");
    expect(hud.progress).toBeLessThan(1);
  });

  it("shows remaining seconds for in-progress survivor", () => {
    const contract = createContract("survivor", "easy"); // target: 45
    const hud = formatContractHud({ def: contract, current: 20, completed: false, failed: false });
    expect(hud.label).toContain("25s left");
    expect(hud.progress).toBeCloseTo(20 / 45, 2);
  });

  it("shows count progress for headshot contract", () => {
    const contract = createContract("headshot-hunter", "medium"); // target: 5
    const hud = formatContractHud({ def: contract, current: 2, completed: false, failed: false });
    expect(hud.label).toContain("2/5");
  });
});

// ---------------------------------------------------------------------------
// pickRandomContract
// ---------------------------------------------------------------------------

describe("pickRandomContract", () => {
  it("returns a valid contract for any seed", () => {
    for (let seed = 0; seed < 20; seed++) {
      const contract = pickRandomContract(seed);
      expect(["headshot-hunter", "blade-master", "survivor"]).toContain(contract.kind);
      expect(["easy", "medium", "hard"]).toContain(contract.tier);
      expect(contract.target).toBeGreaterThan(0);
      expect(contract.bonus).toBeGreaterThan(0);
    }
  });

  it("produces variety across different seeds", () => {
    const kinds = new Set<string>();
    for (let seed = 0; seed < 9; seed++) {
      kinds.add(pickRandomContract(seed).kind);
    }
    expect(kinds.size).toBeGreaterThanOrEqual(2);
  });
});
