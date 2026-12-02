/**
 * Neon Drift — Core HTML5 Canvas arcade engine (v4).
 *
 * Uses a normalized logical playfield corridor centered inside a full-bleed
 * responsive synthwave viewport so gameplay balance is identical across
 * portrait mobile phones and landscape desktop screens.
 */

import { createDailyRng, getUtcDateString } from './rng.js';
import { getShipPerk, resolveActivePalette } from './themes.js';

export const GAME_STATES = Object.freeze({
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  COUNTDOWN: 'countdown',
  GAMEOVER: 'gameover',
});

export const DIFFICULTY_MODES = Object.freeze({
  chill: {
    id: 'chill',
    speedMult: 0.82,
    rampMult: 0.75,
    gapBonus: 26,
    spawnIntervalMult: 1.18,
    scoreMult: 0.85,
  },
  arcade: {
    id: 'arcade',
    speedMult: 1.0,
    rampMult: 1.0,
    gapBonus: 0,
    spawnIntervalMult: 1.0,
    scoreMult: 1.0,
  },
  hyper: {
    id: 'hyper',
    speedMult: 1.24,
    rampMult: 1.25,
    gapBonus: -14,
    spawnIntervalMult: 0.82,
    scoreMult: 1.5,
  },
  daily: {
    id: 'daily',
    speedMult: 1.04,
    rampMult: 1.0,
    gapBonus: 0,
    spawnIntervalMult: 0.98,
    scoreMult: 1.0,
  },
});

export const DASH_COOLDOWN = 3.5;
export const DASH_DURATION = 0.22;
export const SENTINEL_SCORE_STEP = 3000;
export const SENTINEL_CLEAR_BONUS = 300;
export const RESUME_COUNTDOWN_SECONDS = 1.5;
export const MAX_COMBO = 8;
export const FEVER_SCORE_MULT = 1.5;
export const FEVER_SHOCKWAVE_RADIUS = 260;
export const FEVER_CLEAR_BONUS = 40;

const WORLD_WIDTH = 420;
const WORLD_HEIGHT = 760;
const MAX_DPR = 2;
const MAX_DT_SECONDS = 0.05;

const PLAYER_Y = WORLD_HEIGHT * 0.78;
const PLAYER_RADIUS = 15;
const PLAYER_MARGIN_X = 24;
const PLAYER_KEY_SPEED = 435;
const CURSOR_FOLLOW_RATE = 18;
const PLAYER_TILT_MAX = 0.36;
const TRAIL_MAX_POINTS = 18;

const DASH_SPEED = 920;
const DOUBLE_TAP_WINDOW_MS = 280;
const DOUBLE_TAP_MAX_DIST_PX = 40;
const SWIPE_UP_THRESHOLD_PX = 34;
const SWIPE_UP_WINDOW_MS = 220;

const TOUCH_SENSITIVITY_GAIN = Object.freeze({
  normal: 1.0,
  fast: 1.45,
});

const SENTINEL_TARGET_Y = 92;
const SENTINEL_ENTER_SPEED = 175;
const SENTINEL_VOLLEYS = 3;
const SENTINEL_TELEGRAPH_DURATION = 0.85;
const SENTINEL_FIRE_DURATION = 0.45;
const SENTINEL_BEAM_HALF_WIDTH = 28;

const GHOST_LINE_WINDOW = 260;
const FIRST_RUN_HINT_DURATION = 3.0;

const BASE_SCROLL_SPEED = 275;
const MAX_SCROLL_SPEED = 620;
const SPEED_RAMP_RATE = 4.6;

const BASE_OBSTACLE_INTERVAL = 1.14;
const MIN_OBSTACLE_INTERVAL = 0.55;
const ORB_BASE_INTERVAL = 0.78;
const FRENZY_ORB_INTERVAL = 0.28;
const POWERUP_INTERVAL_MIN = 8.0;
const POWERUP_INTERVAL_MAX = 12.5;

const HAZARD_WAVE_DURATION = 15.0;
const FRENZY_WAVE_DURATION = 5.0;
const HAZARD_WAVES = Object.freeze(['classic', 'slalom', 'gauntlet']);
const WAVE_BANNER_DURATION = 2.1;

const COMBO_DURATION = 3.2;
const ORB_BASE_POINTS = 15;
const NEAR_MISS_POINTS = 25;
const OVERDRIVE_SMASH_POINTS = 50;
const NEAR_MISS_MARGIN = 34;
const DISTANCE_SCORE_RATE = 12;

const SHIELD_INVULN_DURATION = 1.15;
const MAGNET_DURATION = 7.0;
const MAGNET_RADIUS = 195;
const MAGNET_PULL_SPEED = 580;
const PASSIVE_MAGNET_PULL_SPEED = 240;
const OVERDRIVE_DURATION = 3.5;
const CHRONO_DURATION = 4.0;
const CHRONO_SPEED_SCALE = 0.5;
const SURGE_DURATION = 5.0;
const HIT_STOP_SECONDS = 0.04;

const GATE_GAP_INITIAL = 152;
const GATE_GAP_MIN = 112;
const OBSTACLE_HEIGHT = 24;

const STAR_COUNT = 70;
const PARTICLE_CAP = 160;
const SPEED_LINE_COUNT = 16;

const ENTITY_COLORS = Object.freeze({
  shipCore: '#ffffff',
  block: '#ff3b9a',
  sweeper: '#ffbe3b',
  gate: '#ff4d6d',
  orb: '#38e8ff',
  shield: '#2cf59c',
  magnet: '#b66dff',
  overdrive: '#ff6b35',
  chrono: '#5ce1e6',
  surge: '#ffe66d',
  fever: '#ffd166',
  nearMiss: '#ffbe3b',
  dash: '#38e8ff',
  sentinel: '#ff3b9a',
  sentinelLaser: '#ff4d6d',
});

const POWERUP_SYMBOLS = Object.freeze({
  shield: 'S',
  magnet: 'M',
  overdrive: '⚡',
  chrono: '⏱',
  surge: '2×',
});

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function circleIntersectsRect(cx, cy, r, rx, ry, rw, rh) {
  const closestX = clamp(cx, rx, rx + rw);
  const closestY = clamp(cy, ry, ry + rh);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= r * r;
}

/**
 * Pure Phase Dash state helpers (exported for deterministic unit testing).
 */
export function createPhaseDashState() {
  return {
    activeTimer: 0,
    cooldownTimer: 0,
    maxCooldown: DASH_COOLDOWN,
    direction: 1,
  };
}

export function tryActivateDash(dashState, direction, cooldownSeconds = DASH_COOLDOWN) {
  if (dashState.cooldownTimer > 0 || dashState.activeTimer > 0) {
    return false;
  }
  const safeCooldown = Math.max(1.0, Number(cooldownSeconds) || DASH_COOLDOWN);
  dashState.activeTimer = DASH_DURATION;
  dashState.cooldownTimer = safeCooldown;
  dashState.maxCooldown = safeCooldown;
  dashState.direction = direction < 0 ? -1 : 1;
  return true;
}

export function stepPhaseDash(dashState, dt) {
  if (dashState.activeTimer > 0) {
    dashState.activeTimer = Math.max(0, dashState.activeTimer - dt);
  }
  if (dashState.cooldownTimer > 0) {
    dashState.cooldownTimer = Math.max(0, dashState.cooldownTimer - dt);
  }
  const denom = dashState.maxCooldown > 0 ? dashState.maxCooldown : DASH_COOLDOWN;
  return {
    isDashing: dashState.activeTimer > 0,
    isInvulnerable: dashState.activeTimer > 0,
    cooldownRatio: clamp(dashState.cooldownTimer / denom, 0, 1),
  };
}

/**
 * Pure NEON FEVER state helpers (exported for unit testing).
 */
export function createFeverState() {
  return {
    active: false,
    shockwaveRadius: 0,
    shockwaveAlpha: 0,
  };
}

export function updateFeverOnCombo(feverState, combo, maxCombo = MAX_COMBO) {
  if (combo >= maxCombo && !feverState.active) {
    feverState.active = true;
    feverState.shockwaveRadius = 12;
    feverState.shockwaveAlpha = 1;
    return { triggered: true, active: true };
  }
  if (combo <= 1 && feverState.active) {
    feverState.active = false;
    return { triggered: false, active: false };
  }
  return { triggered: false, active: feverState.active };
}

/**
 * Pure 3-2-1 Safe Resume countdown step helper (exported for unit testing).
 */
export function stepResumeCountdown(timer, dt) {
  const nextTimer = Math.max(0, timer - dt);
  const finished = nextTimer <= 0;
  const displayNumber = finished
    ? 0
    : Math.min(3, Math.max(1, Math.ceil((nextTimer / RESUME_COUNTDOWN_SECONDS) * 3)));
  return { nextTimer, displayNumber, finished };
}

/**
 * Pure Sentinel Drone milestone & state-machine helpers (exported for tests).
 */
export function shouldTriggerSentinel(score, nextMilestone, activeSentinel) {
  return !activeSentinel && score >= nextMilestone;
}

export function createSentinelState(targetX) {
  return {
    x: WORLD_WIDTH * 0.5,
    y: -52,
    phase: 'entering',
    phaseTimer: 0,
    volleysCompleted: 0,
    beamX: clamp(targetX, 46, WORLD_WIDTH - 46),
  };
}

export function stepSentinelState(sentinel, dt, nextTargetX) {
  let event = null;

  if (sentinel.phase === 'entering') {
    sentinel.y = Math.min(SENTINEL_TARGET_Y, sentinel.y + SENTINEL_ENTER_SPEED * dt);
    if (sentinel.y >= SENTINEL_TARGET_Y) {
      sentinel.phase = 'telegraph';
      sentinel.phaseTimer = SENTINEL_TELEGRAPH_DURATION;
      sentinel.beamX = clamp(nextTargetX, 46, WORLD_WIDTH - 46);
      event = 'telegraph';
    }
    return event;
  }

  sentinel.x += (sentinel.beamX - sentinel.x) * Math.min(1, dt * 8);
  sentinel.phaseTimer -= dt;

  if (sentinel.phase === 'telegraph' && sentinel.phaseTimer <= 0) {
    sentinel.phase = 'firing';
    sentinel.phaseTimer = SENTINEL_FIRE_DURATION;
    return 'fire';
  }

  if (sentinel.phase === 'firing' && sentinel.phaseTimer <= 0) {
    sentinel.volleysCompleted += 1;
    if (sentinel.volleysCompleted >= SENTINEL_VOLLEYS) {
      sentinel.phase = 'cleared';
      return 'cleared';
    }
    sentinel.phase = 'telegraph';
    sentinel.phaseTimer = SENTINEL_TELEGRAPH_DURATION;
    sentinel.beamX = clamp(nextTargetX, 46, WORLD_WIDTH - 46);
    return 'telegraph';
  }

  return event;
}

export class NeonDriftGame {
  /**
   * @param {{
   *   canvas: HTMLCanvasElement,
   *   audio: import('./audio.js').AudioEngine,
   *   onFirstFrame?: () => void,
   *   onHudUpdate?: (hud: any) => void,
   *   onStateChange?: (state: string, summary?: any) => void,
   *   onModalityChange?: (modality: 'touch' | 'desktop') => void,
   *   getWaveLabel?: (waveId: string) => string,
   *   getUiLabel?: (key: string) => string,
   * }} options
   */
  constructor({
    canvas,
    audio,
    onFirstFrame,
    onHudUpdate,
    onStateChange,
    onModalityChange,
    getWaveLabel,
    getUiLabel,
  }) {
    this._canvas = canvas;
    this._ctx = canvas.getContext('2d', { alpha: false });
    this._audio = audio;
    this._onFirstFrame = onFirstFrame || (() => {});
    this._onHudUpdate = onHudUpdate || (() => {});
    this._onStateChange = onStateChange || (() => {});
    this._onModalityChange = onModalityChange || (() => {});
    this._getWaveLabel = getWaveLabel || ((id) => id.toUpperCase());
    this._getUiLabel = getUiLabel || ((key) => key);

    this._state = GAME_STATES.MENU;
    this._hostPaused = false;
    this._rafId = null;
    this._lastTimestamp = 0;
    this._firstFrameNotified = false;
    this._elapsed = 0;

    // Configurable visual/gameplay preferences.
    this._modeId = 'arcade';
    this._dailyDate = getUtcDateString();
    this._themeId = 'dynamic';
    this._skinId = 'dart';
    this._reducedMotion = false;
    this._cursorFollow = true;
    this._touchSensitivity = 'normal';
    this._inputModality = 'desktop';
    this._isFirstRunProfile = false;
    this._modeBestScore = 0;
    this._allTimeBest = 0;
    this._runRng = Math.random;

    // Viewport metrics updated on resize.
    this._viewWidth = 360;
    this._viewHeight = 640;
    this._scale = 1;
    this._corridorX = 0;
    this._corridorY = 0;
    this._hasInitializedViewport = false;

    // Background animation state.
    this._gridOffset = 0;
    this._stars = this._createStars();
    this._speedLines = this._createSpeedLines();

    // Run state.
    this._score = 0;
    this._runOrbs = 0;
    this._runNearMisses = 0;
    this._runOverdriveSmashes = 0;
    this._runShieldSaves = 0;
    this._runPowerups = 0;
    this._runSentinelsCleared = 0;
    this._combo = 1;
    this._maxComboThisRun = 1;
    this._comboTimer = 0;
    this._fever = createFeverState();
    this._scrollSpeed = BASE_SCROLL_SPEED;
    this._runTime = 0;
    this._ghostBestCrossed = false;
    this._showFirstRunCue = false;
    this._firstRunCueTimer = 0;

    // Safe resume countdown state.
    this._countdownTimer = 0;
    this._lastCountdownNumber = 0;

    // Wave pacing state.
    this._waveIndex = 0;
    this._waveType = 'classic';
    this._waveTimer = HAZARD_WAVE_DURATION;
    this._waveBannerText = '';
    this._waveBannerTimer = 0;
    this._slalomDir = 1;
    this._slalomX = WORLD_WIDTH * 0.5;

    // Sentinel mini-boss state.
    this._nextSentinelScore = SENTINEL_SCORE_STEP;
    this._sentinel = null;

    this._obstacleTimer = 0.6;
    this._orbTimer = 0.3;
    this._powerupTimer = 10.0;

    this._player = {
      x: WORLD_WIDTH * 0.5,
      y: PLAYER_Y,
      vx: 0,
      tilt: 0,
      hasShield: false,
      invulnTimer: 0,
      magnetTimer: 0,
      overdriveTimer: 0,
      chronoTimer: 0,
      surgeTimer: 0,
      dash: createPhaseDashState(),
      trail: [],
      afterimages: [],
    };

    this._obstacles = [];
    this._orbs = [];
    this._powerups = [];
    this._particles = [];
    this._popups = [];
    this._shakeTimer = 0;
    this._shakeIntensity = 0;
    this._hitStopTimer = 0;

    // Input state.
    this._keys = { left: false, right: false };
    this._cursorTargetX = null;
    this._pointerId = null;
    this._lastPointerX = 0;
    this._pointerDownY = 0;
    this._pointerDownTime = 0;
    this._lastTapTime = 0;
    this._lastTapX = 0;
    this._lastTapY = 0;
    this._swipeDashed = false;

    this._boundLoop = this._loop.bind(this);
    this._boundResize = this.resize.bind(this);
    this._boundKeyDown = this._handleKeyDown.bind(this);
    this._boundKeyUp = this._handleKeyUp.bind(this);
    this._boundPointerDown = this._handlePointerDown.bind(this);
    this._boundPointerMove = this._handlePointerMove.bind(this);
    this._boundPointerUp = this._handlePointerUp.bind(this);

    this._attachListeners();
    this.resize();
  }

  get state() {
    return this._state;
  }

  get modeId() {
    return this._modeId;
  }

  setDifficulty(modeId) {
    if (DIFFICULTY_MODES[modeId]) {
      this._modeId = modeId;
    }
  }

  setDailyDate(utcDate) {
    if (typeof utcDate === 'string' && utcDate) {
      this._dailyDate = utcDate;
    }
  }

  setTheme(themeId) {
    this._themeId = themeId || 'dynamic';
    this._render();
  }

  setSkin(skinId) {
    this._skinId = skinId || 'dart';
    this._render();
  }

  setReducedMotion(enabled) {
    this._reducedMotion = Boolean(enabled);
    if (this._reducedMotion) {
      this._shakeTimer = 0;
      this._hitStopTimer = 0;
    }
  }

  setCursorFollow(enabled) {
    this._cursorFollow = Boolean(enabled);
    if (!this._cursorFollow) {
      this._cursorTargetX = null;
    }
  }

  setTouchSensitivity(level) {
    this._touchSensitivity = level === 'fast' ? 'fast' : 'normal';
  }

  setFirstRunProfile(isFirstRun) {
    this._isFirstRunProfile = Boolean(isFirstRun);
  }

  setBestScores({ modeBest, allTimeBest }) {
    this._modeBestScore = Math.max(0, Math.floor(modeBest || 0));
    this._allTimeBest = Math.max(0, Math.floor(allTimeBest || 0));
    this._emitHud();
  }

  _setModality(nextModality) {
    if (nextModality !== this._inputModality) {
      this._inputModality = nextModality;
      this._onModalityChange(nextModality);
    }
  }

  _rand() {
    return this._runRng();
  }

  _randRange(min, max) {
    return min + this._rand() * (max - min);
  }

  _vibrate(pattern) {
    if (this._reducedMotion) {
      return;
    }
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore vibration errors on unsupported browsers.
    }
  }

  startLoop() {
    if (this._rafId !== null || this._hostPaused) {
      return;
    }
    this._lastTimestamp = 0;
    this._rafId = requestAnimationFrame(this._boundLoop);
  }

  stopLoop() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._lastTimestamp = 0;
  }

  startNewRun() {
    this._audio.unlock();
    this._resetRunState();
    this._setState(GAME_STATES.PLAYING);
    this._audio.setMusicIntensity(1);
    this._audio.startMusic();
    this._emitHud();
    if (!this._hostPaused) {
      this.startLoop();
    }
  }

  pauseByUser() {
    if (this._state !== GAME_STATES.PLAYING && this._state !== GAME_STATES.COUNTDOWN) {
      return;
    }
    this._audio.playUiClick();
    this._audio.setPaused(true);
    this.stopLoop();
    this._setState(GAME_STATES.PAUSED);
    this._render();
  }

  /**
   * Resumes from PAUSED via a crisp 1.5s (3-2-1) Safe Resume countdown so
   * players are never ambushed on frame 1.
   */
  resumeByUser() {
    if (this._state !== GAME_STATES.PAUSED || this._hostPaused) {
      return;
    }
    this._audio.unlock();
    this._audio.setPaused(false);
    this._countdownTimer = RESUME_COUNTDOWN_SECONDS;
    this._lastCountdownNumber = 3;
    this._audio.playCountdownTick(false);
    this._setState(GAME_STATES.COUNTDOWN, { countdownNumber: 3 });
    this._emitHud();
    this.startLoop();
  }

  setHostPaused(paused) {
    const nextPaused = Boolean(paused);
    if (nextPaused === this._hostPaused) {
      return;
    }
    this._hostPaused = nextPaused;

    if (this._hostPaused) {
      this._keys.left = false;
      this._keys.right = false;
      this._pointerId = null;
      this._cursorTargetX = null;
      this._audio.setPaused(true);
      this.stopLoop();
      if (this._state === GAME_STATES.PLAYING || this._state === GAME_STATES.COUNTDOWN) {
        this._setState(GAME_STATES.PAUSED);
      }
      this._render();
      return;
    }

    if (this._state !== GAME_STATES.PAUSED) {
      this._audio.setPaused(false);
      this.startLoop();
    } else {
      this._render();
    }
  }

  triggerDash() {
    if (this._state !== GAME_STATES.PLAYING) {
      return false;
    }
    const perk = getShipPerk(this._skinId);
    const effectiveCooldown = Math.max(1.5, DASH_COOLDOWN + perk.dashCooldownDelta);
    const dir = this._chooseDashDirection();
    if (!tryActivateDash(this._player.dash, dir, effectiveCooldown)) {
      return false;
    }
    this._showFirstRunCue = false;
    this._audio.playDash();
    this._spawnBurst(this._player.x, this._player.y, ENTITY_COLORS.dash, 12);
    this._emitHud();
    return true;
  }

  _chooseDashDirection() {
    if (this._keys.left && !this._keys.right) return -1;
    if (this._keys.right && !this._keys.left) return 1;
    if (Math.abs(this._player.vx) > 35) {
      return this._player.vx < 0 ? -1 : 1;
    }

    let nearest = null;
    let bestDist = Infinity;
    for (const ob of this._obstacles) {
      if (ob.y + ob.h >= this._player.y - 220 && ob.y <= this._player.y + 40) {
        const cx = ob.x + ob.w * 0.5;
        const dist = Math.hypot(cx - this._player.x, ob.y - this._player.y);
        if (dist < bestDist) {
          bestDist = dist;
          nearest = cx;
        }
      }
    }
    if (nearest !== null) {
      return this._player.x >= nearest ? 1 : -1;
    }
    return this._player.x < WORLD_WIDTH * 0.5 ? 1 : -1;
  }

  resize() {
    const prevLandscape = this._viewWidth > this._viewHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const nextLandscape = width > height;

    // Auto-pause active gameplay on sudden orientation/aspect flip.
    if (
      this._hasInitializedViewport &&
      prevLandscape !== nextLandscape &&
      this._state === GAME_STATES.PLAYING
    ) {
      this._keys.left = false;
      this._keys.right = false;
      this._pointerId = null;
      this._audio.setPaused(true);
      this.stopLoop();
      this._setState(GAME_STATES.PAUSED);
    }

    this._hasInitializedViewport = true;
    this._viewWidth = width;
    this._viewHeight = height;
    this._canvas.width = Math.round(width * dpr);
    this._canvas.height = Math.round(height * dpr);
    this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this._scale = Math.min(width / WORLD_WIDTH, height / WORLD_HEIGHT);
    this._corridorX = (width - WORLD_WIDTH * this._scale) * 0.5;
    this._corridorY = (height - WORLD_HEIGHT * this._scale) * 0.5;

    this._render();
  }

  destroy() {
    this.stopLoop();
    this._audio.stopMusic();
    window.removeEventListener('resize', this._boundResize);
    window.removeEventListener('keydown', this._boundKeyDown);
    window.removeEventListener('keyup', this._boundKeyUp);
    this._canvas.removeEventListener('pointerdown', this._boundPointerDown);
    window.removeEventListener('pointermove', this._boundPointerMove);
    window.removeEventListener('pointerup', this._boundPointerUp);
    window.removeEventListener('pointercancel', this._boundPointerUp);
  }

  _attachListeners() {
    window.addEventListener('resize', this._boundResize);
    window.addEventListener('keydown', this._boundKeyDown);
    window.addEventListener('keyup', this._boundKeyUp);
    this._canvas.addEventListener('pointerdown', this._boundPointerDown);
    window.addEventListener('pointermove', this._boundPointerMove);
    window.addEventListener('pointerup', this._boundPointerUp);
    window.addEventListener('pointercancel', this._boundPointerUp);
  }

  _isModalOpen() {
    const hangar = document.getElementById('overlay-hangar');
    const settings = document.getElementById('overlay-settings');
    return Boolean(
      (hangar && !hangar.classList.contains('hidden')) ||
        (settings && !settings.classList.contains('hidden'))
    );
  }

  _handleKeyDown(event) {
    this._audio.unlock();
    this._setModality('desktop');

    if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      this._keys.left = true;
      this._cursorTargetX = null;
      this._showFirstRunCue = false;
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      this._keys.right = true;
      this._cursorTargetX = null;
      this._showFirstRunCue = false;
    } else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      if (this._state === GAME_STATES.PLAYING) {
        this.triggerDash();
      }
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      if (this._isModalOpen()) return;
      if (this._state === GAME_STATES.PLAYING || this._state === GAME_STATES.COUNTDOWN) {
        this.pauseByUser();
      } else if (this._state === GAME_STATES.PAUSED && !this._hostPaused) {
        this.resumeByUser();
      }
    } else if (event.code === 'Space' || event.code === 'Enter') {
      if (this._isModalOpen()) return;
      if (this._state === GAME_STATES.PLAYING && event.code === 'Space') {
        event.preventDefault();
        this.triggerDash();
        return;
      }
      if (this._state === GAME_STATES.MENU || this._state === GAME_STATES.GAMEOVER) {
        event.preventDefault();
        this._audio.playUiClick();
        this.startNewRun();
      } else if (this._state === GAME_STATES.PAUSED && !this._hostPaused) {
        event.preventDefault();
        this.resumeByUser();
      }
    }
  }

  _handleKeyUp(event) {
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      this._keys.left = false;
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      this._keys.right = false;
    }
  }

  _handlePointerDown(event) {
    this._audio.unlock();
    this._setModality(event.pointerType === 'touch' ? 'touch' : 'desktop');

    if (this._state !== GAME_STATES.PLAYING) {
      return;
    }
    const now = performance.now();
    const tapDist = Math.hypot(event.clientX - this._lastTapX, event.clientY - this._lastTapY);
    if (now - this._lastTapTime <= DOUBLE_TAP_WINDOW_MS && tapDist <= DOUBLE_TAP_MAX_DIST_PX) {
      this.triggerDash();
      this._lastTapTime = 0;
    } else {
      this._lastTapTime = now;
      this._lastTapX = event.clientX;
      this._lastTapY = event.clientY;
    }

    this._pointerId = event.pointerId;
    this._lastPointerX = event.clientX;
    this._pointerDownY = event.clientY;
    this._pointerDownTime = now;
    this._swipeDashed = false;
    this._cursorTargetX = null;
  }

  _handlePointerMove(event) {
    if (event.pointerType === 'touch') {
      this._setModality('touch');
    } else if (event.pointerType === 'mouse') {
      this._setModality('desktop');
    }

    if (this._state !== GAME_STATES.PLAYING) {
      return;
    }

    // Desktop cursor-follow steering without click-and-hold.
    if (event.pointerType === 'mouse' && this._pointerId === null && this._cursorFollow) {
      const worldX = (event.clientX - this._corridorX) / Math.max(0.25, this._scale);
      if (worldX >= -40 && worldX <= WORLD_WIDTH + 40) {
        this._cursorTargetX = clamp(worldX, PLAYER_MARGIN_X, WORLD_WIDTH - PLAYER_MARGIN_X);
        this._showFirstRunCue = false;
      }
      return;
    }

    if (this._pointerId === null || event.pointerId !== this._pointerId) {
      return;
    }

    const dxScreen = event.clientX - this._lastPointerX;
    this._lastPointerX = event.clientX;

    if (Math.abs(dxScreen) > 2) {
      this._showFirstRunCue = false;
    }

    if (
      !this._swipeDashed &&
      performance.now() - this._pointerDownTime <= SWIPE_UP_WINDOW_MS &&
      event.clientY - this._pointerDownY <= -SWIPE_UP_THRESHOLD_PX
    ) {
      this._swipeDashed = true;
      this.triggerDash();
    }

    const gain =
      event.pointerType === 'touch'
        ? TOUCH_SENSITIVITY_GAIN[this._touchSensitivity] || 1.0
        : 1.0;
    const dxWorld = (dxScreen * gain) / Math.max(0.25, this._scale);
    const prevX = this._player.x;
    this._player.x = clamp(
      this._player.x + dxWorld,
      PLAYER_MARGIN_X,
      WORLD_WIDTH - PLAYER_MARGIN_X
    );
    this._player.vx = clamp((this._player.x - prevX) * 45, -620, 620);
  }

  _handlePointerUp(event) {
    if (this._pointerId !== null && event.pointerId === this._pointerId) {
      this._pointerId = null;
    }
  }

  _createStars() {
    const stars = [];
    for (let i = 0; i < STAR_COUNT; i += 1) {
      stars.push({
        x: Math.random(),
        y: Math.random(),
        size: 1 + Math.random() * 1.4,
        speed: 0.04 + Math.random() * 0.14,
        alpha: 0.25 + Math.random() * 0.65,
      });
    }
    return stars;
  }

  _createSpeedLines() {
    const lines = [];
    for (let i = 0; i < SPEED_LINE_COUNT; i += 1) {
      const side = i % 2 === 0 ? 0 : 1;
      lines.push({
        x: side === 0 ? 4 + Math.random() * 34 : WORLD_WIDTH - 38 + Math.random() * 34,
        y: Math.random() * WORLD_HEIGHT,
        len: 32 + Math.random() * 44,
        speed: 680 + Math.random() * 470,
      });
    }
    return lines;
  }

  _getModeConfig() {
    return DIFFICULTY_MODES[this._modeId] || DIFFICULTY_MODES.arcade;
  }

  _resetRunState() {
    const mode = this._getModeConfig();
    this._runRng = this._modeId === 'daily' ? createDailyRng(this._dailyDate) : Math.random;

    this._score = 0;
    this._runOrbs = 0;
    this._runNearMisses = 0;
    this._runOverdriveSmashes = 0;
    this._runShieldSaves = 0;
    this._runPowerups = 0;
    this._runSentinelsCleared = 0;
    this._combo = 1;
    this._maxComboThisRun = 1;
    this._comboTimer = 0;
    this._fever = createFeverState();
    this._scrollSpeed = BASE_SCROLL_SPEED * mode.speedMult;
    this._runTime = 0;
    this._ghostBestCrossed = this._modeBestScore <= 0;
    this._showFirstRunCue = this._isFirstRunProfile;
    this._firstRunCueTimer = FIRST_RUN_HINT_DURATION;
    this._cursorTargetX = null;

    this._waveIndex = 0;
    this._waveType = HAZARD_WAVES[0];
    this._waveTimer = HAZARD_WAVE_DURATION;
    this._showWaveBanner(this._waveType);
    this._slalomDir = this._rand() < 0.5 ? -1 : 1;
    this._slalomX = WORLD_WIDTH * 0.5;

    this._nextSentinelScore = SENTINEL_SCORE_STEP;
    this._sentinel = null;

    this._obstacleTimer = 0.72 * mode.spawnIntervalMult;
    this._orbTimer = 0.35;
    this._powerupTimer = this._randRange(POWERUP_INTERVAL_MIN, POWERUP_INTERVAL_MAX);

    this._player.x = WORLD_WIDTH * 0.5;
    this._player.y = PLAYER_Y;
    this._player.vx = 0;
    this._player.tilt = 0;
    this._player.hasShield = false;
    this._player.invulnTimer = 0;
    this._player.magnetTimer = 0;
    this._player.overdriveTimer = 0;
    this._player.chronoTimer = 0;
    this._player.surgeTimer = 0;
    this._player.dash = createPhaseDashState();
    this._player.trail = [];
    this._player.afterimages = [];

    this._obstacles = [];
    this._orbs = [];
    this._powerups = [];
    this._particles = [];
    this._popups = [];
    this._shakeTimer = 0;
    this._shakeIntensity = 0;
    this._hitStopTimer = 0;
  }

  _showWaveBanner(waveType) {
    this._waveBannerText = this._getWaveLabel(waveType);
    this._waveBannerTimer = WAVE_BANNER_DURATION;
  }

  _showBannerText(text) {
    this._waveBannerText = text;
    this._waveBannerTimer = WAVE_BANNER_DURATION;
  }

  _advanceWave() {
    if (this._waveType !== 'frenzy') {
      this._waveType = 'frenzy';
      this._waveTimer = FRENZY_WAVE_DURATION;
      this._orbTimer = 0.1;
      this._showWaveBanner('frenzy');
      return;
    }

    this._waveIndex += 1;
    this._waveType = HAZARD_WAVES[this._waveIndex % HAZARD_WAVES.length];
    this._waveTimer = HAZARD_WAVE_DURATION;
    this._obstacleTimer = 0.45;
    this._showWaveBanner(this._waveType);
  }

  _setState(nextState, summary) {
    this._state = nextState;
    this._onStateChange(nextState, summary);
  }

  _emitHud() {
    const flooredScore = Math.floor(this._score);
    const liveModeBest = Math.max(this._modeBestScore, flooredScore);
    const liveAllTimeBest = Math.max(this._allTimeBest, liveModeBest);
    const dashDenom = this._player.dash.maxCooldown > 0 ? this._player.dash.maxCooldown : DASH_COOLDOWN;

    this._onHudUpdate({
      score: flooredScore,
      modeBest: liveModeBest,
      allTimeBest: liveAllTimeBest,
      combo: this._combo,
      comboRatio: this._combo > 1 ? clamp(this._comboTimer / COMBO_DURATION, 0, 1) : 0,
      feverActive: this._fever.active,
      waveType: this._sentinel ? 'sentinel' : this._waveType,
      hasShield: this._player.hasShield,
      magnetTime: this._player.magnetTimer,
      overdriveTime: this._player.overdriveTimer,
      chronoTime: this._player.chronoTimer,
      surgeTime: this._player.surgeTimer,
      dashCooldownRatio: clamp(this._player.dash.cooldownTimer / dashDenom, 0, 1),
      dashReady: this._player.dash.cooldownTimer <= 0,
      countdownNumber: this._state === GAME_STATES.COUNTDOWN ? this._lastCountdownNumber : 0,
    });
  }

  _loop(timestamp) {
    if (this._hostPaused || this._state === GAME_STATES.PAUSED) {
      this._rafId = null;
      return;
    }

    if (this._lastTimestamp === 0) {
      this._lastTimestamp = timestamp;
    }
    const rawDt = (timestamp - this._lastTimestamp) / 1000;
    this._lastTimestamp = timestamp;
    const dt = clamp(rawDt, 0, MAX_DT_SECONDS);

    this._update(dt);
    this._render();

    if (!this._firstFrameNotified) {
      this._firstFrameNotified = true;
      this._onFirstFrame();
    }

    this._rafId = requestAnimationFrame(this._boundLoop);
  }

  _update(dt) {
    // Safe Resume 3-2-1 countdown freezes gameplay physics until finished.
    if (this._state === GAME_STATES.COUNTDOWN) {
      const step = stepResumeCountdown(this._countdownTimer, dt);
      this._countdownTimer = step.nextTimer;
      if (step.finished) {
        this._lastCountdownNumber = 0;
        this._audio.playCountdownTick(true);
        this._setState(GAME_STATES.PLAYING);
        this._emitHud();
      } else if (step.displayNumber !== this._lastCountdownNumber) {
        this._lastCountdownNumber = step.displayNumber;
        this._audio.playCountdownTick(false);
        this._setState(GAME_STATES.COUNTDOWN, { countdownNumber: step.displayNumber });
        this._emitHud();
      }
      return;
    }

    if (this._hitStopTimer > 0) {
      this._hitStopTimer = Math.max(0, this._hitStopTimer - dt);
      return;
    }

    this._elapsed += dt;

    const chronoScale = this._player.chronoTimer > 0 ? CHRONO_SPEED_SCALE : 1;
    const worldDt = dt * chronoScale;

    const ambientSpeed =
      this._state === GAME_STATES.PLAYING
        ? this._scrollSpeed * chronoScale
        : BASE_SCROLL_SPEED * 0.55;
    this._gridOffset = (this._gridOffset + ambientSpeed * dt) % 48;

    for (const star of this._stars) {
      star.y += star.speed * dt * (ambientSpeed / BASE_SCROLL_SPEED);
      if (star.y > 1) {
        star.y -= 1;
        star.x = Math.random();
      }
    }

    if (!this._reducedMotion && this._state === GAME_STATES.PLAYING && this._combo >= 4) {
      for (const line of this._speedLines) {
        line.y += line.speed * dt;
        if (line.y - line.len > WORLD_HEIGHT) {
          line.y = -line.len;
        }
      }
    }

    this._updateParticles(dt);
    this._updatePopups(dt);
    this._updateAfterimages(dt);

    if (this._fever.shockwaveAlpha > 0) {
      this._fever.shockwaveRadius += 580 * dt;
      this._fever.shockwaveAlpha = Math.max(0, this._fever.shockwaveAlpha - dt * 2.1);
    }

    if (this._shakeTimer > 0) {
      this._shakeTimer = Math.max(0, this._shakeTimer - dt);
    }
    if (this._waveBannerTimer > 0) {
      this._waveBannerTimer = Math.max(0, this._waveBannerTimer - dt);
    }

    if (this._state === GAME_STATES.MENU) {
      const targetX = WORLD_WIDTH * 0.5 + Math.sin(this._elapsed * 1.4) * 95;
      this._player.vx = (targetX - this._player.x) * 4;
      this._player.x += this._player.vx * dt;
      this._player.tilt = clamp(this._player.vx / 450, -PLAYER_TILT_MAX, PLAYER_TILT_MAX);
      this._recordTrail();
      return;
    }

    if (this._state !== GAME_STATES.PLAYING) {
      return;
    }

    const mode = this._getModeConfig();
    const perk = getShipPerk(this._skinId);
    this._runTime += dt;
    this._scrollSpeed = Math.min(
      MAX_SCROLL_SPEED * mode.speedMult,
      (BASE_SCROLL_SPEED + this._runTime * SPEED_RAMP_RATE * mode.rampMult) * mode.speedMult
    );

    if (this._showFirstRunCue) {
      this._firstRunCueTimer -= dt;
      if (this._firstRunCueTimer <= 0) {
        this._showFirstRunCue = false;
      }
    }

    const surgeMult = this._player.surgeTimer > 0 ? 2 : 1;
    const feverMult = this._fever.active ? FEVER_SCORE_MULT : 1;
    const speedFactor = this._scrollSpeed / BASE_SCROLL_SPEED;
    this._score += DISTANCE_SCORE_RATE * speedFactor * mode.scoreMult * surgeMult * feverMult * dt;

    if (!this._ghostBestCrossed && this._score >= this._modeBestScore) {
      this._ghostBestCrossed = true;
      this._spawnPopup(
        WORLD_WIDTH * 0.5,
        this._player.y - 42,
        this._getUiLabel('newBestCallout'),
        ENTITY_COLORS.surge
      );
      this._vibrate([18, 24, 28]);
    }

    // Phase Dash burst or steering movement.
    const dashStep = stepPhaseDash(this._player.dash, dt);
    if (dashStep.isDashing) {
      const prevX = this._player.x;
      this._player.x = clamp(
        this._player.x + this._player.dash.direction * DASH_SPEED * dt,
        PLAYER_MARGIN_X,
        WORLD_WIDTH - PLAYER_MARGIN_X
      );
      this._player.vx = (this._player.x - prevX) / Math.max(0.001, dt);
      this._player.afterimages.push({
        x: this._player.x,
        y: this._player.y,
        tilt: this._player.tilt,
        life: 0.22,
        maxLife: 0.22,
      });
    } else {
      let keyDir = 0;
      if (this._keys.left) keyDir -= 1;
      if (this._keys.right) keyDir += 1;

      if (keyDir !== 0) {
        this._player.vx = keyDir * PLAYER_KEY_SPEED;
        this._player.x = clamp(
          this._player.x + this._player.vx * dt,
          PLAYER_MARGIN_X,
          WORLD_WIDTH - PLAYER_MARGIN_X
        );
      } else if (this._cursorFollow && this._cursorTargetX !== null && this._pointerId === null) {
        const diff = this._cursorTargetX - this._player.x;
        const stepX = diff * Math.min(1, dt * CURSOR_FOLLOW_RATE);
        this._player.x = clamp(
          this._player.x + stepX,
          PLAYER_MARGIN_X,
          WORLD_WIDTH - PLAYER_MARGIN_X
        );
        this._player.vx = clamp(stepX / Math.max(0.001, dt), -620, 620);
      } else if (this._pointerId === null) {
        this._player.vx *= Math.pow(0.001, dt);
      }
    }

    const desiredTilt = clamp(this._player.vx / 460, -PLAYER_TILT_MAX, PLAYER_TILT_MAX);
    this._player.tilt += (desiredTilt - this._player.tilt) * Math.min(1, dt * 15);
    this._recordTrail();

    // Power-up and combo timers.
    if (this._player.invulnTimer > 0) {
      this._player.invulnTimer = Math.max(0, this._player.invulnTimer - dt);
    }
    if (this._player.magnetTimer > 0) {
      this._player.magnetTimer = Math.max(0, this._player.magnetTimer - dt);
    }
    if (this._player.overdriveTimer > 0) {
      this._player.overdriveTimer = Math.max(0, this._player.overdriveTimer - dt);
    }
    if (this._player.chronoTimer > 0) {
      this._player.chronoTimer = Math.max(0, this._player.chronoTimer - dt);
    }
    if (this._player.surgeTimer > 0) {
      this._player.surgeTimer = Math.max(0, this._player.surgeTimer - dt);
    }

    if (this._combo > 1) {
      this._comboTimer -= dt;
      if (this._comboTimer <= 0) {
        this._combo = 1;
        this._comboTimer = 0;
        updateFeverOnCombo(this._fever, 1, MAX_COMBO);
        this._audio.setMusicIntensity(1);
      }
    }

    // Trigger Sentinel Drone mini-boss every 3,000 points.
    if (shouldTriggerSentinel(this._score, this._nextSentinelScore, this._sentinel)) {
      this._nextSentinelScore += SENTINEL_SCORE_STEP;
      this._sentinel = createSentinelState(this._player.x);
      this._showBannerText(this._getUiLabel('sentinelIncoming'));
    }

    if (this._sentinel) {
      this._updateSentinel(dt);
      if (this._state !== GAME_STATES.PLAYING) {
        return;
      }
    } else {
      this._waveTimer -= dt;
      if (this._waveTimer <= 0) {
        this._advanceWave();
      }

      if (this._waveType !== 'frenzy') {
        this._obstacleTimer -= worldDt;
        if (this._obstacleTimer <= 0) {
          this._spawnObstacleForWave(mode);
          const difficultyT = clamp(this._runTime / 75, 0, 1);
          const baseInterval =
            BASE_OBSTACLE_INTERVAL - (BASE_OBSTACLE_INTERVAL - MIN_OBSTACLE_INTERVAL) * difficultyT;
          const waveMult = this._waveType === 'gauntlet' ? 1.06 : 1.0;
          this._obstacleTimer =
            baseInterval * mode.spawnIntervalMult * waveMult * this._randRange(0.88, 1.12);
        }
      }
    }

    this._orbTimer -= worldDt;
    if (this._orbTimer <= 0) {
      if (this._waveType === 'frenzy' && !this._sentinel) {
        this._spawnFrenzyOrbArc();
        this._orbTimer = FRENZY_ORB_INTERVAL;
      } else {
        this._spawnOrbLine();
        this._orbTimer = ORB_BASE_INTERVAL * this._randRange(0.85, 1.25);
      }
    }

    this._powerupTimer -= dt;
    if (this._powerupTimer <= 0) {
      this._spawnPowerup();
      this._powerupTimer = this._randRange(POWERUP_INTERVAL_MIN, POWERUP_INTERVAL_MAX);
    }

    this._updateObstacles(worldDt, mode, surgeMult, perk);
    this._updateOrbs(worldDt, mode, surgeMult, perk);
    this._updatePowerups(worldDt);

    if (this._state === GAME_STATES.PLAYING) {
      this._emitHud();
    }
  }

  _activateFeverShockwave(mode, surgeMult) {
    const px = this._player.x;
    const py = this._player.y;
    let clearedCount = 0;

    for (let i = this._obstacles.length - 1; i >= 0; i -= 1) {
      const ob = this._obstacles[i];
      const cx = ob.x + ob.w * 0.5;
      const cy = ob.y + ob.h * 0.5;
      if (Math.hypot(cx - px, cy - py) <= FEVER_SHOCKWAVE_RADIUS) {
        clearedCount += 1;
        this._spawnBurst(cx, cy, ENTITY_COLORS.fever, 14);
        this._obstacles.splice(i, 1);
      }
    }

    if (clearedCount > 0) {
      this._score += Math.round(clearedCount * FEVER_CLEAR_BONUS * mode.scoreMult * surgeMult);
    }

    this._audio.playFeverStart();
    this._triggerShake(0.24, 7);
    this._vibrate([20, 20, 35]);
    this._showBannerText(this._getUiLabel('neonFever'));
    this._spawnBurst(px, py, ENTITY_COLORS.fever, 26);
  }

  _updateSentinel(dt) {
    const sentinel = this._sentinel;
    const nextTargetX =
      this._modeId === 'daily'
        ? this._randRange(54, WORLD_WIDTH - 54)
        : clamp(this._player.x + this._randRange(-32, 32), 54, WORLD_WIDTH - 54);
    const event = stepSentinelState(sentinel, dt, nextTargetX);

    if (event === 'telegraph') {
      this._audio.playSentinelWarning();
    } else if (event === 'fire') {
      this._audio.playSentinelLaser();
      this._triggerShake(0.18, 5);
    } else if (event === 'cleared') {
      this._runSentinelsCleared += 1;
      this._score += SENTINEL_CLEAR_BONUS;
      this._audio.playSentinelClear();
      this._triggerShake(0.32, 10);
      this._vibrate([25, 30, 45]);
      this._spawnBurst(sentinel.x, sentinel.y, ENTITY_COLORS.sentinel, 34);
      this._spawnBurst(sentinel.x, sentinel.y, ENTITY_COLORS.orb, 22);
      this._spawnPopup(
        WORLD_WIDTH * 0.5,
        sentinel.y + 44,
        this._getUiLabel('sentinelCleared'),
        ENTITY_COLORS.surge
      );

      for (let i = 0; i < 8; i += 1) {
        const spreadX = 48 + ((WORLD_WIDTH - 96) * i) / 7;
        this._orbs.push({
          x: spreadX,
          y: sentinel.y + 18 + (i % 2) * 28,
          r: 10,
          phase: i * 0.5,
        });
      }
      this._sentinel = null;
      return;
    }

    if (sentinel.phase === 'firing') {
      const hitBeam =
        Math.abs(this._player.x - sentinel.beamX) <= SENTINEL_BEAM_HALF_WIDTH + PLAYER_RADIUS * 0.65;
      if (hitBeam) {
        if (this._player.dash.activeTimer > 0 || this._player.overdriveTimer > 0 || this._player.invulnTimer > 0) {
          return;
        }
        if (this._player.hasShield) {
          this._player.hasShield = false;
          this._player.invulnTimer = SHIELD_INVULN_DURATION;
          this._runShieldSaves += 1;
          this._triggerHitStop();
          this._triggerShake(0.28, 9);
          this._vibrate([30, 20, 30]);
          this._spawnBurst(this._player.x, this._player.y, ENTITY_COLORS.shield, 24);
          this._spawnPopup(this._player.x, this._player.y - 24, 'SHIELD SAVED!', ENTITY_COLORS.shield);
          this._audio.playShieldBreak();
          return;
        }
        this._triggerGameOver();
      }
    }
  }

  _recordTrail() {
    this._player.trail.push({ x: this._player.x, y: this._player.y + 12 });
    if (this._player.trail.length > TRAIL_MAX_POINTS) {
      this._player.trail.shift();
    }
    for (let i = 0; i < this._player.trail.length; i += 1) {
      this._player.trail[i].y += 5.2;
    }
  }

  _updateAfterimages(dt) {
    for (let i = this._player.afterimages.length - 1; i >= 0; i -= 1) {
      const ghost = this._player.afterimages[i];
      ghost.life -= dt;
      if (ghost.life <= 0) {
        this._player.afterimages.splice(i, 1);
      }
    }
  }

  _spawnObstacleForWave(mode) {
    const difficultyT = clamp(this._runTime / 80, 0, 1);
    if (this._waveType === 'gauntlet') {
      this._spawnGate(difficultyT, mode);
      return;
    }
    if (this._waveType === 'slalom') {
      this._spawnSlalomStep(difficultyT, mode);
      return;
    }

    const roll = this._rand();
    if (roll < 0.34) {
      this._spawnGate(difficultyT, mode);
    } else if (roll < 0.66) {
      this._spawnSweeper(difficultyT);
    } else {
      this._spawnBlocks(difficultyT);
    }
  }

  _spawnGate(difficultyT, mode) {
    const gapWidth = clamp(
      GATE_GAP_INITIAL - (GATE_GAP_INITIAL - GATE_GAP_MIN) * difficultyT + mode.gapBonus,
      98,
      195
    );
    const gapX = this._randRange(28, WORLD_WIDTH - 28 - gapWidth);
    const y = -OBSTACLE_HEIGHT - 12;

    if (gapX > 16) {
      this._obstacles.push({
        kind: 'gate',
        x: 0,
        y,
        w: gapX,
        h: OBSTACLE_HEIGHT,
        vx: 0,
        nearMissAwarded: false,
      });
    }
    const rightX = gapX + gapWidth;
    if (WORLD_WIDTH - rightX > 16) {
      this._obstacles.push({
        kind: 'gate',
        x: rightX,
        y,
        w: WORLD_WIDTH - rightX,
        h: OBSTACLE_HEIGHT,
        vx: 0,
        nearMissAwarded: false,
      });
    }

    this._orbs.push({
      x: gapX + gapWidth * 0.5,
      y: y + OBSTACLE_HEIGHT * 0.5,
      r: 10,
      phase: this._rand() * Math.PI * 2,
    });
  }

  _spawnSlalomStep(difficultyT, mode) {
    const gapWidth = clamp(150 - difficultyT * 24 + mode.gapBonus, 108, 195);
    this._slalomX += this._slalomDir * this._randRange(56, 86);
    if (this._slalomX < 72) {
      this._slalomX = 72;
      this._slalomDir = 1;
    } else if (this._slalomX > WORLD_WIDTH - 72) {
      this._slalomX = WORLD_WIDTH - 72;
      this._slalomDir = -1;
    }

    const y = -OBSTACLE_HEIGHT - 12;
    const leftEdge = Math.max(0, this._slalomX - gapWidth * 0.5);
    const rightEdge = Math.min(WORLD_WIDTH, this._slalomX + gapWidth * 0.5);

    if (leftEdge > 20) {
      this._obstacles.push({
        kind: 'block',
        x: 0,
        y,
        w: leftEdge,
        h: OBSTACLE_HEIGHT,
        vx: 0,
        nearMissAwarded: false,
      });
    }
    if (WORLD_WIDTH - rightEdge > 20) {
      this._obstacles.push({
        kind: 'block',
        x: rightEdge,
        y,
        w: WORLD_WIDTH - rightEdge,
        h: OBSTACLE_HEIGHT,
        vx: 0,
        nearMissAwarded: false,
      });
    }

    this._orbs.push({
      x: this._slalomX,
      y: y + OBSTACLE_HEIGHT * 0.5,
      r: 10,
      phase: 0,
    });
  }

  _spawnSweeper(difficultyT) {
    const w = this._randRange(82, 118);
    const x = this._randRange(16, WORLD_WIDTH - w - 16);
    const dir = this._rand() < 0.5 ? -1 : 1;
    const vx = dir * this._randRange(95, 165 + difficultyT * 75);
    this._obstacles.push({
      kind: 'sweeper',
      x,
      y: -OBSTACLE_HEIGHT - 12,
      w,
      h: OBSTACLE_HEIGHT,
      vx,
      nearMissAwarded: false,
    });
  }

  _spawnBlocks(difficultyT) {
    const count = difficultyT > 0.35 && this._rand() < 0.45 ? 2 : 1;
    const w = count === 2 ? this._randRange(74, 96) : this._randRange(96, 148);
    if (count === 1) {
      this._obstacles.push({
        kind: 'block',
        x: this._randRange(16, WORLD_WIDTH - w - 16),
        y: -OBSTACLE_HEIGHT - 12,
        w,
        h: OBSTACLE_HEIGHT,
        vx: 0,
        nearMissAwarded: false,
      });
      return;
    }

    const leftX = this._randRange(16, WORLD_WIDTH * 0.5 - w - 26);
    const rightX = this._randRange(WORLD_WIDTH * 0.5 + 26, WORLD_WIDTH - w - 16);
    this._obstacles.push(
      {
        kind: 'block',
        x: leftX,
        y: -OBSTACLE_HEIGHT - 12,
        w,
        h: OBSTACLE_HEIGHT,
        vx: 0,
        nearMissAwarded: false,
      },
      {
        kind: 'block',
        x: rightX,
        y: -OBSTACLE_HEIGHT - 12,
        w,
        h: OBSTACLE_HEIGHT,
        vx: 0,
        nearMissAwarded: false,
      }
    );
  }

  _spawnOrbLine() {
    const count = this._rand() < 0.45 ? 3 : 2;
    const startX = this._randRange(52, WORLD_WIDTH - 52);
    const drift = this._randRange(-28, 28);
    for (let i = 0; i < count; i += 1) {
      this._orbs.push({
        x: clamp(startX + drift * i, 36, WORLD_WIDTH - 36),
        y: -26 - i * 38,
        r: 10,
        phase: i * 0.7,
      });
    }
  }

  _spawnFrenzyOrbArc() {
    const x = WORLD_WIDTH * 0.5 + Math.sin(this._elapsed * 3.4) * (WORLD_WIDTH * 0.34);
    this._orbs.push({
      x: clamp(x, 42, WORLD_WIDTH - 42),
      y: -20,
      r: 10,
      phase: this._elapsed * 4,
    });
  }

  _spawnPowerup() {
    const candidates = ['magnet', 'overdrive', 'chrono', 'surge'];
    if (!this._player.hasShield) {
      candidates.push('shield', 'shield');
    }
    const type = candidates[Math.floor(this._rand() * candidates.length)];
    this._powerups.push({
      type,
      x: this._randRange(56, WORLD_WIDTH - 56),
      y: -28,
      r: 16,
      phase: 0,
    });
  }

  _triggerHitStop() {
    if (!this._reducedMotion) {
      this._hitStopTimer = HIT_STOP_SECONDS;
    }
  }

  _updateObstacles(dt, mode, surgeMult, perk) {
    const px = this._player.x;
    const py = this._player.y;
    const hitRadius = PLAYER_RADIUS * 0.84;
    const nearMissMargin = NEAR_MISS_MARGIN * perk.nearMissMult;

    for (let i = this._obstacles.length - 1; i >= 0; i -= 1) {
      const ob = this._obstacles[i];
      ob.y += this._scrollSpeed * dt;

      if (ob.vx !== 0) {
        ob.x += ob.vx * dt;
        if (ob.x <= 8) {
          ob.x = 8;
          ob.vx = Math.abs(ob.vx);
        } else if (ob.x + ob.w >= WORLD_WIDTH - 8) {
          ob.x = WORLD_WIDTH - 8 - ob.w;
          ob.vx = -Math.abs(ob.vx);
        }
      }

      if (ob.y > WORLD_HEIGHT + 50) {
        this._obstacles.splice(i, 1);
        continue;
      }

      const collided = circleIntersectsRect(px, py, hitRadius, ob.x, ob.y, ob.w, ob.h);
      if (collided) {
        if (this._player.dash.activeTimer > 0) {
          continue;
        }

        if (this._player.overdriveTimer > 0) {
          const smashBonus = Math.round(
            OVERDRIVE_SMASH_POINTS * this._combo * mode.scoreMult * surgeMult
          );
          this._score += smashBonus;
          this._runOverdriveSmashes += 1;
          this._triggerHitStop();
          this._triggerShake(0.22, 8);
          this._vibrate(24);
          this._spawnBurst(ob.x + ob.w * 0.5, ob.y + ob.h * 0.5, ENTITY_COLORS.overdrive, 22);
          this._spawnPopup(px, py - 24, `SMASH +${smashBonus}`, ENTITY_COLORS.overdrive);
          this._audio.playOverdriveSmash();
          this._obstacles.splice(i, 1);
          continue;
        }

        if (this._player.invulnTimer > 0) {
          continue;
        }

        if (this._player.hasShield) {
          this._player.hasShield = false;
          this._player.invulnTimer = SHIELD_INVULN_DURATION;
          this._runShieldSaves += 1;
          this._triggerHitStop();
          this._triggerShake(0.28, 9);
          this._vibrate([30, 20, 30]);
          this._spawnBurst(px, py, ENTITY_COLORS.shield, 24);
          this._spawnPopup(px, py - 24, 'SHIELD SAVED!', ENTITY_COLORS.shield);
          this._audio.playShieldBreak();
          this._obstacles.splice(i, 1);
          continue;
        }

        this._triggerGameOver();
        return;
      }

      if (!ob.nearMissAwarded && ob.y > py + PLAYER_RADIUS * 0.6) {
        const nearestX = clamp(px, ob.x, ob.x + ob.w);
        const horizontalGap = Math.abs(px - nearestX) - hitRadius;
        if (horizontalGap > 0 && horizontalGap <= nearMissMargin) {
          ob.nearMissAwarded = true;
          this._runNearMisses += 1;
          const bonus = Math.round(NEAR_MISS_POINTS * this._combo * mode.scoreMult * surgeMult);
          this._score += bonus;
          this._spawnBurst(px, py - 8, ENTITY_COLORS.nearMiss, 8);
          this._spawnPopup(px, py - 26, `CLOSE +${bonus}`, ENTITY_COLORS.nearMiss);
          this._audio.playNearMiss();
        }
      }
    }
  }

  _updateOrbs(dt, mode, surgeMult, perk) {
    const px = this._player.x;
    const py = this._player.y;
    const magnetOn = this._player.magnetTimer > 0;
    const pullRadius = magnetOn ? MAGNET_RADIUS : perk.passiveMagnetRadius;
    const maxPullSpeed = magnetOn ? MAGNET_PULL_SPEED : PASSIVE_MAGNET_PULL_SPEED;

    for (let i = this._orbs.length - 1; i >= 0; i -= 1) {
      const orb = this._orbs[i];
      orb.phase += dt * 6;
      orb.y += this._scrollSpeed * dt;

      if (pullRadius > 0) {
        const dx = px - orb.x;
        const dy = py - orb.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1 && dist < pullRadius) {
          const pull = (1 - dist / pullRadius) * maxPullSpeed + (magnetOn ? 190 : 75);
          orb.x += (dx / dist) * pull * dt;
          orb.y += (dy / dist) * pull * dt;
        }
      }

      if (orb.y > WORLD_HEIGHT + 30) {
        this._orbs.splice(i, 1);
        continue;
      }

      const dist = Math.hypot(px - orb.x, py - orb.y);
      if (dist <= PLAYER_RADIUS + orb.r + 4) {
        this._runOrbs += 1;
        this._combo = Math.min(MAX_COMBO, this._combo + 1);
        this._maxComboThisRun = Math.max(this._maxComboThisRun, this._combo);
        this._comboTimer = COMBO_DURATION;
        this._audio.setMusicIntensity(this._combo);

        const feverUpdate = updateFeverOnCombo(this._fever, this._combo, MAX_COMBO);
        if (feverUpdate.triggered) {
          this._activateFeverShockwave(mode, surgeMult);
        }

        const gained = Math.round(ORB_BASE_POINTS * this._combo * mode.scoreMult * surgeMult);
        this._score += gained;
        this._spawnBurst(orb.x, orb.y, this._fever.active ? ENTITY_COLORS.fever : ENTITY_COLORS.orb, 10);
        this._spawnPopup(orb.x, orb.y - 12, `+${gained}`, ENTITY_COLORS.orb);
        this._audio.playOrb(this._combo);
        this._orbs.splice(i, 1);
      }
    }
  }

  _updatePowerups(dt) {
    const px = this._player.x;
    const py = this._player.y;

    for (let i = this._powerups.length - 1; i >= 0; i -= 1) {
      const p = this._powerups[i];
      p.phase += dt * 4.5;
      p.y += this._scrollSpeed * 0.85 * dt;

      if (p.y > WORLD_HEIGHT + 40) {
        this._powerups.splice(i, 1);
        continue;
      }

      if (Math.hypot(px - p.x, py - p.y) <= PLAYER_RADIUS + p.r + 5) {
        this._runPowerups += 1;
        const color = ENTITY_COLORS[p.type] || ENTITY_COLORS.shield;
        if (p.type === 'shield') {
          this._player.hasShield = true;
          this._spawnPopup(p.x, p.y - 16, 'SHIELD READY', color);
        } else if (p.type === 'magnet') {
          this._player.magnetTimer = MAGNET_DURATION;
          this._spawnPopup(p.x, p.y - 16, 'ORB MAGNET!', color);
        } else if (p.type === 'overdrive') {
          this._player.overdriveTimer = OVERDRIVE_DURATION;
          this._spawnPopup(p.x, p.y - 16, 'OVERDRIVE!', color);
        } else if (p.type === 'chrono') {
          this._player.chronoTimer = CHRONO_DURATION;
          this._spawnPopup(p.x, p.y - 16, 'CHRONO SLOW!', color);
        } else if (p.type === 'surge') {
          this._player.surgeTimer = SURGE_DURATION;
          this._spawnPopup(p.x, p.y - 16, '2X SURGE!', color);
        }

        this._spawnBurst(p.x, p.y, color, 18);
        this._audio.playPowerup(p.type);
        this._powerups.splice(i, 1);
      }
    }
  }

  _triggerGameOver() {
    const finalScore = Math.floor(this._score);
    const prevModeBest = this._modeBestScore;
    const isNewModeBest = finalScore > this._modeBestScore;
    if (isNewModeBest) {
      this._modeBestScore = finalScore;
    }
    const isNewAllTimeBest = finalScore > this._allTimeBest;
    if (isNewAllTimeBest) {
      this._allTimeBest = finalScore;
    }

    this._audio.stopMusic();
    this._triggerShake(0.38, 13);
    this._spawnBurst(this._player.x, this._player.y, ENTITY_COLORS.block, 30);
    this._spawnBurst(this._player.x, this._player.y, ENTITY_COLORS.orb, 22);
    this._audio.playGameOver();

    this._pointerId = null;
    this._cursorTargetX = null;
    this._emitHud();
    this._setState(GAME_STATES.GAMEOVER, {
      score: finalScore,
      mode: this._modeId,
      prevModeBest,
      modeBest: this._modeBestScore,
      allTimeBest: this._allTimeBest,
      isNewBest: isNewModeBest || isNewAllTimeBest,
      orbs: this._runOrbs,
      maxCombo: this._maxComboThisRun,
      nearMisses: this._runNearMisses,
      overdriveSmashes: this._runOverdriveSmashes,
      shieldSaves: this._runShieldSaves,
      powerupsCollected: this._runPowerups,
      sentinelsCleared: this._runSentinelsCleared,
    });
  }

  _triggerShake(duration, intensity) {
    if (this._reducedMotion) {
      return;
    }
    this._shakeTimer = Math.max(this._shakeTimer, duration);
    this._shakeIntensity = Math.max(this._shakeIntensity, intensity);
  }

  _spawnBurst(x, y, color, count) {
    for (let i = 0; i < count; i += 1) {
      if (this._particles.length >= PARTICLE_CAP) {
        this._particles.shift();
      }
      const angle = Math.random() * Math.PI * 2;
      const speed = 65 + Math.random() * 225;
      this._particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.28 + Math.random() * 0.3,
        maxLife: 0.58,
        size: 2 + Math.random() * 2.5,
        color,
      });
    }
  }

  _spawnPopup(x, y, text, color) {
    this._popups.push({
      x: clamp(x, 60, WORLD_WIDTH - 60),
      y,
      text,
      color,
      life: 0.78,
      maxLife: 0.78,
    });
  }

  _updateParticles(dt) {
    for (let i = this._particles.length - 1; i >= 0; i -= 1) {
      const p = this._particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this._particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.18, dt);
      p.vy *= Math.pow(0.18, dt);
    }
  }

  _updatePopups(dt) {
    for (let i = this._popups.length - 1; i >= 0; i -= 1) {
      const pop = this._popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this._popups.splice(i, 1);
        continue;
      }
      pop.y -= 48 * dt;
    }
  }

  _render() {
    const ctx = this._ctx;
    const w = this._viewWidth;
    const h = this._viewHeight;
    const palette = resolveActivePalette(this._themeId, this._score);

    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(0.55, palette.bgHorizon);
    bgGrad.addColorStop(1, palette.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    for (const star of this._stars) {
      ctx.fillStyle = `rgba(220, 240, 255, ${star.alpha})`;
      ctx.fillRect(star.x * w, star.y * h, star.size, star.size);
    }

    this._renderGrid(ctx, w, h, palette);

    if (this._player.chronoTimer > 0 && this._state === GAME_STATES.PLAYING) {
      ctx.fillStyle = 'rgba(92, 225, 230, 0.08)';
      ctx.fillRect(0, 0, w, h);
    }

    if (this._fever.active && this._state === GAME_STATES.PLAYING) {
      const pulse = this._reducedMotion ? 0.08 : 0.06 + Math.sin(this._elapsed * 10) * 0.04;
      ctx.fillStyle = `rgba(255, 209, 102, ${pulse})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.save();
    let shakeX = 0;
    let shakeY = 0;
    if (!this._reducedMotion && this._shakeTimer > 0) {
      const mag = this._shakeIntensity * (this._shakeTimer / 0.35);
      shakeX = (Math.random() * 2 - 1) * mag;
      shakeY = (Math.random() * 2 - 1) * mag;
    }
    ctx.translate(this._corridorX + shakeX, this._corridorY + shakeY);
    ctx.scale(this._scale, this._scale);

    this._renderCorridorRails(ctx, palette);
    if (!this._reducedMotion && this._state === GAME_STATES.PLAYING && this._combo >= 4) {
      this._renderSpeedLines(ctx, palette);
    }
    if (this._state === GAME_STATES.PLAYING || this._state === GAME_STATES.COUNTDOWN) {
      this._renderGhostBestLine(ctx);
    }
    this._renderOrbs(ctx);
    this._renderPowerups(ctx);
    this._renderObstacles(ctx);

    if (this._sentinel) {
      this._renderSentinel(ctx);
    }

    if (this._fever.shockwaveAlpha > 0) {
      ctx.save();
      ctx.strokeStyle = ENTITY_COLORS.fever;
      ctx.globalAlpha = this._fever.shockwaveAlpha;
      ctx.lineWidth = 4;
      ctx.shadowColor = ENTITY_COLORS.fever;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(this._player.x, this._player.y, this._fever.shockwaveRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (this._state !== GAME_STATES.GAMEOVER) {
      this._renderPlayer(ctx, palette);
    }

    this._renderParticles(ctx);
    this._renderPopups(ctx);

    if (this._showFirstRunCue && this._state === GAME_STATES.PLAYING) {
      this._renderFirstRunCue(ctx);
    }
    if (this._waveBannerTimer > 0 && this._state === GAME_STATES.PLAYING) {
      this._renderWaveBanner(ctx);
    }
    ctx.restore();
  }

  _renderGhostBestLine(ctx) {
    if (this._modeBestScore <= 0) {
      return;
    }
    const delta = this._modeBestScore - this._score;
    if (delta > GHOST_LINE_WINDOW || delta < -90) {
      return;
    }
    const progress = 1 - delta / GHOST_LINE_WINDOW;
    const y = clamp(progress * PLAYER_Y, 0, WORLD_HEIGHT);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 230, 109, 0.78)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 6]);
    ctx.shadowColor = ENTITY_COLORS.surge;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(6, y);
    ctx.lineTo(WORLD_WIDTH - 6, y);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.font = '800 11px ui-monospace, monospace';
    ctx.fillStyle = ENTITY_COLORS.surge;
    ctx.textAlign = 'right';
    ctx.fillText(`BEST ${this._modeBestScore}`, WORLD_WIDTH - 12, y - 6);
    ctx.restore();
  }

  _renderFirstRunCue(ctx) {
    const sway = Math.sin(this._elapsed * 4.5) * 44;
    const cx = WORLD_WIDTH * 0.5 + sway;
    const cy = PLAYER_Y + 66;
    const labelKey =
      this._inputModality === 'touch' ? 'dragToSteerTouch' : 'dragToSteerDesktop';

    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = ENTITY_COLORS.orb;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(WORLD_WIDTH * 0.5 - 56, cy);
    ctx.lineTo(WORLD_WIDTH * 0.5 + 56, cy);
    ctx.stroke();

    ctx.fillStyle = ENTITY_COLORS.orb;
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '800 11px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4f8ff';
    ctx.fillText(this._getUiLabel(labelKey), WORLD_WIDTH * 0.5, cy + 24);
    ctx.restore();
  }

  _renderSentinel(ctx) {
    const s = this._sentinel;

    if (s.phase === 'telegraph') {
      const pulse = 0.35 + Math.abs(Math.sin(this._elapsed * 18)) * 0.5;
      ctx.save();
      ctx.fillStyle = `rgba(255, 77, 109, ${pulse * 0.25})`;
      ctx.fillRect(s.beamX - SENTINEL_BEAM_HALF_WIDTH, s.y + 16, SENTINEL_BEAM_HALF_WIDTH * 2, WORLD_HEIGHT - s.y);
      ctx.strokeStyle = `rgba(255, 77, 109, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(s.beamX, s.y + 16);
      ctx.lineTo(s.beamX, WORLD_HEIGHT);
      ctx.stroke();
      ctx.restore();
    } else if (s.phase === 'firing') {
      ctx.save();
      ctx.shadowColor = ENTITY_COLORS.sentinelLaser;
      ctx.shadowBlur = 22;
      ctx.fillStyle = ENTITY_COLORS.sentinelLaser;
      ctx.fillRect(s.beamX - SENTINEL_BEAM_HALF_WIDTH, s.y + 16, SENTINEL_BEAM_HALF_WIDTH * 2, WORLD_HEIGHT - s.y);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(s.beamX - 8, s.y + 16, 16, WORLD_HEIGHT - s.y);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.shadowColor = ENTITY_COLORS.sentinel;
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#190b34';
    ctx.strokeStyle = ENTITY_COLORS.sentinel;
    ctx.lineWidth = 3;

    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(36, -6);
    ctx.lineTo(24, 22);
    ctx.lineTo(-24, 22);
    ctx.lineTo(-36, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = s.phase === 'firing' ? '#ffffff' : ENTITY_COLORS.sentinelLaser;
    ctx.beginPath();
    ctx.arc(0, 2, 8, 0, Math.PI * 2);
    ctx.fill();

    const remaining = SENTINEL_VOLLEYS - s.volleysCompleted;
    for (let i = 0; i < SENTINEL_VOLLEYS; i += 1) {
      ctx.fillStyle = i < remaining ? ENTITY_COLORS.surge : 'rgba(255,255,255,0.2)';
      ctx.fillRect(-14 + i * 12, -16, 6, 4);
    }
    ctx.restore();
  }

  _renderGrid(ctx, w, h, palette) {
    const spacing = 48 * this._scale;
    const offset = this._gridOffset * this._scale;

    ctx.save();
    ctx.strokeStyle = palette.gridLine;
    ctx.lineWidth = 1;

    ctx.beginPath();
    for (let y = offset; y < h; y += spacing) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    const centerX = w * 0.5;
    const laneCount = 12;
    ctx.strokeStyle = palette.gridGlow;
    ctx.beginPath();
    for (let i = -laneCount; i <= laneCount; i += 1) {
      const topX = centerX + i * spacing * 0.55;
      const bottomX = centerX + i * spacing * 1.35;
      ctx.moveTo(topX, 0);
      ctx.lineTo(bottomX, h);
    }
    ctx.stroke();
    ctx.restore();
  }

  _renderCorridorRails(ctx, palette) {
    ctx.save();
    ctx.strokeStyle = this._fever.active ? ENTITY_COLORS.fever : palette.rail;
    ctx.lineWidth = this._fever.active ? 3 : 2;
    ctx.shadowColor = this._fever.active ? ENTITY_COLORS.fever : palette.shipBody;
    ctx.shadowBlur = this._fever.active ? 16 : 10;

    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.lineTo(1, WORLD_HEIGHT);
    ctx.moveTo(WORLD_WIDTH - 1, 0);
    ctx.lineTo(WORLD_WIDTH - 1, WORLD_HEIGHT);
    ctx.stroke();
    ctx.restore();
  }

  _renderSpeedLines(ctx, palette) {
    const intensity = clamp((this._combo - 3) / 5, 0.2, 0.75);
    ctx.save();
    ctx.strokeStyle = this._fever.active ? ENTITY_COLORS.fever : palette.shipBody;
    ctx.globalAlpha = intensity * 0.45;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const line of this._speedLines) {
      ctx.moveTo(line.x, line.y);
      ctx.lineTo(line.x, line.y + line.len);
    }
    ctx.stroke();
    ctx.restore();
  }

  _renderWaveBanner(ctx) {
    const ratio = this._waveBannerTimer / WAVE_BANNER_DURATION;
    const alpha = ratio > 0.8 ? (1 - ratio) / 0.2 : Math.min(1, ratio / 0.3);
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1) * 0.92;
    ctx.font = '900 18px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = this._waveType === 'frenzy' || this._fever.active ? ENTITY_COLORS.surge : '#f4f8ff';
    ctx.shadowColor = this._waveType === 'frenzy' ? ENTITY_COLORS.surge : ENTITY_COLORS.orb;
    ctx.shadowBlur = 14;
    ctx.fillText(this._waveBannerText, WORLD_WIDTH * 0.5, 118);
    ctx.restore();
  }

  _renderObstacles(ctx) {
    for (const ob of this._obstacles) {
      const color =
        ob.kind === 'sweeper'
          ? ENTITY_COLORS.sweeper
          : ob.kind === 'gate'
            ? ENTITY_COLORS.gate
            : ENTITY_COLORS.block;

      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = color;
      this._roundRect(ctx, ob.x, ob.y, ob.w, ob.h, 6);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      this._roundRect(ctx, ob.x + 4, ob.y + 4, Math.max(4, ob.w - 8), 5, 3);
      ctx.fill();

      if (ob.kind === 'sweeper') {
        const cx = ob.x + ob.w * 0.5;
        const cy = ob.y + ob.h * 0.5;
        const dir = ob.vx >= 0 ? 1 : -1;
        ctx.strokeStyle = '#090916';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx - 5 * dir, cy - 5);
        ctx.lineTo(cx + 5 * dir, cy);
        ctx.lineTo(cx - 5 * dir, cy + 5);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _renderOrbs(ctx) {
    for (const orb of this._orbs) {
      const pulse = 1 + Math.sin(orb.phase) * 0.16;
      const r = orb.r * pulse;

      ctx.save();
      ctx.translate(orb.x, orb.y);
      ctx.rotate(Math.PI * 0.25);
      ctx.shadowColor = ENTITY_COLORS.orb;
      ctx.shadowBlur = 14;
      ctx.fillStyle = ENTITY_COLORS.orb;
      ctx.fillRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-r * 0.32, -r * 0.32, r * 0.64, r * 0.64);
      ctx.restore();
    }
  }

  _renderPowerups(ctx) {
    for (const p of this._powerups) {
      const color = ENTITY_COLORS[p.type] || ENTITY_COLORS.shield;
      const pulse = 1 + Math.sin(p.phase) * 0.12;
      const r = p.r * pulse;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(10, 14, 34, 0.88)';
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = color;
      ctx.font = '800 13px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(POWERUP_SYMBOLS[p.type] || '?', 0, 1);
      ctx.restore();
    }
  }

  _renderPlayer(ctx, palette) {
    const {
      x,
      y,
      tilt,
      hasShield,
      invulnTimer,
      magnetTimer,
      overdriveTimer,
      dash,
      trail,
      afterimages,
    } = this._player;
    const isOverdrive = overdriveTimer > 0;
    const isDashing = dash.activeTimer > 0;
    const isFever = this._fever.active;
    const bodyColor = isDashing
      ? '#b8fbff'
      : isOverdrive
        ? ENTITY_COLORS.overdrive
        : isFever
          ? ENTITY_COLORS.fever
          : palette.shipBody;
    const accentColor = isOverdrive ? ENTITY_COLORS.surge : palette.shipAccent;

    for (const ghost of afterimages) {
      const alpha = clamp(ghost.life / ghost.maxLife, 0, 1) * 0.55;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ghost.x, ghost.y);
      ctx.rotate(ghost.tilt);
      this._drawShipSilhouette(ctx, this._skinId, ENTITY_COLORS.dash, '#ffffff');
      ctx.restore();
    }

    if (trail.length > 1) {
      ctx.save();
      for (let i = 1; i < trail.length; i += 1) {
        const t = i / trail.length;
        ctx.strokeStyle = isOverdrive
          ? `rgba(255, 107, 53, ${t * 0.72})`
          : isFever
            ? `rgba(255, 209, 102, ${t * 0.72})`
            : `rgba(56, 232, 255, ${t * 0.55})`;
        ctx.lineWidth = t * (isOverdrive || isFever ? 11 : 8);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
        ctx.lineTo(trail[i].x, trail[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (magnetTimer > 0) {
      ctx.save();
      const pulse = 0.85 + Math.sin(this._elapsed * 10) * 0.15;
      ctx.strokeStyle = `rgba(182, 109, 255, ${0.42 * pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(x, y, 36 + Math.sin(this._elapsed * 8) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (isOverdrive) {
      ctx.save();
      ctx.strokeStyle = ENTITY_COLORS.overdrive;
      ctx.fillStyle = 'rgba(255, 107, 53, 0.18)';
      ctx.lineWidth = 3;
      ctx.shadowColor = ENTITY_COLORS.overdrive;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_RADIUS + 14 + Math.sin(this._elapsed * 16) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (hasShield) {
      ctx.save();
      ctx.strokeStyle = ENTITY_COLORS.shield;
      ctx.fillStyle = 'rgba(44, 245, 156, 0.12)';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = ENTITY_COLORS.shield;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_RADIUS + 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (!isDashing && invulnTimer > 0 && Math.floor(invulnTimer * 16) % 2 === 0) {
      return;
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.shadowColor = bodyColor;
    ctx.shadowBlur = isDashing || isFever ? 26 : 18;
    this._drawShipSilhouette(ctx, this._skinId, bodyColor, accentColor);
    ctx.restore();
  }

  _drawShipSilhouette(ctx, skinId, bodyColor, accentColor) {
    ctx.fillStyle = bodyColor;

    if (skinId === 'viper') {
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(7, -6);
      ctx.lineTo(13, -18);
      ctx.lineTo(18, 12);
      ctx.lineTo(6, 7);
      ctx.lineTo(0, 14);
      ctx.lineTo(-6, 7);
      ctx.lineTo(-18, 12);
      ctx.lineTo(-13, -18);
      ctx.lineTo(-7, -6);
      ctx.closePath();
      ctx.fill();
    } else if (skinId === 'phantom') {
      ctx.beginPath();
      ctx.moveTo(0, -23);
      ctx.lineTo(10, -2);
      ctx.lineTo(20, 10);
      ctx.lineTo(8, 14);
      ctx.lineTo(0, 9);
      ctx.lineTo(-8, 14);
      ctx.lineTo(-20, 10);
      ctx.lineTo(-10, -2);
      ctx.closePath();
      ctx.fill();
    } else if (skinId === 'nova') {
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(6, -6);
      ctx.lineTo(20, 2);
      ctx.lineTo(12, 15);
      ctx.lineTo(5, 8);
      ctx.lineTo(0, 16);
      ctx.lineTo(-5, 8);
      ctx.lineTo(-12, 15);
      ctx.lineTo(-20, 2);
      ctx.lineTo(-6, -6);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -21);
      ctx.lineTo(17, 14);
      ctx.lineTo(0, 7);
      ctx.lineTo(-17, 14);
      ctx.closePath();
      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(8, 9);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = ENTITY_COLORS.shipCore;
    ctx.beginPath();
    ctx.arc(0, -2, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  _renderParticles(ctx) {
    for (const p of this._particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }
  }

  _renderPopups(ctx) {
    for (const pop of this._popups) {
      const alpha = clamp(pop.life / pop.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 14px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = pop.color;
      ctx.shadowColor = pop.color;
      ctx.shadowBlur = 10;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}
