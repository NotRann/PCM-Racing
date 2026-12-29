import type { Point } from './area';

/** Building research records (work package 8). Research only; the game never loads these. */
export const CATEGORIES = [
  'Residential low-rise',
  'Residential mid-rise',
  'Residential high-rise',
  'Residential, floors unknown',
  'Shophouse',
  'Commercial building',
  'Office tower',
  'Hotel',
  'Shopping or retail complex',
  'Institutional building',
  'Industrial or warehouse',
  'Parking structure',
  'Religious or cultural building',
  'Utility or infrastructure building',
  'Open roof or carport',
  'Unknown / unclassified',
] as const;
export type Category = (typeof CATEGORIES)[number];
export const CONFIDENCE = ['VERIFIED', 'HIGH CONFIDENCE', 'ESTIMATED', 'UNKNOWN'] as const;
export type Label = (typeof CONFIDENCE)[number];
export type Zone = 'inside' | 'context' | 'skyline';
export const MASSING = ['Low-rise', 'Mid-rise', 'High-rise', 'Very tall', 'Unknown'] as const;
export type Massing = (typeof MASSING)[number];

export interface Fact<T> {
  value: T | null;
  confidence: Label;
  references: string[];
  method: string | null;
}
export interface HeightFact extends Fact<number> {
  unit: 'm';
  /** Roof above the building's own ground. Never an elevation. */
  measures: 'height above own ground';
  low: number | null;
  high: number | null;
  kind: 'published' | 'from floors' | null;
}
export interface BuildingFacts {
  floors: Fact<number>;
  height: HeightFact;
  roofType: Fact<string>;
  materials: Fact<string[]>;
  built: Fact<number>;
  pictures: string[];
  conflicts: string[];
  questions: string[];
}
export interface BuildingFeature {
  type: 'Feature';
  id: string;
  properties: {
    osm: string;
    zone: Zone;
    name: string | null;
    category: Category;
    categoryConfidence: Label;
    categoryBasis: string;
    massing: Massing;
    lat: number;
    lon: number;
    footprint: number | null;
    distance: number;
    references: string[];
  };
  geometry:
    | { type: 'Polygon'; coordinates: [number, number][][] }
    | { type: 'Point'; coordinates: [number, number] };
}
export interface BuildingFile {
  type: 'FeatureCollection';
  crs: string;
  boundary: string;
  attribution: string;
  features: BuildingFeature[];
}
export interface MetadataFile {
  note: string;
  storeyHeights: Record<string, { typical: number; low: number; high: number }>;
  /** What every building has unless `buildings` says otherwise. */
  defaults: BuildingFacts;
  buildings: Record<string, Partial<BuildingFacts>>;
}
export interface RoadsideRecord {
  id: string;
  osm: string | null;
  kind: string;
  name: string | null;
  position: { lat: number; lon: number } | null;
  length: number | null;
  road: string | null;
  confidence: Label;
  references: string[];
  note: string | null;
}
export interface BuildingRelation {
  id: string;
  key: string;
  building: string;
  kind: 'mapped beneath' | 'close beside' | 'beside' | 'near ramp end';
  structure: string;
  road: string | null;
  /** From the outline to the mapped centre line. Deck width is unknown, so this is not a gap. */
  metresToCentreLine: number;
  confidence: Label;
}
export interface RelationFile {
  note: string;
  references: string[];
  relations: BuildingRelation[];
  railCrossings: {
    rail: string;
    name: string | null;
    railLayer: string | null;
    railway: string;
    road: string;
    roadWay: string;
    roadLayer: number | null;
  }[];
  corridors: { road: string; from: number; to: number; metres: number }[];
  views: {
    road: string;
    at: number;
    heading: number;
    landmarks: { building: string; name: string; metres: number; offAxis: number }[];
  }[];
}

export const massingOf = (floors: number | null): Massing =>
  floors === null
    ? 'Unknown'
    : floors <= 4
      ? 'Low-rise'
      : floors <= 12
        ? 'Mid-rise'
        : floors <= 29
          ? 'High-rise'
          : 'Very tall';

const crosses = (a: Point, b: Point, c: Point, d: Point) => {
  const s = (p: Point, q: Point, r: Point) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};
const toSegment = (p: Point, a: Point, b: Point) => {
  const d2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / d2),
  );
  return Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]));
};
/** Shortest distance between two lines; zero when they cross. */
export function lineDistance(one: Point[], two: Point[]): number {
  let best = Infinity;
  for (let i = 1; i < one.length; i++) {
    for (let j = 1; j < two.length; j++) {
      const [a, b, c, d] = [one[i - 1], one[i], two[j - 1], two[j]];
      if (crosses(a, b, c, d)) return 0;
      best = Math.min(
        best,
        toSegment(a, c, d),
        toSegment(b, c, d),
        toSegment(c, a, b),
        toSegment(d, a, b),
      );
    }
  }
  return best;
}

interface Tags {
  [key: string]: string;
}
/** Category from the map tags only. Nothing is guessed from the outline. */
export function categorise(
  t: Tags,
  name: string,
  floors: number | null,
): { category: Category; basis: string } {
  const by = (category: Category, basis: string) => ({ category, basis });
  const b = t.building;
  const shop = t.shop ?? '';
  if (/อาคารจอดรถ|parking/i.test(name) || t.amenity === 'parking' || b === 'parking')
    return by('Parking structure', 'Name or parking tag');
  if (t.tourism === 'hotel' || t.tourism === 'hostel' || b === 'hotel')
    return by('Hotel', 'Tourism tag');
  if (
    ['temple', 'mosque', 'church', 'shrine'].includes(b) ||
    t.amenity === 'place_of_worship' ||
    /หอพระ/.test(name)
  )
    return by('Religious or cultural building', 'Building or amenity tag');
  if (/^(โรง(ซ่อม|หล่อ|กลึง|กระสวน|เหล็ก|เก็บ)|อาคาร(โรง|รถจักร|คลัง|ศูนย์ซ่อม))/.test(name))
    return by('Industrial or warehouse', 'Railway workshop name in OSM');
  if (['industrial', 'warehouse'].includes(b)) return by('Industrial or warehouse', 'Building tag');
  if (b === 'train_station') return by('Utility or infrastructure building', 'Building tag');
  if (
    ['school', 'university', 'college', 'kindergarten', 'hospital', 'government'].includes(b) ||
    t.office === 'government' ||
    /^(school|university|college|hospital|townhall|sport_school|social_centre|social_facility|police|fire_station)$/.test(
      t.amenity ?? '',
    )
  )
    return by('Institutional building', 'Building, office or amenity tag');
  if (/mall|department_store|supermarket/.test(shop) || b === 'mall')
    return by('Shopping or retail complex', 'Shop tag');
  if (b === 'office' || (t.office && t.office !== 'religion'))
    return floors !== null && floors >= 13
      ? by('Office tower', 'Office tag and floor count')
      : by('Commercial building', 'Office tag; floors low or unknown');
  if (['apartments', 'residential', 'Condo', 'dormitory'].includes(b) || t.tourism === 'apartment')
    return by(
      floors === null
        ? 'Residential, floors unknown'
        : floors <= 4
          ? 'Residential low-rise'
          : floors <= 12
            ? 'Residential mid-rise'
            : 'Residential high-rise',
      'Building tag',
    );
  if (['house', 'detached', 'semidetached_house', 'terrace'].includes(b))
    return floors === null
      ? by('Residential, floors unknown', 'Building tag')
      : by(floors <= 4 ? 'Residential low-rise' : 'Residential mid-rise', 'Building tag');
  if (['roof', 'carport', 'pavilion'].includes(b))
    return by('Open roof or carport', 'Building tag');
  if (
    ['commercial', 'retail', 'kiosk'].includes(b) ||
    shop ||
    /^(restaurant|cafe|fast_food|bar|bank|post_office|clinic|doctors|dentist|pharmacy|fuel)$/.test(
      t.amenity ?? '',
    )
  )
    return by('Commercial building', 'Building, shop or amenity tag');
  return by('Unknown / unclassified', 'OSM says only that a building is there');
}
