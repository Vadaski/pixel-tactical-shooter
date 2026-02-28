# Sprint Board

> Last updated: 2026-02-28 by Claude Code
>
> **Rules**:
> - Single source of truth for all agent work status
> - Only Claude Code moves task states
> - Task ID: `PTS-{3-digit number}`
> - Priority: P0(blocking) / P1(important) / P2(routine) / P3(optimization)
>
> **State flow**:
> ```
> Backlog → In Progress → Review → Testing → Done
>                ↑                     │
>                └──── Failed ←────────┘
> ```

---

## In Progress
| ID | Task | Owner | Started | Notes |
|----|------|-------|---------|-------|
| — | — | — | — | — |

## Failed
| ID | Task | Fail Count | Reason | Last Failed |
|----|------|-----------|--------|-------------|
| — | — | — | — | — |

## Review (Multi-Perspective)
| ID | Task | Implementer | Security | QA | Game Design | Architect |
|----|------|------------|----------|-----|-------------|-----------|
| — | — | — | — | — | — | — |

## Testing
| ID | Task | Test Flow | MUST Rate | SHOULD Rate |
|----|------|----------|-----------|-------------|
| — | — | — | — | — |

## Done
| ID | Task | Completed | Verification |
|----|------|-----------|-------------|
| PTS-001 | Render scale configurable (0.75 default) | 2026-02-27 | build+lint+test 59/59 |
| PTS-003 | Minimap overlay (2D canvas, pixel art style) | 2026-02-27 | build+lint+test 59/59 |
| PTS-010 | Per-bot difficulty variance (±20% seeded) | 2026-02-27 | build+lint+test 59/59 |
| PTS-002 | Bot AI pathfinding (A* waypoint graph) | 2026-02-27 | build+lint+test 70/70 |
| PTS-005 | Sniper rifle + SMG weapons (5 total) | 2026-02-27 | build+lint+test 70/70 |
| PTS-007 | Scoreboard screen (round-end stats table) | 2026-02-27 | build+lint+test 70/70 |
| PTS-012 | Style rank rebalance (steeper decay + idle penalty) | 2026-02-27 | build+lint+test 70/70 |
| PTS-020 | Headshot screen flash (gold ring HUD) | 2026-02-27 | build+lint+test 70/70 |
| PTS-028 | Pause functionality (Escape toggle + overlay) | 2026-02-27 | build+lint+test 70/70 |
| PTS-004 | Add 2 more maps (Urban Alley CQB + Open Range sniper) | 2026-02-27 | build+lint+test 78/78 |
| PTS-008 | Settings export/import (JSON clipboard) | 2026-02-27 | build+lint+test 78/78 |
| PTS-009 | Hero ability active-state VFX (vignette + glow) | 2026-02-27 | build+lint+test 78/78 |
| PTS-013 | Round-end quick settings panel (hero/map/difficulty) | 2026-02-27 | build+lint+test 78/78 |
| PTS-019 | Direct hero select (F1/F2/F3 keys) | 2026-02-27 | build+lint+test 78/78 |
| PTS-022 | Per-match history in profile (20-entry ring buffer) | 2026-02-27 | build+lint+test 78/78 |
| PTS-006 | Weapon attachment system (silencer/scope/ext-mag) | 2026-02-27 | build+lint+test 125/125 |
| PTS-011 | Contract variety (headshot/melee/survival challenges) | 2026-02-27 | build+lint+test 125/125 |
| PTS-014 | Audio reverb bus + sharper weapon identity | 2026-02-27 | build+lint+test 125/125 |
| PTS-015 | Ammo resupply on kill (50%/25% restore) | 2026-02-27 | build+lint+test 125/125 |
| PTS-018 | Visual HUD (health bar, ammo dots, ult arc) | 2026-02-27 | build+lint+test 125/125 |
| PTS-026 | Persistent bullet decals on walls | 2026-02-27 | build+lint+test 125/125 |
| PTS-016 | Survival wave mode (respawning bots, escalating) | 2026-02-28 | build+lint+test 147/147 |
| PTS-017 | Per-weapon view models (5 distinct 3D weapons) | 2026-02-28 | build+lint+test 147/147 |
| PTS-021 | Gamepad support (Gamepad API, full FPS mapping) | 2026-02-28 | build+lint+test 147/147 |
| PTS-024 | CI/CD pipeline (GitHub Actions) | 2026-02-28 | config file |
| PTS-027 | Animated atmosphere particles (drift/rotation) | 2026-02-28 | build+lint+test 147/147 |
| PTS-029 | Match telemetry module (opt-in event logging) | 2026-02-28 | build+lint+test 147/147 |

## Backlog (Deferred — requires dedicated session)

### P3 — Large / Extra-Large
| ID | Task | Priority | Est. | Reason |
|----|------|----------|------|--------|
| PTS-023 | Interactive tutorial (guided training scenario) | P3 | L | Needs game design + scripting engine |
| PTS-025 | Diagonal/rotated walls support | P3 | L | Core physics rewrite |
| PTS-030 | Networked multiplayer (WebSocket lockstep netcode) | P3 | XL | Architecture-level change |
