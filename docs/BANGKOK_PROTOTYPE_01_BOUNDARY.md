# Bangkok Prototype 01: boundary

Work package 2 of the [reference pipeline](BANGKOK_REFERENCE_PIPELINE.md#work-packages). On 2026-12-29 the owner approved `BKK-DDM-BOUNDARY-01` and asked for a small part of Phetchaburi interchange to be added, closed with no-entry barriers. This page describes the result, `BKK-DDM-BOUNDARY-02`. **Rann Teva, the owner, approved its south edge on 2026-12-29, about 100 m past Phetchaburi Road.** The corner coordinates below stay approximate until verified. No road is approved for modelling.

- [Review map](maps/bangkok-prototype-01-boundary.svg)
- [Road and ramp inventory](BANGKOK_PROTOTYPE_01_ROAD_INVENTORY.md)
- Boundary data: `references/areas/BKK-DDM-BOUNDARY-02.geojson` (the earlier shape is kept as `-01`)
- One record per road and ramp: `references/loc/`

Evidence: `REF-BKK-DDM-0001`, an OpenStreetMap extract as of 2026-12-29 08:15 UTC. © OpenStreetMap contributors, ODbL 1.0. A second extract, `REF-BKK-DDM-0002`, comes from the same database and is not independent. With one source, nothing can be VERIFIED.

## Extent

| Measure   | Value                          |
| --------- | ------------------------------ |
| Latitude  | 13.74887 to 13.77990 N         |
| Longitude | 100.54316 to 100.55777 E       |
| Area      | 1.34 km²                       |
| Reference | WGS84 longitude and latitude   |
| Shape     | Closed polygon with 29 corners |

Corners in order, counter-clockwise from the north-east. The last joins the first.

| #   | Latitude | Longitude | #   | Latitude | Longitude |
| --- | -------- | --------- | --- | -------- | --------- |
| 1   | 13.77990 | 100.55777 | 16  | 13.75230 | 100.54945 |
| 2   | 13.77990 | 100.55555 | 17  | 13.75321 | 100.54843 |
| 3   | 13.76934 | 100.54991 | 18  | 13.75506 | 100.54769 |
| 4   | 13.76455 | 100.54639 | 19  | 13.75488 | 100.55092 |
| 5   | 13.76338 | 100.54639 | 20  | 13.75375 | 100.55684 |
| 6   | 13.76225 | 100.54556 | 21  | 13.75538 | 100.55712 |
| 7   | 13.76112 | 100.54464 | 22  | 13.75615 | 100.55370 |
| 8   | 13.75949 | 100.54316 | 23  | 13.75696 | 100.55176 |
| 9   | 13.75768 | 100.54316 | 24  | 13.75832 | 100.55102 |
| 10  | 13.75434 | 100.54482 | 25  | 13.75913 | 100.54880 |
| 11  | 13.75194 | 100.54732 | 26  | 13.76067 | 100.54723 |
| 12  | 13.75054 | 100.54824 | 27  | 13.76265 | 100.54861 |
| 13  | 13.74887 | 100.54861 | 28  | 13.76283 | 100.54954 |
| 14  | 13.74887 | 100.55074 | 29  | 13.76446 | 100.54954 |
| 15  | 13.75027 | 100.55074 |     |          |           |

The corners are a planning decision. They are not surveyed points or an administrative border.

## Why it is drawn this way

1. **It follows the expressway** from the tollway and Vibhavadi Rangsit Road at Din Daeng to just south of Makkasan Junction, plus a closed stub at Phetchaburi.
2. **No ramp is cut, except at the closed stub.** All 16 ramps of Din Daeng and Makkasan lie wholly inside. The build stops if a ramp is cut anywhere else.
3. **Elsewhere, expressways are cut between interchanges**, as the table shows.
4. **It reaches the streets the ramps lead to:** Vibhavadi Rangsit Road, and Din Daeng junction at its southern end.
5. **It stays narrow elsewhere.** The nearest ramp point is 62 m from the edge, which leaves room for roadside structures.

Straight-line distance from each expressway cut to the nearest ramp end on that carriageway:

| Edge                          | Cut on          | Ramp inside | Ramp outside   |
| ----------------------------- | --------------- | ----------- | -------------- |
| East, Si Rat                  | 0005 eastbound  | 390 m       | 310 m          |
| East, Si Rat                  | 0006 westbound  | 330 m       | 270 m          |
| North-west, Si Rat            | 0005 eastbound  | 350 m       | 330 m          |
| North-west, Si Rat            | 0006 westbound  | 410 m       | 390 m          |
| **North, Don Mueang Tollway** | 0003 southbound | 190 m       | Not in extract |
| **North, Don Mueang Tollway** | 0004 northbound | **90 m**    | Not in extract |

**The north edge is the weak point.** The extract was requested up to 13.780 N, so the boundary stops there. The on-ramp 0009 joins the tollway only about 90 m before the edge, and its merge lane may run past it. A surface link beside the tollway (0023) is also cut. Extending north needs more map data.

### The closed stub at Phetchaburi

The area ends about 100 m south of Phetchaburi Road. It shows where the ramps begin and the expressway crossing the road, and nothing beyond.

- **Closed at the edge by no-entry barriers:** both expressway carriageways, 4 ramps, Phetchaburi Road and Witthayu Road.
- **Two more ramps (0065, 0066)** lie wholly inside, but can only be reached through a closed one.
- **These barriers are a game decision, not a fact about Bangkok.** Each affected record says so under `deliberateChanges`.
- **The evidence is weaker here.** Mappers marked all 6 ramps and the southbound carriageway "to be confirmed on the ground", and part of Phetchaburi Road is tagged as under construction.

**Problem to solve in the game:** a driver who goes south past Makkasan has no open exit before the barrier. The game needs a way back, such as a turning place at the barrier or a reset.

## The earlier rectangle

The [connection report](research/BKK-DDM-osm-report.md) proposed a rectangle, 13.7525 to 13.7725 N and 100.5434 to 100.5567 E. Both proposals hold all 12 Makkasan movements found in the map data, and the rectangle leaves out Phetchaburi. They also differ at the north edge:

| Check                                   | Rectangle | This boundary |
| --------------------------------------- | --------- | ------------- |
| Ramp 0008, tollway to Makkasan          | Cut       | Whole         |
| Ramp 0007, tollway to Din Daeng         | Outside   | Whole         |
| Ramp 0009, Vibhavadi Rangsit to tollway | Outside   | Whole         |

This boundary replaces the rectangle as the package 2 proposal because no interchange may be cut. The rectangle is smaller to build, so a reviewer may still prefer it as a first phase.

## What is inside

| Group                                               | Records |
| --------------------------------------------------- | ------- |
| Expressway and tollway carriageways                 | 6       |
| Ramps                                               | 22      |
| Surface roads that touch an expressway or ramp      | 6       |
| Other main streets, crossing or beside the corridor | 36      |
| **Total**                                           | **70**  |

A record joins consecutive map ways that continue one road in one direction. Ramps start a new record at every fork or merge, so one drive from expressway to expressway can use several. Another 230 local and service ways are inside but not inventoried, because no ramp reaches them directly in the map data.

Names are as OpenStreetMap writes them. It spells the expressways "Chaloem Mahanakhon" and "Sirat"; other sources use "Chaloem Maha Nakhon" and "Si Rat". Unnamed ramps stay unnamed.

## Confidence

| Property                          | Level                        | Reason                                                           |
| --------------------------------- | ---------------------------- | ---------------------------------------------------------------- |
| Existence                         | HIGH CONFIDENCE              | One dated source, no conflict found                              |
| Direction                         | HIGH CONFIDENCE where tagged | Same. 5 surface roads have no tag and stay UNKNOWN               |
| Alignment                         | ESTIMATED                    | Position error has not been measured                             |
| Lane count, structure             | ESTIMATED where tagged       | Tags have no survey date. 50 of 70 lane counts are UNKNOWN       |
| **Connections**                   | **UNKNOWN for all 70**       | A shared map node is only a candidate until package 3 reviews it |
| Lane widths, elevation, clearance | UNKNOWN                      | No source                                                        |

OpenStreetMap does not say when each road was last surveyed. A reviewer may reasonably lower existence and direction for that reason.

## Known gaps and questions

- **Connections:** every ramp end inside the area meets a mapped road. None is confirmed.
- **Ramps to streets:** north of Phetchaburi, the map shows only three ramps meeting surface roads (0007, 0009, 0010), all at Vibhavadi Rangsit Road. Every Makkasan ramp appears to join expressway to expressway. If a real ramp is missing from the map, this inventory misses it too.
- **Carriageways to streets:** 0001 to 0004 also meet Vibhavadi Rangsit Road directly.
- **Lane conflict:** on 0001, `way/32047890` is tagged with 3 lanes but signs for 4.
- **Structure:** ramps 0009 and 0010 have no bridge tag. The map cannot say whether they are at ground level.

## Needed for package 3

A further extract with turn restrictions, signals, toll booths and barriers. It was obtained on 2026-12-29 for the box 13.742–13.785 N, 100.541–100.561 E, and is recorded as `REF-BKK-DDM-0003`.

It is still the same source. Confirming a connection also needs an independent one: our own drive video or EXAT drawings.

## Decisions

Recorded in [owner decisions](BANGKOK_PROTOTYPE_01_OWNER_DECISIONS.md), 2026-12-29:

1. The south edge is approved. It is a planning decision, not a survey.
2. The other main streets are scenery in the first version, not drivable roads.

The north edge stays as it is. The height estimate for the tollway would need it moved; see gap G16 in the [gap register](BANGKOK_PROTOTYPE_01_EVIDENCE_GAP_REGISTER.md).

Any later change of shape gets a new boundary id. When the corners are checked, set `geometry` to `verified` in the boundary file.

## Not approved for modelling

Everything listed here. The [verification gate](BANGKOK_PROTOTYPE_01.md#verification-gate) still applies: connections, alignment and heights do not meet it.

## Rebuild and check

```bash
npm run area:build -- path/to/extract.json
npm test
```

The build refuses any file whose checksum differs from the reference record. The tests check that the boundary is closed and does not cross itself, ids are unique, every road end is inside, the map and inventory match the records, and nothing is marked verified without a reviewer.
