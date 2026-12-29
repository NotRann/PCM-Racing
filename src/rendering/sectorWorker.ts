import type { SectorTile } from '../world/worldFormat';
import { buffersOf, buildSector } from './sectorBuild';

export interface BuildRequest {
  job: number;
  tile: SectorTile;
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<BuildRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

scope.onmessage = ({ data }) => {
  try {
    const build = buildSector(data.tile);
    scope.postMessage({ job: data.job, build }, buffersOf(build));
  } catch (error) {
    scope.postMessage({ job: data.job, error: String(error) });
  }
};
