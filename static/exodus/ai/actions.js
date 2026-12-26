// The fifteen macro-actions every policy chooses between, one choice each
// DECISION frames. People's inputs are labelled with the same set.
import { IN, MOVES } from "../sim/data.js";
import { canAct, specialReady } from "../sim/world.js";

export const DECISION = 6;
export const ACTIONS = [
  "idle", "forward", "back", "jumpForward", "jumpBack", "block", "light", "heavy",
  "grab", "riser", "dashForward", "dashBack", "special1", "special2", "overdrive"
];
export const A = Object.fromEntries(ACTIONS.map((name, i) => [name, i]));
export const N_ACTIONS = ACTIONS.length;

const FORWARD = -1, BACK = -2;
const TABLE = [
  [0, 0], [0, FORWARD], [0, BACK], [IN.UP, FORWARD], [IN.UP, BACK], [IN.BLOCK, 0],
  [IN.LIGHT, 0], [IN.HEAVY, 0], [IN.GRAB, 0], [IN.BLOCK | IN.HEAVY, 0],
  [IN.DASH, FORWARD], [IN.DASH, BACK], [IN.SP1, 0], [IN.SP2, 0], [IN.OVER, 0]
];
const HELD = IN.BLOCK;

// Buttons for `action`, `tick` frames after it was chosen. Presses last four
// frames and are then released, so repeating an action presses it again.
export function actionInput(action, tick, me, opponent) {
  const [buttons, move] = TABLE[action];
  let input = tick < 4 ? buttons : buttons & HELD;
  if (move && (tick < 5 || !buttons)) {
    const toward = opponent.x >= me.x ? IN.RIGHT : IN.LEFT;
    const away = toward === IN.RIGHT ? IN.LEFT : IN.RIGHT;
    input |= move === FORWARD ? toward : away;
  }
  return input;
}

// Writes 1 for each action that would do something right now, 0 otherwise.
export function actionMask(f, out = new Uint8Array(N_ACTIONS)) {
  out.fill(0);
  out[A.idle] = 1;
  out[A.block] = 1;
  if (f.over >= 100 && f.state !== "down") out[A.overdrive] = 1;
  const dash = f.cap >= f.stats.dashCost;
  if (canAct(f)) {
    out[A.forward] = out[A.back] = out[A.light] = out[A.heavy] = 1;
    if (dash) out[A.dashForward] = out[A.dashBack] = 1;
    if (f.y <= 0) {
      out[A.jumpForward] = out[A.jumpBack] = out[A.grab] = out[A.riser] = 1;
      if (specialReady(f, 1)) out[A.special1] = 1;
      if (specialReady(f, 2)) out[A.special2] = 1;
    }
  } else if (f.state === "attack" && f.contact) {
    const move = MOVES[f.move];
    if (move.next) out[A.light] = out[A.heavy] = out[A.riser] = 1;
    if (f.move === "R") out[A.jumpForward] = 1;
    if (dash) out[A.dashForward] = out[A.dashBack] = 1;
    if (!move.special && !move.grab && f.y <= 0) {
      if (specialReady(f, 1)) out[A.special1] = 1;
      if (specialReady(f, 2)) out[A.special2] = 1;
    }
  }
  return out;
}

// Reads one decision window of raw input back into a macro-action.
export function labelWindow(pressed, held, me, opponent) {
  if (pressed & IN.OVER) return A.overdrive;
  if (pressed & IN.SP1) return A.special1;
  if (pressed & IN.SP2) return A.special2;
  const dir = (held & IN.RIGHT ? 1 : 0) - (held & IN.LEFT ? 1 : 0);
  const forward = dir * (opponent.x >= me.x ? 1 : -1);
  if (pressed & IN.DASH) return forward < 0 ? A.dashBack : A.dashForward;
  if (pressed & IN.GRAB) return A.grab;
  if (pressed & IN.HEAVY) return held & IN.BLOCK ? A.riser : A.heavy;
  if (pressed & IN.LIGHT) return A.light;
  if (pressed & IN.UP) return forward < 0 ? A.jumpBack : A.jumpForward;
  if (held & IN.BLOCK) return A.block;
  return forward > 0 ? A.forward : forward < 0 ? A.back : A.idle;
}
