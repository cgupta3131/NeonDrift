# Neon Drift — YouTube Playables Arcade Game

**Neon Drift** is a self-contained HTML5 Canvas synthwave arcade dodger built for YouTube Playables. Zero external runtime dependencies, procedural Web Audio music and sound effects, responsive portrait mobile and widescreen laptop layouts, 5-language localization (`en`, `es`, `pt`, `hi`, `ja`), and full YouTube Playables SDK (`v1`) integration.

## Controls (Laptop & Mobile)

- **Laptop / Desktop**:
  - Steer with **Cursor-Follow** (move mouse over the corridor — no click-and-hold required), click-and-drag, or `A`/`D` / `←`/`→` keys.
  - Press `Space` or `Shift` to trigger **Phase Dash**.
  - Press `P` or `Esc` to pause; resuming runs a safe `3 → 2 → 1` countdown.
- **Mobile / Touch**:
  - Slide in the bottom thumb-drag strip below the ship so your finger never obscures the craft (switch between **Normal** and **Fast** sensitivity in Settings).
  - Tap the bottom-right **DASH** button, double-tap, or swipe up to trigger **Phase Dash**.
  - Automatic pause on tab switch, app background, or orientation flip.

## Modes & Core Mechanics

- **4 Modes**:
  - **Chill** (`0.85×` score, wider gaps, gentler ramp)
  - **Arcade** (`1.0×` balanced default)
  - **Hyper** (`1.5×` score, tighter & faster patterns)
  - **Daily Run** (deterministic UTC-seeded course identical for every player each day, with Bronze 800 / Silver 2,000 / Gold 4,000 daily orb medals)
- **Active Skill — Phase Dash**: `3.5s` cooldown (`2.9s` with Viper) horizontal burst with `0.22s` invincibility frames and cyan afterimages.
- **NEON FEVER (8× Combo)**: Reaching max 8× combo triggers an expanding shockwave that clears nearby obstacles for bonus points, lights up a golden trail, and boosts passive score rate by `+50%` until the combo resets.
- **Biome Finale — Sentinel Drone**: Triggers every `3,000` points. Survive 3 telegraphed laser volleys to destroy the Sentinel for `+300` bonus points and an orb shower.
- **5 Power-Ups**: **Shield (`S`)**, **Orb Magnet (`M`)**, **Overdrive (`⚡`)**, **Chrono Slow (`⏱`)**, and **Score Surge (`2×`)**.
- **Dynamic Biomes & Ship Perks (Hangar)**:
  - Smoothly cross-fades across *Synthwave Night*, *Solar Overdrive*, *Arctic Pulse*, and *Void Glitch* every `1,500` points, or unlock static themes.
  - 4 procedural ships with passive perks: **Dart** (balanced), **Viper** (`-0.6s` Phase Dash cooldown), **Phantom** (`+28%` wider near-miss radius), and **Nova** (passive mini orb-magnet pull).
- **Retention & Accessibility**: 3 rotating micro-missions, consecutive UTC Daily Play Streak orb bonuses, 1-tap **Copy Result** challenge sharing, and a Settings drawer (`⚙`) with independent **Music** / **SFX** toggles (subordinate to YouTube's master mute), **Reduced Motion**, **Touch Sensitivity**, **Cursor-Follow**, and **Language** override.

## YouTube Playables SDK (`v1`) Integration

- `<script src="https://www.youtube.com/game_api/v1"></script>` is loaded as the first `<script>` tag in `<head>`.
- `ytgame.game.firstFrameReady()` fires on frame 1; `ytgame.game.gameReady()` fires immediately after `loadData()` and `getLanguage()`.
- `ytgame.system.isAudioEnabled()` and `onAudioEnabledChange()` act as the master mute over both Music and SFX.
- `ytgame.system.onPause()` / `onResume()` halt and restore the render loop and AudioContext cleanly without `dt` spikes.
- `ytgame.game.loadData()` / `saveData()` persist per-mode bests, Daily Run medals, streak, unlocks, missions, and settings (falling back to `localStorage` outside Playables).
- `ytgame.engagement.sendScore()` reports the floored All-Time Best on game over.

## Local Playtesting & Packaging

Serve over HTTP (required for ES Modules):

```bash
cd /usr/local/google/home/chgupta/youtube_playable_game
python3 -m http.server 8080
```

- **Direct play**: `http://localhost:8080`
- **Local Playables SDK Harness**: `http://localhost:8080/dev/sdk_harness.html` (excluded from release `.zip`)

Run verification and build the Playables Developer Portal bundle:

```bash
node --check src/*.js
node tests/sdk_and_compliance.test.mjs
bash scripts/package.sh
```

Upload `dist/neon_drift_playable.zip` in the YouTube Playables Developer Portal after verifying in the YouTube Playables Test Suite.
