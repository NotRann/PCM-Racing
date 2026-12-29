import { readdirSync } from 'node:fs';
import { loadVerification, loadVerificationContext, verificationProblems } from './verification';

const root = new URL('../', import.meta.url);
const files = readdirSync(new URL('references/', root), { recursive: true })
  .map((f) => String(f).replaceAll('\\', '/'))
  .filter((f) => /\.json$/.test(f))
  .sort();
const data = loadVerification(root);
const problems = verificationProblems(data, loadVerificationContext(root, files));
if (problems.length) {
  console.error(`${problems.length} problems in references/verification:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
const count = (level: string) =>
  data.positions.roads.filter((p) => p.classification === level).length;
console.log(
  `references/verification is valid: ${data.sources.sources.length} sources, ${data.comparison.comparisons.length} roads compared ` +
    `(${count('VERIFIED')} verified, ${count('HIGH CONFIDENCE')} high, ${count('ESTIMATED')} estimated, ${count('UNKNOWN')} unknown), ` +
    `${data.lanes.observations.length} lane observations`,
);
