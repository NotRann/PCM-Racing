# Visual realism standard

This is the mandatory visual quality standard for PCM Racing. It applies to all vehicles, roads, environments, traffic, lighting, weather and rendering work.

**It is a target, not a description of the game.** Nothing in the repository meets it yet; see [Where the project stands](#where-the-project-stands).

"Must" marks a requirement for approval. "Should" allows an exception if the review records a reason.

## 1. Philosophy

Driving in PCM Racing must feel like driving through real Bangkok. The target is near-photorealistic, not stylised.

Everything real-time is made of polygons. What is banned is **looking** like it: visible facets, blocky silhouettes, crude shapes, flat shading or toy-like materials. An asset fails if a player can see its construction from any camera distance it is used at.

| Aim for                                     | Reject                                                 |
| ------------------------------------------- | ------------------------------------------------------ |
| Smooth silhouettes at the closest used view | Facets on arches, wheels, lamps, pillars or kerbs      |
| Measured real-world proportions             | Proportions judged by eye                              |
| Materials that differ in how they reflect   | One roughness value everywhere; plastic-looking cities |
| Wear, dirt and variation with a cause       | Uniform clean surfaces, or random noise as "detail"    |
| Specific Bangkok references                 | Generic city kits, repeated facades                    |
| Restrained exposure, bloom and colour       | Heavy bloom, saturation or mirror-like roads           |

Realism is a core requirement, not a graphics setting. Settings may change resolution, distance or density. They must not switch the game to crude assets.

## 2. Quality tiers

Every visual asset has exactly one tier, recorded with the asset.

| Tier               | Purpose                                   | May ship? | Requirements                                                            |
| ------------------ | ----------------------------------------- | --------- | ----------------------------------------------------------------------- |
| **T0 Engineering** | Test shapes for developing systems        | Never     | Correct scale; clearly labelled as a stand-in                           |
| **T1 In progress** | Real asset being built                    | No        | Correct proportions and silhouette; known gaps listed                   |
| **T2 Production**  | Traffic and general environment           | Yes       | Passes the checklist at every distance it is used                       |
| **T3 Hero**        | Player vehicles, landmarks, close-up work | Yes       | T2 plus close inspection, full detail, working parts, complete interior |

Rules:

- A missing asset is reported as **missing**. A primitive must never be described as an acceptable final asset.
- T0 and T1 assets must not appear in a public release or in promotional images without a label.
- Tiers describe quality; detail levels (LODs) describe distance. A T2 asset must be T2 at all of its LODs.

## 3. Vehicles (highest priority)

The player's vehicle must look like a real production car from both the cockpit and exterior cameras. How to get there is in the [vehicle asset pipeline](VEHICLE_ASSET_PIPELINE.md).

### Exterior

- Overall dimensions within 1% of the reference vehicle; wheel positions and tyre size within 10 mm.
- Continuous highlights across body panels. Check with a striped reflection: lines must flow without kinks or dents.
- Real panel gaps, not painted lines, on doors, bonnet, tailgate and fuel flap.
- Modelled bumpers, grille depth, mirrors, door handles, wheel arches, wipers and badges where rights allow.
- Lamps with an outer lens, reflector or projector, and separate light sources. A texture on a flat surface fails.
- Glass with thickness at visible edges, tint and reflections, and a view of the interior.
- Wheels with modelled spokes, tyre sidewall and tread, brake disc and caliper.
- Underbody wherever a camera or a ramp crest can reveal it.

### Materials

| Material         | Must show                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------- |
| Paint            | Base colour under a separate clearcoat; flake for metallic paint that appears only up close |
| Glass            | Transmission, tint, reflection; rain and dirt layers later                                  |
| Rubber           | Dark but not black; rough; sidewall differs from tread                                      |
| Chrome and metal | Metallic response; different roughness for polished, cast and brushed parts                 |
| Plastic trim     | Fine grain; no mirror reflections                                                           |
| Leather, fabric  | Grain or weave, stitching, correct scale                                                    |
| Wear             | Dirt low on the body and behind wheels, brake dust, fading. Follows cause, not random noise |

### Interior

Dashboard, steering wheel, instrument cluster, centre console, seats, door cards, mirrors, vents, switches, roof lining and pillars, at the real right-hand-drive layout. Text on controls must be legible at the driver's eye point.

### Working parts

Headlights, brake, indicator and reverse lights; rolling and steering wheels; steering wheel; suspension travel; wipers; mirrors; instruments. Each must respond to simulation state, not to a canned animation.

## 4. Traffic

Traffic follows the same philosophy: taxis, cars, motorcycles, tuk-tuks, buses, pickups, commercial vehicles and heavy trucks.

- Must have correct proportions, recognisable silhouettes, detailed wheels, see-through or convincingly dark glass, distinct lamps, proper materials and shadows.
- Motorcycles need riders, and tuk-tuks and motorcycles need visible drivers. An empty moving vehicle breaks the illusion at once.
- Vary colour, dirt, load, plates and trim so that neighbours do not look cloned.
- LOD changes must not be noticeable at normal driving speed. A nearby car must never turn blocky.

## 5. Roads

A road must never be a flat grey strip.

- **Surface**: real aggregate scale, roughness variation, patches, cracks, joints, oil lines, polished wheel tracks. Asphalt and concrete must be distinct materials.
- **Markings**: paint with thickness, wear and dirt, following confirmed Thai standards.
- **Edges**: kerbs, gutters, drains, shoulders and dirt build-up. No knife-edge between road and ground.
- **Structures**: expansion joints, barriers with proper ends, guardrails with posts, pillars with real cross-heads, formwork lines, stains and drainage pipes.
- **Repetition**: tiling must not be visible from the driver's eye along a straight road.

Bangkok's structures must follow actual local construction, using references from the [Bangkok reference pipeline](BANGKOK_REFERENCE_PIPELINE.md).

## 6. Bangkok environment

Buildings, shophouses, shops, signs, billboards, utility poles, overhead cables, streetlights, walls, sidewalks, drains, trees and roadside clutter must be recognisably Bangkok.

- Use verified references where they exist. Never imply accuracy that has not been checked: visual quality and geographic confidence are separate properties.
- No obvious copies in view together. Vary structure as well as colour.
- Procedural generation may produce layout and variation. Its output must pass the same review as hand-made work.
- Thai text must be real, correctly spelled and set in suitable type. Real brands and shop names need rights clearance.

## 7. Lighting

- Physically based materials and one consistent light scale. Do not brighten a material to fix the lighting.
- Sun from true position and time. Tropical midday is harsh, with short shadows and strong bounce from concrete.
- Contact shadows under vehicles at all times, including overcast days and night.
- Reflections must match the surroundings. A viaduct overhead must darken the paint and the road.
- Exposure adapts gradually, as in entering and leaving a tunnel.
- At night, light comes from modelled sources: headlights, streetlights, shops, signals, signs. Headlight beams need a realistic pattern, including the low-beam cut-off for left-hand traffic.
- Bloom only around truly bright sources.

## 8. Weather and conditions

| Condition | Must show                                                                                                  |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| Clear day | Strong sun, humid haze with distance, natural shadows                                                      |
| Sunset    | Warm low light, long shadows, believable sky, gradual exposure                                             |
| Night     | Many local lights, lit windows, signals, reflections; dark areas stay readable                             |
| Rain      | Darkened wet asphalt, puddles where water would collect, spray, windscreen drops, wipers, lower visibility |
| Tunnel    | Tunnel lamps, concrete, exposure change, matching acoustics                                                |

Wetness must be one shared state: what looks wet must also grip less. The architecture already reserves this.

## 9. Cameras

**First person**: real eye position and cockpit proportions; working mirrors; movement from suspension. Field of view must not change by itself. Any exception needs a gameplay reason, a written approval and a way to turn it off.

**Third person**: smooth following, correct proportions, visible suspension and wheel motion, and contact with the environment such as dust and spray. The lens must not distort the vehicle.

## 10. Optimisation

Optimise what players cannot see. Never fix performance by making assets crude.

**Preferred order**

1. Skip hidden work: culling, streaming, no cockpit for distant cars.
2. Remove waste: merged draws, instancing, shared materials, compressed textures and meshes.
3. Move work off the frame: workers, amortised updates.
4. Lower resolution or update rate: shadows, reflections, mirrors, render scale.
5. Reduce density or distance, hidden by natural haze.
6. Reduce geometry, only where the change is invisible at that distance.

| Area        | Strategy                                                                                        |
| ----------- | ----------------------------------------------------------------------------------------------- |
| Textures    | GPU-compressed; stream higher resolutions by screen size; reuse tiling detail                   |
| Meshes      | Quantise and compress; put polygons on silhouettes; use normal maps for small relief            |
| LOD         | Choose by size on screen; blend between levels; compare silhouettes                             |
| Shadows     | Cascades with highest quality near the car; cheaper updates far away                            |
| Reflections | Local probes first; screen-space or planar only where visible, such as mirrors and wet roads    |
| Draw calls  | Merge static geometry by material; instance repeated objects                                    |
| CPU and GPU | Stay within the budgets in [RENDERING.md](RENDERING.md); change a budget only with measurements |

If a budget and this standard conflict, report it. Do not silently lower quality, and do not silently exceed the budget.

## 11. Review

Review in the game, not in the modelling tool: at noon, sunset and night, from both cameras, at each LOD distance, on WebGPU and WebGL 2. Save screenshots beside the reference photos. Someone other than the author should approve T3 assets.

### Any vehicle is rejected if

- [ ] Its silhouette looks blocky from any used distance.
- [ ] Its proportions are wrong against the reference.
- [ ] Its wheels look flat, faceted or wrongly sized.
- [ ] Its panels are over-simplified, or gaps are painted on.
- [ ] Its materials look flat or plastic.
- [ ] Its windows look like painted surfaces.
- [ ] Its lamps lack depth.
- [ ] Its interior is visibly unfinished.
- [ ] Any required moving part or light does not work.
- [ ] Its licence record is incomplete.

### Roads and structures are rejected if

- [ ] Tiling or a single flat tone is visible from the driver's eye.
- [ ] Asphalt and concrete look the same.
- [ ] Markings float, look printed, or do not follow a confirmed standard.
- [ ] Edges, joints or barrier ends are missing or open.
- [ ] Curves show facets at driving distance.

### Buildings and street objects are rejected if

- [ ] The same model is recognisable twice in one view.
- [ ] Windows are flat texture with no depth or reflection at street distance.
- [ ] The style could belong to any city.
- [ ] Thai text is wrong or meaningless.
- [ ] Objects float, intersect, or lack contact shadows.

### Everything is rejected if

- [ ] LOD changes are noticeable while driving.
- [ ] It exceeds its budget without an agreed exception.
- [ ] It is presented as more accurate or more finished than it is.

### External assets

Every external asset must have a complete licence record before it enters the project. The required fields are in the [vehicle asset pipeline](VEHICLE_ASSET_PIPELINE.md#licence-record) and apply to all asset types.

## Where the project stands

Status after work package 13. **It does not look like a photograph**, and must not be described that way. The finished stretch, road 0002 from station 1,539 to 2,350, is clearly ahead of the rest, but nothing has passed the T2 checklist. The [visual review](VISUAL_REVIEW_PACKAGE_13.md) has the pictures. An [independent review](INDEPENDENT_REVIEW_PACKAGE_13.md) is pending.

| Area                         | Present state                                                                                                                                                                         | Tier  | Missing for T2 or T3                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------ |
| Player's pickup              | Original design with right-hand-drive cabin, grain, cloth, stitching, working mirrors, wipers, instruments, compass and clock, lights                                                 | T1    | Separate reflectors in the lamps, finer bonnet and door cards, review by an artist; not a real vehicle |
| Concept coupé                | Licensed fictional car with interior                                                                                                                                                  | T1    | Centre seat; its mirrors show only the sky                                                             |
| Sedan as player's car        | Traffic model without a cabin                                                                                                                                                         | T1    | Interior                                                                                               |
| Traffic                      | Eight classes from seven original models, three levels of detail                                                                                                                      | T1    | Drivers and seats, more variety, dirt and damage                                                       |
| Road surface                 | Stones, wear, repairs, cracks, tyre marks, joints, drain inlets, grit, wet film, puddles                                                                                              | T1    | Scanned materials, crossfall, checked joint and drain types                                            |
| Barriers and viaducts        | Profiled parapets with rail and reflectors, box decks, bearings, down pipes, streaks, striped feet                                                                                    | T1    | Real sections; all sizes are assumed                                                                   |
| Buildings beside the stretch | Openings with depth, three kinds of glass with rooms behind and reflections of the surroundings, balconies, shades, shop fronts, fittings, a concrete edge at the foot (82 buildings) | T1    | Real fronts, signs that belong to the shop, varied roofs                                               |
| Other buildings              | Mapped outlines, drawn wall patterns                                                                                                                                                  | T0/T1 | Everything the stretch has                                                                             |
| Street life                  | Footways, walls, stalls, motorcycles, planters, shrines near the stretch; no people                                                                                                   | T0/T1 | Shape detail, people, moving street traffic; places are invented                                       |
| Trees                        | Grown trunk, boughs and leaf sprays in four shapes, a palm, a shrub and grass, two levels                                                                                             | T1    | Real species, more shapes, movement in the wind                                                        |
| Ground beside the roads      | Bare soil, worn grass, tar, puddles and weeds by broad pattern; tufts of grass                                                                                                        | T0/T1 | Real yards and edges, heaps, litter                                                                    |
| Shadows                      | Nested maps to 260 m, a dark patch below every vehicle, darker road below decks                                                                                                       | T1    | Shadows from lamps                                                                                     |
| Reflections                  | Sky, buildings and decks in paint and glass; vehicles, lamps, signs, buildings and decks in wet roads (medium and high)                                                               | T1    | Moving vehicles in paint and windows; rough spread along the line of sight                             |
| LOD                          | By distance for each vehicle and object, blended over 12 m                                                                                                                            | T1    | Selection by screen size; road meshes still switch at once at 480 m                                    |
| Exposure                     | Follows the sun, cloud and decks overhead                                                                                                                                             | T1    | Measured from the picture                                                                              |
| Weather                      | Clear, cloudy, overcast, rain; wet roads, drops and trails on the windscreen, wipers, spray                                                                                           | T1    | Drops on side windows and paint, rain that runs off roofs, lightning                                   |

### Conflicts with the current architecture

None block this standard. These need decisions as work proceeds:

1. **Triangle budget.** 1.5 million triangles per frame is tight for a hero vehicle, dense traffic and a city, especially with several shadow passes. Measure on a real GPU before changing it.
2. **No physical GPU has been measured yet.** Until then, no quality or performance trade-off can be settled. In dense places the medium setting draws about 1.8 million triangles with shadows, above the budget.
3. **WebGL 2 fallback.** Some techniques will only be affordable on WebGPU. Both must stay realistic; WebGL 2 may use lower resolution and fewer effects.
4. **Third-person camera.** It moves back slightly with speed and widens its view by up to 9 degrees. Section 9 has to say whether that is allowed.
