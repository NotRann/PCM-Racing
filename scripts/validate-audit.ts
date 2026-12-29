import { auditProblems, loadAudit, loadContext } from './audit';

const root = new URL('../', import.meta.url);
const data = loadAudit(root);
const context = loadContext(root);
const problems = auditProblems(data, context);
if (problems.length) {
  console.error(`${problems.length} problems in the audit:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
const { turns, movements } = data.movements;
const confirmed = (list: { status: string }[]) =>
  `${list.filter((x) => x.status === 'CONFIRMED').length} of ${list.length}`;
console.log(
  `audit is valid: ${context.ids.size} ids, ${confirmed(turns)} turns and ${confirmed(movements)} movements confirmed, ` +
    `${data.gaps.gaps.length} gaps, ${data.issues.issues.length} issues, outcome ${data.readiness.recommendation.outcome}`,
);
