# Player vehicle: what we have, and how to get a production car

**No production vehicle is in the game, and none was bought, commissioned or requested.** The owner has to approve any of that first. The rights questions behind this plan are in the [vehicle asset pipeline](VEHICLE_ASSET_PIPELINE.md).

## What is in the game now

An original double-cab pickup in the size class of the benchmark (5.32 m long, 3.09 m wheelbase), with a complete right-hand-drive cabin. It is a design of this project, made by the programs in [`tools/vehicles`](../tools/README.md). It is not a Toyota Hilux Revo, copies no part of one and must not be called one.

| Required feature                     | State in the original pickup                                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Panel gaps, grille, bumpers, handles | Real geometry; gaps are sunk 7 mm                                                                                 |
| Lamps                                | Lens, two projectors and a light strip in front; rear lamps are one lit surface without inner detail              |
| Glass                                | Separate panes, tinted; no visible thickness at the edge                                                          |
| Wheels and tyres                     | Split-spoke rims, discs, nuts, grooved tyres; no tread pattern, no lettering                                      |
| Underbody                            | Frame rails, axles, struts, exhaust and differential as simple shapes                                             |
| Cabin                                | Dashboard, cluster, centre screen, vents, controls, console, gear lever, seats, bench, door cards, visors, pedals |
| Steering wheel, instruments          | Turn and show the physics state; indicators, lights and clock work                                                |
| Mirrors                              | All three show the world                                                                                          |
| Wipers                               | Follow the rain and clear the glass where they pass                                                               |
| Missing                              | Stitching and grain of materials, driver, opening doors, wear, airbags and labels, screen content in the middle   |

Quality tier: **T1**. It has not passed the T2 or T3 checklist of the [realism standard](REALISM_STANDARD.md).

## Specification for a production model

For a licensed or commissioned model of a real vehicle. The Toyota Hilux Revo double cab, right-hand drive, Thai market, stays the preferred **reference target**. That is no permission to copy its design or marks.

| Item          | Requirement                                                                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Size          | Within 5 mm of a measured vehicle; metres; nose towards −z; wheels on y = 0; origin midway between the axles                                                                                    |
| Geometry      | Player: 120,000 to 180,000 triangles outside, 80,000 to 120,000 inside. Traffic: about 25,000, 5,000 and 600                                                                                    |
| Parts         | Separate named nodes: body, doors, glass, windscreen, lens, lamps by function, interior, steering wheel, displays, three mirrors, wheels, callipers, wiper arms                                 |
| Extra data    | Driver's eye, steering column position and tilt, wiper pivots and sweep, axle positions, as in `pickup-hero.glb`                                                                                |
| Materials     | Metallic paint with clear coat, glass, rubber, grained plastic, chrome, leather or fabric; textures lossless at source, at most 4K                                                              |
| Files         | `.blend` source and glTF 2.0 with every texture                                                                                                                                                 |
| Rights needed | Written: commercial use, modification, redistribution inside a browser game (files can be downloaded), all regions, no end date. For a real car also the maker's consent to its shape and marks |
| Refused       | Models taken from other games, models without a named author, "editorial use only", licences that forbid delivery in extractable form                                                           |

## Ways to get one

| Route                                        | For                                             | Against                                                            | Decision needed                      |
| -------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------ |
| A. Improve the original pickup (recommended) | No rights questions, tools exist, costs nothing | Never a recognisable real car                                      | None                                 |
| B. Commission an original pickup             | Artist's quality, full ownership                | Costs money; needs a contract that transfers the rights            | Owner: budget and contract           |
| C. Licence from a manufacturer               | A real Bangkok car                              | Long; the outcome is open; probably paid                           | Owner: whether to ask, and who signs |
| D. Buy a marketplace model                   | Fast                                            | Most licences do not settle the maker's rights or browser delivery | Owner, after a lawyer has read it    |

Do not start B, C or D without the owner's written approval. When an asset arrives, add it to `references/assets/ASSET-RECORDS.json`; `npm run assets:validate` refuses files whose rights are not clear.
