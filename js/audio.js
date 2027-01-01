'use strict';
/* 간단한 WebAudio 효과음 (외부 파일 없이 오프라인 동작) */
(function () {
  const DS = window.DS;
  let ctx = null, muted = false;
  const NOTES = {
    click: [420, 520], trade: [620, 780], coin: [880, 1120], equip: [500, 660, 820], levelup: [523, 659, 784, 1047],
    hit: [180, 120], skill: [520, 760, 980], heal: [660, 880], win: [392, 523, 659, 784], lose: [330, 262, 196],
    travel: [294, 392, 494], boss: [110, 92, 138], error: [200, 160], open: [440, 560],
    encounter: [233, 175, 131, 98], flee: [392, 523, 659]
  };
  function ensure() {
    if (muted) return null;
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }
  function play(kind) {
    const a = ensure(); if (!a) return;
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
      o.connect(g); g.connect(a.destination);
      o.start(t); o.stop(t + 0.2);
    });
  }
  DS.sfx = function (kind) { try { play(kind); } catch (e) { } };
  DS.setSound = function (on) { muted = !on; if (on) ensure(); };
  DS.isSoundOn = function () { return !muted; };
  document.addEventListener('pointerdown', function unlock() { ensure(); document.removeEventListener('pointerdown', unlock); });
})();
