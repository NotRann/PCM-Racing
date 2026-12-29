import { readFileSync, readdirSync } from 'node:fs';

/**
 * The owner excluded the EXAT expressway layer from the project (DEC-BKK-DDM-005). Its records stay
 * as history. This file holds the marker they carry and the checks that keep them out of use.
 */
export const EXCLUDED_MARK = 'EXCLUDED FROM PROJECT USE';
export const EXCLUSION_DECISION = 'DEC-BKK-DDM-005';
export const EXCLUDED_BANNER = `> **${EXCLUDED_MARK}.** This page rests on the EXAT expressway layer, which the owner excluded on 2026-12-29 (\`${EXCLUSION_DECISION}\`). It is kept as research history only. No position, height, clearance or gate result below may be used. Current records: [the 12 roads](BANGKOK_PROTOTYPE_01_INTEGRATED_ROADS.md).`;
const REGISTRY = 'references/audit/BKK-DDM-EXCLUDED-SOURCES.json';

export interface ExclusionFile {
  title: string;
  decision: string;
  mark: string;
  sources: { reference: string; reason: string; prohibited: string[] }[];
  records: { file: string; holds: string }[];
  documents: { file: string }[];
  current: string[];
}
const read = (root: URL, path: string) => readFileSync(new URL(path, root), 'utf8');
export const loadExclusion = (root: URL) => JSON.parse(read(root, REGISTRY)) as ExclusionFile;

/** Scripts that read the raw layer may only repeat history, never make new figures. */
export function historyOnly(): void {
  if (!process.argv.includes('--repeat-history'))
    throw new Error(
      `The EXAT layer is ${EXCLUDED_MARK} (${EXCLUSION_DECISION}). This script stays to show how an old record was made.`,
    );
}

/** Returns every place where the exclusion is not kept; an empty list means that it is. */
export function exclusionProblems(
  x: ExclusionFile,
  files: Map<string, string>,
  decisions: { id: string }[],
): string[] {
  const out: string[] = [];
  const get = (path: string) => {
    const text = files.get(path);
    if (text === undefined) out.push(`${path}: listed, but missing. History may not be deleted`);
    return text ?? '';
  };
  if (!decisions.some((d) => d.id === x.decision)) out.push(`no decision ${x.decision}`);
  if (!x.sources.length) out.push('no source is excluded');
  const marked = `"projectUse": "${EXCLUDED_MARK}"`;
  for (const r of x.records)
    if (!get(r.file).includes(marked)) out.push(`${r.file}: not marked ${EXCLUDED_MARK}`);
  for (const d of x.documents)
    if (!get(d.file).includes(EXCLUDED_MARK)) out.push(`${d.file}: not marked ${EXCLUDED_MARK}`);
  for (const s of x.sources) {
    const path = `references/ref/${s.reference}.json`;
    if (!get(path).includes(marked)) out.push(`${path}: not marked ${EXCLUDED_MARK}`);
    for (const path of x.current)
      if (get(path).includes(s.reference)) out.push(`${path}: uses ${s.reference}`);
    // A record that names the source must be history or the register of the exclusion itself.
    const talk = /audit\/BKK-DDM-(EXCLUDED-SOURCES|CROSS-PACKAGE-ISSUES|EVIDENCE-GAPS|DECISIONS)/;
    const listed = new Set(x.records.map((r) => r.file));
    for (const [path, text] of files)
      if (path.startsWith('references/') && text.includes(s.reference))
        if (!listed.has(path) && !path.includes(s.reference) && !talk.test(path))
          out.push(`${path}: names ${s.reference}, but is not listed as history`);
  }
  for (const path of x.current)
    if (get(path).includes(marked)) out.push(`${path}: both current and excluded`);
  return out;
}

/** Every text file under references/ and docs/, by path from the project root. */
export function loadTexts(root: URL): Map<string, string> {
  const out = new Map<string, string>();
  for (const dir of ['references/', 'docs/'])
    for (const f of readdirSync(new URL(dir, root), { recursive: true })) {
      const path = `${dir}${String(f).replaceAll('\\', '/')}`;
      if (/\.(geo)?json$|\.md$|\.svg$/.test(path)) out.set(path, read(root, path));
    }
  return out;
}
