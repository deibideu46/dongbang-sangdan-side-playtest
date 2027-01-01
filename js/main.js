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
    const txt = '이동 중 · ' + route + ' · 남은 ' + remain.toFixed(1) + '초';
    let danger = '';
    if (!g.encounter && DS.world.nearbyPatrol) { const np = DS.world.nearbyPatrol(); if (np) danger = ' · ⚠ 적군 근접'; }
    if (g.encounter) danger = ' · ⚠ 적군 조우!';
    const full = txt + danger;
    if (full !== bannerKey) { bannerKey = full; const t = document.getElementById('travelTxt'); if (t) t.textContent = full; }
    el.classList.remove('hidden');
  }

  function loop(t) {
    const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t;
    try {
      if (DS.bgm && DS.bgm.sync) DS.bgm.sync();
      if (DS.ui && DS.ui.screen === 'world') {
        DS.world.tick(dt);
        DS.world.draw();
        updateTravelUi();
      }
      if (DS.ui && DS.ui.screen === 'field' && DS.field && DS.field.ready) {
        DS.field.tick(dt);
        DS.field.draw();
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
