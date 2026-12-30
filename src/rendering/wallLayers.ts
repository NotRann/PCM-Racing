/** Wall patterns. One tile is WALL_TILE metres wide and high. */
export const WALL_LAYERS = [
  'shop-plaster',
  'shop-grille',
  'balcony',
  'slab-block',
  'ribbon',
  'curtain',
  'corrugated',
  'house',
  'shopfront',
  'roof',
] as const;
export const WALL_TILE = { width: 12.8, height: 13.2 };
/** Deepest recess in the patterns, metres. */
export const WALL_DEPTH = 1.2;
