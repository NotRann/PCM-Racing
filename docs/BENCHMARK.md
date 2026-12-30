# Benchmark

A repeatable measurement of the finished stretch. It runs in the game itself, needs nothing installed and sends nothing anywhere.

**The owner reports having run the benchmark on their own computer** after package 13. The report itself is not in the repository, and it was not found in the issues or in the folder the owner shared, so its state is **owner-run, not imported**. Until the text or the file `pcm-racing-benchmark.json` is added, no frame rate is quoted here and nothing is claimed about that graphics card.

Package 15 made the world much larger. Results from before it do not describe the game any more; a new run is needed.

The build machine has no graphics card. Its numbers for work per frame (draw calls, triangles, memory) are valid anywhere; its frame rates are not, and the report marks them `SOFTWARE RENDERING`.

## On your own computer

1. Close other programs and browser tabs that are busy. On a laptop, plug in the charger.
2. Open the game in Chrome or Edge:
   - from the internet, once the version you want to measure is published: https://notrann.github.io/PCM-Racing/
   - or from the repository: `npm install`, `npm run build`, `npm run preview`, then http://localhost:4173
3. Choose **Speed test**, wait half a minute, then **Full benchmark, about 15 minutes**. Or add this to the address: `?benchmark=low,medium,high&backends=webgl,webgpu`
4. Leave the window in front and do not touch it. The page reloads between settings by itself.
5. At the end, press **Copy** and paste the text into the chat, or press **Save as file** and send the file.

Check the line `Graphics:` in the report. If it names SwiftShader, llvmpipe or "Basic Render", the browser is not using the graphics card: turn on hardware acceleration in the browser's settings (System) and start again. On a laptop with two graphics chips, the line shows which one was used.

## What is measured

Every case has the same car (double-cab pickup), place (road 0002 at the third checkpoint), direction, clock time, date for the sun (30 December 2026), weather, traffic seed and picture size (1920 x 1080, whatever the window is).

| Case              | Camera                                        | Conditions           |
| ----------------- | --------------------------------------------- | -------------------- |
| `road`            | Third person                                  | 16:00, clear         |
| `cockpit`         | Cockpit, mirrors not renewed                  | 16:00, clear         |
| `cockpit-mirrors` | Cockpit, three mirrors                        | 16:00, clear         |
| `evening`         | Third person                                  | 17:45, sunset        |
| `night`           | Third person                                  | 20:00, clear         |
| `rain-night`      | Cockpit, three mirrors, wipers, wet road      | 20:00, rain          |
| `flight`          | 3 m above the road at 216 km/h, twice as long | 16:00, loads sectors |

For each case the game waits until everything is loaded, warms up for 2.5 seconds and then measures for 5 seconds. All cases together are repeated three times, and the report gives the **median** of the three runs for each value.

| Value                | Meaning                                                                     |
| -------------------- | --------------------------------------------------------------------------- |
| fps, frame           | Mean time between pictures                                                  |
| 1% low               | Frame rate over the slowest hundredth of the pictures                       |
| p95, worst           | 95% of the pictures are faster than this; the slowest one                   |
| script               | Time the processor spends in the game per picture                           |
| graphics             | Time of the graphics chip, where the browser offers timers; otherwise `n/a` |
| calls, M triangles   | Mean over the measured pictures, with shadows, mirrors and reflections      |
| MB graphics, MB heap | Memory reported by three.js, and by the browser (Chromium only)             |
| frames over 50 ms    | Hitches that can be felt                                                    |
| ready after          | Seconds until the scene was complete                                        |
| sectors loaded       | During the flight: how many, and how long each took from request to use     |

Browsers draw at most as often as the screen: 60 fps on a 60 Hz screen is the ceiling, and then **graphics** shows how much is left. Browsers also round timers to 0.1 ms or less exactly.

## Options

| Address                     | Effect                                                                     |
| --------------------------- | -------------------------------------------------------------------------- |
| `benchmark=low,medium,high` | Which quality settings                                                     |
| `backends=webgl,webgpu`     | Which of the two; WebGPU is reported as missing where the browser has none |
| `runs=3`                    | Repetitions, 1 to 15                                                       |
| `seconds=5`                 | Length of each measurement, up to 120                                      |

Software and physical results must never stand in the same table. `isSoftware` in `src/gameplay/benchmark.ts` recognises the usual software renderers by name.

## Targets

| Target                               | Value                         | State                                                                                          |
| ------------------------------------ | ----------------------------- | ---------------------------------------------------------------------------------------------- |
| Frame rate, medium, desktop graphics | 60 fps or more                | Owner-run, not imported                                                                        |
| Draw calls on the main road, high    | below 250                     | See the [handover](PCM_RACING_PACKAGE_14_MASTER_HANDOVER.md#11-performance-against-package-13) |
| Draw calls in the cockpit, high      | below package 12 (332 to 351) | See the same table                                                                             |
| Graphics memory                      | documented                    | See the same table                                                                             |

## Results on physical hardware

No report has been imported yet; see the top of this page. Add one section for each computer: graphics card, processor, browser, date, and the report as it was copied.
