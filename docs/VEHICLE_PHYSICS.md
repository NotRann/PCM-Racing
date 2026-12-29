# Vehicle physics

## Boundaries

Physics imports no rendering code. It receives:

- a `VehicleSpec` (mass, geometry, tyres, brakes, engine, drivetrain, aerodynamics),
- `VehicleControls` (pedals, steering, selector),
- a `SurfaceQuery` that answers "what is the ground here?".

It returns a `VehicleState`. Everything goes through the `PhysicsSystem` interface in `src/physics/types.ts`, so the model can be replaced without changing the rest of the game. It runs at a fixed 120 Hz.

`SurfaceQuery.sample(x, z, maxY)` takes a height limit so that stacked roads work: a car on the street does not jump to the viaduct above it.

## Preliminary model (v0.1)

This is a stand-in for proving the interfaces. It is not a realistic handling model.

| Aspect          | Modelled now                                                                   |
| --------------- | ------------------------------------------------------------------------------ |
| Acceleration    | Torque curve, gear ratios, automatic shifts, engine braking                    |
| Braking         | Front/rear balance, handbrake, limited by grip on each axle                    |
| Resistance      | Air drag, rolling resistance, gradient                                         |
| Weight transfer | Load on each tyre from acceleration and cornering; limits traction and braking |
| Steering        | Bicycle geometry with understeer, capped by available grip                     |
| Surfaces        | Different grip for asphalt, concrete and ground, dry to wet                    |
| Suspension      | **No.** The body follows the road surface                                      |
| Tyre slip       | **No.** The car cannot slide, spin or lock a wheel                             |
| Combined grip   | **No.** Braking does not reduce cornering grip                                 |
| Differential    | **No.** The spec records the type; the model ignores it                        |
| Collisions      | **No.** Barriers can be driven through                                         |

## Vehicles

Two generic specs with plausible values, not measurements of any product. Their behaviour differs only because the numbers do.

| Result (flat, dry) | Compact sedan | Double-cab pickup |
| ------------------ | ------------- | ----------------- |
| 0 to 100 km/h      | 10.6 s        | 11.8 s            |
| Top speed          | 199 km/h      | 183 km/h          |

## Tested

Rest, acceleration, top speed, braking distance, grip limits, wet braking, reverse, hills, load conservation, difference between vehicles, frozen state over unloaded ground, and a full 13 km lap by an automatic driver in both vehicles without leaving the road.

Vehicle visuals are separate from these specs; see the [vehicle asset pipeline](VEHICLE_ASSET_PIPELINE.md).

## v0.4 plan

1. Rigid body with four wheels, each with spring, damper, spin and its own surface sample.
2. A slip-based tyre model with load sensitivity and combined grip.
3. Engine, clutch, gearbox and differential as separate parts.
4. Collisions with barriers, vehicles and buildings. Compare Rapier and Jolt on accuracy, WASM size and cost.
5. Reference manoeuvres for each vehicle: braking, steady cornering, lane change, hill start.

A wheel-level model may need more than 120 steps per second. The clock already treats the rate as a setting.
