// Loadouts. The minds are in ai/policies.js. This is only what they carry.
import { baseStats } from "../sim/data.js";
const R = (shield, armor, hull) => ({ shield, armor, hull });
export const ENEMIES = {
  scout: { shield: 15, armor: 35, hull: 45, speed: 3.1, damage: 0.6, type: 2, sp1: "lance", mind: "Deterministic rules", tag: "The same situation always gets the same answer." },
  sentinel: { shield: 50, armor: 35, hull: 50, speed: 3.5, damage: 0.85, type: 0, sp1: "lance", sp2: "emp", mind: "Markov chain", tag: "Loaded dice, conditioned on its last move and your current one." },
  overseer: { shield: 45, armor: 60, hull: 60, speed: 3.6, damage: 0.95, type: 2, sp1: "swarm", sp2: "ward", mind: "Adaptive Markov chain", tag: "Counts your habits and leans toward the counter. It remembers past fights." },
  arbiter: { shield: 50, armor: 85, hull: 65, speed: 3.3, damage: 1, type: 1, sp1: "well", sp2: "emp", mind: "Regret-matching equilibrium", tag: "Solves each exchange as a zero-sum game and plays the mixed strategy." },
  revenant: { shield: 40, armor: 55, hull: 75, speed: 4, damage: 0.95, type: 2, sp1: "blink", sp2: "lance", mind: "Reinforcement learning", tag: "Learned by self-play. Nobody told it how to fight." },
  echo: { shield: 55, armor: 60, hull: 65, speed: 3.8, damage: 1.05, type: 2, sp1: "lance", sp2: "blink", mind: "Behaviour cloning", tag: "A network fitted to your own fights, corrected by the Revenant's." },
  chorus: { shield: 85, armor: 75, hull: 80, speed: 3.8, damage: 1, type: 1, sp1: "swarm", sp2: "well", mind: "Federated model + search", tag: "Predicts you from every player's habits, then searches half a second ahead." },
  husk: { shield: 20, armor: 40, hull: 45, speed: 3.4, damage: 0.8, type: 2, sp1: null, sp2: null, mind: "Markov chain", tag: "Salvage that never stopped working." }
};
// How far a difficulty's mistakes are scaled for each mind. The learned and
// searching ones are far stronger than a person, so they get more of them.
const EASE = { sentinel: 2.7, overseer: 1.6, arbiter: 2.5, revenant: 2.7, echo: 2.7, chorus: 3.3 };
export const softness = (id) => EASE[id] ?? 1;
export function enemyStats(id, difficulty, depth = 0) {
  const e = ENEMIES[id], s = { ...baseStats() };
  const grow = id === "husk" ? 1 + depth * 0.09 : 1;
  for (const k of ["shield", "armor", "hull"]) s[k] = Math.round(e[k] * difficulty.hp * grow);
  s.speed = e.speed; s.damage = e.damage * difficulty.enemy * (id === "husk" ? 1 + depth * 0.05 : 1); s.type = e.type; s.sp1 = e.sp1; s.sp2 = e.sp2;
  return s;
}
