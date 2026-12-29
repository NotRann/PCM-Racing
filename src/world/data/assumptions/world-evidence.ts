import type { Assumption, Evidenced, EvidenceStatus } from './assumption-schema';

/** Evidence for one stretch of a road, as the game shows it. */
export interface StretchEvidence {
  from: number;
  to: number;
  lanes: Evidenced<number | null>;
}

/** What is known about one road. Ids are those of the research records and never change. */
export interface RoadEvidence {
  id: string;
  name: string;
  use: 'drivable' | 'closed' | 'scenery';
  line: Evidenced<string>;
  direction: Evidenced<string | null>;
  stretches: StretchEvidence[];
  height: Evidenced<string>;
  clearance: Evidenced<number | null>;
  /** Largest distance that the builder moved the map line, metres. */
  moved: number;
}

/** Travels with a compiled world, so the game can always say what it stands on. */
export interface WorldEvidence {
  roads: RoadEvidence[];
  assumptions: Assumption[];
  /** Turns that may be driven, and those that stay closed. */
  turns: { confirmed: string[]; closed: string[] };
}

const ORDER: EvidenceStatus[] = [
  'VERIFIED',
  'HIGH_CONFIDENCE',
  'ESTIMATED',
  'ASSUMED',
  'PLACEHOLDER',
  'UNKNOWN',
];

/** The weakest of several statuses: a whole is never better known than its parts. */
export const weakest = (list: readonly EvidenceStatus[]): EvidenceStatus =>
  list.reduce<EvidenceStatus>((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), 'VERIFIED');

export function stretchAt(road: RoadEvidence, station: number): StretchEvidence | null {
  return road.stretches.find((s) => station >= s.from && station <= s.to) ?? null;
}
