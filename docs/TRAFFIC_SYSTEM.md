# Traffic system

**Design only. There is no traffic code in v0.1.** Implementation is planned for v0.6.

## What already exists to build on

- Lanes with type, width and direction (including `motorcycle` and `bus`).
- Lane links through every node, checked by validation, so a route graph can be derived.
- Speed limits on roads.
- Sector activation events for spawning and removal.
- `VehicleSpec`, which can describe any vehicle class.

Compiled tiles do **not** yet carry lane links or speed limits. The tile format will need a version 2 for that.

## Vehicle classes

Cars, motorcycles, taxis, tuk-tuks, buses, pickups, commercial vehicles and heavy trucks. Each has a spec, a driver profile (desired speed, gap, patience, lane discipline) and a density by road type and time of day.

## Levels of simulation

| Distance from player | Representation                                                        |
| -------------------- | --------------------------------------------------------------------- |
| Near (about 150 m)   | Full vehicle with physics that can react to the player                |
| Active sectors       | Point on a lane with length, speed and lane-change state              |
| Beyond               | Flow and density per road only, so queues still exist when you arrive |

Moving between levels must conserve vehicles, and must never happen in view.

## Behaviour

- **Following**: a car-following model such as the Intelligent Driver Model, with parameters per class.
- **Lane changes**: weigh the advantage against the cost to others (MOBIL is a candidate), with mandatory changes before exits.
- **Merging**: negotiated gaps with increasing urgency, since queues at Bangkok ramps are a feature to reproduce.
- **Motorcycles**: move within lanes. They need a lateral position, filter between queues and gather at the front of signals. This cannot be added to a one-vehicle-per-lane model later, so lateral position is part of the state from the start.
- **Junctions**: conflict areas and priorities on lane links. Signals have phases and timing plans; real timings need observation.
- **Congestion**: should emerge from the above, seeded by density per road and hour.

## Spawning

At the edge of active sectors, out of view, matching the stored flow. Remove vehicles only when out of view and beyond the active range. A fixed vehicle budget protects frame time.

## Performance target

300 lane-level vehicles and 20 full-physics vehicles within 2 ms per frame, in a worker if needed. The preliminary physics costs about 26 µs per vehicle step, or roughly 1 ms per 60 Hz frame for 20 vehicles; the v0.4 model will cost more.

## Open questions

Real driver behaviour, class mix and signal timing for the prototype area need data. None has been collected.
