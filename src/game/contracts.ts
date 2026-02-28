import type { MatchEvent } from "./types";

// ---------------------------------------------------------------------------
// Contract type definitions
// ---------------------------------------------------------------------------

export type ContractKind = "kill-pace" | "headshot-hunter" | "blade-master" | "survivor";

export type ContractTier = "easy" | "medium" | "hard";

export interface ContractDef {
  kind: ContractKind;
  tier: ContractTier;
  label: string;
  /** Target value (kills count or seconds to survive). */
  target: number;
  /** Bonus score awarded on completion. */
  bonus: number;
}

export interface ContractProgress {
  def: ContractDef;
  current: number;
  completed: boolean;
  failed: boolean;
}

// ---------------------------------------------------------------------------
// Tier definitions
// ---------------------------------------------------------------------------

const HEADSHOT_TIERS: Record<ContractTier, Pick<ContractDef, "target" | "bonus">> = {
  easy: { target: 3, bonus: 250 },
  medium: { target: 5, bonus: 400 },
  hard: { target: 8, bonus: 600 },
};

const BLADE_TIERS: Record<ContractTier, Pick<ContractDef, "target" | "bonus">> = {
  easy: { target: 2, bonus: 300 },
  medium: { target: 4, bonus: 500 },
  hard: { target: 6, bonus: 750 },
};

const SURVIVOR_TIERS: Record<ContractTier, Pick<ContractDef, "target" | "bonus">> = {
  easy: { target: 45, bonus: 200 },
  medium: { target: 60, bonus: 350 },
  hard: { target: 90, bonus: 550 },
};

// ---------------------------------------------------------------------------
// Contract factory
// ---------------------------------------------------------------------------

export function createContract(kind: ContractKind, tier: ContractTier): ContractDef {
  switch (kind) {
    case "headshot-hunter": {
      const t = HEADSHOT_TIERS[tier];
      return { kind, tier, label: `Headshot Hunter (${t.target})`, target: t.target, bonus: t.bonus };
    }
    case "blade-master": {
      const t = BLADE_TIERS[tier];
      return { kind, tier, label: `Blade Master (${t.target})`, target: t.target, bonus: t.bonus };
    }
    case "survivor": {
      const t = SURVIVOR_TIERS[tier];
      return { kind, tier, label: `Survivor (${t.target}s)`, target: t.target, bonus: t.bonus };
    }
    case "kill-pace":
      return {
        kind,
        tier,
        label: `Kill Pace (${tier})`,
        target: tier === "easy" ? 3 : tier === "medium" ? 5 : 8,
        bonus: tier === "easy" ? 200 : tier === "medium" ? 350 : 500,
      };
  }
}

// ---------------------------------------------------------------------------
// Contract tracker — accumulates stats from match events
// ---------------------------------------------------------------------------

export interface ContractTracker {
  headshotKills: number;
  meleeKills: number;
  /** Seconds alive without dying since round start (or last respawn). */
  survivalSeconds: number;
  /** Whether the player is currently alive (for survival tracking). */
  alive: boolean;
  /** IDs of targets whose last hit was a headshot (to attribute headshot kills). */
  lastHitHeadshot: Set<string>;
  /** IDs of targets whose last interaction was a melee (to attribute melee kills). */
  lastHitMelee: Set<string>;
}

export function createTracker(): ContractTracker {
  return {
    headshotKills: 0,
    meleeKills: 0,
    survivalSeconds: 0,
    alive: true,
    lastHitHeadshot: new Set(),
    lastHitMelee: new Set(),
  };
}

/**
 * Process a batch of match events and update tracker state.
 * Call once per simulation step with the events from that step.
 */
export function updateTracker(tracker: ContractTracker, events: MatchEvent[], dt: number): void {
  // Advance survival timer if alive
  if (tracker.alive) {
    tracker.survivalSeconds += dt;
  }

  for (const event of events) {
    switch (event.type) {
      case "melee":
        if (event.actorId === "player") {
          // Mark that the player's last action toward any future target is melee.
          // We track per-target via 'hit' events, but melee events fire before hits.
          tracker.lastHitMelee.add("__pending_melee__");
        }
        break;

      case "hit":
        if (event.actorId === "player") {
          // Track headshot status per target
          if (event.headshot) {
            tracker.lastHitHeadshot.add(event.targetId);
          } else {
            tracker.lastHitHeadshot.delete(event.targetId);
          }

          // Track melee status: if a melee event preceded this hit, it's melee damage
          if (tracker.lastHitMelee.has("__pending_melee__")) {
            tracker.lastHitMelee.delete("__pending_melee__");
            tracker.lastHitMelee.add(event.targetId);
          } else {
            tracker.lastHitMelee.delete(event.targetId);
          }
        }
        break;

      case "death":
        if (event.actorId === "player") {
          // Player killed a target — check attribution
          if (tracker.lastHitHeadshot.has(event.targetId)) {
            tracker.headshotKills += 1;
            tracker.lastHitHeadshot.delete(event.targetId);
          }
          if (tracker.lastHitMelee.has(event.targetId)) {
            tracker.meleeKills += 1;
            tracker.lastHitMelee.delete(event.targetId);
          }
        }

        if (event.targetId === "player") {
          // Player died — reset survival timer
          tracker.alive = false;
          tracker.survivalSeconds = 0;
        }
        break;

      default:
        break;
    }
  }
}

// ---------------------------------------------------------------------------
// Evaluate contract progress from tracker state
// ---------------------------------------------------------------------------

export function evaluateContract(def: ContractDef, tracker: ContractTracker): ContractProgress {
  let current = 0;

  switch (def.kind) {
    case "headshot-hunter":
      current = tracker.headshotKills;
      break;
    case "blade-master":
      current = tracker.meleeKills;
      break;
    case "survivor":
      current = Math.floor(tracker.survivalSeconds);
      break;
    case "kill-pace":
      // Kill-pace is handled by the existing system — just pass through
      current = 0;
      break;
  }

  const completed = current >= def.target;
  // Survivor contracts fail on death; others fail only at round end (not mid-round)
  const failed = def.kind === "survivor" && !tracker.alive;

  return { def, current, completed, failed };
}

/**
 * Format contract HUD label and progress (0-1) for display.
 */
export function formatContractHud(progress: ContractProgress): { label: string; progress: number } {
  if (progress.completed) {
    return {
      label: `${progress.def.label} Complete +${progress.def.bonus}`,
      progress: 1,
    };
  }

  if (progress.failed) {
    return {
      label: `${progress.def.label} Failed`,
      progress: Math.min(1, progress.current / Math.max(1, progress.def.target)) * 0.88,
    };
  }

  const ratio = Math.min(1, progress.current / Math.max(1, progress.def.target));

  if (progress.def.kind === "survivor") {
    const remaining = Math.max(0, progress.def.target - progress.current);
    return {
      label: `${progress.def.label}: ${remaining}s left`,
      progress: ratio,
    };
  }

  return {
    label: `${progress.def.label}: ${progress.current}/${progress.def.target}`,
    progress: ratio,
  };
}

/**
 * Pick a random contract from the new types for variety.
 * Uses a simple seeded selection.
 */
export function pickRandomContract(seed: number): ContractDef {
  const kinds: ContractKind[] = ["headshot-hunter", "blade-master", "survivor"];
  const tiers: ContractTier[] = ["easy", "medium", "hard"];
  const kindIndex = Math.abs(seed) % kinds.length;
  const tierIndex = Math.abs(Math.floor(seed / 3)) % tiers.length;
  return createContract(kinds[kindIndex], tiers[tierIndex]);
}
