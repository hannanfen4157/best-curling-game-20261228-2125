// Stone physics for Hammer & House.
// Coordinates are metres on the sheet: x across (0 = centre line), y along the
// sheet from the delivery hack (y=0) toward the far house. The button (tee)
// sits at y = TEE_Y. A stone is a circle of radius R sliding with friction,
// a lateral curl force from its rotation, and elastic-ish collisions.

export const SHEET_HALF = 2.375;      // half width of a 4.75 m sheet
export const TEE_Y = 34.0;            // hack to far tee, scaled for play
export const HOUSE_R = 1.83;          // 12-foot ring radius
export const STONE_R = 0.145;
export const HOG_Y = TEE_Y - 6.4;     // far hog line
export const BACK_Y = TEE_Y + 1.83;   // back line

const FRICTION = 0.125;               // m/s^2, pebbled ice (draw weight rests at the tee)
const CURL = 0.0055;                  // lateral accel at full rotation (~0.45 m over a draw)
const RESTITUTION = 0.92;

export function makeStone(team, x, y) {
  return { team, x, y, vx: 0, vy: 0, rot: 0, spin: 0, live: true, trail: [] };
}

export function speed(s) { return Math.hypot(s.vx, s.vy); }

// Advance every live stone by dt seconds. sweep is 0..1 (brush effort on the
// stone in motion): sweeping warms the ice, cutting friction and curl, so a
// swept stone runs straighter and farther — the heart of the game.
export function stepStones(stones, dt, sweep, sweepingStone) {
  for (const s of stones) {
    if (!s.live) continue;
    const v = speed(s);
    if (v <= 0) continue;
    const swept = s === sweepingStone ? sweep : 0;
    const fric = FRICTION * (1 - 0.55 * swept);
    // Curl: lateral acceleration perpendicular to travel, growing as the
    // stone slows (real stones curl most late), damped by sweeping.
    const late = Math.min(1, 1.6 / (v + 0.6));
    const curlA = CURL * s.spin * late * (1 - 0.7 * swept);
    const px = -s.vy / v, py = s.vx / v;
    s.vx += px * curlA * dt;
    s.vy += py * curlA * dt;
    const nv = Math.max(0, v - fric * dt);
    if (nv === 0) { s.vx = 0; s.vy = 0; }
    else { const k = nv / v; s.vx *= k; s.vy *= k; }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.rot += s.spin * dt * 0.9;
    if (s.trail.length === 0 || Math.hypot(s.x - s.trail[s.trail.length - 1][0], s.y - s.trail[s.trail.length - 1][1]) > 0.35) {
      s.trail.push([s.x, s.y]);
      if (s.trail.length > 220) s.trail.shift();
    }
    // Out of play: past the back line, short of the hog line once stopped,
    // or touching a side line.
    if (s.y - STONE_R > BACK_Y || Math.abs(s.x) + STONE_R > SHEET_HALF) s.live = false;
  }
  collide(stones);
  for (const s of stones) {
    if (s.live && speed(s) === 0 && s.y + STONE_R < HOG_Y) s.live = false;
  }
}

function collide(stones) {
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i], b = stones[j];
      if (!a.live || !b.live) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy), min = STONE_R * 2;
      if (d === 0 || d >= min) continue;
      const nx = dx / d, ny = dy / d;
      const push = (min - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
      const rel = rvx * nx + rvy * ny;
      if (rel >= 0) continue;
      const impulse = -(1 + RESTITUTION) * rel / 2;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      // A glancing hit picks up a whisper of rotation.
      a.spin += (rvx * ny - rvy * nx) * 0.08;
      b.spin -= (rvx * ny - rvy * nx) * 0.08;
    }
  }
}

export function allStopped(stones) {
  return stones.every(s => !s.live || speed(s) === 0);
}

export function distToButton(s) { return Math.hypot(s.x, s.y - TEE_Y); }

// Score an end: only the team holding shot stone scores, one point per stone
// closer than the opponent's best. Returns {team, points} or a blank end.
export function scoreEnd(stones) {
  const inHouse = stones.filter(s => s.live && distToButton(s) <= HOUSE_R + STONE_R)
    .sort((a, b) => distToButton(a) - distToButton(b));
  if (inHouse.length === 0) return { team: null, points: 0 };
  const holder = inHouse[0].team;
  let points = 0;
  for (const s of inHouse) {
    if (s.team !== holder) break;
    points++;
  }
  return { team: holder, points };
}

// Preview a delivery without sweeping: dotted line the player aims with.
// Returns points until the stone would stop or first touch another stone.
export function previewPath(stones, x, y, vx, vy, spin) {
  const ghost = makeStone('ghost', x, y);
  ghost.vx = vx; ghost.vy = vy; ghost.spin = spin;
  const pts = [];
  const others = stones.filter(s => s.live);
  for (let t = 0; t < 2400; t++) {
    stepStones([ghost], 1 / 60, 0, null);
    if (t % 14 === 0) pts.push([ghost.x, ghost.y]);
    if (!ghost.live || speed(ghost) === 0) break;
    if (others.some(o => Math.hypot(o.x - ghost.x, o.y - ghost.y) < STONE_R * 2)) {
      pts.push([ghost.x, ghost.y]);
      break;
    }
  }
  return { pts, rest: [ghost.x, ghost.y] };
}
