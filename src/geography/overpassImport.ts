import type { GeoPoint } from './transverseMercator';

/**
 * Imports OpenStreetMap road ways (Overpass JSON, `out tags geom`) as *source* features.
 *
 * Nothing is guessed: attributes missing from OSM are listed in `gaps` and must be resolved from
 * another reference before a road can be compiled. OSM `layer` is an ordering, not an elevation.
 */
export interface SourceRoadFeature {
  source: 'openstreetmap';
  sourceId: string;
  geometry: GeoPoint[];
  highway: string;
  name?: string;
  nameEn?: string;
  ref?: string;
  oneway: 'forward' | 'backward' | 'no' | 'unknown';
  lanes?: number;
  layer?: number;
  bridge: boolean;
  tunnel: boolean;
  /** Original tags, kept unmodified for review. */
  tags: Record<string, string>;
  gaps: SourceGap[];
}

export type SourceGap = 'elevation' | 'lanes' | 'oneway' | 'lane-widths' | 'layer';

export interface ImportResult {
  features: SourceRoadFeature[];
  skipped: { id: string; reason: string }[];
  attribution: string;
}

interface OverpassElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
  geometry?: ({ lat: number; lon: number } | null)[];
}

const isPositiveInteger = (v: string | undefined): v is string => /^[1-9]\d*$/.test(v ?? '');

function parseOneway(tags: Record<string, string>): SourceRoadFeature['oneway'] {
  if (tags.oneway === 'yes' || tags.oneway === '1' || tags.oneway === 'true') return 'forward';
  if (tags.oneway === '-1' || tags.oneway === 'reverse') return 'backward';
  if (tags.oneway === 'no') return 'no';
  // OSM documents motorways and roundabouts as implicitly one-way.
  if (tags.highway === 'motorway' || tags.junction === 'roundabout') return 'forward';
  return 'unknown';
}

export function importOverpassRoads(json: unknown): ImportResult {
  const elements = (json as { elements?: unknown } | null)?.elements;
  if (!Array.isArray(elements)) throw new TypeError('Not an Overpass JSON response: no elements');
  const features: SourceRoadFeature[] = [];
  const skipped: ImportResult['skipped'] = [];

  for (const el of elements as OverpassElement[]) {
    if (el.type !== 'way' || !el.tags?.highway) continue;
    const id = `way/${el.id}`;
    if (!el.geometry || el.geometry.length < 2 || el.geometry.some((p) => p === null)) {
      skipped.push({ id, reason: 'missing or clipped geometry' });
      continue;
    }
    const tags = el.tags;
    const oneway = parseOneway(tags);
    const isYes = (v: string | undefined) => v !== undefined && v !== 'no';
    const bridge = isYes(tags.bridge);
    const tunnel = isYes(tags.tunnel);
    const gaps: SourceGap[] = ['elevation'];
    if (!isPositiveInteger(tags.lanes)) gaps.push('lanes');
    if (oneway === 'unknown') gaps.push('oneway');
    if (!tags['width:lanes']) gaps.push('lane-widths');
    if ((bridge || tunnel) && !/^-?\d+$/.test(tags.layer ?? '')) gaps.push('layer');

    features.push({
      source: 'openstreetmap',
      sourceId: id,
      geometry: (el.geometry as { lat: number; lon: number }[]).map(({ lon, lat }) => ({
        lon,
        lat,
      })),
      highway: tags.highway,
      name: tags.name,
      nameEn: tags['name:en'],
      ref: tags.ref,
      oneway,
      lanes: isPositiveInteger(tags.lanes) ? Number(tags.lanes) : undefined,
      layer: /^-?\d+$/.test(tags.layer ?? '') ? Number(tags.layer) : undefined,
      bridge,
      tunnel,
      tags,
      gaps,
    });
  }
  return { features, skipped, attribution: '© OpenStreetMap contributors, ODbL 1.0' };
}
