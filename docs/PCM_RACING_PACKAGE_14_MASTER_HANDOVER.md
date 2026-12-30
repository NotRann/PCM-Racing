# Package 14 handover: a living city, depth and sound

30 December 2026. **Result:** the city around the finished stretch has depth up to the horizon, people live in its streets, cars and motorcycles have drivers, plants move in the wind, and all sound was made anew. **Open:** the owner's benchmark results are not imported, nobody has listened to the sound, and nobody but the author has reviewed the pictures. It is **not photorealistic** and **not a verified copy of Bangkok**. The map was not expanded.

## 1. Start

`development/pcm-racing-showcase-evening` at `81fab5b` (package 13).

## 2. Branch

`development/pcm-racing-living-bangkok`. The final commit is the last one of the branch, which adds this file; the report to the owner names it. Nothing was pushed to `main` and nothing was merged.

## 3. Summary

| Exit criterion                         | State            | Remark                                                              |
| -------------------------------------- | ---------------- | ------------------------------------------------------------------- |
| City has visibly more depth            | COMPLETE         | Recessed windows, ledges, roofs, varied shapes                      |
| Flat-box skyline substantially reduced | COMPLETE         | Closed city to the horizon; far blocks stay plain                   |
| Drivers and riders                     | COMPLETE         | Not in buses and lorries, whose glass is dark                       |
| Pedestrians and street activity        | COMPLETE         | They do not react or cross roads                                    |
| Vegetation and ground more convincing  | PARTIAL          | Better in shape and motion; still blurred and cushion-like close up |
| Driving and environmental sound        | BUILT, NOT HEARD | Measured, but no person has listened yet                            |
| Quality settings coherent              | COMPLETE         | Checked by eye and by test on all three                             |
| Performance against the baseline       | PARTIAL          | Work per frame compared with package 13; owner's times not imported |
| No invented benchmark results          | COMPLETE         | None is quoted                                                      |
| Tests pass                             | COMPLETE         | Two limits for draw calls were raised; see 13                       |
| Asset provenance                       | COMPLETE         | 14 records, 39 files                                                |
| Visual and audio reviews               | COMPLETE         | Both by the author                                                  |

## 4. Files

54 added, 55 modified, 0 removed. No research record was changed. Assumptions ASM-037 to ASM-041 were added, and the wording of ASM-034 was extended.

<details><summary>Added</summary>

- `docs/AUDIO_REVIEW_PACKAGE_14.md`
- `docs/PCM_RACING_PACKAGE_14_MASTER_HANDOVER.md`
- `docs/VISUAL_REVIEW_PACKAGE_14.md`
- `docs/images/package-14/cockpit-day-compare.webp`
- `docs/images/package-14/cockpit-rain-compare.webp`
- `docs/images/package-14/day-compare.webp`
- `docs/images/package-14/driver-compare.webp`
- `docs/images/package-14/express-compare.webp`
- `docs/images/package-14/kerb-compare.webp`
- `docs/images/package-14/night-compare.webp`
- `docs/images/package-14/people-compare.webp`
- `docs/images/package-14/rain-compare.webp`
- `docs/images/package-14/rider.webp`
- `docs/images/package-14/roofs-compare.webp`
- `docs/images/package-14/skyline-compare.webp`
- `docs/images/package-14/stall-compare.webp`
- `docs/images/package-14/street-compare.webp`
- `docs/images/package-14/streets-compare.webp`
- `docs/images/package-14/sunset-compare.webp`
- `docs/images/package-14/traffic-compare.webp`
- `docs/images/package-14/trees-compare.webp`
- `docs/images/package-14/walkers-compare.webp`
- `public/assets/people/clerk.glb`
- `public/assets/people/cook.glb`
- `public/assets/people/driver.glb`
- `public/assets/people/elder.glb`
- `public/assets/people/man.glb`
- `public/assets/people/moves.bin`
- `public/assets/people/passenger.glb`
- `public/assets/people/rider-visor.glb`
- `public/assets/people/rider.glb`
- `public/assets/people/student.glb`
- `public/assets/people/woman.glb`
- `public/assets/plants/tree-dense.glb`
- `public/assets/plants/tree-wide.glb`
- `src/audio/engineSynth.ts`
- `src/audio/engineWorklet.ts`
- `src/audio/mixer.ts`
- `src/audio/trafficVoices.ts`
- `src/life/lifeData.ts`
- `src/life/streetLife.ts`
- `src/life/streetTraffic.ts`
- `src/rendering/bounded.ts`
- `src/rendering/horizon.ts`
- `src/rendering/packedMesh.ts`
- `src/rendering/people.ts`
- `tests/e2e/life.spec.ts`
- `tests/unit/city.test.ts`
- `tests/unit/life.test.ts`
- `tests/unit/sound.test.ts`
- `tools/people/make.py`
- `world-data/bkk-ddm-01/infill.ts`
- `world-data/bkk-ddm-01/life.ts`
- `world-data/bkk-ddm-01/occupancy.ts`

</details>

<details><summary>Modified</summary>

- `README.md`
- `docs/ASSETS.md`
- `docs/BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md`
- `docs/BANGKOK_PROTOTYPE_01_WORLD_BUILD.md`
- `docs/BENCHMARK.md`
- `docs/PCM_RACING_PACKAGE_13_MASTER_HANDOVER.md`
- `docs/RENDERING.md`
- `docs/ROADMAP.md`
- `docs/VISUAL_REVIEW_PACKAGE_13.md`
- `public/assets/plants/grass.webp`
- `public/assets/plants/shrub.glb`
- `public/assets/plants/tree-broad.glb`
- `public/assets/plants/tree-round.glb`
- `public/assets/plants/tree-slim.glb`
- `public/assets/plants/tree-young.glb`
- `public/assets/vehicles/hatchback.glb`
- `public/assets/vehicles/pickup.glb`
- `public/assets/vehicles/sedan.glb`
- `public/assets/vehicles/suv.glb`
- `public/assets/vehicles/van.glb`
- `references/assets/ASSET-RECORDS.json`
- `scripts/worlds.ts`
- `src/app.ts`
- `src/audio/carAudio.ts`
- `src/gameplay/settings.ts`
- `src/rendering/carMaterial.ts`
- `src/rendering/cityMesh.ts`
- `src/rendering/engine.ts`
- `src/rendering/materials.ts`
- `src/rendering/plants.ts`
- `src/rendering/propField.ts`
- `src/rendering/props.ts`
- `src/rendering/quality.ts`
- `src/rendering/sectorBuild.ts`
- `src/rendering/sectorRenderer.ts`
- `src/rendering/textures.ts`
- `src/rendering/trafficRenderer.ts`
- `src/rendering/vehicleModels.ts`
- `src/rendering/vehicleVisual.ts`
- `src/rendering/wallLayers.ts`
- `src/roads/corridorMesh.ts`
- `src/traffic/simulation.ts`
- `src/ui/gameUi.ts`
- `src/world/data/assumptions/assumption-registry.ts`
- `src/world/data/assumptions/world-parameters.ts`
- `src/world/worldFormat.ts`
- `tests/e2e/showcase.spec.ts`
- `tests/e2e/webgpu.spec.ts`
- `tests/unit/realism.test.ts`
- `tools/README.md`
- `tools/plants/make.py`
- `tools/vehicles/export.py`
- `tools/vehicles/parts.py`
- `world-data/bkk-ddm-01/scenery.ts`
- `world-data/bkk-ddm-01/world.ts`

</details>

## 5. City

- **Shapes**: houses with pitched and hipped roofs; blocks with parapets; towers with podium, setback and crown. Height, tint, age and equipment vary by a fixed number for each building.
- **Fronts**: ordinary windows are recessed by the material, up to 1.2 m, within 260 m. Ledges, fins and balconies are real geometry near drivable roads.
- **Roofs**: stair heads, sheds, water tanks, cooling towers, air conditioners, masts.
- **Empty plots**: about 5,100 invented houses, shophouses and small blocks along mapped streets. Each is marked `invented` with an id `FILL-n`, apart from mapped buildings and research data.
- **Horizon**: about 3,900 plain blocks in one draw call, beyond the loaded sectors. Recorded towers keep their place.
- No real business, brand or front is shown.

## 6. Pedestrians

- 103 walking lines and 385 places to stand, wait, phone, cook or sit. Tests check that none lies in a building.
- Six figures and a cook with walking and five other movements, bent on the graphics chip. Feet keep pace with the ground.
- Where everybody is follows from the time alone. Nothing is stored for a person, so none can pile up or be left behind. Fewer people at night and in rain.
- Within 90, 170 or 260 m by quality, 220 at most.

## 7. Drivers, riders and street vehicles

- Drivers sit on the right with hands on the wheel, in sedan, hatchback, taxi, SUV, pickup and van, visible within 28 m (medium) or 45 m (high). Sometimes with a passenger.
- Riders with helmets, hands at the bars and feet on the rests. A test compares both with the seat, wheel and machine.
- 29 closed rounds with cars and motorcycles on streets that **stay scenery**. The player still cannot reach them, and a test keeps these vehicles off every drivable lane.

## 8. Plants and ground

- Two more tree shapes, now six; folded leaf sprays; own proportions and tone for each plant; four small plants instead of one tuft. No species is claimed.
- Wind: gusts cross the ground and reach one plant after the other; boughs and leaves add their own movement. Stronger under clouds and in rain.
- Finer grass and soil; dirt in the kerb's angle; leaves, gravel and litter along kerbs and below decks.

## 9. Sound

- Engines are computed cylinder by cylinder on the browser's sound thread, with a voice from each vehicle's data: diesel, small petrol engine, six-cylinder turbo. They respond to speed, load, gear changes and the limiter.
- Tyres, deck joints, wind, brakes, sliding, spray, rain on road and roof, wipers, indicators.
- City roar, wind at height, distant horns and motorcycles, insects at night, echo below decks.
- 3, 6 or 10 vehicles heard where they are, with passing pitch, fading out when they leave.
- Volumes for master, car, city and weather, traffic, effects, and mute (key M). [Audio review with a listening checklist](AUDIO_REVIEW_PACKAGE_14.md).

## 10. Benchmark data

**Owner-run, not imported.** The owner reports having run the package 13 benchmark. The report was looked for in all branches, in the GitHub issues and in the folder the owner shared, and was not found. So no hardware is named and no frame rate is quoted. Documents that called the measurement pending were corrected.

**To import it**: send the copied text or `pcm-racing-benchmark.json`; it goes into [BENCHMARK.md](BENCHMARK.md#results-on-physical-hardware).

## 11. Performance against package 13

Same views, high, WebGL 2, 1280 x 720. Means over 16 settled pictures, measured the same way for both versions on 30 December 2026. These counts hold for any computer. The build machine has no graphics card, so there are no times.

| View            | Draw calls, 13 | Package 14 | Triangles, 13 | Package 14 | Graphics memory, 13 | Package 14 |
| --------------- | -------------- | ---------- | ------------- | ---------- | ------------------- | ---------- |
| Skyline         | 199            | 241        | 1.55 M        | 2.27 M     | 247 MB              | 259 MB     |
| Expressway      | 179            | 232        | 1.25 M        | 2.07 M     | 250 MB              | 267 MB     |
| Rooftops        | 138            | 178        | 1.09 M        | 1.73 M     | 254 MB              | 274 MB     |
| Traffic         | 216            | 252        | 1.55 M        | 2.49 M     | 262 MB              | 296 MB     |
| Day             | 228            | 263        | 1.57 M        | 2.35 M     | 249 MB              | 280 MB     |
| Sunset          | 219            | 254        | 1.64 M        | 2.53 M     | 251 MB              | 284 MB     |
| Night           | 173            | 195        | 0.87 M        | 1.19 M     | 252 MB              | 284 MB     |
| Rain            | 271            | 314        | 2.21 M        | 3.29 M     | 255 MB              | 288 MB     |
| Cockpit by day  | 296            | 349        | 2.99 M        | 4.27 M     | 262 MB              | 296 MB     |
| Cockpit in rain | 310            | 372        | 3.09 M        | 4.59 M     | 263 MB              | 296 MB     |

- JavaScript memory after cleaning up: about 195 to 200 MB, against 150 MB.
- **The package costs speed.** Draw calls on the main road now lie around 230 to 265 by day, partly over the 250 that package 13 kept. Triangles exceed the project's budget of 1.5 million in most day views on high. Medium has 1.86 M in the day view, low 1.33 M.
- How much slower a real computer gets is unknown. A repeat of the owner's benchmark on this branch would show it.

## 12. Quality levels

| Feature                            | Low         | Medium      | High        |
| ---------------------------------- | ----------- | ----------- | ----------- |
| Recessed windows                   | flat        | 6 steps     | 10 steps    |
| Ledges and small equipment up to   | 90 m        | 200 m       | 260 m       |
| People and street vehicles         | 35%, 90 m   | 70%, 170 m  | all, 260 m  |
| Drivers visible within             | never       | 28 m        | 45 m        |
| Wind                               | plants sway | and boughs  | and leaves  |
| Vehicles heard at once             | 3           | 6           | 10          |
| Draw calls and triangles, day view | 192, 1.33 M | 235, 1.86 M | 263, 2.35 M |

All levels keep the city, the horizon, people and plants. Low has dark car glass instead of empty cars.

## 13. Tests

- `npm run check`: passed. 304 unit tests in 32 files, build and all validators.
- `npm run test:e2e` has 26 tests, and **all 26 passed**: 22 with WebGL 2, 3 with WebGPU, 1 against the development server. They were run in groups on the final code, not in one go. The test of the development server failed once, because that server stopped answering; the cause was not found, and it passed three times in a row afterwards.
- **New unit tests**: buildings for every style, height and seed; small parts only near roads; invented buildings marked; horizon; walking lines and places outside buildings; same life at every build; steady walking and feet; numbers by hour, rain and quality; street vehicles keep their number, distance and line, and are forgotten out of range; drivers and riders against wheel, roof and bars; engine pitch, load and clipping; deck joints; choice of voices; volumes, mute and clean-up of sound.
- **New browser tests**: people, vehicles and wind on the streets with four repeated trips and no growth of memory; sound starts with a click, really plays, mutes, and keeps its volume; low, medium and high by day, at night and in rain without shader errors; people through WebGPU at high quality.
- The browser test found a fault that only WebGPU showed: with people in view nothing was drawn. It is fixed and covered.
- **Two limits were raised**: the test for draw calls on the finished stretch from 250 to 280, and in the cockpit from 332 to 385. The new city costs that much; see 11.
- GitHub checks only `main` and pull requests, so it has not checked this branch.

## 14. Browsers and renderers

- Chrome with WebGL 2 and with WebGPU, both in software. WebGPU ran on a software adapter only.
- **Not tested:** any graphics card by the author, Firefox, Safari, a phone.
- Still three.js, Vite and TypeScript in the browser; no new dependency.

## 15. Assets

- New: `public/assets/people/` (11 files) and two trees. Changed: five traffic cars, five plants, one plant picture.
- All were computed by programs in `tools/`. No download, scan, photograph, motion capture, real person, game asset or bought model.
- Sound is computed while the game runs. There is no sound file.
- `npm run assets:validate`: 14 records, 39 files. The only third-party asset is still the concept coupé (CC BY 4.0).

## 16. Limitations

- [Twelve visible ones](VISUAL_REVIEW_PACKAGE_14.md#what-is-still-visibly-unrealistic), above all simple people, dents in traffic cars seen from 2 m, and ground that blurs at eye level.
- [Sound](AUDIO_REVIEW_PACKAGE_14.md#known-issues): the balance was set without hearing it.
- Street vehicles ignore signals, crossings and one-way rules; people do not react.
- Roofs, fronts, infill, horizon, people and street traffic are assumptions (ASM-037 to ASM-041), not records.
- A fault found on the way and fixed: one overflowing pixel could turn all glass, paint and walls black at sunset.

## 17. Not implemented

Signals and crossings, tuk-tuks on the move, visible drivers in buses and lorries, people entering doors, animals, trains, sirens, the driver's own horn, blocked sound behind buildings, and level-of-detail streaming for people's clothes or faces.

## 18. Reviews

- [Visual review](VISUAL_REVIEW_PACKAGE_14.md), 18 pairs and one single picture.
- [Audio review](AUDIO_REVIEW_PACKAGE_14.md), with the checklist for the owner.
- No independent review of either has taken place.

## 19. Recommended package 15

1. **Measure and pay back**: import the owner's report, repeat it on this branch, then cut triangles in the cockpit and mirrors until medium holds 60 fps on that computer.
2. **Listen**: go through the checklist and set the balance of the sound.
3. **Traffic close up**: clean bodies for the traffic cars, visible bus and lorry drivers.
4. **Streets that follow rules**: signals, crossings, people who wait and cross.
5. **Ground at eye level**: finer surfaces, banks of water, yards.
