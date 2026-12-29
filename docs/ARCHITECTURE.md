# Architecture

## Shape of the system

```
world-data/ (source networks)
      |  scripts/build-world.ts: validate, sample, split
      v
public/world/<id>/ (manifest + sector tiles, generated)
      |  fetch
      v
SectorStreamer ---> RoadSurfaceIndex ---> PhysicsSystem ---> VehicleState
      |                                                          |
      +-----------> SectorRenderer <--- RenderEngine <--- CameraView
```

`src/app.ts` is the only place where systems meet. Everything else depends on small interfaces.

| Folder            | Responsibility                                                     |
| ----------------- | ------------------------------------------------------------------ |
| `src/core`        | Maths, fixed-step clock, budgets and profiling                     |
| `src/geography`   | Map projection, OpenStreetMap import                               |
| `src/world`       | Sector grid, tile format, tile source, streaming                   |
| `src/roads`       | Road model, curves, validation, compiler, meshing, surface queries |
| `src/vehicles`    | Vehicle specs and validation                                       |
| `src/physics`     | Physics interfaces and the preliminary model                       |
| `src/environment` | Sun position                                                       |
| `src/camera`      | Camera rigs, as plain maths                                        |
| `src/gameplay`    | Input and driver controls                                          |
| `src/rendering`   | Everything that touches three.js                                   |
| `src/ui`          | Debug panel, sector map, error screen                              |

There are no folders for traffic or audio yet, because there is no code for them.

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
| Own preliminary vehicle model   | Small, testable, and enough to exercise the interfaces                                               | Rapier or Jolt (WASM) for collisions: decide in v0.4, behind the same `PhysicsSystem` interface               |
| JSON tiles                      | Easy to inspect while the format is changing                                                         | Binary tiles: planned for v0.2, when size matters                                                             |

three.js is pinned to an exact version. Its releases often remove features without a deprecation period, so upgrades should be deliberate and run through the browser tests.

TypeScript stays on 6.0 because the current typescript-eslint does not support 7.

## Cameras

`CameraView` (position, target, field of view) is all the renderer receives, so replay and cinematic cameras can be added without touching it. Today: third person with adjustable distance and ground clearance, a right-hand-drive eye point, and a free debug camera. There is **no interior model, mirror or dashboard yet**, and the third-person camera does not avoid walls.

## Environment

Working: the sun's true position for the date, time and place drives sunlight, sky, ambient light and haze. `PhysicsEnvironment.wetness` lowers grip, though nothing sets it during play.

Planned (v0.6): one `EnvironmentState` (time, cloud, rain, surface water, fog density) owned by simulation. Rendering, physics, traffic and audio read it; none of them own weather. Surface water accumulates and drains per sector, so puddles and grip agree.

## Audio (planned, no code)

- Web Audio, with one mixer: engine, tyres, wind, traffic, ambience and interface buses.
- Emitters take simulation values such as rpm, load, slip and speed. They never read input or rendering.
- Engines use granular or cross-faded loops by rpm and load. Gear changes come from drivetrain events.
- Spatial sources use the camera as listener, with a fixed voice budget and distance priority.
- Tunnel acoustics follow road `structure`, which the surface query can already locate by road id.

## Game state

Not present: saves, settings, events, vehicle ownership. Per-sector persistent changes are planned as a layer over tiles, keyed by sector and format version.
