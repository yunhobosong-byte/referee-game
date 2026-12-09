// 판정 확대 화면(느린 화면·판독 카메라)을 3D로 그리는 도구.
// 판정 상황마다 draw3d(K, ctx, w, h, t)에서 K의 도구로 장면을 놓고, 글자·점선 같은 방송 그래픽은 ctx(2D)로 겹쳐 그린다.
// 매 프레임 begin() → 물체 배치 → end(). 물체는 종류별로 미리 만들어 둔 것을 순서대로 다시 쓴다.
'use strict';

const C3 = (() => {
  const K = { ok: false };
  const TEAM3 = { A: 0x2563eb, B: 0xdc2626 };
  const SHORTS3 = { A: 0x1e3a8a, B: 0x7f1d1d };
  let renderer = null, scene, cam, cv, key, hemi, floor, floorMat;
  const pools = {}, used = {};
  const UP = new THREE.Vector3(0, 1, 0);
  const tv = new THREE.Vector3();
  const vw = 300, vh = 170;

  K.init = function () {
    cv = document.getElementById('clue3d');
    if (!cv || typeof THREE === 'undefined') return;
    try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); } catch (e) { renderer = null; return; }
    if (!renderer || !renderer.getContext()) return;
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); K.lost = true; }, false);
    cv.addEventListener('webglcontextrestored', () => { K.lost = false; }, false);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(vw, vh, false);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141a24); scene.fog = new THREE.Fog(0x141a24, 14, 60);
    cam = new THREE.PerspectiveCamera(40, vw / vh, 0.01, 200);
    hemi = new THREE.HemisphereLight(0xdfe8ff, 0x3a3328, 0.6); scene.add(hemi);
    key = new THREE.DirectionalLight(0xfff2dc, 0.95);
    key.position.set(-3, 7, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera; sc.left = -6; sc.right = 6; sc.top = 6; sc.bottom = -6; sc.near = 0.5; sc.far = 30;
    key.shadow.bias = -0.0005;
    scene.add(key); scene.add(key.target);
    floorMat = new THREE.MeshStandardMaterial({ color: 0x2a7230, roughness: 0.9 });
    floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    K.ok = true;
  };

  // ---------- 물체 풀 ----------
  function take(type, make) {
    const list = pools[type] || (pools[type] = []);
    const i = used[type] || 0;
    used[type] = i + 1;
    if (!list[i]) { const o = make(); scene.add(o.root || o); list[i] = o; }
    const o = list[i];
    (o.root || o).visible = true;
    return o;
  }
  const stdMat = (c, r, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r == null ? 0.6 : r }, extra || {}));
  const colOf = c => typeof c === 'string' ? (TEAM3[c] != null ? TEAM3[c] : new THREE.Color(c).getHex()) : c;

  // 바닥에 그려지는 무늬(잔디 줄무늬, 나무 마루)
  const floorTex = {};
  function patternTex(kind) {
    if (floorTex[kind]) return floorTex[kind];
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d');
    if (kind === 'grass') {
      for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#2f7d32' : '#2a7230'; x.fillRect(i * 32, 0, 32, 256); }
      for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},.05)`; x.fillRect(Math.random() * 256, Math.random() * 256, 1, 3); }
    } else if (kind === 'wood') {
      for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#c8894f' : '#c08048'; x.fillRect(0, i * 16, 256, 16); x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, i * 16, 256, 1); }
      for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(0,0,0,.1)'; x.fillRect(Math.random() * 256, Math.floor(Math.random() * 16) * 16, 1, 16); }
    } else if (kind === 'dirt') {
      x.fillStyle = '#b9824f'; x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,230,200' : '60,30,10'},.08)`; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (floorTex[kind] = t);
  }

  // ---------- 장면 시작 / 끝 ----------
  // o: { floor: 색 | 'grass' | 'wood' | 'dirt', rep: 무늬 반복 크기(m), sky: 배경색, floorY }
  K.begin = function (o) {
    o = o || {};
    for (const k in pools) { used[k] = 0; }
    const pat = o.floor === 'grass' || o.floor === 'wood' || o.floor === 'dirt';
    floorMat.map = pat ? patternTex(o.floor) : null;
    if (pat) floorMat.map.repeat.set(200 / (o.rep || 2), 200 / (o.rep || 2));
    floorMat.color.set(pat ? 0xffffff : (o.floor || 0x2a7230));
    floorMat.roughness = o.floor === 'wood' ? 0.45 : 0.9;
    const mapKey = pat ? o.floor : '';
    if (mapKey !== K._mapKey) { K._mapKey = mapKey; floorMat.needsUpdate = true; } // 셰이더 다시 만들기는 무늬가 바뀔 때만
    floor.position.y = o.floorY || 0;
    floor.visible = o.floor !== 'none';
    cv.style.filter = '';
    scene.background.set(o.sky || 0x141a24);
    scene.fog.color.set(o.sky || 0x141a24);
    // 판정 화면 크기에 맞춰 해상도 조정
    const r = cv.getBoundingClientRect();
    const w = Math.round(r.width) || vw;
    if (w !== K._w) { K._w = w; renderer.setSize(w, Math.round(w * vh / vw), false); }
  };

  K.cam = function (px, py, pz, tx, ty, tz, fov) {
    cam.position.set(px, py, pz);
    cam.fov = fov || 40; cam.aspect = vw / vh; cam.updateProjectionMatrix();
    cam.lookAt(tx, ty, tz);
    cam.updateMatrixWorld();
    key.target.position.set(tx, 0, tz); key.position.set(tx - 3, 7, tz + 5);
  };

  K.end = function () {
    for (const k in pools) { const list = pools[k]; for (let i = used[k] || 0; i < list.length; i++) (list[i].root || list[i]).visible = false; }
    renderer.render(scene, cam);
  };

  K.blur = on => { cv.style.filter = on ? 'blur(3px)' : ''; };

  // 3D 위치 → 판정 화면(300 x 170) 좌표
  K.px = function (x, y, z) {
    tv.set(x, y, z).project(cam);
    return [(tv.x + 1) / 2 * vw, (1 - tv.y) / 2 * vh];
  };

  // ---------- 사람 ----------
  // team: 'A' | 'B' | 숫자색. o: FIG.rig 옵션 + { yaw, fall(z축 회전, + = 위가 -X로), tilt(x축 회전), J(관절 고치기 함수), scale }
  K.fig = function (x, y, z, team, o) {
    o = o || {};
    const key2 = 'fig_' + team;
    const f = take(key2, () => {
      const t = typeof team === 'string' ? team : null;
      const fig = new FIG.Figure({ shirt: t ? TEAM3[t] : team, shorts: t ? SHORTS3[t] : 0x222222, socks: 0xe5e7eb, skin: 0xd8a47c, hair: 0x2a1c12 });
      const root = new THREE.Group(); const inner = new THREE.Group();
      inner.add(fig.group); root.add(inner);
      return { root, inner, fig };
    });
    const J = FIG.rig(o);
    if (o.J) o.J(J);
    f.fig.pose(J, 0);
    f.root.position.set(x, y, z);
    f.root.rotation.set(o.tilt || 0, 0, o.fall || 0);
    f.inner.rotation.set(0, o.yaw || 0, 0);
    f.root.scale.setScalar(o.scale || 1);
    return f;
  };

  // ---------- 공과 도형 ----------
  K.ball = function (x, y, z, r, col, seams) {
    const b = take('ball', () => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), stdMat(0xffffff, 0.45));
      m.castShadow = true;
      const sm = new THREE.MeshBasicMaterial({ color: 0x333333 });
      const tg = new THREE.TorusGeometry(1.003, 0.045, 4, 32);
      m.userData.seams = [new THREE.Mesh(tg, sm), new THREE.Mesh(tg, sm)];
      m.userData.seams[1].rotation.y = Math.PI / 2;
      m.userData.seams.forEach(s => m.add(s));
      return m;
    });
    b.position.set(x, y, z); b.scale.setScalar(r);
    b.material.color.set(col == null ? 0xffffff : colOf(col));
    b.userData.seams.forEach(s => { s.visible = !!seams; if (seams) s.material.color.set(seams); });
    return b;
  };

  // 상자. o: { rx, ry, rz, emissive, opacity, rough, shadow }
  K.box = function (x, y, z, w, h, d, col, o) {
    o = o || {};
    const b = take('box', () => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stdMat(0xffffff)); m.castShadow = true; m.receiveShadow = true; return m; });
    b.position.set(x, y, z); b.scale.set(w, h, d);
    b.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    b.material.color.set(colOf(col));
    b.material.emissive.set(o.emissive || 0x000000);
    b.material.transparent = o.opacity != null && o.opacity < 1; b.material.opacity = o.opacity == null ? 1 : o.opacity;
    b.material.roughness = o.rough == null ? 0.6 : o.rough;
    b.castShadow = o.shadow !== false;
    return b;
  };

  // 바닥에 붙은 납작한 원(공 자국, 발자국). sx, sz: 반지름
  K.disc = function (x, y, z, sx, sz, col, op, rot) {
    const d = take('disc', () => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshStandardMaterial({ color: 0x000000, transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m;
    });
    d.position.set(x, y + 0.002, z); d.scale.set(sx, sz, 1);
    d.rotation.set(-Math.PI / 2, 0, rot || 0);
    d.material.color.set(colOf(col)); d.material.opacity = op == null ? 1 : op;
    return d;
  };

  // 두 점 사이 원기둥
  K.rod = function (a, b, r, col, o) {
    o = o || {};
    const m = take('rod', () => { const x = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12), stdMat(0xffffff)); x.castShadow = true; return x; });
    tv.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = Math.max(1e-4, tv.length());
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(UP, tv.normalize());
    m.scale.set(r, len, r);
    m.material.color.set(colOf(col));
    m.material.roughness = o.rough == null ? 0.5 : o.rough;
    return m;
  };

  // 셔틀콕: 코르크 위치 (x,y,z), 깃털이 향하는 방향 dir [x,y,z], 크기 배율 s
  K.shuttle = function (x, y, z, dir, s) {
    const g = take('shuttle', () => {
      const root = new THREE.Group();
      const cork = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 14, 10), stdMat(0xf2e6c8, 0.6));
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.012, 0.062, 18, 1, true), stdMat(0xffffff, 0.8, { side: THREE.DoubleSide, transparent: true, opacity: 0.93 }));
      skirt.position.y = 0.036; cork.castShadow = skirt.castShadow = true;
      root.add(cork); root.add(skirt);
      return { root };
    });
    g.root.position.set(x, y, z);
    tv.set(dir[0], dir[1], dir[2]).normalize();
    g.root.quaternion.setFromUnitVectors(UP, tv);
    g.root.scale.setScalar(s || 1);
    return g;
  };

  // 라켓: 손잡이 a → 헤드 중심 b. kind: 'badminton' | 'tt'
  K.racket = function (a, b, kind) {
    const g = take('racket_' + kind, () => {
      const root = new THREE.Group();
      const tt = kind === 'tt';
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(tt ? 0.014 : 0.005, tt ? 0.014 : 0.005, 1, 8), stdMat(tt ? 0x8a5a2b : 0xdddddd, 0.4));
      const head = tt
        ? new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 24), stdMat(0xb91c1c, 0.5))
        : new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.006, 6, 28), stdMat(0xe5e7eb, 0.3));
      const strings = tt ? null : new THREE.Mesh(new THREE.CircleGeometry(0.105, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
      shaft.castShadow = head.castShadow = true;
      root.add(shaft); root.add(head); if (strings) root.add(strings);
      return { root, shaft, head, strings, tt };
    });
    tv.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = tv.length(), dir = tv.clone().normalize();
    const hr = g.tt ? 0.075 : 0.11;
    const shaftLen = Math.max(0.05, len - hr);
    g.root.position.set(a[0], a[1], a[2]);
    g.root.quaternion.setFromUnitVectors(UP, dir);
    g.shaft.position.set(0, shaftLen / 2, 0); g.shaft.scale.set(1, shaftLen, 1);
    g.head.position.set(0, len, 0);
    if (g.tt) g.head.rotation.set(Math.PI / 2, 0, 0); else { g.head.rotation.set(0, 0, 0); g.head.scale.set(1, 1.25, 1); g.strings.position.copy(g.head.position); g.strings.scale.set(1, 1.25, 1); }
    return g;
  };

  // 네트: x 위치, 아래·위 높이, z 범위. 수직면(YZ). wob: 출렁임 {y, z, amp, t}
  let netTex = null;
  K.net = function (x, y0, y1, z0, z1, o) {
    o = o || {};
    if (!netTex) {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d'); g.strokeStyle = 'rgba(240,240,240,.95)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, 1); g.lineTo(32, 1); g.moveTo(1, 0); g.lineTo(1, 32); g.stroke();
      netTex = new THREE.CanvasTexture(c); netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
    }
    const n = take('net', () => {
      const geo = new THREE.PlaneGeometry(1, 1, 40, 16);
      const t = netTex.clone(); t.needsUpdate = true;
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, transparent: true, side: THREE.DoubleSide, roughness: 0.9, alphaTest: 0.1, depthWrite: false }));
      m.userData.base = Float32Array.from(geo.attributes.position.array);
      const band = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stdMat(0xf4f4f4, 0.5));
      const root = new THREE.Group(); root.add(m); root.add(band);
      return { root, m, band };
    });
    const w = z1 - z0, h = y1 - y0, mesh = n.m;
    mesh.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2);
    mesh.rotation.set(0, Math.PI / 2, 0);
    mesh.scale.set(w, h, 1);
    mesh.material.map.repeat.set(w / (o.cell || 0.1), h / (o.cell || 0.1));
    // 출렁임: 맞은 지점 주변 그물을 앞뒤로 흔든다 (로컬 z = 월드 x 방향)
    const pos = mesh.geometry.attributes.position, base = mesh.userData.base;
    for (let i = 0; i < pos.count; i++) {
      let dz = 0;
      if (o.wob) {
        const wy = base[i * 3 + 1] * h + (y0 + y1) / 2, wz = -base[i * 3] * w + (z0 + z1) / 2;
        const d = Math.hypot(wy - o.wob.y, wz - o.wob.z);
        dz = Math.sin(o.wob.t * 40 + d * 30) * o.wob.amp * Math.max(0, 1 - d / 0.6);
      }
      pos.array[i * 3 + 2] = dz;
    }
    pos.needsUpdate = true;
    n.band.position.set(x + (o.wob ? Math.sin(o.wob.t * 40) * o.wob.amp * 0.5 : 0), y1 - 0.025, (z0 + z1) / 2);
    n.band.scale.set(0.012, o.band || 0.05, w);
    return n;
  };

  // 흙먼지 구름
  let dustTex = null;
  K.dust = function (x, y, z, size, op) {
    if (!dustTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(200,160,110,.95)'); gr.addColorStop(1, 'rgba(200,160,110,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      dustTex = new THREE.CanvasTexture(c);
    }
    const s = take('dust', () => new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, transparent: true, depthWrite: false })));
    s.position.set(x, y, z); s.scale.set(size, size, 1); s.material.opacity = op == null ? 0.9 : op;
    return s;
  };

  // 손 (블로킹 확대 화면): 손목 (x,y,z), 손가락이 +Y, 손바닥이 +Z(카메라)를 본다. bend: 새끼손가락(+X 쪽)이 옆으로 젖혀지는 정도
  K.hand = function (x, y, z, s, bend) {
    const h = take('hand', () => {
      const root = new THREE.Group();
      const skin = stdMat(0xe0b48a, 0.55);
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.03), skin); palm.position.y = 0.05; palm.castShadow = true; root.add(palm);
      const fingers = [];
      for (let i = 0; i < 4; i++) {
        const pivot = new THREE.Group(); pivot.position.set(-0.033 + i * 0.022, 0.1, 0);
        const f = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.01, 0.085 - Math.abs(i - 1.5) * 0.01, 8), skin);
        f.position.y = 0.042; f.castShadow = true; pivot.add(f); root.add(pivot); fingers.push(pivot);
      }
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.011, 0.06, 8), skin);
      thumb.position.set(-0.06, 0.06, 0.005); thumb.rotation.z = 0.7; root.add(thumb);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.4, 12), skin);
      arm.position.y = -0.2; root.add(arm);
      return { root, fingers };
    });
    h.root.position.set(x, y, z); h.root.scale.setScalar(s || 1);
    h.root.rotation.set(0, 0, 0);
    h.fingers.forEach((f, i) => { f.rotation.set(0, 0, -(bend || 0) * (i === 3 ? 1 : 0.3)); });
    return h;
  };

  return K;
})();

// 판정 화면 위에 겹치는 방송 그래픽: 3D 좌표로 점선, 원, 글자를 그린다
function dash3(ctx, a, b, col, w) {
  ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = col; ctx.lineWidth = w || 1.5;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.restore();
}
function glare(ctx, x, y, r, txt) {
  const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.5, 'rgba(255,250,230,.75)'); gr.addColorStop(1, 'rgba(255,250,230,0)');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  if (txt) label(ctx, txt, x - 20, y + r * 0.7, 'rgba(60,60,60,.9)');
}
