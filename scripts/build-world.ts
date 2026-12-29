import { mkdir, rm, writeFile } from 'node:fs/promises';
import { compileNetwork } from '../src/roads/compileNetwork';
import { OUTPUT_ROOT, WORLDS } from './worlds';

for (const network of WORLDS) {
  const { manifest, tiles } = compileNetwork(network);
  const directory = new URL(`${network.id}/`, OUTPUT_ROOT);
  await rm(directory, { recursive: true, force: true });
  await mkdir(new URL('sectors/', directory), { recursive: true });
  await writeFile(new URL('manifest.json', directory), JSON.stringify(manifest));
  let bytes = 0;
  for (const [id, tile] of tiles) {
    const json = JSON.stringify(tile);
    bytes += json.length;
    await writeFile(new URL(`sectors/${id}.json`, directory), json);
  }
  console.log(
    `${network.id}: ${network.roads.length} roads, ${tiles.size} sectors, ${(bytes / 1024).toFixed(0)} KiB (${network.geographicStatus})`,
  );
}
