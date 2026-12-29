# OpenStreetMap gaps: Din Daeng–Makkasan

Result of work package 1 in the [reference pipeline](BANGKOK_REFERENCE_PIPELINE.md#work-packages). Evidence: `REF-BKK-DDM-0001`, data as of 2026-12-29 08:15 UTC. © OpenStreetMap contributors, ODbL 1.0.

The box is 13.735–13.780 N, 100.530–100.570 E: the proposed prototype with a margin. The final boundary is work package 2. Ways that cross the edge are kept whole, so lengths include some road outside it.

Reproduce, using the extract with the checksum in the reference record:

```bash
npm run osm:gaps -- path/to/extract.json gaps.csv
```

## Importer result

8,996 ways imported, none skipped. 6,657 are drivable; the rest are mostly footways, steps and paths.

Drivable ways **missing** each property:

| Group                                                   | Ways  | Length   | Elevation | Lane widths | Lane count | Direction | Layer on bridge or tunnel |
| ------------------------------------------------------- | ----- | -------- | --------- | ----------- | ---------- | --------- | ------------------------- |
| Expressway and its ramps (`motorway`, `motorway_link`)  | 181   | 54.2 km  | all       | all         | 86         | 0         | 0                         |
| Main streets (`trunk` to `tertiary`, with links)        | 855   | 127.8 km | all       | all         | 360        | 120       | 1                         |
| Local streets (`residential`, `unclassified`, `busway`) | 1,742 | 220.9 km | all       | all         | 1,608      | 1,454     | 0                         |
| Service roads                                           | 3,879 | 249.2 km | all       | all         | 3,835      | 3,013     | 83                        |

"Direction" means no `oneway` tag. OSM convention reads that as two-way, but the importer reports it rather than assume.

## Problems the importer does not report

- **18 expressway ways carry the note "to be confirmed on the ground".** The mappers themselves were unsure. Way ids: 25945087, 25945181, 25945217, 27768571, 27768948, 27768951, 27768953, 156936797, 156936798, 156936799, 156936801, 156937465, 156937466, 156937467, 156937469, 398740713, 829639200, 829639201.
- **52 expressway ways are not tagged as bridges.** They may be at ground level, on embankment, or mistagged. OSM cannot settle which.
- **3 lane counts contradict their per-lane tags:** 32047890 (Chaloem Maha Nakhon Expressway, 3 or 4), 156985394 (Witthayu Road, 4 or 5), 1331227574 (Phetchaburi Road, 3 or 4).
- **Construction:** 7 ways of Phetchaburi Road are tagged as under construction, so the layout may be changing.

## Crossings

364 crossings in plan have no shared node. All have a recorded order (a missing `layer` counts as 0), so none is an obvious unmarked junction. This is order only, not height, and says nothing about whether the mapping is right.

## Not in this extract

Turn restrictions, traffic signals, toll booths and buildings. The first three are needed for work package 3 (connections), buildings for 8.

## What this changes

OSM now gives one dated reference for alignment, direction and connections, but its accuracy here is unchecked. **Nothing is verified and modelling still may not start**: heights and lane widths have no source at all, and connections have not been reviewed.
