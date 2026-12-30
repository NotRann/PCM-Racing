# Package 13 handover: evening, reflections, plants and a benchmark

30 December 2026. **Result:** the finished stretch (road 0002, stations 1,539 to 2,350) has a real evening, wet roads that reflect what stands around them, better glass, grown trees and a polished pickup. Draw calls stay below 250 on the main road. **The package is not fully complete:** no measurement on a physical graphics card had been imported, and nobody but the author has reviewed the pictures. It is **not photorealistic**.

## 1. Start

`main` and `development/pcm-racing-visual-realism`, both at `36b11d94314de099c1f977689fc1a1cd84d4642a` (package 12).

## 2. Branch

`development/pcm-racing-showcase-evening`. The final commit is the last one of the branch, which adds this file; the report to the owner names it. Nothing was pushed to `main` and nothing was merged.

## 3. Summary

| Exit criterion                          | State     | Remark                                                                |
| --------------------------------------- | --------- | --------------------------------------------------------------------- |
| 1. Evening lighting                     | COMPLETE  | Late afternoon to night in one profile                                |
| 2. Building glass and reflections       | COMPLETE  | Only the 82 detailed buildings                                        |
| 3. Vegetation is no leaf-card cloud     | COMPLETE  | Still stiff close up                                                  |
| 4. Ground is no flat repeated pattern   | PARTIAL   | Varied from the road; blurred and grainy at eye level                 |
| 5. Wet-road reflections                 | COMPLETE  | Medium and high                                                       |
| 6. Pickup cockpit and exterior polished | PARTIAL   | Lamp reflectors, bonnet shape and door cards are still simple         |
| 7. Changes of detail                    | COMPLETE  | Road meshes still switch at 480 m                                     |
| 8. Cockpit cost reduced or explained    | COMPLETE  | 3 to 8% fewer draw calls by day and in rain, 7% more at night; see 13 |
| 9. Repeatable benchmark                 | COMPLETE  | [How it works](BENCHMARK.md)                                          |
| 10. Real hardware                       | OWNER-RUN | Reported by the owner after this package; results not imported yet    |
| 11. Visual comparisons                  | COMPLETE  | 19 pairs                                                              |
| 12. Independent review                  | PENDING   | [Form is ready](INDEPENDENT_REVIEW_PACKAGE_13.md)                     |
| 13. Asset rights                        | COMPLETE  | 13 records, 26 files                                                  |
| 14. Automated tests                     | COMPLETE  | See 14                                                                |

## 4. Files

43 added, 40 modified, 0 removed. No research record was changed. Assumption ASM-036 was added; the others are as they were.

<details><summary>Added</summary>

- `docs/BENCHMARK.md`
- `docs/INDEPENDENT_REVIEW_PACKAGE_13.md`
- `docs/PCM_RACING_PACKAGE_13_MASTER_HANDOVER.md`
- `docs/VISUAL_REVIEW_PACKAGE_13.md`
- `docs/images/package-13/blue-compare.webp`
- `docs/images/package-13/cockpit-day-compare.webp`
- `docs/images/package-13/cockpit-night-compare.webp`
- `docs/images/package-13/cockpit-rain-compare.webp`
- `docs/images/package-13/cockpit-sunset-compare.webp`
- `docs/images/package-13/fronts-compare.webp`
- `docs/images/package-13/golden-compare.webp`
- `docs/images/package-13/late-compare.webp`
- `docs/images/package-13/night-compare.webp`
- `docs/images/package-13/overview-compare.webp`
- `docs/images/package-13/rain-night-compare.webp`
- `docs/images/package-13/street-compare.webp`
- `docs/images/package-13/sunset-compare.webp`
- `docs/images/package-13/trees-compare.webp`
- `docs/images/package-13/under-compare.webp`
- `docs/images/package-13/west-blue-compare.webp`
- `docs/images/package-13/west-golden-compare.webp`
- `docs/images/package-13/west-sunset-compare.webp`
- `docs/images/package-13/wet-compare.webp`
- `public/assets/plants/grass.webp`
- `public/assets/plants/leaves.webp`
- `public/assets/plants/palm.glb`
- `public/assets/plants/shrub.glb`
- `public/assets/plants/tree-broad.glb`
- `public/assets/plants/tree-round.glb`
- `public/assets/plants/tree-slim.glb`
- `public/assets/plants/tree-young.glb`
- `public/assets/textures/grain-normal.webp`
- `public/assets/textures/weave-normal.webp`
- `src/environment/lightingProfiles.ts`
- `src/gameplay/benchmark.ts`
- `src/rendering/contactShadow.ts`
- `src/rendering/detailFade.ts`
- `src/rendering/plants.ts`
- `src/rendering/roadReflection.ts`
- `src/rendering/surroundings.ts`
- `tests/e2e/showcase.spec.ts`
- `tests/unit/showcase.test.ts`
- `tools/plants/make.py`

</details>

<details><summary>Modified</summary>

- `README.md`
- `docs/ASSETS.md`
- `docs/BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md`
- `docs/BANGKOK_PROTOTYPE_01_WORLD_BUILD.md`
- `docs/REALISM_STANDARD.md`
- `docs/RENDERING.md`
- `docs/ROADMAP.md`
- `public/assets/vehicles/pickup-hero.glb`
- `references/assets/ASSET-RECORDS.json`
- `src/app.ts`
- `src/core/performance.ts`
- `src/main.ts`
- `src/rendering/carMaterial.ts`
- `src/rendering/engine.ts`
- `src/rendering/facadeMesh.ts`
- `src/rendering/materials.ts`
- `src/rendering/mirrors.ts`
- `src/rendering/propField.ts`
- `src/rendering/props.ts`
- `src/rendering/quality.ts`
- `src/rendering/sectorRenderer.ts`
- `src/rendering/skyLighting.ts`
- `src/rendering/textures.ts`
- `src/rendering/trafficRenderer.ts`
- `src/rendering/vehicleModels.ts`
- `src/rendering/vehicleVisual.ts`
- `src/roads/corridorMesh.ts`
- `src/roads/sectorMesh.ts`
- `src/traffic/simulation.ts`
- `src/ui/gameUi.ts`
- `src/ui/style.css`
- `src/world/data/assumptions/assumption-registry.ts`
- `src/world/data/assumptions/world-parameters.ts`
- `src/world/worldFormat.ts`
- `tests/unit/realism.test.ts`
- `tools/README.md`
- `tools/textures/make.py`
- `tools/vehicles/kit.py`
- `tools/vehicles/parts.py`
- `world-data/bkk-ddm-01/scenery.ts`

</details>

## 5. Evening light

- `lightingProfiles.ts` holds sun, sky, fill, haze, afterglow, exposure and lamps for nine heights of the sun. The values are balanced by eye, not measured in Bangkok.
- Shade is lighter and less blue. After sunset a blue hour follows, with afterglow on the side of the sun.
- The sky near the sun is squeezed in brightness and coloured by the sun, so driving towards it no longer whitens the picture.
- The road is darker below decks, and vehicles have a dark patch below them.

## 6. Buildings, ground and plants

- **Glass**: clear, tinted or mirror film for each building; curtains, blinds or a dark room behind; reflections of the surroundings.
- **Ground**: soil, worn grass, tar, weeds and puddles that run into each other; tufts of grass near the stretch; a concrete edge and gutter around detailed buildings.
- **Plants**: four tree shapes, a palm, a shrub and grass, made by `tools/plants/make.py`. No species is claimed.

## 7. Wet roads

The scene is drawn once more from below the road and roughened by puddle, film and viewing angle. Vehicles, lamps, signs, buildings and decks show. The picture is looked up by position, so it may be a frame old without slipping. Low quality has none.

## 8. Pickup and cockpit

- A clean window pillar instead of the wavy cut; grained plastic, woven seats, stitching on seats, wheel and dashboard; a centre screen with compass and clock; ribs in the rear lamps; tread on the tyres.
- The bonnet reflects its surroundings instead of bare sky, and looks less washed out.
- The four wheels are one draw call. Lamp lenses are not drawn from the driver's seat. Mirrors leave out ground details. All three mirrors work as before, and the car keeps right-hand drive.
- It is still an original design, not a copy of a production model.

## 9. Changes of detail

Trees, objects and traffic blend over 12 m by a fixed pattern of pixels. Fittings on building fronts thin out between 118 and 136 m. Both versions are drawn while they blend, which costs a few draw calls.

## 10. Benchmark

**Speed test**, then **Full benchmark** in the menu, or `?benchmark=low,medium,high&backends=webgl,webgpu`. Seven cases at 1920 x 1080 with fixed car, place, time, date, weather and traffic seed; warm-up; median of three runs; text to copy and a file to save. It covers average and 1% low frame rate, frame time, script and graphics time, draw calls, triangles, memory, start-up of each case, sector loading and long frames. [Instructions and definitions](BENCHMARK.md).

## 11. Real hardware

> Added with package 14: the owner reports having run the benchmark since. The report has not been imported yet; see [BENCHMARK.md](BENCHMARK.md).

When this package was finished, no specifications and no results existed. Whether the target of 60 fps is met cannot be said from the repository.

## 12. WebGL 2 and WebGPU

Both draw the stretch. The cockpit in rain at high quality was also checked by eye through WebGPU, with mirrors and road reflection. WebGPU has only ever run on a software adapter.

The full benchmark ran through all six combinations **in software**, once each instead of three times. That proves the procedure, not the speed. Frame rates are left out on purpose.

At the place of the benchmark, the settled draw calls at high quality are 228 at 16:00, 230 at sunset and 172 at night.

## 13. Comparison with package 12

High quality, WebGL 2, 1280 x 720, pickup, same views. Mean over 12 frames. For package 12, the rows without a mark come from one frame, which there hardly differs from the mean.

| View                     | Draw calls, package 12 | Package 13 | Triangles, package 12 | Package 13 |
| ------------------------ | ---------------------- | ---------- | --------------------- | ---------- |
| Road, 16:00              | 242                    | 220        | 1.95 M                | 1.75 M     |
| Golden hour              | 231                    | 218        | 1.73 M                | 1.55 M     |
| Sunset                   | 236                    | 214        | 1.74 M                | 1.53 M     |
| Blue hour                | 149                    | 166        | 0.77 M                | 0.94 M     |
| Night                    | 150                    | 167        | 0.79 M                | 0.92 M     |
| Rain at night            | 149                    | 214        | 0.75 M                | 1.35 M     |
| Below the deck           | 253                    | 233        | 1.69 M                | 1.63 M     |
| Overview                 | 239                    | 219        | 1.61 M                | 1.66 M     |
| Cockpit by day (mean)    | 317                    | 297        | 2.92 M                | 2.90 M     |
| Cockpit at sunset (mean) | 306                    | 283        | 3.06 M                | 3.08 M     |
| Cockpit at night (mean)  | 217                    | 232        | 1.61 M                | 2.06 M     |
| Cockpit in rain (mean)   | 328                    | 312        | 3.00 M                | 3.20 M     |

- The highest single frame was 259 on the main road (rain at night) and 321 in the cockpit (rain). Package 12 stated 332 to 351 for the cockpit.
- Graphics memory reported by three.js: 246 to 271 MB, against 212 to 238 MB. JavaScript heap: about 150 to 160 MB, as before.
- Triangles in the cockpit are twice the budget of 1.5 million. That was so in package 12 as well.
- [Cost of each feature](VISUAL_REVIEW_PACKAGE_13.md#cost-of-each-feature).

## 14. Tests

- `npm run check`: passed. 274 unit tests, build and all validators.
- `npm run test:e2e`: 20 of 20 passed on the build machine, 17 with WebGL 2, 2 with WebGPU, 1 against the development server. New ones cover the evening, rain, resizing, high quality in both cameras, and the benchmark.
- Covered before and passed again: vehicle change, cameras, mirrors, wipers, timed run, repeated trips without growing memory, missing world data, a browser without WebGPU or WebGL 2.
- GitHub's own run for package 12 on `main` failed in one browser test: the test read the road below the car before the first physics step after a jump. The test waits for it now. `main` stays red until this branch is merged. GitHub runs its checks only for `main` and for pull requests, so it has not checked this branch yet.
- Physics code was not changed, and its tests pass unchanged.
- **Not tested:** any physical graphics card, Firefox, Safari, a real phone, and loss of the graphics device.

## 15. Pictures

[Visual review with 19 pairs](VISUAL_REVIEW_PACKAGE_13.md)

## 16. Independent review

**PENDING.** The [form](INDEPENDENT_REVIEW_PACKAGE_13.md) is for someone who did not work on this package.

## 17. Asset licences

Ten files are new: eight plant files and two cabin textures. All were computed by programs in `tools/`. Nothing was downloaded, bought or commissioned, and no manufacturer was contacted. `npm run assets:validate` checks 26 files against 13 records. The only third-party asset is still the concept coupé (CC BY 4.0).

## 18. Known issues

The [visual review](VISUAL_REVIEW_PACKAGE_13.md#what-is-still-visibly-unrealistic) lists eleven. The most visible are the plain city behind the stretch, the pale sunset against the light, no people, stiff leaves close up, and ground that blurs at eye level.

## 19. Blockers

| What                           | Who                 | How                                                                                                                      |
| ------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Measurement on a graphics card | Owner               | Done according to the owner; send the report ([steps](BENCHMARK.md#on-your-own-computer))                                |
| Review by a second person      | Owner names someone | [Form](INDEPENDENT_REVIEW_PACKAGE_13.md)                                                                                 |
| Playable page                  | Owner               | Settings, Pages, branch `gh-pages`, folder `/ (root)`. It shows `main`, so this package appears there only after a merge |
| Licence of the repository      | Owner               | Not decided                                                                                                              |

## 20. Recommended package 14

1. **Measure first**, then settle the triangle budget and the defaults for low, medium and high.
2. **The city behind the stretch**: simple openings, roofs and glass for the buildings in view, since they now spoil most pictures.
3. **Life**: drivers and riders, then people and moving traffic on the streets below.
4. **Plants and ground up close**: wind, softer leaf sprays, kerbs, heaps, litter.
5. **Sound**: check the synthesised engine, tyres, wind and rain by ear with a second person.
