import { readFileSync } from 'node:fs';
import { loadExclusion, loadTexts, exclusionProblems, type ExclusionFile } from './exclusion';
import type { LaneFile } from './reconciliation';

/** Work package 10.4: toll plaza, lane recheck, second-reader packet and the Chaturathit search. */
export interface PlazaEvidence {
  reference: string;
  at: number;
  url: string;
  published: string;
  recorded: string | null;
  seen: string;
}
export interface Plaza {
  method: string;
  direction: string;
  reuse: string;
  summary: Record<
    | 'approachLanes'
    | 'physicalChannels'
    | 'availableChannels2026'
    | 'closedChannels2026'
    | 'lanesAfterPlaza',
    number
  >;
  segments: {
    id: string;
    kind: string;
    from: number;
    to: number;
    start: string;
    end: string;
    count: number | null;
    confidence: string;
    evidence: PlazaEvidence[];
    limits: string;
  }[];
  channels: {
    channel: number;
    use: string;
    stateIn2026: string;
    basis: string;
    confidence: string;
  }[];
  disagreements: {
    id: string;
    between: string;
    what: string;
    explanation: string;
    resolved: boolean;
  }[];
}
interface Source {
  reference: string;
  at: number;
  url: string;
  published: string;
  recorded?: string | null;
}
export interface SelfReview {
  label: string;
  independent: boolean;
  reader: string;
  method: string;
  limits: string;
  reuse: string;
  reviews: {
    id: string;
    road: string;
    segment: string;
    from: number;
    to: number;
    direction: string;
    laneCount: number | null;
    extra: string | null;
    sources: Source[];
    previous: string;
    rechecked: string;
    changed: boolean;
    confidence: string;
    explanation: string;
  }[];
}
export interface Packet {
  review: {
    status: string;
    decision?: string;
    reader: string | null;
    date: string | null;
    readings: unknown[];
  };
  rules: string[];
  after: string;
  items: {
    id: string;
    road: string;
    segment: string;
    place: string;
    direction: string;
    watch: Source[];
    question: string;
    answer: Record<'lanes' | 'leavingOrJoining' | 'sure' | 'notes', unknown>;
  }[];
}
interface Quantity {
  of: string;
  value: number | null;
  status: string;
  why: string;
}
export interface Chaturathit {
  result: string;
  quantities: Record<string, Quantity>;
  structure: { value: string; confidence: string; references: string[]; why: string };
  mapCheck: { method: string; result: string; consequence: string; limits: string };
  attempt: {
    url: string;
    quantity: string;
    place: string;
    vehicle: string;
    method: string;
    ratios: { at: number; carPixels: number; edgePixels: number; ratio: number }[];
    verdict: string;
    why: string[];
    heightReported: number | null;
  };
  lead: { what: string; url: string; use: string; why: string };
  searches: string[];
  reuse: string;
  evidenceNeeded: string[];
  pictures: {
    id: string;
    reference: string | null;
    url: string;
    captured: string | null;
    published: string | null;
    at: string | null;
    shows: string;
    vehicle: string;
    manufacturerSpecification: string | null;
    plane: string;
    verdict: string;
    why: string;
  }[];
}
export interface Evidence {
  plaza: Plaza;
  review: SelfReview;
  packet: Packet;
  chaturathit: Chaturathit;
  lanes: LaneFile;
  exclusion: ExclusionFile;
  texts: Map<string, string>;
  decisions: { id: string }[];
  references: Map<string, { published?: string | null }>;
}
const LEVELS = ['VERIFIED', 'HIGH CONFIDENCE', 'ESTIMATED', 'UNKNOWN'];

export function loadEvidence(root: URL): Evidence {
  const json = <T>(path: string) => JSON.parse(readFileSync(new URL(path, root), 'utf8')) as T;
  const vf = 'references/verification/BKK-DDM-';
  const texts = loadTexts(root);
  const references = new Map<string, { published?: string | null }>();
  for (const [path, text] of texts)
    if (path.startsWith('references/ref/')) {
      const r = JSON.parse(text) as { id: string; published?: string | null };
      references.set(r.id, r);
    }
  return {
    plaza: json(`${vf}TOLL-PLAZA-LANES.json`),
    review: json(`${vf}LANE-SELF-REVIEW.json`),
    packet: json(`${vf}SECOND-READER-PACKET.json`),
    chaturathit: json('references/elevation/BKK-DDM-CHATURATHIT-HEIGHT.json'),
    lanes: json(`${vf}LANE-SEGMENTS.json`),
    exclusion: loadExclusion(root),
    texts,
    decisions: json<{ decisions: { id: string }[] }>('references/audit/BKK-DDM-DECISIONS.json')
      .decisions,
    references,
  };
}

/** Returns every problem found; an empty list means that the records keep the rules of 10.4. */
export function evidenceProblems(e: Evidence): string[] {
  const out = exclusionProblems(e.exclusion, e.texts, e.decisions);
  const source = (where: string, s: Source) => {
    const ref = e.references.get(s.reference);
    if (!ref) out.push(`${where}: unknown reference ${s.reference}`);
    else if (ref.published !== s.published) out.push(`${where}: wrong date for ${s.reference}`);
    if (!s.url.includes(`t=${s.at}s`)) out.push(`${where}: no timestamp`);
  };

  // Toll plaza: channels, lanes and open channels are different things.
  const { segments, channels, summary } = e.plaza;
  const count = (kind: string) => segments.find((s) => s.kind === kind)?.count;
  const closed = channels.filter((c) => c.stateIn2026 === 'CLOSED').length;
  if (
    count('physical booth channels') !== channels.length ||
    summary.physicalChannels !== channels.length ||
    summary.closedChannels2026 !== closed ||
    count('closed channels in 2026') !== closed ||
    summary.availableChannels2026 !== channels.length - closed ||
    count('available channels in 2026') !== channels.length - closed ||
    summary.approachLanes !== count('approach lanes') ||
    summary.lanesAfterPlaza !== count('lanes after the plaza')
  )
    out.push('toll plaza: the counts do not add up');
  if (channels.some((c, i) => c.channel !== i + 1)) out.push('toll plaza: channels out of order');
  for (const s of segments) {
    if (!LEVELS.includes(s.confidence) || s.confidence === 'VERIFIED')
      out.push(`${s.id}: invalid confidence`);
    if ((s.count === null) !== (s.confidence === 'UNKNOWN'))
      out.push(`${s.id}: a missing count must be UNKNOWN, and only that`);
    if (!s.evidence.length || !s.limits) out.push(`${s.id}: no evidence or limits`);
    for (const v of s.evidence) source(s.id, v);
  }

  // Self-review: complete, in step with the lane list, and never called independent.
  const { review, packet, lanes } = e;
  if (review.independent || !/INTERNAL RECHECK|OWNER SELF-REVIEW/.test(review.label))
    out.push('self-review: may not be called independent');
  const ids = lanes.segments.map((s) => s.id).join();
  if (review.reviews.map((r) => r.segment).join() !== ids)
    out.push('self-review: does not cover every lane segment');
  for (const r of review.reviews) {
    const s = lanes.segments.find((x) => x.id === r.segment);
    if (s && (s.throughLanes !== r.laneCount || s.confidence !== r.confidence))
      out.push(`${r.id}: disagrees with the lane list`);
    if (!r.explanation || !r.previous || !r.rechecked) out.push(`${r.id}: incomplete`);
    if (r.changed === r.explanation.startsWith('Same')) out.push(`${r.id}: change not explained`);
    for (const v of r.sources) source(r.id, v);
  }

  // Packet: blank, and blind to the answers.
  if (packet.items.map((r) => r.segment).join() !== ids)
    out.push('packet: does not cover every lane segment');
  const { status, decision, reader, date, readings } = packet.review;
  const skipped = status === 'SKIPPED BY OWNER';
  if (
    skipped !== (decision !== undefined) ||
    (skipped && !e.decisions.some((d) => d.id === decision))
  )
    out.push('packet: only a decision of the owner may skip the second reading');
  if (
    !['PENDING', 'SKIPPED BY OWNER'].includes(status) ||
    reader !== null ||
    date !== null ||
    readings.length
  )
    out.push('packet: a second reading may not be recorded without a separate person');
  for (const i of packet.items) {
    if (Object.values(i.answer).some((v) => v !== null)) out.push(`${i.id}: already answered`);
    if (
      /\b(\d+|one|two|three|four|five|six|nine|ten) (approach |through |booth )?(lanes?|channels?)\b/i.test(
        `${i.place} ${i.question}`,
      )
    )
      // prettier-ignore
      out.push(`${i.id}: gives the answer away`);
    for (const v of i.watch) source(i.id, v);
  }

  // Chaturathit Road: a number needs a usable picture and a cited vehicle.
  const c = e.chaturathit;
  const usable = c.pictures.filter((p) => p.verdict === 'USABLE');
  for (const p of usable)
    if (!p.manufacturerSpecification || !p.captured)
      out.push(`${p.id}: usable without a vehicle specification or a capture date`);
  for (const [k, q] of Object.entries(c.quantities)) {
    if (q.status === 'VERIFIED') out.push(`${k}: a picture cannot make it VERIFIED`);
    if ((q.value === null) !== (q.status === 'UNKNOWN')) out.push(`${k}: value and status differ`);
    if (q.value !== null && !usable.length) out.push(`${k}: a number without a usable picture`);
    if (!q.why) out.push(`${k}: no reason`);
  }
  const { deckElevation, deckThickness } = c.quantities;
  if (deckElevation.value !== null && deckThickness.value === null)
    out.push('deckElevation: needs a known deck thickness and a reference level');
  if (c.attempt.verdict === 'REJECTED' && c.attempt.heightReported !== null)
    out.push('attempt: rejected, but a height is reported');
  return out;
}
