import { describe, expect, it } from "vitest";
import { WEAPONS, applyAttachment } from "../../src/game/weapons";
import type { AttachmentId, WeaponSpec } from "../../src/game/types";

describe("applyAttachment", () => {
  it("returns the same spec when attachment is null", () => {
    const spec = WEAPONS.rifle;
    const result = applyAttachment(spec, null);
    expect(result).toEqual(spec);
  });

  describe("silencer", () => {
    it("reduces damage by 15%", () => {
      const result = applyAttachment(WEAPONS.rifle, "silencer");
      expect(result.damage).toBeCloseTo(WEAPONS.rifle.damage * 0.85);
    });

    it("reduces spread by 40%", () => {
      const result = applyAttachment(WEAPONS.rifle, "silencer");
      expect(result.spread).toBeCloseTo(WEAPONS.rifle.spread * 0.6);
    });

    it("reduces recoil by 30%", () => {
      const result = applyAttachment(WEAPONS.rifle, "silencer");
      expect(result.recoil).toBeCloseTo(WEAPONS.rifle.recoil * 0.7);
    });

    it("does not change other stats", () => {
      const result = applyAttachment(WEAPONS.rifle, "silencer");
      expect(result.fireRate).toBe(WEAPONS.rifle.fireRate);
      expect(result.magazine).toBe(WEAPONS.rifle.magazine);
      expect(result.reserve).toBe(WEAPONS.rifle.reserve);
      expect(result.reloadSeconds).toBe(WEAPONS.rifle.reloadSeconds);
      expect(result.range).toBe(WEAPONS.rifle.range);
      expect(result.moveSpeedMultiplier).toBe(WEAPONS.rifle.moveSpeedMultiplier);
      expect(result.pellets).toBe(WEAPONS.rifle.pellets);
    });
  });

  describe("scope", () => {
    it("reduces spread by 50%", () => {
      const result = applyAttachment(WEAPONS.sniper, "scope");
      expect(result.spread).toBeCloseTo(WEAPONS.sniper.spread * 0.5);
    });

    it("reduces moveSpeedMultiplier by 20%", () => {
      const result = applyAttachment(WEAPONS.sniper, "scope");
      expect(result.moveSpeedMultiplier).toBeCloseTo(WEAPONS.sniper.moveSpeedMultiplier * 0.8);
    });

    it("increases range by 30%", () => {
      const result = applyAttachment(WEAPONS.sniper, "scope");
      expect(result.range).toBeCloseTo(WEAPONS.sniper.range * 1.3);
    });

    it("does not change other stats", () => {
      const result = applyAttachment(WEAPONS.sniper, "scope");
      expect(result.damage).toBe(WEAPONS.sniper.damage);
      expect(result.fireRate).toBe(WEAPONS.sniper.fireRate);
      expect(result.recoil).toBe(WEAPONS.sniper.recoil);
      expect(result.magazine).toBe(WEAPONS.sniper.magazine);
      expect(result.reloadSeconds).toBe(WEAPONS.sniper.reloadSeconds);
    });
  });

  describe("extended-mag", () => {
    it("increases magazine capacity by 50% (rounded up)", () => {
      const result = applyAttachment(WEAPONS.rifle, "extended-mag");
      expect(result.magazine).toBe(Math.ceil(WEAPONS.rifle.magazine * 1.5));
    });

    it("rounds up odd magazine sizes", () => {
      const result = applyAttachment(WEAPONS.sniper, "extended-mag");
      // sniper has 5 rounds, 5 * 1.5 = 7.5, ceil = 8
      expect(result.magazine).toBe(8);
    });

    it("increases reloadSeconds by 15%", () => {
      const result = applyAttachment(WEAPONS.rifle, "extended-mag");
      expect(result.reloadSeconds).toBeCloseTo(WEAPONS.rifle.reloadSeconds * 1.15);
    });

    it("does not change other stats", () => {
      const result = applyAttachment(WEAPONS.rifle, "extended-mag");
      expect(result.damage).toBe(WEAPONS.rifle.damage);
      expect(result.fireRate).toBe(WEAPONS.rifle.fireRate);
      expect(result.spread).toBe(WEAPONS.rifle.spread);
      expect(result.recoil).toBe(WEAPONS.rifle.recoil);
      expect(result.range).toBe(WEAPONS.rifle.range);
      expect(result.moveSpeedMultiplier).toBe(WEAPONS.rifle.moveSpeedMultiplier);
    });
  });

  it("returns a copy without mutating the original", () => {
    const original = { ...WEAPONS.pistol };
    const result = applyAttachment(WEAPONS.pistol, "silencer");
    expect(WEAPONS.pistol).toEqual(original);
    expect(result).not.toBe(WEAPONS.pistol);
  });

  it("works for all weapon types with all attachments", () => {
    const attachments: AttachmentId[] = ["silencer", "scope", "extended-mag"];
    for (const [_weaponId, spec] of Object.entries(WEAPONS)) {
      for (const att of attachments) {
        const result = applyAttachment(spec as WeaponSpec, att);
        expect(result.id).toBe(spec.id);
        expect(result.name).toBe(spec.name);
      }
    }
  });
});
