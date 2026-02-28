# Pixel Tactical Shooter

## Identity
A browser-based tactical FPS with pixel art aesthetic, built with Three.js. Features hero abilities, multiple weapons, and procedural audio.

## Stack
- TypeScript 5.9+, strict mode, ESNext, ESM only
- Three.js 0.183 for 3D rendering
- Vite 7 for dev/build
- Vitest for testing
- Web Audio API for procedural audio (no audio files)
- Part of va-project Turborepo monorepo

## Architecture
```
src/
├── app/           → UI controller, navigation, settings, profile
├── core/          → Utilities (RNG, error boundary)
├── game/
│   ├── simulation.ts  → Core game loop, physics, AI, ballistics
│   ├── types.ts       → All shared interfaces
│   ├── map.ts         → Map data + collision math
│   ├── heroes.ts      → Hero specs (Vanguard/Striker/Support)
│   ├── weapons.ts     → Weapon specs (pistol/rifle/shotgun)
│   ├── systems/
│   │   └── audioSystem.ts → Procedural BGM + SFX
│   └── runtime/
│       └── gameRuntime.ts → Three.js renderer, input, HUD, effects
```

## Code Conventions
- Each module < 200 lines (simulation.ts and gameRuntime.ts are exceptions — legacy, do not grow further)
- Named exports only (no default exports)
- No `any` types
- Biome-compatible formatting (2 spaces, double quotes)

## Commands
```bash
# From va-project root:
pnpm --filter pixel-tactical-shooter dev      # Dev server (localhost:5173)
pnpm --filter pixel-tactical-shooter build    # Production build
pnpm --filter pixel-tactical-shooter lint     # TypeScript check
pnpm --filter pixel-tactical-shooter test     # All tests

# Or from projects/csgo/:
pnpm dev / pnpm build / pnpm lint / pnpm test
```

## Quality Gate
```bash
pnpm --filter pixel-tactical-shooter build && pnpm --filter pixel-tactical-shooter lint && pnpm --filter pixel-tactical-shooter test
```

## Key Design Principles
1. **Simulation is deterministic** — uses SeededRng (XorShift32), no Math.random() in game logic
2. **2D physics on X/Z plane** — Y is cosmetic only (jump offset)
3. **All audio is synthesized** — Web Audio API oscillators, noise buffers, no audio files
4. **Pixel art aesthetic** — intentionally low render scale with CSS `pixelated` upscaling
5. **Three.js resource management** — always dispose geometry/material/textures when removing from scene

## Commit Convention
```
<type>: <one-line WHY>

Co-Authored-By: Claude Opus 4.6 <noreply@anthropic.com>
```
