import { writeFile } from 'node:fs/promises';
import { loadInputs, reconcile, reconciliationProblems, renderData } from './reconciliation';

/** Works out every height, crossing, position and gate record of package 10.3 from committed files. */
const root = new URL('../', import.meta.url);
const input = loadInputs(root);
const result = reconcile(input);
const problems = reconciliationProblems(input, result);
if (problems.length) throw new Error(`Fix the data first:\n${problems.join('\n')}`);
const files = renderData(input, result);
for (const [path, text] of files) await writeFile(new URL(path, root), text);
console.log(`${files.size} files written`);
