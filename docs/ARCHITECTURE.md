# Architecture

## Shape of the system

```
world-data/ (source networks)
      |  scripts/build-world.ts: validate, sample, split
      v
public/world/<id>/ (manifest + sector tiles, generated)
      |  fetch
      v
SectorStreamer ---> RoadSurfaceIndex, WallIndex ---> PhysicsSystem ---> VehicleState
      |                                                ^                   |
      |                          TrafficSimulation ----+                   |
      +-----------> SectorRenderer <--- RenderEngine <--- FrameInput <-----+
```

The Bangkok world has a longer road before the first box: research records in `references/` and the [assumption registry](../src/world/data/assumptions/assumption-registry.ts) go through `world-data/bkk-ddm-01/` into corridors, tiles, `traffic.json` and `evidence.json`. See [the world build](BANGKOK_PROTOTYPE_01_WORLD_BUILD.md).

`src/app.ts` is the only place where systems meet. Everything else depends on small interfaces.

| Folder            | Responsibility                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `src/core`        | Maths, fixed-step clock, budgets and profiling                                             |
| `src/geography`   | Map projection, OpenStreetMap import                                                       |
| `src/world`       | Sector grid, tile format, tile source, streaming, evidence and assumptions                 |
| `src/roads`       | Road model, curves, corridors with tapers, validation, compilers, meshing, surface queries |
| `src/vehicles`    | Vehicle specs and validation                                                               |
| `src/physics`     | Physics interfaces, the wheel-level model, collisions, and the older bicycle model         |
| `src/traffic`     | Lane network, car following, lane changes                                                  |
| `src/audio`       | Synthesised engine, tyres, wind, rain and knocks                                           |
| `src/environment` | Sun position, weather                                                                      |
| `src/camera`      | Camera rigs, as plain maths                                                                |
| `src/gameplay`    | Keyboard, controller, driver controls, settings                                            |
| `src/rendering`   | Everything that touches three.js                                                           |
| `src/ui`          | Menus, instruments, developer overlay, error screen                                        |

## Rules that keep it scalable

1. **Simulation never imports rendering.** Only `src/rendering` may import three.js. ESLint enforces this, and the test suite drives 13 km laps with no renderer at all.
2. **Source data is not game data.** Networks are validated and compiled ahead of time; the browser only sees tiles.
3. **World positions are 64-bit.** Only the renderer converts to 32-bit, relative to a moving origin.
4. **Physics runs at a fixed 120 Hz**, whatever the frame rate. Rendering interpolates. After a long stall the clock drops time instead of spiralling, and the debug panel shows how much.
5. **Failures stay local.** A broken sector is reported and skipped. Only a missing graphics device or manifest stops the app, with an explanation.

## Technology choices

| Choice                          | Why                                                                                                  | Alternatives considered                                                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| three.js r188, `WebGPURenderer` | Physically based materials, shadows and environment lighting; WebGPU with automatic WebGL 2 fallback | Raw WebGPU: years of engine work first. `WebGLRenderer`: custom shaders would need rewriting for WebGPU later |
| TypeScript (strict)             | Large data model shared by build scripts, simulation and renderer                                    | Plain JavaScript                                                                                              |
| Vite, Vitest, Playwright        | One toolchain for development, builds and tests, including real browsers                             | -                                                                                                             |
| Own wheel-level vehicle model   | Small, testable, no download; collisions on the ground plane are enough on a road between barriers   | Rapier or Jolt (WASM), if cars ever need to roll over, behind the same `PhysicsSystem` interface              |
| JSON tiles                      | Easy to inspect while the format is changing                                                         | Binary tiles: planned for v0.2, when size matters                                                             |

three.js is pinned to an exact version. Its releases often remove features without a deprecation period, so upgrades should be deliberate and run through the browser tests.

TypeScript stays on 6.0 because the current typescript-eslint does not support 7.

## Cameras

`CameraView` (position, target, field of view, lean) is all the renderer receives. There are four: third person, which stays above the road and below decks, the driver's eye, the bonnet, and a free debug camera. `CameraBlend` carries the picture from one to the next. The third-person camera does not avoid buildings.

## Environment

The sun's true position for the date, time and place drives sunlight, sky, ambient light, haze and exposure. `Weather` owns cloud, rain, visibility and water on the road; rendering, sound and grip read it. Water is one value for the whole world: it does not collect or drain by place, although the road material lets low spots fill first.

## Audio

`CarAudio` synthesises everything with Web Audio from rpm, throttle, speed, slip and impact. Traffic makes no sound, and there are no city sounds.

## Game state

A menu, driving and pause. Settings are kept in the browser. There are no saves, events or vehicle ownership. Per-sector persistent changes are planned as a layer over tiles, keyed by sector and format version.
