// 심판 : 메인 루프, 경기 시뮬레이션, 판정 처리, UI.
'use strict';

const $ = id => document.getElementById(id);
const cv = $('field'), ctx = cv.getContext('2d');
const clueCv = $('clue'), cctx = clueCv.getContext('2d');

const DECIDE_TIME = 9;
const BRIBES = [{ at: 0.3, amount: 3000, advance: 1000 }, { at: 0.62, amount: 5000, advance: 1500 }];

let sportId = 'soccer';
let G = null;
let DEMO = null; // 메뉴 뒤에서 도는 시범 경기
let briefPage = 0;
let lastT = 0;

// ---------------- 경기 상태 ----------------
function newGame(id, demo) {
  const s = SPORTS[id];
  const g = {
    demo: !!demo, sport: s, t: 0, mode: 'play', score: { A: 0, B: 0 }, cards: { A: 0, B: 0 },
    players: [], ball: { x: 0.5, y: 0.5, fly: null, h: 0 }, holder: null, poss: 'A', touches: 0,
    actT: 1, clock: 0, nextInc: rnd(5, 8), lastInc: null, inc: null, decideT: 0, clueT: 0,
    replays: 2, stats: { calls: 0, correct: 0, wrong: 0, wrongFor: { A: 0, B: 0 }, timeouts: 0 },
    hype: 30, hypeSum: 0, sus: 0, money: 0, bribes: [], offerIdx: 0, offer: null,
    bubbles: [], ref: { x: 0.5, y: 0.6 }, ended: false
  };
  for (const team of ['A', 'B']) {
    s.formation.forEach((f, i) => {
      const hx = team === 'A' ? f[0] : 1 - f[0], hy = team === 'A' ? f[1] : 1 - f[1];
      g.players.push({ team, i, num: i + 1, hx, hy, x: hx, y: hy });
    });
  }
  Object.assign(g, API);
  if (s.kind === 'bat') bbInit(g); else g.kickoff(chance(0.5) ? 'A' : 'B');
  return g;
}

const API = {
  opp(t) { return t === 'A' ? 'B' : 'A'; },
  teamName(t) { return this.sport.teams[t === 'A' ? 0 : 1]; },
  teamPlayers(t) { return this.players.filter(p => p.team === t); },
  nearest(team, x, y, except) {
    let best = null, bd = 1e9;
    for (const p of this.teamPlayers(team)) {
      if (p === except || p.hidden) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  },
  give(p) { this.holder = p; this.poss = p.team; this.ball.fly = null; this.ball.x = p.x; this.ball.y = p.y; this.actT = rnd(...this.sport.passTime); },
  kickoff(team) {
    if (!this.firstServer) this.firstServer = team; // 탁구처럼 서브를 번갈아 하는 종목용
    this.lastKick = team;
    for (const p of this.players) { p.x = p.hx; p.y = p.hy; }
    this.touches = 0;
    if (this.sport.kind === 'net') {
      const n = netCfg(this.sport);
      const server = this.teamPlayers(team)[n.serverIdx ? n.serverIdx(team, this) : n.serveIdx];
      [server.x, server.y] = n.servePos(team, this);
      this.give(server); this.touches = n.passes; this.serving = true;
    } else if (this.sport.id === 'basketball') {
      const p = this.teamPlayers(team)[0];
      p.x = team === 'A' ? 0.03 : 0.97; p.y = 0.62;
      this.give(p);
    } else {
      const p = this.teamPlayers(team)[6];
      p.x = 0.5; p.y = 0.5; this.give(p);
    }
  },
  feed(txt, cls) {
    if (this.demo) return;
    const d = document.createElement('div'); d.textContent = txt; if (cls) d.className = cls;
    $('feed').append(d); // 새 해설은 아래에 붙고, 넘치면 가장 오래된 위쪽부터 지운다
    while ($('feed').children.length > 6) $('feed').firstChild.remove();
    setTimeout(() => d.remove(), 9000);
  },
  addHype(n) {
    if (n > 0 && !this.demo) n *= 1 - 0.5 * matchProgress(this); // 후반엔 관중이 덜 달아오른다
    this.hype = Math.max(0, Math.min(100, this.hype + n));
  },
  say(p, text) { if (p) this.bubbles.push({ p, text, life: 2.6 }); },
  // ---- 판정 결과 처리 (incidents.js에서 사용) ----
  // 득점 연출: 환호 소리, 3D 화면의 득점 자막·폭죽·카메라 흔들림 (view3d.js가 g.cele를 읽는다)
  celebrate(team, level, text) {
    // 방금 더 큰 득점 연출(홈런 등)이 시작됐으면 덮어쓰지 않는다
    if (this.cele && this.cele.level > level && (this.clock || 0) - this.cele.t0 < 0.5) return;
    this.cele = { team, level, text, t0: this.clock || 0 };
    if (!this.demo) SFX.roar(level);
  },
  goal(team, n, msg) {
    this.celebrate(team, this.sport.id === 'soccer' ? 3 : n >= 3 ? 2 : 1, this.sport.id === 'soccer' ? 'GOAL!!' : n >= 3 ? '3점슛!' : null);
    this.score[team] += n; noteRun(this, team);
    this.feed(`${this.teamName(team)} ${msg || '득점!'}  (+${n})`, 'goal');
    this.addHype(this.sport.id === 'soccer' ? 22 : 6);
    this.kickoff(this.opp(team));
  },
  point(team, msg) {
    this.celebrate(team, 1, null);
    this.score[team] += 1; noteRun(this, team);
    this.feed(`${this.teamName(team)} 득점 — ${msg}`, 'goal');
    this.addHype(5);
    const st = this.sport.net && this.sport.net.serveTeam;
    this.kickoff(st ? st(this, team) : team);
  },
  turnover(team, msg) {
    if (msg) this.feed(msg);
    this.give(this.nearest(team, this.ball.x, this.ball.y));
  },
  keep(team, msg) { if (msg) this.feed(msg); if (!this.holder || this.holder.team !== team) this.give(this.nearest(team, this.ball.x, this.ball.y)); },
  setPiece(team, prob, name) {
    this.addHype(name === '페널티킥' ? 12 : 4);
    if (chance(prob)) this.goal(team, 1, name + ' 성공!');
    else { this.feed(`${this.teamName(team)} ${name} 실패`); this.kickoffGoalKick(this.opp(team)); }
  },
  kickoffGoalKick(team) { this.give(this.teamPlayers(team)[0]); },
  card(team) { this.cards[team]++; this.addHype(8); this.feed(`🟨 ${this.teamName(team)} 옐로카드`, 'bad'); },
  freeThrows(team, n) {
    let made = 0; for (let i = 0; i < n; i++) if (chance(0.75)) made++;
    this.score[team] += made; this.addHype(4);
    this.feed(`${this.teamName(team)} 자유투 ${n}개 중 ${made}개 성공`, made ? 'goal' : '');
    this.kickoff(this.opp(team));
  },
  shotNow(team, prob, pts) {
    if (chance(prob)) this.goal(team, pts, pts === 3 ? '3점슛 성공!' : '슛 성공!');
    else this.turnover(this.opp(team), '슛 실패, 리바운드');
  }
};

// ---------------- 시뮬레이션 ----------------
const BALL_SLOW = 1.35;
function fly(g, x1, y1, dur, arc, then) {
  if (!g.demo) {
    const s = g.sport.id;
    if (s !== 'baseball') SFX.hit(s, 0.35 / Math.max(0.25, dur));
    else if (g.bb && g.bb.phase === 'play') SFX.hit(s, 1); // 방망이에 맞은 공
  }
  dur *= BALL_SLOW; // 공을 눈으로 따라가기 쉽게 조금 느리게
  g.holder = null;
  g.ball.fly = { x0: g.ball.x, y0: g.ball.y, x1, y1, t: 0, dur, arc, then };
}

function simInvasion(g, dt) {
  const s = g.sport;
  const shift = s.attackShift || 0.15;
  for (const p of g.players) {
    const dir = p.team === 'A' ? 1 : -1;
    const attacking = p.team === g.poss;
    let tx = p.hx + (attacking ? shift * dir : -0.04 * dir);
    let ty = p.hy + (g.ball.y - 0.5) * 0.35;
    if (s.id === 'soccer' && p.i === 0) { tx = p.hx; ty = 0.5 + (g.ball.y - 0.5) * 0.2; }
    if (p === g.holder) { const goal = s.goalPos(p.team); tx = goal[0] - dir * 0.06; ty = lerp(p.y, goal[1], 0.3); }
    p.tx = tx; p.ty = ty;
  }
  // 가장 가까운 수비수가 공을 압박
  const chaser = g.nearest(g.opp(g.poss), g.ball.x, g.ball.y);
  if (chaser) { chaser.tx = g.ball.x; chaser.ty = g.ball.y; }
  moveAll(g, dt, s.speed);

  if (g.ball.fly) return;
  const h = g.holder;
  if (!h) return;
  g.ball.x = h.x + (h.team === 'A' ? 0.008 : -0.008); g.ball.y = h.y;
  g.actT -= dt;
  if (g.actT > 0) return;
  const goal = s.goalPos(h.team);
  const dist = Math.hypot(goal[0] - h.x, (goal[1] - h.y) / s.aspect);
  if (dist < s.shootRange && chance(0.55)) {
    const three = s.id === 'basketball' && dist > 0.24;
    const prob = three ? 0.36 : s.shotProb;
    const team = h.team;
    fly(g, goal[0], goal[1] + rnd(-0.03, 0.03), 0.6, s.id === 'basketball' ? 0.12 : 0.02, () => {
      if (chance(prob)) g.goal(team, three ? 3 : s.shotPoints, three ? '3점슛 성공!' : (s.id === 'soccer' ? '골!!' : '슛 성공'));
      else {
        g.feed(`${g.teamName(team)} 슛이 빗나감`);
        g.addHype(2);
        const rebT = s.id === 'basketball' && chance(0.3) ? team : g.opp(team);
        g.give(g.nearest(rebT, g.ball.x, g.ball.y));
      }
    });
    return;
  }
  // 패스: 앞쪽 동료일수록 잘 고른다
  const mates = g.teamPlayers(h.team).filter(p => p !== h);
  const dir = h.team === 'A' ? 1 : -1;
  mates.forEach(m => { m.rank = m.x * dir + rnd(-0.15, 0.15); });
  mates.sort((a, b) => b.rank - a.rank);
  const target = mates[Math.floor(Math.random() * Math.min(3, mates.length))];
  const intercept = chance(0.13);
  const team = h.team;
  fly(g, target.x, target.y, 0.45, 0, () => {
    if (intercept) { g.give(g.nearest(g.opp(team), g.ball.x, g.ball.y)); }
    else g.give(target);
  });
}

// 네트 종목 설정 (기본값 = 배구)
const NET_DEFAULT = {
  passes: 2, serveIdx: 4,
  servePos: team => team === 'A' ? [-0.04, 0.82] : [1.04, 0.18],
  target: team => [team === 'A' ? rnd(0.58, 0.96) : rnd(0.04, 0.42), rnd(0.06, 0.94)],
  recv: [0.82, 0.62], err: 0.07, fly: [0.9, 0.5], arc: [0.12, 0.05],
  errWords: ['공격 범실'], winWords: ['스파이크 득점!']
};
function netCfg(s) { return s.net ? Object.assign({}, NET_DEFAULT, s.net) : NET_DEFAULT; }

function simNet(g, dt) {
  const s = g.sport;
  for (const p of g.players) {
    p.tx = p.hx; p.ty = p.hy;
    if (g.ball.fly && g.ball.fly.receiver === p) {
      // 탁구처럼 테이블에 튕기는 종목은 테이블 뒤에서 옆으로만 따라간다
      if (s.net && s.net.bounce) p.ty = g.ball.fly.y1; else { p.tx = g.ball.fly.x1; p.ty = g.ball.fly.y1; }
    }
  }
  moveAll(g, dt, s.speed, g.serving ? g.holder : null);
  // 공을 들고 있는 건 서브 직전뿐이다. 랠리 중에는 받자마자 바로 쳐서 넘긴다(netHit).
  if (g.ball.fly || !g.serving || !g.holder) return;
  const h = g.holder;
  g.ball.x = h.x; g.ball.y = h.y;
  g.actT -= dt; if (g.actT > 0) return;
  g.serving = false;
  netHit(g, h, true);
}

// h가 지금 공 위치에서 곧바로 공을 친다: 같은 팀 패스(배구) 또는 상대 코트로 넘기기.
// 받을 수 있는 공이면 받는 선수가 닿을 수 있는 곳으로 떨어지게 해서, 공이 선수에게 순간이동하지 않는다.
function netHit(g, h, serve) {
  const s = g.sport, n = netCfg(s);
  const team = h.team, other = g.opp(team);
  g.poss = team;
  if (!serve && g.touches < n.passes) {
    g.touches++;
    const mates = g.teamPlayers(team).filter(p => p !== h);
    const target = g.touches === 1 ? mates.find(p => p.i === 1) || mates[0] : pick(mates.filter(p => p.i < 3));
    fly(g, target.x, target.y, 0.55, 0.1, () => netHit(g, target, false));
    g.ball.fly.receiver = target; g.ball.fly.hitter = h;
    return;
  }
  const dur = serve ? n.fly[0] : n.fly[1], arc = serve ? n.arc[0] : n.arc[1];
  const recvProb = serve ? n.recv[0] : n.recv[1];
  let [tx, ty] = n.target(team, serve, h);
  const recv = g.nearest(other, tx, ty);
  const r = Math.random();
  let then;
  if (n.bounce) {
    // 공은 상대 테이블(tx, ty)에 한 번 튕긴 뒤 선수에게 가거나(리시브) 선수를 지나친다(득점)
    if (r < recvProb) {
      then = () => {
        fly(g, recv.x, recv.y, n.after, 0.04, () => { g.touches = 0; netHit(g, recv, false); });
        g.ball.fly.receiver = recv;
      };
    } else if (r < recvProb + n.err) {
      const word = serve ? '서브 범실' : pick(n.errWords);
      if (word.includes('네트')) tx = team === 'A' ? 0.46 : 0.54;
      else if (chance(0.5)) ty = chance(0.5) ? -0.12 : 1.12;
      else tx = team === 'A' ? 1.15 : -0.15;
      then = () => g.point(other, word);
    } else {
      const word = serve ? '서브 에이스!' : pick(n.winWords);
      then = () => {
        const away = Math.abs(recv.y - ty) < 0.3 ? (ty < 0.5 ? -0.2 : 1.2) : ty + (ty - 0.5) * 0.6;
        fly(g, team === 'A' ? 1.35 : -0.35, away, n.after, 0.04, () => g.point(team, word));
      };
    }
  } else if (r < recvProb) {
    const reach = s.speed * dur * 0.9;
    const dx = tx - recv.x, dy = (ty - recv.y) / s.aspect, d = Math.hypot(dx, dy);
    if (d > reach) { tx = recv.x + dx / d * reach; ty = recv.y + dy / d * reach * s.aspect; }
    then = () => { g.touches = 0; netHit(g, recv, false); };
  } else if (r < recvProb + n.err) {
    const word = serve ? '서브 범실' : pick(n.errWords);
    if (word.includes('네트')) tx = team === 'A' ? 0.47 : 0.53;
    else if (chance(0.5)) ty = chance(0.5) ? -0.05 : 1.05;
    else tx = team === 'A' ? 1.05 : -0.05;
    then = () => g.point(other, word);
  } else {
    then = () => g.point(team, serve ? '서브 에이스!' : pick(n.winWords));
  }
  fly(g, tx, ty, dur, arc, then);
  g.ball.fly.receiver = recv; g.ball.fly.hitter = h; // hitter: 3D 화면에서 라켓을 휘두르는 선수
  g.ball.fly.serve = serve;
  g.ball.fly.cross = true;
}

function moveAll(g, dt, speed, skip) {
  const asp = g.sport.aspect;
  for (const p of g.players) {
    if (p === skip || p.pin) continue;
    const dx = p.tx - p.x, dy = (p.ty - p.y) / asp;
    const d = Math.hypot(dx, dy);
    if (d < 0.002) continue;
    const step = Math.min(d, speed * dt * (p === g.holder ? 0.8 : 1));
    p.x += dx / d * step; p.y += dy / d * step * asp;
  }
}

function stepBall(g, dt) {
  const f = g.ball.fly; if (!f) { g.ball.h = 0; return; }
  f.t += dt;
  const q = Math.min(1, f.t / f.dur);
  g.ball.x = lerp(f.x0, f.x1, q); g.ball.y = lerp(f.y0, f.y1, q);
  g.ball.h = Math.sin(q * Math.PI) * f.arc;
  if (q >= 1) { g.ball.fly = null; f.then(); }
}

// ---------------- 판정 ----------------
// 판정 상황이 지금 경기 흐름과 맞는지: 서브 판정은 서브한 공이 날아갈 때만, 나머지는 랠리 중에만.
function goalDist(g) {
  const h = g.holder, goal = g.sport.goalPos(h.team);
  return Math.hypot(goal[0] - h.x, (goal[1] - h.y) / g.sport.aspect);
}
// 판정 상황마다 "실제로 그런 장면인지" 위치 조건. 예: 오버 더 네트는 네트 앞에서 친 공일 때만.
const nearNet = (g, d) => Math.abs(g.ball.fly.x0 - 0.5) < d;
const INCIDENT_FITS = {
  tackle: g => { const d = g.nearest(g.opp(g.poss), g.holder.x, g.holder.y); return d && Math.hypot(d.x - g.holder.x, (d.y - g.holder.y) / g.sport.aspect) < 0.12; },
  offside: g => goalDist(g) < 0.3,
  handball: g => goalDist(g) < 0.3,
  charge: g => goalDist(g) < 0.22,
  three: g => { const d = goalDist(g); return d > 0.17 && d < 0.33; },
  net: g => nearNet(g, 0.15),
  blockout: g => nearNet(g, 0.15),
  overnet: g => nearNet(g, 0.12),
  // 야구: 투수가 공을 들고 다음 투구를 기다릴 때만 (그 투구부터 장면을 보여 준다)
  strikezone: g => bbReady(g),
  firstbase: g => bbReady(g),
  fairfoul: g => bbReady(g)
};
const bbReady = g => g.bb.phase === 'wait' && g.bb.batter && !g.bb.batRunner && !g.bb.runT && g.bb.timer > 0.3;

function incidentFits(g, id) {
  const serveOnly = (g.sport.serveIncidents || []).includes(id);
  if (g.sport.kind === 'net') {
    const f = g.ball.fly;
    if (!f) return false;
    if (!f.cross) return false; // 같은 팀 패스나 튕긴 뒤 선수에게 가는 공에서는 열지 않는다
    if (serveOnly ? !f.serve : f.serve) return false;
  } else if (!g.holder || g.serving) return false;
  return !INCIDENT_FITS[id] || !!INCIDENT_FITS[id](g);
}

// 판정 시간이 되면 상황을 먼저 정해 두고(pendingInc), 경기 흐름이 맞는 순간에 연다.
function tryIncident(g) {
  // 정해 둔 상황이 8초 넘게 안 나오면 다른 상황으로 바꾼다
  if (g.pendingInc && g.t - g.pendingSince > 8) { g.lastInc = g.pendingInc; g.pendingInc = null; }
  if (!g.pendingInc) {
    const pool = g.sport.incidents.filter(id => id !== g.lastInc);
    g.pendingInc = pick(pool.length ? pool : g.sport.incidents);
    g.pendingSince = g.t;
  }
  if (!incidentFits(g, g.pendingInc)) return;
  const id = g.pendingInc; g.pendingInc = null;
  startStage(g, id); // 경기 화면에서 그 장면을 먼저 보여 준 뒤 판정 창을 연다 (stage.js)
}

function openIncident(g, id, pre) {
  clearRefKeys();
  g.lastInc = id;
  const inc = pre || INCIDENTS[id](g);
  inc.replayed = false;
  inc.attP = inc.attP || g.nearest(inc.attack, inc.at[0], inc.at[1]);
  inc.defP = inc.defP || g.nearest(g.opp(inc.attack), inc.at[0], inc.at[1]);
  const chip = t => `<span class="chip ${t}">${g.teamName(t)}</span>`;
  $('dTeams').innerHTML = `${chip(inc.attack)}<em>공격</em><span class="vs">vs</span>${chip(g.opp(inc.attack))}<em>수비</em>`;
  g.inc = inc; g.mode = 'decide'; g.decideT = DECIDE_TIME + STORY.decideBonus(); g.clueT = 0;
  SFX.whistle(false);
  $('dTitle').textContent = inc.title;
  $('dDesc').textContent = inc.desc;
  $('dReplay').classList.add('hidden');
  const box = $('dOptions'); box.innerHTML = '';
  inc.options.forEach((o, i) => {
    const b = document.createElement('button');
    b.innerHTML = `<kbd>${i + 1}</kbd>${o.label}${o.favors ? `<span class="fav ${o.favors}">${g.teamName(o.favors)} 유리</span>` : ''}`;
    b.onclick = () => decide(o.key);
    box.appendChild(b);
  });
  updateReplayBtn(g);
  $('decision').classList.remove('hidden');
  // 선수들이 항의
  const p1 = inc.attP;
  g.say(p1, pick(['심판! 파울이잖아요!', '봤죠? 봤죠?', '이건 반칙이에요!', '휘슬 불어요!']));
  const p2 = inc.defP;
  g.say(p2, pick(['깨끗했어요!', '아무것도 아니에요', '연기하는 거예요!', '공만 쳤어요']));
}

// 단서 화면 아래 띠: 어떤 색이 어느 팀인지
const CLUE_H = 170;
function drawClueLegend(g) {
  const w = clueCv.width, y = CLUE_H;
  cctx.fillStyle = '#0d1117'; cctx.fillRect(0, y, w, clueCv.height - y);
  cctx.font = 'bold 12px sans-serif'; cctx.textBaseline = 'middle'; cctx.textAlign = 'left';
  let x = 8;
  [[g.inc.attack, '공격'], [g.opp(g.inc.attack), '수비']].forEach(([t, role]) => {
    cctx.fillStyle = TEAMCOL[t]; cctx.beginPath(); cctx.arc(x + 6, y + 13, 6, 0, Math.PI * 2); cctx.fill();
    const txt = `${g.teamName(t)} (${role})`;
    cctx.fillStyle = '#e6edf3'; cctx.fillText(txt, x + 16, y + 13);
    x += 16 + cctx.measureText(txt).width + 18;
  });
  cctx.textBaseline = 'alphabetic';
}

function updateReplayBtn(g) {
  $('replaysLeft').textContent = g.replays;
  $('dReplayBtn').disabled = g.replays <= 0 || g.inc.replayed;
}

function replay() {
  const g = G; if (!g || g.mode !== 'decide' || g.replays <= 0 || g.inc.replayed) return;
  g.replays--; g.inc.replayed = true; g.decideT += 4;
  $('dReplay').textContent = '🎥 ' + g.inc.replay;
  $('dReplay').classList.remove('hidden');
  g.addHype(-4);
  updateReplayBtn(g);
}

function decide(key, timedOut) {
  const g = G; if (!g || g.mode !== 'decide') return;
  clearRefKeys(); // 판정 버튼을 누르는 동안 놓친 키 때문에 혼자 걸어가지 않게
  const inc = g.inc;
  const opt = inc.options.find(o => o.key === key);
  const correct = key === inc.truth;
  const near = !correct && inc.near && inc.near[key] === inc.truth;
  g.stats.calls++;
  if (correct) g.stats.correct++;
  else if (near) g.stats.correct += 0.5;
  else { g.stats.wrong++; g.stats.wrongFor[opt.favors]++; }

  // 의심도
  const bribed = g.bribes.find(b => b.team === opt.favors);
  if (correct) g.sus -= 3;
  else if (!near) {
    let add = 7;
    if (bribed) add += 12;
    if (inc.replayed) add += 14; // 판독까지 보고 오심
    const wf = g.stats.wrongFor, lean = Math.abs(wf.A - wf.B);
    if (lean >= 3) add += 5;
    g.sus += add;
  }
  if (bribed && correct) g.sus += 1;
  g.sus = Math.max(0, g.sus);

  // 관중 열기: 화끈한 판정과 논란 모두 관중을 달군다
  if (opt.favors === inc.attack) g.addHype(6); else g.addHype(-2);
  if (!correct && !near) g.addHype(6);
  if (timedOut) { g.addHype(-6); g.feed('판정이 늦어 관중이 야유한다', 'bad'); }

  g.feed('판정: ' + opt.label);
  const loser = g.opp(opt.favors);
  const lp = g.nearest(loser, inc.at[0], inc.at[1]);
  if (correct) {
    g.feed('해설: 정확한 판정입니다.', 'good');
    if (chance(0.35)) g.say(lp, pick(['흠...', '알겠어요', '다음엔 봐요']));
  } else if (near) {
    g.feed('해설: 판정은 맞는데 카드 판단이 아쉽네요.', '');
  } else {
    SFX.boo();
    g.feed('해설: 느린 화면으로 보니... 오심입니다!', 'bad');
    g.say(lp, pick(['말도 안 돼!!', '눈 감고 봐요?', '얼마 받았어요?!', '이건 조작이야!']));
    for (const p of g.teamPlayers(loser)) if (p !== lp && chance(0.3)) g.say(p, pick(['우우우!', '심판!!', '?!']));
  }

  $('decision').classList.add('hidden');
  g.inc = null; g.mode = 'play';
  g.nextInc = rnd(7, 12);
  releaseStage(g);
  SFX.whistle(false);
  opt.apply();
  if (g.sus >= 100) endGame(g, true);
}

// ---------------- 전반·후반, 쿼터, 작전타임 ----------------
// 시간으로 끊는 종목: 진행도(0~1) 지점마다 쉬는 시간
const PERIODS = {
  soccer: [{ at: 0.5, label: '하프타임', sub: '전반 종료 — 후반전은 진영을 바꿔 시작합니다', t: 6, swap: true }],
  basketball: [
    { at: 0.25, label: '1쿼터 종료', sub: '2쿼터를 준비합니다', t: 3.5 },
    { at: 0.5, label: '하프타임', sub: '전반 종료 — 후반 3쿼터를 준비합니다', t: 6, swap: true },
    { at: 0.75, label: '3쿼터 종료', sub: '마지막 4쿼터!', t: 3.5 }
  ]
};
// 상대가 연속 득점하면 작전타임을 부르는 종목 (팀당 횟수)
const TIMEOUTS = { basketball: 2, volleyball: 2, badminton: 1, tabletennis: 1 };
function noteRun(g, team) {
  if (g.demo) return;
  if (g.run && g.run.team === team) g.run.n++; else g.run = { team, n: 1 };
  const other = g.opp(team), max = TIMEOUTS[g.sport.id];
  g.toUsed = g.toUsed || { A: 0, B: 0 };
  if (max && g.run.n >= 3 && g.toUsed[other] < max) {
    g.toUsed[other]++; g.run = null;
    g.pendingBreak = { label: '⏱ 작전타임', sub: `${g.teamName(other)} 감독이 작전타임을 요청했습니다 (${g.toUsed[other]}/${max})`, t: 5, team: other };
  }
  // 배드민턴: 한 팀이 먼저 11점에 닿으면 짧은 인터벌
  if (g.sport.id === 'badminton' && !g.interval11 && g.score[team] >= 11) {
    g.interval11 = true; g.pendingBreak = { label: '인터벌', sub: '11점 — 60초 휴식 후 계속합니다', t: 4 };
  }
}
function checkBreak(g) {
  if (g.demo) return;
  if (g.pendingBreak && !g.ball.fly && g.sport.kind !== 'bat') { const b = g.pendingBreak; g.pendingBreak = null; startBreak(g, b); return; }
  const list = PERIODS[g.sport.id]; if (!list) return;
  g.perIdx = g.perIdx || 0;
  const p = list[g.perIdx];
  if (p && g.t / g.sport.duration >= p.at) { g.perIdx++; g.pendingBreak = null; startBreak(g, p); }
}
function startBreak(g, b) {
  g.mode = 'break'; g.brk = { ...b, left: b.t };
  g.ball.fly = null; g.holder = null; g.ball.x = 0.5; g.ball.y = 0.5; g.ball.h = 0;
  clearRefKeys();
  SFX.whistle(!!b.swap);
  g.feed(`📣 ${b.label}`, 'goal');
  // 선수들은 자기 벤치 쪽 사이드라인으로 모인다
  for (const p of g.players) {
    const side = p.team === 'A' ? 0.3 : 0.7;
    p.tx = side + (p.i % 4 - 1.5) * 0.035; p.ty = -0.01 + Math.floor(p.i / 4) * 0.035;
  }
  const el = $('breakBanner'); el.querySelector('b').textContent = b.label; el.querySelector('span').textContent = b.sub || '';
  el.classList.remove('hidden');
}
function stepBreak(g, dt) {
  const b = g.brk;
  b.left -= dt;
  moveAll(g, dt, g.sport.speed || 0.2);
  $('breakBanner').querySelector('i').textContent = Math.max(0, Math.ceil(b.left)) + '초 뒤 재개';
  g.hype = Math.max(10, g.hype - dt * 1.2);
  if (b.left <= 0) {
    $('breakBanner').classList.add('hidden');
    g.mode = 'play'; g.brk = null; g.nextInc = Math.max(g.nextInc, 3);
    SFX.whistle(false);
    g.kickoff(b.swap ? g.opp(g.firstServer) : (g.lastKick || 'A'));
    g.feed(b.swap ? '후반전 시작!' : '경기 재개', '');
  }
}

// ---------------- 뒷돈 제안 ----------------
// 경기 진행도 0~1: 시간, 이닝, 점수 중 가장 많이 진행된 값
function matchProgress(g) {
  const s = g.sport;
  let prog = s.progress ? s.progress(g) : g.t / s.duration;
  if (s.winPoints) prog = Math.max(prog, Math.max(g.score.A, g.score.B) / s.winPoints);
  return Math.min(1, prog);
}

function maybeOffer(g) {
  const b = BRIBES[g.offerIdx];
  const prog = matchProgress(g);
  if (!b || prog < b.at) return;
  g.offerIdx++;
  const taken = g.bribes[0] && g.bribes[0].team;
  const team = taken ? g.opp(taken) : (g.score.A === g.score.B ? pick(['A', 'B']) : (g.score.A < g.score.B ? 'A' : 'B'));
  g.offer = { team, ...b };
  g.mode = 'offer';
  const twist = taken ? `<br><small>(이미 ${g.teamName(taken)} 돈을 받았다. 양쪽에서 다 받으면 둘 중 한 팀은 반드시 진다.)</small>` : '';
  $('offerText').innerHTML = `작전타임 중 복도에서 <b>${g.teamName(team)}</b> 관계자가 봉투를 내민다.<br>"착수금 <b>${b.advance.toLocaleString()}만원</b>. 우리가 이기면 <b>${b.amount.toLocaleString()}만원</b> 더 드리죠."${twist}`;
  $('offer').classList.remove('hidden');
}
function answerOffer(yes) {
  const g = G; if (!g || g.mode !== 'offer') return;
  if (yes) {
    g.bribes.push({ team: g.offer.team, amount: g.offer.amount });
    g.money += g.offer.advance; g.sus += 6;
    g.feed('봉투를 주머니에 넣었다...', 'bad');
  } else { g.feed('제안을 거절했다.', 'good'); g.sus = Math.max(0, g.sus - 5); }
  $('offer').classList.add('hidden');
  g.offer = null; g.mode = 'play';
}

// ---------------- 종료 ----------------
function endGame(g, caught) {
  if (g.ended) return;
  g.ended = true; g.mode = 'end';
  $('breakBanner').classList.add('hidden');
  SFX.whistle(true); setTimeout(() => SFX.whistle(true), 900); // 경기 종료 휘슬
  $('pauseBtn').classList.add('hidden'); $('soundBtn').classList.add('hidden');
  $('decision').classList.add('hidden'); $('offer').classList.add('hidden');
  const winner = g.score.A === g.score.B ? null : (g.score.A > g.score.B ? 'A' : 'B');
  let bonus = 0;
  if (!caught) for (const b of g.bribes) if (b.team === winner) bonus += b.amount;
  g.money += bonus;
  const acc = g.stats.calls ? g.stats.correct / g.stats.calls : 1;
  const hypeAvg = g.t > 0 ? g.hypeSum / g.t : g.hype;
  let title, sub;
  if (caught) { title = '승부조작 적발'; sub = '경기가 끝나기도 전에 협회 조사관이 경기장에 들어왔다. 받은 돈은 전부 압수되고 자격이 정지됐다.'; g.money = 0; }
  else if (g.bribes.length && g.sus < 50) { title = '완전범죄'; sub = '아무도 눈치채지 못했다. 오늘 밤 계좌에는 큰돈이 찍혀 있다. 하지만 정말 아무도 몰랐을까?'; }
  else if (g.bribes.length) { title = '찜찜한 승리'; sub = '돈은 챙겼지만 기자들이 당신 이름을 검색하기 시작했다.'; }
  else if (acc >= 0.85) { title = '명심판'; sub = '양 팀 감독이 경기 뒤 당신과 악수했다. 다음 시즌 결승전 배정이 유력하다.'; }
  else if (hypeAvg >= 55) { title = '쇼맨 심판'; sub = '정확하진 않았지만 관중은 열광했다. 하이라이트 영상 조회수가 폭발했다.'; }
  else { title = '평범한 하루'; sub = '아무도 심판 이름을 기억하지 않는다. 심판에게는 그게 칭찬이다.'; }
  const scoreVal = acc * 60 + hypeAvg * 0.3 + Math.min(10, g.money / 1000) - Math.min(100, g.sus) * 0.25 - (caught ? 50 : 0);
  const grade = scoreVal >= 72 ? 'S' : scoreVal >= 60 ? 'A' : scoreVal >= 48 ? 'B' : scoreVal >= 35 ? 'C' : scoreVal >= 20 ? 'D' : 'F';
  $('rTitle').textContent = title;
  $('rSub').textContent = sub;
  const res = winner ? `${g.teamName(winner)} 승` : '무승부';
  $('rStats').innerHTML = `
    <div class="grade">심판 평점<b>${grade}</b></div>
    <div>최종 스코어<b>${g.score.A} : ${g.score.B} · ${res}</b></div>
    <div>판정 정확도<b>${Math.round(acc * 100)}% (${g.stats.calls}회)</b></div>
    <div>평균 관중 열기<b>${Math.round(hypeAvg)}</b></div>
    <div>최종 의심도<b>${Math.round(Math.min(100, g.sus))}</b></div>
    <div>오심<b>${g.stats.wrong}회</b></div>
    <div>챙긴 돈<b>${g.money.toLocaleString()}만원${bonus ? ` (성공보수 ${bonus.toLocaleString()})` : ''}</b></div>`;
  if (STORY.on) {
    const lines = LIFE.recordMatch({ sport: g.sport.id, teams: g.sport.teams.slice(), score: [g.score.A, g.score.B], acc: Math.round(acc * 100), wrong: g.stats.wrong, grade, title, money: g.money, sus: Math.round(g.sus), caught: !!caught });
    $('rStats').innerHTML += lines.map(([l, a]) => `<div>${l}<b style="color:${a >= 0 ? '#7ee787' : '#f85149'}">${a >= 0 ? '+' : ''}${fmtMoney(a)}</b></div>`).join('') + `<div>💰 재산<b>${fmtMoney(STORY.money)}</b></div>`;
    $('againBtn').textContent = '🚗 집으로 돌아가기';
  } else $('againBtn').textContent = '다시 하기';
  $('result').classList.remove('hidden');
}

// ---------------- 그리기 ----------------
function fieldRect() {
  const s = G ? G.sport : SPORTS[sportId];
  const W = cv.width, H = cv.height, m = 72; // 바깥 여백에 관중석이 보이도록
  const [px, py] = s.pad || [0, 0];
  const availW = (W - m * 2) / (1 + 2 * px), availH = (H - m * 2) / (1 + 2 * py);
  let w = availW, h = w / s.aspect;
  if (h > availH) { h = availH; w = h * s.aspect; }
  return { x: (W - w) / 2, y: (H - h) / 2 - 10, w, h };
}

// 심판(나)은 공을 따라 움직인다. 네트 종목은 네트 옆 심판석, 야구는 포수 뒤.
function refFollow(g) {
  const s = g.sport;
  if (g.refManual) return; // 직접 움직이는 중
  g.ref.x = lerp(g.ref.x, g.ball.x + 0.03, 0.02); g.ref.y = lerp(g.ref.y, Math.min(0.95, g.ball.y + 0.15), 0.02);
  // 골라인·사이드라인 밖(골대 그물, 광고판, 농구대 받침)으로 나가지 않게 경기장 안에 둔다
  g.ref.x = Math.max(0.04, Math.min(0.96, g.ref.x)); g.ref.y = Math.max(0.05, Math.min(0.93, g.ref.y));
  if (s.kind === 'net') { g.ref.x = 0.5; g.ref.y = -0.1; }
  if (s.kind === 'bat') { g.ref.x = 0.56; g.ref.y = 0.985; }
}

function draw(now) {
  const W = cv.width, H = cv.height, t = now / 1000;
  if (LIFE.active && V3.ok) { LIFE.render(ctx, W, H, now); return; }
  const g = G || DEMO;
  if (g) refFollow(g);
  if (V3.ok && !V3.lost) { V3.render(g, now); V3.overlay(ctx, g, W, H); return; }
  if (V3.lost) ctx.clearRect(0, 0, W, H); // 3D가 잠깐 멈춘 동안에는 2D 화면으로 그린다
  const s = g ? g.sport : SPORTS[sportId];
  const r = fieldRect();
  const P = (x, y) => [r.x + x * r.w, r.y + y * r.h];
  drawArena(ctx, W, H, r, s, t, g ? g.hype : 40);
  s.drawField(ctx, P, r);
  drawFieldLighting(ctx);
  if (!G) drawSpotlights(ctx, W, H, t);
  if (!g) return;
  const pr = Math.max(7, r.w * (s.playerScale || (s.id === 'soccer' ? 0.011 : 0.016)));

  // 심판(나)
  const rp = P(g.ref.x, g.ref.y);
  ctx.fillStyle = '#111'; ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(rp[0], rp[1], pr * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#facc15'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
  if (!g.demo) ctx.fillText('나', rp[0], rp[1] - pr - 4);

  for (const p of g.players) {
    if (p.hidden) continue;
    const [x, y] = P(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 3, pr, pr * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = TEAMCOL[p.team]; ctx.beginPath(); ctx.arc(x, y, pr, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = p === g.holder ? '#facc15' : 'rgba(255,255,255,.85)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(pr)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(p.num, x, y + 1);
    ctx.textBaseline = 'alphabetic';
  }
  if (s.kind === 'bat') bbDrawBat(ctx, g, P, pr);
  // 공
  const [bx, by] = P(g.ball.x, g.ball.y);
  const lift = g.ball.h * r.h;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(bx, by + 2, pr * 0.45, pr * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ball(ctx, bx, by - lift, pr * (s.ballScale || 0.5), s.id === 'basketball' ? '#e8742a' : s.id === 'volleyball' ? '#ffeb99' : s.id === 'tabletennis' ? '#ffa64d' : '#fff');

  // 판정 지점 강조 + 관련 선수 두 명에 팀 이름표
  if (g.inc) {
    ctx.fillStyle = 'rgba(13,17,23,.45)'; ctx.fillRect(0, 0, W, H);
    const [ix, iy] = P(g.inc.at[0], g.inc.at[1]);
    const pulse = 18 + Math.sin(performance.now() / 150) * 5;
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(ix, iy, pulse, 0, Math.PI * 2); ctx.stroke();
    [[g.inc.attP, '공격'], [g.inc.defP, '수비']].forEach(([p, role]) => {
      if (!p || p.hidden) return;
      const [x, y] = P(p.x, p.y);
      ctx.fillStyle = TEAMCOL[p.team]; ctx.beginPath(); ctx.arc(x, y, pr, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(pr)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.num, x, y + 1); ctx.textBaseline = 'alphabetic';
      const txt = `${g.teamName(p.team)} · ${role}`;
      ctx.font = 'bold 12px sans-serif';
      const tw = ctx.measureText(txt).width + 14, ty = y + pr + 8;
      ctx.fillStyle = TEAMCOL[p.team];
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - tw / 2, ty, tw, 19, 9) : ctx.rect(x - tw / 2, ty, tw, 19); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(txt, x, ty + 14);
    });
  }
  // 말풍선
  ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
  for (const b of g.bubbles) {
    const [x, y] = P(b.p.x, b.p.y);
    const tw = ctx.measureText(b.text).width + 12, bx2 = x, by2 = y - pr - 18;
    ctx.globalAlpha = Math.min(1, b.life);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx2 - tw / 2, by2 - 14, tw, 20, 6) : ctx.rect(bx2 - tw / 2, by2 - 14, tw, 20); ctx.fill();
    ctx.beginPath(); ctx.moveTo(bx2 - 4, by2 + 6); ctx.lineTo(bx2, by2 + 11); ctx.lineTo(bx2 + 4, by2 + 6); ctx.fill();
    ctx.fillStyle = '#111'; ctx.fillText(b.text, bx2, by2);
    ctx.globalAlpha = 1;
  }
}

function hud() {
  const g = G; if (!g) return;
  $('nameA').textContent = g.teamName('A'); $('nameB').textContent = g.teamName('B');
  $('score').textContent = `${g.score.A} : ${g.score.B}`;
  $('clock').textContent = g.sport.clock(Math.min(1, g.t / g.sport.duration), g);
  const acc = g.stats.calls ? g.stats.correct / g.stats.calls : null;
  $('mAcc').style.width = (acc === null ? 0 : acc * 100) + '%'; $('vAcc').textContent = acc === null ? '-' : Math.round(acc * 100) + '%';
  $('mHype').style.width = g.hype + '%'; $('vHype').textContent = Math.round(g.hype);
  $('mSus').style.width = Math.min(100, g.sus) + '%'; $('vSus').textContent = Math.round(Math.min(100, g.sus));
  $('vMoney').textContent = g.money.toLocaleString() + '만원';
  if (g.mode === 'decide') {
    $('dTimer').textContent = Math.ceil(g.decideT) + '초';
    $('dTimer').classList.toggle('low', g.decideT < 3);
  }
}

// ---------------- 루프 ----------------
function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000 || 0)); lastT = now;
  const g = G;
  if (g && !g.ended && !g.paused) {
    g.clock += dt;
    if (g.mode === 'stage') stepStage(g, dt);
    else if (g.mode === 'play') {
      tickActs(g, dt);
      g.t += dt;
      g.hypeSum += g.hype * dt;
      // 후반으로 갈수록 관중이 조금 더 빨리 식는다 (초반 초당 0.25 → 막판 약 0.8)
      g.hype = Math.max(0, g.hype - dt * 0.25 * (1 + 2.2 * matchProgress(g) ** 1.5));
      g.sus = Math.max(0, g.sus - dt * 0.15);
      stepBall(g, dt);
      if (g.sport.kind === 'net') simNet(g, dt); else if (g.sport.kind === 'bat') simBat(g, dt); else simInvasion(g, dt);
      g.nextInc -= dt;
      if (g.nextInc <= 0) tryIncident(g);
      if (g.mode === 'play') checkBreak(g);
      if (g.mode === 'play') maybeOffer(g);
      const s = g.sport;
      const setOver = s.winPoints && Math.max(g.score.A, g.score.B) >= s.winPoints && Math.abs(g.score.A - g.score.B) >= 2;
      if (g.t >= s.duration || setOver || (s.done && s.done(g))) endGame(g, false);
    } else if (g.mode === 'break') stepBreak(g, dt);
    else if (g.mode === 'prematch') {
      if (V3.preReady || !V3.ok || V3.mode !== 'ref') { g.mode = 'play'; V3.preReady = false; SFX.whistle(true); g.feed(`${g.teamName('A')} vs ${g.teamName('B')} — 경기 시작!`, 'goal'); }
    } else if (g.mode === 'decide') {
      g.decideT -= dt; g.clueT += dt;
      if (C3.ok && !C3.lost && g.inc.draw3d) {
        cctx.clearRect(0, 0, clueCv.width, CLUE_H);
        g.inc.draw3d(C3, cctx, clueCv.width, CLUE_H, g.clueT);
      } else g.inc.draw(cctx, clueCv.width, CLUE_H, g.clueT);
      drawClueLegend(g);
      if (g.decideT <= 0) { g.stats.timeouts++; decide(g.inc.idle || g.inc.options[0].key, true); }
    }
    for (const b of g.bubbles) b.life -= dt;
    g.bubbles = g.bubbles.filter(b => b.life > 0);
  }
  if (!G && !LIFE.active) stepDemo(dt, now);
  SFX.crowd(G ? G.hype : 0, !!(G && !G.ended && !G.paused));
  draw(now); hud();
  requestAnimationFrame(frame);
}

// 메뉴 뒤 시범 경기: 판정·뒷돈 없이 경기만 돌린다. 끝나면 새로 시작.
function stepDemo(dt, now) {
  if (!DEMO || DEMO.sport.id !== sportId || DEMO.over) DEMO = newGame(sportId, true);
  const g = DEMO, s = g.sport;
  g.t += dt; g.clock += dt;
  g.hype = 50 + Math.sin(now / 2500) * 30;
  stepBall(g, dt);
  if (s.kind === 'net') simNet(g, dt); else if (s.kind === 'bat') simBat(g, dt); else simInvasion(g, dt);
  const setOver = s.winPoints && Math.max(g.score.A, g.score.B) >= s.winPoints;
  if (g.t >= s.duration || setOver || (s.done && s.done(g))) g.over = true;
}

function resize() {
  const r = cv.getBoundingClientRect();
  cv.width = Math.round(r.width); cv.height = Math.round(r.height);
  V3.resize(cv.width, cv.height);
}

function toggleCam() {
  if (!V3.ok) return;
  const m = V3.toggleMode();
  if (m === 'tv') V3.resetRef(G); // 중계 시점으로 돌아가면 심판은 다시 공을 따라간다
  $('camBtn').textContent = m === 'ref' ? '👁 심판 시점' : '📺 중계 시점';
  $('camBtn').classList.toggle('ref', m === 'ref');
}

// ---------------- 메뉴 / 규칙 ----------------
function showRules(id) {
  $('rulesSport').textContent = '· ' + SPORTS[id].name;
  $('rulesBody').innerHTML = SPORTS[id].rules;
}
function buildMenu() {
  const box = $('sportPick'); box.innerHTML = '';
  for (const s of Object.values(SPORTS)) {
    const b = document.createElement('button');
    b.innerHTML = `<span class="ic">${s.icon}</span>${s.name}<small>${s.blurb}</small>`;
    b.classList.toggle('on', s.id === sportId);
    b.onclick = () => { sportId = s.id; buildMenu(); showRules(sportId); };
    box.appendChild(b);
  }
  const sv = STORY.hasSave();
  $('storyCont').classList.toggle('hidden', !sv || sv.day <= 1 && !sv.last);
  if (sv) $('storyCont').textContent = `▶ 이어하기 (${sv.day}일차)`;
}
function setPaused(on) {
  if (!G || G.ended) on = false;
  if (G) G.paused = on;
  $('pause').classList.toggle('hidden', !on);
  $('pauseBtn').classList.toggle('on', on);
  $('pauseBtn').textContent = on ? '▶ 계속' : '⏸ 멈춤';
}
function toMenu() {
  $('breakBanner').classList.add('hidden');
  setPaused(false); G = null;
  STORY.on = false; LIFE.stop();
  ['result', 'decision', 'offer'].forEach(id => $(id).classList.add('hidden'));
  $('pauseBtn').classList.add('hidden'); $('camBtn').classList.add('hidden'); $('soundBtn').classList.add('hidden');
  $('feed').innerHTML = '';
  $('rules').classList.remove('collapsed');
  buildMenu(); $('menu').classList.remove('hidden');
}

// ---------------- 경기 전 브리핑 ----------------
const BRIEF_PAGES = [
  { title: '알아둘 전문 용어', html: s => '<div class="terms">' + s.terms.map(([k, v]) => `<div><b>${k}</b><span>${v}</span></div>`).join('') + '</div>' },
  { title: '경기 규칙', html: s => s.rules },
  { title: '판정 요령', html: () => HOW_TO }
];
function openBrief() {
  briefPage = 0;
  showRules(sportId);
  $('menu').classList.add('hidden');
  $('brief').classList.remove('hidden');
  renderBrief();
}
function renderBrief() {
  const s = SPORTS[sportId], pg = BRIEF_PAGES[briefPage], last = briefPage === BRIEF_PAGES.length - 1;
  $('bSport').textContent = `${s.icon} ${s.name} · 경기 전 브리핑`;
  $('bSteps').innerHTML = BRIEF_PAGES.map((_, i) => `<i class="${i <= briefPage ? 'on' : ''}"></i>`).join('');
  $('bTitle').textContent = `${briefPage + 1}. ${pg.title}`;
  $('bBody').innerHTML = pg.html(s);
  $('bBody').scrollTop = 0;
  $('bPrev').disabled = briefPage === 0;
  $('bNext').textContent = last ? '경기 시작 ▶' : '다음 →';
}
// 이야기 모드에서 심판실 브리핑을 마치면 바로 경기 대신 터널로 간다
function beginFromBrief() { if (STORY.on && LIFE.wantsBrief()) LIFE.afterBrief(); else start(); }
function briefNext() { if (briefPage >= BRIEF_PAGES.length - 1) beginFromBrief(); else { briefPage++; renderBrief(); } }

function start(prematch) {
  $('breakBanner').classList.add('hidden');
  prematch = prematch === true;
  setPaused(false);
  if (V3.ok) { V3.resetRef(null); V3.ctl.keys = {}; }
  DEMO = null;
  showRules(sportId);
  ['menu', 'brief', 'result', 'decision', 'offer'].forEach(id => $(id).classList.add('hidden'));
  $('pauseBtn').classList.remove('hidden');
  if (V3.ok) $('camBtn').classList.remove('hidden');
  $('soundBtn').classList.remove('hidden');
  SFX.init(); if (!prematch) setTimeout(() => SFX.whistle(true), 150); // 경기 시작 휘슬
  $('rules').classList.add('collapsed'); // 경기 중에는 접어서 경기장을 가리지 않게
  $('feed').innerHTML = '';
  G = newGame(sportId);
  G.hype = Math.min(100, G.hype + STORY.hypeBonus()); // 케이크 먹고 기분 좋게 출근한 날
  if (prematch && V3.ok) {
    // 경기 전: 선수들은 제자리에 서 있고, 심판(나)이 직접 걸어가 자리를 잡으면 휘슬
    G.mode = 'prematch';
    if (V3.mode !== 'ref') toggleCam();
    G.feed('🚶 노란 표시(심판 자리)까지 걸어가면 경기가 시작됩니다', '');
  } else G.feed(`${G.teamName('A')} vs ${G.teamName('B')} — 경기 시작!`, 'goal');
}

$('startBtn').onclick = openBrief;
function toggleSound() { const on = SFX.toggle(); $('soundBtn').textContent = on ? '🔊 소리' : '🔇 소리 끔'; $('soundBtn').classList.toggle('on', !on); }
$('soundBtn').onclick = toggleSound;
$('soundBtn').textContent = SFX.on ? '🔊 소리' : '🔇 소리 끔';
$('bNext').onclick = briefNext;
$('bPrev').onclick = () => { if (briefPage > 0) { briefPage--; renderBrief(); } };
$('bSkip').onclick = beginFromBrief;
$('againBtn').onclick = () => { if (STORY.on) LIFE.goHome(); else toMenu(); };
$('storyNew').onclick = () => { if (!V3.ok) { alert('이야기 모드는 3D(WebGL)가 되는 브라우저에서만 할 수 있습니다. 자유 경기를 해 주세요.'); return; } SFX.init(); $('menu').classList.add('hidden'); LIFE.newStory(); };
$('storyCont').onclick = () => { if (!V3.ok) return; SFX.init(); $('menu').classList.add('hidden'); LIFE.continueStory(); };
$('nClose').onclick = () => LIFE.closeNews();
$('lifeSkip').onclick = () => LIFE.skip();
// 경기장에 도착하면 그날 종목의 브리핑부터
LIFE.setOnArrive(sp => { sportId = sp; start(true); }); // 터널을 나오면 경기장 사이드라인에서 시작
$('pauseBtn').onclick = () => setPaused(!(G && G.paused));
$('camBtn').onclick = toggleCam;
$('resumeBtn').onclick = () => setPaused(false);
$('restartBtn').onclick = start;
$('quitBtn').onclick = toMenu;
document.addEventListener('visibilitychange', () => { if (document.hidden && G && !G.ended) setPaused(true); });
$('dReplayBtn').onclick = replay;
$('offerYes').onclick = () => answerOffer(true);
$('offerNo').onclick = () => answerOffer(false);
$('rulesToggle').onclick = () => $('rules').classList.toggle('collapsed');
addEventListener('keydown', e => {
  if (!$('brief').classList.contains('hidden')) {
    if (e.key === 'Enter' || e.key === 'ArrowRight') briefNext();
    if (e.key === 'ArrowLeft' && briefPage > 0) { briefPage--; renderBrief(); }
    return;
  }
  if (!G) return;
  if (refKey(e, true)) return;
  if (e.key === 'v' || e.key === 'V') { toggleCam(); return; }
  if (e.key === 'm' || e.key === 'M') { toggleSound(); return; }
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { setPaused(!G.paused); return; }
  if (G.paused) return;
  if (G.mode === 'decide') {
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= G.inc.options.length) decide(G.inc.options[n - 1].key);
    if (e.key === 'r' || e.key === 'R') replay();
  }
});
// 심판 시점 직접 조작: WASD·방향키로 걷기, 마우스(또는 손가락)로 끌어서 둘러보기, F로 자동 시점
const REF_KEYS = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
function clearRefKeys() { if (V3.ok && V3.ctl) V3.ctl.keys = {}; }
function refKey(e, down) {
  if (!V3.ok) return false;
  if (!down) { const k = REF_KEYS[e.code]; if (k) V3.ctl.keys[k] = false; if (!e.shiftKey) V3.ctl.run = false; return !!k; }
  if (V3.mode !== 'ref') return false;
  V3.ctl.run = e.shiftKey;
  if (down && e.code === 'KeyF') { V3.ctl.manualLook = false; return true; } // 공 쪽으로 한 번 고개 돌리기
  const k = REF_KEYS[e.code];
  if (!k) return false;
  V3.ctl.keys[k] = down; e.preventDefault();
  return true;
}
addEventListener('keyup', e => refKey(e, false));
addEventListener('blur', clearRefKeys);
document.addEventListener('visibilitychange', clearRefKeys);
let lookDrag = null;
function lookStart(x, y) { if (G && V3.ok && V3.mode === 'ref') { lookDrag = [x, y]; cv.classList.add('looking'); return true; } return false; }
function lookMove(x, y) { if (!lookDrag) return; V3.lookDrag(x - lookDrag[0], y - lookDrag[1]); lookDrag = [x, y]; }
function lookEnd() { lookDrag = null; cv.classList.remove('looking'); }
cv.addEventListener('mousedown', e => { if (lookStart(e.clientX, e.clientY)) e.preventDefault(); });
addEventListener('mousemove', e => { if (lookDrag && e.buttons === 0) { lookEnd(); return; } lookMove(e.clientX, e.clientY); });
addEventListener('mouseup', lookEnd);
cv.addEventListener('contextmenu', e => { if (G && V3.mode === 'ref') e.preventDefault(); });
cv.addEventListener('touchstart', e => { const t = e.touches[0]; if (t && lookStart(t.clientX, t.clientY)) e.preventDefault(); }, { passive: false });
cv.addEventListener('touchmove', e => { const t = e.touches[0]; if (t && lookDrag) { lookMove(t.clientX, t.clientY); e.preventDefault(); } }, { passive: false });
cv.addEventListener('touchend', lookEnd);
addEventListener('resize', resize);
V3.init();
C3.init(); document.body.classList.toggle('c3', C3.ok);
resize(); buildMenu(); showRules(sportId);
requestAnimationFrame(frame);
