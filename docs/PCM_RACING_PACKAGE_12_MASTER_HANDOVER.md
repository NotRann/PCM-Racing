# Package 12 handover: visual realism and the first finished stretch

30 December 2026. **Result:** road 0002 between stations 1,539 and 2,350 has new surfaces, building fronts, roadside, vehicles, cockpit and light. It looks much better than package 11 and is **not photorealistic**. The [visual review](VISUAL_REVIEW_PACKAGE_12.md) says plainly what still looks wrong.

## 1. Commits

- Start: `5bae258` (`main` after package 11).
- End: the last commit of this branch, which adds this file. Nothing was pushed to `main` and nothing was merged.

## 2. Branch

`development/pcm-racing-visual-realism`

## 3. Files

65 added, 39 modified, 1 removed. The removed file held the old generated car bodies, which the new models replace. No research record was changed.

<details><summary>Added</summary>

- `docs/PCM_RACING_PACKAGE_12_MASTER_HANDOVER.md`
- `docs/VEHICLE_SOURCING_PLAN.md`
- `docs/VISUAL_REVIEW_PACKAGE_12.md`
- `docs/images/package-12/chase-day-compare.webp`
- `docs/images/package-12/cockpit-compare.webp`
- `docs/images/package-12/cockpit-night.webp`
- `docs/images/package-12/cockpit-rain.webp`
- `docs/images/package-12/cockpit.webp`
- `docs/images/package-12/deck-morning-compare.webp`
- `docs/images/package-12/fronts-compare.webp`
- `docs/images/package-12/night-compare.webp`
- `docs/images/package-12/overcast-compare.webp`
- `docs/images/package-12/overview-compare.webp`
- `docs/images/package-12/pickup-chase-day.webp`
- `docs/images/package-12/pickup-rain-night.webp`
- `docs/images/package-12/rain-compare.webp`
- `docs/images/package-12/rain-night-compare.webp`
- `docs/images/package-12/roadside-compare.webp`
- `docs/images/package-12/run.webp`
- `docs/images/package-12/shops.webp`
- `docs/images/package-12/street.webp`
- `docs/images/package-12/sunset-compare.webp`
- `docs/images/package-12/under-deck-compare.webp`
- `public/assets/textures/asphalt-normal.webp`
- `public/assets/textures/asphalt.webp`
- `public/assets/textures/concrete-normal.webp`
- `public/assets/textures/concrete.webp`
- `public/assets/textures/road-wear.webp`
- `public/assets/textures/streaks.webp`
- `public/assets/vehicles/bus.glb`
- `public/assets/vehicles/hatchback.glb`
- `public/assets/vehicles/motorcycle.glb`
- `public/assets/vehicles/pickup-hero.glb`
- `public/assets/vehicles/pickup.glb`
- `public/assets/vehicles/sedan.glb`
- `public/assets/vehicles/suv.glb`
- `public/assets/vehicles/truck.glb`
- `public/assets/vehicles/van.glb`
- `references/assets/ASSET-RECORDS.json`
- `scripts/validate-assets.ts`
- `src/gameplay/timedRun.ts`
- `src/rendering/cityMeshData.ts`
- `src/rendering/facadeMesh.ts`
- `src/rendering/mirrors.ts`
- `src/rendering/propField.ts`
- `src/rendering/routeMarkers.ts`
- `src/rendering/sectorBuild.ts`
- `src/rendering/sectorBuilder.ts`
- `src/rendering/sectorWorker.ts`
- `src/rendering/spray.ts`
- `src/rendering/streetLights.ts`
- `src/rendering/vehicleModels.ts`
- `src/rendering/wallLayers.ts`
- `src/rendering/windscreen.ts`
- `tests/e2e/realism.spec.ts`
- `tests/unit/assets.test.ts`
- `tests/unit/realism.test.ts`
- `tests/unit/timedRun.test.ts`
- `tools/README.md`
- `tools/textures/make.py`
- `tools/vehicles/bodies.py`
- `tools/vehicles/export.py`
- `tools/vehicles/kit.py`
- `tools/vehicles/parts.py`
- `tools/vehicles/preview.py`

</details>

<details><summary>Modified</summary>

- `.github/workflows/ci.yml`
- `.gitignore`
- `README.md`
- `docs/ASSETS.md`
- `docs/BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md`
- `docs/BANGKOK_PROTOTYPE_01_WORLD_BUILD.md`
- `docs/REALISM_STANDARD.md`
- `docs/RENDERING.md`
- `docs/ROADMAP.md`
- `docs/VEHICLE_ASSET_PIPELINE.md`
- `package.json`
- `src/app.ts`
- `src/gameplay/settings.ts`
- `src/rendering/carMaterial.ts`
- `src/rendering/cityMesh.ts`
- `src/rendering/engine.ts`
- `src/rendering/materials.ts`
- `src/rendering/props.ts`
- `src/rendering/quality.ts`
- `src/rendering/rain.ts`
- `src/rendering/sectorRenderer.ts`
- `src/rendering/skyLighting.ts`
- `src/rendering/textures.ts`
- `src/rendering/trafficRenderer.ts`
- `src/rendering/vehicleVisual.ts`
- `src/roads/corridorMesh.ts`
- `src/roads/sectorMesh.ts`
- `src/traffic/simulation.ts`
- `src/ui/gameUi.ts`
- `src/ui/hud.ts`
- `src/ui/style.css`
- `src/vehicles/catalog.ts`
- `src/world/data/assumptions/assumption-registry.ts`
- `src/world/data/assumptions/world-parameters.ts`
- `src/world/worldFormat.ts`
- `tests/e2e/bangkok.spec.ts`
- `world-data/bkk-ddm-01/roads.ts`
- `world-data/bkk-ddm-01/scenery.ts`
- `world-data/bkk-ddm-01/world.ts`

</details>

<details><summary>Removed</summary>

- `src/rendering/carBody.ts`

</details>

### What was only on paper before

Checked at the start, because the brief asked for it.

| Part                                  | At `5bae258`                                | Now                                                |
| ------------------------------------- | ------------------------------------------- | -------------------------------------------------- |
| Vehicle pipeline, models, loader      | Design document; one licensed car           | Tools, eight original models and a player's pickup |
| Licence records                       | A table in a document                       | Machine-readable, checked by `npm run check`       |
| Mirrors, wipers, drops, spray         | Not present; mirrors showed the sky         | Working                                            |
| Nested shadows, ambient occlusion     | Not present                                 | Working                                            |
| Meshing on a second thread            | Not present; one sector blocked for 40 ms   | Working, with a fallback on the main thread        |
| Detail levels for traffic and objects | None for traffic; whole sectors for objects | Per vehicle and per object                         |
| Timed run                             | Not present                                 | Working                                            |
| Streaming, physics, traffic, evidence | Working                                     | Unchanged in principle                             |

## 4. Visual improvements

- **Road**: asphalt with stones, cracks, sealed joints, repairs, tyre marks, oil, grit, drain inlets and finger joints; wet film and puddles.
- **Structures**: weathered concrete, down pipes, bearings, reflectors, striped column feet, darker undersides.
- **Buildings**: 82 buildings within 80 m got openings with depth, balconies, shades, shop fronts, air conditioners, awnings, laundry and roof sheds.
- **Roadside**: footways with kerbs, yard walls, stalls, parked motorcycles, planters, bins, spirit houses; denser trees.
- **Vehicles**: an original pickup with a right-hand-drive cabin; eight traffic classes with different outlines and three detail levels.
- **Cockpit**: three mirrors that show the world, a live cluster, drops and trails on the glass, wipers that follow the rain.
- **Light**: nested shadows to 260 m, ambient occlusion, an environment map with city and ground, real lights at the nearest lamps, lamp pools of traffic, brighter evenings.
- **Rain**: spray behind wheels, no rain inside the cabin.

All added details that are not on record follow new assumptions ASM-033 to ASM-035. No road, lane, height or outline was moved.

## 5. Performance improvements

High quality, 1280 x 720, WebGL 2, same places. Counts are for one frame and include shadows and effects; mirrors add one picture per frame in the cockpit.

| View                   | Draw calls before | now, pickup | Triangles before | now, pickup |
| ---------------------- | ----------------- | ----------- | ---------------- | ----------- |
| Road by day            | 294               | 242         | 2.23 M           | 1.59 M      |
| Rain at night          | 228               | 161         | 1.51 M           | 0.76 M      |
| Cockpit by day         | 327 (no mirrors)  | 332         | 2.40 M           | 2.67 M      |
| Cockpit in rain        | not possible      | 351         | not possible     | 2.83 M      |
| Cockpit at night       | not measured      | 240         | not measured     | 1.44 M      |
| Road by day, medium    | not measured      | 189         | not measured     | 1.35 M      |
| Cockpit by day, medium | not measured      | 264         | not measured     | 2.07 M      |
| Road by day, low       | not measured      | 154         | not measured     | 1.04 M      |

With the concept coupé in both, over the twelve compared views, draw calls went from 218–337 to 191–343 and triangles from 1.47–2.40 M to 0.81–1.98 M. The coupé has many separate parts.

| Target of the brief                 | Result                                                                                                                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Under 300 draw calls in the stretch | Met outside the car with the pickup, and in the cockpit on medium and at night. **Missed** in the cockpit on high (332 to 351) and in some views with the coupé (up to 343) |
| Towards 1.5 million triangles       | Met outside on medium and low, close on high (1.6 M). **Missed** in the cockpit by day                                                                                      |
| Memory                              | GPU 215 to 237 MB with the pickup (budget 512), was 246 to 249; JavaScript heap 150 to 210 MB (budget 300)                                                                  |
| No long blocking meshing            | Building a sector's meshes, up to about 190 ms on this processor, runs on a second thread. Upload is spread over frames                                                     |
| Stable timestep                     | Still 120 fixed steps a second                                                                                                                                              |
| Repeated loading                    | 532 unloads in the browser test: GPU memory stayed at 52 MB in the test world                                                                                               |

How: every kind of roadside object is one draw call for the whole city; detail is chosen per object; what is behind the camera is not sent; the ground is one call; distant shadows contain large things only; simple shapes throw the shadows of detailed cars; distant traffic moves in longer steps. Texture compression was considered and left out, with reasons in [RENDERING.md](RENDERING.md).

## 6. Hardware used

A cloud container: two processor cores (Intel Xeon, 2.3 GHz), 15 GB of memory, **no graphics card**. Chrome drew everything in software (SwiftShader).

## 7. Frame rate and frame time

**No frame rate on real hardware was measured, and none is claimed.** Software drawing runs at about one frame a second at this size and says nothing about a real card. GPU time is not available there. The CPU time that the profiler shows (31 to 79 ms per frame) is mostly the software renderer. To measure on a real computer: open the game with `?profile`, press H, and read frame, CPU and GPU time in the stretch for each quality level.

## 8. Tests

- `npm run check`: passes. 260 unit tests in 27 files (222 before), all research validators, 11 asset records for 16 files.
- Browser: **16 of 16 pass** locally: 13 on WebGL 2, 2 on WebGPU, 1 on the development server. New are the cockpit test (mirrors, wipers, rain, night, change of vehicle, sectors along the stretch) and the timed-run test.
- High quality on WebGPU was also run by hand in software, cockpit in rain: no errors, correct picture. **WebGPU has not been tried on a real card.**
- Pictures were compared by eye at twelve fixed places. There is no automatic comparison of pictures.

## 9. Pictures

![Cockpit in rain](images/package-12/cockpit-rain.webp)

![Before and after, road by day](images/package-12/chase-day-compare.webp)

![Shophouses beside the stretch](images/package-12/shops.webp)

![Before and after, rain at night](images/package-12/rain-night-compare.webp)

All twenty pictures are in the [visual review](VISUAL_REVIEW_PACKAGE_12.md).

## 10. Vehicles and licences

- The pickup and all traffic are **original designs of this project**, made with programs written by Claude (AI). They are no production vehicles and copy none. The pickup is not a Toyota Hilux Revo.
- The concept coupé stays, CC BY 4.0, with attribution in the credits.
- No production vehicle is licensed. Nothing was bought, commissioned or requested. The specification and four ways to a production car are in the [sourcing plan](VEHICLE_SOURCING_PLAN.md).
- No external texture or scan is used. Every file in `public/assets` has a record in `references/assets/ASSET-RECORDS.json`.
- The repository has no licence file of its own, so the terms for others to use the original assets are open.

## 11. Remaining visual limits

Dark asphalt at sunset; shade that is too blue; building glass that reflects only the sky; trees of leaf cards; a patterned ground; flat buildings outside the stretch; wet roads that do not reflect vehicles; no people; a washed-out bonnet and a wavy window pillar in the cockpit; cracks that repeat; visible switches of detail. Reasons and order are in the review.

## 12. Not implemented

- Mirrors, wipers and drops in the concept coupé; a cabin for the sedan.
- Reflections of vehicles and buildings on wet roads; separate contact shadows; shadows from headlights and lamps.
- Blending between detail levels, occlusion culling, texture compression and streaming.
- Drivers, people, moving motorcycles and tuk-tuks on streets. Motorcycles are only parked, because they are not allowed on the expressway.
- Drops on side windows and paint, a centre screen with content, opening doors.
- Regions other than Bangkok. The shared systems hold nothing about Bangkok, but no second region has proved that.

## 13. Blockers

1. **No real graphics card** to measure on. Every decision about quality levels rests on counts.
2. **No scanned materials**: the CC0 libraries could not be reached from the build machine.
3. **No rights to a production vehicle**, and no decision on how to get one.
4. **No permitted pictures of the real fronts and structures** beside the stretch, so they stay invented.
5. **Nobody but the author has reviewed the picture.**

## 14. Recommended package 13

**"The stretch at evening, on a real computer."**

1. Measure the three quality levels on at least one real card, WebGPU and WebGL 2, and set the budgets by the result.
2. Fix what is in every picture: evening light and blue shade, building glass with reflections of the surroundings, trees, ground.
3. Let wet roads reflect vehicles, signs and lamps on high quality.
4. Bring the cockpit under 300 draw calls: fewer objects in the mirrors, joined parts.
5. Give the pickup grain, stitching, better lamps and a clean pillar; blend detail levels.
6. Ask someone else to judge the stretch against the checklist of the realism standard.

Decisions of the owner: which computer to measure on, whether to commission a vehicle, and which licence the repository should carry.
