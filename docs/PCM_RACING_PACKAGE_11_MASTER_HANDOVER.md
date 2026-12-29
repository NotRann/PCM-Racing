# Package 11 handover: first playable build

29 December 2026. The project moved from research to a game that can be driven, on documented assumptions.

**In one sentence:** you can drive a fictional concept car on twelve expressway roads between Din Daeng and Makkasan, with traffic, weather and day and night, in a world that is **not verified** and **does not look photographic**.

![Toll plaza](images/package-11/toll-plaza.webp)

## 1. Branch and commits

|        |                                                                                      |
| ------ | ------------------------------------------------------------------------------------ |
| Branch | `development/pcm-racing-first-playable`                                              |
| Start  | `eb57b7d23f3d96f7644de2ab573476e3664b662f`, the latest research state (package 10.5) |
| End    | The commit that contains this file; its hash is in the delivery report               |
| `main` | Not touched, still `45e7015`. Nothing was merged                                     |

## 2. Files

59 files added, 40 modified, 1 removed.

<details><summary>Added (59)</summary>

- `docs/ASSETS.md`
- `docs/BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md`
- `docs/BANGKOK_PROTOTYPE_01_WORLD_BUILD.md`
- `docs/PCM_RACING_PACKAGE_11_MASTER_HANDOVER.md`
- `docs/images/package-11/cockpit.webp`
- `docs/images/package-11/interchange.webp`
- `docs/images/package-11/night.webp`
- `docs/images/package-11/overlay.webp`
- `docs/images/package-11/rain.webp`
- `docs/images/package-11/ramp.webp`
- `docs/images/package-11/toll-plaza.webp`
- `public/assets/vehicles/concept-coupe.glb`
- `scripts/assets/concept-coupe.mjs`
- `scripts/assumptions-report.ts`
- `scripts/derive-vertical.ts`
- `scripts/extract-context.ts`
- `scripts/vehicle-figures.ts`
- `src/audio/carAudio.ts`
- `src/environment/weather.ts`
- `src/gameplay/gamepad.ts`
- `src/gameplay/settings.ts`
- `src/physics/contacts.ts`
- `src/physics/wallIndex.ts`
- `src/physics/wheelPhysics.ts`
- `src/rendering/boards.ts`
- `src/rendering/carBody.ts`
- `src/rendering/carMaterial.ts`
- `src/rendering/cityMesh.ts`
- `src/rendering/props.ts`
- `src/rendering/quality.ts`
- `src/rendering/rain.ts`
- `src/rendering/shapes.ts`
- `src/rendering/textures.ts`
- `src/rendering/trafficRenderer.ts`
- `src/rendering/vehicleVisual.ts`
- `src/roads/compileCorridors.ts`
- `src/roads/corridor.ts`
- `src/roads/corridorMesh.ts`
- `src/traffic/network.ts`
- `src/traffic/simulation.ts`
- `src/ui/dom.ts`
- `src/ui/gameUi.ts`
- `src/ui/hud.ts`
- `src/world/data/assumptions/assumption-registry.ts`
- `src/world/data/assumptions/assumption-schema.ts`
- `src/world/data/assumptions/world-evidence.ts`
- `src/world/data/assumptions/world-parameters.ts`
- `tests/e2e/bangkok.spec.ts`
- `tests/unit/assumptions.test.ts`
- `tests/unit/bangkokWorld.test.ts`
- `tests/unit/game.test.ts`
- `tests/unit/trafficSimulation.test.ts`
- `tests/unit/wheelPhysics.test.ts`
- `world-data/bkk-ddm-01/osm-context.json`
- `world-data/bkk-ddm-01/roads.ts`
- `world-data/bkk-ddm-01/scenery.ts`
- `world-data/bkk-ddm-01/sources.ts`
- `world-data/bkk-ddm-01/vertical-profiles.json`
- `world-data/bkk-ddm-01/world.ts`

</details>

<details><summary>Modified (40)</summary>

- `.prettierignore`
- `README.md`
- `docs/ARCHITECTURE.md`
- `docs/BANGKOK_PROTOTYPE_01.md`
- `docs/REALISM_STANDARD.md`
- `docs/RENDERING.md`
- `docs/ROADMAP.md`
- `docs/TRAFFIC_SYSTEM.md`
- `docs/VEHICLE_PHYSICS.md`
- `docs/WORLD_STREAMING.md`
- `package.json`
- `scripts/benchmark.ts`
- `scripts/build-world.ts`
- `scripts/validate-world.ts`
- `scripts/worlds.ts`
- `src/app.ts`
- `src/camera/rigs.ts`
- `src/gameplay/driverControls.ts`
- `src/main.ts`
- `src/physics/preliminaryPhysics.ts`
- `src/physics/types.ts`
- `src/rendering/engine.ts`
- `src/rendering/materials.ts`
- `src/rendering/sectorRenderer.ts`
- `src/rendering/skyLighting.ts`
- `src/roads/compileNetwork.ts`
- `src/roads/model.ts`
- `src/roads/roadSurfaceIndex.ts`
- `src/roads/sectorMesh.ts`
- `src/ui/debugPanel.ts`
- `src/ui/style.css`
- `src/vehicles/catalog.ts`
- `src/vehicles/spec.ts`
- `src/world/sectorStreamer.ts`
- `src/world/worldFormat.ts`
- `tests/e2e/app.spec.ts`
- `tests/e2e/dev-server.spec.ts`
- `tests/e2e/helpers.ts`
- `tests/e2e/webgpu.spec.ts`
- `tests/unit/streaming.test.ts`

</details>

Nothing under `references/` was changed.

| Area                     | Main files                                                                                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Evidence and assumptions | `src/world/data/assumptions/` (schema, registry, parameters, evidence)                                                                                                                                                          |
| Bangkok world            | `world-data/bkk-ddm-01/` (roads, sources, scenery, world, height profiles, map scenery)                                                                                                                                         |
| Roads                    | `src/roads/corridor.ts`, `compileCorridors.ts`, `corridorMesh.ts`; tile format version 2                                                                                                                                        |
| Driving                  | `src/physics/wheelPhysics.ts`, `contacts.ts`, `wallIndex.ts`; `src/vehicles/catalog.ts`                                                                                                                                         |
| Traffic                  | `src/traffic/network.ts`, `simulation.ts`                                                                                                                                                                                       |
| Picture                  | `src/rendering/` (materials, textures, buildings, props, vehicles, sky, rain, quality)                                                                                                                                          |
| Game                     | `src/app.ts`, `src/ui/gameUi.ts`, `hud.ts`; `src/gameplay/settings.ts`, `gamepad.ts`; `src/audio/`; `src/environment/weather.ts`                                                                                                |
| Car model                | `public/assets/vehicles/concept-coupe.glb`, `scripts/assets/concept-coupe.mjs`                                                                                                                                                  |
| Documents                | [World build](BANGKOK_PROTOTYPE_01_WORLD_BUILD.md), [assumptions](BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md), [assets](ASSETS.md), updated README, roadmap, architecture, rendering, physics, traffic, streaming and realism standard |

Removed: `src/rendering/vehicleProxy.ts`, the box model that the new vehicles replace.

## 3. Implemented

- **Roads:** 12 drivable roads with tapers, exits, joints, gores, parapets, box decks, columns and deck joints; 12 closed roads that can be seen; 42 ordinary streets as scenery.
- **Toll plaza:** ten channels, islands, booths, roof, channel 10 closed.
- **Heights:** editable control points, vertical curves, a check of every crossing and grade at each build.
- **Car:** engine, automatic or manual gearbox, limited-slip differential, suspension, tyres with combined slip, load transfer, anti-lock brakes, collisions, synthesised sound.
- **Cameras:** third person, cockpit with working instruments and steering wheel, bonnet, looking around, smooth changes.
- **Input:** keyboard, mouse, controllers with the standard layout.
- **Traffic:** up to 150 vehicles of seven classes that follow, slow, change lanes and react to being hit.
- **Surroundings:** mapped buildings, minor streets, water, green areas and the airport railway; trees, lamps, poles with cables, signs, posters and parked cars placed by rule.
- **Light and weather:** any time of day, lamps, lit windows, head lamps, exposure; clear, cloudy, overcast and rain with wet roads and less grip.
- **Interface:** main menu, start point, vehicle, paint, settings, pause, instruments, "What is real here?", credits, developer overlay with road id, evidence status and assumptions at the car's position.

## 4. What is genuinely playable

You can start at four places, drive with real input and physics, share the road with traffic, pass the toll plaza, use the ramps of the interchange, hit barriers and other cars, and reach a closed end.

| Route                            | Roads                                                                  |
| -------------------------------- | ---------------------------------------------------------------------- |
| Din Daeng to the south           | 0001, through the toll plaza                                           |
| South to Din Daeng               | 0002                                                                   |
| South to Si Rat west             | 0002, 0021, 0015, 0017, 0006                                           |
| Si Rat, both directions          | 0005, 0006                                                             |
| Si Rat to Din Daeng or the south | 0005, 0014 or 0006, 0022; then 0020; then 0018 to 0002 or 0019 to 0001 |

All links between these roads are confirmed turns. There is no closed loop: at an end, T jumps to the other direction. That is a feature of the game, not a road.

## 5. Incomplete

- **The picture is not photographic.** Buildings, traffic and ground are plainly computer graphics; see the [status table](REALISM_STANDARD.md#where-the-project-stands).
- **No realistic production car.** The coupé is a fictional concept with a centre seat. The sedan and pickup are simple shapes without an interior.
- Mirrors show the sky only. No moving wipers, spray or drops on glass.
- No checkpoints, races, saves or progress.
- No traffic, signals, motorcycles or tuk-tuks on ordinary streets. Traffic does not stop to pay.
- No terrain, crossfall or superelevation. The Din Daeng underpass is not built.
- No city sound; traffic is silent.
- Texture detail and shadows are basic: one shadow map, no ambient occlusion.

## 6. Assumptions

32 values stand in for missing evidence. The [full list](BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md) gives range, reason, doubt and what would replace each.

| Id      | What                                                          | Value      | Status        |
| ------- | ------------------------------------------------------------- | ---------- | ------------- |
| ASM-001 | Expressway lane width                                         | 3.25 m     | `ASSUMED`     |
| ASM-002 | Left shoulder on an expressway                                | 0.6 m      | `ASSUMED`     |
| ASM-003 | Right shoulder on an expressway                               | 0.4 m      | `ASSUMED`     |
| ASM-004 | Taper for one lane                                            | 55 m       | `ASSUMED`     |
| ASM-005 | Ramp lane width                                               | 3.4 m      | `ASSUMED`     |
| ASM-006 | Smoothing of map lines                                        | 11 m       | `ASSUMED`     |
| ASM-007 | Gap between neighbouring road edges                           | 0.7 m      | `ASSUMED`     |
| ASM-008 | Length over which a ramp settles beside the main road         | 75 m       | `ASSUMED`     |
| ASM-009 | Deck and beam depth                                           | 2 m        | `ASSUMED`     |
| ASM-010 | Least clear height kept between decks                         | 5 m        | `ASSUMED`     |
| ASM-011 | Smoothing of height profiles                                  | 28 m       | `ASSUMED`     |
| ASM-012 | Level of the ground                                           | 0 m        | `ASSUMED`     |
| ASM-013 | Steepest grade allowed in the build                           | 0.08 ratio | `ASSUMED`     |
| ASM-014 | Distance between columns                                      | 32 m       | `ASSUMED`     |
| ASM-015 | Column width                                                  | 1.8 m      | `ASSUMED`     |
| ASM-016 | Parapet height                                                | 0.95 m     | `ASSUMED`     |
| ASM-017 | Width of one booth channel with its island                    | 4.4 m      | `ASSUMED`     |
| ASM-018 | Length of a booth island                                      | 26 m       | `ASSUMED`     |
| ASM-019 | Underside of the plaza roof                                   | 5.9 m      | `ESTIMATED`   |
| ASM-020 | Height of the Airport Rail Link deck above the expressway     | 7.5 m      | `ASSUMED`     |
| ASM-021 | Height of a building with no data                             | 9.5 m      | `PLACEHOLDER` |
| ASM-022 | Storey height                                                 | 3.3 m      | `ASSUMED`     |
| ASM-023 | Width of a small street                                       | 5.5 m      | `PLACEHOLDER` |
| ASM-024 | Distance between lamp posts                                   | 38 m       | `ASSUMED`     |
| ASM-025 | Height of lamp posts                                          | 10.5 m     | `ASSUMED`     |
| ASM-026 | Dash length of a lane line                                    | 3 m        | `ESTIMATED`   |
| ASM-027 | Gap between dashes                                            | 9 m        | `ESTIMATED`   |
| ASM-028 | Free speed on the main roads                                  | 80 km/h    | `ASSUMED`     |
| ASM-029 | Free speed on the ramps                                       | 55 km/h    | `ASSUMED`     |
| ASM-030 | Vehicles per lane and kilometre                               | 9 veh/km   | `ASSUMED`     |
| ASM-031 | Position and size of trees, poles, signs and roadside objects | 1 factor   | `PLACEHOLDER` |
| ASM-032 | Closed ends and barriers                                      | 1 flag     | `ASSUMED`     |

## 7. Verified, estimated and assumed

| Data                                                    | Status in the game                            | Basis                                                                 |
| ------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------- |
| Anything                                                | **Nothing is `VERIFIED`**                     |                                                                       |
| Lanes of the 12 roads                                   | 28 stretches `HIGH_CONFIDENCE`, 3 `ESTIMATED` | Counted in videos by one reader; the owner skipped a second reading   |
| Which roads connect                                     | 25 turns confirmed and 37 not confirmed       | Drive videos; unconfirmed turns are closed or not drivable            |
| Booth channels: ten, tenth closed                       | High confidence                               | Videos and two notices                                                |
| Road lines                                              | `ESTIMATED`                                   | OpenStreetMap, smoothed; ramps moved by up to 9.6 m beside main roads |
| Heights                                                 | `ESTIMATED`                                   | Package 6 design estimate, changed by up to 4.2 m to keep decks apart |
| Clear heights, decks, columns, lane widths, tapers      | `ASSUMED`                                     | Registry                                                              |
| Building outlines                                       | Mapped                                        | OpenStreetMap                                                         |
| Building heights                                        | `ESTIMATED` for 188 of 2,782 buildings        | The rest are placeholders by outline size                             |
| Street widths, lamps, poles, signs, most trees, posters | `PLACEHOLDER` or `ASSUMED`                    | Placed by rule                                                        |

## 8. Validation

`npm run check` ends with **exit code 0**: formatting, lint, types, 222 tests in 24 files, the production build, both worlds, and all five research validators (traffic, audit, verification, reconciliation, evidence). The research tests are unchanged and pass.

New tests cover the assumption registry and evidence rules, world loading, road and height geometry, connections, vehicle physics, collisions, traffic, cameras, settings, weather and the controller. An automatic driver follows four routes through the real world data without touching a barrier.

Mistakes that the tests found and that are fixed: a barrier across the road where ramps join, vehicles stuck at the closed lanes of road 0015, and sectors that waited for ever after a change of start point.

## 9. Browser tests

Chrome on Linux, **software rendering, no graphics card**.

**14 of 14 browser tests pass** in 4.4 minutes: 11 through WebGL 2, 2 through WebGPU, 1 against the development server.

They cover menu, driving, pause, evidence overlay, day, night, rain, repeated loading, and missing files, through WebGL 2, and drawing both worlds through WebGPU. Firefox, Safari, a physical graphics card, a real controller and the sound itself were **not** tested.

## 10. Performance

**Smooth running is not shown.** No graphics card was available; software drawing gives under one frame a second and says nothing about a real computer.

| Measure                    | Result                                                | Budget                |
| -------------------------- | ----------------------------------------------------- | --------------------- |
| Draw calls                 | 220 to 360                                            | 500                   |
| Triangles with shadows     | 1.8 million (medium), 2.3 million (high)              | 1.5 million: **over** |
| Graphics memory            | 205 MB (medium, 960 x 540), 270 MB (high, 1280 x 720) | 512 MB                |
| JavaScript memory          | 100 to 150 MB                                         | 300 MB                |
| Physics and traffic        | 2 to 3 ms per frame, 12 steps each                    | part of 8 ms          |
| Meshing the densest sector | 53 ms in all, one step of about 40 ms                 | a possible hitch      |

## 11. Pictures

Taken from the running build in software rendering.

|                                                               |                                                      |
| ------------------------------------------------------------- | ---------------------------------------------------- |
| ![Cockpit](images/package-11/cockpit.webp)                    | ![Ramp](images/package-11/ramp.webp)                 |
| ![Night](images/package-11/night.webp)                        | ![Rain](images/package-11/rain.webp)                 |
| ![Interchange from above](images/package-11/interchange.webp) | ![Developer overlay](images/package-11/overlay.webp) |

A short recording is delivered beside this report. It was drawn frame by frame, so it shows the motion but not the speed at which the game runs.

## 12. Blockers

1. **No measurement on a real graphics card.** Quality and performance cannot be balanced without one.
2. **No licensed production car** with a right-hand-drive interior.
3. **No checked position, height or clear height.** The research gates stay open, as before.
4. **No licensed scanned materials or building fronts.** Generated surfaces will not reach a photographic look.

## 13. Recommended package 12

**Make it run well and look right on one stretch**, instead of adding area.

1. Run the build on two or three real computers; the overlay shows the figures. Set quality levels from them.
2. Move meshing to a worker, bring triangles under the budget, add cascaded shadows and ambient occlusion.
3. Take the best-supported stretch, road 0002 between stations 1,539 and 2,350, to a finished standard: scanned materials with clear licences, building fronts with depth, kerbs and pavements.
4. Better traffic bodies, working mirrors, wipers and spray.
5. A first activity: a timed run between two start points.

The owner needs to provide or decide: a computer with a graphics card for the measurements, and whether to buy or commission a production-style car.
