# Pixel Tactical Shooter (Browser, TypeScript, Three.js)

Browser-playable pixel-style 3D tactical shooter inspired by round-based tactical FPS gameplay.

## Stack

- Vite
- TypeScript
- Three.js
- Vitest
- pnpm scripts

## Quick Start

```bash
pnpm install
pnpm dev
```

Open the URL printed by Vite (default `http://localhost:5173`).

## Controls

- `W/A/S/D` or Arrow Keys: Move
- `Mouse`: Aim
- `Left Click`: Fire + pointer lock
- `R`: Reload
- `1/2/3`: Switch weapon (`pistol` / `rifle` / `shotgun`)

## Gameplay Features

- Main menu, tutorial/help page, settings page
- 2 playable maps (`Training Yard`, `Crossfire Depot`)
- Single-player bots with difficulty presets (`easy` / `normal` / `hard`)
- Bot strafe cadence now scales by difficulty for cleaner tactical movement reads
- Bots use peek/cover combat phases with difficulty-scaled timing
- Bot count setting auto-clamps to the selected map's spawn capacity
- 3 differentiated weapons with unique fire rate/damage/spread/recoil
- Upgraded collision handling (sub-step movement, wall sliding, dynamic body blocking, anti-overlap body separation)
- Regression coverage for thin-wall anti-tunneling on large frame deltas
- Hit detection, health, death
- Round win/loss with end-of-round screen
- In-match HUD with momentum meter, style rank, score, streak, and contract progress
- Persistent career profile stats (matches, win rate, total kills, best score, best rank)
- Damage vignette overlay that intensifies as health drops
- Combat-feedback HUD polish (dynamic crosshair bloom, hit-confirm X, kill-confirm X)
- Placeholder SFX hooks (`fire`, `hit`, `death`, `round-end`) via generated tones
- Enhanced 3D presentation (tone mapping, fog, stylized lighting palette, first-person weapon model, environment set dressing, impact/muzzle effects, camera motion)
- Runtime fail-safe handling (global error traps + guarded frame loop)
- Productization planning script powered by `va-ultimate-amplifier` decomposition workflow

## Quality Scripts

- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm build`
- `pnpm test:gameplay`
- `pnpm test:ui`
- `pnpm test:audio`
- `pnpm perf:ci`
- `pnpm test:stability`
- `pnpm deploy:dry-run`
- `pnpm vision:autopilot`

## Project Layout

- `src/app`: menu/help/settings flow and UI controller
- `src/game`: core simulation, Three runtime, audio hooks, map, weapons
- `tests`: deterministic gameplay/ui/audio/perf/stability tests
- `docs`: deployment/runbook/qa docs
- `scripts/deploy-dry-run.mjs`: deploy simulation manifest generator
- `scripts/vision-autopilot.mjs`: generates a decomposed wish graph + roadmap via local `va-ultimate-amplifier`
