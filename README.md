# CIRRUS

**CIRRUS** is a low-level flight sim over the Elk Highlands: a light aircraft, a coast, a ridge line,
a runway on a plateau and four sorties to fly — a nine-ring survey run down the valley, a five-gate
canyon dash under the ridge, an approach and landing on runway 36, and free flight. It is drawn with
plain canvas 2D and its own little 3D renderer: a seeded heightmap projected as depth-sorted cells,
a chase or cockpit camera, a flight model where throttle and pitch trade height for speed, and a HUD
with a heading tape, a pitch ladder on the real horizon, lit instruments and every warning that
matters.

No build step, no dependencies, no network calls: `game/` is plain static files a browser loads.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. W and S pitch, A and D roll, Q and E work the rudder, Shift and
Control set the throttle (the mouse wheel trims it), V swaps between the chase and cockpit views,
Space brakes on the ground, R restarts the sortie and 1-4 pick one.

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
| `game/src/logo.js` | The mark (a ring and an aircraft) and the title lockup |
| `game/src/audio.js` | Wind and propeller loops from `game/audio/`, and event tones from oscillators |
| `game/src/game.js` | Sorties, ring judging, clock, debrief, title screen |
| `screenshots/` | Five frames of the game, the first one the cover |

## Sound

Two recordings and nothing else. Both are loops, both are mixed by the code as you fly.

| File | What it is | Credit |
| --- | --- | --- |
| `game/audio/wind.mp3` | Wind, cut to an 11 s seamless loop | [Icy Heights](https://opengameart.org/content/icy-heights) by Écrivain, CC0 |
| `game/audio/prop.mp3` | Light aircraft propeller | [Airplane Prop Loop](https://opengameart.org/content/airplane-prop-loop) by AntumDeluge, from a recording by jakobthiesen, CC BY 3.0 |

If a file does not load, `audio.js` falls back to filtered noise, so the game is never silent.

## Made with Freebuff

CIRRUS was built by describing it in a sentence: Freebuff writes the code, previews it in the browser
and deploys it. The invite chip on the title screen and the debrief is that same door — every new
account opened from it starts a fresh build of its own.

**[Create your free Freebuff account →](https://freebuff.com/?ref=ref-aaf1172c-5120-48f1-9aa6-f4b65f22457f&via=rewards_link)**

Free, in the browser, no API key.
