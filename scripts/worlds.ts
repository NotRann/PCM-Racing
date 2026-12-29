import type { RoadNetwork } from '../src/roads/model';
import { engineeringTestNetwork } from '../world-data/engineering-test-01/network';

/** Every world the build produces. */
export const WORLDS: RoadNetwork[] = [engineeringTestNetwork];
export const OUTPUT_ROOT = new URL('../public/world/', import.meta.url);
