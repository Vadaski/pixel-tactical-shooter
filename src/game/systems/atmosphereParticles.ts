import * as THREE from "three";

/**
 * Animated atmosphere particles — slow drifting/rotating particles
 * for visual atmosphere. Small translucent squares/diamonds float
 * across the map at various heights for a subtle depth effect.
 */

export interface AtmosphereBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Particle {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  velocityX: number;
  velocityZ: number;
  rotationSpeed: number;
}

const PARTICLE_COUNT = 40;
const MIN_SIZE = 0.1;
const MAX_SIZE = 0.2;
const MIN_SPEED = 0.1;
const MAX_SPEED = 0.3;
const MIN_Y = 0.5;
const MAX_Y = 2.5;
const MIN_OPACITY = 0.1;
const MAX_OPACITY = 0.3;
const ROTATION_SPEED_RANGE = 0.4;

/** Shared geometry reused across all atmosphere particles */
let sharedGeometry: THREE.PlaneGeometry | null = null;

function getSharedGeometry(): THREE.PlaneGeometry {
  if (!sharedGeometry) {
    sharedGeometry = new THREE.PlaneGeometry(1, 1);
  }
  return sharedGeometry;
}

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class AtmosphereParticles {
  private particles: Particle[] = [];
  private scene: THREE.Scene | null = null;
  private bounds: AtmosphereBounds | null = null;

  /**
   * Attach to a scene and spawn particles within the given map bounds.
   */
  public attach(scene: THREE.Scene, bounds: AtmosphereBounds): void {
    this.detach();
    this.scene = scene;
    this.bounds = bounds;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.spawnParticle();
    }
  }

  /**
   * Advance particle positions and rotations. Call once per frame.
   */
  public update(dt: number): void {
    if (!this.scene || !this.bounds) return;

    const { minX, maxX, minZ, maxZ } = this.bounds;
    const rangeX = maxX - minX;
    const rangeZ = maxZ - minZ;

    for (const p of this.particles) {
      p.mesh.position.x += p.velocityX * dt;
      p.mesh.position.z += p.velocityZ * dt;
      p.mesh.rotation.z += p.rotationSpeed * dt;

      // Wrap around map bounds
      if (p.mesh.position.x < minX) p.mesh.position.x += rangeX;
      else if (p.mesh.position.x > maxX) p.mesh.position.x -= rangeX;

      if (p.mesh.position.z < minZ) p.mesh.position.z += rangeZ;
      else if (p.mesh.position.z > maxZ) p.mesh.position.z -= rangeZ;
    }
  }

  /**
   * Remove all particles from the scene but keep the system reusable.
   */
  public detach(): void {
    this.removeAll();
    this.scene = null;
    this.bounds = null;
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
    this.bounds = null;
  }

  public get count(): number {
    return this.particles.length;
  }

  private spawnParticle(): void {
    if (!this.scene || !this.bounds) return;

    const { minX, maxX, minZ, maxZ } = this.bounds;
    const size = randomRange(MIN_SIZE, MAX_SIZE);
    const opacity = randomRange(MIN_OPACITY, MAX_OPACITY);

    // Alternate between white and light blue tints
    const color = Math.random() < 0.5 ? 0xffffff : 0xc8daf0;

    const material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(getSharedGeometry(), material);
    mesh.scale.set(size, size, size);

    // Random position within bounds
    mesh.position.set(
      randomRange(minX, maxX),
      randomRange(MIN_Y, MAX_Y),
      randomRange(minZ, maxZ),
    );

    // Rotate 45 degrees to appear as diamonds for some particles
    if (Math.random() < 0.5) {
      mesh.rotation.z = Math.PI / 4;
    }

    mesh.castShadow = false;
    mesh.receiveShadow = false;

    // Random drift direction and speed
    const angle = Math.random() * Math.PI * 2;
    const speed = randomRange(MIN_SPEED, MAX_SPEED);

    const particle: Particle = {
      mesh,
      material,
      velocityX: Math.cos(angle) * speed,
      velocityZ: Math.sin(angle) * speed,
      rotationSpeed: randomRange(-ROTATION_SPEED_RANGE, ROTATION_SPEED_RANGE),
    };

    this.scene.add(mesh);
    this.particles.push(particle);
  }

  private removeAll(): void {
    for (const p of this.particles) {
      if (this.scene) {
        this.scene.remove(p.mesh);
      }
      p.material.dispose();
    }
    this.particles = [];
  }
}
