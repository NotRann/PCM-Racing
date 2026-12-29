import { evidenceProblems, loadEvidence } from './evidence';

const e = loadEvidence(new URL('../', import.meta.url));
const problems = evidenceProblems(e);
if (problems.length) {
  console.error(`${problems.length} problems in package 10.4:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
const { summary } = e.plaza;
console.log(
  `evidence is valid: ${summary.physicalChannels} booth channels (${summary.availableChannels2026} open in 2026), ` +
    `${e.review.reviews.length} lane stretches rechecked (${e.review.reviews.filter((r) => r.changed).length} changed), ` +
    `second reading ${e.packet.review.status}, Chaturathit Road ${e.chaturathit.quantities.deckElevation.status}, ` +
    `${e.exclusion.records.length} records and ${e.exclusion.documents.length} documents marked as excluded`,
);
