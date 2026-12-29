import { readdirSync } from 'node:fs';
import { loadEvidenceIds, loadTraffic, trafficProblems } from './traffic';

const root = new URL('../', import.meta.url);
const data = loadTraffic(root);
const evidence = loadEvidenceIds(root, readdirSync(new URL('references/ref/', root)));
const problems = trafficProblems(data, evidence);
if (problems.length) {
  console.error(`${problems.length} problems in references/traffic:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(
  `references/traffic is valid: ${data.sources.sources.length} sources, ${data.signs.items.length} signs, ` +
    `${data.markings.items.length} markings, ${data.signals.items.length} signals, ` +
    `${data.equipment.items.length} equipment, ${data.expressway.items.length} expressway devices`,
);
