# Rendering

Visual quality is governed by the [visual realism standard](REALISM_STANDARD.md). Where each part stands is listed at the end of that document. The picture is not photographic yet.

## Technology

three.js r188 with `WebGPURenderer`. It uses WebGPU where available and WebGL 2 elsewhere, from the same materials. Browser tests exist for both. The WebGL 2 tests must pass in CI. The WebGPU test passes locally with a software adapter, but on GitHub's GPU-less runners Chrome loses the WebGPU device while reading pixels back, so there it is reported without blocking. WebGPU has not yet been tried on a physical GPU. Avoid features that only exist in WebGPU, such as compute shaders, unless there is a WebGL 2 alternative.

## Working now

- **Surfaces**: asphalt with stones, wheel tracks, repairs, cracks, deck joints, wet film and puddles; stained concrete; paint that wears. All textures are computed at start-up (`textures.ts`), no photograph is used.
- **Buildings**: mapped outlines with ten drawn wall patterns in a texture array, shop fronts, windows that light up at night.
- **Furniture**: trees, lamps, poles with cables, signs, booths and parked cars, instanced per sector and hidden by distance.
- **Vehicles**: the licensed coupé from a compressed glTF file; traffic from generated bodies, one draw call per class.
- **Light**: sun, sky and clouds, an environment map from that sky, haze, night glow, ACES tone mapping, exposure that follows sun, cloud and decks overhead. The light of street lamps is part of the road material, because hundreds of real lights would be too slow. The player's head lamps are a real light.
- **Weather**: cloud, rain streaks, visibility, wet roads.
- **Shadows**: one map around the player, 120 to 260 m wide depending on quality.
- **Effects**: bloom on medium and high quality.
- **Large world**: sector geometry is stored relative to its corner. The render origin follows the camera in whole sectors.
- **Depth**: reversed depth buffer, falling back to standard depth where unsupported.
- **Detail levels**: two per sector for roads, switching at 700 m.
- **Loading**: a loaded sector is turned into meshes in up to four parts, about 5 ms per frame, nearest first.
- **Quality**: low, medium and high in `quality.ts`; automatic picks by processor cores and touch screen.
- **Cleanup**: unloading a sector disposes of its buffers. **Device loss** stops the app with a message.

## Not implemented

Cascaded shadows, ambient occlusion, reflections of the surroundings, mirrors, spray and drops on glass, moving wipers, occlusion culling, texture streaming, meshing in a worker.

## Performance budgets

Targets for 60 fps on a mid-range desktop GPU, defined in `src/core/performance.ts`. The debug panel turns a value amber when it is over.

| Measure            | Budget    |
| ------------------ | --------- |
| Frame              | 18 ms     |
| CPU work per frame | 8 ms      |
| GPU work per frame | 12 ms     |
| Draw calls         | 500       |
| Triangles          | 1,500,000 |
| GPU memory         | 512 MB    |
| JavaScript heap    | 300 MB    |
| Sector data        | 64 MB     |
| Sector load        | 500 ms    |

## Measurements for the first playable build

Taken in a cloud container with **no GPU**. It draws in software at about 0.7 frames a second at 960 x 540, which says nothing about real hardware. **Frame time on a physical GPU has not been measured**, so no claim about smoothness can be made yet.

| Measure                                            | Result                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------ |
| Draw calls, including shadows and effects (medium) | 220 to 360                                                               |
| Triangles, including shadows                       | 1.8 million (medium) and 2.3 million (high) in dense places: over budget |
| GPU memory reported by three.js                    | 205 MB (medium, 960 x 540), 270 MB (high, 1280 x 720)                    |
| JavaScript heap                                    | 100 to 150 MB                                                            |
| CPU work per frame                                 | 27 to 41 ms, mostly waiting for the software renderer                    |
| Physics and traffic (150 vehicles)                 | 2 to 3 ms per frame, 12 steps each                                       |
| Bangkok world on disk                              | 3.7 MB in 129 sectors, uncompressed                                      |
| Road meshing per sector (both levels)              | 2.6 ms median, 53 ms worst                                               |
| Application code                                   | 1,136 kB, 328 kB compressed; car model 2.6 MB                            |

The worst sector needs one step of about 40 ms on this processor. That can be felt as a hitch when it loads while driving; a worker is the remedy.

## How to profile

1. Build, then `npm run preview`, and open `/?profile`.
2. Read the panel: CPU time by phase, GPU time (where timer queries exist), draw calls, memory.
3. Record in the browser's Performance tab. Phases appear as `pcm:physics`, `pcm:streaming` and `pcm:render`.
4. For leaks, compare geometries and GPU memory after repeated trips. `npm run test:e2e` automates this.
5. For CPU hot paths without a browser, use `npm run benchmark`.

JavaScript heap is only reported by Chromium. With `?debug-api`, `window.__PCM__.snapshot()` returns every value for scripts.
