# Road expansion: audit and proposal (Package 15, Phase A)

Written on 2026-12-30, before the build. What was finally built, with its lengths and faults, is in
[BANGKOK_ROAD_EXPANSION_REPORT.md](BANGKOK_ROAD_EXPANSION_REPORT.md).

## What stands today

- Base: `development/pcm-racing-living-bangkok`, commit `b849528` (Package 14).
- World `bkk-ddm-01`: 12 roads that can be driven, 11.6 km between them, around the Makkasan and Din
  Daeng interchanges. Every end of them is a barrier. 58 more roads are closed or scenery.
- Tiles of 512 m are loaded by distance and driving direction, so more of them need no new engine.
- Limits found in the code that a larger world would hit:
  - all traffic lanes are held in one file and searched in full 15 times a second;
  - columns and crossings compare every road with every other road;
  - people and street vehicles of the whole area are loaded at the start;
  - a street has no markings, no junction surface and no signal of its own.

## Region

The box 13.695 to 13.790 north, 100.515 to 100.620 east: about 11.4 by 10.5 km. It was chosen because
it closes the rings of road around the present area, and because all eight ends of the present main
roads run on into it. Parts of these districts lie in it: Ratchathewi, Phaya Thai, Din Daeng, Huai
Khwang, Pathum Wan, Bang Rak, Sathon, Yan Nawa, Khlong Toei, Watthana, Suan Luang, Wang Thonglang.
Most of them are cut by the box. It is a part of central Bangkok, not Bangkok.

![Mapped roads of the region](maps/package-15-proposal.png)

Green: roads that are already built. Orange: expressways and ramps. Grey: streets. Red: on the map, but
not proposed for driving.

## Sources

| Record             | Content                                                    | Obtained   |
| ------------------ | ---------------------------------------------------------- | ---------- |
| `REF-BKK-DDM-0061` | OpenStreetMap roads, turn restrictions, signals, crossings | 2026-12-30 |
| `REF-BKK-DDM-0062` | OpenStreetMap buildings, land, water, railways, trees      | 2026-12-30 |

Both came from the public Overpass service `overpass.private.coffee`, licence ODbL 1.0. The excluded
expressway layer (`REF-BKK-DDM-0033`), Google imagery and other restricted sources are not used.

## Mapped inventory of the box

Lengths in km of mapped line. A road with two carriageways counts twice.

| OSM kind                  |   Ways |  Length | With lane count | On a bridge | In a tunnel | Named |
| ------------------------- | -----: | ------: | --------------: | ----------: | ----------: | ----: |
| motorway                  |    258 |   127.5 |            85.1 |       115.9 |         0.0 | 127.5 |
| motorway_link             |    363 |    65.0 |            12.9 |        46.6 |         0.1 |   1.4 |
| trunk                     |     21 |     5.5 |             1.8 |         1.0 |         0.0 |   5.5 |
| primary                   |  1,238 |   221.3 |           153.6 |        34.4 |         0.5 | 220.7 |
| secondary                 |    801 |   138.1 |            83.0 |        12.9 |         1.0 | 137.2 |
| tertiary                  |    584 |   147.7 |            62.8 |         3.3 |         0.0 | 146.4 |
| all other links           |    589 |    28.8 |            10.5 |         3.5 |         0.1 |   3.3 |
| residential, unclassified | 10,059 | 1,333.3 |            97.2 |         3.6 |         0.2 | 775.1 |
| service                   | 14,557 |   963.6 |             8.6 |         2.5 |        14.0 |  40.5 |

There are 214 mapped signals, 4,847 mapped pedestrian crossings, 2,759 turn restrictions and 106,781
building outlines, 14,527 of them with a height or a number of storeys.

The largest named roads: Si Rat, Chaloem Mahanakhon and Chalong Rat expressways; Rama IV, Rama IX,
Ratchadaphisek, Sukhumvit, Phetchaburi, Rama III, Vibhavadi Rangsit, Pradit Manutham, Ramkhamhaeng, Si
Ayutthaya, Naradhiwas Rajanagarindra, Phatthanakan, Phahon Yothin, Phaya Thai, Sathon, Witthayu and
Asok Montri roads.

## What is missing on the map

| Missing                    | Handling                                                | Status in the game |
| -------------------------- | ------------------------------------------------------- | ------------------ |
| Heights, everywhere        | Lowest smooth profile that keeps mapped levels in order | ASSUMED            |
| Lane counts on many roads  | A usual number for the kind of road                     | PLACEHOLDER        |
| Widths                     | One value for each kind of road                         | ASSUMED            |
| Shapes of merges and exits | Rules for tapers and auxiliary lanes                    | ASSUMED            |
| Signal programs            | One approach after the other, fixed times               | ASSUMED            |
| Signals, partly            | Only mapped signals are built                           | as mapped          |
| Depth of underpasses       | Not built, reported                                     | UNKNOWN            |

## Rules for the build

1. Two roads are connected only where they share a mapped node, and turns follow the mapped
   directions and restrictions.
2. Only the largest set of roads from each of which every other can be reached is opened. The rest
   gets a barrier and is listed.
3. A road that cannot be given a driveable height between its neighbours is closed, not bent.
4. Service roads and yards are scenery. Tunnels are left out.
5. The researched core keeps its own records, lanes and heights. The new roads carry on from its ends.
6. Evidence is never upgraded. A lane count from the map is ESTIMATED, one from a default is
   PLACEHOLDER.

## Order of work

Data, then expressways, then streets and junctions, then traffic, then surroundings, then streaming and
load, then validation. Each is one or more commits on
`development/pcm-racing-road-network-expansion`. Nothing is merged into `main`.
