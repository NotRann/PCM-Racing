# Bangkok reference pipeline

Milestone v0.1.3. This defines how real Bangkok is researched, recorded, rebuilt and checked.

**One OpenStreetMap extract has been collected ([gap list](OSM_GAPS_PROTOTYPE_01.md)). Nothing has been reconstructed.** Examples below use placeholder values, never real coordinates. Source terms were checked in December 2026 and must be checked again before use. This is not legal advice.

Related: [geographic data formats](GEOGRAPHIC_DATA.md), [prototype brief](BANGKOK_PROTOTYPE_01.md), [visual realism standard](REALISM_STANDARD.md), [vehicle asset pipeline](VEHICLE_ASSET_PIPELINE.md).

## 1. Principles

1. PCM Racing recreates real Bangkok. It is not a fictional city in Bangkok's style.
2. Every reconstructed feature points to evidence.
3. Unknown stays unknown. A gap is left visible, not filled with something plausible.
4. **Two roads connect only when evidence shows a physical connection.** Being close or crossing on a map proves nothing, least of all under an expressway.
5. Looking right and being right are separate. A beautiful model can still be `ESTIMATED`.
6. Data we may not use does not enter the project, not even "for reference".

## 2. Confidence levels

Confidence belongs to each **property**, not to a whole road. An alignment can be verified while its lane widths are estimated.

| Level               | Requirement                                                                                                    | May be built?                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| **VERIFIED**        | Measured or official data, or two **independent** references that agree within tolerance, and a named reviewer | Yes                            |
| **HIGH CONFIDENCE** | One good, dated reference with no conflict                                                                     | Yes                            |
| **ESTIMATED**       | Worked out from incomplete information, with the method written down                                           | Yes, flagged for research      |
| **UNKNOWN**         | Not enough evidence                                                                                            | No. Left out or shown as a gap |

Rules:

- Two sources are independent only if neither copied the other. Many maps reuse OpenStreetMap.
- A conflict between sources lowers the level to ESTIMATED until it is resolved. Record both values.
- **Connections, direction of travel and the existence of a road may not be ESTIMATED.** They are at least HIGH CONFIDENCE, or the road is not built.
- Evidence ages. Recheck anything older than 24 months, or sooner near construction.
- A feature is only as good as its weakest essential property.

### Fit with the current code

The code has a yes/no `provenance.verified` on each road and a status for each world (`synthetic`, `unverified`, `verified`). It cannot hold levels per property. Proposed change for v0.2:

```ts
type Confidence = 'verified' | 'high' | 'estimated' | 'unknown';

interface Evidence {
  confidence: Confidence;
  references: string[]; // reference ids
  method?: string; // required for 'estimated'
  reviewer?: string; // required for 'verified'
  reviewed?: string; // ISO date
}

// On each road, replacing `provenance`:
evidence: Record<
  | 'existence'
  | 'connections'
  | 'direction'
  | 'alignment'
  | 'elevation'
  | 'laneCount'
  | 'laneWidths'
  | 'markings'
  | 'barriers',
  Evidence
>;
```

The compiler would then refuse `unknown` essentials, compute a world's status itself, and print a **research report** listing every estimated or unknown property by location. The debug view should be able to colour roads by confidence.

## 3. Sources

"Commercial use" means use in a product that may be sold.

### Geographic data

| Source                                     | Coverage                 | Accuracy                                                      | Updated               | Licence and commercial use                                                          | Limits                                                              |
| ------------------------------------------ | ------------------------ | ------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **OpenStreetMap**                          | All of Thailand          | Varies by mapper; check each road                             | Continuously          | ODbL. Commercial use allowed with attribution; share-alike on derived databases [1] | No heights; lanes often untagged. `layer` is order, not height      |
| **EXAT / Ministry of Transport open data** | Expressways              | **Excluded by the owner on 2026-12-29** (`DEC-BKK-DDM-005`)   | -                     | Not to be used, and nobody is to ask                                                | -                                                                   |
| **EXAT drawings and chainage**             | Expressways              | Not pursued: the owner decided that nobody contacts EXAT      | -                     | -                                                                                   | -                                                                   |
| **Bangkok (BMA) GIS**                      | Bangkok                  | Official                                                      | Varies                | Layers seen on the national portal are also marked "License not specified" [3]      | Ask for written permission                                          |
| **Google Open Buildings v3**               | Includes Thailand        | Detected from 50 cm imagery; has a confidence score           | One release, May 2023 | CC BY 4.0, with ODbL offered as an alternative [4]. Commercial use allowed          | Expect merged or missed buildings in dense blocks; no facade data   |
| **Open Buildings 2.5D Temporal**           | Includes South-East Asia | Heights at about 4 m effective resolution                     | Yearly, 2016 to 2023  | CC BY 4.0 or ODbL [5]                                                               | Rough height class only                                             |
| **Copernicus DEM GLO-30**                  | Global                   | 30 m grid **surface** model: includes buildings and trees [6] | Data from 2010s       | Free licence with a required notice [6]                                             | Useless for road or deck heights in a city. Background terrain only |
| **Licensed LiDAR or mobile mapping**       | On request               | Centimetres to decimetres                                     | At capture            | By contract                                                                         | Cost. Availability for this area not researched                     |
| **Own survey** (GNSS, laser)               | Where we go              | Centimetres with proper equipment                             | At capture            | Ours                                                                                | No stopping on expressways; needs permits                           |

### Imagery and visual references

| Source                                   | Allowed use                                                                                          | Verdict                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Our own photos and video**             | Ours, subject to privacy and to rights in artworks and brands shown                                  | **Preferred**                                                             |
| **Google Maps, Earth, Street View**      | Google's policy rules out tracing or digitising features and building 3D models from its content [7] | **Do not use as a source**, even by eye                                   |
| **Mapillary**                            | Images are CC BY-SA 4.0; there is a special permission for contributing to OpenStreetMap [8]         | Good for checking and for improving OSM. Do not bake images into textures |
| **Licensed satellite or aerial imagery** | By contract. Confirm that derived 3D works are allowed                                               | Good for alignment and lanes                                              |
| **Government road and sign manuals**     | Facts and dimensions can be followed; check terms before copying artwork                             | Required for signs and markings                                           |
| **Driving videos by others**             | Written permission from the creator                                                                  | Useful once authorised                                                    |
| **Social media, news and blog photos**   | Assume all rights reserved                                                                           | Do not use                                                                |

Being able to see something online does not mean it may be reused. Never scrape a service or work around access limits.

### OpenStreetMap: a decision to make early

The OpenStreetMap Foundation explains that when a product made from OSM data is public, anyone who receives it can ask for the underlying data and any derived database, under the ODbL [1]. For PCM Racing:

- The **road network and compiled road tiles** should be treated as a derived database. Plan to publish them on request.
- Code, models, textures and sound are separate works.
- Do not mix confidential or licensed **road** data into the OSM-derived road layer. It could become subject to share-alike, or make the combination unusable. Keep a layer either all OSM-compatible or free of OSM.
- Corrections we verify ourselves should go back to OpenStreetMap. That is good citizenship and makes the next extract better.

**Recommendation:** accept these terms and build roads on OpenStreetMap plus our own surveys. The alternative, a road database with no OSM content, needs far more survey work.

## 4. Coordinates and heights

| Topic      | Standard                                                                            |
| ---------- | ----------------------------------------------------------------------------------- |
| Horizontal | WGS84 input, converted once by `WorldProjection`                                    |
| Units      | Metres everywhere; no scale factors in assets                                       |
| Axes       | +X east, +Y up, -Z north                                                            |
| Precision  | Source data keeps full precision. Rounding to 1/1024 m happens only at compile time |
| Heights    | **Proposed: metres above the Thai national datum, Ko Lak 1915**                     |

**Heights need care.** Thai engineering levels normally refer to Ko Lak 1915, global models to EGM2008, and GPS receivers to the ellipsoid.

- A study of 258 points in Thailand found EGM2008 differing from Ko Lak 1915 by about **1 m** on average [9]. Mixing them would put a step in the road.
- Thailand's own geoid model, TGM2017, matched the national datum to about 5 cm in tests [10]. Use it to convert GPS heights.
- Bangkok is sinking. One study using satellite radar reports up to 3 cm a year in and around the city over the past 20 years [11]. Record the **date** of every height. Structures on deep piles may not sink at the same rate as the streets around them, so measure clearances directly where possible.

Every elevation record therefore needs: value, datum, method, date and expected error. The importer must reject heights without a datum.

## 5. From sources to game

| #    | Step                                 | Input to output                                                                           | Gate                                                                                                                                                                                                                      | Today           |
| ---- | ------------------------------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 1    | Acquire                              | Source to dated, unmodified file with checksum                                            | Licence recorded and allows our use                                                                                                                                                                                       | Manual          |
| 2    | Check coordinates                    | Confirm horizontal and vertical datum with known points                                   | Control points agree                                                                                                                                                                                                      | Projection only |
| 3    | Clean                                | Remove duplicates, split at real changes, flag conflicts                                  | Original kept; every edit logged                                                                                                                                                                                          | Not built       |
| 4    | Extract road network                 | Source features to draft `RoadNetwork`                                                    | All `gaps` listed                                                                                                                                                                                                         | Importer only   |
| 5    | Elevation                            | Heights and clearances to a smooth profile                                                | Datum stated; grades plausible; clearances kept                                                                                                                                                                           | Not built       |
| 6    | Road geometry                        | Network to lanes, ramps and surfaces                                                      | `validateNetwork` passes; connection review signed                                                                                                                                                                        | Basic           |
| 7    | Building footprints                  | Footprints and height classes to building records                                         | No overlap with roads; confidence set                                                                                                                                                                                     | Not built       |
| 8    | Terrain                              | Heights to ground surface matching road edges                                             | No gaps or steps at roads                                                                                                                                                                                                 | Flat only       |
| 9    | Environment                          | References to structures, buildings, street objects                                       | Realism checklist, and evidence linked                                                                                                                                                                                    | Not built       |
| 10   | Validate                             | Compare result with references                                                            | Section 9                                                                                                                                                                                                                 | Not built       |
| 10.2 | Position and lanes                   | Independent position check; lanes on six roads                                            | **Complete.** 1 m not shown; five of six lane counts done                                                                                                                                                                 | 10              |
| 10.3 | Heights, positions and lanes joined  | One record and nine gates for each of the 12 first roads                                  | **Complete.** Its height and position parts are now history. [Handover](BANGKOK_PROTOTYPE_01_PACKAGE_10_3_MASTER_HANDOVER.md)                                                                                             | 10.2            |
| 10.4 | Independent height and lane evidence | EXAT layer excluded; toll plaza counted; lanes looked at again; Chaturathit Road searched | **Complete.** [No road passes](BANGKOK_PROTOTYPE_01_INTEGRATED_ROADS.md). The [second reading](BANGKOK_PROTOTYPE_01_SECOND_READER_PACKET.md) is pending. [Handover](BANGKOK_PROTOTYPE_01_PACKAGE_10_4_MASTER_HANDOVER.md) | 10.3            |
| 11   | Export                               | `compileNetwork` to sector tiles                                                          | `npm run world:validate`                                                                                                                                                                                                  | Working         |

Source data never reaches the browser. Raw files live outside Git (size and licence), in dated folders with checksums. The reference records live in Git.

### Tolerances

Project targets for v0.5. They are chosen for driving realism and are not official standards.

| Property                           | VERIFIED tolerance    |
| ---------------------------------- | --------------------- |
| Alignment                          | 1.0 m sideways        |
| Ramp nose and junction position    | 1.0 m                 |
| Lane count, direction, connections | Exact                 |
| Lane width                         | 0.15 m                |
| Deck height, clearance             | 0.3 m                 |
| Gradient                           | 0.5 percentage points |
| Building position                  | 1.5 m                 |
| Building height                    | One storey            |

### Verifying connections

For each interchange, before any modelling:

1. Draw every approach and exit as a numbered list.
2. List every possible movement from each approach.
3. Mark each as exists, does not exist, or unknown, with a reference for each. Record "does not exist" as carefully as "exists".
4. Check against a second independent source, ideally a drive-through video of our own.
5. Note time limits, vehicle bans, toll gates and U-turns.
6. A second person reviews the list. Only then may lane links be written.

The existing validator helps by rejecting roads that cross without a shared node or enough clearance. It cannot tell whether a declared connection is real. Only this review can.

## 6. Visual reference collection

### Subjects

| Group               | Collect                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Road infrastructure | Expressway pillars and cross-heads, deck edges and undersides, barriers, guardrails, toll plazas, signs, markings, streetlights, drainage, expansion joints   |
| Urban environment   | Commercial buildings, shophouses, housing, shopping centres, roadside shops, billboards, utility poles, overhead cables, trees, sidewalks, pedestrian bridges |
| Local details       | Thai signs and lettering, Thai markings, kilometre markers, exit signs, local traffic signs, spirit houses, vendor stalls, roadside equipment                 |

### Shot list for each subject

1. Wide view with surroundings.
2. Straight front, side and back where possible.
3. Joints, edges and bases, where objects meet the ground.
4. Close-up of each material, evenly lit, with a scale card and a grey or colour card.
5. Something of known size in at least one frame.
6. The same subject wet, and at night.

Name files with the reference id. Keep the originals with their position and time data. Record at least one **continuous drive** in each direction and lane group: it settles lane counts, signs, markings and connections together.

### Working rules

- **Safety and law first.** No stopping or walking on expressways. Film from a moving vehicle with a fixed camera and a separate operator. The owner decided that nobody contacts EXAT.
- **Privacy.** Faces and number plates must be removed before images are shared or used as textures. Thailand's personal data law (PDPA) applies.
- **Drones.** Registration, insurance and flight approval are required, with details filed at least three days ahead [12]. Rules were tightened on 17 May 2026, with approved training for medium-risk operations [13]. Flying near or over expressways and crowded streets should be assumed to need specific approval.
- **Buildings and art.** Thai law is generally described as allowing images of buildings in public view, but its limits are debated [14]. Recreating a building as a 3D model in a commercial game needs legal review. Treat murals, logos and advertisements as protected.
- **Brands and shops.** Replace them with invented Thai businesses unless permission is given. Record this as a deliberate change, not an error.

### Signs and markings

The Department of Highways publishes manuals on traffic signs, including a volume for special highways [15]. A copy of its standard drawings for letters, numbers and signs is also in circulation [16]. Get current editions from the department itself. **Which standard EXAT uses on its expressways is not known**; it may differ, and EXAT is not to be asked. Until then, markings in the engine remain test patterns. What was found so far is in [Thai road standards](BANGKOK_PROTOTYPE_01_THAI_ROAD_STANDARDS.md).

## 7. Reference database

One JSON file per record, in Git, under `references/`. Two record types:

- **Reference**: a piece of evidence.
- **Location**: a place or feature, listing what is known and which references support it.

Ids never change and are never reused: `REF-BKK-DDM-0001`, `LOC-BKK-DDM-0001` (region, area, number).

```jsonc
// references/ref/REF-BKK-DDM-0000.json  (template; not a real reference)
{
  "id": "REF-BKK-DDM-0000",
  "type": "photo | video | map-data | drawing | survey | scan | document",
  "title": "",
  "source": "",
  "url": null,
  "creator": "",
  "captured": null, // date the evidence shows; null if not known
  "obtained": "YYYY-MM-DD",
  "coverage": { "lon": null, "lat": null, "heading": null },
  "accuracy": "",
  "licence": {
    "name": "",
    "commercialUse": false,
    "derivatives": false,
    "attribution": "",
    "proof": "",
  },
  "file": { "storage": "", "sha256": "" },
  "derivedFrom": [], // used to judge independence
  "limitations": "",
}
```

```jsonc
// references/loc/LOC-BKK-DDM-0000.json  (template; not a real location)
{
  "id": "LOC-BKK-DDM-0000",
  "name": { "en": "", "th": "" },
  "kind": "road | ramp | junction | bridge | tunnel | building | structure | street-object",
  "position": { "lon": null, "lat": null, "height": null, "verticalDatum": null },
  "properties": {
    "laneCount": { "value": null, "confidence": "unknown", "references": [], "method": null },
  },
  "missing": ["alignment", "elevation"],
  "conflicts": [],
  "deliberateChanges": [], // for example, a replaced shop name
  "roads": [], // road ids in the network
  "assets": [], // visual asset ids
  "review": { "by": null, "date": null },
}
```

| Requested field                     | Where                                              |
| ----------------------------------- | -------------------------------------------------- |
| Unique id, name, coordinates        | Location: `id`, `name`, `position`                 |
| Source, capture date, type, licence | Reference: `source`, `captured`, `type`, `licence` |
| Verified and estimated features     | Location: `properties`, filtered by `confidence`   |
| Missing information                 | Location: `missing`, plus anything `unknown`       |
| Confidence                          | Per property, never one overall score              |
| Related assets                      | Location: `assets`, `roads`                        |

A checking script (v0.2) should fail when: an id is duplicated or missing; a `verified` property lacks two independent references or one official or measured source; an estimate has no method; a height has no datum; or a licence forbids our use.

## 8. Rebuilding structures and buildings

| Method                  | Accuracy                                       | Best for                                                      | Weak at                                                |
| ----------------------- | ---------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| Photogrammetry          | Centimetres at close range, if scaled properly | Weathered concrete, unusual structures, ground detail         | Glass, gloss, cables, foliage, moving traffic          |
| LiDAR                   | Millimetres to centimetres near the scanner    | Clearances, ramps, true shape and scale                       | Materials; cost; heavy data                            |
| Licensed scans          | As documented                                  | Landmarks                                                     | Terms on derived works                                 |
| **Manual modelling**    | As good as its measurements                    | **Main method for buildings and expressway parts**            | Slow                                                   |
| **Procedural geometry** | Follows its rules and inputs                   | **Roads, barriers, cables, repeated pillars, shophouse rows** | Anything unique; looks generic without real parameters |

**Recommended mix:** survey or scan for shape and scale, manual modelling of a kit of real Bangkok parts, and procedural placement driven by recorded data.

A raw scan is evidence, not an asset. It becomes an asset through:

1. **Scale check** against at least three measured distances, not all in one direction. Reject errors above 1%.
2. **Alignment** to world coordinates with known points.
3. **Cleaning**: remove people, vehicles, plates and floating fragments.
4. **Retopology**: new, clean geometry that follows real edges.
5. **Textures**: remove baked sunlight and shadows, then bake normal, roughness and occlusion maps.
6. **Materials**: replace glass, metal and painted parts with proper materials.
7. **LODs and compression**, using the same formats as vehicles: GLB, Meshopt, KTX2.
8. **Records**: licence, evidence and tier.
9. **Budget**: scans are often millions of triangles, while a whole frame currently has 1.5 million. A building next to the road should cost thousands.

## 9. Validation

| Check                     | Method                                                                  | Automatic?                       |
| ------------------------- | ----------------------------------------------------------------------- | -------------------------------- |
| Alignment                 | Distance between our centreline and each reference line                 | Can be (v0.2)                    |
| Elevation, gradient       | Compare with surveyed points; plot the profile                          | Partly                           |
| Lane count, direction     | Compare with dated video, frame by frame                                | No                               |
| Road width                | Measure on licensed imagery or survey                                   | No                               |
| Ramp geometry             | Overlay, plus a drive-through comparison                                | Partly                           |
| Junction connections      | Signed movement list (section 5)                                        | No                               |
| Bridge and deck clearance | Laser measurement or posted clearance signs                             | Partly; minimum is checked today |
| Tunnel position           | Portal positions and depth from drawings or survey                      | No                               |
| Building placement        | Overlay footprints; look for overlap with roads                         | Can be                           |
| Street objects            | Side-by-side stills from the same viewpoint                             | No                               |
| Overall impression        | **Matched drive**: real video beside the game from the same camera path | No                               |

Someone who knows the area should do at least one full review.

### Correcting errors

1. Open an issue with the location id, what is wrong and the evidence.
2. Lower the confidence of the property straight away. The research report then shows it.
3. Find evidence and correct the **source record**, never the compiled tile.
4. Rebuild, and run checks on that sector and its neighbours.
5. Record the change and its reason. If other places used the same source, check those too.
6. If the error came from OpenStreetMap, fix it there as well.

## 10. Prototype 01 research plan: Din Daeng–Makkasan

Known facts, conflicts and the proposed boundary are in the [prototype brief](BANGKOK_PROTOTYPE_01.md). In this document's terms, today's position is:

| Property                                                | Level                                                  | Why                                                                                                                                                                      |
| ------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The expressway runs from Din Daeng to Makkasan Junction | HIGH CONFIDENCE                                        | Consistent secondary sources; not yet two independent ones                                                                                                               |
| Makkasan joins two expressways                          | HIGH CONFIDENCE                                        | Same                                                                                                                                                                     |
| Distances between interchanges                          | ESTIMATED                                              | The source's own figures do not add up                                                                                                                                   |
| Alignment and coordinates                               | ESTIMATED, not checked                                 | Map lines only. The one comparison made used the EXAT layer, which the owner has excluded                                                                                |
| Ramp movements                                          | 7 of 12 HIGH CONFIDENCE, 5 UNKNOWN                     | Map and dated video agree on 7 at Makkasan; [movement list](BANGKOK_PROTOTYPE_01_CROSS_PACKAGE_AUDIT.md#movements), signed as documented                                 |
| Stacking order at Makkasan                              | ESTIMATED                                              | OSM layer tags                                                                                                                                                           |
| Lane counts                                             | 5 roads HIGH CONFIDENCE, the rest ESTIMATED or UNKNOWN | [Counted on video](BANGKOK_PROTOTYPE_01_LANE_COUNT_VERIFICATION.md): 0002, 0018, 0019, 0020, 0021; 0001 in part                                                          |
| Lane widths                                             | UNKNOWN                                                | Never measured                                                                                                                                                           |
| Heights, gradients                                      | ESTIMATED, without evidence                            | [Design estimate](BANGKOK_PROTOTYPE_01_ESTIMATED_HEIGHTS.md) from assumptions; no allowed source checks it                                                               |
| Clearances                                              | UNKNOWN                                                | Two rough picture estimates only                                                                                                                                         |
| Connections to ground streets                           | UNKNOWN                                                | Two ends at Din Daeng seen in video; street junctions were never recorded                                                                                                |
| Buildings, shops, signs, poles, lights                  | UNKNOWN                                                | [Seen in public pictures](BANGKOK_PROTOTYPE_01_VISUAL_COVERAGE.md); building outlines are [catalogued](BANGKOK_PROTOTYPE_01_BUILDING_INVENTORY.md), most heights are not |

**By the level rules above, no part of this area can be modelled yet.** The [final audit](BANGKOK_PROTOTYPE_01_FINAL_RESEARCH_AUDIT.md) confirmed this on 2026-12-29 and names the part that is closest.

### Work packages

| #   | Package            | Result                                               | Status after the audit                                                                    | Needs                                                     |
| --- | ------------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | Map extract        | Dated OSM extract, importer run, list of gaps        | **Complete.** Evidence estimated                                                          | Access to an OSM server                                   |
| 2   | Boundary           | Exact polygon and list of included roads             | **Approved by the owner;** corner coordinates approximate                                 | 1                                                         |
| 3   | Connections        | Movement list for Makkasan and each ramp             | **Partly complete, under review.** List signed; 25 of 62 turns confirmed, streets missing | 1, 4                                                      |
| 4   | Drive survey       | Video in every direction, day and night, dry and wet | **Partly complete.** Remote videos only, no field survey                                  | A car, cameras, a driver and an operator                  |
| 5   | Official data      | Drawings and heights from EXAT                       | **Closed without data on 2026-12-29:** the owner chose to skip EXAT                       | Not to be reopened                                        |
| 6   | Heights            | Deck and street profiles with stated datum           | **Partly complete.** Design estimate only, no datum                                       | A hired survey, or 5                                      |
| 7   | Ground photography | Shot list for pillars, shops, poles, signs           | **Partly complete.** Remote pictures only                                                 | Permission where private                                  |
| 8   | Buildings          | Footprints, height classes, priority list            | **Partly complete, under review.** Most heights unknown                                   | 2                                                         |
| 9   | Standards          | Current sign and marking manuals                     | **Partly complete, under review.** EXAT and city rules missing                            | Department of Highways, OTP; the city for its own streets |
| 10  | Review             | Research report; decision on whether v0.5 can start  | **Complete: research required before reconstruction**                                     | All                                                       |

**Package 1 was completed on 2026-12-29:** see the [gap list](OSM_GAPS_PROTOTYPE_01.md). **Package 2 was approved on 2026-12-29, including the south edge; its corner coordinates are still approximate:** see the [boundary](BANGKOK_PROTOTYPE_01_BOUNDARY.md). The [connection report](research/BKK-DDM-osm-report.md) adds candidate ramp movements. **Package 3 is drafted from map data only:** see [ramp connections](BANGKOK_PROTOTYPE_01_RAMP_CONNECTIONS.md) and [Makkasan Junction](BANGKOK_PROTOTYPE_01_MAKKASAN_JUNCTION.md). Package 10 later confirmed 25 of its 62 turns with dated video. **Package 4 has a remote part, for review:** public videos were [catalogued](BANGKOK_PROTOTYPE_01_VIDEO_REFERENCES.md) and [described](BANGKOK_PROTOTYPE_01_ROAD_LEVEL_OBSERVATIONS.md). Our own drive survey has not been done. **Packages 6 and 7 have a remote part, for review:** the [vertical reference](BANGKOK_PROTOTYPE_01_VERTICAL_REFERENCE.md) and [structure list](BANGKOK_PROTOTYPE_01_STRUCTURE_HEIGHTS.md) give order but no heights, and the [ground-level catalogue](BANGKOK_PROTOTYPE_01_GROUND_LEVEL_REFERENCES.md) links public pictures. Package 6 stays open until drawings or a survey supply heights.

**Package 5 is closed, not completed.** On 2026-12-29 the owner chose to skip the EXAT request. No official data was obtained, so nothing may cite it. Heights use the [design estimate](BANGKOK_PROTOTYPE_01_ESTIMATED_HEIGHTS.md) instead, all of it ESTIMATED.

**Package 8 has a remote part, for review:** [building inventory](BANGKOK_PROTOTYPE_01_BUILDING_INVENTORY.md), [architecture](BANGKOK_PROTOTYPE_01_ARCHITECTURE_REFERENCES.md), [urban environment](BANGKOK_PROTOTYPE_01_URBAN_ENVIRONMENT.md) and [coverage](BANGKOK_PROTOTYPE_01_BUILDING_COVERAGE.md). Outlines are mapped; almost all heights are UNKNOWN.

**Package 9 has a remote part, for review, and is not complete:** [Thai road standards](BANGKOK_PROTOTYPE_01_THAI_ROAD_STANDARDS.md) lists 20 sources with licences and conflicts, and links the documents on signs, markings, signals, equipment and expressways. Highway and signal manuals were read in part. EXAT and city rules were not found; see [coverage and gaps](BANGKOK_PROTOTYPE_01_STANDARDS_COVERAGE.md). Nothing in it places a device at a real spot.

**Package 10 is complete. v0.5 cannot start yet.** Gates for geography, heights and visual fidelity fail; the other three pass with conditions. Twelve expressway roads and ramps at Makkasan come closest. They need a line to build from, new heights, and the rest of one lane count. See the [final audit](BANGKOK_PROTOTYPE_01_FINAL_RESEARCH_AUDIT.md), [readiness](BANGKOK_PROTOTYPE_01_RECONSTRUCTION_READINESS.md), [zones](BANGKOK_PROTOTYPE_01_RECONSTRUCTION_ZONES.md) and [gaps](BANGKOK_PROTOTYPE_01_EVIDENCE_GAP_REGISTER.md).

**Package 10.2 is complete, and its position check is excluded from use.** It rested on the EXAT layer. The lane counts did not and stay. See the [results](BANGKOK_PROTOTYPE_01_PACKAGE_10_2_RESULTS.md).

**Package 10.4 is complete.** The [toll plaza](BANGKOK_PROTOTYPE_01_TOLL_PLAZA_LANE_RESEARCH.md) has 10 channels, 9 of them open in 2026. The [recheck of the lanes](BANGKOK_PROTOTYPE_01_LANE_SELF_REVIEW.md) corrected ramp 0022. The [search for a height of Chaturathit Road](BANGKOK_PROTOTYPE_01_CHATURATHIT_HEIGHT_RESEARCH.md) failed, so it stays UNKNOWN. The recommendation stays at Outcome 3.

**First version, decided on 2026-12-29:** the world shows 2026, documented main routes are drivable, and ordinary streets are scenery. See [owner decisions](BANGKOK_PROTOTYPE_01_OWNER_DECISIONS.md).

Next: the [next phase plan](BANGKOK_PROTOTYPE_01_NEXT_PHASE_PLAN.md).

**Modelling may start** when boundary, connections, direction and alignment are at least HIGH CONFIDENCE for every included road, and heights are at least ESTIMATED with a stated method.

## 11. Growing beyond the prototype

Order: neighbouring Bangkok districts, the wider expressway network, Greater Bangkok, then highways to Chonburi and Pattaya, Hua Hin, Chiang Mai and other provinces.

**One coordinate system can cover this.** Length error in the current projection, by distance from its central line:

| Area            | Distance east or west | Length error       |
| --------------- | --------------------- | ------------------ |
| Greater Bangkok | up to 50 km           | up to 3 cm per km  |
| Pattaya         | about 40 km           | about 2 cm per km  |
| Hua Hin         | about 65 km           | about 5 cm per km  |
| Chiang Mai      | about 165 km          | about 34 cm per km |
| Eastern border  | about 540 km          | about 3.6 m per km |

No driver will notice these. Keep one projection for all of these places, and review it before building the far east of the country. This keeps every road connected in a single world.

| Topic      | Standard for every region                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| Ids        | Region and area codes: `BKK-DDM`, `CBI-PTY`, `CNX-...`                                                              |
| Heights    | One national datum; dates recorded                                                                                  |
| Evidence   | Same levels, records and checks everywhere                                                                          |
| Detail     | High for landmark districts, moderate for connecting areas. **Connections and alignment meet the same bar in both** |
| Asset kits | Regional kits. Bangkok shophouses do not belong in Chiang Mai                                                       |
| Borders    | Roads meeting an unbuilt area end at a visible, recorded `terminus`                                                 |
| Terrain    | Real terrain is essential outside the flat central plain                                                            |
| Manifest   | Split into regional indexes; see [world streaming](WORLD_STREAMING.md)                                              |

## Sources

1. [OpenStreetMap Foundation: Licence and Legal FAQ](https://osmfoundation.org/wiki/Licence_and_Legal_FAQ)
2. [Ministry of Transport data catalogue: expressway data](https://datagov.mot.go.th/en/dataset/expw)
3. [Thai open data portal: example Bangkok GIS layer](https://dev.data.go.th/en/dataset/bdctl_polygon)
4. [Google Research: Open Buildings](https://sites.research.google/open-buildings/)
5. [Open Buildings 2.5D Temporal dataset](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_Research_open-buildings-temporal_v1)
6. [Copernicus DEM GLO-30](https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_DEM_GLO30)
7. [Google Map Tiles API policies](https://developers.google.com/maps/documentation/tile/policies)
8. [OpenStreetMap wiki: Mapillary](https://wiki.openstreetmap.org/wiki/Mapillary)
9. [EGM2008 and the Kolak-1915 datum, ACRS 2012](<https://acrs-aars.org/proceeding/ACRS2012/Proceeding%20ACRS%202012/Technical%20Sessions/G1%20Photogrammetry%20(4)/G1-2.pdf>)
10. [International Service for the Geoid: TGM2017](https://isgeoid.polimi.it/Geoid/Asia/Thailand/thailand17_g.html)
11. [TU Delft: subsidence and sea level in the Bangkok region](https://repository.tudelft.nl/file/File_d5243779-d71f-416f-bc30-3418c930293b)
12. [Tourism Authority of Thailand: drone guide, June 2026](https://www.tatnews.org/2026/06/flying-a-drone-in-thailand-updated-guide-for-tourists/)
13. [The Nation: drone rules from 17 May 2026](https://www.nationthailand.com/news/general/40066155)
14. [Chulalongkorn Law Journal: freedom of panorama](https://digital.car.chula.ac.th/culj/vol44/iss1/5)
15. [Yotathai: Department of Highways manual for special highways](https://www.yotathai.com/yotanews/manual-2561-4)
16. [Yotathai: Department of Highways standard letters and signs](https://www.yotathai.com/yotanews/standard-font)
