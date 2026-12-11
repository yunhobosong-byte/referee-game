// 3D 경기 화면: 경기장, 관중석, 선수, 공, 카메라(중계 시점 / 심판 시점).
// 경기 진행은 referee.js가 0~1 좌표로 계산하고, 여기서는 그 좌표를 실제 크기(미터)의 3D 장면으로 옮겨 그린다.
// x(0~1) → 경기장 길이 방향 X, y(0~1) → 너비 방향 Z. 중계 카메라는 +Z 쪽(2D 화면의 아래쪽)에서 본다.
'use strict';

const V3 = (() => {
  const api = { ok: false, mode: 'tv' };
  // 종목별 경기장 실제 크기(미터): [길이, 너비]
  const DIM = { soccer: [105, 68], basketball: [28, 15], volleyball: [18, 9], badminton: [13.4, 6.1], tabletennis: [2.74, 1.525], baseball: [135, 108] };
  const INDOOR = { basketball: 1, volleyball: 1, badminton: 1, tabletennis: 1 };
  const FSCALE = { soccer: 1.2, baseball: 1.3 };          // 넓은 경기장은 선수를 조금 크게
  const BALL_R = { soccer: 0.11, basketball: 0.12, volleyball: 0.105, badminton: 0.04, tabletennis: 0.02, baseball: 0.037 };
  const BALL_VIS = { soccer: 1.8, baseball: 3.2, tabletennis: 1.3 };   // 멀리서도 보이게 키우는 배율
  const BALL_COL = { soccer: 0xffffff, basketball: 0xe8742a, volleyball: 0xffe680, tabletennis: 0xff9a3c, baseball: 0xf7f5ee };
  const TEAM = {
    A: { shirt: 0x2563eb, shorts: 0x1e3a8a, socks: 0x93c5fd, css: '#3b82f6' },
    B: { shirt: 0xdc2626, shorts: 0x7f1d1d, socks: 0xfca5a5, css: '#ef4444' }
  };
  const NET_SPEC = { volleyball: { top: 2.43, h: 1.0, ext: 0.08 }, badminton: { top: 1.55, h: 0.76, ext: 0.06 } };

  let renderer = null, cam = null, cv3 = null, W = 1, H = 1;
  let S = null;                 // 지금 지어 둔 장면
  let lastNow = 0, camReady = false;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), ballLook = new THREE.Vector3();
  const tv = new THREE.Vector3();
  const U = { uTime: { value: 0 }, uAmp: { value: 0.1 }, uSpeed: { value: 3 } }; // 관중 들썩임

  api.init = function () {
    cv3 = document.getElementById('field3d');
    if (!cv3 || typeof THREE === 'undefined') return;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cv3, antialias: true, powerPreference: 'high-performance' });
    } catch (e) { renderer = null; return; }
    if (!renderer || !renderer.getContext()) return;
    // 그래픽 카드가 버거우면 브라우저가 3D를 잠깐 끊는다(context lost). 그동안 검은 화면 대신 2D 화면을 그리고, 돌아오면 다시 짓는다.
    cv3.addEventListener('webglcontextlost', e => { e.preventDefault(); api.lost = true; document.body.classList.remove('is3d'); }, false);
    cv3.addEventListener('webglcontextrestored', () => { api.lost = false; S = null; camReady = false; document.body.classList.add('is3d'); }, false);
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    cam = new THREE.PerspectiveCamera(40, 1, 0.05, 3000);
    api.ok = true;
    document.body.classList.add('is3d');
  };

  api.resize = function (w, h) {
    if (!api.ok) return;
    W = Math.max(1, w); H = Math.max(1, h);
    renderer.setSize(W, H, false);
    cam.aspect = W / H; cam.updateProjectionMatrix();
  };

  api.gl = () => renderer;
  api.toggleMode = function () { api.mode = api.mode === 'tv' ? 'ref' : 'tv'; return api.mode; };

  // ---------------- 도구 ----------------
  const M = (c, r, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r == null ? 0.7 : r, metalness: 0 }, extra || {}));
  function mesh(geo, mat, parent, x, y, z, shadow) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (shadow !== false) { m.castShadow = true; m.receiveShadow = true; }
    parent.add(m);
    return m;
  }
  function box(parent, w, h, d, mat, x, y, z, shadow) { return mesh(new THREE.BoxGeometry(w, h, d), mat, parent, x, y, z, shadow); }
  function cyl(parent, r, h, mat, x, y, z, seg) { return mesh(new THREE.CylinderGeometry(r, r, h, seg || 12), mat, parent, x, y, z); }
  // 두 점 사이 원기둥 (기둥, 크로스바 등)
  function rod(parent, a, b, r, mat) {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const m = mesh(new THREE.CylinderGeometry(r, r, len, 10), mat, parent);
    m.position.addVectors(a, b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return m;
  }
  function canvasTex(w, h, fn, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    return t;
  }
  let netTexCache = null;
  function netTex() {
    if (netTexCache) return netTexCache;
    return (netTexCache = canvasTex(64, 64, (x, w, h) => {
      x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(245,245,245,.9)'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(0, 1); x.lineTo(w, 1); x.moveTo(1, 0); x.lineTo(1, h); x.stroke();
    }, true));
  }
  function netMat(rx, ry, op) {
    const t = netTex().clone(); t.needsUpdate = true; t.repeat.set(rx, ry);
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: op == null ? 1 : op, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false, alphaTest: 0.05 });
  }
  let glowTexCache = null;
  function glowTex() {
    return glowTexCache || (glowTexCache = canvasTex(64, 64, (x, w) => {
      const gr = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,248,220,.6)'); gr.addColorStop(1, 'rgba(255,248,220,0)');
      x.fillStyle = gr; x.fillRect(0, 0, w, w);
    }));
  }
  function glow(parent, x, y, z, size, op) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, opacity: op == null ? 0.9 : op, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    sp.position.set(x, y, z); sp.scale.set(size, size, 1);
    parent.add(sp);
    return sp;
  }
  let shadowTexCache = null;
  function shadowTex() {
    return shadowTexCache || (shadowTexCache = canvasTex(64, 64, (x, w) => {
      const gr = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = gr; x.fillRect(0, 0, w, w);
    }));
  }

  // 경기장 바닥 그림: 2D에서 쓰던 종목별 drawField를 그대로 큰 캔버스에 그려 텍스처로 쓴다
  function fieldTexture(s, ex, ey, plain, surround) {
    const base = 900;
    const rw = base, rh = base / s.aspect;
    const wN = 1 + 2 * ex, hN = 1 + 2 * ey;
    const maxPx = Math.min(4096, renderer.capabilities.maxTextureSize);
    const k = Math.min(2.4, maxPx / (rw * wN), maxPx / (rh * hN));
    return canvasTex(Math.round(rw * wN * k), Math.round(rh * hN * k), (x) => {
      x.scale(k, k);
      x.fillStyle = surround || s.surround || (INDOOR[s.id] ? '#3a2e28' : '#1f5a24');
      x.fillRect(0, 0, rw * wN, rh * hN);
      if (plain) return;
      const r = { x: ex * rw, y: ey * rh, w: rw, h: rh };
      s.drawField(x, (px, py) => [r.x + px * r.w, r.y + py * r.h], r);
    });
  }

  function adTexture() {
    return canvasTex(1024, 64, (x, w, h) => {
      const n = 8, seg = w / n;
      for (let i = 0; i < n; i++) {
        const gr = x.createLinearGradient(0, 0, 0, h);
        const c = i % 2 ? ['#1f6feb', '#0b3a8a'] : ['#c81e1e', '#6b0f0f'];
        gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
        x.fillStyle = gr; x.fillRect(i * seg, 0, seg - 3, h);
        x.fillStyle = '#fff'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(AD_TEXTS[i % AD_TEXTS.length], i * seg + seg / 2, h / 2 + 2);
      }
    }, true);
  }

  // ---------------- 장면 만들기 ----------------
  function build(s) {
    const [L, D] = DIM[s.id] || [100, 100 / s.aspect];
    const indoor = !!INDOOR[s.id];
    const fs = FSCALE[s.id] || 1;
    const scene = new THREE.Scene();
    const bgc = indoor ? 0x0b0e15 : 0x04060c;
    scene.background = new THREE.Color(bgc);
    const big = Math.max(L, D, s.id === 'tabletennis' ? 14 : 0);
    scene.fog = new THREE.Fog(bgc, big * 2.4 + 40, big * 6 + 160);
    const root = new THREE.Group(); scene.add(root);
    const st = { s, L, D, fs, indoor, big, scene, root, figs: [], t: 0 };

    // 조명
    const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x4a4a40, indoor ? 0.8 : 0.72);
    scene.add(hemi); st.hemi = hemi;
    const key = new THREE.DirectionalLight(0xfff1d6, indoor ? 0.75 : 0.95);
    key.position.set(-big * 0.35, big * 0.9 + 8, big * 0.45 + 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    const sc = key.shadow.camera, ext = Math.max(L, D) * 0.62 + (s.id === 'tabletennis' ? 4 : 3);
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 0.5; sc.far = big * 3 + 40;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.04;
    scene.add(key); scene.add(key.target); st.key = key;
    const fill = new THREE.DirectionalLight(0x9fb7ff, 0.45); // 심판 시점에서 조명 반대쪽을 볼 때도 어둡지 않게
    fill.position.set(big * 0.4, big * 0.5, -big * 0.6); scene.add(fill);

    // 바닥
    const [px, py] = s.pad || [0, 0];
    const marg = s.id === 'tabletennis' ? 0 : Math.min(6, Math.max(L, D) * 0.06);
    const ex = px + marg / L, ey = py + marg / D;
    let hx = L * (0.5 + ex), hz = D * (0.5 + ey);
    if (s.id === 'tabletennis') { hx = 7; hz = 4.6; }
    const tt = s.id === 'tabletennis';
    const VC = (typeof VENUE !== 'undefined') ? VENUE.cfg(s.id) : {};
    const ftex = fieldTexture(s, ex, ey, tt, VC.surround);
    const floorMat = M(0xffffff, indoor ? 0.55 : 0.92, { map: ftex });
    const floor = mesh(new THREE.PlaneGeometry(tt ? hx * 2 : L * (1 + 2 * ex), tt ? hz * 2 : D * (1 + 2 * ey)), floorMat, root, 0, 0, 0);
    floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    const outer = mesh(new THREE.PlaneGeometry(big * 8 + 300, big * 8 + 300), M(VC.floor || (indoor ? 0x15161b : 0x0f2a12), 1), root, 0, -0.02, 0);
    outer.rotation.x = -Math.PI / 2; outer.castShadow = false;

    const before = new Set(root.children);
    st.lim = [hx - 0.3, hz - 0.3];
    if (VC.tiers) VENUE.build(st, hx, hz, { M, box, cyl, mesh, glow, canvasTex, netMat, U, Strip: VENUE.Strip });
    else { buildStands(st, hx, hz); buildLights(st, hx, hz); }
    // 관중석·조명탑은 그림자를 만들지 않는다: 거대한 그림자가 경기장을 넓게 덮어
    // 그래픽 카드에 따라 경기장이 얼룩덜룩 검게 보였다. 선수·공·골대 그림자만 남긴다.
    root.children.forEach(c => { if (!before.has(c)) c.traverse(o => { o.castShadow = false; }); });
    buildProps(st);

    // 공 + 그림자
    const br = (BALL_R[s.id] || 0.11) * (BALL_VIS[s.id] || 1);
    if (s.id === 'badminton') st.ball = shuttleMesh(2.2);
    else {
      st.ball = new THREE.Mesh(new THREE.SphereGeometry(br, 20, 14), M(BALL_COL[s.id] || 0xffffff, 0.45));
      st.ball.castShadow = true;
      if (s.id === 'basketball' || s.id === 'volleyball' || s.id === 'soccer') addBallSeams(st.ball, br, s.id);
    }
    st.ballR = br;
    root.add(st.ball);
    st.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
    st.ballShadow.rotation.x = -Math.PI / 2; root.add(st.ballShadow);

    // 공 가진 선수 표시 고리, 판정 지점 고리
    st.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    st.ring.rotation.x = -Math.PI / 2; root.add(st.ring);
    st.incRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    st.incRing.rotation.x = -Math.PI / 2; root.add(st.incRing);

    // 심판(나)
    st.ref = new FIG.Figure({ shirt: 0x141414, shorts: 0x141414, socks: 0x141414, shoe: 0x0a0a0a });
    st.ref.group.scale.setScalar(fs);
    root.add(st.ref.group);
    // 판정석(네트 종목) 높이
    st.refLift = s.id === 'volleyball' ? 1.55 : s.id === 'badminton' ? 1.25 : 0;
    if (st.refLift) buildChair(st, st.refLift);

    // 야구 방망이 (들고 있는 것 + 내려놓은 것)
    if (s.id === 'baseball') {
      st.bat = batMesh(fs); root.add(st.bat);
      st.dropBat = batMesh(fs); root.add(st.dropBat);
    }
    // 카메라 플래시
    st.flashes = [];
    for (let i = 0; i < 8; i++) { const f = glow(root, 0, -50, 0, 1.4, 0); st.flashes.push(f); }
    // 빠르게 날아가는 공 뒤의 잔상
    st.trail = []; st.trailPos = [];
    for (let i = 0; i < 10; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      sp.visible = false; root.add(sp); st.trail.push(sp);
    }
    // 득점 폭죽(색종이)
    const CN = 700, cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CN * 3), 3));
    cg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(CN * 3), 3));
    st.confetti = new THREE.Points(cg, new THREE.PointsMaterial({ size: 0.28 * fs * (big > 60 ? 2.2 : 1), vertexColors: true, transparent: true, opacity: 1, depthWrite: false }));
    st.confetti.visible = false; st.confetti.frustumCulled = false; st.confVel = new Float32Array(CN * 3);
    root.add(st.confetti);
    camReady = false;
    return st;
  }

  function addBallSeams(ballMesh, r, id) {
    const mat = new THREE.MeshBasicMaterial({ color: id === 'basketball' ? 0x2a1206 : id === 'volleyball' ? 0x2a62c9 : 0x222222 });
    const tg = new THREE.TorusGeometry(r * 1.003, r * 0.05, 4, 32);
    const a = new THREE.Mesh(tg, mat); ballMesh.add(a);
    const b = new THREE.Mesh(tg, mat); b.rotation.y = Math.PI / 2; ballMesh.add(b);
    if (id !== 'soccer') { const c = new THREE.Mesh(tg, mat); c.rotation.x = Math.PI / 2; ballMesh.add(c); }
  }

  function shuttleMesh(scale) {
    const g = new THREE.Group();
    const cork = new THREE.Mesh(new THREE.SphereGeometry(0.014 * scale, 12, 10), M(0xf2e6c8, 0.6));
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.034 * scale, 0.012 * scale, 0.06 * scale, 16, 1, true), M(0xffffff, 0.8, { side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
    skirt.position.y = 0.035 * scale; cork.castShadow = skirt.castShadow = true;
    g.add(cork); g.add(skirt);
    return g; // 깃털은 +Y 쪽
  }

  function batMesh(fs) {
    const g = new THREE.Group();
    const len = 0.86 * fs;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.034 * fs, 0.014 * fs, len, 12), M(0xc8954f, 0.5));
    m.position.y = len / 2; m.castShadow = true; g.add(m); // 손잡이 끝이 원점, +Y로 뻗음
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.02 * fs, 10, 8), M(0x5c3a17, 0.6)); g.add(knob);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.034 * fs, 12, 8), M(0xc8954f, 0.5)); cap.position.y = len; g.add(cap);
    g.visible = false;
    return g;
  }

  // 관중석: 경기장 바닥 둘레에 계단식 스탠드 + 인스턴스로 그린 관중
  function buildStands(st, hx, hz) {
    const { root, indoor, s } = st;
    const gap = indoor ? 1.6 : 3.2, depth = 0.85, rise = indoor ? 0.4 : 0.48;
    const rows = indoor ? 10 : 13;
    const standMat = M(0x262b36, 0.95), stepMat = M(0x313846, 0.9);
    // 광고판
    const adT = adTexture();
    const sides = [
      { len: hx * 2, off: hz, axis: 'x', sgn: 1 }, { len: hx * 2, off: hz, axis: 'x', sgn: -1 },
      { len: hz * 2, off: hx, axis: 'z', sgn: 1 }, { len: hz * 2, off: hx, axis: 'z', sgn: -1 }
    ];
    for (const sd of sides) {
      const t = adT.clone(); t.needsUpdate = true; t.repeat.set(Math.max(1, sd.len / 14), 1);
      const am = M(0xffffff, 0.5, { map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 });
      const d = sd.off + gap * 0.45;
      const b = box(root, sd.axis === 'x' ? sd.len + gap : 0.12, 0.9, sd.axis === 'x' ? 0.12 : sd.len + gap, am,
        sd.axis === 'x' ? 0 : sd.sgn * d, 0.45, sd.axis === 'x' ? sd.sgn * d : 0);
      b.castShadow = false;
      // 계단. 축구장은 바닥까지 꽉 찬 덩어리 대신 얇은 계단판 + 기둥으로 만들어 관중 뒤가 벽처럼 막혀 보이지 않게 한다
      const open = s.id === 'soccer';
      for (let r = 0; r < rows; r++) {
        const dist = sd.off + gap + r * depth + depth / 2, hgt = 0.6 + r * rise;
        const len = sd.len + 2 * (gap + r * depth + depth);
        const th = open && r > 0 ? rise + 0.12 : hgt;
        const bb = box(root, sd.axis === 'x' ? len : depth, th, sd.axis === 'x' ? depth : len, r % 2 ? standMat : stepMat,
          sd.axis === 'x' ? 0 : sd.sgn * dist, hgt - th / 2, sd.axis === 'x' ? sd.sgn * dist : 0);
        bb.castShadow = false;
      }
      if (open) {
        // 맨 뒷줄 아래를 받치는 기둥
        const back = sd.off + gap + (rows - 1) * depth + depth / 2, top = 0.6 + (rows - 1) * rise - rise - 0.12;
        const len = sd.len + 2 * (gap + rows * depth);
        for (let u = -len / 2 + 1; u <= len / 2 - 1; u += 9) {
          const c = box(root, 0.35, top, 0.35, standMat, sd.axis === 'x' ? u : sd.sgn * back, top / 2, sd.axis === 'x' ? sd.sgn * back : u);
          c.castShadow = false;
        }
      }
    }
    // 관중 (몸통 + 머리, 위치·색·들썩임 위상은 인스턴스마다)
    const seats = [];
    const spacing = indoor ? 0.58 : 0.82;
    for (const sd of sides) {
      for (let r = 0; r < rows; r++) {
        const dist = sd.off + gap + r * depth + depth * 0.45, hgt = 0.6 + r * rise;
        const len = sd.len + 2 * (gap + r * depth);
        for (let u = -len / 2 + 0.4; u < len / 2 - 0.4; u += spacing) {
          if (Math.random() < 0.12) continue;
          if (Math.abs(((u % 12) + 12) % 12 - 6) < 0.7) continue; // 통로
          const x = sd.axis === 'x' ? u : sd.sgn * dist, z = sd.axis === 'x' ? sd.sgn * dist : u;
          const face = sd.axis === 'x' ? (sd.sgn > 0 ? Math.PI : 0) : (sd.sgn > 0 ? -Math.PI / 2 : Math.PI / 2);
          seats.push([x + (Math.random() - 0.5) * 0.12, hgt, z + (Math.random() - 0.5) * 0.12, face]);
        }
      }
    }
    const n = seats.length;
    const bodyGeo = new THREE.BoxGeometry(0.44, 0.6, 0.3); bodyGeo.translate(0, 0.3, 0);
    const headGeo = new THREE.SphereGeometry(0.12, 7, 5); headGeo.translate(0, 0.73, 0);
    const ph = new Float32Array(n), rate = new Float32Array(n);
    for (let i = 0; i < n; i++) { ph[i] = Math.random() * 6.28; rate[i] = 0.6 + Math.random() * 0.8; }
    for (const gm of [bodyGeo, headGeo]) {
      gm.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
      gm.setAttribute('aRate', new THREE.InstancedBufferAttribute(rate, 1));
    }
    const crowdMat = (c) => {
      const m = M(c, 0.85);
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, U);
        sh.vertexShader = 'attribute float aPhase;\nattribute float aRate;\nuniform float uTime;\nuniform float uAmp;\nuniform float uSpeed;\n' +
          sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += max(0.0, sin(uTime * uSpeed * aRate + aPhase)) * uAmp;');
      };
      return m;
    };
    const bodies = new THREE.InstancedMesh(bodyGeo, crowdMat(0xffffff), n);
    const heads = new THREE.InstancedMesh(headGeo, crowdMat(0xffffff), n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const col = new THREE.Color();
    const skins = FIG.SKINS;
    for (let i = 0; i < n; i++) {
      const [x, y, z, face] = seats[i];
      e.set(0, face, 0); q.setFromEuler(e); p.set(x, y, z);
      m4.compose(p, q, one);
      bodies.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
      let c;
      if (Math.random() < 0.55) c = x < 0 ? (Math.random() < 0.8 ? '#3b82f6' : '#93c5fd') : (Math.random() < 0.8 ? '#ef4444' : '#fca5a5');
      else c = CROWD_COLORS[Math.floor(Math.random() * CROWD_COLORS.length)];
      bodies.setColorAt(i, col.set(c));
      heads.setColorAt(i, col.setHex(skins[Math.floor(Math.random() * skins.length)]));
    }
    bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    root.add(bodies); root.add(heads);
    st.seats = seats;
  }

  function buildLights(st, hx, hz) {
    const { root, indoor, big } = st;
    const lampMat = M(0xffffff, 0.3, { emissive: 0xfff6d8, emissiveIntensity: 1.2 });
    const poleMat = M(0x3a404c, 0.6, { metalness: 0.4 });
    if (!indoor) {
      const H = Math.max(28, big * 0.32), dx = hx + 18, dz = hz + 18;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const x = sx * dx, z = sz * dz;
        cyl(root, 0.6, H, poleMat, x, H / 2, z, 8);
        const panel = box(root, 7, 4, 0.6, lampMat, x, H + 2, z);
        panel.lookAt(0, 0, 0);
        glow(root, x - sx * 0.6, H + 2, z - sz * 0.6, 26, 0.75);
      }
    } else {
      // 실내: 천장 조명 띠
      const y = Math.max(9, big * 0.55);
      for (let i = -2; i <= 2; i++) {
        for (const sz of [-1, 1]) {
          const x = i * hx * 0.45, z = sz * hz * 0.55;
          box(root, 1.6, 0.25, 1.0, lampMat, x, y, z, false);
          glow(root, x, y - 0.3, z, Math.max(6, big * 0.4), 0.55);
        }
      }
    }
  }

  function buildChair(st, h) {
    const { root, L, D } = st;
    const x = 0, z = (-0.1 - 0.5) * D;
    const mt = M(0xd1d5db, 0.5, { metalness: 0.3 });
    for (const [dx, dz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) cyl(root, 0.04, h, mt, x + dx, h / 2, z + dz, 6);
    box(root, 0.9, 0.08, 0.9, M(0x2b6cb0, 0.6), x, h, z);
    st.chair = { x, z };
  }

  // 종목별 구조물: 골대, 림, 네트, 탁구대, 야구장
  function buildProps(st) {
    const { s, root, L, D, fs } = st;
    const white = M(0xf4f4f4, 0.4);
    const X = (x) => (x - 0.5) * L, Z = (y) => (y - 0.5) * D;
    if (s.id === 'soccer') {
      for (const side of [-1, 1]) {
        const x = side * L / 2, gw = 7.32 / 2, gh = 2.44, dep = 2.2;
        rod(root, new THREE.Vector3(x, 0, -gw), new THREE.Vector3(x, gh, -gw), 0.07, white);
        rod(root, new THREE.Vector3(x, 0, gw), new THREE.Vector3(x, gh, gw), 0.07, white);
        rod(root, new THREE.Vector3(x, gh, -gw), new THREE.Vector3(x, gh, gw), 0.07, white);
        const bx = x + side * dep;
        rod(root, new THREE.Vector3(bx, 0, -gw), new THREE.Vector3(bx, gh * 0.75, -gw), 0.03, white);
        rod(root, new THREE.Vector3(bx, 0, gw), new THREE.Vector3(bx, gh * 0.75, gw), 0.03, white);
        // 골망: 뒤판(세로), 지붕(크로스바 → 뒤 기둥 꼭대기로 기울어짐), 옆판
        const backH = gh * 0.75;
        const back = mesh(new THREE.PlaneGeometry(gw * 2, backH), netMat(30, 10, 0.75), root, bx, backH / 2, 0, false);
        back.rotation.y = Math.PI / 2;
        const slope = Math.atan2(gh - backH, dep), slant = Math.hypot(dep, gh - backH);
        const top = mesh(new THREE.PlaneGeometry(slant, gw * 2), netMat(8, 30, 0.75), root, x + side * dep / 2, (gh + backH) / 2, 0, false);
        top.rotation.set(-Math.PI / 2, 0, -side * slope, 'ZXY'); // 눕힌 뒤 바깥쪽이 낮아지게 기울임
        rod(root, new THREE.Vector3(x, gh, -gw), new THREE.Vector3(bx, backH, -gw), 0.025, white);
        rod(root, new THREE.Vector3(x, gh, gw), new THREE.Vector3(bx, backH, gw), 0.025, white);
        rod(root, new THREE.Vector3(bx, backH, -gw), new THREE.Vector3(bx, backH, gw), 0.025, white);
        for (const sz of [-1, 1]) mesh(new THREE.PlaneGeometry(dep, gh * 0.88), netMat(8, 10, 0.75), root, x + side * dep / 2, gh * 0.44, sz * gw, false);
        // 코너 깃발
        for (const sz of [-1, 1]) {
          rod(root, new THREE.Vector3(x, 0, sz * D / 2), new THREE.Vector3(x, 1.5, sz * D / 2), 0.025, M(0xfacc15, 0.5));
          const fl = mesh(new THREE.PlaneGeometry(0.45, 0.32), M(0xff3b3b, 0.6, { side: THREE.DoubleSide }), root, x + side * -0.24, 1.33, sz * D / 2, false);
          fl.rotation.y = 0.3;
        }
      }
    } else if (s.id === 'basketball') {
      const orange = M(0xff6a00, 0.4, { metalness: 0.3 }), board = M(0xffffff, 0.15, { transparent: true, opacity: 0.55 });
      for (const side of [-1, 1]) {
        const hxp = side * (0.444 * L); // 림 중심 (goalPos 0.056 / 0.944)
        const rim = mesh(new THREE.TorusGeometry(0.23, 0.02, 8, 30), orange, root, hxp, 3.05, 0);
        rim.rotation.x = Math.PI / 2;
        const net = mesh(new THREE.CylinderGeometry(0.23, 0.15, 0.42, 16, 3, true), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.8 }), root, hxp, 2.83, 0, false);
        net.castShadow = false;
        const bx = hxp + side * 0.38;
        const bd = box(root, 0.04, 1.05, 1.8, board, bx, 3.4, 0);
        bd.castShadow = false;
        box(root, 0.05, 0.45, 0.59, M(0xdc2626, 0.5), bx - side * 0.005, 3.27, 0, false).scale.set(1, 1, 1);
        box(root, 0.045, 0.37, 0.51, board, bx - side * 0.012, 3.27, 0, false);
        const px2 = side * (L / 2 + 1.2);
        box(root, 0.3, 3.2, 0.3, M(0x1f2937, 0.5), px2, 1.6, 0);
        rod(root, new THREE.Vector3(px2, 3.1, 0), new THREE.Vector3(bx + side * 0.05, 3.4, 0), 0.08, M(0x1f2937, 0.5));
        box(root, 0.9, 0.9, 1.6, M(0x1f2937, 0.6), px2 + side * 0.1, 0.45, 0);
      }
    } else if (s.id === 'volleyball' || s.id === 'badminton') {
      const ns = NET_SPEC[s.id];
      const z0 = Z(-ns.ext), z1 = Z(1 + ns.ext), w = z1 - z0;
      const post = M(0xd1d5db, 0.4, { metalness: 0.4 });
      for (const z of [z0, z1]) cyl(root, 0.045, ns.top + 0.05, post, 0, (ns.top + 0.05) / 2, z, 10);
      const net = mesh(new THREE.PlaneGeometry(w, ns.h), netMat(w / 0.1, ns.h / 0.1, 0.95), root, 0, ns.top - ns.h / 2, (z0 + z1) / 2, false);
      net.rotation.y = Math.PI / 2;
      box(root, 0.02, 0.06, w, white, 0, ns.top - 0.03, (z0 + z1) / 2, false);
      if (s.id === 'volleyball') {
        for (const z of [Z(0), Z(1)]) {
          const an = mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.8, 6), M(0xff3333, 0.5), root, 0, ns.top - ns.h + 0.9 + 0.4, z);
          an.castShadow = false;
        }
      }
      st.net = net;
    } else if (s.id === 'tabletennis') {
      const topY = 0.76;
      // 테이블 윗면: 2D 그림을 그대로 텍스처로
      const tex = canvasTex(1096, 610, (x, w, h) => {
        const r = { x: 0, y: 0, w, h };
        s.drawField(x, (px, py) => [px * w, py * h], r);
        x.strokeStyle = '#fff'; x.lineWidth = 10; x.strokeRect(5, 5, w - 10, h - 10);
      });
      const top = box(root, L, 0.03, D, [M(0x174f8c, 0.5), M(0x174f8c, 0.5), M(0xffffff, 0.35, { map: tex }), M(0x174f8c, 0.5), M(0x174f8c, 0.5), M(0x174f8c, 0.5)], 0, topY - 0.015, 0);
      top.receiveShadow = true;
      const leg = M(0x222222, 0.6);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(root, 0.06, topY - 0.03, 0.06, leg, sx * (L / 2 - 0.25), (topY - 0.03) / 2, sz * (D / 2 - 0.2));
      box(root, L * 0.8, 0.04, 0.05, leg, 0, 0.3, 0);
      const nw = D + 0.305;
      const net = mesh(new THREE.PlaneGeometry(nw, 0.1525), netMat(nw / 0.012, 13, 0.95), root, 0, topY + 0.076, 0, false);
      net.rotation.y = Math.PI / 2;
      box(root, 0.012, 0.015, nw, white, 0, topY + 0.15, 0, false);
      for (const sz of [-1, 1]) box(root, 0.03, 0.17, 0.03, M(0x111111, 0.5), 0, topY + 0.085, sz * nw / 2);
      // 배리어(코트 칸막이)
      const bar = M(0x6d28d9, 0.65, { emissive: 0x4c1d95, emissiveIntensity: 0.25 });
      for (const sz of [-1, 1]) box(root, 12, 0.75, 0.05, bar, 0, 0.375, sz * 4.4);
      for (const sx of [-1, 1]) box(root, 0.05, 0.75, 8.8, bar, sx * 6.5, 0.375, 0);
      // 심판석 (테이블 옆)
      box(root, 0.7, 0.72, 0.45, M(0x1f2937, 0.6), 0, 0.36, -(D / 2 + 1.6));
      st.tableY = topY;
    } else if (s.id === 'baseball') {
      const home = [X(BB.home[0]), Z(BB.home[1])];
      // 마운드
      const mound = mesh(new THREE.CylinderGeometry(2.4, 2.9, 0.25, 28), M(0xc99462, 0.95), root, X(BB.mound[0]), 0.12, Z(BB.mound[1]));
      mound.castShadow = false;
      box(root, 0.61, 0.03, 0.15, white, X(BB.mound[0]), 0.26, Z(BB.mound[1]));
      for (const b of BB.bases) {
        const m = box(root, 0.45, 0.08, 0.45, white, X(b[0]), 0.04, Z(b[1]));
        m.rotation.y = Math.PI / 4;
      }
      const hp = new THREE.Shape();
      hp.moveTo(-0.22, 0); hp.lineTo(0.22, 0); hp.lineTo(0.22, 0.22); hp.lineTo(0, 0.43); hp.lineTo(-0.22, 0.22); hp.closePath();
      const hpm = mesh(new THREE.ExtrudeGeometry(hp, { depth: 0.03, bevelEnabled: false }), white, root, home[0], 0.035, home[1] - 0.2);
      hpm.rotation.x = Math.PI / 2;
      // 외야 펜스 (홈에서 반지름 0.75 * 너비)
      const R = 0.75 * D, fence = M(0x174d2a, 0.8), cap = M(0xfacc15, 0.5);
      const a0 = -Math.PI * 0.75, a1 = -Math.PI * 0.25, segs = 40;
      for (let i = 0; i < segs; i++) {
        const a = a0 + (a1 - a0) * (i + 0.5) / segs, len = R * (a1 - a0) / segs + 0.1;
        const x = home[0] + Math.cos(a) * R, z = home[1] + Math.sin(a) * R;
        const f = box(root, len, 3, 0.4, fence, x, 1.5, z);
        f.rotation.y = -a - Math.PI / 2;
        const c = box(root, len, 0.12, 0.45, cap, x, 3.05, z, false);
        c.rotation.y = f.rotation.y;
      }
      for (const a of [a0, a1]) cyl(root, 0.15, 14, cap, home[0] + Math.cos(a) * R, 7, home[1] + Math.sin(a) * R, 8);
      // 백스톱 그물, 더그아웃
      const bs = mesh(new THREE.PlaneGeometry(26, 7), netMat(130, 35, 0.6), root, home[0], 3.5, home[1] + 15, false);
      bs.castShadow = false;
      for (const t of ['A', 'B']) {
        const [dx, dz] = [X(BB.dugout[t][0]), Z(BB.dugout[t][1])];
        box(root, 14, 2.4, 4, M(0x2a2f3a, 0.8), dx, 1.2, dz + 2.5);
        box(root, 14.4, 0.25, 4.6, M(t === 'A' ? 0x1e40af : 0x991b1b, 0.6), dx, 2.5, dz + 2.5);
      }
    }
  }

  // ---------------- 매 프레임 ----------------
  // 심판이 서는 곳(미터). 탁구는 테이블 옆 심판석.
  function refWorld(st, g) {
    if (g.refManual) return [(g.ref.x - 0.5) * st.L, (g.ref.y - 0.5) * st.D];
    if (st.s.id === 'tabletennis') return [0, -(st.D / 2 + 1.6)];
    if (st.s.id === 'baseball') return [(BB.home[0] - 0.5) * st.L + 0.45 * st.fs, (BB.home[1] - 0.5) * st.D + 2.7 * st.fs];
    return [(g.ref.x - 0.5) * st.L, (g.ref.y - 0.5) * st.D];
  }
  // 심판석(배구·배드민턴)에서 내려와 걸어 다니면 바닥 높이로
  function refLiftNow(st, g) {
    if (!st.refLift || !g || !g.refManual || !st.chair) return st.refLift;
    const [rx, rz] = refWorld(st, g);
    return Math.hypot(rx - st.chair.x, rz - st.chair.z) < 0.8 ? st.refLift : 0;
  }
  // ---------- 심판 시점 직접 조작: WASD/방향키로 걷고, 마우스로 둘러본다 ----------
  api.ctl = { keys: {}, run: false, manualLook: false, yaw: 0, pitch: 0 };
  api.lookDrag = function (dx, dy) {
    const c = api.ctl;
    if (!c.manualLook) {
      const d = S && S.refDir;
      c.yaw = d ? Math.atan2(d.x, d.z) : 0; c.pitch = d ? Math.asin(clamp(d.y, -1, 1)) : 0;
      c.manualLook = true;
    }
    c.yaw -= dx * 0.0045; c.pitch = clamp(c.pitch - dy * 0.0045, -1.25, 1.25);
  };
  api.resetRef = function (g) { api.ctl.manualLook = false; if (g) g.refManual = g.refMoved = false; };
  // 경기 전 심판이 설 자리 (월드 좌표)
  function refSpot(st) {
    const s = st.s;
    if (s.id === 'tabletennis') return [0, -(st.D / 2 + 1.6)];
    if (s.id === 'baseball') return [(BB.home[0] - 0.5) * st.L + 0.45 * st.fs, (BB.home[1] - 0.5) * st.D + 2.7 * st.fs];
    if (s.kind === 'net') return [0, (-0.1 - 0.5) * st.D];
    return [0, 0.06 * st.D];
  }
  // 경기 전: 사이드라인 끝에서 시작해 심판 자리까지 걸어간다
  function prematch(st, g) {
    const [tx, tz] = refSpot(st);
    if (!g.preInit) {
      g.preInit = true;
      const [lx, lz] = st.lim || [st.L / 2, st.D / 2];
      const sx = lx * 0.6, sz = lz - 0.4;
      g.ref.x = sx / st.L + 0.5; g.ref.y = sz / st.D + 0.5; g.refManual = true; g.refMoved = true;
      api.ctl.manualLook = true; api.ctl.yaw = Math.atan2(tx - sx, tz - sz); api.ctl.pitch = -0.08;
    }
    const [rx, rz] = refWorld(st, g);
    api.preDist = Math.hypot(tx - rx, tz - rz);
    if (api.preDist < 1.4 * st.fs) {
      // 자리에 도착: 자동 위치(공 따라가기·심판석)로 넘겨준다
      g.refManual = false; g.refMoved = false; api.ctl.manualLook = false;
      api.preReady = true;
    }
  }
  function stepRef(st, g, dt) {
    if (api.mode !== 'ref' || !G || g.demo) return;
    const k = api.ctl.keys;
    const f = (k.f ? 1 : 0) - (k.b ? 1 : 0), r = (k.r ? 1 : 0) - (k.l ? 1 : 0);
    if (!f && !r) return;
    let [rx, rz] = refWorld(st, g);
    g.refMoved = true;
    const yaw = api.ctl.manualLook ? api.ctl.yaw : (st.refDir ? Math.atan2(st.refDir.x, st.refDir.z) : 0);
    const n = Math.hypot(f, r), sp = (api.ctl.run ? 13 : 7) * st.fs * STORY.speedMul() * dt / n;
    rx += (f * Math.sin(yaw) - r * Math.cos(yaw)) * sp;
    rz += (f * Math.cos(yaw) + r * Math.sin(yaw)) * sp;
    const [lx, lz] = st.lim || [st.L / 2, st.D / 2];
    rx = clamp(rx, -lx, lx); rz = clamp(rz, -lz, lz);
    g.ref.x = rx / st.L + 0.5; g.ref.y = rz / st.D + 0.5;
  }
  // 야구: 2D 그림의 타자·포수 자리는 홈플레이트에서 몇 미터씩 떨어져 있어, 3D에서는 실제 자리로 옮긴다
  function bbSpot(st, g, p, x, z) {
    const b = g.bb, hx = (BB.home[0] - 0.5) * st.L, hz = (BB.home[1] - 0.5) * st.D;
    if (p === b.batter && p !== b.batRunner) return [hx - 0.95 * st.fs, hz - 0.15];
    if (p.team === g.opp(g.poss) && p.i === 1 && Math.hypot(p.x - p.hx, p.y - p.hy) < 0.01) return [hx, hz + 1.4 * st.fs];
    return [x, z];
  }
  const angLerp = (a, b, k) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // 라켓: 손잡이 끝이 원점, +Y 방향으로 뻗는다
  function racketMesh(kind) {
    const g = new THREE.Group();
    const m = (c, r, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, o || {}));
    const add = (geo, mat, y, sh) => { const x = new THREE.Mesh(geo, mat); x.position.y = y; x.castShadow = sh !== false; g.add(x); return x; };
    if (kind === 'tabletennis') {
      add(new THREE.CylinderGeometry(0.016, 0.014, 0.1, 10), m(0x8a5a2b, 0.6), 0.05);
      const head = add(new THREE.CylinderGeometry(0.078, 0.078, 0.012, 28), m(0xb91c1c, 0.55), 0.17);
      head.rotation.x = Math.PI / 2; head.scale.set(1, 1, 1.08);
      const back = add(new THREE.CylinderGeometry(0.076, 0.076, 0.004, 28), m(0x111111, 0.5), 0.17, false);
      back.rotation.x = Math.PI / 2; back.position.z = -0.008; back.scale.set(1, 1, 1.08);
    } else {
      add(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 8), m(0x1f2937, 0.6), 0.1);
      add(new THREE.CylinderGeometry(0.007, 0.007, 0.26, 6), m(0xd1d5db, 0.3), 0.33);
      const frame = add(new THREE.TorusGeometry(0.1, 0.011, 6, 28), m(0x2563eb, 0.35), 0.55);
      frame.scale.set(0.85, 1.25, 1);
      const str = add(new THREE.CircleGeometry(0.096, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, side: THREE.DoubleSide }), 0.55, false);
      str.scale.set(0.85, 1.25, 1);
    }
    return g;
  }

  function figFor(st, i, p) {
    let f = st.figs[i];
    if (f && f.team === p.team && f.num === p.num) return f;
    if (f) st.root.remove(f.fig.group);
    const tc = TEAM[p.team], bb = st.s.id === 'baseball';
    const fig = new FIG.Figure({
      shirt: tc.shirt, shorts: bb ? 0xe5e7eb : tc.shorts, socks: bb ? tc.shorts : tc.socks, pants: bb, num: p.num,
      glove: bb ? 0x7a4a22 : null, sleeve: st.s.id === 'basketball' ? false : undefined
    });
    fig.group.scale.setScalar(st.fs);
    st.root.add(fig.group);
    // 배드민턴·탁구: 오른손에 라켓 (선수 그룹의 자식이라 몸과 함께 움직인다)
    if (st.s.id === 'badminton' || st.s.id === 'tabletennis') { fig.racket = racketMesh(st.s.id); fig.group.add(fig.racket); }
    f = st.figs[i] = { fig, team: p.team, num: p.num, yaw: p.team === 'A' ? Math.PI / 2 : -Math.PI / 2, phase: Math.random() * 6, spd: 0, prev: null };
    return f;
  }

  // 공의 3D 높이: 2D의 포물선 높이(g.ball.h, 너비 비율)를 종목에 맞게 바꾼다
  function ballHeight(st, g) {
    if (g.ball.z3 != null) return g.ball.z3 * st.fs; // 판정 직전 장면(stage.js)이 정한 높이
    const s = st.s, f = g.ball.fly, h = g.ball.h * st.D;
    const t = st.t;
    switch (s.id) {
      case 'soccer': return st.ballR + h * 1.1;
      case 'basketball':
        if (!f) return g.holder ? 0.15 + Math.abs(Math.sin(t * 7)) * 0.85 : 0.12;
        return (f.arc >= 0.1 ? 1.9 + (3.05 - 1.9) * (f.t / f.dur) : 1.1) + h * 1.2;
      case 'volleyball': return f ? 1.5 + h * 2.4 : (g.holder ? 1.3 : 0.1);
      case 'badminton': return f ? 1.0 + h * 2.2 : (g.holder ? 1.0 : 0.05);
      case 'tabletennis': {
        const top = 0.76 + 0.02;
        if (!f) return g.holder ? 1.0 : top;
        const q = Math.min(1, f.t / f.dur);
        // 테이블에 맞고 튀는 느낌: 끝으로 갈수록 테이블 높이로
        return top + Math.sin(q * Math.PI) * (0.18 + f.arc * 2.5) + (1 - q) * 0.05;
      }
      case 'baseball': {
        const b = g.bb;
        if (!f) return g.holder ? 1.6 : 0.2;
        if (b && b.phase === 'pitch') return lerp(1.8, 0.85, f.t / f.dur);
        return f.arc ? 1 + h : 0.2 + Math.abs(Math.sin(f.t / f.dur * Math.PI * 3)) * 0.7;
      }
    }
    return 0.2 + h;
  }

  function updateFigs(st, g, dt) {
    const s = st.s, bb = s.id === 'baseball' ? g.bb : null;
    const ballW = st.ballW;
    for (let i = 0; i < g.players.length; i++) {
      const p = g.players[i];
      const f = figFor(st, i, p);
      const gr = f.fig.group;
      gr.visible = !p.hidden;
      if (p.hidden) { f.prev = null; continue; }
      let x = (p.x - 0.5) * st.L, z = (p.y - 0.5) * st.D;
      if (bb) [x, z] = bbSpot(st, g, p, x, z);
      let vx = 0, vz = 0;
      if (f.prev && dt > 0) { vx = (x - f.prev[0]) / dt; vz = (z - f.prev[1]) / dt; }
      f.prev = [x, z];
      let sp = Math.hypot(vx, vz);
      if (sp > 40 * st.fs) { sp = 0; vx = vz = 0; } // 순간이동(킥오프 정렬 등)
      f.spd = lerp(f.spd, sp, 1 - Math.exp(-dt * 8));
      const run = f.spd > 0.35 * st.fs;
      let yawT = run ? Math.atan2(vx, vz) : Math.atan2(ballW.x - x, ballW.z - z);
      const k = clamp(f.spd / (5.5 * st.fs), 0, 1);
      if (run) f.phase += dt * (6 + 6 * k);
      const o = { phase: f.phase, k: run ? Math.max(0.25, k) : 0 };
      // 종목별 자세
      if (s.id === 'basketball' && p === g.holder && !g.ball.fly) o.armR = [-0.05, -0.62 + Math.abs(Math.sin(st.t * 7)) * 0.25, 0.32];
      if (s.kind === 'net' && p === g.holder && g.serving) { o.armL = [0.05, -0.15, 0.35]; o.armR = [-0.1, 0.25, -0.1]; }
      if (s.kind === 'net' && g.ball.fly && g.ball.fly.receiver === p) {
        const d = Math.hypot(ballW.x - x, ballW.z - z);
        if (d < 2.5 * st.fs) { o.armL = [-0.05, -0.25, 0.45]; o.armR = [0.05, -0.25, 0.45]; if (s.id === 'volleyball' && ballW.y > 2) { o.jump = 0.35; o.armL = [0.05, 0.55, 0.15]; o.armR = [-0.05, 0.55, 0.15]; } }
      }
      // 득점 세리머니: 득점 팀 선수들이 팔을 들고 펄쩍 뛴다
      const ce = g.cele, cAge = ce ? (g.clock || 0) - ce.t0 : 99;
      if (ce && ce.level >= 2 && cAge < 2.4 && p.team === ce.team && !p.act) {
        o.jump = Math.abs(Math.sin(cAge * 6 + i)) * 0.32; o.armL = [0.12, 0.55, 0.05]; o.armR = [-0.12, 0.55, 0.05];
      }
      // 판정 직전 장면의 동작 (stage.js)
      const act = p.act, at = act ? (g.clock || 0) - (p.actAt || 0) : 0;
      if (act === 'kick' && at < 0.35) { o.k = 0; o.kick = Math.sin(at / 0.35 * Math.PI); }
      if (act === 'shoot' && at < 0.7) { o.k = 0; o.jump = Math.sin(Math.min(1, at / 0.6) * Math.PI) * 0.4; o.armL = [0.05, 0.58, 0.12]; o.armR = [-0.05, 0.58, 0.12]; }
      if (act === 'hit') { o.k = 0; o.armL = [0.12, 0.3, 0.3]; o.armR = [-0.12, 0.3, 0.3]; o.lean = -0.15; }
      if (act === 'fallen' || act === 'fallenB' || act === 'slide') o.k = 0;
      if (act) yawT = run ? yawT : f.yaw; // 넘어지거나 미끄러지는 동안에는 방향을 그대로
      // 라켓 스윙: 방금 공을 친 선수는 팔을 뒤에서 앞으로 휘두른다
      const rk = s.id === 'badminton' || s.id === 'tabletennis';
      if (rk && !o.armR) o.armR = s.id === 'badminton' ? [-0.18, -0.2, 0.32] : [-0.2, -0.28, 0.3];
      const fl = g.ball.fly;
      if (rk && fl && fl.hitter === p && fl.t < 0.4) {
        const k = Math.min(1, fl.t / 0.25), up = s.id === 'badminton' && !fl.serve ? 1 : 0.25;
        o.armR = [lerp(-0.35, 0.05, k), lerp(0.2, 0.05, k) * up + lerp(-0.25, -0.15, k) * (1 - up), lerp(-0.15, 0.48, k)];
      }
      if (rk && g.serving && p === g.holder) o.armR = [-0.3, -0.35, -0.05];
      let J;
      if (bb) {
        const field = g.opp(g.poss);
        const isCatcher = p.team === field && p.i === 1, isPitcher = p.team === field && p.i === 0;
        if (isCatcher && !run) { o.crouch = 0.9; o.armL = [0.02, -0.15, 0.4]; yawT = Math.PI; }
        if (isPitcher && !run) {
          yawT = 0;
          if (bb.phase === 'wait') { const w = clamp(1 - bb.timer / 0.6, 0, 1); o.armR = [-0.05 - w * 0.2, -0.45 + w * 0.9, -w * 0.4]; }
          if (bb.phase === 'pitch') { o.armR = [-0.1, -0.35, 0.5]; o.lean = 0.25; }
        }
        if (p === bb.batter && p !== bb.batRunner) { yawT = Math.PI / 2; }
      }
      f.yaw = angLerp(f.yaw, yawT, 1 - Math.exp(-dt * 10));
      J = FIG.rig(o);
      if (bb && p === bb.batter && p !== bb.batRunner && st.batHand) {
        // 타자의 두 손을 방망이 손잡이에 붙인다
        const h = st.batHand, fs = st.fs;
        const wx = (h.x - x) / fs, wy = h.y / fs, wz = (h.z - z) / fs;
        const c = Math.cos(f.yaw), sn = Math.sin(f.yaw);
        const lx = wx * c - wz * sn, lz = wx * sn + wz * c;
        J.haL.set(lx, wy, lz); J.haR.set(lx - 0.03, wy - 0.06, lz);
        J.elL.copy(J.shL).add(J.haL).multiplyScalar(0.5).add(FIG.V(0.06, -0.1, 0));
        J.elR.copy(J.shR).add(J.haR).multiplyScalar(0.5).add(FIG.V(-0.06, -0.1, 0));
        J.ftL.x += 0.1; J.ftR.x -= 0.1;
      }
      if (o.kick) { J.ftR.z += 0.5 * o.kick; J.ftR.y += 0.35 * o.kick; J.knR.z += 0.25 * o.kick; J.knR.y += 0.1 * o.kick; }
      if (act === 'slide') FIG.slideJ(0.12, 0.8)(J);
      f.fig.pose(J, 0);
      if (f.fig.racket) {
        // 손에서 팔 방향으로, 위로 조금 들어서 쥔다
        const rq = f.fig.racket, dir = tv.subVectors(J.haR, J.elR).normalize();
        dir.y += s.id === 'badminton' ? 0.9 : 0.35; dir.normalize();
        rq.position.copy(J.haR);
        rq.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      }
      gr.position.set(x, 0, z);
      gr.rotation.order = 'YXZ';
      gr.rotation.y = f.yaw;
      // 넘어짐: 발을 축으로 앞(+) / 뒤(-)로 눕는다
      const fallAng = act === 'fallen' ? 1 : act === 'fallenB' ? -1 : 0;
      gr.rotation.x = fallAng * Math.min(1.42, at * 4.5);
    }
    // 판정 장면에 없는 선수 정리 (경기 교체 등)
    for (let i = g.players.length; i < st.figs.length; i++) if (st.figs[i]) st.figs[i].fig.group.visible = false;
  }

  function updateBat(st, g) {
    const b = g.bb; if (!b) return;
    const fs = st.fs;
    const p = b.batter;
    st.bat.visible = false; st.batHand = null;
    if (p && !p.hidden && p !== b.batRunner) {
      const [x, z] = bbSpot(st, g, p, 0, 0);
      const hx = x + 0.32 * fs, hz = z - 0.05 * fs, hy = 1.05 * fs;
      let ang = BAT_REST, up = 1.0;
      if (b.swingT > 0) { const k = 1 - b.swingT / BAT_SWING; const e = 1 - (1 - k) * (1 - k); ang = BAT_REST + (BAT_FINISH - BAT_REST) * e; up = lerp(1.0, 0.12, Math.min(1, k * 1.6)); }
      else if (b.runT > 0) { ang = BAT_FINISH; up = 0.35; }
      const d = tv.set(Math.cos(ang), up, Math.sin(ang)).normalize();
      st.bat.visible = true;
      st.bat.position.set(hx, hy, hz);
      st.bat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      st.batHand = { x: hx, y: hy, z: hz };
    }
    const dbat = b.droppedBat;
    st.dropBat.visible = !!dbat;
    if (dbat) {
      const x = (BB.home[0] - 0.5) * st.L - 0.95 * fs, z = (BB.home[1] - 0.5) * st.D - 0.15, pr = 0.4 * fs;
      const k = Math.min(1, dbat.t / 0.45), e = 1 - (1 - k) * (1 - k);
      const sx = x + pr * 0.75, sz = z - pr * 0.15, ex = x - pr * 2.2, ez = z + pr * 1.5;
      const hop = Math.sin(k * Math.PI) * 1.4 * fs + (k > 0.7 ? Math.sin((k - 0.7) / 0.3 * Math.PI) * 0.2 * fs : 0);
      const ang = BAT_FINISH - 6.7 * e;
      const len = 0.86 * fs;
      // 방망이 가운데를 축으로 돌도록 손잡이 끝 위치를 잡는다
      const cx = lerp(sx, ex, e), cz = lerp(sz, ez, e), cy = 0.035 * fs + hop;
      const d = tv.set(Math.cos(ang), Math.sin(e * Math.PI * 2) * 0.4 * (1 - k), Math.sin(ang)).normalize();
      st.dropBat.position.set(cx - d.x * len / 2, cy - d.y * len / 2, cz - d.z * len / 2);
      st.dropBat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    }
  }

  function updateCamera(st, g, dt, t) {
    const { L, D, s, fs } = st;
    const b = st.ballW || new THREE.Vector3();
    let pos, look, fov = 40;
    const inc = g && g.inc;
    ballLook.lerp(b, camReady ? 1 - Math.exp(-dt * 4) : 1);
    if (!G) {
      // 메뉴: 천천히 도는 공중 카메라
      const R = st.big * 0.78 + (s.id === 'tabletennis' ? 5 : 8), a = t * 0.06, o = st.orbit;
      pos = o ? tv.set(Math.sin(a) * o.a, o.h, Math.cos(a) * o.b).clone() : tv.set(Math.sin(a) * R, R * 0.42 + 2, Math.cos(a) * R).clone();
      look = new THREE.Vector3(0, s.id === 'tabletennis' ? 0.7 : 0, 0);
      fov = 42;
    } else if (api.mode === 'ref') {
      const [rx, rz] = refWorld(st, g);
      const crouch = s.id === 'baseball' && !g.refMoved;
      const eye = (crouch ? 1.35 : s.id === 'tabletennis' && !g.refMoved ? 1.2 : 1.68) * fs + refLiftNow(st, g);
      pos = new THREE.Vector3(rx, eye, rz);
      // 심판 시점은 혼자 움직이지 않는다: 들어올 때(또는 F) 한 번 공 쪽을 바라보고, 그 뒤로는 내가 움직일 때만 바뀐다
      if (!api.ctl.manualLook) {
        const tgt = ballLook, dx = tgt.x - rx, dz = tgt.z - rz, d = Math.hypot(dx, dz) || 1;
        api.ctl.yaw = Math.atan2(dx, dz);
        api.ctl.pitch = clamp(Math.atan2(Math.min(tgt.y, eye + d * 0.35) - eye, d), -1.25, 1.25);
        api.ctl.manualLook = true;
      }
      if (!g.refManual) { g.ref.x = rx / L + 0.5; g.ref.y = rz / D + 0.5; g.refManual = true; }
      if (api.ctl.manualLook) {
        const c = api.ctl, cp = Math.cos(c.pitch);
        look = pos.clone().add(new THREE.Vector3(Math.sin(c.yaw) * cp, Math.sin(c.pitch), Math.cos(c.yaw) * cp));
      } else {
        look = inc ? new THREE.Vector3((inc.at[0] - 0.5) * L, st.tableY || 0.5, (inc.at[1] - 0.5) * D) : ballLook.clone();
        // 공이 높이 떠도 하늘(검은 배경)만 보지 않도록 고개를 너무 들지 않는다
        const dist = Math.hypot(look.x - pos.x, look.z - pos.z);
        look.y = Math.min(look.y, eye + Math.max(0.6, dist * 0.35));
      }
      fov = s.id === 'tabletennis' ? 55 : 62;
    } else {
      let fx = b.x, fz = b.z;
      const cfg = {
        soccer: { h: 23, d: 33, fov: 34, cx: 0.36, ly: 0 },
        basketball: { h: 9.5, d: 13.5, fov: 44, cx: 0.22, ly: 0.8 },
        volleyball: { h: 8.5, d: 13, fov: 42, cx: 0.06, ly: 1.2 },
        badminton: { h: 6.5, d: 9.5, fov: 42, cx: 0.05, ly: 0.8 },
        tabletennis: { h: 2.5, d: 3.4, fov: 46, cx: 0.05, ly: 0.75 },
        baseball: { h: 15, d: 21, fov: 42, cx: 0, ly: 0 }
      }[s.id];
      if (s.id === 'baseball') {
        const hx = (BB.home[0] - 0.5) * L, hz = (BB.home[1] - 0.5) * D;
        const mz = (BB.mound[1] - 0.5) * D;
        const inPlay = g.bb && g.bb.phase === 'play';
        const lx = inPlay ? lerp(hx, b.x, 0.6) : hx, lz = inPlay ? lerp(mz, b.z, 0.6) : lerp(hz, mz, 0.55);
        pos = new THREE.Vector3(lx * 0.5, inPlay ? 26 : 13, hz + (inPlay ? 26 : 17));
        look = new THREE.Vector3(lx, 0, lz);
        fov = inPlay ? 50 : 38;
      } else {
        fx = clamp(fx, -L * cfg.cx, L * cfg.cx);
        pos = new THREE.Vector3(fx * 0.92, cfg.h, D / 2 + cfg.d);
        look = new THREE.Vector3(fx, cfg.ly, fz * 0.3);
        fov = cfg.fov;
      }
      if (inc) {
        const ax = (inc.at[0] - 0.5) * L, az = (inc.at[1] - 0.5) * D;
        const zoom = s.id === 'tabletennis' ? 0.75 : 0.5;
        look = new THREE.Vector3(ax, st.tableY || 0.6 * fs, az);
        pos = look.clone().add(new THREE.Vector3(0, (pos.y - look.y) * zoom, (pos.z - look.z) * zoom));
      } else if (g.stage && s.kind === 'invasion') {
        // 판정 직전 장면: 공 주변으로 다가가 무슨 일이 일어나는지 보여 준다
        look = new THREE.Vector3(ballLook.x, 0.6 * fs, ballLook.z);
        const zoom = s.id === 'soccer' ? 0.42 : 0.6;
        pos = look.clone().add(new THREE.Vector3(0, (pos.y - look.y) * zoom, (pos.z - look.z) * zoom));
      }
    }
    // 계산이 한 번이라도 깨지면(NaN) 카메라가 영영 검은 곳을 보지 않도록 바로 다시 잡는다
    const bad = v => !isFinite(v.x) || !isFinite(v.y) || !isFinite(v.z);
    if (bad(pos) || bad(look)) return;
    if (bad(camPos) || bad(camLook) || bad(ballLook)) { camReady = false; ballLook.copy(look); }
    if (!camReady) { camPos.copy(pos); camLook.copy(look); cam.fov = fov; camReady = true; }
    if (G && api.mode === 'ref' && (api.ctl.manualLook || (g && g.refManual))) {
      // 직접 조작할 때는 늦게 따라오지 않고 바로 움직인다
      camPos.copy(pos); camLook.copy(look); cam.fov = fov;
    } else {
      camPos.lerp(pos, 1 - Math.exp(-dt * 2.6));
      camLook.lerp(look, 1 - Math.exp(-dt * 3.5));
    }
    if (cam.fov !== fov) cam.fov = lerp(cam.fov, fov, 1 - Math.exp(-dt * 3));
    cam.position.copy(camPos);
    cam.lookAt(camLook);
    cam.updateProjectionMatrix();
    st.refDir = (st.refDir || new THREE.Vector3()).subVectors(camLook, camPos).normalize();
  }

  api.render = function (g, now) {
    if (!api.ok) return;
    const s = g ? g.sport : SPORTS[sportId];
    if (!S || S.s !== s) S = build(s);
    const st = S;
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000 || 0)); lastNow = now;
    const t = now / 1000;
    st.t = t;
    // 관중 들썩임
    const hype = g ? g.hype : 40;
    if (st.screens) VENUE.update(st, g, dt, TEAM);
    U.uTime.value = t; U.uAmp.value = 0.04 + hype / 100 * 0.34; U.uSpeed.value = 3 + hype / 100 * 6;
    for (const f of st.flashes) f.material.opacity = Math.max(0, f.material.opacity - dt * 6);
    if (Math.random() < 0.25 + hype / 140) {
      const f = st.flashes[Math.floor(Math.random() * st.flashes.length)], seat = st.seats[Math.floor(Math.random() * st.seats.length)];
      if (seat) { f.position.set(seat[0], seat[1] + 0.9, seat[2]); f.material.opacity = 0.95; f.scale.setScalar(1.2 + Math.random()); }
    }
    if (!g) { st.ball.visible = st.ballShadow.visible = st.ref.group.visible = st.ring.visible = st.incRing.visible = false; updateCamera(st, null, dt, t); renderer.render(st.scene, cam); return; }
    // 공
    const bx = (g.ball.x - 0.5) * st.L, bz = (g.ball.y - 0.5) * st.D;
    const by = ballHeight(st, g);
    const prevB = st.ballW ? st.ballW.clone() : null;
    st.ballW = new THREE.Vector3(bx, by, bz);
    st.ball.visible = st.ballShadow.visible = true;
    st.ball.position.copy(st.ballW);
    if (s.id === 'badminton') {
      if (prevB && prevB.distanceToSquared(st.ballW) > 1e-6) {
        const v = st.ballW.clone().sub(prevB).normalize();
        st.ball.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.negate()); // 깃털은 진행 반대쪽
      }
    } else if (prevB) {
      st.ball.rotation.x += (bz - prevB.z) / st.ballR * 0.5;
      st.ball.rotation.z -= (bx - prevB.x) / st.ballR * 0.5;
    }
    const groundY = s.id === 'tabletennis' && Math.abs(bx) < st.L / 2 && Math.abs(bz) < st.D / 2 ? 0.765 : 0.012;
    st.ballShadow.position.set(bx, groundY, bz);
    const ss = st.ballR * 2.4 * (1 + Math.max(0, by - groundY) * 0.25);
    st.ballShadow.scale.set(ss, ss, 1);
    st.ballShadow.material.opacity = clamp(1 - (by - groundY) * 0.08, 0.25, 1);
    // 선수, 방망이
    if (s.id === 'baseball') updateBat(st, g);
    updateFigs(st, g, dt);
    // 심판
    const [rx, rz] = refWorld(st, g);
    const rg = st.ref.group;
    rg.visible = api.mode !== 'ref' || !G;
    const lift = refLiftNow(st, g);
    rg.position.set(rx, lift, rz);
    st.refPrev = st.refPrev || [rx, rz];
    const rsp = Math.hypot(rx - st.refPrev[0], rz - st.refPrev[1]) / Math.max(dt, 1e-3);
    st.refPrev = [rx, rz];
    st.refPhase = (st.refPhase || 0) + dt * 7 * Math.min(1, rsp / 2);
    rg.rotation.y = Math.atan2(bx - rx, bz - rz);
    st.ref.pose(FIG.rig(s.id === 'baseball' && !g.refManual ? { crouch: 0.55, lean: 0.2 } : { phase: st.refPhase, k: Math.min(0.6, rsp / (6 * st.fs)) }), 0);
    // 공 가진 선수 고리
    const h = g.holder;
    st.ring.visible = !!(h && !h.hidden);
    if (st.ring.visible) { st.ring.position.set((h.x - 0.5) * st.L, 0.02, (h.y - 0.5) * st.D); st.ring.scale.setScalar(st.fs); }
    // 판정 지점 고리
    st.incRing.visible = !!g.inc;
    if (g.inc) {
      const pr = (1.2 + Math.sin(t * 6) * 0.15) * st.fs * (s.id === 'soccer' || s.id === 'baseball' ? 2 : s.id === 'tabletennis' ? 0.35 : 1);
      st.incRing.position.set((g.inc.at[0] - 0.5) * st.L, (st.tableY || 0) + 0.03, (g.inc.at[1] - 0.5) * st.D);
      st.incRing.scale.setScalar(pr);
    }
    updateEffects(st, g, dt);
    if (G && g.mode === 'prematch') prematch(st, g);
    stepRef(st, g, dt);
    updateCamera(st, g, dt, t);
    // 득점 순간 카메라가 흔들린다
    const ce = g.cele, cAge = ce ? (g.clock || 0) - ce.t0 : 99;
    if (ce && ce.level >= 2 && cAge < 0.9) {
      const a = (1 - cAge / 0.9) * (ce.level === 3 ? 0.35 : 0.15) * Math.max(1, st.big / 40);
      cam.position.x += (Math.random() - 0.5) * a; cam.position.y += (Math.random() - 0.5) * a;
    }
    renderer.render(st.scene, cam);
  };

  function updateEffects(st, g, dt) {
    // 잔상: 공이 빠를수록 길고 진하게
    const bw = st.ballW, hist = st.trailPos;
    hist.unshift(bw.clone()); if (hist.length > 11) hist.pop();
    const fast = g.ball.fly || g.ball.z3 != null;
    const sp = hist.length > 1 ? hist[0].distanceTo(hist[1]) / Math.max(dt, 1e-3) : 0;
    const k = fast ? clamp((sp - st.big * 0.08) / (st.big * 0.25), 0, 1) : 0;
    st.trail.forEach((s, i) => {
      const p = hist[i + 1];
      s.visible = !!p && k > 0.02;
      if (!s.visible) return;
      s.position.copy(p);
      const sz = st.ballR * (st.s.id === 'tabletennis' ? 9 : 5) * (1 - i / 12);
      s.scale.set(sz, sz, 1);
      s.material.opacity = k * 0.55 * (1 - i / 10);
    });
    // 폭죽: 큰 득점(골, 홈런)일 때 경기장 위에서 득점 팀 색 색종이가 쏟아진다
    const ce = g.cele, cf = st.confetti;
    if (ce && ce.level >= 3 && st.confT0 !== ce.t0) {
      st.confT0 = ce.t0;
      const pos = cf.geometry.attributes.position.array, col = cf.geometry.attributes.color.array, v = st.confVel;
      const tc = new THREE.Color(TEAM[ce.team].css), c = new THREE.Color();
      const H = Math.max(6, st.big * 0.18);
      for (let i = 0; i < pos.length / 3; i++) {
        pos[i * 3] = (Math.random() - 0.5) * st.L * 1.1; pos[i * 3 + 1] = H * (0.6 + Math.random() * 0.9); pos[i * 3 + 2] = (Math.random() - 0.5) * st.D * 1.1;
        v[i * 3] = (Math.random() - 0.5) * 2; v[i * 3 + 1] = -(1.5 + Math.random() * 2.5) * (H / 12); v[i * 3 + 2] = (Math.random() - 0.5) * 2;
        const r = Math.random();
        if (r < 0.6) c.copy(tc); else if (r < 0.8) c.set(0xffffff); else c.set(0xfacc15);
        c.offsetHSL(0, 0, (Math.random() - 0.5) * 0.2);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      cf.geometry.attributes.color.needsUpdate = true;
    }
    const cAge = ce ? (g.clock || 0) - ce.t0 : 99;
    cf.visible = !!(ce && ce.level >= 3 && cAge < 5);
    if (cf.visible) {
      const pos = cf.geometry.attributes.position.array, v = st.confVel, tt = st.t;
      for (let i = 0; i < pos.length / 3; i++) {
        pos[i * 3] += (v[i * 3] + Math.sin(tt * 3 + i) * 1.2) * dt;
        pos[i * 3 + 1] = Math.max(0.05, pos[i * 3 + 1] + v[i * 3 + 1] * dt);
        pos[i * 3 + 2] += (v[i * 3 + 2] + Math.cos(tt * 2.5 + i) * 1.2) * dt;
      }
      cf.geometry.attributes.position.needsUpdate = true;
      cf.material.opacity = cAge > 4 ? 5 - cAge : 1;
    }
  }

  // ---------------- 3D 위에 겹치는 글자 (말풍선, 이름표) ----------------
  const pv = new THREE.Vector3();
  function proj(x, y, z) {
    pv.set(x, y, z).project(cam);
    if (pv.z > 1 || pv.z < -1) return null;
    return [(pv.x + 1) / 2 * W, (1 - pv.y) / 2 * H];
  }
  function headPos(st, p) {
    return proj((p.x - 0.5) * st.L, 2.05 * st.fs, (p.y - 0.5) * st.D);
  }
  function tag(ctx, x, y, txt, bgc, fg) {
    ctx.font = 'bold 12px sans-serif';
    const tw = ctx.measureText(txt).width + 14;
    ctx.fillStyle = bgc;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - tw / 2, y - 10, tw, 19, 9) : ctx.rect(x - tw / 2, y - 10, tw, 19); ctx.fill();
    ctx.fillStyle = fg || '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y); ctx.textBaseline = 'alphabetic';
  }
  api.overlay = function (ctx, g, w, h) {
    ctx.clearRect(0, 0, w, h);
    if (!api.ok || !S || !g) return;
    const st = S;
    // 선수 등번호 (작게)
    if (G) {
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const p of g.players) {
        if (p.hidden) continue;
        const q = headPos(st, p); if (!q) continue;
        ctx.fillStyle = TEAM[p.team].css; ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.arc(q[0], q[1] - 6, 7, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.fillText(p.num, q[0], q[1] - 5.5);
      }
      ctx.textBaseline = 'alphabetic';
      if (api.mode === 'tv' && !g.demo) {
        const [rx, rz] = refWorld(st, g);
        const q = proj(rx, 2.15 * st.fs + refLiftNow(st, g), rz);
        if (q) tag(ctx, q[0], q[1] - 8, '나 (심판)', '#facc15', '#111');
      }
    }
    if (G && g.mode === 'prematch') {
      const [tx, tz] = refSpot(st), q = proj(tx, 1.2 * st.fs, tz);
      ctx.save();
      if (q) {
        ctx.translate(q[0], q[1]); ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(10, 0); ctx.lineTo(0, 12); ctx.lineTo(-10, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      const msg = `🚶 노란 표시(심판 자리)까지 걸어가면 휘슬과 함께 경기 시작 · ${Math.round(api.preDist || 0)}m`;
      ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(msg).width + 30;
      ctx.fillStyle = 'rgba(13,17,23,.8)'; ctx.fillRect(w / 2 - tw / 2, 14, tw, 34);
      ctx.fillStyle = '#facc15'; ctx.fillText(msg, w / 2, 31); ctx.restore();
    }
    if (G && !g.demo && api.mode === 'ref') {
      ctx.save(); ctx.font = '12px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      const msg = 'WASD·방향키 이동 (Shift 달리기) · 마우스 드래그 둘러보기 · F 공 쪽 보기';
      const tw = ctx.measureText(msg).width;
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(8, h - 28, tw + 16, 20);
      ctx.fillStyle = '#e6edf3'; ctx.fillText(msg, 16, h - 12); ctx.restore();
    }
    if (g.inc) {
      ctx.fillStyle = 'rgba(13,17,23,.28)'; ctx.fillRect(0, 0, w, h);
      [[g.inc.attP, '공격'], [g.inc.defP, '수비']].forEach(([p, role]) => {
        if (!p || p.hidden) return;
        const q = headPos(st, p); if (!q) return;
        tag(ctx, q[0], q[1] - 22, `${g.teamName(p.team)} · ${role}`, TEAM[p.team].css);
      });
    }
    // 득점 자막: 크게 튀어나왔다가 사라진다
    const ce = g.cele, cAge = ce ? (g.clock || 0) - ce.t0 : 99;
    if (G && ce && ce.text && ce.level >= 2 && cAge < 1.9) {
      const sc = cAge < 0.22 ? lerp(2.4, 1, cAge / 0.22) : 1 + Math.sin(cAge * 9) * 0.02 * (1.9 - cAge);
      const al = cAge > 1.5 ? (1.9 - cAge) / 0.4 : 1;
      const fz = Math.round(Math.min(w / 7, 110) * (ce.level === 3 ? 1 : 0.7) * sc);
      ctx.save(); ctx.globalAlpha = al; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const y = h * 0.36;
      const bandH = fz * 1.35;
      const gr = ctx.createLinearGradient(0, y - bandH / 2, 0, y + bandH / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.fillRect(0, y - bandH / 2, w, bandH);
      ctx.font = `900 italic ${fz}px sans-serif`;
      ctx.lineWidth = Math.max(4, fz / 10); ctx.strokeStyle = '#fff'; ctx.strokeText(ce.text, w / 2, y);
      ctx.fillStyle = TEAM[ce.team].css; ctx.fillText(ce.text, w / 2, y);
      ctx.font = `bold ${Math.round(fz * 0.24)}px sans-serif`; ctx.fillStyle = '#fff';
      ctx.fillText(g.teamName(ce.team), w / 2, y + fz * 0.68);
      ctx.restore(); ctx.textBaseline = 'alphabetic';
    }
    // 말풍선
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    for (const b of g.bubbles) {
      const q = headPos(st, b.p); if (!q) continue;
      const tw = ctx.measureText(b.text).width + 12, x = q[0], y = q[1] - 30;
      ctx.globalAlpha = Math.min(1, b.life);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - tw / 2, y - 14, tw, 20, 6) : ctx.rect(x - tw / 2, y - 14, tw, 20); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 4, y + 6); ctx.lineTo(x, y + 11); ctx.lineTo(x + 4, y + 6); ctx.fill();
      ctx.fillStyle = '#111'; ctx.fillText(b.text, x, y);
      ctx.globalAlpha = 1;
    }
  };

  return api;
})();
