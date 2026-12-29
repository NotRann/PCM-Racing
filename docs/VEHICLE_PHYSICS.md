# Vehicle physics

## Boundaries

Physics imports no rendering code. It receives:

- a `VehicleSpec` (mass, geometry, tyres, brakes, engine, drivetrain, aerodynamics),
- `VehicleControls` (pedals, steering, selector),
- a `SurfaceQuery` that answers "what is the ground here?".

It returns a `VehicleState`. Everything goes through the `PhysicsSystem` interface in `src/physics/types.ts`, so the model can be replaced without changing the rest of the game. It runs at a fixed 120 Hz.

`SurfaceQuery.sample(x, z, maxY)` takes a height limit so that stacked roads work: a car on the street does not jump to the viaduct above it.

## Wheel-level model

`src/physics/wheelPhysics.ts` is what the game uses. It runs at 120 Hz with four smaller steps inside each.

| Aspect          | Modelled                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| Suspension      | Spring and damper at each wheel, anti-roll bars, bump stops; the body bounces, pitches and leans            |
| Tyres           | Load on each wheel; combined slip along and across with a peak and fall-off; less grip per load when loaded |
| Wheel spin      | Each wheel has its own speed, solved implicitly because tyres are stiff at low speed                        |
| Engine, gearbox | Torque curve, inertia, slipping converter at low speed, automatic or manual gears, engine braking           |
| Differential    | Open, limited-slip or locked                                                                                |
| Brakes          | Front/rear balance, anti-lock, handbrake on the rear wheels; simple traction control                        |
| Gradient        | From the road's own normal at each wheel                                                                    |
| Collisions      | Barriers, islands and traffic as impulses on the ground plane, with friction; the other car is pushed too   |
| Resistance      | Air drag, rolling resistance                                                                                |

Not modelled: tyre temperature and wear, camber and toe, steering forces, damage, rolling over, contact with buildings and columns. Those stand behind barriers and cannot be reached.

The older bicycle model (`preliminaryPhysics.ts`) stays behind the same interface for its tests.

## Vehicles

`npm run vehicle:figures` prints these numbers from the model. They describe the data in `catalog.ts`, which is typical for each class and was measured on no real vehicle.

| Result (flat)            | Concept coupé | Compact sedan | Double-cab pickup |
| ------------------------ | ------------- | ------------- | ----------------- |
| 0 to 100 km/h            | 5.6 s         | 12.4 s        | 12.6 s            |
| Top speed                | 282 km/h      | 200 km/h      | 183 km/h          |
| 100 to 0 km/h, dry / wet | 37 / 52 m     | 42 / 58 m     | 49 / 67 m         |
| Cornering, dry / wet     | 1.04 / 0.75 g | 0.91 / 0.67 g | 0.78 / 0.57 g     |

Vehicle visuals are separate from these specs; see the [vehicle asset pipeline](VEHICLE_ASSET_PIPELINE.md).

## Tested

Standing still and level, acceleration by class, braking distance, load transfer, cornering limits dry and wet, holding and rolling on a ramp, reverse, manual gears, wheel rotation against road speed, walls head-on and slanting, pushing another car, waiting for unloaded ground. An automatic driver also follows four routes through the Bangkok world, including the toll plaza and both interchange routes, without touching a barrier.

## Open

Compare with recorded manoeuvres of real vehicles: braking, steady cornering, lane change, hill start. Until then the handling is plausible, not proven.
