# QA Checklist

## Functional

- Menu can open `Start`, `Tutorial`, `Settings`
- Tutorial/help content visible and back navigation works
- Settings save/reset works and persists in localStorage
- Settings page map selector can switch between at least 2 playable maps
- Settings page bot difficulty selector (`easy/normal/hard`) affects AI behavior
- Bot strafe tempo/commitment visibly differs across difficulties (easy slower switches, hard faster)
- Bot peek/cover timing differs across difficulties and produces readable engagement windows
- Bot count input max updates when map changes and never exceeds selected map spawn count
- Bots spawn and engage player
- High-speed movement does not tunnel through walls
- Thin-wall collision remains solid even with larger per-frame movement deltas
- Fighter bodies block movement before interpenetration (not only after post-step separation)
- Player/bot bodies do not stay overlapped after spawn or close-contact movement
- Pistol/rifle/shotgun behavior differs in gameplay
- Hits reduce health, death events trigger
- Round ends with win/loss and end screen
- HUD updates health/ammo/weapon/bots/time/KD
- Damage vignette overlay reacts to low-health states and recovers when healed/reset
- Crosshair dynamically blooms with movement/weapon kick and flashes hit/kill confirmations
- Audio hooks emit on `fire/hit/death/round-end`

## Stability

- Fatal errors are surfaced to fail-safe overlay
- `test:stability` passes

## CI Determinism

- gameplay tests rely on seeded deterministic simulation helpers
- perf test is bounded and non-flaky

## Artifact Validation

- `pnpm build` passes
- `pnpm deploy:dry-run` creates `dist/deploy-dry-run.json`
