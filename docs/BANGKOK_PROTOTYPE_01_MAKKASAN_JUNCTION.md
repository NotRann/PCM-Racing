# Bangkok Prototype 01: Makkasan Junction

Work package 3 of the [reference pipeline](BANGKOK_REFERENCE_PIPELINE.md#work-packages). Full lists: [ramp connections](BANGKOK_PROTOTYPE_01_RAMP_CONNECTIONS.md). Map: [connection map](maps/bangkok-prototype-01-connections.svg).

**These are findings from OpenStreetMap, not confirmed facts.** Evidence: `REF-BKK-DDM-0003`, © OpenStreetMap contributors, ODbL 1.0. No drive video, drawing or site visit has been used. All connections stay UNKNOWN.

Ids are shortened: 0014 means `LOC-BKK-DDM-0014`.

## Expressways

| Expressway                                    | Records                          | Through the junction          |
| --------------------------------------------- | -------------------------------- | ----------------------------- |
| Chaloem Mahanakhon (Din Daeng to Phloen Chit) | 0001 southbound, 0002 northbound | Continuous in both directions |
| Si Rat (Phaya Thai to Asok, Rama IX)          | 0005 eastbound, 0006 westbound   | Continuous in both directions |

## Movements shown by the map

All 12 movements exist in the data, using 10 ramps. All are one-way.

| From                 | To                   | Ramps in order                      |
| -------------------- | -------------------- | ----------------------------------- |
| Din Daeng (north)    | Phloen Chit (south)  | Straight on, 0001                   |
| Din Daeng (north)    | Asok, Rama IX (east) | 0011 or 0013, then 0012, 0015, 0016 |
| Din Daeng (north)    | Phaya Thai (west)    | 0011 or 0013, then 0012, 0015, 0017 |
| Phloen Chit (south)  | Din Daeng (north)    | Straight on, 0002                   |
| Phloen Chit (south)  | Asok, Rama IX (east) | 0021, 0015, 0016                    |
| Phloen Chit (south)  | Phaya Thai (west)    | 0021, 0015, 0017                    |
| Phaya Thai (west)    | Asok, Rama IX (east) | Straight on, 0005                   |
| Phaya Thai (west)    | Din Daeng (north)    | 0014, 0020, 0018                    |
| Phaya Thai (west)    | Phloen Chit (south)  | 0014, 0020, 0019                    |
| Asok, Rama IX (east) | Phaya Thai (west)    | Straight on, 0006                   |
| Asok, Rama IX (east) | Din Daeng (north)    | 0022, 0020, 0018                    |
| Asok, Rama IX (east) | Phloen Chit (south)  | 0022, 0020, 0019                    |

Three points matter for the game:

- **Ramps are shared.** Traffic from two directions merges on 0015 and on 0020, then splits again. Drivers must change lanes there.
- **The tollway has its own ramp, 0008.** It runs about 1.5 km from Don Mueang Tollway straight to 0012, so it reaches Si Rat in both directions without joining 0001. Traffic for the south must stay on the tollway and join 0001 instead.
- **Southbound traffic has two exits to Si Rat:** 0011 near Din Daeng, and 0013 further south. Both lead to 0012.

The destination signs recorded in OSM agree with these routes. This only shows that the map is consistent with itself.

## Streets

- **No Makkasan ramp reaches a street in the map.** Chaturathit Road and the Din Daeng–Bueng Makkasan road pass through without sharing a map node with any ramp or expressway.
- The nearest ways on and off are at Din Daeng to the north and Phetchaburi to the south. On Si Rat they lie outside the boundary.

## Stacking order

From the OSM `layer` tag. This is order, not height.

| Upper               | Passes over                                   |
| ------------------- | --------------------------------------------- |
| 0005, 0006 (Si Rat) | 0001, 0002 (Chaloem Mahanakhon) and ramp 0012 |
| 0018                | 0001, 0002                                    |
| 0021                | 0001, 0002 and ramp 0018                      |
| 0014                | 0005, 0006 and ramp 0016                      |
| 0016                | 0005, 0006                                    |

Every crossing has a recorded order and none is contradictory. Heights and clearances have no source.

## Questions

1. **Ramp 0020 is tagged with 5 lanes, but only 2 + 2 feed it.** Is there an extra lane, or is the tag wrong?
2. Is the exit at 0011 still open to all traffic, and how is it used compared with 0013?
3. "Din Daeng 1 Toll Plaza" appears in two places: on 0008 and on 0004. Which is right?
4. Are there closures, time limits or vehicle bans beyond "no motorcycles", which the map shows on every ramp?

## What is still needed

| Evidence                | For                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| **Drive video**         | Every movement above; lane counts at each merge and split; signs; questions 1 to 4          |
| **EXAT drawings**       | Deck heights, clearances, ramp gradients, lane and shoulder widths, chainage, toll layouts  |
| **Drawings or imagery** | The 13 connections where a road has no bridge tag, so its level is unclear (see the report) |

The final audit [compared the movement list with dated video](BANGKOK_PROTOTYPE_01_CROSS_PACKAGE_AUDIT.md#movements). Rann Teva then approved the list as documented, on 2026-12-29. Its unconfirmed entries stay unconfirmed.

## Roads that continue outside the boundary

Both ends of Si Rat, the tollway and Vibhavadi Rangsit Road to the north, and Chaloem Mahanakhon to the south, which ends at the no-entry barriers. The full list is in the [connection report](BANGKOK_PROTOTYPE_01_RAMP_CONNECTIONS.md#roads-that-cross-the-boundary).
