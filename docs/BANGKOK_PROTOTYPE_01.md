# Bangkok Prototype 01: Din Daeng–Makkasan

> **Playable since work package 11, not verified.** The game builds this area from the research and from documented assumptions. See [how it is built](BANGKOK_PROTOTYPE_01_WORLD_BUILD.md). The gate described below has not been passed.

**Status: not started. No Bangkok geometry exists in this repository.** This page records what has been researched, how reliable it is, and what must be true before modelling begins.

## Intended content

A real elevated expressway section with connected streets, ramps and an interchange, surrounding buildings and shops, Thai signs and markings, traffic, and a detailed vehicle in first and third person.

## What is known so far

From secondary sources (Wikipedia), read in December 2026. Good enough to plan with, not to model from.

| Item                                                                                      | Source | Confidence |
| ----------------------------------------------------------------------------------------- | ------ | ---------- |
| The Din Daeng–Tha Ruea section of the Chaloem Maha Nakhon Expressway starts at Din Daeng  | [1]    | High       |
| Its northern end meets Vibhavadi Rangsit Road and the elevated tollway towards Don Mueang | [1]    | High       |
| It meets the Si Rat Expressway at Makkasan Junction (ต่างระดับมักกะสัน)                       | [1][2] | High       |
| Makkasan Junction is at about km 2.2 from Din Daeng                                       | [1]    | Medium     |
| Phetchaburi interchange follows at about km 3.7                                           | [1]    | Medium     |
| On the Si Rat Expressway, Makkasan lies between Phaya Thai Junction and Asok–Din Daeng    | [2]    | High       |

**Conflict to resolve:** source [1] gives 8.9 km for the whole section but places its southern end, Tha Ruea Junction, at km 7.40. The chainages must therefore be checked against another source.

[1]: https://en.wikipedia.org/wiki/Chaloem_Maha_Nakhon_Expressway
[2]: https://en.wikipedia.org/wiki/Si_Rat_Expressway

## Candidate boundary

Start with the expressway from Din Daeng to just south of Makkasan Junction, roughly 2.5 km, and the streets its ramps reach. An [exact boundary](BANGKOK_PROTOTYPE_01_BOUNDARY.md) and a [road and ramp inventory](BANGKOK_PROTOTYPE_01_ROAD_INVENTORY.md) exist. The owner approved the first version on 2026-12-29 and asked for a closed stub at Phetchaburi, whose exact edge **needs confirmation**. The edge should be checked again once ramp connections are confirmed.

An earlier proposal, the rectangle in the [connection report](research/BKK-DDM-osm-report.md), ends at 13.7725 N and cuts a ramp there. [Why they differ](BANGKOK_PROTOTYPE_01_BOUNDARY.md#the-earlier-rectangle).

A later phase could extend south to the Phetchaburi and Phloen Chit ramps. It should wait: OpenStreetMap marks part of Phetchaburi Road as under construction, and mappers have flagged ways there "to be confirmed on the ground".

## Not known

- Checked coordinates and alignment. A dated OpenStreetMap extract now exists, but its accuracy is unchecked; see the [gap list](OSM_GAPS_PROTOTYPE_01.md).
- Reviewed Makkasan movements and ramp stacking. OpenStreetMap contains all 12 movements, but nobody has checked them.
- Lane counts, lane and shoulder widths, deck heights, gradients.
- Toll plaza positions and layouts.
- Which ground streets connect to which ramps, and their one-way rules.
- Any construction or closures that change the present layout.
- Sign faces, marking dimensions, building footprints and heights.

## Verification gate

The full process, confidence levels and work packages are in the [Bangkok reference pipeline](BANGKOK_REFERENCE_PIPELINE.md). The list below is what a road needs to be called verified.

No road is marked verified until it has:

1. An alignment from OpenStreetMap or better, with source id and download date.
2. A second, independent reference that agrees on its existence, direction and connections.
3. Lane count confirmed from dated imagery or a site visit.
4. An elevation source with a stated vertical datum, or a measured clearance.
5. A licence that permits this use.
6. `provenance.verified` set by a named reviewer.

Until every road passes, the world stays `unverified` and the app says so.

## Next steps

1. Done 2026-12-29: download a dated Overpass extract (`REF-BKK-DDM-0001`).
2. Done 2026-12-29: run `importOverpassRoads` and [list the gaps](OSM_GAPS_PROTOTYPE_01.md).
3. Done 2026-12-29: the owner approved the south edge of the [boundary](BANGKOK_PROTOTYPE_01_BOUNDARY.md). Its corner coordinates are still approximate.
4. Check each [candidate connection](BANGKOK_PROTOTYPE_01_RAMP_CONNECTIONS.md) against a second source. [Public videos](BANGKOK_PROTOTYPE_01_ROAD_LEVEL_OBSERVATIONS.md) show some of them.
5. Heights are a [design estimate](BANGKOK_PROTOTYPE_01_ESTIMATED_HEIGHTS.md): on 2026-12-29 the owner chose not to ask the Expressway Authority of Thailand (EXAT) for drawings.
6. Confirm marking and sign standards with the Department of Highways.
7. Record a drive on site: lanes, signs, clearances and sound.
