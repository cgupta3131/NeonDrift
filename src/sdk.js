/**
 * YouTube Playables SDK wrapper with local browser fallback.
 *
 * Isolates all `ytgame` API calls behind a testable, error-resilient interface
 * covering lifecycle signals, audio state, pause/resume hooks, cloud save,
 * language detection, and score reporting.
 */

import { normalizeLanguage, SUPPORTED_LANGUAGES } from './i18n.js';
import { DEFAULT_ACTIVE_MISSIONS, ensureActiveMissions } from './missions.js';
import { DAILY_MEDALS } from './rng.js';
import { SHIP_SKINS, THEME_OPTIONS } from './themes.js';

export const LOCAL_STORAGE_KEY = 'neon_drift_save_v1';
export const MAX_SAVE_BYTES = 3 * 1024 * 1024; // 3 MiB Playables cloud save limit.

const VALID_MODES = new Set(['chill', 'arcade', 'hyper', 'daily']);
const VALID_THEME_IDS = new Set(THEME_OPTIONS.map((item) => item.id));
const VALID_SKIN_IDS = new Set(SHIP_SKINS.map((item) => item.id));
const VALID_MEDAL_IDS = new Set(DAILY_MEDALS.map((item) => item.id));
const VALID_SENSITIVITIES = new Set(['normal', 'fast']);
const VALID_LANG_OVERRIDES = new Set(['auto', ...SUPPORTED_LANGUAGES]);

export const DEFAULT_SETTINGS = Object.freeze({
  musicEnabled: true,
  sfxEnabled: true,
  touchSensitivity: 'normal',
  cursorFollow: true,
  languageOverride: 'auto',
});

export const DEFAULT_SAVE_DATA = Object.freeze({
  highScore: 0,
  bestScores: Object.freeze({ chill: 0, arcade: 0, hyper: 0 }),
  dailyProgress: Object.freeze({ date: '', bestScore: 0, claimedMedals: Object.freeze([]) }),
  streak: Object.freeze({ lastDate: '', count: 0 }),
  settings: DEFAULT_SETTINGS,
  totalOrbs: 0,
  orbsBalance: 0,
  bestCombo: 1,
  selectedMode: 'arcade',
  selectedTheme: 'dynamic',
  selectedSkin: 'dart',
  unlockedThemes: Object.freeze(['dynamic', 'synthwave']),
  unlockedSkins: Object.freeze(['dart']),
  activeMissions: DEFAULT_ACTIVE_MISSIONS,
  reducedMotion: null,
});

function sanitizeNonNegativeInt(value, fallback = 0) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return fallback;
  }
  return Math.floor(numeric);
}

/**
 * Returns the highest score across all difficulty modes (including Daily Run).
 * @param {{
 *   bestScores?: { chill?: number, arcade?: number, hyper?: number },
 *   dailyProgress?: { bestScore?: number },
 *   highScore?: number,
 * }} data
 * @returns {number}
 */
export function getAllTimeBest(data) {
  const scores = data?.bestScores || {};
  return Math.max(
    sanitizeNonNegativeInt(scores.chill, 0),
    sanitizeNonNegativeInt(scores.arcade, 0),
    sanitizeNonNegativeInt(scores.hyper, 0),
    sanitizeNonNegativeInt(data?.dailyProgress?.bestScore, 0),
    sanitizeNonNegativeInt(data?.highScore, 0)
  );
}

function createDefaultSaveCopy() {
  return {
    highScore: 0,
    bestScores: { chill: 0, arcade: 0, hyper: 0 },
    dailyProgress: { date: '', bestScore: 0, claimedMedals: [] },
    streak: { lastDate: '', count: 0 },
    settings: { ...DEFAULT_SETTINGS },
    totalOrbs: 0,
    orbsBalance: 0,
    bestCombo: 1,
    selectedMode: 'arcade',
    selectedTheme: 'dynamic',
    selectedSkin: 'dart',
    unlockedThemes: ['dynamic', 'synthwave'],
    unlockedSkins: ['dart'],
    activeMissions: [...DEFAULT_ACTIVE_MISSIONS],
    reducedMotion: null,
  };
}

/**
 * Normalizes arbitrary parsed save data into a validated v3 shape, migrating
 * legacy v1/v2 records automatically.
 *
 * @param {unknown} raw
 */
export function sanitizeSaveData(raw) {
  if (!raw || typeof raw !== 'object') {
    return createDefaultSaveCopy();
  }
  const record = /** @type {Record<string, unknown>} */ (raw);
  const legacyHighScore = sanitizeNonNegativeInt(record.highScore, 0);
  const rawBestScores =
    record.bestScores && typeof record.bestScores === 'object'
      ? /** @type {Record<string, unknown>} */ (record.bestScores)
      : null;

  const bestScores = rawBestScores
    ? {
        chill: sanitizeNonNegativeInt(rawBestScores.chill, 0),
        arcade: sanitizeNonNegativeInt(rawBestScores.arcade, 0),
        hyper: sanitizeNonNegativeInt(rawBestScores.hyper, 0),
      }
    : {
        chill: 0,
        arcade: legacyHighScore,
        hyper: 0,
      };

  const rawDaily =
    record.dailyProgress && typeof record.dailyProgress === 'object'
      ? /** @type {Record<string, unknown>} */ (record.dailyProgress)
      : null;

  const dailyProgress = {
    date: typeof rawDaily?.date === 'string' ? rawDaily.date : '',
    bestScore: sanitizeNonNegativeInt(rawDaily?.bestScore, 0),
    claimedMedals: Array.isArray(rawDaily?.claimedMedals)
      ? Array.from(
          new Set(
            rawDaily.claimedMedals.filter(
              (id) => typeof id === 'string' && VALID_MEDAL_IDS.has(id)
            )
          )
        )
      : [],
  };

  const rawStreak =
    record.streak && typeof record.streak === 'object'
      ? /** @type {Record<string, unknown>} */ (record.streak)
      : null;

  const streak = {
    lastDate: typeof rawStreak?.lastDate === 'string' ? rawStreak.lastDate : '',
    count: sanitizeNonNegativeInt(rawStreak?.count, 0),
  };

  const rawSettings =
    record.settings && typeof record.settings === 'object'
      ? /** @type {Record<string, unknown>} */ (record.settings)
      : null;

  const settings = {
    musicEnabled:
      typeof rawSettings?.musicEnabled === 'boolean'
        ? rawSettings.musicEnabled
        : DEFAULT_SETTINGS.musicEnabled,
    sfxEnabled:
      typeof rawSettings?.sfxEnabled === 'boolean'
        ? rawSettings.sfxEnabled
        : DEFAULT_SETTINGS.sfxEnabled,
    touchSensitivity:
      typeof rawSettings?.touchSensitivity === 'string' &&
      VALID_SENSITIVITIES.has(rawSettings.touchSensitivity)
        ? rawSettings.touchSensitivity
        : DEFAULT_SETTINGS.touchSensitivity,
    cursorFollow:
      typeof rawSettings?.cursorFollow === 'boolean'
        ? rawSettings.cursorFollow
        : DEFAULT_SETTINGS.cursorFollow,
    languageOverride:
      typeof rawSettings?.languageOverride === 'string' &&
      VALID_LANG_OVERRIDES.has(rawSettings.languageOverride)
        ? rawSettings.languageOverride
        : DEFAULT_SETTINGS.languageOverride,
  };

  const totalOrbs = sanitizeNonNegativeInt(record.totalOrbs, 0);
  const orbsBalance =
    record.orbsBalance !== undefined
      ? sanitizeNonNegativeInt(record.orbsBalance, 0)
      : totalOrbs;

  const unlockedThemes = Array.from(
    new Set([
      'dynamic',
      'synthwave',
      ...(Array.isArray(record.unlockedThemes)
        ? record.unlockedThemes.filter((id) => typeof id === 'string' && VALID_THEME_IDS.has(id))
        : []),
    ])
  );

  const unlockedSkins = Array.from(
    new Set([
      'dart',
      ...(Array.isArray(record.unlockedSkins)
        ? record.unlockedSkins.filter((id) => typeof id === 'string' && VALID_SKIN_IDS.has(id))
        : []),
    ])
  );

  const selectedMode =
    typeof record.selectedMode === 'string' && VALID_MODES.has(record.selectedMode)
      ? record.selectedMode
      : 'arcade';

  const selectedTheme =
    typeof record.selectedTheme === 'string' && unlockedThemes.includes(record.selectedTheme)
      ? record.selectedTheme
      : 'dynamic';

  const selectedSkin =
    typeof record.selectedSkin === 'string' && unlockedSkins.includes(record.selectedSkin)
      ? record.selectedSkin
      : 'dart';

  const reducedMotion =
    typeof record.reducedMotion === 'boolean' ? record.reducedMotion : null;

  const highScore = Math.max(
    bestScores.chill,
    bestScores.arcade,
    bestScores.hyper,
    dailyProgress.bestScore,
    legacyHighScore
  );

  return {
    highScore,
    bestScores,
    dailyProgress,
    streak,
    settings,
    totalOrbs,
    orbsBalance,
    bestCombo: Math.max(1, sanitizeNonNegativeInt(record.bestCombo, 1)),
    selectedMode,
    selectedTheme,
    selectedSkin,
    unlockedThemes,
    unlockedSkins,
    activeMissions: ensureActiveMissions(record.activeMissions),
    reducedMotion,
  };
}

function getDefaultYtGame() {
  if (typeof globalThis === 'undefined') {
    return null;
  }
  if (globalThis.ytgame?.IN_PLAYABLES_ENV) {
    return globalThis.ytgame;
  }
  // Allow same-origin local dev harness (dev/sdk_harness.html) to provide a mock ytgame bridge.
  try {
    if (globalThis.parent && globalThis.parent !== globalThis) {
      const mock = globalThis.parent.__NEON_DRIFT_MOCK_YTGAME__;
      if (mock) {
        return mock;
      }
    }
  } catch {
    // Ignore cross-origin parent frame access.
  }
  return globalThis.ytgame || null;
}

function getDefaultStorage() {
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export class PlayablesSdk {
  /**
   * @param {{ ytgame?: any, storage?: Storage | null, navigatorLang?: string }} [options]
   */
  constructor(options = {}) {
    this._ytgame = options.ytgame !== undefined ? options.ytgame : getDefaultYtGame();
    this._storage = options.storage !== undefined ? options.storage : getDefaultStorage();
    this._navigatorLang =
      options.navigatorLang !== undefined
        ? options.navigatorLang
        : typeof navigator !== 'undefined' && navigator.language
          ? navigator.language
          : 'en';

    this._inPlayablesEnv = Boolean(this._ytgame && this._ytgame.IN_PLAYABLES_ENV);
    this._firstFrameSent = false;
    this._gameReadySent = false;
    this._audioEnabled = this._readInitialAudioEnabled();

    this._audioListeners = new Set();
    this._pauseListeners = new Set();
    this._resumeListeners = new Set();
    this._unsubscribers = [];

    this._bindSystemCallbacks();
  }

  get inPlayablesEnv() {
    return this._inPlayablesEnv;
  }

  isAudioEnabled() {
    return this._audioEnabled;
  }

  _readInitialAudioEnabled() {
    try {
      if (this._ytgame?.system?.isAudioEnabled) {
        return Boolean(this._ytgame.system.isAudioEnabled());
      }
    } catch {
      // Default to audio enabled when SDK query is unavailable.
    }
    return true;
  }

  _bindSystemCallbacks() {
    const system = this._ytgame?.system;
    if (!system) {
      return;
    }

    if (typeof system.onAudioEnabledChange === 'function') {
      const unsub = system.onAudioEnabledChange((enabled) => {
        this._audioEnabled = Boolean(enabled);
        for (const listener of this._audioListeners) {
          listener(this._audioEnabled);
        }
      });
      if (typeof unsub === 'function') {
        this._unsubscribers.push(unsub);
      }
    }

    if (typeof system.onPause === 'function') {
      const unsub = system.onPause(() => {
        for (const listener of this._pauseListeners) {
          listener();
        }
      });
      if (typeof unsub === 'function') {
        this._unsubscribers.push(unsub);
      }
    }

    if (typeof system.onResume === 'function') {
      const unsub = system.onResume(() => {
        for (const listener of this._resumeListeners) {
          listener();
        }
      });
      if (typeof unsub === 'function') {
        this._unsubscribers.push(unsub);
      }
    }
  }

  /**
   * Resolves the user's preferred language from YouTube Playables SDK, falling
   * back to browser `navigator.language` and then `'en'`.
   * @returns {Promise<'en' | 'es' | 'pt' | 'hi' | 'ja'>}
   */
  async getLanguage() {
    try {
      if (typeof this._ytgame?.system?.getLanguage === 'function') {
        const sdkLang = await this._ytgame.system.getLanguage();
        if (typeof sdkLang === 'string' && sdkLang.trim()) {
          return normalizeLanguage(sdkLang);
        }
      }
    } catch {
      // Fall back to browser locale when SDK language query fails.
    }
    return normalizeLanguage(this._navigatorLang);
  }

  firstFrameReady() {
    if (this._firstFrameSent) {
      return false;
    }
    this._firstFrameSent = true;
    try {
      if (typeof this._ytgame?.game?.firstFrameReady === 'function') {
        this._ytgame.game.firstFrameReady();
      }
    } catch {
      // Ignore SDK errors outside supported host environments.
    }
    return true;
  }

  gameReady() {
    if (this._gameReadySent) {
      return false;
    }
    this._gameReadySent = true;
    try {
      if (typeof this._ytgame?.game?.gameReady === 'function') {
        this._ytgame.game.gameReady();
      }
    } catch {
      // Ignore SDK errors outside supported host environments.
    }
    return true;
  }

  onAudioEnabledChange(listener) {
    this._audioListeners.add(listener);
    return () => this._audioListeners.delete(listener);
  }

  onPause(listener) {
    this._pauseListeners.add(listener);
    return () => this._pauseListeners.delete(listener);
  }

  onResume(listener) {
    this._resumeListeners.add(listener);
    return () => this._resumeListeners.delete(listener);
  }

  async loadData() {
    let serialized = '';
    try {
      if (this._inPlayablesEnv && typeof this._ytgame?.game?.loadData === 'function') {
        serialized = (await this._ytgame.game.loadData()) || '';
      } else if (this._storage) {
        serialized = this._storage.getItem(LOCAL_STORAGE_KEY) || '';
      }
    } catch {
      return createDefaultSaveCopy();
    }

    if (!serialized) {
      return createDefaultSaveCopy();
    }

    try {
      return sanitizeSaveData(JSON.parse(serialized));
    } catch {
      return createDefaultSaveCopy();
    }
  }

  async saveData(data) {
    const clean = sanitizeSaveData(data);
    const serialized = JSON.stringify(clean);

    const byteLength = new TextEncoder().encode(serialized).length;
    if (byteLength > MAX_SAVE_BYTES) {
      return false;
    }

    try {
      if (this._inPlayablesEnv && typeof this._ytgame?.game?.saveData === 'function') {
        await this._ytgame.game.saveData(serialized);
        return true;
      }
      if (this._storage) {
        this._storage.setItem(LOCAL_STORAGE_KEY, serialized);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  async sendScore(score) {
    if (!this._inPlayablesEnv || typeof this._ytgame?.engagement?.sendScore !== 'function') {
      return false;
    }
    const value = sanitizeNonNegativeInt(score, 0);
    try {
      await this._ytgame.engagement.sendScore({ value });
      return true;
    } catch {
      return false;
    }
  }

  destroy() {
    for (const unsub of this._unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors.
      }
    }
    this._unsubscribers = [];
    this._audioListeners.clear();
    this._pauseListeners.clear();
    this._resumeListeners.clear();
  }
}
