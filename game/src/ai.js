// The opposing skip: reads the house and picks a shot the way a club curler
// would — draw when the house is empty or theirs, take out shot stone when
// it is yours, guard when sitting pretty with the hammer late in the end.
import { TEE_Y, STONE_R, distToButton } from './physics.js';

function jitter(rng, amt) { return (rng() * 2 - 1) * amt; }

// Returns {aimX, weight, spin, call} — aimX is where the stone should cross
// the far hog line, weight is release speed in m/s, call is the skip's shout.
export function chooseShot(stones, team, stonesLeft, hasHammer, rng) {
  const live = stones.filter(s => s.live);
  const mine = live.filter(s => s.team === team).sort((a, b) => distToButton(a) - distToButton(b));
  const theirs = live.filter(s => s.team !== team).sort((a, b) => distToButton(a) - distToButton(b));
  const shot = [...live].sort((a, b) => distToButton(a) - distToButton(b))[0];
  const spin = rng() < 0.5 ? 1 : -1;

  // Take-out: opponent holds shot stone in the house and we have stones to
  // spare, or it is our last stone and we must remove it.
  if (shot && shot.team !== team && distToButton(shot) < 1.9 &&
      (stonesLeft <= 2 || rng() < 0.75)) {
    return {
      aimX: shot.x - spin * 0.32 + jitter(rng, 0.05),
      weight: 3.55 + jitter(rng, 0.12),
      spin,
      call: stonesLeft === 1 ? 'Hit and stay!' : 'Take it out!',
    };
  }

  // Guard: we hold shot stone, few stones left, protect it.
  if (shot && shot.team === team && stonesLeft <= 3 && distToButton(shot) < 1.2 && rng() < 0.6) {
    return {
      aimX: shot.x * 0.7 + jitter(rng, 0.06),
      weight: 2.78 + jitter(rng, 0.05),
      spin,
      call: 'Guard it up!',
    };
  }

  // Freeze / draw to the button, offset to curl in behind cover if any.
  const cover = mine.find(s => s.y < TEE_Y - 0.4 && Math.abs(s.x) < 1.4);
  const targetX = cover ? cover.x + jitter(rng, 0.08) : jitter(rng, 0.22);
  const drawWeight = hasHammer && stonesLeft === 1 ? 2.86 : 2.92;
  return {
    aimX: targetX - spin * 0.38,
    weight: drawWeight + jitter(rng, 0.055),
    spin,
    call: cover ? 'Draw behind cover!' : (hasHammer && stonesLeft === 1 ? 'Draw for the point!' : 'Draw to the button!'),
  };
}

export { STONE_R };
