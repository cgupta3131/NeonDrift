/**
 * Deterministic PRNG, Daily Run medals, Daily Play Streak, and result-sharing helpers.
 *
 * Uses FNV-1a string hashing + Mulberry32 so every player on the same UTC date
 * receives the exact same Daily Run obstacle, orb, and power-up sequence with
 * zero backend infrastructure.
 */

export const DAILY_MEDALS = Object.freeze([
  { id: 'bronze', score: 800, reward: 20, emoji: '🥉', label: 'Bronze' },
  { id: 'silver', score: 2000, reward: 45, emoji: '🥈', label: 'Silver' },
  { id: 'gold', score: 4000, reward: 90, emoji: '🥇', label: 'Gold' },
]);

export const DAILY_STREAK_REWARDS = Object.freeze([25, 50, 75, 100]);

/**
 * Returns a UTC calendar date string (`YYYY-MM-DD`).
 * @param {Date} [date]
 * @returns {string}
 */
export function getUtcDateString(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns the previous UTC calendar date string (`YYYY-MM-DD`).
 * @param {string} utcDate
 * @returns {string}
 */
export function getPreviousUtcDateString(utcDate) {
  const parsed = new Date(`${utcDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  parsed.setUTCDate(parsed.getUTCDate() - 1);
  return getUtcDateString(parsed);
}

/**
 * Hashes an arbitrary string into an unsigned 32-bit integer (FNV-1a).
 * @param {string} input
 * @returns {number}
 */
export function hashStringToSeed(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Mulberry32 deterministic PRNG returning floats in [0, 1).
 * @param {number} seed
 * @returns {() => number}
 */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates a deterministic RNG function seeded for the given UTC date.
 * @param {string} utcDate
 * @returns {() => number}
 */
export function createDailyRng(utcDate) {
  return mulberry32(hashStringToSeed(`neon-drift-daily:${utcDate}`));
}

/**
 * Evaluates Daily Run score against Bronze/Silver/Gold thresholds, rolling over
 * progress cleanly when the UTC date changes and awarding each medal once/day.
 *
 * @param {{ date?: string, bestScore?: number, claimedMedals?: string[] } | null | undefined} currentProgress
 * @param {number} runScore
 * @param {string} utcDate
 */
export function evaluateDailyMedals(currentProgress, runScore, utcDate) {
  const safeScore = Math.max(0, Math.floor(runScore || 0));
  const sameDay = currentProgress?.date === utcDate;
  const prevBest = sameDay ? Math.max(0, Math.floor(currentProgress?.bestScore || 0)) : 0;
  const prevClaimed =
    sameDay && Array.isArray(currentProgress?.claimedMedals)
      ? currentProgress.claimedMedals.filter((id) => DAILY_MEDALS.some((m) => m.id === id))
      : [];

  const claimedSet = new Set(prevClaimed);
  const newlyClaimed = [];
  let rewardOrbs = 0;

  for (const medal of DAILY_MEDALS) {
    if (safeScore >= medal.score && !claimedSet.has(medal.id)) {
      claimedSet.add(medal.id);
      newlyClaimed.push(medal);
      rewardOrbs += medal.reward;
    }
  }

  return {
    nextDailyProgress: {
      date: utcDate,
      bestScore: Math.max(prevBest, safeScore),
      claimedMedals: Array.from(claimedSet),
    },
    newlyClaimed,
    rewardOrbs,
  };
}

/**
 * Evaluates consecutive UTC daily play streak on the first run of a UTC day.
 * Awards +25 (day 1), +50 (day 2), +75 (day 3), +100 (day 4+).
 *
 * @param {{ lastDate?: string, count?: number } | null | undefined} currentStreak
 * @param {string} utcDate
 */
export function evaluateDailyStreak(currentStreak, utcDate) {
  const lastDate = typeof currentStreak?.lastDate === 'string' ? currentStreak.lastDate : '';
  const prevCount = Math.max(0, Math.floor(Number(currentStreak?.count) || 0));

  if (lastDate === utcDate && prevCount > 0) {
    return {
      nextStreak: { lastDate, count: prevCount },
      isNewDay: false,
      rewardOrbs: 0,
    };
  }

  const yesterday = getPreviousUtcDateString(utcDate);
  const nextCount = lastDate === yesterday && prevCount > 0 ? prevCount + 1 : 1;
  const rewardIdx = Math.min(nextCount - 1, DAILY_STREAK_REWARDS.length - 1);

  return {
    nextStreak: { lastDate: utcDate, count: nextCount },
    isNewDay: true,
    rewardOrbs: DAILY_STREAK_REWARDS[rewardIdx],
  };
}

/**
 * Formats a concise, clipboard-friendly challenge share string.
 *
 * @param {{
 *   mode: string,
 *   modeLabel?: string,
 *   score: number,
 *   maxCombo: number,
 *   dailyDate?: string,
 *   claimedMedals?: string[],
 * }} summary
 * @returns {string}
 */
export function formatShareResult({
  mode,
  modeLabel,
  score,
  maxCombo,
  dailyDate = '',
  claimedMedals = [],
}) {
  const formattedScore = Math.max(0, Math.floor(score || 0)).toLocaleString('en-US');
  const combo = Math.max(1, Math.floor(maxCombo || 1));
  const modeTag =
    mode === 'daily'
      ? `Daily ${dailyDate || getUtcDateString()}`
      : modeLabel || mode.charAt(0).toUpperCase() + mode.slice(1);

  const parts = ['NEON DRIFT', modeTag, `${formattedScore} pts`];

  if (mode === 'daily') {
    let topMedal = null;
    for (const medal of DAILY_MEDALS) {
      if (claimedMedals.includes(medal.id) || score >= medal.score) {
        topMedal = medal;
      }
    }
    if (topMedal) {
      parts.push(`${topMedal.emoji} ${topMedal.label}`);
    }
  }

  parts.push(`${combo}× Combo`);
  return parts.join(' • ');
}
