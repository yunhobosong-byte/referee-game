// 판정 직전 장면: 판정 창을 열기 전에 경기 화면에서 그 상황이 실제로 일어나게 한다.
// 예) 태클 판정 → 수비수가 달려와 슬라이딩하고 공격수가 넘어진 뒤에 판정 창이 열린다.
// 각 장면은 init(g, s, inc) / step(g, s, inc, dt, t) → 끝나면 true / end(g, s, inc).
// 장면에 나오는 선수는 pin = true (경기 이동에서 빼고 여기서 직접 움직인다).
// 선수 동작(p.act): slide 슬라이딩, fallen 앞으로 넘어짐, fallenB 뒤로 넘어짐, kick 차기, shoot 점프슛, hit 공에 맞음.
// 공 높이(g.ball.z3, 미터)를 정해 두면 3D 화면이 그 높이에 공을 그린다.
'use strict';

const STAGES = {};

function stageDir(team) { return team === 'A' ? 1 : -1; }
function stageDist(g, a, b) { return Math.hypot(a.x - b.x, (a.y - b.y) / g.sport.aspect); }
// p를 (x, y)로 spd 속도만큼 옮긴다. 남은 거리를 돌려준다.
function stepTo(g, p, x, y, spd, dt) {
  const asp = g.sport.aspect, dx = x - p.x, dy = (y - p.y) / asp, d = Math.hypot(dx, dy);
  if (d < 1e-5) return 0;
  const st = Math.min(d, spd * dt);
  p.x += dx / d * st; p.y += dy / d * st * asp;
  return d - st;
}
function setAct(g, p, kind) {
  p.act = kind; p.actAt = g.clock; p.actHold = null;
  if (kind === 'kick' || kind === 'shoot') SFX.hit(g.sport.id, kind === 'kick' ? 1 : 0.7);
  if (kind === 'fallen' || kind === 'fallenB') SFX.hit('basketball', 0.8); // 쿵
}
function setBall(g, x, y, z3) { g.ball.fly = null; g.ball.x = x; g.ball.y = y; g.ball.z3 = z3; }
// 골키퍼(0번)를 빼고 가장 가까운 상대 선수
function nearestField(g, team, x, y, except) {
  let best = null, bd = 1e9;
  for (const p of g.teamPlayers(team)) {
    if (p === except || p.hidden || (g.sport.id === 'soccer' && p.i === 0)) continue;
    const d = (p.x - x) ** 2 + ((p.y - y) / g.sport.aspect) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best || g.nearest(team, x, y, except);
}
const easeOut = q => 1 - (1 - q) * (1 - q);

function startStage(g, id) {
  const inc = INCIDENTS[id](g);
  const st = STAGES[id];
  if (!st) { openIncident(g, id, inc); return; }
  g.stage = { id, inc, t: 0, s: {} };
  g.mode = 'stage';
  st.init(g, g.stage.s, inc);
}

function stepStage(g, dt) {
  const S = g.stage;
  S.t += dt;
  stepBall(g, dt);
  // 장면 밖 선수들은 원래 자리 쪽으로 천천히 움직인다
  moveAll(g, dt, g.sport.speed * 0.6);
  const st = STAGES[S.id];
  if (st.step(g, S.s, S.inc, dt, S.t)) {
    if (st.end) st.end(g, S.s, S.inc);
    g.stage = null;
    openIncident(g, S.id, S.inc);
  }
}

// 판정이 끝나면 넘어진 선수는 잠시 뒤 일어나고, 장면에 묶였던 선수는 다시 경기에 돌아간다.
function releaseStage(g) {
  g.ball.z3 = null;
  for (const p of g.players) {
    p.pin = false;
    if (p.act) p.actHold = 0.9;
  }
}
function tickActs(g, dt) {
  for (const p of g.players) {
    if (p.act && p.actHold != null) { p.actHold -= dt; if (p.actHold <= 0) { p.act = null; p.actHold = null; } }
  }
}

// ================= 축구 =================
STAGES.tackle = {
  init(g, s) {
    s.h = g.holder; s.dir = stageDir(s.h.team);
    s.d = nearestField(g, g.opp(s.h.team), s.h.x, s.h.y);
    s.h.pin = s.d.pin = true;
  },
  step(g, s, inc, dt, t) {
    const { h, d, dir } = s, sp = g.sport.speed;
    if (s.slid == null) {
      stepTo(g, h, h.x + dir * 0.2, h.y, sp * 0.55, dt);
      setBall(g, h.x + dir * 0.008, h.y, 0.11);
      stepTo(g, d, h.x + dir * 0.012, h.y, sp * 1.5, dt);
      if (stageDist(g, d, h) < 0.05 || t > 1.4) {
        s.slid = t; setAct(g, d, 'slide'); g.holder = null;
        const vx = h.x - d.x, vy = (h.y - d.y) / g.sport.aspect, n = Math.hypot(vx, vy) || 1;
        s.sv = [vx / n, vy / n]; s.b0 = [g.ball.x, g.ball.y];
      }
      return false;
    }
    const k = t - s.slid;
    if (k < 0.45) { const st = sp * 1.3 * (1 - k / 0.45) * dt; d.x += s.sv[0] * st; d.y += s.sv[1] * st * g.sport.aspect; }
    if (k > 0.15 && h.act !== 'fallen') setAct(g, h, 'fallen');
    if (k < 0.5) stepTo(g, h, h.x + dir, h.y, sp * 0.45 * (1 - k / 0.5), dt);
    const q = easeOut(Math.min(1, k / 0.7));
    const side = inc.truth === 'clean' ? s.sv[1] * 0.04 : 0;
    setBall(g, s.b0[0] + dir * 0.05 * q, s.b0[1] + side * q, 0.11);
    return k > 1.3;
  },
  end(g, s, inc) { inc.at = [s.h.x, s.h.y]; inc.attP = s.h; inc.defP = s.d; g.holder = s.h; }
};

STAGES.offside = {
  init(g, s) {
    const h = s.h = g.holder, dir = s.dir = stageDir(h.team), def = g.opp(h.team);
    const defs = g.teamPlayers(def).filter(p => p.i !== 0);
    s.last = defs.reduce((a, b) => (b.x * dir > a.x * dir ? b : a));
    const mates = g.teamPlayers(h.team).filter(p => p !== h && p.i !== 0);
    s.m = mates.reduce((a, b) => (Math.abs(b.x - s.last.x) < Math.abs(a.x - s.last.x) ? b : a));
    s.line = s.last.x;
    s.ry = Math.max(0.3, Math.min(0.7, s.last.y + (s.last.y < 0.5 ? 0.12 : -0.12)));
    s.R = [s.line + dir * 0.07, s.ry];
    s.goal = g.sport.goalPos(h.team);
    s.gy = s.goal[1] + rnd(-0.035, 0.035);
    h.pin = s.m.pin = s.last.pin = true;
  },
  step(g, s, inc, dt, t) {
    const { h, m, dir } = s, sp = g.sport.speed;
    stepTo(g, s.last, s.last.x + dir * 0.03, s.last.y, sp * 0.3, dt); // 수비 라인이 살짝 올라온다
    if (t < 0.6) {
      stepTo(g, h, h.x + dir * 0.1, h.y, sp * 0.5, dt);
      setBall(g, h.x + dir * 0.008, h.y, 0.11);
      stepTo(g, m, s.line, s.ry, sp * 1.1, dt);
      return false;
    }
    if (!s.passed) { s.passed = true; setAct(g, h, 'kick'); s.p0 = [g.ball.x, g.ball.y]; g.holder = null; }
    if (t < 1.15) {
      const q = (t - 0.6) / 0.55;
      setBall(g, lerp(s.p0[0], s.R[0], q), lerp(s.p0[1], s.R[1], q), 0.11);
      stepTo(g, m, s.R[0], s.R[1], sp * 1.4, dt);
      return false;
    }
    if (!s.shot) { s.shot = true; setAct(g, m, 'kick'); s.s0 = [g.ball.x, g.ball.y]; }
    const q = Math.min(1, (t - 1.15) / 0.45);
    setBall(g, lerp(s.s0[0], s.goal[0] + dir * 0.012, q), lerp(s.s0[1], s.gy, q), 0.11 + Math.sin(q * Math.PI) * 0.9 + q * 0.6);
    if (q >= 1) g.ball.z3 = 0.6;
    stepTo(g, m, m.x + dir, m.y, sp * 0.6, dt);
    if (q >= 1 && !s.cheer) { s.cheer = true; g.addHype(6); g.say(m, '골!!'); }
    return t > 2.0;
  },
  end(g, s, inc) { inc.attP = s.m; inc.defP = s.last; g.holder = null; }
};

STAGES.handball = {
  init(g, s) {
    const h = s.h = g.holder, dir = s.dir = stageDir(h.team);
    const box = g.sport.goalBox(h.team);
    s.T = [dir > 0 ? box.x0 + 0.06 : box.x1 - 0.06, rnd(0.38, 0.62)];
    s.d = nearestField(g, g.opp(h.team), s.T[0], s.T[1]);
    // 크로스는 측면에서 올린다
    s.W = [h.x, Math.abs(h.y - s.T[1]) < 0.2 ? (s.T[1] < 0.5 ? s.T[1] + 0.28 : s.T[1] - 0.28) : h.y];
    h.pin = s.d.pin = true;
  },
  step(g, s, inc, dt, t) {
    const { h, d } = s, sp = g.sport.speed;
    if (t < 0.8) {
      stepTo(g, h, s.W[0], s.W[1], sp * 1.1, dt);
      setBall(g, h.x + s.dir * 0.008, h.y, 0.11);
      stepTo(g, d, s.T[0], s.T[1], sp * 1.3, dt);
      return false;
    }
    if (!s.crossed) { s.crossed = true; setAct(g, h, 'kick'); s.c0 = [g.ball.x, g.ball.y]; g.holder = null; }
    const q = (t - 0.8) / 0.6;
    if (q < 1) {
      setBall(g, lerp(s.c0[0], d.x, q), lerp(s.c0[1], d.y, q), 0.11 + q * 1.3 + Math.sin(q * Math.PI) * 2.2);
      return false;
    }
    if (!s.hit) { s.hit = true; setAct(g, d, 'hit'); }
    const k = Math.min(1, (t - 1.4) / 0.45);
    setBall(g, d.x - (d.x - s.c0[0]) * 0.06 * k, d.y - (d.y - s.c0[1]) * 0.06 * k, Math.max(0.11, 1.4 - k * 1.3 + Math.sin(k * Math.PI) * 0.3));
    return t > 2.1;
  },
  end(g, s, inc) { inc.at = [s.d.x, s.d.y]; inc.attP = s.h; inc.defP = s.d; g.holder = null; }
};

// ================= 농구 =================
STAGES.charge = {
  init(g, s) {
    s.h = g.holder; s.hoop = g.sport.goalPos(s.h.team);
    s.d = g.nearest(g.opp(s.h.team), s.h.x, s.h.y);
    s.M = [lerp(s.h.x, s.hoop[0], 0.5), lerp(s.h.y, s.hoop[1], 0.5)];
    s.h.pin = s.d.pin = true;
  },
  step(g, s, inc, dt, t) {
    const { h, d } = s, sp = g.sport.speed;
    if (s.hit == null) {
      stepTo(g, h, s.hoop[0], s.hoop[1], sp * 1.05, dt);
      setBall(g, h.x, h.y, 0.25 + Math.abs(Math.sin(t * 8)) * 0.75);
      stepTo(g, d, s.M[0], s.M[1], sp * 1.4, dt);
      if (stageDist(g, h, d) < 0.04 || t > 1.5) { s.hit = t; setAct(g, h, 'fallenB'); setAct(g, d, 'fallenB'); g.holder = null; s.b0 = [h.x, h.y]; }
      return false;
    }
    const k = t - s.hit;
    if (k < 0.3) { const back = stageDir(h.team) * -0.05 * dt / 0.3; h.x += back; d.x -= back * 0.6; }
    const q = Math.min(1, k / 0.8);
    setBall(g, s.b0[0] + stageDir(h.team) * 0.03 * q, s.b0[1] + 0.05 * q, 0.12 + Math.abs(Math.sin(q * Math.PI * 2)) * (1 - q) * 1.1);
    return k > 1.2;
  },
  end(g, s, inc) { inc.at = [s.h.x, s.h.y]; inc.attP = s.h; inc.defP = s.d; g.holder = null; }
};

// 점프슛: 공이 림으로 날아가 들어간다
function bkShot(g, s, h, t0, t) {
  const q = Math.min(1, (t - t0) / 0.9);
  if (q < 1) setBall(g, lerp(s.s0[0], s.hoop[0], q), lerp(s.s0[1], s.hoop[1], q), lerp(2.3, 3.1, q) + Math.sin(q * Math.PI) * 1.8);
  else { const k = Math.min(1, (t - t0 - 0.9) / 0.4); setBall(g, s.hoop[0], s.hoop[1], lerp(3.05, 0.15, k)); }
}
STAGES.travel = {
  init(g, s) { s.h = g.holder; s.hoop = g.sport.goalPos(s.h.team); s.h.pin = true; },
  step(g, s, inc, dt, t) {
    const { h } = s, sp = g.sport.speed;
    if (t < 0.5) { stepTo(g, h, s.hoop[0], s.hoop[1], sp, dt); setBall(g, h.x, h.y, 0.25 + Math.abs(Math.sin(t * 8)) * 0.75); return false; }
    if (t < 1.2) { stepTo(g, h, s.hoop[0], s.hoop[1], sp * 0.45, dt); setBall(g, h.x, h.y, 1.15); g.holder = null; return false; }
    if (!s.shot) { s.shot = true; setAct(g, h, 'shoot'); s.s0 = [h.x, h.y]; }
    bkShot(g, s, h, 1.2, t);
    return t > 2.6;
  },
  end(g, s, inc) { inc.at = [s.h.x, s.h.y]; inc.attP = s.h; inc.defP = g.nearest(g.opp(s.h.team), s.h.x, s.h.y); g.holder = null; }
};
STAGES.three = {
  init(g, s) { s.h = g.holder; s.hoop = g.sport.goalPos(s.h.team); s.h.pin = true; },
  step(g, s, inc, dt, t) {
    const { h } = s;
    if (t < 0.35) { setBall(g, h.x, h.y, 1.2); g.holder = null; return false; }
    if (!s.shot) { s.shot = true; setAct(g, h, 'shoot'); s.s0 = [h.x, h.y]; }
    bkShot(g, s, h, 0.35, t);
    return t > 1.8;
  },
  end(g, s, inc) { inc.at = [s.h.x, s.h.y]; inc.attP = s.h; inc.defP = g.nearest(g.opp(s.h.team), s.h.x, s.h.y); g.holder = null; }
};

// ================= 야구 =================
// 투구: 투수가 던진 공이 홈에 도착하면 done
function bbStagePitch(g, s) {
  const b = g.bb;
  b.phase = 'pitch';
  fly(g, BB.home[0], BB.home[1] - 0.01, 0.45, 0, () => { s.arrived = true; });
}
function bbStageInit(g, s) {
  s.b = g.bb; s.wind = 0.5;
  for (const p of g.players) if (!p.hidden) p.pin = false;
}
function bbStageCommon(g, s, dt, t) {
  // 투수 와인드업 → 투구. 방망이·주자 처리는 simBat이 그대로 한다 (b.phase가 'wait'가 아니면 새 투구를 하지 않는다)
  const b = g.bb;
  if (!s.pitched) {
    b.phase = 'wait'; b.timer = Math.max(0.01, s.wind - t); // 와인드업 자세만 보여 준다
    if (t >= s.wind) { s.pitched = true; bbStagePitch(g, s); }
    return false;
  }
  simBatStage(g, dt);
  return true;
}
function simBatStage(g, dt) {
  const ph = g.bb.phase; g.bb.phase = 'stage';
  simBat(g, dt);
  g.bb.phase = ph;
}

STAGES.strikezone = {
  init(g, s) { bbStageInit(g, s); },
  step(g, s, inc, dt, t) {
    if (!bbStageCommon(g, s, dt, t)) return false;
    if (s.arrived && s.doneT == null) { s.doneT = t; const c = g.teamPlayers(bbField(g))[1]; setBall(g, c.x, c.y + 0.012, 0.9); }
    return s.doneT != null && t - s.doneT > 0.5;
  },
  end(g, s, inc) { g.bb.phase = 'call'; g.holder = null; }
};

STAGES.firstbase = {
  init(g, s) {
    bbStageInit(g, s);
    const field = bbField(g), fp = g.teamPlayers(field);
    s.ss = fp[4]; s.fb = fp[2];
    s.T = [rnd(0.4, 0.44), rnd(0.56, 0.6)];
  },
  step(g, s, inc, dt, t) {
    const b = g.bb, sp = g.sport.speed;
    if (!bbStageCommon(g, s, dt, t)) return false;
    if (s.arrived && !s.hitT) {
      s.hitT = t; b.swingT = BAT_SWING; b.runT = BAT_SWING + 0.15;
      s.ss.chase = true; s.ss.tx = s.T[0]; s.ss.ty = s.T[1];
      s.fb.chase = true; s.fb.tx = BB.bases[0][0] + 0.008; s.fb.ty = BB.bases[0][1] - 0.008;
      b.phase = 'play';
      fly(g, s.T[0], s.T[1], 0.75, 0, () => { s.fielded = t; g.holder = s.ss; });
    }
    if (!s.hitT) return false;
    // 타자 주자: 송구가 1루에 닿는 순간과 거의 같게 도착하도록 속도를 맞춘다
    const r = b.batRunner;
    if (r && !s.runStart) { s.runStart = t; s.r0 = [r.x, r.y]; r.pin = true; }
    if (s.fielded && !s.thrown && t - s.fielded > 0.25) {
      s.thrown = t; s.ss.chase = false;
      fly(g, BB.bases[0][0] + 0.006, BB.bases[0][1] - 0.006, 0.5, 0.03, () => { s.caught = t; g.holder = s.fb; });
    }
    if (s.runStart) {
      const tArr = s.thrown ? s.thrown + 0.5 + (inc.truth === 'out' ? 0.08 : -0.05) : Math.max(t + 0.6, s.runStart + 1.6);
      s.tArr = tArr;
      const q = Math.min(1, (t - s.runStart) / Math.max(0.1, tArr - s.runStart));
      if (!s.rq || q > s.rq) {
        s.rq = q;
        r.x = lerp(s.r0[0], BB.bases[0][0], q); r.y = lerp(s.r0[1], BB.bases[0][1], q);
      }
    }
    return s.caught && s.rq >= 1 && t - Math.max(s.caught, s.tArr) > 0.4;
  },
  end(g, s, inc) { s.fb.chase = false; g.bb.phase = 'call'; inc.attP = g.bb.batRunner; inc.defP = s.fb; }
};

STAGES.fairfoul = {
  init(g, s, inc) {
    bbStageInit(g, s);
    const first = inc.at[0] > 0.5;
    const base = first ? BB.bases[0] : BB.bases[2];
    // 파울 라인(홈 → 1루/3루 연장선) 위 바깥쪽 지점
    s.L = [BB.home[0] + (base[0] - BB.home[0]) * 1.75, BB.home[1] + (base[1] - BB.home[1]) * 1.75];
    inc.at = s.L;
  },
  step(g, s, inc, dt, t) {
    const b = g.bb;
    if (!bbStageCommon(g, s, dt, t)) return false;
    if (s.arrived && !s.hitT) {
      s.hitT = t; b.swingT = BAT_SWING; b.runT = BAT_SWING + 0.15; b.phase = 'play';
      const f = g.nearest(bbField(g), s.L[0], s.L[1]); f.chase = true; f.tx = s.L[0]; f.ty = s.L[1] + 0.06; s.f = f;
      fly(g, s.L[0], s.L[1], 1.0, 0.18, () => { s.landed = t; });
    }
    if (s.landed && !s.rolled) { s.rolled = true; s.l0 = t; }
    if (s.rolled) { const k = Math.min(1, (t - s.l0) / 0.5); setBall(g, s.L[0] + (s.L[0] - 0.5) * 0.1 * k, s.L[1] - 0.04 * k, 0.12 + Math.sin(k * Math.PI) * 0.5); }
    return s.rolled && t - s.l0 > 0.6;
  },
  end(g, s, inc) { if (s.f) s.f.chase = false; g.bb.phase = 'call'; inc.attP = g.bb.batter; inc.defP = s.f; g.holder = null; }
};
