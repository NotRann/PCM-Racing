# How the Bangkok world is built

The world `bkk-ddm-01` is made from research records and assumptions each time the project is built. Nobody draws it by hand, so a better value changes the game without redoing work.

**It is unverified.** The road lines come from OpenStreetMap, the lanes from drive videos, and the heights from the package 6 estimate. Everything else is an [assumption](BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md). The EXAT layer is not used: tests check that the build does not refer to it.

## Core and wider network

Since package 15 the world has two parts, built in one go:

- **The core**: the twelve researched roads, with their own records, lanes and heights. They are built exactly as before.
- **The wider network**: 9,000 roads of the box 13.695 to 13.790 N, 100.515 to 100.620 E, built by rule from OpenStreetMap ([how](GEOGRAPHIC_DATA.md#mapped-network-package-15), [result](BANGKOK_ROAD_EXPANSION_REPORT.md)). It joins the core at all eight ends of roads 0001, 0002, 0005 and 0006, so the barriers there are gone.

What changed for the core: its 42 ordinary streets are part of the network and can be driven. Its closed ramps stay closed; where they came down on a road that is now open, their last part is left out. `buildBangkokWorld()` still builds the core alone, for tests.

The whole build takes about two minutes and 4 GB of memory. `npm run dev` builds only when nothing is there.

## From record to road

```
references/            research, never changed by the game
assumption-registry.ts engineering values with range, status and reason
vertical-profiles.json height control points, may be edited
roads.ts               which lanes begin and end where, which ends are closed
      |
corridor.ts            line + heights + lanes -> width at every station
compileCorridors.ts    -> sector tiles, columns, crossings
scenery.ts             -> buildings, streets, trees, signs, plaza
world.ts               -> manifest, traffic.json, evidence.json
```

| To change                       | Edit                                        | What stays the same                |
| ------------------------------- | ------------------------------------------- | ---------------------------------- |
| A height                        | `vertical-profiles.json`                    | Lines, lanes, connections          |
| Lane width, deck depth, columns | One entry in the assumption registry        | Road ids, lane counts, connections |
| Where a lane begins or ends     | `roads.ts`                                  | Heights, all other roads           |
| A line, a lane count, a turn    | The research record, through its own checks | Assumptions                        |

Run `npm run world:build` afterwards. It stops with an explanation when a rule is broken: a grade above 8 %, decks closer than the assumed 5 m clear height, a traffic link that is not a confirmed turn, or a value that claims more than its sources allow.

## Evidence status

Every road carries a status for its line, direction, lanes, height and clear height: `VERIFIED`, `HIGH_CONFIDENCE`, `ESTIMATED`, `ASSUMED`, `PLACEHOLDER` or `UNKNOWN`. A value that rests on an assumption cannot be `HIGH_CONFIDENCE` or `VERIFIED`; the build checks this. **Nothing in this world is `VERIFIED`.** `HIGH_CONFIDENCE` for lanes means that one reader counted them clearly in videos; a second reading was skipped by the owner.

The developer overlay (H) shows the status and the assumptions for the place where the car is.

## Choices worth knowing

- **Exits and joints.** Maps draw a ramp to the middle of the main road. The build moves it beside the last lane, by up to 10 m near the joint, and lets it drift back to the mapped line. `evidence.json` records the largest move for each road.
- **Shared median.** Where two carriageways are mapped close together, both give way so that one barrier each fits between them.
- **Heights at crossings.** Rounding the estimated profile brings some decks too close. The upper road is then raised, by up to 4.2 m on road 0001 where it climbs over the streets 0028, 0029, 0030 and 0050. These changes are listed per road and never written back to the research.
- **Closed ends.** Red and white barriers stand at every unconfirmed connection of the core: ramps 0011, 0012, 0013, 0016 and 0064, and the right-hand lanes of 0015. They belong to the game. None is a real closure.
- **Toll plaza.** Ten channels and the closed tenth come from videos and notices. Channel width, islands, roof and booths are assumed. Traffic uses the four middle channels only.
- **Left out.** Roads 0010, 0065, 0066 and 0067 are not built. Their lines and estimated heights cut into other roads near the closed ends. The Din Daeng underpass 0047 appears as a surface street, because nothing is known about its depth.
- **Streets.** Service ways, water, green areas and trees come from the map; widths of service ways are placeholders.
- **Buildings.** Outlines are mapped. Only 188 of 2,782 have a height with a source; the rest gets a height from its outline size. Buildings that would cut into a deck are lowered or left out.
- **Airport Rail Link.** The line is mapped. Its height above the expressway is assumed; only the order (railway on top) is known.
- **Everything else** (lamps, poles, cables, signs, posters, parked cars, most trees) is placed by rule.

## The finished stretch (work package 12)

Road 0002 from station 1,539 to 2,350 was chosen by the owner as the first stretch with a higher standard. `SHOWCASE` in `world-data/bkk-ddm-01/roads.ts` defines it. No road, lane, height or building outline was moved for it.

- **Fronts** (ASM-033): the 82 buildings within 80 m are marked `detail` in their tile. `facadeMesh.ts` builds openings, balconies, shades and shop fronts on the recorded outline and height. No real front has been seen; none of them looks like the building at its place.
- **Street life** (ASM-034): footways, yard walls, stalls, parked motorcycles, planters, bins, spirit houses, fallen leaves, gravel and litter along mapped streets within 110 m, spread by rule.
- **Plants** (ASM-036): tree shapes are picked by rule, and grass stands within 62 m. No species is known at any place.
- **Infill** (ASM-037): plots along mapped streets without a mapped building get invented houses, shophouses and small apartment blocks, about 5,100. Each has the id `FILL-n` and `invented: true` in its tile. They say nothing about what stands there.
- **Horizon** (ASM-038): plain blocks beyond the sectors, in `backdrop.json`. Only the towers that the map records keep their place.
- **People** (ASM-039): walking lines and places to stand, in the tiles. Vehicles on streets belong to the traffic now; the closed rounds of package 14 (ASM-040) remain only in the core alone.
- **Roofs and equipment** (ASM-041): setbacks, crowns, pitched roofs, ledges, sheds and tanks by rule. Outline and height stay as recorded.
- **Fittings and wear** (ASM-035): drain inlets, down pipes, bearings, joints, reflectors, striped column feet, cracks, repairs, tyre marks and stains. These are drawn on every road of the game, and have no record.

The timed run (`COURSES` in the same file) starts at station 1,380 and ends at 2,480. It is an activity of the game.
