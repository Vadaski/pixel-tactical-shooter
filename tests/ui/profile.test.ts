import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROFILE,
  MAX_MATCH_HISTORY,
  applyMatchToProfile,
  loadProfile,
  recordMatchResult,
  sanitizeProfile,
  type MatchHistoryEntry,
} from '../../src/app/profile';

describe('profile progression primitives', () => {
  it('sanitizes malformed profile payloads', () => {
    const sanitized = sanitizeProfile({
      matches: Number.NaN,
      wins: 999,
      losses: -20,
      totalKills: Number.POSITIVE_INFINITY,
      bestScore: -500,
      bestStyleRank: 'Z' as never,
      bestStreak: Number.NaN
    });

    expect(sanitized).toEqual(DEFAULT_PROFILE);
  });

  it('applies a winning match to persistent profile stats', () => {
    const updated = applyMatchToProfile(DEFAULT_PROFILE, {
      won: true,
      kills: 6,
      score: 1880,
      styleRank: 'A',
      bestStreak: 4
    });

    expect(updated.matches).toBe(1);
    expect(updated.wins).toBe(1);
    expect(updated.losses).toBe(0);
    expect(updated.totalKills).toBe(6);
    expect(updated.bestScore).toBe(1880);
    expect(updated.bestStyleRank).toBe('A');
    expect(updated.bestStreak).toBe(4);
  });

  it('falls back to defaults when storage access throws', () => {
    const storage = {
      getItem() {
        throw new DOMException('blocked', 'SecurityError');
      }
    } as unknown as Storage;

    expect(loadProfile(storage)).toEqual(DEFAULT_PROFILE);
  });

  it('normalizes inconsistent persisted loss counters', () => {
    const sanitized = sanitizeProfile({
      matches: 20,
      wins: 17,
      losses: 999
    });

    expect(sanitized.matches).toBe(20);
    expect(sanitized.wins).toBe(17);
    expect(sanitized.losses).toBe(3);
  });

  it('applyMatchToProfile preserves existing matchHistory', () => {
    const entry: MatchHistoryEntry = {
      map: 'neon-district',
      hero: 'striker',
      result: 'victory',
      kills: 5,
      deaths: 1,
      score: 2000,
      rank: 'A',
      timestamp: 1000,
    };
    const profileWithHistory = { ...DEFAULT_PROFILE, matchHistory: [entry] };
    const updated = applyMatchToProfile(profileWithHistory, {
      won: true,
      kills: 3,
      score: 1500,
      styleRank: 'B',
      bestStreak: 2,
    });

    expect(updated.matchHistory).toHaveLength(1);
    expect(updated.matchHistory[0]).toEqual(entry);
  });
});

describe('match history ring buffer', () => {
  const makeEntry = (i: number): MatchHistoryEntry => ({
    map: `map-${i}`,
    hero: 'vanguard',
    result: 'victory',
    kills: i,
    deaths: 0,
    score: i * 100,
    rank: 'B',
    timestamp: i * 1000,
  });

  it('records a match result and appends to history', () => {
    const updated = recordMatchResult(DEFAULT_PROFILE, makeEntry(1));
    expect(updated.matchHistory).toHaveLength(1);
    expect(updated.matchHistory[0].map).toBe('map-1');
  });

  it('caps history at MAX_MATCH_HISTORY entries (ring buffer)', () => {
    let profile = { ...DEFAULT_PROFILE };
    for (let i = 0; i < MAX_MATCH_HISTORY + 5; i++) {
      profile = recordMatchResult(profile, makeEntry(i));
    }
    expect(profile.matchHistory).toHaveLength(MAX_MATCH_HISTORY);
    // oldest entries should be dropped
    expect(profile.matchHistory[0].map).toBe('map-5');
    expect(profile.matchHistory[MAX_MATCH_HISTORY - 1].map).toBe(`map-${MAX_MATCH_HISTORY + 4}`);
  });

  it('sanitizeProfile defaults matchHistory to [] for old profiles', () => {
    const oldProfile = {
      matches: 10,
      wins: 7,
      losses: 3,
      totalKills: 50,
      bestScore: 5000,
      bestStyleRank: 'A' as const,
      bestStreak: 5,
      // no matchHistory field
    };
    const sanitized = sanitizeProfile(oldProfile);
    expect(sanitized.matchHistory).toEqual([]);
    expect(sanitized.matches).toBe(10);
  });

  it('sanitizeProfile clamps invalid history entries', () => {
    const sanitized = sanitizeProfile({
      matchHistory: [
        {
          map: 123 as unknown as string,
          hero: 'invalid' as never,
          result: 'bogus' as never,
          kills: -5,
          deaths: Number.NaN,
          score: Number.POSITIVE_INFINITY,
          rank: 'Z' as never,
          timestamp: 'abc' as unknown as number,
        },
      ],
    });

    expect(sanitized.matchHistory).toHaveLength(1);
    const entry = sanitized.matchHistory[0];
    expect(entry.map).toBe('unknown');
    expect(entry.hero).toBe('vanguard');
    expect(entry.result).toBe('draw');
    expect(entry.kills).toBe(0);
    expect(entry.deaths).toBe(0);
    expect(entry.score).toBe(0);
    expect(entry.rank).toBe('D');
    expect(entry.timestamp).toBe(0);
  });

  it('loadProfile returns empty matchHistory for legacy stored data', () => {
    const legacyData = JSON.stringify({
      matches: 5,
      wins: 3,
      losses: 2,
      totalKills: 20,
      bestScore: 3000,
      bestStyleRank: 'B',
      bestStreak: 3,
    });
    const storage = {
      getItem: () => legacyData,
      setItem: () => undefined,
      removeItem: () => undefined,
      clear: () => undefined,
      length: 1,
      key: () => null,
    } as Storage;

    const profile = loadProfile(storage);
    expect(profile.matchHistory).toEqual([]);
    expect(profile.matches).toBe(5);
  });
});
