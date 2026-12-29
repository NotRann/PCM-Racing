# Vehicle asset pipeline

Milestone v0.1.2. The design below still guides production assets. Since work package 12 a first version works: original models made by [`tools/vehicles`](../tools/README.md), a loader (`src/rendering/vehicleModels.ts`), three detail levels for traffic, and checked licence records. What exists and what a production car still needs is in the [sourcing plan](VEHICLE_SOURCING_PLAN.md). Nothing has been bought or commissioned.

It turns the vehicle section of the [visual realism standard](REALISM_STANDARD.md) into a process. Market and licence facts were checked in December 2026. This is not legal advice; have a lawyer review vehicle rights before release.

## Decisions in brief

| Topic              | Decision                                                                                       |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| Working format     | Blender `.blend`, with source textures kept lossless                                           |
| Runtime format     | glTF 2.0 binary (`.glb`), Meshopt geometry compression, KTX2 textures                          |
| Preferred sourcing | Commissioned or in-house models made from measurements, with rights owned by the project       |
| Benchmark vehicle  | Toyota Hilux Revo double cab, right-hand drive, **subject to rights clearance**                |
| Data               | Visual asset, physics spec and gameplay data in separate files, joined by a vehicle definition |
| LODs               | Four levels, chosen by size on screen; thresholds set by blind tests                           |

## 1. Quality requirements

The acceptance list is in the realism standard. This section adds what a modeller needs.

### Exterior

| Part             | Requirement                                                                                                 |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| Proportions      | Within 1% overall; axle positions and tyre size within 10 mm of measurements                                |
| Body             | Highlights flow across panels. Bevelled edges with weighted normals. No visible facets at 1 m               |
| Panels           | Modelled gaps with depth and inner return faces                                                             |
| Bumpers, grille  | Real openings with depth. Fine mesh patterns may use normal and opacity maps                                |
| Lamps            | Outer lens, inner housing, reflectors or projectors, one emissive surface per function                      |
| Mirrors, handles | Separate geometry; mirror glass is its own mesh                                                             |
| Windows          | Separate glass meshes, visible edge thickness, tint                                                         |
| Wheels           | Round at 1 m; modelled spokes, nuts and valve; tyre with sidewall lettering (cleared or invented) and tread |
| Brakes           | Disc rotates with the wheel, caliper does not                                                               |
| Underbody        | Frame, axles, exhaust and springs where visible. Matters most for pickups and trucks                        |

### Interior

Complete dashboard, steering wheel, cluster, console, seats, door cards, vents, switches, pedals, mirrors, pillars and roof lining. Right-hand drive. Legible from the driver's eye point. Physical materials for leather, fabric, soft plastic, hard plastic and trim.

### Materials

| Material        | glTF features                                                                           |
| --------------- | --------------------------------------------------------------------------------------- |
| Solid paint     | Metallic-roughness, `KHR_materials_clearcoat`                                           |
| Metallic paint  | As above, plus a flake normal or a small custom shader node. Standard glTF has no flake |
| Glass           | `KHR_materials_transmission` for the player; alpha blending for traffic                 |
| Rubber, plastic | Metallic 0, separate roughness maps                                                     |
| Metal, chrome   | Metallic 1, roughness by finish                                                         |
| Leather, fabric | Normal and roughness maps; `KHR_materials_sheen` for fabric                             |
| Lamps           | Emissive with `KHR_materials_emissive_strength`                                         |

The loader in our pinned three.js version supports all of these extensions. Transmission is costly because the scene is drawn again behind it, so it is limited to the player's vehicle until measured.

## 2. Sourcing

| Source                            | Quality potential   | Rights                                   | Verdict                                       |
| --------------------------------- | ------------------- | ---------------------------------------- | --------------------------------------------- |
| Commissioned model                | Highest             | Can be owned outright by contract        | **Preferred for player vehicles**             |
| In-house Blender model            | High, slow          | Owned                                    | Good for traffic and variants                 |
| Commercial marketplace            | Varies widely       | Often editorial-only for real cars       | Only after licence and delivery checks        |
| Professional game-ready libraries | High                | Negotiated                               | Worth asking for traffic sets                 |
| Photogrammetry or 3D scan         | Excellent reference | Scan is ours; the car's design is not    | Use as **reference**, not as the final mesh   |
| Free downloads                    | Varies              | Often unclear or copied from other games | Rejected unless origin and licence are proven |
| Models extracted from games       | -                   | Infringing                               | **Never**                                     |

Scans of cars struggle with gloss, glass and dark trim. Use them for proportions, then build clean surfaces over them.

### Two layers of rights

A 3D model carries two separate sets of rights, and both must be cleared:

1. **The model**: copyright held by its creator.
2. **The vehicle it depicts**: brand names, badges and possibly the design, held by the manufacturer. Buying the model does not grant this.

### Findings that limit marketplace use

- TurboSquid labels many real vehicles for editorial use only, and says those cannot be upgraded to game use. Clearance has to come from the rights holder. [1][2]
- TurboSquid allows models in games only when the file is in a **proprietary format that users cannot open or extract**. [1] A browser game that serves ordinary `.glb` files may not meet this. Ask for written permission for web delivery before buying from any marketplace with a similar term.
- The Sketchfab Store has become part of Fab. [3] Older assets can carry different licence terms, so read the licence on each asset.
- Removing badges does not by itself make an editorial model usable. TurboSquid forbids modifying such models to remove the depicted property. [4]

Encryption or a custom container only raises the effort of copying. Anything a browser can draw can be captured. Contracts for commissioned work should explicitly allow web delivery.

### Options for real vehicles

| Option                                      | Realism | Risk                                                  |
| ------------------------------------------- | ------- | ----------------------------------------------------- |
| Manufacturer licence                        | Full    | Lowest; may take long, cost money or restrict crashes |
| Accurate vehicle without permission         | Full    | High; needs legal advice, not recommended for release |
| Original design with real-world proportions | High    | Low, if it does not copy one model                    |

The last option keeps work moving if permission is refused.

### Licence record

Stored beside each asset as `licence.json`. **An asset without a complete record must not enter the repository or a build.**

| Field                    | Content                                                      |
| ------------------------ | ------------------------------------------------------------ |
| `assetId`                | Our identifier                                               |
| `sourceUrl`, `obtained`  | Original location and date                                   |
| `creator`                | Person or company, and contact                               |
| `licence`, `licenceFile` | Name and version, plus a saved copy of the text and receipt  |
| `commercialUse`          | Yes or no, with the clause                                   |
| `modification`           | Yes or no, with the clause                                   |
| `webDelivery`            | Whether delivery to browsers in a readable format is allowed |
| `redistribution`         | Limits, including public source repositories                 |
| `attribution`            | Exact text and where it must appear                          |
| `depictedRights`         | Brand or design shown, its owner, and clearance status       |
| `aiRestrictions`         | Any limits on use with AI tools                              |
| `reviewer`, `reviewed`   | Who checked it and when                                      |

**Repository rule:** this GitHub repository is private today, but every collaborator gets a copy of whatever is committed, and Git history keeps it if the project is ever made public. Source models, and any asset whose licence forbids redistribution, must live in separate private storage. Only the licence record and checksums belong here.

## 3. Formats and tools

| Format                | Verdict                                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------------------- |
| **GLB**               | **Chosen for runtime.** Native support in three.js, physically based materials, hierarchy, animation, variants |
| glTF + separate files | Useful for inspection while debugging; more requests                                                           |
| FBX                   | Accept as an input from artists. Weak, inconsistent material description                                       |
| OBJ                   | Avoid. No hierarchy and no physically based materials                                                          |
| USD                   | Good for exchange between studios; no advantage in the browser today                                           |
| `.blend`              | **Chosen as the master file.** Not a runtime format                                                            |

| Compression       | Choice                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| Geometry          | Meshopt (`EXT_meshopt_compression`) with quantisation. Draco can be smaller but is slower to decode |
| Colour, roughness | KTX2 with ETC1S or UASTC, judged by eye per map                                                     |
| Normal maps       | KTX2 with UASTC. Stronger compression shows on paint and glass                                      |

KTX2 textures stay compressed in GPU memory. PNG and JPEG do not: a 4096 px map takes about 85 MB uncompressed with mipmaps, and about 21 MB in a typical block-compressed format.

**Tools:** Blender; `gltf-transform` for compression and inspection; the Khronos glTF validator; meshoptimizer for LOD candidates.

**Texture sets**

| Map         | Channels                                     | Colour space |
| ----------- | -------------------------------------------- | ------------ |
| Base colour | RGB                                          | sRGB         |
| Normal      | Tangent space, +Y up (glTF)                  | Linear       |
| ORM         | R ambient occlusion, G roughness, B metallic | Linear       |
| Emissive    | RGB, for lamps and instruments               | sRGB         |

Paint should rely on material values and a tiling flake map, not a huge body texture. That stays sharp and allows any colour.

## 4. Workflow

Each step has a gate. Work does not continue past a failed gate.

| #   | Step                    | What happens                                                               | Gate                                      |
| --- | ----------------------- | -------------------------------------------------------------------------- | ----------------------------------------- |
| 1   | Obtain or create        | Commission, model or license                                               | Licence record complete                   |
| 2   | Verify proportions      | Compare with measurements and photos with known lens and distance          | Within tolerance                          |
| 3   | Clean the mesh          | Remove hidden and duplicate faces, fix normals, clean topology, name parts | No non-manifold errors in visible shells  |
| 4   | Scale and orientation   | 1 unit = 1 m; see conventions below                                        | Dimensions match the spec file            |
| 5   | Materials               | Assign from the shared library                                             | No unknown materials                      |
| 6   | Textures                | Bake, pack and check texel density                                         | Consistent density; no visible stretching |
| 7   | Pivots and origins      | Set each moving part's origin on its real axis                             | Every part turns without wobble           |
| 8   | Wheels and moving parts | Separate hub, wheel, disc and caliper                                      | Node contract satisfied                   |
| 9   | Lights                  | Emissive meshes and light anchors                                          | Each function switches on its own         |
| 10  | Interior and exterior   | Separate root nodes, so the interior can be left out                       | Exterior loads without interior data      |
| 11  | Export                  | GLB, then compress                                                         | Khronos validator reports no errors       |
| 12  | Import                  | Load through the asset registry                                            | Automated checks pass                     |
| 13  | Validate                | Review in the game against the realism checklist and budgets               | Signed review with screenshots            |

### Conventions

| Topic     | In the GLB file                                                   | In the engine                                     |
| --------- | ----------------------------------------------------------------- | ------------------------------------------------- |
| Units     | Metres                                                            | Metres                                            |
| Up        | +Y                                                                | +Y                                                |
| Front     | **+Z** (glTF convention)                                          | **-Z**. The loader turns the model by 180 degrees |
| Origin    | On the ground, on the centreline, midway between the axles        | Same                                              |
| Rest pose | Steering straight, suspension at normal ride height with a driver | Same                                              |

**Known mismatch to settle in v0.4:** the current physics uses its reference point as the centre of gravity when turning, while the drawn vehicle treats the same point as the middle of the wheelbase. The v0.4 model needs an explicit offset between the two.

## 5. Functional parts

Nodes are found by name. Missing required nodes fail validation.

```
vehicle
├── body
│   ├── paint, trim, glass_*, plates
│   ├── door_fl, door_fr, door_rl, door_rr      (optional opening)
│   ├── wiper_l, wiper_r                         pivot on spindle
│   └── mirror_l, mirror_r                       glass is a separate mesh
├── suspension_fl, _fr, _rl, _rr                 moves vertically
│   ├── steer_fl, steer_fr                       front only, turns around the steering axis
│   │   ├── wheel_*                              spins on the axle; tyre, rim, disc
│   │   └── caliper_*                            does not spin
├── lights
│   ├── head_low_l/r, head_high_l/r, drl_l/r, tail_l/r, brake_l/r/centre
│   ├── indicator_fl/fr/rl/rr, reverse_l/r, plate
│   └── anchor_head_l/r, ...                     empty nodes: position and direction of real light
└── interior                                     separate file; loaded for the player only
    ├── dashboard, seats, console, doors_inner
    ├── steering_wheel                           pivot on column, tilted
    ├── needle_speed, needle_rpm, screen_cluster, screen_centre
    ├── mirror_centre
    └── anchor_driver_eye
```

| Part                           | Driven by                        | Available today?                         |
| ------------------------------ | -------------------------------- | ---------------------------------------- |
| Front wheel steering           | `VehicleState.steerAngle`        | Yes                                      |
| Steering wheel                 | Steer angle times steering ratio | Ratio must be added to vehicle data      |
| Wheel spin                     | Per-wheel rotation               | No; can be derived from speed until v0.4 |
| Suspension                     | Per-wheel travel                 | No; v0.4                                 |
| Instruments                    | Speed, `engineRpm`, `gear`       | Yes, but no dashboard exists             |
| Brake and reverse lights       | Controls and `gear`              | Data exists; no lamps exist              |
| Headlights, indicators, wipers | Vehicle systems state            | No; new state needed                     |
| Mirrors                        | Extra camera views               | No; costly, needs its own budget         |

Do not merge the vehicle into one mesh. Merge only static parts that share a material, within one of the groups above. Animation is procedural; baked clips are only for things like doors.

Vehicles with different layouts extend the same contract: motorcycles add `fork`, `swingarm`, `rider` and lean; tuk-tuks have one front wheel; trucks and buses add axles; articulated trucks add a hitch. Wheels are therefore a **list with positions**, not four fixed fields.

## 6. Level of detail

| Level | Use                 | Must keep                                                             | May drop                                      |
| ----- | ------------------- | --------------------------------------------------------------------- | --------------------------------------------- |
| LOD 0 | Player, close views | Everything                                                            | Nothing visible                               |
| LOD 1 | Nearby traffic      | Silhouette, panel gaps, lamp depth, round wheels, glass, simple cabin | Underbody, small fasteners, inner lamp detail |
| LOD 2 | Mid distance        | Silhouette, wheels, glass and lamp regions, correct highlights        | Panel gap geometry, brakes, cabin detail      |
| LOD 3 | Far                 | Outline, colour, roof and window split, lit lamps at night            | Separate wheels, separate materials           |

Rules:

- Protect silhouette edges, wheel arches and tyres when reducing. Automatic simplification gives candidates; a person fixes them.
- Keep normals from the detailed model, so highlights do not jump.
- Blend between levels. three.js r188 can crossfade LOD levels with node materials, which this project already uses.
- Headlights and tail lights must stay visible beyond LOD 3. At night they are the vehicle.

### Setting distances by test

Distance alone is the wrong measure, because field of view and resolution change what is visible. Choose by **size on screen**. At 1080p with the current third-person camera, a 5.3 m pickup seen from the side covers about:

| Distance | 10 m | 25 m | 50 m | 100 m | 200 m | 300 m |
| -------- | ---- | ---- | ---- | ----- | ----- | ----- |
| Pixels   | 516  | 207  | 103  | 52    | 26    | 17    |

Procedure, for each vehicle class:

1. Render each pair of neighbouring levels at matched views, at noon, sunset and night.
2. Record the size at which testers can no longer tell them apart in a side-by-side blind test.
3. Repeat in motion, watching for the moment of change.
4. Set the threshold 20% larger than the measured size.
5. Repeat at 1440p, 4K and the cockpit field of view.

No thresholds are given here, because none have been tested.

## 7. Player and traffic requirements

| Aspect    | Player (T3)               | Nearby traffic (T2)                  | Distant traffic (T2)             |
| --------- | ------------------------- | ------------------------------------ | -------------------------------- |
| Exterior  | Full, inspectable at 1 m  | Convincing at 3 m                    | Correct outline and highlights   |
| Interior  | Complete and working      | Simple cabin, seats, driver          | Dark or tinted glass             |
| Wheels    | Full, with brakes         | Modelled spokes and tyre             | Simplified, round, still turning |
| Lights    | All functions, cast light | All functions; few cast light        | Emissive only                    |
| Materials | Full set, transmission    | Shared library, blended glass        | One or two shared materials      |
| Animation | All parts                 | Wheels, steering, suspension, lights | Position and lights              |
| Physics   | Wheel-level (v0.4)        | Simplified                           | Lane position                    |

Traffic must not look like props beside the player's car. Review them **parked next to each other**.

### Provisional geometry budget

Starting points for the benchmark, not measured limits. They fit the current budget of 1.5 million triangles, but leave only about a third for the world and shadows, which will not be enough for Bangkok. The first benchmark must settle this.

| Item             | Triangles each | Count | Total         |
| ---------------- | -------------- | ----- | ------------- |
| Player, one view | 250,000        | 1     | 250,000       |
| Nearby           | 60,000         | 5     | 300,000       |
| Mid distance     | 15,000         | 20    | 300,000       |
| Far              | 2,000          | 80    | 160,000       |
| **Total**        |                |       | **1,010,000** |

## 8. Categories

Sedans, hatchbacks, SUVs, sports cars, supercars, pickups, vans, taxis, buses, motorcycles, tuk-tuks and commercial trucks.

Build order for Bangkok:

1. Pickup (benchmark)
2. Sedan, with a taxi variant
3. Motorcycle with rider
4. Tuk-tuk
5. City bus
6. SUV, hatchback, van
7. Delivery and heavy trucks
8. Sports cars and supercars

A **variant** shares a base asset and changes paint, trim, wheels, roof signs, load or bodywork. Taxis need approved colour schemes, roof sign, meter and plates. Pickups need canopies and cargo.

## 9. Data architecture

Three kinds of data, joined by one definition. None contains another.

```
VehicleDefinition            identity and references
├── visual   -> VehicleVisual      files, nodes, LODs, paints, lights
├── physics  -> VehicleSpec        exists today in src/vehicles/spec.ts
└── gameplay -> VehicleGameplay    price, class, traffic frequency
```

```ts
// Proposed. Only VehicleSpec exists today.
interface VehicleDefinition {
  id: string; // 'pickup-a-double-cab'
  manufacturer: string | null; // null for original designs
  model: string;
  bodyType:
    | 'sedan'
    | 'hatchback'
    | 'suv'
    | 'pickup'
    | 'van'
    | 'bus'
    | 'motorcycle'
    | 'tuk-tuk'
    | 'truck'
    | 'sports';
  visual: string; // asset id
  physics: string; // VehicleSpec id
  gameplay?: string;
}

interface VehicleVisual {
  id: string;
  tier: 'T0' | 'T1' | 'T2' | 'T3';
  licence: string; // path to licence.json; required
  exterior: { file: string; minScreenPixels: number }[]; // most detailed first
  interior?: { file: string; driverEye: [number, number, number] };
  wheels: {
    node: string;
    position: [number, number, number];
    radius: number;
    steered: boolean;
    driven: boolean;
  }[];
  lights: { function: string; node: string; anchor?: string; intensityCandela?: number }[];
  cameras: { chaseDistance: number; chaseHeight: number };
  paints: { id: string; color: [number, number, number]; metallic: boolean }[];
}
```

| Requested data                             | Where it lives                                                         |
| ------------------------------------------ | ---------------------------------------------------------------------- |
| Identity, manufacturer, model              | `VehicleDefinition`                                                    |
| Asset references, lights, paints, interior | `VehicleVisual`                                                        |
| Camera positions                           | `VehicleVisual`. `driverEye` is in `VehicleSpec` today and should move |
| Dimensions, wheelbase, track               | `VehicleSpec` (exists). The import check compares the model with it    |
| Mass, centre of gravity                    | `VehicleSpec` (exists)                                                 |
| Engine, transmission, drivetrain           | `VehicleSpec` (exists)                                                 |
| Tyres                                      | `VehicleSpec` (grip only; width, profile and rim must be added)        |
| Suspension                                 | `VehicleSpec` (missing; v0.4)                                          |
| Wheel positions                            | Physics is authoritative; visual positions must match within 10 mm     |

This fits the existing rule that simulation never imports rendering: physics reads `VehicleSpec` only, and `src/rendering` alone loads visuals. Player, traffic, replays and menus all use the same definition.

## 10. Performance

| Topic      | Plan                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------- |
| Meshes     | Meshopt with quantised attributes; reorder for the vertex cache                                           |
| Textures   | KTX2; load small mip levels first, larger ones when the vehicle is big on screen                          |
| Materials  | One shared library for rubber, glass, chrome and plastics. Paint colour is a parameter, not a new texture |
| Draw calls | Target 40 or fewer for the player and 8 or fewer for nearby traffic, before shadows (provisional)         |
| Instancing | Identical traffic models at LOD 2 and 3, with colour and light state per instance                         |
| Loading    | Exterior LOD 3 first, then finer levels. Load the interior only for the player's vehicle                  |
| Memory     | Count uses of each asset; release unused ones after a delay. Report vehicle memory in the debug panel     |
| Shadows    | Cast from a cheaper mesh when the difference cannot be seen                                               |

Close-range quality is never reduced to save download size. Load progressively instead.

## 11. Benchmark vehicle

**Recommendation: Toyota Hilux Revo, double cab, right-hand drive, Thai specification**, provided rights are cleared.

Why this one:

- **It belongs on these roads.** The Hilux Revo led Thai sales in 2025 [5], and Hilux models still led pickup sales in July 2026 [6].
- **It is demanding.** Long flat panels expose bad reflections. It also has a visible frame, leaf springs, tall arches, an open bed, chrome and a full modern cabin. If the pipeline handles it, sedans are easier.
- **It tests suspension.** Double wishbones in front and leaf springs behind [7] move visibly.
- **It can be measured.** Examples are easy to find in Thailand, so measurement, scanning and sound recording are realistic.
- **It is reusable.** Cab types, canopies, cargo and wheels give many traffic variants.
- **Physics already has a class match**: the generic double-cab pickup in the catalog.

Published size is 5325 x 1855 x 1815 mm [8]. This is a secondary source. Measure a real vehicle, including wheelbase and track.

Alternatives considered:

| Vehicle                | Why not first                                                                 |
| ---------------------- | ----------------------------------------------------------------------------- |
| Hilux Travo            | The newer generation. A good second variant, but fewer are on the road so far |
| Isuzu D-Max            | Equally suitable. **Use it if Isuzu grants rights sooner**                    |
| Toyota Yaris Ativ      | Very common, but a simpler body and cabin set a lower bar                     |
| Sports car or supercar | Impressive, but says little about Bangkok, and is usually harder to license   |

If no manufacturer agrees, commission an original double-cab pickup with the same class dimensions and complexity.

### Benchmark is passed when

- [ ] Every item in the vehicle checklist of the realism standard passes as T3.
- [ ] The cockpit is complete, with working instruments and steering wheel.
- [ ] All lights work, and headlights light the road.
- [ ] Wheels steer and spin; suspension moves from simulation.
- [ ] It holds up from the driver's eye and from third person at the minimum distance of 4 m.
- [ ] All four LODs exist, with thresholds from the blind test.
- [ ] It meets budgets on a physical mid-range GPU, on WebGPU and WebGL 2.
- [ ] Its licence record is complete, including web delivery.

## 12. Limits

- No texture transcoder is set up; the vehicles use no textures yet. Loader, asset records and their validator exist since package 12.
- Working mirrors draw the scene once more per frame, one mirror at a time. Their cost on a real GPU is not measured.
- Metallic flake and tyre deformation need custom shader work.
- Performance figures here are provisional until measured on a real GPU.
- Rights for real vehicles are unresolved and could take longer than the modelling.

## 13. Next steps

1. Decide on rights: contact manufacturers, and take legal advice.
2. Build the loader, asset registry and automatic checks, using a Khronos sample model under a suitable licence as a **technical test only**.
3. Arrange access to a benchmark vehicle; measure and photograph it.
4. Get quotes from vehicle modellers, using this document as the brief.

## Sources

1. [TurboSquid: Royalty Free License FAQ](https://www.turbosquid.com/help/en/articles/9937423-royalty-free-license-faq)
2. [TurboSquid: limitations and upgrade policies](https://www.turbosquid.com/help/en/articles/14829413-what-are-the-limitations-and-upgrade-policies-for-3d-model-licenses-on-turbosquid)
3. [Fab: official information](https://www.fab.com/o/ai-info)
4. [TurboSquid 3D Model License](https://www.turbosquid.com/licensing)
5. [Best Selling Cars Blog: Thailand, full year 2025](https://bestsellingcarsblog.com/2026/02/thailand-full-year-2025-toyota-hilux-revo-and-yaris-ativ-lead-byd-jaecoo-up/)
6. [Autolifethailand: pickup sales, July 2026](https://autolifethailand.tv/sales-report-pick-up-july-2026/)
7. [ZigWheels Thailand: Hilux Revo Prerunner 2.4 High AT](https://www.zigwheels.co.th/en/new-cars/toyota/hilux-revo-prerunner/double-cab-prerunner-4x2-2-4-high-at)
8. [ZigWheels Thailand: Hilux Revo Prerunner 2.4 Entry](https://www.zigwheels.co.th/en/new-cars/toyota/hilux-revo-prerunner/double-cab-prerunner-4x2-2-4-entry)

Format support was checked against the installed three.js r188 source.
