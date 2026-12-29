# Bangkok Prototype 01: vertical reference

Work package 6 of the [reference pipeline](BANGKOK_REFERENCE_PIPELINE.md#work-packages), done remotely on 2026-12-29. This page explains the sources, what each can prove, and what is still needed. The structures themselves are in the generated [structure list](BANGKOK_PROTOTYPE_01_STRUCTURE_HEIGHTS.md).

**Result: we know which road is above which. We do not know any height.** No public source found gives a street level, deck level or clearance at a named place inside the boundary.

**Working numbers exist, but they are assumptions.** The owner chose to skip the request to EXAT, so a separate [design estimate](BANGKOK_PROTOTYPE_01_ESTIMATED_HEIGHTS.md) fills the gap. This page and the structure list hold evidence only, and still show every height as UNKNOWN.

**Depends on provisional work.** The roads and boundary come from packages 2 and 3. The owner approved the boundary on 2026-12-29, but its corner coordinates are approximate. Only some connections are [confirmed](BANGKOK_PROTOTYPE_01_CROSS_PACKAGE_AUDIT.md#movements). The boundary was not changed here. If either package changes, run `npm run heights:build` again; ids are kept.

## Six quantities, never mixed

| Quantity            | Meaning                                              | Needs a datum |
| ------------------- | ---------------------------------------------------- | ------------- |
| Ground elevation    | Level of the street or ground at one place           | Yes           |
| Terrain elevation   | Smoothed bare-earth surface for a wide area          | Yes           |
| Deck elevation      | Level of the running surface of a bridge or viaduct  | Yes           |
| Height above ground | Deck level minus the ground below it                 | No            |
| Structural height   | Size of the structure itself, such as a column       | No            |
| Clearance           | Free space between a road and the underside above it | No            |

Deck height above ground is **not** clearance: the thickness of the deck and beams lies between them. Each structure has a separate field for each quantity, and a test checks that all stay UNKNOWN until they have a source.

The proposed project datum remains Ko Lak 1915, as set out in the [pipeline](BANGKOK_REFERENCE_PIPELINE.md#4-coordinates-and-heights). Horizontal positions are EPSG:4326.

## Sources examined

| Source                                                 | Resolution        | Vertical datum               | Horizontal datum       | Coverage                      | Licence                                                              | Verdict                                                                   |
| ------------------------------------------------------ | ----------------- | ---------------------------- | ---------------------- | ----------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| OpenStreetMap (`REF-BKK-DDM-0003`)                     | Per road          | None                         | WGS 84                 | Whole area                    | ODbL 1.0                                                             | Order only. No `ele`, `height` or `maxheight:physical` tag exists here    |
| SRTM GL1 (`-0017`)                                     | 30 m              | EGM96                        | WGS 84                 | Whole area                    | Public domain                                                        | Rejected: measures roofs, trees and decks                                 |
| ASTER GDEM (`-0018`)                                   | 30 m              | EGM96                        | WGS 84                 | Whole area                    | Free with credit; terms to confirm                                   | Rejected: same, and noisier                                               |
| Copernicus GLO-90 (`-0019`)                            | 90 m              | EGM2008                      | WGS 84                 | Whole area                    | Free with a required notice                                          | Rejected: same, and coarser. The 30 m version could not be fetched        |
| ALOS AW3D30 (`-0020`)                                  | 30 m              | EGM96                        | Not checked            | Whole area                    | Free under JAXA terms, registration                                  | Not sampled. JAXA states a 5 m error, too large for our use               |
| Royal Thai Survey Department map, via Kapook (`-0016`) | District          | "Sea level", datum not named | None: a list of places | Din Daeng only of our 4 areas | Facts cited; original not found                                      | Context: 1 to 1.5 m for the whole district                                |
| Don Muang Tollway annual report (`-0014`)              | Whole tollway     | Relative to the road below   | None                   | Tollway                       | All rights reserved; facts cited                                     | Context: about 15 m above Vibhavadi Rangsit Road. Also gives column sizes |
| Silpa Wattanatham article (`-0015`)                    | Whole first stage | Relative to the ground       | None                   | Chaloem Mahanakhon            | All rights reserved; facts cited                                     | Context: about 8.1 m above ground. Secondary source                       |
| EXAT (expressway authority) drawings                   | Would be per span | Would be stated              | Would be stated        | Expressways                   | Not pursued                                                          | **Not public.** The project page could not be opened from here            |
| Aerial and satellite pictures, drive videos            | Visual            | None                         | Approximate            | Most of the area              | See the [catalogue](BANGKOK_PROTOTYPE_01_GROUND_LEVEL_REFERENCES.md) | Support the order. Not used to measure                                    |

The first-stage and tollway figures look usable but are not. Each is one rounded number for a road many kilometres long, with no place, method or error. The first-stage road also comes down to street level near Din Daeng, so one number cannot be right along it. They are kept in `references/elevation/BKK-DDM-PUBLISHED-FIGURES.json` for plausibility checks later.

## What the OSM tags establish

Counts are for the 504 road and path ways in the extract that touch the boundary.

| Tag                                                    | Found                                         | What it establishes                                                                                     | What it does not                               |
| ------------------------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `bridge`                                               | 94 (66 `viaduct`, 28 `yes`)                   | A mapper says this stretch is carried on a structure                                                    | Height, span or type of support                |
| `layer`                                                | 95: 25 × 3, 37 × 2, 31 × 1, 2 × -1            | Order where two ways cross                                                                              | Any height. Layer 3 is not three times layer 1 |
| `tunnel`                                               | 3: 1 `yes`, 1 `building_passage`, 1 `covered` | `yes` marks the Din Daeng Road underpass (`way/32045522`). `building_passage` is a way under a building | Depth                                          |
| `covered`                                              | 5 `yes`                                       | Something is overhead. On the expressway it marks two toll canopies                                     | Clearance                                      |
| `maxheight`                                            | 4: 3 × `5`, 1 × `default`                     | A height limit for vehicles in metres. `default` means the general legal limit                          | The real clearance                             |
| `maxheight:signed`                                     | 3 `no`, two of them on limits of `5`          | No sign was seen, so those two limits were entered without one                                          | Where the number came from                     |
| `maxheight:physical`                                   | None                                          | Would be a measured clearance                                                                           | -                                              |
| `ele`, `height`                                        | None                                          | Would be a level or a size                                                                              | -                                              |
| `level`                                                | None                                          | Floors inside buildings; not relevant to roads                                                          | -                                              |
| `incline`, `embankment`, `cutting`, `bridge:structure` | None                                          | Would describe slope, earthworks and bridge type                                                        | -                                              |

A missing bridge tag proves nothing. Six stretches of expressway and eight of ramp have none. Where the drive videos show such a stretch, near the Din Daeng plazas, it runs low beside higher roads.

## Checks against pictures

These agree with the OSM order. They do not confirm it, because no single crossing was matched one to one.

- The [aerial photograph](https://commons.wikimedia.org/?curid=127298540) of Makkasan by David McKelvey (CC BY 2.0) shows ramps sweeping over the lower road.
- `REF-BKK-DDM-0009` and `-0010` pass under two overhead ramps on Si Rat, as the map has it.
- `REF-BKK-DDM-0011` shows an elevated road passing over the Din Daeng toll plaza.
- `REF-BKK-DDM-0007` shows a height limit sign at the tollway plaza (2:21). The number could not be read with certainty, so none is recorded.

## Not covered

- **Railways.** Not in the road extract used here. Work package 8 found them later: the Airport Rail Link crosses above the expressway and two ground-level lines pass beneath it ([table](BANGKOK_PROTOTYPE_01_URBAN_ENVIRONMENT.md#railways)). They are not in the structure list yet.
- **Canals, power lines and utilities** that roads cross.
- **Small lanes and service roads** outside the road inventory.
- **Columns.** OSM has none here. Positions need drawings or our own photographs.

## How to get real heights

In order of value:

1. **Ask Don Muang Tollway** (EXAT is not to be contacted: owner decision `DEC-BKK-DDM-005`) for as-built levels, span drawings and signed clearances. This covers decks, columns and clearances at once. Ask for the datum and survey date.
2. **Ask the Bangkok Metropolitan Administration** for street and underpass levels at Din Daeng, and for benchmark values.
3. **Hire a surveyor** for a short control survey on public streets: laser distances to the undersides, and street levels tied to a benchmark.
4. **Read the clearance signs** at each of the 19 streets that pass beneath a structure. A sign gives a limit, not a clearance, but it is a floor for one.

Until one of these is done, any height in the game is a design estimate and must be labelled as one.
