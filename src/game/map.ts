import type { TacticalMap, Vec2, WallRect } from './types';

export const TRAINING_MAP: TacticalMap = {
  id: 'training-yard',
  name: 'Training Yard',
  bounds: {
    minX: -18,
    maxX: 18,
    minZ: -18,
    maxZ: 18
  },
  walls: [
    { xMin: -1.5, xMax: 1.5, zMin: -8.5, zMax: 8.5 },
    { xMin: -10, xMax: -6.5, zMin: -2, zMax: 2 },
    { xMin: 6.5, xMax: 10, zMin: -2, zMax: 2 },
    { xMin: -14, xMax: -11.5, zMin: 7, zMax: 11.5 },
    { xMin: 11.5, xMax: 14, zMin: -11.5, zMax: -7 }
  ],
  playerSpawn: { x: -14, z: 0 },
  botSpawns: [
    { x: 13, z: 0 },
    { x: 8, z: 9 },
    { x: 8, z: -9 },
    { x: 14, z: 8 },
    { x: 14, z: -13 }
  ]
};

export const CROSSFIRE_DEPOT_MAP: TacticalMap = {
  id: 'crossfire-depot',
  name: 'Crossfire Depot',
  bounds: {
    minX: -20,
    maxX: 20,
    minZ: -20,
    maxZ: 20
  },
  walls: [
    { xMin: -3, xMax: 3, zMin: -3, zMax: 3 },
    { xMin: -15, xMax: -11, zMin: -10, zMax: 10 },
    { xMin: 11, xMax: 15, zMin: -10, zMax: 10 },
    { xMin: -6, xMax: 6, zMin: 12, zMax: 15 },
    { xMin: -6, xMax: 6, zMin: -15, zMax: -12 }
  ],
  playerSpawn: { x: -17, z: 0 },
  botSpawns: [
    { x: 17, z: 0 },
    { x: 0, z: 17 },
    { x: 0, z: -17 },
    { x: 17, z: 12 }
  ]
};

export const URBAN_ALLEY_MAP: TacticalMap = {
  id: "urban-alley",
  name: "Urban Alley",
  bounds: {
    minX: -20,
    maxX: 20,
    minZ: -20,
    maxZ: 20,
  },
  walls: [
    // Outer perimeter buildings (north side)
    { xMin: -18, xMax: -12, zMin: 14, zMax: 18 },
    { xMin: -8, xMax: -3, zMin: 15, zMax: 18 },
    { xMin: 4, xMax: 10, zMin: 14, zMax: 18 },
    { xMin: 14, xMax: 18, zMin: 15, zMax: 18 },
    // Outer perimeter buildings (south side)
    { xMin: -18, xMax: -13, zMin: -18, zMax: -14 },
    { xMin: -9, xMax: -4, zMin: -18, zMax: -15 },
    { xMin: 3, xMax: 8, zMin: -18, zMax: -14 },
    { xMin: 13, xMax: 18, zMin: -18, zMax: -15 },
    // Central building cluster
    { xMin: -4, xMax: 0, zMin: -2, zMax: 4 },
    { xMin: 2, xMax: 6, zMin: -3, zMax: 1 },
    // Interior walls forming corridors
    { xMin: -14, xMax: -12, zMin: -4, zMax: 6 },
    { xMin: 10, xMax: 12, zMin: -6, zMax: 4 },
    // Small cover blocks scattered
    { xMin: -8, xMax: -6, zMin: 6, zMax: 8 },
    { xMin: 7, xMax: 9, zMin: 7, zMax: 9 },
    { xMin: -7, xMax: -5, zMin: -10, zMax: -8 },
    { xMin: 6, xMax: 8, zMin: -11, zMax: -9 },
    // Alley dividers
    { xMin: -2, xMax: 0, zMin: -12, zMax: -6 },
    { xMin: -2, xMax: 0, zMin: 8, zMax: 12 },
  ],
  playerSpawn: { x: -17, z: -17 },
  botSpawns: [
    { x: 16, z: 16 },
    { x: 16, z: -12 },
    { x: -16, z: 12 },
    { x: 0, z: -16 },
    { x: 8, z: 0 },
    { x: -10, z: -12 },
  ],
};

export const OPEN_RANGE_MAP: TacticalMap = {
  id: "open-range",
  name: "Open Range",
  bounds: {
    minX: -40,
    maxX: 40,
    minZ: -30,
    maxZ: 30,
  },
  walls: [
    // Long central barrier (partial, with gap)
    { xMin: -15, xMax: 10, zMin: -1, zMax: 1 },
    // Small cover blocks near player side
    { xMin: -32, xMax: -28, zMin: -4, zMax: -2 },
    { xMin: -32, xMax: -28, zMin: 2, zMax: 4 },
    // Mid-field cover (sparse)
    { xMin: -8, xMax: -5, zMin: 10, zMax: 13 },
    { xMin: -8, xMax: -5, zMin: -13, zMax: -10 },
    // Far-side cover blocks
    { xMin: 20, xMax: 24, zMin: -3, zMax: 0 },
    { xMin: 20, xMax: 24, zMin: 6, zMax: 9 },
    { xMin: 28, xMax: 31, zMin: -15, zMax: -12 },
    // Corner obstacles
    { xMin: -35, xMax: -32, zMin: 20, zMax: 24 },
    { xMin: 30, xMax: 34, zMin: 18, zMax: 22 },
  ],
  playerSpawn: { x: -36, z: 0 },
  botSpawns: [
    { x: 35, z: 0 },
    { x: 25, z: 20 },
    { x: 25, z: -20 },
    { x: 10, z: 15 },
    { x: 10, z: -15 },
    { x: 35, z: -25 },
  ],
};

export const ALL_MAPS: TacticalMap[] = [
  TRAINING_MAP,
  CROSSFIRE_DEPOT_MAP,
  URBAN_ALLEY_MAP,
  OPEN_RANGE_MAP,
];

const MAPS_BY_ID: ReadonlyMap<string, TacticalMap> = new Map(ALL_MAPS.map((map) => [map.id, map]));

export function getMapById(mapId: string): TacticalMap | undefined {
  return MAPS_BY_ID.get(mapId);
}

export function pointInsideWall(position: Vec2, wall: WallRect): boolean {
  return (
    position.x >= wall.xMin &&
    position.x <= wall.xMax &&
    position.z >= wall.zMin &&
    position.z <= wall.zMax
  );
}

export function pointInsideAnyWall(position: Vec2, map: TacticalMap): boolean {
  for (const wall of map.walls) {
    if (pointInsideWall(position, wall)) {
      return true;
    }
  }
  return false;
}

export function circleCollidesWithMap(position: Vec2, radius: number, map: TacticalMap): boolean {
  if (
    position.x - radius < map.bounds.minX ||
    position.x + radius > map.bounds.maxX ||
    position.z - radius < map.bounds.minZ ||
    position.z + radius > map.bounds.maxZ
  ) {
    return true;
  }

  for (const wall of map.walls) {
    const nearestX = clamp(position.x, wall.xMin, wall.xMax);
    const nearestZ = clamp(position.z, wall.zMin, wall.zMax);
    const dx = position.x - nearestX;
    const dz = position.z - nearestZ;
    if (dx * dx + dz * dz <= radius * radius) {
      return true;
    }
  }

  return false;
}

export function clampToBounds(position: Vec2, radius: number, map: TacticalMap): Vec2 {
  return {
    x: clamp(position.x, map.bounds.minX + radius, map.bounds.maxX - radius),
    z: clamp(position.z, map.bounds.minZ + radius, map.bounds.maxZ - radius)
  };
}

const WALL_PUSH_EPSILON = 0.01;

export function resolveWallPenetration(position: Vec2, radius: number, map: TacticalMap): Vec2 {
  let x = position.x;
  let z = position.z;

  for (const wall of map.walls) {
    const nearestX = clamp(x, wall.xMin, wall.xMax);
    const nearestZ = clamp(z, wall.zMin, wall.zMax);
    const dx = x - nearestX;
    const dz = z - nearestZ;
    const distSq = dx * dx + dz * dz;
    const pushRadius = radius + WALL_PUSH_EPSILON;

    if (distSq >= pushRadius * pushRadius) {
      continue;
    }

    const dist = Math.sqrt(distSq);
    if (dist < 1e-6) {
      const distToLeft = x - wall.xMin;
      const distToRight = wall.xMax - x;
      const distToTop = z - wall.zMin;
      const distToBottom = wall.zMax - z;
      const minDist = Math.min(distToLeft, distToRight, distToTop, distToBottom);

      if (minDist === distToLeft) {
        x = wall.xMin - pushRadius;
      } else if (minDist === distToRight) {
        x = wall.xMax + pushRadius;
      } else if (minDist === distToTop) {
        z = wall.zMin - pushRadius;
      } else {
        z = wall.zMax + pushRadius;
      }
    } else {
      const nx = dx / dist;
      const nz = dz / dist;
      const pushDist = pushRadius - dist;
      x += nx * pushDist;
      z += nz * pushDist;
    }
  }

  x = clamp(x, map.bounds.minX + radius, map.bounds.maxX - radius);
  z = clamp(z, map.bounds.minZ + radius, map.bounds.maxZ - radius);

  return { x, z };
}

export function wallThickness(wall: WallRect): number {
  return Math.min(wall.xMax - wall.xMin, wall.zMax - wall.zMin);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
