# Asset tools

Python programs that make the game's own models and surface pictures. The results are committed, so nobody needs these tools to run or build the game.

```bash
pip install numpy scipy scikit-image shapely pillow pyfqmr
python tools/vehicles/export.py            # all vehicles, about 3 minutes
python tools/vehicles/export.py hero van   # only some
python tools/textures/make.py
python tools/plants/make.py               # trees, palm, shrub, leaves, small plants
python tools/people/make.py               # walkers, cook, drivers, riders and their movements
npm run assets:validate -- --update        # record the new checksums
```

`tools/vehicles/preview.py` draws a quick picture of a model with Blender's Cycles (`pip install bpy`); it is only for looking.

## How a vehicle is made

1. `bodies.py` holds the outlines of each car: side, cabin, plan and section, plus lines for glass, lamps, doors and lids. All of them were drawn for this project. None follows a real model.
2. `kit.py` turns them into a smooth solid, meshes it, moves every point exactly onto the solid, and cuts the mesh along the lines. Panel gaps are sunk 7 mm. Normals and ambient shadow come from the solid.
3. `parts.py` adds the pickup's cabin, the bus, the lorry and the motorcycle.
4. `export.py` simplifies each part without moving its edges, makes the three detail levels and writes glTF. `COLOR_0` holds the kind of surface (red, times 8) and ambient shadow (green); the game's `carMaterial.ts` knows what each kind looks like. The list of kinds is the same in `kit.py` and `carMaterial.ts`, and a test compares them.

## How a tree is made

`plants/make.py` lets a trunk divide into boughs and twigs by rule, sets a spray of leaves at each end and bends the leaf normals outwards, so that a crown is lit as one body. `leaves.webp` and `grass.webp` are drawn by the same program. Each tree has a near and a far version. The shapes are types (broad, round, slim, wide, dense, young), not species.

## How a person is made

`people/make.py` builds a body from rounded solids around a skeleton of 15 bones, dresses it, meshes it and paints each part with its kind of surface. Movements (walking, standing, phoning, waiting, cooking, sitting) are formulas for the joints; feet are held on the ground while they carry weight. The table of all frames is `moves.bin`. Drivers fit the seat and wheel in `vehicles/parts.py`, riders the motorcycle. Nobody real is depicted.
