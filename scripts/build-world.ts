import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { OUTPUT_ROOT, WORLDS } from './worlds';

// The city takes about two minutes. `npm run dev` only builds what is not there yet.
const onlyMissing = process.argv.includes('--if-missing');

for (const world of WORLDS) {
  if (onlyMissing && existsSync(new URL(`${world.id}/manifest.json`, OUTPUT_ROOT))) {
    console.log(`${world.id}: already built (npm run world:build builds it again)`);
    continue;
  }
  const problems = world.check();
  if (problems.length > 0) {
    throw new Error(`${world.id} is invalid:\n  ${problems.join('\n  ')}`);
  }
  const { manifest, tiles, files, summary } = world.build();
  const directory = new URL(`${world.id}/`, OUTPUT_ROOT);
  await rm(directory, { recursive: true, force: true });
  await mkdir(new URL('sectors/', directory), { recursive: true });
  await writeFile(new URL('manifest.json', directory), JSON.stringify(manifest));
  let bytes = 0;
  for (const [id, tile] of tiles) {
    const json = JSON.stringify(tile);
    bytes += json.length;
    await writeFile(new URL(`sectors/${id}.json`, directory), json);
  }
  for (const [name, content] of Object.entries(files)) {
    await writeFile(new URL(name, directory), JSON.stringify(content));
  }
  console.log(
    `${world.id}: ${summary}, ${tiles.size} sectors, ${(bytes / 1024).toFixed(0)} KiB (${manifest.geographicStatus})`,
  );
}
