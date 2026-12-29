# Bangkok Prototype 01: Din Daeng–Makkasan

**Status: not started. No Bangkok geometry exists in this repository.** This page records what has been researched, how reliable it is, and what must be true before modelling begins.

## Intended content

A real elevated expressway section with connected streets, ramps and an interchange, surrounding buildings and shops, Thai signs and markings, traffic, and a detailed vehicle in first and third person.

## What is known so far

From secondary sources (Wikipedia), read in December 2026. Good enough to plan with, not to model from.

| Item                                                                                      | Source | Confidence |
| ----------------------------------------------------------------------------------------- | ------ | ---------- |
| The Din Daeng–Tha Ruea section of the Chaloem Maha Nakhon Expressway starts at Din Daeng  | [1]    | High       |
| Its northern end meets Vibhavadi Rangsit Road and the elevated tollway towards Don Mueang | [1]    | High       |
| It meets the Si Rat Expressway at Makkasan Junction (ต่างระดับมักกะสัน)                       | [1][2] | High       |
| Makkasan Junction is at about km 2.2 from Din Daeng                                       | [1]    | Medium     |
| Phetchaburi interchange follows at about km 3.7                                           | [1]    | Medium     |
| On the Si Rat Expressway, Makkasan lies between Phaya Thai Junction and Asok–Din Daeng    | [2]    | High       |

**Conflict to resolve:** source [1] gives 8.9 km for the whole section but places its southern end, Tha Ruea Junction, at km 7.40. The chainages must therefore be checked against another source.

[1]: https://en.wikipedia.org/wiki/Chaloem_Maha_Nakhon_Expressway
[2]: https://en.wikipedia.org/wiki/Si_Rat_Expressway

## Candidate boundary

Phase A, proposed: latitude 13.7525 to 13.7725, longitude 100.5434 to 100.5567. It holds the expressway from Din Daeng and every ramp of Makkasan Junction, and it meets ground streets at Din Daeng. The other three sides cross the expressways between interchanges.

Phase B would extend south to the Phetchaburi and Phloen Chit ramps. It should wait: OpenStreetMap marks part of Phetchaburi Road as under construction, and mappers have flagged several ways there "to be confirmed on the ground".

## What OpenStreetMap shows

An extract dated 2026-12-29 has been analysed: see the [report and map](research/BKK-DDM-osm-report.md). It contains all 12 movements between the two expressways. It is a single source and unverified.

## Not known

- Heights, gradients and clearances.
- Whether the mapped alignment is accurate enough.
- Lane counts on about a quarter of the area's expressway length, and all lane and shoulder widths.
- Toll plaza layouts.
- Time limits, vehicle bans and current closures on ramps and streets.
- Sign faces, marking dimensions, building footprints and heights.

## Verification gate

The full process, confidence levels and work packages are in the [Bangkok reference pipeline](BANGKOK_REFERENCE_PIPELINE.md). The list below is what a road needs to be called verified.

No road is marked verified until it has:

1. An alignment from OpenStreetMap or better, with source id and download date.
2. A second, independent reference that agrees on its existence, direction and connections.
3. Lane count confirmed from dated imagery or a site visit.
4. An elevation source with a stated vertical datum, or a measured clearance.
5. A licence that permits this use.
6. `provenance.verified` set by a named reviewer.

Until every road passes, the world stays `unverified` and the app says so.

## Next steps

1. Approve or change the Phase A boundary.
2. Ask the Expressway Authority of Thailand (EXAT) for drawings, chainages and clearances.
3. Get current sign and marking manuals from the Department of Highways, and ask which standard EXAT uses.
4. Film a drive through all 12 Makkasan movements. This gives the second source for connections and lane counts.
5. Compare the mapped alignment with licensed imagery or a survey.
