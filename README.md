# PCM Racing

A browser-based driving simulator that aims, over many milestones, to make driving through a connected, geographically accurate Bangkok feel real.

**Current state: a connected road network in central Bangkok.** You can drive from the Makkasan interchange over the expressways and down into the streets of an area of about 11 by 11 km: Ratchathewi, Phaya Thai, Huai Khwang, Pathum Wan, Sathon, Khlong Toei, Sukhumvit and what lies between, with traffic, traffic lights, a map with route finding, day and night, and rain. Lines and connections come from OpenStreetMap. Lanes come from the map, from videos or from a usual number. Heights, widths, building fronts, street furniture and signal times are assumptions; many roads and turns are mapped but were never checked. [What is built, in numbers](docs/BANGKOK_ROAD_EXPANSION_REPORT.md). **It is a part of the city, not all of it. It is not a verified copy, and it does not look photographic yet.** The game says so under "What is real here?".

![Sukhumvit Road below the railway, in the game](docs/images/package-15/sukhumvit.webp)

## Play it in the browser

https://notrann.github.io/PCM-Racing/ shows the latest build of `main`, once GitHub Pages is set to the branch `gh-pages` (Settings, Pages, Branch). `.github/workflows/pages.yml` fills that branch. On a phone or tablet, pedals and steering appear on the screen. **Speed test** in the menu measures how fast the game runs on your machine and gives a text to copy; from there the [full benchmark](docs/BENCHMARK.md) tries all settings. Nothing is sent anywhere.

## Run it

Requires Node.js 22.12 or newer, and a browser with WebGPU or WebGL 2.

```bash
git clone https://github.com/NotRann/PCM-Racing.git
cd PCM-Racing
npm install
npm run dev
```

Open the address it prints (normally http://localhost:5173).

| Key              | Action                                                  |
| ---------------- | ------------------------------------------------------- |
| W A S D / arrows | Drive. Hold S at a standstill to reverse                |
| Space            | Handbrake                                               |
| C                | Third person, cockpit, bonnet                           |
| N                | Map: choose a road or a place and get the way there     |
| M                | Sound on or off                                         |
| Drag, wheel      | Look around, third-person distance                      |
| Q E, L           | Indicators, headlights (automatic, on, off)             |
| Z X              | Gear down and up, with the manual gearbox               |
| R                | Back onto the nearest lane                              |
| T                | Turn round (a jump, not a turn that the road allows)    |
| Enter, F         | Timed run: start again, drive freely                    |
| Esc or P         | Pause                                                   |
| H                | Developer overlay: road id, evidence, assumptions, load |

The menu also offers a timed run over the finished stretch with checkpoints and your best time. It is an activity of the game, not a real event.

With the overlay open, C also reaches a free camera (W A S D, Q/E, Shift, drag) and B shows sector boundaries. Controllers with the standard layout work too.

URL options: `?quality=low|medium|high`, `?drive` skips the menu, `?world=engineering-test-01` opens the invented test world, `?backend=webgl` skips WebGPU, `?vehicle=double-cab-pickup` picks the vehicle, `?benchmark=low,high` measures settings one after the other, `?profile` turns on GPU timing and DevTools measures.

## Commands

| Command                                                 | Purpose                                                               |
| ------------------------------------------------------- | --------------------------------------------------------------------- |
| `npm run dev`                                           | Compile the worlds and start the development server                   |
| `npm run build` / `npm run preview`                     | Type-check and build to `dist/` / serve that build                    |
| `npm test`                                              | Unit and simulation tests                                             |
| `npm run test:e2e`                                      | Browser tests (build first; see below)                                |
| `npm run check`                                         | Formatting, lint, types, unit tests, build, world data                |
| `npm run world:build` / `world:validate`                | Compile world tiles / check source networks and tiles                 |
| `npm run assets:validate`                               | Check origin and rights of every file in `public/assets`              |
| `npm run audit:report` / `audit:validate`               | Rebuild / check the research audit                                    |
| `npm run verification:report` / `verification:validate` | Rebuild / check positions and lane counts                             |
| `npm run vertical:derive`                               | Rewrite the game's height profiles from the estimate (discards edits) |
| `npm run context:extract`                               | Take scenery from two OpenStreetMap extracts                          |
| `npm run network:extract` / `network:report`            | Take the wider network from an extract / write its report             |
| `npm run network:validate`                              | Check the finished roads and lanes, and drive through them            |
| `npm run benchmark`                                     | CPU cost of meshing and physics                                       |

Browser tests need a browser once: `npx playwright install chromium`. To use one you already have, set `PCM_CHROME` to its path.

## Documentation

- **[Road network: handover](docs/PCM_RACING_PACKAGE_15_MASTER_HANDOVER.md)**, [report with lengths and connectivity](docs/BANGKOK_ROAD_EXPANSION_REPORT.md), [proposal](docs/BANGKOK_ROAD_EXPANSION_PROPOSAL.md), [visual review](docs/VISUAL_REVIEW_PACKAGE_15.md)
- [Living city, depth and sound: handover](docs/PCM_RACING_PACKAGE_14_MASTER_HANDOVER.md), [visual review](docs/VISUAL_REVIEW_PACKAGE_14.md), [audio review with listening checklist](docs/AUDIO_REVIEW_PACKAGE_14.md)
- [Evening and performance: handover](docs/PCM_RACING_PACKAGE_13_MASTER_HANDOVER.md), [visual review](docs/VISUAL_REVIEW_PACKAGE_13.md), [benchmark](docs/BENCHMARK.md), [form for an independent review](docs/INDEPENDENT_REVIEW_PACKAGE_13.md)
- [Finished stretch: handover](docs/PCM_RACING_PACKAGE_12_MASTER_HANDOVER.md) and [visual review with before and after](docs/VISUAL_REVIEW_PACKAGE_12.md); [asset tools](tools/README.md); [vehicle sourcing plan](docs/VEHICLE_SOURCING_PLAN.md)
- [First playable build: handover](docs/PCM_RACING_PACKAGE_11_MASTER_HANDOVER.md), [how the Bangkok world is built](docs/BANGKOK_PROTOTYPE_01_WORLD_BUILD.md), [all assumptions](docs/BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md), [assets and licences](docs/ASSETS.md)
- [Vision](docs/VISION.md) and [roadmap](docs/ROADMAP.md)
- [Visual realism standard](docs/REALISM_STANDARD.md): mandatory quality rules for all visual work
- [Vehicle asset pipeline](docs/VEHICLE_ASSET_PIPELINE.md) : sourcing, licensing, formats, benchmark vehicle
- [Bangkok reference pipeline](docs/BANGKOK_REFERENCE_PIPELINE.md) (design only): evidence, confidence levels, sources
- Din Daeng–Makkasan research: **[final audit](docs/BANGKOK_PROTOTYPE_01_FINAL_RESEARCH_AUDIT.md): more research is required before reconstruction.** See the [position and lane check](docs/BANGKOK_PROTOTYPE_01_PACKAGE_10_2_RESULTS.md), [one record for each of the 12 first roads](docs/BANGKOK_PROTOTYPE_01_INTEGRATED_ROADS.md), [owner decisions](docs/BANGKOK_PROTOTYPE_01_OWNER_DECISIONS.md), [what can be built](docs/BANGKOK_PROTOTYPE_01_RECONSTRUCTION_READINESS.md) and the [next phase plan](docs/BANGKOK_PROTOTYPE_01_NEXT_PHASE_PLAN.md)
- Its source documents, none of them verified: [boundary](docs/BANGKOK_PROTOTYPE_01_BOUNDARY.md), [road inventory](docs/BANGKOK_PROTOTYPE_01_ROAD_INVENTORY.md), [ramp connections](docs/BANGKOK_PROTOTYPE_01_RAMP_CONNECTIONS.md), [video references](docs/BANGKOK_PROTOTYPE_01_VIDEO_REFERENCES.md), [heights](docs/BANGKOK_PROTOTYPE_01_VERTICAL_REFERENCE.md), [estimated heights](docs/BANGKOK_PROTOTYPE_01_ESTIMATED_HEIGHTS.md), [ground-level pictures](docs/BANGKOK_PROTOTYPE_01_GROUND_LEVEL_REFERENCES.md), [buildings](docs/BANGKOK_PROTOTYPE_01_BUILDING_INVENTORY.md), [Thai road standards](docs/BANGKOK_PROTOTYPE_01_THAI_ROAD_STANDARDS.md), [first connection analysis](docs/research/BKK-DDM-osm-report.md), [gap list](docs/OSM_GAPS_PROTOTYPE_01.md)
- [Architecture](docs/ARCHITECTURE.md): how the systems fit together, technology choices, audio and environment plans
- [World streaming](docs/WORLD_STREAMING.md)
- [Geographic data](docs/GEOGRAPHIC_DATA.md): coordinates, sources, road format, verification
- [Rendering](docs/RENDERING.md): includes performance budgets and measurements
- [Vehicle physics](docs/VEHICLE_PHYSICS.md)
- [Traffic system](docs/TRAFFIC_SYSTEM.md): the design; the first part is built
- [Bangkok Prototype 01](docs/BANGKOK_PROTOTYPE_01.md): what is known and what must be verified
