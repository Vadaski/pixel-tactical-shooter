import * as THREE from "three";
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { DecalSystem } from "../../src/game/systems/decalSystem";

describe("DecalSystem", () => {
  let scene: THREE.Scene;
  let system: DecalSystem;

  beforeEach(() => {
    scene = new THREE.Scene();
    system = new DecalSystem();
    system.attach(scene);
  });

  afterEach(() => {
    system.dispose();
  });

  it("spawns a decal on wall-hit", () => {
    system.spawn({ x: 5, z: 3 }, 0);
    expect(system.count).toBe(1);
    // Mesh added to scene (scene has default children + 1 decal mesh)
    const meshes = scene.children.filter((c) => c instanceof THREE.Mesh);
    expect(meshes.length).toBe(1);
  });

  it("offsets decal from wall surface to prevent z-fighting", () => {
    // yaw = 0 means bullet travels along +X, wall normal is -X direction
    // normalX = -sin(0) = 0, normalZ = cos(0) = 1
    system.spawn({ x: 5, z: 3 }, 0);
    const mesh = scene.children.find((c) => c instanceof THREE.Mesh) as THREE.Mesh;
    expect(mesh).toBeDefined();
    // Position should be offset by 0.01 along the normal
    expect(mesh.position.x).toBeCloseTo(5, 1);
    expect(mesh.position.y).toBeCloseTo(1.0, 5);
    expect(mesh.position.z).toBeCloseTo(3.01, 2);
  });

  it("caps at 50 decals by removing the oldest", () => {
    for (let i = 0; i < 55; i++) {
      system.spawn({ x: i, z: 0 }, 0);
    }
    expect(system.count).toBe(50);
  });

  it("fades and removes decals after 5 seconds", () => {
    system.spawn({ x: 0, z: 0 }, 0);
    expect(system.count).toBe(1);

    // Advance past fade duration
    system.update(5.1);
    expect(system.count).toBe(0);
    // Mesh removed from scene
    const meshes = scene.children.filter((c) => c instanceof THREE.Mesh);
    expect(meshes.length).toBe(0);
  });

  it("reduces opacity as decals age", () => {
    system.spawn({ x: 0, z: 0 }, 0);
    const mesh = scene.children.find((c) => c instanceof THREE.Mesh) as THREE.Mesh;
    const material = mesh.material as THREE.MeshBasicMaterial;

    expect(material.opacity).toBe(1.0);

    system.update(2.5);
    // At 2.5s of 5s total, opacity = (5 - 2.5) / 5 = 0.5
    expect(material.opacity).toBeCloseTo(0.5, 1);
  });

  it("removeAll clears all decals and scene meshes", () => {
    for (let i = 0; i < 10; i++) {
      system.spawn({ x: i, z: 0 }, 0);
    }
    expect(system.count).toBe(10);

    system.removeAll();
    expect(system.count).toBe(0);
    const meshes = scene.children.filter((c) => c instanceof THREE.Mesh);
    expect(meshes.length).toBe(0);
  });

  it("does nothing when not attached to a scene", () => {
    const detached = new DecalSystem();
    detached.spawn({ x: 0, z: 0 }, 0);
    expect(detached.count).toBe(0);
    detached.dispose();
  });

  it("orients the decal quad to face outward from wall", () => {
    // yaw = PI/2 means bullet travels along +Z
    // normalX = -sin(PI/2) = -1, normalZ = cos(PI/2) = 0
    // So the decal should face in the -X direction
    system.spawn({ x: 10, z: 5 }, Math.PI / 2);
    const mesh = scene.children.find((c) => c instanceof THREE.Mesh) as THREE.Mesh;
    expect(mesh).toBeDefined();

    // The mesh was oriented via lookAt toward (position.x + normalX, y, position.z + normalZ)
    // With normalX=-1, normalZ=0, the quad faces -X direction
    const worldDir = new THREE.Vector3(0, 0, 1);
    worldDir.applyQuaternion(mesh.quaternion);
    expect(worldDir.x).toBeCloseTo(-1, 1);
    expect(worldDir.z).toBeCloseTo(0, 1);
  });
});
