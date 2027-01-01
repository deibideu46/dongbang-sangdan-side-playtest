'use strict';
/* ============================================================
   동방상단 — 사운드 (v7)
   · Web Audio API 절차 합성: 동양풍 BGM 6테마 + 효과음 (외부 음원 없이 오프라인 동작)
   · 테마: joseon(조선 마을) · japan(일본 마을) · china(중국 마을) · world(세계지도) · battle(전투) · boss(보스전)
   · 마스터 버스 → DynamicsCompressor → 출력 (피크 ≤ 0.65 · 클리핑 0)
   · 첫 사용자 제스처(pointerdown/click/keydown)에 AudioContext.resume() 자동 활성화
   · 테마 전환은 1.2초 크로스페이드 · 상단 🔊/🔇 토글(설정 localStorage 저장)
   ============================================================ */
(function () {
  const DS = window.DS;
  if (!DS) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  const MUTE_KEY = 'dongbang_bgm_muted_v1';
  const FADE = 1.2;        // 테마 크로스페이드(초)
  const MASTER = 0.8;      // 마스터 게인 (컴프레서와 함께 피크 ≤ 0.65)
  const LOOKAHEAD = 0.34;  // 스케줄 선행 시간(초)
  const TICK_MS = 45;

  let ctx = null, master = null, comp = null, bgmBus = null, sfxBus = null;
  let noiseMap = null;
  let sfxMuted = false;
  let bgmMuted = false;
  try { bgmMuted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { }

  let cur = null;          // 현재 재생 테마 { name, def, gain, step, nextTime }
  let old = [];            // 크로스페이드 중인 이전 테마 { gain, endAt }
  let pending = 'world';   // 제스처 전(또는 아직 컨텍스트 전) 대기 테마
  let timer = 0;

  function midi(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  /* ---------- 노이즈 버퍼 (컨텍스트별 1회 생성) ---------- */
  function getNoise(c) {
    if (!noiseMap) noiseMap = new WeakMap();
    let b = noiseMap.get(c);
    if (!b) {
      const len = Math.floor(c.sampleRate * 1.2);
      b = c.createBuffer(1, len, c.sampleRate);
      const d = b.getChannelData(0); let s = 987654321;
      for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = (s / 2147483648) - 1; }
      noiseMap.set(c, b);
    }
    return b;
  }

  /* ============================================================
     악기 (모두 Web Audio 절차 합성)
     ============================================================ */

  // 뜯는 현: 가야금·거문고·고토·구정
  function pluck(c, out, t, f, dur, vol, opt) {
    opt = opt || {};
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), g2 = c.createGain(), lp = c.createBiquadFilter();
    o.type = opt.type || 'triangle'; o2.type = 'sine';
    o.frequency.setValueAtTime(f * (opt.bend ? 0.93 : 1), t);
    if (opt.bend) o.frequency.exponentialRampToValueAtTime(f, t + 0.1);
    o2.frequency.setValueAtTime(f * 2.004, t);
    g2.gain.value = 0.17;
    lp.type = 'lowpass'; lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(Math.min(6500, f * 6 + 900), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(340, f * 2.0), t + Math.max(0.08, Math.min(dur * 0.8, 0.6)));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.5), t + Math.max(0.06, Math.min(dur * 0.35, 0.25)));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(out);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
    if (opt.vib) {
      const lfo = c.createOscillator(), lg = c.createGain();
      lfo.frequency.value = opt.vib; lg.gain.value = f * 0.01;
      lfo.connect(lg); lg.connect(o.frequency);
      lfo.start(t + 0.1); lfo.stop(t + dur + 0.05);
    }
  }

  // 대금·소·샤쿠하치: 숨결 섞인 부드러운 피리
  function flute(c, out, t, f, dur, vol, opt) {
    opt = opt || {};
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), g2 = c.createGain();
    o.type = 'sine'; o2.type = 'triangle';
    if (opt.from) { o.frequency.setValueAtTime(opt.from, t); o.frequency.exponentialRampToValueAtTime(f, t + Math.min(0.12, dur * 0.3)); }
    else { o.frequency.setValueAtTime(f * 0.97, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.08); }
    o2.frequency.setValueAtTime(f, t);
    g2.gain.value = 0.1;
    const atk = Math.min(0.14, dur * 0.35), rel = Math.min(0.16, dur * 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.setValueAtTime(vol, t + Math.max(atk, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(out);
    // 숨결 소리
    const n = c.createBufferSource(); n.buffer = getNoise(c); n.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(5000, f * 2.1); bp.Q.value = 1.1;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(vol * 0.22, t + atk);
    ng.gain.setValueAtTime(vol * 0.22, t + Math.max(atk, dur - rel));
    ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(bp); bp.connect(ng); ng.connect(out); n.start(t); n.stop(t + dur + 0.05);
    // 비브라토
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = opt.vib || 5.2; lg.gain.value = f * 0.007;
    lfo.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency);
    lfo.start(t + 0.12); lfo.stop(t + dur + 0.05);
  }

  // 얼후: 구성진 현악 (포르타멘토 + 비브라토)
  function erhu(c, out, t, f, dur, vol, fromF) {
    const o = c.createOscillator(), o2 = c.createOscillator();
    o.type = 'sawtooth'; o2.type = 'triangle';
    if (fromF && fromF !== f) { o.frequency.setValueAtTime(fromF, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.09); }
    else { o.frequency.setValueAtTime(f * 0.985, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.06); }
    o2.frequency.setValueAtTime(f, t);
    const bp = c.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 1150; bp.Q.value = 0.9; bp.gain.value = 5;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.4;
    lp.frequency.setValueAtTime(Math.min(4500, f * 5 + 500), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(520, f * 2.6 + 260), t + Math.min(dur, 0.5));
    const g = c.createGain(), g2 = c.createGain(); g2.gain.value = 0.16;
    const atk = Math.min(0.09, dur * 0.3), rel = Math.min(0.18, dur * 0.35);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.setValueAtTime(vol, t + Math.max(atk, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(bp); bp.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(out);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
    const lfo = c.createOscillator(), lg = c.createGain();
    lfo.frequency.value = 5.8; lg.gain.value = f * 0.012;
    lfo.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency);
    lfo.start(t + 0.14); lfo.stop(t + dur + 0.05);
  }

  // 북: 장구·태고 저음
  function drum(c, out, t, vol, f, dur) {
    f = f || 110; dur = dur || 0.34;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.5, t + dur * 0.55);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }

  // 짧은 타격: 장구 채·북채·셰이커
  function tick(c, out, t, vol, freq, dur, q) {
    dur = dur || 0.07;
    const n = c.createBufferSource(); n.buffer = getNoise(c); n.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq || 2300; bp.Q.value = q || 1.1;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(bp); bp.connect(g); g.connect(out); n.start(t); n.stop(t + dur + 0.03);
  }

  // 목탁·박
  function wood(c, out, t, vol, f, dur) {
    f = f || 900; dur = dur || 0.09;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.82, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.03);
  }

  // 긴장감 있는 현악 스타카토 (현악 오스티나토)
  function stab(c, out, t, f, dur, vol) {
    dur = dur || 0.13;
    const o = c.createOscillator(), o2 = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain(), g2 = c.createGain();
    o.type = 'sawtooth'; o2.type = 'sawtooth';
    o.frequency.value = f; o2.frequency.value = f; o2.detune.value = 8;
    g2.gain.value = 0.5;
    lp.type = 'lowpass'; lp.Q.value = 1.1;
    lp.frequency.setValueAtTime(Math.min(4200, f * 7 + 400), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 2.2), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(out);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }

  // 관악: 호른·나발풍
  function horn(c, out, t, f, dur, vol) {
    const o = c.createOscillator(), o2 = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain(), g2 = c.createGain();
    o.type = 'sawtooth'; o2.type = 'square';
    o.frequency.setValueAtTime(f * 0.97, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    o2.frequency.setValueAtTime(f * 0.97, t); o2.frequency.exponentialRampToValueAtTime(f, t + 0.07);
    g2.gain.value = 0.22;
    lp.type = 'lowpass'; lp.Q.value = 0.9;
    lp.frequency.setValueAtTime(Math.min(2600, f * 4 + 300), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(560, f * 2.2 + 200), t + Math.min(dur, 0.4));
    const atk = Math.min(0.1, dur * 0.3), rel = Math.min(0.2, dur * 0.35);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.setValueAtTime(vol, t + Math.max(atk, dur - rel)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(out);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }

  /* ============================================================
     테마 6종 (스케일·선율·악기 편성)
     play(c, out, t, i): i번째 스텝(t 시각)에 소리 예약
     ============================================================ */
  function findMel(mel, i) { for (let k = 0; k < mel.length; k++) if (mel[k][0] === i) return mel[k]; return null; }
  function prevMel(mel, i) { let best = null; for (let k = 0; k < mel.length; k++) if (mel[k][0] < i && (!best || mel[k][0] > best[0])) best = mel[k]; return best; }
  function hasStep(arr, i) { for (let k = 0; k < arr.length; k++) if (arr[k] === i) return true; return false; }

  // 조선: 평조 5음계 — 가야금·거문고 농현 + 대금 + 장구
  const JOSEON_S = [55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
  const JOSEON_GOP = [0, 2, 4, 2, 5, 4, 3, 2, 1, 3, 5, 4, 6, 5, 4, 2];
  const JOSEON_MEL = [[0, 7, 8], [8, 8, 4], [12, 7, 4], [16, 6, 6], [22, 5, 4], [26, 6, 2], [28, 4, 4]];
  const JOSEON_DRUM = [0, 8, 16, 24], JOSEON_LOW = [3, 11, 19, 27], JOSEON_TICK = [2, 6, 10, 14, 18, 22, 26, 30];

  // 일본: 인선음계(히라조시) — 고토 아르페지오 + 샤쿠하치 + 북
  const JAPAN_S = [50, 51, 55, 57, 58, 62, 63, 67, 69, 70, 74, 75, 79, 81, 82];
  const JAPAN_KO = [5, 6, 7, 6, 8, 7, 6, 5, 9, 8, 7, 8, 10, 9, 8, 7];
  const JAPAN_MEL = [[4, 10, 10], [16, 11, 6], [24, 10, 8], [34, 9, 10], [44, 8, 8], [52, 7, 3], [56, 9, 6]];

  // 중국: 궁상각치우 5음계 — 얼후 + 구정(고쟁) + 목탁
  const CHINA_S = [48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
  const CHINA_GZ = [5, 7, 9, 7, 10, 9, 7, 9, 6, 8, 10, 8, 11, 10, 8, 6];
  const CHINA_MEL = [[0, 9, 4], [4, 10, 4], [8, 9, 4], [12, 8, 2], [14, 7, 2], [16, 8, 4], [20, 7, 4], [24, 6, 4], [28, 7, 4]];

  // 세계지도: 웅장한 행군·항해 행진곡 (C 5음계)
  const WORLD_S = [43, 45, 48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76];
  const WORLD_OST = [2, 4, 5, 4, 3, 5, 6, 5, 4, 6, 7, 6, 5, 7, 8, 7];
  const WORLD_MEL = [[0, 7, 4], [4, 8, 2], [6, 9, 2], [8, 10, 6], [16, 9, 4], [20, 8, 2], [22, 7, 2], [24, 8, 6], [30, 7, 2]];
  const WORLD_DRUM = [0, 8, 16, 24], WORLD_SNARE = [4, 12, 20, 28];

  // 전투: 빠른 북 + 현악 오스티나토 + 나팔 (A 단조풍 5음계)
  const BATTLE_S = [45, 48, 50, 52, 53, 55, 57, 60, 62, 64, 65, 67, 69, 72, 74];
  const BATTLE_OST = [0, 0, 2, 0, 3, 0, 2, 0, 4, 0, 2, 0, 3, 2, 0, 2];
  const BATTLE_MEL = [[0, 8, 4], [8, 9, 4], [16, 10, 4], [24, 9, 2], [28, 8, 4]];
  const BATTLE_BIG = [0, 4, 8, 12, 16, 20, 24, 28];

  // 보스전: 더 묵직한 저음·느린 템포 (D 단조풍)
  const BOSS_S = [38, 41, 43, 45, 48, 50, 53, 55, 57, 60, 62, 65, 67, 69, 72];
  const BOSS_OST = [0, 0, 1, 0, 3, 0, 1, 0, 2, 0, 1, 0, 3, 1, 0, 1];
  const BOSS_MEL = [[0, 9, 6], [8, 10, 4], [12, 9, 4], [16, 8, 4], [20, 7, 4], [24, 8, 8]];
  const BOSS_BIG = [0, 6, 8, 16, 22, 24];

  const THEMES = {
    joseon: {
      label: '조선 마을', step: 0.30, len: 32, gain: 1.0,
      play: function (c, out, t, i) {
        const n = k => midi(JOSEON_S[k]);
        if (i % 2 === 0) {
          const k = JOSEON_GOP[(i >> 1) % JOSEON_GOP.length];
          const beat = (i >> 1) % 4 === 0;
          pluck(c, out, t, n(k), beat ? 1.25 : 0.95, beat ? 0.15 : 0.115, { bend: beat, vib: beat ? 4.6 : 0 });
        }
        if (i === 0 || i === 16) pluck(c, out, t, n(0), 2.3, 0.15, { bend: true, vib: 4.2 });
        const m = findMel(JOSEON_MEL, i);
        if (m) flute(c, out, t, n(m[1]), m[2] * 0.30 * 0.94, 0.12, { vib: 5.0 });
        if (hasStep(JOSEON_DRUM, i)) drum(c, out, t, 0.125, 96, 0.36);
        if (hasStep(JOSEON_LOW, i)) drum(c, out, t, 0.075, 132, 0.22);
        if (hasStep(JOSEON_TICK, i)) tick(c, out, t, 0.045, 2100, 0.05);
      }
    },
    japan: {
      label: '일본 마을', step: 0.17, len: 64, gain: 1.4,
      play: function (c, out, t, i) {
        const n = k => midi(JAPAN_S[k]);
        const k = JAPAN_KO[i % 16];
        pluck(c, out, t, n(k), 0.5, (i % 8 === 0) ? 0.115 : 0.075, { bend: i % 16 === 0, vib: i % 16 === 0 ? 5.4 : 0 });
        if (i % 32 === 0) pluck(c, out, t, n(0), 1.8, 0.12, { bend: true });
        const m = findMel(JAPAN_MEL, i);
        if (m) flute(c, out, t, n(m[1]), m[2] * 0.17 * 0.95, 0.115, { vib: 4.8 });
        if (i % 16 === 0) drum(c, out, t, 0.095, 84, 0.42);
        if (i % 8 === 4) tick(c, out, t, 0.04, 2700, 0.05);
      }
    },
    china: {
      label: '중국 마을', step: 0.22, len: 32, gain: 1.0,
      play: function (c, out, t, i) {
        const n = k => midi(CHINA_S[k]);
        if (i % 2 === 0) {
          const k = CHINA_GZ[(i >> 1) % CHINA_GZ.length];
          const beat = (i >> 1) % 4 === 0;
          pluck(c, out, t, n(k), beat ? 1.2 : 0.9, beat ? 0.135 : 0.1, { bend: beat, vib: beat ? 4.8 : 0 });
        }
        if (i === 0 || i === 16) pluck(c, out, t, n(0), 2.0, 0.13, { bend: true });
        const m = findMel(CHINA_MEL, i);
        if (m) { const pv = prevMel(CHINA_MEL, i); erhu(c, out, t, n(m[1]), m[2] * 0.22 * 0.96, 0.115, pv ? midi(CHINA_S[pv[1]]) : 0); }
        if (i === 0 || i === 16) { wood(c, out, t, 0.06, 760, 0.1); drum(c, out, t, 0.075, 104, 0.3); }
        if (i === 8 || i === 24) wood(c, out, t, 0.05, 860, 0.09);
        if (i % 4 === 2) tick(c, out, t, 0.03, 3200, 0.045);
      }
    },
    world: {
      label: '세계지도', step: 0.21, len: 32, gain: 1.25,
      play: function (c, out, t, i) {
        const n = k => midi(WORLD_S[k]);
        if (i % 2 === 0) {
          const k = WORLD_OST[(i >> 1) % WORLD_OST.length];
          pluck(c, out, t, n(k), 0.55, (i % 8 === 0) ? 0.115 : 0.085, { bend: i % 8 === 0 });
        }
        if (i % 8 === 0) stab(c, out, t, n(WORLD_OST[(i >> 1) % WORLD_OST.length] + 0), 0.2, 0.06);
        if (i === 0 || i === 16) pluck(c, out, t, n(0), 1.6, 0.155, {});
        if (i === 8) pluck(c, out, t, n(3), 1.3, 0.13, {});
        if (i === 24) pluck(c, out, t, n(4), 1.3, 0.13, {});
        const m = findMel(WORLD_MEL, i);
        if (m) horn(c, out, t, n(m[1]), m[2] * 0.21 * 0.96, 0.10);
        if (hasStep(WORLD_DRUM, i)) drum(c, out, t, (i === 0 || i === 16) ? 0.16 : 0.13, 88, 0.4);
        if (hasStep(WORLD_SNARE, i)) tick(c, out, t, 0.06, 1900, 0.07);
        if (i % 2 === 1) tick(c, out, t, 0.028, 3300, 0.04);
      }
    },
    battle: {
      label: '실시간 전투', step: 0.14, len: 32, gain: 1.6,
      play: function (c, out, t, i) {
        const n = k => midi(BATTLE_S[k]);
        const k = BATTLE_OST[i % 16];
        stab(c, out, t, n(k), 0.11, (i % 4 === 0) ? 0.085 : 0.06);
        if (hasStep(BATTLE_BIG, i)) {
          const strong = i % 8 === 0;
          drum(c, out, t, strong ? 0.155 : 0.105, strong ? 92 : 112, strong ? 0.36 : 0.24);
        }
        tick(c, out, t, (i % 2 === 0) ? 0.042 : 0.026, 2900, 0.05);
        if (i === 0 || i === 16) drum(c, out, t, 0.11, 66, 0.55);
        const m = findMel(BATTLE_MEL, i);
        if (m) horn(c, out, t, n(m[1]), m[2] * 0.14 * 0.95, 0.085);
      }
    },
    boss: {
      label: '보스전', step: 0.17, len: 32, gain: 1.5,
      play: function (c, out, t, i) {
        const n = k => midi(BOSS_S[k]);
        const k = BOSS_OST[i % 16];
        stab(c, out, t, n(k), 0.13, (i % 4 === 0) ? 0.095 : 0.065);
        if (hasStep(BOSS_BIG, i)) {
          const strong = (i === 0 || i === 16);
          drum(c, out, t, strong ? 0.175 : 0.12, strong ? 68 : 82, strong ? 0.55 : 0.34);
        }
        if (i % 4 === 2) tick(c, out, t, 0.045, 1700, 0.06);
        if (i % 2 === 0) tick(c, out, t, 0.022, 5200, 0.04);
        const m = findMel(BOSS_MEL, i);
        if (m) horn(c, out, t, n(m[1]), m[2] * 0.17 * 0.95, 0.09);
      }
    }
  };

  /* ============================================================
     컨텍스트 · 버스 · 스케줄러
     ============================================================ */
  function compressor(c) {
    const k = c.createDynamicsCompressor();
    k.threshold.value = -16; k.knee.value = 18; k.ratio.value = 8; k.attack.value = 0.004; k.release.value = 0.25;
    return k;
  }

  function init() {
    if (ctx || !AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = MASTER;
      comp = compressor(ctx);
      master.connect(comp); comp.connect(ctx.destination);
      bgmBus = ctx.createGain(); bgmBus.gain.value = bgmMuted ? 0.0001 : 1; bgmBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.gain.value = sfxMuted ? 0 : 1; sfxBus.connect(master);
      timer = setInterval(schedule, TICK_MS);
    } catch (e) { ctx = null; }
  }

  function startTheme(name) {
    const def = THEMES[name]; if (!def || !ctx) return;
    const now = ctx.currentTime;
    if (cur) {
      const prev = cur.gain;
      try {
        const gv = Math.max(0.0001, prev.gain.value || 1);
        prev.gain.cancelScheduledValues(now);
        prev.gain.setValueAtTime(gv, now);
        prev.gain.linearRampToValueAtTime(0.0001, now + FADE);
      } catch (e) { }
      old.push({ gain: prev, endAt: now + FADE + 1.2 });
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(def.gain || 1, now + FADE);
    g.connect(bgmBus);
    cur = { name: name, def: def, gain: g, step: 0, nextTime: now + 0.06 };
  }

  function schedule() {
    if (!ctx) return;
    const now = ctx.currentTime;
    if (cur) {
      if (cur.nextTime < now - 0.6) cur.nextTime = now + 0.05; // 탭이 멈춰 있다 돌아왔을 때 몰아치지 않게
      let guard = 0;
      while (cur.nextTime < now + LOOKAHEAD && guard++ < 16) {
        const t = cur.nextTime, i = cur.step % cur.def.len;
        try { cur.def.play(ctx, cur.gain, t, i); } catch (e) { }
        cur.step++; cur.nextTime += cur.def.step;
      }
    }
    if (old.length) {
      for (let k = old.length - 1; k >= 0; k--) {
        if (now > old[k].endAt) { try { old[k].gain.disconnect(); } catch (e) { } old.splice(k, 1); }
      }
    }
  }

  function ensure() {
    if (!AC) return null;
    if (!ctx) init();
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { } }
    if (ctx && !cur) startTheme(pending);
    return ctx;
  }

  function applyBgmMute() {
    if (!ctx || !bgmBus) return;
    const now = ctx.currentTime;
    try {
      bgmBus.gain.cancelScheduledValues(now);
      bgmBus.gain.setValueAtTime(Math.max(0.0001, bgmBus.gain.value), now);
      bgmBus.gain.linearRampToValueAtTime(bgmMuted ? 0.0001 : 1, now + 0.09);
    } catch (e) { }
  }

  /* 현재 화면/지역/전투 상태에서 테마 자동 결정 */
  function sync() {
    if (!DS.ui) return;
    const scr = DS.ui.screen;
    let want;
    if (scr === 'field' || scr === 'village') {
      const g = DS.g; const node = (g && DS.NODE && DS.NODE[g.node]) || null;
      const reg = node ? node.region : 'joseon';
      want = reg === 'japan' ? 'japan' : reg === 'china' ? 'china' : 'joseon';
    } else if (scr === 'battle') {
      const S = DS.battle && DS.battle.S;
      want = (S && (S.bossDef || S.bossId)) ? 'boss' : 'battle';
    } else {
      want = 'world';
    }
    if (want !== pending) pending = want;
    if (ctx && (!cur || cur.name !== want)) startTheme(want);
  }

  /* 버튼 표시 갱신 (🔊 / 🔇) */
  function updateButtons() {
    try {
      const els = document.querySelectorAll('[data-bgm-btn]');
      for (let k = 0; k < els.length; k++) {
        const b = els[k];
        b.textContent = bgmMuted ? '🔇' : '🔊';
        b.setAttribute('aria-label', bgmMuted ? 'BGM 켜기' : 'BGM 음소거');
        b.setAttribute('title', bgmMuted ? 'BGM 켜기' : 'BGM 끄기');
        if (b.classList) b.classList.toggle('off', bgmMuted);
      }
    } catch (e) { }
  }

  function renderOffline(name, seconds) {
    return new Promise(function (resolve) {
      const def = THEMES[name];
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!def) { resolve({ name: name, error: 'unknown theme' }); return; }
      if (!OAC) { resolve({ name: name, error: 'no OfflineAudioContext' }); return; }
      try {
        const sr = 44100, secs = seconds || 10;
        const oc = new OAC(2, Math.ceil(sr * secs), sr);
        const m = oc.createGain(); m.gain.value = MASTER;
        const c = compressor(oc);
        m.connect(c); c.connect(oc.destination);
        const bus = oc.createGain(); bus.gain.value = def.gain || 1; bus.connect(m);
        let t = 0.05, i = 0;
        while (t < secs) { def.play(oc, bus, t, i % def.len); i++; t += def.step; }
        oc.startRendering().then(function (buf) {
          let peak = 0, sum = 0, n = 0, clip = 0;
          for (let ch = 0; ch < buf.numberOfChannels; ch++) {
            const d = buf.getChannelData(ch);
            for (let k = 0; k < d.length; k++) { const v = d[k], a = v < 0 ? -v : v; if (a > peak) peak = a; if (a >= 0.999) clip++; sum += v * v; n++; }
          }
          resolve({ name: name, seconds: secs, peak: Math.round(peak * 1000) / 1000, rms: Math.round(Math.sqrt(sum / Math.max(1, n)) * 1000) / 1000, clipped: clip });
        }).catch(function (e) { resolve({ name: name, error: String(e) }); });
      } catch (e) { resolve({ name: name, error: String(e) }); }
    });
  }

  /* ============================================================
     효과음 (기존 단음 안내음 — BGM 위에 얹히는 짧은 SFX)
     ============================================================ */
  const NOTES = {
    click: [420, 520], trade: [620, 780], coin: [880, 1120], equip: [500, 660, 820], levelup: [523, 659, 784, 1047],
    hit: [180, 120], skill: [520, 760, 980], heal: [660, 880], win: [392, 523, 659, 784], lose: [330, 262, 196],
    travel: [294, 392, 494], boss: [110, 92, 138], error: [200, 160], open: [440, 560],
    encounter: [233, 175, 131, 98], flee: [392, 523, 659]
  };
  function playSfx(kind) {
    if (sfxMuted) return;
    const a = ensure(); if (!a || !sfxBus) return;
    const notes = NOTES[kind] || NOTES.click;
    const now = a.currentTime;
    notes.forEach((f, i) => {
      const t = now + i * 0.075;
      const o = a.createOscillator(), g = a.createGain();
      o.type = (kind === 'boss' || kind === 'hit' || kind === 'lose' || kind === 'encounter') ? 'triangle' : kind === 'trade' || kind === 'coin' ? 'square' : 'sine';
      o.frequency.value = f;
      const vol = kind === 'trade' || kind === 'coin' ? 0.028 : 0.05;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.2);
    });
  }

  DS.sfx = function (kind) { try { playSfx(kind); } catch (e) { } };
  DS.setSound = function (on) {
    sfxMuted = !on;
    if (ctx && sfxBus) { try { sfxBus.gain.value = sfxMuted ? 0 : 1; } catch (e) { } }
    if (on) ensure();
  };
  DS.isSoundOn = function () { return !sfxMuted; };

  /* ---------- 공개 API ---------- */
  DS.bgm = {
    themes: Object.keys(THEMES),
    themeInfo: function () { return Object.keys(THEMES).map(k => ({ id: k, label: THEMES[k].label, step: THEMES[k].step, len: THEMES[k].len })); },
    setTheme: function (name) { if (!THEMES[name]) return; pending = name; if (ctx && (!cur || cur.name !== name)) startTheme(name); },
    theme: function () { return cur ? cur.name : pending; },
    playing: function () { return !!cur; },
    isMuted: function () { return bgmMuted; },
    setMuted: function (m) { bgmMuted = !!m; try { localStorage.setItem(MUTE_KEY, bgmMuted ? '1' : '0'); } catch (e) { } applyBgmMute(); updateButtons(); return !bgmMuted; },
    toggle: function () { ensure(); bgmMuted = !bgmMuted; try { localStorage.setItem(MUTE_KEY, bgmMuted ? '1' : '0'); } catch (e) { } applyBgmMute(); updateButtons(); return !bgmMuted; },
    ensure: ensure,
    sync: sync,
    state: function () { return { ctx: ctx ? ctx.state : 'none', theme: cur ? cur.name : pending, muted: bgmMuted, sfxMuted: sfxMuted, currentTime: ctx ? Math.round(ctx.currentTime * 100) / 100 : 0 }; },
    renderOffline: renderOffline,
    _themes: THEMES
  };

  /* ---------- 첫 사용자 제스처에서 자동 재생 활성화 ---------- */
  const unlock = function () { ensure(); };
  ['pointerdown', 'click', 'keydown', 'touchstart'].forEach(function (ev) {
    document.addEventListener(ev, unlock, { passive: true });
  });
  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    try { if (document.hidden) ctx.suspend(); else ctx.resume(); } catch (e) { }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateButtons);
  else updateButtons();
})();
