# Design

## Aim

One loop that explains itself: explore, fight, take the core, fly. Everything that didn't serve it was taken out, including the modes, menus and doors of an earlier version. The depth is in the bots. The story rides on this loop and adds no step to it.

## Planets

Space is a grid of cells, 9 km a side. A hash of the cell and the seed decides whether a planet is there, and a planet's whole character follows from it (`sim/universe.js`). Nothing is stored but the seed, so there is no edge.

Planets are true spheres, 700 to 1,080 m in radius. Height is a sum of gradient noise (Perlin 1985) evaluated on the sphere, so there are no seams or poles. Terraces make mesas and stamped bowls make craters. The ground is levelled around ruins.

Drawing uses a cube projected onto the sphere, with each face split into a quadtree of 20 by 20 squares (Ulrich 2002). Squares near the camera have facets a metre or two wide. A parent stays on show until its four children are ready, and skirts hide the joins. Building is limited to a few milliseconds a frame.

The planet you're nearest is always at the origin. When another becomes nearer, everything shifts to it. This keeps 32-bit positions exact however far you travel.

## Physics

Rapier, a rigid body engine written in Rust, moves everything loose (`sim/physics.js`). It has no idea of a planet, so gravity is applied by hand towards the middle. The ground it uses is the very triangles that are drawn, taken from the renderer in squares of about 27 m around whatever is moving. It loads while the title is on show, and the game runs without it if it can't.

People, bots and animals are moved by the fight's own rules, which keeps the controls tight and the trainer fast. They appear in the physics as solid shapes that push things but aren't pushed. Things that hit a bot hard enough hurt it.

The ship keeps its momentum. Air stops a sideways slide quickly, and space hardly does. A planet's pull falls with the square of distance, and speed along the nose gives lift.

## Nothing overlaps

- **Plants** (`sim/flora.js`): every candidate has a random rank and the room it needs. It grows only if nothing of higher rank is too close. The answer doesn't depend on the order in which places are visited.
- **Ruins** (`sim/place.js`): pieces are tested against each other as they are placed, and one that would cut into another is left out.
- **Bodies:** bots, animals and you are pushed apart every step, and off walls, trunks, rocks and the ship.
- **Feet:** aliens' legs are solved with two bones and a knee. A foot stays where it was planted until the body has moved on, then steps to the real ground. Bots walk at the pace they move and lean with the slope.
- **Camera:** it moves in when a wall, a hill or leaves come between.

The tests check each of the first three.

## Life

A planet's species follow from its seed (`sim/aliens.js`): a body plan, proportions, eyes, horns, back, tail, colours from the planet's own palette, and an attack. Hunters use the same rules and minds as bots, so a pack can be led by one that learns your habits.

## Story

You are the lost ship Exodus, and don't know it. As it broke apart it put a piece of itself in each core, told its bots to guard them, and woke up as a yellow robot. That one fact explains what the game already did: why cores make you stronger, why bots guard them, and why the ship can build you again.

`sim/story.js` holds every line and all the rules, and runs without a browser. `ui/radio.js` shows the lines and `render/rae.js` draws Rae.

- **It adds nothing to do.** The story moves when you take a core or land, which you do anyway. It has no choices, no new controls and no way to fail.
- **One thread.** Rae is on one planet at a time, marked in gold in the sky. It is always a planet you haven't seen, near, and no easier than where you are. After three of them you meet her. If you wander far, she moves to somewhere near you.
- **It keeps out of the way.** Lines are under 100 characters. None starts in a fight or over a title. A line you had hardly read comes back later, twice at most.
- **It notices you.** Falling, a first nest, a strange planet or the first flight each get one remark, once, and at least 45 seconds apart.
- **It doesn't end the game.** Afterwards Rae waits by your ship on every planet, and each ruin adds to the number of people awake.

What other games taught it: No Man's Sky leads you from planet to planet with one signal. Outer Wilds makes finding out the reward. Hades answers what you just did, including dying. Recordings in many games stop the action or repeat what you know, so these are three, short, and each tells you something new.

## Look

It should feel like the original game's station, out of doors: near-black skies, glossy dark metal, white wall panels, and red and blue light from opposite sides.

- **Models** (`render/kit.js`): the yellow robot, the machines and the station parts are the original's. Ruins are assembled from its wall panels, pipe columns, floor plates, crates and consoles, stretched to fit the solid shapes the fight uses.
- **Machines** (`render/bots.js`): four bodies, repainted by seed. The amber parts of the original textures take the colour of the bot's kind of mind. A beaten one breaks into its real parts.
- **Light** (`render/stage.js`): a pale sun with shadows, a strong colour from the other side, and the four nearest ruin lamps. Shiny things reflect a small dark hangar with a red strip and a blue strip.
- **Surfaces**: photographed rock, sand and snow, read from three sides so there are no seams. Flat ground can be wet and catches the lamps.

Each kind of planet has a hand-picked palette, shifted slightly per planet. Distant ground fades into the exact colour of the sky behind it, because both come from one function (`render/light.js`). The sun is nudged so that it is never below the horizon where you stand. Corners and the ground under things are darkened from the depth picture alone (ambient occlusion). If frames run late, the picture is drawn with fewer pixels.

## Fighting

`sim/battle.js` steps 60 times a second and knows nothing about drawing. The trainer, the tests and the browser all run it. The same seed and inputs always give the same fight.

Only three bots may shoot at once near the start, and a few more far away, so a large squad stays readable. Every shot has a warning first: a glow, a laser line for snipers, or a ring on the ground for mortars. A dash passes through shots.

## Minds

About twice a second a bot picks one of nine moves: advance, retreat, left, right, shoot, lead, guard, dash or leap. `sim/minds.js` holds the five ways to pick. When it leads a shot, it also has to guess where you'll be.

- **Rules.** A fixed order of checks.
- **Dice.** A Markov chain over moves, bent by temper and position. This is the idea the original project tested.
- **Memory.** A Markov chain of your habits: after each shot it records whether you kept going, stopped or doubled back, with old evidence fading. It aims at your likeliest answer. The habits last between sessions, on your device only.
- **Odds.** Each shot is a zero-sum game between where it aims and how you move, weighted by your habits and solved by regret matching (Hart and Mas-Colell 2000).
- **Learned.** A network with 27 inputs and layers of 48 and 32, trained by proximal policy optimisation (Schulman et al. 2017) on 6.7 million decisions against simulated players of many skills. The whole squad shares it, so it is rewarded a little for its partners' hits too.

In pairs against the same simulated player, learned bots deal about twice the damage of the others. They're rare near the start and more common far away.

## Balance

`training/balance.mjs` plays generated squads against a simulated player who aims late and badly. With two upgrades per level of danger, it wins about 95% of ruin fights at danger 0, 77% at danger 2 and about half at danger 6. These players don't use cover, so a person should do better.

## References

- Hart, S. and Mas-Colell, A. (2000). A simple adaptive procedure leading to correlated equilibrium. *Econometrica*.
- Perlin, K. (1985). An image synthesizer. *SIGGRAPH*.
- Schulman, J. et al. (2017). Proximal policy optimization algorithms. arXiv:1707.06347.
- Ulrich, T. (2002). Rendering massive terrains using chunked level of detail control. *SIGGRAPH course notes*.
