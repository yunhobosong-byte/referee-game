// 경기장 배경: 관중석, 광고판, 조명탑, 바닥 질감과 조명, 들썩이는 관중.
// 정적인 부분은 화면 크기나 종목이 바뀔 때만 오프스크린 캔버스에 한 번 그려 두고,
// 매 프레임에는 그 그림과 관중 점만 다시 그린다.
'use strict';

const ARENA = { key: '', bg: null, crowd: null, outer: null, noise: null };

const CROWD_COLORS = ['#e5e7eb', '#9ca3af', '#4b5563', '#facc15', '#22c55e', '#a855f7', '#f97316', '#111827', '#f5d0a9'];
const AD_TEXTS = ['FAIR PLAY', '심판', 'THE REFEREE', '정정당당', 'REPLAY', '공정 판정', 'URBAN OPS', '휘슬'];

function arenaOuter(r, s) {
  const [px, py] = s.pad || [0, 0];
  const m = 14;
  return { x: r.x - px * r.w - m, y: r.y - py * r.h - m, w: r.w * (1 + 2 * px) + m * 2, h: r.h * (1 + 2 * py) + m * 2 };
}

function arenaNoise() {
  if (ARENA.noise) return ARENA.noise;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), img = x.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() < 0.5 ? 0 : 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = Math.random() * 22;
  }
  x.putImageData(img, 0, 0);
  ARENA.noise = c;
  return c;
}

function buildArena(W, H, r, s) {
  const o = arenaOuter(r, s);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  // 하늘/지붕 그라데이션
  const sky = x.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#070a10'); sky.addColorStop(1, '#121826');
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  // 관중석 계단: 경기장 바깥으로 갈수록 어두워지는 고리
  const maxD = Math.max(o.x, o.y, W - o.x - o.w, H - o.y - o.h) + 20;
  for (let d = maxD; d >= 18; d -= 9) {
    const k = 1 - d / maxD;
    const L = Math.round(20 + k * 18);
    x.fillStyle = `rgb(${L},${L + 4},${L + 14})`;
    x.fillRect(o.x - d, o.y - d, o.w + d * 2, o.h + d * 2);
    x.fillStyle = 'rgba(0,0,0,.35)';
    x.fillRect(o.x - d, o.y - d, o.w + d * 2, 1.5);
  }
  // 통로: 모서리 대각선 + 위아래 세로 통로
  x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = 6;
  [[o.x, o.y, -1, -1], [o.x + o.w, o.y, 1, -1], [o.x, o.y + o.h, -1, 1], [o.x + o.w, o.y + o.h, 1, 1]].forEach(([cx, cy, dx, dy]) => {
    x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + dx * maxD, cy + dy * maxD); x.stroke();
  });
  ARENA.aisles = [];
  for (let ax = o.x + 140; ax < o.x + o.w - 60; ax += 190) {
    x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(ax - 4, 0, 8, o.y - 16); x.fillRect(ax - 4, o.y + o.h + 16, 8, H);
    ARENA.aisles.push(ax);
  }
  // 광고판 띠
  x.fillStyle = '#0a0e16'; x.fillRect(o.x - 16, o.y - 16, o.w + 32, o.h + 32);
  x.font = 'bold 10px sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'center';
  const seg = 150;
  for (let i = 0, sx = o.x - 16; sx < o.x + o.w + 16; i++, sx += seg) {
    const w = Math.min(seg - 4, o.x + o.w + 16 - sx);
    const col = i % 2 ? '#1f6feb' : '#b91c1c';
    [o.y - 15, o.y + o.h + 3].forEach(yy => {
      x.fillStyle = col; x.globalAlpha = 0.55; x.fillRect(sx + 2, yy, w, 12); x.globalAlpha = 1;
      x.fillStyle = 'rgba(255,255,255,.85)'; x.fillText(AD_TEXTS[i % AD_TEXTS.length], sx + 2 + w / 2, yy + 6.5);
    });
  }
  // 경기장 바닥이 놓일 자리(바닥색은 종목이 그린다)
  x.fillStyle = s.surround || '#0d1218'; x.fillRect(o.x - 3, o.y - 3, o.w + 6, o.h + 6);
  // 조명탑 빛무리
  [[0, 0], [W, 0], [0, H], [W, H]].forEach(([lx, ly]) => {
    const gr = x.createRadialGradient(lx, ly, 0, lx, ly, Math.max(W, H) * 0.35);
    gr.addColorStop(0, 'rgba(255,248,220,.22)'); gr.addColorStop(1, 'rgba(255,248,220,0)');
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fffbe8';
    for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(lx + (lx ? -18 : 18) + (i % 3) * (lx ? -9 : 9), ly + (ly ? -14 : 14) + Math.floor(i / 3) * (ly ? -9 : 9), 3, 0, Math.PI * 2); x.fill(); }
  });

  // 관중 점: 색깔별로 묶어 두면 매 프레임 fillStyle 변경이 적다
  const groups = {};
  const add = (col, px2, py2) => { (groups[col] = groups[col] || []).push(px2, py2, Math.random() * 6.28, 0.6 + Math.random() * 0.8); };
  const spacing = Math.max(7, Math.sqrt((W * H - o.w * o.h) / 4500));
  for (let d = 24; d < maxD; d += spacing) {
    const ring = [[o.x - d, o.y - d, o.w + d * 2, 0], [o.x - d, o.y + o.h + d, o.w + d * 2, 0], [o.x - d, o.y - d, 0, o.h + d * 2], [o.x + o.w + d, o.y - d, 0, o.h + d * 2]];
    for (const [sx, sy, lw, lh] of ring) {
      const len = lw || lh;
      for (let t = 0; t < len; t += spacing) {
        const px2 = sx + (lw ? t : 0) + (Math.random() - 0.5) * 2, py2 = sy + (lh ? t : 0) + (Math.random() - 0.5) * 2;
        if (px2 < 0 || py2 < 0 || px2 > W || py2 > H) continue;
        if (ARENA.aisles.some(ax => Math.abs(px2 - ax) < 7) && (py2 < o.y || py2 > o.y + o.h)) continue;
        if (Math.random() < 0.12) continue; // 빈자리
        let col;
        if (Math.random() < 0.55) col = px2 < W / 2 ? (Math.random() < 0.8 ? '#3b82f6' : '#93c5fd') : (Math.random() < 0.8 ? '#ef4444' : '#fca5a5');
        else col = CROWD_COLORS[Math.floor(Math.random() * CROWD_COLORS.length)];
        add(col, px2, py2);
      }
    }
  }
  ARENA.bg = c; ARENA.crowd = groups; ARENA.outer = o;
}

// 배경 + 관중. hype(0~100)가 높을수록 관중이 크게 들썩이고 카메라 플래시가 터진다.
function drawArena(ctx, W, H, r, s, t, hype) {
  const key = W + 'x' + H + ':' + s.id + ':' + Math.round(r.x) + ',' + Math.round(r.y);
  if (ARENA.key !== key) { buildArena(W, H, r, s); ARENA.key = key; }
  ctx.drawImage(ARENA.bg, 0, 0);
  const amp = 0.4 + (hype / 100) * 3.2, speed = 3 + (hype / 100) * 6;
  for (const col in ARENA.crowd) {
    const a = ARENA.crowd[col];
    ctx.fillStyle = col;
    for (let i = 0; i < a.length; i += 4) {
      const bob = Math.max(0, Math.sin(t * speed * a[i + 3] + a[i + 2])) * amp;
      ctx.fillRect(a[i] - 1.5, a[i + 1] - 1.5 - bob, 3, 3);
    }
  }
  // 카메라 플래시
  const flashes = Math.random() < 0.3 + hype / 120 ? 1 + Math.floor(hype / 40) : 0;
  const keys = Object.keys(ARENA.crowd);
  for (let i = 0; i < flashes; i++) {
    const a = ARENA.crowd[keys[Math.floor(Math.random() * keys.length)]];
    const j = Math.floor(Math.random() * a.length / 4) * 4;
    const gr = ctx.createRadialGradient(a[j], a[j + 1], 0, a[j], a[j + 1], 9);
    gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr; ctx.fillRect(a[j] - 9, a[j + 1] - 9, 18, 18);
  }
}

// 종목이 바닥을 그린 뒤: 질감과 조명을 얹는다.
function drawFieldLighting(ctx) {
  const o = ARENA.outer; if (!o) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(o.x, o.y, o.w, o.h); ctx.clip();
  ctx.fillStyle = ctx.createPattern(arenaNoise(), 'repeat');
  ctx.fillRect(o.x, o.y, o.w, o.h);
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const gr = ctx.createRadialGradient(cx, cy, Math.min(o.w, o.h) * 0.2, cx, cy, Math.max(o.w, o.h) * 0.75);
  gr.addColorStop(0, 'rgba(255,250,230,.07)'); gr.addColorStop(1, 'rgba(0,0,0,.28)');
  ctx.fillStyle = gr; ctx.fillRect(o.x, o.y, o.w, o.h);
  ctx.restore();
  // 바닥 테두리 그림자
  ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 3; ctx.strokeRect(o.x - 1.5, o.y - 1.5, o.w + 3, o.h + 3);
}

// 메뉴 화면: 관중석 위로 훑고 지나가는 조명 빔
function drawSpotlights(ctx, W, H, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  [[0.1, 0, 0.35, 1], [0.9, 0, -0.4, 1.3], [0.5, 0, 0.6, 0.7]].forEach(([fx, fy, sw, sp], i) => {
    const ox = W * fx, oy = H * fy - 20;
    const ang = Math.PI / 2 + Math.sin(t * 0.5 * sp + i * 2) * sw;
    const len = Math.hypot(W, H);
    const spread = 0.09;
    const gr = ctx.createRadialGradient(ox, oy, 0, ox, oy, len * 0.8);
    gr.addColorStop(0, 'rgba(255,245,200,.16)'); gr.addColorStop(1, 'rgba(255,245,200,0)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(ang - spread) * len, oy + Math.sin(ang - spread) * len);
    ctx.lineTo(ox + Math.cos(ang + spread) * len, oy + Math.sin(ang + spread) * len);
    ctx.closePath(); ctx.fill();
  });
  ctx.restore();
}
