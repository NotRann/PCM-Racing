# Visual review, work package 14

**Verdict: the city now looks inhabited, and it is still not photorealistic.** The flat boxes and the empty horizon are gone, and there are people, riders and drivers. From the expressway the change is large. Close up, people, traffic cars and leaves are plainly computer-made.

The author did this review. Nobody else has looked at it yet.

Left is package 13 (`81fab5b`), right is this branch. Camera, clock time, weather, settings (high, 1280 x 720, WebGL 2) and car are the same. The pictures were drawn in software. Clouds move and traffic is random, so those differ.

## Before and after

| Subject                      | Pictures                                                               |
| ---------------------------- | ---------------------------------------------------------------------- |
| Distant skyline, 16:00       | ![Distant skyline](images/package-14/skyline-compare.webp)             |
| Buildings by the expressway  | ![Buildings by the expressway](images/package-14/express-compare.webp) |
| Rooftops                     | ![Rooftops](images/package-14/roofs-compare.webp)                      |
| Street activity              | ![Street activity](images/package-14/stall-compare.webp)               |
| Streets from above           | ![Streets from above](images/package-14/streets-compare.webp)          |
| Pedestrians                  | ![Pedestrians](images/package-14/kerb-compare.webp)                    |
| Street from the grass        | ![Street from the grass](images/package-14/people-compare.webp)        |
| Street seen over the barrier | ![Street over the barrier](images/package-14/walkers-compare.webp)     |
| Occupied traffic             | ![Occupied traffic](images/package-14/driver-compare.webp)             |
| Traffic from the road        | ![Traffic](images/package-14/traffic-compare.webp)                     |
| Motorcycle rider (new)       | ![Motorcycle rider](images/package-14/rider.webp)                      |
| Vegetation                   | ![Vegetation](images/package-14/trees-compare.webp)                    |
| Ground and wall foot         | ![Ground](images/package-14/street-compare.webp)                       |
| Day, 11:00                   | ![Day](images/package-14/day-compare.webp)                             |
| Sunset, 17:36                | ![Sunset](images/package-14/sunset-compare.webp)                       |
| Night, 19:30                 | ![Night](images/package-14/night-compare.webp)                         |
| Rain, 15:00                  | ![Rain](images/package-14/rain-compare.webp)                           |
| Cockpit by day               | ![Cockpit by day](images/package-14/cockpit-day-compare.webp)          |
| Cockpit in rain              | ![Cockpit in rain](images/package-14/cockpit-rain-compare.webp)        |

Vehicles follow different routes in the two versions, so the picture of the driver shows two different cars. Package 13 had no moving motorcycle, so that row has no left half.

## What became better

- **Skyline**: a closed city up to the horizon in haze, with towers of different shape, instead of single boxes over empty land.
- **Buildings**: windows lie in the wall; ledges, fins and balconies break the fronts; roofs are pitched, hipped or flat with sheds, tanks, lift shafts and masts; heights and ages vary.
- **Streets**: houses along mapped streets, people who walk, wait, phone, eat and cook, cars and motorcycles on the move.
- **Vehicles**: cars have a cabin, a driver on the right and sometimes a passenger.
- **Plants**: six tree shapes, folded leaf sprays, own proportions for each plant, movement in the wind.
- **Ground**: grass no longer looks like cobbles; four small plants; leaves, gravel and litter along kerbs; dirt in the angle of the kerb.
- **Night**: lit windows reach to the horizon.

## What is still visibly unrealistic

1. People are smooth figures without fingers, folds or faces worth a close look. They do not turn their heads or react.
2. Six figures repeat; only colours, size and bags vary.
3. Traffic cars have dents and thick shut lines when seen from 2 m. They were made for a distance of 10 m and more.
4. Tree crowns sit on boughs like separate cushions. Leaves are large when the camera stands inside a tree.
5. Ground still blurs and repeats at eye level.
6. Recessed windows are a trick of the material: at a very flat angle, and at building corners, they look flat or cut off. On low they are flat.
7. Wall patterns repeat every four storeys. Long fronts show it.
8. Large roofs have one coarse sheet pattern.
9. Street vehicles know no signals, crossings or one-way streets, and people do not cross roads.
10. Buses and lorries have dark glass, without a visible driver.
11. Buildings on the horizon have no lights of their own colour, no aircraft lights and no movement.
12. Water has no banks, and yards are mostly bare.

## Cost

Means over 16 settled pictures, high, 1280 x 720. The table is in the [handover](PCM_RACING_PACKAGE_14_MASTER_HANDOVER.md#11-performance-against-package-13). In short: on the road 13 to 30% more draw calls, 37 to 69% more triangles, 5 to 13% more graphics memory and about 50 MB more JavaScript memory. No time on a graphics card is known to this repository.

## Assumptions

ASM-037 to ASM-041 in the [list](BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md): buildings on empty plots, the horizon, people, street vehicles, and roofs. **None of it shows what really stands or happens at these places.** Invented buildings are marked in the data and kept apart from mapped ones.
