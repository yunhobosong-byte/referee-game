// 종목 정의: 경기장, 포메이션, 규칙, 시간 표시.
// 좌표계: x, y 모두 0~1. A팀(홈)은 오른쪽(+x)으로 공격한다.
'use strict';

function line(ctx, pts, close) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  if (close) ctx.closePath();
  ctx.stroke();
}
function rectN(ctx, P, x0, y0, x1, y1) {
  line(ctx, [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], true);
}
function arcN(ctx, P, r, cx, cy, rad, a0, a1) {
  const c = P(cx, cy);
  ctx.beginPath();
  ctx.arc(c[0], c[1], rad * r.w, a0, a1);
  ctx.stroke();
}

const SPORTS = {
  soccer: {
    id: 'soccer', name: '축구', icon: '⚽', blurb: '7 대 7 · 90분',
    teams: ['한강 FC', '부산 유나이티드'],
    kind: 'invasion', aspect: 105 / 68, perSide: 7,
    formation: [[0.05, 0.5], [0.2, 0.25], [0.2, 0.75], [0.33, 0.5], [0.42, 0.2], [0.42, 0.8], [0.47, 0.5]],
    shootRange: 0.22, shotProb: 0.22, shotPoints: 1, passTime: [0.7, 1.5], speed: 0.16,
    grass: ['#2f7d32', '#2a7230'], lineColor: 'rgba(255,255,255,.85)',
    duration: 150,
    clock(f) { const m = Math.floor(f * 90); return (f < 0.5 ? '전반 ' : '후반 ') + String(m).padStart(2, '0') + "'"; },
    goalBox(team) { return team === 'A' ? { x0: 0.84, x1: 1, y0: 0.21, y1: 0.79 } : { x0: 0, x1: 0.16, y0: 0.21, y1: 0.79 }; },
    drawField(ctx, P, r) {
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = this.grass[i % 2];
        const a = P(i / 10, 0), b = P((i + 1) / 10, 1);
        ctx.fillRect(a[0], a[1], b[0] - a[0] + 1, b[1] - a[1]);
      }
      ctx.strokeStyle = this.lineColor; ctx.lineWidth = 2;
      rectN(ctx, P, 0, 0, 1, 1);
      line(ctx, [P(0.5, 0), P(0.5, 1)]);
      arcN(ctx, P, r, 0.5, 0.5, 0.087, 0, Math.PI * 2);
      rectN(ctx, P, 0, 0.21, 0.157, 0.79); rectN(ctx, P, 0.843, 0.21, 1, 0.79);
      rectN(ctx, P, 0, 0.37, 0.052, 0.63); rectN(ctx, P, 0.948, 0.37, 1, 0.63);
      ctx.lineWidth = 4; ctx.strokeStyle = '#fff';
      line(ctx, [P(0, 0.445), P(0, 0.555)]); line(ctx, [P(1, 0.445), P(1, 0.555)]);
    },
    goalPos(team) { return team === 'A' ? [1, 0.5] : [0, 0.5]; },
    incidents: ['tackle', 'offside', 'handball'],
    rules: `
      <h4>기본 규칙</h4>
      <ul>
        <li>공을 상대 골문에 넣으면 <b>1골</b>. 90분 뒤 골이 많은 팀이 이깁니다.</li>
        <li>골키퍼 말고는 손이나 팔로 공을 다룰 수 없습니다.</li>
      </ul>
      <h4>심판이 판정할 것</h4>
      <ul>
        <li><b>태클</b> — 수비수가 공보다 상대 다리를 먼저 차면 파울. 발을 높이 들거나 거칠게 들어가면 <b>옐로카드</b>까지.</li>
        <li><b>페널티 박스 안 파울</b>이면 페널티킥(성공률 약 78%), 밖이면 프리킥.</li>
        <li><b>오프사이드</b> — 패스가 나가는 순간 공격수가 뒤에서 두 번째 수비수보다 상대 골문에 더 가까우면 반칙. 같은 선이면 정상(온사이드)입니다.</li>
        <li><b>핸드볼</b> — 팔을 몸에서 벌려 공을 막았으면 반칙. 팔이 몸에 붙어 있거나 가슴·어깨에 맞았으면 정상.</li>
      </ul>`
  },

  basketball: {
    id: 'basketball', name: '농구', icon: '🏀', blurb: '5 대 5 · 4쿼터',
    teams: ['서울 스톰', '대구 블레이즈'],
    kind: 'invasion', aspect: 28 / 15, perSide: 5,
    formation: [[0.18, 0.5], [0.3, 0.2], [0.3, 0.8], [0.42, 0.35], [0.42, 0.65]],
    attackShift: 0.42,
    shootRange: 0.27, shotProb: 0.48, shotPoints: 2, passTime: [0.35, 0.8], speed: 0.26,
    duration: 150,
    clock(f) {
      const q = Math.min(4, Math.floor(f * 4) + 1);
      const left = Math.max(0, 10 - (f * 40 - (q - 1) * 10));
      const m = Math.floor(left), s = Math.floor((left - m) * 60);
      return q + 'Q ' + m + ':' + String(s).padStart(2, '0');
    },
    drawField(ctx, P, r) {
      const a = P(0, 0), b = P(1, 1);
      ctx.fillStyle = '#c8894f'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      ctx.fillStyle = 'rgba(0,0,0,.05)';
      for (let i = 0; i < 28; i += 2) { const c = P(i / 28, 0), d = P((i + 1) / 28, 1); ctx.fillRect(c[0], c[1], d[0] - c[0], d[1] - c[1]); }
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 2;
      rectN(ctx, P, 0, 0, 1, 1);
      line(ctx, [P(0.5, 0), P(0.5, 1)]);
      arcN(ctx, P, r, 0.5, 0.5, 0.064, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(160,40,40,.45)';
      [[0, 0.217], [0.783, 1]].forEach(([x0, x1]) => {
        const c = P(x0, 0.34), d = P(x1, 0.66);
        ctx.fillRect(c[0], c[1], d[0] - c[0], d[1] - c[1]);
      });
      rectN(ctx, P, 0, 0.34, 0.217, 0.66); rectN(ctx, P, 0.783, 0.34, 1, 0.66);
      // 3점 라인
      const R = 6.75 / 28;
      [[0.056, 0], [0.944, Math.PI]].forEach(([hx, base]) => {
        const c = P(hx, 0.5);
        ctx.beginPath();
        ctx.arc(c[0], c[1], R * r.w, base - 1.35, base + 1.35);
        ctx.stroke();
      });
      // 골대
      ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 3;
      arcN(ctx, P, r, 0.056, 0.5, 0.016, 0, Math.PI * 2);
      arcN(ctx, P, r, 0.944, 0.5, 0.016, 0, Math.PI * 2);
    },
    goalPos(team) { return team === 'A' ? [0.944, 0.5] : [0.056, 0.5]; },
    incidents: ['charge', 'travel', 'three'],
    rules: `
      <h4>기본 규칙</h4>
      <ul>
        <li>골은 <b>2점</b>, 3점 라인 밖에서 던지면 <b>3점</b>, 자유투는 1점.</li>
        <li>4쿼터(쿼터당 10분) 동안 점수가 높은 팀이 이깁니다.</li>
      </ul>
      <h4>심판이 판정할 것</h4>
      <ul>
        <li><b>블로킹 vs 차징</b> — 수비수가 접촉 전에 발을 멈추고 자리를 잡았으면 공격자 파울(차징). 수비수가 움직이며 부딪쳤으면 수비 파울(블로킹). 둘 다 아니면 노콜.</li>
        <li>슛 동작 중 블로킹이면 자유투 2개.</li>
        <li><b>트래블링</b> — 드리블 없이 공을 든 채 <b>3걸음 이상</b> 걸으면 반칙(2걸음까지 정상).</li>
        <li><b>3점 판정</b> — 슛할 때 발이 3점 라인을 조금이라도 밟았으면 2점입니다.</li>
      </ul>`
  },

  volleyball: {
    id: 'volleyball', name: '배구', icon: '🏐', blurb: '6 대 6 · 25점 1세트',
    teams: ['인천 웨이브', '수원 썬더'],
    kind: 'net', aspect: 18 / 9, perSide: 6, pad: [0.08, 0.2],
    formation: [[0.42, 0.2], [0.42, 0.5], [0.42, 0.8], [0.22, 0.2], [0.22, 0.5], [0.22, 0.8]],
    passTime: [0.45, 0.75], speed: 0.16,
    duration: 220, winPoints: 25,
    clock(f) { const s = Math.floor(f * 1500); return '세트 ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
    drawField(ctx, P, r) {
      const o0 = P(-0.06, -0.12), o1 = P(1.06, 1.12);
      ctx.fillStyle = '#2b6cb0'; ctx.fillRect(o0[0], o0[1], o1[0] - o0[0], o1[1] - o0[1]);
      const a = P(0, 0), b = P(1, 1);
      ctx.fillStyle = '#e8833a'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      rectN(ctx, P, 0, 0, 1, 1);
      line(ctx, [P(1 / 3, 0), P(1 / 3, 1)]); line(ctx, [P(2 / 3, 0), P(2 / 3, 1)]);
      ctx.strokeStyle = '#111'; ctx.lineWidth = 5;
      line(ctx, [P(0.5, -0.08), P(0.5, 1.08)]);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      line(ctx, [P(0.5, -0.08), P(0.5, 1.08)]); ctx.setLineDash([]);
    },
    incidents: ['inout', 'net', 'blockout'],
    rules: `
      <h4>기본 규칙</h4>
      <ul>
        <li>공이 상대 코트 바닥에 닿으면 <b>1점</b>. 먼저 <b>25점</b>을 내면(2점 차 이상) 세트를 따냅니다.</li>
        <li>한 팀은 공을 <b>3번</b> 안에 넘겨야 합니다.</li>
      </ul>
      <h4>심판이 판정할 것</h4>
      <ul>
        <li><b>인/아웃</b> — 공이 라인에 조금이라도 닿으면 <b>인</b>. 라인 밖에 떨어지면 아웃.</li>
        <li><b>네트 터치</b> — 플레이 중 선수가 네트를 건드리면 반칙, 상대 팀 득점.</li>
        <li><b>터치 아웃</b> — 공격이 밖으로 나갔어도 블로커 손에 스쳤으면 공격 팀 득점. 안 스쳤으면 수비 팀 득점.</li>
      </ul>`
  }
};
