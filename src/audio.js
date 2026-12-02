/**
 * Procedural Web Audio synthesizer and dynamic music engine for Neon Drift.
 *
 * Generates all sound effects and the combo-reactive synthwave bass/arp loop
 * via oscillators and filtered noise buffers so the playable bundle requires
 * zero external audio files. Strictly respects YouTube Playables mute state
 * and pause/resume lifecycle events.
 */

const MASTER_GAIN_LEVEL = 0.28;
const RAMP_MIN_GAIN = 0.0001;

// C-major pentatonic ratios spanning two octaves for combo-scaled orb chimes.
const ORB_BASE_FREQ_HZ = 440;
const ORB_PENTATONIC_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

const POWERUP_ARPEGGIOS_HZ = Object.freeze({
  shield: [523.25, 659.25, 783.99, 1046.5],
  magnet: [440, 554.37, 659.25, 880],
  overdrive: [392.0, 523.25, 659.25, 1046.5],
  chrono: [880, 659.25, 523.25, 440],
  surge: [587.33, 739.99, 880, 1174.66],
});

// 128 BPM 16th-note step duration (~117 ms) for procedural synthwave loop.
const MUSIC_STEP_MS = 117;
const BASS_ROOTS_HZ = [55.0, 43.65, 65.41, 49.0]; // A1 -> F1 -> C2 -> G1
const ARP_OFFSETS_RATIO = [4, 5, 6, 8, 6, 5, 4, 3];

export class AudioEngine {
  /**
   * @param {{ enabled?: boolean, musicEnabled?: boolean, sfxEnabled?: boolean }} [options]
   */
  constructor(options = {}) {
    this._enabled = options.enabled !== undefined ? Boolean(options.enabled) : true;
    this._musicEnabled = options.musicEnabled !== undefined ? Boolean(options.musicEnabled) : true;
    this._sfxEnabled = options.sfxEnabled !== undefined ? Boolean(options.sfxEnabled) : true;
    this._paused = false;
    this._ctx = null;
    this._masterGain = null;
    this._noiseBuffer = null;

    this._musicActive = false;
    this._musicIntensity = 1;
    this._musicStep = 0;
    this._musicTimerId = null;
  }

  get enabled() {
    return this._enabled;
  }

  get musicEnabled() {
    return this._musicEnabled;
  }

  get sfxEnabled() {
    return this._sfxEnabled;
  }

  get paused() {
    return this._paused;
  }

  get musicActive() {
    return this._musicActive;
  }

  /**
   * Effective audio gates — user Music/SFX toggles are strictly subordinate to
   * YouTube Playables master `enabled` and `paused` states.
   */
  canPlayMusic() {
    return Boolean(this._enabled && this._musicEnabled && !this._paused);
  }

  canPlaySfx() {
    return Boolean(this._enabled && this._sfxEnabled && !this._paused);
  }

  /**
   * Lazily creates and unlocks AudioContext on the first user gesture.
   */
  unlock() {
    const AudioCtx =
      typeof globalThis !== 'undefined'
        ? globalThis.AudioContext || globalThis.webkitAudioContext
        : null;
    if (!AudioCtx) {
      return;
    }

    if (!this._ctx) {
      try {
        this._ctx = new AudioCtx();
        this._masterGain = this._ctx.createGain();
        this._masterGain.gain.value = this._enabled ? MASTER_GAIN_LEVEL : 0;
        this._masterGain.connect(this._ctx.destination);
        this._noiseBuffer = this._createNoiseBuffer(this._ctx);
      } catch {
        this._ctx = null;
        this._masterGain = null;
        return;
      }
    }

    this._syncContextState();
    this._syncMusicTimer();
  }

  /**
   * Updates mute state from YouTube Playables SDK (`isAudioEnabled`).
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this._enabled = Boolean(enabled);
    if (this._masterGain && this._ctx) {
      const now = this._ctx.currentTime;
      this._masterGain.gain.cancelScheduledValues(now);
      this._masterGain.gain.setValueAtTime(this._enabled ? MASTER_GAIN_LEVEL : 0, now);
    }
    this._syncContextState();
    this._syncMusicTimer();
  }

  /**
   * User Music toggle (subordinate to master `enabled` and `paused`).
   * @param {boolean} enabled
   */
  setMusicEnabled(enabled) {
    this._musicEnabled = Boolean(enabled);
    this._syncMusicTimer();
  }

  /**
   * User SFX toggle (subordinate to master `enabled` and `paused`).
   * @param {boolean} enabled
   */
  setSfxEnabled(enabled) {
    this._sfxEnabled = Boolean(enabled);
  }

  /**
   * Suspends audio and music loop during host pause or visibility loss.
   * @param {boolean} paused
   */
  setPaused(paused) {
    this._paused = Boolean(paused);
    this._syncContextState();
    this._syncMusicTimer();
  }

  /**
   * Starts the combo-reactive synthwave background loop.
   */
  startMusic() {
    this._musicActive = true;
    this._musicStep = 0;
    this._syncMusicTimer();
  }

  /**
   * Stops the synthwave background loop cleanly.
   */
  stopMusic() {
    this._musicActive = false;
    this._clearMusicTimer();
  }

  /**
   * Scales music layers with active combo multiplier (1..8).
   * @param {number} combo
   */
  setMusicIntensity(combo) {
    this._musicIntensity = Math.max(1, Math.floor(combo || 1));
  }

  destroy() {
    this.stopMusic();
  }

  _clearMusicTimer() {
    if (this._musicTimerId !== null) {
      clearInterval(this._musicTimerId);
      this._musicTimerId = null;
    }
  }

  _syncMusicTimer() {
    if (!this._musicActive || !this.canPlayMusic() || !this._ctx) {
      this._clearMusicTimer();
      return;
    }
    if (this._musicTimerId === null) {
      this._musicTimerId = setInterval(() => this._tickMusicStep(), MUSIC_STEP_MS);
    }
  }

  _tickMusicStep() {
    if (!this.canPlayMusic() || !this._musicActive || !this._ctx || !this._masterGain) {
      return;
    }
    const step = this._musicStep;
    this._musicStep = (this._musicStep + 1) % 64;

    const bar = Math.floor(step / 16);
    const rootHz = BASS_ROOTS_HZ[bar % BASS_ROOTS_HZ.length];

    // Layer 1: Driving eighth-note synthwave bassline.
    if (step % 2 === 0) {
      const octaveBoost = step % 4 === 2 ? 2 : 1;
      this._playTone({
        type: 'sawtooth',
        freqStart: rootHz * octaveBoost,
        duration: 0.14,
        gainPeak: 0.14,
        channel: 'music',
      });
    }

    // Layer 2 (combo >= 3): Crisp off-beat synth hi-hat pulse.
    if (this._musicIntensity >= 3 && step % 4 === 2) {
      this._playFilteredNoise({
        filterType: 'highpass',
        freqStart: 6200,
        freqEnd: 4800,
        q: 1.5,
        duration: 0.045,
        gainPeak: 0.07,
        channel: 'music',
      });
    }

    // Layer 3 (combo >= 5): Shimmering 16th-note arpeggio.
    if (this._musicIntensity >= 5) {
      const ratio = ARP_OFFSETS_RATIO[step % ARP_OFFSETS_RATIO.length];
      this._playTone({
        type: 'triangle',
        freqStart: rootHz * ratio,
        duration: 0.085,
        gainPeak: 0.09,
        channel: 'music',
      });
    }
  }

  _syncContextState() {
    if (!this._ctx) {
      return;
    }
    try {
      if (!this._enabled || this._paused) {
        if (this._ctx.state === 'running') {
          this._ctx.suspend().catch(() => {});
        }
      } else if (this._ctx.state === 'suspended') {
        this._ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore Web Audio state transition errors on restricted devices.
    }
  }

  _canPlayChannel(channel = 'sfx') {
    if (!this._ctx || !this._masterGain) {
      return false;
    }
    return channel === 'music' ? this.canPlayMusic() : this.canPlaySfx();
  }

  _createNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _playTone({
    type = 'sine',
    freqStart,
    freqEnd = freqStart,
    duration,
    gainPeak = 0.5,
    delay = 0,
    channel = 'sfx',
  }) {
    if (!this._canPlayChannel(channel)) {
      return;
    }
    const ctx = this._ctx;
    const start = ctx.currentTime + delay;
    const end = start + duration;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), end);
    }

    gain.gain.setValueAtTime(RAMP_MIN_GAIN, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(RAMP_MIN_GAIN, end);

    osc.connect(gain);
    gain.connect(this._masterGain);
    osc.start(start);
    osc.stop(end + 0.01);
  }

  _playFilteredNoise({
    filterType = 'bandpass',
    freqStart,
    freqEnd,
    q = 2.0,
    duration,
    gainPeak = 0.35,
    channel = 'sfx',
  }) {
    if (!this._canPlayChannel(channel) || !this._noiseBuffer) {
      return;
    }
    const ctx = this._ctx;
    const start = ctx.currentTime;
    const end = start + duration;

    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, start);
    filter.frequency.setValueAtTime(freqStart, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), end);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(RAMP_MIN_GAIN, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(RAMP_MIN_GAIN, end);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._masterGain);
    src.start(start);
    src.stop(end + 0.01);
  }

  /**
   * Bright chime whose pitch climbs with the active combo multiplier.
   * @param {number} combo
   */
  playOrb(combo = 1) {
    const idx = Math.max(0, Math.min(ORB_PENTATONIC_SEMITONES.length - 1, Math.floor(combo) - 1));
    const semitones = ORB_PENTATONIC_SEMITONES[idx];
    const freq = ORB_BASE_FREQ_HZ * Math.pow(2, semitones / 12);

    this._playTone({
      type: 'triangle',
      freqStart: freq,
      freqEnd: freq * 1.04,
      duration: 0.13,
      gainPeak: 0.48,
    });
    this._playTone({
      type: 'sine',
      freqStart: freq * 2,
      freqEnd: freq * 2.02,
      duration: 0.09,
      gainPeak: 0.2,
      delay: 0.02,
    });
  }

  /**
   * Shimmering arpeggio for any of the 5 power-ups.
   * @param {'shield' | 'magnet' | 'overdrive' | 'chrono' | 'surge'} type
   */
  playPowerup(type) {
    const notes = POWERUP_ARPEGGIOS_HZ[type] || POWERUP_ARPEGGIOS_HZ.shield;
    notes.forEach((freq, idx) => {
      this._playTone({
        type: type === 'chrono' || type === 'magnet' ? 'sine' : 'triangle',
        freqStart: freq,
        duration: 0.12,
        gainPeak: 0.34,
        delay: idx * 0.045,
      });
    });
  }

  /**
   * Resonant shatter when a shield absorbs a collision.
   */
  playShieldBreak() {
    this._playFilteredNoise({
      filterType: 'bandpass',
      freqStart: 2200,
      freqEnd: 280,
      q: 1.8,
      duration: 0.28,
      gainPeak: 0.55,
    });
    this._playTone({
      type: 'sawtooth',
      freqStart: 520,
      freqEnd: 110,
      duration: 0.26,
      gainPeak: 0.32,
    });
  }

  /**
   * Punchy impact when smashing through an obstacle in Overdrive.
   */
  playOverdriveSmash() {
    this._playTone({
      type: 'square',
      freqStart: 240,
      freqEnd: 680,
      duration: 0.14,
      gainPeak: 0.36,
    });
    this._playFilteredNoise({
      filterType: 'bandpass',
      freqStart: 1800,
      freqEnd: 420,
      q: 2.2,
      duration: 0.18,
      gainPeak: 0.42,
    });
  }

  /**
   * Quick whoosh + subtle ping for grazing past an obstacle.
   */
  playNearMiss() {
    this._playFilteredNoise({
      filterType: 'bandpass',
      freqStart: 600,
      freqEnd: 2400,
      q: 3.0,
      duration: 0.14,
      gainPeak: 0.24,
    });
    this._playTone({
      type: 'sine',
      freqStart: 980,
      freqEnd: 1320,
      duration: 0.09,
      gainPeak: 0.18,
    });
  }

  /**
   * Celebratory chord for completing a micro-mission.
   */
  playMissionComplete() {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      this._playTone({
        type: 'sine',
        freqStart: freq,
        duration: 0.18,
        gainPeak: 0.28,
        delay: idx * 0.055,
      });
    });
  }

  /**
   * Crisp high-tech whoosh for Phase Dash activation.
   */
  playDash() {
    this._playFilteredNoise({
      filterType: 'bandpass',
      freqStart: 900,
      freqEnd: 3400,
      q: 2.6,
      duration: 0.18,
      gainPeak: 0.36,
    });
    this._playTone({
      type: 'sine',
      freqStart: 540,
      freqEnd: 1180,
      duration: 0.14,
      gainPeak: 0.26,
    });
  }

  /**
   * Warning sonar ping when the Sentinel Drone locks a laser lane.
   */
  playSentinelWarning() {
    this._playTone({
      type: 'triangle',
      freqStart: 660,
      freqEnd: 520,
      duration: 0.12,
      gainPeak: 0.28,
    });
    this._playTone({
      type: 'triangle',
      freqStart: 880,
      freqEnd: 740,
      duration: 0.12,
      gainPeak: 0.24,
      delay: 0.14,
    });
  }

  /**
   * Resonant laser beam discharge during Sentinel volley.
   */
  playSentinelLaser() {
    this._playTone({
      type: 'sawtooth',
      freqStart: 320,
      freqEnd: 140,
      duration: 0.36,
      gainPeak: 0.34,
    });
    this._playFilteredNoise({
      filterType: 'bandpass',
      freqStart: 1600,
      freqEnd: 600,
      q: 2.0,
      duration: 0.32,
      gainPeak: 0.28,
    });
  }

  /**
   * Triumphant victory arpeggio when destroying the Sentinel Drone.
   */
  playSentinelClear() {
    [440, 554.37, 659.25, 880, 1108.73].forEach((freq, idx) => {
      this._playTone({
        type: 'triangle',
        freqStart: freq,
        duration: 0.22,
        gainPeak: 0.34,
        delay: idx * 0.06,
      });
    });
  }

  /**
   * Heavy synth bass drop on run end.
   */
  playGameOver() {
    this._playTone({
      type: 'sawtooth',
      freqStart: 190,
      freqEnd: 42,
      duration: 0.45,
      gainPeak: 0.5,
    });
    this._playFilteredNoise({
      filterType: 'lowpass',
      freqStart: 900,
      freqEnd: 120,
      q: 1.2,
      duration: 0.35,
      gainPeak: 0.4,
    });
  }

  /**
   * Subtle high-tech click for UI buttons.
   */
  playUiClick() {
    this._playTone({
      type: 'triangle',
      freqStart: 740,
      freqEnd: 920,
      duration: 0.055,
      gainPeak: 0.24,
    });
  }

  /**
   * Bright synth burst when NEON FEVER (8x combo) activates.
   */
  playFeverStart() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, idx) => {
      this._playTone({
        type: 'triangle',
        freqStart: freq,
        freqEnd: freq * 1.03,
        duration: 0.2,
        gainPeak: 0.34,
        delay: idx * 0.04,
      });
    });
  }

  /**
   * Crisp tick for 3-2-1 safe resume countdown.
   * @param {boolean} [isGo]
   */
  playCountdownTick(isGo = false) {
    this._playTone({
      type: 'sine',
      freqStart: isGo ? 1046.5 : 660,
      freqEnd: isGo ? 1318.5 : 660,
      duration: isGo ? 0.14 : 0.075,
      gainPeak: isGo ? 0.32 : 0.22,
    });
  }
}
