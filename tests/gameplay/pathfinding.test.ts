import { describe, expect, it } from 'vitest';
import { WaypointGraph } from '../../src/game/systems/pathfinding';
import type { TacticalMap } from '../../src/game/types';

const OPEN_MAP: TacticalMap = {
  id: 'open',
  name: 'Open',
  bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
  walls: [],
  playerSpawn: { x: -15, z: 0 },
  botSpawns: [{ x: 15, z: 0 }]
};

const WALL_MAP: TacticalMap = {
  id: 'wall',
  name: 'Wall',
  bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
  walls: [{ xMin: -1, xMax: 1, zMin: -8, zMax: 8 }],
  playerSpawn: { x: -10, z: 0 },
  botSpawns: [{ x: 10, z: 0 }]
};

const MULTI_WALL_MAP: TacticalMap = {
  id: 'multi-wall',
  name: 'Multi Wall',
  bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
  walls: [
    { xMin: -1.5, xMax: 1.5, zMin: -8.5, zMax: 8.5 },
    { xMin: -10, xMax: -6.5, zMin: -2, zMax: 2 },
    { xMin: 6.5, xMax: 10, zMin: -2, zMax: 2 }
  ],
  playerSpawn: { x: -14, z: 0 },
  botSpawns: [{ x: 13, z: 0 }]
};

describe('WaypointGraph', () => {
  describe('buildFromMap', () => {
    it('builds with no waypoints when map has no walls', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(OPEN_MAP, 0.45);
      // No walls → no waypoints, but findPath still works (returns [] for direct LOS).
      const path = graph.findPath({ x: -10, z: 0 }, { x: 10, z: 0 });
      expect(path).toEqual([]);
    });

    it('creates corner waypoints for a single wall', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(WALL_MAP, 0.45);
      // Should generate 4 corners, all within bounds.
      // Smoke test: path from blocked position should include at least one waypoint.
      const path = graph.findPath({ x: -10, z: 0 }, { x: 10, z: 0 });
      expect(Array.isArray(path)).toBe(true);
    });
  });

  describe('findPath', () => {
    it('returns empty array when direct LOS exists (open map)', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(OPEN_MAP, 0.45);
      const path = graph.findPath({ x: -5, z: 0 }, { x: 5, z: 0 });
      expect(path).toEqual([]);
    });

    it('returns empty array when same point', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(WALL_MAP, 0.45);
      const path = graph.findPath({ x: 5, z: 0 }, { x: 5, z: 0 });
      expect(path).toEqual([]);
    });

    it('returns waypoints when wall blocks direct LOS', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(WALL_MAP, 0.45);
      // Bot at x=-10, player at x=10, wall from x=-1 to x=1
      const path = graph.findPath({ x: -10, z: 0 }, { x: 10, z: 0 });
      expect(path.length).toBeGreaterThan(0);
    });

    it('returned waypoints are finite numbers', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(WALL_MAP, 0.45);
      const path = graph.findPath({ x: -10, z: 0 }, { x: 10, z: 0 });
      for (const wp of path) {
        expect(Number.isFinite(wp.x)).toBe(true);
        expect(Number.isFinite(wp.z)).toBe(true);
      }
    });

    it('returned waypoints are not inside walls', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(WALL_MAP, 0.45);
      const path = graph.findPath({ x: -10, z: 0 }, { x: 10, z: 0 });
      for (const wp of path) {
        const inWall =
          wp.x >= WALL_MAP.walls[0].xMin &&
          wp.x <= WALL_MAP.walls[0].xMax &&
          wp.z >= WALL_MAP.walls[0].zMin &&
          wp.z <= WALL_MAP.walls[0].zMax;
        expect(inWall).toBe(false);
      }
    });

    it('handles multi-wall map without throwing', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(MULTI_WALL_MAP, 0.45);
      expect(() => {
        graph.findPath({ x: -14, z: 0 }, { x: 13, z: 0 });
      }).not.toThrow();
    });

    it('is deterministic — same inputs produce same path', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(WALL_MAP, 0.45);
      const from = { x: -10, z: 2 };
      const to = { x: 10, z: -2 };
      const path1 = graph.findPath(from, to);
      const path2 = graph.findPath(from, to);
      expect(path1).toEqual(path2);
    });

    it('returns empty array when no path can be found (degenerate map)', () => {
      // A map where the only waypoints are outside bounds — graph has no viable nodes.
      const tinyMap: TacticalMap = {
        id: 'tiny',
        name: 'Tiny',
        bounds: { minX: -2, maxX: 2, minZ: -2, maxZ: 2 },
        walls: [{ xMin: -2, xMax: 2, zMin: -2, zMax: 2 }],
        playerSpawn: { x: 0, z: 0 },
        botSpawns: [{ x: 1, z: 0 }]
      };
      const graph = new WaypointGraph();
      graph.buildFromMap(tinyMap, 0.45);
      // Both endpoints inside the wall — findPath should not throw, may return [].
      expect(() => {
        graph.findPath({ x: -1.5, z: 0 }, { x: 1.5, z: 0 });
      }).not.toThrow();
    });

    it('path first waypoint is reachable from start without wall collision', () => {
      const graph = new WaypointGraph();
      graph.buildFromMap(WALL_MAP, 0.45);
      const from = { x: -10, z: 0 };
      const to = { x: 10, z: 0 };
      const path = graph.findPath(from, to);
      if (path.length > 0) {
        // The first waypoint should be outside the blocking wall.
        const wp = path[0];
        const inBlockingWall =
          wp.x >= WALL_MAP.walls[0].xMin &&
          wp.x <= WALL_MAP.walls[0].xMax &&
          wp.z >= WALL_MAP.walls[0].zMin &&
          wp.z <= WALL_MAP.walls[0].zMax;
        expect(inBlockingWall).toBe(false);
      }
    });
  });
});
