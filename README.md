# PCM Racing

A browser-based driving simulator that aims, over many milestones, to make driving through a connected, geographically accurate Bangkok feel real.

**Current state: v0.1, foundation.** You can drive a generic test car around an invented road layout that streams in and out as you move. There is no Bangkok content yet, no traffic, no sound, no vehicle interior and no collisions. The app labels the test world as synthetic.

## Run it

Requires Node.js 22.12 or newer, and a browser with WebGPU or WebGL 2.

```bash
git clone https://github.com/NotRann/PCM-Racing.git
cd PCM-Racing
npm install
npm run dev
```

Open the address it prints (normally http://localhost:5173).

| Key              | Action                                                 |
| ---------------- | ------------------------------------------------------ |
| W A S D / arrows | Drive. Hold S at a standstill to reverse               |
| Space            | Handbrake                                              |
| C                | Third person, driver eye point, free camera            |
| [ ] or wheel     | Third-person distance                                  |
| R                | Return to the last start point                         |
| B                | Show sector boundaries                                 |
| H                | Hide the debug panel                                   |
| Free camera      | W A S D, Q/E down/up, Shift faster, drag to look round |

URL options: `?backend=webgl` skips WebGPU, `?vehicle=double-cab-pickup` picks the vehicle, `?profile` turns on GPU timing and DevTools measures.

## Commands

| Command                                                 | Purpose                                                 |
| ------------------------------------------------------- | ------------------------------------------------------- |
| `npm run dev`                                           | Compile the test world and start the development server |
| `npm run build` / `npm run preview`                     | Type-check and build to `dist/` / serve that build      |
| `npm test`                                              | Unit and simulation tests                               |
| `npm run test:e2e`                                      | Browser tests (build first; see below)                  |
| `npm run check`                                         | Formatting, lint, types, unit tests, build, world data  |
| `npm run world:build` / `world:validate`                | Compile world tiles / check source networks and tiles   |
| `npm run audit:report` / `audit:validate`               | Rebuild / check the research audit                      |
| `npm run verification:report` / `verification:validate` | Rebuild / check positions and lane counts               |
| `npm run benchmark`                                     | CPU cost of meshing and physics                         |

Browser tests need a browser once: `npx playwright install chromium`. To use one you already have, set `PCM_CHROME` to its path.

## Documentation

- [Vision](docs/VISION.md) and [roadmap](docs/ROADMAP.md)
- [Visual realism standard](docs/REALISM_STANDARD.md): mandatory quality rules for all visual work
- [Vehicle asset pipeline](docs/VEHICLE_ASSET_PIPELINE.md) (design only): sourcing, licensing, formats, benchmark vehicle
- [Bangkok reference pipeline](docs/BANGKOK_REFERENCE_PIPELINE.md) (design only): evidence, confidence levels, sources
- Din Daeng–Makkasan research: **[final audit](docs/BANGKOK_PROTOTYPE_01_FINAL_RESEARCH_AUDIT.md): more research is required before reconstruction.** See the [position and lane check](docs/BANGKOK_PROTOTYPE_01_PACKAGE_10_2_RESULTS.md), [one record for each of the 12 first roads](docs/BANGKOK_PROTOTYPE_01_INTEGRATED_ROADS.md), [owner decisions](docs/BANGKOK_PROTOTYPE_01_OWNER_DECISIONS.md), [what can be built](docs/BANGKOK_PROTOTYPE_01_RECONSTRUCTION_READINESS.md) and the [next phase plan](docs/BANGKOK_PROTOTYPE_01_NEXT_PHASE_PLAN.md)
- Its source documents, none of them verified: [boundary](docs/BANGKOK_PROTOTYPE_01_BOUNDARY.md), [road inventory](docs/BANGKOK_PROTOTYPE_01_ROAD_INVENTORY.md), [ramp connections](docs/BANGKOK_PROTOTYPE_01_RAMP_CONNECTIONS.md), [video references](docs/BANGKOK_PROTOTYPE_01_VIDEO_REFERENCES.md), [heights](docs/BANGKOK_PROTOTYPE_01_VERTICAL_REFERENCE.md), [estimated heights](docs/BANGKOK_PROTOTYPE_01_ESTIMATED_HEIGHTS.md), [ground-level pictures](docs/BANGKOK_PROTOTYPE_01_GROUND_LEVEL_REFERENCES.md), [buildings](docs/BANGKOK_PROTOTYPE_01_BUILDING_INVENTORY.md), [Thai road standards](docs/BANGKOK_PROTOTYPE_01_THAI_ROAD_STANDARDS.md), [first connection analysis](docs/research/BKK-DDM-osm-report.md), [gap list](docs/OSM_GAPS_PROTOTYPE_01.md)
- [Architecture](docs/ARCHITECTURE.md): how the systems fit together, technology choices, audio and environment plans
- [World streaming](docs/WORLD_STREAMING.md)
- [Geographic data](docs/GEOGRAPHIC_DATA.md): coordinates, sources, road format, verification
- [Rendering](docs/RENDERING.md): includes performance budgets and measurements
- [Vehicle physics](docs/VEHICLE_PHYSICS.md)
- [Traffic system](docs/TRAFFIC_SYSTEM.md) (design only)
- [Bangkok Prototype 01](docs/BANGKOK_PROTOTYPE_01.md): what is known and what must be verified
