# World streaming

Sectors are technical units. Players never see or choose them.

## Working now

**Grid.** Square sectors of 512 m, addressed by integers. A sector owns the half-open square from its minimum corner, so each point has exactly one owner.

**Lifecycle.** `loading -> loaded -> active`, with `retrying` and `failed`. Unloaded data moves to a cache.

**Choosing sectors.** Each frame the streamer takes the player's position and the position predicted 6 seconds ahead. Sectors within 1536 m of either are wanted, nearest first. Sectors beyond 1920 m of both are unloaded. The gap between the radii prevents thrashing.

**Limits.**

| Setting                 | Value | Why                                            |
| ----------------------- | ----- | ---------------------------------------------- |
| Concurrent loads        | 6     | Leaves bandwidth for the nearest sectors       |
| Activations per frame   | 1     | Mesh building is on the main thread            |
| Retries                 | 3     | Backoff of 0.5, 1 and 2 seconds, then `failed` |
| Cache of unloaded tiles | 16 MB | Least recently used is dropped first           |

A failed sector is tried again after the player has left and come back.

**Consumers.** The streamer knows nothing about physics or graphics. Both implement `SectorConsumer`. Physics activates first, so a visible road is always drivable. If a consumer fails, the sector is rolled back from the others.

**Missing ground.** A vehicle over an unloaded sector is frozen, not dropped.

## Road continuity

The compiler samples each road once in world space and cuts it exactly where it crosses a boundary. Both sectors get the same frame. Positions are rounded to 1/1024 m and sector origins are whole numbers, so the shared point is exact in both sectors' 32-bit coordinates. `npm run world:validate` checks every seam for an exact match. Dashed lines are placed by distance along the road, so their rhythm also carries across.

## Tile format, version 2

`manifest.json` lists the world's title, **geographic status**, notice, attribution, sectors and start points. `sectors/<x>_<z>.json` holds ground elevation, road pieces, junction patches and piers, relative to the sector corner. Version 2 adds optional parts: paved edges and painted lines per frame, deck depth, use of the road, and scenery (buildings, areas, walls, furniture, cables). A manifest may name `traffic.json`, `evidence.json` and the texts on sign boards. The loader rejects unknown versions. The types are in `src/world/worldFormat.ts`.

## Tested

Boundary ownership, hysteresis, look-ahead, priority, concurrency, cancellation of stale loads, retry and failure, rollback, cache reuse, bounded memory over a simulated 1000 km, and stable GPU memory over repeated trips in a real browser.

## Limits and plans

- Meshing is on the main thread, spread over frames. The densest Bangkok sector takes about 50 ms in all. It produces plain arrays, so it can move to a worker.
- Everything beyond the load radius is hidden by haze. A city skyline needs a separate far representation (v0.2).
- One flat manifest is fine for hundreds of sectors. A 60 x 60 km region would have about 14,000, so it should be split into regional indexes.
- `sectorDataBytes` counts encoded tile size, not exact JavaScript memory.
- Persistent changes to the world are not implemented.
