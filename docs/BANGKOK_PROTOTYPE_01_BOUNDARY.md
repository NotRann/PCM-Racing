# Bangkok Prototype 01: proposed boundary

Work package 2 of the [reference pipeline](BANGKOK_REFERENCE_PIPELINE.md#work-packages). **Status: proposed, waiting for human review. Not approved, and no road is approved for modelling.**

- [Review map](maps/bangkok-prototype-01-boundary.svg)
- [Road and ramp inventory](BANGKOK_PROTOTYPE_01_ROAD_INVENTORY.md)
- Boundary data: `references/areas/BKK-DDM-BOUNDARY-01.geojson`
- One record per road and ramp: `references/loc/`

Evidence: `REF-BKK-DDM-0001`, an OpenStreetMap extract as of 2026-12-29 08:15 UTC. © OpenStreetMap contributors, ODbL 1.0. A second extract, `REF-BKK-DDM-0002`, comes from the same database and is not independent. With one source, nothing can be VERIFIED.

## Extent

| Measure   | Value                          |
| --------- | ------------------------------ |
| Latitude  | 13.75194 to 13.77990 N         |
| Longitude | 100.54316 to 100.55777 E       |
| Area      | 1.24 km²                       |
| Reference | WGS84 longitude and latitude   |
| Shape     | Closed polygon with 24 corners |

Corners in order, counter-clockwise from the north-east. The last joins the first.

| #   | Latitude | Longitude | #   | Latitude | Longitude |
| --- | -------- | --------- | --- | -------- | --------- |
| 1   | 13.77990 | 100.55777 | 13  | 13.75506 | 100.54769 |
| 2   | 13.77990 | 100.55555 | 14  | 13.75488 | 100.55092 |
| 3   | 13.76934 | 100.54991 | 15  | 13.75375 | 100.55684 |
| 4   | 13.76455 | 100.54639 | 16  | 13.75538 | 100.55712 |
| 5   | 13.76338 | 100.54639 | 17  | 13.75615 | 100.55370 |
| 6   | 13.76225 | 100.54556 | 18  | 13.75696 | 100.55176 |
| 7   | 13.76112 | 100.54464 | 19  | 13.75832 | 100.55102 |
| 8   | 13.75949 | 100.54316 | 20  | 13.75913 | 100.54880 |
| 9   | 13.75768 | 100.54316 | 21  | 13.76067 | 100.54723 |
| 10  | 13.75434 | 100.54482 | 22  | 13.76265 | 100.54861 |
| 11  | 13.75194 | 100.54732 | 23  | 13.76283 | 100.54954 |
| 12  | 13.75321 | 100.54843 | 24  | 13.76446 | 100.54954 |

The corners are a planning decision. They are not surveyed points or an administrative border.

## Why it is drawn this way

1. **It follows the expressway** from the tollway and Vibhavadi Rangsit Road at Din Daeng to just south of Makkasan Junction.
2. **No ramp is cut.** All 16 ramps that enter the area lie wholly inside it. The build stops if one is cut.
3. **Expressways are cut between interchanges**, as the table shows.
4. **It reaches the streets the ramps lead to:** Vibhavadi Rangsit Road, and Din Daeng junction at its southern end.
5. **It stays narrow elsewhere.** The nearest ramp point is 62 m from the edge, which leaves room for roadside structures.

Straight-line distance from each expressway cut to the nearest ramp end on that carriageway:

| Edge                          | Cut on          | Ramp inside | Ramp outside   |
| ----------------------------- | --------------- | ----------- | -------------- |
| South, Chaloem Mahanakhon     | 0001 southbound | 360 m       | 390 m          |
| South, Chaloem Mahanakhon     | 0002 northbound | 430 m       | 850 m          |
| East, Si Rat                  | 0005 eastbound  | 390 m       | 310 m          |
| East, Si Rat                  | 0006 westbound  | 330 m       | 270 m          |
| North-west, Si Rat            | 0005 eastbound  | 350 m       | 330 m          |
| North-west, Si Rat            | 0006 westbound  | 410 m       | 390 m          |
| **North, Don Mueang Tollway** | 0003 southbound | 190 m       | Not in extract |
| **North, Don Mueang Tollway** | 0004 northbound | **90 m**    | Not in extract |

**The north edge is the weak point.** The extract was requested up to 13.780 N, so the boundary stops there. The on-ramp 0009 joins the tollway only about 90 m before the edge, and its merge lane may run past it. A surface link beside the tollway (0023) is also cut. Extending north needs more map data.

Phetchaburi interchange is left out. It is the next one south, OpenStreetMap mappers marked much of it "to be confirmed on the ground", and Phetchaburi Road is tagged as under construction. None of the 18 expressway ways carrying that note falls inside the boundary.

## The earlier rectangle

The [connection report](research/BKK-DDM-osm-report.md) proposed a rectangle, 13.7525 to 13.7725 N and 100.5434 to 100.5567 E. Both proposals hold all 12 Makkasan movements found in the map data, and both leave out Phetchaburi. They differ at the north edge:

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
| Ramps                                               | 16      |
| Surface roads that touch an expressway or ramp      | 5       |
| Other main streets, crossing or beside the corridor | 35      |
| **Total**                                           | **62**  |

A record joins consecutive map ways that continue one road in one direction. Ramps start a new record at every fork or merge, so one drive from expressway to expressway can use several. Another 219 local and service ways are inside but not inventoried, because no ramp reaches them directly in the map data.

Names are as OpenStreetMap writes them. It spells the expressways "Chaloem Mahanakhon" and "Sirat"; other sources use "Chaloem Maha Nakhon" and "Si Rat". Unnamed ramps stay unnamed.

## Confidence

| Property                          | Level                        | Reason                                                           |
| --------------------------------- | ---------------------------- | ---------------------------------------------------------------- |
| Existence                         | HIGH CONFIDENCE              | One dated source, no conflict found                              |
| Direction                         | HIGH CONFIDENCE where tagged | Same. 4 surface roads have no tag and stay UNKNOWN               |
| Alignment                         | ESTIMATED                    | Position error has not been measured                             |
| Lane count, structure             | ESTIMATED where tagged       | Tags have no survey date. 44 of 62 lane counts are UNKNOWN       |
| **Connections**                   | **UNKNOWN for all 62**       | A shared map node is only a candidate until package 3 reviews it |
| Lane widths, elevation, clearance | UNKNOWN                      | No source                                                        |

OpenStreetMap does not say when each road was last surveyed. A reviewer may reasonably lower existence and direction for that reason.

## Known gaps and questions

- **Connections:** all 32 ramp ends meet a mapped road. None is confirmed.
- **Ramps to streets:** the map shows only three ramps meeting surface roads (0007, 0009, 0010), all at Vibhavadi Rangsit Road. Every Makkasan ramp appears to join expressway to expressway. If a real ramp is missing from the map, this inventory misses it too.
- **Carriageways to streets:** 0001 to 0004 also meet Vibhavadi Rangsit Road directly.
- **Lane conflict:** on 0001, `way/32047890` is tagged with 3 lanes but signs for 4.
- **Structure:** ramps 0009 and 0010 have no bridge tag. The map cannot say whether they are at ground level.

## Needed for package 3

A further extract, for the box 13.750–13.785 N, 100.541–100.561 E. It adds what the first two left out and more room to the north. Format: Overpass JSON with node ids and geometry.

- Roads again, so both parts share one date.
- Turn restriction relations.
- Nodes for traffic signals, stop and give-way signs, toll booths, barriers and motorway junctions.

```
[out:json][timeout:120][bbox:13.750,100.541,13.785,100.561];
(
  way[highway];
  relation[type=restriction];
  node[highway~"^(traffic_signals|stop|give_way|motorway_junction)$"];
  node[barrier];
);
out body geom;
```

It is still the same source. Confirming a connection also needs an independent one: our own drive video or EXAT drawings.

## Decisions for the reviewer

1. Accept this boundary, or build the smaller rectangle first and leave ramp 0008 cut?
2. Accept the north edge as it is, or extend it once more map data is available?
3. Is leaving out Phetchaburi interchange right for the first prototype?
4. Should the 35 other main streets be built as drivable roads, or only as scenery?

To approve, set `review.by`, `review.date` and `status` in the boundary file. Any later change of shape gets a new boundary id.

## Not approved for modelling

Everything listed here. The [verification gate](BANGKOK_PROTOTYPE_01.md#verification-gate) still applies: connections, alignment and heights do not meet it.

## Rebuild and check

```bash
npm run area:build -- path/to/extract.json
npm test
```

The build refuses any file whose checksum differs from the reference record. The tests check that the boundary is closed and does not cross itself, ids are unique, every road end is inside, the map and inventory match the records, and nothing is marked verified without a reviewer.
