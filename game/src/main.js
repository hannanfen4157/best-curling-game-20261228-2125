// Hammer & House — a top-down curling match: you (red) against the house
// skip (blue), four ends, eight stones a side per end, hammer to the team
// that did not score. Aim with the mouse, drag back and release to deliver,
// hold Space (or the sweep button) while your stone slides to sweep it
// straighter and farther. C flips the curl, R starts a new match.
import {
  SHEET_HALF, TEE_Y, HOUSE_R, STONE_R, HOG_Y, BACK_Y,
  makeStone, stepStones, allStopped, distToButton, scoreEnd, previewPath, speed,
} from './physics.js';
import { chooseShot } from './ai.js';

const cv = document.getElementById('ice');
const ctx = cv.getContext('2d');
const W = cv.width, H = cv.height;

// Sheet view: zoomed on the scoring end (hog line to back line) so the
// house and stones read clearly; stones are delivered from below frame.
const VIEW = { x0: 320, x1: 900, yTop: 46, yBot: 714 };
const Y_MIN = TEE_Y - 12.5, Y_MAX = TEE_Y + 3.6;
const sx = x => (VIEW.x0 + VIEW.x1) / 2 + x * ((VIEW.x1 - VIEW.x0) / 2) / (SHEET_HALF + 0.55);
const sy = y => VIEW.yBot - (y - Y_MIN) / (Y_MAX - Y_MIN) * (VIEW.yBot - VIEW.yTop);
const pxPerM = (VIEW.yBot - VIEW.yTop) / (Y_MAX - Y_MIN);
const pxPerMx = ((VIEW.x1 - VIEW.x0) / 2) / (SHEET_HALF + 0.55);

const TEAM = {
  red:  { name: 'You',      main: '#d63b3b', dark: '#8f1f1f', light: '#ff9a8a' },
  blue: { name: 'House',    main: '#2f6fd0', dark: '#1a4486', light: '#9cc4ff' },
};
const ENDS = 4, STONES_PER_END = 8;

let rngState = 20261228;
function rng() { rngState = (rngState * 1103515245 + 12345) % 2147483648; return rngState / 2147483648; }

const G = {
  phase: 'title',           // title | aim | sliding | aiWait | endDone | matchDone
  stones: [], end: 1, thrown: { red: 0, blue: 0 }, turn: 'red',
  hammer: 'blue', score: { red: 0, blue: 0 }, endScores: [],
  curl: 1, aimX: 0, drag: null, moving: null, sweep: 0, sweepHeld: false,
  brush: [], message: '', subMessage: '', timer: 0, lastCall: '',
  particles: [], shake: 0,
};

function resetMatch() {
  G.score = { red: 0, blue: 0 }; G.endScores = []; G.end = 1;
  G.hammer = 'blue';
  startEnd();
}
function startEnd() {
  G.stones = []; G.thrown = { red: 0, blue: 0 };
  G.turn = G.hammer === 'red' ? 'blue' : 'red';   // non-hammer throws first
  G.phase = 'aim'; G.moving = null; G.brush = []; G.particles = [];
  G.message = `End ${G.end} of ${ENDS}`;
  G.subMessage = G.hammer === 'red' ? 'You hold the hammer — last stone is yours.'
                                    : 'House holds the hammer. Steal one if you can.';
  maybeAiTurn();
}
function stonesLeft(team) { return STONES_PER_END - G.thrown[team]; }

function deliver(team, aimX, weight, spin) {
  const s = makeStone(team, 0, 0);
  // Aim from the hack through aimX at the hog line.
  const dx = aimX - 0, dy = HOG_Y;
  const len = Math.hypot(dx, dy);
  s.vx = dx / len * weight; s.vy = dy / len * weight; s.spin = spin;
  G.stones.push(s); G.thrown[team]++; G.moving = s; G.phase = 'sliding';
  G.brush = [];
}

function maybeAiTurn() {
  if (G.phase !== 'aim' || G.turn !== 'blue') return;
  G.phase = 'aiWait'; G.timer = 0.9;
  const shot = chooseShot(G.stones, 'blue', stonesLeft('blue'), G.hammer === 'blue', rng);
  G.pendingAi = shot; G.lastCall = shot.call;
}

function finishStone() {
  G.moving = null; G.sweep = 0;
  const done = stonesLeft('red') === 0 && stonesLeft('blue') === 0;
  if (done) {
    const r = scoreEnd(G.stones);
    if (r.team) {
      G.score[r.team] += r.points;
      G.hammer = r.team === 'red' ? 'blue' : 'red';
      G.message = r.team === 'red' ? `You score ${r.points}!` : `House scores ${r.points}.`;
    } else {
      G.message = 'Blank end — hammer stays.';
    }
    G.endScores.push(r);
    G.subMessage = `Score — You ${G.score.red} : ${G.score.blue} House`;
    G.phase = G.end >= ENDS ? 'matchDone' : 'endDone';
    if (G.phase === 'matchDone') {
      G.message = G.score.red > G.score.blue ? 'You win the match! 🏆'
        : G.score.red < G.score.blue ? 'House wins the match.' : 'A tied match — honours even.';
    }
    return;
  }
  G.turn = G.turn === 'red' ? 'blue' : 'red';
  G.phase = 'aim'; G.message = ''; G.subMessage = '';
  maybeAiTurn();
}

// ---------- input ----------
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
}
function sheetX(px) {
  return (px - (VIEW.x0 + VIEW.x1) / 2) / (((VIEW.x1 - VIEW.x0) / 2) / (SHEET_HALF + 0.55));
}
cv.addEventListener('pointermove', e => {
  const [px] = canvasPos(e);
  G.aimX = Math.max(-1.6, Math.min(1.6, sheetX(px)));
  if (G.drag) G.drag.cur = canvasPos(e);
});
cv.addEventListener('pointerdown', e => {
  if (G.phase === 'title') { resetMatch(); return; }
  if (G.phase === 'endDone') { G.end++; startEnd(); return; }
  if (G.phase === 'matchDone') { G.phase = 'title'; return; }
  if (G.phase === 'aim' && G.turn === 'red') G.drag = { start: canvasPos(e), cur: canvasPos(e) };
});
cv.addEventListener('pointerup', () => {
  if (!G.drag || G.phase !== 'aim' || G.turn !== 'red') { G.drag = null; return; }
  const pull = Math.max(0, G.drag.cur[1] - G.drag.start[1]);   // drag down = more weight
  const weight = 2.55 + Math.min(1, pull / 260) * 1.55;        // 2.55 guard .. 4.10 peel
  G.drag = null;
  deliver('red', G.aimX, weight, G.curl);
});
const sweepBtn = document.getElementById('sweepBtn');
const curlBtn = document.getElementById('curlBtn');
function setSweep(on) { G.sweepHeld = on; sweepBtn.classList.toggle('on', on); }
sweepBtn.addEventListener('pointerdown', () => setSweep(true));
addEventListener('pointerup', () => setSweep(false));
function flipCurl() {
  G.curl *= -1;
  curlBtn.textContent = G.curl > 0 ? 'Curl: in-turn ⟳ (C)' : 'Curl: out-turn ⟲ (C)';
}
curlBtn.addEventListener('click', flipCurl);
document.getElementById('newBtn').addEventListener('click', () => { G.phase = 'title'; });
addEventListener('keydown', e => {
  if (e.code === 'Space') { setSweep(true); e.preventDefault(); }
  if (e.key === 'c' || e.key === 'C') flipCurl();
  if (e.key === 'r' || e.key === 'R') G.phase = 'title';
  if (e.key === 'ArrowLeft') G.aimX = Math.max(-1.6, G.aimX - 0.05);
  if (e.key === 'ArrowRight') G.aimX = Math.min(1.6, G.aimX + 0.05);
});
addEventListener('keyup', e => { if (e.code === 'Space') setSweep(false); });

// ---------- simulation ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
function update(dt) {
  if (G.phase === 'aiWait') {
    G.timer -= dt;
    if (G.timer <= 0) {
      const s = G.pendingAi;
      deliver('blue', s.aimX, s.weight, s.spin);
    }
  }
  if (G.phase === 'sliding') {
    const canSweep = G.moving && G.moving.team === 'red';
    G.sweep += ((canSweep && G.sweepHeld ? 1 : 0) - G.sweep) * Math.min(1, dt * 7);
    const before = G.stones.map(s => speed(s));
    for (let i = 0; i < 3; i++) stepStones(G.stones, dt / 3, G.sweep, G.moving);
    // Collision clack particles + a touch of shake on a hard hit.
    G.stones.forEach((s, i) => {
      if (before[i] > 1.4 && speed(s) < before[i] * 0.55) {
        G.shake = Math.min(5, before[i] * 1.6);
        for (let k = 0; k < 14; k++) {
          G.particles.push({ x: s.x, y: s.y, vx: (rng() - .5) * 1.6, vy: (rng() - .5) * 1.6, life: .5 });
        }
      }
    });
    if (G.moving && G.sweep > 0.15 && speed(G.moving) > 0.2) {
      G.brush.push({ x: G.moving.x, y: G.moving.y + STONE_R * 2.4, life: 1 });
      if (G.brush.length > 90) G.brush.shift();
    }
    if (allStopped(G.stones)) finishStone();
  }
  for (const b of G.brush) b.life -= dt * 0.35;
  G.brush = G.brush.filter(b => b.life > 0);
  for (const p of G.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  G.particles = G.particles.filter(p => p.life > 0);
  G.shake = Math.max(0, G.shake - dt * 14);
}

// ---------- drawing ----------
function draw() {
  ctx.save();
  if (G.shake > 0) ctx.translate((rng() - .5) * G.shake, (rng() - .5) * G.shake);
  drawSheet();
  drawTrails();
  drawBrush();
  if (G.phase === 'aim' && G.turn === 'red') drawAim();
  for (const s of G.stones) if (s.live) drawStone(s);
  for (const p of G.particles) {
    ctx.fillStyle = `rgba(255,255,255,${p.life})`;
    ctx.beginPath(); ctx.arc(sx(p.x), sy(p.y), 2.2, 0, 7); ctx.fill();
  }
  ctx.restore();
  drawHud();
  if (G.phase === 'title') drawTitle();
}

function drawSheet() {
  const g = ctx.createLinearGradient(0, VIEW.yTop, 0, VIEW.yBot);
  g.addColorStop(0, '#e8f3fc'); g.addColorStop(0.5, '#d7e9f7'); g.addColorStop(1, '#c3dcee');
  ctx.fillStyle = '#0d2c4a'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = g;
  ctx.fillRect(sx(-SHEET_HALF), VIEW.yTop - 14, sx(SHEET_HALF) - sx(-SHEET_HALF), VIEW.yBot - VIEW.yTop + 28);
  // Pebbled ice speckle (fixed pattern).
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  let seed = 7;
  for (let i = 0; i < 500; i++) {
    seed = (seed * 16807) % 2147483647;
    const x = sx(-SHEET_HALF) + (seed % 1000) / 1000 * (sx(SHEET_HALF) - sx(-SHEET_HALF));
    seed = (seed * 16807) % 2147483647;
    const y = VIEW.yTop + (seed % 1000) / 1000 * (VIEW.yBot - VIEW.yTop);
    ctx.fillRect(x, y, 2, 2);
  }
  // House rings: 12ft blue, 8ft white, 4ft red, button white.
  const rings = [[HOUSE_R, '#2f6fd0'], [1.22, '#f4f9ff'], [0.61, '#d63b3b'], [0.15, '#f4f9ff']];
  for (const [r, col] of rings) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.ellipse(sx(0), sy(TEE_Y), r * pxPerMx, r * pxPerM, 0, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20,60,100,.55)'; ctx.lineWidth = 2;
  line(sx(-SHEET_HALF), sy(TEE_Y), sx(SHEET_HALF), sy(TEE_Y));            // tee line
  line(sx(0), VIEW.yTop - 14, sx(0), VIEW.yBot + 14);                     // centre line
  ctx.strokeStyle = '#d63b3b'; ctx.lineWidth = 5;
  line(sx(-SHEET_HALF), sy(HOG_Y), sx(SHEET_HALF), sy(HOG_Y));            // hog line
  ctx.strokeStyle = 'rgba(20,60,100,.7)'; ctx.lineWidth = 3;
  line(sx(-SHEET_HALF), sy(BACK_Y), sx(SHEET_HALF), sy(BACK_Y));          // back line
  line(sx(-SHEET_HALF), sy(TEE_Y - HOUSE_R - 0.0), sx(SHEET_HALF), sy(TEE_Y - HOUSE_R)); // guard zone top is hog; free-guard shading
  ctx.fillStyle = 'rgba(47,111,208,.10)';
  ctx.fillRect(sx(-SHEET_HALF), sy(HOG_Y), sx(SHEET_HALF) - sx(-SHEET_HALF), sy(TEE_Y) - sy(HOG_Y));
  // Hack
  ctx.fillStyle = '#33475e';
  ctx.fillRect(sx(-0.28), sy(0) - 4, sx(0.28) - sx(-0.28), 8);
  ctx.fillStyle = 'rgba(20,60,100,.75)';
  ctx.font = '600 13px system-ui'; ctx.textAlign = 'left';
  ctx.fillText('HOG LINE', sx(SHEET_HALF) + 10, sy(HOG_Y) + 4);
  ctx.fillText('BACK LINE', sx(SHEET_HALF) + 10, sy(BACK_Y) + 4);
  ctx.fillText('FREE GUARD ZONE', sx(SHEET_HALF) + 10, sy((HOG_Y + TEE_Y) / 2));
  ctx.fillText('THE HOUSE', sx(SHEET_HALF) + 10, sy(TEE_Y) - HOUSE_R * pxPerM - 8);
}
function line(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }

function drawTrails() {
  for (const s of G.stones) {
    if (s.trail.length < 2) continue;
    ctx.strokeStyle = s.team === 'red' ? 'rgba(214,59,59,.35)' : 'rgba(47,111,208,.35)';
    ctx.lineWidth = 3; ctx.beginPath();
    s.trail.forEach(([x, y], i) => i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y)));
    ctx.stroke();
  }
}
function drawBrush() {
  // Sweeping brush trail: frosty streaks ahead of the stone.
  for (const b of G.brush) {
    ctx.fillStyle = `rgba(255,255,255,${0.55 * b.life})`;
    ctx.beginPath();
    ctx.ellipse(sx(b.x), sy(b.y), 16, 7, 0, 0, 7);
    ctx.fill();
    ctx.strokeStyle = `rgba(140,190,235,${0.7 * b.life})`; ctx.lineWidth = 2;
    for (let k = -2; k <= 2; k++) line(sx(b.x) + k * 6 - 4, sy(b.y) + 5, sx(b.x) + k * 6 + 4, sy(b.y) - 5);
  }
  if (G.phase === 'sliding' && G.moving && G.sweep > 0.1) {
    const m = G.moving;
    ctx.strokeStyle = '#f2b134'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    line(sx(m.x) - 26, sy(m.y + 0.55), sx(m.x) + 26, sy(m.y + 0.55));      // brush head
    line(sx(m.x) + 26, sy(m.y + 0.55), sx(m.x) + 58, sy(m.y + 0.55) + 64); // handle
    ctx.fillStyle = '#f2b134'; ctx.font = '800 17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('SWEEP!', sx(m.x), sy(m.y + 0.55) - 18);
  }
}

function drawStone(s) {
  const x = sx(s.x), y = sy(s.y), r = Math.max(13, STONE_R * pxPerMx);
  ctx.fillStyle = 'rgba(10,40,70,.28)';
  ctx.beginPath(); ctx.ellipse(x + 3, y + r * 0.55, r * 1.02, r * 0.5, 0, 0, 7); ctx.fill();
  const g = ctx.createRadialGradient(x - r * .35, y - r * .4, r * .15, x, y, r);
  g.addColorStop(0, '#fdfefe'); g.addColorStop(0.65, '#c9d4dc'); g.addColorStop(1, '#8fa3b0');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#5d7282'; ctx.lineWidth = 2; ctx.stroke();
  // Coloured handle band, rotating with the stone.
  ctx.save(); ctx.translate(x, y); ctx.rotate(s.rot);
  ctx.fillStyle = TEAM[s.team].main;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, 7); ctx.fill();
  ctx.fillStyle = TEAM[s.team].dark;
  ctx.fillRect(-r * 0.62, -r * 0.16, r * 1.24, r * 0.32);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(r * 0.34, 0, r * 0.13, 0, 7); ctx.fill();
  ctx.restore();
  if (s === G.moving) {
    ctx.strokeStyle = 'rgba(242,177,52,.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r + 6, 0, 7); ctx.stroke();
  }
}

function drawAim() {
  const pull = G.drag ? Math.max(0, G.drag.cur[1] - G.drag.start[1]) : 90;
  const weight = 2.55 + Math.min(1, pull / 260) * 1.55;
  const dx = G.aimX, dy = HOG_Y, len = Math.hypot(dx, dy);
  const { pts, rest } = previewPath(G.stones, 0, 0, dx / len * weight, dy / len * weight, G.curl);
  ctx.fillStyle = 'rgba(214,59,59,.85)';
  pts.forEach(([x, y], i) => {
    ctx.beginPath(); ctx.arc(sx(x), sy(y), i % 2 ? 3 : 4.5, 0, 7); ctx.fill();
  });
  ctx.strokeStyle = '#d63b3b'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(sx(rest[0]), sy(rest[1]), STONE_R * pxPerM, 0, 7); ctx.stroke();
  // Stone at the hack + weight meter.
  drawStone({ team: 'red', x: 0, y: Y_MIN + 0.45, rot: 0, live: true, trail: [] });
  const label = weight < 2.75 ? 'GUARD weight' : weight < 3.15 ? 'DRAW weight'
    : weight < 3.6 ? 'HIT weight' : 'PEEL weight';
  ctx.fillStyle = 'rgba(6,26,46,.88)';
  roundRect(24, H - 118, 236, 92, 12); ctx.fill();
  ctx.fillStyle = '#eaf4ff'; ctx.font = '700 15px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(`Weight: ${label}`, 40, H - 88);
  ctx.fillStyle = '#234a70'; roundRect(40, H - 74, 204, 14, 7); ctx.fill();
  ctx.fillStyle = weight < 3.15 ? '#57c785' : '#f2b134';
  roundRect(40, H - 74, 204 * (weight - 2.55) / 1.55, 14, 7); ctx.fill();
  ctx.fillStyle = '#a9c8e8'; ctx.font = '13px system-ui';
  ctx.fillText(G.drag ? 'Release to deliver!' : 'Drag down, release to deliver', 40, H - 38);
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawHud() {
  // Scoreboard panel (left).
  ctx.fillStyle = 'rgba(6,26,46,.92)';
  roundRect(18, 18, 252, 300, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,235,.4)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f2b134'; ctx.font = '800 21px system-ui';
  ctx.fillText('HAMMER & HOUSE', 36, 50);
  ctx.fillStyle = '#eaf4ff'; ctx.font = '700 17px system-ui';
  ctx.fillText(`End ${Math.min(G.end, ENDS)} of ${ENDS}`, 36, 82);
  ctx.font = '15px system-ui'; ctx.fillStyle = '#a9c8e8';
  ctx.fillText(G.hammer === 'red' ? '🔨 Hammer: YOU' : '🔨 Hammer: HOUSE', 36, 108);
  // Team rows with stones remaining.
  for (const [i, team] of ['red', 'blue'].entries()) {
    const y = 148 + i * 52;
    ctx.fillStyle = TEAM[team].main;
    ctx.beginPath(); ctx.arc(48, y - 6, 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#eaf4ff'; ctx.font = '700 17px system-ui';
    ctx.fillText(`${TEAM[team].name}`, 68, y);
    ctx.font = '800 24px system-ui'; ctx.textAlign = 'right';
    ctx.fillText(String(G.score[team]), 248, y + 2); ctx.textAlign = 'left';
    for (let k = 0; k < STONES_PER_END; k++) {
      ctx.fillStyle = k < stonesLeft(team) ? TEAM[team].light : 'rgba(255,255,255,.14)';
      ctx.beginPath(); ctx.arc(70 + k * 19, y + 18, 6.5, 0, 7); ctx.fill();
    }
  }
  ctx.fillStyle = '#a9c8e8'; ctx.font = '13px system-ui';
  ctx.fillText('Ends: ' + G.endScores.map(r => r.team ? `${r.team === 'red' ? 'You' : 'House'} +${r.points}` : 'blank').join(' · ') || 'Ends: —', 36, 272);
  const shot = G.stones.filter(s => s.live).sort((a, b) => distToButton(a) - distToButton(b))[0];
  if (shot && distToButton(shot) <= HOUSE_R + STONE_R) {
    ctx.fillStyle = TEAM[shot.team].light; ctx.font = '700 14px system-ui';
    ctx.fillText(`Shot stone: ${TEAM[shot.team].name}`, 36, 296);
  }
  // Message banner.
  const msg = G.phase === 'aiWait' ? `House skip: “${G.lastCall}”`
    : G.phase === 'sliding' && G.moving?.team === 'red' ? 'Sweep to hold the line!'
    : G.message;
  if (msg && G.phase !== 'title') {
    ctx.fillStyle = 'rgba(6,26,46,.88)';
    const w = Math.max(340, msg.length * 13);
    roundRect(W / 2 - w / 2, 16, w, G.subMessage ? 66 : 44, 12); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '800 21px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(msg, W / 2, 46);
    if (G.subMessage) {
      ctx.fillStyle = '#a9c8e8'; ctx.font = '14px system-ui';
      ctx.fillText(G.subMessage, W / 2, 70);
    }
    ctx.textAlign = 'left';
  }
  if (G.phase === 'endDone' || G.phase === 'matchDone') {
    ctx.fillStyle = '#f2b134'; ctx.font = '700 17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(G.phase === 'endDone' ? 'Click for the next end' : 'Click to play again', W / 2, H - 26);
    ctx.textAlign = 'left';
  }
}

function drawTitle() {
  ctx.fillStyle = 'rgba(4,18,34,.72)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2b134'; ctx.font = '900 64px system-ui';
  ctx.fillText('HAMMER & HOUSE', W / 2, 250);
  ctx.fillStyle = '#eaf4ff'; ctx.font = '20px system-ui';
  ctx.fillText('A four-end curling match against the house skip.', W / 2, 296);
  ctx.font = '17px system-ui'; ctx.fillStyle = '#a9c8e8';
  const lines = [
    'Aim with the mouse — the dotted line shows the curl.',
    'Drag down and release to set the weight: guard, draw, hit or peel.',
    'Hold SPACE while your stone slides to sweep it straighter and farther.',
    'Closest stone to the button scores. The loser of an end takes the hammer.',
  ];
  lines.forEach((l, i) => ctx.fillText(l, W / 2, 352 + i * 30));
  ctx.fillStyle = '#57c785'; ctx.font = '800 24px system-ui';
  ctx.fillText('Click to throw the first stone', W / 2, 540);
  ctx.textAlign = 'left';
}

// Screenshot/demo scenes: ?shot=play|house|score builds a live mid-end
// position so the maker's screenshots show the real game.
function demoScene(kind) {
  resetMatch();
  G.end = 3; G.score = { red: 3, blue: 2 }; G.hammer = 'red';
  G.endScores = [{ team: 'red', points: 2 }, { team: 'blue', points: 2 }];
  const place = (team, x, y, trailFrom) => {
    const s = makeStone(team, x, y); s.rot = rng() * 6;
    if (trailFrom) {
      for (let t = 0; t <= 1; t += 0.04) {
        s.trail.push([trailFrom[0] + (x - trailFrom[0]) * t + Math.sin(t * 3.1) * 0.35 * t,
                      trailFrom[1] + (y - trailFrom[1]) * t]);
      }
    }
    G.stones.push(s); return s;
  };
  place('blue', 0.42, TEE_Y + 0.35, [-0.5, 6]);
  place('red', -0.28, TEE_Y - 0.52, [0.6, 4]);
  place('blue', -0.95, TEE_Y - 1.15, [0.2, 8]);
  place('red', 0.18, TEE_Y - 2.6, [-0.7, 2]);       // guard
  place('blue', 1.05, TEE_Y + 0.9, [-0.2, 10]);
  place('red', -1.25, TEE_Y + 0.55, [0.9, 12]);
  G.thrown = { red: 5, blue: 5 };
  G.message = 'End 3 of 4'; G.subMessage = 'You hold the hammer — last stone is yours.';
  if (kind === 'play') {
    const s = place('red', -0.35, TEE_Y - 7.5, [0, 0]);
    s.vx = 0.12; s.vy = 1.9; s.spin = 1; G.moving = s; G.phase = 'sliding';
    G.sweep = 0.9; G.thrown.red = 6;
    for (let i = 0; i < 26; i++) G.brush.push({ x: -0.35 + Math.sin(i) * 0.05, y: TEE_Y - 6.6 + i * 0.09, life: 1 - i / 40 });
  } else if (kind === 'score') {
    G.phase = 'endDone';
    G.message = 'You score 2!';
    G.subMessage = 'Score — You 5 : 2 House';
    G.score = { red: 5, blue: 2 };
  } else {
    G.phase = 'aim'; G.turn = 'red'; G.aimX = -0.3;
  }
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) demoScene(shot);
requestAnimationFrame(frame);
