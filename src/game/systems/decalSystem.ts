import * as THREE from "three";

/**
 * Persistent bullet decals on walls.
 * Spawns flat quads at bullet impact points that fade over time.
 */

interface Decal {
  mesh: THREE.Mesh;
  ageSeconds: number;
  material: THREE.MeshBasicMaterial;
}

const MAX_DECALS = 50;
const FADE_DURATION_SECONDS = 5;
const DECAL_SIZE = 0.15;
const WALL_OFFSET = 0.01;
const DECAL_COLOR = 0x3a3028;
const DECAL_EMISSIVE = 0x1a1510;

/** Shared geometry — one PlaneGeometry reused across all decals */
let sharedGeometry: THREE.PlaneGeometry | null = null;

function getSharedGeometry(): THREE.PlaneGeometry {
  if (!sharedGeometry) {
    sharedGeometry = new THREE.PlaneGeometry(DECAL_SIZE, DECAL_SIZE);
  }
  return sharedGeometry;
}

export class DecalSystem {
  private readonly decals: Decal[] = [];
  private scene: THREE.Scene | null = null;

  public attach(scene: THREE.Scene): void {
    this.scene = scene;
  }

  public detach(): void {
    this.removeAll();
    this.scene = null;
  }

  /**
   * Spawn a bullet decal at the given wall impact point.
   * @param position 2D impact position {x, z}
   * @param yaw Bullet travel direction in radians — used to derive wall surface normal
   */
  public spawn(position: { x: number; z: number }, yaw: number): void {
    if (!this.scene) return;

    // Evict oldest decal when at capacity
    if (this.decals.length >= MAX_DECALS) {
      this.removeDecal(0);
    }

    const material = new THREE.MeshBasicMaterial({
      color: DECAL_COLOR,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Slight emissive-like brightness via color blending isn't available on
    // MeshBasicMaterial, so we use a slightly brighter base to ensure visibility.
    // MeshBasicMaterial ignores lighting which keeps decals consistently visible.
    material.color.lerp(new THREE.Color(DECAL_EMISSIVE), 0.15);

    const mesh = new THREE.Mesh(getSharedGeometry(), material);

    // Wall surface normal is opposite to the bullet travel direction
    const normalX = -Math.sin(yaw);
    const normalZ = Math.cos(yaw);

    // Position the decal at wall hit point, centered vertically at y=1.0
    mesh.position.set(
      position.x + normalX * WALL_OFFSET,
      1.0,
      position.z + normalZ * WALL_OFFSET,
    );

    // Orient the quad to face outward from the wall surface.
    // The plane's default normal is (0, 0, 1).
    // We need it to face along (normalX, 0, normalZ).
    mesh.lookAt(
      mesh.position.x + normalX,
      mesh.position.y,
      mesh.position.z + normalZ,
    );

    mesh.castShadow = false;
    mesh.receiveShadow = false;

    this.scene.add(mesh);
    this.decals.push({ mesh, ageSeconds: 0, material });
  }

  /**
   * Advance decal ages and fade opacity. Call once per frame.
   */
  public update(dt: number): void {
    if (!this.scene || this.decals.length === 0) return;

    for (let i = this.decals.length - 1; i >= 0; i--) {
      const decal = this.decals[i];
      decal.ageSeconds += dt;

      if (decal.ageSeconds >= FADE_DURATION_SECONDS) {
        this.removeDecal(i);
        continue;
      }

      // Fade opacity linearly over the last portion of lifetime
      const remaining = FADE_DURATION_SECONDS - decal.ageSeconds;
      decal.material.opacity = Math.min(1.0, remaining / FADE_DURATION_SECONDS);
    }
  }

  /**
   * Remove all decals immediately (e.g., on round end).
   * Disposes materials properly. Shared geometry is NOT disposed here
   * since it may be reused across rounds.
   */
  public removeAll(): void {
    for (let i = this.decals.length - 1; i >= 0; i--) {
      this.removeDecal(i);
    }
  }

  /**
   * Full cleanup — dispose shared geometry too.
   * Call when the runtime is fully disposed.
   */
  public dispose(): void {
    this.removeAll();
    if (sharedGeometry) {
      sharedGeometry.dispose();
      sharedGeometry = null;
    }
    this.scene = null;
  }

  public get count(): number {
    return this.decals.length;
  }

  private removeDecal(index: number): void {
    const decal = this.decals[index];
    if (this.scene) {
      this.scene.remove(decal.mesh);
    }
    decal.material.dispose();
    this.decals.splice(index, 1);
  }
}
