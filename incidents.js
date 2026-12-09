// 판정 상황 생성기. 각 상황은 숨겨진 정답(truth)과, 확대 화면에 그려지는 단서(draw)를 가진다.
// 단서는 대부분 정답을 보여주지만 가끔 시야가 가려져(obstructed) 비디오 판독이 필요하다.
'use strict';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const chance = p => Math.random() < p;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = t => Math.max(0, Math.min(1, t));
const TEAMCOL = { A: '#3b82f6', B: '#ef4444' };

// ---------- 단서 그리기 도구 ----------
function bg(ctx, w, h, col) { ctx.fillStyle = col; ctx.fillRect(0, 0, w, h); }
function label(ctx, txt, x, y, col) {
  ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = col || 'rgba(255,255,255,.75)'; ctx.fillText(txt, x, y);
}
function spark(ctx, x, y, s) {
  ctx.save(); ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 3, y + Math.sin(a) * 3);
    ctx.lineTo(x + Math.cos(a) * (s || 9), y + Math.sin(a) * (s || 9)); ctx.stroke();
  }
  ctx.restore();
}
function ball(ctx, x, y, r, col) {
  ctx.fillStyle = col || '#fff'; ctx.beginPath(); ctx.arc(x, y, r || 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 1; ctx.stroke();
}
// 옆에서 본 사람. o: {fall(라디안), armL/armR: [dx,dy], legs: 걷는 위상, jump}
function stick(ctx, x, y, col, o) {
  o = o || {};
  ctx.save(); ctx.translate(x, y - (o.jump || 0)); ctx.rotate(o.fall || 0);
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 4; ctx.lineCap = 'round';
  const lp = Math.sin(o.legs || 0) * 7;
  ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(lp, 0); ctx.moveTo(0, -18); ctx.lineTo(-lp, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(0, -38); ctx.stroke();
  const aL = o.armL || [-8, 10], aR = o.armR || [8, 10];
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(aL[0], -34 + aL[1]); ctx.moveTo(0, -34); ctx.lineTo(aR[0], -34 + aR[1]); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -45, 6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function occlude(ctx, x, y, w, h, txt) {
  ctx.save(); ctx.fillStyle = 'rgba(60,66,76,.93)';
  ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
  label(ctx, txt || '시야 가림', x + w / 2 - 22, y + h / 2 + 4, '#c9d1d9'); ctx.restore();
}
const phase = (t, period) => (((t % period) + period) % period) / period;

// 공통: 화면에 보이는 상황 묘사 뒤에 붙는 꼬리말
const OBS_TEXT = ' (각도가 나빠서 잘 안 보인다)';

const INCIDENTS = {
  // ================= 축구 =================
  tackle(g) {
    const att = g.poss, def = g.opp(att);
    const box = g.sport.goalBox(att);
    const h = g.holder, at = [h.x, h.y];
    const inBox = at[0] >= box.x0 && at[0] <= box.x1 && at[1] >= box.y0 && at[1] <= box.y1;
    const truth = Math.random() < 0.45 ? 'clean' : (Math.random() < 0.72 ? 'foul' : 'yellow');
    const obs = chance(0.22);
    const attHalf = att === 'A' ? at[0] > 0.5 : at[0] < 0.5;
    const where = inBox ? '페널티 박스 안' : Math.abs(at[0] - 0.5) < 0.12 ? '하프라인 근처' : attHalf ? `${g.teamName(def)} 진영` : `${g.teamName(att)} 진영`;
    return {
      title: '태클 경합', at, attack: att, truth, obstructed: obs,
      desc: `${where}에서 ${g.teamName(def)} 수비수가 슬라이딩 태클! ${g.teamName(att)} 공격수가 넘어졌다.` + (obs ? OBS_TEXT : ''),
      options: [
        { key: 'clean', label: '정상 태클 — 경기 진행', favors: def, apply: () => g.turnover(def) },
        { key: 'foul', label: inBox ? '파울 — 페널티킥' : '파울 — 프리킥', favors: att, apply: () => g.setPiece(att, inBox ? 0.78 : 0.12, inBox ? '페널티킥' : '프리킥') },
        { key: 'yellow', label: inBox ? '파울 + 옐로카드 — 페널티킥' : '파울 + 옐로카드 — 프리킥', favors: att, apply: () => { g.card(def); g.setPiece(att, inBox ? 0.78 : 0.12, inBox ? '페널티킥' : '프리킥'); } }
      ],
      near: { foul: 'yellow', yellow: 'foul' },
      replay: { clean: '판독: 수비수 발이 공에 먼저 닿았다. 정상 태클.', foul: '판독: 공보다 공격수 발목을 먼저 찼다. 파울.', yellow: '판독: 발바닥을 들고 무릎 높이로 들어갔다. 경고감 파울.' }[truth],
      draw3d(K, ctx, w, h, t) { SC3.tackle(K, ctx, t, { att, def, truth, obs }); },
      draw(ctx, w, h, t) {
        bg(ctx, w, h, '#2a7230');
        const p = phase(t, 2.6), c = clamp01(p / 0.5);
        const ax = lerp(50, 165, Math.min(1, p / 0.5)), bx = ax + 16;
        const dx = lerp(260, 178, c), dy = lerp(150, 128, c);
        const fell = p > 0.52;
        // 공
        let ballX = bx, ballY = 128;
        if (fell) {
          const q = (p - 0.52) / 0.48;
          if (truth === 'clean') { ballX = 182 + q * 60; ballY = 128 + q * 30; } else { ballX = 182 + q * 90; ballY = 128 - q * 10; }
        }
        stick(ctx, fell ? ax + 8 : ax, 140, TEAMCOL[att], { legs: p * 30, fall: fell ? 1.2 : 0 });
        // 수비수 (미끄러지는 자세)
        ctx.save(); ctx.translate(dx, dy); ctx.rotate(-1.25);
        stick(ctx, 0, 0, TEAMCOL[def], {});
        ctx.restore();
        // 뻗은 발
        const footY = truth === 'yellow' ? 112 : (truth === 'foul' ? 134 : 128);
        const footX = dx - 26;
        ctx.strokeStyle = TEAMCOL[def]; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(dx - 10, dy - 4); ctx.lineTo(footX, footY); ctx.stroke();
        if (truth === 'yellow') { ctx.fillStyle = '#ddd'; for (let i = 0; i < 3; i++) ctx.fillRect(footX - 4, footY - 4 + i * 4, 3, 2); }
        ball(ctx, ballX, ballY, 5);
        if (p > 0.45 && p < 0.65) {
          if (truth === 'clean') spark(ctx, 182, 128);
          else spark(ctx, 172, truth === 'yellow' ? 114 : 134);
        }
        if (obs && p > 0.3 && p < 0.8) occlude(ctx, 135, 90, 90, 60, '다른 선수에 가림');
        label(ctx, '느린 화면', 8, 16);
      }
    };
  },

  offside(g) {
    const att = g.poss, def = g.opp(att);
    const gap = (chance(0.5) ? 1 : -1) * rnd(0.004, 0.05); // +면 오프사이드
    const truth = gap > 0.0035 ? 'offside' : 'onside';
    const obs = chance(0.25);
    return {
      title: '골! 그런데 오프사이드?', at: g.sport.goalPos(att), attack: att, truth, obstructed: obs,
      desc: `${g.teamName(att)}의 슈팅이 골망을 흔들었다! 부심이 깃발을 들까 말까 망설인다. 패스가 나간 순간의 위치를 보자.` + (obs ? OBS_TEXT : ''),
      options: [
        { key: 'onside', label: '골 인정', favors: att, apply: () => g.goal(att, 1, '골 인정!') },
        { key: 'offside', label: '오프사이드 — 골 취소', favors: def, apply: () => g.turnover(def, '오프사이드, 골 취소') }
      ],
      replay: truth === 'offside' ? '판독: 공격수 어깨가 수비수보다 앞서 있었다. 오프사이드.' : '판독: 공격수가 수비수와 같거나 뒤에 있었다. 골 인정.',
      draw3d(K, ctx, w, h, t) { SC3.offside(K, ctx, t, { att, def, gap, obs }); },
      draw(ctx, w, h, t) {
        bg(ctx, w, h, '#2a7230');
        const dir = 1; // 확대 화면은 항상 오른쪽이 상대 골문
        const lineX = 170, ax = lineX + gap * 700 * dir;
        ctx.save();
        if (obs) { ctx.setTransform(1, 0, -0.55, 1, 60, 0); }
        ctx.fillStyle = 'rgba(255,255,255,.06)'; for (let i = 0; i < 6; i++) ctx.fillRect(i * 50, 0, 25, h);
        stick(ctx, 60, 150, TEAMCOL[att], { armR: [14, -4] }); ball(ctx, 78, 146, 5);
        stick(ctx, lineX, 100, TEAMCOL[def], {});
        stick(ctx, 240, 155, TEAMCOL[def], {});
        stick(ctx, ax, 140, TEAMCOL[att], { legs: 0.6 });
        if (!obs) {
          ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5;
          ctx.strokeStyle = TEAMCOL[def]; ctx.beginPath(); ctx.moveTo(lineX, 0); ctx.lineTo(lineX, h); ctx.stroke();
          ctx.strokeStyle = TEAMCOL[att]; ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(ax, h); ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
        label(ctx, '패스 순간 정지 화면 · 오른쪽 = 골문 방향', 8, 16);
        if (Math.floor(t * 2) % 2 === 0) label(ctx, '▶ 패스', 50, 170 - 4, '#ffe14d');
      }
    };
  },

  handball(g) {
    const att = g.poss, def = g.opp(att);
    const box = g.sport.goalBox(att);
    const truth = chance(0.45) ? 'hand' : 'none';
    const obs = chance(0.22);
    return {
      title: '핸드볼?', at: [Math.min(box.x1 - 0.03, Math.max(box.x0 + 0.03, g.holder.x)), Math.min(box.y1 - 0.06, Math.max(box.y0 + 0.06, g.holder.y))], attack: att, truth, obstructed: obs,
      desc: `박스 안에서 ${g.teamName(att)}의 크로스가 ${g.teamName(def)} 수비수 몸에 맞았다. ${g.teamName(att)} 선수들이 손을 들며 항의한다.` + (obs ? OBS_TEXT : ''),
      options: [
        { key: 'hand', label: '핸드볼 — 페널티킥', favors: att, apply: () => g.setPiece(att, 0.78, '페널티킥') },
        { key: 'none', label: '정상 진행', favors: def, apply: () => g.turnover(def) }
      ],
      replay: truth === 'hand' ? '판독: 팔을 어깨 높이로 벌려 공을 막았다. 핸드볼.' : '판독: 팔은 몸에 붙어 있었고 공은 어깨에 맞았다. 정상.',
      draw3d(K, ctx, w, h, t) { SC3.handball(K, ctx, t, { att, def, truth, obs }); },
      draw(ctx, w, h, t) {
        bg(ctx, w, h, '#2a7230');
        const p = phase(t, 2.2);
        const armOut = truth === 'hand';
        stick(ctx, 170, 150, TEAMCOL[def], { armL: armOut ? [-22, -4] : [-5, 14], armR: [6, 14] });
        const hitX = armOut ? 150 : 165, hitY = armOut ? 114 : 117;
        const bx = p < 0.5 ? lerp(10, hitX, p / 0.5) : lerp(hitX, hitX - 40, (p - 0.5) / 0.5);
        const by = p < 0.5 ? lerp(60, hitY, p / 0.5) : lerp(hitY, hitY + 30, (p - 0.5) / 0.5);
        ball(ctx, bx, by, 6);
        if (p > 0.47 && p < 0.62) spark(ctx, hitX, hitY, 8);
        if (obs && p > 0.3 && p < 0.75) occlude(ctx, 120, 80, 80, 70, '공격수가 가림');
        label(ctx, '정면 카메라', 8, 16);
      }
    };
  },

  // ================= 농구 =================
  charge(g) {
    const att = g.poss, def = g.opp(att);
    const r = Math.random();
    const truth = r < 0.36 ? 'charge' : (r < 0.76 ? 'block' : 'nocall');
    const shooting = chance(0.55);
    const obs = chance(0.2);
    const hoop = g.sport.goalPos(att);
    return {
      title: '골밑 충돌', idle: 'nocall', at: [g.holder.x, g.holder.y], attack: att, truth, obstructed: obs,
      desc: `${g.teamName(att)} 선수가 골밑으로 돌파${shooting ? '하며 슛을 시도하다' : '하다'} ${g.teamName(def)} 수비수와 부딪쳤다! 둘 다 바닥에 쓰러졌다.` + (obs ? OBS_TEXT : ''),
      options: [
        { key: 'block', label: '블로킹 — 수비 파울' + (shooting ? ' (자유투 2개)' : ''), favors: att, apply: () => shooting ? g.freeThrows(att, 2) : g.keep(att, '수비 파울, 공격권 유지') },
        { key: 'charge', label: '차징 — 공격자 파울', favors: def, apply: () => g.turnover(def, '공격자 파울') },
        { key: 'nocall', label: '노콜 — 그대로 진행', favors: def, apply: () => g.turnover(def, '노콜, 루즈볼') }
      ],
      replay: { charge: '판독: 수비수가 충돌 전에 두 발을 멈추고 자리를 잡았다. 차징.', block: '판독: 수비수가 부딪치는 순간에도 옆으로 움직이고 있었다. 블로킹.', nocall: '판독: 가벼운 스침뿐, 둘 다 넘어지는 척했다. 노콜.' }[truth],
      draw3d(K, ctx, w, h, t) { SC3.charge(K, ctx, t, { att, def, truth, shooting, obs }); },
      draw(ctx, w, h, t) {
        bg(ctx, w, h, '#c8894f');
        const p = phase(t, 2.6), c = clamp01(p / 0.55);
        ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, 152); ctx.lineTo(w, 152); ctx.stroke();
        const ax = lerp(30, 150, c);
        let dx = 178;
        if (truth === 'block') dx = lerp(220, 168, clamp01(p / 0.55));
        if (truth === 'charge') dx = lerp(210, 170, clamp01(p / 0.25));
        if (truth === 'nocall') dx = lerp(200, 178, clamp01(p / 0.4));
        const after = p > 0.55, q = clamp01((p - 0.55) / 0.2);
        const touch = truth === 'nocall' ? 0.25 : 1;
        stick(ctx, ax, 150, TEAMCOL[att], { legs: p * 28, fall: after ? -0.9 * q * touch - (truth === 'nocall' ? 0.6 * q : 0) : 0, armR: shooting ? [6, -22] : [10, 4] });
        stick(ctx, dx, 150, TEAMCOL[def], { legs: truth === 'block' && !after ? p * 30 : 0, armL: [-10, -12], armR: [8, -12], fall: after ? (truth === 'block' ? 0.2 : 1.1) * q + (truth === 'nocall' ? 0.6 * q : 0) : 0 });
        // 발 자리 표시 (멈춘 순간)
        if (truth === 'charge' && p > 0.25) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(dx - 9, 151, 6, 3); ctx.fillRect(dx + 3, 151, 6, 3); }
        if (truth === 'block' && !after) { ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(dx + 8 + i * 5, 120); ctx.lineTo(dx + 8 + i * 5, 145); ctx.stroke(); } }
        ball(ctx, ax + 8, shooting ? 104 - (after ? 20 * q : 0) : 128, 6, '#e8742a');
        if (p > 0.5 && p < 0.66) spark(ctx, 162, 125, truth === 'nocall' ? 5 : 10);
        if (obs && p > 0.15 && p < 0.7) occlude(ctx, 150, 85, 90, 75, '다른 선수에 가림');
        label(ctx, '베이스라인 카메라', 8, 16);
      }
    };
  },

  travel(g) {
    const att = g.poss, def = g.opp(att);
    const truth = chance(0.45) ? 'travel' : 'legal';
    const steps = truth === 'travel' ? 3 : 2;
    const obs = chance(0.22);
    const pts = chance(0.5) ? 2 : 3;
    return {
      title: '트래블링?', at: [g.ball.x, g.ball.y], attack: att, truth, obstructed: obs,
      desc: `${g.teamName(att)} 선수가 드리블을 멈추고 공을 잡은 뒤 스텝을 밟아 슛! ${g.teamName(def)} 벤치가 "워킹!"을 외친다.` + (obs ? OBS_TEXT : ''),
      options: [
        { key: 'travel', label: '트래블링 — 공격권 넘김', favors: def, apply: () => g.turnover(def, '트래블링') },
        { key: 'legal', label: `정상 — 슛 진행 (${pts}점 시도)`, favors: att, apply: () => g.shotNow(att, 0.55, pts) }
      ],
      replay: truth === 'travel' ? '판독: 공을 잡은 뒤 세 걸음을 걸었다. 트래블링.' : '판독: 공을 잡은 뒤 두 걸음. 정상 스텝.',
      draw3d(K, ctx, w, h, t) { SC3.travel(K, ctx, t, { att, steps, obs }); },
      draw(ctx, w, h, t) {
        bg(ctx, w, h, '#c8894f');
        const p = phase(t, 3.2);
        label(ctx, '발 위치 추적 (공을 잡은 순간부터)', 8, 16);
        // 공을 잡는 지점
        ctx.fillStyle = '#e8742a'; ctx.beginPath(); ctx.arc(40, 90, 5, 0, Math.PI * 2); ctx.fill();
        label(ctx, '잡음', 28, 80, '#fff');
        const shown = Math.min(steps, Math.floor(p * (steps + 1.6)));
        for (let i = 0; i < shown; i++) {
          const x = 75 + i * 62, y = i % 2 ? 105 : 78;
          const hidden = obs && i === 1;
          if (hidden) { occlude(ctx, x - 22, y - 20, 50, 40, '가림'); continue; }
          ctx.fillStyle = TEAMCOL[att];
          ctx.beginPath(); ctx.ellipse(x, y, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.ellipse(x - 5, y, 4, 4, 0, 0, Math.PI * 2); ctx.fill();
        }
        if (p > 0.85) label(ctx, '슛 ↑', 75 + steps * 62 - 30, 140, '#ffe14d');
      }
    };
  },

  three(g) {
    const att = g.poss, def = g.opp(att);
    const gap = rnd(-5, 7); // 양수면 라인 뒤 (3점)
    const truth = gap > 0.8 ? 'three' : 'two';
    const obs = chance(0.25);
    return {
      title: '3점? 2점?', at: [g.holder.x, g.holder.y], attack: att, truth, obstructed: obs,
      desc: `${g.teamName(att)} 선수의 라인 근처 장거리 슛이 림을 통과했다! 발이 3점 라인을 밟았을까?` + (obs ? OBS_TEXT : ''),
      options: [
        { key: 'three', label: '3점 인정', favors: att, apply: () => g.goal(att, 3, '3점슛 성공!') },
        { key: 'two', label: '2점 — 라인을 밟음', favors: def, apply: () => g.goal(att, 2, '라인을 밟아 2점') }
      ],
      replay: truth === 'three' ? '판독: 발끝과 라인 사이에 틈이 있다. 3점.' : '판독: 발끝이 라인에 걸쳐 있다. 2점.',
      draw3d(K, ctx, w, h, t) { SC3.three(K, ctx, t, { att, gap, obs }); },
      draw(ctx, w, h, t) {
        bg(ctx, w, h, '#c8894f');
        label(ctx, '발 확대 화면 · 오른쪽이 골대 방향', 8, 16);
        const lx = 170;
        ctx.fillStyle = '#fff'; ctx.fillRect(lx, 0, 10, h);
        if (obs) { ctx.save(); ctx.filter = 'blur(3px)'; }
        const toe = lx - gap;
        ctx.fillStyle = '#222';
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(toe - 110, 85, 110, 36, 16) : ctx.rect(toe - 110, 85, 110, 36); ctx.fill();
        ctx.fillStyle = TEAMCOL[att]; ctx.fillRect(toe - 95, 92, 60, 6);
        ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(toe - 110, 121, 110, 5);
        if (obs) ctx.restore();
        const p = phase(t, 2);
        if (p < 0.5) { ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 1; ctx.strokeRect(lx - 14, 80, 28, 50); }
      }
    };
  },

  // ================= 배구 =================
  inout(g) {
    const att = g.poss, def = g.opp(att);
    const off = rnd(2, 17); // 공 중심과 라인 바깥쪽 가장자리 사이 거리(px)
    const truth = off <= 9 ? 'in' : 'out';
    const obs = chance(0.25);
    const x = att === 'A' ? 1.0 : 0.0;
    return {
      title: '인? 아웃?', at: [x, g.ball.fly ? Math.min(0.97, Math.max(0.03, g.ball.fly.y1)) : 0.5], attack: att, truth, obstructed: obs,
      desc: `${g.teamName(att)}의 강스파이크가 ${g.teamName(def)} 코트 엔드라인 근처에 떨어졌다! 라인을 맞았을까?` + (obs ? OBS_TEXT : ''),
      options: [
        { key: 'in', label: '인 — 공격 팀 득점', favors: att, apply: () => g.point(att, '인! 스파이크 득점') },
        { key: 'out', label: '아웃 — 수비 팀 득점', favors: def, apply: () => g.point(def, '아웃! 수비 팀 득점') }
      ],
      replay: truth === 'in' ? '판독: 공 자국이 라인에 살짝 걸쳤다. 인.' : '판독: 공 자국과 라인 사이에 틈이 있다. 아웃.',
      draw3d(K, ctx, w, h, t) { SC3.inout(K, ctx, t, { off, obs }); },
      draw(ctx, w, h, t) {
        ctx.fillStyle = '#e8833a'; ctx.fillRect(0, 0, 150, h);
        ctx.fillStyle = '#2b6cb0'; ctx.fillRect(162, 0, w - 162, h);
        ctx.fillStyle = '#fff'; ctx.fillRect(150, 0, 12, h);
        label(ctx, '코트 안', 10, 160); label(ctx, '밖', 270, 160);
        const p = phase(t, 2.4);
        const cx = 162 + off, cy = 92;
        if (p < 0.4) { const q = p / 0.4; ball(ctx, lerp(40, cx, q), lerp(20, cy, q), 9 + (1 - q) * 6, '#ffeb99'); }
        else {
          ctx.fillStyle = 'rgba(70,40,20,.55)'; ctx.beginPath(); ctx.ellipse(cx, cy, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
          if (p > 0.45) { const q = (p - 0.45) / 0.55; ball(ctx, cx + q * 70, cy - q * 60, 9, '#ffeb99'); }
        }
        if (obs && p > 0.2) occlude(ctx, 120, 55, 90, 75, '선수 그림자');
        label(ctx, '라인 카메라', 8, 16);
      }
    };
  },

  net(g) {
    const att = g.poss, def = g.opp(att);
    const truth = chance(0.45) ? 'touch' : 'clean';
    const decoy = truth === 'clean' && chance(0.45); // 공이 네트에 맞아 흔들림 (선수 접촉 아님)
    const obs = chance(0.2);
    return {
      title: '네트 터치?', at: [0.5, g.ball.fly ? g.ball.fly.y0 : 0.5], attack: att, truth, obstructed: obs,
      desc: `${g.teamName(att)}의 스파이크를 ${g.teamName(def)}가 블로킹으로 막아냈다! 그런데 ${g.teamName(att)} 쪽에서 네트를 건드렸다고 항의한다.` + (obs ? OBS_TEXT : ''),
      options: [
        { key: 'touch', label: '네트 터치 반칙 — 공격 팀 득점', favors: att, apply: () => g.point(att, '블로커 네트 터치') },
        { key: 'clean', label: '정상 — 블로킹 득점 인정', favors: def, apply: () => g.point(def, '블로킹 득점!') }
      ],
      replay: truth === 'touch' ? '판독: 블로커 왼손이 네트 위 띠를 쳤다. 네트 터치.' : (decoy ? '판독: 네트가 흔들린 건 공이 맞아서다. 선수 손은 닿지 않았다. 정상.' : '판독: 블로커 손과 네트 사이에 틈이 있다. 정상.'),
      draw3d(K, ctx, w, h, t) { SC3.net(K, ctx, t, { att, def, truth, decoy, obs }); },
      draw(ctx, w, h, t) {
        bg(ctx, w, h, '#1e3a5f');
        const p = phase(t, 2.4);
        const netX = 150, top = 40;
        const ripple = (truth === 'touch' || decoy) && p > 0.45 && p < 0.8;
        const ry = truth === 'touch' ? 52 : 70;
        ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1;
        for (let y = top; y <= 110; y += 8) {
          ctx.beginPath();
          for (let x = netX - 4; x <= netX + 4; x += 1) {
            const d = Math.abs(y - ry);
            const wob = ripple ? Math.sin(t * 40 + y) * Math.max(0, 4 - d / 8) : 0;
            ctx.lineTo(netX + wob, y);
          }
          ctx.stroke();
        }
        ctx.fillStyle = '#fff'; ctx.fillRect(netX - 3, top - 4, 6, 6);
        ctx.strokeStyle = '#888'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(netX, top - 4); ctx.lineTo(netX, h); ctx.stroke();
        const jump = Math.sin(clamp01(p / 0.8) * Math.PI) * 30;
        const reach = truth === 'touch' ? 4 : 12;
        stick(ctx, netX + 22, 165, TEAMCOL[def], { jump, armL: [-(22 - reach), -26], armR: [-(18 - reach), -30] });
        stick(ctx, netX - 30, 165, TEAMCOL[att], { jump: jump * 0.9, armR: [16, -28] });
        const bx = p < 0.45 ? lerp(netX - 20, netX - 2, p / 0.45) : lerp(netX - 2, netX - 60, (p - 0.45) / 0.55);
        const by = p < 0.45 ? lerp(60, decoy ? 72 : 58, p / 0.45) : lerp(58, 150, (p - 0.45) / 0.55);
        ball(ctx, bx, by, 6, '#ffeb99');
        if (obs && p > 0.3 && p < 0.85) occlude(ctx, 115, 30, 70, 60, '공에 가림');
        label(ctx, '네트 옆 카메라', 8, 16);
      }
    };
  },

  blockout(g) {
    const att = g.poss, def = g.opp(att);
    const truth = chance(0.5) ? 'touch' : 'clean';
    const obs = chance(0.22);
    const defl = truth === 'touch' ? rnd(0.08, 0.2) : 0;
    return {
      title: '터치 아웃?', at: [att === 'A' ? 0.95 : 0.05, g.ball.fly ? Math.min(0.95, Math.max(0.05, g.ball.fly.y1)) : 0.5], attack: att, truth, obstructed: obs,
      desc: `${g.teamName(att)}의 스파이크가 블로킹 위를 지나 밖으로 나갔다. 블로커 손끝에 스쳤을까?` + (obs ? OBS_TEXT : ''),
      options: [
        { key: 'touch', label: '터치 아웃 — 공격 팀 득점', favors: att, apply: () => g.point(att, '터치 아웃!') },
        { key: 'clean', label: '아웃 — 수비 팀 득점', favors: def, apply: () => g.point(def, '스파이크 아웃') }
      ],
      replay: truth === 'touch' ? '판독: 손끝이 공에 스치며 공의 방향이 살짝 바뀌었다. 터치 아웃.' : '판독: 공은 손가락 위를 그대로 지나갔다. 아웃.',
      draw3d(K, ctx, w, h, t) { SC3.blockout(K, ctx, t, { truth, defl, obs }); },
      draw(ctx, w, h, t) {
        bg(ctx, w, h, '#1e3a5f');
        const p = phase(t, 2.4);
        label(ctx, '블로커 손 확대 화면', 8, 16);
        // 손가락
        const fingerBend = truth === 'touch' && p > 0.45 && p < 0.65 ? -0.35 : 0;
        ctx.save(); ctx.translate(150, 170);
        ctx.fillStyle = '#e0b48a';
        for (let i = 0; i < 4; i++) {
          ctx.save(); ctx.translate(-30 + i * 18, -70); ctx.rotate(fingerBend * (i === 3 ? 1 : 0.3));
          ctx.fillRect(-6, -45, 12, 50); ctx.restore();
        }
        ctx.fillRect(-40, -75, 80, 75);
        ctx.restore();
        // 공의 궤적: 왼쪽에서 들어와 오른쪽으로
        const yIn = 40, yHit = 52;
        let bx, by;
        if (p < 0.5) { bx = lerp(-10, 175, p / 0.5); by = lerp(yIn, yHit, p / 0.5); }
        else { const q = (p - 0.5) / 0.5; bx = lerp(175, 330, q); by = yHit + q * (yHit - yIn) * (330 - 175) / 185 - defl * 300 * q; }
        ctx.strokeStyle = 'rgba(255,235,153,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-10, yIn);
        if (p >= 0.5) ctx.lineTo(175, yHit);
        ctx.lineTo(bx, by); ctx.stroke();
        ball(ctx, bx, by, 10, '#ffeb99');
        if (obs && p > 0.3 && p < 0.75) occlude(ctx, 130, 15, 100, 80, '빛 반사');
      }
    };
  }
};
