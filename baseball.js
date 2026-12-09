// 야구: 종목 정의, 경기 진행(투구·타격·주루), 판정 상황.
// 다른 종목과 달리 공격(타격)과 수비가 이닝마다 번갈아 바뀐다. g.poss = 지금 타격 중인 팀.
'use strict';

const BB = {
  home: [0.5, 0.9],
  bases: [[0.644, 0.72], [0.5, 0.54], [0.356, 0.72]], // 1루, 2루, 3루
  mound: [0.5, 0.72],
  dugout: { A: [0.04, 0.96], B: [0.96, 0.96] },
  innings: 3
};

SPORTS.baseball = {
  id: 'baseball', name: '야구', icon: '⚾', blurb: '9 대 9 · 3이닝',
  teams: ['광주 타이거스', '잠실 베어스'],
  kind: 'bat', aspect: 1.25, perSide: 9, pad: [0, 0.02],
  // 수비 위치: 투수, 포수, 1루, 2루, 유격, 3루, 좌익, 중견, 우익
  formation: [[0.5, 0.72], [0.5, 0.96], [0.63, 0.65], [0.58, 0.52], [0.42, 0.52], [0.37, 0.65], [0.22, 0.36], [0.5, 0.2], [0.78, 0.36]],
  speed: 0.22, duration: 330,
  clock(f, g) {
    if (!g || !g.bb) return '1회초';
    const b = g.bb, inn = Math.floor(b.half / 2) + 1;
    if (b.half >= BB.innings * 2) return '경기 종료';
    return `${inn}회${b.half % 2 ? '말' : '초'} · B${b.balls} S${b.strikes} O${b.outs}`;
  },
  progress(g) { return g.bb ? (g.bb.half + g.bb.outs / 3) / (BB.innings * 2) : 0; },
  done(g) { return g.bb && g.bb.half >= BB.innings * 2; },
  drawField(ctx, P, r) {
    const a = P(0, 0), b = P(1, 1);
    ctx.fillStyle = '#2f7d32'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    const h = P(...BB.home);
    const R = 0.75 * r.h;
    // 외야 잔디 줄무늬 + 펜스
    ctx.save(); ctx.beginPath(); ctx.moveTo(h[0], h[1]); ctx.arc(h[0], h[1], R, -Math.PI * 0.75, -Math.PI * 0.25); ctx.closePath(); ctx.clip();
    for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#2a7230' : '#338a37'; ctx.fillRect(a[0], a[1] + i * r.h / 12, r.w, r.h / 12); }
    ctx.restore();
    ctx.strokeStyle = '#1b4d1e'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(h[0], h[1], R, -Math.PI * 0.75, -Math.PI * 0.25); ctx.stroke();
    // 내야 흙
    ctx.fillStyle = '#b9824f';
    ctx.beginPath(); ctx.arc(h[0], h[1], 0.5 * r.h, -Math.PI * 0.75, -Math.PI * 0.25); ctx.lineTo(h[0], h[1]); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2f7d32';
    const bs = BB.bases.map(p => P(...p));
    ctx.beginPath(); ctx.moveTo(h[0], h[1] - 0.05 * r.h); ctx.lineTo(bs[0][0] - 0.035 * r.w, bs[0][1]); ctx.lineTo(bs[1][0], bs[1][1] + 0.05 * r.h); ctx.lineTo(bs[2][0] + 0.035 * r.w, bs[2][1]); ctx.closePath(); ctx.fill();
    // 파울 라인
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    line(ctx, [h, [h[0] - R * Math.SQRT1_2, h[1] - R * Math.SQRT1_2]]);
    line(ctx, [h, [h[0] + R * Math.SQRT1_2, h[1] - R * Math.SQRT1_2]]);
    // 마운드, 베이스, 홈플레이트
    const m = P(...BB.mound);
    ctx.fillStyle = '#c99462'; ctx.beginPath(); ctx.arc(m[0], m[1], 0.035 * r.h, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    for (const p of bs) { ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(Math.PI / 4); ctx.fillRect(-6, -6, 12, 12); ctx.restore(); }
    ctx.beginPath(); ctx.moveTo(h[0] - 6, h[1] - 6); ctx.lineTo(h[0] + 6, h[1] - 6); ctx.lineTo(h[0] + 6, h[1]); ctx.lineTo(h[0], h[1] + 6); ctx.lineTo(h[0] - 6, h[1]); ctx.closePath(); ctx.fill();
  },
  goalPos() { return BB.home; },
  incidents: ['strikezone', 'firstbase', 'fairfoul'],
  rules: `
    <h4>기본 규칙</h4>
    <ul>
      <li>두 팀이 번갈아 공격합니다. 아웃 <b>3개</b>가 되면 공수가 바뀌고, <b>3이닝</b> 뒤 점수가 높은 팀이 이깁니다.</li>
      <li>스트라이크 <b>3개</b>면 삼진 아웃, 볼 <b>4개</b>면 볼넷으로 1루에 나갑니다.</li>
      <li>주자가 1·2·3루를 돌아 홈을 밟으면 <b>1점</b>.</li>
    </ul>
    <h4>심판이 판정할 것</h4>
    <ul>
      <li><b>스트라이크 / 볼</b> — 공이 스트라이크 존(점선 상자)을 조금이라도 스치면 스트라이크. 완전히 벗어나면 볼. 포수가 미트를 존 안으로 끌어와도(프레이밍) 공이 지나간 위치로 판정합니다.</li>
      <li><b>1루 세이프 / 아웃</b> — 공이 1루수 글러브에 먼저 들어가면 아웃. 타자 발이 베이스를 먼저 밟거나 <b>동시</b>면 세이프.</li>
      <li><b>페어 / 파울</b> — 타구가 파울 라인에 조금이라도 닿으면 페어. 라인 밖에 떨어지면 파울(2스트라이크 전이면 스트라이크 추가).</li>
    </ul>`
};

// ---------------- 경기 진행 ----------------
function bbInit(g) {
  g.bb = { half: 0, outs: 0, balls: 0, strikes: 0, bases: [null, null, null], phase: 'wait', timer: 1, order: { A: 0, B: 0 }, batter: null, swap: 0 };
  bbHalfStart(g);
}

function bbField(g) { return g.opp(g.poss); }
function bbPitcher(g) { return g.teamPlayers(bbField(g))[0]; }

function bbHalfStart(g) {
  const b = g.bb;
  g.poss = b.half % 2 ? 'B' : 'A';
  const field = bbField(g);
  g.teamPlayers(field).forEach((p, i) => {
    p.hidden = false; p.leaveT = 0;
    p.hx = g.sport.formation[i][0]; p.hy = g.sport.formation[i][1];
    p.x = p.hx; p.y = p.hy;
  });
  for (const p of g.teamPlayers(g.poss)) { p.hidden = true; p.leaveT = 0; [p.x, p.y] = BB.dugout[p.team]; p.hx = p.x; p.hy = p.y; }
  b.outs = 0; b.bases = [null, null, null];
  g.feed(`${Math.floor(b.half / 2) + 1}회${b.half % 2 ? '말' : '초'} — ${g.teamName(g.poss)} 공격`, 'goal');
  bbNextBatter(g);
}

function bbNextBatter(g) {
  const b = g.bb, team = g.poss;
  const roster = g.teamPlayers(team);
  let p;
  for (let k = 0; k < 9; k++) {
    p = roster[b.order[team] % 9]; b.order[team]++;
    if (!b.bases.includes(p)) break;
  }
  p.hidden = false; p.leaveT = 0;
  p.x = BB.home[0] - 0.035; p.y = BB.home[1]; p.hx = p.x; p.hy = p.y;
  b.batter = p; b.balls = 0; b.strikes = 0;
  b.runT = 0; b.batRunner = null; // 새 타자는 방망이를 들고 들어선다
  if (b.droppedBat) b.droppedBat.t = Math.max(b.droppedBat.t, BAT_LIE - 0.35); // 앞 타자가 놓고 간 방망이는 치움
  bbWait(g);
}

function bbWait(g, t) {
  const b = g.bb;
  b.phase = 'wait'; b.timer = t || rnd(0.9, 1.4);
  const pit = bbPitcher(g);
  g.holder = pit; g.ball.fly = null; g.ball.x = pit.x; g.ball.y = pit.y;
}

function bbOut(g, msg) {
  const b = g.bb;
  b.outs++;
  if (msg) g.feed(`${msg} (${b.outs}아웃)`);
  if (b.batter) { b.batter.hidden = true; b.batter = null; }
  b.runT = 0;
  if (b.outs >= 3) {
    b.phase = 'swap'; b.timer = 1.4; g.holder = null;
    g.feed('쓰리 아웃, 공수 교대');
    return;
  }
  bbNextBatter(g);
}

function bbScore(g, runner) {
  g.score[g.poss]++;
  runner.tx = BB.home[0]; runner.ty = BB.home[1]; runner.leaveT = 1.2;
  g.addHype(10);
  g.celebrate(g.poss, 2, '득점!');
  g.feed(`${g.teamName(g.poss)} 득점!`, 'goal');
}

// 주자 진루. n: 타자가 나간 베이스 수(4 = 홈런). force: 볼넷처럼 밀려서만 진루
function bbAdvance(g, n, force) {
  const b = g.bb, bat = b.batter;
  if (force) {
    let carry = bat;
    for (let i = 0; i < 3 && carry; i++) { const prev = b.bases[i]; b.bases[i] = carry; carry = prev; }
    if (carry) bbScore(g, carry);
  } else {
    for (let i = 2; i >= 0; i--) {
      const r = b.bases[i]; if (!r) continue;
      b.bases[i] = null;
      if (i + n >= 3) bbScore(g, r); else b.bases[i + n] = r;
    }
    if (n >= 4) bbScore(g, bat); else b.bases[n - 1] = bat;
  }
  b.bases.forEach((r, i) => { if (r) { r.hx = BB.bases[i][0]; r.hy = BB.bases[i][1]; } });
  b.batter = null;
  bbNextBatter(g);
}

function bbCallPitch(g, kind) {
  const b = g.bb;
  if (!g.demo) SFX.mitt(); // 포수 미트에 꽂히는 소리
  if (kind === 'ball') {
    b.balls++;
    if (b.balls >= 4) { g.feed(`볼넷! ${g.teamName(g.poss)} 출루`); bbAdvance(g, 1, true); return; }
  } else {
    b.strikes++;
    if (b.strikes >= 3) { g.addHype(4); bbOut(g, '삼진 아웃!'); return; }
  }
  bbWait(g);
}

function bbFoul(g) {
  const b = g.bb;
  if (b.strikes < 2) b.strikes++;
  g.feed('파울');
  const p = b.batter;
  if (p && b.batRunner === p) { // 1루로 뛰던 타자는 타석으로 돌아온다
    p.x = p.hx = BB.home[0] - 0.035; p.y = p.hy = BB.home[1];
  }
  b.runT = 0; b.batRunner = null;
  bbWait(g);
}

const HIT_NAME = { 1: '안타', 2: '2루타', 3: '3루타', 4: '홈런!!' };
function bbHit(g, n) {
  g.addHype(n === 4 ? 25 : 4 + n * 3);
  if (n === 4) g.celebrate(g.poss, 3, '홈런!!');
  g.feed(`${g.teamName(g.poss)} ${HIT_NAME[n]}`, n === 4 ? 'goal' : '');
  bbAdvance(g, n);
}

// 공이 홈에 도착했을 때 결과를 정한다
function bbPitchResult(g) {
  const r = Math.random();
  if (r < 0.34) return bbCallPitch(g, 'ball');
  if (r < 0.52) return bbCallPitch(g, 'strike');
  g.bb.swingT = BAT_SWING; // 아래 세 경우는 모두 방망이를 휘두른다
  if (r < 0.62) { g.feed('헛스윙'); return bbCallPitch(g, 'strike'); }
  if (r < 0.77) return bbFoul(g);
  bbInPlay(g);
}

function bbInPlay(g) {
  const b = g.bb, r = Math.random();
  let kind, n = 0;
  if (r < 0.36) kind = 'ground'; else if (r < 0.6) kind = 'fly';
  else { kind = 'hit'; const q = Math.random(); n = q < 0.6 ? 1 : q < 0.82 ? 2 : q < 0.87 ? 3 : 4; }
  const ang = rnd(-0.7, 0.7) - Math.PI / 2;
  const dist = kind === 'ground' ? rnd(0.22, 0.32) : kind === 'fly' ? rnd(0.45, 0.68) : n === 4 ? 0.85 : rnd(0.4, 0.66);
  const tx = BB.home[0] + Math.cos(ang) * dist * 0.8, ty = BB.home[1] + Math.sin(ang) * dist;
  const fielder = g.nearest(bbField(g), tx, ty);
  fielder.tx = tx; fielder.ty = ty; fielder.chase = true;
  // 타자는 스윙을 끝까지 마친 뒤 방망이를 내려놓고 1루로 달린다 (simBat 에서 처리)
  if (b.batter) b.runT = BAT_SWING + 0.15;
  b.phase = 'play';
  fly(g, tx, ty, kind === 'ground' ? 0.7 : 1.1, kind === 'ground' ? 0 : n === 4 ? 0.5 : 0.25, () => {
    fielder.chase = false;
    if (kind === 'ground') bbOut(g, pick(['땅볼 아웃', '내야 땅볼, 1루에서 아웃']));
    else if (kind === 'fly') bbOut(g, pick(['뜬공 아웃', '외야 플라이 아웃']));
    else bbHit(g, n);
  });
}

function simBat(g, dt) {
  const b = g.bb;
  if (b.swingT > 0) b.swingT -= dt;
  if (b.runT > 0) {
    b.runT -= dt;
    if (b.runT <= 0 && b.batter) {
      const p = b.batter;
      b.droppedBat = { x: p.x, y: p.y, t: 0 };
      b.batRunner = p;
      p.hx = BB.bases[0][0]; p.hy = BB.bases[0][1];
    }
  }
  if (b.droppedBat && (b.droppedBat.t += dt) > BAT_LIE) b.droppedBat = null;
  for (const p of g.players) {
    if (p.leaveT > 0) { p.leaveT -= dt; if (p.leaveT <= 0) { p.hidden = true; [p.x, p.y] = BB.dugout[p.team]; } continue; }
    if (!p.chase) { p.tx = p.hx; p.ty = p.hy; }
  }
  moveAll(g, dt, g.sport.speed);
  if (b.phase === 'swap') {
    b.timer -= dt;
    if (b.timer <= 0) { b.half++; if (b.half < BB.innings * 2) bbHalfStart(g); }
    return;
  }
  if (b.phase === 'wait') {
    b.timer -= dt;
    if (b.timer <= 0) {
      b.phase = 'pitch';
      fly(g, BB.home[0], BB.home[1] - 0.01, 0.45, 0, () => bbPitchResult(g));
    }
  }
}

// ---------------- 방망이 ----------------
const BAT_SWING = 0.35; // 스윙에 걸리는 시간(초)
// 타자 손에 든 방망이. 평소엔 포수 쪽으로 눕혀 들고, 스윙하면 홈플레이트 위를 지나 투수 쪽으로 돌아간다.
const BAT_LIE = 3.2;  // 내려놓은 방망이가 땅에 남아 있는 시간(초)
// 방망이 각도: 포수 쪽(뒤)으로 눕혀 듦 → 홈플레이트 위를 지나 → 투수 쪽으로 휘두른 뒤 왼쪽으로 마무리
const BAT_REST = 2.2, BAT_FINISH = -2.4;

// 방망이 모양 (손잡이 끝이 원점, +x 방향으로 뻗음)
function bbBatShape(ctx, len, th, sh) {
  ctx.fillStyle = 'rgba(0,0,0,.3)'; // 그림자
  ctx.beginPath(); ctx.moveTo(sh, sh); ctx.lineTo(len * 0.45 + sh, -th * 0.12 + sh); ctx.lineTo(len + sh, -th * 0.3 + sh); ctx.lineTo(len + sh, th * 0.3 + sh); ctx.lineTo(len * 0.45 + sh, th * 0.12 + sh); ctx.closePath(); ctx.fill();
  // 손잡이는 가늘고 끝(배럴)은 굵게
  const gr = ctx.createLinearGradient(0, -th * 0.3, 0, th * 0.3);
  gr.addColorStop(0, '#e8c48a'); gr.addColorStop(0.5, '#c8954f'); gr.addColorStop(1, '#8a5a2b');
  ctx.fillStyle = gr; ctx.strokeStyle = '#5c3a17'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, -th * 0.1); ctx.lineTo(len * 0.45, -th * 0.12); ctx.quadraticCurveTo(len * 0.7, -th * 0.3, len, -th * 0.28);
  ctx.arc(len, 0, th * 0.28, -Math.PI / 2, Math.PI / 2); ctx.quadraticCurveTo(len * 0.7, th * 0.3, len * 0.45, th * 0.12); ctx.lineTo(0, th * 0.1); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5c3a17'; ctx.beginPath(); ctx.arc(-th * 0.05, 0, th * 0.16, 0, Math.PI * 2); ctx.fill(); // 노브
}

// 타자 손에 든 방망이. 평소엔 포수 쪽으로 눕혀 들고, 스윙하면 홈플레이트 위를 지나 투수 쪽으로 돌아간다.
// 공을 친 뒤에는 방망이를 옆으로 던져 놓고 달리므로, 땅에 떨어진 방망이를 따로 그린다.
function bbDrawBat(ctx, g, P, pr) {
  const b = g.bb;
  if (!b) return;
  const len = pr * 3.8, th = pr * 1.35; // 길이·굵기
  const d = b.droppedBat;
  if (d) {
    // 손에서 놓은 방망이: 빙글 돌며 옆으로 떨어져 한 번 튀고, 잠시 뒤 사라진다
    const [x, y] = P(d.x, d.y);
    const k = Math.min(1, d.t / 0.45), e = 1 - (1 - k) * (1 - k);
    const sx = x + pr * 0.75, sy = y - pr * 0.15;      // 놓는 순간의 손 위치
    const ex = x - pr * 2.2, ey = y + pr * 1.5;        // 떨어진 자리 (타석 뒤쪽, 포수 옆)
    const hop = Math.sin(k * Math.PI) * pr * 1.4 + (k > 0.7 ? Math.sin((k - 0.7) / 0.3 * Math.PI) * pr * 0.25 : 0);
    ctx.save();
    ctx.globalAlpha = Math.min(1, (BAT_LIE - d.t) / 0.5);
    ctx.translate(sx + (ex - sx) * e, sy + (ey - sy) * e - hop);
    ctx.rotate(BAT_FINISH - 6.7 * e); // 스윙 방향으로 한 바퀴 돌고 왼쪽으로 비스듬히 눕는다
    bbBatShape(ctx, len, th, 2 + hop * 0.5);
    ctx.restore();
  }
  const p = b.batter;
  if (!p || p.hidden || p === b.batRunner) return;
  const [x, y] = P(p.x, p.y);
  const hx = x + pr * 0.75, hy = y - pr * 0.15; // 손 위치: 홈플레이트 쪽
  let ang = BAT_REST;
  if (b.swingT > 0) {
    const k = 1 - b.swingT / BAT_SWING;
    ang = BAT_REST + (BAT_FINISH - BAT_REST) * (1 - (1 - k) * (1 - k));
  } else if (b.runT > 0) ang = BAT_FINISH; // 친 직후: 스윙을 끝낸 자세로 잠깐 멈춤
  ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang);
  bbBatShape(ctx, len, th, 2);
  ctx.restore();
  if (b.swingT > 0 && b.swingT < BAT_SWING * 0.7) { // 스윙 궤적
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(hx, hy, len * 0.95, ang, BAT_REST); ctx.stroke(); // 지나온 자리
  }
}

// ---------------- 판정 상황 ----------------
INCIDENTS.strikezone = function (g) {
  const att = g.poss, def = g.opp(att);
  const off = rnd(-3, 19); // 공 중심과 존 가장자리 사이 거리(px), 양수 = 바깥
  const truth = off <= 8 ? 'strike' : 'ball';
  const frame = chance(0.3);
  const side = pick(['left', 'right', 'top', 'bottom']);
  const b = g.bb;
  return {
    title: '스트라이크? 볼?', at: BB.home, attack: att, truth, obstructed: frame,
    desc: `${b.balls}볼 ${b.strikes}스트라이크. ${g.teamName(def)} 투수의 공이 존 ${{ left: '안쪽', right: '바깥쪽', top: '높은 쪽', bottom: '낮은 쪽' }[side]} 끝에 걸쳤다. 타자는 지켜봤다.` + (frame ? ' 포수가 미트를 존 안으로 슬쩍 끌어온다.' : ''),
    options: [
      { key: 'strike', label: '스트라이크', favors: def, apply: () => bbCallPitch(g, 'strike') },
      { key: 'ball', label: '볼', favors: att, apply: () => bbCallPitch(g, 'ball') }
    ],
    replay: truth === 'strike' ? '판독: 공 가장자리가 존 끝을 스쳤다. 스트라이크.' : '판독: 공이 존에서 완전히 벗어났다. 볼.',
    draw3d(K, ctx, w, h, t) { SC3.strikezone(K, ctx, t, { att, def, off, side, frame }); },
    draw(ctx, w, h, t) {
      bg(ctx, w, h, '#3a2a1c');
      const p = phase(t, 2.4);
      const zx0 = 110, zx1 = 190, zy0 = 40, zy1 = 125;
      ctx.fillStyle = '#eee';
      ctx.beginPath(); ctx.moveTo(125, 150); ctx.lineTo(175, 150); ctx.lineTo(175, 158); ctx.lineTo(150, 168); ctx.lineTo(125, 158); ctx.closePath(); ctx.fill();
      stick(ctx, 55, 165, TEAMCOL[att], { armR: [16, -14] });
      ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5;
      ctx.strokeRect(zx0, zy0, zx1 - zx0, zy1 - zy0); ctx.setLineDash([]);
      const midX = (zx0 + zx1) / 2, midY = (zy0 + zy1) / 2;
      const fx = side === 'left' ? zx0 - off : side === 'right' ? zx1 + off : midX;
      const fy = side === 'top' ? zy0 - off : side === 'bottom' ? zy1 + off : midY;
      const q = clamp01(p / 0.45);
      const bx = lerp(150, fx, q), by = lerp(55, fy, q);
      if (p < 0.45) ball(ctx, bx, by, 2 + q * 6);
      else {
        // 공이 지나간 자리(궤적 추적 표시)
        if (!frame) { ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(fx, fy, 8, 0, Math.PI * 2); ctx.stroke(); }
        if (frame) {
          // 프레이밍: 미트가 존 안으로 이동하며 공을 가린다
          const mq = clamp01((p - 0.45) / 0.25);
          const mx = lerp(fx, midX + (fx - midX) * 0.6, mq), my = lerp(fy, midY + (fy - midY) * 0.6, mq);
          ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.ellipse(mx, my, 20, 17, 0, 0, Math.PI * 2); ctx.fill();
        } else ball(ctx, fx, fy, 8);
      }
      label(ctx, '포수 뒤 카메라 · 점선 = 스트라이크 존', 8, 16);
    }
  };
};

INCIDENTS.firstbase = function (g) {
  const att = g.poss, def = g.opp(att);
  const diff = (chance(0.5) ? 1 : -1) * rnd(0.012, 0.07); // 양수 = 공이 먼저(아웃)
  const truth = diff > 0 ? 'out' : 'safe';
  const obs = chance(0.22);
  return {
    title: '1루 세이프? 아웃?', at: BB.bases[0], attack: att, truth, obstructed: obs,
    desc: `${g.teamName(att)} 타자의 내야 땅볼! 유격수가 1루로 송구, 타자가 전력 질주한다. 거의 동시다!` + (obs ? OBS_TEXT : ''),
    options: [
      { key: 'safe', label: '세이프 — 내야 안타', favors: att, apply: () => bbHit(g, 1) },
      { key: 'out', label: '아웃', favors: def, apply: () => bbOut(g, '1루 아웃') }
    ],
    replay: truth === 'out' ? '판독: 공이 글러브에 들어간 뒤에 발이 베이스를 밟았다. 아웃.' : '판독: 발이 베이스를 먼저 밟았다. 세이프.',
    draw3d(K, ctx, w, h, t) { SC3.firstbase(K, ctx, t, { att, def, diff, obs }); },
    draw(ctx, w, h, t) {
      bg(ctx, w, h, '#b9824f');
      const P = 3.0, p = phase(t, P);
      const tc = 0.55, tf = tc + diff;
      const baseX = 175;
      ctx.fillStyle = '#fff'; ctx.fillRect(baseX - 12, 148, 24, 6);
      stick(ctx, 200, 152, TEAMCOL[def], { armL: [-24, -6] });
      const rx = p < tf ? lerp(20, baseX - 4, p / tf) : baseX - 4 + (p - tf) * 120;
      stick(ctx, rx, 152, TEAMCOL[att], { legs: p * 40 });
      const bq = clamp01(p / tc);
      if (p < tc) ball(ctx, lerp(-5, 176, bq), lerp(70, 108, bq), 4);
      else ball(ctx, 176, 108, 4);
      if (p >= tc && p < tc + 0.05) spark(ctx, 176, 108, 7);
      if (p >= tf && p < tf + 0.05) spark(ctx, baseX, 150, 7);
      if (obs && p > 0.35 && p < 0.85) occlude(ctx, 145, 105, 80, 55, '흙먼지');
      ctx.font = '11px monospace'; ctx.fillStyle = 'rgba(255,255,255,.7)';
      ctx.fillText('frame ' + String(Math.floor(p * 90)).padStart(2, '0'), w - 70, 16);
      label(ctx, '1루 옆 카메라 (슬로모션)', 8, 16);
    }
  };
};

INCIDENTS.fairfoul = function (g) {
  const att = g.poss, def = g.opp(att);
  const off = rnd(1, 18);
  const truth = off <= 9 ? 'fair' : 'foul';
  const obs = chance(0.22);
  const side = pick(['3루', '1루']);
  return {
    title: '페어? 파울?', at: side === '1루' ? [0.8, 0.6] : [0.2, 0.6], attack: att, truth, obstructed: obs,
    desc: `${g.teamName(att)} 타자의 강한 타구가 ${side} 선상을 타고 빠져나갔다! 라인 근처에 떨어졌다.` + (obs ? OBS_TEXT : ''),
    options: [
      { key: 'fair', label: '페어 — 2루타', favors: att, apply: () => bbHit(g, 2) },
      { key: 'foul', label: '파울', favors: def, apply: () => bbFoul(g) }
    ],
    replay: truth === 'fair' ? '판독: 공 자국이 파울 라인을 물었다. 페어.' : '판독: 라인 바깥에 떨어졌다. 파울.',
    draw3d(K, ctx, w, h, t) { SC3.fairfoul(K, ctx, t, { off, obs }); },
    draw(ctx, w, h, t) {
      ctx.fillStyle = '#2f7d32'; ctx.fillRect(0, 0, 150, h);
      ctx.fillStyle = '#245e27'; ctx.fillRect(160, 0, w - 160, h);
      ctx.fillStyle = '#fff'; ctx.fillRect(150, 0, 10, h);
      label(ctx, '페어 지역', 10, 160); label(ctx, '파울', 255, 160);
      const p = phase(t, 2.4);
      const cx = 160 + off, cy = 90;
      if (p < 0.4) { const q = p / 0.4; ball(ctx, lerp(30, cx, q), lerp(10, cy, q), 5 + (1 - q) * 5); }
      else {
        ctx.fillStyle = 'rgba(40,25,10,.6)'; ctx.beginPath(); ctx.ellipse(cx, cy, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
        if (p > 0.45) { const q = (p - 0.45) / 0.55; ball(ctx, cx + q * 40, cy + q * 70, 5); }
      }
      if (obs && p > 0.2) occlude(ctx, 115, 55, 90, 70, '외야수에 가림');
      label(ctx, '파울 라인 카메라', 8, 16);
    }
  };
};
