# EXODUS

Explore endless planets, search their ruins and nests, fight bots and aliens, and fly on.

**[Play it in your browser](https://exodus-game-nu.vercel.app)**. There is nothing to install.

You land on a planet. Beams of light mark its ruins and nests. Each is guarded, and holds a power core that improves your gear and fuels the ship. Take off, point at any planet in the sky, and go. There is no loading, no menu and no end.

You wake up remembering nothing, and someone called Rae is calling on the radio. Take cores, follow her gold mark from planet to planet, and find out what happened. You can wander off whenever you like, and the story waits. It can be text only, or off, from the pause menu.

EXODUS began as a term project for CMU's 15-112 that tested how far Markov chains could go as opponents. That version is still here, at `/classic`.

## Controls

| | On foot | In the ship |
| --- | --- | --- |
| W A S D | Move | Faster, slower, turn |
| Mouse | Look and shoot | Steer |
| Space | Jump, hold for the jetpack | |
| Shift | Dash, shots pass through you | Boost |
| E | Board the ship | Land |

Phones and tablets get a thumb stick and buttons, and shoot by themselves when the cross is on a bot.

## What's in it

- **Endless planets.** Nine kinds, from meadows to lava fields, each with its own size, colours, plants, seas and gravity. You can walk all the way round one.
- **Planets with a twist.** Some have low or heavy gravity, giant plants, meteor showers, endless night, or far more life.
- **Ruins** in six layouts, from stone rings to roofed temples, with walls to hide behind and crates to climb.
- **Aliens.** Every living planet has four species of its own, grown from its seed. Grazers wander in herds and run from you. Hunters roam in packs and guard nests, some with a queen.
- **Real physics.** Crates, barrels, stones, falling trees and the pieces of beaten bots have weight, friction and spin. Barrels explode and set each other off. Your ship has momentum, and planets pull on it.
- **Bots built from parts.** Five bodies, five ways of moving, seven weapons, six special parts and four tempers. They come in squads, and some squads have a captain.
- **Five kinds of mind**, shared by bots and hunters. The eye shows which one it is.

| Eye | Mind |
| --- | --- |
| Amber | Follows fixed rules |
| Blue | Rolls dice, using a Markov chain |
| Green | Learns whether you keep going, stop or double back, and aims there |
| Purple | Solves each shot as a game of bluff |
| Red | A neural network that taught itself to fight |

- **A story** told in short radio calls while you play. It never stops the game, never talks over a fight, and works in every universe.
- **Thirteen upgrades** that stack without limit.
- Danger rises with distance from where you started. If you're shot down you wake at the ship and keep everything.

## Run it locally

Requires Python 3 and Flask.

```bash
pip install -r requirements.txt
python main.py
```

Then open http://127.0.0.1:5000. Any static file host that serves the `static` folder works too.

## Host it on Vercel

Import this repository at https://vercel.com/new and deploy. `vercel.json` holds all the settings, and every later push to `main` updates the site. The original game needs `main.py`, so it isn't hosted there.

## Tests

Python 3 and Node 20 or later. No packages beyond Flask.

```bash
node --test tests/engine.test.mjs
```

```bash
python -m tests.tests
```

```bash
python -m tests.test_services
```

## Train and balance the bots

The trained network is included. To rebuild it, give minutes and worker threads:

```bash
node training/train_rl.mjs 9 3
```

To see how often simulated players win at each level of danger:

```bash
node training/balance.mjs
```

## How it's built

- **The game:** `static/exodus/`, plain JavaScript modules with no build step. `sim/` holds the rules and runs without a browser. `render/` draws. `game.js` ties them together. [DESIGN.md](DESIGN.md) explains the choices.
- **Server:** `main.py` serves the files.
- **Shared model:** `federated.py`, `shared_chorus.py` and `api/fed/` are a federated learning service from an earlier version. It still runs and has tests (`python -m tests.test_shared_chorus`), but this version of the game doesn't use it and sends nothing.
- **Original game:** `game.py`, `fighter.py`, `combat.py`, `enemies/`, and the files directly in `static/`.

## Credits

The yellow robot, Rae, the machines and the station parts are the original game's own models. The ship, rifle, tanks and antennas are from other Quaternius kits, and the ground surfaces are photographs from Poly Haven. All are CC0, and [static/exodus/assets/CREDITS.md](static/exodus/assets/CREDITS.md) lists them. Models in the original game are from Quaternius's kits and RobotExpressive by Tomás Laulhé, modified by Don McCurdy (CC0). Sources are listed in [citations](citations) and [static/assets/exemptions](static/assets/exemptions).

three.js is included under the MIT licence, and the Rapier physics engine under the Apache 2.0 licence. The Orbitron and Rajdhani typefaces are under the SIL Open Font License. The planets, plants, aliens, ruins, bots, ship, music and sound effects are made by code in this repository.
