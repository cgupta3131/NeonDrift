/**
 * Neon Drift — Application bootstrap, HUD & Side-Panel bindings, Settings,
 * Daily Run & Streak, Hangar perks, Copy Result, and YouTube Playables
 * lifecycle orchestration (v4).
 */

import { AudioEngine } from './audio.js';
import { GAME_STATES, NeonDriftGame } from './game.js';
import { t } from './i18n.js';
import { evaluateRunMissions, getMissionById } from './missions.js';
import {
  evaluateDailyMedals,
  evaluateDailyStreak,
  formatShareResult,
  getUtcDateString,
} from './rng.js';
import {
  DEFAULT_SAVE_DATA,
  getAllTimeBest,
  PlayablesSdk,
  sanitizeSaveData,
} from './sdk.js';
import { purchaseUnlock, SHIP_SKINS, THEME_OPTIONS } from './themes.js';

function getEl(id) {
  return document.getElementById(id);
}

function formatNumber(value) {
  return Math.max(0, Math.floor(value || 0)).toLocaleString('en-US');
}

function detectSystemReducedMotion() {
  try {
    return Boolean(
      typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

async function copyTextToClipboard(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to hidden textarea below.
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

async function bootstrap() {
  const sdk = new PlayablesSdk();
  const audio = new AudioEngine({ enabled: sdk.isAudioEnabled() });

  let detectedLang = 'en';
  let lang = 'en';
  let inputModality = 'desktop';
  let saveData = sanitizeSaveData(DEFAULT_SAVE_DATA);
  let lastRunSummary = null;
  let toastTimeoutId = null;
  let copyResetTimeoutId = null;

  const dom = {
    canvas: /** @type {HTMLCanvasElement} */ (getEl('game-canvas')),
    toast: getEl('toast'),
    hud: getEl('hud'),
    hudScore: getEl('hud-score'),
    hudBest: getEl('hud-best'),
    hudComboPill: getEl('hud-combo-pill'),
    hudCombo: getEl('hud-combo'),
    hudComboBar: getEl('hud-combo-bar'),
    hudDashPill: getEl('hud-dash-pill'),
    hudDashBar: getEl('hud-dash-bar'),
    badgeFever: getEl('badge-fever'),
    badgeShield: getEl('badge-shield'),
    badgeMagnet: getEl('badge-magnet'),
    badgeOverdrive: getEl('badge-overdrive'),
    badgeChrono: getEl('badge-chrono'),
    badgeSurge: getEl('badge-surge'),
    sideHudLeft: getEl('side-hud-left'),
    sideHudRight: getEl('side-hud-right'),
    sideMissions: getEl('side-missions'),
    sideWaveLabel: getEl('side-wave-label'),
    sideFeverPill: getEl('side-fever-pill'),
    sidePowerups: getEl('side-powerups'),
    touchControls: getEl('touch-controls'),
    btnTouchDash: getEl('btn-touch-dash'),
    touchDashFill: getEl('touch-dash-fill'),
    overlayCountdown: getEl('overlay-countdown'),
    countdownNumber: getEl('countdown-number'),
    overlayStart: getEl('overlay-start'),
    overlayPause: getEl('overlay-pause'),
    overlayGameOver: getEl('overlay-gameover'),
    overlayHangar: getEl('overlay-hangar'),
    overlaySettings: getEl('overlay-settings'),
    streakBadge: getEl('streak-badge'),
    modeButtons: Array.from(document.querySelectorAll('.mode-btn')),
    dailyMedalsRow: getEl('daily-medals-row'),
    dailyDateTag: getEl('daily-date-tag'),
    medalBronze: getEl('medal-bronze'),
    medalSilver: getEl('medal-silver'),
    medalGold: getEl('medal-gold'),
    startModeBest: getEl('start-mode-best'),
    startAllTimeBest: getEl('start-alltime-best'),
    startOrbs: getEl('start-orbs'),
    startMissions: getEl('start-missions'),
    startControlsHint: getEl('start-controls-hint'),
    gameOverBadge: getEl('gameover-badge'),
    gameOverScore: getEl('gameover-score'),
    gameOverDelta: getEl('gameover-delta'),
    gameOverModeBest: getEl('gameover-mode-best'),
    gameOverAllTimeBest: getEl('gameover-alltime-best'),
    gameOverOrbs: getEl('gameover-orbs'),
    gameOverMissionsBox: getEl('gameover-missions-box'),
    gameOverMissions: getEl('gameover-missions'),
    hangarOrbs: getEl('hangar-orbs'),
    hangarThemes: getEl('hangar-themes'),
    hangarSkins: getEl('hangar-skins'),
    btnPlay: getEl('btn-play'),
    btnPause: getEl('btn-pause'),
    btnResume: getEl('btn-resume'),
    btnRestartPause: getEl('btn-restart-pause'),
    btnRetry: getEl('btn-retry'),
    btnCopyResult: getEl('btn-copy-result'),
    btnHangarStart: getEl('btn-hangar-start'),
    btnHangarGameOver: getEl('btn-hangar-gameover'),
    btnHangarClose: getEl('btn-hangar-close'),
    btnSettingsStart: getEl('btn-settings-start'),
    btnSettingsStartLabel: getEl('btn-settings-start-label'),
    btnSettingsPause: getEl('btn-settings-pause'),
    btnSettingsClose: getEl('btn-settings-close'),
    setMusic: getEl('set-music'),
    setSfx: getEl('set-sfx'),
    setMotion: getEl('set-motion'),
    setTouchSens: getEl('set-touch-sens'),
    setCursorFollow: getEl('set-cursor-follow'),
    setLanguage: /** @type {HTMLSelectElement} */ (getEl('set-language')),
  };

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.remove('hidden');
    if (toastTimeoutId !== null) {
      clearTimeout(toastTimeoutId);
    }
    toastTimeoutId = setTimeout(() => {
      dom.toast.classList.add('hidden');
      toastTimeoutId = null;
    }, 3400);
  }

  function getActiveModeBest(mode, utcDate) {
    if (mode === 'daily') {
      return saveData.dailyProgress.date === utcDate ? saveData.dailyProgress.bestScore : 0;
    }
    return saveData.bestScores[mode] || 0;
  }

  function syncAdaptiveControlsHint() {
    const hintKey = inputModality === 'touch' ? 'controlsHintTouch' : 'controlsHintDesktop';
    dom.startControlsHint.textContent = t(lang, hintKey);
  }

  function applyLocalization() {
    lang =
      saveData.settings.languageOverride === 'auto'
        ? detectedLang
        : saveData.settings.languageOverride;

    document.documentElement.lang = lang;
    for (const el of document.querySelectorAll('[data-i18n]')) {
      const key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = t(lang, key);
      }
    }
    syncAdaptiveControlsHint();
    syncStreakBadge();
    renderSettingsControls();
    renderMissionLists();
    if (!dom.overlayHangar.classList.contains('hidden')) {
      renderHangar();
    }
  }

  function syncStreakBadge() {
    const count = saveData.streak?.count || 0;
    dom.streakBadge.classList.toggle('hidden', count <= 0);
    if (count > 0) {
      dom.streakBadge.textContent = `🔥 ${t(lang, 'streakDay', { count })}`;
    }
  }

  function renderMissionList(container, missions) {
    container.textContent = '';
    for (const mission of missions) {
      if (!mission) continue;
      const li = document.createElement('li');
      li.className = 'mission-item';

      const desc = document.createElement('span');
      desc.textContent = t(lang, mission.i18nKey, { target: formatNumber(mission.target) });

      const reward = document.createElement('span');
      reward.className = 'mission-reward';
      reward.textContent = `+${mission.reward}`;

      li.append(desc, reward);
      container.appendChild(li);
    }
  }

  function renderMissionLists() {
    const missions = saveData.activeMissions.map((id) => getMissionById(id)).filter(Boolean);
    renderMissionList(dom.startMissions, missions);
    renderMissionList(dom.sideMissions, missions);
  }

  function syncDailyMedalStrip(utcDate) {
    const isDaily = saveData.selectedMode === 'daily';
    dom.dailyMedalsRow.classList.toggle('hidden', !isDaily);
    if (!isDaily) return;

    dom.dailyDateTag.textContent = utcDate;
    const claimed =
      saveData.dailyProgress.date === utcDate
        ? new Set(saveData.dailyProgress.claimedMedals)
        : new Set();

    dom.medalBronze.classList.toggle('earned', claimed.has('bronze'));
    dom.medalSilver.classList.toggle('earned', claimed.has('silver'));
    dom.medalGold.classList.toggle('earned', claimed.has('gold'));
  }

  function syncStartStats() {
    const utcDate = getUtcDateString();
    const mode = saveData.selectedMode;
    const modeBest = getActiveModeBest(mode, utcDate);
    const allTimeBest = getAllTimeBest(saveData);

    dom.startModeBest.textContent = formatNumber(modeBest);
    dom.startAllTimeBest.textContent = formatNumber(allTimeBest);
    dom.startOrbs.textContent = formatNumber(saveData.orbsBalance);

    for (const btn of dom.modeButtons) {
      const isSelected = btn.getAttribute('data-mode') === mode;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-checked', String(isSelected));
    }

    syncDailyMedalStrip(utcDate);
    syncStreakBadge();
    game.setDailyDate(utcDate);
    game.setDifficulty(mode);
    game.setFirstRunProfile(allTimeBest === 0 && saveData.totalOrbs === 0);
    game.setBestScores({ modeBest, allTimeBest });
    renderMissionLists();
  }

  function renderSettingsControls() {
    const s = saveData.settings;
    dom.setMusic.textContent = t(lang, s.musicEnabled ? 'on' : 'off');
    dom.setMusic.classList.toggle('active', s.musicEnabled);

    dom.setSfx.textContent = t(lang, s.sfxEnabled ? 'on' : 'off');
    dom.setSfx.classList.toggle('active', s.sfxEnabled);

    const motionOn = Boolean(saveData.reducedMotion);
    dom.setMotion.textContent = t(lang, motionOn ? 'on' : 'off');
    dom.setMotion.classList.toggle('active', motionOn);

    const isFast = s.touchSensitivity === 'fast';
    dom.setTouchSens.textContent = t(lang, isFast ? 'sensFast' : 'sensNormal');
    dom.setTouchSens.classList.toggle('active', isFast);

    dom.setCursorFollow.textContent = t(lang, s.cursorFollow ? 'on' : 'off');
    dom.setCursorFollow.classList.toggle('active', s.cursorFollow);

    dom.setLanguage.value = s.languageOverride;
  }

  function applySettingsToEngines() {
    const s = saveData.settings;
    audio.setMusicEnabled(s.musicEnabled);
    audio.setSfxEnabled(s.sfxEnabled);
    game.setReducedMotion(Boolean(saveData.reducedMotion));
    game.setTouchSensitivity(s.touchSensitivity);
    game.setCursorFollow(s.cursorFollow);
  }

  function openSettings() {
    audio.unlock();
    audio.playUiClick();
    renderSettingsControls();
    dom.overlaySettings.classList.remove('hidden');
  }

  function closeSettings() {
    audio.playUiClick();
    dom.overlaySettings.classList.add('hidden');
  }

  function renderHangarGrid(
    container,
    catalog,
    unlockedList,
    equippedId,
    labelPrefix,
    onSelect,
    showPerks = false
  ) {
    container.textContent = '';
    for (const item of catalog) {
      const owned = unlockedList.includes(item.id);
      const equipped = equippedId === item.id;
      const affordable = saveData.orbsBalance >= item.cost;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hangar-item${equipped ? ' equipped' : ''}`;
      btn.disabled = !owned && !affordable;

      const nameEl = document.createElement('span');
      nameEl.className = 'hangar-item-name';
      nameEl.textContent = t(lang, `${labelPrefix}_${item.id}`);
      btn.appendChild(nameEl);

      if (showPerks && item.perkKey) {
        const perkEl = document.createElement('span');
        perkEl.className = 'hangar-item-perk';
        perkEl.textContent = t(lang, item.perkKey);
        btn.appendChild(perkEl);
      }

      const statusEl = document.createElement('span');
      statusEl.className = 'hangar-item-status';
      if (equipped) {
        statusEl.textContent = t(lang, 'equipped');
      } else if (owned) {
        statusEl.textContent = t(lang, 'equip');
      } else {
        statusEl.textContent = `${item.cost} ${t(lang, 'orbs')}`;
      }

      btn.appendChild(statusEl);
      btn.addEventListener('click', () => onSelect(item.id));
      container.appendChild(btn);
    }
  }

  function renderHangar() {
    dom.hangarOrbs.textContent = formatNumber(saveData.orbsBalance);

    renderHangarGrid(
      dom.hangarThemes,
      THEME_OPTIONS,
      saveData.unlockedThemes,
      saveData.selectedTheme,
      'theme',
      (themeId) => {
        audio.unlock();
        audio.playUiClick();
        const res = purchaseUnlock({
          catalog: THEME_OPTIONS,
          unlocked: saveData.unlockedThemes,
          balance: saveData.orbsBalance,
          itemId: themeId,
        });
        if (!res) return;
        saveData.unlockedThemes = res.unlocked;
        saveData.orbsBalance = res.balance;
        saveData.selectedTheme = themeId;
        game.setTheme(themeId);
        syncStartStats();
        renderHangar();
        sdk.saveData(saveData);
      },
      false
    );

    renderHangarGrid(
      dom.hangarSkins,
      SHIP_SKINS,
      saveData.unlockedSkins,
      saveData.selectedSkin,
      'skin',
      (skinId) => {
        audio.unlock();
        audio.playUiClick();
        const res = purchaseUnlock({
          catalog: SHIP_SKINS,
          unlocked: saveData.unlockedSkins,
          balance: saveData.orbsBalance,
          itemId: skinId,
        });
        if (!res) return;
        saveData.unlockedSkins = res.unlocked;
        saveData.orbsBalance = res.balance;
        saveData.selectedSkin = skinId;
        game.setSkin(skinId);
        syncStartStats();
        renderHangar();
        sdk.saveData(saveData);
      },
      true
    );
  }

  function openHangar() {
    audio.unlock();
    audio.playUiClick();
    renderHangar();
    dom.overlayHangar.classList.remove('hidden');
  }

  function closeHangar() {
    audio.playUiClick();
    dom.overlayHangar.classList.add('hidden');
  }

  function updatePowerupBadge(el, symbol, timeSeconds) {
    const active = timeSeconds > 0;
    el.classList.toggle('hidden', !active);
    if (active) {
      el.textContent = `${symbol} ${Math.ceil(timeSeconds)}s`;
    }
  }

  function renderSidePowerups(hud) {
    const items = [];
    if (hud.hasShield) items.push(`S ${t(lang, 'pu_shield')}`);
    if (hud.magnetTime > 0) items.push(`M ${t(lang, 'pu_magnet')} ${Math.ceil(hud.magnetTime)}s`);
    if (hud.overdriveTime > 0) items.push(`⚡ ${t(lang, 'pu_overdrive')} ${Math.ceil(hud.overdriveTime)}s`);
    if (hud.chronoTime > 0) items.push(`⏱ ${t(lang, 'pu_chrono')} ${Math.ceil(hud.chronoTime)}s`);
    if (hud.surgeTime > 0) items.push(`2× ${t(lang, 'pu_surge')} ${Math.ceil(hud.surgeTime)}s`);

    dom.sidePowerups.textContent = items.length > 0 ? '' : '—';
    for (const label of items) {
      const row = document.createElement('div');
      row.textContent = label;
      dom.sidePowerups.appendChild(row);
    }
  }

  function updateOverlays(state, summary) {
    const isPlayingHud =
      state === GAME_STATES.PLAYING ||
      state === GAME_STATES.PAUSED ||
      state === GAME_STATES.COUNTDOWN;

    dom.overlayStart.classList.toggle('hidden', state !== GAME_STATES.MENU);
    dom.overlayPause.classList.toggle('hidden', state !== GAME_STATES.PAUSED);
    dom.overlayGameOver.classList.toggle('hidden', state !== GAME_STATES.GAMEOVER);
    dom.overlayCountdown.classList.toggle('hidden', state !== GAME_STATES.COUNTDOWN);
    dom.hud.classList.toggle('hidden', !isPlayingHud);
    dom.sideHudLeft.classList.toggle('hidden', !isPlayingHud);
    dom.sideHudRight.classList.toggle('hidden', !isPlayingHud);
    dom.touchControls.classList.toggle('hidden', state !== GAME_STATES.PLAYING);

    if (state === GAME_STATES.COUNTDOWN && summary?.countdownNumber) {
      dom.countdownNumber.textContent = String(summary.countdownNumber);
    }

    if (state === GAME_STATES.GAMEOVER && summary) {
      lastRunSummary = summary;
      dom.btnCopyResult.textContent = t(lang, 'copyResult');
      dom.gameOverBadge.classList.toggle('hidden', !summary.isNewBest);
      dom.gameOverScore.textContent = formatNumber(summary.score);
      dom.gameOverModeBest.textContent = formatNumber(summary.modeBest);
      dom.gameOverAllTimeBest.textContent = formatNumber(summary.allTimeBest);
      dom.gameOverOrbs.textContent = formatNumber(summary.orbs);

      if (summary.isNewBest && summary.score > 0) {
        dom.gameOverDelta.textContent = t(lang, 'newBestCallout');
        dom.gameOverDelta.classList.remove('hidden');
      } else if (summary.prevModeBest > summary.score) {
        const delta = summary.prevModeBest - summary.score;
        dom.gameOverDelta.textContent = t(lang, 'pointsFromBest', { delta: formatNumber(delta) });
        dom.gameOverDelta.classList.remove('hidden');
      } else {
        dom.gameOverDelta.classList.add('hidden');
      }
    }
  }

  async function claimDailyStreakIfNeeded() {
    const utcDate = getUtcDateString();
    const streakEval = evaluateDailyStreak(saveData.streak, utcDate);
    if (!streakEval.isNewDay) {
      return;
    }
    saveData = sanitizeSaveData({
      ...saveData,
      streak: streakEval.nextStreak,
      totalOrbs: saveData.totalOrbs + streakEval.rewardOrbs,
      orbsBalance: saveData.orbsBalance + streakEval.rewardOrbs,
    });
    syncStartStats();
    showToast(
      t(lang, 'streakBonus', {
        count: streakEval.nextStreak.count,
        reward: streakEval.rewardOrbs,
      })
    );
    await sdk.saveData(saveData);
  }

  async function handleRunCompleted(summary) {
    const utcDate = getUtcDateString();
    const missionResult = evaluateRunMissions(saveData.activeMissions, summary);
    let bonusOrbs = missionResult.rewardOrbs;
    let nextDailyProgress = saveData.dailyProgress;
    let dailyMedalsClaimed = [];

    const streakEval = evaluateDailyStreak(saveData.streak, utcDate);
    if (streakEval.isNewDay) {
      bonusOrbs += streakEval.rewardOrbs;
    }

    const nextBestScores = { ...saveData.bestScores };
    if (summary.mode === 'daily') {
      const dailyEval = evaluateDailyMedals(saveData.dailyProgress, summary.score, utcDate);
      nextDailyProgress = dailyEval.nextDailyProgress;
      dailyMedalsClaimed = dailyEval.newlyClaimed;
      bonusOrbs += dailyEval.rewardOrbs;
    } else {
      nextBestScores[summary.mode] = Math.max(nextBestScores[summary.mode] || 0, summary.score);
    }

    const totalOrbsEarned = summary.orbs + bonusOrbs;
    const nextAllTimeBest = getAllTimeBest({
      bestScores: nextBestScores,
      dailyProgress: nextDailyProgress,
      highScore: saveData.highScore,
    });

    saveData = sanitizeSaveData({
      ...saveData,
      highScore: nextAllTimeBest,
      bestScores: nextBestScores,
      dailyProgress: nextDailyProgress,
      streak: streakEval.nextStreak,
      totalOrbs: saveData.totalOrbs + totalOrbsEarned,
      orbsBalance: saveData.orbsBalance + totalOrbsEarned,
      bestCombo: Math.max(saveData.bestCombo, summary.maxCombo),
      activeMissions: missionResult.nextActiveIds,
    });

    const updatedModeBest = getActiveModeBest(summary.mode, utcDate);
    dom.gameOverModeBest.textContent = formatNumber(updatedModeBest);
    dom.gameOverAllTimeBest.textContent = formatNumber(nextAllTimeBest);
    dom.gameOverOrbs.textContent =
      bonusOrbs > 0
        ? `${formatNumber(summary.orbs)} (+${bonusOrbs})`
        : formatNumber(summary.orbs);

    if (missionResult.completed.length > 0 || dailyMedalsClaimed.length > 0) {
      audio.playMissionComplete();
    }

    if (missionResult.completed.length > 0) {
      dom.gameOverMissionsBox.classList.remove('hidden');
      renderMissionList(dom.gameOverMissions, missionResult.completed);
    } else {
      dom.gameOverMissionsBox.classList.add('hidden');
    }

    if (dailyMedalsClaimed.length > 0) {
      const topMedal = dailyMedalsClaimed[dailyMedalsClaimed.length - 1];
      showToast(
        `${t(lang, 'dailyMedalEarned')}: ${t(lang, `medal_${topMedal.id}`)} +${bonusOrbs} ${t(lang, 'orbs')}`
      );
    } else if (missionResult.completed.length > 0) {
      showToast(`${t(lang, 'missionComplete')} +${missionResult.rewardOrbs} ${t(lang, 'orbs')}`);
    } else if (streakEval.isNewDay) {
      showToast(
        t(lang, 'streakBonus', {
          count: streakEval.nextStreak.count,
          reward: streakEval.rewardOrbs,
        })
      );
    }

    syncStartStats();

    await Promise.all([sdk.saveData(saveData), sdk.sendScore(nextAllTimeBest)]);
  }

  const game = new NeonDriftGame({
    canvas: dom.canvas,
    audio,
    getWaveLabel: (waveId) => t(lang, `wave_${waveId}`),
    getUiLabel: (key) => t(lang, key),
    onModalityChange: (modality) => {
      inputModality = modality;
      syncAdaptiveControlsHint();
    },
    onFirstFrame: () => {
      sdk.firstFrameReady();
    },
    onHudUpdate: (hud) => {
      dom.hudScore.textContent = formatNumber(hud.score);
      dom.hudBest.textContent = formatNumber(hud.allTimeBest);
      dom.hudComboPill.classList.toggle('hidden', hud.combo <= 1);
      if (hud.combo > 1) {
        dom.hudCombo.textContent = `x${hud.combo}`;
        dom.hudComboBar.style.transform = `scaleX(${hud.comboRatio.toFixed(3)})`;
      }

      const dashFill = 1 - (hud.dashCooldownRatio || 0);
      dom.hudDashPill.classList.toggle('ready', Boolean(hud.dashReady));
      dom.hudDashBar.style.transform = `scaleX(${dashFill.toFixed(3)})`;
      dom.btnTouchDash.classList.toggle('ready', Boolean(hud.dashReady));
      dom.touchDashFill.style.transform = `scaleX(${dashFill.toFixed(3)})`;

      dom.badgeFever.classList.toggle('hidden', !hud.feverActive);
      dom.sideFeverPill.classList.toggle('hidden', !hud.feverActive);
      dom.sideWaveLabel.textContent =
        hud.waveType === 'sentinel'
          ? t(lang, 'sentinelIncoming')
          : t(lang, `wave_${hud.waveType || 'classic'}`);

      dom.badgeShield.classList.toggle('hidden', !hud.hasShield);
      updatePowerupBadge(dom.badgeMagnet, 'M', hud.magnetTime);
      updatePowerupBadge(dom.badgeOverdrive, '⚡', hud.overdriveTime);
      updatePowerupBadge(dom.badgeChrono, '⏱', hud.chronoTime);
      updatePowerupBadge(dom.badgeSurge, '2×', hud.surgeTime);
      renderSidePowerups(hud);
    },
    onStateChange: (state, summary) => {
      updateOverlays(state, summary);
      if (state === GAME_STATES.GAMEOVER && summary) {
        handleRunCompleted(summary);
      }
    },
  });

  // Wire YouTube Playables system callbacks.
  sdk.onAudioEnabledChange((enabled) => {
    audio.setEnabled(enabled);
  });

  sdk.onPause(() => {
    game.setHostPaused(true);
  });

  sdk.onResume(() => {
    game.setHostPaused(false);
  });

  // Auto-pause active gameplay on visibilitychange or window blur.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      game.pauseByUser();
    }
  });
  window.addEventListener('blur', () => {
    if (game.state === GAME_STATES.PLAYING || game.state === GAME_STATES.COUNTDOWN) {
      game.pauseByUser();
    }
  });

  // Mode selector buttons.
  for (const btn of dom.modeButtons) {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-mode');
      if (!mode || mode === saveData.selectedMode) return;
      audio.unlock();
      audio.playUiClick();
      saveData.selectedMode = mode;
      syncStartStats();
      sdk.saveData(saveData);
    });
  }

  // Action buttons.
  dom.btnPlay.addEventListener('click', () => {
    audio.unlock();
    audio.playUiClick();
    claimDailyStreakIfNeeded();
    game.startNewRun();
  });

  dom.hudDashPill.addEventListener('click', () => {
    game.triggerDash();
  });

  dom.btnTouchDash.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
    game.triggerDash();
  });

  dom.btnPause.addEventListener('click', () => {
    game.pauseByUser();
  });

  dom.btnResume.addEventListener('click', () => {
    game.resumeByUser();
  });

  dom.btnRestartPause.addEventListener('click', () => {
    audio.unlock();
    audio.setPaused(false);
    audio.playUiClick();
    game.startNewRun();
  });

  dom.btnRetry.addEventListener('click', () => {
    audio.unlock();
    audio.playUiClick();
    game.startNewRun();
  });

  dom.btnCopyResult.addEventListener('click', async () => {
    if (!lastRunSummary) return;
    audio.playUiClick();
    const utcDate = getUtcDateString();
    const shareText = formatShareResult({
      mode: lastRunSummary.mode,
      modeLabel: t(lang, `mode_${lastRunSummary.mode}`),
      score: lastRunSummary.score,
      maxCombo: lastRunSummary.maxCombo,
      dailyDate: utcDate,
      claimedMedals:
        saveData.dailyProgress.date === utcDate ? saveData.dailyProgress.claimedMedals : [],
    });
    const ok = await copyTextToClipboard(shareText);
    if (ok) {
      dom.btnCopyResult.textContent = t(lang, 'copied');
      if (copyResetTimeoutId !== null) clearTimeout(copyResetTimeoutId);
      copyResetTimeoutId = setTimeout(() => {
        dom.btnCopyResult.textContent = t(lang, 'copyResult');
        copyResetTimeoutId = null;
      }, 1800);
    }
  });

  dom.btnHangarStart.addEventListener('click', openHangar);
  dom.btnHangarGameOver.addEventListener('click', openHangar);
  dom.btnHangarClose.addEventListener('click', closeHangar);

  dom.btnSettingsStart.addEventListener('click', openSettings);
  dom.btnSettingsStartLabel.addEventListener('click', openSettings);
  dom.btnSettingsPause.addEventListener('click', openSettings);
  dom.btnSettingsClose.addEventListener('click', closeSettings);

  // Settings modal handlers.
  dom.setMusic.addEventListener('click', () => {
    audio.unlock();
    saveData.settings.musicEnabled = !saveData.settings.musicEnabled;
    applySettingsToEngines();
    renderSettingsControls();
    audio.playUiClick();
    sdk.saveData(saveData);
  });

  dom.setSfx.addEventListener('click', () => {
    audio.unlock();
    saveData.settings.sfxEnabled = !saveData.settings.sfxEnabled;
    applySettingsToEngines();
    renderSettingsControls();
    audio.playUiClick();
    sdk.saveData(saveData);
  });

  dom.setMotion.addEventListener('click', () => {
    audio.unlock();
    saveData.reducedMotion = !saveData.reducedMotion;
    applySettingsToEngines();
    renderSettingsControls();
    audio.playUiClick();
    sdk.saveData(saveData);
  });

  dom.setTouchSens.addEventListener('click', () => {
    audio.unlock();
    saveData.settings.touchSensitivity =
      saveData.settings.touchSensitivity === 'fast' ? 'normal' : 'fast';
    applySettingsToEngines();
    renderSettingsControls();
    audio.playUiClick();
    sdk.saveData(saveData);
  });

  dom.setCursorFollow.addEventListener('click', () => {
    audio.unlock();
    saveData.settings.cursorFollow = !saveData.settings.cursorFollow;
    applySettingsToEngines();
    renderSettingsControls();
    audio.playUiClick();
    sdk.saveData(saveData);
  });

  dom.setLanguage.addEventListener('change', () => {
    audio.unlock();
    audio.playUiClick();
    saveData.settings.languageOverride = dom.setLanguage.value;
    applyLocalization();
    sdk.saveData(saveData);
  });

  // Render first frame immediately so firstFrameReady() fires well under 5s.
  syncStartStats();
  updateOverlays(GAME_STATES.MENU);
  game.startLoop();

  // Load persisted stats & Playables language in parallel, then signal gameReady().
  const [loadedData, resolvedLang] = await Promise.all([sdk.loadData(), sdk.getLanguage()]);
  detectedLang = resolvedLang;
  saveData = loadedData;

  if (saveData.reducedMotion === null) {
    saveData.reducedMotion = detectSystemReducedMotion();
  }

  game.setTheme(saveData.selectedTheme);
  game.setSkin(saveData.selectedSkin);
  applySettingsToEngines();
  applyLocalization();
  syncStartStats();
  sdk.gameReady();
}

bootstrap();
