# Bangkok Prototype 01: master handover of package 10.3

> **EXCLUDED FROM PROJECT USE where it rests on the EXAT expressway layer.** The owner excluded that layer on 2026-12-29 (`DEC-BKK-DDM-005`). This handover is kept unchanged below as history. Its position levels, published heights and gate results may not be used, and its request to write to the publisher is withdrawn. See the [package 10.4 handover](BANGKOK_PROTOTYPE_01_PACKAGE_10_4_MASTER_HANDOVER.md).

Vertical, position and lane reconciliation, 2026-12-29. Four digits are a road: 0014 is `LOC-BKK-DDM-0014`.

**Outcome 3: research required before reconstruction.** None of the 12 roads passes. The connections, the stacking order and nearly all lanes are now known. Three things stop every road: nobody states what the published heights are measured from, no clearance is known, and the right to use the published expressway layer is unconfirmed.

**The owner has one decision to make:** may the project write to the Ministry of Transport and EXAT to ask for the licence and the meaning of the heights, and may the layer become a project source if the answer allows it?

## A. Git status

|                 |                                                                  |
| --------------- | ---------------------------------------------------------------- |
| Base branch     | `research/bangkok-prototype-01-position-lanes`                   |
| Starting commit | `001d37c8fde19ad9fd2d7e524119a405ddf5947a`                       |
| New branch      | `research/bangkok-prototype-01-vertical-position-reconciliation` |
| Research commit | `ea1587d0dcd6a384e3245418bb3edf1c02e3112f`                       |
| Final commit    | The one that adds this report; a file cannot name its own commit |
| `main`          | `45e7015cb54c733c9228c61c424eb042a874e4d5`, untouched            |
| Merges          | None                                                             |
| `src/`          | No file changed                                                  |

38 files were added and 24 modified in the research commit, besides this report.

**Added**

- `docs/BANGKOK_PROTOTYPE_01_CLEARANCE_ASSESSMENT.md`
- `docs/BANGKOK_PROTOTYPE_01_GEOMETRY_SOURCE_ASSESSMENT.md`
- `docs/BANGKOK_PROTOTYPE_01_INTEGRATED_ROADS.md`
- `docs/BANGKOK_PROTOTYPE_01_LANE_COMPLETION.md`
- `docs/BANGKOK_PROTOTYPE_01_POSITION_RECONCILIATION.md`
- `docs/BANGKOK_PROTOTYPE_01_RAILWAY_CROSSINGS.md`
- `docs/BANGKOK_PROTOTYPE_01_VERTICAL_DATUM.md`
- `docs/BANGKOK_PROTOTYPE_01_VERTICAL_RECONCILIATION.md`
- `docs/maps/bangkok-prototype-01-geometry-decisions.svg`
- `docs/maps/bangkok-prototype-01-lane-segments.svg`
- `docs/maps/bangkok-prototype-01-makkasan-stack.svg`
- `references/audit/BKK-DDM-INTEGRATED-ROADS.json`
- `references/elevation/BKK-DDM-CLEARANCES.json`
- `references/elevation/BKK-DDM-PUBLISHED-Z.json`
- `references/elevation/BKK-DDM-RAIL-CROSSINGS.json`
- `references/elevation/BKK-DDM-RECONCILED-PROFILES.json`
- `references/elevation/BKK-DDM-VERTICAL-DATUM.json`
- `references/elevation/BKK-DDM-VERTICAL-RECONCILIATION.json`
- `references/elevation/BKK-DDM-Z-DISCONTINUITIES.json`
- `references/ref/REF-BKK-DDM-0035.json`
- `references/ref/REF-BKK-DDM-0036.json`
- `references/ref/REF-BKK-DDM-0037.json`
- `references/ref/REF-BKK-DDM-0038.json`
- `references/ref/REF-BKK-DDM-0039.json`
- `references/verification/BKK-DDM-GEOMETRY-SOURCE-DECISIONS.json`
- `references/verification/BKK-DDM-GEOMETRY-UNCERTAINTY.json`
- `references/verification/BKK-DDM-LANE-SEGMENTS.json`
- `references/verification/BKK-DDM-POSITION-RECONCILIATION.json`
- `scripts/build-reconciliation.ts`
- `scripts/extract-published-heights.ts`
- `scripts/position-sensitivity.ts`
- `scripts/position.ts`
- `scripts/reconciliation-map.ts`
- `scripts/reconciliation-report.ts`
- `scripts/reconciliation.ts`
- `scripts/validate-reconciliation.ts`
- `scripts/vertical.ts`
- `tests/unit/reconciliation.test.ts`

**Modified**

- `.prettierignore`
- `README.md`
- `docs/BANGKOK_PROTOTYPE_01_CROSS_PACKAGE_AUDIT.md`
- `docs/BANGKOK_PROTOTYPE_01_EVIDENCE_GAP_REGISTER.md`
- `docs/BANGKOK_PROTOTYPE_01_FINAL_RESEARCH_AUDIT.md`
- `docs/BANGKOK_PROTOTYPE_01_LANE_COUNT_VERIFICATION.md`
- `docs/BANGKOK_PROTOTYPE_01_NEXT_PHASE_PLAN.md`
- `docs/BANGKOK_PROTOTYPE_01_PACKAGE_10_2_RESULTS.md`
- `docs/BANGKOK_PROTOTYPE_01_POSITION_ACCURACY_REPORT.md`
- `docs/BANGKOK_PROTOTYPE_01_RECONSTRUCTION_READINESS.md`
- `docs/BANGKOK_PROTOTYPE_01_RECONSTRUCTION_ZONES.md`
- `docs/BANGKOK_REFERENCE_PIPELINE.md`
- `docs/ROADMAP.md`
- `docs/maps/bangkok-prototype-01-readiness.svg`
- `package.json`
- `references/audit/BKK-DDM-CROSS-PACKAGE-ISSUES.json`
- `references/audit/BKK-DDM-EVIDENCE-GAPS.json`
- `references/audit/BKK-DDM-READINESS.json`
- `references/ref/REF-BKK-DDM-0033.json`
- `references/ref/REF-BKK-DDM-0034.json`
- `scripts/audit-report.ts`
- `scripts/audit.ts`
- `scripts/compare-position.ts`
- `scripts/verification-report.ts`

## B. Validation

All commands were run on 2026-12-29 and ended with exit code 0.

| Command                                                | Result                                                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `npm run check`                                        | Passed: format, lint, types, tests, build and five data validators                       |
| Unit tests                                             | 163 passed, 0 failed, 0 skipped, in 18 files. 18 of them are new                         |
| `npm run build`                                        | Passed, 41 modules                                                                       |
| `npm run reconciliation:build`, `:report`, `:validate` | Passed. 50 steps, 16 crossings, 12 rail crossings, 32 lane stretches, 12 roads not ready |
| `npm run verification:report`, `:validate`             | Passed. 0 roads verified, 9 high, 9 estimated, 52 unknown                                |
| `npm run audit:report`, `:validate`                    | Passed. 25 of 62 turns confirmed, 33 gaps, 33 issues, Outcome 3                          |
| `npm run position:compare`                             | Repeated from the raw file; the committed result did not change                          |
| `npm run heights:extract`, `position:sensitivity`      | Repeated from the raw files; same checksums                                              |

**Not run:** `npm run test:e2e` (browser tests). No application file changed, and these tests were not run in earlier packages either.

**Needs a file outside Git:** the last two rows. Everything after the extract runs from committed files alone.

## C. Vertical findings

### What the published heights are

- **Meaning:** `Z_SEMANTICS_UNKNOWN`. No field, text or catalogue entry explains Z. It behaves like the level of the road surface; that is an interpretation.
- **Datum:** `VERTICAL_DATUM_UNKNOWN`. The layer names EPSG:4326 only, which has no heights. Accuracy and method are not published.
- **Confidence:** high that nothing is published where we looked; low in any reading of the values.
- **Test on two river bridges: not passed.** Published Z lies 10.4 m above the 41 m given for the Rama IX Bridge, and 4.9 m above the 52.2 m given for the Kanchanaphisek Bridge. One zero level does not explain both. The bridge figures are secondary.

### Steps in the lines

- **50 steps** in the extract of 103 lines and 4,240 heights. 19 lie on lines matched to our roads, 12 on the 12 target roads.
- **44 are data errors.** The network was cut where roads cross in plan, and the shared point has the height of the upper road. A step counts as this error only if another road passes smoothly through the point at that height.
- **6 have no known cause** and stay in both profiles. None looks like a real change of grade.
- **Correction:** the largest difference of package 10.2, 11.73 m on 0005, was such an error. The largest sound one is 8.88 m, on 0014.

### Profiles

Metres above an unnamed zero. "Estimate" is Package 6 minus published, adjusted. Absolute error: unknown for every road.

| Road | Raw            | Adjusted       | Steepest raw | Steepest adjusted | Estimate, mean | No height        |
| ---- | -------------- | -------------- | ------------ | ----------------- | -------------- | ---------------- |
| 0001 | 0.45 to 10.52  | 0.45 to 10.52  | 5.5 %        | 5.5 %             | -0.9 m         | 5 to 405 m       |
| 0002 | 0.5 to 10.96   | 0.5 to 10.96   | 5.5 %        | 5.5 %             | -0.83 m        | 2935 to 2995 m   |
| 0005 | 9.15 to 18.72  | 9.15 to 18.41  | 86.5 %       | 4.2 %             | -3.18 m        | -                |
| 0006 | 9.16 to 18.41  | 9.16 to 18.41  | 75.3 %       | 3.4 %             | -3.13 m        | -                |
| 0014 | 11.42 to 20.48 | 11.42 to 20.48 | 6.2 %        | 6.2 %             | -6.15 m        | -                |
| 0015 | 14.71 to 15.5  | 14.71 to 15.5  | 1.1 %        | 1.1 %             | -6.97 m        | -                |
| 0017 | 11.88 to 15.99 | 11.88 to 15.99 | 5.7 %        | 5.7 %             | -5.87 m        | -                |
| 0018 | 8.16 to 17.58  | 8.16 to 17.58  | 54.1 %       | 5.6 %             | -3.28 m        | 675 to 715 m     |
| 0019 | 9 to 12.09     | 9 to 12.09     | 3.8 %        | 3.8 %             | -1.37 m        | 275 m            |
| 0020 | 12.19 to 16.11 | 12.19 to 16.11 | 3.1 %        | 3.1 %             | -5.28 m        | -                |
| 0021 | 8.27 to 19.2   | 8.27 to 19.2   | 5.6 %        | 5.6 %             | -3.75 m        | 5 to 15 m        |
| 0022 | 10.02 to 16.61 | 10.02 to 16.61 | 5.7 %        | 5.7 %             | -4.56 m        | 5 to 85 m, 505 m |

The Package 6 estimate stays contradicted. On 0014, 0015, 0017 and 0020 no point falls inside its range.

### Makkasan crossings

The order agrees with the map at all 16. **The distances are between road surfaces, not clearances.** Deck thickness and clearance are UNKNOWN at every one.

| Upper | Lower | Upper surface | Lower surface    | Between |
| ----- | ----- | ------------- | ---------------- | ------- |
| 0005  | 0001  | 18.15 m       | 8.65 m           | 9.5 m   |
| 0006  | 0001  | 18.16 m       | 8.56 m           | 9.6 m   |
| 0021  | 0001  | 16.11 m       | 8.29 m           | 7.82 m  |
| 0018  | 0001  | 17.39 m       | 8.18 m           | 9.21 m  |
| 0018  | 0002  | 17.58 m       | 8.17 m           | 9.41 m  |
| 0021  | 0002  | 16.43 m       | 8.29 m           | 8.14 m  |
| 0005  | 0002  | 18.29 m       | 8.63 m           | 9.66 m  |
| 0006  | 0002  | 18.29 m       | 8.54 m           | 9.75 m  |
| 0005  | 0012  | 18.09 m       | 9.28 m (joined)  | 8.81 m  |
| 0016  | 0005  | 18.37 m       | 9.9 m (joined)   | 8.47 m  |
| 0014  | 0005  | 19.6 m        | 10.16 m (joined) | 9.44 m  |
| 0014  | 0006  | 18.93 m       | 10.13 m (joined) | 8.8 m   |
| 0016  | 0006  | 18.56 m       | 10.02 m (joined) | 8.54 m  |
| 0006  | 0012  | 18.1 m        | 9.35 m           | 8.75 m  |
| 0014  | 0016  | 20.48 m       | 11.03 m          | 9.45 m  |
| 0021  | 0018  | 18.19 m       | 10.97 m (joined) | 7.22 m  |

### Chaturathit Road

- **Elevated, not at street level:** high confidence. A press release of 2005 and the map agree.
- **It passes** over the Makkasan pond and under 13 expressway roads and ramps. 0037 and 0038 are mapped as its ramps; no junction was checked.
- **Height: UNKNOWN.** The published decks above it start at 8.27 m. The estimate has this road at about 3 m and those decks at about 10 m, so the two sets do not fit.
- **Missing:** its deck level at one place, the depth of the deck above, or a dated picture with an object of known size.

### Railways

- **Airport Rail Link: above** 0001 and 0002, high confidence. Video of 2025 and 2026 passes under it.
- **Eastern Line and Mae Nam Line: beneath** both, estimated from the map and the list of level crossings.
- **Orange Line:** mapped as a tunnel beneath both; nothing seen.
- **Every rail level, deck level, underside and clear height is UNKNOWN.** No electrical distance was assessed.
- **Rule found, not a measurement:** a standard of 2025 asks for 6.00 m above the rails, or 7.25 m with overhead wires.

### Clearances

None is known at any crossing of the 12 roads. On file are two rough picture estimates elsewhere and four design rules.

## D. Geometry findings

### Sources and rights

| Source                                                            | Rights                                                                                          | Decision                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------- |
| OpenStreetMap                                                     | ODbL 1.0: commercial use allowed with credit; a road database made from it must be shared alike | Working line                              |
| EXAT layer of the Ministry of Transport, data as of December 2022 | **UNCONFIRMED** for commercial use, derivatives and passing on                                  | Best candidate. Needs terms and the owner |
| Department of Highways layer                                      | UNCONFIRMED                                                                                     | Rejected: one line for both directions    |
| EXAT catalogue entry                                              | Not specified                                                                                   | Rejected: no geometry                     |
| Aerial and satellite pictures                                     | Non-commercial or unclear                                                                       | Rejected: high decks lean 5 to 10 m       |
| Google Maps, Earth, Street View                                   | Not allowed                                                                                     | Excluded, not opened                      |

- The catalogue writes "Open Data Common". That matches none of the licences in its own list and links to no text.
- **Correction:** two of our records said that commercial use and derivatives were allowed. Nothing supports that. Both now say UNCONFIRMED.
- **In this public repository:** the Z values of the layer, distances along its lines, and offsets from our map. No coordinate of it.
- Package 5 stays closed. This layer does not fulfil it.

### Comparison

A point every 10 m on the map line, measured to hand-matched published lines within 25 m and 20 degrees. 1,396 of 1,555 points match: mean 2.00 m, median 1.65 m, RMSE 2.60 m, 95 % within 5.42 m, largest 12.78 m. Eight other sets of rules move the median by at most 0.04 m. No outlier was removed. **This shows agreement, not accuracy.**

| Road | Level           | Median | 95 %   | Uncertainty | Mean shift | Decision                                             |
| ---- | --------------- | ------ | ------ | ----------- | ---------- | ---------------------------------------------------- |
| 0001 | Estimated       | 1.42 m | 3.55 m | about 4.9 m | 0.76 m     | Unresolved: 5 to 365 m, 375 to 405 m, 2865 to 2945 m |
| 0002 | High confidence | 1.14 m | 2.85 m | about 4.4 m | 0.28 m     | Keep the map line                                    |
| 0005 | Estimated       | 3.13 m | 7.87 m | about 8.6 m | 3.29 m     | Unresolved: 635 to 785 m, 1425 to 1715 m             |
| 0006 | Estimated       | 1.16 m | 5.01 m | about 6.1 m | 0.31 m     | Unresolved: 1635 to 1715 m                           |
| 0014 | High confidence | 1.37 m | 4.12 m | about 5.3 m | 0.94 m     | Keep the map line                                    |
| 0015 | High confidence | 1.53 m | 2.79 m | about 4.4 m | 1.37 m     | Keep the map line                                    |
| 0017 | Estimated       | 1.84 m | 5.49 m | about 6.5 m | 1.3 m      | Unresolved: 235 to 255 m                             |
| 0018 | High confidence | 1.99 m | 3.21 m | about 4.7 m | 1.08 m     | Keep the map line                                    |
| 0019 | High confidence | 1.64 m | 4.24 m | about 5.4 m | 1.51 m     | Keep the map line                                    |
| 0020 | High confidence | 1.47 m | 1.93 m | about 3.9 m | 1.33 m     | Keep the map line                                    |
| 0021 | High confidence | 1.39 m | 2.65 m | about 4.3 m | 0.38 m     | Keep the map line                                    |
| 0022 | Estimated       | 3.07 m | 6.12 m | about 7 m   | 2.91 m     | Unresolved: 5 to 45 m, 55 to 85 m, 95 to 115 m       |

"Uncertainty" assumes that the published lines are as good as their 1:4,000 scale suggests. It covers the compared part only.

### Conflicts and decisions

| Topic                                     | Decision                                                                                                                                                                                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OSM and EXAT lines                        | Not resolved. Neither has a known accuracy. The map stays as the working line and the stretches are named                                                                                                                                                 |
| Height estimate and published heights     | Not resolved. Both are kept. The estimate must not be built from                                                                                                                                                                                          |
| Largest height difference of package 10.2 | Corrected here. The old value stays in the old file, marked as false in the reports                                                                                                                                                                       |
| Lanes of 0006 between its fork and joint  | Use 3. The tag was probably left from the stretch before the fork. The map record is not changed                                                                                                                                                          |
| Lanes of 0022                             | Both are right on their own stretch. The third lane starts between about 300 and 440 m                                                                                                                                                                    |
| Start of ramp 0022                        | Not resolved. The point where a road splits is a drawing choice in both sources                                                                                                                                                                           |
| Chaturathit Road under the expressway     | Not resolved. Taken together they leave about 5.4 m between the two road surfaces, before the deck is taken off. That is under any clear height for trucks once a deck is counted, so one of the two is wrong. The height of the road below stays UNKNOWN |
| Turns and drawn ends                      | The turns stay confirmed. Only the drawn place of the joint is uncertain                                                                                                                                                                                  |
| Licence of the published layer            | Corrected to UNCONFIRMED for commercial use, derivatives and redistribution                                                                                                                                                                               |

## E. Lane findings

28 of 32 stretches are high confidence, 3 estimated, 1 unknown. 43 new observations, 49 kept from package 10.2. All were read once by Claude, with no second reader. Exit and joining lanes are counted apart.

| Road | Stretch        | Lanes   | Extra                                                     | Level           | Seen at                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---- | -------------- | ------- | --------------------------------------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0001 | 0 to 430 m     | 4       | -                                                         | High confidence | [0031 at 20:34](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1234s), [0031 at 20:41](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1241s)                                                                                                                                                                                                                                                                                                                                                           |
| 0001 | 430 to 597 m   | UNKNOWN | lanes to the toll booths                                  | Unknown         | [0031 at 20:46](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1246s), [0031 at 20:51](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1251s)                                                                                                                                                                                                                                                                                                                                                           |
| 0001 | 597 to 700 m   | 3       | 3 lanes that end, and the exit to 0011                    | Estimated       | [0031 at 21:04](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1264s), [0031 at 21:09](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1269s), [0031 at 21:06](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1266s), [0031 at 21:07](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1267s), [0031 at 21:12](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1272s), [0011 at 0:34](https://www.youtube.com/watch?v=bh6Uh5G_pSE&t=34s), [0011 at 0:40](https://www.youtube.com/watch?v=bh6Uh5G_pSE&t=40s)   |
| 0001 | 700 to 1286 m  | 3       | 1 exit lane for 0013, at the end                          | High confidence | [0031 at 21:17](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1277s), [0031 at 21:25](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1285s), [0031 at 21:33](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1293s), [0031 at 21:41](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1301s)                                                                                                                                                                                                               |
| 0001 | 1286 to 2098 m | 3       | -                                                         | High confidence | [0031 at 21:49](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1309s), [0031 at 21:59](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1319s), [0031 at 22:19](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1339s), [0031 at 22:43](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1363s)                                                                                                                                                                                                               |
| 0001 | 2098 to 2230 m | 3       | 3 lanes of 0019, narrowing to one before the rail viaduct | Estimated       | [0031 at 22:51](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1371s), [0032 at 17:43](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1063s), [0031 at 22:49](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1369s), [0031 at 23:09](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1389s), [0031 at 23:30](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1410s), [0011 at 2:02](https://www.youtube.com/watch?v=bh6Uh5G_pSE&t=122s), [0011 at 2:06](https://www.youtube.com/watch?v=bh6Uh5G_pSE&t=126s) |
| 0001 | 2230 to 2945 m | 4       | -                                                         | High confidence | [0031 at 24:31](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1471s), [0031 at 24:46](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1486s), [0031 at 25:21](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1521s), [0032 at 18:00](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1080s), [0031 at 23:50](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1430s)                                                                                                                                         |
| 0002 | 625 to 1480 m  | 3       | 1 exit lane for 0021, at the end                          | High confidence | [0013 at 26:16](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1576s), [0013 at 26:26](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1586s), [0013 at 26:38](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1598s), [0013 at 26:46](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1606s)                                                                                                                                                                                                               |
| 0002 | 1480 to 1539 m | 3       | 2 lanes of 0021 leaving                                   | High confidence | [0008 at 14:47](https://www.youtube.com/watch?v=2S9P7JxN4As&t=887s), [0013 at 26:53](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1613s)                                                                                                                                                                                                                                                                                                                                                            |
| 0002 | 1539 to 2156 m | 3       | -                                                         | High confidence | [0013 at 27:06](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1626s)                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 0002 | 2156 to 2350 m | 3       | 2 lanes of 0018 joining, two and then one                 | High confidence | [0013 at 27:18](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1638s), [0013 at 27:21](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1641s), [0013 at 27:29](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1649s), [0005 at 29:03](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1743s)                                                                                                                                                                                                               |
| 0002 | 2350 to 2995 m | 3       | -                                                         | High confidence | [0013 at 27:36](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1656s), [0005 at 29:13](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1753s), [0013 at 27:57](https://www.youtube.com/watch?v=N8RrgeWK2TI&t=1677s)                                                                                                                                                                                                                                                                                     |
| 0005 | 345 to 650 m   | 4       | -                                                         | High confidence | [0009 at 5:32](https://www.youtube.com/watch?v=pZ09RW5X6T0&t=332s), [0009 at 5:42](https://www.youtube.com/watch?v=pZ09RW5X6T0&t=342s)                                                                                                                                                                                                                                                                                                                                                               |
| 0005 | 650 to 691 m   | 3       | 1 exit lane for 0014                                      | High confidence | [0009 at 5:56](https://www.youtube.com/watch?v=pZ09RW5X6T0&t=356s)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 0005 | 691 to 1506 m  | 3       | -                                                         | High confidence | [0009 at 6:08](https://www.youtube.com/watch?v=pZ09RW5X6T0&t=368s), [0009 at 6:18](https://www.youtube.com/watch?v=pZ09RW5X6T0&t=378s), [0009 at 6:26](https://www.youtube.com/watch?v=pZ09RW5X6T0&t=386s)                                                                                                                                                                                                                                                                                           |
| 0005 | 1506 to 1895 m | 4       | -                                                         | High confidence | [0009 at 6:34](https://www.youtube.com/watch?v=pZ09RW5X6T0&t=394s), [0009 at 6:42](https://www.youtube.com/watch?v=pZ09RW5X6T0&t=402s), [0009 at 6:52](https://www.youtube.com/watch?v=pZ09RW5X6T0&t=412s)                                                                                                                                                                                                                                                                                           |
| 0006 | 165 to 432 m   | 4       | -                                                         | High confidence | [0010 at 5:32](https://www.youtube.com/watch?v=GCj8IFJeALE&t=332s), [0010 at 5:42](https://www.youtube.com/watch?v=GCj8IFJeALE&t=342s)                                                                                                                                                                                                                                                                                                                                                               |
| 0006 | 432 to 484 m   | 3       | 2 exit lanes for 0022                                     | High confidence | [0010 at 5:50](https://www.youtube.com/watch?v=GCj8IFJeALE&t=350s)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 0006 | 484 to 1314 m  | 3       | -                                                         | High confidence | [0010 at 5:58](https://www.youtube.com/watch?v=GCj8IFJeALE&t=358s), [0010 at 6:08](https://www.youtube.com/watch?v=GCj8IFJeALE&t=368s), [0010 at 6:20](https://www.youtube.com/watch?v=GCj8IFJeALE&t=380s)                                                                                                                                                                                                                                                                                           |
| 0006 | 1314 to 1609 m | 3       | 1 last lane of 0017 joining                               | High confidence | [0010 at 6:28](https://www.youtube.com/watch?v=GCj8IFJeALE&t=388s), [0010 at 6:36](https://www.youtube.com/watch?v=GCj8IFJeALE&t=396s)                                                                                                                                                                                                                                                                                                                                                               |
| 0006 | 1609 to 1715 m | 4       | -                                                         | High confidence | [0010 at 6:46](https://www.youtube.com/watch?v=GCj8IFJeALE&t=406s)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 0014 | 0 to 350 m     | 2       | -                                                         | High confidence | [0032 at 16:16](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=976s), [0032 at 16:23](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=983s)                                                                                                                                                                                                                                                                                                                                                             |
| 0014 | 350 to 699 m   | 2       | -                                                         | High confidence | [0032 at 16:34](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=994s), [0032 at 16:49](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1009s)                                                                                                                                                                                                                                                                                                                                                            |
| 0015 | 0 to 311 m     | 4       | -                                                         | High confidence | [0008 at 15:32](https://www.youtube.com/watch?v=2S9P7JxN4As&t=932s)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 0017 | 0 to 293 m     | 2       | -                                                         | High confidence | [0008 at 15:54](https://www.youtube.com/watch?v=2S9P7JxN4As&t=954s), [0008 at 16:01](https://www.youtube.com/watch?v=2S9P7JxN4As&t=961s), [0008 at 16:07](https://www.youtube.com/watch?v=2S9P7JxN4As&t=967s)                                                                                                                                                                                                                                                                                        |
| 0018 | 0 to 723 m     | 2       | -                                                         | High confidence | [0005 at 27:49](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1669s), [0005 at 27:56](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1676s), [0005 at 28:41](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1721s), [0005 at 28:48](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1728s)                                                                                                                                                                                                               |
| 0019 | 0 to 283 m     | 3       | -                                                         | High confidence | [0006 at 10:17](https://www.youtube.com/watch?v=9zjl9yBNx0Q&t=617s), [0006 at 10:22](https://www.youtube.com/watch?v=9zjl9yBNx0Q&t=622s), [0032 at 17:21](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1041s), [0032 at 17:30](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1050s), [0032 at 17:35](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1055s)                                                                                                                                           |
| 0020 | 0 to 268 m     | 5       | -                                                         | High confidence | [0005 at 27:17](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1637s), [0006 at 10:12](https://www.youtube.com/watch?v=9zjl9yBNx0Q&t=612s), [0032 at 17:08](https://www.youtube.com/watch?v=qr0BHqSZsYY&t=1028s), [0005 at 27:41](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1661s)                                                                                                                                                                                                                |
| 0021 | 0 to 655 m     | 2       | -                                                         | High confidence | [0008 at 14:54](https://www.youtube.com/watch?v=2S9P7JxN4As&t=894s), [0008 at 15:07](https://www.youtube.com/watch?v=2S9P7JxN4As&t=907s), [0008 at 15:14](https://www.youtube.com/watch?v=2S9P7JxN4As&t=914s), [0008 at 15:25](https://www.youtube.com/watch?v=2S9P7JxN4As&t=925s)                                                                                                                                                                                                                   |
| 0022 | 0 to 300 m     | 2       | -                                                         | High confidence | [0005 at 26:57](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1617s), [0005 at 27:03](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1623s), [0005 at 27:09](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1629s)                                                                                                                                                                                                                                                                                     |
| 0022 | 300 to 440 m   | 2       | 1 third lane, starting somewhere here                     | Estimated       | [0005 at 27:09](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1629s), [0005 at 27:17](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1637s)                                                                                                                                                                                                                                                                                                                                                           |
| 0022 | 440 to 514 m   | 3       | -                                                         | High confidence | [0005 at 27:17](https://www.youtube.com/watch?v=rkRGlQXJxkI&t=1637s)                                                                                                                                                                                                                                                                                                                                                                                                                                 |

- **0001, toll plaza to 0011: resolved as an estimate.** About six lanes narrow to three, with the exit to 0011. The full width was read in a video of 2022, because works cover the right side in 2026.
- **0001, after 0019 joins: resolved as an estimate.** It narrows to four lanes before the rail viaduct. Cars also use the paved strip on the left, which is not a lane.
- **New gap:** package 10.2 left out the 600 m before the plaza. The approach has 4 lanes; the widening to the booths is UNKNOWN.
- **0006:** the map tags 5 lanes where the video shows 3. **0022:** 2 lanes widen to 3 somewhere between 300 and 440 m.

## F. Integrated readiness

| Road | Position         | Lane layout      | Connections | Vertical profile | Clearance | Source rights | Overall |
| ---- | ---------------- | ---------------- | ----------- | ---------------- | --------- | ------------- | ------- |
| 0001 | FAIL             | FAIL             | PASS        | FAIL             | FAIL      | FAIL          | FAIL    |
| 0002 | CONDITIONAL PASS | PASS             | PASS        | FAIL             | FAIL      | FAIL          | FAIL    |
| 0005 | FAIL             | PASS             | PASS        | CONDITIONAL PASS | FAIL      | FAIL          | FAIL    |
| 0006 | FAIL             | PASS             | PASS        | CONDITIONAL PASS | FAIL      | FAIL          | FAIL    |
| 0014 | CONDITIONAL PASS | PASS             | PASS        | CONDITIONAL PASS | FAIL      | FAIL          | FAIL    |
| 0015 | CONDITIONAL PASS | PASS             | PASS        | CONDITIONAL PASS | FAIL      | FAIL          | FAIL    |
| 0017 | FAIL             | PASS             | PASS        | CONDITIONAL PASS | FAIL      | FAIL          | FAIL    |
| 0018 | CONDITIONAL PASS | PASS             | PASS        | FAIL             | FAIL      | FAIL          | FAIL    |
| 0019 | CONDITIONAL PASS | PASS             | PASS        | CONDITIONAL PASS | FAIL      | FAIL          | FAIL    |
| 0020 | CONDITIONAL PASS | PASS             | PASS        | CONDITIONAL PASS | FAIL      | FAIL          | FAIL    |
| 0021 | CONDITIONAL PASS | PASS             | PASS        | CONDITIONAL PASS | FAIL      | FAIL          | FAIL    |
| 0022 | FAIL             | CONDITIONAL PASS | PASS        | FAIL             | FAIL      | FAIL          | FAIL    |

The other three gates are the same for all: **vertical reference FAIL**, structure order CONDITIONAL PASS, data validation PASS.

**Why roads fail:**

- **Position:** 0001, 0005, 0006, 0017 and 0022 have the unresolved stretches listed in D.
- **Lane layout:** 0001 has no count at the toll booths. 0022 is conditional.
- **Vertical profile:** no published height on 0001 (5 to 405 m), 0002 (2935 to 2995 m), 0018 (675 to 715 m) and 0022 (5 to 85 m).
- **Vertical reference:** no datum and no meaning of Z; the older estimate is contradicted.
- **Clearance:** nothing is measured, above or below any of them.
- **Source rights:** the line may be used under ODbL, but the heights come from the unconfirmed layer.

## G. Outcome

**Outcome 3: research required before reconstruction.**

| Ready                                                 | Blocked                                              |
| ----------------------------------------------------- | ---------------------------------------------------- |
| All turns between the 12 roads                        | Any final height                                     |
| Direction and stacking order                          | Every clearance, so every route for trucks and buses |
| Lanes on 11 roads, one of them estimated at one place | The booth lanes of 0001                              |
| A working line on 7 roads, good to about 4 to 5 m     | The line on parts of 5 roads                         |
| Calculations that anyone can repeat                   | Rights to the height source                          |

Kept as decided: south edge about 100 m past Phetchaburi Road with approximate corners; 25 movements confirmed and 37 not; the world shows 2026; all 42 ordinary streets are scenery; unsupported ramps stay closed.

## H. Next step

**Package 10.4: rights and one reference level.** Small, and mostly waiting:

1. **Owner:** approve or refuse a letter to motoc@mot.go.th and EXAT. Nothing was sent.
2. **Letter:** ask for the licence text, whether a commercial game may use the lines, what Z is, its zero level and its accuracy.
3. **Meanwhile, from a desk:** scale a dated picture of Chaturathit Road, count the plaza booths, and have a second reader check the lane counts.
4. **Then** rebuild the profiles, test the gates again and judge Outcome 2.

**Are drawings or a survey still needed?** Not to rebuild the profile as an estimate, if the publisher answers. For clearances, yes: no public source gives a deck depth or a clear height. Either section drawings, or a hired surveyor for one short visit: three deck levels, Chaturathit Road, and the clear heights above 0001, 0002, 0005, 0006 and 0018. The owner does not need to go.
