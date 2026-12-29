/**
 * How far a value may be trusted. Working in the game never raises a status: only new evidence does,
 * and it is recorded in references/ first.
 */
export const EVIDENCE_STATUSES = [
  'VERIFIED',
  'HIGH_CONFIDENCE',
  'ESTIMATED',
  'ASSUMED',
  'PLACEHOLDER',
  'UNKNOWN',
] as const;
export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number];

export type AssumptionTopic =
  'lanes' | 'vertical' | 'alignment' | 'structures' | 'plaza' | 'surroundings' | 'traffic' | 'game';

/** An engineering value chosen because the research has no sufficient evidence for it. */
export interface Assumption {
  /** ASM-001 and so on. Stable: never reused for something else. */
  id: string;
  topic: AssumptionTopic;
  name: string;
  value: number;
  unit: string;
  /** Allowed range for tuning; the build refuses values outside it. */
  range: [min: number, max: number];
  status: Extract<EvidenceStatus, 'ESTIMATED' | 'ASSUMED' | 'PLACEHOLDER'>;
  /** Why this value was chosen. */
  method: string;
  /** What is not known, in the reader's words. */
  uncertainty: string;
  /** Records in references/ that informed the choice, if any. */
  references: string[];
  reviewed: string;
  /** True when a change needs no other value to change with it. */
  independent: boolean;
  /** What to measure or find in order to replace it. */
  replaceWith: string;
}

/** A value used by the game, with where it comes from. The source value itself stays in references/. */
export interface Evidenced<T> {
  value: T;
  unit: string | null;
  status: EvidenceStatus;
  /** Reference records (REF-...) and assumptions (ASM-...) behind the value. */
  sources: string[];
  method: string;
  uncertainty: string;
  reviewed: string;
  independent: boolean;
  notes?: string;
}

/**
 * Returns human-readable problems; empty when the registry may be used. `excluded` lists reference
 * records that may not support anything in the game.
 */
export function validateAssumptions(
  list: readonly Assumption[],
  excluded: readonly string[] = [],
): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const a of list) {
    if (!/^ASM-\d{3}$/.test(a.id)) out.push(`${a.id}: malformed id`);
    if (ids.has(a.id)) out.push(`${a.id}: used twice`);
    ids.add(a.id);
    if (!(a.value >= a.range[0] && a.value <= a.range[1]))
      out.push(`${a.id}: ${a.value} is outside ${a.range.join(' to ')}`);
    if (!['ESTIMATED', 'ASSUMED', 'PLACEHOLDER'].includes(a.status))
      out.push(`${a.id}: an assumption cannot be ${a.status as string}`);
    for (const k of ['name', 'method', 'uncertainty', 'replaceWith'] as const)
      if (!a[k].trim()) out.push(`${a.id}: missing ${k}`);
    if (!/^\d{4}-\d\d-\d\d$/.test(a.reviewed)) out.push(`${a.id}: no review date`);
    if (a.references.some((r) => excluded.includes(r)))
      out.push(`${a.id}: rests on an excluded source`);
  }
  return out;
}

/** Problems with a value that claims evidence; `known` holds valid source ids. */
export function validateEvidenced(
  where: string,
  e: Evidenced<unknown>,
  known: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  if (!EVIDENCE_STATUSES.includes(e.status)) out.push(`${where}: unknown status ${e.status}`);
  if ((e.value === null) !== (e.status === 'UNKNOWN'))
    out.push(`${where}: a missing value must be UNKNOWN, and only that`);
  if (e.status !== 'UNKNOWN' && e.sources.length === 0) out.push(`${where}: no source`);
  for (const s of e.sources) if (!known.has(s)) out.push(`${where}: unknown source ${s}`);
  const assumed = e.sources.some((s) => s.startsWith('ASM-'));
  if (assumed && (e.status === 'VERIFIED' || e.status === 'HIGH_CONFIDENCE'))
    out.push(`${where}: rests on an assumption, so it cannot be ${e.status}`);
  return out;
}
