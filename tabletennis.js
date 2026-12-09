// 탁구 단식: 종목 정의와 판정 상황. 진행은 referee.js의 네트 종목 로직을 쓰되,
// 공이 상대 테이블에 한 번 튕긴 뒤 선수에게 가도록(bounce) 설정한다.
'use strict';

SPORTS.tabletennis = {
  id: 'tabletennis', name: '탁구', icon: '🏓', blurb: '단식 · 11점 1게임',
  teams: ['대전 스핀', '울산 루프'],
  kind: 'net', aspect: 2.74 / 1.525, perSide: 1, playerScale: 0.03, ballScale: 0.28, pad: [0.32, 0.38],
  formation: [[-0.15, 0.5]], // 선수는 테이블 끝 뒤에 선다
  passTime: [0.5, 0.8], speed: 0.5,
  duration: 200, winPoints: 11,
  net: {
    passes: 0, serveIdx: 0, bounce: true, after: 0.28,
    servePos: team => team === 'A' ? [-0.08, rnd(0.3, 0.7)] : [1.08, rnd(0.3, 0.7)],
    target(team) {
      const x = rnd(0.58, 0.95);
      return [team === 'A' ? x : 1 - x, rnd(0.07, 0.93)];
    },
    // 서브는 2점마다 교대, 10:10 이후로는 1점마다 교대
    serveTeam(g) {
      const A = g.score.A, B = g.score.B;
      const k = A >= 10 && B >= 10 ? A + B : Math.floor((A + B) / 2);
      return k % 2 === 0 ? g.firstServer : g.opp(g.firstServer);
    },
    recv: [0.9, 0.88], err: 0.06, fly: [0.7, 0.45], arc: [0.1, 0.08],
    errWords: ['공이 네트에 걸림', '공이 테이블 밖으로'],
    winWords: ['포핸드 드라이브 득점!', '스매시 득점!', '백핸드 플릭 성공!', '코스를 찔렀다!']
  },
  clock(f) { const s = Math.floor(f * 1200); return '게임 ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
  drawField(ctx, P, r) {
    const o0 = P(-0.32, -0.38), o1 = P(1.32, 1.38);
    ctx.fillStyle = '#5b2333'; ctx.fillRect(o0[0], o0[1], o1[0] - o0[0], o1[1] - o0[1]);
    const a = P(0, 0), b = P(1, 1);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(a[0] + 6, a[1] + 8, b[0] - a[0], b[1] - a[1]);
    ctx.fillStyle = '#1d5fa8'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; rectN(ctx, P, 0, 0, 1, 1);
    ctx.lineWidth = 1.5; line(ctx, [P(0, 0.5), P(1, 0.5)]); // 복식용 센터 라인
    ctx.strokeStyle = '#111'; ctx.lineWidth = 5; line(ctx, [P(0.5, -0.09), P(0.5, 1.09)]);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; line(ctx, [P(0.5, -0.09), P(0.5, 1.09)]);
  },
  incidents: ['edgeball', 'netlet', 'toss'],
  serveIncidents: ['netlet', 'toss'],
  rules: `
    <h4>기본 규칙</h4>
    <ul>
      <li>공은 상대 테이블에 <b>한 번</b> 튕긴 뒤 받아쳐야 합니다. 못 받거나 테이블 밖으로 치면 상대 <b>1점</b>.</li>
      <li>먼저 <b>11점</b>을 내면(2점 차 이상) 게임을 이깁니다.</li>
      <li>서브는 <b>2점마다</b> 교대합니다. 10:10 이후에는 1점마다 교대합니다.</li>
    </ul>
    <h4>심판이 판정할 것</h4>
    <ul>
      <li><b>엣지 / 사이드</b> — 공이 테이블 윗면 모서리에 맞으면 <b>엣지</b>로 득점 인정. 윗면보다 아래 옆면에 맞으면 <b>사이드</b>로 실점.</li>
      <li><b>서브 렛</b> — 서브한 공이 네트에 스치고 상대 테이블에 들어가면 <b>렛</b>, 점수 없이 서브를 다시 합니다. 안 스쳤으면 정상.</li>
      <li><b>서브 토스</b> — 서브할 때 공을 손바닥에서 <b>16cm 이상</b> 띄워야 합니다. 덜 띄우면 서브 폴트, 상대 득점.</li>
    </ul>`
};

function ttBall(ctx, x, y, r) { ball(ctx, x, y, r || 5, '#ffa64d'); }

INCIDENTS.edgeball = function (g) {
  const att = g.poss, def = g.opp(att);
  const truth = chance(0.5) ? 'edge' : 'side';
  const off = rnd(1.5, 6); // 모서리에서 떨어진 거리(px)
  const obs = chance(0.22);
  return {
    title: '엣지? 사이드?', at: [att === 'A' ? rnd(0.75, 1) : rnd(0, 0.25), pick([0, 1])], attack: att, truth, obstructed: obs,
    desc: `${g.teamName(att)}의 공이 ${g.teamName(def)} 테이블 모서리를 맞고 튀었다! 상대는 받지 못했다. 윗면이었을까, 옆면이었을까?` + (obs ? OBS_TEXT : ''),
    options: [
      { key: 'edge', label: '엣지 — 득점 인정', favors: att, apply: () => g.point(att, '엣지볼 득점!') },
      { key: 'side', label: '사이드 — 실점', favors: def, apply: () => g.point(def, '사이드에 맞음') }
    ],
    replay: truth === 'edge' ? '판독: 공이 윗면 모서리를 스치고 위로 튀었다. 엣지.' : '판독: 윗면보다 아래, 테이블 옆면에 맞고 아래로 떨어졌다. 사이드.',
    draw3d(K, ctx, w, h, t) { SC3.edgeball(K, ctx, t, { truth, off, obs }); },
    draw(ctx, w, h, t) {
      bg(ctx, w, h, '#3a1a24');
      // 테이블 단면: 윗면은 y=100, 옆면은 x=190
      ctx.fillStyle = '#1d5fa8'; ctx.fillRect(0, 100, 190, 14);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 98, 190, 3);
      ctx.fillStyle = '#16497f'; ctx.fillRect(176, 114, 14, 56);
      label(ctx, '테이블 윗면', 10, 92); label(ctx, '옆면', 196, 140);
      const p = phase(t, 2.6);
      const cx = truth === 'edge' ? 190 - off : 190, cy = truth === 'edge' ? 98 - 5 : 100 + off + 3;
      const q = clamp01(p / 0.5);
      let bx, by;
      if (p < 0.5) { bx = lerp(300, cx + 4, q); by = lerp(30, cy, q * q); }
      else {
        const k = (p - 0.5) / 0.5;
        if (truth === 'edge') { bx = cx - k * 110; by = cy - Math.sin(k * Math.PI) * 45 + k * 20; }
        else { bx = cx + k * 30; by = cy + k * 70; }
      }
      ttBall(ctx, bx, by, 5);
      if (p > 0.47 && p < 0.6) spark(ctx, cx, cy, 6);
      if (obs && p > 0.3 && p < 0.8) occlude(ctx, 150, 55, 90, 80, '수비 선수 손');
      label(ctx, '테이블 옆 카메라 (슬로모션)', 8, 16);
    }
  };
};

INCIDENTS.netlet = function (g) {
  const att = g.poss, def = g.opp(att);
  const clear = rnd(0, 12); // 공 아래쪽과 네트 위 띠 사이 틈(px)
  const truth = clear < 4 ? 'let' : 'clean';
  const obs = chance(0.22);
  return {
    title: '서브 렛?', at: [0.5, g.ball.fly ? (g.ball.fly.y0 + g.ball.fly.y1) / 2 : 0.5], attack: att, truth, obstructed: obs,
    desc: `${g.teamName(att)}의 서브가 네트 위를 아슬아슬하게 넘어가 서브 에이스가 됐다. ${g.teamName(def)} 선수는 "네트 맞았어요!"라고 외친다.` + (obs ? OBS_TEXT : ''),
    options: [
      { key: 'clean', label: '정상 — 서브 에이스', favors: att, apply: () => g.point(att, '서브 에이스!') },
      { key: 'let', label: '렛 — 서브 다시', favors: def, apply: () => { g.feed('렛! 점수 없이 서브를 다시 합니다'); g.kickoff(att); } }
    ],
    replay: truth === 'let' ? '판독: 공이 네트 위 띠를 스쳤다. 렛, 서브 다시.' : '판독: 공과 네트 사이에 틈이 있다. 정상 서브.',
    draw3d(K, ctx, w, h, t) { SC3.netlet(K, ctx, t, { truth, clear, obs }); },
    draw(ctx, w, h, t) {
      bg(ctx, w, h, '#3a1a24');
      ctx.fillStyle = '#1d5fa8'; ctx.fillRect(0, 130, w, 10);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 128, w, 3);
      const netX = 150, top = 92, p = phase(t, 2.6);
      const crossT = 0.55;
      const touched = truth === 'let';
      const wob = touched && p > crossT && p < crossT + 0.25 ? Math.sin(t * 50) * 2 : 0;
      ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1;
      for (let y = top + 4; y < 128; y += 5) { ctx.beginPath(); ctx.moveTo(netX - 3, y); ctx.lineTo(netX + 3, y); ctx.stroke(); }
      ctx.fillStyle = '#fff'; ctx.fillRect(netX - 3, top + wob, 6, 4);
      ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(netX, top); ctx.lineTo(netX, 128); ctx.stroke();
      // 서브: 내 테이블에 한 번 튕긴 뒤 네트를 넘는다
      const r = 5, crossY = top - clear - r;
      let bx, by;
      if (p < 0.3) { const q = p / 0.3; bx = lerp(10, 70, q); by = lerp(70, 123, q * q); }
      else if (p < crossT) { const q = (p - 0.3) / (crossT - 0.3); bx = lerp(70, netX, q); by = lerp(123, crossY, Math.sin(q * Math.PI / 2)); }
      else { const q = (p - crossT) / (1 - crossT); bx = lerp(netX, touched ? 225 : 250, q); by = lerp(crossY, 123, q * q); }
      ttBall(ctx, bx, by, r);
      if (obs && p > 0.4 && p < 0.75) occlude(ctx, 115, 55, 70, 60, '서버 팔에 가림');
      label(ctx, '네트 옆 카메라 (슬로모션)', 8, 16);
    }
  };
};

INCIDENTS.toss = function (g) {
  const att = g.poss, def = g.opp(att);
  const d = (chance(0.5) ? 1 : -1) * rnd(2, 14); // 양수 = 16cm 선 위까지 올라감
  const truth = d > 0 ? 'legal' : 'fault';
  const obs = chance(0.22);
  return {
    title: '서브 토스?', at: g.ball.fly ? [g.ball.fly.x0, g.ball.fly.y0] : [att === 'A' ? 0 : 1, 0.5], attack: att, truth, obstructed: obs,
    desc: `${g.teamName(att)} 선수가 공을 살짝만 띄우고 빠르게 서브했다. 받지 못한 ${g.teamName(def)} 쪽에서 "토스가 낮았다!"고 항의한다.` + (obs ? OBS_TEXT : ''),
    options: [
      { key: 'legal', label: '정상 서브 — 서브 에이스', favors: att, apply: () => g.point(att, '서브 에이스!') },
      { key: 'fault', label: '서브 폴트 — 상대 득점', favors: def, apply: () => g.point(def, '토스 높이 부족, 서브 폴트') }
    ],
    replay: truth === 'legal' ? '판독: 공이 16cm 선보다 높이 올라갔다. 정상 서브.' : '판독: 공이 16cm 선까지 올라가지 않았다. 서브 폴트.',
    draw3d(K, ctx, w, h, t) { SC3.toss(K, ctx, t, { d, obs }); },
    draw(ctx, w, h, t) {
      bg(ctx, w, h, '#3a1a24');
      const palmY = 140, lineY = 92, peak = lineY - d, x = 150;
      ctx.strokeStyle = '#ff5a5a'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(60, lineY); ctx.lineTo(w - 20, lineY); ctx.stroke(); ctx.setLineDash([]);
      label(ctx, '16cm', w - 48, lineY - 4, '#ff8a8a');
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(60, palmY); ctx.lineTo(w - 20, palmY); ctx.stroke(); ctx.setLineDash([]);
      label(ctx, '손바닥', w - 56, palmY + 14, 'rgba(255,255,255,.6)');
      // 손
      ctx.fillStyle = '#e0b48a'; ctx.beginPath(); ctx.ellipse(x, palmY + 7, 26, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(x - 32, palmY + 4, 14, 26);
      const p = phase(t, 2.2), q = clamp01(p / 0.8);
      const by = palmY - 5 - Math.sin(q * Math.PI) * (palmY - 5 - peak);
      ttBall(ctx, x, by, 5);
      if (p > 0.38 && p < 0.42) { ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 14, peak); ctx.lineTo(x + 14, peak); ctx.stroke(); }
      if (obs && p > 0.2 && p < 0.65) occlude(ctx, 105, 50, 90, 60, '라켓에 가림');
      label(ctx, '서브 토스 카메라 (옆면)', 8, 16);
    }
  };
};
