// 효과음: 파일 없이 Web Audio로 직접 만든다. 관중 함성(열기에 따라 커짐), 득점 환호, 호루라기, 공 차는 소리, 야유.
// 브라우저는 사용자가 클릭한 뒤에만 소리를 낼 수 있어서, 경기 시작 버튼을 누를 때 SFX.init()을 부른다.
'use strict';

const SFX = (() => {
  const K = { on: true, ready: false };
  let ac = null, master = null, noiseBuf = null, crowdGain = null, crowdFilter = null;
  try { K.on = localStorage.getItem('refSound') !== 'off'; } catch (e) { /* 저장소를 못 쓰면 켬 */ }

  K.init = function () {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = K.on ? 0.8 : 0; master.connect(ac.destination);
    // 2초짜리 잡음 (함성, 타격음 재료)
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 관중 웅성임: 계속 도는 잡음 + 대역 필터
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    crowdFilter = ac.createBiquadFilter(); crowdFilter.type = 'bandpass'; crowdFilter.frequency.value = 700; crowdFilter.Q.value = 0.6;
    crowdGain = ac.createGain(); crowdGain.gain.value = 0;
    src.connect(crowdFilter); crowdFilter.connect(crowdGain); crowdGain.connect(master); src.start();
    K.ready = true;
  };

  K.toggle = function () {
    K.on = !K.on;
    try { localStorage.setItem('refSound', K.on ? 'on' : 'off'); } catch (e) { /* 무시 */ }
    if (master) master.gain.setTargetAtTime(K.on ? 0.8 : 0, ac.currentTime, 0.05);
    return K.on;
  };

  // 열기(0~100)에 따라 관중 소리 크기와 높이를 바꾼다. 매 프레임 부른다.
  K.crowd = function (hype, playing) {
    if (!K.ready) return;
    const v = playing ? 0.025 + (hype / 100) * 0.13 : 0.015;
    crowdGain.gain.setTargetAtTime(v, ac.currentTime, 0.4);
    crowdFilter.frequency.setTargetAtTime(550 + hype * 6, ac.currentTime, 0.5);
  };

  function noise(dur, type, freq, q, vol, attack, at) {
    const t = (at || 0) + ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const gn = ac.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(vol, t + attack);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(gn); gn.connect(master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    return f;
  }
  function tone(type, f0, f1, dur, vol, at) {
    const t = (at || 0) + ac.currentTime;
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const gn = ac.createGain();
    gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn); gn.connect(master); o.start(t); o.stop(t + dur + 0.02);
    return o;
  }

  // 득점 환호. level 1 = 짧은 박수, 2 = 큰 함성, 3 = 폭발적인 함성
  K.roar = function (level) {
    if (!K.ready) return;
    const dur = [0, 1.1, 2.2, 3.4][level] || 1.2, vol = [0, 0.18, 0.4, 0.6][level] || 0.2;
    const f = noise(dur, 'bandpass', 900, 0.5, vol, 0.12);
    f.frequency.setValueAtTime(700, ac.currentTime); f.frequency.linearRampToValueAtTime(1300, ac.currentTime + dur * 0.4);
    if (level >= 2) noise(dur * 0.8, 'highpass', 2500, 0.7, vol * 0.25, 0.05, 0.05); // 박수·휘파람 섞인 소리
  };

  // 호루라기: 짧게 한 번(n=1) 또는 길게
  K.whistle = function (long) {
    if (!K.ready) return;
    const dur = long ? 0.75 : 0.32;
    const o = tone('sine', 2900, 2750, dur, 0.16);
    const lfo = ac.createOscillator(), lg = ac.createGain();
    lfo.frequency.value = 38; lg.gain.value = 140; lfo.connect(lg); lg.connect(o.frequency);
    lfo.start(); lfo.stop(ac.currentTime + dur + 0.02);
    tone('sine', 3400, 3300, dur, 0.05);
  };

  // 공을 치는 소리. 종목마다 다르게
  K.hit = function (sport, power) {
    if (!K.ready) return;
    const p = Math.max(0.3, Math.min(1, power || 0.6));
    switch (sport) {
      case 'soccer': tone('sine', 140, 45, 0.16, 0.35 * p); noise(0.06, 'lowpass', 900, 0.7, 0.12 * p, 0.003); break;
      case 'basketball': tone('sine', 110, 60, 0.12, 0.25 * p); break;
      case 'volleyball': tone('triangle', 240, 90, 0.1, 0.3 * p); noise(0.05, 'bandpass', 1800, 1, 0.15 * p, 0.002); break;
      case 'badminton': noise(0.07, 'bandpass', 3200, 2, 0.22 * p, 0.002); tone('sine', 900, 500, 0.05, 0.06 * p); break;
      case 'tabletennis': tone('sine', 1700, 1300, 0.045, 0.2 * p); noise(0.03, 'highpass', 3000, 1, 0.08 * p, 0.001); break;
      case 'baseball': noise(0.12, 'bandpass', 2200, 1.5, 0.45 * p, 0.002); tone('square', 600, 200, 0.07, 0.07 * p); break;
    }
  };
  K.bounce = function (sport) { // 공이 바닥·테이블에 튕기는 소리
    if (!K.ready) return;
    if (sport === 'tabletennis') tone('sine', 1400, 1100, 0.04, 0.12);
    else if (sport === 'basketball') tone('sine', 95, 55, 0.1, 0.18);
  };
  K.mitt = function () { if (K.ready) { noise(0.08, 'lowpass', 700, 1, 0.4, 0.002); tone('sine', 160, 70, 0.08, 0.2); } };
  K.boo = function () {
    if (!K.ready) return;
    const f = noise(1.6, 'bandpass', 320, 2.5, 0.3, 0.25);
    f.frequency.setValueAtTime(380, ac.currentTime); f.frequency.linearRampToValueAtTime(240, ac.currentTime + 1.6);
  };
  // 알람 시계: 삐삐삐 세 번씩
  K.alarm = function () {
    if (!K.ready) return;
    for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) {
      const t0 = ac.currentTime + r * 0.9 + i * 0.16;
      const o = ac.createOscillator(), gn = ac.createGain();
      o.type = 'square'; o.frequency.value = 1760;
      gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.06, t0 + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
      o.connect(gn); gn.connect(master); o.start(t0); o.stop(t0 + 0.12);
    }
  };
  // 문 닫는 소리 (차 문, 현관문)
  K.door = function () { if (!K.ready) return; tone('sine', 140, 60, 0.18, 0.25); };
  // 엔진 소리: 운전 중 매 프레임 부른다. v는 0~1 (속도), on이 false면 조용히
  let eng = null;
  K.engine = function (v, on) {
    if (!K.ready) return;
    if (!eng) {
      const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), gn = ac.createGain();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 420; gn.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(gn); gn.connect(master); o.start(); o2.start();
      eng = { o, o2, gn };
    }
    const t = ac.currentTime;
    eng.o.frequency.setTargetAtTime(38 + v * 95, t, 0.08); eng.o2.frequency.setTargetAtTime(19 + v * 47, t, 0.08);
    eng.gn.gain.setTargetAtTime(on ? 0.035 + v * 0.03 : 0, t, 0.15);
  };
  return K;
})();
