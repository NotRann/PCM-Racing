import { readFileSync, readdirSync } from 'node:fs';
import { loadTraffic } from './traffic';

/** Work package 10: readiness records, their checks, and links to every other package. */

export const CONFIDENCE = ['VERIFIED', 'HIGH CONFIDENCE', 'ESTIMATED', 'UNKNOWN'];
export const ROAD_STATUS = ['READY', 'CONDITIONAL', 'BLOCKED'];
export const ZONE_STATUS = ['READY', 'CONDITIONAL', 'CONDITIONAL IN PART', 'BLOCKED'];
export const RESEARCH = ['COMPLETED', 'PARTIALLY COMPLETED', 'CLOSED WITHOUT DATA'];
export const GATE = ['PASS', 'CONDITIONAL PASS', 'FAIL'];
export const LEVELS = ['green', 'yellow', 'red', 'grey'];
export const CELLS = {
  geographic: 'Geography',
  alignment: 'Alignment',
  connections: 'Connections',
  vertical: 'Heights',
  buildings: 'Buildings',
  groundLevel: 'Street views',
  standards: 'Standards',
} as const;

export interface Observation {
  id: string;
  reference: string;
  at: number;
  clock: string | null;
  connections: string[];
  text: string;
}
export interface Turn {
  id: string;
  connection: string;
  from: string;
  to: string;
  status: string;
  confidence: string;
  observations: string[];
  references: string[];
  note: string | null;
}
export interface MovementRecord {
  id: string;
  junction: string;
  from: string;
  to: string;
  turns: string[];
  roads: string[];
  status: string;
  confidence: string;
  drive: string | null;
  note: string | null;
}
export interface Zone {
  id: string;
  name: string;
  extent: string;
  roads: string[];
  packages: number[];
  evidence: string[];
  cells: Record<keyof typeof CELLS, { level: string; why: string }>;
  confidence: string;
  status: string;
  known: string;
  missing: string;
  blockers: string[];
  nextAction: string;
}
export interface RoadReadiness {
  id: string;
  zone: string;
  feature: string;
  name: string | null;
  metres: number;
  packages: number[];
  evidence: string[];
  properties: Record<string, string>;
  confidence: string;
  /** The position check, UNKNOWN since its source was excluded, and the lanes counted on video. */
  position: string;
  lanes: { confidence: string; summary: string } | null;
  status: string;
  firstVersion: string;
  blockers: string[];
  nextAction: string;
}
/** One ruling of the project owner. It settles a choice; it is never evidence. */
export interface Decision {
  id: string;
  topic: string;
  by: string;
  role: string;
  date: string;
  decision: string;
  limits: string;
  records: string[];
  closes: string[];
}
export interface WorksSite {
  road: string;
  place: string;
  show: boolean;
  evidence: string[];
  references: string[];
  why: string;
  limit: string;
}
export interface Gate {
  id: string;
  name: string;
  result: string;
  requirements: { text: string; met: string; why: string }[];
  issues: string[];
  gaps: string[];
}
export interface Gap {
  id: string;
  feature: string;
  description: string;
  missingEvidence: string;
  importance: string;
  packages: number[];
  blocks: boolean;
  resolution: string;
  issues: string[];
  neededFor: string;
  status: string;
  resolvedBy?: string;
}
export interface Issue {
  id: string;
  packages: number[];
  records: string[];
  description: string;
  severity: string;
  evidence: string;
  originalValue: string;
  conflictingValue: string;
  proposedResolution: string;
  requiredAction: string;
  blocks: boolean;
  status: string;
  resolvedBy?: string;
}
export interface AuditData {
  movements: {
    reviewer: { by: string; date: string; decision: string; scope: string } | null;
    criterion: string;
    observations: Observation[];
    turns: Turn[];
    movements: MovementRecord[];
  };
  readiness: {
    audited: string;
    recommendation: {
      outcome: number;
      title: string;
      summary: string;
      limitedArea: { roads: string[]; metres: number; needs: string[] };
    };
    packages: {
      number: number;
      name: string;
      research: string;
      evidence: string;
      finding: string;
    }[];
    gates: Gate[];
    zones: Zone[];
    features: RoadReadiness[];
    ready: { name: string; use?: string; features: string[]; why: string }[];
    conditional: {
      name: string;
      features: string[];
      known: string;
      estimated: string;
      unknown: string;
      acceptable: string;
      replace: string;
    }[];
    blocked: { name: string; features: string[]; why: string; gaps: string[] }[];
  };
  gaps: { gaps: Gap[] };
  issues: { issues: Issue[] };
  decisions: { worldYear: number; decisions: Decision[]; orangeLineWorks: WorksSite[] };
  lines: {
    features: {
      id: string;
      properties: { zone: string; role: string };
      geometry: { coordinates: [number, number][] };
    }[];
  };
}

export interface RoadRecord {
  id: string;
  role: string;
  properties: Record<string, { value: unknown; confidence: string }>;
}
interface Reference {
  id: string;
  type: string;
  published?: string;
  licence: { commercialUse: boolean };
}
interface Connection {
  id: string;
  arriving: string[];
  leaving: string[];
  doubts: string[];
}
/** What the other packages say, read straight from their files. */
export interface Context {
  ids: Map<string, number>;
  roads: RoadRecord[];
  references: Reference[];
  connections: Connection[];
  boundary: {
    status: string;
    geometry?: string;
    review: { by: string | null; date: string | null };
  };
  estimated: Set<string>;
  permissionNeeded: Set<string>;
  positions: Map<string, string>;
  lanes: Map<string, { confidence: string; summary: string }>;
}

const readJson = <T>(root: URL, path: string) =>
  JSON.parse(readFileSync(new URL(path, root), 'utf8')) as T;
const DIR = 'references/audit/BKK-DDM-';

export const loadAudit = (root: URL): AuditData => ({
  movements: readJson(root, `${DIR}MOVEMENTS.json`),
  readiness: readJson(root, `${DIR}READINESS.json`),
  gaps: readJson(root, `${DIR}EVIDENCE-GAPS.json`),
  issues: readJson(root, `${DIR}CROSS-PACKAGE-ISSUES.json`),
  decisions: readJson(root, `${DIR}DECISIONS.json`),
  lines: readJson(root, `${DIR}ROAD-LINES.geojson`),
});

/** Files of other packages; a road or movement may be named again there without being redefined. */
export function loadContext(root: URL): Context {
  const files = readdirSync(new URL('references/', root), { recursive: true })
    .map((f) => String(f).replaceAll('\\', '/'))
    .filter((f) => /\.(geo)?json$/.test(f));
  const ids = new Map<string, number>();
  for (const file of files) {
    // Ramp lists and drawn lines repeat road ids on purpose.
    const repeats = file.endsWith('ROAD-LINES.geojson');
    const walk = (value: unknown, key: string) => {
      if (Array.isArray(value)) for (const v of value) walk(v, key);
      else if (value && typeof value === 'object') {
        const { id } = value as { id?: unknown };
        if (typeof id === 'string' && !repeats) {
          const again = id.startsWith('LOC-') && !file.startsWith('loc/');
          ids.set(id, (ids.get(id) ?? 0) + (again ? 0 : 1));
        }
        for (const [k, v] of Object.entries(value)) walk(v, k);
      }
    };
    walk(readJson(root, `references/${file}`), '');
  }
  const each = <T>(folder: string) =>
    files
      .filter((f) => f.startsWith(folder))
      .sort()
      .map((f) => readJson<T>(root, `references/${f}`));
  const area = readJson<{ features: { properties: Context['boundary'] }[] }>(
    root,
    'references/areas/BKK-DDM-BOUNDARY-02.geojson',
  );
  const { signs, markings, signals, equipment, expressway } = loadTraffic(root);
  const devices = [
    ...signs.items,
    ...markings.items,
    ...signals.items,
    ...equipment.items,
    ...expressway.items,
  ];
  return {
    ids,
    roads: each<RoadRecord>('loc/'),
    references: each<Reference>('ref/'),
    connections: readJson<{ connections: Connection[] }>(
      root,
      'references/connections/BKK-DDM-CONNECTIONS.json',
    ).connections,
    boundary: area.features[0].properties,
    estimated: new Set(
      readJson<{ roads: { id: string }[] }>(
        root,
        'references/elevation/BKK-DDM-ESTIMATED-PROFILE.json',
      ).roads.map((r) => r.id),
    ),
    positions: new Map(
      // The comparison behind these levels is excluded from use, so none of them counts any more.
      readJson<{ roads: { road: string }[] }>(
        root,
        'references/verification/BKK-DDM-POSITION-VERIFICATION.json',
      ).roads.map((r) => [r.road, 'UNKNOWN']),
    ),
    // Package 10.3 continues the lane list of 10.2; the later record counts.
    lanes: new Map(
      ['OBSERVATIONS', 'SEGMENTS'].flatMap((f) =>
        readJson<{ roads: { road: string; confidence: string; summary: string }[] }>(
          root,
          `references/verification/BKK-DDM-LANE-${f}.json`,
        ).roads.map((r) => [r.road, r] as const),
      ),
    ),
    permissionNeeded: new Set(
      devices.filter((i) => i.artwork === 'PERMISSION_REQUIRED').map((i) => i.id),
    ),
  };
}

const LEVEL: Record<string, string> = {
  verified: 'VERIFIED',
  high: 'HIGH CONFIDENCE',
  estimated: 'ESTIMATED',
  unknown: 'UNKNOWN',
};
const MAX_AGE_MONTHS = 24;
const months = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
const blank = (v: unknown) => typeof v !== 'string' || v.trim() === '';

/** Returns every problem found; an empty list means the audit agrees with the other packages. */
export function auditProblems(data: AuditData, context: Context): string[] {
  const out: string[] = [];
  const { movements, readiness } = data;
  const gaps = new Map(data.gaps.gaps.map((g) => [g.id, g]));
  const need = (where: string, ids: string[]) => {
    for (const id of ids)
      if (/^[A-Z]+-[A-Z-]+-?\d+$/.test(id) && !context.ids.has(id))
        out.push(`${where}: unknown id ${id}`);
  };
  const filled = (where: string, record: object, keys: string[]) => {
    for (const k of keys)
      if (blank((record as Record<string, unknown>)[k])) out.push(`${where}: missing ${k}`);
  };
  for (const [id, n] of context.ids) if (n > 1) out.push(`${id}: defined ${n} times`);

  const needGaps = (where: string, ids: string[]) => {
    for (const id of ids)
      if (!gaps.has(id)) out.push(`${where}: unknown gap ${id}`);
      else if (gaps.get(id)!.status !== 'open') out.push(`${where}: gap ${id} is resolved`);
  };

  // Movements: a confirmation must rest on dated video, never on the map alone.
  const refs = new Map(context.references.map((r) => [r.id, r]));
  const observed = new Map(movements.observations.map((o) => [o.id, o]));
  for (const o of movements.observations) {
    need(o.id, [o.reference, ...o.connections]);
    if (refs.get(o.reference)?.type !== 'video') out.push(`${o.id}: not from a video`);
    if (blank(o.text)) out.push(`${o.id}: no text`);
  }
  const recent = (id: string) => {
    const published = refs.get(id)?.published;
    return !!published && months(readiness.audited) - months(published) <= MAX_AGE_MONTHS;
  };
  const turns = new Map(movements.turns.map((t) => [t.id, t]));
  const key = (c: string, a: string, b: string) => `${c} ${a} ${b}`;
  const listed = new Set(movements.turns.map((t) => key(t.connection, t.from, t.to)));
  for (const c of context.connections)
    for (const a of c.arriving)
      for (const b of c.leaving)
        if (!listed.has(key(c.id, a, b))) out.push(`${c.id}: turn ${a} to ${b} is not listed`);
  for (const t of movements.turns) {
    need(t.id, [t.connection, t.from, t.to, ...t.observations, ...t.references]);
    if (!['CONFIRMED', 'REJECTED', 'UNCONFIRMED'].includes(t.status))
      out.push(`${t.id}: invalid status ${t.status}`);
    const seen = t.observations.map((o) => observed.get(o)).filter((o) => o !== undefined);
    if (t.status === 'CONFIRMED') {
      if (!seen.some((o) => o.connections.includes(t.connection) && recent(o.reference)))
        out.push(`${t.id}: confirmed without a recent independent view of ${t.connection}`);
      if (t.confidence !== 'HIGH CONFIDENCE') out.push(`${t.id}: confirmed but ${t.confidence}`);
    } else if (blank(t.note)) out.push(`${t.id}: no reason given`);
    // The signature approves the list as documented; it is not a check on site.
    if (t.confidence === 'VERIFIED') out.push(`${t.id}: a signature cannot make a turn VERIFIED`);
  }
  for (const m of movements.movements) {
    need(m.id, [...m.turns, ...m.roads]);
    if (m.status === 'CONFIRMED') {
      if (!m.drive || !recent(m.drive)) out.push(`${m.id}: confirmed without a recent drive`);
      if (m.turns.some((t) => turns.get(t)?.status !== 'CONFIRMED'))
        out.push(`${m.id}: confirmed over an unconfirmed turn`);
    } else if (blank(m.note)) out.push(`${m.id}: no reason given`);
  }

  // Gaps and issues.
  const importance = ['critical', 'high', 'medium', 'low', 'info'];
  for (const g of data.gaps.gaps) {
    filled(g.id, g, ['feature', 'description', 'missingEvidence', 'resolution']);
    if (!importance.includes(g.importance)) out.push(`${g.id}: invalid importance`);
    if (!g.packages.length) out.push(`${g.id}: no package`);
    if (typeof g.blocks !== 'boolean') out.push(`${g.id}: no blocking status`);
    need(g.id, g.issues);
  }
  for (const i of data.issues.issues) {
    filled(i.id, i, [
      'description',
      'evidence',
      'originalValue',
      'conflictingValue',
      'proposedResolution',
      'requiredAction',
    ]);
    if (!importance.includes(i.severity)) out.push(`${i.id}: invalid severity`);
    if (!i.packages.length || !i.records.length) out.push(`${i.id}: no package or record`);
    need(i.id, i.records);
    if (i.blocks && i.severity === 'low') out.push(`${i.id}: a blocker cannot be low`);
  }

  // Owner decisions.
  const decisions = new Map(data.decisions.decisions.map((d) => [d.id, d]));
  const resolved = (r: { id: string; status: string; resolvedBy?: string }) => {
    if (!['open', 'resolved'].includes(r.status)) out.push(`${r.id}: invalid status`);
    if (r.status === 'resolved' && blank(r.resolvedBy)) out.push(`${r.id}: resolved by nothing`);
    if (r.resolvedBy?.startsWith('DEC-') && !decisions.get(r.resolvedBy)?.closes.includes(r.id))
      out.push(`${r.id}: ${r.resolvedBy} does not close it`);
  };
  for (const g of data.gaps.gaps) {
    resolved(g);
    if (!['first version', 'later'].includes(g.neededFor)) out.push(`${g.id}: needed for what?`);
  }
  for (const i of data.issues.issues) resolved(i);
  for (const d of data.decisions.decisions) {
    filled(d.id, d, ['topic', 'by', 'decision', 'limits']);
    if (!/^\d{4}-\d\d-\d\d$/.test(d.date)) out.push(`${d.id}: no date`);
    need(d.id, [...d.records, ...d.closes]);
  }
  const signed = movements.reviewer && decisions.get(movements.reviewer.decision);
  if (movements.reviewer && signed?.by !== movements.reviewer.by)
    out.push('the movement list is signed without a matching decision');
  for (const w of data.decisions.orangeLineWorks) {
    need(w.road, [w.road, ...w.evidence, ...w.references]);
    const seen = w.references.some((r) =>
      refs.get(r)?.published?.startsWith(String(data.decisions.worldYear)),
    );
    if (w.show && !(seen && w.evidence.length))
      out.push(`${w.road}: works shown without evidence of ${data.decisions.worldYear}`);
  }

  // Packages.
  const numbers = readiness.packages.map((p) => p.number).join();
  if (numbers !== '1,2,3,4,5,6,7,8,9,10') out.push(`packages listed: ${numbers}`);
  for (const p of readiness.packages) {
    if (!RESEARCH.includes(p.research)) out.push(`package ${p.number}: invalid status`);
    if (p.evidence === 'VERIFIED') out.push(`package ${p.number}: nothing is verified yet`);
  }
  const status = (n: number) => readiness.packages.find((p) => p.number === n)?.research;
  if (status(5) !== 'CLOSED WITHOUT DATA') out.push('package 5 produced no data');
  const { review, geometry } = context.boundary;
  if (status(2) === 'COMPLETED' && (!review.by || geometry !== 'verified'))
    out.push('package 2 cannot be complete while the boundary is unsigned or approximate');
  if (movements.turns.some((t) => t.status === 'UNCONFIRMED') && status(3) === 'COMPLETED')
    out.push('package 3 cannot be complete with unconfirmed turns');

  // Roads.
  const roads = new Map(readiness.features.map((f) => [f.feature, f]));
  for (const r of context.roads) {
    const f = roads.get(r.id);
    if (!f) {
      out.push(`${r.id}: no readiness record`);
      continue;
    }
    for (const p of ['existence', 'direction', 'alignment', 'laneCount'])
      if (f.properties[p] !== LEVEL[r.properties[p].confidence])
        out.push(
          `${f.id}: ${p} is ${f.properties[p]}, the record says ${r.properties[p].confidence}`,
        );
    if (f.position !== context.positions.get(r.id))
      out.push(`${f.id}: position ${f.position} disagrees with the position check`);
    const counted = context.lanes.get(r.id);
    if (f.lanes?.confidence !== counted?.confidence || f.lanes?.summary !== counted?.summary)
      out.push(`${f.id}: lanes disagree with the lane count`);
    const street = r.role !== 'expressway' && r.role !== 'ramp';
    const use = street ? 'scenery' : f.status === 'BLOCKED' ? 'closed' : 'drivable';
    if (f.firstVersion !== use)
      out.push(`${f.id}: ${f.firstVersion} in the first version, but it must be ${use}`);
    const height = context.estimated.has(r.id) ? 'ESTIMATED' : 'UNKNOWN';
    if (f.properties.elevation !== height) out.push(`${f.id}: elevation should be ${height}`);
  }
  const touching = (road: string, end: 'from' | 'to') =>
    movements.turns.some((t) => t.status === 'CONFIRMED' && t[end] === road);
  for (const f of readiness.features) {
    need(f.id, [f.zone, f.feature, ...f.evidence]);
    needGaps(f.id, f.blockers);
    if (!ROAD_STATUS.includes(f.status)) out.push(`${f.id}: invalid status`);
    if (!f.evidence.length) out.push(`${f.id}: no evidence`);
    if (blank(f.nextAction)) out.push(`${f.id}: no next action`);
    const open = f.blockers.filter((b) => gaps.get(b)?.blocks);
    if (f.status === 'READY' && open.length) out.push(`${f.id}: ready but blocked by ${open[0]}`);
    if (f.status !== 'READY' && !open.length) out.push(`${f.id}: not ready, but no blocker named`);
    const essential = ['existence', 'direction', 'alignment', 'connections'];
    if (f.status !== 'BLOCKED')
      for (const p of [...essential, 'elevation'])
        if (f.properties[p] === 'UNKNOWN') out.push(`${f.id}: ${p} is UNKNOWN but not blocked`);
    if (f.status === 'READY')
      for (const p of essential)
        if (f.properties[p] === 'ESTIMATED') out.push(`${f.id}: ready with an estimated ${p}`);
    if (f.status === 'READY' && !['VERIFIED', 'HIGH CONFIDENCE'].includes(f.position))
      out.push(`${f.id}: ready without a position check`);
    if (f.status !== 'BLOCKED' && !(touching(f.feature, 'from') && touching(f.feature, 'to')))
      out.push(`${f.id}: no confirmed way in and out`);
  }

  // Zones.
  for (const z of readiness.zones) {
    need(z.id, [...z.roads, ...z.evidence]);
    needGaps(z.id, z.blockers);
    if (!ZONE_STATUS.includes(z.status)) out.push(`${z.id}: invalid status`);
    if (!z.evidence.length || !z.blockers.length) out.push(`${z.id}: no evidence or blocker`);
    for (const c of Object.keys(CELLS)) {
      const cell = z.cells[c as keyof typeof CELLS];
      if (!cell || !LEVELS.includes(cell.level) || blank(cell.why)) out.push(`${z.id}: bad ${c}`);
    }
    const inside = z.roads.map((r) => roads.get(r)?.status);
    if (z.status === 'BLOCKED' && inside.some((s) => s !== 'BLOCKED'))
      out.push(`${z.id}: blocked, but a road in it is not`);
    if (z.status === 'CONDITIONAL' && inside.includes('BLOCKED'))
      out.push(`${z.id}: a road in it is blocked, so it is conditional in part`);
    if (z.status === 'READY' && inside.some((s) => s !== 'READY'))
      out.push(`${z.id}: ready, but a road in it is not`);
    for (const r of z.roads)
      if (roads.get(r)?.zone !== z.id) out.push(`${z.id}: ${r} is filed under another zone`);
  }

  // Gates and the final lists.
  for (const g of readiness.gates) {
    need(g.id, g.issues);
    needGaps(g.id, g.gaps);
    if (!GATE.includes(g.result)) out.push(`${g.id}: invalid result`);
    const met = g.requirements.map((r) => r.met);
    if (g.result === 'PASS' && met.some((m) => m !== 'YES')) out.push(`${g.id}: cannot pass`);
    if (g.result !== 'FAIL' && met.includes('NO')) out.push(`${g.id}: a requirement is not met`);
  }
  if (readiness.gates.map((g) => g.id).join('') !== 'GATE-AGATE-BGATE-CGATE-DGATE-EGATE-F')
    out.push('gates A to F are not all listed');
  for (const list of [readiness.ready, readiness.conditional, readiness.blocked])
    for (const e of list) need(e.name, e.features);
  for (const e of readiness.blocked) {
    needGaps(e.name, e.gaps);
    if (!e.gaps.length) out.push(`${e.name}: no gap named`);
  }
  for (const e of readiness.ready)
    for (const id of e.features) {
      const road = roads.get(id);
      if (road && road.status !== 'READY') out.push(`${e.name}: ${id} is not ready`);
      if (context.permissionNeeded.has(id) && e.use !== 'measurements only')
        out.push(`${e.name}: ${id} needs permission`);
      const ref = refs.get(id);
      if (ref && !ref.licence.commercialUse) out.push(`${e.name}: ${id} is not licensed`);
    }
  for (const e of readiness.conditional)
    for (const id of e.features)
      if (roads.get(id)?.status === 'BLOCKED') out.push(`${e.name}: ${id} is blocked`);
  const failed = readiness.gates.some((g) => g.result === 'FAIL');
  if (failed && readiness.recommendation.outcome === 1)
    out.push('a gate fails, so the project is not ready');
  const area = readiness.features.filter((f) => f.status === 'CONDITIONAL').map((f) => f.feature);
  if (readiness.recommendation.limitedArea.roads.join() !== area.join())
    out.push('the limited area does not match the conditional roads');
  return out;
}
