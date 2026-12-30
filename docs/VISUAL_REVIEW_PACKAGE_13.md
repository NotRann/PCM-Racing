# Visual review, work package 13

**Verdict: clearly better in the evening, still not photorealistic.** Shade can be read now, the sky passes through golden hour, sunset and blue hour, and wet roads show what stands around them. A passer-by would still take it for a game, mostly because of the plain city behind the stretch and the empty streets.

The author did this review. The [independent review](INDEPENDENT_REVIEW_PACKAGE_13.md) is **PENDING**.

Left is package 12 (`36b11d9`), right is this branch. Camera, clock time, weather, settings (high, 1280 x 720, WebGL 2) and car are the same. The pictures were drawn in software. Clouds move and traffic is random, so those differ.

## Before and after

| Place and light                | Pictures                                                                      |
| ------------------------------ | ----------------------------------------------------------------------------- |
| Late afternoon, 16:00          | ![Late afternoon, 16:00](images/package-13/late-compare.webp)                 |
| Golden hour, sun behind, 17:12 | ![Golden hour, sun behind, 17:12](images/package-13/golden-compare.webp)      |
| Golden hour, towards the sun   | ![Golden hour, towards the sun](images/package-13/west-golden-compare.webp)   |
| Sunset, sun behind, 17:45      | ![Sunset, sun behind, 17:45](images/package-13/sunset-compare.webp)           |
| Sunset, towards the sun, 17:42 | ![Sunset, towards the sun, 17:42](images/package-13/west-sunset-compare.webp) |
| Blue hour, 18:18               | ![Blue hour, 18:18](images/package-13/blue-compare.webp)                      |
| Blue hour, towards the west    | ![Blue hour, towards the west](images/package-13/west-blue-compare.webp)      |
| Early night, 19:30             | ![Early night, 19:30](images/package-13/night-compare.webp)                   |
| Rain at night, 20:00           | ![Rain at night, 20:00](images/package-13/rain-night-compare.webp)            |
| Cockpit at sunset, 17:36       | ![Cockpit at sunset, 17:36](images/package-13/cockpit-sunset-compare.webp)    |
| Cockpit at night, 19:30        | ![Cockpit at night, 19:30](images/package-13/cockpit-night-compare.webp)      |
| Cockpit in rain, 15:00         | ![Cockpit in rain, 15:00](images/package-13/cockpit-rain-compare.webp)        |
| Cockpit by day, 10:00          | ![Cockpit by day, 10:00](images/package-13/cockpit-day-compare.webp)          |
| Building fronts, 16:36         | ![Building fronts, 16:36](images/package-13/fronts-compare.webp)              |
| Street level, 16:48            | ![Street level, 16:48](images/package-13/street-compare.webp)                 |
| Trees, 16:30                   | ![Trees, 16:30](images/package-13/trees-compare.webp)                         |
| Below the deck, 16:12          | ![Below the deck, 16:12](images/package-13/under-compare.webp)                |
| Wet road at dusk, 18:24        | ![Wet road at dusk, 18:24](images/package-13/wet-compare.webp)                |
| Overview, 17:12                | ![Overview, 17:12](images/package-13/overview-compare.webp)                   |

## What improved

- **Evening light**: shaded asphalt was nearly black at 17:12 and is now a readable dark grey. Shade is less blue. The sun no longer whitens half the picture when driving towards it. After sunset there is a blue hour with lamps on, where package 12 went straight to brown night.
- **Glass**: panes reflect sky and neighbours, differ between clear, tinted and mirror film, and show curtains, blinds or a dark room behind.
- **Trees**: a trunk with boughs and sprays of leaves in place of a cloud of cards. Light comes through the leaves.
- **Ground**: bare soil, worn grass, tar and puddles that run into each other, tufts of grass, and a concrete edge with a gutter at the foot of the detailed buildings.
- **Wet road**: decks, buildings, cars, lamps and signs show in water, sharper in puddles than on the film between them.
- **Pickup**: the wavy window pillar is gone. The cabin has grain, cloth, stitching and a screen with compass and clock. The bonnet keeps its red. Rear lamps have ribs, tyres have tread.
- **Contact**: vehicles stand on the road instead of hovering above it.
- **Changes of detail** fade over 12 m.

## What is still visibly unrealistic

1. **The city behind the stretch** is flat boxes with drawn windows, in view all the time.
2. **Sunset towards the sun** is pale peach. The glow close to the sun is weaker than in package 12; real evenings often have a stronger colour and structure in the haze.
3. **No people**, no drivers, nothing moves on the streets.
4. **Trees up close**: leaf sprays look stiff and layered, crowns have hard gaps, and nothing moves in the wind. Tufts of grass look alike and stand too evenly.
5. **Ground at eye level** turns into a blurred, grainy pattern close to the camera. There are no heaps, no litter and no kerbs along yards.
6. **Glass in shade** still reads as a flat dark blue plane from some directions.
7. **The road at night** is lit evenly and rather brown; only the nearest lamps form real pools.
8. **Reflections in rain by day** are strong and smooth. A real expressway shows more long streaks and less of a lake.
9. **The bonnet** is a simple shape and still pale at sunset. The pillar is thick, and has no trim, handle or seam.
10. **Cracks and tyre marks** still repeat after some hundred metres. Nothing was done about it.
11. **Road meshes** still change at once at 480 m, which is hard to see at that distance.

## Regressions

- Sunset against the light has lost the strong orange spot around the sun.
- Graphics memory grew by about 30 to 40 MB (high).
- Night needs about 15 more draw calls than before, in the cockpit and outside.
- Rain at night outside needs 214 instead of about 150, for the reflection.

## Cost of each feature

Measured with everything on and then without the feature, high quality, 640 x 360. Counts are means over 24 pictures and hold for any computer. **No time on a graphics card has been imported** ([state](BENCHMARK.md)).

| Feature                                       | Draw calls per frame | Triangles per frame | Where                             |
| --------------------------------------------- | -------------------- | ------------------- | --------------------------------- |
| Everything                                    | 295                  | 3.03 million        | Cockpit, rain, station 1,950      |
| Reflection in the wet road, every other frame | +34                  | +0.49 million       | only when wet                     |
| Three mirrors, one every other frame in rain  | +20                  | +0.17 million       | about twice that when dry         |
| Far shadow maps taking turns                  | **-39**              | **-0.57 million**   | always                            |
| Picture of the surroundings                   | not measured alone   | not measured alone  | seven frames in a row, every 35 m |

Without extra calls, but with more work for every pixel: glass, ground, leaves, grain, sky colour. What they cost can only be measured on a graphics card, with the [benchmark](BENCHMARK.md).

## What depends on the quality setting

| Feature                                            | Low                               | Medium             | High          |
| -------------------------------------------------- | --------------------------------- | ------------------ | ------------- |
| Evening light, sky, exposure                       | yes                               | yes                | yes           |
| Trees, ground, grain, glass types                  | yes, drawn to 45% of the distance | 75%                | full distance |
| Reflections of the surroundings in glass and paint | sky only                          | yes                | yes           |
| Reflections in wet roads                           | sky and lamps                     | quarter size       | half size     |
| Mirrors                                            | plain                             | 128 lines          | 224 lines     |
| Shadow maps                                        | 1 to 60 m                         | 2 to 150 m         | 3 to 260 m    |
| Fading between levels of detail                    | yes                               | yes                | yes           |
| Darker corners from depth                          | in the models only                | in the models only | yes           |
| Bloom                                              | no                                | yes                | yes           |
