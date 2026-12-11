// 경기장(관중석·지붕·하늘·전광판) 만들기. 종목마다 실제 경기장처럼 꾸민다.
// - 관중석은 경기장을 둥근 사각형으로 둘러싼 계단(1층·2층). 빈 좌석은 의자 색으로, 찬 좌석은 관중으로 그린다.
// - 축구: 링 지붕 + 구름 낀 하늘, 2층 앞 LED 광고 띠, 모서리 전광판
// - 야구: 홈 뒤를 감싸는 말굽 관중석 + 외야 관람석, 맑은 하늘, 도시 건물, 중앙 전광판
// - 실내(농구·배구·배드민턴·탁구): 천장 트러스, 조명, 매달린 전광판·현수막·깃발, 옆 코트/테이블
// view3d.js의 build()가 VENUE.build(st, hx, hz, H)를, 매 프레임 VENUE.update(st, g, dt)를 부른다.
'use strict';

const VENUE = (() => {
  const CFG = {
    soccer: {
      outdoor: true, sky: 'cloudy', gap: 6, corner: 16, seat: 0xc0182c, seatAlt: 0x9b1022, fill: 0.5, spacing: 1.0,
      tiers: [{ rows: 12, depth: 0.9, rise: 0.5, base: 0.9 }, { rows: 11, depth: 0.95, rise: 0.66, gapBack: 3, lift: 3.6 }],
      roof: true, ribbon: true, screens: 'corners', floor: 0x17401b, surround: '#2a6b2c', concrete: 0x8a8f99
    },
    baseball: {
      outdoor: true, sky: 'clear', gap: 5, corner: 30, seat: 0x1d5b47, seatAlt: 0x174a3a, fill: 0.32, spacing: 1.05,
      tiers: [{ rows: 12, depth: 0.9, rise: 0.48, base: 1.2 }, { rows: 10, depth: 0.95, rise: 0.62, gapBack: 2.5, lift: 3.4 }],
      horseshoe: true, orbit: [0.85, 36], ribbon: true, screens: 'center', skyline: true, towers: true, floor: 0x1f5a24, concrete: 0x9aa0a6
    },
    basketball: {
      gap: 2.2, corner: 6, seat: 0x2b2430, seatAlt: 0x3a2f3c, fill: 0.93, spacing: 0.62,
      tiers: [{ rows: 12, depth: 0.85, rise: 0.4, base: 0.5 }, { rows: 12, depth: 0.85, rise: 0.52, gapBack: 2, lift: 2.6 }],
      ceiling: 0x6b4a32, truss: 0x2a1e16, jumbotron: true, ribbon: true, floor: 0x3a2a20, surround: '#6b4a32', wall: 0x2a2026
    },
    volleyball: {
      gap: 7, corner: 5, seat: 0x4b5563, seatAlt: 0x374151, fill: 0.72, spacing: 0.62,
      tiers: [{ rows: 11, depth: 0.85, rise: 0.4, base: 0.9 }, { rows: 10, depth: 0.85, rise: 0.5, gapBack: 2, lift: 2.6 }],
      ceiling: 0x1c2430, truss: 0x9aa3ad, jumbotron: true, banners: true, ribbon: true, floor: 0x0f766e, surround: '#14a39a', wall: 0x1f2937
    },
    badminton: {
      gap: 7, corner: 5, seat: 0x16161b, seatAlt: 0x202027, fill: 0.22, spacing: 0.6, ax: 30, az: 3,
      tiers: [{ rows: 12, depth: 0.85, rise: 0.42, base: 1.1 }, { rows: 10, depth: 0.85, rise: 0.5, gapBack: 2, lift: 2.4 }],
      ceiling: 0x111318, truss: 0x2b2f38, flags: true, wallScreens: true, ribbon: true, extraCourts: true, floor: 0x3b2470, surround: '#4c2c8a', wall: 0x14141a, boards: 0x5b21b6
    },
    tabletennis: {
      gap: 3, corner: 4, seat: 0xb3202c, seatAlt: 0x8f1822, fill: 0.3, spacing: 0.58, ax: 23, az: 5,
      tiers: [{ rows: 12, depth: 0.85, rise: 0.42, base: 0.9 }, { rows: 9, depth: 0.85, rise: 0.5, gapBack: 2, lift: 2.4 }],
      ceiling: 0x0d0f14, truss: 0x23262e, wallScreens: true, jumbotron: true, ribbon: true, extraTables: true, floor: 0x1a1c24, surround: '#b4232f', wall: 0x101217
    }
  };
  const V = {};
  V.cfg = id => CFG[id] || {};

  // ---------- 둥근 사각형 길 ----------
  // 반너비 A, 반깊이 B, 모서리 반지름 R. 점마다 바깥쪽 법선(nx, nz)을 함께 준다. 오프셋 o → (x + nx·o, z + nz·o).
  function rrPath(A, B, R, step) {
    R = Math.min(R, A, B);
    const pts = [];
    const side = (x0, z0, x1, z1, nx, nz) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / step));
      for (let i = 0; i < n; i++) { const k = i / n; pts.push({ x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k, nx, nz }); }
    };
    const arc = (cx, cz, a0) => {
      const n = Math.max(3, Math.ceil(Math.max(R, 4) * Math.PI / 2 / step));
      for (let i = 0; i < n; i++) { const a = a0 + (Math.PI / 2) * i / n, c = Math.cos(a), s = Math.sin(a); pts.push({ x: cx + c * R, z: cz + s * R, nx: c, nz: s }); }
    };
    side(A, -(B - R), A, B - R, 1, 0); arc(A - R, B - R, 0);
    side(A - R, B, -(A - R), B, 0, 1); arc(-(A - R), B - R, Math.PI / 2);
    side(-A, B - R, -A, -(B - R), -1, 0); arc(-(A - R), -(B - R), Math.PI);
    side(-(A - R), -B, A - R, -B, 0, -1); arc(A - R, -(B - R), Math.PI * 1.5);
    return pts;
  }

  // 길을 따라 늘어선 띠(계단 윗면, 계단 앞면, 광고 띠, 지붕)를 하나의 도형으로 모은다
  class Strip {
    constructor() { this.p = []; this.uv = []; this.idx = []; }
    // 각 점에서 (오프셋 oA, 높이 yA) → (오프셋 oB, 높이 yB) 선분을 길 따라 이어 붙인다
    add(path, closed, oA, yA, oB, yB, uLen) {
      const list = closed ? path.concat([path[0]]) : path;
      const base = this.p.length / 3;
      let u = 0, prev = null;
      for (const pt of list) {
        const ax = pt.x + pt.nx * oA, az = pt.z + pt.nz * oA, bx = pt.x + pt.nx * oB, bz = pt.z + pt.nz * oB;
        if (prev) u += Math.hypot(ax - prev[0], az - prev[1]);
        prev = [ax, az];
        this.p.push(ax, yA, az, bx, yB, bz);
        this.uv.push(u / (uLen || 1), 0, u / (uLen || 1), 1);
      }
      for (let i = 0; i < list.length - 1; i++) {
        const a = base + i * 2;
        this.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    mesh(mat) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.setIndex(this.idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
      return m;
    }
  }

  // 길 위를 일정 간격으로 걸으며 콜백 (오프셋 o에서)
  function walk(path, closed, o, spacing, fn) {
    const list = closed ? path.concat([path[0]]) : path;
    let carry = 0, along = 0;
    for (let i = 0; i < list.length - 1; i++) {
      const p = list[i], q = list[i + 1];
      const ax = p.x + p.nx * o, az = p.z + p.nz * o, bx = q.x + q.nx * o, bz = q.z + q.nz * o;
      const len = Math.hypot(bx - ax, bz - az);
      let d = carry;
      while (d < len) {
        const k = d / len;
        fn(ax + (bx - ax) * k, az + (bz - az) * k, p.nx + (q.nx - p.nx) * k, p.nz + (q.nz - p.nz) * k, along + d);
        d += spacing;
      }
      carry = d - len; along += len;
    }
  }

  // ---------- 텍스처 ----------
  function skyTex(H, kind) {
    return H.canvasTex(1024, 512, (x, w, h) => {
      const gr = x.createLinearGradient(0, 0, 0, h * 0.5);
      if (kind === 'clear') { gr.addColorStop(0, '#2f6fd0'); gr.addColorStop(1, '#bcd9f5'); }
      else { gr.addColorStop(0, '#4a78b8'); gr.addColorStop(1, '#d6e2ee'); }
      x.fillStyle = gr; x.fillRect(0, 0, w, h * 0.5);
      x.fillStyle = kind === 'clear' ? '#c9def2' : '#dde5ee'; x.fillRect(0, h * 0.5, w, h * 0.5);
      // 구름: 흐릿한 흰 덩어리
      const n = kind === 'clear' ? 26 : 70;
      for (let i = 0; i < n; i++) {
        const cx = Math.random() * w, cy = h * (0.12 + Math.random() * 0.34), r = 18 + Math.random() * (kind === 'clear' ? 40 : 70);
        for (let j = 0; j < 7; j++) {
          const px = cx + (Math.random() - 0.5) * r * 2.2, py = cy + (Math.random() - 0.5) * r * 0.5, pr = r * (0.4 + Math.random() * 0.6);
          const g2 = x.createRadialGradient(px, py, 0, px, py, pr);
          const shade = 235 + Math.floor(Math.random() * 20);
          g2.addColorStop(0, `rgba(${shade},${shade},${shade + 2},${kind === 'clear' ? 0.5 : 0.7})`); g2.addColorStop(1, 'rgba(255,255,255,0)');
          x.fillStyle = g2; x.beginPath(); x.arc(px, py, pr, 0, Math.PI * 2); x.fill();
        }
      }
    });
  }
  function ribbonTex(H) {
    return H.canvasTex(2048, 64, (x, w, h) => {
      x.fillStyle = '#05070c'; x.fillRect(0, 0, w, h);
      const n = 10, seg = w / n;
      const pal = [['#1d4ed8', '#fff'], ['#dc2626', '#fff'], ['#facc15', '#111'], ['#059669', '#fff'], ['#7c3aed', '#fff']];
      for (let i = 0; i < n; i++) {
        const [bgc, fg] = pal[i % pal.length];
        x.fillStyle = bgc; x.fillRect(i * seg + 2, 4, seg - 4, h - 8);
        x.fillStyle = fg; x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(AD_TEXTS[i % AD_TEXTS.length], i * seg + seg / 2, h / 2 + 2);
      }
      // LED 점 무늬
      x.fillStyle = 'rgba(0,0,0,.28)';
      for (let yy = 0; yy < h; yy += 4) x.fillRect(0, yy, w, 1);
      for (let xx = 0; xx < w; xx += 4) x.fillRect(xx, 0, 1, h);
    }, true);
  }
  function windowTex(H) {
    return H.canvasTex(128, 256, (x, w, h) => {
      x.fillStyle = '#5d6b7d'; x.fillRect(0, 0, w, h);
      for (let yy = 6; yy < h; yy += 12) for (let xx = 6; xx < w; xx += 10) {
        x.fillStyle = Math.random() < 0.3 ? '#cfe3f7' : Math.random() < 0.5 ? '#8fa6bf' : '#3e4a59'; x.fillRect(xx, yy, 6, 8);
      }
    }, true);
  }

  // 전광판: 캔버스에 점수를 그리고, 점수가 바뀔 때만 다시 그린다
  function makeScreen(H, st, w, h) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const sc = { c, tex, key: '' };
    st.screens.push(sc);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  }
  function drawScreen(sc, g, TEAM) {
    const s = g ? g.sport : null;
    const key = g ? `${g.score.A}:${g.score.B}:${Math.floor(g.t)}:${g.cele ? g.cele.t0 : ''}` : 'menu';
    if (key === sc.key) return;
    sc.key = key;
    const x = sc.c.getContext('2d'), w = sc.c.width, h = sc.c.height;
    x.fillStyle = '#05070c'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#1f2937'; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, h - 6);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    if (!g) { x.fillStyle = '#facc15'; x.font = 'bold 64px sans-serif'; x.fillText('THE REFEREE', w / 2, h / 2); }
    else {
      const ageC = g.cele ? (g.clock || 0) - g.cele.t0 : 99;
      if (g.cele && g.cele.text && ageC < 4) {
        x.fillStyle = TEAM[g.cele.team].css; x.fillRect(0, 0, w, h);
        x.fillStyle = '#fff'; x.font = '900 italic 92px sans-serif'; x.fillText(g.cele.text, w / 2, h * 0.45);
        x.font = 'bold 34px sans-serif'; x.fillText(g.teamName(g.cele.team), w / 2, h * 0.8);
      } else {
        x.font = 'bold 30px sans-serif';
        x.fillStyle = TEAM.A.css; x.fillText(g.teamName('A'), w * 0.25, 46);
        x.fillStyle = TEAM.B.css; x.fillText(g.teamName('B'), w * 0.75, 46);
        x.fillStyle = '#fff'; x.font = 'bold 110px monospace';
        x.fillText(String(g.score.A), w * 0.25, h * 0.58); x.fillText(String(g.score.B), w * 0.75, h * 0.58);
        x.fillStyle = '#facc15'; x.font = 'bold 30px monospace';
        x.fillText(s.clock(Math.min(1, g.t / s.duration), g), w / 2, h * 0.88);
        x.fillStyle = '#64748b'; x.fillText(':', w / 2, h * 0.56);
      }
    }
    sc.tex.needsUpdate = true;
  }

  // ---------- 짓기 ----------
  V.build = function (st, hx0, hz0, H) {
    const { s, root, L, D, fs } = st;
    const c = CFG[s.id] || CFG.soccer;
    const { M, box, cyl, mesh, glow } = H;
    st.screens = []; st.ribbons = [];
    const hx = Math.max(hx0, c.ax || 0), hz = Math.max(hz0, c.az || 0);
    const A0 = hx + c.gap, B0 = hz + c.gap;
    st.lim = [hx0 + c.gap * 0.3, hz0 + c.gap * 0.3]; // 심판이 걸어 다닐 수 있는 범위 (광고판 안쪽)
    if (c.ax) st.lim[0] = hx - 1;
    const path = rrPath(A0, B0, c.corner, 1.5);
    // 야구: 홈(+Z) 쪽과 양쪽 파울 라인만 감싸는 말굽 모양
    let segPath = path, closed = true;
    if (c.horseshoe) {
      const lim = -D * 0.08;
      const idx = path.map((p, i) => (p.z > lim ? i : -1)).filter(i => i >= 0);
      // 길이 이어지도록 시작점을 돌려서 자른다
      let start = idx[0];
      for (let k = 0; k < idx.length; k++) { const i = idx[k], prevI = (i - 1 + path.length) % path.length; if (path[prevI].z <= lim) { start = i; break; } }
      segPath = []; for (let k = 0; k < path.length; k++) { const p = path[(start + k) % path.length]; if (p.z <= lim) break; segPath.push(p); }
      closed = false;
    }
    const concrete = M(c.concrete || 0x6b7280, 0.95);
    const stepMat = M(c.outdoor ? 0x7d828c : 0x2a2d35, 0.95), riserMat = M(c.outdoor ? 0x5f646e : 0x1d2027, 0.95);
    const seats = [], empty = [];
    let off = 0, topY = 0, tierFront = [];
    c.tiers.forEach((t, ti) => {
      if (ti > 0) off += t.gapBack || 2;
      const y0 = ti === 0 ? t.base : topY + (t.lift || 3);
      tierFront.push({ off, y: y0 });
      const tops = new Strip(), risers = new Strip();
      for (let r = 0; r < t.rows; r++) {
        const o = off + r * t.depth, y = y0 + r * t.rise;
        tops.add(segPath, closed, o, y, o + t.depth, y, 1);
        risers.add(segPath, closed, o, ti === 0 && r === 0 ? 0 : y - t.rise, o, y, 1);
        walk(segPath, closed, o + t.depth * 0.45, c.spacing, (x, z, nx, nz, along) => {
          if (((along % 16) + 16) % 16 < 1.0) return; // 계단 통로
          const yaw = Math.atan2(-nx, -nz);
          (Math.random() < c.fill ? seats : empty).push([x, y, z, yaw]);
        });
      }
      const tm = tops.mesh(stepMat), rm = risers.mesh(riserMat);
      tm.material.side = THREE.DoubleSide; rm.material.side = THREE.DoubleSide;
      root.add(tm); root.add(rm);
      // 2층 아래를 받치는 기둥과 바닥판(그늘진 아래면)
      if (ti > 0) {
        const under = new Strip(); under.add(segPath, closed, off, y0 - 0.35, off + t.rows * t.depth, y0 - 0.35 + (t.rows - 1) * t.rise, 1);
        const um = under.mesh(M(0x3b3f47, 1, { side: THREE.DoubleSide })); root.add(um);
        walk(segPath, closed, off + t.rows * t.depth - 0.6, 14, (x, z) => { cyl(root, 0.35, y0 + (t.rows - 1) * t.rise, concrete, x, (y0 + (t.rows - 1) * t.rise) / 2, z, 8); });
      }
      off += t.rows * t.depth;
      topY = y0 + (t.rows - 1) * t.rise;
    });
    st.standOff = { A0, B0, end: off, topY };

    // 2층 앞 LED 광고 띠 (흐른다)
    if (c.ribbon && c.tiers.length > 1) {
      const f = tierFront[1], rt = ribbonTex(H), rs = new Strip();
      rs.add(segPath, closed, f.off - 0.05, f.y - 1.3, f.off - 0.05, f.y - 0.1, 24);
      const rm = rs.mesh(new THREE.MeshBasicMaterial({ map: rt, side: THREE.DoubleSide, toneMapped: false }));
      root.add(rm); st.ribbons.push(rt);
    }
    // 1층 앞 광고판도 LED로
    {
      const rt = ribbonTex(H), rs = new Strip();
      rs.add(rrPath(hx + c.gap * 0.45, hz + c.gap * 0.45, Math.max(1, c.corner - c.gap * 0.55), 1.5), true, 0, 0, 0, 0.9, 16);
      root.add(rs.mesh(new THREE.MeshBasicMaterial({ map: rt, side: THREE.DoubleSide, toneMapped: false })));
      st.ribbons.push(rt);
    }

    // 관중 + 빈 의자
    buildCrowd(st, seats, empty, c, H);

    // 바깥: 하늘·지붕 또는 천장
    if (c.outdoor) buildOutdoor(st, c, segPath, closed, H);
    else buildIndoor(st, c, path, H);
    if (c.extraCourts) extraCourts(st, c, H);
    if (c.extraTables) extraTables(st, c, H);
    // 메뉴 화면 카메라: 1층 관중석 위를 타원으로 돈다 (지붕·전광판·천장에 부딪히지 않게)
    const t0 = c.tiers[0];
    if (c.orbit) st.orbit = { a: A0 * c.orbit[0], b: B0 * c.orbit[0], h: c.orbit[1] };
    else st.orbit = { a: A0 + 3, b: B0 + 3, h: t0.base + (3 / t0.depth) * t0.rise + (c.outdoor ? 9 : 5) };
  };

  function buildCrowd(st, seats, empty, c, H) {
    const { root } = st;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), col = new THREE.Color();
    // 빈 의자: 앉는 판 + 등받이 (인스턴스)
    if (empty.length) {
      const seatGeo = new THREE.BoxGeometry(0.46, 0.08, 0.4); seatGeo.translate(0, 0.42, 0.02);
      const backGeo = new THREE.BoxGeometry(0.46, 0.42, 0.06); backGeo.translate(0, 0.64, -0.19);
      const sm = new THREE.InstancedMesh(seatGeo, H.M(0xffffff, 0.6), empty.length);
      const bm = new THREE.InstancedMesh(backGeo, H.M(0xffffff, 0.6), empty.length);
      empty.forEach(([x, y, z, yaw], i) => {
        e.set(0, yaw, 0); q.setFromEuler(e); p.set(x, y, z); m4.compose(p, q, one);
        sm.setMatrixAt(i, m4); bm.setMatrixAt(i, m4);
        col.setHex(Math.random() < 0.85 ? c.seat : c.seatAlt);
        sm.setColorAt(i, col); bm.setColorAt(i, col);
      });
      root.add(sm); root.add(bm);
    }
    // 관중: 몸 + 머리. 들썩임은 셰이더에서 (열기 uAmp)
    const n = seats.length;
    st.seats = seats;
    if (!n) return;
    const bodyGeo = new THREE.BoxGeometry(0.42, 0.62, 0.3); bodyGeo.translate(0, 0.62, 0);
    const headGeo = new THREE.IcosahedronGeometry(0.12, 1); headGeo.translate(0, 1.06, 0.02);
    const ph = new Float32Array(n), rate = new Float32Array(n);
    for (let i = 0; i < n; i++) { ph[i] = Math.random() * 6.28; rate[i] = 0.6 + Math.random() * 0.8; }
    for (const gm of [bodyGeo, headGeo]) {
      gm.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
      gm.setAttribute('aRate', new THREE.InstancedBufferAttribute(rate, 1));
    }
    const crowdMat = () => {
      const m = H.M(0xffffff, 0.85);
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, H.U);
        sh.vertexShader = 'attribute float aPhase;\nattribute float aRate;\nuniform float uTime;\nuniform float uAmp;\nuniform float uSpeed;\n' +
          sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += max(0.0, sin(uTime * uSpeed * aRate + aPhase)) * uAmp;');
      };
      return m;
    };
    const bodies = new THREE.InstancedMesh(bodyGeo, crowdMat(), n);
    const heads = new THREE.InstancedMesh(headGeo, crowdMat(), n);
    const skins = FIG.SKINS;
    seats.forEach(([x, y, z, yaw], i) => {
      e.set(0, yaw, 0); q.setFromEuler(e); p.set(x, y, z); m4.compose(p, q, one);
      bodies.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
      let cc;
      if (Math.random() < 0.5) cc = x < 0 ? (Math.random() < 0.8 ? '#3b82f6' : '#93c5fd') : (Math.random() < 0.8 ? '#ef4444' : '#fca5a5');
      else cc = CROWD_COLORS[Math.floor(Math.random() * CROWD_COLORS.length)];
      bodies.setColorAt(i, col.set(cc));
      heads.setColorAt(i, col.setHex(skins[Math.floor(Math.random() * skins.length)]));
    });
    root.add(bodies); root.add(heads);
  }

  function buildOutdoor(st, c, segPath, closed, H) {
    const { root, s, L, D, big, scene } = st;
    const { M, box, cyl, glow } = H;
    // 하늘 (낮)
    const R = big * 5 + 200;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16), new THREE.MeshBasicMaterial({ map: skyTex(H, c.sky), side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.renderOrder = -1; root.add(dome);
    const horizon = c.sky === 'clear' ? 0xbcd9f5 : 0xd6e2ee;
    scene.background = new THREE.Color(horizon);
    scene.fog = new THREE.Fog(horizon, big * 3 + 60, R * 0.95);
    if (st.hemi) { st.hemi.color.set(0xe3efff); st.hemi.groundColor.set(0x5b6650); st.hemi.intensity = 0.9; }
    if (st.key) { st.key.intensity = 1.25; st.key.color.set(0xfff3dd); }
    const so = st.standOff;
    // 축구: 관중석 위를 덮는 링 지붕 (가운데는 하늘이 보인다)
    if (c.roof) {
      const y0 = so.topY + 5.5, inner = so.end - (c.tiers[1].rows * c.tiers[1].depth) - 6, outer = so.end + 2;
      const rs = new H.Strip(); rs.add(segPath, closed, inner, y0, outer, y0 + 3.5, 1);
      root.add(rs.mesh(M(0x2e333b, 0.8, { side: THREE.DoubleSide, metalness: 0.3 })));
      const top = new H.Strip(); top.add(segPath, closed, inner, y0 + 0.6, outer, y0 + 4.1, 1);
      root.add(top.mesh(M(0xd9dde3, 0.6, { side: THREE.DoubleSide })));
      // 안쪽 테두리 조명 띠
      const lt = new H.Strip(); lt.add(segPath, closed, inner, y0 - 0.15, inner, y0 + 0.6, 1);
      root.add(lt.mesh(new THREE.MeshBasicMaterial({ color: 0xfff8e1, side: THREE.DoubleSide })));
      // 지붕 트러스(방사 보)와 기둥
      walk(segPath, closed, inner, 8, (x, z, nx, nz) => {
        const len = outer - inner, b = box(root, 0.35, 0.6, len, M(0x5b616b, 0.7, { metalness: 0.4 }), x + nx * len / 2, y0 + 1.6, z + nz * len / 2, false);
        b.rotation.y = Math.atan2(nx, nz); b.rotation.x = -Math.atan2(3.5, len);
      });
      walk(segPath, closed, outer - 1, 24, (x, z) => { cyl(root, 0.5, y0 + 3.5, M(0x8a9099, 0.6), x, (y0 + 3.5) / 2, z, 8); });
    }
    // 조명탑 (야구)
    if (c.towers) {
      const Hh = so.topY + 18;
      walk(segPath, closed, so.end + 1, Math.max(60, so.end * 3), (x, z, nx, nz) => {
        cyl(root, 0.6, Hh, M(0x9aa0a6, 0.6, { metalness: 0.4 }), x, Hh / 2, z, 8);
        const pnl = box(root, 9, 5, 0.6, M(0xffffff, 0.3, { emissive: 0xfff6d8, emissiveIntensity: 0.8 }), x, Hh + 2, z, false);
        pnl.lookAt(0, 0, 0);
      });
    }
    // 전광판
    if (c.screens === 'corners') {
      const so2 = st.standOff, y = so2.topY + 1;
      for (const [sx, sz] of [[1, -1], [-1, 1]]) {
        const x = sx * (so2.A0 + so2.end * 0.55), z = sz * (so2.B0 + so2.end * 0.55);
        const sc = makeScreen(H, st, 16, 8); sc.position.set(x, y + 4, z); sc.lookAt(0, y + 2, 0); root.add(sc);
        const back = box(root, 16.6, 8.6, 0.5, M(0x1f2937, 0.7), x, y + 4, z, false); back.lookAt(0, y + 2, 0); back.translateZ(-0.3);
        cyl(root, 0.4, y, M(0x6b7280, 0.6), x, y / 2, z, 8);
      }
    }
    if (c.screens === 'center' || c.skyline) {
      const home = [(BB.home[0] - 0.5) * L, (BB.home[1] - 0.5) * D];
      const fenceR = 0.75 * D;
      // 외야 관람석 (펜스 뒤 낮은 계단)
      const arcPts = [];
      for (let i = 0; i <= 40; i++) { const a = -Math.PI * 0.78 + (Math.PI * 0.56) * i / 40, cc = Math.cos(a), sn = Math.sin(a); arcPts.push({ x: home[0] + cc * (fenceR + 2), z: home[1] + sn * (fenceR + 2), nx: cc, nz: sn }); }
      const tops = new H.Strip(), ris = new H.Strip(), bl = [];
      for (let r = 0; r < 9; r++) {
        const o = r * 0.9, y = 3.4 + r * 0.45;
        tops.add(arcPts, false, o, y, o + 0.9, y, 1); ris.add(arcPts, false, o, r === 0 ? 0 : y - 0.45, o, y, 1);
        walk(arcPts, false, o + 0.4, 1.05, (x, z, nx, nz) => { if (Math.random() < 0.35) bl.push([x, y, z, Math.atan2(-nx, -nz)]); });
      }
      root.add(tops.mesh(M(0x7d828c, 0.95, { side: THREE.DoubleSide }))); root.add(ris.mesh(M(0x5f646e, 0.95, { side: THREE.DoubleSide })));
      if (bl.length) buildCrowd({ root, seats: null }, bl, [], c, H);
      // 중앙 전광판
      const cx = home[0], cz = home[1] - fenceR - 16, y = 16;
      const sc = makeScreen(H, st, 26, 13); sc.position.set(cx, y, cz); sc.lookAt(home[0], y * 0.6, home[1]); root.add(sc);
      box(root, 27, 14, 0.8, M(0x1f2937, 0.7), cx, y, cz - 0.6, false);
      for (const dx of [-9, 9]) box(root, 1, y - 6, 1, M(0x4b5563, 0.6), cx + dx, (y - 6) / 2, cz - 0.6, false);
      // 도시 건물
      const wt = windowTex(H);
      for (let i = 0; i < 26; i++) {
        const a = -Math.PI * 0.95 + Math.PI * 0.9 * Math.random(), dist = fenceR + 60 + Math.random() * 90;
        const w = 10 + Math.random() * 16, h = 20 + Math.random() * (i < 4 ? 110 : 55);
        const t = wt.clone(); t.needsUpdate = true; t.repeat.set(w / 12, h / 24);
        const b = box(root, w, h, w, M(0xffffff, 0.8, { map: t }), home[0] + Math.cos(a) * dist, h / 2, home[1] + Math.sin(a) * dist, false);
        b.rotation.y = Math.random();
      }
    }
  }

  function buildIndoor(st, c, path, H) {
    const { root, scene } = st;
    const { M, box, glow } = H;
    const so = st.standOff;
    const ceilY = so.topY + 6.5;
    st.ceilY = ceilY;
    const A = so.A0 + so.end + 1.5, B = so.B0 + so.end + 1.5;
    scene.background = new THREE.Color(0x07080b);
    // 벽 (맨 뒷줄 뒤 → 천장)
    const wall = new H.Strip(); wall.add(path, true, so.end + 0.5, 0, so.end + 0.5, ceilY, 1);
    root.add(wall.mesh(M(c.wall || 0x1f2937, 0.95, { side: THREE.DoubleSide })));
    // 천장 + 트러스 격자
    const ceil = box(root, A * 2 + 4, 0.4, B * 2 + 4, M(c.ceiling, 0.9), 0, ceilY + 0.2, 0, false);
    ceil.material.side = THREE.DoubleSide;
    const tm = M(c.truss, 0.7, { metalness: 0.4 });
    for (let x = -A; x <= A; x += 5) box(root, 0.25, 0.9, B * 2, tm, x, ceilY - 0.6, 0, false);
    for (let z = -B; z <= B; z += 5) box(root, A * 2, 0.25, 0.25, tm, 0, ceilY - 1.0, z, false);
    // 조명: 천장 아래 밝은 등
    const lamp = M(0xffffff, 0.3, { emissive: 0xfff6d8, emissiveIntensity: 1.3 });
    for (let x = -A * 0.6; x <= A * 0.6 + 0.1; x += A * 0.3) for (const z of [-B * 0.45, B * 0.45]) {
      box(root, 1.4, 0.3, 0.8, lamp, x, ceilY - 1.3, z, false);
      glow(root, x, ceilY - 1.6, z, 5, 0.5);
    }
    // 가운데 매달린 사면 전광판
    if (c.jumbotron) {
      const y = Math.max(st.s.id === 'tabletennis' ? 7 : 11, ceilY - 6), w = Math.min(7, st.L * 0.3 + 2), h = w * 0.55;
      const g = new THREE.Group(); g.position.set(0, y, 0); root.add(g);
      const bodyM = M(0x111827, 0.6);
      const bx = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.75), bodyM); g.add(bx);
      [[0, w * 0.375 + 0.01, 0], [Math.PI, -w * 0.375 - 0.01, 0]].forEach(([ry, z]) => { const sc = makeScreen(H, st, w * 0.92, h * 0.86); sc.position.set(0, 0, z); sc.rotation.y = ry; g.add(sc); });
      [[Math.PI / 2, w / 2 + 0.01], [-Math.PI / 2, -w / 2 - 0.01]].forEach(([ry, x]) => { const sc = makeScreen(H, st, w * 0.7, h * 0.86); sc.position.set(x, 0, 0); sc.rotation.y = ry; g.add(sc); });
      const ring = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.35, w * 0.75 + 0.3), new THREE.MeshBasicMaterial({ color: 0x2563eb }));
      ring.position.y = -h / 2 - 0.25; g.add(ring);
      for (const sx of [-1, 1]) { const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, ceilY - y), M(0x333333, 0.5)); cable.position.set(sx * w * 0.35, (ceilY - y) / 2 + h / 2, 0); g.add(cable); }
    }
    // 벽 전광판 (양 끝)
    if (c.wallScreens) {
      for (const sx of [-1, 1]) {
        const sc = makeScreen(H, st, 10, 5); sc.position.set(sx * (so.A0 + so.end + 0.3), so.topY + 2.8, 0); sc.rotation.y = -sx * Math.PI / 2; root.add(sc);
      }
    }
    // 배구: 천장에서 늘어뜨린 현수막
    if (c.banners) {
      const cols = ['#2563eb', '#dc2626', '#0ea5e9', '#f59e0b'];
      for (let i = 0; i < 8; i++) {
        const t = H.canvasTex(128, 512, (x, w, h) => {
          const cc = cols[i % cols.length];
          const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff'); gr.addColorStop(1, cc);
          x.fillStyle = gr; x.fillRect(0, 0, w, h);
          x.fillStyle = cc; x.beginPath(); x.arc(w / 2, h * 0.35, 34, 0, Math.PI * 2); x.fill();
          x.fillRect(w / 2 - 30, h * 0.35 + 30, 60, 120);
          x.fillStyle = '#fff'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.fillText(String(i + 1), w / 2, h * 0.9);
        });
        const p = new THREE.Mesh(new THREE.PlaneGeometry(2, 8), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
        p.position.set(-so.A0 * 0.9 + i * so.A0 * 0.26, ceilY - 5, -(so.B0 + 2)); root.add(p);
      }
    }
    // 배드민턴: 한쪽 위에 걸린 깃발 줄
    if (c.flags) {
      for (let i = 0; i < 22; i++) {
        const t = H.canvasTex(96, 64, (x, w, h) => {
          const pal = ['#dc2626', '#ffffff', '#2563eb', '#16a34a', '#facc15', '#111111', '#f97316'];
          const a = pal[i % 7], b = pal[(i * 3 + 1) % 7], cc = pal[(i * 5 + 2) % 7];
          if (i % 2) { x.fillStyle = a; x.fillRect(0, 0, w / 3, h); x.fillStyle = b; x.fillRect(w / 3, 0, w / 3, h); x.fillStyle = cc; x.fillRect(w * 2 / 3, 0, w / 3, h); }
          else { x.fillStyle = a; x.fillRect(0, 0, w, h / 3); x.fillStyle = b; x.fillRect(0, h / 3, w, h / 3); x.fillStyle = cc; x.fillRect(0, h * 2 / 3, w, h / 3); }
        });
        const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
        p.position.set(-so.A0 * 0.85 + i * so.A0 * 0.08, ceilY - 3, -(so.B0 + so.end * 0.5)); root.add(p);
      }
    }
  }

  // 배드민턴: 옆에 코트 두 개 더 (경기 없음)
  function extraCourts(st, c, H) {
    const { root, s, L, D } = st;
    const t = H.canvasTex(1100, 500, (x, w, h) => { s.drawField(x, (px, py) => [px * w, py * h], { x: 0, y: 0, w, h }); });
    const post = H.M(0xd1d5db, 0.4, { metalness: 0.4 }), netM = H.netMat(D / 0.1, 7.6, 0.9);
    for (const sx of [-1, 1]) {
      const cx = sx * (L + 4.5);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(L, D), H.M(0xffffff, 0.6, { map: t }));
      p.rotation.x = -Math.PI / 2; p.position.set(cx, 0.005, 0); p.receiveShadow = true; root.add(p);
      for (const z of [-D / 2 - 0.3, D / 2 + 0.3]) H.cyl(root, 0.045, 1.6, post, cx, 0.8, z, 8);
      const n = new THREE.Mesh(new THREE.PlaneGeometry(D + 0.6, 0.76), netM); n.rotation.y = Math.PI / 2; n.position.set(cx, 1.17, 0); root.add(n);
    }
    // 코트를 둘러싼 보라색 광고판
    const bm = H.M(c.boards || 0x5b21b6, 0.6, { emissive: c.boards || 0x5b21b6, emissiveIntensity: 0.25 });
    for (const sx of [-1, 0, 1]) {
      const cx = sx * (L + 4.5);
      for (const sz of [-1, 1]) H.box(root, L + 3, 0.7, 0.1, bm, cx, 0.35, sz * (D / 2 + 2.2), false);
    }
  }

  // 탁구: 옆에 칸막이로 나뉜 테이블 몇 개 더
  function extraTables(st, c, H) {
    const { root, s, L, D } = st;
    const t = H.canvasTex(548, 305, (x, w, h) => { s.drawField(x, (px, py) => [px * w, py * h], { x: 0, y: 0, w, h }); x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, h - 6); });
    const blue = H.M(0x174f8c, 0.5), leg = H.M(0x222222, 0.6);
    const bar = H.M(0x6d28d9, 0.65, { emissive: 0x4c1d95, emissiveIntensity: 0.25 });
    const red = H.M(0xb4232f, 0.6);
    for (const cx of [-14, 14]) {
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(13, 8.8), red); fl.rotation.x = -Math.PI / 2; fl.position.set(cx, 0.004, 0); fl.receiveShadow = true; root.add(fl);
      H.box(root, L, 0.03, D, [blue, blue, H.M(0xffffff, 0.4, { map: t }), blue, blue, blue], cx, 0.745, 0);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) H.box(root, 0.06, 0.73, 0.06, leg, cx + sx * (L / 2 - 0.25), 0.365, sz * (D / 2 - 0.2));
      H.box(root, 0.012, 0.15, D + 0.3, H.M(0x222222, 0.7, { transparent: true, opacity: 0.6 }), cx, 0.835, 0, false);
      for (const sz of [-1, 1]) H.box(root, 13, 0.75, 0.05, bar, cx, 0.375, sz * 4.4, false);
      for (const sx of [-1, 1]) H.box(root, 0.05, 0.75, 8.8, bar, cx + sx * 6.5, 0.375, 0, false);
    }
  }

  // 매 프레임: 전광판 점수, LED 띠 흐르기
  V.update = function (st, g, dt, TEAM) {
    if (st.ribbons) for (const t of st.ribbons) t.offset.x = (t.offset.x + dt * 0.035) % 1;
    if (st.screens) {
      st.screenT = (st.screenT || 0) - dt;
      if (st.screenT <= 0) { st.screenT = 0.25; for (const sc of st.screens) drawScreen(sc, g, TEAM); }
    }
  };
  V.Strip = Strip;
  return V;
})();
