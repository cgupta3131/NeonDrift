/**
 * Dynamic biomes, unlockable static themes, and procedural ship skins with perks.
 */

export const BIOME_SCORE_STEP = 1500;
const TRANSITION_WINDOW = 320;

export const BIOMES = Object.freeze([
  {
    id: 'synthwave',
    cost: 0,
    bgTop: [5, 6, 20],
    bgHorizon: [22, 10, 46],
    bgBottom: [8, 5, 26],
    grid: [56, 232, 255],
    gridGlow: [255, 59, 154],
    rail: [56, 232, 255],
    shipBody: '#38e8ff',
    shipAccent: '#ff3b9a',
  },
  {
    id: 'solar',
    cost: 40,
    bgTop: [22, 6, 12],
    bgHorizon: [64, 18, 12],
    bgBottom: [26, 9, 6],
    grid: [255, 166, 43],
    gridGlow: [255, 68, 51],
    rail: [255, 190, 59],
    shipBody: '#ffd166',
    shipAccent: '#ff4d4d',
  },
  {
    id: 'arctic',
    cost: 75,
    bgTop: [4, 14, 24],
    bgHorizon: [8, 38, 56],
    bgBottom: [4, 16, 28],
    grid: [120, 245, 255],
    gridGlow: [44, 245, 156],
    rail: [148, 250, 255],
    shipBody: '#a8f9ff',
    shipAccent: '#2cf59c',
  },
  {
    id: 'void',
    cost: 120,
    bgTop: [10, 4, 18],
    bgHorizon: [32, 8, 54],
    bgBottom: [8, 4, 16],
    grid: [182, 109, 255],
    gridGlow: [168, 255, 62],
    rail: [198, 125, 255],
    shipBody: '#d896ff',
    shipAccent: '#a8ff3e',
  },
]);

export const THEME_OPTIONS = Object.freeze([
  { id: 'dynamic', cost: 0 },
  ...BIOMES.map(({ id, cost }) => ({ id, cost })),
]);

export const SHIP_SKINS = Object.freeze([
  {
    id: 'dart',
    cost: 0,
    perkKey: 'perk_dart',
    dashCooldownDelta: 0,
    nearMissMult: 1.0,
    passiveMagnetRadius: 0,
  },
  {
    id: 'viper',
    cost: 35,
    perkKey: 'perk_viper',
    dashCooldownDelta: -0.6,
    nearMissMult: 1.0,
    passiveMagnetRadius: 0,
  },
  {
    id: 'phantom',
    cost: 70,
    perkKey: 'perk_phantom',
    dashCooldownDelta: 0,
    nearMissMult: 1.28,
    passiveMagnetRadius: 0,
  },
  {
    id: 'nova',
    cost: 110,
    perkKey: 'perk_nova',
    dashCooldownDelta: 0,
    nearMissMult: 1.0,
    passiveMagnetRadius: 92,
  },
]);

/**
 * Returns the passive gameplay perk configuration for a ship skin.
 * @param {string} skinId
 */
export function getShipPerk(skinId) {
  return SHIP_SKINS.find((s) => s.id === skinId) || SHIP_SKINS[0];
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgb(c1, c2, t) {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}

function rgbCss(rgb, alpha = 1) {
  if (alpha >= 1) {
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  }
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

/**
 * Resolves active background/grid/ship colors for a theme selection and score.
 * In `dynamic` mode, smoothly cross-fades across all 4 biomes every 1,500 pts.
 *
 * @param {string} themeId
 * @param {number} score
 */
export function resolveActivePalette(themeId, score = 0) {
  const safeScore = Math.max(0, Number(score) || 0);
  if (themeId !== 'dynamic') {
    const fixed = BIOMES.find((b) => b.id === themeId) || BIOMES[0];
    return {
      biomeId: fixed.id,
      bgTop: rgbCss(fixed.bgTop),
      bgHorizon: rgbCss(fixed.bgHorizon),
      bgBottom: rgbCss(fixed.bgBottom),
      gridLine: rgbCss(fixed.grid, 0.22),
      gridGlow: rgbCss(fixed.gridGlow, 0.28),
      rail: rgbCss(fixed.rail, 0.38),
      shipBody: fixed.shipBody,
      shipAccent: fixed.shipAccent,
    };
  }

  const stage = Math.floor(safeScore / BIOME_SCORE_STEP);
  const within = safeScore % BIOME_SCORE_STEP;
  const current = BIOMES[stage % BIOMES.length];
  const next = BIOMES[(stage + 1) % BIOMES.length];

  const fadeStart = BIOME_SCORE_STEP - TRANSITION_WINDOW;
  const t = within > fadeStart ? (within - fadeStart) / TRANSITION_WINDOW : 0;

  return {
    biomeId: current.id,
    bgTop: rgbCss(lerpRgb(current.bgTop, next.bgTop, t)),
    bgHorizon: rgbCss(lerpRgb(current.bgHorizon, next.bgHorizon, t)),
    bgBottom: rgbCss(lerpRgb(current.bgBottom, next.bgBottom, t)),
    gridLine: rgbCss(lerpRgb(current.grid, next.grid, t), 0.22),
    gridGlow: rgbCss(lerpRgb(current.gridGlow, next.gridGlow, t), 0.28),
    rail: rgbCss(lerpRgb(current.rail, next.rail, t), 0.38),
    shipBody: t < 0.5 ? current.shipBody : next.shipBody,
    shipAccent: t < 0.5 ? current.shipAccent : next.shipAccent,
  };
}

/**
 * Attempts to purchase an unlockable theme or ship skin using spendable orbs.
 * Returns updated unlock list and remaining balance if successful, else null.
 *
 * @param {{ catalog: ReadonlyArray<{id: string, cost: number}>, unlocked: string[], balance: number, itemId: string }} params
 */
export function purchaseUnlock({ catalog, unlocked, balance, itemId }) {
  const item = catalog.find((entry) => entry.id === itemId);
  if (!item) {
    return null;
  }
  if (unlocked.includes(itemId)) {
    return { unlocked: [...unlocked], balance, alreadyOwned: true };
  }
  if (balance < item.cost) {
    return null;
  }
  return {
    unlocked: [...unlocked, itemId],
    balance: balance - item.cost,
    alreadyOwned: false,
  };
}
