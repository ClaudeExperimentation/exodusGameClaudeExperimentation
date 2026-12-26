# EXODUS

Forty-one thousand people are asleep on seven ships beside a black hole. You are body 7,041, printed to go down and wake them. Seven guardians stand in the way, and each one thinks differently.

EXODUS is an open world with a story and a fighting game inside it. There are no menus to click. You pick a path by walking down it, answer by walking through a door, and take things apart with your hands. It began as a term project for CMU's 15-112 that tested how far Markov chains could go as opponents. That version is still here, at `/classic`, and can be [played online](https://nexus-web-delta-wheat.vercel.app/arcade).

## The guardians

| Hull | Guardian | How it decides |
| --- | --- | --- |
| Lantern | Scout | Fixed rules |
| Halcyon | Sentinel | Markov chain |
| Meridian | Overseer | Markov chain that learns your habits and remembers them |
| Assize | Arbiter | Solves each exchange as a zero-sum game |
| Crucible | Revenant | Neural network trained by self-play |
| Glass | Echo | Neural network fitted to how you fight |
| Exodus | Chorus | Predicts you with a model shared by all players, then searches ahead |

Press Tab in a fight to see what your opponent is thinking.

## Features

- **An endless world.** The Drift is generated from a seed as you walk, in every direction, with six kinds of country, wrecks with rooms to search, traders, relays, gates and giant hulks on the horizon
- **Generated enemies.** Every guard gets its own body, name, abilities, way of thinking and temper. The seven guardians keep their minds and their part in the story, and get a new build each journey
- **Everything is voiced.** 398 recorded lines cover the story, the logs, the hints and every module
- **Hands-on salvage.** Look at a part, hold, and pull it off. What an enemy used on you, you can take and fit
- Fights that start where you stand, with no loading or scene change. Walk up behind a guard for a free opening, or push at the edge of the ring to get away
- Seven chapters, twelve logs to find, four endings, and a world that stays open afterwards
- Clocks that run slower the further in you go
- Fitting in the style of EVE Online, with CPU, power grid, damage types and three health layers
- Vesper, who you can talk to out loud, and who coaches you from your own statistics
- Sparring against any guardian, training mode, and two players on one keyboard
- A ray-marched black hole, physically based lighting, and music and sound generated in the browser
- Three difficulties, remappable keys, touch controls, and a setting that reduces camera shake and flashes

## Controls

| Out in the Drift | |
| --- | --- |
| W A S D, mouse | Walk and look |
| Shift | Run, faster the longer you keep it up |
| Space | Jump, again in the air for a boost, hold to float |
| E or mouse button, held | Work on whatever you're looking at |
| V, held | Talk to Vesper. T types instead |
| M, F, Esc | Map, skip a line, settings |

| In a fight | | | |
| --- | --- | --- | --- |
| A / D | Move | L | Grab, beats blocking |
| W | Jump | Shift | Dash |
| S | Block, or parry if pressed just before a hit | U / I | Abilities |
| J | Light, tap for a combo | O | Overdrive |
| K | Heavy, hold back for a launcher | Tab | Read its mind |

## Run it locally

Requires Python 3 and Flask.

```bash
pip install -r requirements.txt
python main.py
```

Then open http://127.0.0.1:5000.

The game also runs from any static file host that serves the `static` folder. Without the Flask server, the Chorus does not learn from other players and there is no server chat model.

| Variable | Purpose |
| --- | --- |
| `EXODUS_LLM_URL` | Optional. The base URL of an OpenAI-compatible server, for example `http://localhost:11434/v1` for Ollama, that writes Vesper's replies. |
| `EXODUS_LLM_MODEL`, `EXODUS_LLM_KEY` | Optional. The model name and key for it. |
| `EXODUS_FED_STATE` | Where the shared model is saved. The default is `instance/chorus.json`. |
| `EXODUS_DEMO` | `1` turns on level select in the original game, at `/classic?demo=1`. |

**Sharing is off unless the player turns it on.** When it is on, the browser sends small, clipped, noised changes to a network after each fight. It never sends inputs. [DESIGN.md](DESIGN.md) says what this does and does not protect.

## Host it on Vercel

Import this repository at https://vercel.com/new and deploy. `vercel.json` holds all the settings. Vercel serves the new game as static files, and every later push to `main` updates it.

This hosts the campaign, sparring and Vesper's written replies. It does not host the original game or a server chat model, which need `main.py`.

To let the Chorus learn from everyone, connect a Neon Postgres database to the project with the variable prefix `CHORUS`, so that `CHORUS_DATABASE_URL` is set, and deploy again. The tables are created on first use. Without a database the Chorus keeps the weights it shipped with, and the option to teach it is turned off.

## Tests

Python 3 and Node 20 or later. No packages beyond Flask.

```bash
python -m tests.tests
```

```bash
python -m tests.test_services
```

```bash
node --test tests/engine.test.mjs
```

The shared model on Vercel has its own test. It needs Postgres installed and `pip install "psycopg[binary]"`.

```bash
python -m tests.test_shared_chorus
```

## Train the opponents

The trained networks are included. To rebuild them, give minutes and worker threads:

```bash
node training/train_rl.mjs 28 3
```

```bash
node training/train_federated.mjs
```

```bash
node training/balance.mjs
```

The last one reports how often simulated players beat each guardian. Add `60 standard wild` to try generated enemies instead.

If you change any written line, record it again. This needs Python with `kokoro-onnx`, the Kokoro model files, and ffmpeg. Only new lines are recorded.

```bash
python training/record_voices.py path/to/kokoro
```

## How it's built

- **New game:** `static/exodus/`, plain JavaScript modules with no build step. [DESIGN.md](DESIGN.md) explains the design and lists the papers behind it.
- **Server:** `main.py`, with `federated.py` and `chat.py`. On Vercel, `api/fed/` and `shared_chorus.py` take its place for the shared model.
- **Original game:** `game.py`, `fighter.py`, `combat.py`, `enemies/`, and the files directly in `static/`.

## Credits

3D models and textures are from Quaternius's Modular Sci-Fi MegaKit, Sci-Fi Essentials Kit and Ultimate Space Kit (CC0). The player character is RobotExpressive by Tomás Laulhé, modified by Don McCurdy, from the three.js examples (CC0). Sources and references are listed in [citations](citations) and [static/assets/exemptions](static/assets/exemptions).

three.js is included under the MIT licence. The Orbitron and Rajdhani typefaces are under the SIL Open Font License. The Arbiter, Revenant, Chorus and husk bodies, the generated guards, the world, the music and the sound effects are made by code in this repository. The voices were recorded with Kokoro-82M (Apache 2.0).
