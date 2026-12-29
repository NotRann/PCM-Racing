# Rendering

Visual quality is governed by the [visual realism standard](REALISM_STANDARD.md). Everything drawn today is engineering-tier.

## Technology

three.js r188 with `WebGPURenderer`. It uses WebGPU where available and WebGL 2 elsewhere, from the same materials. Browser tests exist for both. The WebGL 2 tests must pass in CI. The WebGPU test passes locally with a software adapter, but on GitHub's GPU-less runners Chrome loses the WebGPU device while reading pixels back, so there it is reported without blocking. WebGPU has not yet been tried on a physical GPU. Avoid features that only exist in WebGPU, such as compute shaders, unless there is a WebGL 2 alternative.

## Working now

- **Materials**: metal/rough physically based materials, shared by all sectors. Textures are procedural placeholders.
- **Light**: sun, physically based sky, environment map generated from that sky for ambient light and reflections, AgX tone mapping, and a dim fill light at night.
- **Shadows**: one 2048 px map covering 180 m around the focus point, snapped to whole texels so edges do not shimmer.
- **Large world**: sector geometry is stored relative to its corner. The render origin follows the camera in whole sectors, so GPU coordinates stay small.
- **Depth**: reversed depth buffer, falling back to standard depth where unsupported. The debug panel shows which is active.
- **Detail levels**: two per sector. Beyond 850 m from its centre, a sector drops markings and three quarters of its road frames.
- **Culling**: per-mesh frustum culling. Geometry is merged by material, so a sector costs at most four draw calls (more in the shadow pass).
- **Cleanup**: unloading a sector disposes of its buffers.
- **Device loss**: stops the app with a message.

## Not implemented

Occlusion culling, cascaded shadows, screen-space reflections, wet surfaces, post-processing, anti-aliasing beyond MSAA, texture streaming, street and vehicle lights. Occlusion culling only pays off once there are buildings to hide things. Cascaded shadows should come with buildings too, in v0.5 at the latest.

The vehicle is a box model with the right dimensions, used to judge physics. It is not vehicle art.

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

## Measurements for v0.1

Taken in a cloud container with **no GPU**. Frame rate there (2 to 3 fps at 1280 x 720 in software) says nothing about real hardware. **Frame time on a physical GPU has not been measured.** The machine-independent figures are useful:

| Measure                             | Result                                    |
| ----------------------------------- | ----------------------------------------- |
| Draw calls, including shadows       | 29 to 48                                  |
| Triangles                           | 23,000 to 32,000                          |
| GPU memory reported by three.js     | about 40 MB at 1280 x 720                 |
| JavaScript heap                     | 18 to 25 MB                               |
| Test world on disk                  | 261 KiB in 70 sectors                     |
| GPU memory after 532 sector unloads | 30.5 to 30.7 MB, geometry count unchanged |
| Sector meshing (both detail levels) | 2.2 ms median, 5.4 ms worst               |
| Physics                             | 26 µs per vehicle step (2.3 GHz Xeon)     |
| Application code                    | 900 kB, 250 kB compressed                 |

These are low because the scene is nearly empty. Bangkok will use the budget; this only shows the starting cost.

## How to profile

1. Build, then `npm run preview`, and open `/?profile`.
2. Read the panel: CPU time by phase, GPU time (where timer queries exist), draw calls, memory.
3. Record in the browser's Performance tab. Phases appear as `pcm:physics`, `pcm:streaming` and `pcm:render`.
4. For leaks, compare geometries and GPU memory after repeated trips. `npm run test:e2e` automates this.
5. For CPU hot paths without a browser, use `npm run benchmark`.

JavaScript heap is only reported by Chromium. With `?debug-api`, `window.__PCM__.snapshot()` returns every value for scripts.
