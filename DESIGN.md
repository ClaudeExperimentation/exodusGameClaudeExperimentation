# Design

This describes the game in `static/exodus/`. The original term project is unchanged and playable at `/classic`.

## Aim

A fighting game where each opponent is a different idea about how to make a decision, and where the story is about those ideas. The seven guardians run from fixed rules to a network taught by everyone who plays. The last one is the sum of what the player's earlier selves taught it.

## Shape

| Folder | Holds | Needs a browser |
| --- | --- | --- |
| `sim/` | The fight, 60 fixed steps a second, plus geometry and a seeded random generator | No |
| `world/` | The Drift: terrain, regions, sites and buildings, all from a seed | No |
| `ai/` | Seven opponents, the networks and the federated client | No |
| `story/` | Script, generated enemies, economy, modules, Vesper | No |
| `game/`, `render/`, `ui/`, `audio.js`, `voice.js` | Everything seen and heard | Yes |

The fight is a pure function of its state and two input words. The browser, the trainer, the tests and the opponents that search ahead all run the same `step()`. In the original game each tick was a request to the server, so network delay slowed the fight. Here the fight runs on the player's machine, and the server only does two optional jobs, combining federated updates and passing chat to a language model.

## The rule

Nothing in the world is chosen by clicking on a list. You walk through an arch to answer, to pick a difficulty, to spar or to end the story. You hold your hands on a thing to strip it, buy it, fit it or tune it. To scrap a guardian you pull it apart yourself, and to spare it you walk away. The exceptions are sound and display settings, remapping keys, and typing to Vesper.

Every written line is spoken. The recordings are stored under a hash of the speaker and the words, and a test fails if a line has none. The few sentences that contain your own numbers are read by the browser's voice.

## The Drift

The printers that made your body never stopped, so the wreck keeps growing. That is the story's reason for a world without an edge.

- **Ground.** Height is layered value noise with ridges, evaluated from the seed at any coordinate. Tiles of 48 metres are built as you approach and dropped behind you, so memory stays flat however far you go.
- **Country.** Six biomes blend by noise. Regions have names, and danger grows inward and away from the road.
- **Places.** Each 130 metre cell may hold one site. Wrecks are cut into rooms by binary space partition, joined by a spanning tree of doors plus a few loops, so every room can be reached.
- **Saving.** Only what you changed is saved, as a list of finished things. The rest is rebuilt from the seed.
- **The road.** Seven hulls lie inward along a lamp-lit road. You can ignore it.
- **Time.** Orbit radius falls exponentially with distance inward. It approaches the horizon and never arrives, and the clock follows it.

## Generated enemies

A seed picks a build, a temper, a mind and what the enemy carries. Its body is assembled from those choices, so a hammer arm means a slow, heavy fighter. It carries modules from the same list as yours, and you can take them off it afterwards. Tempers multiply the tactic weights of whichever mind it has. Smarter minds appear further in and make more deliberate mistakes, which keeps the difficulty even. In simulation on Standard, a stand-in player wins about 80% of fights at the edge and 60% at the bottom.

## Combat

Strikes beat grabs, grabs beat blocks, blocks beat strikes. On top of that sit a parry window, chains, launchers, air attacks, a guard meter and an overdrive burst that breaks combos.

Health has three layers. Shield recharges, armor and hull do not. Damage has three types, and each layer resists them differently. Dashes, heavies and abilities draw on a capacitor that recharges fastest when it is about a quarter full. The layers, that recharge curve, the CPU and power grid limits and the penalty for stacking similar modules are all borrowed from EVE Online.

## Opponents

Every opponent sees the player late, by 9 to 17 frames depending on difficulty, and most make deliberate slips on easier settings. Tab shows what the opponent is thinking.

| Guardian | Method |
| --- | --- |
| Scout | Fixed rules |
| Sentinel | Markov chain over its last move and the player's current one |
| Overseer | The same, plus counts of the player's habits that persist between fights |
| Arbiter | Rolls the simulator forward for each pair of options, then solves the resulting matrix game with regret matching+ [1, 2] |
| Revenant | A 56-64-48-15 network trained with PPO [3, 4] against itself, a pool of its past versions [5] and scripted opponents |
| Echo | A network fitted to the player's own fights, multiplied by the Revenant's policy so that it keeps the player's habits and drops their mistakes |
| Chorus | Predicts the player with the shared model, then rolls the simulator forward to pick a reply |

### Federated learning

The Chorus's model predicts a player's next action from the state of the fight. After each fight the browser trains a copy on what the player did, with a pull towards the shared weights [6]. That local copy is what the Echo uses. If the player has opted in, the browser also sends the difference, clipped and with noise added, and never the inputs.

The server clips each update again, discounts stale ones [7], and combines them with a coordinate-wise trimmed mean [8], so a few hostile updates cannot steer the result. This follows federated averaging [9] and its private variant [10].

**What it does not promise.** There is no formal privacy budget. The noise is small and the server does see individual updates. A deployment with real privacy requirements would need secure aggregation and an accounted budget.

**On Vercel** the model lives in a Postgres database, and the endpoint is open to the internet, so it has limits that the local server does not.

- Ten updates make a round, and one visitor can supply two of them. The trimmed mean discards two at each end, so a lone attacker is cut out entirely.
- A visitor can send 40 updates a day, and everyone together 5,000.
- The model can never move further from the shipped weights than half their own length.
- Visitors are told apart by a keyed hash of their address that changes every day. The address itself is never stored.

Someone with many addresses could still nudge the model within those bounds.

The shipped weights were pre-trained on simulated players, because there were no real ones.

## Story

The fleet has hidden beside a black hole called the Maw. Vesper, the ship's voice, prints the Exile again after each death. The player is body 7,041.

- Losing is part of the story. Each defeat raises the body count, and the guardian keeps the damage.
- Each guardian can be scrapped for its module or spared. Spared guardians turn up at the end.
- There are four endings. One needs mercy and forgiveness.
- The clocks are real. Outside time is computed from each ship's orbit.

## Physics and rendering

**Black hole.** Each pixel integrates a light path through curved space around a non-spinning black hole, in the units and spirit of [11]. The disc has a thin-disc temperature profile [12], Doppler shift and beaming. The picture leaves out frame dragging, while the clocks assume a spinning hole, so the two do not strictly match.

**Clocks.** Time dilation uses the circular equatorial orbit formula for a spinning black hole [13], with spin 1 - 10⁻¹². A day aboard the Exodus is about 2.6 years outside.

**Sky.** Over the Drift the same ray march is painted onto a dome a strip at a time and cross-faded, so the disc keeps turning without costing a full frame. The hole looms larger as you go in, and metal reflects it.

**World.** Physically based materials, a fixed pool of lights that moves to the nearest lamps, ambient occlusion [14] on the highest setting, and bloom. In a fight, anything between the camera and the fighters is cut away. Quality steps down by itself on slow machines.

## Geometry

Things that shatter break into Voronoi cells, cut by half-space clipping. The pieces fill the original exactly.

## Vesper

Vesper answers with lines written for her, chosen by TF-IDF similarity and gated by how far the player has got, so she cannot spoil the story. If the browser has a built-in language model, or the server is pointed at one, that model writes the reply instead with the retrieved lines as its facts. The coaching advice is computed from the player's fights and never needs a model.

## References

1. Zinkevich, Johanson, Bowling and Piccione. Regret Minimization in Games with Incomplete Information. NeurIPS 2007.
2. Tammelin. Solving Large Imperfect Information Games Using CFR+. 2014.
3. Schulman et al. Proximal Policy Optimization Algorithms. 2017.
4. Schulman et al. High-Dimensional Continuous Control Using Generalized Advantage Estimation. 2015.
5. Vinyals et al. Grandmaster level in StarCraft II using multi-agent reinforcement learning. Nature, 2019.
6. Li et al. Federated Optimization in Heterogeneous Networks. 2018.
7. Nguyen et al. Federated Learning with Buffered Asynchronous Aggregation. AISTATS 2022.
8. Yin, Chen, Ramchandran and Bartlett. Byzantine-Robust Distributed Learning. ICML 2018.
9. McMahan et al. Communication-Efficient Learning of Deep Networks from Decentralized Data. AISTATS 2017.
10. McMahan et al. Learning Differentially Private Recurrent Language Models. ICLR 2018.
11. James, von Tunzelmann, Franklin and Thorne. Gravitational lensing by spinning black holes in astrophysics, and in the movie Interstellar. 2015.
12. Shakura and Sunyaev. Black holes in binary systems. 1973.
13. Bardeen, Press and Teukolsky. Rotating Black Holes. 1972.
14. Jimenez et al. Practical Real-Time Strategies for Accurate Indirect Occlusion. 2016.
