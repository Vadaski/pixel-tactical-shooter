import type { HeroId, RoundResult } from "../game/types";

export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S';

export const MAX_MATCH_HISTORY = 20;

export interface MatchHistoryEntry {
  map: string;
  hero: HeroId;
  result: RoundResult;
  kills: number;
  deaths: number;
  score: number;
  rank: StyleRank;
  timestamp: number;
}

export interface CareerProfile {
  matches: number;
  wins: number;
  losses: number;
  totalKills: number;
  bestScore: number;
  bestStyleRank: StyleRank;
  bestStreak: number;
  matchHistory: MatchHistoryEntry[];
}

export interface MatchProfileDelta {
  won: boolean;
  kills: number;
  score: number;
  styleRank: StyleRank;
  bestStreak: number;
}

const PROFILE_STORAGE_KEY = 'pixel-shooter-profile-v1';

export const DEFAULT_PROFILE: CareerProfile = {
  matches: 0,
  wins: 0,
  losses: 0,
  totalKills: 0,
  bestScore: 0,
  bestStyleRank: 'D',
  bestStreak: 0,
  matchHistory: []
};

export function loadProfile(storage: Storage | null = safeStorage()): CareerProfile {
  if (!storage) {
    return { ...DEFAULT_PROFILE };
  }

  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_PROFILE };
    }
    const parsed = JSON.parse(raw) as Partial<CareerProfile>;
    return sanitizeProfile(parsed);
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveProfile(profile: CareerProfile, storage: Storage | null = safeStorage()): void {
  if (!storage) {
    return;
  }

  try {
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(sanitizeProfile(profile)));
  } catch {
    // ignore restricted storage modes
  }
}

export function applyMatchToProfile(profile: CareerProfile, delta: MatchProfileDelta): CareerProfile {
  const safe = sanitizeProfile(profile);
  const kills = clampInt(delta.kills, 0, 9999);
  const score = clampInt(delta.score, 0, 9_999_999);
  const streak = clampInt(delta.bestStreak, 0, 999);
  const styleRank = sanitizeStyleRank(delta.styleRank);
  const won = Boolean(delta.won);

  return {
    matches: safe.matches + 1,
    wins: safe.wins + Number(won),
    losses: safe.losses + Number(!won),
    totalKills: safe.totalKills + kills,
    bestScore: Math.max(safe.bestScore, score),
    bestStyleRank: compareRanks(styleRank, safe.bestStyleRank) > 0 ? styleRank : safe.bestStyleRank,
    bestStreak: Math.max(safe.bestStreak, streak),
    matchHistory: safe.matchHistory,
  };
}

export function recordMatchResult(
  profile: CareerProfile,
  entry: MatchHistoryEntry
): CareerProfile {
  const history = [...profile.matchHistory, sanitizeHistoryEntry(entry)];
  while (history.length > MAX_MATCH_HISTORY) {
    history.shift();
  }
  return { ...profile, matchHistory: history };
}

export function sanitizeProfile(input: Partial<CareerProfile>): CareerProfile {
  const matches = clampInt(input.matches, 0, 9_999_999);
  const wins = clampInt(input.wins, 0, matches);
  const losses = matches - wins;
  const rawHistory = Array.isArray(input.matchHistory) ? input.matchHistory : [];
  const matchHistory = rawHistory
    .slice(-MAX_MATCH_HISTORY)
    .map(sanitizeHistoryEntry);
  return {
    matches,
    wins,
    losses,
    totalKills: clampInt(input.totalKills, 0, 9_999_999),
    bestScore: clampInt(input.bestScore, 0, 9_999_999),
    bestStyleRank: sanitizeStyleRank(input.bestStyleRank),
    bestStreak: clampInt(input.bestStreak, 0, 9_999),
    matchHistory
  };
}

function safeStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function clampInt(value: number | undefined, min: number, max: number): number {
  const normalized = Number.isFinite(value) ? (value as number) : min;
  return Math.floor(Math.max(min, Math.min(max, normalized)));
}

function sanitizeStyleRank(rank: StyleRank | undefined): StyleRank {
  switch (rank) {
    case 'S':
    case 'A':
    case 'B':
    case 'C':
    case 'D':
      return rank;
    default:
      return DEFAULT_PROFILE.bestStyleRank;
  }
}

function sanitizeRoundResult(result: RoundResult | undefined): RoundResult {
  switch (result) {
    case "victory":
    case "defeat":
    case "draw":
      return result;
    default:
      return "draw";
  }
}

function sanitizeHeroId(hero: HeroId | undefined): HeroId {
  switch (hero) {
    case "vanguard":
    case "striker":
    case "support":
      return hero;
    default:
      return "vanguard";
  }
}

function sanitizeHistoryEntry(entry: Partial<MatchHistoryEntry>): MatchHistoryEntry {
  return {
    map: typeof entry.map === "string" ? entry.map : "unknown",
    hero: sanitizeHeroId(entry.hero),
    result: sanitizeRoundResult(entry.result),
    kills: clampInt(entry.kills, 0, 9999),
    deaths: clampInt(entry.deaths, 0, 9999),
    score: clampInt(entry.score, 0, 9_999_999),
    rank: sanitizeStyleRank(entry.rank),
    timestamp: Number.isFinite(entry.timestamp) ? (entry.timestamp as number) : 0,
  };
}

function compareRanks(a: StyleRank, b: StyleRank): number {
  return rankValue(a) - rankValue(b);
}

function rankValue(rank: StyleRank): number {
  switch (rank) {
    case 'S':
      return 5;
    case 'A':
      return 4;
    case 'B':
      return 3;
    case 'C':
      return 2;
    case 'D':
    default:
      return 1;
  }
}
