// What a ruin gives you. They stack without limit.
export const boons = [
  { id: "hp", name: "Thicker suit", text: "+25 health", do: (s) => { s.maxHp += 25; } }, { id: "shield", name: "Shield cell", text: "+20 shield", do: (s) => { s.maxShield += 20; } }, { id: "regen", name: "Quick charge", text: "Shield refills 50% faster", do: (s) => { s.regen *= 1.5; } },
  { id: "damage", name: "Hot rounds", text: "+20% damage", do: (s) => { s.damage *= 1.2; } }, { id: "rate", name: "Fast trigger", text: "+18% fire rate", do: (s) => { s.rate *= 1.18; } }, { id: "split", name: "Split shot", text: "One more bolt each time you fire", do: (s) => { s.shots++; s.rate *= 0.88; } },
  { id: "homing", name: "Homing rounds", text: "Shots bend toward bots", do: (s) => { s.homing += 1; } }, { id: "blast", name: "Blast rounds", text: "Shots explode", do: (s) => { s.blast += s.blast ? 0.8 : 1.8; } }, { id: "pierce", name: "Piercing rounds", text: "Shots go through one more bot", do: (s) => { s.pierce++; } },
  { id: "speed", name: "Light boots", text: "+10% running speed", do: (s) => { s.speed *= 1.1; } }, { id: "jet", name: "Bigger jetpack", text: "Fly 60% longer", do: (s) => { s.jetTime *= 1.6; } }, { id: "dash", name: "Dash coil", text: "Dash again 25% sooner", do: (s) => { s.dashEvery *= 0.75; } }, { id: "leech", name: "Repair rounds", text: "Hitting bots heals you", do: (s) => { s.leech += 0.03; } }
];
export const applyBoon = (stats, boon) => { boon.do(stats); return stats; };
export const boonById = Object.fromEntries(boons.map((b) => [b.id, b]));
