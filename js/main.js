'use strict';
/* ============================================================
   동방상단 — 부트 & 메인 루프
   ============================================================ */
(function () {
  const DS = window.DS;
  let last = performance.now(), marketAcc = 0, prodAcc = 0, bannerKey = '';

  function updateTravelUi() {
    const g = DS.g, el = document.getElementById('travelBanner'); if (!el) return;
    if (!g || !g.travel) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); bannerKey = ''; return; }
    const tr = g.travel, dest = DS.NODE[tr.to], cur = DS.NODE[g.node];
    const remain = Math.max(0, tr.total - tr.elapsed);
    const st = tr.steps[tr.idx];
    const route = st ? DS.NODE[st.from].name + ' → ' + DS.NODE[st.to].name : '';
    const key = tr.to + '|' + tr.idx + '|' + remain.toFixed(1);
    if (key !== bannerKey) {
      bannerKey = key;
      el.innerHTML = '<span>이동 중 · ' + route + ' · 남은 ' + remain.toFixed(1) + '초</span><button class="btn sm jade" data-act="travel-skip" style="min-height:28px;padding:2px 9px">즉시 도착</button>';
    }
    el.classList.remove('hidden');
  }

  function loop(t) {
    const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t;
    try {
      if (DS.ui && DS.ui.screen === 'world') {
        DS.world.tick(dt);
        DS.world.draw();
        updateTravelUi();
      }
      if (DS.battle && DS.battle.active) DS.battle.frame(t);
      const g = DS.g;
      if (g && DS.ui.screen !== 'battle' && DS.ui.screen !== 'title') {
        prodAcc += dt; marketAcc += dt;
        if (prodAcc >= 1) { prodAcc = 0; if (!document.hidden) DS.tickProduction(g, Date.now()); }
        if (marketAcc >= 0.5) { marketAcc = 0; DS.tickMarket(g, 0.5); }
        if (Date.now() - (DS.ui.lastAuto || 0) > 15000 && !g.travel) {
          DS.ui.saveAuto();
          DS.ui.updateTopbar();
        }
      }
    } catch (e) { console.error(e); }
    requestAnimationFrame(loop);
  }

  function boot() {
    DS.ui.initCanvas();
    DS.ui.showScreen('title');
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && DS.g) { DS.tickProduction(DS.g, Date.now()); DS.saveToStorage(DS.g, 'auto'); }
    });
    window.addEventListener('beforeunload', function () { if (DS.g && !DS.g.travel) DS.saveToStorage(DS.g, 'auto'); });
    requestAnimationFrame(loop);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
