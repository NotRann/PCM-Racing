# Visual review, work package 12

**Verdict: a large step, but not photorealistic.** The finished stretch reads as a worn Bangkok expressway between shophouses. A passer-by would still recognise it as a game at once. Nothing has passed the T2 checklist of the [realism standard](REALISM_STANDARD.md). The review was done by the author of the work; the standard asks for a second person.

All pictures show road 0002 between stations 1,539 and 2,350 at 1280 x 720, high quality, WebGL 2, drawn in software. Left is commit `5bae258` (package 11), right is this branch, with the same camera, clock time, weather, settings and car. Clouds move, and traffic is random, so those differ.

## Before and after

| Place and light              | Pictures                                                            |
| ---------------------------- | ------------------------------------------------------------------- |
| Road, 16:00                  | ![Road by day](images/package-12/chase-day-compare.webp)            |
| Road from the bonnet, 08:30  | ![Road in the morning](images/package-12/deck-morning-compare.webp) |
| Below the deck, 11:00        | ![Underside of the deck](images/package-12/under-deck-compare.webp) |
| Beside the road, 10:00       | ![Building fronts and yard](images/package-12/fronts-compare.webp)  |
| Trees beside the deck, 09:30 | ![Trees](images/package-12/roadside-compare.webp)                   |
| From above, 09:00            | ![Overview](images/package-12/overview-compare.webp)                |
| Overcast, 13:00              | ![Overcast](images/package-12/overcast-compare.webp)                |
| Sunset, 17:36                | ![Sunset](images/package-12/sunset-compare.webp)                    |
| Night, 20:00                 | ![Night](images/package-12/night-compare.webp)                      |
| Rain, 14:00                  | ![Rain](images/package-12/rain-compare.webp)                        |
| Rain at night, 20:00         | ![Rain at night](images/package-12/rain-night-compare.webp)         |
| Cockpit of the concept coupé | ![Coupé cockpit](images/package-12/cockpit-compare.webp)            |

## New in this package

| What                                          | Picture                                                      |
| --------------------------------------------- | ------------------------------------------------------------ |
| Pickup, right-hand-drive cockpit with mirrors | ![Cockpit by day](images/package-12/cockpit.webp)            |
| Drops, trails, wiped glass                    | ![Cockpit in rain](images/package-12/cockpit-rain.webp)      |
| Cockpit at night                              | ![Cockpit at night](images/package-12/cockpit-night.webp)    |
| Shophouses beside the stretch                 | ![Shophouses](images/package-12/shops.webp)                  |
| Street level                                  | ![Street](images/package-12/street.webp)                     |
| Pickup by day                                 | ![Pickup](images/package-12/pickup-chase-day.webp)           |
| Pickup in rain at night                       | ![Pickup at night](images/package-12/pickup-rain-night.webp) |
| Timed run                                     | ![Timed run](images/package-12/run.webp)                     |

## What improved

- **Road**: stones, cracks, sealed joints, repairs, tyre marks, finger joints and grit instead of a smooth dark band.
- **Structures**: runs of dirt and rust that follow gravity, board marks, down pipes, bearings, reflectors, striped column feet.
- **Fronts**: real openings with shadow in them, balconies, shades, air conditioners, laundry, shutters and awnings.
- **Vehicles**: smooth bodies with panel gaps, lamps and rims. Sedan, hatchback, SUV, taxi, pickup, van, lorry and bus have different outlines.
- **Cockpit**: a complete cabin on the right-hand side, three working mirrors, live instruments.
- **Rain**: drops bend the view, run with the wind, and are wiped where the blades pass; vehicles throw spray.
- **Light**: sharp shadows near the car and shadows to 260 m; darker corners; lamps shine on wet asphalt and paint.

## What is still visibly unrealistic

1. **Sunset** remains hard: shaded asphalt is nearly black below a blue sky, without the warm glow of a real evening.
2. **Shade by day is too blue**, above all on grass and dark asphalt.
3. **Glass in buildings** reflects only the sky, so panes look like dark plates.
4. **Trees** are clouds of cards. Leaves are too large and too even up close.
5. **Ground** between road and houses is a pattern without real edges, heaps, puddles or plants. The joints of the slabs run too regularly.
6. **Buildings outside the stretch** are still flat boxes, and they are in view all the time.
7. **Wet roads** do not reflect vehicles, signs or buildings, only sky and the nearest lamps. Puddles show the lamp as a hard spot.
8. **No people**, no drivers, and nothing moves on the streets.
9. **The pickup's bonnet** looks washed out from the driver's seat, its window pillar has a wavy edge, and the cabin has no grain or stitching.
10. **Cracks and tyre marks** come too often and look alike after some hundred metres.
11. **Detail levels switch at once**; on trees and vehicles the change can be seen.

## Placeholders

| Asset                                                   | State               | Replace with                                      |
| ------------------------------------------------------- | ------------------- | ------------------------------------------------- |
| Building fronts, their colours and shops (ASM-033)      | Invented by rule    | Permitted photographs or a visit                  |
| Footways, walls, stalls, shrines, motorcycles (ASM-034) | Invented by rule    | Mapped objects                                    |
| Joints, drains, bearings, wear (ASM-035)                | Invented by rule    | Inspection records or a visit                     |
| Trees                                                   | Leaf cards          | Modelled or scanned species with a licence        |
| Ground                                                  | Pattern             | Mapped yards, scanned materials                   |
| Sedan as player's car                                   | No cabin            | A cabin like the pickup's                         |
| Player's pickup                                         | Original design, T1 | See the [sourcing plan](VEHICLE_SOURCING_PLAN.md) |

## Rights

All 16 files in `public/assets` have a complete record in `references/assets/ASSET-RECORDS.json`. One is third-party work: the concept coupé, CC BY 4.0, with attribution in the game's credits. The other 15 were made for this project without third-party material. No asset with unclear rights is in the build. No rights to any production vehicle exist.

**To be replaced first**: trees, building glass, and the ground, because they are in every picture.
