import { assumption } from './assumption-registry';

/** Names under which the world builder and the game use the assumptions. */
const PARAMETERS = {
  laneWidth: 'ASM-001',
  shoulderLeft: 'ASM-002',
  shoulderRight: 'ASM-003',
  laneTaper: 'ASM-004',
  rampLaneWidth: 'ASM-005',
  lineSmoothing: 'ASM-006',
  edgeGap: 'ASM-007',
  rampSettle: 'ASM-008',
  deckDepth: 'ASM-009',
  minClearHeight: 'ASM-010',
  profileSmoothing: 'ASM-011',
  groundLevel: 'ASM-012',
  maxGrade: 'ASM-013',
  columnSpacing: 'ASM-014',
  columnWidth: 'ASM-015',
  parapetHeight: 'ASM-016',
  channelWidth: 'ASM-017',
  islandLength: 'ASM-018',
  plazaRoof: 'ASM-019',
  railDeckAbove: 'ASM-020',
  buildingHeight: 'ASM-021',
  storeyHeight: 'ASM-022',
  minorStreetWidth: 'ASM-023',
  lampSpacing: 'ASM-024',
  lampHeight: 'ASM-025',
  dashLength: 'ASM-026',
  dashGap: 'ASM-027',
  mainSpeedKph: 'ASM-028',
  rampSpeedKph: 'ASM-029',
  trafficDensity: 'ASM-030',
  sceneryDensity: 'ASM-031',
  facadeDetail: 'ASM-033',
  streetDetail: 'ASM-034',
  plantDetail: 'ASM-036',
  infill: 'ASM-037',
  backdrop: 'ASM-038',
  newDeckLevel: 'ASM-042',
  newLayerStep: 'ASM-043',
  newLaneScale: 'ASM-044',
  newMainLanes: 'ASM-045',
  streetPace: 'ASM-046',
  streetTraffic: 'ASM-048',
  extraLane: 'ASM-049',
} as const;

export type WorldParameterName = keyof typeof PARAMETERS;
export type WorldParameters = Record<WorldParameterName, number>;

export const assumptionIdOf = (name: WorldParameterName): string => PARAMETERS[name];

/**
 * The engineering values in force. `overrides` lets a test or a tuning tool change one value without
 * touching the registry; the same range applies.
 */
export function worldParameters(overrides: Partial<WorldParameters> = {}): WorldParameters {
  const entries = Object.entries(PARAMETERS).map(([name, id]) => {
    const { value, range } = assumption(id);
    const v = overrides[name as WorldParameterName] ?? value;
    if (!(v >= range[0] && v <= range[1]))
      throw new RangeError(`${name} (${id}): ${v} is outside ${range.join(' to ')}`);
    return [name, v];
  });
  return Object.fromEntries(entries) as WorldParameters;
}
