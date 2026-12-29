# Package 10.2 master handover: positions, lanes and the height conflict

> **EXCLUDED FROM PROJECT USE where it rests on the EXAT expressway layer.** The owner excluded that layer on 2026-12-29 (`DEC-BKK-DDM-005`). This handover is kept unchanged below as history. Its position levels, published heights and gate results may not be used, and its request to write to the publisher is withdrawn. See the [package 10.4 handover](BANGKOK_PROTOTYPE_01_PACKAGE_10_4_MASTER_HANDOVER.md).

Bangkok Prototype 01, Din Daeng–Makkasan. Written 2026-12-29 for an independent reviewer who has not seen the project. Built from the JSON records, scripts and Git history, not from the earlier reports.

**Outcome 3: research required before reconstruction.**

- **Positions:** an official layer agrees with our map to 1.65 m at the median. That does not prove 1 m, and nothing is VERIFIED.
- **Lanes:** counted on five of six target roads, and on part of 0001.
- **Heights:** the same layer contradicts Package 6 by about 3 to 7 m at Makkasan. Its datum is unknown.
- **New, found while writing this:** Package 10.2 overstated the largest height difference. It reported 11.7 m. That value comes from a fault in the published lines (section 4); the largest sound value is 8.9 m. The averages barely change.

**Labels.** VERIFIED: measured or official data of known accuracy. HIGH CONFIDENCE: good dated evidence, no conflict. ESTIMATED: worked out by a written method. UNKNOWN: not enough evidence. **Observed** means read from a source, **calculated** means computed by us, **assumed** means neither.

"0014" is `LOC-BKK-DDM-0014` (`references/loc/`). 0001 and 0002 are Chaloem Mahanakhon Expressway southbound and northbound. 0005 and 0006 are Si Rat Expressway eastbound and westbound. 0014 to 0022 are Makkasan ramps.

## 1. Repository status

| Item               | Value                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| Branch             | `research/bangkok-prototype-01-position-lanes`                                                    |
| Start              | `298382da2ed86cf8fb5a69de23ad8d07c219d4d3`                                                        |
| Head reviewed here | `84a6248f2a4f6381d16c16599c870a641bb92d4f`. This report is the only change in the commit after it |
| Commits            | `076a96e` Check road positions and count lanes; `84a6248` Format two reference records            |
| `main`             | Untouched, `45e7015cb54c733c9228c61c424eb042a874e4d5`                                             |
| Merges             | None since the start. The branch contains one older merge from Package 2 (`ef6bcb7`)              |
| Changes            | 17 files added, 18 modified. None under `src/`                                                    |

- **Added:** `docs/`: …LANE_COUNT_VERIFICATION.md, …PACKAGE_10_2_RESULTS.md, …POSITION_ACCURACY_REPORT.md, …POSITION_VERIFICATION.md; `docs/maps/`: bangkok-prototype-01-position-accuracy.svg; `references/ref/`: REF-0033.json, REF-0034.json; `references/verification/`: LANE-OBSERVATIONS.json, POSITION-COMPARISON.json, POSITION-SOURCES.json, POSITION-VERIFICATION.json; `scripts/`: compare-position.ts, validate-verification.ts, verification-map.ts, verification-report.ts, verification.ts; `tests/unit/`: verification.test.ts.
- **Modified:** root: .prettierignore, README.md, package.json; `docs/`: …CROSS_PACKAGE_AUDIT.md, …EVIDENCE_GAP_REGISTER.md, …FINAL_RESEARCH_AUDIT.md, …NEXT_PHASE_PLAN.md, …RECONSTRUCTION_READINESS.md, …RECONSTRUCTION_ZONES.md, BANGKOK_REFERENCE_PIPELINE.md, ROADMAP.md; `docs/maps/`: bangkok-prototype-01-readiness.svg; `references/audit/`: CROSS-PACKAGE-ISSUES.json, EVIDENCE-GAPS.json, READINESS.json; `scripts/`: audit-map.ts, audit-report.ts, audit.ts.

`…` stands for `BANGKOK_PROTOTYPE_01_`; the prefix `BKK-DDM-` is left out.

`076a96e` failed the formatting check on two files; `84a6248` repaired that.

## 2. Position verification

### Sources examined

Record: `references/verification/BKK-DDM-POSITION-SOURCES.json`. No formal request was made to anyone.

| Source and publisher                                                                                                                                                  | Date                                                         | CRS, datum         | Accuracy claimed                                          | Licence                                                                        | Independent of OSM | Result                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------ | -------------------------------------------------------------------------------- |
| [Expressway map layer (EXAT_Road_OpenData)](https://datagov.mot.go.th/dataset/transportgis), Expressway Authority of Thailand, through the Ministry of Transport      | Data as of December 2022; catalogue updated 24 December 2026 | EPSG:4326, WGS 84  | None; Vector; scale 1:4,000 given for the group of layers | Open Data Common, as written in the catalogue                                  | YES                | ACCEPTED. Separate lines for every carriageway and ramp                          |
| [National highway map layer (DOH_Road_OpenData)](https://datagov.mot.go.th/dataset/transportgis), Department of Highways, through the Ministry of Transport           | Not stated; catalogue updated 24 December 2026               | EPSG:4326, WGS 84  | None; Vector; scale 1:4,000 given for the group of layers | Open Data Common, as written in the catalogue                                  | YES                | REJECTED. One line for both directions; its tollway is a shifted copy            |
| [Rural road network, web service and shapefile](https://datagov.mot.go.th/dataset/dataset_41_01), Department of Rural Roads                                           | Fiscal year 2570 BE (2027)                                   | Not stated         | None; Vector; scale 1:4,000 stated for an earlier edition | Not read                                                                       | YES                | REJECTED. Rural roads only; file not opened                                      |
| [Expressway data (expw) and 15 other tables](https://datagov.mot.go.th/en/dataset/expw), Expressway Authority of Thailand                                             | Updated 19 March 2026                                        | Not stated         | None; Tables, no geometry                                 | License not specified                                                          | YES                | REJECTED. Tables without geometry                                                |
| [City planning 3D GIS: road centre and road edge layers](http://3d-cpd.bangkok.go.th/bmaall/datadict.html), Bangkok Metropolitan Administration                       | Not stated                                                   | Not stated         | None; Vector                                              | Not stated                                                                     | Likely             | NOT ACCESSIBLE. Site did not answer                                              |
| [WorldView-1 pictures 102001010D92B700 and 102001010D34B900, Myanmar earthquake 2025](https://github.com/opengeos/maxar-open-data), Maxar (Vantor), Open Data Program | 2025-04-04                                                   | EPSG:32647, WGS 84 | None; 0.59 to 0.63 m                                      | Program licence is non-commercial (from general knowledge; not confirmed here) | YES                | REJECTED. 26 to 29 degrees off vertical: decks shift by metres; files not opened |
| [Sentinel-2 pictures](https://sentinels.copernicus.eu), European Union, Copernicus                                                                                    | Not stated                                                   | EPSG:32647, WGS 84 | None; 10 m                                                | Free and open                                                                  | YES                | REJECTED. Pixel wider than a carriageway; not opened                             |
| [Road detections from Bing pictures](https://github.com/microsoft/RoadDetections), Microsoft                                                                          | 2025-04-28                                                   | Not stated         | None; Vector from aerial pictures                         | ODbL                                                                           | YES                | REJECTED. No accuracy; weak on stacked ramps; not downloaded                     |
| [Public GPS tracks](https://wiki.openstreetmap.org/wiki/GPS_traces), OpenStreetMap contributors                                                                       | Not stated                                                   | EPSG:4326, WGS 84  | None; Points, usually several metres of scatter           | Open                                                                           | PARTLY             | NOT ACCESSIBLE. Access refused; not tried again                                  |
| [Google Maps, Google Earth, Street View](https://developers.google.com/maps/documentation/tile/policies), Google                                                      | Not stated                                                   | Not stated         | None                                                      | Tracing not allowed                                                            | YES                | REJECTED. Excluded by project rules; not opened                                  |

**The accepted source** is `REF-BKK-DDM-0033`, layer `EXAT_Road_OpenData`.

- **Independence:** another maker, different points, and typical gaps of 1 to 3 m, so it is not a copy of OpenStreetMap. How it was surveyed is not stated. For 0067 the lines are only 0.21 m apart, so a shared origin is possible there.
- **Reuse:** the licence is written as "Open Data Common", with no version or terms. Our record says `commercialUse: true`; **that is an interpretation, not a confirmed right.** No geometry of the layer is in Git.
- **Accuracy:** the publisher leaves the field blank. The scale of 1:4,000 is given for a group of layers, not for this one.

### Method

Script: `scripts/compare-position.ts`. Result: `references/verification/BKK-DDM-POSITION-COMPARISON.json`.

- **Matching:** by hand, from course, direction and ends. The list `MATCHES` names the published lines for each road.
- **Points:** every 10 m along the map line, inside the boundary.
- **Distance:** to the nearest point of the matched lines, if within 25 m, running the same way within 20 degrees, and square to the road.
- **Coordinates:** both sources are EPSG:4326, WGS 84, so there was no datum change. Distances use the game's transverse Mercator projection (100.55 E, 13.75 N, scale 1).
- **Unmatched points** are counted, not given a distance. Ten expressway roads were not compared, with reasons in `notCompared`.
- **Outliers:** none removed. The 25 m, angle and squareness rules can hide larger errors.
- **Uncertainty (assumed):** 3.4 m for the published line, from an old United States map rule for 1:4,000. The publisher does not claim it.

### Result (calculated)

**18 roads; 1,396 matched points.** Mean 2.00 m, median 1.65 m, RMSE 2.60 m, 95th percentile 5.42 m, maximum 12.78 m. 423 points lie within 1 m and 1314 within 5 m. Average shift: 0.57 m east, 0.54 m north.

| Road | Matched | Mean | Median | RMSE | P95  | Max   | Level           |
| ---- | ------- | ---- | ------ | ---- | ---- | ----- | --------------- |
| 0001 | 254/295 | 1.68 | 1.42   | 2.2  | 3.55 | 8.61  | ESTIMATED       |
| 0002 | 231/238 | 1.26 | 1.14   | 1.53 | 2.85 | 4.04  | HIGH CONFIDENCE |
| 0005 | 156/156 | 3.85 | 3.13   | 4.46 | 7.87 | 8.22  | ESTIMATED       |
| 0006 | 156/156 | 1.63 | 1.16   | 2.15 | 5.01 | 5.5   | ESTIMATED       |
| 0008 | 58/150  | 3.03 | 2.99   | 3.14 | 4.68 | 5.3   | ESTIMATED       |
| 0011 | 34/34   | 4.11 | 3.23   | 4.73 | 9.43 | 12.78 | ESTIMATED       |
| 0012 | 67/67   | 1.69 | 1.47   | 1.97 | 3.64 | 4.56  | HIGH CONFIDENCE |
| 0014 | 70/70   | 1.72 | 1.37   | 2.23 | 4.12 | 7.82  | HIGH CONFIDENCE |
| 0015 | 31/31   | 1.57 | 1.53   | 1.78 | 2.79 | 3.03  | HIGH CONFIDENCE |
| 0016 | 69/69   | 1.85 | 1.23   | 2.4  | 4.18 | 7.42  | HIGH CONFIDENCE |
| 0017 | 29/29   | 2.29 | 1.84   | 2.8  | 5.49 | 6.53  | ESTIMATED       |
| 0018 | 67/72   | 1.88 | 1.99   | 2.2  | 3.21 | 6.43  | HIGH CONFIDENCE |
| 0019 | 27/28   | 2.03 | 1.64   | 2.43 | 4.24 | 4.26  | HIGH CONFIDENCE |
| 0020 | 27/27   | 1.35 | 1.47   | 1.44 | 1.93 | 2.01  | HIGH CONFIDENCE |
| 0021 | 63/65   | 1.39 | 1.39   | 1.62 | 2.65 | 4.22  | HIGH CONFIDENCE |
| 0022 | 41/51   | 2.91 | 3.07   | 3.32 | 6.12 | 8.42  | ESTIMATED       |
| 0063 | 9/10    | 0.57 | 0.38   | 0.78 | 1.41 | 1.53  | ESTIMATED       |
| 0067 | 7/7     | 0.21 | 0.21   | 0.25 | 0.39 | 0.39  | ESTIMATED       |

Metres. Level needs at least 20 points, 90 % matched and P95 within 5 m for HIGH CONFIDENCE. The other 52 of 70 roads are UNKNOWN.

**What this shows:** two makers agree on where the roads run. **What it cannot show:** which line is right, or that either is within 1 m of the real road.

**Points for the reviewer to challenge:**

- The 5 m limit was fixed after a first look at the offsets. Its reason is two errors of 3.4 m combined (4.8 m), but it was not set blind. 0006 misses it by 0.01 m and was left ESTIMATED.
- Neighbouring points are not independent, so 1,396 is not a sample of 1,396 separate checks.
- The largest gaps are at forks and joints, where a wide road leaves room for two centre lines.
- The layer describes December 2022. The game world shows 2026.

### South edge (calculated)

- The edge lies **103 to 132 m** south of four published ramp ends at street level on Phetchaburi Road. This fits the approved "about 100 m".
- At the edge the two sources differ by 6.86 m on 0001 and 0.43 m on 0002.
- **The corners were not verified.** They are chosen points with nothing on the ground to compare. The shape was not moved, and it stays approximate.

## 3. Lane counts

Record: `references/verification/BKK-DDM-LANE-OBSERVATIONS.json`, 49 observations. They come from still moments in public videos, read once, with no second reader. No frame is stored: the videos are all rights reserved.

| Road | Stretch                                        | Main lanes | Extra lanes                                | Level           | Evidence                                                                                                                                                                                                                                                                   |
| ---- | ---------------------------------------------- | ---------- | ------------------------------------------ | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0001 | Din Daeng toll plaza to the ramp mouth of 0011 | UNKNOWN    | -                                          | UNKNOWN         | [0031 21:04](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1264s), [0031 21:09](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1269s)                                                                                                                                       |
| 0001 | Ramp 0011 to ramp 0013                         | 3          | 1: exit lane for 0013, at the end          | HIGH CONFIDENCE | [0031 21:17](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1277s), [0031 21:25](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1285s), [0031 21:33](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1293s), [0031 21:41](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1301s) |
| 0001 | Ramp 0013 to where 0019 joins                  | 3          | -                                          | HIGH CONFIDENCE | [0031 21:49](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1309s), [0031 21:59](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1319s), [0031 22:19](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1339s), [0031 22:43](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1363s) |
| 0001 | First stretch after 0019 joins                 | UNKNOWN    | lanes of 0019 joining                      | UNKNOWN         | [0031 22:51](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1371s), [0032 17:43](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1063s)                                                                                                                                       |
| 0001 | After that, to the south boundary              | 4          | -                                          | HIGH CONFIDENCE | [0031 24:31](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1471s), [0031 24:46](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1486s), [0031 25:21](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1521s)                                                                    |
| 0002 | South boundary to the fork for 0021            | 3          | 1: exit lane for 0021, at the end          | HIGH CONFIDENCE | [0013 26:16](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1576s), [0013 26:26](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1586s), [0013 26:38](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1598s), [0013 26:46](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1606s) |
| 0002 | At the fork for 0021                           | 3          | 2: lanes of 0021 leaving                   | HIGH CONFIDENCE | [0008 14:47](https://www.youtube.com/watch?v=2S9P7JxN4As&t=887s), [0013 26:53](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1613s)                                                                                                                                        |
| 0002 | From that fork to where 0018 joins             | 3          | -                                          | HIGH CONFIDENCE | [0013 27:06](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1626s)                                                                                                                                                                                                          |
| 0002 | After 0018 joins                               | 3          | 2: lanes of 0018 joining, two and then one | HIGH CONFIDENCE | [0013 27:18](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1638s), [0013 27:21](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1641s), [0013 27:29](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1649s), [0005 29:03](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1743s) |
| 0002 | To the end at Din Daeng                        | 3          | -                                          | HIGH CONFIDENCE | [0013 27:36](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1656s), [0005 29:13](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1753s), [0013 27:57](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1677s)                                                                    |
| 0018 | Start, just after the split                    | 2          | -                                          | HIGH CONFIDENCE | [0005 27:49](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1669s)                                                                                                                                                                                                          |
| 0018 | First bend                                     | 2          | -                                          | HIGH CONFIDENCE | [0005 27:56](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1676s)                                                                                                                                                                                                          |
| 0018 | Second bend                                    | 2          | -                                          | HIGH CONFIDENCE | [0005 28:41](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1721s)                                                                                                                                                                                                          |
| 0018 | Straight before the joint with 0002            | 2          | -                                          | HIGH CONFIDENCE | [0005 28:48](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1728s)                                                                                                                                                                                                          |
| 0019 | Start, at the split                            | 3          | -                                          | HIGH CONFIDENCE | [0006 10:17](https://www.youtube.com/watch?v=9zjl9yBNx0Q&t=617s), [0032 17:21](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1041s)                                                                                                                                        |
| 0019 | Bend                                           | 3          | -                                          | HIGH CONFIDENCE | [0006 10:22](https://www.youtube.com/watch?v=9zjl9yBNx0Q&t=622s), [0032 17:30](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1050s)                                                                                                                                        |
| 0019 | Just before it joins 0001                      | 3          | -                                          | HIGH CONFIDENCE | [0032 17:35](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1055s)                                                                                                                                                                                                          |
| 0020 | Just before the joint of 0014 and 0022         | 5          | -                                          | HIGH CONFIDENCE | [0005 27:17](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1637s)                                                                                                                                                                                                          |
| 0020 | Middle                                         | 5          | -                                          | HIGH CONFIDENCE | [0006 10:12](https://www.youtube.com/watch?v=9zjl9yBNx0Q&t=612s), [0032 17:08](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1028s)                                                                                                                                        |
| 0020 | Just before the split                          | 5          | -                                          | HIGH CONFIDENCE | [0005 27:41](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1661s)                                                                                                                                                                                                          |
| 0021 | Start                                          | 2          | -                                          | HIGH CONFIDENCE | [0008 14:54](https://www.youtube.com/watch?v=2S9P7JxN4As&t=894s)                                                                                                                                                                                                           |
| 0021 | Middle                                         | 2          | -                                          | HIGH CONFIDENCE | [0008 15:07](https://www.youtube.com/watch?v=2S9P7JxN4As&t=907s), [0008 15:14](https://www.youtube.com/watch?v=2S9P7JxN4As&t=914s)                                                                                                                                         |
| 0021 | End, where 0012 comes alongside                | 2          | -                                          | HIGH CONFIDENCE | [0008 15:25](https://www.youtube.com/watch?v=2S9P7JxN4As&t=925s)                                                                                                                                                                                                           |
| 0014 | Bend                                           | 2          | -                                          | HIGH CONFIDENCE | [0032 16:34](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=994s)                                                                                                                                                                                                           |
| 0014 | End, where 0022 comes alongside                | 2          | -                                          | HIGH CONFIDENCE | [0032 16:49](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1009s)                                                                                                                                                                                                          |
| 0022 | End, before 0014 joins                         | 3          | -                                          | HIGH CONFIDENCE | [0005 27:17](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1637s)                                                                                                                                                                                                          |

**Direction:** 0001 southbound, 0002 northbound, 0018 towards Din Daeng, 0019 towards Phloen Chit, 0020 eastbound to the split, 0021 from Phloen Chit towards Si Rat, 0014 from Phaya Thai, 0022 from Asok.

**Video dates:** 0005 published 2026-06-02, recorded 2026-05-18. 0006 published 2020-05-12, support only. 0008 recorded 2025-12-14. 0013 published 2026-06-19. 0031 published 2026-11-20. 0032 published 2025-12-24.

- **0001 is partial.** Three of five stretches are HIGH CONFIDENCE. The taper after the toll plaza and the first stretch after 0019 joins are UNKNOWN: the number changes and traffic hides the lines. By the weakest-part rule the whole road is UNKNOWN. In the 4-lane stretch, which lanes leave for Sukhumvit is not settled, and the place along the road is approximate.
- **0020 has 5 lanes.** The left 3 become 0019 and the right 2 become 0018. Ramp 0022 has 3 lanes at its end, which explains 3 + 2. Where 0022 widens from the 2 of the map is UNKNOWN.
- **0019 has 3 lanes.** A Package 4 note says 2 at 10:22 of video 0006. The same moment shows 3 cars side by side. The old note was not changed.
- **Shoulders and hatched areas** were never counted as lanes.

## 4. Vertical geometry

**Neither set of heights may be used for building.** The published heights show that the Package 6 estimate is wrong in places. They cannot replace it until their datum is known.

### The two quantities are not the same

|                   | Package 6                                                 | Published layer                                                      |
| ----------------- | --------------------------------------------------------- | -------------------------------------------------------------------- |
| Record            | `references/elevation/BKK-DDM-ESTIMATED-PROFILE.json`     | Z value of each line point, `REF-BKK-DDM-0033`                       |
| Quantity          | Road surface above the nearby street                      | Not stated. **Probably the elevation of the road surface (assumed)** |
| Reference surface | A street assumed flat at 0 m                              | Not stated                                                           |
| Datum             | None                                                      | **UNKNOWN**                                                          |
| Basis             | Assumed clearance of 5.25 m, deck of 2 m, general figures | Not stated                                                           |
| Confidence        | ESTIMATED                                                 | UNKNOWN                                                              |

**Why road surface is likely (observed):** the lines keep different heights where one road passes over another, so they were not draped over a surface model. Street-level points read 0.45 to 1.27 m, median 0.57 m. Slopes are smooth between the ends. None of this names a datum.

**So a direct subtraction is a consistency test, not a measured error.** If 0.57 m is the local street, the published heights can be shifted to "above street". That step is assumed.

### A fault in the published lines, missed in Package 10.2

Many lines are cut where roads cross in plan. At the cut, the lower road takes the height of the upper one. Example: line S246 of Si Rat runs at 9.92 m, then reads 18.37 m at its last point, 2.1 m further on.

- **Observed:** at least 48 such jumps of more than 1 m in the area we extracted, 19 of them on lines used for our roads.
- **Effect:** the largest reported difference (11.73 m, road 0005) is false. Without the jumps the largest is **8.9 m**, on 0014.
- **Hardly affected:** plan distances are unchanged, and the averages move by no more than 0.2 m. Part of that comes from a slightly different choice of points.
- **Also:** these cuts are not junctions. The layer's line ends must never be used to confirm a connection.

The committed records still hold the old values: `heightLead` in the comparison file, gap `EVG-BKK-DDM-032`, and the results report. They were left alone, as this handover may not alter research.

### Comparison by road

Calculated for this handover, in metres. "Cleaned" removes the end jumps. A minus sign means Package 6 is lower. The last column is the cleaned mean after taking 0.57 m off the published heights.

| Road | Package 6, above street | Published, cleaned | P6 minus published, committed mean | Same, cleaned | Cleaned range | Mean if street = 0.57 |
| ---- | ----------------------- | ------------------ | ---------------------------------- | ------------- | ------------- | --------------------- |
| 0001 | 0.0 to 10.3             | 0.5 to 10.5        | -0.9                               | -0.89         | -2.4 to 1.9   | -0.3                  |
| 0002 | 0.0 to 10.4             | 0.5 to 11.0        | -0.83                              | -0.83         | -2.8 to 2.0   | -0.3                  |
| 0005 | 6.5 to 14.8             | 9.1 to 18.4        | -3.27                              | -3.18         | -6.5 to 0.0   | -2.6                  |
| 0006 | 6.6 to 14.7             | 9.2 to 18.4        | -3.2                               | -3.14         | -6.6 to 0.1   | -2.6                  |
| 0008 | 7.3 to 7.6              | 11.3 to 14.5       | -5.49                              | -5.56         | -7.1 to -4.0  | -5.0                  |
| 0011 | 0.0 to 7.3              | 0.5 to 11.6        | -2.68                              | -2.68         | -4.3 to -0.5  | -2.1                  |
| 0012 | 7.1 to 7.3              | 9.1 to 14.7        | -3.48                              | -3.48         | -7.5 to -1.8  | -2.9                  |
| 0014 | 7.7 to 14.7             | 11.4 to 20.5       | -6.15                              | -6.15         | -8.9 to -3.7  | -5.6                  |
| 0015 | 7.3 to 9.7              | 14.7 to 15.5       | -6.97                              | -6.97         | -8.2 to -5.8  | -6.4                  |
| 0016 | 7.2 to 14.1             | 9.4 to 18.8        | -4.01                              | -3.90         | -8.3 to 0.1   | -3.3                  |
| 0017 | 7.3 to 9.0              | 11.9 to 16.0       | -5.87                              | -5.87         | -8.3 to -4.0  | -5.3                  |
| 0018 | 6.7 to 15.9             | 8.2 to 17.6        | -3.41                              | -3.21         | -6.0 to -1.0  | -2.6                  |
| 0019 | 7.3 to 10.4             | 9.0 to 12.1        | -1.37                              | -1.36         | -4.8 to -0.3  | -0.8                  |
| 0020 | 7.3 to 10.8             | 12.2 to 16.1       | -5.28                              | -5.28         | -7.3 to -4.5  | -4.7                  |
| 0021 | 8.3 to 14.4             | 8.3 to 19.2        | -3.74                              | -3.63         | -8.2 to 2.1   | -3.1                  |
| 0022 | 8.3 to 10.3             | 10.0 to 16.6       | -4.56                              | -4.41         | -8.3 to 0.2   | -3.8                  |
| 0063 | 0.0 to 2.0              | 0.7 to 2.9         | -1.38                              | -1.31         | -2.0 to -0.7  | -0.7                  |
| 0067 | 7.3 to 7.3              | 1.0 to 2.9         | 5.45                               | 5.45          | 4.4 to 6.3    | 6.0                   |

**For every row:** Package 6 is ESTIMATED, the published value is UNKNOWN in datum and meaning, and the comparison is valid only as a consistency test. Each needs the same evidence: a named datum, a stated quantity, and one independent height.

Outside the main roads the gap is far larger than a datum shift near street level could explain. On 0014, 0015, 0017 and 0020 no point falls inside the Package 6 range. 0067 differs the other way: Package 6 puts it at a flat 7.3 m, the layer at street level.

### Makkasan stack (calculated, cleaned)

Both levels can be read at 16 mapped crossings between expressway roads (`references/elevation/BKK-DDM-VERTICAL.json`). **The order agrees at all 16.** This supports the stacking order, which so far rested on map tags.

| Crossing       | Published, upper / lower | Surface to surface | Package 6 |
| -------------- | ------------------------ | ------------------ | --------- |
| 0005 over 0001 | 18.2 / 8.7               | 9.5                | 7.3       |
| 0006 over 0002 | 18.3 / 8.5               | 9.8                | 7.5       |
| 0018 over 0001 | 17.4 / 8.2               | 9.2                | 7.6       |
| 0021 over 0002 | 16.4 / 8.3               | 8.1                | 7.3       |
| 0021 over 0018 | 18.2 / 11.2              | 7.0                | 7.5       |
| 0014 over 0005 | 19.6 / 10.2              | 9.4                | 7.2       |
| 0014 over 0016 | 20.5 / 11.0              | 9.5                | 7.4       |
| 0016 over 0006 | 18.6 / 10.0              | 8.6                | 7.0       |

All 16 lie between 7.0 and 9.8 m. A constant datum error cancels here, so these are the most useful figures in the layer. Package 6 used the smallest gap its rules allow, which explains part of its low heights.

### Chaturathit Road viaduct

- **The published layer has no line for it.** Its height stays UNKNOWN.
- Package 6 assumes 4 m, range 0 to 7.25 m, and gives about 3 m under the main roads.
- **Here the conflict reverses.** The lowest decks above it (0001, 0002 and 0021) read 8.3 to 8.4 m published, but 10.0 to 10.4 m in Package 6.
- **Conditional calculation:** 8.4 − 0.57 (street) − 2 (deck, assumed) − 5.25 (clearance, assumed) leaves about 0.6 m for that road. So either it runs near street level there, or the clearance or the deck is smaller than assumed. This does not decide which.

Package 6 raised part of the stack to pass over this viaduct. That reasoning must be checked again.

### Railways and clearances

- **Airport Rail Link** crosses above 0001 and 0002 (map layer 4; seen in video). Its height is UNKNOWN. The layer gives road heights only.
- **Eastern Line and Mae Nam Line** run below 0001 and 0002. Rail level and electrification clearance are UNKNOWN. Package 6 ignores all railways.
- **Orange Line** is mapped underground. No depth is recorded.
- **Vertical clearance is UNKNOWN everywhere.** It needs the underside of the upper deck. The gaps above are surface to surface and still contain the deck. The only clearance figures are two picture estimates: a footbridge of 4.6 m (4.0 to 5.4) and a toll canopy of 5.9 m (5 to 7). Both are ESTIMATED.

## 5. Effects on other packages

| Package           | Effect                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| 2 Boundary        | Decision supported by the 103 to 132 m check. Corners still approximate                                          |
| 3 Connections     | No status changed: 25 confirmed, 37 unconfirmed                                                                  |
| 4 Videos          | One note contradicted (0019). Six videos gained lane times                                                       |
| 6 Heights         | **Estimate contradicted.** Stacking order supported at 16 crossings                                              |
| 7 Visual coverage | None                                                                                                             |
| 8 Buildings       | Outlines not tested. Building heights are separate, but views and spacing beside decks depend on deck height     |
| 9 Thai standards  | None. Lane widths were not measured. The 5.25 m clearance remains a design value, not a fact about these bridges |
| 10 Readiness      | Outcome 3 kept; reasons changed. Gates A, B and E still fail                                                     |

### Unresolved contradictions

Record: `references/audit/BKK-DDM-CROSS-PACKAGE-ISSUES.json` (prefix `XPI-BKK-DDM-`).

1. Published against estimated heights (`-024`), including the reversal at Chaturathit Road.
2. The largest height difference in the committed records is false (this report; no issue number yet).
3. Map line against published line: over 1 m apart, and neither has a known accuracy (`EVG-BKK-DDM-002`).
4. Northbound tollway 0004: estimated at street level at the north edge, tagged as a high viaduct (`-003`).
5. Package 6 depends on unconfirmed connections (`-004`) and uses general figures that their own file bars from geometry (`-005`).
6. Railways missing from the heights (`-006`).
7. Start of ramp 0022 differs between the sources (`-027`).
8. Package 5 is closed without data, yet public EXAT data exists (`-028`).
9. `commercialUse: true` in `REF-BKK-DDM-0033` against an unconfirmed licence (`EVG-BKK-DDM-033`).
10. The name "Din Daeng 1" toll plaza belongs to two places (`-007`).
11. Highway-department rules used on roads owned by others (`-020`).
12. Older conflicts of record: chainages near Phetchaburi (`-023`), the first movement report (`-008`), shared photo positions (`-014`), shophouses (`-018`), building outlines on carriageways (`-017`), missing source origins (`-012`) and two spellings of confidence (`-013`).

## 6. Readiness

**Outcome 3: research required before reconstruction.** Record: `references/audit/BKK-DDM-READINESS.json`.

| Road                                                       | Position                    | Lanes               | Movement            | Height                  | Clearance | Drivable now?                      |
| ---------------------------------------------------------- | --------------------------- | ------------------- | ------------------- | ----------------------- | --------- | ---------------------------------- |
| 0001                                                       | ESTIMATED                   | UNKNOWN             | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0002                                                       | HIGH CONFIDENCE             | HIGH CONFIDENCE     | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0005                                                       | ESTIMATED                   | ESTIMATED (map tag) | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0006                                                       | ESTIMATED                   | ESTIMATED (map tag) | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0014                                                       | HIGH CONFIDENCE             | HIGH CONFIDENCE     | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0015                                                       | HIGH CONFIDENCE             | ESTIMATED (map tag) | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0017                                                       | ESTIMATED                   | ESTIMATED (map tag) | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0018                                                       | HIGH CONFIDENCE             | HIGH CONFIDENCE     | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0019                                                       | HIGH CONFIDENCE             | HIGH CONFIDENCE     | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0020                                                       | HIGH CONFIDENCE             | HIGH CONFIDENCE     | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0021                                                       | HIGH CONFIDENCE             | HIGH CONFIDENCE     | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0022                                                       | ESTIMATED                   | UNKNOWN             | HIGH CONFIDENCE     | ESTIMATED, contradicted | UNKNOWN   | No. Planned, after the open checks |
| 0008, 0011                                                 | ESTIMATED                   | UNKNOWN             | UNCONFIRMED         | ESTIMATED, contradicted | UNKNOWN   | No, closed                         |
| 0012, 0016                                                 | HIGH CONFIDENCE             | ESTIMATED (map tag) | UNCONFIRMED         | ESTIMATED, contradicted | UNKNOWN   | No, closed                         |
| 0063, 0067                                                 | ESTIMATED (under 20 points) | UNKNOWN or map tag  | UNCONFIRMED         | ESTIMATED, contradicted | UNKNOWN   | No, closed                         |
| 0003, 0004, 0007, 0009, 0010, 0013, 0064, 0065, 0066, 0068 | UNKNOWN                     | UNKNOWN or map tag  | UNCONFIRMED         | ESTIMATED or UNKNOWN    | UNKNOWN   | No, closed                         |
| 42 ordinary streets                                        | UNKNOWN                     | UNKNOWN or map tag  | No junction records | ESTIMATED or UNKNOWN    | UNKNOWN   | No, scenery only                   |

- **"HIGH CONFIDENCE" movement** covers the straight run and at least one way in and out. Some exits of 0001, 0002, 0005 and 0006 are still unconfirmed and stay closed.
- **The seven roads with a good position are not a drivable set.** Their neighbours fail, and every height is in doubt.
- **No road has a known clearance.**

## 7. Validation

Run on 2026-12-29 with this file in place.

| Command                         | Result                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                 | Exit 0: 145 tests in 17 files, 0 failed, 0 skipped, no lint or format warnings; build, world and traffic data valid |
| `npm run verification:report`   | Exit 0, 6 files written, no change to committed files                                                               |
| `npm run verification:validate` | Exit 0: 10 sources, 18 roads compared (0 verified, 9 high, 9 estimated, 52 unknown), 49 lane observations           |
| `npm run audit:report`          | Exit 0, 8 files written, no change to committed files                                                               |
| `npm run audit:validate`        | Exit 0: 4,580 ids, 25 of 62 turns and 9 of 26 movements confirmed, 33 gaps, 28 issues, outcome 3                    |

- **Not run:** `npm run test:e2e` (browser tests). No app code changed.
- **Not covered:** the validators did not catch the height jumps of section 4. They check rules and links, not whether a source's heights make sense.
- **Not repeatable from Git alone:** the comparison needs `exat-clip.json`, which is outside Git (sha256 `b72a4074…`, full value in `references/ref/REF-BKK-DDM-0033.json`). The section 4 "cleaned" figures come from a one-off calculation that is not in the repository. The rule: at the last three points of each line end, a step over 1 m and steeper than 12 % takes the height of the inner point.

## 8. Owner decisions

All four are unchanged. `scripts/verification.ts` compares them with fingerprints and fails if one changes. Record: `references/audit/BKK-DDM-DECISIONS.json`. All are by Rann Teva, 29 December 2026.

| Decision                                                            | State                                           |
| ------------------------------------------------------------------- | ----------------------------------------------- |
| South edge about 100 m past Phetchaburi Road                        | Unchanged; coordinates approximate              |
| Movement list approved as documented, not physically verified       | Unchanged; 25 confirmed, 37 unconfirmed         |
| World date 2026; Orange Line works only with evidence for the place | Unchanged; one stretch beside 0062 is supported |
| All 42 ordinary streets are scenery                                 | Unchanged                                       |

**Open owner question:** may the public EXAT layer become a project source? Until then it serves for comparison only.

## 9. Recommended next package: 10.3, vertical datum and height reconciliation

All of this can be done remotely. Nothing here allows reconstruction to start.

| #   | Task                                | Missing evidence                                     | Why it matters                           | How, remotely                                                                                                                                               | Accepted when                                                                      | Blocked until then                    |
| --- | ----------------------------------- | ---------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------- |
| 1   | Correct the height lead             | A record without the end jumps                       | Later work would inherit a false maximum | Add the cleaning rule to `compare-position.ts`, keep the raw values, add a check for jumps                                                                  | Raw and cleaned values both recorded; a test catches a planted jump                | Any use of `heightLead`               |
| 2   | Name the datum and the quantity     | Datum, reference surface, what Z means               | Without it no height can be used         | Read the catalogue's metadata and EXAT publications; compare published points elsewhere with highway-department benchmarks (public dataset, not yet opened) | A document names both, or several benchmarks agree within a stated error           | Replacing any Package 6 height        |
| 3   | Settle the licence                  | Terms and version of "Open Data Common"              | Geometry may not ship without it         | Read the catalogue's terms; ask the publisher only if the owner agrees                                                                                      | Written terms allow commercial use and changes                                     | Putting any EXAT geometry in the game |
| 4   | Test a few heights independently    | One height not from this layer                       | Agreement with itself proves nothing     | Scale video or licensed pictures at places with a known vehicle; use shadows only with exact time                                                           | At least three places agree within their stated error                              | HIGH CONFIDENCE for any height        |
| 5   | Resolve Chaturathit Road            | Its level under 0001, 0002 and 0021                  | Package 6 lifted ramps to clear it       | Street video of the viaduct ends and of the underside                                                                                                       | Its level is known to about 1 m, or shown to be near the street                    | Ramps that cross it                   |
| 6   | Add the railways                    | Rail Link soffit, ground rail level, clearance rules | They fix how high 0001 and 0002 can be   | State Railway standards; pictures of the crossings                                                                                                          | Each crossing has a range and a source                                             | 0001 and 0002 at the crossings        |
| 7   | Rebuild the height profile          | A profile based on evidence                          | The present one is contradicted          | Use surface gaps at crossings first, then datum heights; mark every value                                                                                   | Every included road has a height, a range and a method, with no contradiction left | All first-version roads               |
| 8   | Choose the centre line, finish 0001 | A better line; two lane counts                       | Lines differ by more than 1 m            | Compare both lines with road edges in a source of stated accuracy; find a bright, quiet video                                                               | One line chosen with its uncertainty; 0001 counted throughout                      | Laying any road                       |

**Order:** 1 to 3 first. If task 2 finds no datum, surface gaps at crossings can still correct the stack, but all heights stay ESTIMATED. Clearances to within 0.3 m would need official drawings or a hired survey.
