import { readFile, readdir } from 'node:fs/promises';
import { validateNetwork } from '../src/roads/validateNetwork';
import { validateWorld } from '../src/world/validateWorld';
import { parseManifest, parseSectorTile, type SectorTile } from '../src/world/worldFormat';
import { OUTPUT_ROOT, WORLDS } from './worlds';

/** Validates source networks and the tiles on disk exactly as the browser would read them. */
let failed = false;
for (const network of WORLDS) {
  const directory = new URL(`${network.id}/`, OUTPUT_ROOT);
  const problems = validateNetwork(network).map((i) => `[${i.code}] ${i.subject}: ${i.message}`);
  try {
    const read = async (path: string): Promise<unknown> =>
      JSON.parse(await readFile(new URL(path, directory), 'utf8'));
    const manifest = parseManifest(await read('manifest.json'));
    const tiles = new Map<string, SectorTile>();
    for (const file of await readdir(new URL('sectors/', directory))) {
      const id = file.replace(/\.json$/, '');
      tiles.set(id, parseSectorTile(await read(`sectors/${file}`), id));
    }
    problems.push(...validateWorld(manifest, tiles));
  } catch (error) {
    problems.push(`${(error as Error).message} (run "npm run world:build" first)`);
  }
  if (problems.length > 0) failed = true;
  console.log(`${network.id}: ${problems.length === 0 ? 'valid' : `\n  ${problems.join('\n  ')}`}`);
}
process.exitCode = failed ? 1 : 0;
