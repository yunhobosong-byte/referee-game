// 3D 사람 모델: 경기 화면(view3d.js)과 판정 확대 화면(clue3d.js)이 함께 쓴다.
// 관절 위치(J)만 정해 주면 팔다리 원기둥을 관절 사이에 놓는다. 몸의 앞쪽은 +Z, 왼쪽은 +X.
'use strict';

const FIG = (() => {
  const UP = new THREE.Vector3(0, 1, 0);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const geo = {
    limb: new THREE.CylinderGeometry(1, 1, 1, 10, 1),
    torso: new THREE.CylinderGeometry(0.2, 0.155, 1, 14, 1),
    sph: new THREE.SphereGeometry(1, 16, 12),
    hair: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    eye: new THREE.SphereGeometry(1, 6, 5),
    num: new THREE.PlaneGeometry(0.26, 0.26)
  };
  const SKINS = [0xf1c7a3, 0xe8b88f, 0xd39b6f, 0xb27850, 0x8a5a3b];
  const HAIRS = [0x1b1410, 0x2e1f14, 0x4a3020, 0x111111, 0x6b4a2a, 0x3a2a1a];
  const matCache = {};
  const mat = (c, r) => {
    const k = c + ':' + r;
    return matCache[k] || (matCache[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? 0.75 : r, metalness: 0 }));
  };
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x15100c });
  const numCache = {};
  function numberMat(n, col) {
    const k = n + col;
    if (numCache[k]) return numCache[k];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,.35)'; x.strokeText(n, 32, 35);
    x.fillStyle = col; x.fillText(n, 32, 35);
    const t = new THREE.CanvasTexture(c);
    return (numCache[k] = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, depthWrite: false }));
  }
  const rnd = arr => arr[Math.floor(Math.random() * arr.length)];
  const tv = new THREE.Vector3(), tq = new THREE.Quaternion(), dn = new THREE.Vector3();

  class Figure {
    // o: { shirt, shorts, socks, shoe, skin, hair, num, numColor, sleeve, pants }
    constructor(o) {
      o = o || {};
      const g = this.group = new THREE.Group();
      const shirt = mat(o.shirt == null ? 0x3b82f6 : o.shirt, 0.7);
      const shorts = mat(o.shorts == null ? 0x1f2937 : o.shorts, 0.8);
      const skin = mat(o.skin == null ? rnd(SKINS) : o.skin, 0.6);
      const hair = mat(o.hair == null ? rnd(HAIRS) : o.hair, 0.95);
      const socks = mat(o.socks == null ? 0xe5e7eb : o.socks, 0.85);
      const shoe = mat(o.shoe == null ? 0x161616 : o.shoe, 0.45);
      const add = (gm, mt) => { const m = new THREE.Mesh(gm, mt); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
      this.torso = add(geo.torso, shirt);
      this.pelvis = add(geo.limb, shorts);
      this.head = add(geo.sph, skin);
      this.hair = add(geo.hair, hair);
      this.uaL = add(geo.limb, o.sleeve === false ? skin : shirt); this.uaR = add(geo.limb, o.sleeve === false ? skin : shirt);
      this.faL = add(geo.limb, o.longSleeve ? shirt : skin); this.faR = add(geo.limb, o.longSleeve ? shirt : skin);
      this.hdL = add(geo.sph, o.glove ? mat(o.glove, 0.8) : skin); this.hdR = add(geo.sph, skin);
      this.thL = add(geo.limb, shorts); this.thR = add(geo.limb, shorts);
      this.shL = add(geo.limb, o.pants ? shorts : socks); this.shR = add(geo.limb, o.pants ? shorts : socks);
      this.ftL = add(geo.sph, shoe); this.ftR = add(geo.sph, shoe);
      // 눈 (머리의 자식: 머리 크기를 따라감)
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(geo.eye, eyeMat);
        e.position.set(sx * 0.36, 0.12, 0.9); e.scale.setScalar(0.12);
        this.head.add(e);
      }
      if (o.num != null) {
        const n = new THREE.Mesh(geo.num, numberMat(String(o.num), o.numColor || '#ffffff'));
        n.rotation.y = Math.PI; n.position.set(0, 0.1, -0.182);
        this.numMesh = n;
        this.torso.add(n);
      }
      this.yaw = 0;
    }
    limb(mesh, a, b, r) {
      tv.subVectors(b, a);
      const len = Math.max(1e-4, tv.length());
      mesh.position.addVectors(a, b).multiplyScalar(0.5);
      tq.setFromUnitVectors(UP, tv.multiplyScalar(1 / len));
      mesh.quaternion.copy(tq);
      mesh.scale.set(r, len, r);
    }
    // J: 관절 위치(이 그룹 기준), yaw: 발·얼굴이 향하는 방향(그룹 기준, 0 = +Z)
    pose(J, yaw) {
      yaw = yaw || 0;
      this.limb(this.torso, J.pelvis, J.neck, 1);
      // 몸통 축 아래 방향으로 골반(반바지)
      dn.subVectors(J.pelvis, J.neck).normalize();
      tv.copy(J.pelvis).addScaledVector(dn, -0.04);
      const pb = J.pelvis.clone().addScaledVector(dn, 0.17);
      this.limb(this.pelvis, tv.clone(), pb, 0.165);
      this.head.position.copy(J.head); this.head.scale.setScalar(0.112);
      tv.subVectors(J.head, J.neck).normalize();
      this.head.quaternion.setFromUnitVectors(UP, tv);
      this.head.rotateY(yaw);
      this.hair.position.copy(J.head).addScaledVector(tv, 0.012);
      this.hair.quaternion.copy(this.head.quaternion);
      this.hair.scale.setScalar(0.121);
      this.limb(this.uaL, J.shL, J.elL, 0.058); this.limb(this.faL, J.elL, J.haL, 0.046);
      this.limb(this.uaR, J.shR, J.elR, 0.058); this.limb(this.faR, J.elR, J.haR, 0.046);
      this.hdL.position.copy(J.haL); this.hdL.scale.setScalar(0.052);
      this.hdR.position.copy(J.haR); this.hdR.scale.setScalar(0.052);
      this.limb(this.thL, J.hipL, J.knL, 0.082); this.limb(this.shL, J.knL, J.ftL, 0.06);
      this.limb(this.thR, J.hipR, J.knR, 0.082); this.limb(this.shR, J.knR, J.ftR, 0.06);
      for (const [f, p] of [[this.ftL, J.ftL], [this.ftR, J.ftR]]) {
        f.position.copy(p); f.position.y = Math.max(0.035, p.y - 0.02);
        f.scale.set(0.055, 0.045, 0.125); f.rotation.set(0, yaw, 0);
        f.position.x += Math.sin(yaw) * 0.05; f.position.z += Math.cos(yaw) * 0.05;
      }
    }
  }

  // 관절 만들기. 앞 = +Z, 왼쪽 = +X (그룹 기준).
  // o: phase(달리기 위상), k(0 서 있음 ~ 1 전력 질주), lean(앞으로 숙임), crouch(0~1), jump(m),
  //    armL/armR: 어깨에서 손까지 벡터 [x,y,z] (지정하면 팔 흔들기 대신 사용), spread(다리 벌림)
  function rig(o) {
    o = o || {};
    const ph = o.phase || 0, k = o.k || 0, cr = o.crouch || 0, jump = o.jump || 0;
    const s = Math.sin(ph), c = Math.cos(ph);
    const hipH = 0.93 - cr * 0.4 + jump;
    const lean = (o.lean || 0) + k * 0.12 + cr * 0.25;
    const J = {};
    J.pelvis = V(0, hipH, 0);
    J.neck = V(0, hipH + 0.55 - cr * 0.06, lean * 0.55);
    J.head = J.neck.clone().add(V(0, 0.17, 0.03 + lean * 0.1));
    const sp = 0.11 + (o.spread || 0) + cr * 0.12;
    J.hipL = V(0.1, hipH - 0.07, 0); J.hipR = V(-0.1, hipH - 0.07, 0);
    const legY = foot => Math.max(0.04, foot);
    if (jump > 0.02) {
      J.ftL = V(sp, jump * 0.75 + 0.05, -0.05); J.ftR = V(-sp, jump * 0.75 + 0.05, 0.05);
    } else {
      J.ftL = V(sp, legY(0.04 + Math.max(0, -c) * 0.24 * k), s * 0.45 * k + cr * 0.15);
      J.ftR = V(-sp, legY(0.04 + Math.max(0, c) * 0.24 * k), -s * 0.45 * k + cr * 0.15);
    }
    const knee = (hip, ft, side) => {
      const m = hip.clone().add(ft).multiplyScalar(0.5);
      const bend = 0.06 + k * 0.08 + cr * 0.32 + (jump > 0.02 ? 0.2 : 0);
      m.z += bend; m.x += side * cr * 0.08;
      return m;
    };
    J.knL = knee(J.hipL, J.ftL, 1); J.knR = knee(J.hipR, J.ftR, -1);
    J.shL = J.neck.clone().add(V(0.2, -0.06, 0)); J.shR = J.neck.clone().add(V(-0.2, -0.06, 0));
    const arm = (sh, vec, side, swing) => {
      const ha = vec ? sh.clone().add(V(vec[0], vec[1], vec[2])) : sh.clone().add(V(side * 0.05, -0.5 + Math.abs(swing) * 0.12 * k, swing * 0.32 * k + 0.04));
      const el = sh.clone().add(ha).multiplyScalar(0.5);
      el.x += side * 0.05; el.z -= vec ? 0.02 : 0.06; el.y -= vec ? 0.03 : 0;
      return [ha, el];
    };
    [J.haL, J.elL] = arm(J.shL, o.armL, 1, -s);
    [J.haR, J.elR] = arm(J.shR, o.armR, -1, s);
    return J;
  }

  // 슬라이딩 자세: 몸을 뒤로 눕히고 앞발을 쭉 뻗는다 (몸 기준 앞 = +Z)
  function slideJ(footY, reach) {
    return J => {
      J.pelvis = V(0, 0.3, 0); J.neck = V(0, 0.68, -0.4); J.head = V(0, 0.83, -0.47);
      J.hipL = V(0.1, 0.26, 0.02); J.hipR = V(-0.1, 0.26, 0.02);
      J.ftL = V(0.08, footY, reach); J.knL = V(0.09, (0.26 + footY) / 2 + 0.05, reach * 0.5);
      J.knR = V(-0.13, 0.36, 0.26); J.ftR = V(-0.12, 0.06, 0.06);
      J.shL = V(0.2, 0.62, -0.37); J.shR = V(-0.2, 0.62, -0.37);
      J.elL = V(0.33, 0.36, -0.48); J.haL = V(0.4, 0.08, -0.55);
      J.elR = V(-0.32, 0.6, -0.15); J.haR = V(-0.36, 0.72, 0.1);
    };
  }

  return { Figure, rig, V, SKINS, HAIRS, mat, slideJ };
})();
