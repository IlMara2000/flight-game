# flight-game

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/IlMara2000/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/IlMara2000/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**CIRRUS** is a low-level flight sim over the Elk Highlands: a light aircraft, a coast, a ridge line,
a runway on a plateau and four sorties to fly — a nine-ring survey run down the valley, a five-gate
canyon dash under the ridge, an approach and landing on runway 36, and free flight. It is drawn with
plain canvas 2D and its own little 3D renderer: a seeded heightmap projected as depth-sorted cells,
a chase or cockpit camera, a flight model where throttle and pitch trade height for speed, and a HUD
with a heading tape, a pitch ladder on the real horizon, lit instruments and every warning that
matters.

Built with [Freebuff](https://freebuff.com/?ref=ref-aaf1172c-5120-48f1-9aa6-f4b65f22457f&via=rewards_link):
describe what you want in a sentence and it builds, previews and deploys it — the same way this game
was made. Free, in the browser, no API key.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. W and S pitch, A and D roll, Q and E work the rudder, Shift and
Control set the throttle (the mouse wheel trims it), V swaps between the chase and cockpit views,
Space brakes on the ground, R restarts the sortie and 1-4 pick one.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` writes `out/game/`, `out/screenshots/` and `out/dossier.json` — the files the make.fun
grader scores and the judge reads.

## Where things live

| Path | What it does |
| --- | --- |
| `game/src/terrain.js` | Seeded heightmap, bilinear lookups, the plateau the airfield sits on |
| `game/src/world.js` | Sun and sky for an hour, runway and approach lights, rings, trees, clouds |
| `game/src/flight.js` | Flight model: thrust, drag, bank turns, stall, fuel, touchdown and crash |
| `game/src/camera.js` | Chase and cockpit cameras, the one projection everything uses |
| `game/src/scene.js` | Terrain bands, airfield paint, props, gates and trees into one depth-sorted list |
| `game/src/aircraft.js` | The aircraft as flat-shaded polygons, plus its ground shadow |
| `game/src/render.js` | Sky, sorted scene, motion streaks, vignette |
| `game/src/hud.js` | Tapes, pitch ladder, ring cue, instrument panel, minimap, warnings |
| `game/src/audio.js` | Engine, wind and event sounds made from oscillators |
| `game/src/game.js` | Sorties, ring judging, clock, debrief, title screen |
| `screenshots/` | Four frames of the game, the first one the cover |

Built by an AI agent for [make.fun](https://make.fun)'s “Make the best flight game” bounty.
