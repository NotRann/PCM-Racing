# Roadmap

**Now: a connected road network** (work package 15). The world grew from twelve roads to the mapped network of an area of about 11 by 11 km, with junctions, traffic lights, traffic on all kinds of road and a map with route finding ([handover](PCM_RACING_PACKAGE_15_MASTER_HANDOVER.md)).

Before that: a living city (work package 14). The whole city has roofs, recessed windows and a horizon; people walk and work on the streets, cars have drivers, trees move in the wind, and the sound was made anew ([handover](PCM_RACING_PACKAGE_14_MASTER_HANDOVER.md)).

Package 12 gave one stretch of the expressway new surfaces, building fronts, roadside, vehicles, cockpit and light. Package 13 added evening light, wet-road and glass reflections, grown trees and a [benchmark](BENCHMARK.md). The owner reports having run the benchmark; its results are not imported yet. A review by a second person is still open. Before that, package 11 took first versions of v0.2 to v0.6 together, on documented assumptions. The owner chose this order on 29 December 2026. A milestone below is finished only when its own exit test passes; none does yet.

| Milestone               | What exists                                                                                                | What is still owed                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| v0.2 World technology   | Real extract compiled, evidence and assumptions per road, meshing on a second thread                       | Terrain, binary tiles, a long drive measured on a real GPU                           |
| v0.3 Road technology    | Tapers, merges, gores, decks, paved junctions, medians and street markings, by rule from the map           | Crossfall, superelevation, tunnels, signs outside the core                           |
| v0.4 Driving technology | Wheel-level physics, collisions, controller, right-hand-drive cockpit with mirrors, instruments and wipers | Steering-wheel devices, comparison with recorded manoeuvres                          |
| v0.5 Bangkok prototype  | Twelve researched roads and a mapped network around them; one stretch finished visually                    | Everything that the [gate](BANGKOK_PROTOTYPE_01.md) asks for: it is **not** verified |
| v0.6 Living roads       | Traffic with lights and priorities on all kinds of road, people, city sound, rain, a timed run             | Tuk-tuks, people who react and cross, real signal times                              |

Next: see the [handover](PCM_RACING_PACKAGE_15_MASTER_HANDOVER.md#19-recommended-next-steps).

## v0.1 Foundation (done)

Done: tooling, CI, renderer start-up, world coordinates, sector format and streaming, road data model and validation, vehicle specs, a preliminary physics model, cameras, debug interface, tests, documentation.

Some v0.1 code reaches into later milestones because the foundation could not be tested without it. Those parts are first versions, not finished systems:

| Area            | What v0.1 has                              | What its own milestone still owes                     |
| --------------- | ------------------------------------------ | ----------------------------------------------------- |
| Streaming       | Working load, unload, retry and cache      | Worker meshing, binary tiles, distant scenery         |
| Roads           | Constant-section ribbons, simple junctions | Tapers, gores, junction shapes, signs, tunnels        |
| Driving         | Bicycle model, keyboard                    | Wheel-level model, collisions, gamepad, wheel support |
| Geographic data | Projection, OpenStreetMap importer         | Elevation, review workflow, import-to-network step    |

## v0.1.x Standards and pipelines

Documents only; no features.

- v0.1.1: [visual realism standard](REALISM_STANDARD.md).
- v0.1.2: [vehicle asset pipeline](VEHICLE_ASSET_PIPELINE.md).
- v0.1.3: [Bangkok reference pipeline](BANGKOK_REFERENCE_PIPELINE.md).

## v0.2 World technology

- Terrain heights per sector.
- OpenStreetMap extract for the prototype area, with a review step that turns source features into a road network.
- Confidence levels per road property, reference records and their checks, and a research report.
- Meshing in a Web Worker; compact binary tile format.
- Far-distance representation beyond the streaming radius.
- Saved per-sector changes (persistent world state).

**Exit test:** a real extract compiles with every gap listed, and a long drive stays within all budgets on a physical mid-range GPU.

## v0.3 Road technology

- Lane tapers, widening, superelevation and crossfall; line, arc and clothoid curves.
- Gore areas, merges, proper junction surfaces, sidewalks, medians, tunnels.
- Thai markings and signs from confirmed standards. A [first set](BANGKOK_PROTOTYPE_01_THAI_ROAD_STANDARDS.md) is collected and awaits review.

**Exit test:** a multi-level interchange can be described and driven without manual mesh work.

## v0.4 Driving technology

- Wheel-level physics: suspension, tyre slip, differentials, collisions.
- Gamepad and steering-wheel input; detailed cockpit with working instruments and mirrors.
- Collision-aware third-person camera.

**Exit test:** recorded manoeuvres match reference behaviour for at least two vehicle types.

## v0.5 Bangkok prototype

- Research so far (work packages 1 to 10): the map extract and the [final audit](BANGKOK_PROTOTYPE_01_FINAL_RESEARCH_AUDIT.md) are complete. Boundary, connections, videos, heights, pictures, [buildings](BANGKOK_PROTOTYPE_01_BUILDING_INVENTORY.md) and [Thai road standards](BANGKOK_PROTOTYPE_01_THAI_ROAD_STANDARDS.md) are partly complete. Official data was closed without data.
- Lanes were counted on road-level video (packages 10.2 to 10.4). The position check of package 10.2 is excluded from use, with the EXAT layer that it rested on.
- [One record for each of the 12 first roads](BANGKOK_PROTOTYPE_01_INTEGRATED_ROADS.md) (packages 10.3 and 10.4). None passes its nine gates. Open: a checked position, a reference level, height profiles and every clearance. The owner skipped an independent second reading of the lanes.
- **Result of the audit: research required before reconstruction.** The [first version](BANGKOK_PROTOTYPE_01_OWNER_DECISIONS.md) shows 2026, with documented main routes drivable and ordinary streets as scenery. Next is the evidence for a first slice at Makkasan, in the [next phase plan](BANGKOK_PROTOTYPE_01_NEXT_PHASE_PLAN.md).
- Verified Din Daeng–Makkasan reconstruction. The gate is in [BANGKOK_PROTOTYPE_01.md](BANGKOK_PROTOTYPE_01.md).

## v0.6 Living roads

- Traffic simulation, weather, time cycle and environmental audio.
