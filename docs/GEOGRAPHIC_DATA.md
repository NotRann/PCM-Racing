# Geographic data

## Coordinates (working)

| Property     | Definition                                             |
| ------------ | ------------------------------------------------------ |
| Source datum | WGS84 longitude and latitude                           |
| Projection   | Transverse Mercator, origin 100.55 E, 13.75 N, scale 1 |
| World axes   | +X east, +Y up, -Z north, in metres                    |
| Heading      | Radians clockwise from north                           |

The origin is a round number near central Bangkok. It marks nothing. Changing it invalidates all compiled tiles.

The code agrees with PROJ to within 1 mm at every reference point tested, in UTM 47N and in this projection. Scale error grows with distance east or west of the origin: about 0.003% at 50 km and 0.36% at 540 km. That is negligible for greater Bangkok. Pattaya, Hua Hin and Chiang Mai also stay within about 0.04%. Review the projection before building the far east of Thailand.

**Elevation is not settled.** The proposal is metres above the Thai national datum, Ko Lak 1915. Global models and GPS use other references, about 1 m and tens of metres away, so every elevation source must state its datum before import. See the [Bangkok reference pipeline](BANGKOK_REFERENCE_PIPELINE.md#4-coordinates-and-heights).

## Pipeline

```
1 Source features    OpenStreetMap, elevation, imagery notes      importer: OpenStreetMap only
2 Review             fill gaps from references, record provenance not built
3 Road network       RoadNetwork: lanes, structure, elevation     working
4 Validation         validateNetwork                              working
5 Tiles              compileNetwork                               working
```

Source data and game geometry never share a format. Steps 3 to 5 run on the synthetic test network today.

**OpenStreetMap importer.** `importOverpassRoads` reads Overpass JSON (`out tags geom`). It keeps the original tags and lists what is missing in `gaps`: elevation (always), and lanes, direction, lane widths or layer when untagged. It never fills in a guess. OSM `layer` gives stacking order, not height. Its unit tests use invented samples; it has also been run on one real extract ([results](OSM_GAPS_PROTOTYPE_01.md)). `ExpresswayGraph` finds which imported expressways truly connect.

**Licence.** OpenStreetMap data is under the ODbL: attribution is required, and derived databases carry share-alike duties. The manifest has an attribution field and the UI displays it. Review the obligations before publishing derived tiles. Satellite and map imagery providers usually restrict tracing, so check terms before using any as a reference.

## Mapped network (package 15)

The streets and expressways around the core do not use the hand-made format below. They go from the map to tiles by rule:

```
osm-roads.json   mapped ways, nodes, signals, crossings, restrictions  (npm run network:extract)
graph.ts         links between shared nodes; what can be reached and left again
chains.ts        links that carry on into one another; kinds of meeting; paved junctions
heights.ts       lowest smooth heights that keep the mapped order of levels
shapes.ts        lanes, tapers, extra lanes at exits
build.ts         lines, narrow places, checks; a road that fails one is closed
lanes.ts         traffic lanes, turns, priorities, light plans
surface.ts       markings, barriers, notes for the evidence panel
```

All of it is in `world-data/bkk-ddm-01/expansion/`. `npm run network:report` writes the [report](BANGKOK_ROAD_EXPANSION_REPORT.md) and one record for each link, with its mapped ways and nodes, in `references/expansion/`. `npm run network:validate` checks the finished tiles and drives through them with the real physics.

## Road network format

Defined in `src/roads/model.ts`.

- **Nodes**: `join`, `split`, `junction`, `terminus`.
- **Roads**: control points (east, north, up), end directions, one cross-section, one structure type, surface, barriers, speed limit, provenance. A change of lanes or structure starts a new road, much like an OSM way.
- **Cross-section**: lanes listed left to right with type, width and direction. Left-hand traffic is assumed and checked.
- **Lane links**: which lane leads to which through a node.

### What validation catches

Missing nodes, duplicate ids, unusable geometry, bad lane widths, traffic on the wrong side, road ends away from their node, joins with a gap or kink, implausible gradients, broken lane links, and **roads that cross without a shared node or at least 4.5 m of clearance**. The last rule stops invented or accidental connections. The numeric limits are sanity checks, not Thai design standards.

### Status labels

| Status       | Meaning                                                                 |
| ------------ | ----------------------------------------------------------------------- |
| `synthetic`  | Invented for testing                                                    |
| `unverified` | Based on real sources, not fully checked                                |
| `verified`   | Every road is marked verified. The compiler rejects the label otherwise |

The app always shows the notice from the manifest.

## Engineering Test 01

A synthetic layout: a dual carriageway with embankments, viaducts and turnarounds (a 13 km lap), an exit ramp, an arterial passing underneath, a cross street and two junctions. It sits in open water in the Gulf of Thailand, about 128 km from the origin, so it cannot be mistaken for real roads and so precision is tested far from zero.

## Not supported yet

Terrain, elevation import, crossfall, signs for the wider network, and tunnels as geometry. `tunnel` exists as a structure type, but nothing is drawn for it.
