import * as THREE from "three";
import type { WeaponId } from "../types";

/**
 * Per-weapon view model — distinct procedural 3D geometry for each weapon
 * visible in the first-person view. All models are built from basic Three.js
 * primitives (BoxGeometry, CylinderGeometry).
 */

const BODY_COLOR = 0x203047;
const CORE_COLOR = 0x8fd5ff;
const CORE_EMISSIVE = 0x5bc2ff;
const TRIM_COLOR = 0xff7f5c;
const TRIM_EMISSIVE = 0xcc4e34;

function makeBodyMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: BODY_COLOR,
    roughness: 0.36,
    metalness: 0.52,
  });
}

function makeCoreMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: CORE_COLOR,
    emissive: CORE_EMISSIVE,
    emissiveIntensity: 0.42,
    roughness: 0.2,
    metalness: 0.18,
  });
}

function makeTrimMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: TRIM_COLOR,
    emissive: TRIM_EMISSIVE,
    emissiveIntensity: 0.3,
    roughness: 0.22,
    metalness: 0.38,
  });
}

function buildPistol(): THREE.Group {
  const root = new THREE.Group();
  const body = makeBodyMaterial();
  const core = makeCoreMaterial();
  const trim = makeTrimMaterial();

  // Compact slide
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.3), body);
  slide.position.set(0.06, 0.02, -0.06);
  root.add(slide);

  // Short barrel
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.2), trim);
  barrel.position.set(0.08, 0.02, -0.28);
  root.add(barrel);

  // Grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.12), body);
  grip.position.set(0.04, -0.14, 0.04);
  grip.rotation.x = 0.18;
  root.add(grip);

  // Core accent strip
  const accent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.26), core);
  accent.position.set(0.06, 0.08, -0.08);
  root.add(accent);

  // Trigger guard
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.08), body);
  guard.position.set(0.04, -0.06, -0.02);
  root.add(guard);

  root.userData.coreMaterial = core;
  return root;
}

function buildRifle(): THREE.Group {
  const root = new THREE.Group();
  const body = makeBodyMaterial();
  const core = makeCoreMaterial();
  const trim = makeTrimMaterial();

  // Stock
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.3), body);
  stock.position.set(-0.12, -0.03, 0.05);
  root.add(stock);

  // Body / receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.2, 0.48), body);
  receiver.position.set(0.06, 0, -0.08);
  root.add(receiver);

  // Core energy strip
  const coreStrip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.48), core);
  coreStrip.position.set(0.09, 0.02, -0.08);
  root.add(coreStrip);

  // Barrel
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.38), trim);
  barrel.position.set(0.11, 0.01, -0.46);
  root.add(barrel);

  // Iron sight
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.14), core);
  sight.position.set(0.08, 0.12, -0.22);
  root.add(sight);

  root.userData.coreMaterial = core;
  return root;
}

function buildShotgun(): THREE.Group {
  const root = new THREE.Group();
  const body = makeBodyMaterial();
  const core = makeCoreMaterial();
  const trim = makeTrimMaterial();

  // Stock (thick)
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.26), body);
  stock.position.set(-0.1, -0.02, 0.08);
  root.add(stock);

  // Receiver (wide)
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.36), body);
  receiver.position.set(0.06, 0, -0.06);
  root.add(receiver);

  // Wide barrel (cylinder)
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.42, 8),
    trim,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0.06, 0.02, -0.42);
  root.add(barrel);

  // Pump grip
  const pump = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), core);
  pump.position.set(0.06, -0.1, -0.28);
  root.add(pump);

  // Core accent on receiver
  const accent = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.3), core);
  accent.position.set(0.06, 0.1, -0.08);
  root.add(accent);

  // Shell tube under barrel
  const shellTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.36, 6),
    body,
  );
  shellTube.rotation.x = Math.PI / 2;
  shellTube.position.set(0.06, -0.06, -0.36);
  root.add(shellTube);

  root.userData.coreMaterial = core;
  return root;
}

function buildSniper(): THREE.Group {
  const root = new THREE.Group();
  const body = makeBodyMaterial();
  const core = makeCoreMaterial();
  const trim = makeTrimMaterial();

  // Stock (long, thin)
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.24), body);
  stock.position.set(-0.16, -0.02, 0.1);
  root.add(stock);

  // Receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.4), body);
  receiver.position.set(0.04, 0, -0.06);
  root.add(receiver);

  // Long thin barrel
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.58), trim);
  barrel.position.set(0.06, 0.01, -0.52);
  root.add(barrel);

  // Scope body (cylinder on top)
  const scopeBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 0.32, 8),
    body,
  );
  scopeBody.rotation.x = Math.PI / 2;
  scopeBody.position.set(0.06, 0.14, -0.12);
  root.add(scopeBody);

  // Scope lens (front)
  const scopeLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.04, 0.04, 8),
    core,
  );
  scopeLens.rotation.x = Math.PI / 2;
  scopeLens.position.set(0.06, 0.14, -0.3);
  root.add(scopeLens);

  // Scope lens (rear, smaller)
  const scopeRear = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.04, 0.03, 8),
    core,
  );
  scopeRear.rotation.x = Math.PI / 2;
  scopeRear.position.set(0.06, 0.14, 0.04);
  root.add(scopeRear);

  // Bipod leg left
  const bipodL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.02), body);
  bipodL.position.set(0.0, -0.12, -0.38);
  bipodL.rotation.z = 0.3;
  root.add(bipodL);

  // Bipod leg right
  const bipodR = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.02), body);
  bipodR.position.set(0.12, -0.12, -0.38);
  bipodR.rotation.z = -0.3;
  root.add(bipodR);

  root.userData.coreMaterial = core;
  return root;
}

function buildSmg(): THREE.Group {
  const root = new THREE.Group();
  const body = makeBodyMaterial();
  const core = makeCoreMaterial();
  const trim = makeTrimMaterial();

  // Compact receiver
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.32), body);
  receiver.position.set(0.04, 0, -0.04);
  root.add(receiver);

  // Compact barrel
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.3), trim);
  barrel.position.set(0.08, 0.01, -0.32);
  root.add(barrel);

  // Grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.1), body);
  grip.position.set(0.02, -0.13, 0.04);
  grip.rotation.x = 0.16;
  root.add(grip);

  // Foregrip (vertical)
  const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.06), core);
  foregrip.position.set(0.06, -0.1, -0.2);
  root.add(foregrip);

  // Curved magazine
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.08), body);
  mag.position.set(0.04, -0.14, -0.06);
  mag.rotation.x = -0.22;
  root.add(mag);

  // Core accent strip
  const accent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.28), core);
  accent.position.set(0.06, 0.08, -0.06);
  root.add(accent);

  // Folding stock stub
  const stockStub = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.08), body);
  stockStub.position.set(-0.08, 0, 0.14);
  root.add(stockStub);

  root.userData.coreMaterial = core;
  return root;
}

const BUILDERS: Record<WeaponId, () => THREE.Group> = {
  pistol: buildPistol,
  rifle: buildRifle,
  shotgun: buildShotgun,
  sniper: buildSniper,
  smg: buildSmg,
};

/**
 * Build a distinct procedural Three.js view model for the given weapon.
 * The returned group has `userData.coreMaterial` set to the emissive accent
 * material so the caller can animate glow intensity.
 */
export function buildWeaponModel(weaponId: WeaponId): THREE.Group {
  const builder = BUILDERS[weaponId];
  const root = builder();
  root.name = `viewModel_${weaponId}`;

  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.geometry || !mesh.material) {
      return;
    }
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  });

  return root;
}

/**
 * Dispose all geometry and materials on a weapon view model group.
 */
export function disposeWeaponModel(group: THREE.Group): void {
  group.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.geometry || !mesh.material) {
      return;
    }
    mesh.geometry.dispose();
    if (Array.isArray(mesh.material)) {
      for (const mat of mesh.material) {
        mat.dispose();
      }
    } else {
      mesh.material.dispose();
    }
  });
}
