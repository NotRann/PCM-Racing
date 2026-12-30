/** What people do at a place where they do not walk. */
export type SpotKind = 'stand' | 'phone' | 'wait' | 'cook' | 'sit';

/**
 * Where a region's street life goes on, in world coordinates. The region builds it; the game only
 * knows how to walk, stand and drive along it.
 */
export interface LifeData {
  /** Lines people walk along: x, y, z triples. */
  walks: { path: number[] }[];
  /** x, y, z and heading of people who stay. */
  spots: { kind: SpotKind; at: [number, number, number, number] }[];
  /** Closed lines for vehicles on streets the player cannot reach, m/s. */
  rides: { path: number[]; speed: number }[];
}

export const NO_LIFE: LifeData = { walks: [], spots: [], rides: [] };
