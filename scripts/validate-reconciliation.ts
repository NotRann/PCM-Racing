import { readFileSync } from 'node:fs';
import { loadInputs, reconcile, reconciliationProblems, renderData } from './reconciliation';

const root = new URL('../', import.meta.url);
const input = loadInputs(root);
const result = reconcile(input);
const problems = reconciliationProblems(input, result);
for (const [path, text] of renderData(input, result))
  if (readFileSync(new URL(path, root), 'utf8') !== text)
    problems.push(`${path}: differs from a fresh calculation`);
if (problems.length) {
  console.error(`${problems.length} problems in package 10.3:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
const { counts } = result.discontinuities;
const failed = result.integrated.roads.filter((r) => r.overall === 'FAIL').length;
console.log(
  `reconciliation is valid: ${input.published.lines.length} published lines, ${counts.all} steps (${counts.dataErrors} data errors, ${counts.unknown} unknown), ` +
    `${result.vertical.crossings.length} crossings, ${result.rails.crossings.length} rail crossings, ${input.lanes.segments.length} lane segments, ` +
    `${result.integrated.roads.length} roads (${failed} not ready), datum ${input.datum.datumStatus}`,
);
