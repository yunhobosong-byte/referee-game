// 이야기 모드: 집에서 일어나 → (2일차부터) 아침 뉴스 → 차 타고 경기장 → 심판 → 밤에 운전해서 집 → 잠 → 다음 날.
// 집 안은 1인칭으로 걷고(WASD·마우스 끌기), 차는 뒤에서 따라가는 카메라로 운전한다(W 가속 · S 브레이크 · A/D 핸들).
// 3D 그리기는 경기 화면(view3d.js)과 같은 WebGL 렌더러를 빌려 쓴다.
'use strict';

// ---------- 이야기 진행 상태 (localStorage에 저장) ----------
const STORY = {
  on: false, day: 1, money: 5000, savings: 0, hunger: 80, thirst: 80, history: [], last: null, over: false, ledger: [], perks: {}, buff: {},
  ORDER: ['soccer', 'basketball', 'volleyball', 'badminton', 'tabletennis', 'baseball'],
  VENUE: { soccer: '한빛 스타디움', basketball: '시티 아레나', volleyball: '푸른 체육관', badminton: '바람 셔틀 홀', tabletennis: '핑퐁 센터', baseball: '별빛 볼파크' },
  NAME: '한결',
  sportOf(day) { return this.ORDER[(day - 1) % this.ORDER.length]; },
  save() { try { localStorage.setItem('refStory', JSON.stringify({ day: this.day, money: this.money, history: this.history.slice(-20), last: this.last, over: this.over, ledger: this.ledger, perks: this.perks, savings: this.savings, hunger: this.hunger, thirst: this.thirst })); } catch (e) { /* 저장 못 해도 진행 */ } },
  load() { try { const d = JSON.parse(localStorage.getItem('refStory') || 'null'); if (d && d.day) { Object.assign(this, d); if (!this.ledger) this.ledger = []; if (this.money == null) this.money = 5000; if (!this.perks) this.perks = {}; if (!this.savings) this.savings = 0; if (this.hunger == null) this.hunger = 80; if (this.thirst == null) this.thirst = 80; this.buff = {}; return true; } } catch (e) { /* 무시 */ } return false; },
  hasSave() { try { const d = JSON.parse(localStorage.getItem('refStory') || 'null'); return d && d.day && !d.over ? d : null; } catch (e) { return null; } },
  reset() { this.day = 1; this.money = 5000; this.history = []; this.last = null; this.over = false; this.ledger = []; this.perks = {}; this.buff = {}; this.savings = 0; this.hunger = 80; this.thirst = 80; this.save(); },
  // 돈 들어오고 나가기 (단위: 만원). 그날 가계부에 적는다
  earn(label, amt) { amt = Math.round(amt * 100) / 100; if (!amt) return; this.money = Math.round((this.money + amt) * 100) / 100; this.ledger.push([label, amt]); },
  // 가게에서 산 물건 효과 (이야기 모드일 때만)
  // 배고프거나 목마르면(15 아래) 느려지고 판단도 흐려진다
  weak() { return this.on && (this.hunger < 15 || this.thirst < 15); },
  decideBonus() { const b = this.buff, p = this.perks; return this.on ? (b.coffee ? 2 : 0) + (b.latte ? 1 : 0) + (b.bbq ? 1 : 0) + (b.steak ? 1 : 0) + (b.vitamin ? 1 : 0) + (p.watch ? 1 : 0) - (this.weak() ? 2 : 0) : 0; },
  speedMul() { const b = this.buff, p = this.perks; return this.on ? (b.energy ? 1.3 : 1) * (b.gymday ? 1.2 : 1) * (b.fruit ? 1.1 : 1) * (b.pas ? 1.1 : 1) * (b.steak ? 1.1 : 1) * (p.shoes ? 1.15 : 1) * (p.gympass ? 1.1 : 1) * (this.weak() ? 0.75 : 1) : 1; },
  hypeBonus() { return this.on && this.buff.cake ? 10 : 0; }
};

// 돈 표시: 1만원 아래는 원 단위로
function fmtMoney(m) {
  const a = Math.abs(m), sg = m < 0 ? '-' : '';
  if (a > 0 && a < 1) return sg + Math.round(a * 10000).toLocaleString() + '원';
  return sg + a.toLocaleString(undefined, { maximumFractionDigits: 2 }) + '만원';
}

// 어제 경기 결과로 아침 뉴스를 만든다
function storyNews() {
  const L = STORY.last, sp = SPORTS[STORY.sportOf(STORY.day)], venueToday = STORY.VENUE[sp.id];
  const nm = STORY.NAME;
  const ticker = ['날씨: 맑음, 낮 최고 24도', '협회, 다음 달 결승전 심판 배정 발표 예정', '비디오 판독 도입 3년… "오심 절반으로 줄어"', '유소년 리그 개막, 학부모 응원 열기', '교통: 경기장 주변 저녁 혼잡 예상'];
  if (!L) {
    return {
      tag: '스포츠 소식', head: `신예 ${nm} 심판, 오늘 프로 데뷔전`,
      body: `협회는 신입 심판 ${nm}에게 첫 경기를 배정했다고 밝혔다. 첫 무대는 ${venueToday}에서 열리는 ${sp.name} 경기. "공정하게, 당당하게 휘슬을 불겠다"는 각오다.`,
      stats: '', today: `오늘 일정: ${sp.icon} ${sp.name} · ${venueToday}`, ticker
    };
  }
  const ys = SPORTS[L.sport], yv = STORY.VENUE[L.sport];
  const game = `${L.teams[0]} 대 ${L.teams[1]}`;
  let tag = '스포츠 뉴스', head, body;
  switch (L.title) {
    case '승부조작 적발':
      tag = '속보'; head = `[속보] 승부조작 혐의 ${nm} 심판, 경기 중 현장 적발`;
      body = `어제 ${yv}에서 열린 ${game} 경기 도중 협회 조사관이 경기장에 들어갔다. 협회는 ${nm} 심판의 자격을 즉시 정지하고 수사를 의뢰했다.`; break;
    case '명심판':
      head = `"완벽한 휘슬" ${nm} 심판, ${ys.name} 명판정 행진`;
      body = `어제 ${yv}에서 열린 ${game} 경기에서 ${nm} 심판이 정확한 판정으로 경기를 이끌었다. 양 팀 감독 모두 "깨끗한 경기였다"고 입을 모았다.`; break;
    case '쇼맨 심판':
      head = '판정은 갈렸지만… 관중은 열광했다';
      body = `어제 ${game} 경기는 몇몇 판정에 고개를 갸웃하는 팬도 있었지만 경기장 열기는 시즌 최고였다. 하이라이트 영상 조회수가 하룻밤 새 폭발했다.`; break;
    case '찜찜한 승리':
      head = `석연찮은 판정 논란… 협회 "경기 영상 검토하겠다"`;
      body = `어제 ${game} 경기에서 한쪽에 유리한 판정이 잇따랐다는 지적이 나왔다. 기자들이 ${nm} 심판의 이름을 검색하기 시작했다.`; break;
    case '완전범죄':
      head = `${game}, 별다른 논란 없이 끝나`;
      body = `어제 ${yv}에서 열린 경기는 조용히 마무리됐다.` + (L.sus > 30 ? ' 다만 일부 팬들 사이에서는 특정 판정에 대한 의문이 제기됐다.' : ' 경기장 밖에서는 아무도 심판 이야기를 하지 않았다.'); break;
    default:
      head = `무난했던 ${ys.name} 경기, 심판은 조용했다`;
      body = `어제 ${game} 경기는 큰 논란 없이 끝났다. 아무도 심판 이름을 기억하지 않는다. 심판에게는 그게 칭찬이다.`;
  }
  const stats = `어제 경기 · 최종 ${L.score[0]} : ${L.score[1]} · 판정 정확도 ${L.acc}% · 오심 ${L.wrong}회 · 심판 평점 ${L.grade}`;
  const today = L.caught ? '오늘 일정: 없음 (자격 정지)' : `오늘 일정: ${sp.icon} ${sp.name} · ${venueToday}`;
  return { tag, head, body, stats, today, ticker };
}

const LIFE = (() => {
  const L = { active: false, phase: '', mode: 'walk', fp: false, fpYaw: 0, fpPitch: 0, stage: 'out', briefed: false };
  const $ = id => document.getElementById(id), cv = $('field');
  let scene = null, cam = null, built = false, wasLost = false;
  const keys = {};
  let lastNow = 0, onArrive = null;
  const P = { x: -4.2, z: -2, yaw: Math.PI / 2, pitch: -0.1, eye: 1.65 };
  const C = { x: 4, z: 11, yaw: 0, speed: 0, steer: 0 };
  const walkBoxes = [], carBoxes = [];
  const W3 = {}; // 장면 안 물건들 (밤·낮 바꿀 때 쓰는 것)
  let road = null, fade = null, wake = null, toast = null, newsSeen = false, carMesh = null, marker = null;
  const HOUSE_SPOT = { x: 4, z: 11 }, BED = { x: -5.7, z: -3.7 }, TVP = { x: 3, z: -3.6 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- 도구 ----------
  const M = (c, r, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r == null ? 0.8 : r, metalness: 0 }, extra || {}));
  function box(w, h, d, mat, x, y, z, parent) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); (parent || scene).add(m); return m; }
  function canvasTex(w, h, fn, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = 4; t.canvas = c;
    return t;
  }
  let glowT = null;
  function glow(x, y, z, size, color) {
    if (!glowT) glowT = canvasTex(64, 64, (x2, w) => { const g = x2.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,240,200,.6)'); g.addColorStop(1, 'rgba(255,220,150,0)'); x2.fillStyle = g; x2.fillRect(0, 0, w, w); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: color || 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.position.set(x, y, z); s.scale.set(size, size, 1); scene.add(s);
    return s;
  }
  // 막는 상자 (걷기·운전 충돌)
  function block(x0, x1, z0, z1, walk, car) {
    const b = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) };
    if (walk !== false) walkBoxes.push(b);
    if (car) carBoxes.push(b);
    return b;
  }
  // 원(사람·차)을 상자 밖으로 밀어낸다. 부딪혔으면 true
  function pushOut(o, r, list) {
    let hit = false;
    for (const b of list) {
      const cx = clamp(o.x, b.x0, b.x1), cz = clamp(o.z, b.z0, b.z1);
      const dx = o.x - cx, dz = o.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-6) { const d = Math.sqrt(d2), k = (r - d) / d; o.x += dx * k; o.z += dz * k; }
      else {
        const l = o.x - b.x0, rr = b.x1 - o.x, t = o.z - b.z0, bt = b.z1 - o.z, m = Math.min(l, rr, t, bt);
        if (m === l) o.x = b.x0 - r; else if (m === rr) o.x = b.x1 + r; else if (m === t) o.z = b.z0 - r; else o.z = b.z1 + r;
      }
    }
    return hit;
  }

  // ---------- 집 ----------
  function buildHouse() {
    const wallM = M(0xcdbfa8, 0.95), trimM = M(0xb9ab94, 0.8);
    const floorT = canvasTex(256, 256, (x, w, h) => {
      for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#b98a5a' : '#c4956a'; x.fillRect(0, i * 32, w, 32); x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, i * 32, w, 2); x.fillRect(((i * 97) % 200) + 20, i * 32, 2, 32); }
    }, true);
    floorT.repeat.set(4, 3);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), M(0xffffff, 0.7, { map: floorT })); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.01, 0); scene.add(fl);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), M(0xd6d3cc, 0.95)); ceil.rotation.x = Math.PI / 2; ceil.position.y = 2.8; scene.add(ceil);
    const H = 2.8, T = 0.2;
    const wall = (x0, z0, x1, z1) => {
      const w = Math.abs(x1 - x0) || T, d = Math.abs(z1 - z0) || T;
      box(w, H, d, wallM, (x0 + x1) / 2, H / 2, (z0 + z1) / 2);
      block((x0 + x1) / 2 - w / 2, (x0 + x1) / 2 + w / 2, (z0 + z1) / 2 - d / 2, (z0 + z1) / 2 + d / 2);
    };
    wall(-7, -5, 7, -5);               // 뒤
    wall(-7, 5, 2.9, 5); wall(4.3, 5, 7, 5); // 앞 (현관문 자리 비움)
    box(1.4, 0.6, T, wallM, 3.6, 2.5, 5);
    wall(-7, -5, -7, 5); wall(7, -5, 7, 5); // 양옆
    wall(-1, -5, -1, 0.6); wall(-1, 2.0, -1, 5); // 침실 칸막이 (문 자리 비움)
    box(T, 0.6, 1.4, wallM, -1, 2.5, 1.3);
    block(-7.1, 7.1, -5.1, 5.1, false, true); // 차는 집 전체를 못 지나간다
    // 지붕 (밖에서 보이는 박공지붕)
    const roofM = M(0x7a2e22, 0.85);
    for (const s of [-1, 1]) { const r = box(15.2, 0.25, 6.2, roofM, 0, 3.95, s * 2.75); r.rotation.x = s * 0.42; }
    const gable = new THREE.Shape(); gable.moveTo(-5.2, 0); gable.lineTo(5.2, 0); gable.lineTo(0, 2.3); gable.closePath();
    for (const x of [-7, 7]) { const g = new THREE.Mesh(new THREE.ShapeGeometry(gable), M(0xe7dfcf, 0.9, { side: THREE.DoubleSide })); g.rotation.y = Math.PI / 2; g.position.set(x, 2.8, 0); scene.add(g); }
    // 창문 (낮: 하늘색, 밤: 집 안 불빛)
    W3.houseWin = [];
    const winM = M(0x9cc9ee, 0.2, { emissive: 0xffd28a, emissiveIntensity: 0 });
    for (const [x, z, ry] of [[-4, -5.11, 0], [4.5, -5.11, 0], [-4, 5.11, 0], [6, 5.11, 0], [-7.11, -2, Math.PI / 2], [7.11, -2, Math.PI / 2]]) {
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1), winM); p.position.set(x + (ry ? side * 0.02 : 0), 1.6, z + (ry ? 0 : side * 0.02)); p.rotation.y = ry + (side < 0 ? Math.PI : 0); scene.add(p);
      }
    }
    W3.houseWinM = winM;
    // 현관문 (열려 있음)
    const door = box(0.08, 2.15, 1.3, M(0x6b3f22, 0.6), 2.95, 1.08, 5.65); door.rotation.y = 0.3;
    // ----- 침실 -----
    box(2.2, 0.35, 2.2, M(0x5b4636, 0.7), BED.x, 0.18, BED.z);            // 침대 틀
    box(2.05, 0.22, 2.05, M(0xf8f8f8, 0.9), BED.x, 0.46, BED.z);         // 매트리스
    box(2.06, 0.08, 1.3, M(0x3b6ea8, 0.9), BED.x, 0.6, BED.z + 0.35);     // 이불
    box(0.9, 0.14, 0.45, M(0xffffff, 0.9), BED.x - 0.45, 0.62, BED.z - 0.72); box(0.9, 0.14, 0.45, M(0xffffff, 0.9), BED.x + 0.5, 0.62, BED.z - 0.72);
    box(2.2, 1.0, 0.12, M(0x5b4636, 0.7), BED.x, 0.7, BED.z - 1.08);       // 머리판
    block(BED.x - 1.1, BED.x + 1.1, BED.z - 1.15, BED.z + 1.1);
    box(0.5, 0.5, 0.45, M(0x8b6a4c, 0.7), BED.x + 1.5, 0.25, -4.6);       // 협탁 + 스탠드
    W3.lampM = M(0xfff1c8, 0.5, { emissive: 0xffd58a, emissiveIntensity: 0.2 });
    box(0.22, 0.28, 0.22, W3.lampM, BED.x + 1.5, 0.66, -4.6);
    block(BED.x + 1.25, BED.x + 1.75, -4.85, -4.35);
    box(0.6, 2.0, 2.0, M(0x9a7653, 0.7), -6.65, 1.0, 2.6); block(-6.95, -6.35, 1.6, 3.6); // 옷장
    // 알람 시계
    box(0.2, 0.12, 0.08, M(0x222222, 0.4, { emissive: 0xff3030, emissiveIntensity: 0.6 }), BED.x + 1.5, 0.56, -4.55);
    // ----- 거실 -----
    box(2.6, 0.5, 0.5, M(0x3a3a3a, 0.6), 3, 0.25, -4.7); block(1.7, 4.3, -5, -4.45);
    box(2.3, 1.35, 0.08, M(0x111111, 0.4), 3, 1.35, -4.72);
    W3.tvT = canvasTex(512, 288, () => {});
    W3.tv = new THREE.Mesh(new THREE.PlaneGeometry(2.16, 1.22), new THREE.MeshBasicMaterial({ map: W3.tvT, toneMapped: false })); W3.tv.position.set(3, 1.35, -4.67); scene.add(W3.tv);
    const sofaM = M(0x58708a, 0.95);
    box(2.8, 0.45, 1.0, sofaM, 3, 0.25, 0); box(2.8, 0.8, 0.25, sofaM, 3, 0.65, 0.45); box(0.25, 0.65, 1.0, sofaM, 1.6, 0.4, 0); box(0.25, 0.65, 1.0, sofaM, 4.4, 0.4, 0);
    block(1.5, 4.5, -0.5, 0.6);
    box(1.2, 0.4, 0.6, M(0x8b6a4c, 0.6), 3, 0.2, -1.9); block(2.4, 3.6, -2.2, -1.6);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.4), M(0xb04a4a, 1)); rug.rotation.x = -Math.PI / 2; rug.position.set(3, 0.02, -1.8); scene.add(rug);
    // 부엌
    box(0.7, 0.9, 4.5, M(0xe5e7eb, 0.5), 6.6, 0.45, -2.4); box(0.72, 0.05, 4.52, M(0x374151, 0.4), 6.6, 0.92, -2.4); block(6.25, 7, -4.65, -0.15);
    box(0.8, 1.9, 0.8, M(0xd1d5db, 0.35), 6.55, 0.95, 0.6); block(6.15, 7, 0.2, 1.0);
    box(1.2, 0.75, 0.8, M(0x8b6a4c, 0.6), 4.6, 0.38, 3.3); block(4, 5.2, 2.9, 3.7); // 식탁
    // 실내 등
    W3.inLights = [];
    for (const [x, z] of [[-4, -1.5], [3, -1.5], [3, 3]]) {
      const l = new THREE.PointLight(0xfff1d6, 0.6, 11, 1.6); l.position.set(x, 2.55, z); scene.add(l); W3.inLights.push(l);
      box(0.6, 0.05, 0.6, M(0xffffff, 0.3, { emissive: 0xfff6dd, emissiveIntensity: 0.9 }), x, 2.77, z);
    }
    // 진입로 + 마당
    const drive = new THREE.Mesh(new THREE.PlaneGeometry(5, 12.5), M(0xa8a29e, 0.95)); drive.rotation.x = -Math.PI / 2; drive.position.set(4, 0.015, 11.25); scene.add(drive);
    const walkway = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.2), M(0xa8a29e, 0.95)); walkway.rotation.x = -Math.PI / 2; walkway.position.set(3.6, 0.016, 5.6); scene.add(walkway);
    // 울타리
    const fenceM = M(0xf5f5f4, 0.7);
    for (const [x0, x1] of [[-12, 1.3], [6.7, 14]]) { box(x1 - x0, 0.9, 0.08, fenceM, (x0 + x1) / 2, 0.45, 14.5); block(x0, x1, 14.4, 14.6, true, true); }
    for (const x of [-12, 14]) { box(0.08, 0.9, 22, fenceM, x, 0.45, 3.5); block(x - 0.05, x + 0.05, -7.5, 14.5, true, true); }
    // 우편함
    box(0.15, 1.0, 0.15, M(0x333333, 0.5), 1.0, 0.5, 15); box(0.4, 0.3, 0.5, M(0x1d4ed8, 0.5), 1.0, 1.1, 15);
  }

  // ---------- 차 ----------
  function buildCar() {
    const g = new THREE.Group(); scene.add(g);
    const body = M(0xb91c1c, 0.35, { metalness: 0.4 }), glass = M(0x1f2937, 0.15, { metalness: 0.6 }), tire = M(0x111111, 0.8);
    box(1.9, 0.6, 4.3, body, 0, 0.6, 0, g);
    box(1.7, 0.55, 2.2, glass, 0, 1.17, -0.25, g);
    box(1.72, 0.06, 2.1, body, 0, 1.46, -0.25, g);
    for (const [x, z] of [[-0.9, 1.35], [0.9, 1.35], [-0.9, -1.35], [0.9, -1.35]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16), tire); w.rotation.z = Math.PI / 2; w.position.set(x, 0.36, z); g.add(w);
    }
    W3.headM = M(0xffffff, 0.2, { emissive: 0xfff3c4, emissiveIntensity: 0.2 });
    W3.tailM = M(0x7f1d1d, 0.3, { emissive: 0xff2020, emissiveIntensity: 0.4 });
    for (const x of [-0.6, 0.6]) { box(0.4, 0.16, 0.05, W3.headM, x, 0.68, 2.16, g); box(0.4, 0.14, 0.05, W3.tailM, x, 0.7, -2.16, g); }
    const spot = new THREE.SpotLight(0xfff2cc, 0, 70, 0.55, 0.5, 1.2); spot.position.set(0, 0.8, 2.2); g.add(spot);
    const tgt = new THREE.Object3D(); tgt.position.set(0, 0, 22); g.add(tgt); spot.target = tgt;
    W3.headLight = spot;
    // 1인칭 운전석: 계기판과 핸들 (운전석 시점에서만 보인다)
    const dash = new THREE.Group(); g.add(dash);
    box(1.72, 0.28, 0.5, M(0x1f2937, 0.7), 0, 1.0, 0.75, dash);
    box(0.5, 0.18, 0.03, M(0x000000, 0.3, { emissive: 0x38bdf8, emissiveIntensity: 0.6 }), 0.42, 1.12, 0.5, dash);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.025, 8, 24), M(0x111111, 0.5));
    const wg = new THREE.Group(); wg.position.set(0.42, 1.08, 0.42); wg.rotation.x = -0.35; wg.add(wheel); dash.add(wg);
    const spoke = box(0.36, 0.03, 0.02, M(0x111111, 0.5), 0, 0, 0, wg); void spoke;
    for (const sx of [-0.86, 0.86]) { const pl = box(0.06, 0.6, 0.06, M(0x111827, 0.5), sx, 1.15, 0.85, dash); pl.rotation.x = -0.5; }
    dash.visible = false; W3.dash = dash; W3.wheel = wg;
    carMesh = g;
  }

  // ---------- 길, 동네, 경기장 ----------
  // ---------- 도로망 ----------
  // ROADS[0] = 큰길(왕복 4차선), 교차로마다 옆길(왕복 2차선), 마트 쪽 우회도로(왕복 4차선)
  const ROAD_PTS = [[-166, 24], [-130, 24], [4, 24], [92, 24], [142, 48], [166, 110], [170, 190], [206, 246], [300, 268], [426, 270]];
  const ROADS = [];
  // 옆길: 큰길 위 교차점(at)에서 양쪽으로 a, b만큼. 끝은 모두 다른 길과 이어진다
  const CROSS_SPEC = [{ at: [71, 22], a: 86, b: 106 }, { at: [168, 123], a: 152, b: 130 }, { at: [240, 260], a: 145, b: 120 }];
  function makeRoad(ptsIn, half, lanes, name, n) {
    const curve = new THREE.CatmullRomCurve3(ptsIn.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal');
    const len = curve.getLength(), cnt = n || Math.max(8, Math.round(len / 0.95));
    const pts = curve.getSpacedPoints(cnt);
    const nrm = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
      return [-tz / l, tx / l];
    });
    const rd = { pts, nrm, len, seg: len / (pts.length - 1), half, lanes, name, gaps: [] };
    ROADS.push(rd);
    return rd;
  }
  function roadTex(lanesPerDir) {
    // 가로 = 도로 폭 전체, 세로 = 16m
    return canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = '#3b3e44'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},.06)`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      x.fillStyle = '#f5f5f4'; x.fillRect(4, 0, 4, h); x.fillRect(w - 8, 0, 4, h);
      x.fillStyle = '#facc15'; x.fillRect(w / 2 - 5, 0, 3, h); x.fillRect(w / 2 + 2, 0, 3, h);
      if (lanesPerDir > 1) { x.fillStyle = '#f5f5f4'; for (const fx of [0.25, 0.75]) for (let y = 0; y < h; y += 128) x.fillRect(w * fx - 2, y, 4, 72); }
    }, true);
  }
  function buildRoads() {
    ROADS.length = 0;
    road = makeRoad(ROAD_PTS, 7, [1.75, 5.25], '큰길', 760);
    // 옆길: 큰길과 직각으로 지나간다
    for (const c of CROSS_SPEC) {
      const i = nearOn(road, c.at[0], c.at[1])[1], p = road.pts[i], n = road.nrm[i];
      const rd = makeRoad([[p.x - n[0] * c.a, p.z - n[1] * c.a], [p.x, p.z], [p.x + n[0] * c.b, p.z + n[1] * c.b]], 4, [1.75], '옆길');
      rd.crossAt = { i, s: c.a, main: i * road.seg };
      c.rd = rd;
    }
    // 우회도로: 첫 옆길 끝에서 마트 앞을 지나 경기장 주차장 위쪽까지
    const c1 = CROSS_SPEC[0].rd, st = c1.pts[0];
    makeRoad([[st.x, st.z], [110, -72], [180, -66], [250, -45], [298, 20], [318, 105], [360, 168], [438, 212]], 7, [1.75, 5.25], '우회도로');
    // 서쪽 순환도로: 둘째 옆길 서쪽 끝 → 큰길 시작점 → 우회도로 시작점
    const c2 = CROSS_SPEC[1].rd.pts, w0 = c2[c2.length - 1];
    makeRoad([[w0.x, w0.z], [-60, 132], [-140, 108], [-168, 50], [-168, 0], [-140, -55], [-40, -72], [st.x, st.z]], 4, [1.75], '순환도로');
    // 동쪽 길: 셋째 옆길 남쪽 끝 → 축구장 주차장 아래쪽
    const c3 = CROSS_SPEC[2].rd.pts, e0 = c3[c3.length - 1];
    makeRoad([[e0.x, e0.z], [300, 392], [400, 365], [450, 326]], 4, [1.75], '동쪽길');
    // 큰길과 옆길이 만나는 곳은 인도를 끊는다
    for (const c of CROSS_SPEC) { road.gaps.push([c.rd.crossAt.main - 12, c.rd.crossAt.main + 12]); c.rd.gaps.push([c.rd.crossAt.s - 10, c.rd.crossAt.s + 10]); }
    // 길 끝이 다른 길에 닿는 곳: 양쪽 인도를 끊어 길이 매끄럽게 이어지게
    for (const rd of ROADS) for (const end of [0, 1]) {
      const p = end ? rd.pts[rd.pts.length - 1] : rd.pts[0];
      for (const o of ROADS) {
        if (o === rd) continue;
        const [d, i] = nearOn(o, p.x, p.z);
        if (d > o.half + 1.5) continue;
        rd.gaps.push(end ? [rd.len - o.half - 3, rd.len + 1] : [-1, o.half + 3]);
        o.gaps.push([i * o.seg - rd.half - 3, i * o.seg + rd.half + 3]);
      }
    }
    const sideM = M(0xb8b5ae, 0.95);
    W3.lamps = [];
    const poleM = M(0x4b5563, 0.5, { metalness: 0.4 }); W3.lampHeadM = M(0xffffff, 0.3, { emissive: 0xffe4a8, emissiveIntensity: 0 });
    for (const rd of ROADS) {
      const tex = roadTex(rd.lanes.length);
      ribbon(rd, -rd.half, rd.half, rd === road ? 0.034 : 0.024 + ROADS.indexOf(rd) * 0.0015, M(0xffffff, 0.9, { map: tex }), 16);
      ribbon(rd, rd.half, rd.half + 2.5, 0.08, sideM, 4, true); ribbon(rd, -rd.half - 2.5, -rd.half, 0.08, sideM, 4, true);
      // 가로등
      const step = Math.round(34 / rd.seg);
      for (let i = 6, k = 0; i < rd.pts.length - 6; i += step, k++) {
        const s = i * rd.seg; if (rd.gaps.some(g => s > g[0] - 4 && s < g[1] + 4)) continue;
        const p = rd.pts[i], n = rd.nrm[i], sd = k % 2 ? 1 : -1;
        const x = p.x + n[0] * (rd.half + 2) * sd, z = p.z + n[1] * (rd.half + 2) * sd;
        if (rd !== road && roadEdge(x, z, rd) < 1) continue;
        box(0.18, 6, 0.18, poleM, x, 3, z); block(x - 0.15, x + 0.15, z - 0.15, z + 0.15, true, true);
        const hx = p.x + n[0] * (rd.half - 0.6) * sd, hz = p.z + n[1] * (rd.half - 0.6) * sd;
        box(0.6, 0.16, 0.6, W3.lampHeadM, hx, 6, hz);
        const arm = box(0.1, 0.1, 2.6, poleM, (x + hx) / 2, 6, (z + hz) / 2); arm.rotation.y = Math.atan2(n[0], n[1]);
        W3.lamps.push(glow(hx, 5.8, hz, 6));
      }
    }
  }
  // 길을 따라 띠 모양 바닥 만들기. useGaps면 rd.gaps 구간(교차로)은 비운다
  function ribbon(rd, oA, oB, y, mat, vLen, useGaps) {
    const { pts, nrm } = rd;
    let pos = [], uv = [], idx = [], dist = 0, run = 0;
    const flush = () => {
      if (run >= 2) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        scene.add(new THREE.Mesh(g, mat));
      }
      pos = []; uv = []; idx = []; run = 0;
    };
    mat.side = THREE.DoubleSide;
    pts.forEach((p, i) => {
      if (i) dist += p.distanceTo(pts[i - 1]);
      const s = i * rd.seg;
      if (useGaps && rd.gaps.some(g => s > g[0] && s < g[1])) { flush(); return; }
      const n = nrm[i];
      pos.push(p.x + n[0] * oA, y, p.z + n[1] * oA, p.x + n[0] * oB, y, p.z + n[1] * oB);
      uv.push(0, dist / vLen, 1, dist / vLen);
      if (run) { const a = (run - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      run++;
    });
    flush();
  }
  // 가장 가까운 점 (rd 하나에서)
  function nearOn(rd, x, z) {
    let best = 1e18, bi = 0;
    const pts = rd.pts, st = rd.pts.length > 300 ? 2 : 1;
    for (let i = 0; i < pts.length; i += st) { const dx = pts[i].x - x, dz = pts[i].z - z, d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
    return [Math.sqrt(best), bi];
  }
  function roadDist(x, z) { return nearOn(road, x, z); }
  // 어느 도로든 차도 가장자리까지 거리 (차도 위면 음수)
  function roadEdge(x, z, skip) {
    let best = 1e9;
    for (const rd of ROADS) { if (rd === skip) continue; const d = nearOn(rd, x, z)[0] - rd.half; if (d < best) best = d; }
    return best;
  }
  // 차가 들어가도 되는 넓은 땅 (주차장 등)
  const LOTS = [[412, 478, 212, 328], [122, 178, -60, -35], [-78, -54, 8, 17], [322, 345, 48, 112], [85, 135, 133, 148], [201, 220, 303, 347], [-117, -73, 34, 44.5], [91, 129, -92, -82]];
  const inLot = (x, z) => LOTS.some(r => x > r[0] && x < r[1] && z > r[2] && z < r[3]);
  // 건물을 짓지 않을 자리 (집, 편의점, 마트)
  const RESERVED = [[-82, -50, -8, 18], [118, 182, -62, 0], [76, 98, 34, 76], [194, 228, -48, -22], [334, 360, 239, 262], [-66, -46, 30, 47],
    [38, 136, 98, 122], [182, 262, 96, 116], [180, 262, 124, 145], [195, 235, 150, 190], // 먹자골목, 하늘타워
    [23, 33, 6, 18], [72, 84, 133, 145], [144, 156, 107, 119], [180, 192, -56, -44], [399, 411, 251, 263]]; // 지하철역
  const reserved = (x, z, r) => RESERVED.some(q => x > q[0] - r && x < q[1] + r && z > q[2] - r && z < q[3] + r);
  function buildTown() {
    const rnd = (a, b) => a + Math.random() * (b - a);
    // 건물 창문 무늬: 낮에는 유리, 밤에는 몇 칸에 불이 켜진다
    const winTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#c7ccd4'; x.fillRect(0, 0, w, h); for (let yy = 8; yy < h; yy += 16) for (let xx = 6; xx < w; xx += 16) { x.fillStyle = '#6d8199'; x.fillRect(xx, yy, 10, 9); } }, true);
    const litTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); for (let yy = 8; yy < h; yy += 16) for (let xx = 6; xx < w; xx += 16) if (Math.random() < 0.45) { x.fillStyle = Math.random() < 0.7 ? '#ffd890' : '#bfe0ff'; x.fillRect(xx, yy, 10, 9); } }, true);
    const tints = [0xffffff, 0xe8dccb, 0xd5dde8, 0xf1e4d4, 0xcfd8cf, 0xe6d1d1];
    W3.bldMats = [];
    const placed = [];
    const ok = (x, z, r) => {
      if (Math.hypot(x, z - 2) < 34 + r) return false;
      for (const id in VENUES) { const V = VENUES[id]; if (V.r ? Math.hypot(x - V.x, z - V.z) < V.r + 14 + r : Math.abs(x - V.x) < V.w / 2 + 8 + r && Math.abs(z - V.z) < V.d / 2 + 8 + r) return false; }
      if (reserved(x, z, r + 2) || inLot(x, z)) return false;
      if (roadEdge(x, z) < r + 4) return false;
      return placed.every(q => Math.hypot(q[0] - x, q[1] - z) > q[2] + r + 3);
    };
    // 건물은 색깔별로 한 덩어리(지오메트리 합치기)로 만들어 수백 채도 가볍게 그린다
    const G = tints.map(() => ({ pos: [], nor: [], uv: [], idx: [] })), R = { pos: [], nor: [], uv: [], idx: [] };
    const face = (g, ps, n, uw, vh, ou, ov) => {
      const b = g.pos.length / 3;
      ps.forEach(p => g.pos.push(p[0], p[1], p[2])); for (let i = 0; i < 4; i++) g.nor.push(n[0], n[1], n[2]);
      g.uv.push(ou, ov, ou + uw, ov, ou + uw, ov + vh, ou, ov + vh); g.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const addBox = (g, x, y0, z, w, h, d, sc, ou, ov, top) => {
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y0 + h, k = sc || 0;
      face(g, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], w * k, h * k, ou, ov);
      face(g, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], d * k, h * k, ou + 0.37, ov);
      face(g, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], w * k, h * k, ou + 0.61, ov);
      face(g, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], d * k, h * k, ou + 0.13, ov);
      if (top) face(g, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], 0, 0, 0, 0);
    };
    let nB = 0;
    // 건물 둘레 보도(포장), 1층 상가 유리와 차양, 옥상 설비
    const PAD = { pos: [], nor: [], uv: [], idx: [] }, GL = { pos: [], nor: [], uv: [], idx: [] }, AW = [0, 1, 2, 3].map(() => ({ pos: [], nor: [], uv: [], idx: [] }));
    const tryBuilding = (x, z, w, d, distHome) => {
      const r = Math.hypot(w, d) / 2;
      if (!ok(x, z, r)) return;
      placed.push([x, z, r + 2]);
      const h = rnd(7, 16) + (distHome > 220 ? rnd(0, 40) : distHome > 120 ? rnd(0, 14) : 0);
      addBox(G[nB % tints.length], x, 0, z, w, h, d, 1 / 8, Math.random(), Math.floor(Math.random() * 8) / 8);
      addBox(R, x, h, z, w + 0.4, 0.5, d + 0.4, 0, 0, 0, true);
      const pw = w + 6, pd = d + 6;
      face(PAD, [[x - pw / 2, 0.02, z + pd / 2], [x + pw / 2, 0.02, z + pd / 2], [x + pw / 2, 0.02, z - pd / 2], [x - pw / 2, 0.02, z - pd / 2]], [0, 1, 0], pw / 3, pd / 3, (x - pw / 2) / 3, (z + pd / 2) / 3);
      // 길가 건물: 1층은 상가 (어두운 유리 + 색 차양)
      if (roadEdge(x, z) < r + 12) { addBox(GL, x, 0, z, w + 0.08, 3.3, d + 0.08, 0, 0, 0); addBox(AW[nB % 4], x, 3.3, z, w + 1.4, 0.25, d + 1.4, 0, 0, 0, true); }
      if (h > 18) { addBox(R, x + w * 0.2, h + 0.5, z - d * 0.15, 2.2, 1.4, 1.6, 0, 0, 0, true); addBox(R, x - w * 0.22, h + 0.5, z + d * 0.2, 1.4, 1.0, 1.4, 0, 0, 0, true); }
      if (h > 26) { const tx = x - w * 0.25, tz = z - d * 0.25; addBox(R, tx, h + 0.5, tz, 0.25, 2.4, 0.25, 0, 0, 0, true); addBox(R, tx, h + 2.9, tz, 2.4, 1.8, 2.4, 0, 0, 0, true); }
      if (h > 40) addBox(R, x, h + 0.5, z, 0.2, 7, 0.2, 0, 0, 0, true);
      block(x - w / 2, x + w / 2, z - d / 2, z + d / 2, true, true);
      nB++;
    };
    // 길마다 여러 줄로 (길에서 멀어질수록 한 줄씩 뒤로)
    for (let row = 0; row < 7; row++) for (const rd of ROADS) for (let s0 = 12 + row * 6; s0 < rd.len - 6; s0 += 15 + row) {
      for (const sd of [-1, 1]) {
        if (Math.random() < 0.12) continue;
        const w = rnd(9, 18), d = rnd(9, 18), r = Math.hypot(w, d) / 2;
        const [x, z] = roadAt(s0, (rd.half + 4 + r + row * 21 + rnd(0, 4)) * sd, rd);
        tryBuilding(x, z, w, d, Math.hypot(x, z));
      }
    }
    // 바깥 동네: 바둑판 모양으로 채운다 (예전 건물 수의 약 8배까지)
    for (let gx = -420; gx <= 820; gx += 26) for (let gz = -360; gz <= 620; gz += 26) {
      if (nB >= 600) break;
      if (Math.random() < 0.25) continue;
      tryBuilding(gx + rnd(-6, 6), gz + rnd(-6, 6), rnd(9, 18), rnd(9, 18), Math.hypot(gx, gz));
    }
    W3.nBuildings = nB;
    const toMesh = (g, mat) => {
      if (!g.idx.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2)); geo.setIndex(g.idx);
      geo.computeBoundingSphere(); scene.add(new THREE.Mesh(geo, mat));
    };
    G.forEach((g, i) => { const m = M(tints[i], 0.85, { map: winTex, emissive: 0xffffff, emissiveMap: litTex, emissiveIntensity: 0 }); W3.bldMats.push(m); toMesh(g, m); });
    toMesh(R, M(0x6b7280, 0.8));
    const padT = canvasTex(64, 64, (x, w) => { x.fillStyle = '#b9b4aa'; x.fillRect(0, 0, w, w); x.strokeStyle = '#a19c92'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, w - 2); x.beginPath(); x.moveTo(w / 2, 0); x.lineTo(w / 2, w); x.stroke(); }, true);
    toMesh(PAD, M(0xffffff, 0.95, { map: padT }));
    W3.shopGlassM = M(0x1e293b, 0.15, { metalness: 0.6, emissive: 0xffd9a0, emissiveIntensity: 0 }); toMesh(GL, W3.shopGlassM);
    [0xdc2626, 0x2563eb, 0x16a34a, 0xf59e0b].forEach((c, i) => toMesh(AW[i], M(c, 0.7)));
    // 이웃집
    const houseAt = (x, z, col, ry) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
      box(10, 3, 8, M(col, 0.9), 0, 1.5, 0, g);
      for (const s of [-1, 1]) { const r = box(10.8, 0.25, 5, M(0x44403c, 0.85), 0, 3.9, s * 2.2, g); r.rotation.x = s * 0.5; }
      for (const xx of [-2.5, 2.5]) { const wdw = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1), W3.houseWinM); wdw.position.set(xx, 1.7, 4.02); g.add(wdw); }
      block(x - 5.5, x + 5.5, z - 5.5, z + 5.5, true, true);
    };
    houseAt(-34, 0, 0xc7d2fe, 0); houseAt(36, 0, 0xfde68a, 0); houseAt(-100, 0, 0xbbf7d0, 0);
    houseAt(-34, 40, 0xfecaca, Math.PI); houseAt(10, 40, 0xe9d5ff, Math.PI); houseAt(52, 40, 0xd6d3d1, Math.PI);
    // 나무·가로수·덤불·풀 (모두 인스턴스로 한 번에)
    const trunks = [], leaves = [], leafC = [], bushes = [], grass = [], grates = [];
    const LEAF = [0x2f6b2a, 0x3d7d33, 0x4a8a3a, 0x356e2b, 0x5a9a42];
    const tree = (x, z, h, rr) => {
      const t = matOf(x, h / 2, z, 0); t.scale(new THREE.Vector3(0.35, h, 0.35)); trunks.push(t);
      const l = matOf(x, h + rr * 0.55, z, Math.random() * 6); l.scale(new THREE.Vector3(rr, rr * 1.1, rr)); leaves.push(l); leafC.push(LEAF[Math.floor(Math.random() * LEAF.length)]);
      block(x - 0.3, x + 0.3, z - 0.3, z + 0.3, true, true);
    };
    for (let k = 0; k < 420; k++) {
      const rd = ROADS[k % ROADS.length], sd = Math.random() < 0.5 ? -1 : 1, off = rd.half + rnd(4, 40);
      const [x0, z0] = roadAt(rnd(0, rd.len), off * sd, rd), x = x0 + rnd(-4, 4), z = z0 + rnd(-4, 4);
      if (!ok(x, z, 1.5)) continue;
      placed.push([x, z, 1.5]); tree(x, z, rnd(2.5, 4.5), rnd(1.6, 2.6));
    }
    // 가로수: 모든 길 양쪽 인도에 17m마다
    for (const rd of ROADS) for (let s0 = 15; s0 < rd.len - 8; s0 += 17) for (const sd of [-1, 1]) {
      if (rd.gaps.some(g => s0 > g[0] - 5 && s0 < g[1] + 5)) continue;
      const [x, z] = roadAt(s0, (rd.half + 1.6) * sd, rd);
      if (roadEdge(x, z, rd) < 1.5 || nearCross(x, z, 2) || inLot(x, z) || Math.hypot(x - HOUSE_SPOT.x, z - HOUSE_SPOT.z) < 6) continue;
      tree(x, z, rnd(3, 4), rnd(1.4, 1.9));
      const gm = matOf(x, 0.09, z, 0); gm.scale(new THREE.Vector3(1.3, 0.02, 1.3)); grates.push(gm);
    }
    // 덤불과 풀: 길·건물·주차장이 아닌 풀밭에만
    const freeGrass = (x, z, m) => roadEdge(x, z) > 3 + m && !inLot(x, z) && !reserved(x, z, 1) && placed.every(q => Math.hypot(q[0] - x, q[1] - z) > q[2] + m);
    for (let k = 0; k < 900 && bushes.length < 380; k++) {
      const x = rnd(-260, 640), z = rnd(-200, 480); if (!freeGrass(x, z, 1.5)) continue;
      const b = matOf(x, 0.35, z, Math.random() * 6), sc = rnd(0.6, 1.2); b.scale(new THREE.Vector3(sc * 1.3, sc * 0.8, sc)); bushes.push(b);
    }
    for (let k = 0; k < 5200; k++) {
      const x = rnd(-240, 620), z = rnd(-180, 460); if (roadEdge(x, z) < 3 || inLot(x, z) || reserved(x, z, 0.5)) continue;
      if (x > -10 && x < 10 && z > -8 && z < 8) continue; // 집 안·현관에는 풀 없음
      if (placed.some(q => Math.abs(q[0] - x) < q[2] && Math.abs(q[1] - z) < q[2])) continue;
      for (let j = 0; j < 3; j++) { const g = matOf(x + rnd(-0.5, 0.5), 0.2, z + rnd(-0.5, 0.5), Math.random() * 6), sc = rnd(0.6, 1.3); g.scale(new THREE.Vector3(sc, sc, sc)); grass.push(g); }
    }
    instance(new THREE.BoxGeometry(1, 1, 1), M(0x6b4423, 0.9), trunks);
    const lim = instance(new THREE.IcosahedronGeometry(1, 0), M(0xffffff, 0.9), leaves);
    if (lim) { const col = new THREE.Color(); leafC.forEach((c, i) => lim.setColorAt(i, col.setHex(c))); }
    instance(new THREE.IcosahedronGeometry(1, 0), M(0x3f7d2c, 0.95), bushes);
    instance(new THREE.ConeGeometry(0.09, 0.45, 3), M(0x6aa84f, 1), grass);
    instance(new THREE.BoxGeometry(1, 1, 1), M(0x3f3f46, 0.7), grates);
    W3.nGrass = grass.length; W3.nTrees = trunks.length;
    const trunkM = M(0x6b4423, 0.9), leafM = [M(0x2f6b2a, 0.9)];
    // 집 앞 나무 두 그루
    for (const [x, z] of [[-4, 9], [10, 9]]) { box(0.4, 3, 0.4, trunkM, x, 1.5, z); const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 0), leafM[0]); lf.position.set(x, 4, z); scene.add(lf); block(x - 0.3, x + 0.3, z - 0.3, z + 0.3, true, true); }
  }
  // ---------- 종목별 경기장 (날마다 다른 곳으로 출근) ----------
  // lot: 주차장 [x0,x1,z0,z1], park: 추천 주차 자리, gate: 입구, out: 입구에서 바깥쪽 방향
  const VENUES = {
    soccer: { kind: 'bowl', x: 525, z: 270, r: 60, lot: [412, 478, 212, 328], park: { x: 441, z: 302.5, yaw: -Math.PI / 2 }, gate: { x: 458, z: 270 }, out: [-1, 0], col: 0xd4d7dd },
    baseball: { kind: 'ballpark', x: 410, z: 80, r: 55, lot: [322, 345, 48, 112], park: { x: 333, z: 98, yaw: Math.PI / 2 }, gate: { x: 349, z: 80 }, out: [-1, 0], col: 0x9fb8a6 },
    basketball: { kind: 'arena', x: 110, z: 185, r: 30, lot: [85, 135, 133, 148], park: { x: 98, z: 140, yaw: 0 }, gate: { x: 110, z: 150.5 }, out: [0, -1], col: 0xf97316 },
    volleyball: { kind: 'gym', x: 175, z: 325, w: 44, d: 32, h: 13, lot: [201, 220, 303, 347], park: { x: 211, z: 314, yaw: -Math.PI / 2 }, gate: { x: 199.5, z: 325 }, out: [1, 0], col: 0x0ea5e9 },
    badminton: { kind: 'hall', x: -95, z: 62, w: 40, d: 28, h: 12, lot: [-117, -73, 34, 44.5], park: { x: -106, z: 39, yaw: 0 }, gate: { x: -95, z: 46.3 }, out: [0, -1], col: 0x8b5cf6 },
    tabletennis: { kind: 'center', x: 110, z: -108, w: 34, d: 24, h: 11, lot: [91, 129, -92, -82], park: { x: 100, z: -87, yaw: Math.PI }, gate: { x: 110, z: -94.3 }, out: [0, 1], col: 0xdc2626 }
  };
  let VEN = VENUES.soccer;
  const venueToday = () => VENUES[STORY.sportOf(STORY.day)];
  function buildVenues() {
    W3.stadLights = []; W3.vSigns = {};
    const ribM = M(0x9ca3af, 0.6, { metalness: 0.3 });
    const ringBlock = (V, rr, n, bs) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = V.x + Math.cos(a) * rr, z = V.z + Math.sin(a) * rr; block(x - bs, x + bs, z - bs, z + bs, true, true); } };
    const tower = (x, z, h, face) => {
      box(1, h, 1, ribM, x, h / 2, z);
      box(8, 4, 1, M(0xffffff, 0.3, { emissive: 0xfff6d8, emissiveIntensity: 0.5 }), x, h + 1, z).lookAt(face[0], 0, face[1]);
      W3.stadLights.push(glow(x, h + 1, z, 30));
    };
    // 간판: 입구 위, 바깥쪽을 본다
    const sign = (id, V, y, w) => {
      const t = canvasTex(1024, 256, () => {}); W3.vSigns[id] = t;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
      const off = V.kind === 'bowl' || V.kind === 'ballpark' || V.kind === 'arena' ? V.r + 3 : (V.out[0] ? V.w : V.d) / 2 + 0.3;
      m.position.set(V.x + V.out[0] * off, y, V.z + V.out[1] * off); m.rotation.y = Math.atan2(V.out[0], V.out[1]); scene.add(m);
      // 입구 문
      box(V.out[0] ? 1.2 : 10, 5, V.out[0] ? 10 : 1.2, M(0x1f2937, 0.6), V.gate.x - V.out[0] * 1.5, 2.5, V.gate.z - V.out[1] * 1.5);
    };
    for (const id in VENUES) {
      const V = VENUES[id];
      if (V.kind === 'bowl') {
        // 축구장: 둥근 대형 스타디움 + 지붕 고리
        const g = new THREE.Group(); g.position.set(V.x, 0, V.z); scene.add(g);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(V.r, V.r - 6, 24, 56, 1, true), M(V.col, 0.7, { side: THREE.DoubleSide })); bowl.position.y = 12; g.add(bowl);
        for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; const r = box(1.2, 27, 1.6, ribM, Math.cos(a) * (V.r + 0.6), 13.5, Math.sin(a) * (V.r + 0.6), g); r.rotation.y = -a; }
        const ring = new THREE.Mesh(new THREE.TorusGeometry(V.r - 2, 2.2, 8, 56), M(0xf8fafc, 0.5)); ring.rotation.x = Math.PI / 2; ring.position.y = 26; g.add(ring);
        for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; tower(V.x + Math.cos(a) * (V.r + 8), V.z + Math.sin(a) * (V.r + 8), 42, [V.x, V.z]); }
        ringBlock(V, V.r - 9, 24, 9); sign(id, V, 13, 32);
      } else if (V.kind === 'ballpark') {
        // 야구장: 홈 뒤쪽만 높은 관중석(부채꼴), 외야는 낮은 초록 담장 + 큰 전광판
        const g = new THREE.Group(); g.position.set(V.x, 0, V.z); scene.add(g);
        const st = new THREE.Mesh(new THREE.CylinderGeometry(V.r, V.r - 10, 20, 40, 1, true, -Math.PI * 0.25, Math.PI * 1.0), M(0x1e3a8a, 0.7, { side: THREE.DoubleSide })); st.position.y = 10; g.add(st);
        const lip = new THREE.Mesh(new THREE.CylinderGeometry(V.r + 0.3, V.r + 0.3, 2, 40, 1, true, -Math.PI * 0.25, Math.PI * 1.0), M(0xf8fafc, 0.5, { side: THREE.DoubleSide })); lip.position.y = 20; g.add(lip);
        const wall = new THREE.Mesh(new THREE.CylinderGeometry(V.r, V.r, 6, 40, 1, true, Math.PI * 0.75, Math.PI * 1.0), M(0x166534, 0.8, { side: THREE.DoubleSide })); wall.position.y = 3; g.add(wall);
        for (let i = 0; i <= 10; i++) { const a = -Math.PI * 0.25 + i / 10 * Math.PI; const r = box(1, 22, 1.4, ribM, Math.sin(a) * (V.r + 0.5), 11, Math.cos(a) * (V.r + 0.5), g); r.rotation.y = a; }
        const sbA = Math.PI * 1.25; // 외야 가운데
        const sb = box(26, 12, 2, M(0x111827, 0.5), Math.sin(sbA) * (V.r - 2), 12, Math.cos(sbA) * (V.r - 2), g); sb.rotation.y = sbA;
        const sbF = box(23, 9, 0.1, M(0x0f172a, 0.3, { emissive: 0x22c55e, emissiveIntensity: 0.35 }), Math.sin(sbA) * (V.r - 3.1), 12.5, Math.cos(sbA) * (V.r - 3.1), g); sbF.rotation.y = sbA;
        for (let i = 0; i < 6; i++) { const a = -Math.PI * 0.2 + i / 5 * Math.PI * 1.4 + Math.PI * 0.1; tower(V.x + Math.sin(a) * (V.r + 6), V.z + Math.cos(a) * (V.r + 6), 36, [V.x, V.z]); }
        ringBlock(V, V.r - 9, 24, 9); sign(id, V, 11, 26);
      } else if (V.kind === 'arena') {
        // 농구 아레나: 둥근 벽 + 납작한 돔 지붕
        const wallM = M(0xf1f5f9, 0.6);
        const w = new THREE.Mesh(new THREE.CylinderGeometry(V.r, V.r, 12, 40, 1, true), M(0xf1f5f9, 0.6, { side: THREE.DoubleSide })); w.position.set(V.x, 6, V.z); scene.add(w);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(V.r + 0.15, V.r + 0.15, 2.2, 40, 1, true), M(V.col, 0.5, { emissive: V.col, emissiveIntensity: 0.25 })); band.position.set(V.x, 9.5, V.z); scene.add(band);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(V.r, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(0xcbd5e1, 0.5, { metalness: 0.4 })); dome.scale.y = 0.32; dome.position.set(V.x, 12, V.z); scene.add(dome);
        for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; box(0.8, 12, 0.8, wallM, V.x + Math.cos(a) * (V.r + 0.4), 6, V.z + Math.sin(a) * (V.r + 0.4)); }
        ringBlock(V, V.r - 5, 18, 5.5); sign(id, V, 15, 22);
      } else {
        // 체육관·실내 홀: 상자 건물 (지붕 모양으로 구별)
        const wallC = { gym: 0xe0f2fe, hall: 0xede9fe, center: 0xfef2f2 }[V.kind];
        box(V.w, V.h, V.d, M(wallC, 0.75), V.x, V.h / 2, V.z);
        box(V.w + 0.3, 1.6, V.d + 0.3, M(V.col, 0.5, { emissive: V.col, emissiveIntensity: 0.2 }), V.x, V.h - 1.6, V.z);
        if (V.kind === 'gym') { const rf = new THREE.Mesh(new THREE.CylinderGeometry(V.d / 2, V.d / 2, V.w, 24, 1, false, 0, Math.PI), M(0x94a3b8, 0.5, { metalness: 0.4, side: THREE.DoubleSide })); rf.rotation.set(0, 0, Math.PI / 2); rf.scale.set(0.35, 1, 1); rf.position.set(V.x, V.h, V.z); scene.add(rf); }
        if (V.kind === 'hall') for (let i = 0; i < 4; i++) { const t = box(V.w / 4, 0.3, V.d * 0.6, M(0x6d28d9, 0.6), V.x - V.w * 3 / 8 + i * V.w / 4, V.h + 1.8, V.z); t.rotation.x = 0.5; box(V.w / 4 - 0.2, 2.6, 0.2, M(0x93c5fd, 0.1, { metalness: 0.5 }), V.x - V.w * 3 / 8 + i * V.w / 4, V.h + 1.3, V.z - V.d * 0.25); }
        if (V.kind === 'center') { box(V.w + 0.6, 0.4, V.d + 0.6, M(0x374151, 0.7), V.x, V.h + 0.2, V.z); for (let i = 0; i < 5; i++) box(V.w + 0.05, 0.5, 0.5, M(i % 2 ? 0xffffff : V.col, 0.6), V.x, 2 + i * 1.6, V.z + V.d / 2 + 0.01); const pd = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 0.5, 24), M(0xdc2626, 0.5)); pd.rotation.x = Math.PI / 2; pd.position.set(V.x + V.w / 2 - 4, V.h + 5, V.z); scene.add(pd); box(1, 5, 0.5, M(0x92400e, 0.6), V.x + V.w / 2 - 4, V.h + 1.5, V.z); }
        // 입구 쪽 유리벽
        const gx = V.out[0] ? V.x + V.out[0] * (V.w / 2 + 0.05) : V.x, gz = V.out[1] ? V.z + V.out[1] * (V.d / 2 + 0.05) : V.z;
        box(V.out[0] ? 0.1 : V.w * 0.8, V.h * 0.45, V.out[0] ? V.d * 0.8 : 0.1, M(0x7dd3fc, 0.1, { metalness: 0.5, emissive: 0x0c4a6e, emissiveIntensity: 0.2 }), gx, V.h * 0.3, gz);
        block(V.x - V.w / 2, V.x + V.w / 2, V.z - V.d / 2, V.z + V.d / 2, true, true);
        sign(id, V, V.h * 0.72, Math.min(24, (V.out[0] ? V.d : V.w) * 0.7));
      }
      // 주차장 바닥 (축구장 주차장은 따로)
      if (id !== 'soccer') {
        const [x0, x1, z0, z1] = V.lot, lw = x1 - x0, ld = z1 - z0;
        const lotT = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#4b4f57'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(241,245,249,.8)'; x.lineWidth = 2; for (let k = 0; k < w; k += 16) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, 40); x.moveTo(k, h); x.lineTo(k, h - 40); x.stroke(); } }, true);
        const lot = new THREE.Mesh(new THREE.PlaneGeometry(lw, ld), M(0xffffff, 0.95, { map: lotT })); lot.rotation.x = -Math.PI / 2; lot.position.set((x0 + x1) / 2, 0.034, (z0 + z1) / 2); scene.add(lot);
      }
    }
    // 축구장 주차장
    const lotT = canvasTex(256, 512, (x, w, h) => { x.fillStyle = '#4b4f57'; x.fillRect(0, 0, w, h); x.strokeStyle = '#f1f5f9'; x.lineWidth = 3; for (let y = 10; y < h; y += 28) { x.beginPath(); x.moveTo(8, y); x.lineTo(70, y); x.moveTo(w - 8, y); x.lineTo(w - 70, y); x.stroke(); } });
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(64, 114), M(0xffffff, 0.95, { map: lotT })); lot.rotation.x = -Math.PI / 2; lot.position.set(445, 0.035, 270); scene.add(lot);
  }
  // 간판: 오늘 경기장은 오늘 경기, 나머지는 이름만
  function drawSign() {
    const today = STORY.sportOf(STORY.day);
    for (const id in W3.vSigns) {
      const t = W3.vSigns[id], c = t.canvas, x = c.getContext('2d'), w = c.width, h = c.height, sp = SPORTS[id];
      x.fillStyle = '#0b1220'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#' + VENUES[id].col.toString(16).padStart(6, '0'); x.fillRect(0, h - 16, w, 16);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#facc15'; x.font = 'bold 84px sans-serif'; x.fillText(`${sp.icon} ${STORY.VENUE[id]}`, w / 2, h * (id === today ? 0.34 : 0.48));
      x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif';
      if (id === today) x.fillText(`오늘 경기 · ${sp.teams[0]} vs ${sp.teams[1]}`, w / 2, h * 0.74);
      t.needsUpdate = true;
    }
  }
  // 경기장 주차장에 서 있는 차들 (축구장 말고)
  function venueParked(list) {
    for (const id in VENUES) {
      if (id === 'soccer') continue;
      const V = VENUES[id], [x0, x1, z0, z1] = V.lot, alongX = x1 - x0 >= z1 - z0;
      const rows = alongX ? [z0 + 2.8, z1 - 2.8] : [x0 + 2.8, x1 - 2.8];
      for (const rc of rows) for (let t = (alongX ? x0 : z0) + 2; t < (alongX ? x1 : z1) - 1.5; t += 3.3) {
        const x = alongX ? t : rc, z = alongX ? rc : t;
        if (Math.hypot(x - V.park.x, z - V.park.z) < 4 || Math.hypot(x - V.gate.x, z - V.gate.z) < 5 || Math.random() < 0.3) continue;
        const yaw = alongX ? (rc < (z0 + z1) / 2 ? 0 : Math.PI) : (rc < (x0 + x1) / 2 ? Math.PI / 2 : -Math.PI / 2);
        list.push({ x, z, yaw, type: pickType(false) });
      }
    }
  }

  function buildSky() {
    W3.dayT = canvasTex(512, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h * 0.55); g.addColorStop(0, '#3d7bd4'); g.addColorStop(1, '#cfe4f8'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { const cx = Math.random() * w, cy = h * (0.1 + Math.random() * 0.3); const r = 10 + Math.random() * 26; const gr = x.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(cx - r, cy - r, r * 2, r * 2); } });
    W3.nightT = canvasTex(512, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h * 0.55); g.addColorStop(0, '#02040c'); g.addColorStop(1, '#1a2238'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; for (let i = 0; i < 260; i++) { x.globalAlpha = Math.random(); x.fillRect(Math.random() * w, Math.random() * h * 0.5, 1, 1); } x.globalAlpha = 1; x.fillStyle = '#f8f4dc'; x.beginPath(); x.arc(w * 0.7, h * 0.16, 7, 0, Math.PI * 2); x.fill(); });
    W3.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.MeshBasicMaterial({ map: W3.dayT, side: THREE.BackSide, fog: false, depthWrite: false }));
    W3.sky.position.set(220, 0, 150); scene.add(W3.sky);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), M(0x5f8f43, 1)); ground.rotation.x = -Math.PI / 2; ground.position.set(220, 0, 150); scene.add(ground);
  }

  // ---------- 같은 모양 여러 개를 한 번에 그리기 (차, 벤치 등) ----------
  const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _mA = new THREE.Matrix4(), _mB = new THREE.Matrix4();
  function matOf(x, y, z, ry, out) { _e.set(0, ry || 0, 0); _q.setFromEuler(_e); _v.set(x, y, z); _s.set(1, 1, 1); return (out || new THREE.Matrix4()).compose(_v, _q, _s); }
  function instance(geo, mat, mats) {
    if (!mats.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, mats.length); im.frustumCulled = false;
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    scene.add(im); return im;
  }
  // ---------- 여러 종류의 차 ----------
  const CAR_COLS = [0xf8fafc, 0x111827, 0x9ca3af, 0x1d4ed8, 0xb91c1c, 0x15803d, 0xca8a04, 0x6b7280, 0x0e7490, 0x7c2d12, 0xe5e7eb, 0x374151];
  // len: 길이, w: 폭, vmax: 최고 속도 범위, big: 넓은 길에만
  const VTYPES = {
    sedan: { len: 4.4, w: 1.9, vmax: [11, 17], weight: 34 },
    suv: { len: 4.7, w: 2.0, vmax: [11, 16], weight: 20 },
    taxi: { len: 4.4, w: 1.9, vmax: [12, 18], weight: 12, cols: [0xf5b800] },
    sport: { len: 4.4, w: 1.95, vmax: [15, 21], weight: 6, cols: [0xdc2626, 0xf97316, 0x111827, 0xfacc15, 0x2563eb] },
    van: { len: 5.1, w: 2.0, vmax: [10, 14], weight: 10, cols: [0xf8fafc, 0xe5e7eb, 0x9ca3af, 0x1e3a8a] },
    truck: { len: 7.6, w: 2.4, vmax: [8, 12], weight: 7, big: true, cols: [0x1d4ed8, 0xb91c1c, 0x15803d, 0xf8fafc] },
    bus: { len: 11.2, w: 2.5, vmax: [8, 11], weight: 5, big: true, cols: [0x16a34a, 0x2563eb, 0x0d9488] }
  };
  for (const k in VTYPES) { const t = VTYPES[k]; t.id = k; const n = Math.max(2, Math.ceil(t.len / 2.4)); t.cr = t.w / 2 - 0.05; t.circ = []; for (let i = 0; i < n; i++) t.circ.push(-t.len / 2 + t.cr * 0.8 + (t.len - t.cr * 1.6) * i / (n - 1)); }
  function pickType(bigOk) {
    const list = Object.values(VTYPES).filter(t => bigOk || !t.big), tot = list.reduce((a, t) => a + t.weight, 0);
    let r = Math.random() * tot;
    for (const t of list) { r -= t.weight; if (r <= 0) return t; }
    return list[0];
  }
  function vehParts(id) {
    const bodyM = () => M(0xffffff, 0.35, { metalness: 0.35 }), glass = M(0x1f2937, 0.15, { metalness: 0.6 });
    const wheel = r => { const g = new THREE.CylinderGeometry(r, r, 0.3, 10); g.rotateZ(Math.PI / 2); return g; };
    const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const lights = (hw, y, z) => [
      { geo: B(0.4, 0.16, 0.05), mat: W3.headM, offs: [[-hw, y, z], [hw, y, z]] },
      { geo: B(0.4, 0.14, 0.05), mat: W3.tailM, offs: [[-hw, y + 0.02, -z], [hw, y + 0.02, -z]] }];
    const wheels = (r, x, zs) => ({ geo: wheel(r), mat: M(0x111111, 0.8), offs: zs.flatMap(z => [[-x, r, z], [x, r, z]]) });
    switch (id) {
      case 'suv': return [
        { geo: B(2.0, 0.85, 4.6), mat: bodyM(), offs: [[0, 0.8, 0]], body: true },
        { geo: B(1.86, 0.7, 3.0), mat: glass, offs: [[0, 1.55, -0.35]] },
        { geo: B(1.9, 0.08, 2.9), mat: bodyM(), offs: [[0, 1.93, -0.35]], body: true },
        { geo: B(1.6, 0.05, 2.2), mat: M(0x222222, 0.6), offs: [[0, 1.99, -0.35]] },
        wheels(0.42, 0.95, [1.5, -1.5]), ...lights(0.65, 0.95, 2.31)];
      case 'taxi': return [
        { geo: B(1.9, 0.6, 4.3), mat: bodyM(), offs: [[0, 0.6, 0]], body: true },
        { geo: B(1.7, 0.55, 2.2), mat: glass, offs: [[0, 1.17, -0.25]] },
        { geo: B(1.72, 0.06, 2.1), mat: bodyM(), offs: [[0, 1.46, -0.25]], body: true },
        { geo: B(0.8, 0.26, 0.32), mat: M(0xffffff, 0.4, { emissive: 0xfff3b0, emissiveIntensity: 0.6 }), offs: [[0, 1.62, -0.25]] },
        { geo: B(1.92, 0.12, 2.0), mat: M(0x111111, 0.6), offs: [[0, 0.75, 0]] },
        wheels(0.36, 0.9, [1.35, -1.35]), ...lights(0.6, 0.68, 2.16)];
      case 'sport': return [
        { geo: B(1.95, 0.45, 4.4), mat: bodyM(), offs: [[0, 0.48, 0]], body: true },
        { geo: B(1.6, 0.4, 1.7), mat: glass, offs: [[0, 0.9, -0.4]] },
        { geo: B(1.62, 0.05, 1.6), mat: bodyM(), offs: [[0, 1.12, -0.4]], body: true },
        { geo: B(1.8, 0.06, 0.35), mat: bodyM(), offs: [[0, 0.98, -2.0]], body: true },
        { geo: B(0.08, 0.3, 0.1), mat: M(0x111111, 0.5), offs: [[-0.7, 0.8, -2.0], [0.7, 0.8, -2.0]] },
        wheels(0.34, 0.92, [1.4, -1.35]), ...lights(0.65, 0.52, 2.21)];
      case 'van': return [
        { geo: B(2.0, 1.75, 5.0), mat: bodyM(), offs: [[0, 1.2, 0]], body: true },
        { geo: B(1.9, 0.7, 0.06), mat: glass, offs: [[0, 1.55, 2.51]] },
        { geo: B(2.02, 0.5, 1.4), mat: glass, offs: [[0, 1.6, 1.6]] },
        wheels(0.4, 0.95, [1.7, -1.7]), ...lights(0.7, 0.75, 2.51)];
      case 'truck': return [
        { geo: B(2.3, 2.0, 2.0), mat: bodyM(), offs: [[0, 1.45, 2.7]], body: true },
        { geo: B(2.1, 0.8, 0.06), mat: glass, offs: [[0, 1.95, 3.71]] },
        { geo: B(2.4, 2.7, 5.4), mat: M(0xe5e7eb, 0.6), offs: [[0, 1.85, -1.1]] },
        { geo: B(2.42, 0.25, 7.4), mat: M(0x374151, 0.6), offs: [[0, 0.55, 0]] },
        wheels(0.5, 1.1, [2.7, -0.4, -2.8]), ...lights(0.8, 0.9, 3.71)];
      case 'bus': return [
        { geo: B(2.5, 2.8, 11), mat: bodyM(), offs: [[0, 1.85, 0]], body: true },
        { geo: B(2.54, 0.95, 9.6), mat: glass, offs: [[0, 2.35, -0.4]] },
        { geo: B(2.3, 1.5, 0.06), mat: glass, offs: [[0, 2.15, 5.51]] },
        { geo: B(2.52, 0.06, 11.02), mat: M(0xffffff, 0.5), offs: [[0, 1.4, 0]] },
        { geo: B(1.4, 0.32, 0.06), mat: M(0x111111, 0.3, { emissive: 0xff9f1a, emissiveIntensity: 0.8 }), offs: [[0, 3.0, 5.52]] },
        wheels(0.55, 1.15, [3.7, -3.4]), ...lights(0.9, 0.75, 5.51)];
      default: return [
        { geo: B(1.9, 0.6, 4.3), mat: bodyM(), offs: [[0, 0.6, 0]], body: true },
        { geo: B(1.7, 0.55, 2.2), mat: glass, offs: [[0, 1.17, -0.25]] },
        { geo: B(1.72, 0.06, 2.1), mat: bodyM(), offs: [[0, 1.46, -0.25]], body: true },
        wheels(0.36, 0.9, [1.35, -1.35]), ...lights(0.6, 0.68, 2.16)];
    }
  }
  // 같은 종류 n대를 한 번에 그리는 묶음
  function makeFleet(type, n) {
    const col = new THREE.Color(), cols = type.cols || CAR_COLS;
    const f = { n, type, parts: vehParts(type.id).map(p => {
      const im = new THREE.InstancedMesh(p.geo, p.mat, Math.max(1, n * p.offs.length)); im.frustumCulled = false; im.count = n * p.offs.length; scene.add(im);
      if (p.body) for (let i = 0; i < n; i++) im.setColorAt(i, col.setHex(cols[(i * 7 + 3) % cols.length]));
      return { im, offs: p.offs.map(o => new THREE.Matrix4().makeTranslation(o[0], o[1], o[2])) };
    }) };
    return f;
  }
  function setFleet(f, i, x, z, yaw) {
    matOf(x, 0, z, yaw, _mA);
    for (const p of f.parts) p.offs.forEach((o, k) => { _mB.multiplyMatrices(_mA, o); p.im.setMatrixAt(i * p.offs.length + k, _mB); });
  }
  function flushFleet(f) { for (const p of f.parts) p.im.instanceMatrix.needsUpdate = true; }
  // 여러 종류가 섞인 차 목록을 종류별 묶음으로 나눠 만든다. 각 차에 c.fleet, c.fi가 붙는다
  function makeFleets(list) {
    const by = {};
    list.forEach(c => { (by[c.type.id] = by[c.type.id] || []).push(c); });
    return Object.values(by).map(arr => { const f = makeFleet(arr[0].type, arr.length); arr.forEach((c, i) => { c.fleet = f; c.fi = i; }); return f; });
  }

  // 길 위의 위치: s(출발점에서 잰 거리 m), off(+면 진행 방향 오른쪽)
  function roadAt(s, off, rd) {
    rd = rd || road;
    const f = clamp(s / rd.seg, 0, rd.pts.length - 1.001), i = Math.floor(f), k = f - i;
    const a = rd.pts[i], b = rd.pts[i + 1], n = rd.nrm[i];
    const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
    return [a.x + tx * k + n[0] * off, a.z + tz * k + n[1] * off, tx / l, tz / l];
  }

  // ---------- 교차로와 신호등 ----------
  // 24초 주기: 0~10 큰길 초록, 10~12.5 큰길 노랑, 13.5~21 옆길 초록, 21~23.5 옆길 노랑, 나머지는 모두 빨강
  const TR = { cars: [], cross: [], fleets: [] };
  function buildCross() {
    TR.cross.length = 0;
    const poleM = M(0x374151, 0.5, { metalness: 0.4 }), zebra = M(0xf5f5f4, 0.8);
    const lamp = () => ({ r: M(0x3a0a0a, 0.4, { emissive: 0xff2a2a, emissiveIntensity: 0 }), y: M(0x3a300a, 0.4, { emissive: 0xffc21a, emissiveIntensity: 0 }), g: M(0x0a3a14, 0.4, { emissive: 0x22ff66, emissiveIntensity: 0 }) });
    // 신호등 하나: 기둥(px,pz)에서 팔을 뻗어 머리(hx,hz). face = 차가 오는 쪽 방향
    const signal = (m, px, pz, hx, hz, fx, fz) => {
      box(0.2, 5.8, 0.2, poleM, px, 2.9, pz); block(px - 0.15, px + 0.15, pz - 0.15, pz + 0.15, true, true);
      const arm = box(0.12, 0.12, Math.hypot(hx - px, hz - pz), poleM, (px + hx) / 2, 5.7, (pz + hz) / 2); arm.rotation.y = Math.atan2(hx - px, hz - pz);
      const hs = box(0.5, 1.45, 0.45, M(0x111111, 0.5), hx, 5.6, hz); hs.rotation.y = Math.atan2(fx, fz);
      [[m.r, 6.05], [m.y, 5.6], [m.g, 5.15]].forEach(([mm, y]) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mm); l.position.set(hx + fx * 0.25, y, hz + fz * 0.25); scene.add(l); });
    };
    for (const spec of CROSS_SPEC) {
      const rd = spec.rd, i = rd.crossAt.i, p = road.pts[i], n = road.nrm[i], t = [n[1], -n[0]];
      const c = { i, s: rd.crossAt.main, rd, cs: rd.crossAt.s, x: p.x, z: p.z, n, t, phase: Math.random() * 24, state: 'g', cstate: 'r', mm: lamp(), mc: lamp() };
      // 횡단보도: 큰길을 건너는 것(옆길 양쪽), 옆길을 건너는 것(큰길 양쪽)
      const g2 = new THREE.Group(); g2.position.set(p.x, 0, p.z); g2.rotation.y = Math.atan2(t[0], t[1]); scene.add(g2);
      for (const zz of [-6.6, 6.6]) for (let xx = -6.3; xx <= 6.4; xx += 1.2) box(0.6, 0.02, 2.6, zebra, xx, 0.05, zz, g2);
      for (const xx of [-9.6, 9.6]) for (let zz = -3.3; zz <= 3.4; zz += 1.2) box(2.6, 0.02, 0.6, zebra, xx, 0.04, zz, g2);
      // 큰길용 신호 (양쪽 방향) + 옆길용 신호 (양쪽 방향)
      for (const d of [1, -1]) {
        const bx = p.x - t[0] * d * 10, bz = p.z - t[1] * d * 10;
        signal(c.mm, bx + n[0] * d * 8.2, bz + n[1] * d * 8.2, bx + n[0] * d * 3.5, bz + n[1] * d * 3.5, -t[0] * d, -t[1] * d);
        const cx = p.x - n[0] * d * 11, cz = p.z - n[1] * d * 11;
        signal(c.mc, cx - t[0] * d * 5, cz - t[1] * d * 5, cx - t[0] * d * 1.8, cz - t[1] * d * 1.8, -n[0] * d, -n[1] * d);
      }
      TR.cross.push(c);
    }
  }
  const nearCross = (x, z, w) => TR.cross.some(c => Math.hypot(x - c.x, z - c.z) < w + 12);

  // ---------- 다른 차들 (교통 체증) ----------
  function buildTraffic() {
    TR.cars.length = 0;
    // 도로마다 차선별로 차를 늘어놓는다 (큰길·우회도로는 버스·트럭도)
    for (const rd of ROADS) {
      const big = rd.lanes.length > 1, gapAvg = rd === road ? 44 : big ? 58 : 70; // 예전의 절반 정도
      for (const lo of rd.lanes) for (const dir of [1, -1]) {
        for (let s = 6 + Math.random() * 8; s < rd.len - 6; s += gapAvg * (0.6 + Math.random() * 0.8)) {
          const type = pickType(big);
          TR.cars.push({ rd, lane: lo, dir, s, type, v: 5, vmax: type.vmax[0] + Math.random() * (type.vmax[1] - type.vmax[0]), x: 0, z: 0, yaw: 0 });
        }
      }
    }
    TR.fleets = makeFleets(TR.cars);
    // 레인 묶음 (매 프레임 정렬)
    TR.lanes = [];
    for (const rd of ROADS) for (const lo of rd.lanes) for (const dir of [1, -1]) TR.lanes.push({ rd, lane: lo, dir, cars: TR.cars.filter(c => c.rd === rd && c.lane === lo && c.dir === dir) });
    // 주차장 (꽉 찬 경기장 주차장)
    const parked = [];
    for (let k = 0; k * 3.3 + 220 < 323; k++) {
      const z = 220 + k * 3.3;
      if (z > 255 && z < 285) continue;
      for (const [x, yaw] of [[423.5, Math.PI / 2], [441, -Math.PI / 2], [459, Math.PI / 2]]) {
        if (x === 441 && Math.abs(z - VENUES.soccer.park.z) < 1) continue;
        if (x === 459 && z > 240) continue;
        if (Math.random() < 0.12 && x !== 459) continue;
        parked.push({ x, z, yaw, type: pickType(false) });
      }
    }
    // 마트 주차장
    for (let x = 128; x < 174; x += 3.3) for (const [z, yaw] of [[-55, 0], [-40, Math.PI]]) if (Math.random() < 0.55 && Math.abs(x - 150) > 4) parked.push({ x, z, yaw, type: pickType(false) });
    // 편의점 앞, 다른 경기장들
    parked.push({ x: -74, z: 12.5, yaw: 0, type: VTYPES.van });
    venueParked(parked);
    for (const c of parked) {
      const hl = c.type.len / 2, hw = c.type.w / 2, along = Math.abs(Math.sin(c.yaw)) > 0.5;
      block(c.x - (along ? hl : hw), c.x + (along ? hl : hw), c.z - (along ? hw : hl), c.z + (along ? hw : hl), true, true);
    }
    TR.parkedF = makeFleets(parked);
    parked.forEach(c => setFleet(c.fleet, c.fi, c.x, c.z, c.yaw));
    TR.parkedF.forEach(flushFleet);
  }
  function stepTraffic(dt, time) {
    for (const c of TR.cross) {
      const t = (time + c.phase) % 24;
      c.state = t < 10 ? 'g' : t < 12.5 ? 'y' : 'r';
      c.cstate = t >= 13.5 && t < 21 ? 'g' : t >= 21 && t < 23.5 ? 'y' : 'r';
      for (const [m, s] of [[c.mm, c.state], [c.mc, c.cstate]]) { m.g.emissiveIntensity = s === 'g' ? 2.2 : 0; m.y.emissiveIntensity = s === 'y' ? 2.2 : 0; m.r.emissiveIntensity = s === 'r' ? 2.2 : 0; }
    }
    if (dt) simTraffic(dt);
    for (const c of TR.cars) { const r = roadAt(c.s, c.lane * c.dir, c.rd); c.x = r[0]; c.z = r[1]; c.yaw = Math.atan2(r[2] * c.dir, r[3] * c.dir); setFleet(c.fleet, c.fi, c.x, c.z, c.yaw); }
    TR.fleets.forEach(flushFleet);
  }
  function simTraffic(dt) {
    // 내 차(또는 나)가 서 있는 길과 옆 위치
    const me = L.mode === 'car' ? C : P, mine = [];
    for (const rd of ROADS) {
      const [d, i] = nearOn(rd, me.x, me.z);
      if (d > rd.half + 1) continue;
      const p = rd.pts[i], n = rd.nrm[i];
      mine.push({ rd, s: i * rd.seg, lat: (me.x - p.x) * n[0] + (me.z - p.z) * n[1], hl: L.mode === 'car' ? 2.3 : 0.5 });
    }
    for (const ln of TR.lanes) {
      const dir = ln.dir, arr = ln.cars;
      arr.sort((a, b) => (a.s - b.s) * dir);
      const myLane = mine.find(m => m.rd === ln.rd && Math.abs(m.lat - ln.lane * dir) < 2.1);
      arr.forEach((c, idx) => {
        let gap = 1e9;
        const ah = arr[idx + 1]; if (ah) gap = (ah.s - c.s) * dir - (ah.type.len + c.type.len) / 2 - 1.5;
        if (myLane) { const g2 = (myLane.s - c.s) * dir - c.type.len / 2 - myLane.hl - 1.2; if (g2 > -3 && g2 < gap) gap = Math.max(0, g2); }
        for (const x of TR.cross) {
          let st, at;
          if (ln.rd === road) { st = x.state; at = x.s; } else if (ln.rd === x.rd) { st = x.cstate; at = x.cs; } else continue;
          if (st === 'g') continue;
          const d = (at - dir * 11.5 - c.s) * dir - c.type.len / 2;
          if (d > (st === 'y' ? 6 : -1.5) && d < 60 && d < gap) gap = Math.max(0, d);
        }
        let vmax = c.vmax;
        if (ln.rd === road && c.s > road.len * 0.8) vmax = Math.min(vmax, 5.5); // 경기장 앞 정체
        const want = clamp((gap - 1.5) * 0.75, 0, vmax);
        c.v = want > c.v ? Math.min(want, c.v + 3.2 * dt) : Math.max(want, c.v - 16 * dt);
        c.s += c.v * dt * dir;
      });
      // 끝에 닿으면 반대 차선으로 돌아 나온다
      for (const c of arr.slice()) if (c.s > ln.rd.len - 4 || c.s < 4) {
        c.s = clamp(c.s, 4, ln.rd.len - 4); c.dir = -c.dir; c.v = 2;
        const to = TR.lanes.find(o => o.rd === ln.rd && o.lane === ln.lane && o.dir === c.dir);
        arr.splice(arr.indexOf(c), 1); to.cars.push(c);
      }
    }
  }
  // 다른 차와 부딪히기 (차는 길이 방향으로 늘어선 작은 원 여러 개로 본다)
  function hitTraffic(o, r) {
    let hit = false;
    for (const c of TR.cars) {
      const reach = c.type.len / 2 + 3;
      if (Math.abs(c.x - o.x) > reach || Math.abs(c.z - o.z) > reach) continue;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rr = r + c.type.cr;
      for (const k of c.type.circ) {
        const cx = c.x + fx * k, cz = c.z + fz * k, dx = o.x - cx, dz = o.z - cz, d = Math.hypot(dx, dz);
        if (d < rr && d > 1e-4) { o.x += dx / d * (rr - d); o.z += dz / d * (rr - d); hit = true; }
      }
    }
    return hit;
  }

  // ---------- 거리 소품 ----------
  function buildProps() {
    const benches = [], backs = [], bins = [], hyd = [], legs = [];
    let k = 0;
    for (let s = 30; s < road.len - 30; s += 38, k++) {
      for (const side of [1, -1]) {
        const r = roadAt(s, side * (road.half + 3.6)), x = r[0], z = r[1];
        if (nearCross(x, z, 14) || Math.hypot(x, z - 2) < 20 || roadEdge(x, z) < 3 || reserved(x, z, 2) || inLot(x, z)) continue;
        const yaw = Math.atan2(-r[3] * side, r[2] * side) + Math.PI / 2; // 길을 바라보게
        const kind = (k * 2 + (side > 0 ? 0 : 1)) % 4;
        if (kind === 0) { benches.push(matOf(x, 0.45, z, yaw)); backs.push(matOf(x - Math.sin(yaw) * 0.25, 0.8, z - Math.cos(yaw) * 0.25, yaw)); legs.push(matOf(x, 0.22, z, yaw)); block(x - 0.9, x + 0.9, z - 0.9, z + 0.9, true, true); }
        else if (kind === 1) { bins.push(matOf(x, 0.45, z, 0)); block(x - 0.3, x + 0.3, z - 0.3, z + 0.3, true, true); }
        else if (kind === 2) { hyd.push(matOf(x, 0.35, z, 0)); block(x - 0.25, x + 0.25, z - 0.25, z + 0.25, true, true); }
      }
    }
    instance(new THREE.BoxGeometry(1.7, 0.08, 0.5), M(0x8b5a2b, 0.8), benches);
    instance(new THREE.BoxGeometry(1.7, 0.5, 0.07), M(0x8b5a2b, 0.8), backs);
    instance(new THREE.BoxGeometry(1.5, 0.44, 0.4), M(0x2d2d2d, 0.6), legs);
    instance(new THREE.CylinderGeometry(0.28, 0.24, 0.9, 10), M(0x166534, 0.6), bins);
    instance(new THREE.CylinderGeometry(0.15, 0.18, 0.7, 10), M(0xdc2626, 0.5), hyd);
    // 버스 정류장 (기다리는 사람 포함)
    TR.busStops = [];
    for (const fr of [0.12, 0.36, 0.6, 0.86]) {
      const s = road.len * fr, side = fr * 10 % 2 < 1 ? 1 : -1, r = roadAt(s, side * (road.half + 4.2)), x = r[0], z = r[1];
      if (nearCross(x, z, 12) || reserved(x, z, 2) || roadEdge(x, z) < 2) continue;
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(r[2], r[3]); scene.add(g);
      box(3.6, 0.1, 1.6, M(0x1f2937, 0.5), 0, 2.5, 0, g);
      box(3.6, 2.0, 0.05, M(0x93c5fd, 0.1, { transparent: true, opacity: 0.35 }), 0, 1.4, side * 0.75, g);
      for (const xx of [-1.75, 1.75]) box(0.08, 2.5, 0.08, M(0x6b7280, 0.5), xx, 1.25, side * 0.75, g);
      box(2.4, 0.08, 0.5, M(0x6b7280, 0.6), 0, 0.5, side * 0.45, g);
      const sg = box(0.6, 0.6, 0.05, M(0x2563eb, 0.4, { emissive: 0x2563eb, emissiveIntensity: 0.3 }), 1.6, 2.9, -side * 0.6, g);
      block(x - 2, x + 2, z - 2, z + 2, true, true);
      TR.busStops.push([x - r[3] * side * 0.2, z + r[2] * side * 0.2, Math.atan2(-r[3] * side, r[2] * side) + Math.PI / 2]);
      void sg;
    }
    // 경기장 앞: 매표소, 푸드트럭, 깃발
    box(3, 2.6, 2.4, M(0x1d4ed8, 0.6), 452, 1.3, 250); box(3.4, 0.2, 2.8, M(0xfacc15, 0.6), 452, 2.7, 250); block(450.4, 453.6, 248.7, 251.3, true, true);
    box(2.4, 2.6, 6, M(0xf97316, 0.6), 461, 1.4, 308); box(2.6, 0.15, 6.3, M(0xffffff, 0.6), 461, 2.8, 308); box(0.1, 0.9, 3, M(0xfde68a, 0.6, { emissive: 0xfde68a, emissiveIntensity: 0.3 }), 459.75, 1.7, 308);
    for (const x of [459.5]) for (const z of [304.5, 311.5]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 10), M(0x111111, 0.8)); w.rotation.z = Math.PI / 2; w.position.set(x + 0.2, 0.4, z); scene.add(w); }
    block(459.7, 462.3, 304.9, 311.1, true, true);
    const flagCols = ['#2563eb', '#dc2626', '#facc15', '#16a34a'];
    for (let i = 0; i < 8; i++) {
      const z = 240 + i * 8.5; if (Math.abs(z - 270) < 7) continue;
      box(0.12, 9, 0.12, M(0xd1d5db, 0.4, { metalness: 0.5 }), 462, 4.5, z);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6), M(new THREE.Color(flagCols[i % 4]).getHex(), 0.8, { side: THREE.DoubleSide })); fl.position.set(462, 7.4, z + 0.85); fl.rotation.y = Math.PI / 2; scene.add(fl);
      TR.flags = TR.flags || []; TR.flags.push(fl);
    }
  }

  // ---------- 들어갈 수 있는 가게들 (계산대에서 E) ----------
  // door: 문이 난 벽 (s = z 큰 쪽, n = z 작은 쪽, w = x 작은 쪽, e = x 큰 쪽), doorAt: 그 벽에서 문 위치
  const SHOPS = {
    store: { name: '늘24 편의점', icon: '🏪', x0: -73, x1: -59, z0: -2, z1: 8, h: 3.6, door: 's', doorAt: -66, col: '#16a34a', col2: '#f97316' },
    mart: { name: '모아마트', icon: '🛒', x0: 130, x1: 170, z0: -34, z1: -6, h: 7, door: 'n', doorAt: 150, col: '#dc2626', col2: '#facc15' },
    cafe: { name: '구름 카페', icon: '☕', x0: 80, x1: 92, z0: 38, z1: 50, h: 3.8, door: 'w', doorAt: 44, col: '#78350f', col2: '#fde68a', food: true },
    diner: { name: '온기 식당', icon: '🍚', x0: 80, x1: 94, z0: 58, z1: 72, h: 3.8, door: 'w', doorAt: 65, col: '#b45309', col2: '#fef3c7', food: true },
    gym: { name: '튼튼 피트니스', icon: '🏋', x0: 198, x1: 224, z0: -44, z1: -26, h: 5, door: 'n', doorAt: 211, col: '#1e293b', col2: '#22d3ee' },
    bank: { name: '새싹은행', icon: '🏦', x0: 338, x1: 356, z0: 243, z1: 258, h: 5, door: 's', doorAt: 347, col: '#065f46', col2: '#a7f3d0' },
    pharm: { name: '푸른 약국', icon: '💊', x0: -62, x1: -50, z0: 34, z1: 43, h: 3.6, door: 'n', doorAt: -56, col: '#0d9488', col2: '#ffffff' },
    // 먹자골목 (둘째 옆길 양쪽)
    hansik: { name: '한옥집 한식당', icon: '🍲', x0: 42, x1: 58, z0: 109, z1: 120, h: 4, door: 's', doorAt: 46, col: '#7c2d12', col2: '#fbbf24', food: true },
    steak: { name: '그릴하우스 스테이크', icon: '🥩', x0: 96, x1: 112, z0: 106, z1: 117, h: 4.2, door: 's', doorAt: 100, col: '#1c1917', col2: '#dc2626', food: true },
    gukbap: { name: '뜨끈 국밥', icon: '🍜', x0: 118, x1: 132, z0: 105, z1: 116, h: 4, door: 's', doorAt: 122, col: '#9a3412', col2: '#fde68a', food: true },
    chicken: { name: '바삭 치킨', icon: '🍗', x0: 188, x1: 202, z0: 102, z1: 113, h: 4, door: 's', doorAt: 192, col: '#ea580c', col2: '#fef08a', food: true },
    pizza: { name: '피자 공방', icon: '🍕', x0: 210, x1: 224, z0: 101, z1: 112, h: 4, door: 's', doorAt: 214, col: '#b91c1c', col2: '#16a34a', food: true },
    coffee2: { name: '모퉁이 커피', icon: '☕', x0: 232, x1: 244, z0: 100, z1: 111, h: 3.8, door: 's', doorAt: 236, col: '#44403c', col2: '#d6d3d1', food: true },
    sushi: { name: '스시 하루', icon: '🍣', x0: 184, x1: 198, z0: 130, z1: 141, h: 4, door: 'n', doorAt: 188, col: '#1e3a8a', col2: '#f8fafc', food: true },
    bunsik: { name: '떡볶이 연구소', icon: '🌶', x0: 204, x1: 216, z0: 129, z1: 139, h: 3.8, door: 'n', doorAt: 208, col: '#e11d48', col2: '#fde047', food: true },
    burger: { name: '버거 스테이션', icon: '🍔', x0: 224, x1: 238, z0: 128, z1: 139, h: 4, door: 'n', doorAt: 228, col: '#facc15', col2: '#b91c1c', food: true },
    bubble: { name: '버블티 하우스', icon: '🧋', x0: 246, x1: 258, z0: 127, z1: 137, h: 3.8, door: 'n', doorAt: 250, col: '#a855f7', col2: '#fbcfe8', food: true },
    // 고층빌딩 1층 로비 (엘리베이터로 옥상 전망대)
    tower: { name: '하늘타워', icon: '🏙', x0: 203, x1: 227, z0: 158, z1: 182, h: 6, door: 'w', doorAt: 170, col: '#0f172a', col2: '#38bdf8' }
  };
  // 가게 안 좌표 (u: 문 벽을 따라, v: 문에서 안쪽으로) → 세계 좌표
  function shopFrame(S) {
    const F = { s: [[1, 0], [0, -1]], n: [[1, 0], [0, 1]], w: [[0, 1], [1, 0]], e: [[0, 1], [-1, 0]] }[S.door];
    const al = F[0], inn = F[1];
    const fx = S.door === 'w' ? S.x0 : S.door === 'e' ? S.x1 : S.doorAt, fz = S.door === 's' ? S.z1 : S.door === 'n' ? S.z0 : S.doorAt;
    const W = al[0] ? S.x1 - S.x0 : S.z1 - S.z0, D = al[0] ? S.z1 - S.z0 : S.x1 - S.x0;
    const u0 = al[0] ? S.x0 - S.doorAt : S.z0 - S.doorAt; // 문에서 벽 시작까지
    const P = (u, v) => [fx + al[0] * u + inn[0] * v, fz + al[1] * u + inn[1] * v];
    const lbox = (lw, h, ld, mat, u, y, v, solid) => { const [x, z] = P(u, v), w = al[0] ? lw : ld, d = al[0] ? ld : lw; box(w, h, d, mat, x, y, z); if (solid) block(x - w / 2, x + w / 2, z - d / 2, z + d / 2, true, false); };
    const yawIn = Math.atan2(inn[0], inn[1]); // 문에서 안쪽을 보는 방향
    return { al, inn, fx, fz, W, D, u0, P, lbox, yawIn };
  }
  function buildShops() {
    W3.shopLights = [];
    const prodG = [], prodC = [], shelfG = [];
    const PC = [0xef4444, 0xf59e0b, 0x22c55e, 0x3b82f6, 0xa855f7, 0xf8fafc, 0xec4899, 0x14b8a6, 0xfacc15];
    // 진열대: 가게 좌표로 (len: u 방향 길이)
    const shelf = (F, u, v, len, h, alongU) => {
      const [x, z] = F.P(u, v), lx = (alongU ? F.al[0] : F.inn[0]) ? len : 0.9, lz = (alongU ? F.al[0] : F.inn[0]) ? 0.9 : len;
      const m = matOf(x, h / 2, z, 0); m.scale(new THREE.Vector3(lx, h, lz)); shelfG.push(m);
      block(x - lx / 2, x + lx / 2, z - lz / 2, z + lz / 2, true, false);
      const longX = lx > lz;
      for (let lv = 0; lv < Math.floor(h / 0.52); lv++) for (let k = -len / 2 + 0.3; k < len / 2 - 0.2; k += 0.42) for (const sd of [-1, 1]) {
        if (Math.random() < 0.12) continue;
        const px = longX ? x + k : x + sd * 0.35, pz = longX ? z + sd * 0.35 : z + k;
        const mm = matOf(px, 0.32 + lv * 0.52, pz, 0); mm.scale(new THREE.Vector3(longX ? 0.34 : 0.26, 0.3 + Math.random() * 0.12, longX ? 0.26 : 0.34)); prodG.push(mm);
        prodC.push(PC[Math.floor(Math.random() * PC.length)]);
      }
    };
    const wood = M(0x92400e, 0.6), dark = M(0x334155, 0.5), white = M(0xf1f5f9, 0.5);
    for (const id in SHOPS) {
      const S = SHOPS[id], F = shopFrame(S), T = 0.25, cx = (S.x0 + S.x1) / 2, cz = (S.z0 + S.z1) / 2, WX = S.x1 - S.x0, DZ = S.z1 - S.z0;
      const wallM = M(0xcfd4dc, 0.9), glassM = M(0x9cc3e6, 0.1, { transparent: true, opacity: 0.45, metalness: 0.3 });
      const seg = (x0, z0, x1, z1, m, y0, y1, solid) => {
        const w = Math.abs(x1 - x0) || T, d = Math.abs(z1 - z0) || T;
        box(w, y1 - y0, d, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        if (solid) block((x0 + x1) / 2 - w / 2, (x0 + x1) / 2 + w / 2, (z0 + z1) / 2 - d / 2, (z0 + z1) / 2 + d / 2, true, true);
      };
      // 네 벽. 문 벽은 문 양옆 통유리 + 위쪽 벽
      const walls = { s: [S.x0, S.z1, S.x1, S.z1], n: [S.x0, S.z0, S.x1, S.z0], w: [S.x0, S.z0, S.x0, S.z1], e: [S.x1, S.z0, S.x1, S.z1] };
      for (const sd in walls) {
        const [a0, b0, a1, b1] = walls[sd];
        if (sd !== S.door) { seg(a0, b0, a1, b1, wallM, 0, S.h, true); continue; }
        const g0 = S.doorAt - 1.5, g1 = S.doorAt + 1.5, gh = S.h * 0.62;
        if (a0 !== a1) { seg(a0, b0, g0, b1, glassM, 0, gh, true); seg(g1, b0, a1, b1, glassM, 0, gh, true); }
        else { seg(a0, b0, a1, g0, glassM, 0, gh, true); seg(a0, g1, a1, b1, glassM, 0, gh, true); }
        seg(a0, b0, a1, b1, wallM, gh, S.h, false);
      }
      box(WX + 0.6, 0.3, DZ + 0.6, M(0x6b7280, 0.8), cx, S.h + 0.15, cz);
      const tile = canvasTex(64, 64, (x, w) => { x.fillStyle = '#b8bec8'; x.fillRect(0, 0, w, w); x.strokeStyle = '#9aa3b0'; x.lineWidth = 2; x.strokeRect(0, 0, w, w); }, true);
      tile.repeat.set(WX / 1.2, DZ / 1.2);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(WX, DZ), M(0xffffff, 0.5, { map: tile })); fl.rotation.x = -Math.PI / 2; fl.position.set(cx, 0.02, cz); scene.add(fl);
      for (let k = 2; k < F.D - 1; k += 4) F.lbox(1.6, 0.06, 0.4, M(0xffffff, 0.3, { emissive: 0xffffff, emissiveIntensity: 1 }), 0, S.h - 0.05, k);
      const pl = new THREE.PointLight(0xffffff, 0.35, Math.max(WX, DZ) * 1.1, 1.2); pl.position.set(cx, S.h - 0.5, cz); scene.add(pl); W3.shopLights.push(pl);
      // 간판
      const sT = canvasTex(512, 96, (x, w, h) => { x.fillStyle = S.col; x.fillRect(0, 0, w, h); x.fillStyle = S.col2; x.fillRect(0, h - 12, w, 12); x.fillStyle = '#fff'; x.font = 'bold 54px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(S.icon + ' ' + S.name, w / 2, h / 2 - 4); });
      const sw = Math.min(F.W - 1, 12), sg = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw * 96 / 512), new THREE.MeshBasicMaterial({ map: sT, toneMapped: false }));
      sg.position.set(F.fx - F.inn[0] * 0.16, S.h * 0.81, F.fz - F.inn[1] * 0.16); sg.rotation.y = F.yawIn + Math.PI; scene.add(sg);
      // 계산대 (문에서 보아 왼쪽 앞), 직원은 그 뒤에서 문 쪽을 본다
      const cu = F.u0 + 2.2, cv = S.food && F.D < 12 ? F.D - 3 : 2.6;
      S.seats = [];
      if (id !== 'mart') {
        F.lbox(3, 1.0, 0.8, id === 'bank' ? white : wood, cu, 0.5, cv, true);
        if (id === 'bank') F.lbox(3, 1.0, 0.06, M(0x9cc3e6, 0.1, { transparent: true, opacity: 0.4 }), cu, 1.5, cv);
        const [sx, sz] = F.P(cu - 0.1, cv + 1.2); PEOPLE_EXTRA.push({ x: sx, z: sz, yaw: F.yawIn + Math.PI, shirt: new THREE.Color(S.col).getHex() });
        const [ix, iz] = F.P(cu + 0.2, cv - 1.4); S.counter = { x: ix, z: iz };
      }
      const shoppers = S.shoppers = [];
      if (id === 'store') {
        shelf(F, 2.5, 3, 5, 1.7, false); shelf(F, 5, 3, 5, 1.7, false);
        F.lbox(F.W - 1, 2.2, 0.7, M(0xe5e7eb, 0.4, { emissive: 0xdbeafe, emissiveIntensity: 0.35 }), (F.u0 + F.W / 2), 1.1, F.D - 0.5, true);
        shoppers.push([F.P(1.2, 2), F.P(1.2, 7)]);
      } else if (id === 'mart') {
        for (const u of [-12, -7, 7, 12]) { F.lbox(1, 0.95, 3, dark, u, 0.48, 4, true); F.lbox(0.4, 0.4, 0.3, M(0x111827, 0.4), u, 1.15, 3.2); const [sx, sz] = F.P(u - 0.9, 4); PEOPLE_EXTRA.push({ x: sx, z: sz, yaw: Math.PI / 2, shirt: 0xdc2626 }); }
        const [ix, iz] = F.P(-5.6, 4); S.counter = { x: ix, z: iz };
        for (let u = -16; u <= 16; u += 4) { if (Math.abs(u) < 1) continue; shelf(F, u, 17, 13, 2.2, false); }
        for (const [u, c] of [[-14, 0xef4444], [-10, 0xf59e0b], [10, 0x84cc16], [14, 0xfacc15]]) { F.lbox(3, 0.8, 1.6, wood, u, 0.4, 8.5, true); F.lbox(2.8, 0.25, 1.4, M(c, 0.7), u, 0.92, 8.5); }
        F.lbox(36, 2.4, 0.8, M(0xe5e7eb, 0.4, { emissive: 0xdbeafe, emissiveIntensity: 0.35 }), 0, 1.2, F.D - 0.6, true);
        for (let i = 0; i < 10; i++) { const u = -14 + Math.floor(Math.random() * 8) * 4 + 2; shoppers.push([F.P(u, 11 + Math.random() * 3), F.P(u, 21 + Math.random() * 3)]); }
        const lotT = canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#4b4f57'; x.fillRect(0, 0, w, h); x.strokeStyle = '#f1f5f9'; x.lineWidth = 3; for (let xx = 8; xx < w; xx += 30) { x.beginPath(); x.moveTo(xx, 4); x.lineTo(xx, 70); x.moveTo(xx, h - 4); x.lineTo(xx, h - 70); x.stroke(); } });
        const lot = new THREE.Mesh(new THREE.PlaneGeometry(56, 25), M(0xffffff, 0.95, { map: lotT })); lot.rotation.x = -Math.PI / 2; lot.position.set(150, 0.03, -47.5); scene.add(lot);
      } else if (id === 'tower') {
        // 로비: 안내 데스크와 엘리베이터 두 대 (안쪽 벽)
        for (const u of [-3, 3]) { F.lbox(2.2, 3, 0.2, M(0xcbd5e1, 0.2, { metalness: 0.8 }), F.u0 + F.W / 2 + u, 1.5, F.D - 0.2); F.lbox(0.4, 0.4, 0.05, M(0xffffff, 0.3, { emissive: 0xfacc15, emissiveIntensity: 0.8 }), F.u0 + F.W / 2 + u + 1.6, 1.4, F.D - 0.35); }
        const [ex, ez] = F.P(F.u0 + F.W / 2, F.D - 1.6); W3.elevLobby = { x: ex, z: ez };
        for (let i = 0; i < 3; i++) F.lbox(2.4, 0.45, 0.6, M(0x334155, 0.5), F.u0 + F.W - 3, 0.23, 6 + i * 3, true);
        shoppers.push([F.P(F.u0 + 6, 4), F.P(F.u0 + 6, F.D - 4)]);
      } else if (S.food) {
        // 테이블과 의자 (앉으면 주문한 음식을 먹을 수 있다)
        const tabM = /cafe|coffee|bubble/.test(id) ? M(0xf5f5f4, 0.5) : wood;
        for (let u = F.u0 + F.W - 1.6; u > cu + 2.2; u -= 2.8) for (let v = 2.6; v < F.D - 1.4; v += 3.1) {
          F.lbox(1.1, 0.75, 1.1, tabM, u, 0.38, v, true);
          F.lbox(0.45, 0.45, 0.45, dark, u, 0.23, v - 0.9); F.lbox(0.45, 0.45, 0.45, dark, u, 0.23, v + 0.9);
          const [tx, tz] = F.P(u, v), [ax, az] = F.P(u, v - 0.95), [bx, bz] = F.P(u, v + 0.95);
          S.seats.push({ x: ax, z: az, yaw: F.yawIn, tx, tz }, { x: bx, z: bz, yaw: F.yawIn + Math.PI, tx, tz });
        }
        F.lbox(0.6, 0.5, 0.5, M(0x111827, 0.3, { metalness: 0.6 }), cu, 1.25, cv + 0.6);
        shoppers.push([F.P(F.u0 + F.W - 0.6, 3), F.P(F.u0 + F.W - 0.6, F.D - 1.5)]);
      } else if (id === 'gym') {
        for (let i = 0; i < 5; i++) { F.lbox(0.9, 0.35, 2, dark, F.u0 + 9 + i * 2.4, 0.18, 4, true); F.lbox(0.9, 1.2, 0.1, dark, F.u0 + 9 + i * 2.4, 0.9, 5); }
        for (let i = 0; i < 4; i++) F.lbox(2.4, 0.9, 0.6, M(0x52525b, 0.4, { metalness: 0.5 }), F.u0 + 9 + i * 3.2, 0.45, 11, true);
        F.lbox(F.W - 2, 2.2, 0.08, M(0xbfdbfe, 0.05, { metalness: 0.9 }), F.u0 + F.W / 2, 1.5, F.D - 0.2);
        for (let i = 0; i < 4; i++) shoppers.push([F.P(F.u0 + 8 + i * 3, 7), F.P(F.u0 + 8 + i * 3, 14)]);
      } else if (id === 'bank') {
        for (let i = 0; i < 3; i++) F.lbox(2.4, 0.45, 0.5, M(0x1d4ed8, 0.5), F.u0 + 9 + i * 2.8, 0.23, 7, true);
        F.lbox(1, 1.8, 0.7, M(0x334155, 0.3, { emissive: 0x38bdf8, emissiveIntensity: 0.25 }), F.u0 + F.W - 1, 0.9, 2, true);
        shoppers.push([F.P(F.u0 + 9, 5), F.P(F.u0 + 15, 5)]);
      } else if (id === 'pharm') {
        shelf(F, F.u0 + F.W - 1, 4.5, 6, 1.9, false);
        F.lbox(F.W - 1, 2.0, 0.5, M(0xf8fafc, 0.6), F.u0 + F.W / 2, 1.0, F.D - 0.4, true);
        shoppers.push([F.P(F.u0 + 7, 3), F.P(F.u0 + 7, 7)]);
      }
    }
    // 편의점 앞 작은 주차 공간
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(24, 9), M(0x52565e, 0.95)); lot.rotation.x = -Math.PI / 2; lot.position.set(-66, 0.025, 12.5); scene.add(lot);
    instance(new THREE.BoxGeometry(1, 1, 1), M(0xd1d5db, 0.6, { metalness: 0.2 }), shelfG);
    const pim = instance(new THREE.BoxGeometry(1, 1, 1), M(0xffffff, 0.6), prodG);
    if (pim) { const col = new THREE.Color(); prodC.forEach((c, i) => pim.setColorAt(i, col.setHex(c))); }
  }
  // 파는 물건. price 단위: 만원. daily = 오늘만, once = 한 번 사면 영구
  const GOODS = {
    store: [
      { id: 'water', name: '💧 생수', price: 0.1, desc: '목마름 +40', t: 40 },
      { id: 'cupramen', name: '🍜 컵라면', price: 0.15, desc: '배고픔 +30', h: 30, t: 5 },
      { id: 'rice', name: '🍙 삼각김밥', price: 0.12, desc: '배고픔 +20 · 오늘 생활비 -2만원', h: 20, daily: true },
      { id: 'coffee', name: '☕ 캔커피', price: 0.15, desc: '목마름 +15 · 오늘 판정 제한시간 +2초', t: 15, daily: true },
      { id: 'energy', name: '⚡ 에너지드링크', price: 0.25, desc: '목마름 +20 · 오늘 이동 속도 ×1.3', t: 20, daily: true },
      { id: 'paper', name: '📰 스포츠신문', price: 0.15, desc: '오늘 경기 미리보기', daily: true },
      { id: 'lotto', name: '🎟 복권', price: 0.5, desc: '10% 확률로 100만원 당첨' }
    ],
    mart: [
      { id: 'grocery', name: '🥦 일주일 장보기', price: 6, desc: '5일 동안 생활비 절반 · 집 냉장고에서 밥 해 먹기' },
      { id: 'ramen', name: '🍜 라면 한 박스', price: 2, desc: '3일 동안 생활비 -2만원 · 집에서 끓여 먹기' },
      { id: 'water6', name: '💧 생수 6병', price: 0.6, desc: '집에서 물 마실 때 목마름이 가득 참' , once: false },
      { id: 'fruit', name: '🍎 과일 바구니', price: 1.5, desc: '배고픔 +15 · 오늘 이동 속도 ×1.1', h: 15, t: 10, daily: true },
      { id: 'watch', name: '⌚ 스마트워치', price: 25, desc: '판정 제한시간 영구 +1초', once: true },
      { id: 'shoes', name: '👟 러닝화', price: 12, desc: '이동 속도 영구 ×1.15', once: true },
      { id: 'cam', name: '📹 블랙박스', price: 30, desc: '사고 수리비 영구 절반', once: true },
      { id: 'raffle', name: '🎁 경품 응모권', price: 1, desc: '10% 확률로 100만원 상품권' }
    ],
    cafe: [
      { id: 'coffee', name: '☕ 아메리카노', price: 0.45, desc: '목마름 +40 · 오늘 판정 +2초', t: 40, daily: true },
      { id: 'latte', name: '🥛 카페라테', price: 0.55, desc: '목마름 +35 · 배고픔 +5 · 오늘 판정 +1초', t: 35, h: 5, daily: true },
      { id: 'cake', name: '🍰 조각 케이크', price: 0.65, desc: '배고픔 +20 · 오늘 관중 열기 +10', h: 20, daily: true }
    ],
    diner: [
      { id: 'meal', name: '🍚 백반 정식', price: 0.9, desc: '배고픔 +65 · 목마름 +15 · 오늘 생활비 -3', h: 65, t: 15, daily: true },
      { id: 'bbq', name: '🥓 삼겹살 정식', price: 1.8, desc: '배고픔 +75 · 오늘 판정 +1초', h: 75, t: 10, daily: true }
    ],
    hansik: [
      { id: 'bibim', name: '🥗 비빔밥', price: 0.9, desc: '배고픔 +55 · 목마름 +10', h: 55, t: 10 },
      { id: 'bulgogi', name: '🍖 불고기 정식', price: 1.4, desc: '배고픔 +70 · 오늘 판정 +1초', h: 70, t: 10, buff: 'bbq' },
      { id: 'sikhye', name: '🍶 식혜', price: 0.3, desc: '목마름 +40', t: 40 }
    ],
    steak: [
      { id: 'steakm', name: '🥩 등심 스테이크', price: 3.5, desc: '배고픔 +85 · 오늘 판정 +1초 · 이동 ×1.1', h: 85, t: 5, buff: 'steak' },
      { id: 'lemon', name: '🍋 레모네이드', price: 0.5, desc: '목마름 +45', t: 45 }
    ],
    gukbap: [
      { id: 'pork', name: '🍲 돼지국밥', price: 0.9, desc: '배고픔 +65 · 목마름 +20', h: 65, t: 20 },
      { id: 'sundae', name: '🍲 순대국', price: 0.9, desc: '배고픔 +60 · 목마름 +20', h: 60, t: 20 }
    ],
    sushi: [
      { id: 'sushiset', name: '🍣 모둠 초밥', price: 2.2, desc: '배고픔 +60', h: 60, t: 5 },
      { id: 'udon', name: '🍜 우동', price: 0.9, desc: '배고픔 +45 · 목마름 +25', h: 45, t: 25 },
      { id: 'tea', name: '🍵 녹차', price: 0.2, desc: '목마름 +35', t: 35 }
    ],
    bunsik: [
      { id: 'tteok', name: '🌶 떡볶이', price: 0.5, desc: '배고픔 +35', h: 35 },
      { id: 'twigim', name: '🍤 모둠 튀김', price: 0.4, desc: '배고픔 +25', h: 25 },
      { id: 'eomuk', name: '🍢 어묵탕', price: 0.3, desc: '배고픔 +10 · 목마름 +25', h: 10, t: 25 }
    ],
    chicken: [
      { id: 'chick', name: '🍗 치킨 반 마리', price: 1.2, desc: '배고픔 +55', h: 55 },
      { id: 'cola', name: '🥤 콜라', price: 0.25, desc: '목마름 +40', t: 40 }
    ],
    pizza: [
      { id: 'pizz', name: '🍕 피자 한 판', price: 1.8, desc: '배고픔 +70', h: 70 },
      { id: 'cider', name: '🥤 사이다', price: 0.25, desc: '목마름 +40', t: 40 }
    ],
    burger: [
      { id: 'bset', name: '🍔 버거 세트', price: 0.9, desc: '배고픔 +55 · 목마름 +30', h: 55, t: 30 }
    ],
    coffee2: [
      { id: 'coffee', name: '🧊 아이스 아메리카노', price: 0.45, desc: '목마름 +40 · 오늘 판정 +2초', t: 40, daily: true },
      { id: 'croissant', name: '🥐 크루아상', price: 0.4, desc: '배고픔 +20', h: 20 }
    ],
    bubble: [
      { id: 'boba', name: '🧋 흑당 버블티', price: 0.5, desc: '목마름 +50 · 배고픔 +10', t: 50, h: 10 }
    ],
    gym: [
      { id: 'gymday', name: '🏃 1일 이용권', price: 1, desc: '몸 풀기. 오늘 이동 속도 ×1.2', daily: true },
      { id: 'gympass', name: '💪 1년 회원권', price: 30, desc: '꾸준한 운동. 이동 속도 영구 ×1.1', once: true },
      { id: 'sports', name: '🥤 이온음료', price: 0.2, desc: '목마름 +45', t: 45 }
    ],
    pharm: [
      { id: 'vitamin', name: '💊 비타민', price: 0.8, desc: '오늘 판정 제한시간 +1초', daily: true },
      { id: 'pas', name: '🩹 근육 파스', price: 0.5, desc: '오늘 이동 속도 ×1.1', daily: true }
    ]
  };
  // ---------- 하늘타워: 150m 고층빌딩, 엘리베이터로 옥상 전망대 ----------
  const TOWER = { x0: 203, x1: 227, z0: 158, z1: 182, h: 150 };
  const roofBoxes = [];
  function buildTower() {
    const T = TOWER, cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2, W = T.x1 - T.x0, D = T.z1 - T.z0;
    const gt = canvasTex(64, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#5b8bc4'); g.addColorStop(1, '#2c4f7c'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#cbd5e1'; x.fillRect(0, 0, w, 4); x.fillRect(0, 0, 3, h); }, true);
    gt.repeat.set(W / 3, (T.h - 6) / 3.2);
    W3.towerM = M(0xffffff, 0.15, { metalness: 0.6, map: gt, emissive: 0xffe2a8, emissiveIntensity: 0 });
    box(W, T.h - 6, D, W3.towerM, cx, 6 + (T.h - 6) / 2, cz);
    // 위로 갈수록 살짝 좁아지는 꼭대기 + 첨탑
    box(W + 0.6, 1.2, D + 0.6, M(0xe2e8f0, 0.4, { metalness: 0.5 }), cx, T.h + 0.6 - 1.2, cz);
    box(0.5, 24, 0.5, M(0xe2e8f0, 0.3, { metalness: 0.7 }), cx + W / 2 - 3, T.h + 12, cz + D / 2 - 3);
    W3.towerTip = glow(cx + W / 2 - 3, T.h + 24.5, cz + D / 2 - 3, 6, 0xff3b3b); W3.towerTip.material.opacity = 0.9;
    // 옥상: 바닥, 유리 난간, 헬기장, 망원경, 벤치, 엘리베이터 기계실
    const y0 = T.h;
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M(0x9ca3af, 0.8)); fl.rotation.x = -Math.PI / 2; fl.position.set(cx, y0 + 0.02, cz); scene.add(fl);
    const hp = new THREE.Mesh(new THREE.RingGeometry(4, 4.6, 32), new THREE.MeshBasicMaterial({ color: 0xfacc15 })); hp.rotation.x = -Math.PI / 2; hp.position.set(cx + 3, y0 + 0.04, cz + 3); scene.add(hp);
    const hT = canvasTex(128, 128, (x, w) => { x.fillStyle = '#facc15'; x.font = 'bold 100px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', w / 2, w / 2 + 6); });
    const hm = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: hT, transparent: true })); hm.rotation.x = -Math.PI / 2; hm.position.set(cx + 3, y0 + 0.05, cz + 3); scene.add(hm);
    const glassR = M(0xbfdbfe, 0.05, { transparent: true, opacity: 0.35, metalness: 0.5 });
    for (const [w, d, x, z] of [[W, 0.1, cx, T.z0 + 0.3], [W, 0.1, cx, T.z1 - 0.3], [0.1, D, T.x0 + 0.3, cz], [0.1, D, T.x1 - 0.3, cz]]) { box(w, 1.2, d, glassR, x, y0 + 0.6, z); box(w + 0.05, 0.08, d + 0.05, M(0xe5e7eb, 0.3, { metalness: 0.7 }), x, y0 + 1.22, z); }
    const ex = cx - 6, ez = cz - 6;
    box(5, 3.2, 4, M(0x475569, 0.6), ex, y0 + 1.6, ez); roofBoxes.push({ x0: ex - 2.5, x1: ex + 2.5, z0: ez - 2, z1: ez + 2 });
    box(2.2, 2.6, 0.1, M(0xcbd5e1, 0.2, { metalness: 0.8 }), ex, y0 + 1.3, ez + 2.02);
    W3.elevRoof = { x: ex, z: ez + 3.2 };
    for (const [x, z, a] of [[T.x0 + 2, cz + 6, -Math.PI / 2], [cx + 4, T.z0 + 2, Math.PI], [T.x1 - 2, cz - 6, Math.PI / 2]]) {
      const g = new THREE.Group(); g.position.set(x, y0, z); g.rotation.y = a; scene.add(g);
      box(0.15, 1.1, 0.15, M(0x374151, 0.5), 0, 0.55, 0, g); const sc = box(0.25, 0.25, 0.8, M(0x1f2937, 0.4, { metalness: 0.6 }), 0, 1.25, 0.1, g); sc.rotation.x = -0.25;
      roofBoxes.push({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 });
    }
    for (const [x, z] of [[cx - 7, cz + 7], [cx + 8, cz - 8]]) { box(2, 0.45, 0.6, M(0x8b5a2b, 0.7), x, y0 + 0.45, z); roofBoxes.push({ x0: x - 1, x1: x + 1, z0: z - 0.3, z1: z + 0.3 }); }
    // 아래쪽 2층부터 위까지는 막는다 (로비는 상점 벽이 막음)
    W3.towerLobby = { x: cx, z: cz };
  }
  function openElevator(onRoof) {
    clearKeys();
    const go = up => startFade(() => {
      if (up) { L.onRoof = true; P.fy = TOWER.h; P.x = W3.elevRoof.x; P.z = W3.elevRoof.z; P.yaw = Math.PI * 0.75; toast = { text: '🏙 하늘타워 옥상 전망대 · 50층 150m', t: 0 }; }
      else { L.onRoof = false; P.fy = 0; P.x = W3.elevLobby.x; P.z = W3.elevLobby.z - 1.2; P.yaw = -Math.PI / 2; toast = { text: '🏙 1층 로비', t: 0 }; }
      P.pitch = 0; fade = { t: 1, back: true };
    }, up ? '🛗  띵동… 50층' : '🛗  띵동… 1층');
    showCard('🛗 하늘타워 엘리베이터', onRoof ? '1층 로비로 내려갈까요?' : '옥상 전망대(50층, 150m)로 올라갈까요?\n도시 전체와 경기장들이 한눈에 보입니다.', onRoof ? [['⬇ 1층 로비', () => go(false)], ['그대로 있기', () => {}]] : [['⬆ 옥상 전망대', () => go(true)], ['그대로 있기', () => {}]]);
  }

  // ---------- 지하철: 역 다섯 곳, 지하 승강장, 열차 ----------
  const STATIONS = [
    { id: 'home', name: '집앞역', x: 28, z: 12 },
    { id: 'arena', name: '아레나역', x: 78, z: 139 },
    { id: 'down', name: '시내역', x: 150, z: 113 },
    { id: 'mart', name: '마트역', x: 186, z: -50 },
    { id: 'stad', name: '스타디움역', x: 405, z: 257 }
  ];
  const SX = -2600, RIDE_Z = 70;
  function buildMetro() {
    // 거리의 역 입구: 유리 지붕, 내려가는 계단, 🚇 간판
    for (const st of STATIONS) {
      const [d, i, rd] = ROADS.map(r => [...nearOn(r, st.x, st.z), r]).sort((a, b) => a[0] - b[0])[0];
      const p = rd.pts[i], ax = p.x - st.x, az = p.z - st.z, al = Math.hypot(ax, az) || 1;
      st.face = [ax / al, az / al]; st.yaw = Math.atan2(st.face[0], st.face[1]);
      const g = new THREE.Group(); g.position.set(st.x, 0, st.z); g.rotation.y = st.yaw; scene.add(g);
      box(3.2, 0.12, 5, M(0x16a34a, 0.4), 0, 2.7, 0, g);
      box(3.2, 2.6, 0.1, M(0x93c5fd, 0.1, { transparent: true, opacity: 0.35 }), 0, 1.3, -2.5, g);
      for (const sx of [-1.55, 1.55]) { box(0.1, 2.6, 5, M(0x93c5fd, 0.1, { transparent: true, opacity: 0.35 }), sx, 1.3, 0, g); box(0.12, 2.7, 0.12, M(0x334155, 0.4), sx, 1.35, 2.45, g); }
      box(2.8, 0.06, 4.6, M(0x0b0f17, 0.9), 0, 0.03, -0.1, g);
      for (let k = 0; k < 6; k++) box(2.6, 0.08, 0.35, M(0x6b7280, 0.6), 0, 0.06 - k * 0.0, 1.6 - k * 0.65, g).scale.set(1, 1, 1);
      const sT = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#0b3d91'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🚇 ' + st.name, w / 2, h / 2 - 12); x.font = '22px sans-serif'; x.fillStyle = '#facc15'; x.fillText('지하철 1호선', w / 2, h / 2 + 30); });
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4), new THREE.MeshBasicMaterial({ map: sT, toneMapped: false, side: THREE.DoubleSide })); sg.position.set(0, 3.5, 2.4); g.add(sg);
      const c = Math.cos(st.yaw), s2 = Math.sin(st.yaw);
      // 옆과 뒤는 막고, 길 쪽(계단 입구)만 열어 둔다
      const bw = Math.abs(c) * 3.2 + Math.abs(s2) * 5, bd = Math.abs(s2) * 3.2 + Math.abs(c) * 5;
      block(st.x - bw / 2, st.x + bw / 2, st.z - bd / 2, st.z + bd / 2, true, true);
      st.door = { x: st.x + st.face[0] * 3.4, z: st.z + st.face[1] * 3.4 };
    }
    // 지하 승강장 (멀리 따로 지음, 벽으로 막혀 있음)
    const H = 4.2;
    const tile = canvasTex(64, 64, (x, w) => { x.fillStyle = '#d6d3d1'; x.fillRect(0, 0, w, w); x.strokeStyle = '#a8a29e'; x.lineWidth = 2; x.strokeRect(0, 0, w, w); }, true); tile.repeat.set(35, 6);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(70, 12), M(0xffffff, 0.6, { map: tile })); fl.rotation.x = -Math.PI / 2; fl.position.set(SX, 0.01, 0); scene.add(fl);
    box(70, 0.06, 0.3, M(0xfacc15, 0.5), SX, 0.03, 5.6);
    box(70, 1.2, 6, M(0x27272a, 0.9), SX, -0.6, 9); // 선로 바닥 (승강장보다 낮게)
    for (const z of [7.8, 10.2]) box(70, 0.12, 0.12, M(0x9ca3af, 0.3, { metalness: 0.8 }), SX, 0.06, z);
    const ce = new THREE.Mesh(new THREE.PlaneGeometry(70, 18), M(0x3f3f46, 0.9)); ce.rotation.x = Math.PI / 2; ce.position.set(SX, H, 3); scene.add(ce);
    const wallM = M(0xe7e5e4, 0.8);
    box(70, H, 0.3, wallM, SX, H / 2, -6); block(SX - 35, SX + 35, -6.3, -5.85);
    box(70, H, 0.3, M(0x52525b, 0.9), SX, H / 2, 12);
    for (const x of [-35, 35]) { box(0.3, H, 18, wallM, SX + x, H / 2, 3); block(SX + x - 0.2, SX + x + 0.2, -6, 12); }
    block(SX - 35, SX + 35, 5.85, 12.5); // 선로로는 못 내려간다
    for (let x = -28; x <= 28; x += 8) { box(0.6, H, 0.6, M(0xa8a29e, 0.6), SX + x, H / 2, 2); block(SX + x - 0.3, SX + x + 0.3, 1.7, 2.3); }
    for (let x = -30; x <= 30; x += 6) box(1.6, 0.06, 0.3, M(0xffffff, 0.3, { emissive: 0xffffff, emissiveIntensity: 1 }), SX + x, H - 0.05, 2);
    W3.metroLight = new THREE.PointLight(0xffffff, 0, 60, 1.2); W3.metroLight.position.set(SX, 3.6, 3); scene.add(W3.metroLight);
    W3.stationT = canvasTex(1024, 192, () => {});
    for (const x of [-16, 16]) { const sg = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.9), new THREE.MeshBasicMaterial({ map: W3.stationT, toneMapped: false })); sg.position.set(SX + x, 2.6, -5.84); scene.add(sg); }
    // 계단(올라가는 곳)
    for (let k = 0; k < 8; k++) box(3, 0.25, 0.4, M(0x78716c, 0.6), SX - 30, 0.12 + k * 0.25, -5.6 + k * 0.0);
    box(3.2, 3, 0.2, M(0x0b3d91, 0.5), SX - 30, 2.6, -5.7);
    W3.metroStairs = { x: SX - 30, z: -3.8 };
    // 열차 (3량): 은색 몸통, 파란 띠, 창문, 문
    const tr = new THREE.Group(); scene.add(tr); W3.train = tr;
    for (let k = 0; k < 3; k++) {
      const cx = (k - 1) * 18.6;
      box(18, 3.1, 3, M(0xd1d5db, 0.3, { metalness: 0.6 }), cx, 1.15, 0, tr);
      box(18.02, 0.35, 3.02, M(0x1d4ed8, 0.4), cx, 0.55, 0, tr);
      for (let wx = -7.5; wx <= 7.5; wx += 2.5) box(1.6, 0.9, 3.04, M(0x0f172a, 0.2, { emissive: 0xfff3c4, emissiveIntensity: 0.25 }), cx + wx, 1.75, 0, tr);
      for (const dx of [-5, 0, 5]) box(1.3, 2.2, 3.06, M(0x94a3b8, 0.3, { metalness: 0.6 }), cx + dx, 1.0, 0, tr);
    }
    tr.position.set(SX - 200, 0, 9);
    W3.trainState = { x: -200, mode: 'gone', t: 0 };
    // 달리는 열차 안 (승강장과 떨어진 곳)
    const R = { x: SX, z: RIDE_Z };
    const rf = new THREE.Mesh(new THREE.PlaneGeometry(18, 3), M(0x9ca3af, 0.7)); rf.rotation.x = -Math.PI / 2; rf.position.set(R.x, 0.01, R.z); scene.add(rf);
    const rc = new THREE.Mesh(new THREE.PlaneGeometry(18, 3), M(0xf1f5f9, 0.8)); rc.rotation.x = Math.PI / 2; rc.position.set(R.x, 2.4, R.z); scene.add(rc);
    for (const sd of [-1, 1]) {
      box(18, 0.75, 0.2, M(0xe2e8f0, 0.6), R.x, 0.38, R.z + sd * 1.5); box(18, 0.55, 0.2, M(0xe2e8f0, 0.6), R.x, 2.1, R.z + sd * 1.5);
      box(18, 1.05, 0.05, M(0x93c5fd, 0.05, { transparent: true, opacity: 0.25 }), R.x, 1.28, R.z + sd * 1.5);
      box(16, 0.45, 0.6, M(0x2563eb, 0.6), R.x, 0.45, R.z + sd * 1.15); // 긴 의자
      block(R.x - 9, R.x + 9, R.z + sd * 1.5 - 0.15, R.z + sd * 1.5 + 0.15); block(R.x - 8, R.x + 8, R.z + sd * 1.15 - 0.3, R.z + sd * 1.15 + 0.3);
    }
    for (const x of [-9, 9]) { box(0.2, 2.4, 3, M(0xcbd5e1, 0.5), R.x + x, 1.2, R.z); block(R.x + x - 0.1, R.x + x + 0.1, R.z - 1.5, R.z + 1.5); }
    for (let x = -6; x <= 6; x += 3) box(0.05, 2.4, 0.05, M(0xd4d4d8, 0.2, { metalness: 0.8 }), R.x + x, 1.2, R.z);
    box(17, 0.04, 0.25, M(0xffffff, 0.3, { emissive: 0xffffff, emissiveIntensity: 1 }), R.x, 2.38, R.z);
    W3.rideLight = new THREE.PointLight(0xffffff, 0, 14, 1.2); W3.rideLight.position.set(R.x, 2.1, R.z); scene.add(W3.rideLight);
    // 터널 벽과 지나가는 불빛
    box(60, 4, 0.3, M(0x1c1917, 1), R.x, 1.5, R.z + 3.5); box(60, 4, 0.3, M(0x1c1917, 1), R.x, 1.5, R.z - 3.5);
    W3.tunnelLights = [];
    for (let i = 0; i < 14; i++) for (const sd of [-1, 1]) { const b = box(0.8, 0.12, 0.1, M(0xffffff, 0.3, { emissive: 0xfff1c1, emissiveIntensity: 1.5 }), R.x - 30 + i * 4.3, 1.6, R.z + sd * 3.3); W3.tunnelLights.push(b); }
  }
  function drawStation(name, next) {
    const c = W3.stationT.canvas, x = c.getContext('2d'), w = c.width, h = c.height;
    x.fillStyle = '#0b3d91'; x.fillRect(0, 0, w, h); x.fillStyle = '#facc15'; x.fillRect(0, h - 18, w, 18);
    x.fillStyle = '#fff'; x.font = 'bold 92px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, w / 2, h * 0.42);
    x.font = '30px sans-serif'; x.fillText('지하철 1호선 · ' + next, w / 2, h * 0.8); W3.stationT.needsUpdate = true;
  }
  function enterMetro(st) {
    startFade(() => {
      L.stage = 'subway'; L.station = st; P.fy = 0; P.x = W3.metroStairs.x + 1.5; P.z = W3.metroStairs.z + 1; P.yaw = Math.PI / 2; P.pitch = 0;
      drawStation(st.name, '열차가 곧 들어옵니다'); W3.trainState = { x: -200, mode: 'in', t: 0 }; W3.metroLight.intensity = 1.2;
      fade = { t: 1, back: true }; toast = { text: `🚇 ${st.name} 승강장 · 열차가 들어오면 E`, t: 0 };
    }, '🚶 계단을 내려가는 중…');
  }
  function exitMetro(st) {
    startFade(() => {
      L.stage = 'out'; W3.metroLight.intensity = 0; W3.rideLight.intensity = 0;
      P.fy = 0; P.x = st.door.x; P.z = st.door.z; P.yaw = Math.atan2(st.face[0], st.face[1]); P.pitch = 0;
      pushOut(P, 0.3, walkBoxes);
      fade = { t: 1, back: true }; toast = { text: `🚇 ${st.name} 출구`, t: 0 };
    });
  }
  function boardTrain() {
    clearKeys();
    const here = L.station, btns = [['안 탈래요', () => {}]];
    for (const st of STATIONS) if (st !== here) btns.push([`${st.name} (1,400원)`, () => {
      STORY.earn('지하철 요금', -0.14);
      startFade(() => {
        L.stage = 'train'; L.ride = { to: st, t: 0, dur: 7 + Math.abs(STATIONS.indexOf(st) - STATIONS.indexOf(here)) * 1.5 };
        P.x = SX - 2; P.z = RIDE_Z; P.yaw = Math.PI / 2; P.pitch = 0; W3.rideLight.intensity = 1; W3.metroLight.intensity = 0;
        fade = { t: 1, back: true }; toast = { text: `🚇 이번 열차는 ${st.name}까지 갑니다`, t: 0 };
      });
    }]);
    showCard(`🚇 ${here.name} · 어디로 갈까요?`, '노선: ' + STATIONS.map(s => s === here ? `[${s.name}]` : s.name).join(' ─ ') + `\n\n요금 1,400원 · 💰 ${fmtMoney(STORY.money)}`, btns);
  }
  function stepMetro(dt) {
    if (L.stage === 'subway') {
      const T = W3.trainState; T.t += dt;
      if (T.mode === 'in') { T.x = -200 + 200 * (1 - Math.pow(1 - Math.min(1, T.t / 5), 3)); if (T.t >= 5) { T.mode = 'wait'; T.t = 0; drawStation(L.station.name, '열차가 도착했습니다 · 타려면 E'); } }
      else if (T.mode === 'wait') { if (T.t > 20) { T.mode = 'out'; T.t = 0; } }
      else if (T.mode === 'out') { T.x = 200 * Math.pow(Math.min(1, T.t / 5), 2); if (T.t >= 5) { T.mode = 'gone'; T.t = 0; drawStation(L.station.name, '다음 열차를 기다리는 중'); } }
      else if (T.mode === 'gone' && T.t > 4) { T.mode = 'in'; T.t = 0; T.x = -200; drawStation(L.station.name, '열차가 곧 들어옵니다'); }
      W3.train.position.x = SX + T.x;
    } else if (L.stage === 'train') {
      const R = L.ride; R.t += dt;
      const v = 24 * Math.min(1, R.t / 1.5, Math.max(0, (R.dur - R.t) / 1.5));
      for (const b of W3.tunnelLights) { b.position.x -= v * dt; if (b.position.x < SX - 30) b.position.x += 60; }
      if (R.t >= R.dur && !R.done) { R.done = true; toast = { text: `🚇 ${R.to.name}입니다. 내리실 문은 오른쪽입니다`, t: 0 }; L.station = R.to; exitMetro(R.to); }
    }
  }

  // ---------- 배고픔·목마름, 앉아서 먹기 ----------
  function eat(h, t) {
    STORY.hunger = clamp(STORY.hunger + h, 0, 100); STORY.thirst = clamp(STORY.thirst + t, 0, 100); STORY.save();
    SFX.init && SFX.door && 0;
  }
  let lastWarn = '';
  function stepNeeds(dt) {
    const run = L.mode === 'walk' && keys.run && (keys.f || keys.b || keys.l || keys.r) ? 1.8 : 1;
    STORY.hunger = Math.max(0, STORY.hunger - dt * 0.22 * run);
    STORY.thirst = Math.max(0, STORY.thirst - dt * 0.32 * run);
    const w = STORY.hunger < 15 ? '😵 너무 배고프다! 걸음이 느려지고 판단이 흐려진다' : STORY.thirst < 15 ? '😵 목이 너무 마르다! 걸음이 느려지고 판단이 흐려진다' : STORY.hunger < 30 ? '🍚 배가 고프다… 식당에 가 볼까' : STORY.thirst < 30 ? '💧 목이 마르다… 물이라도 마시자' : '';
    if (w && w !== lastWarn) toast = { text: w, t: 0 };
    lastWarn = w;
  }
  function sitDown(seat) {
    const o = L.order; if (!o) return;
    clearKeys();
    P.x = seat.x; P.z = seat.z; P.yaw = seat.yaw; P.pitch = -0.35;
    const g = new THREE.Group(); g.position.set(seat.tx + (seat.x - seat.tx) * 0.35, 0.77, seat.tz + (seat.z - seat.tz) * 0.35); scene.add(g);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.03, 16), M(0xffffff, 0.4)); g.add(plate);
    const food = new THREE.Mesh(o.h >= o.t ? new THREE.SphereGeometry(0.13, 12, 8) : new THREE.CylinderGeometry(0.06, 0.05, 0.2, 12), M(o.h >= o.t ? 0xc2410c : 0x92400e, 0.6)); food.position.y = o.h >= o.t ? 0.06 : 0.12; if (o.h >= o.t) food.scale.y = 0.55; g.add(food);
    if (o.t > 0 && o.h > 0) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.14, 10), M(0x60a5fa, 0.2, { transparent: true, opacity: 0.7 })); cup.position.set(0.22, 0.08, 0); g.add(cup); }
    L.sit = { t: 0, dur: 4.5, g, food, o };
    toast = { text: `🍽 ${o.name} 먹는 중…`, t: 0 };
  }
  function stepSit(dt) {
    const S2 = L.sit; S2.t += dt; P.eye = 1.15;
    S2.food.scale.setScalar(Math.max(0.05, 1 - S2.t / S2.dur)); if (S2.o.h >= S2.o.t) S2.food.scale.y *= 0.55;
    if (S2.t >= S2.dur) {
      eat(S2.o.h, S2.o.t); scene.remove(S2.g);
      toast = { text: `😋 잘 먹었다! 배부름 ${Math.round(STORY.hunger)} · 수분 ${Math.round(STORY.thirst)}`, t: 0 };
      L.order = null; L.sit = null; P.eye = 1.65; P.pitch = 0;
    }
  }
  function openShop(id) {
    clearKeys();
    const S = SHOPS[id];
    if (id === 'bank') return openBank();
    if (id === 'tower') return;
    const owned = g => (g.once && STORY.perks[g.id]) || (g.daily && !g.h && !g.t && STORY.buff[g.id]);
    const lines = GOODS[id].map(g => `${owned(g) ? '✔' : '·'} ${g.name}  ${fmtMoney(g.price)} — ${g.desc}`).join('\n');
    const btns = GOODS[id].filter(g => !owned(g)).map(g => [`${g.name} ${fmtMoney(g.price)}`, () => buy(id, g)]);
    btns.unshift(['나가기', () => {}]);
    const note = S.food ? `\n\n🍽 주문하면 빈 자리에 앉아서(E) 먹습니다.${L.order ? `\n(주문한 ${L.order.name} 이(가) 나와 있어요)` : ''}` : '';
    showCard(`${S.icon} ${S.name}`, `💰 재산 ${fmtMoney(STORY.money)}   🍚 배부름 ${Math.round(STORY.hunger)}   💧 수분 ${Math.round(STORY.thirst)}\n\n${lines}${note}`, btns);
  }
  function openBank() {
    const sv = STORY.savings || 0;
    const btns = [['나가기', () => {}]];
    for (const a of [100, 500, 1000]) if (STORY.money >= a) btns.push([`${a}만원 맡기기`, () => { STORY.money = Math.round((STORY.money - a) * 100) / 100; STORY.savings = sv + a; STORY.save(); toast = { text: `🏦 ${a}만원 예금`, t: 0 }; openBank(); }]);
    if (sv > 0) btns.push([`전부 찾기 (${fmtMoney(sv)})`, () => { STORY.money = Math.round((STORY.money + sv) * 100) / 100; STORY.savings = 0; STORY.save(); toast = { text: '🏦 예금을 모두 찾았다', t: 0 }; openBank(); }]);
    showCard('🏦 새싹은행', `💰 지갑 ${fmtMoney(STORY.money)}\n🏦 예금 ${fmtMoney(sv)}\n\n예금은 하루가 지날 때마다 0.3% 이자가 붙습니다.\n(예금한 돈은 쓸 수 없지만, 승부조작 벌금으로 몰수되지도 않습니다)`, btns);
  }
  function buy(shop, g) {
    if (STORY.money < g.price) { toast = { text: '돈이 모자라요', t: 0 }; return; }
    STORY.earn(g.name.replace(/^\S+\s/, '') + ' 구입', -g.price);
    SFX.door();
    let msg = `${g.name} 구입!`;
    if (g.once) STORY.perks[g.id] = true;
    if (g.daily) STORY.buff[g.id] = true;
    if (g.buff) STORY.buff[g.buff] = true;
    if (g.id === 'water6') STORY.perks.water = (STORY.perks.water || 0) + 6;
    if (g.h || g.t) {
      if (SHOPS[shop].food) { L.order = { name: g.name, h: g.h || 0, t: g.t || 0, shop }; STORY.save(); $('storyCard').classList.add('hidden'); toast = { text: `🍽 ${g.name} 나왔어요 · 빈 자리에 앉아서 E`, t: 0 }; return; }
      eat(g.h || 0, g.t || 0); msg = `${g.name} 냠냠! 바로 먹었다`;
    }
    if (g.id === 'grocery') STORY.perks.grocery = (STORY.perks.grocery || 0) + 5;
    if (g.id === 'ramen') STORY.perks.ramen = (STORY.perks.ramen || 0) + 3;
    if (g.id === 'lotto' || g.id === 'raffle') {
      if (Math.random() < 0.1) { STORY.earn(g.id === 'lotto' ? '복권 당첨' : '경품 당첨', 100); msg = '🎉 당첨! +100만원'; } else msg = '꽝… 다음 기회에';
    }
    STORY.save();
    if (g.id === 'paper') {
      const sp = SPORTS[STORY.sportOf(STORY.day)];
      showCard('📰 오늘의 스포츠신문', `[프리뷰] ${STORY.VENUE[sp.id]}에서 ${sp.teams[0]}와 ${sp.teams[1]}가 맞붙는다.\n\n${{ soccer: '전·후반 사이 하프타임이 있다. 문전 경합과 오프사이드가 승부를 가를 전망.', basketball: '4쿼터 경기. 연속 실점한 팀은 작전타임을 부를 것으로 보인다.', volleyball: '네트 앞 블로킹 싸움이 관건. 연속 실점 시 작전타임 예상.', badminton: '11점에서 인터벌이 있다. 셔틀콕 인·아웃 판정에 시선이 쏠린다.', tabletennis: '빠른 랠리 속 엣지볼 판정이 변수.', baseball: '스트라이크 존 판정이 승부처가 될 전망.' }[sp.id]}\n\n기자 한마디: "심판이 흔들리면 경기가 흔들린다."`, [['계속 쇼핑', () => openShop(shop)]]);
      return;
    }
    toast = { text: msg, t: 0 };
    openShop(shop);
  }

  // ---------- 사람들 ----------
  const PEOPLE = [];
  const SHIRTS = [0xef4444, 0x3b82f6, 0x22c55e, 0xfacc15, 0xf8fafc, 0x111827, 0xa855f7, 0xf97316, 0x14b8a6, 0xec4899, 0x6b7280];
  const PANTS = [0x1e3a8a, 0x111827, 0x374151, 0x78716c, 0x1f2937, 0x292524];
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function person(shirt) {
    const f = new FIG.Figure({ shirt: shirt == null ? pick(SHIRTS) : shirt, shorts: pick(PANTS), pants: true, socks: 0x222222, shoe: pick([0x161616, 0xf5f5f5, 0x7c2d12]) });
    f.group.traverse(o => { o.castShadow = false; o.receiveShadow = false; });
    scene.add(f.group);
    return f;
  }
  function buildPeople() {
    PEOPLE.length = 0;
    // 인도를 걷는 사람
    for (let i = 0; i < 64; i++) PEOPLE.push({ kind: 'walk', rd: ROADS[i % 3 === 2 ? ROADS.length - 1 : i % 5 === 1 ? 1 + i % 3 : 0], s: 0, dir: Math.random() < 0.5 ? 1 : -1, side: Math.random() < 0.5 ? 1 : -1, j: Math.random() * 0.8 - 0.4, v: 1.0 + Math.random() * 0.6, ph: Math.random() * 6, f: person() });
    for (const p of PEOPLE) if (p.kind === 'walk') p.s = 6 + Math.random() * (p.rd.len - 12);
    // 버스 기다리는 사람
    for (const [x, z, yaw] of TR.busStops || []) for (let k = 0; k < 2; k++) PEOPLE.push({ kind: 'stand', x: x + (k - 0.5) * 1.1, z, yaw, ph: Math.random() * 6, f: person() });
    // 경기장으로 가는 팬 (팀 색 옷)
    for (let i = 0; i < 28; i++) { const p = { kind: 'fan', ph: Math.random() * 6, v: 1.2 + Math.random() * 0.5, f: person(i % 2 ? 0x2563eb : 0xdc2626) }; resetFan(p, Math.random()); PEOPLE.push(p); }
    // 입구 앞에 모여 응원하는 팬
    for (let i = 0; i < 12; i++) { const side = i % 2 ? 1 : -1; PEOPLE.push({ kind: 'cheer', side, ra: Math.random(), rb: Math.random(), x: 0, z: 0, yaw: 0, ph: Math.random() * 6, f: person(side > 0 ? 0x2563eb : 0xdc2626) }); }
    // 경기장 안 복도: 매점 직원, 오가는 팬
    for (const q of PEOPLE_EXTRA) PEOPLE.push({ kind: 'stand', x: q.x, z: q.z, yaw: q.yaw, ph: 0, f: person(q.shirt) });
    for (let i = 0; i < 16; i++) { const a = [HX + 7 + Math.random() * 30, -5 + Math.random() * 9], b = [HX + 7 + Math.random() * 30, -5 + Math.random() * 9]; PEOPLE.push({ kind: 'hall', a, b, t: Math.random(), len: Math.hypot(b[0] - a[0], b[1] - a[1]), v: 1.0 + Math.random() * 0.5, ph: Math.random() * 6, f: person(i % 3 === 0 ? 0x2563eb : i % 3 === 1 ? 0xdc2626 : null) }); }
    // 편의점·마트 손님
    for (const id in SHOPS) for (const [a, b] of SHOPS[id].shoppers) PEOPLE.push({ kind: 'hall', a, b, t: Math.random(), len: Math.hypot(b[0] - a[0], b[1] - a[1]), v: 0.6 + Math.random() * 0.4, ph: Math.random() * 6, f: person() });
    // 집 앞 동네 사람
    PEOPLE.push({ kind: 'stand', x: -30, z: 8, yaw: 0.4, ph: 0, f: person() });
    PEOPLE.push({ kind: 'stand', x: 38, z: 9, yaw: -0.3, ph: 1, f: person() });
  }
  // 오늘 경기장 입구 앞 응원단과 팬들
  function placeFans() {
    const V = VEN, al = [-V.out[1], V.out[0]];
    for (const p of PEOPLE) {
      if (p.kind === 'fan') resetFan(p, Math.random());
      if (p.kind !== 'cheer') continue;
      const o = 3 + p.ra * 4, a = p.side * (6 + p.rb * 6);
      p.x = V.gate.x + V.out[0] * o + al[0] * a; p.z = V.gate.z + V.out[1] * o + al[1] * a;
      p.yaw = Math.atan2(V.gate.x - p.x, V.gate.z - p.z);
    }
  }
  function resetFan(p, k) {
    // 주차장 어딘가 ↔ 입구. 아침엔 입구로, 밤엔 주차장으로 걸어간다
    const [x0, x1, z0, z1] = VEN.lot, al = [-VEN.out[1], VEN.out[0]], j = (Math.random() - 0.5) * 8;
    const lot = [x0 + 2 + Math.random() * (x1 - x0 - 4), z0 + 2 + Math.random() * (z1 - z0 - 4)], gate = [VEN.gate.x + VEN.out[0] * 1.5 + al[0] * j, VEN.gate.z + VEN.out[1] * 1.5 + al[1] * j];
    const toGate = L.phase !== 'night';
    p.a = toGate ? lot : gate; p.b = toGate ? gate : lot; p.t = k || 0;
    p.len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
  }
  function stepPeople(dt, cx, cz) {
    for (const p of PEOPLE) {
      let x, z, yaw, moving = false;
      if (p.kind === 'walk') {
        p.s += p.v * dt * p.dir;
        if (p.s > p.rd.len - 5 || p.s < 5 || Math.random() < dt * 0.01) p.dir *= -1;
        const r = roadAt(p.s, p.side * (p.rd.half + 1.25 + p.j), p.rd); x = r[0]; z = r[1]; yaw = Math.atan2(r[2] * p.dir, r[3] * p.dir); moving = true;
      } else if (p.kind === 'hall') {
        p.t += p.v * dt / Math.max(1, p.len);
        if (p.t >= 1) { const tmp = p.a; p.a = p.b; p.b = tmp; p.t = 0; }
        x = p.a[0] + (p.b[0] - p.a[0]) * p.t; z = p.a[1] + (p.b[1] - p.a[1]) * p.t; yaw = Math.atan2(p.b[0] - p.a[0], p.b[1] - p.a[1]); moving = true;
      } else if (p.kind === 'fan') {
        p.t += p.v * dt / Math.max(1, p.len);
        if (p.t >= 1) resetFan(p, 0);
        x = p.a[0] + (p.b[0] - p.a[0]) * p.t; z = p.a[1] + (p.b[1] - p.a[1]) * p.t; yaw = Math.atan2(p.b[0] - p.a[0], p.b[1] - p.a[1]); moving = true;
      } else { x = p.x; z = p.z; yaw = p.yaw; }
      p.x = x; p.z = z;
      const d = Math.hypot(x - cx, z - cz), vis = d < 95;
      p.f.group.visible = vis;
      if (!vis) continue;
      p.f.group.position.set(x, 0, z); p.f.group.rotation.y = yaw;
      if (moving) { p.ph += dt * (p.v || 1.3) * 4.2; p.f.pose(FIG.rig({ phase: p.ph, k: 0.32 }), 0); }
      else if (p.kind === 'cheer') { p.ph += dt * 5; p.f.pose(FIG.rig({ jump: Math.max(0, Math.sin(p.ph)) * 0.12, armL: [0.12, 0.52, 0.12], armR: [-0.12, 0.52, 0.12] }), 0); }
      else if (!p.posed) { p.f.pose(FIG.rig({}), 0); p.posed = true; }
    }
  }
  function hitPeople(o, r) {
    for (const p of PEOPLE) {
      if (!p.f.group.visible) continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), rr = r + 0.3;
      if (d < rr && d > 1e-4) { o.x += dx / d * (rr - d); o.z += dz / d * (rr - d); }
    }
  }

  // ---------- 경기장 안 (복도 → 심판실 → 선수 입장 터널) ----------
  // 마을과 멀리 떨어진 곳(x = -1500)에 따로 짓는다. 벽과 천장으로 막혀 있어 바깥은 보이지 않는다.
  const HX = -1500;
  const LOCKER = { x: HX + 53.5, z: 3.2 }, TUNNEL_END = { x: HX + 48.5, z: -35 }, HALL_START = { x: HX + 3, z: 0 };
  function buildHall() {
    const H = 5, T = 0.3;
    const tileT = canvasTex(128, 128, (x, w) => { x.fillStyle = '#9ca3af'; x.fillRect(0, 0, w, w); x.strokeStyle = '#6b7280'; x.lineWidth = 3; x.strokeRect(0, 0, w, w); }, true);
    tileT.repeat.set(28, 7);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(56, 14), M(0xffffff, 0.6, { map: tileT })); fl.rotation.x = -Math.PI / 2; fl.position.set(HX + 28, 0.01, 0); scene.add(fl);
    const ce = new THREE.Mesh(new THREE.PlaneGeometry(56, 14), M(0x374151, 0.9)); ce.rotation.x = Math.PI / 2; ce.position.set(HX + 28, H, 0); scene.add(ce);
    const wallM = M(0x1e3a5f, 0.9), wall2 = M(0xe5e7eb, 0.9);
    const wall = (x0, z0, x1, z1, m, h) => {
      const w = Math.abs(x1 - x0) || T, d = Math.abs(z1 - z0) || T, hh = h || H;
      box(w, hh, d, m || wallM, HX + (x0 + x1) / 2, hh / 2, (z0 + z1) / 2);
      block(HX + (x0 + x1) / 2 - w / 2, HX + (x0 + x1) / 2 + w / 2, (z0 + z1) / 2 - d / 2, (z0 + z1) / 2 + d / 2);
    };
    wall(0, -7, 47, -7); wall(50, -7, 56, -7);         // 아래쪽 벽 (터널 입구 비움)
    wall(0, 7, 56, 7); wall(0, -7, 0, 7); wall(56, -7, 56, 7);
    wall(40, -7, 40, -1.2, wall2); wall(40, 1.2, 40, 7, wall2); // 심판실 칸막이 (문 비움)
    box(T, H - 2.4, 2.4, wall2, HX + 40, 2.4 + (H - 2.4) / 2, 0);
    // 개찰구
    for (const z of [-5, -2.6, -0.2, 2.2, 4.6]) { box(0.3, 1.0, 0.9, M(0x6b7280, 0.4, { metalness: 0.5 }), HX + 5, 0.5, z); block(HX + 4.85, HX + 5.15, z - 0.45, z + 0.45); }
    // 매점
    const stalls = [['🍗 치킨', '#dc2626'], ['🥤 음료', '#2563eb'], ['🧢 기념품', '#16a34a'], ['🌭 핫도그', '#f59e0b']];
    stalls.forEach(([name, col], i) => {
      const x = HX + 10 + i * 8;
      box(6, 1.1, 1.2, M(0xf3f4f6, 0.6), x, 0.55, 5.6); block(x - 3, x + 3, 5, 7);
      const t = canvasTex(256, 64, (c, w, h) => { c.fillStyle = col; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = 'bold 38px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, w / 2, h / 2 + 2); });
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); sg.position.set(x, 3.4, 6.84); sg.rotation.y = Math.PI; scene.add(sg);
      PEOPLE_EXTRA.push({ kind: 'stand', x, z: 6.4, yaw: Math.PI, shirt: new THREE.Color(col).getHex() });
    });
    // 벽 포스터 (오늘 팀)
    W3.posters = [];
    for (let i = 0; i < 4; i++) {
      const t = canvasTex(256, 384, () => {});
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.6), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); p.position.set(HX + 9 + i * 8, 2.4, -6.84); scene.add(p);
      W3.posters.push(t);
    }
    // 심판실: 사물함, 벤치, 전술판
    for (let i = 0; i < 8; i++) { box(0.9, 2.1, 0.55, M(i % 2 ? 0x1d4ed8 : 0x1e40af, 0.5, { metalness: 0.3 }), HX + 41.6 + i * 1.0, 1.05, 6.6); }
    block(HX + 41, HX + 49.5, 6.2, 7);
    for (let i = 0; i < 5; i++) box(0.55, 2.1, 0.9, M(0x1e40af, 0.5, { metalness: 0.3 }), HX + 55.6, 1.05, -1 + i * 1.0);
    block(HX + 55.2, HX + 56, -1.6, 3.6);
    box(4, 0.45, 0.6, M(0x8b5a2b, 0.7), HX + 47, 0.45, 2.4); block(HX + 45, HX + 49, 2.1, 2.7);
    const wb = canvasTex(256, 160, (c, w, h) => { c.fillStyle = '#f8fafc'; c.fillRect(0, 0, w, h); c.strokeStyle = '#16a34a'; c.lineWidth = 3; c.strokeRect(20, 20, w - 40, h - 40); c.beginPath(); c.moveTo(w / 2, 20); c.lineTo(w / 2, h - 20); c.stroke(); c.beginPath(); c.arc(w / 2, h / 2, 18, 0, Math.PI * 2); c.stroke(); c.fillStyle = '#111'; c.font = 'bold 16px sans-serif'; c.fillText('심판 위치 확인!', 70, 14); });
    const wbm = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.9), new THREE.MeshBasicMaterial({ map: wb })); wbm.position.set(HX + 40.2, 2.1, -4); wbm.rotation.y = Math.PI / 2; scene.add(wbm);
    // 내 사물함 (노란 표시)
    box(0.55, 2.1, 0.9, M(0xfacc15, 0.4, { emissive: 0xfacc15, emissiveIntensity: 0.25 }), HX + 55.6, 1.05, 4.2); block(HX + 55.2, HX + 56, 3.7, 4.7);
    // 터널
    const tw = M(0x111827, 0.9);
    box(T, 3.4, 30, tw, HX + 47, 1.7, -22); block(HX + 46.85, HX + 47.15, -37, -7);
    box(T, 3.4, 30, tw, HX + 50, 1.7, -22); block(HX + 49.85, HX + 50.15, -37, -7);
    box(3.3, T, 30, tw, HX + 48.5, 3.4, -22);
    const tf = new THREE.Mesh(new THREE.PlaneGeometry(3, 30), M(0x14532d, 0.9)); tf.rotation.x = -Math.PI / 2; tf.position.set(HX + 48.5, 0.012, -22); scene.add(tf);
    const light = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.4), new THREE.MeshBasicMaterial({ color: 0xffffff })); light.position.set(HX + 48.5, 1.7, -37); scene.add(light);
    block(HX + 46, HX + 51, -38, -37.2);
    const tsign = canvasTex(256, 48, (c, w, h) => { c.fillStyle = '#111827'; c.fillRect(0, 0, w, h); c.fillStyle = '#facc15'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('▼ 경기장 입장 ▼', w / 2, h / 2); });
    const ts = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.55), new THREE.MeshBasicMaterial({ map: tsign, toneMapped: false })); ts.position.set(HX + 48.5, 3.75, -7.05); ts.rotation.y = Math.PI; scene.add(ts);
    // 조명
    for (const [x, z] of [[8, 0], [22, 0], [34, 0], [48, 2], [48.5, -14], [48.5, -28]]) {
      const l = new THREE.PointLight(0xfff4e0, 0.9, 22, 1.4); l.position.set(HX + x, z < -7 ? 3.1 : 4.6, z); scene.add(l);
      box(1.2, 0.06, 0.4, M(0xffffff, 0.3, { emissive: 0xffffff, emissiveIntensity: 1 }), HX + x, z < -7 ? 3.36 : 4.96, z);
    }
  }
  const PEOPLE_EXTRA = [];
  function drawPosters() {
    const sp = SPORTS[STORY.sportOf(STORY.day)];
    W3.posters.forEach((t, i) => {
      const c = t.canvas, x = c.getContext('2d'), w = c.width, h = c.height, team = sp.teams[i % 2], col = i % 2 ? '#dc2626' : '#2563eb';
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, col); g.addColorStop(1, '#0b1220'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'bold 120px sans-serif'; x.fillText(sp.icon, w / 2, h * 0.45);
      x.font = 'bold 30px sans-serif'; x.fillText(team, w / 2, h * 0.7); x.font = '20px sans-serif'; x.fillText(STORY.VENUE[sp.id], w / 2, h * 0.84);
      t.needsUpdate = true;
    });
  }

  function build() {
    scene = new THREE.Scene();
    cam = new THREE.PerspectiveCamera(70, 1, 0.05, 2500);
    walkBoxes.length = carBoxes.length = 0;
    W3.hemi = new THREE.HemisphereLight(0xdfefff, 0x55603f, 0.85); scene.add(W3.hemi);
    W3.sun = new THREE.DirectionalLight(0xfff3dd, 1.0); W3.sun.position.set(-200, 300, 150); scene.add(W3.sun); scene.add(W3.sun.target);
    buildSky(); buildHouse(); buildCar(); buildRoads(); buildCross(); buildTown(); buildProps(); buildVenues(); PEOPLE_EXTRA.length = 0; buildShops(); buildTower(); buildMetro(); buildTraffic(); buildHall(); buildPeople();
    marker = new THREE.Mesh(new THREE.RingGeometry(3.2, 4, 40), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    marker.rotation.x = -Math.PI / 2; marker.position.y = 0.12; scene.add(marker);
    built = true;
  }

  // 낮/밤
  function setTime(night) {
    L.night = night;
    const bg = night ? 0x0b1020 : 0xbcdcf6;
    scene.background = new THREE.Color(bg);
    scene.fog = new THREE.Fog(bg, night ? 60 : 160, night ? 420 : 900);
    W3.sky.material.map = night ? W3.nightT : W3.dayT; W3.sky.material.needsUpdate = true;
    W3.hemi.intensity = night ? 0.28 : 0.62; W3.hemi.color.set(night ? 0x8aa0d0 : 0xdfefff);
    W3.sun.intensity = night ? 0.2 : 0.85; W3.sun.color.set(night ? 0x9fb4ff : 0xfff3dd);
    for (const m of W3.bldMats) m.emissiveIntensity = night ? 0.9 : 0;
    W3.shopGlassM.emissiveIntensity = night ? 0.55 : 0;
    W3.towerM.emissiveIntensity = night ? 0.35 : 0;
    W3.houseWinM.emissiveIntensity = night ? 0.8 : 0;
    W3.lampHeadM.emissiveIntensity = night ? 1.2 : 0;
    for (const s of W3.lamps) s.material.opacity = night ? 0.85 : 0;
    for (const s of W3.stadLights) s.material.opacity = night ? 0.7 : 0.15;
    W3.headLight.intensity = night ? 2.2 : 0; W3.headM.emissiveIntensity = night ? 1.5 : 0.2; W3.tailM.emissiveIntensity = night ? 1.6 : 0.4;
    W3.lampM.emissiveIntensity = night ? 1 : 0.2;
    for (const l of W3.inLights) l.intensity = night ? 0.9 : 0.2;
    for (const l of W3.shopLights) l.intensity = night ? 0.8 : 0.35;
  }

  // TV 화면과 경기장 간판
  function drawTV(on) {
    const c = W3.tvT.canvas, x = c.getContext('2d'), w = c.width, h = c.height;
    if (!on) { x.fillStyle = '#050505'; x.fillRect(0, 0, w, h); W3.tvT.needsUpdate = true; return; }
    const n = storyNews();
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b2a5b'); g.addColorStop(1, '#04122b'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = n.tag === '속보' ? '#dc2626' : '#2563eb'; x.fillRect(0, 0, w, 40);
    x.fillStyle = '#fff'; x.font = 'bold 22px sans-serif'; x.textBaseline = 'middle'; x.fillText('📺 아침 스포츠 뉴스 · ' + n.tag, 14, 21);
    x.font = 'bold 30px sans-serif'; wrap(x, n.head, 16, 88, w - 32, 36, 3);
    x.fillStyle = '#facc15'; x.fillRect(0, h - 40, w, 40); x.fillStyle = '#111'; x.font = 'bold 20px sans-serif'; x.fillText(n.today, 14, h - 20);
    W3.tvT.needsUpdate = true;
  }
  function wrap(x, text, x0, y0, maxW, lh, maxL) {
    let line = '', y = y0, n = 0;
    for (const ch of text) {
      if (x.measureText(line + ch).width > maxW) { x.fillText(line, x0, y); line = ch; y += lh; if (++n >= maxL - 1) { } } else line += ch;
    }
    x.fillText(line, x0, y);
  }
  // ---------- 단계 ----------
  function objective() {
    const ven = STORY.VENUE[STORY.sportOf(STORY.day)], V = VEN;
    if (L.phase === 'morning') {
      if (L.mode === 'car') return inLotRect(V.lot) ? { text: `${ven} 주차장 도착 · 멈추고 E로 주차`, at: [V.park.x, 1, V.park.z], ring: true } : { text: `${ven}까지 운전하기 (주차장에 주차)`, at: [V.park.x, 1, V.park.z], ring: true };
      if (L.stage === 'hall') {
        if (!L.briefed) return { text: '복도를 지나 심판실의 내 사물함(노란색)으로 가기', at: [LOCKER.x + 1.8, 1.2, LOCKER.z + 1] };
        return { text: '선수 입장 터널을 지나 경기장으로', at: [TUNNEL_END.x, 1.4, TUNNEL_END.z] };
      }
      if (L.stage === 'subway') return { text: '열차가 들어오면 E로 타고 목적지 고르기', at: [P.x, 1.5, 6] };
      if (L.stage === 'train') return { text: `${L.ride.to.name}으로 가는 중…`, at: [P.x + 5, 1.5, P.z] };
      if (L.onRoof) return { text: '전망 구경! 다 봤으면 엘리베이터로 내려가기', at: [W3.elevRoof.x, TOWER.h + 1.5, W3.elevRoof.z] };
      if (L.parked || Math.hypot(P.x - V.gate.x, P.z - V.gate.z) < 160) return { text: `걸어서 ${ven} 입구로 가기`, at: [V.gate.x, 1.5, V.gate.z], ring: true };
      if (STORY.last && !newsSeen && L.carHome) return { text: '거실 TV에서 아침 뉴스 보기', at: [TVP.x, 1.3, -4.7] };
      if (!L.carHome) return { text: `차로 돌아가거나 지하철로 ${ven}에 가기`, at: [C.x, 1.2, C.z] };
      return { text: `차를 타거나 집앞역 지하철로 ${ven}에 가기`, at: [C.x, 1.2, C.z] };
    }
    if (L.mode === 'car') return { text: '집으로 운전하기', at: [HOUSE_SPOT.x, 1, HOUSE_SPOT.z], ring: true };
    if (L.stage === 'subway') return { text: '열차를 타고 집앞역으로', at: [P.x, 1.5, 6] };
    if (L.stage === 'train') return { text: `${L.ride.to.name}으로 가는 중…`, at: [P.x + 5, 1.5, P.z] };
    if (!L.carHome && Math.hypot(P.x, P.z) > 40) return { text: '내 차로 가거나 지하철로 집에 가기', at: [C.x, 1.2, C.z] };
    return { text: '침실 침대에서 잠자기', at: [BED.x, 0.8, BED.z] };
  }
  const inLotRect = r => C.x > r[0] && C.x < r[1] && C.z > r[2] && C.z < r[3];
  function interactions() {
    const list = [];
    if (L.mode === 'walk') {
      if (Math.hypot(P.x - TVP.x, P.z - TVP.z) < 2.4 && L.phase === 'morning') list.push({ label: 'E  아침 뉴스 보기', act: openNews });
      if (L.phase === 'morning' && L.stage === 'out' && Math.hypot(P.x - VEN.gate.x, P.z - VEN.gate.z) < 4.5) list.push({ label: 'E  경기장 들어가기', act: enterHall });
      if (L.stage === 'hall' && !L.briefed && Math.hypot(P.x - (LOCKER.x + 1.8), P.z - (LOCKER.z + 1)) < 2.4) list.push({ label: 'E  유니폼 입고 경기 브리핑 보기', act: locker });
      if (L.stage === 'hall' && L.briefed && P.z < TUNNEL_END.z + 5 && Math.abs(P.x - TUNNEL_END.x) < 2) list.push({ label: 'E  경기장으로 입장', act: arrive });
      if (L.order) for (const id in SHOPS) for (const st of SHOPS[id].seats || []) if (Math.hypot(P.x - st.x, P.z - st.z) < 1.3) { list.push({ label: `E  앉아서 ${L.order.name} 먹기`, act: () => sitDown(st) }); break; }
      if (Math.hypot(P.x - 5.7, P.z - 0.6) < 1.6) list.push({ label: 'E  냉장고에서 밥 차려 먹기', act: homeMeal });
      if (Math.hypot(P.x - 5.7, P.z - 2.4 * -1) < 1.4) list.push({ label: 'E  물 마시기', act: () => { const full = (STORY.perks.water || 0) > 0; if (full) STORY.perks.water--; eat(0, full ? 100 : 35); toast = { text: `💧 꿀꺽꿀꺽 · 수분 ${Math.round(STORY.thirst)}`, t: 0 }; } });
      for (const id in SHOPS) { const c = SHOPS[id].counter; if (c && !L.onRoof && id !== 'tower' && Math.hypot(P.x - c.x, P.z - c.z) < 2.3) list.push({ label: `E  ${SHOPS[id].icon} ${SHOPS[id].name} ${id === 'bank' ? '창구' : '계산대'}`, act: () => openShop(id) }); }
      if (L.stage === 'out' && !L.onRoof) for (const st of STATIONS) if (Math.hypot(P.x - st.door.x, P.z - st.door.z) < 2.6) list.push({ label: `E  🚇 ${st.name} 내려가기 (지하철)`, act: () => enterMetro(st) });
      if (L.stage === 'subway' && Math.hypot(P.x - W3.metroStairs.x, P.z - W3.metroStairs.z) < 3) list.push({ label: `E  계단으로 올라가기 (${L.station.name} 출구)`, act: () => exitMetro(L.station) });
      if (L.stage === 'subway' && W3.trainState.mode === 'wait' && P.z > 3.6) list.push({ label: 'E  🚇 열차 타기', act: boardTrain });
      if (W3.elevLobby && !L.onRoof && Math.hypot(P.x - W3.elevLobby.x, P.z - W3.elevLobby.z) < 2.2) list.push({ label: 'E  🛗 엘리베이터 (옥상 전망대)', act: () => openElevator(false) });
      if (L.onRoof && Math.hypot(P.x - W3.elevRoof.x, P.z - W3.elevRoof.z) < 2.2) list.push({ label: 'E  🛗 엘리베이터 (1층으로)', act: () => openElevator(true) });
      if (L.stage === 'out' && !L.onRoof && Math.hypot(P.x - C.x, P.z - C.z) < 3.2) list.push({ label: 'E  차에 타기', act: () => { L.mode = 'car'; L.parked = false; L.carHome = false; C.speed = 0; SFX.door(); camSnap = true; } });
      if (Math.hypot(P.x - BED.x, P.z - BED.z) < 2.3 && L.phase === 'night') list.push({ label: 'E  잠자기', act: sleep });
    } else if (Math.abs(C.speed) < 3.5) {
      // 차는 아무 데서나 세우고 내릴 수 있다
      if (L.phase === 'morning' && inLotRect(VEN.lot)) list.push({ label: 'E  주차하고 내리기', act: park });
      else if (Math.hypot(C.x - HOUSE_SPOT.x, C.z - HOUSE_SPOT.z) < 9) list.push({ label: 'E  집에 주차하고 내리기', act: () => { if (L.phase === 'night' && !L.fuelPM) { L.fuelPM = true; STORY.earn('주유비 (퇴근)', -3); } getOut(); L.carHome = true; } });
      else list.push({ label: 'E  차에서 내리기', act: () => { getOut(); toast = { text: '🚶  내려서 걷기 · 차 옆에서 E로 다시 타기', t: 0 }; } });
    }
    return list;
  }
  function homeMeal() {
    const pk = STORY.perks;
    if (L.homeMeal) { toast = { text: '오늘은 이미 집밥을 먹었다', t: 0 }; return; }
    if (!((pk.grocery || 0) > 0 || (pk.ramen || 0) > 0)) { toast = { text: '🧊 냉장고가 텅 비었다… 마트에서 장을 보자', t: 0 }; return; }
    L.homeMeal = true; eat((pk.grocery || 0) > 0 ? 60 : 40, 15);
    toast = { text: `🍳 ${(pk.grocery || 0) > 0 ? '집밥' : '라면'} 냠냠 · 배부름 ${Math.round(STORY.hunger)}`, t: 0 };
  }
  let camSnap = true;
  function park() {
    if (!L.fuelAM) { L.fuelAM = true; STORY.earn('주유비 (출근)', -3); }
    getOut(); L.parked = true;
    P.yaw = Math.atan2(VEN.gate.x - P.x, VEN.gate.z - P.z);
    toast = { text: '🚶  걸어서 경기장 입구로', t: 0 };
  }
  function getOut() {
    SFX.door();
    L.mode = 'walk'; C.speed = 0;
    P.x = C.x - Math.cos(C.yaw) * 2; P.z = C.z + Math.sin(C.yaw) * 2; P.yaw = Math.PI; P.pitch = 0;
    pushOut(P, 0.3, walkBoxes);
  }
  function enterHall() {
    SFX.door();
    startFade(() => { L.stage = 'hall'; P.x = HALL_START.x; P.z = HALL_START.z; P.yaw = Math.PI / 2; P.pitch = 0; fade = { t: 1, back: true }; toast = { text: '🏟  경기장 안 · 심판실로 가자', t: 0 }; });
  }
  function locker() {
    clearKeys();
    sportId = STORY.sportOf(STORY.day);
    openBrief();
  }
  // 브리핑을 다 보면 (referee.js가 부른다) 터널로
  L.afterBrief = function () {
    $('brief').classList.add('hidden');
    L.briefed = true;
    toast = { text: '👕  유니폼 착용 완료 · 터널을 지나 경기장으로!', t: 0 };
  };
  L.wantsBrief = () => L.active && L.stage === 'hall' && !L.briefed;
  function arrive() {
    SFX.door(); L.carAtVenue = !!L.parked;
    startFade(() => { L.active = false; document.body.classList.remove('life'); SFX.engine(0, false); setSkip(false); if (onArrive) onArrive(STORY.sportOf(STORY.day)); });
  }
  function sleep() {
    clearKeys();
    const pk = STORY.perks, bf = STORY.buff, gro = (pk.grocery || 0) > 0, ram = (pk.ramen || 0) > 0;
    if (gro) pk.grocery--;
    if (ram) pk.ramen--;
    let cost = gro ? 4 : 8;
    cost -= (ram ? 2 : 0) + (bf.rice ? 2 : 0) + (bf.meal || bf.bbq ? 3 : 0);
    STORY.earn(gro ? '생활비 (장 봐 둔 덕에 절반)' : '생활비 (밥값·관리비)', -Math.max(1, cost));
    STORY.hunger = Math.max(0, STORY.hunger - 25); STORY.thirst = Math.max(0, STORY.thirst - 15);
    if (STORY.savings > 0) { const it = Math.round(STORY.savings * 0.003 * 100) / 100; STORY.savings = Math.round((STORY.savings + it) * 100) / 100; STORY.ledger.push(['예금 이자 (통장에 쌓임)', it]); }
    const rows = STORY.ledger.map(([l, a]) => `${a > 0 ? '＋' : '－'} ${fmtMoney(Math.abs(a))}   ${l}`).join('\n');
    const sum = Math.round(STORY.ledger.reduce((t, [l, a]) => t + (l.startsWith('예금 이자') ? 0 : a), 0) * 100) / 100;
    showCard(`📒 ${STORY.day}일차 가계부`, `${rows || '오늘은 돈이 오가지 않았다.'}\n\n오늘 합계: ${sum >= 0 ? '+' : ''}${fmtMoney(sum)}\n💰 지금 재산: ${fmtMoney(STORY.money)}`, [['잠자기 💤', () => startFade(() => { STORY.day++; STORY.save(); morning(); }, '💤  Zzz…')]]);
  }
  function openNews() {
    newsSeen = true;
    const n = storyNews();
    $('nTag').textContent = n.tag; $('nTag').classList.toggle('breaking', n.tag === '속보');
    $('nHead').textContent = n.head; $('nBody').textContent = n.body;
    $('nStats').textContent = n.stats; $('nStats').classList.toggle('hidden', !n.stats);
    $('nToday').textContent = n.today;
    $('nTicker').textContent = n.ticker.join('   ·   ');
    $('nDay').textContent = `${STORY.day}일차 아침 7:30`;
    $('news').classList.remove('hidden');
    clearKeys();
  }
  L.closeNews = function () {
    $('news').classList.add('hidden');
    if (STORY.last && STORY.last.caught) { STORY.over = true; STORY.save(); showCard('이야기 끝 · 자격 정지', `${STORY.NAME} 심판의 이야기는 여기서 끝났다. 경기장에서 휘슬을 불 일은 다시 없을 것이다. 통장에 남은 돈: ${fmtMoney(STORY.money)}.`, [['처음부터 다시', () => L.newStory()], ['메뉴로', () => toMenu()]]); }
  };
  function showCard(title, text, btns) {
    $('sTitle').textContent = title; $('sText').textContent = text;
    const row = $('sBtns'); row.innerHTML = '';
    btns.forEach(([lbl, fn], i) => { const b = document.createElement('button'); b.textContent = lbl; if (!i) b.className = 'primary'; b.onclick = () => { $('storyCard').classList.add('hidden'); fn(); }; row.appendChild(b); });
    $('storyCard').classList.remove('hidden');
  }
  function startFade(then, text) { fade = { t: 0, then, text, done: false }; clearKeys(); }

  function enter() {
    if (!built) build();
    L.active = true; document.body.classList.add('life');
    setSkip(true);
  }
  function morning() {
    enter();
    L.phase = 'morning'; L.mode = 'walk'; newsSeen = false; L.parked = false; L.stage = 'out'; L.briefed = false; L.fp = false;
    STORY.ledger = []; STORY.buff = {}; L.carHome = true; L.fuelAM = false; L.homeMeal = false; L.order = null; L.sit = null; L.onRoof = false; P.fy = 0;
    VEN = venueToday();
    drawPosters();
    placeFans();
    setTime(false); drawTV(true); drawSign();
    C.x = HOUSE_SPOT.x; C.z = HOUSE_SPOT.z; C.yaw = 0; C.speed = 0; C.steer = 0;
    P.x = BED.x + 1.5; P.z = BED.z + 1.4; P.yaw = Math.PI / 2; P.pitch = 0.1;
    wake = { t: 0 };
    fade = { t: 1, back: true };
    SFX.init(); SFX.alarm();
    toast = { text: `☀️  ${STORY.day}일차 아침 7:00`, t: 0 };
  }
  L.goHome = function () {
    // 경기가 끝난 뒤: 밤, 경기장 주차장에서 차에 탄 채 시작
    $('result').classList.add('hidden');
    G = null;
    enter();
    L.phase = 'night'; L.mode = 'walk'; L.parked = false; L.stage = 'out'; L.fp = false; L.carHome = false; L.fuelPM = false;
    VEN = venueToday();
    setTime(true); drawTV(false); drawSign();
    placeFans();
    if (L.carAtVenue) { C.x = VEN.park.x; C.z = VEN.park.z; C.yaw = VEN.park.yaw; } else L.carHome = Math.hypot(C.x - HOUSE_SPOT.x, C.z - HOUSE_SPOT.z) < 9;
    C.speed = 0; C.steer = 0; camSnap = true; L.onRoof = false; P.fy = 0;
    P.x = VEN.gate.x + VEN.out[0] * 1.5; P.z = VEN.gate.z + VEN.out[1] * 1.5; P.yaw = Math.atan2(C.x - P.x, C.z - P.z); P.pitch = 0; P.eye = 1.65; wake = null;
    fade = { t: 1, back: true };
    toast = { text: '🌙  경기 끝. 차로 가서 집으로 돌아가자', t: 0 };
  };
  L.newStory = function () { STORY.reset(); STORY.on = true; intro(); };
  L.continueStory = function () { STORY.load(); STORY.on = true; morning(); };
  function intro() {
    showCard('심판 : 첫 출근', `오늘은 ${STORY.NAME}가 프로 심판으로 처음 경기를 맡는 날이다. 알람이 울린다. 일어나서 차를 타고 경기장으로 가자.\n\n집 안: WASD·방향키로 걷기, 마우스로 끌어서 둘러보기, E로 상호작용\n운전: W 가속 · S 브레이크/후진 · A·D 핸들`, [['일어나기', morning]]);
  }
  L.setOnArrive = fn => { onArrive = fn; };
  L.stop = function () { L.active = false; document.body.classList.remove('life'); setSkip(false); SFX.engine(0, false); $('news').classList.add('hidden'); $('storyCard').classList.add('hidden'); };
  // 경기 결과로 돈 계산. 결과 화면에 보여 줄 줄들을 돌려준다
  L.recordMatch = function (sum) {
    STORY.hunger = Math.max(0, STORY.hunger - 20); STORY.thirst = Math.max(0, STORY.thirst - 30); // 경기 내내 뛰었다
    STORY.last = sum; STORY.history.push(sum);
    const before = STORY.ledger.length;
    if (sum.caught) {
      STORY.earn('벌금 (재산 절반 몰수)', -Math.round(STORY.money / 2));
    } else {
      STORY.earn('경기 수당', 50);
      STORY.earn(`평점 ${sum.grade} 보너스`, { S: 100, A: 60, B: 30, C: 10 }[sum.grade] || 0);
      STORY.earn('뒷돈', sum.money);
    }
    STORY.save();
    return STORY.ledger.slice(before);
  };
  function setSkip(on) { $('lifeSkip').classList.toggle('hidden', !on); }
  L.skip = function () {
    if (fade || !$('news').classList.contains('hidden')) return;
    L.onRoof = false; P.fy = 0; if (L.sit) { scene.remove(L.sit.g); L.sit = null; } if (L.stage === 'subway' || L.stage === 'train') L.stage = 'out';
    if (L.phase === 'morning') {
      if (STORY.last && !newsSeen) { openNews(); return; }
      if (!L.briefed) { if (L.mode === 'car') { L.mode = 'walk'; } C.x = VEN.park.x; C.z = VEN.park.z; C.yaw = VEN.park.yaw; C.speed = 0; L.parked = true; L.carHome = false; L.stage = 'hall'; P.x = LOCKER.x + 1.8; P.z = LOCKER.z + 1; P.yaw = Math.PI / 2; locker(); return; }
      arrive();
    }
    else sleep();
  };

  // ---------- 입력 ----------
  const KEYMAP = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  function clearKeys() { for (const k in keys) keys[k] = false; }
  addEventListener('keydown', e => {
    if (!L.active) return;
    if (!$('news').classList.contains('hidden')) { if (e.code === 'KeyE' || e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') { L.closeNews(); e.preventDefault(); } return; }
    if (!$('storyCard').classList.contains('hidden') || !$('brief').classList.contains('hidden')) return;
    keys.run = e.shiftKey;
    if (e.code === 'KeyV' && L.mode === 'car') { L.fp = !L.fp; L.fpYaw = L.fpPitch = 0; return; }
    const k = KEYMAP[e.code];
    if (k) { keys[k] = true; e.preventDefault(); return; }
    if (e.code === 'KeyE' && !fade) { const it = interactions()[0]; if (it) it.act(); }
    if (e.code === 'KeyM') toggleSound();
  });
  addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; keys.run = e.shiftKey; });
  addEventListener('blur', clearKeys);
  let drag = null;
  cv.addEventListener('mousedown', e => { if (L.active && (L.mode === 'walk' || L.fp)) { drag = [e.clientX, e.clientY]; e.preventDefault(); } });
  addEventListener('mousemove', e => {
    if (!drag) return;
    if (e.buttons === 0) { drag = null; return; }
    if (L.mode === 'car') { L.fpYaw = clamp(L.fpYaw - (e.clientX - drag[0]) * 0.005, -1.6, 1.6); L.fpPitch = clamp(L.fpPitch - (e.clientY - drag[1]) * 0.005, -0.6, 0.5); }
    else { P.yaw -= (e.clientX - drag[0]) * 0.005; P.pitch = clamp(P.pitch - (e.clientY - drag[1]) * 0.005, -1.2, 1.2); }
    drag = [e.clientX, e.clientY];
  });
  addEventListener('mouseup', () => { drag = null; });
  cv.addEventListener('touchstart', e => { const t = e.touches[0]; if (L.active && t && L.mode === 'walk') { drag = [t.clientX, t.clientY]; e.preventDefault(); } }, { passive: false });
  cv.addEventListener('touchmove', e => { const t = e.touches[0]; if (drag && t) { P.yaw -= (t.clientX - drag[0]) * 0.006; P.pitch = clamp(P.pitch - (t.clientY - drag[1]) * 0.006, -1.2, 1.2); drag = [t.clientX, t.clientY]; e.preventDefault(); } }, { passive: false });
  cv.addEventListener('touchend', () => { drag = null; });

  // ---------- 매 프레임 ----------
  function stepWalk(dt) {
    if (wake) {
      wake.t += dt;
      const k = clamp(wake.t / 2.2, 0, 1), e = k * k * (3 - 2 * k);
      P.eye = lerp(0.8, 1.65, e);
      if (k >= 1) wake = null;
      return;
    }
    if (L.sit) { stepSit(dt); return; }
    P.eye = 1.65;
    // 방향키 ←/→는 걸으면서 몸을 돌리는 데 쓰고, A/D는 옆걸음
    const f = (keys.f ? 1 : 0) - (keys.b ? 1 : 0), r = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
    if (!f && !r) return;
    const n = Math.hypot(f, r), sp = (keys.run ? 5.5 : 3.2) * STORY.speedMul() * dt / n;
    P.x += (f * Math.sin(P.yaw) - r * Math.cos(P.yaw)) * sp;
    P.z += (f * Math.cos(P.yaw) + r * Math.sin(P.yaw)) * sp;
    if (L.onRoof) { P.x = clamp(P.x, TOWER.x0 + 0.8, TOWER.x1 - 0.8); P.z = clamp(P.z, TOWER.z0 + 0.8, TOWER.z1 - 0.8); pushOut(P, 0.3, roofBoxes); return; }
    pushOut(P, 0.3, walkBoxes);
    if (L.stage === 'out') { hitTraffic(P, 0.3); hitPeople(P, 0.3); }
  }
  function stepCar(dt) {
    const thr = (keys.f ? 1 : 0) - (keys.b ? 1 : 0), st = (keys.l ? 1 : 0) - (keys.r ? 1 : 0);
    const want = st * 0.55 * (1 - Math.min(0.55, Math.abs(C.speed) / 50));
    C.steer = lerp(C.steer, want, 1 - Math.exp(-dt * 7));
    if (thr > 0) C.speed += (C.speed < 0 ? 20 : 9) * dt;
    else if (thr < 0) C.speed -= (C.speed > 0 ? 20 : 6) * dt;
    else C.speed -= Math.sign(C.speed) * Math.min(Math.abs(C.speed), (1.5 + Math.abs(C.speed) * 0.12) * dt);
    const off = roadEdge(C.x, C.z) > 2.5 && !inLot(C.x, C.z) && Math.hypot(C.x - HOUSE_SPOT.x, C.z - HOUSE_SPOT.z) > 10;
    const vmax = off ? 11 : 30;
    if (C.speed > vmax) C.speed = lerp(C.speed, vmax, 1 - Math.exp(-dt * 3));
    C.speed = Math.max(-7, C.speed);
    C.yaw += C.speed * Math.tan(C.steer) / 2.6 * dt;
    C.x += Math.sin(C.yaw) * C.speed * dt; C.z += Math.cos(C.yaw) * C.speed * dt;
    if (pushCar()) {
      const sp = Math.abs(C.speed);
      if (sp > 6) { SFX.door(); }
      if (sp > 8 && !(crashCD > 0)) { const cost = Math.round(sp * 1.5 * (STORY.perks.cam ? 0.5 : 1)); STORY.earn('사고 수리비', -cost); toast = { text: `💥 쾅! 수리비 -${cost}만원`, t: 0.4 }; crashCD = 1.2; }
      C.speed *= -0.25;
    }
    crashCD -= dt;
    SFX.engine(Math.min(1, Math.abs(C.speed) / 30), true);
  }
  let crashCD = 0;
  // 차는 앞뒤 작은 원 두 개로 부딪힘을 본다 (예전 큰 원 하나보다 차 모양에 가깝다)
  function pushCar() {
    const fx = Math.sin(C.yaw), fz = Math.cos(C.yaw);
    let hit = false;
    for (const k of [1.25, -1.25]) {
      const o = { x: C.x + fx * k, z: C.z + fz * k }, ox = o.x, oz = o.z;
      if (pushOut(o, 0.95, carBoxes) | hitTraffic(o, 0.95)) { hit = true; C.x += o.x - ox; C.z += o.z - oz; }
    }
    return hit;
  }
  let camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  function updateCam(dt) {
    if (L.mode === 'walk') {
      const cp = Math.cos(P.pitch);
      const ey = (P.fy || 0) + P.eye;
      cam.position.set(P.x, ey, P.z);
      cam.lookAt(P.x + Math.sin(P.yaw) * cp, ey + Math.sin(P.pitch), P.z + Math.cos(P.yaw) * cp);
      cam.fov = 70;
    } else if (L.fp) {
      // 운전석 (왼쪽 자리) 눈높이
      const cy = Math.cos(C.yaw), sy = Math.sin(C.yaw), lx = 0.42, ly = 1.3, lz = -0.05;
      const ex = C.x + lx * cy + lz * sy, ez = C.z - lx * sy + lz * cy;
      const yaw = C.yaw + L.fpYaw, cp = Math.cos(L.fpPitch);
      cam.position.set(ex, ly, ez);
      cam.lookAt(ex + Math.sin(yaw) * cp, ly + Math.sin(L.fpPitch) - 0.08, ez + Math.cos(yaw) * cp);
      cam.fov = 72;
      camSnap = true;
    } else {
      const fx = Math.sin(C.yaw), fz = Math.cos(C.yaw);
      const want = new THREE.Vector3(C.x - fx * 8.5, 3.4, C.z - fz * 8.5), look = new THREE.Vector3(C.x + fx * 6, 1.2, C.z + fz * 6);
      if (camSnap) { camPos.copy(want); camLook.copy(look); camSnap = false; }
      camPos.lerp(want, 1 - Math.exp(-dt * 5)); camLook.lerp(look, 1 - Math.exp(-dt * 8));
      cam.position.copy(camPos); cam.lookAt(camLook);
      cam.fov = 62 + Math.min(12, Math.abs(C.speed) * 0.35);
    }
    cam.updateProjectionMatrix();
  }

  L.render = function (ctx, w, h, now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000 || 0)); lastNow = now;
    if (V3.lost) { wasLost = true; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.font = '16px sans-serif'; ctx.fillText('화면을 다시 불러오는 중…', 20, 30); return; }
    if (wasLost) { wasLost = false; const ph = L.phase, md = L.mode, night = L.night; build(); setTime(night); drawTV(!night); drawSign(); L.phase = ph; L.mode = md; }
    const blocked = fade && !fade.back || !$('news').classList.contains('hidden') || !$('storyCard').classList.contains('hidden');
    if (!blocked) { if (L.mode === 'walk') stepWalk(dt); else stepCar(dt); stepNeeds(dt); }
    stepMetro(blocked ? 0 : dt);
    if (L.mode === 'walk') SFX.engine(0, false);
    carMesh.position.set(C.x, 0, C.z); carMesh.rotation.y = C.yaw;
    W3.dash.visible = L.mode === 'car' && !!L.fp; W3.wheel.rotation.z = -C.steer * 2.2;
    if (!drag && L.fp) { L.fpYaw *= 1 - Math.min(1, dt * 1.5); L.fpPitch *= 1 - Math.min(1, dt * 1.5); }
    stepTraffic(blocked ? 0 : dt, now / 1000);
    stepPeople(blocked ? 0 : dt, L.mode === 'walk' ? P.x : C.x, L.mode === 'walk' ? P.z : C.z);
    const ob = objective();
    marker.visible = !!ob.ring; if (ob.ring) { marker.position.x = ob.at[0]; marker.position.z = ob.at[2]; marker.material.opacity = 0.55 + Math.sin(now / 250) * 0.25; }
    const renderer = V3.gl();
    cam.aspect = w / h; updateCam(dt);
    renderer.render(scene, cam);
    hud(ctx, w, h, dt, ob, now);
  };

  // ---------- 화면 글씨 ----------
  function hud(ctx, w, h, dt, ob, now) {
    ctx.clearRect(0, 0, w, h);
    const sp = SPORTS[STORY.sportOf(STORY.day)];
    // 왼쪽 위: 날짜, 일정, 할 일
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(13,17,23,.72)'; roundRect(ctx, 12, 12, 460, 100, 10); ctx.fill();
    const bar = (x, label, v, col) => { ctx.fillStyle = '#e6edf3'; ctx.font = '12px sans-serif'; ctx.fillText(label, x, 88); ctx.fillStyle = '#30363d'; ctx.fillRect(x + 62, 89, 110, 9); ctx.fillStyle = v < 15 ? '#f85149' : v < 30 ? '#f59e0b' : col; ctx.fillRect(x + 62, 89, 110 * v / 100, 9); };
    ctx.textBaseline = 'top'; bar(24, '🍚 배부름', STORY.hunger, '#7ee787'); bar(244, '💧 수분', STORY.thirst, '#58a6ff');
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 15px sans-serif'; ctx.textBaseline = 'top';
    ctx.fillText(`📅 ${STORY.day}일차 · ${L.phase === 'night' ? '밤' : '아침'}   💰 재산 ${fmtMoney(STORY.money)}${STORY.savings ? ` · 🏦 ${fmtMoney(STORY.savings)}` : ''}`, 24, 22);
    ctx.fillStyle = '#e6edf3'; ctx.font = '13px sans-serif';
    ctx.fillText(L.phase === 'night' ? `오늘 경기 끝 · ${STORY.last ? STORY.last.title : ''}` : `오늘 경기: ${sp.icon} ${sp.name} · ${STORY.VENUE[sp.id]}`, 24, 44);
    ctx.fillStyle = '#7ee787'; ctx.font = 'bold 13px sans-serif'; ctx.fillText('▶ ' + ob.text, 24, 66);
    // 목표 표시
    const v = new THREE.Vector3(ob.at[0], ob.at[1], ob.at[2]).project(cam);
    const dist = L.mode === 'walk' ? Math.hypot(ob.at[0] - P.x, ob.at[2] - P.z) : Math.hypot(ob.at[0] - C.x, ob.at[2] - C.z);
    let sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
    const behind = v.z > 1;
    if (behind) { sx = w - sx; sy = h - sy; }
    const inView = !behind && sx > 30 && sx < w - 30 && sy > 30 && sy < h - 30;
    if (!inView) { const cx = w / 2, cy = h / 2, a = Math.atan2(sy - cy, sx - cx), r = Math.min(w, h) * 0.42; sx = cx + Math.cos(a) * r; sy = cy + Math.sin(a) * r; }
    ctx.translate(sx, sy);
    ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(8, 0); ctx.lineTo(0, 10); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 3; const dl = `${Math.round(dist)}m`; ctx.strokeText(dl, 0, 13); ctx.fillText(dl, 0, 13);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 상호작용 안내
    const it = interactions()[0];
    if (it && !fade) {
      ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(it.label).width + 36;
      ctx.fillStyle = 'rgba(13,17,23,.8)'; roundRect(ctx, w / 2 - tw / 2, h * 0.68 - 20, tw, 40, 10); ctx.fill();
      ctx.fillStyle = '#facc15'; ctx.fillText(it.label, w / 2, h * 0.68);
    }
    // 운전: 속도계와 작은 지도
    if (L.mode === 'car') {
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(13,17,23,.7)'; roundRect(ctx, w / 2 - 60, h - 70, 120, 56, 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 28px monospace'; ctx.fillText(String(Math.round(Math.abs(C.speed) * 3.6)), w / 2, h - 36);
      ctx.font = '11px sans-serif'; ctx.fillStyle = '#8b949e'; ctx.fillText('km/h', w / 2, h - 20);
      miniMap(ctx, w, h);
    }
    // 조작 안내
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.font = '12px sans-serif';
    const help = L.mode === 'walk' ? 'WASD·방향키 걷기 (Shift 달리기) · 마우스 끌어서 둘러보기 · E 상호작용' : 'W 가속 · S 브레이크/후진 · A·D 핸들 · V 운전석 시점' + (L.fp ? ' (마우스 끌어서 고개 돌리기)' : '') + ' · E 내리기';
    const hw = ctx.measureText(help).width;
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(8, h - 28, hw + 16, 20); ctx.fillStyle = '#e6edf3'; ctx.fillText(help, 16, h - 12);
    // 잠깐 뜨는 자막
    if (toast) {
      toast.t += dt;
      const a = toast.t < 0.4 ? toast.t / 0.4 : toast.t > 2.6 ? Math.max(0, (3.2 - toast.t) / 0.6) : 1;
      ctx.globalAlpha = a; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, h * 0.22 - 30, w, 60); ctx.fillStyle = '#fff'; ctx.fillText(toast.text, w / 2, h * 0.22);
      ctx.globalAlpha = 1;
      if (toast.t > 3.2) toast = null;
    }
    // 화면 어둡게 했다가 밝히기
    if (fade) {
      if (fade.back) { fade.t -= dt / 1.2; if (fade.t <= 0) fade = null; }
      else { fade.t += dt / 1.0; if (fade.t >= 1 && !fade.done) { fade.t = 1; fade.done = true; const fn = fade.then; setTimeout(() => { if (fade && fade.done) fade = null; fn(); }, fade.text ? 900 : 100); } }
      if (fade) {
        ctx.globalAlpha = clamp(fade.t, 0, 1); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
        if (fade.text) { ctx.fillStyle = '#fff'; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(fade.text, w / 2, h / 2); }
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }
  function miniMap(ctx, w, h) {
    const S = 190, x0 = w - S - 14, y0 = h - S - 14, minX = -140, maxX = 590, minZ = -140, maxZ = 340;
    const k = S / Math.max(maxX - minX, maxZ - minZ);
    const mx = x => x0 + (x - minX) * k, mz = z => y0 + (z - minZ) * k + (S - (maxZ - minZ) * k) / 2;
    ctx.fillStyle = 'rgba(13,17,23,.75)'; roundRect(ctx, x0 - 6, y0 - 6, S + 12, S + 12, 10); ctx.fill();
    ctx.strokeStyle = '#9ca3af';
    for (const rd of ROADS) {
      ctx.lineWidth = rd.lanes.length > 1 ? 3 : 1.6; ctx.beginPath();
      rd.pts.forEach((p, i) => { if (i % 4 && i !== rd.pts.length - 1) return; if (!i) ctx.moveTo(mx(p.x), mz(p.z)); else ctx.lineTo(mx(p.x), mz(p.z)); });
      ctx.stroke();
    }
    ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
    for (const id in SHOPS) { const S2 = SHOPS[id]; ctx.fillText(S2.icon, mx((S2.x0 + S2.x1) / 2), mz((S2.z0 + S2.z1) / 2) + 4); }
    ctx.fillStyle = '#60a5fa'; ctx.beginPath(); ctx.arc(mx(0), mz(0), 5, 0, Math.PI * 2); ctx.fill();
    for (const id in VENUES) {
      const V = VENUES[id], today = V === VEN;
      ctx.fillStyle = today ? '#f97316' : '#6b7280'; ctx.beginPath();
      if (V.r) ctx.arc(mx(V.x), mz(V.z), Math.max(3, V.r * k), 0, Math.PI * 2); else ctx.rect(mx(V.x - V.w / 2), mz(V.z - V.d / 2), Math.max(4, V.w * k), Math.max(4, V.d * k));
      ctx.fill();
      ctx.font = today ? 'bold 11px sans-serif' : '10px sans-serif'; ctx.fillStyle = today ? '#fff' : '#9ca3af'; ctx.textAlign = 'center'; ctx.fillText(SPORTS[id].icon, mx(V.x), mz(V.z) + 4);
    }
    ctx.font = '10px sans-serif'; ctx.fillStyle = '#e6edf3'; ctx.textAlign = 'center'; ctx.fillText('집', mx(0), mz(0) - 8);
    ctx.save(); ctx.translate(mx(C.x), mz(C.z)); ctx.rotate(-C.yaw + Math.PI);
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  L._debug = { P, C, keys, objective, interactions, arrive, getOut, sleep, TR, ROADS, SHOPS, openShop, W3, VENUES, park, STATIONS, TOWER };
  return L;
})();
