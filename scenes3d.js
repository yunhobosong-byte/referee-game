// 판정 상황별 3D 확대 화면. 각 함수는 (K = C3 도구, ctx = 겹쳐 그리는 2D 캔버스, t = 시간, v = 그 상황의 숨은 값).
// 판정 상황(incidents.js 등)이 draw3d에서 SC3.이름(K, ctx, t, {...})을 부른다.
// 좌표: 미터, y = 위. 카메라가 +Z 쪽에 있을 때 화면 오른쪽 = +X.
'use strict';

const SC3 = (() => {
  const R = Math.PI / 2; // 이 yaw면 사람이 +X를 본다 (-R이면 -X)
  const V = (x, y, z) => FIG.V(x, y, z);
  const S = {};
  // 바닥에 깔린 얇은 판(코트 구역, 라인)
  const flat = (K, x0, x1, z0, z1, col, lift) => K.box((x0 + x1) / 2, (lift || 0.002) / 2, (z0 + z1) / 2, x1 - x0, lift || 0.002, z1 - z0, col, { shadow: false, rough: 0.8 });
  const spark3 = (K, ctx, x, y, z, s) => { const [a, b] = K.px(x, y, z); spark(ctx, a, b, s); };
  const label3 = (K, ctx, txt, x, y, z, col) => { const [a, b] = K.px(x, y, z); label(ctx, txt, a, b, col); };
  const dashH = (K, ctx, x0, x1, y, z, col) => dash3(ctx, K.px(x0, y, z), K.px(x1, y, z), col);
  function ring3(K, ctx, x, y, z, r, col) {
    const [a, b] = K.px(x, y, z), [c] = K.px(x + r, y, z);
    ctx.strokeStyle = col || '#ffe14d'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(a, b, Math.max(4, Math.abs(c - a) + 2), 0, Math.PI * 2); ctx.stroke();
  }

  // ================= 축구 =================
  S.tackle = (K, ctx, t, v) => {
    const { att, def, truth, obs } = v;
    K.begin({ floor: 'grass', rep: 6, sky: 0x10161f });
    K.cam(0, 1.4, 6, 0, 0.6, 0, 38);
    const p = phase(t, 2.6), c = clamp01(p / 0.5), fell = p > 0.52, q = clamp01((p - 0.52) / 0.48);
    const foot = truth === 'yellow' ? { y: 0.45, x: -0.12 } : truth === 'foul' ? { y: 0.12, x: -0.16 } : { y: 0.11, x: 0.1 };
    const ax = lerp(-4, -0.35, c) + (fell ? q * 0.3 : 0);
    K.fig(ax, 0, 0, att, { yaw: R, k: fell ? 0 : 1, phase: p * 30, fall: fell ? -1.25 * Math.min(1, q * 2.5) : 0 });
    const dx = lerp(4.5, foot.x + 0.8, c);
    K.fig(dx, 0, -0.05, def, { yaw: -R, J: FIG.slideJ(foot.y, 0.8) });
    if (truth === 'yellow') for (let i = 0; i < 3; i++) K.box(dx - 0.86, foot.y - 0.05 + i * 0.04, -0.03, 0.02, 0.015, 0.03, 0xdddddd);
    let bx = Math.min(ax + 0.45, 0.1), by = 0.11, bz = 0.05;
    if (fell) {
      if (truth === 'clean') { bx = 0.1 + q * 2.5; bz = 0.05 + q * 1.2; } else { bx = 0.1 + q * 3.2; bz = 0.05 - q * 0.3; }
    }
    K.ball(bx, by, bz, 0.11, 0xffffff, 0x222222);
    K.end();
    if (p > 0.45 && p < 0.65) {
      if (truth === 'clean') spark3(K, ctx, 0.1, 0.11, 0.05);
      else spark3(K, ctx, foot.x - 0.02, foot.y, 0);
    }
    if (obs && p > 0.3 && p < 0.8) occlude(ctx, 105, 70, 100, 80, '다른 선수에 가림');
    label(ctx, '느린 화면', 8, 16);
  };

  S.offside = (K, ctx, t, v) => {
    const { att, def, gap, obs } = v;
    K.begin({ floor: 'grass', rep: 10, sky: 0x10161f });
    if (obs) K.cam(-15, 3, 9, 0, 0, -0.5, 40); else K.cam(0, 10, 13, 0, 0, -1, 40);
    const ax = gap * 60;
    K.fig(-11, 0, 4, att, { yaw: R, armR: [-0.05, -0.45, 0.25], J: J => { J.ftR.z += 0.35; J.ftR.y = 0.15; J.knR.z += 0.2; } });
    K.ball(-10.6, 0.11, 4.15, 0.11, 0xffffff, 0x222222);
    K.fig(0, 0, -3, def, { yaw: -R });
    K.fig(8, 0, 3, def, { yaw: -R, k: 0.3, phase: 1 });
    K.fig(ax, 0, 0.5, att, { yaw: R, k: 0.8, phase: 0.6 });
    K.end();
    if (!obs) {
      dash3(ctx, K.px(0, 0, -9), K.px(0, 0, 8), TEAMCOL[def]);
      dash3(ctx, K.px(ax, 0, -9), K.px(ax, 0, 8), TEAMCOL[att]);
    }
    label(ctx, '패스 순간 정지 화면 · 오른쪽 = 골문 방향', 8, 16);
    if (Math.floor(t * 2) % 2 === 0) label3(K, ctx, '▶ 패스', -11.4, 2.3, 4, '#ffe14d');
  };

  S.handball = (K, ctx, t, v) => {
    const { att, def, truth, obs } = v;
    K.begin({ floor: 'grass', rep: 6, sky: 0x10161f });
    K.cam(0, 1.3, 5.5, 0.2, 1.1, 0, 36);
    const p = phase(t, 2.2), armOut = truth === 'hand';
    K.fig(0, 0, 0, def, armOut ? { armL: [0.6, 0.05, 0.15], armR: [-0.05, -0.5, 0.06] } : { armL: [0.04, -0.5, 0.08], armR: [-0.04, -0.5, 0.08] });
    K.fig(-2.2, 0, -3, att, { yaw: 0.4, armL: [0.25, 0.45, 0.1], armR: [-0.25, 0.45, 0.1] });
    const hit = armOut ? [0.82, 1.47, 0.2] : [0.22, 1.42, 0.17];
    const from = [3.2, 2.7, 2.6], to = [hit[0] - 0.8, hit[1] - 1.1, hit[2] + 1.4];
    const b = p < 0.5 ? from.map((a, i) => lerp(a, hit[i], p / 0.5)) : hit.map((a, i) => lerp(a, to[i], (p - 0.5) / 0.5));
    K.ball(b[0], b[1] + 0.13, b[2], 0.11, 0xffffff, 0x222222);
    K.end();
    if (p > 0.47 && p < 0.62) spark3(K, ctx, hit[0], hit[1] + 0.13, hit[2], 8);
    if (obs && p > 0.3 && p < 0.75) occlude(ctx, 120, 55, 90, 80, '공격수가 가림');
    label(ctx, '정면 카메라', 8, 16);
  };

  // ================= 농구 =================
  S.charge = (K, ctx, t, v) => {
    const { att, def, truth, shooting, obs } = v;
    K.begin({ floor: 'wood', rep: 3, sky: 0x1b1712 });
    K.cam(0, 1.2, 5.2, 0, 0.95, 0, 38);
    flat(K, -6, 6, -0.68, -0.6, 0xffffff, 0.004);
    const p = phase(t, 2.6), c = clamp01(p / 0.55);
    const X = px => (px - 165) / 60;
    const ax = X(lerp(30, 150, c));
    let dx = X(178);
    if (truth === 'block') dx = X(lerp(220, 168, clamp01(p / 0.55)));
    if (truth === 'charge') dx = X(lerp(210, 170, clamp01(p / 0.25)));
    if (truth === 'nocall') dx = X(lerp(200, 178, clamp01(p / 0.4)));
    const after = p > 0.55, q = clamp01((p - 0.55) / 0.2);
    const touch = truth === 'nocall' ? 0.25 : 1;
    const aFall = after ? 0.9 * q * touch + (truth === 'nocall' ? 0.6 * q : 0) : 0;
    K.fig(ax, 0, 0.1, att, { yaw: R, k: after ? 0 : 1, phase: p * 28, fall: aFall, armR: shooting ? [-0.05, 0.55, 0.15] : null, armL: shooting ? [0.05, 0.55, 0.15] : null });
    const dFall = after ? (truth === 'block' ? 0.2 : 1.1) * q + (truth === 'nocall' ? 0.6 * q : 0) : 0;
    K.fig(dx, 0, -0.1, def, { yaw: -R, k: truth === 'block' && !after ? 0.6 : 0, phase: p * 30, fall: -dFall, armL: [0.1, 0.5, 0.12], armR: [-0.1, 0.5, 0.12] });
    if (truth === 'charge' && p > 0.25) { K.disc(dx, 0.004, 0.01, 0.15, 0.07, 0xffffff, 0.55); K.disc(dx, 0.004, -0.21, 0.15, 0.07, 0xffffff, 0.55); }
    if (shooting) K.ball(ax + 0.2, 2.2 - (after ? 0.5 * q : 0), 0.1, 0.12, 0xe8742a, 0x3a1a08);
    else K.ball(ax + 0.38, 0.15 + Math.abs(Math.sin(p * 18)) * 0.75, 0.25, 0.12, 0xe8742a, 0x3a1a08);
    K.end();
    if (truth === 'block' && !after) for (let i = 1; i < 4; i++) dash3(ctx, K.px(dx + 0.25 + i * 0.09, 1.0, -0.1), K.px(dx + 0.25 + i * 0.09, 1.45, -0.1), 'rgba(255,255,255,.6)', 1);
    if (p > 0.5 && p < 0.66) spark3(K, ctx, (ax + dx) / 2, 1.25, 0, truth === 'nocall' ? 5 : 10);
    if (obs && p > 0.15 && p < 0.7) occlude(ctx, 135, 60, 100, 85, '다른 선수에 가림');
    label(ctx, '베이스라인 카메라', 8, 16);
  };

  S.travel = (K, ctx, t, v) => {
    const { att, steps, obs } = v;
    K.begin({ floor: 'wood', rep: 3, sky: 0x1b1712 });
    K.cam(-0.3, 2.9, 2.5, -0.3, 0, 0, 45);
    const p = phase(t, 3.2);
    K.ball(-2.2, 0.12, 0, 0.12, 0xe8742a, 0x3a1a08);
    const shown = Math.min(steps, Math.floor(p * (steps + 1.6)));
    const pos = i => [-1.4 + i * 1.05, i % 2 ? -0.22 : 0.22];
    for (let i = 0; i < shown; i++) {
      const [x, z] = pos(i);
      K.box(x, 0.045, z, 0.29, 0.09, 0.11, att, { rough: 0.5 });
      K.box(x, 0.008, z, 0.3, 0.016, 0.115, 0xf2f2f2);
      K.box(x - 0.05, 0.06, z + (i % 2 ? -0.056 : 0.056), 0.12, 0.02, 0.004, 0xffffff);
    }
    K.end();
    label3(K, ctx, '잡음', -2.45, 0.35, 0, '#fff');
    for (let i = 0; i < shown; i++) {
      const [x, z] = pos(i), [a, b] = K.px(x, 0, z);
      if (obs && i === 1) occlude(ctx, a - 26, b - 22, 52, 44, '가림');
      else label(ctx, String(i + 1), a - 3, b - 12, '#ffe14d');
    }
    if (p > 0.85) { const [x, z] = pos(steps - 1); label3(K, ctx, '슛 ↑', x - 0.1, 0.5, z, '#ffe14d'); }
    label(ctx, '발 위치 추적 (공을 잡은 순간부터)', 8, 16);
  };

  S.three = (K, ctx, t, v) => {
    const { att, gap, obs } = v;
    K.begin({ floor: 'wood', rep: 1.2, sky: 0x1b1712 });
    K.cam(0.0, 0.3, 0.75, -0.08, 0.05, 0, 38);
    flat(K, 0, 0.05, -1, 1, 0xffffff, 0.003);
    K.blur(obs);
    const toe = -gap * 0.005;
    K.box(toe - 0.15, 0.05, 0, 0.24, 0.08, 0.1, 0x222222, { rough: 0.5 });
    K.ball(toe - 0.045, 0.042, 0, 1, 0x222222).scale.set(0.045, 0.035, 0.05);
    K.box(toe - 0.14, 0.007, 0, 0.28, 0.014, 0.105, 0xeeeeee);
    K.box(toe - 0.16, 0.055, 0.051, 0.14, 0.022, 0.003, att);
    K.rod([toe - 0.22, 0.06, 0], [toe - 0.24, 0.22, 0], 0.042, 0xf0f0f0);
    K.rod([toe - 0.24, 0.22, 0], [toe - 0.27, 0.6, 0], 0.05, 0xd8a47c);
    K.end();
    if (phase(t, 2) < 0.5) {
      const [a, b] = K.px(-0.025, 0.13, 0), [c, d] = K.px(0.075, -0.005, 0);
      ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 1; ctx.strokeRect(a, b, c - a, d - b);
    }
    label(ctx, '발 확대 화면 · 오른쪽이 골대 방향', 8, 16);
  };

  // ================= 배구 =================
  S.inout = (K, ctx, t, v) => {
    const { off, obs } = v;
    K.begin({ floor: 0x2b6cb0, sky: 0x101826 });
    K.cam(0.05, 0.7, 1.35, 0.05, 0, 0, 40);
    flat(K, -4, 0, -3, 3, 0xe8833a, 0.002);
    flat(K, 0, 0.05, -3, 3, 0xffffff, 0.004);
    const p = phase(t, 2.4), cx = 0.05 + off * 0.0044, r = 0.105;
    if (p < 0.4) { const q = p / 0.4; K.ball(lerp(-1.2, cx, q), lerp(1.3, r, q), lerp(-0.4, 0, q), r, 0xffeb99, 0x2f5fa8); }
    else {
      K.disc(cx, 0.005, 0, 0.04, 0.034, 0x46281a, 0.6);
      if (p > 0.45) { const q = (p - 0.45) / 0.55; K.ball(cx + q * 1.2, r + q * 1.0, q * 0.2, r, 0xffeb99, 0x2f5fa8); }
      else K.ball(cx, r, 0, r, 0xffeb99, 0x2f5fa8);
    }
    K.end();
    label3(K, ctx, '코트 안', -0.38, 0, 0.35); label3(K, ctx, '밖', 0.4, 0, 0.35);
    if (obs && p > 0.2) occlude(ctx, 110, 55, 100, 80, '선수 그림자');
    label(ctx, '라인 카메라', 8, 16);
  };

  S.net = (K, ctx, t, v) => {
    const { att, def, truth, decoy, obs } = v;
    K.begin({ floor: 0x1e5a8a, sky: 0x0f1d30 });
    K.cam(1.8, 2.1, 4.0, 0, 2.0, 0, 40);
    const p = phase(t, 2.4);
    const ripple = (truth === 'touch' || decoy) && p > 0.45 && p < 0.8;
    const ry = truth === 'touch' ? 2.4 : 2.25;
    K.net(0, 1.43, 2.43, -4.5, 4.5, { cell: 0.1, band: 0.05, wob: ripple ? { y: ry, z: 0, amp: 0.05, t } : null });
    K.rod([0, 0, 4.6], [0, 2.55, 4.6], 0.04, 0x888888);
    const jump = Math.sin(clamp01(p / 0.8) * Math.PI) * 0.55;
    const reach = truth === 'touch' ? 0.46 : 0.3;
    K.fig(0.5, 0, 0, def, { yaw: -R, jump, armL: [0.08, 0.6, reach], armR: [-0.08, 0.6, reach] });
    K.fig(-0.75, 0, 0.3, att, { yaw: R, jump: jump * 0.9, armR: [-0.05, 0.6, 0.25] });
    const hit = decoy ? [-0.12, 2.25, 0.05] : truth === 'touch' ? [-0.09, 2.62, 0.05] : [0.07, 2.62, 0.05];
    const from = [-1.1, 2.9, 0.4], to = [-1.6, 0.11, 0.6];
    const b = p < 0.45 ? from.map((a, i) => lerp(a, hit[i], p / 0.45)) : hit.map((a, i) => lerp(a, to[i], (p - 0.45) / 0.55));
    K.ball(b[0], b[1], b[2], 0.105, 0xffeb99, 0x2f5fa8);
    K.end();
    if (obs && p > 0.3 && p < 0.85) occlude(ctx, 110, 25, 80, 65, '공에 가림');
    label(ctx, '네트 옆 카메라', 8, 16);
  };

  S.blockout = (K, ctx, t, v) => {
    const { truth, defl, obs } = v;
    K.begin({ floor: 'none', sky: 0x0f1d30 });
    K.cam(0.05, 2.36, 0.6, 0.05, 2.34, 0, 40);
    const p = phase(t, 2.4);
    const bend = truth === 'touch' && p > 0.45 && p < 0.65 ? 0.35 : 0;
    K.hand(0, 2.2, 0, 1, bend);
    const r = 0.105, yHit = truth === 'touch' ? 2.455 : 2.52, x0 = -0.9, yIn = yHit + 0.25;
    let bx, by;
    if (p < 0.5) { const q = p / 0.5; bx = lerp(x0, 0.033, q); by = lerp(yIn, yHit, q); }
    else { const q = (p - 0.5) / 0.5; bx = 0.033 + q * 0.9; by = yHit - q * 0.24 + defl * 1.5 * q; }
    K.ball(bx, by, 0.02, r, 0xffeb99, 0x2f5fa8);
    K.end();
    ctx.strokeStyle = 'rgba(255,235,153,.35)'; ctx.lineWidth = 2; ctx.beginPath();
    let pt = K.px(x0, yIn, 0.02); ctx.moveTo(pt[0], pt[1]);
    if (p >= 0.5) { pt = K.px(0.033, yHit, 0.02); ctx.lineTo(pt[0], pt[1]); }
    pt = K.px(bx, by, 0.02); ctx.lineTo(pt[0], pt[1]); ctx.stroke();
    if (obs && p > 0.3 && p < 0.75) glare(ctx, 160, 50, 60, '빛 반사');
    label(ctx, '블로커 손 확대 화면', 8, 16);
  };

  // ================= 배드민턴 =================
  S.shuttleline = (K, ctx, t, v) => {
    const { off, obs } = v;
    K.begin({ floor: 0x1f4f7a, sky: 0x13261c });
    K.cam(0.04, 0.42, 0.8, 0.04, 0, 0, 40);
    flat(K, -3, 0, -3, 3, 0x2e8b57, 0.002);
    flat(K, 0, 0.04, -3, 3, 0xffffff, 0.004);
    const p = phase(t, 2.4), s = 2.5, cr = 0.0135 * s, cx = 0.04 + off * 0.005;
    const from = [-1.0, 1.1, -0.3];
    if (p < 0.4) { const q = p / 0.4; K.shuttle(lerp(from[0], cx, q), lerp(from[1], cr, q), lerp(from[2], 0, q), [-1, 1.1, -0.3], s); }
    else {
      const k = Math.min(1, (p - 0.4) * 5);
      K.shuttle(cx, cr, 0, [lerp(-1, -1, k), lerp(1.1, 0.3, k), lerp(-0.3, -0.15, k)], s);
    }
    K.end();
    if (p >= 0.4) ring3(K, ctx, cx, cr, 0, cr);
    label3(K, ctx, '코트 안', -0.32, 0, 0.3); label3(K, ctx, '밖', 0.3, 0, 0.3);
    if (obs && p > 0.2) occlude(ctx, 105, 50, 105, 85, '선수 다리');
    label(ctx, '라인 카메라 · 노란 원 = 코르크', 8, 16);
  };

  S.servefault = (K, ctx, t, v) => {
    const { att, def, diff, obs } = v;
    K.begin({ floor: 0x2e8b57, sky: 0x13261c });
    K.cam(0.1, 1.15, 2.6, 0, 1.05, 0, 40);
    const p = phase(t, 2.6), sw = clamp01(p / 0.45);
    const hitY = 1.15 + diff * 0.008, hitX = 0.05, z = 0.15;
    K.fig(-0.55, 0, 0, att, { yaw: R, armR: [0.05, -0.45, 0.3], armL: p < 0.45 ? [-0.2, -0.12 + (hitY - 1.15), 0.55] : [0.1, -0.45, 0.2] });
    K.fig(3.2, 0, -1.2, def, { yaw: -R, crouch: 0.3, armR: [-0.1, -0.1, 0.4] });
    const a = [-0.25, 0.97, z];
    const len = Math.hypot(hitX - a[0], hitY - a[1]), base = Math.atan2(hitY - a[1], hitX - a[0]);
    const th = base - lerp(2.3, 0, sw) + (p > 0.45 ? (p - 0.45) * 2 : 0);
    K.racket(a, [a[0] + Math.cos(th) * len, a[1] + Math.sin(th) * len, z], 'badminton');
    if (p < 0.45) K.shuttle(hitX, lerp(hitY + 0.2, hitY, sw), z, [0.1, 1, 0], 1.3);
    else { const q = (p - 0.45) / 0.55; K.shuttle(hitX + q * 2.4, hitY + q * 1.0, z, [-1, -0.35, 0], 1.3); }
    K.end();
    dashH(K, ctx, -1.8, 1.8, 1.15, z, '#ff5a5a');
    label3(K, ctx, '1.15m', 1.0, 1.17, z, '#ff8a8a');
    if (p > 0.43 && p < 0.55) spark3(K, ctx, hitX, hitY, z, 7);
    if (obs && p > 0.3 && p < 0.7) occlude(ctx, 115, 50, 85, 70, '상대 선수에 가림');
    label(ctx, '서비스 판정 카메라 (옆면)', 8, 16);
  };

  S.overnet = (K, ctx, t, v) => {
    const { att, def, d, obs } = v;
    K.begin({ floor: 0x2e8b57, sky: 0x13261c });
    K.cam(0.7, 1.5, 3.3, 0, 1.35, 0, 40);
    const p = phase(t, 2.6);
    K.net(0, 0.79, 1.55, -3, 3, { cell: 0.02, band: 0.04 });
    K.fig(-0.8, 0, 0, att, { yaw: R, armR: [-0.05, 0.1, 0.45] });
    K.fig(0.95, 0, -0.3, def, { yaw: -R, armL: [0.1, 0.3, 0.35] });
    const hitX = d * 0.01, hitY = 1.75, z = 0.2;
    const q = clamp01(p / 0.5);
    if (p < 0.5) K.shuttle(lerp(1.6, hitX, q), lerp(2.4, hitY, q), z, [1, 0.4, 0], 1.3);
    else { const k = (p - 0.5) / 0.5; K.shuttle(hitX + k * 1.0, hitY - k * 1.4, z, [-0.6, 1, 0], 1.3); }
    const reach = p < 0.5 ? q : 1 + (p - 0.5) * 0.6;
    const a = [-0.5, 1.45, z];
    const hx = lerp(a[0] + 0.15, hitX, Math.min(1, reach)) + Math.max(0, reach - 1) * 0.5;
    const hy = lerp(a[1] - 0.25, hitY, Math.min(1, reach)) - Math.max(0, reach - 1) * 0.4;
    K.racket(a, [hx, hy, z], 'badminton');
    K.end();
    dash3(ctx, K.px(0, 1.55, z), K.px(0, 2.6, z), 'rgba(255,225,77,.6)', 1.2);
    label3(K, ctx, '내 코트', -1.1, 0.05, 0.6, '#fff'); label3(K, ctx, '상대 코트', 0.5, 0.05, 0.6, '#fff');
    if (p > 0.48 && p < 0.6) spark3(K, ctx, hitX, hitY, z, 7);
    if (obs && p > 0.3 && p < 0.75) occlude(ctx, 120, 20, 80, 60, '라켓에 가림');
    label(ctx, '네트 옆 카메라 · 점선 = 네트 위 경계', 8, 16);
  };

  // ================= 탁구 =================
  const TT_TOP = 0.76;
  function ttTable(K, x0, x1) {
    K.box((x0 + x1) / 2, TT_TOP - 0.015, 0, x1 - x0, 0.03, 1.525, 0x1d5fa8, { rough: 0.35 });
    K.box((x0 + x1) / 2, TT_TOP + 0.0006, 0.7525, x1 - x0, 0.002, 0.02, 0xffffff, { shadow: false });
    K.box((x0 + x1) / 2, TT_TOP + 0.0006, -0.7525, x1 - x0, 0.002, 0.02, 0xffffff, { shadow: false });
    K.box((x0 + x1) / 2, 0.35, 0.6, 0.05, 0.7, 0.05, 0x333333);
  }
  S.edgeball = (K, ctx, t, v) => {
    const { truth, off, obs } = v;
    K.begin({ floor: 0x5a2030, sky: 0x2a1219 });
    K.cam(0.32, 0.84, 0.32, -0.03, 0.755, 0, 36);
    ttTable(K, -1.4, 0);
    K.box(-0.01, TT_TOP + 0.0006, 0, 0.02, 0.002, 1.525, 0xffffff, { shadow: false });
    const r = 0.02, p = phase(t, 2.6);
    const cx = truth === 'edge' ? -0.002 - off * 0.002 : r + 0.001, cy = truth === 'edge' ? TT_TOP + r : TT_TOP - 0.005 - off * 0.003;
    const q = clamp01(p / 0.5);
    let bx, by, bz;
    if (p < 0.5) { bx = lerp(0.5, cx, q); by = lerp(1.05, cy, q * q); bz = lerp(-0.3, 0, q); }
    else {
      const k = (p - 0.5) / 0.5; bz = 0;
      if (truth === 'edge') { bx = cx - k * 0.45; by = cy + Math.sin(k * Math.PI) * 0.15; }
      else { bx = cx + k * 0.08; by = cy - k * 0.5; }
    }
    K.ball(bx, by, bz, r, 0xffa64d);
    K.end();
    label3(K, ctx, '테이블 윗면', -0.17, TT_TOP + 0.01, -0.12); label3(K, ctx, '옆면', 0.01, TT_TOP - 0.03, 0.12);
    if (p > 0.47 && p < 0.6) spark3(K, ctx, cx, cy, 0, 6);
    if (obs && p > 0.3 && p < 0.8) occlude(ctx, 115, 45, 100, 90, '수비 선수 손');
    label(ctx, '테이블 옆 카메라 (슬로모션)', 8, 16);
  };

  S.netlet = (K, ctx, t, v) => {
    const { truth, clear, obs } = v;
    K.begin({ floor: 0x5a2030, sky: 0x2a1219 });
    K.cam(0.45, 1.0, 1.15, -0.1, 0.86, 0, 42);
    ttTable(K, -1.37, 1.37);
    const p = phase(t, 2.6), crossT = 0.55, touched = truth === 'let', r = 0.02;
    const NT = TT_TOP + 0.1525;
    const wob = touched && p > crossT && p < crossT + 0.25 ? { y: NT - 0.005, z: 0, amp: 0.006, t } : null;
    K.net(0, TT_TOP, NT, -0.9, 0.9, { cell: 0.012, band: 0.015, wob });
    const crossY = NT + r + clear * 0.0025;
    let bx, by;
    if (p < 0.3) { const q = p / 0.3; bx = lerp(-1.0, -0.5, q); by = lerp(0.98, TT_TOP + r, q * q); }
    else if (p < crossT) { const q = (p - 0.3) / (crossT - 0.3); bx = lerp(-0.5, 0, q); by = lerp(TT_TOP + r, crossY, Math.sin(q * Math.PI / 2)); }
    else { const q = (p - crossT) / (1 - crossT); bx = lerp(0, touched ? 0.55 : 0.8, q); by = lerp(crossY, TT_TOP + r, q * q); }
    K.ball(bx, by, 0, r, 0xffa64d);
    K.end();
    if (obs && p > 0.4 && p < 0.75) occlude(ctx, 110, 35, 80, 70, '서버 팔에 가림');
    label(ctx, '네트 옆 카메라 (슬로모션)', 8, 16);
  };

  S.toss = (K, ctx, t, v) => {
    const { d, obs } = v;
    K.begin({ floor: 0x5a2030, sky: 0x2a1219 });
    K.cam(0.02, 1.1, 0.58, 0, 1.09, 0, 40);
    const palm = 1.0, r = 0.02;
    K.box(0, palm, 0, 0.1, 0.02, 0.09, 0xe0b48a, { rough: 0.55 });
    K.box(0.085, palm + 0.002, 0, 0.08, 0.014, 0.08, 0xe0b48a, { rough: 0.55 });
    K.rod([-0.3, palm - 0.1, -0.02], [-0.04, palm - 0.005, 0], 0.035, 0xe0b48a);
    K.racket([0.2, 0.92, -0.12], [0.3, 1.08, -0.12], 'tt');
    const lineY = palm + 0.01 + 0.16, peak = 0.16 + d * 0.0033;
    const p = phase(t, 2.2), q = clamp01(p / 0.8);
    const by = palm + 0.01 + r + Math.sin(q * Math.PI) * peak;
    K.ball(0, by, 0, r, 0xffa64d);
    K.end();
    dashH(K, ctx, -0.2, 0.22, lineY, 0, '#ff5a5a');
    label3(K, ctx, '16cm', 0.13, lineY + 0.006, 0, '#ff8a8a');
    dash3(ctx, K.px(-0.2, palm + 0.01, 0), K.px(0.22, palm + 0.01, 0), 'rgba(255,255,255,.35)', 1);
    label3(K, ctx, '손바닥', 0.12, palm - 0.03, 0, 'rgba(255,255,255,.6)');
    if (p > 0.38 && p < 0.42) dashH(K, ctx, -0.04, 0.04, palm + 0.01 + peak, 0, '#ffe14d');
    if (obs && p > 0.2 && p < 0.65) occlude(ctx, 100, 25, 100, 70, '라켓에 가림');
    label(ctx, '서브 토스 카메라 (옆면)', 8, 16);
  };

  // ================= 야구 =================
  S.strikezone = (K, ctx, t, v) => {
    const { att, def, off, side, frame } = v;
    K.begin({ floor: 'dirt', rep: 2, sky: 0x0e1520 });
    K.cam(0.2, 1.0, 2.6, 0, 0.85, -1, 42);
    K.box(0, 0.005, 0.11, 0.43, 0.01, 0.22, 0xf4f4f4, { shadow: false });
    K.box(0, 0.005, 0.25, 0.3, 0.01, 0.3, 0xf4f4f4, { ry: Math.PI / 4, shadow: false });
    K.box(0, 0.12, -18.4, 3, 0.25, 3, 0xa8744a);
    K.fig(0, 0.25, -18.4, def, { armR: [-0.1, 0.4, 0.3] });
    K.fig(-0.85, 0, 0.1, att, { yaw: R, crouch: 0.15, armL: [-0.15, -0.1, 0.35], armR: [0.15, -0.05, 0.3] });
    K.rod([-0.7, 1.25, 0.2], [-0.95, 1.95, 0.45], 0.03, 0xc89b5c);
    const zx0 = -0.215, zx1 = 0.215, zy0 = 0.5, zy1 = 1.05, k = 0.0054;
    const midX = 0, midY = (zy0 + zy1) / 2;
    const fx = side === 'left' ? zx0 - off * k : side === 'right' ? zx1 + off * k : midX;
    const fy = side === 'top' ? zy1 + off * k : side === 'bottom' ? zy0 - off * k : midY;
    const p = phase(t, 2.4), q = clamp01(p / 0.45);
    if (p < 0.45) K.ball(lerp(0.1, fx, q), lerp(1.9, fy, q), lerp(-17, 0, q * q * 0.2 + q * 0.8), 0.037, 0xffffff, 0xcc2222);
    else if (frame) {
      const mq = clamp01((p - 0.45) / 0.25);
      const mx = lerp(fx, midX + (fx - midX) * 0.6, mq), my = lerp(fy, midY + (fy - midY) * 0.6, mq);
      const m = K.ball(mx, my, 0.3, 0.12, 0x7a4a22);
      m.scale.set(0.13, 0.12, 0.06);
    } else K.ball(fx, fy, 0, 0.037, 0xffffff, 0xcc2222);
    K.end();
    const c = [K.px(zx0, zy1, 0), K.px(zx1, zy1, 0), K.px(zx1, zy0, 0), K.px(zx0, zy0, 0)];
    ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); c.forEach((pt, i) => i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])); ctx.closePath(); ctx.stroke(); ctx.restore();
    if (p >= 0.45 && !frame) ring3(K, ctx, fx, fy, 0, 0.037);
    label(ctx, '포수 뒤 카메라 · 점선 = 스트라이크 존', 8, 16);
  };

  S.firstbase = (K, ctx, t, v) => {
    const { att, def, diff, obs } = v;
    K.begin({ floor: 'dirt', rep: 2, sky: 0x0e1520 });
    K.cam(0.2, 1.0, 4.6, -0.4, 0.8, 0, 40);
    K.box(0, 0.04, 0, 0.38, 0.08, 0.38, 0xffffff);
    const P = 3.0, p = phase(t, P), tc = 0.55, tf = tc + diff;
    K.fig(0.55, 0, -0.25, def, { yaw: -R, spread: 0.2, lean: 0.25, armL: [0.05, -0.15, 0.5], armR: [-0.1, -0.35, 0.2], J: J => { J.ftL.z += 0.35; J.ftL.x -= 0.1; } });
    K.ball(0.05, 1.25, 0.02, 0.08, 0x7a4a22);
    const rx = p < tf ? lerp(-7, 0, p / tf) : (p - tf) * 5;
    K.fig(rx, 0, 0.35, att, { yaw: R, k: 1, phase: p * 40 });
    const g = [0.0, 1.25, 0.02], bq = clamp01(p / tc);
    if (p < tc) K.ball(lerp(-9, g[0], bq), lerp(2.2, g[1], bq) + Math.sin(bq * Math.PI) * 0.3, g[2], 0.037, 0xffffff, 0xcc2222);
    else K.ball(g[0], g[1], g[2], 0.037, 0xffffff, 0xcc2222);
    if (obs) for (let i = 0; i < 5; i++) K.dust(Math.sin(i * 2.3) * 0.5, 0.25 + i * 0.12, 0.5, 0.9, 0.8);
    K.end();
    if (p >= tc && p < tc + 0.05) spark3(K, ctx, g[0], g[1], g[2], 7);
    if (p >= tf && p < tf + 0.05) spark3(K, ctx, 0, 0.08, 0.3, 7);
    if (obs && p > 0.35 && p < 0.85) occlude(ctx, 120, 75, 100, 70, '흙먼지');
    ctx.font = '11px monospace'; ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.fillText('frame ' + String(Math.floor(p * 90)).padStart(2, '0'), 300 - 70, 16);
    label(ctx, '1루 옆 카메라 (슬로모션)', 8, 16);
  };

  S.fairfoul = (K, ctx, t, v) => {
    const { off, obs } = v;
    K.begin({ floor: 0x245e27, sky: 0x0e1520 });
    K.cam(0.08, 0.6, 1.3, 0.08, 0, 0, 40);
    flat(K, -3, 0, -3, 3, 0x2f7d32, 0.002);
    flat(K, 0, 0.08, -3, 3, 0xffffff, 0.004);
    const p = phase(t, 2.4), r = 0.037, cx = 0.08 + off * 0.008;
    if (p < 0.4) { const q = p / 0.4; K.ball(lerp(-1.5, cx, q), lerp(1.4, r, q), lerp(-0.5, 0, q), r, 0xffffff, 0xcc2222); }
    else {
      K.disc(cx, 0.005, 0, 0.072, 0.05, 0x28190a, 0.6);
      const q = p > 0.45 ? (p - 0.45) / 0.55 : 0;
      K.ball(cx + q * 0.6, r + Math.sin(q * Math.PI) * 0.3, q * 0.9, r, 0xffffff, 0xcc2222);
    }
    K.end();
    label3(K, ctx, '페어 지역', -0.48, 0, 0.3); label3(K, ctx, '파울', 0.45, 0, 0.3);
    if (obs && p > 0.2) occlude(ctx, 110, 55, 100, 80, '외야수에 가림');
    label(ctx, '파울 라인 카메라', 8, 16);
  };

  return S;
})();
