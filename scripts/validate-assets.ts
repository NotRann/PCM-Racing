import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Rights and origin of every file in public/assets, for every region of the game. */
export interface AssetRecord {
  id: string;
  name: string;
  files: { path: string; sha256: string }[];
  creator: string;
  source: string;
  licence: string;
  commercialUse: 'yes' | 'no' | 'unclear';
  modificationAllowed: 'yes' | 'no' | 'unclear';
  redistributionAllowed: 'yes' | 'no' | 'unclear';
  attribution: string;
  obtained: string;
  modifications: string;
  regions: string[];
}

const REGISTER = 'references/assets/ASSET-RECORDS.json';
const ROOT = 'public/assets';
export const sha256 = (path: string) =>
  createHash('sha256').update(readFileSync(path)).digest('hex');

const walk = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(folder, e.name)) : [join(folder, e.name)],
  );

export function validateAssets(
  records: readonly AssetRecord[],
  present: readonly string[],
  hash: (path: string) => string,
): string[] {
  const problems: string[] = [];
  const seen = new Map<string, string>();
  const ids = new Set<string>();
  for (const r of records) {
    if (!/^AST-\d{4}$/.test(r.id) || ids.has(r.id)) problems.push(`${r.id}: bad or repeated id`);
    ids.add(r.id);
    for (const key of ['name', 'creator', 'source', 'licence', 'attribution', 'modifications'] as const) {
      if (!r[key]) problems.push(`${r.id}: ${key} is missing`);
    } // prettier-ignore
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.obtained)) problems.push(`${r.id}: date is missing`);
    // What is not clearly allowed does not go into the game.
    for (const right of [
      'commercialUse',
      'modificationAllowed',
      'redistributionAllowed',
    ] as const) {
      if (r[right] !== 'yes') problems.push(`${r.id}: ${right} is ${r[right]}`);
    }
    if (r.files.length === 0) problems.push(`${r.id}: no files`);
    for (const f of r.files) {
      if (seen.has(f.path)) problems.push(`${f.path}: in ${seen.get(f.path)} and ${r.id}`);
      seen.set(f.path, r.id);
      if (!present.includes(f.path)) problems.push(`${r.id}: ${f.path} does not exist`);
      else if (hash(f.path) !== f.sha256) problems.push(`${r.id}: ${f.path} has changed since it was recorded`); // prettier-ignore
    }
  }
  for (const p of present)
    if (!seen.has(p)) problems.push(`${p}: no record of its origin and rights`);
  return problems;
}

export const readRecords = (): AssetRecord[] =>
  (JSON.parse(readFileSync(REGISTER, 'utf8')) as { assets: AssetRecord[] }).assets;
export const assetFiles = (): string[] => walk(ROOT).sort();

if (process.argv[1]?.endsWith('validate-assets.ts')) {
  if (process.argv.includes('--update')) {
    // After the project's own tools have written files again.
    const doc = JSON.parse(readFileSync(REGISTER, 'utf8')) as { assets: AssetRecord[] };
    for (const r of doc.assets) for (const f of r.files) f.sha256 = sha256(f.path);
    writeFileSync(REGISTER, `${JSON.stringify(doc, null, 2)}\n`);
  }
  const problems = validateAssets(readRecords(), assetFiles(), sha256);
  problems.forEach((p) => console.error(p));
  if (problems.length > 0) process.exit(1);
  console.log(`${readRecords().length} asset records cover ${assetFiles().length} files`);
}
