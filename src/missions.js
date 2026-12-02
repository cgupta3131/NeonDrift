/**
 * Rotating single-run micro-missions that reward bonus orbs.
 */

export const ACTIVE_MISSION_COUNT = 3;

export const MISSION_POOL = Object.freeze([
  {
    id: 'near_miss_3',
    i18nKey: 'mission_near_miss',
    stat: 'nearMisses',
    target: 3,
    reward: 20,
  },
  {
    id: 'combo_5',
    i18nKey: 'mission_combo',
    stat: 'maxCombo',
    target: 5,
    reward: 25,
  },
  {
    id: 'orbs_25',
    i18nKey: 'mission_orbs',
    stat: 'orbs',
    target: 25,
    reward: 25,
  },
  {
    id: 'overdrive_2',
    i18nKey: 'mission_overdrive',
    stat: 'overdriveSmashes',
    target: 2,
    reward: 30,
  },
  {
    id: 'score_1000',
    i18nKey: 'mission_score',
    stat: 'score',
    target: 1000,
    reward: 25,
  },
  {
    id: 'shield_save_1',
    i18nKey: 'mission_shield',
    stat: 'shieldSaves',
    target: 1,
    reward: 20,
  },
  {
    id: 'powerup_3',
    i18nKey: 'mission_powerup',
    stat: 'powerupsCollected',
    target: 3,
    reward: 30,
  },
  {
    id: 'score_2500',
    i18nKey: 'mission_score',
    stat: 'score',
    target: 2500,
    reward: 40,
  },
]);

const MISSION_MAP = new Map(MISSION_POOL.map((m) => [m.id, m]));

export const DEFAULT_ACTIVE_MISSIONS = Object.freeze(
  MISSION_POOL.slice(0, ACTIVE_MISSION_COUNT).map((m) => m.id)
);

/**
 * Looks up mission definition by ID.
 * @param {string} id
 */
export function getMissionById(id) {
  return MISSION_MAP.get(id) || null;
}

/**
 * Ensures an array of exactly `ACTIVE_MISSION_COUNT` unique valid mission IDs.
 * @param {unknown} rawIds
 * @param {Set<string>} [excludeIds]
 * @returns {string[]}
 */
export function ensureActiveMissions(rawIds, excludeIds = new Set()) {
  const result = [];
  if (Array.isArray(rawIds)) {
    for (const id of rawIds) {
      if (
        typeof id === 'string' &&
        MISSION_MAP.has(id) &&
        !result.includes(id) &&
        result.length < ACTIVE_MISSION_COUNT
      ) {
        result.push(id);
      }
    }
  }

  // First prefer missions not recently completed.
  for (const mission of MISSION_POOL) {
    if (result.length >= ACTIVE_MISSION_COUNT) break;
    if (!result.includes(mission.id) && !excludeIds.has(mission.id)) {
      result.push(mission.id);
    }
  }

  // Fallback if pool is exhausted.
  for (const mission of MISSION_POOL) {
    if (result.length >= ACTIVE_MISSION_COUNT) break;
    if (!result.includes(mission.id)) {
      result.push(mission.id);
    }
  }

  return result;
}

/**
 * Evaluates active missions against a run's statistics, returning completed
 * missions, total bonus orbs, and the rotated next set of 3 active missions.
 *
 * @param {string[]} activeIds
 * @param {{
 *   score?: number,
 *   orbs?: number,
 *   maxCombo?: number,
 *   nearMisses?: number,
 *   overdriveSmashes?: number,
 *   shieldSaves?: number,
 *   powerupsCollected?: number,
 * }} runStats
 */
export function evaluateRunMissions(activeIds, runStats) {
  const validActive = ensureActiveMissions(activeIds);
  const completed = [];
  const remaining = [];
  let rewardOrbs = 0;

  for (const id of validActive) {
    const mission = MISSION_MAP.get(id);
    if (!mission) continue;
    const value = Number(runStats?.[mission.stat] || 0);
    if (value >= mission.target) {
      completed.push(mission);
      rewardOrbs += mission.reward;
    } else {
      remaining.push(id);
    }
  }

  const completedSet = new Set(completed.map((m) => m.id));
  const nextActiveIds = ensureActiveMissions(remaining, completedSet);

  return {
    completed,
    rewardOrbs,
    nextActiveIds,
  };
}
