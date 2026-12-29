# Bangkok Prototype 01: master handover of package 10.4

Independent height and lane evidence, 2026-12-29. Four digits are a road: 0014 is `LOC-BKK-DDM-0014`.

**Outcome 3: research required before reconstruction.** No road may be built or driven. The toll plaza is counted, one lane count is corrected, and a second person can now check all of them. The search for a height of Chaturathit Road failed.

**Some gates are worse than in package 10.3.** G1 fails for all 12 roads, because the only position check used the EXAT layer. The roads did not change; a source was taken away.

## 1. Git

|                 |                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------- |
| Starting branch | `research/bangkok-prototype-01-vertical-position-reconciliation`                         |
| Starting commit | `0d55148f0b8691893e50408bb792c73f9b05d3ef`, as expected                                  |
| New branch      | `research/bangkok-prototype-01-independent-height-lanes`                                 |
| Research commit | `2d23ef5de22d4b54d7f6b037683329c665f1dc88`                                               |
| Ending commit   | The one that adds this report. A file cannot name its own commit; the final message does |

## 2. `main`

`main` stands at `45e7015cb54c733c9228c61c424eb042a874e4d5`, untouched. Nothing was merged. No file under `src/` changed.

## 3. Files

21 added and 66 modified in the research commit, besides this report. None was deleted.

**Added**

- `docs/BANGKOK_PROTOTYPE_01_CHATURATHIT_HEIGHT_RESEARCH.md`
- `docs/BANGKOK_PROTOTYPE_01_LANE_SELF_REVIEW.md`
- `docs/BANGKOK_PROTOTYPE_01_SECOND_READER_PACKET.md`
- `docs/BANGKOK_PROTOTYPE_01_TOLL_PLAZA_LANE_RESEARCH.md`
- `references/audit/BKK-DDM-EXCLUDED-SOURCES.json`
- `references/elevation/BKK-DDM-CHATURATHIT-HEIGHT.json`
- `references/ref/REF-BKK-DDM-0040.json`
- `references/ref/REF-BKK-DDM-0041.json`
- `references/ref/REF-BKK-DDM-0042.json`
- `references/ref/REF-BKK-DDM-0043.json`
- `references/ref/REF-BKK-DDM-0044.json`
- `references/ref/REF-BKK-DDM-0045.json`
- `references/verification/BKK-DDM-LANE-SELF-REVIEW.json`
- `references/verification/BKK-DDM-SECOND-READER-PACKET.json`
- `references/verification/BKK-DDM-TOLL-PLAZA-LANES.json`
- `scripts/evidence-report.ts`
- `scripts/evidence.ts`
- `scripts/exclusion.ts`
- `scripts/independent.ts`
- `scripts/validate-evidence.ts`
- `tests/unit/evidence.test.ts`

**Modified**

- `.prettierignore`
- `docs/BANGKOK_PROTOTYPE_01_CLEARANCE_ASSESSMENT.md`
- `docs/BANGKOK_PROTOTYPE_01_CROSS_PACKAGE_AUDIT.md`
- `docs/BANGKOK_PROTOTYPE_01_EVIDENCE_GAP_REGISTER.md`
- `docs/BANGKOK_PROTOTYPE_01_FINAL_RESEARCH_AUDIT.md`
- `docs/BANGKOK_PROTOTYPE_01_GEOMETRY_SOURCE_ASSESSMENT.md`
- `docs/BANGKOK_PROTOTYPE_01_INTEGRATED_ROADS.md`
- `docs/BANGKOK_PROTOTYPE_01_LANE_COMPLETION.md`
- `docs/BANGKOK_PROTOTYPE_01_LANE_COUNT_VERIFICATION.md`
- `docs/BANGKOK_PROTOTYPE_01_NEXT_PHASE_PLAN.md`
- `docs/BANGKOK_PROTOTYPE_01_OWNER_DECISIONS.md`
- `docs/BANGKOK_PROTOTYPE_01_PACKAGE_10_2_MASTER_HANDOVER.md`
- `docs/BANGKOK_PROTOTYPE_01_PACKAGE_10_2_RESULTS.md`
- `docs/BANGKOK_PROTOTYPE_01_PACKAGE_10_3_MASTER_HANDOVER.md`
- `docs/BANGKOK_PROTOTYPE_01_POSITION_ACCURACY_REPORT.md`
- `docs/BANGKOK_PROTOTYPE_01_POSITION_RECONCILIATION.md`
- `docs/BANGKOK_PROTOTYPE_01_POSITION_VERIFICATION.md`
- `docs/BANGKOK_PROTOTYPE_01_RAILWAY_CROSSINGS.md`
- `docs/BANGKOK_PROTOTYPE_01_RECONSTRUCTION_READINESS.md`
- `docs/BANGKOK_PROTOTYPE_01_RECONSTRUCTION_ZONES.md`
- `docs/BANGKOK_PROTOTYPE_01_STANDARDS_COVERAGE.md`
- `docs/BANGKOK_PROTOTYPE_01_VERTICAL_DATUM.md`
- `docs/BANGKOK_PROTOTYPE_01_VERTICAL_RECONCILIATION.md`
- `docs/BANGKOK_PROTOTYPE_01_VERTICAL_REFERENCE.md`
- `docs/BANGKOK_REFERENCE_PIPELINE.md`
- `docs/ROADMAP.md`
- `docs/maps/bangkok-prototype-01-geometry-decisions.svg`
- `docs/maps/bangkok-prototype-01-lane-segments.svg`
- `docs/maps/bangkok-prototype-01-makkasan-stack.svg`
- `docs/maps/bangkok-prototype-01-position-accuracy.svg`
- `docs/maps/bangkok-prototype-01-readiness.svg`
- `package.json`
- `references/audit/BKK-DDM-CROSS-PACKAGE-ISSUES.json`
- `references/audit/BKK-DDM-DECISIONS.json`
- `references/audit/BKK-DDM-EVIDENCE-GAPS.json`
- `references/audit/BKK-DDM-INTEGRATED-ROADS.json`
- `references/audit/BKK-DDM-READINESS.json`
- `references/elevation/BKK-DDM-CLEARANCES.json`
- `references/elevation/BKK-DDM-PUBLISHED-Z.json`
- `references/elevation/BKK-DDM-RAIL-CROSSINGS.json`
- `references/elevation/BKK-DDM-RECONCILED-PROFILES.json`
- `references/elevation/BKK-DDM-VERTICAL-DATUM.json`
- `references/elevation/BKK-DDM-VERTICAL-RECONCILIATION.json`
- `references/elevation/BKK-DDM-Z-DISCONTINUITIES.json`
- `references/ref/REF-BKK-DDM-0033.json`
- `references/traffic/TH-TRAFFIC-STANDARDS-SOURCES.json`
- `references/verification/BKK-DDM-GEOMETRY-SOURCE-DECISIONS.json`
- `references/verification/BKK-DDM-GEOMETRY-UNCERTAINTY.json`
- `references/verification/BKK-DDM-LANE-SEGMENTS.json`
- `references/verification/BKK-DDM-POSITION-COMPARISON.json`
- `references/verification/BKK-DDM-POSITION-RECONCILIATION.json`
- `references/verification/BKK-DDM-POSITION-SOURCES.json`
- `references/verification/BKK-DDM-POSITION-VERIFICATION.json`
- `scripts/audit-report.ts`
- `scripts/audit.ts`
- `scripts/compare-position.ts`
- `scripts/extract-published-heights.ts`
- `scripts/position-sensitivity.ts`
- `scripts/reconciliation-map.ts`
- `scripts/reconciliation-report.ts`
- `scripts/reconciliation.ts`
- `scripts/verification-map.ts`
- `scripts/verification-report.ts`
- `scripts/verification.ts`
- `tests/unit/reconciliation.test.ts`
- `tests/unit/verification.test.ts`

## 4. Validation

Run on 2026-12-29 after the last change. Each ended with exit code 0.

| Command                           | Result                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `npm run check`                   | Passed: format, lint, types, tests, build, and the world, traffic, audit, verification, reconciliation and evidence validators |
| Unit tests, inside `check`        | 172 passed in 19 files. 9 are new                                                                                              |
| `npm run verification:report`     | Passed, 6 files written                                                                                                        |
| `npm run verification:validate`   | Passed. It checks the history of 10.2 and the owner decisions                                                                  |
| `npm run reconciliation:build`    | Passed, 7 files written                                                                                                        |
| `npm run reconciliation:report`   | Passed, 11 files written                                                                                                       |
| `npm run reconciliation:validate` | Passed. 31 lane stretches, 12 roads, none ready                                                                                |
| `npm run audit:report`            | Passed, 8 files written                                                                                                        |
| `npm run audit:validate`          | Passed. 25 of 62 turns confirmed, 34 gaps, 34 issues, Outcome 3                                                                |
| `npm run evidence:report` (new)   | Passed, 4 files written                                                                                                        |
| `npm run evidence:validate` (new) | Passed. 10 channels, 31 stretches rechecked, second reading PENDING, 11 records and 12 documents marked as excluded            |

**Not run:** the browser tests, `npm run test:e2e`. Nothing is claimed about them.

## 5. Chaturathit Road

**No measurement. Every height of this road stays UNKNOWN.** Details: [height research](BANGKOK_PROTOTYPE_01_CHATURATHIT_HEIGHT_RESEARCH.md).

| Quantity                                              | Result  |
| ----------------------------------------------------- | ------- |
| Clear height below the viaduct                        | UNKNOWN |
| Level of its road surface                             | UNKNOWN |
| Deck thickness                                        | UNKNOWN |
| Clear height from its surface to the expressway above | UNKNOWN |

- **Nothing passes below it here.** No road, railway or waterway is mapped under the viaduct inside the area. So no car on a public road can give the scale there.
- **Images examined:** two drive videos along the road (published August 2021 and October 2020), four press photographs (about September 2020), one video that misses the area, and one Commons picture of 2009 judged by its title. No usable picture from 2024 to 2026 was found.
- **Scaling method tried:** the height of the expressway edge divided by the height of a car ahead, in pixels, at 1:36 of video 0043.
- **Why it was rejected:** the ratio grew from 2.0 to 3.0 within 0.8 seconds, so the car and the edge were not equally far away. The car model is unknown, and the lens is not calibrated. No uncertainty is given, because no height is reported. That attempt also concerned the space above the road, not the road's own height.
- **What would settle it:** a drawing or level from the city, which built the viaduct; a dated water level of Makkasan pond with a scaled side view; or one surveyed point.

## 6. Din Daeng toll plaza, road 0001 southbound

Details: [toll plaza research](BANGKOK_PROTOTYPE_01_TOLL_PLAZA_LANE_RESEARCH.md).

| What                       | Metres along 0001 | Count   | Confidence      |
| -------------------------- | ----------------- | ------- | --------------- |
| Approach lanes             | 0 to 430          | 4       | High confidence |
| Widening                   | 430 to 597        | UNKNOWN | Unknown         |
| Physical booth channels    | 597               | 10      | High confidence |
| Available channels in 2026 | 597               | 9       | High confidence |
| Closed channels in 2026    | 597               | 1       | High confidence |
| Lanes after the plaza      | 597 to 700        | 3       | Estimated       |

- **Channels:** 1 to 4 take cash. 5 to 10 take Easy Pass. Channel 10 is shut from 16 February 2026 to 31 December 2028 for Orange Line works.
- **Evidence:** the signal boxes and signs in the roof, seen in [April 2026](https://www.youtube.com/watch?v=qP8sF_cyYpc&t=168s), [November 2026](https://www.youtube.com/watch?v=kFwUoqLOuhI&t=1253s) and [February 2022](https://www.youtube.com/watch?v=bh6Uh5G_pSE&t=1s), and two traffic notices of October 2025 and February 2026. Dates are of publication.
- **Sources agree once dates are considered.** In 2022 only four channels had Easy Pass signs; 9 and 10 changed on 15 July 2025.
- **Limits:** nobody states the total of ten in words. The number of lanes between 430 and 597 m changes along the way and was not counted.

## 7. Lane self-review

**INTERNAL RECHECK, not an independent review.** All 31 stretches were read again by the same reader, Claude. 29 kept their count. Full register: [self-review](BANGKOK_PROTOTYPE_01_LANE_SELF_REVIEW.md).

| Road | Direction                       | Lanes now                                                                                                                 | Confidence      | Stretches | Changed                                                                 |
| ---- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------- | --------- | ----------------------------------------------------------------------- |
| 0001 | Southbound                      | 4 lanes to the toll plaza with 10 channels (9 open in 2026), then 3 to the joint with 0019, 4 from the rail viaduct south | Estimated       | 7         | Yes: 430 to 597 m, from unknown to an estimate with 10 counted channels |
| 0002 | Northbound                      | 3 lanes all the way; ramp lanes come on top at the fork and the joint                                                     | High confidence | 5         | No                                                                      |
| 0005 | Eastbound                       | 4 lanes, 3 between the fork and the joint, then 4                                                                         | High confidence | 4         | No                                                                      |
| 0006 | Westbound                       | 4 lanes, 3 between the fork and the joint with 0017, then 4                                                               | High confidence | 5         | No                                                                      |
| 0014 | From Phaya Thai to 0020         | 2 lanes                                                                                                                   | High confidence | 2         | No                                                                      |
| 0015 | Westbound to the fork           | 4 lanes: the left 2 lead to 0017, the right 2 to 0016                                                                     | High confidence | 1         | No                                                                      |
| 0017 | To Phaya Thai                   | 2 lanes                                                                                                                   | High confidence | 1         | No                                                                      |
| 0018 | Towards Din Daeng               | 2 lanes                                                                                                                   | High confidence | 1         | No                                                                      |
| 0019 | Towards Phloen Chit             | 3 lanes                                                                                                                   | High confidence | 1         | No                                                                      |
| 0020 | Eastbound to the split          | 5 lanes: the left 3 become 0019, the right 2 become 0018                                                                  | High confidence | 1         | No                                                                      |
| 0021 | From Phloen Chit towards Si Rat | 2 lanes                                                                                                                   | High confidence | 1         | No                                                                      |
| 0022 | From Asok to 0020               | 2 lanes up to the joint with 0014                                                                                         | High confidence | 2         | Yes: 300 to 514 m, from 3 lanes at the end to 2                         |

**Ramp 0022 was wrong in packages 10.2 and 10.3.** At 27:17 of the video, a car on the neighbouring ramp was taken for a third lane. The third lane opens at the joint and belongs to 0020. The map tag of 2 was right.

## 8. Second reader

**Independent review: PENDING.** The [packet](BANGKOK_PROTOTYPE_01_SECOND_READER_PACKET.md) has 31 questions with video links, and blank fields for answers, name and date. It does not show the earlier counts. The validator refuses a name or an answer until a decision record names the reader.

## 9. Gaps and gates

| Gap                  | Change                                               |
| -------------------- | ---------------------------------------------------- |
| G2 position          | Open. No road has a checked position any more        |
| G12 lanes            | Open for other roads. All 12 first roads are counted |
| G15 Chaturathit Road | Open. Searched without result                        |
| G32 heights          | Open. No profile rests on evidence                   |
| G33 EXAT layer       | Closed by exclusion, not by permission               |
| G34 second reading   | New. PENDING                                         |

| Road | G1   | G2               | G3   | G4   | G5   | G6               | G7   | G8               | G9   | Overall |
| ---- | ---- | ---------------- | ---- | ---- | ---- | ---------------- | ---- | ---------------- | ---- | ------- |
| 0001 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0002 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0005 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0006 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0014 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0015 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0017 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0018 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0019 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0020 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0021 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |
| 0022 | Fail | Conditional pass | Pass | Fail | Fail | Conditional pass | Fail | Conditional pass | Pass | Fail    |

G1 horizontal geometry, G2 direction and lane layout, G3 road connections, G4 vertical reference, G5 vertical profile, G6 structure relationships, G7 vehicle clearance, G8 source rights, G9 data validation. Reasons for each road: [integrated records](BANGKOK_PROTOTYPE_01_INTEGRATED_ROADS.md).

## 10. EXAT excluded

- **EXAT lines and Z values are not used** in any current position, height, datum, profile, clearance or gate. The current records are made by code that does not receive them, and a test checks this.
- **History is kept and marked** `EXCLUDED FROM PROJECT USE`: 11 data files, 1 source record, 9 documents and 3 drawings. The list is `references/audit/BKK-DDM-EXCLUDED-SOURCES.json`. `reconciliation:build` still repeats the old 10.3 files, only to show that the history is unchanged.
- **Three files were replaced,** because they are current records: the integrated roads, the clearances and the rail crossings. Their old versions are in commit `0d55148`.
- **The decision is recorded** as `DEC-BKK-DDM-005`. The first four decisions are unchanged, by fingerprint.
- **Nobody was contacted** and no letter was drafted. The advice to write to the publisher is withdrawn.

The two toll notices are public traffic news about the plaza. They are not the excluded layer.

## 11. Outcome

**Outcome 3 stands. No road is eligible for reconstruction,** and none became drivable. The owner's decisions on the south edge, the movement list (25 confirmed, 37 not), the year 2026 and the 42 scenery streets are kept. Orange Line works may now also be shown beside channel 10 on 0001, as far as the two videos of 2026 show them.

## 12. Blockers and next task

1. No datum and no reference level.
2. No height profile that rests on evidence.
3. No deck thickness and no clearance at any crossing.
4. No checked position for any road; OpenStreetMap is not survey-accurate.
5. The independent second reading of the lanes.
6. 37 unconfirmed movements, all on closed roads or exits.

**Next task: give the packet to a second person.** It needs no visit and no contact with an authority. It closes only the lane question. Heights and clearances then need a survey, or drawings from a source that the owner allows.
