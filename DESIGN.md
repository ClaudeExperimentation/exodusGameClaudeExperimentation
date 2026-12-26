# Design

## Aim

One loop that explains itself: explore, fight, take the core, fly. Everything that didn't serve it was taken out, including the story, modes, menus and doors of the earlier version. The depth is in the bots.

## Planets

Space is a grid of cells, 9 km a side. A hash of the cell and the seed decides whether a planet is there, and a planet's whole character follows from it (`sim/universe.js`). Nothing is stored but the seed, so there is no edge.

Planets are true spheres, 700 to 1,080 m in radius. Height is a sum of gradient noise (Perlin 1985) evaluated on the sphere, so there are no seams or poles. Terraces make mesas and stamped bowls make craters. The ground is levelled around ruins.

Drawing uses a cube projected onto the sphere, with each face split into a quadtree of 20 by 20 squares (Ulrich 2002). Squares near the camera have facets a metre or two wide. A parent stays on show until its four children are ready, and skirts hide the joins. Building is limited to a few milliseconds a frame.

The planet you're nearest is always at the origin. When another becomes nearer, everything shifts to it. This keeps 32-bit positions exact however far you travel.

## Look

Flat facets, few colours, clear light. Each kind of planet has a hand-picked palette, shifted slightly per planet. Distant ground fades into the exact colour of the sky behind it, because both come from one function (`render/light.js`). The sun is nudged so that it is never below the horizon where you stand. If frames run late, the picture is drawn with fewer pixels.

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
