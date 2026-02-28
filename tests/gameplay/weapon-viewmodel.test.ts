import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildWeaponModel, disposeWeaponModel } from "../../src/game/runtime/weaponViewModel";
import type { WeaponId } from "../../src/game/types";

const ALL_WEAPONS: WeaponId[] = ["pistol", "rifle", "shotgun", "sniper", "smg"];

describe("buildWeaponModel", () => {
  it("returns a THREE.Group for each weapon", () => {
    for (const id of ALL_WEAPONS) {
      const model = buildWeaponModel(id);
      expect(model).toBeInstanceOf(THREE.Group);
      expect(model.name).toBe(`viewModel_${id}`);
    }
  });

  it("each weapon has at least 3 child meshes", () => {
    for (const id of ALL_WEAPONS) {
      const model = buildWeaponModel(id);
      const meshCount = model.children.filter(
        (c) => c instanceof THREE.Mesh,
      ).length;
      expect(meshCount).toBeGreaterThanOrEqual(3);
    }
  });

  it("all weapons have coreMaterial in userData", () => {
    for (const id of ALL_WEAPONS) {
      const model = buildWeaponModel(id);
      expect(model.userData.coreMaterial).toBeInstanceOf(THREE.MeshStandardMaterial);
    }
  });

  it("produces distinct geometry counts per weapon", () => {
    const counts = new Map<number, WeaponId[]>();
    for (const id of ALL_WEAPONS) {
      const model = buildWeaponModel(id);
      const meshCount = model.children.filter(
        (c) => c instanceof THREE.Mesh,
      ).length;
      if (!counts.has(meshCount)) {
        counts.set(meshCount, []);
      }
      counts.get(meshCount)!.push(id);
    }
    // Not all weapons should have the same child count (proves distinct geometry)
    expect(counts.size).toBeGreaterThanOrEqual(2);
  });

  it("no mesh casts or receives shadows", () => {
    for (const id of ALL_WEAPONS) {
      const model = buildWeaponModel(id);
      model.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          expect(node.castShadow).toBe(false);
          expect(node.receiveShadow).toBe(false);
        }
      });
    }
  });
});

describe("disposeWeaponModel", () => {
  it("disposes all geometry and materials without throwing", () => {
    for (const id of ALL_WEAPONS) {
      const model = buildWeaponModel(id);
      expect(() => disposeWeaponModel(model)).not.toThrow();
    }
  });
});
