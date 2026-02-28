import { pointInsideAnyWall } from '../map';
import type { TacticalMap, Vec2, WallRect } from '../types';

const CORNER_MARGIN = 0.08;
const TRACE_STEP = 0.22;
const INF = 1e9;

interface Waypoint {
  id: number;
  pos: Vec2;
  neighbors: number[];
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function hasLos(from: Vec2, to: Vec2, map: TacticalMap): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d === 0) {
    return true;
  }
  const nx = dx / d;
  const nz = dz / d;
  for (let s = TRACE_STEP; s < d; s += TRACE_STEP) {
    if (pointInsideAnyWall({ x: from.x + nx * s, z: from.z + nz * s }, map)) {
      return false;
    }
  }
  return true;
}

function cornersForWall(wall: WallRect, radius: number): Vec2[] {
  const m = radius + CORNER_MARGIN;
  return [
    { x: wall.xMin - m, z: wall.zMin - m },
    { x: wall.xMax + m, z: wall.zMin - m },
    { x: wall.xMin - m, z: wall.zMax + m },
    { x: wall.xMax + m, z: wall.zMax + m }
  ];
}

function isInsideBounds(pos: Vec2, map: TacticalMap, radius: number): boolean {
  return (
    pos.x >= map.bounds.minX + radius &&
    pos.x <= map.bounds.maxX - radius &&
    pos.z >= map.bounds.minZ + radius &&
    pos.z <= map.bounds.maxZ - radius
  );
}

export class WaypointGraph {
  private waypoints: Waypoint[] = [];
  private map: TacticalMap | null = null;

  buildFromMap(map: TacticalMap, radius: number): void {
    this.map = map;
    this.waypoints = [];

    for (const wall of map.walls) {
      for (const corner of cornersForWall(wall, radius)) {
        if (
          !isInsideBounds(corner, map, radius) ||
          pointInsideAnyWall(corner, map)
        ) {
          continue;
        }
        this.waypoints.push({ id: this.waypoints.length, pos: corner, neighbors: [] });
      }
    }

    for (let i = 0; i < this.waypoints.length; i += 1) {
      for (let j = i + 1; j < this.waypoints.length; j += 1) {
        if (hasLos(this.waypoints[i].pos, this.waypoints[j].pos, map)) {
          this.waypoints[i].neighbors.push(j);
          this.waypoints[j].neighbors.push(i);
        }
      }
    }
  }

  findPath(from: Vec2, to: Vec2): Vec2[] {
    const map = this.map;
    if (map === null) {
      return [];
    }
    if (hasLos(from, to, map)) {
      return [];
    }

    const n = this.waypoints.length;
    // Add temporary source (index n) and destination (index n+1) nodes.
    // Find which permanent waypoints are visible from/to the endpoints.
    const srcNeighbors: number[] = [];
    const dstNeighbors: number[] = [];
    for (let i = 0; i < n; i += 1) {
      if (hasLos(from, this.waypoints[i].pos, map)) {
        srcNeighbors.push(i);
      }
      if (hasLos(to, this.waypoints[i].pos, map)) {
        dstNeighbors.push(i);
      }
    }

    // Check if src can directly see dst through a waypoint intermediary isn't needed —
    // we already checked direct LOS above. Run A* over (n+2) virtual nodes.
    const SRC = n;
    const DST = n + 1;
    const total = n + 2;

    const gCost = new Float64Array(total).fill(INF);
    const fCost = new Float64Array(total).fill(INF);
    const parent = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);

    gCost[SRC] = 0;
    fCost[SRC] = dist(from, to);

    // Minimal open set — small enough that a sorted array is fine.
    const open: number[] = [SRC];

    const posOf = (id: number): Vec2 => {
      if (id === SRC) {
        return from;
      }
      if (id === DST) {
        return to;
      }
      return this.waypoints[id].pos;
    };

    const neighborsOf = (id: number): number[] => {
      if (id === SRC) {
        return srcNeighbors;
      }
      if (id === DST) {
        return [];
      }
      // Permanent waypoint — add DST if visible.
      const ns = this.waypoints[id].neighbors.slice();
      if (dstNeighbors.includes(id)) {
        ns.push(DST);
      }
      return ns;
    };

    while (open.length > 0) {
      // Pop node with lowest fCost.
      let bestIdx = 0;
      for (let k = 1; k < open.length; k += 1) {
        if (fCost[open[k]] < fCost[open[bestIdx]]) {
          bestIdx = k;
        }
      }
      const cur = open[bestIdx];
      open.splice(bestIdx, 1);

      if (cur === DST) {
        // Reconstruct path (skip SRC, skip DST — caller moves toward first waypoint).
        const path: Vec2[] = [];
        let node = parent[DST];
        while (node !== SRC && node !== -1) {
          path.unshift(posOf(node));
          node = parent[node];
        }
        return path;
      }

      closed[cur] = 1;
      const curPos = posOf(cur);

      for (const nb of neighborsOf(cur)) {
        if (closed[nb]) {
          continue;
        }
        const tentativeG = gCost[cur] + dist(curPos, posOf(nb));
        if (tentativeG < gCost[nb]) {
          parent[nb] = cur;
          gCost[nb] = tentativeG;
          fCost[nb] = tentativeG + dist(posOf(nb), to);
          if (!open.includes(nb)) {
            open.push(nb);
          }
        }
      }
    }

    // No path found — return empty (caller falls back to direct movement).
    return [];
  }
}
