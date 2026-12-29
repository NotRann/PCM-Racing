import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { VideoFile } from '../../scripts/video-report';

const url = (path: string) => new URL(`../../${path}`, import.meta.url);
const read = (path: string) => readFileSync(url(path), 'utf8');

describe('Bangkok Prototype 01 video records', () => {
  const file = JSON.parse(read('references/video/BKK-DDM-VIDEO.json')) as VideoFile;
  const connections = read('references/connections/BKK-DDM-CONNECTIONS.json');

  it('links every video to a reference record that allows no reuse', () => {
    for (const v of file.videos) {
      const r = JSON.parse(read(`references/ref/${v.reference}.json`)) as {
        url: string;
        licence: { commercialUse: boolean; derivatives: boolean };
      };
      expect(r.url).toContain(v.youtubeId);
      expect(r.licence).toMatchObject({ commercialUse: false, derivatives: false });
    }
    const ids = [...file.videos, ...file.candidates].map((v) => v.youtubeId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps observations in order, inside the video, on roads that exist', () => {
    for (const v of file.videos) {
      const times = v.observations.map((o) => o.at);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(Math.max(...times)).toBeLessThan(v.seconds);
      for (const o of v.observations) {
        for (const id of o.roads) {
          expect(existsSync(url(`references/loc/${id}.json`)), id).toBe(true);
          expect(v.roads, `${v.reference} ${o.at}`).toContain(id);
        }
        for (const id of o.connections) expect(connections).toContain(id);
      }
    }
  });

  it('places every ramp and expressway in exactly one coverage group', () => {
    const covered = Object.values(file.coverage).flatMap((g) => g.flatMap((c) => c.roads));
    expect(new Set(covered).size).toBe(covered.length);
    const wanted = [...connections.matchAll(/"id": "(LOC-[^"]+)"/g)].map((m) => m[1]);
    for (const id of wanted) expect(covered, id).toContain(id);
  });
});
