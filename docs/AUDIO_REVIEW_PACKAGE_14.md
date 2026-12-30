# Audio review, package 14

**Nobody has listened to this yet.** The author is an AI without ears. The sound was checked by calculation (loudness, pitch, spectrum) and by measuring that Chrome really plays it. Whether it sounds like a car in Bangkok is for the owner to judge, with the [checklist](#listening-checklist) below. No independent audio review has taken place.

## What was there before

One synthesised loop for the engine (three tones that followed the engine speed), noise for tyres, wind, rain and brakes, and one volume. Traffic and city were silent.

## Architecture

| File                         | Task                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------- |
| `src/audio/engineSynth.ts`   | The engine, worked out sample by sample. Plain arithmetic, so tests can run it        |
| `src/audio/engineWorklet.ts` | Runs that engine on the browser's sound thread                                        |
| `src/audio/mixer.ts`         | Five volumes, mute, the closed cabin, the echo below decks, the computed noise        |
| `src/audio/trafficVoices.ts` | Vehicles around the player, each heard from where it is                               |
| `src/audio/carAudio.ts`      | Brings it together once per picture: tyres, wind, brakes, weather, city, small sounds |

Sound starts with the first click, as browsers demand. While the game is paused it is silent. Closing the game stops every source.

## Engine

- Every cylinder fires in its turn. The pulses run through an exhaust pipe with echoes and a silencer that opens with speed and load.
- The voice of each vehicle follows from its technical data: the pickup is a four-cylinder turbo diesel, the sedan a four-cylinder petrol engine, the coupé a six-cylinder turbo.
- **Idle**: cylinders burn unevenly, which gives a beat. The diesel knocks.
- **Accelerating and high load**: louder, sharper, with intake noise. Turbochargers take about a second to spin up and whistle quietly.
- **Off the pedal**: the engine speed stays and the pressure goes; the sound turns dull and quiet.
- **Changing gear**: the engine lets go for the shift time of the gearbox, with a dull knock, and a short hiss on turbo engines.
- **At the limiter**: the injection cuts.
- Browsers without audio worklets get the three plain tones of before.

## The rest of the car

| Sound            | Follows                                                                       |
| ---------------- | ----------------------------------------------------------------------------- |
| Tyres            | Speed; two layers, a rumble and the roar of the tread; quieter in the wet     |
| Deck joints      | Two knocks for each joint, one per axle, at the places where joints are drawn |
| Wind             | Speed                                                                         |
| Sliding tyres    | Tyre slip from the physics; softer in the wet                                 |
| Brakes           | Brake force and speed; a faint squeal just before standing still              |
| Spray            | Water on the road and speed                                                   |
| Wiper, indicator | The strokes that are drawn; the indicator lamp                                |
| Collision        | Impact speed from the physics                                                 |

In the cockpit, everything outside loses its high notes, and rain drums on the roof.

## City and weather

- A low roar of the city from left and right, quieter late at night, a little stronger up on the decks.
- Wind in gusts, stronger with height above the ground.
- Now and then a horn or a motorcycle far off. Insects at night near the ground.
- Rain on the road and on the roof. Below a deck it almost stops.
- Below decks and in the underpass, engine and traffic echo from the concrete.

## Traffic in space

- 3, 6 or 10 vehicles are heard at once on low, medium and high: the loudest at the listener's ear. The choice holds on to those already heard, so voices do not jump.
- Each has tyres and an engine of its class. Lorries and buses growl, motorcycles buzz.
- Position, distance and passing pitch (Doppler) follow the real movements of car and camera. On high, headphones also tell front from back.
- A vehicle fades out over the last 35 m of its 130 m, and in 0.14 s when it is taken away. Voices are reused, never added.

## Volumes

Settings, or the pause menu: **Sound** on or muted, **Master volume**, **Your car**, **City and weather**, **Traffic**, **Effects**. Key **M** mutes. All are kept between visits.

## Origin

Everything is computed while the game runs. There is no sound file in the repository: no recording, no library, no music, nothing from another game.

## Browser limits

- No sound before the first click or key.
- Firefox and Safari were not tried. The code has a path for Firefox's older listener and for browsers without worklets.
- In a hidden tab, browsers slow the game down; the sound then stays at its last state until the tab returns.
- Bluetooth headphones add a delay that the game cannot see.

## What was measured

| Check                                                    | Result                                                      |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| Strongest note at 40% and 80% of the engine speed        | The firing frequency, at least four times its surroundings  |
| Loudness, full load against off the pedal, at 60% speed  | At least 1.4 times, for all three vehicles                  |
| Clipping                                                 | None                                                        |
| Processor time for the engine                            | 0.8 to 1.7% of one core of the build machine                |
| Chrome plays it, mute silences it, unmute brings it back | Measured at the output in a browser test                    |
| Sources after 200 changes of vehicles nearby             | Unchanged, apart from distant sounds that end by themselves |
| Sources after closing                                    | All stopped, sound device closed                            |

## Known issues

- The balance between engine, road, wind and city was set by calculation. **Expect to adjust it.**
- Engines of other vehicles are simple tones; up close they will sound synthetic.
- No starter, no door, no driver's own horn, no voices of people, no sirens, no trains.
- Buildings do not block sound, and echo knows only "covered" and "open".
- The underpass uses the same echo as the space below a deck.

## Listening checklist

Use headphones, Chrome, high quality, master volume 70%. Write what sounds wrong next to each point.

- [ ] Pickup standing: does it idle like a diesel, without a hum that tires the ear?
- [ ] Full throttle from standstill to 100 km/h: does the sound rise with the speed, and are the gear changes heard?
- [ ] Release the pedal at 100 km/h: does the engine go quiet while the road stays?
- [ ] Change to the sedan and the coupé: are three engines recognisable?
- [ ] 100 km/h on the expressway: do you hear joints in pairs? Is the wind too loud or too soft?
- [ ] Brake hard to a stop, then slide in a bend.
- [ ] Stand on the hard shoulder: do cars pass from one side to the other, with falling pitch?
- [ ] Rain: from outside, in the cockpit, then below a deck.
- [ ] Switch between cockpit and outside view.
- [ ] Free camera down to a street (developer panel): motorcycles, city roar, night insects.
- [ ] Night, 23:00: is the city quieter?
- [ ] Each of the five volumes at 0 and at 100%, then M twice.
- [ ] Ten minutes of driving: does anything click, repeat noticeably, or annoy?
