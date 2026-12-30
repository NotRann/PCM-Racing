# Rendering

Visual quality is governed by the [visual realism standard](REALISM_STANDARD.md). Where each part stands is listed at the end of that document. The picture is not photographic yet.

## Technology

three.js r188 with `WebGPURenderer`. It uses WebGPU where available and WebGL 2 elsewhere, from the same materials. Browser tests exist for both. The WebGL 2 tests must pass in CI. The WebGPU test passes locally with a software adapter, but on GitHub's GPU-less runners Chrome loses the WebGPU device while reading pixels back, so there it is reported without blocking. WebGPU has not yet been tried on a physical GPU. Avoid features that only exist in WebGPU, such as compute shaders, unless there is a WebGL 2 alternative.

## Working now

- **Surfaces**: asphalt with stones, wheel tracks, repairs, cracks, sealed joints, tyre marks, oil, grit along the barrier, drain inlets, finger joints between concrete strips, wet film and puddles; concrete with air holes, boards, runs of dirt, rust and growth. The fine pictures come from `tools/textures`, the broad ones are computed at start-up. Two sizes and directions of the stones are mixed, so the tile does not show.
- **Buildings**: mapped outlines with drawn wall patterns. Next to a finished stretch (`detail` in the tile) `facadeMesh.ts` builds real openings, reveals, balconies, shades, shop fronts, air conditioners, awnings, laundry and roof sheds.
- **Glass in fronts**: every building has clear, tinted or mirror-film panes. Behind them lie curtains, blinds or a dark room that moves against the frame as one drives past. Panes reflect the surroundings, slightly wavy.
- **Plants**: grown trees with trunk, boughs and leaf sprays in four shapes, a palm, a shrub and grass (`tools/plants`, `plants.ts`). Leaves let sunlight through. No species is claimed.
- **Furniture**: `propField.ts` draws every kind once for all loaded sectors, chooses the level of detail for each object and leaves out what is behind the camera or too far away.
- **Vehicles**: the project's own models (`vehicleModels.ts`), one material for all surfaces (`carMaterial.ts`). Traffic has three levels, one draw call per class and level; the middle level throws the shadow of the finest.
- **Cockpit**: three mirrors that draw the world again from behind the glass, one per frame (`mirrors.ts`); drops, trails and wiper blades on the windscreen that share one clock (`windscreen.ts`).
- **Light**: sun, sky and clouds; an environment map from that sky with a darker band for the city and the ground; haze, night glow, ACES tone mapping, exposure that follows sun, cloud and decks overhead. The balance for each height of the sun is data, `lightingProfiles.ts`; another region can bring its own. The brightness of the sky around the sun is squeezed, so that a low sun colours the picture instead of whitening it. Pools of lamp light are part of the road; the few nearest lamps are real lights as well (`streetLights.ts`). Pools of traffic lamps on the road are drawn as light, not cast.
- **Shadows**: two nested maps on medium (150 m), three on high (260 m), one on low (60 m). The last map holds only decks, buildings and trees.
- **Turns**: the first shadow map is drawn in every frame, the second in every other, the third in every fourth, and all of them after a jump. Besides the main picture there is about one more per frame: a mirror, a side of the surroundings, or the wet road's reflection. A draw count is therefore a mean over 16 frames.
- **Surroundings** (`surroundings.ts`, medium and high): a picture of sky, buildings and decks around the viewer, taken again every 35 m or when the light changes, one side per frame. Paint, car glass and building glass reflect it.
- **Wet roads** (`roadReflection.ts`): the scene once more from below the road, at half the size on high and a quarter on medium. The road's material roughens and fades it by puddle, film and viewing angle, and looks it up by position, so an older picture still fits. Vehicles, lamps, signs, buildings and decks show; ground and road surfaces are left out. Low has none.
- **Contact**: a soft dark patch below every vehicle (`contactShadow.ts`), and a darker road below decks.
- **Changes of detail** (`detailFade.ts`): for 6 m either side of a change both versions are drawn, each on part of the pixels in one fixed pattern. This covers trees, objects and traffic. What is fixed to building fronts thins out between 118 and 136 m. Road meshes still switch at once, at 480 m.
- **Ambient occlusion**: from the depth of the picture on high; stored in the models on every level.
- **Weather**: cloud, rain streaks, visibility, wet roads, spray behind wheels.
- **Effects**: bloom on medium and high quality.
- **Large world**: sector geometry is stored relative to its corner. The render origin follows the camera in whole sectors.
- **Depth**: reversed depth buffer, falling back to standard depth where unsupported.
- **Loading**: a second thread turns sector tiles into mesh data (`sectorWorker.ts`). The main thread only uploads it, in up to five parts, about 5 ms per frame, nearest first. Where a page allows no worker, the main thread does the work.
- **Quality**: low, medium and high in `quality.ts`; automatic picks by processor cores and touch screen.
- **Cleanup**: unloading a sector disposes of its buffers. **Device loss** stops the app with a message.

All of this is independent of the region. What belongs to Bangkok is in `world-data/bkk-ddm-01`: which buildings and streets are finished, where things stand, and the course of the timed run.

## Not implemented

Occlusion culling, visible headlight cones and shadows from headlights, sidewalks outside the finished stretch.

**Texture compression** was looked at and left out for now: all textures together take about 70 MB by their size of graphics memory, far below the budget, and the transcoder needs WebAssembly, which strict page rules block. It becomes necessary with scanned materials or textured vehicles.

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

## Measuring real computers

[BENCHMARK.md](BENCHMARK.md) describes the benchmark in the game's menu. No physical graphics card has been measured yet.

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
