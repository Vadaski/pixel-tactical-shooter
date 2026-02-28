import { describe, expect, it } from "vitest";
import {
  MatchTelemetry,
  storeReport,
  getLastReport,
} from "../../src/game/systems/telemetry";
import type { MatchEvent, MatchSettings } from "../../src/game/types";

function makeSettings(overrides?: Partial<MatchSettings>): MatchSettings {
  return {
    seed: 42,
    map: {
      id: "test",
      name: "Test Map",
      bounds: { minX: 0, maxX: 100, minZ: 0, maxZ: 100 },
      walls: [],
      playerSpawn: { x: 50, z: 50 },
      botSpawns: [{ x: 10, z: 10 }],
    },
    botDifficulty: "normal",
    botCount: 1,
    roundSeconds: 60,
    playerHealth: 100,
    heroId: "vanguard",
    ...overrides,
  };
}

function fireEvent(actorId = "player"): MatchEvent {
  return { type: "fire", actorId, weapon: "rifle" };
}

function hitEvent(actorId = "player", targetId = "bot-0"): MatchEvent {
  return { type: "hit", actorId, targetId, damage: 30, remainingHealth: 70, headshot: false };
}

function deathEvent(actorId = "player", targetId = "bot-0"): MatchEvent {
  return { type: "death", actorId, targetId };
}

describe("MatchTelemetry", () => {
  it("starts recording and exports a report", () => {
    const tel = new MatchTelemetry();
    const settings = makeSettings();
    tel.start(settings);

    expect(tel.isRecording).toBe(true);
    expect(tel.eventCount).toBe(0);

    tel.recordEvents([fireEvent(), hitEvent()], 1.5);
    expect(tel.eventCount).toBe(2);

    tel.finish("victory", 500, "S");
    expect(tel.isRecording).toBe(false);

    const report = tel.export();
    expect(report.version).toBe(1);
    expect(report.settings).toEqual(settings);
    expect(report.result).toBe("victory");
    expect(report.score).toBe(500);
    expect(report.rank).toBe("S");
    expect(report.events).toHaveLength(2);
    expect(report.events[0].t).toBe(1.5);
    expect(report.events[0].event.type).toBe("fire");
    expect(report.duration).toBeGreaterThanOrEqual(0);
  });

  it("ignores events after finish", () => {
    const tel = new MatchTelemetry();
    tel.start(makeSettings());
    tel.recordEvents([fireEvent()], 1);
    tel.finish("defeat", 100, null);
    tel.recordEvents([fireEvent()], 2);
    expect(tel.export().events).toHaveLength(1);
  });

  it("ignores events before start", () => {
    const tel = new MatchTelemetry();
    tel.recordEvents([fireEvent()], 0);
    expect(tel.eventCount).toBe(0);
  });

  it("throws on export before start", () => {
    const tel = new MatchTelemetry();
    expect(() => tel.export()).toThrow("Telemetry not started");
  });

  it("serializes to JSON via toJson", () => {
    const tel = new MatchTelemetry();
    tel.start(makeSettings());
    tel.recordEvents([deathEvent()], 5.2);
    tel.finish("defeat", 0, null);

    const json = tel.toJson();
    const parsed = JSON.parse(json);
    expect(parsed.version).toBe(1);
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0].t).toBe(5.2);
    expect(parsed.result).toBe("defeat");
  });

  it("exports a defensive copy of events", () => {
    const tel = new MatchTelemetry();
    tel.start(makeSettings());
    tel.recordEvents([fireEvent()], 1);
    const report1 = tel.export();
    tel.recordEvents([hitEvent()], 2);
    const report2 = tel.export();
    expect(report1.events).toHaveLength(1);
    expect(report2.events).toHaveLength(2);
  });

  it("can restart after finish", () => {
    const tel = new MatchTelemetry();
    tel.start(makeSettings());
    tel.recordEvents([fireEvent()], 1);
    tel.finish("victory", 200, "A");

    tel.start(makeSettings({ seed: 99 }));
    expect(tel.isRecording).toBe(true);
    expect(tel.eventCount).toBe(0);

    tel.recordEvents([hitEvent()], 0.5);
    tel.finish("defeat", 50, null);

    const report = tel.export();
    expect(report.settings.seed).toBe(99);
    expect(report.events).toHaveLength(1);
    expect(report.result).toBe("defeat");
  });
});

describe("storeReport / getLastReport", () => {
  it("stores and retrieves the last report", () => {
    const tel = new MatchTelemetry();
    tel.start(makeSettings());
    tel.recordEvents([fireEvent()], 1);
    tel.finish("victory", 300, "B");
    const report = tel.export();

    storeReport(report);
    const retrieved = getLastReport();
    expect(retrieved).toEqual(report);
  });
});
