// 배드민턴 복식(2 대 2): 종목 정의와 판정 상황. 진행은 referee.js의 네트 종목 로직(simNet)을 설정값으로 재사용한다.
'use strict';

const BD = { singleY: [0.075, 0.925], shortX: [0.352, 0.648] };

SPORTS.badminton = {
  id: 'badminton', name: '배드민턴', icon: '🏸', blurb: '복식 2 대 2 · 21점',
  teams: ['김해 셔틀스', '청주 윙스'],
  kind: 'net', aspect: 13.4 / 6.1, perSide: 2, pad: [0.05, 0.12],
  // 0번은 오른쪽, 1번은 왼쪽 코트를 맡는다 (A팀은 +x를 보고 있으므로 오른쪽 = +y)
  formation: [[0.26, 0.72], [0.26, 0.28]],
  passTime: [0.25, 0.45], speed: 0.38,
  duration: 260, winPoints: 21,
  net: {
    passes: 0,
    // 짝수 점수면 오른쪽 코트 선수(0번), 홀수면 왼쪽 코트 선수(1번)가 서브한다
    serverIdx(team, g) { return g.score[team] % 2 === 0 ? 0 : 1; },
    servePos(team, g) {
      const even = g.score[team] % 2 === 0;
      return team === 'A' ? [0.32, even ? 0.66 : 0.34] : [0.68, even ? 0.34 : 0.66];
    },
    target(team, serve, h) {
      if (serve) {
        // 대각선 서비스 코트: 숏 서비스 라인 ~ 복식 롱 서비스 라인, 센터 라인 반대편
        const x = rnd(0.67, 0.93);
        const y = h.y > 0.5 ? rnd(0.04, 0.47) : rnd(0.53, 0.96);
        return [team === 'A' ? x : 1 - x, y];
      }
      const x = rnd(0.56, 0.98);
      return [team === 'A' ? x : 1 - x, rnd(0.03, 0.97)];
    },
    recv: [0.94, 0.9], err: 0.06, fly: [0.8, 0.6], arc: [0.18, 0.1],
    errWords: ['셔틀콕이 네트에 걸림', '셔틀콕이 라인 밖으로'],
    winWords: ['스매시 득점!', '드롭샷 성공!', '헤어핀 득점!', '클리어로 뒤를 찔렀다!']
  },
  clock(f) { const s = Math.floor(f * 1500); return '게임 ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
  drawField(ctx, P, r) {
    const o0 = P(-0.05, -0.12), o1 = P(1.05, 1.12);
    ctx.fillStyle = '#1f4f7a'; ctx.fillRect(o0[0], o0[1], o1[0] - o0[0], o1[1] - o0[1]);
    const a = P(0, 0), b = P(1, 1);
    ctx.fillStyle = '#2e8b57'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    rectN(ctx, P, 0, 0, 1, 1);                                   // 복식 바깥선
    line(ctx, [P(0, BD.singleY[0]), P(1, BD.singleY[0])]);        // 단식 사이드라인
    line(ctx, [P(0, BD.singleY[1]), P(1, BD.singleY[1])]);
    line(ctx, [P(BD.shortX[0], 0), P(BD.shortX[0], 1)]);          // 숏 서비스 라인
    line(ctx, [P(BD.shortX[1], 0), P(BD.shortX[1], 1)]);
    line(ctx, [P(0.057, 0), P(0.057, 1)]); line(ctx, [P(0.943, 0), P(0.943, 1)]); // 복식 롱 서비스 라인
    line(ctx, [P(0, 0.5), P(BD.shortX[0], 0.5)]); line(ctx, [P(BD.shortX[1], 0.5), P(1, 0.5)]); // 센터 라인
    ctx.strokeStyle = '#eee'; ctx.lineWidth = 4;
    line(ctx, [P(0.5, -0.06), P(0.5, 1.06)]);
    ctx.strokeStyle = '#222'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
    line(ctx, [P(0.5, -0.06), P(0.5, 1.06)]); ctx.setLineDash([]);
  },
  incidents: ['shuttleline', 'servefault', 'overnet'],
  serveIncidents: ['servefault'],
  rules: `
    <h4>기본 규칙</h4>
    <ul>
      <li>셔틀콕이 상대 코트 바닥에 떨어지면 <b>1점</b>. 먼저 <b>21점</b>을 내면(2점 차 이상) 게임을 이깁니다.</li>
      <li>복식은 <b>바깥 사이드라인</b>과 맨 뒤 라인 안이 코트입니다. 두 선수 중 누구든 한 번에 바로 넘겨야 합니다.</li>
      <li>서브는 점수가 짝수면 오른쪽, 홀수면 왼쪽 서비스 코트의 선수가 하고, <b>대각선</b> 서비스 코트로 넣습니다. 복식 서브는 맨 뒤 라인이 아니라 그 안쪽 <b>롱 서비스 라인</b>까지만 인입니다.</li>
    </ul>
    <h4>심판이 판정할 것</h4>
    <ul>
      <li><b>인/아웃</b> — 셔틀콕 코르크(머리)가 라인에 조금이라도 닿으면 <b>인</b>. 라인 밖에 떨어지면 아웃.</li>
      <li><b>서비스 폴트</b> — 서브할 때 셔틀콕을 치는 순간 높이가 바닥에서 <b>1.15m</b>(빨간 점선)보다 높으면 폴트, 상대 득점.</li>
      <li><b>오버 더 네트</b> — 라켓이 네트를 넘어가 상대 코트 쪽에서 셔틀콕을 치면 반칙. 내 쪽에서 치고 라켓만 따라 넘어간 건 정상.</li>
    </ul>`
};

// 셔틀콕 그리기: 코르크 + 깃털 원뿔. dir = 깃털이 향하는 각도
function shuttle(ctx, x, y, s, dir) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(dir || 0);
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.beginPath(); ctx.moveTo(0, -3 * s); ctx.lineTo(9 * s, -6 * s); ctx.lineTo(9 * s, 6 * s); ctx.lineTo(0, 3 * s); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8d5b0'; ctx.beginPath(); ctx.arc(0, 0, 3.2 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function racket(ctx, x0, y0, x1, y1) {
  ctx.strokeStyle = '#ddd'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  const ang = Math.atan2(y1 - y0, x1 - x0);
  ctx.beginPath(); ctx.ellipse(x1 + Math.cos(ang) * 9, y1 + Math.sin(ang) * 9, 10, 7, ang, 0, Math.PI * 2); ctx.stroke();
}

INCIDENTS.shuttleline = function (g) {
  const att = g.poss, def = g.opp(att);
  const off = rnd(1, 16); // 코르크 중심과 라인 바깥 가장자리 사이(px)
  const truth = off <= 7 ? 'in' : 'out';
  const obs = chance(0.22);
  const which = pick(['사이드라인', '엔드라인']);
  const y = which === '사이드라인' ? pick([0, 1]) : rnd(0.2, 0.8);
  return {
    title: '인? 아웃?', at: [att === 'A' ? (which === '엔드라인' ? 1 : rnd(0.65, 0.9)) : (which === '엔드라인' ? 0 : rnd(0.1, 0.35)), y], attack: att, truth, obstructed: obs,
    desc: `${g.teamName(att)}의 강한 스매시가 ${g.teamName(def)} 코트 ${which} 근처에 꽂혔다! 상대는 손도 못 댔다.` + (obs ? OBS_TEXT : ''),
    options: [
      { key: 'in', label: '인 — 공격 득점', favors: att, apply: () => g.point(att, '스매시 득점!') },
      { key: 'out', label: '아웃 — 수비 득점', favors: def, apply: () => g.point(def, '스매시 아웃') }
    ],
    replay: truth === 'in' ? '판독: 코르크가 라인 바깥쪽 가장자리를 물었다. 인.' : '판독: 코르크와 라인 사이에 틈이 있다. 아웃.',
    draw3d(K, ctx, w, h, t) { SC3.shuttleline(K, ctx, t, { off, obs }); },
    draw(ctx, w, h, t) {
      ctx.fillStyle = '#2e8b57'; ctx.fillRect(0, 0, 150, h);
      ctx.fillStyle = '#1f4f7a'; ctx.fillRect(158, 0, w - 158, h);
      ctx.fillStyle = '#fff'; ctx.fillRect(150, 0, 8, h);
      label(ctx, '코트 안', 10, 160); label(ctx, '밖', 270, 160);
      const p = phase(t, 2.4);
      const cx = 158 + off, cy = 92;
      if (p < 0.4) { const q = p / 0.4; shuttle(ctx, lerp(20, cx, q), lerp(10, cy, q), 1.6 + (1 - q), -2.4); }
      else {
        // 땅에 떨어진 셔틀콕: 코르크가 먼저 닿고 깃털이 위를 향한다
        shuttle(ctx, cx, cy, 1.6, -2.4 + Math.min(1, (p - 0.4) * 5) * 0.6);
        ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.stroke();
      }
      if (obs && p > 0.2) occlude(ctx, 115, 55, 95, 75, '선수 다리');
      label(ctx, '라인 카메라 · 노란 원 = 코르크', 8, 16);
    }
  };
};

INCIDENTS.servefault = function (g) {
  const att = g.poss, def = g.opp(att);
  const diff = (chance(0.5) ? 1 : -1) * rnd(2, 14); // 양수 = 1.15m 선보다 위
  const truth = diff > 0 ? 'fault' : 'legal';
  const obs = chance(0.22);
  return {
    title: '서비스 폴트?', at: g.ball.fly ? [g.ball.fly.x0, g.ball.fly.y0] : [att === 'A' ? 0.3 : 0.7, 0.5], attack: att, truth, obstructed: obs,
    desc: `${g.teamName(att)} 선수의 빠른 롱 서브가 그대로 득점으로 이어졌다. ${g.teamName(def)} 선수가 "서브가 높았다!"며 손을 든다.` + (obs ? OBS_TEXT : ''),
    options: [
      { key: 'legal', label: '정상 서브 — 서브 에이스', favors: att, apply: () => g.point(att, '서브 에이스!') },
      { key: 'fault', label: '서비스 폴트 — 상대 득점', favors: def, apply: () => g.point(def, '서비스 폴트') }
    ],
    replay: truth === 'fault' ? '판독: 셔틀콕을 친 지점이 1.15m 선보다 높았다. 폴트.' : '판독: 1.15m 선 아래에서 쳤다. 정상 서브.',
    draw3d(K, ctx, w, h, t) { SC3.servefault(K, ctx, t, { att, def, diff, obs }); },
    draw(ctx, w, h, t) {
      bg(ctx, w, h, '#1f3d2c');
      ctx.fillStyle = '#2e8b57'; ctx.fillRect(0, 150, w, 20);
      const p = phase(t, 2.6);
      const lineY = 100, hitY = lineY - diff, hitX = 150;
      ctx.strokeStyle = '#ff5a5a'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, lineY); ctx.lineTo(w, lineY); ctx.stroke(); ctx.setLineDash([]);
      label(ctx, '1.15m', w - 44, lineY - 4, '#ff8a8a');
      stick(ctx, 110, 150, TEAMCOL[att], { armL: [16, 4], armR: [-6, 12] });
      // 라켓 스윙: 아래에서 올라와 타점에서 셔틀콕과 만난다
      const sw = clamp01(p / 0.45);
      const ang = lerp(2.3, 0.15, sw) - (p > 0.45 ? (p - 0.45) * 2 : 0);
      const hx = 112, hy = 118;
      const len = Math.hypot(hitX - 9 - hx, hitY - hy);
      const base = Math.atan2(hitY - hy, hitX - 9 - hx);
      const a = base + (ang - 0.15);
      racket(ctx, hx, hy, hx + Math.cos(a) * len, hy + Math.sin(a) * len);
      if (p < 0.45) shuttle(ctx, hitX, lerp(hitY - 18, hitY, sw), 1.2, Math.PI / 2 + 0.3);
      else { const q = (p - 0.45) / 0.55; shuttle(ctx, hitX + q * 160, hitY - q * 70, 1.2, Math.PI + 0.4); }
      if (p > 0.43 && p < 0.55) spark(ctx, hitX, hitY, 7);
      if (obs && p > 0.3 && p < 0.7) occlude(ctx, 115, 65, 80, 60, '상대 선수에 가림');
      label(ctx, '서비스 판정 카메라 (옆면)', 8, 16);
    }
  };
};

INCIDENTS.overnet = function (g) {
  const att = g.poss, def = g.opp(att);
  const d = (chance(0.5) ? 1 : -1) * rnd(2, 13); // 양수 = 네트 너머(상대 쪽)에서 타격
  const truth = d > 0 ? 'over' : 'legal';
  const obs = chance(0.22);
  return {
    title: '오버 더 네트?', at: [0.5, g.ball.fly ? g.ball.fly.y0 : 0.5], attack: att, truth, obstructed: obs,
    desc: `네트 앞 접전! ${g.teamName(att)} 선수가 네트 위로 뜬 셔틀콕을 그대로 내리꽂았다. ${g.teamName(def)} 선수는 "라켓이 넘어왔다!"고 항의한다.` + (obs ? OBS_TEXT : ''),
    options: [
      { key: 'legal', label: '정상 — 푸시 득점', favors: att, apply: () => g.point(att, '네트 앞 푸시 득점!') },
      { key: 'over', label: '오버 더 네트 — 상대 득점', favors: def, apply: () => g.point(def, '오버 더 네트 반칙') }
    ],
    replay: truth === 'over' ? '판독: 셔틀콕이 아직 넘어오기 전에 상대 쪽에서 쳤다. 오버 더 네트.' : '판독: 내 코트 쪽에서 쳤고 라켓만 따라 넘어갔다. 정상.',
    draw3d(K, ctx, w, h, t) { SC3.overnet(K, ctx, t, { att, def, d, obs }); },
    draw(ctx, w, h, t) {
      bg(ctx, w, h, '#1f3d2c');
      ctx.fillStyle = '#2e8b57'; ctx.fillRect(0, 150, w, 20);
      const p = phase(t, 2.6), netX = 160;
      // 네트
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1;
      for (let y = 70; y <= 150; y += 7) { ctx.beginPath(); ctx.moveTo(netX - 2, y); ctx.lineTo(netX + 2, y); ctx.stroke(); }
      ctx.fillStyle = '#fff'; ctx.fillRect(netX - 2, 66, 4, 5);
      ctx.strokeStyle = '#888'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(netX, 66); ctx.lineTo(netX, 150); ctx.stroke();
      label(ctx, '내 코트', 40, 162, '#fff'); label(ctx, '상대 코트', 220, 162, '#fff');
      ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(255,225,77,.5)'; ctx.beginPath(); ctx.moveTo(netX, 20); ctx.lineTo(netX, 66); ctx.stroke(); ctx.setLineDash([]);
      stick(ctx, 120, 150, TEAMCOL[att], { armR: [14, -18] });
      stick(ctx, 210, 150, TEAMCOL[def], { armL: [-12, -16] });
      const hitX = netX + d, hitY = 55;
      // 셔틀콕은 상대 쪽에서 네트 위로 넘어온다
      const q = clamp01(p / 0.5);
      if (p < 0.5) shuttle(ctx, lerp(240, hitX, q), lerp(40, hitY, q), 1.2, -0.3);
      else { const k = (p - 0.5) / 0.5; shuttle(ctx, hitX + k * 70, hitY + k * 95, 1.2, -2.2); }
      // 라켓: 타점까지 뻗었다가 따라 넘어간다
      const reach = p < 0.5 ? q : 1 + (p - 0.5) * 0.6;
      const rx = lerp(128, hitX - 9, Math.min(1, reach)) + Math.max(0, reach - 1) * 30, ry = lerp(95, hitY, Math.min(1, reach)) + Math.max(0, reach - 1) * 25;
      racket(ctx, 128, 104, rx, ry);
      if (p > 0.48 && p < 0.6) spark(ctx, hitX, hitY, 7);
      if (obs && p > 0.3 && p < 0.75) occlude(ctx, 125, 25, 75, 55, '라켓에 가림');
      label(ctx, '네트 옆 카메라 · 점선 = 네트 위 경계', 8, 16);
    }
  };
};
