'use strict';
/* ============================================================
   동방상단 — 동아시아 월드맵 (조선·일본·중국) + 실시간 적군 조우
   ============================================================ */
(function () {
  const DS = window.DS;
  const IMG_W = 1344, IMG_H = 756;
  const W = DS.world = {
    canvas: null, ctx: null, img: null, imgReady: false,
    cw: 0, ch: 0, dpr: 1, base: 1,
    cam: { x: 672, y: 378, z: 1 },
    selected: null,
    pointers: new Map(), drag: null, pinch: null,
    time: 0, anim: 0,
    onSelect: null, onArrive: null, onTick: null,
    initialized: false,
    lastW: 0, lastH: 0,
    patrols: [], patrolReady: false, iconImg: {},
    encFx: 0,
    // v6: 드래그/탭 분리 + 한 화면 fit
    suppressUntil: 0,
    stats: { taps: 0, drags: 0, suppressed: 0, selects: 0, panPx: 0 }
  };

  function img() { return DS.g ? DS.g : null; }

  const IMGC = {};
  function imcache(src) { if (!IMGC[src]) { const i = new Image(); i.src = src; IMGC[src] = i; } return IMGC[src]; }
  function ready(im) { return im && im.complete && im.naturalWidth > 0; }

  W.init = function (canvas) {
    W.canvas = canvas; W.ctx = canvas.getContext('2d');
    W.img = new Image(); W.img.onload = function () { W.imgReady = true; }; W.img.src = 'img/map.jpg';
    W.iconImg.cart = imcache('img/sprites/icon_cart.webp');
    W.iconImg.ship = imcache('img/sprites/icon_ship.webp');
    initPatrols();
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', function (e) { onUp(e, false); });
    canvas.addEventListener('pointercancel', function (e) { onUp(e, true); });
    canvas.addEventListener('lostpointercapture', function (e) { if (W.drag && W.drag.id === e.pointerId) onUp(e, true); });
    window.addEventListener('blur', function () { W.pointers.clear(); W.drag = null; W.pinch = null; W.suppressUntil = performance.now() + 180; });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoomAt((e.clientX - r.left), (e.clientY - r.top), e.deltaY < 0 ? 1.15 : 1 / 1.15);
    }, { passive: false });
    window.addEventListener('resize', function () { if (visible()) W.resize(); });
  };

  function visible() { return document.getElementById('scr-world').classList.contains('active'); }

  W.resize = function () {
    if (!W.canvas) return;
    const wrap = W.canvas.parentElement;
    const cw = wrap.clientWidth, ch = wrap.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W.cw = cw; W.ch = ch; W.dpr = dpr;
    W.canvas.width = Math.round(cw * dpr); W.canvas.height = Math.round(ch * dpr);
    W.base = Math.min(cw / IMG_W, ch / IMG_H);
    W.lastW = cw; W.lastH = ch;
    // v6: 화면 크기가 바뀌어도 확대를 덮어쓰지 않고 현재 배율을 유지한 채 범위만 보정
    clampCam();
  };

  // v6: 세계지도 한 화면 fit — 17개 거점 전체가 화면 안에 들어온다
  W.fitWorld = function () { W.cam.z = 1; W.cam.x = IMG_W / 2; W.cam.y = IMG_H / 2; clampCam(); };
  W.ensureView = function () {
    W.resize();
    if (!W.initialized) {
      W.initialized = true;
      const g = img(); if (g) W.selected = g.node;
      W.fitWorld();
    }
  };
  function centerOn(nodeId) {
    const n = DS.NODE[nodeId]; if (!n) return;
    W.cam.x = n.x; W.cam.y = n.y; clampCam();
  }
  W.centerOn = centerOn;
  W.resetView = function () { W.fitWorld(); };

  function scale() { return W.base * W.cam.z; }
  function clampCam() {
    const s = scale(); if (!s) return;
    const halfW = W.cw / (2 * s), halfH = W.ch / (2 * s);
    if (halfW * 2 >= IMG_W) W.cam.x = IMG_W / 2; else W.cam.x = DS.clamp(W.cam.x, halfW, IMG_W - halfW);
    if (halfH * 2 >= IMG_H) W.cam.y = IMG_H / 2; else W.cam.y = DS.clamp(W.cam.y, halfH, IMG_H - halfH);
    W.cam.z = DS.clamp(W.cam.z, 1, 3.2);
  }
  function w2s(x, y) { const s = scale(); return { x: (x - W.cam.x) * s + W.cw / 2, y: (y - W.cam.y) * s + W.ch / 2 }; }
  function s2w(x, y) { const s = scale(); return { x: (x - W.cw / 2) / s + W.cam.x, y: (y - W.ch / 2) / s + W.cam.y }; }
  function hitNode(sx, sy) {
    const rad = Math.max(24, Math.min(34, 15 * Math.max(1, W.cam.z * 0.9)));
    let best = null, bd = rad;
    for (const n of DS.NODES) {
      const p = w2s(n.x, n.y), d = Math.hypot(p.x - sx, p.y - sy);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  function onDown(e) {
    if (!W.canvas) return;
    if (e.button != null && e.button !== 0) return;
    try { W.canvas.setPointerCapture && W.canvas.setPointerCapture(e.pointerId); } catch (err) { }
    const r = W.canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    W.pointers.set(e.pointerId, { x: sx, y: sy });
    if (W.pointers.size === 2) {
      const pts = [...W.pointers.values()];
      W.pinch = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), z: W.cam.z };
      W.drag = null;
      W.suppressUntil = performance.now() + 180;
      return;
    }
    if (W.pointers.size > 1) return;
    W.drag = { id: e.pointerId, sx, sy, camX: W.cam.x, camY: W.cam.y, moved: false, t: e.pointerType || 'mouse', node: hitNode(sx, sy) };
  }
  function onMove(e) {
    if (!W.pointers.has(e.pointerId)) return;
    const r = W.canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    W.pointers.set(e.pointerId, { x: sx, y: sy });
    if (W.pointers.size === 2 && W.pinch) {
      const pts = [...W.pointers.values()];
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (W.pinch.dist > 10) { W.cam.z = DS.clamp(W.pinch.z * (d / W.pinch.dist), 1, 3.2); clampCam(); }
      return;
    }
    const dr = W.drag; if (!dr || dr.id !== e.pointerId) return;
    const dx = sx - dr.sx, dy = sy - dr.sy;
    if (!dr.moved) {
      const th = dr.t === 'touch' ? 12 : 10;
      if (Math.hypot(dx, dy) > th) { dr.moved = true; W.stats.drags++; } else return;
    }
    if (dr.moved) {
      const s = scale();
      W.cam.x = dr.camX - dx / s; W.cam.y = dr.camY - dy / s;
      W.stats.panPx = Math.round(Math.hypot(dx, dy));
      clampCam();
    }
  }
  function onUp(e, cancelled) {
    W.pointers.delete(e.pointerId);
    if (W.pointers.size < 2) W.pinch = null;
    const dr = W.drag; if (!dr || dr.id !== e.pointerId) return;
    W.drag = null;
    try { if (W.canvas.hasPointerCapture && W.canvas.hasPointerCapture(e.pointerId)) W.canvas.releasePointerCapture(e.pointerId); } catch (err) { }
    if (cancelled || dr.moved) {
      // 드래그(팬)였으면 도시 선택·출발을 절대 실행하지 않는다
      W.suppressUntil = performance.now() + 180;
      if (cancelled) W.stats.suppressed++;
      return;
    }
    if (performance.now() < W.suppressUntil) { W.stats.suppressed++; return; }
    W.stats.taps++;
    if (dr.node) {
      W.select(dr.node.id);
    } else {
      W.selected = null;
      if (W.onSelect) W.onSelect(null);
    }
  }
  W.select = function (id) {
    W.selected = id; W.stats.selects++;
    if (W.onSelect) W.onSelect(id);
  };
  function zoomAt(sx, sy, factor) {
    const before = s2w(sx, sy);
    W.cam.z = DS.clamp(W.cam.z * factor, 1, 3.2);
    const s = scale();
    W.cam.x = before.x - (sx - W.cw / 2) / s;
    W.cam.y = before.y - (sy - W.ch / 2) / s;
    clampCam();
  }
  W.zoomBy = function (f) {
    zoomAt(W.cw / 2, W.ch / 2, f);
  };

  /* ---------- 적군 순찰대 ---------- */
  function patrolEdge(def) {
    for (const e of DS.EDGES) {
      if ((e.a === def.a && e.b === def.b) || (e.a === def.b && e.b === def.a)) return e;
    }
    return null;
  }
  function initPatrols() {
    W.patrols = (DS.PATROLS || []).map(function (def, idx) {
      const edge = patrolEdge(def);
      const r = {
        def: def, edge: edge, len: edge ? DS.routeLength(edge) : 1,
        phi: def.phase == null ? 0.5 : def.phase,
        dir: (idx % 2) ? 1 : -1,
        x: 0, y: 0, dazeUntil: 0, respawnAt: 0, near: false
      };
      updatePatrolPos(r);
      return r;
    });
    W.patrolReady = true;
  }
  function updatePatrolPos(r) {
    const d = r.def, e = r.edge; if (!e) return;
    const lo = d.lo == null ? 0.2 : d.lo, hi = d.hi == null ? 0.8 : d.hi;
    const t = lo + (hi - lo) * DS.clamp(r.phi, 0, 1);
    const p = DS.edgePoint(e, t, e.a);
    // 살아 움직이는 느낌의 좌우 흔들림
    const A = DS.NODE[e.a], Bn = DS.NODE[e.b];
    const dx = Bn.x - A.x, dy = Bn.y - A.y, dd = Math.hypot(dx, dy) || 1;
    const wob = Math.sin(W.time * 1.7 + e.i * 1.3 + (d.lv || 1) * 0.7) * 4.5;
    r.x = p.x - dy / dd * wob; r.y = p.y + dx / dd * wob;
  }
  function updatePatrols(dt) {
    if (!W.patrolReady) initPatrols();
    for (const r of W.patrols) {
      if (!r.edge) continue;
      if (r.respawnAt && W.time < r.respawnAt) continue;
      if (r.dazeUntil && W.time < r.dazeUntil) { updatePatrolPos(r); continue; }
      const d = r.def, e = r.edge;
      const lo = d.lo == null ? 0.2 : d.lo, hi = d.hi == null ? 0.8 : d.hi;
      const span = Math.max(1, r.len * (hi - lo));
      r.phi += r.dir * (d.speed || 15) * dt / span;
      if (r.phi >= 1) { r.phi = 1; r.dir = -1; }
      else if (r.phi <= 0) { r.phi = 0; r.dir = 1; }
      updatePatrolPos(r);
    }
  }
  function patrolSrc(def) {
    if (def.bossId) return 'img/sprites/boss_' + def.bossId.replace(/^b_/, '') + '.webp';
    return 'img/sprites/enemy_' + def.kind + '.webp';
  }
  W.nearbyPatrol = function () {
    const g = img(); if (!g || !g.travel || g.encounter) return null;
    const pos = W.heroPos(); if (!pos) return null;
    const st = g.travel.steps[g.travel.idx]; if (!st) return null;
    const E = DS.ENCOUNTER;
    let best = null, bd = E.alertR * 2.4;
    for (const r of W.patrols) {
      if (!r.edge || r.edge.i !== st.edgeIdx) continue;
      if (r.respawnAt && W.time < r.respawnAt) continue;
      if (r.dazeUntil && W.time < r.dazeUntil) continue;
      const d = Math.hypot(r.x - pos.x, r.y - pos.y);
      if (d < bd) { bd = d; best = r; }
    }
    return best ? { def: best.def, dist: bd } : null;
  };

  /* ---------- 이동 ---------- */
  W.travelPlan = function (destId) {
    const g = img(); if (!g || g.travel) return null;
    const edges = DS.findPath(g.node, destId);
    if (!edges) return null;
    const info = DS.pathCost(edges);
    return { edges, info, same: destId === g.node };
  };
  W.startTravel = function (destId) {
    const g = img(); if (!g) return { ok: false, msg: '게임이 없습니다.' };
    if (g.travel) return { ok: false, msg: '이미 이동 중입니다.' };
    if (destId === g.node) return { ok: false, msg: '현재 위치입니다.' };
    if (g.encounter) return { ok: false, msg: '조우를 처리한 뒤 출발하세요.' };
    const edges = DS.findPath(g.node, destId);
    if (!edges) return { ok: false, msg: '연결된 길이 없습니다.' };
    const info = DS.pathCost(edges);
    if (g.gold < info.cost) return { ok: false, msg: '이동 경비가 부족합니다. (' + info.cost + '전 필요)' };
    g.gold -= info.cost;
    const steps = edges.map(e => {
      const r = DS.routeInfo(e.edge, e.from);
      return { edgeIdx: e.edge.i, from: e.from, to: e.to, li: r.li, dur: Math.max(1.3, Math.min(2.6, r.li / 130)) };
    });
    g.travel = { to: destId, steps, idx: 0, t: 0, elapsed: 0, total: steps.reduce((a, s) => a + s.dur, 0), rolls: {} };
    g.stats.travelCount++;
    g.stats.distance += info.li;
    W.selected = destId;
    // 이동 중에는 카메라가 상단을 따라가며 주변을 비춘다
    if (W.cam.z < 1.55) {
      W.cam.z = 1.6;
      const p0 = DS.NODE[g.node];
      W.cam.x = p0.x; W.cam.y = p0.y;
      clampCam();
    }
    DS.sfx('travel');
    return { ok: true, msg: DS.NODE[destId].name + '으로 출발! (' + DS.fmt(info.cost) + '전 · ' + info.minutes + '분)' };
  };
  W.skipTravel = function () {
    const g = img(); if (!g || !g.travel) return;
    finishTravel();
  };
  function finishTravel() {
    const g = img(), tr = g.travel; if (!tr) return;
    const dest = tr.to;
    g.travel = null;
    g.encounter = null;
    g.node = dest;
    const isNew = !g.visited.includes(dest);
    if (isNew) g.visited.push(dest);
    W.selected = dest;
    if (W.cam.z > 1.2) centerOn(dest);
    DS.sfx('open');
    if (W.onArrive) W.onArrive(dest, isNew);
  }
  W.tick = function (dt) {
    W.time += dt; W.anim += dt;
    const g = img(); if (!g) return;
    updatePatrols(dt);
    if (g.encounter) {
      // 조우 연출 중: 이동을 그 지점에 정지시키고 카메라만 조우 지점으로 줌인
      const zx = g.encounter.x, zy = g.encounter.y;
      const ez = Math.max(W.cam.z, 1.8);
      const k = Math.min(1, dt * 5.5);
      W.cam.z += (ez - W.cam.z) * k;
      W.cam.x += (zx - W.cam.x) * k;
      W.cam.y += (zy - W.cam.y) * k;
      clampCam();
      return;
    }
    if (g.travel) {
      const tr = g.travel;
      if ((g.encounterCd || 0) > 0) g.encounterCd = Math.max(0, g.encounterCd - dt);
      tr.elapsed += dt;
      tr.t += dt;
      while (tr.idx < tr.steps.length && tr.t >= tr.steps[tr.idx].dur) {
        tr.t -= tr.steps[tr.idx].dur;
        tr.idx++;
        if (tr.idx >= tr.steps.length) { finishTravel(); return; }
      }
      if (W.cam.z > 1.25) {
        const pos = W.heroPos();
        W.cam.x += (pos.x - W.cam.x) * Math.min(1, dt * 2.6);
        W.cam.y += (pos.y - W.cam.y) * Math.min(1, dt * 2.6);
        clampCam();
      }
      checkEncounter();
    } else {
      for (const r of W.patrols) r.near = false;
    }
  };
  W.heroPos = function () {
    const g = img(); if (!g) return null;
    if (!g.travel) return { x: DS.NODE[g.node].x, y: DS.NODE[g.node].y, mode: 'land' };
    const tr = g.travel, st = tr.steps[tr.idx], edge = DS.EDGES[st.edgeIdx];
    const p = DS.edgePoint(edge, DS.clamp(tr.t / st.dur, 0, 1), st.from);
    return { x: p.x, y: p.y, mode: edge.type, edge, from: st.from, to: st.to };
  };

  function checkEncounter() {
    const g = img(); if (!g || !g.travel || g.encounter) return;
    if ((g.encounterCd || 0) > 0) return;
    const E = DS.ENCOUNTER, tr = g.travel;
    const st = tr.steps[tr.idx]; if (!st) return;
    if (tr.t < E.graceLeg || tr.t > st.dur - E.graceEnd) return;
    const pos = W.heroPos(); if (!pos) return;
    for (const r of W.patrols) {
      if (!r.edge) continue;
      // 현재 지나는 노선 위의 순찰대만 조우 판정 (인접 노선의 순찰대는 해당 노선에서 만난다)
      if (r.edge.i !== st.edgeIdx) { r.near = false; continue; }
      if (r.respawnAt && W.time < r.respawnAt) continue;
      if (r.dazeUntil && W.time < r.dazeUntil) continue;
      const d = Math.hypot(r.x - pos.x, r.y - pos.y);
      r.near = d < E.alertR * 2.0;
      if (d > E.alertR) continue;
      // 구간 도착 직전/출발 직후에는 조우하지 않음 — 단, 보스 순찰대는 예외 없음
      const legKey = tr.idx + ':' + r.def.id;
      tr.rolls = tr.rolls || {};
      if (tr.rolls[legKey]) continue;
      tr.rolls[legKey] = true;
      let ch = r.def.bossId ? E.bossChance : (r.def.elite ? E.eliteChance : E.meetChance);
      if (!r.def.bossId) {
        ch += (g.hero.lv - r.def.lv) * 0.02;
        if (g.hero.lv >= r.def.lv + 6) ch -= 0.16;
      }
      ch = DS.clamp(ch, 0.3, 1);
      if (Math.random() <= ch) { W.startEncounter(r); return; }
      DS.ui.toast('위험 구간 통과 — ' + r.def.name + '의 눈을 피했습니다.', 1700);
    }
  }

  W.startEncounter = function (r) {
    const g = img(); if (!g || !g.travel || g.encounter || !r) return null;
    const tr = g.travel, st = tr.steps[tr.idx], edge = DS.EDGES[st.edgeIdx];
    const pos = W.heroPos();
    let near = DS.NODE[st.from], nd = 1e9;
    for (const n of DS.NODES) { const dd = Math.hypot(n.x - pos.x, n.y - pos.y); if (dd < nd) { nd = dd; near = n; } }
    const d = r.def;
    g.encounter = {
      pid: d.id, kind: d.kind, name: d.name, lv: d.lv, count: d.count || 3, elite: !!d.elite,
      bossId: d.bossId || null, region: d.region, mode: edge.type, edgeIdx: edge.i,
      from: st.from, to: st.to, nodeId: near.id, x: Math.round(pos.x), y: Math.round(pos.y),
      progress: { idx: tr.idx, t: Math.round(tr.t * 1000) / 1000, elapsed: Math.round(tr.elapsed * 1000) / 1000 },
      at: Date.now(), state: 'intro'
    };
    DS.sfx && DS.sfx('encounter');
    if (DS.ui && DS.ui.showEncounter) DS.ui.showEncounter(g.encounter);
    return g.encounter;
  };
  // 테스트/스크린샷용: 특정 순찰대를 즉시 조우
  W.debugStartEncounter = function (pid) {
    const g = img(); if (!g || !g.travel) return null;
    const r = W.patrols.find(p => p.def.id === pid) || W.patrols[0];
    if (!r) return null;
    const tr = g.travel, st = tr.steps[tr.idx];
    // 해당 순찰대가 현재 구간 위에 있도록 위치를 맞춘다
    const edge = DS.EDGES[st.edgeIdx];
    if (r.edge === edge) {
      const t = DS.clamp(tr.t / st.dur, 0.2, 0.8);
      r.phi = DS.clamp((t - r.def.lo) / Math.max(0.01, r.def.hi - r.def.lo), 0, 1);
      updatePatrolPos(r);
      r.x = pos_at(edge, tr.t / st.dur, st.from).x; r.y = pos_at(edge, tr.t / st.dur, st.from).y;
    } else {
      r.edge = edge; r.len = DS.routeLength(edge);
      r.x = pos_at(edge, 0.5, st.from).x; r.y = pos_at(edge, 0.5, st.from).y;
    }
    return W.startEncounter(r);
  };
  function pos_at(edge, t, from) { return DS.edgePoint(edge, t, from); }

  W.onEncounterDefeated = function (pid) {
    const r = W.patrols.find(p => p.def.id === pid); if (!r) return;
    r.respawnAt = W.time + (DS.ENCOUNTER.respawn || 45);
  };
  W.dazePatrol = function (pid) {
    const r = W.patrols.find(p => p.def.id === pid); if (!r) return;
    r.dazeUntil = W.time + (DS.ENCOUNTER.daze || 9);
  };

  /* ---------- 그리기 ---------- */
  function routeTo(ctx, edge, withCurve) {
    const A = DS.NODE[edge.a], Bn = DS.NODE[edge.b];
    ctx.beginPath(); ctx.moveTo(A.x, A.y);
    if (withCurve && edge.cx != null) ctx.quadraticCurveTo(edge.cx, edge.cy, Bn.x, Bn.y); else ctx.lineTo(Bn.x, Bn.y);
  }
  function patrolZonePath(ctx, r) {
    const d = r.def, e = r.edge; if (!e || e.cx == null) return false;
    const lo = d.lo == null ? 0.2 : d.lo, hi = d.hi == null ? 0.8 : d.hi;
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) {
      const t = lo + (hi - lo) * i / 14;
      const p = DS.edgePoint(e, t, e.a);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    return true;
  }
  function drawPatrolZones(ctx, s, g) {
    for (const r of W.patrols) {
      if (!r.edge) continue;
      if (r.respawnAt && W.time < r.respawnAt) continue;
      const dazed = r.dazeUntil && W.time < r.dazeUntil;
      ctx.save();
      ctx.lineCap = 'round';
      if (r.edge.cx == null) {
        // 직선 노선: 부분 선분
        const A = DS.NODE[r.edge.a], Bn = DS.NODE[r.edge.b];
        const lo = r.def.lo == null ? 0.2 : r.def.lo, hi = r.def.hi == null ? 0.8 : r.def.hi;
        ctx.beginPath(); ctx.moveTo(A.x + (Bn.x - A.x) * lo, A.y + (Bn.y - A.y) * lo); ctx.lineTo(A.x + (Bn.x - A.x) * hi, A.y + (Bn.y - A.y) * hi);
      } else {
        patrolZonePath(ctx, r);
      }
      const over = s < W.base * 1.22;
      ctx.globalAlpha = dazed ? 0.2 : (over ? (s < 0.42 ? 0.28 : 0.5) : 1);
      ctx.strokeStyle = r.near ? 'rgba(255, 110, 70, .55)' : 'rgba(222, 82, 52, .30)';
      ctx.lineWidth = (r.near ? 8 : (over ? 3.2 : 5.5)) / s;
      ctx.setLineDash([9 / s, 7 / s]); ctx.lineDashOffset = -(W.time * 16) / s;
      ctx.stroke();
      ctx.restore();
    }
  }
  function drawPatrolSprite(ctx, src, x, y, h, flip, alpha) {
    const im = imcache(src);
    if (!ready(im)) return false;
    const w = h * (im.naturalWidth / im.naturalHeight);
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(im, -w / 2, -h, w, h);
    ctx.restore();
    return true;
  }
  function drawPatrol(ctx, r, g) {
    if (!r.edge) return;
    if (r.respawnAt && W.time < r.respawnAt) return;
    const sc = scale();
    const p = w2s(r.x, r.y);
    if (p.x < -70 || p.y < -90 || p.x > W.cw + 70 || p.y > W.ch + 70) return;
    const E = DS.ENCOUNTER;
    const dazed = r.dazeUntil && W.time < r.dazeUntil;
    const isBoss = !!r.def.bossId;
    const R = E.alertR * sc;
    const near = !!r.near && !dazed;
    const pulse = (W.time % 1.8) / 1.8;
    // v5: 줌아웃(오버뷰)에서는 순찰대(보스 순찰 포함)를 작고 반투명하게 간소화 — 한반도~쓰시마 구간이 깔끔히 읽힌다
    const overview = sc < (W.base || 0.66) * 1.22 && !near;
    ctx.save();
    if (dazed) ctx.globalAlpha = 0.42;
    if (overview) {
      // 초소형 화면(모바일 fit)에서는 순찰대를 작은 점으로만 표시해 거점 이름표와 겹치지 않게
      if (sc < 0.42) {
        ctx.globalAlpha *= isBoss ? 0.9 : 0.62;
        const rr = isBoss ? 4.6 : 2.7;
        ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
        ctx.fillStyle = isBoss ? 'rgba(255,120,70,.95)' : 'rgba(236,104,72,.85)'; ctx.fill();
        if (isBoss) { ctx.strokeStyle = 'rgba(255,196,110,.9)'; ctx.lineWidth = 1.4; ctx.stroke(); }
        ctx.restore(); return;
      }
      const k = DS.clamp((sc - (W.base || 0.66) * 0.72) / ((W.base || 0.66) * 0.5), 0, 1);
      const R2 = R * (isBoss ? 0.85 : 0.62);
      ctx.globalAlpha *= isBoss ? 0.7 : (0.46 + 0.2 * k);
      ctx.beginPath(); ctx.arc(p.x, p.y, R2, 0, Math.PI * 2);
      ctx.fillStyle = isBoss ? 'rgba(190, 44, 30, .12)' : 'rgba(206, 58, 38, .06)'; ctx.fill();
      ctx.strokeStyle = isBoss ? 'rgba(255, 168, 96, .55)' : 'rgba(236, 104, 72, .38)'; ctx.lineWidth = isBoss ? 1.3 : 1; ctx.setLineDash(isBoss ? [] : [3, 3]); ctx.stroke(); ctx.setLineDash([]);
      const H2 = (isBoss ? 27 : 14) + 7 * k;
      const src2 = patrolSrc(r.def);
      ctx.fillStyle = 'rgba(0,0,0,.26)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + H2 * 0.06, H2 * 0.28, H2 * 0.09, 0, 0, 7); ctx.fill();
      drawPatrolSprite(ctx, src2, p.x, p.y, H2, r.dir < 0, isBoss ? 0.9 : 0.8);
      // 작은 Lv 점 배지 (보스는 금테 '보스 Lv.N')
      ctx.font = 'bold 8.5px "Noto Sans KR", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tag = (isBoss ? '보스 ' : '') + 'Lv.' + r.def.lv, tw2 = ctx.measureText(tag).width + 8;
      ctx.beginPath(); roundRect(ctx, p.x - tw2 / 2, p.y - H2 - 11, tw2, 11, 4);
      ctx.fillStyle = isBoss ? 'rgba(58, 22, 14, .82)' : 'rgba(32, 14, 12, .66)'; ctx.fill();
      if (isBoss) { ctx.strokeStyle = 'rgba(255, 191, 110, .8)'; ctx.lineWidth = 1; ctx.stroke(); }
      ctx.fillStyle = isBoss ? '#ffe0ad' : '#ffb9a6'; ctx.fillText(tag, p.x, p.y - H2 - 5.5);
      ctx.restore();
      return;
    }
    // 붉은 경계 원
    ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
    ctx.fillStyle = near ? 'rgba(255, 82, 52, .22)' : (isBoss ? 'rgba(190, 44, 30, .16)' : 'rgba(206, 58, 38, .10)'); ctx.fill();
    ctx.strokeStyle = near ? 'rgba(255, 132, 92, .98)' : (isBoss ? 'rgba(255, 168, 96, .9)' : 'rgba(236, 104, 72, .78)');
    ctx.lineWidth = near ? 2.4 : 1.7;
    ctx.setLineDash([5, 4]); ctx.lineDashOffset = -(W.time * 14); ctx.stroke(); ctx.setLineDash([]);
    if (near || isBoss) {
      ctx.strokeStyle = (isBoss ? 'rgba(255, 196, 110,' : 'rgba(255, 150, 110,') + ((isBoss ? 0.55 : 0.8) - pulse * 0.55) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, R + 4 + pulse * 10, 0, Math.PI * 2); ctx.stroke();
    }
    // 무리 스프라이트 (뒤쪽 쫄병 → 앞쪽 대장)
    const H = R * 2.8 * (isBoss ? 1.3 : 1);
    const src = patrolSrc(r.def);
    const flip = r.dir < 0;
    const cnt = sc < 0.8 ? 1 : Math.min(3, r.def.count || 3);
    const wob = Math.sin(W.time * 3 + r.def.lv) * 1.6;
    // 발밑 그림자
    ctx.fillStyle = 'rgba(0,0,0,.34)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + H * 0.06, H * 0.30, H * 0.10, 0, 0, 7); ctx.fill();
    for (let i = cnt - 1; i >= 1; i--) {
      const side = (i % 2 ? 1 : -1) * Math.ceil(i / 2);
      const fx2 = p.x + side * H * 0.30, fy2 = p.y - Math.abs(side) * H * 0.05 + wob * 0.5;
      ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(fx2, fy2 + H * 0.04, H * 0.19, H * 0.06, 0, 0, 7); ctx.fill();
      drawPatrolSprite(ctx, src, fx2, fy2, H * 0.62, flip, 0.92);
    }
    drawPatrolSprite(ctx, src, p.x, p.y - wob, H, flip, 1);
    // 이름 · 레벨 배지 (축소 시에는 Lv 배지로 간결하게)
    const compact = sc < 0.9 && !isBoss && !near;
    const label = compact ? 'Lv.' + r.def.lv : ((isBoss ? '보스 Lv.' + r.def.lv + ' ' : 'Lv.' + r.def.lv + ' ') + r.def.name);
    ctx.font = 'bold 11px "Noto Sans KR", system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(label).width + 18, bh = 18;
    const lx = p.x - tw / 2, ly = p.y - H - bh - 5;
    ctx.beginPath(); roundRect(ctx, lx, ly, tw, bh, 7);
    ctx.fillStyle = isBoss ? 'rgba(52, 16, 12, .92)' : 'rgba(28, 12, 10, .88)'; ctx.fill();
    ctx.strokeStyle = isBoss ? '#ffbf6e' : (near ? '#ff9a78' : 'rgba(240, 120, 92, .55)'); ctx.lineWidth = isBoss ? 1.6 : 1; ctx.stroke();
    // 붉은 점
    ctx.beginPath(); ctx.arc(lx + 8, ly + bh / 2, 2.6, 0, 7); ctx.fillStyle = dazed ? '#8fa3a0' : '#ff6a4a'; ctx.fill();
    ctx.fillStyle = dazed ? '#c4cfcb' : (isBoss ? '#ffe1ad' : '#ffd9cc');
    ctx.fillText(label, lx + 14, ly + bh / 2 + 0.5);
    // 경고 표시
    if (!dazed && (near || r.def.bossId)) {
      const wy = ly - 11 - pulse * 3;
      ctx.beginPath(); ctx.arc(p.x, wy, 8.5, 0, 7); ctx.fillStyle = '#d8402a'; ctx.fill();
      ctx.strokeStyle = '#ffe0b8'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#fff3d8'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText('!', p.x, wy + 0.5);
    }
    if (dazed) {
      ctx.fillStyle = '#cfe0dc'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('zZ', p.x + R * 0.55, p.y - H - 10);
    }
    ctx.restore();
  }

  function drawTravelMarker(ctx, g) {
    const pos = W.heroPos(); if (!pos) return;
    const p = w2s(pos.x, pos.y);
    const sc = scale();
    const sea = pos.mode === 'sea';
    // 진행 방향
    let dir = { x: 1, y: 0 };
    if (g.travel) {
      const tr = g.travel, st = tr.steps[tr.idx], edge = DS.EDGES[st.edgeIdx];
      const a = DS.edgePoint(edge, DS.clamp(tr.t / st.dur - 0.05, 0, 1), st.from);
      const pa = w2s(a.x, a.y); dir = { x: p.x - pa.x, y: p.y - pa.y };
      const d = Math.hypot(dir.x, dir.y); if (d > 0.01) { dir.x /= d; dir.y /= d; } else dir = { x: 1, y: 0 };
    }
    const bob = Math.sin(W.time * 5) * (sea ? 1.8 : 0.9);
    // 이동 자국(물결/먼지)
    ctx.save();
    if (sea) {
      ctx.strokeStyle = 'rgba(214,242,250,.62)'; ctx.lineWidth = 1.8;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath(); ctx.ellipse(p.x - dir.x * 14 * i, p.y - dir.y * 10 * i + 5, 13 - i * 2.6, 4.2 - i * 0.8, 0, 0, 7); ctx.stroke();
      }
    } else {
      const ph = (W.time * 2.2) % 1;
      for (let i = 0; i < 3; i++) {
        const k = (ph + i / 3) % 1;
        ctx.fillStyle = 'rgba(232, 208, 158, ' + (0.42 * (1 - k)) + ')';
        ctx.beginPath(); ctx.arc(p.x - dir.x * (10 + k * 22), p.y - dir.y * (8 + k * 16) + 6, 3 + k * 4, 0, 7); ctx.fill();
      }
    }
    ctx.restore();
    // 이동 아이콘 (마차 / 판옥선)
    const icon = sea ? W.iconImg.ship : W.iconImg.cart;
    const H = DS.ENCOUNTER.alertR * sc * 2.1;
    let drawn = false;
    if (ready(icon)) {
      const w = H * (icon.naturalWidth / icon.naturalHeight);
      const flip = dir.x < -0.25;
      // 현재 위치 강조 광륜
      const pulse = (W.time % 1.6) / 1.6;
      ctx.save(); ctx.strokeStyle = 'rgba(245, 210, 130,' + (0.85 - pulse * 0.7) + ')'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(p.x, p.y + 2, H * 0.36 + pulse * 9, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,.30)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + H * 0.06, H * 0.34, H * 0.11, 0, 0, 7); ctx.fill();
      const gl = ctx.createRadialGradient(p.x, p.y - H * 0.35, 2, p.x, p.y - H * 0.35, H * 0.85);
      gl.addColorStop(0, 'rgba(255, 228, 156, .34)'); gl.addColorStop(1, 'rgba(255, 228, 156, 0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(p.x, p.y - H * 0.35, H * 0.85, 0, 7); ctx.fill();
      ctx.translate(p.x, p.y + bob * 0.5 + 3);
      if (flip) ctx.scale(-1, 1);
      ctx.drawImage(icon, -w / 2, -H, w, H);
      ctx.restore();
      drawn = true;
    }
    if (!drawn) {
      // 아이콘 로딩 전 간단 표식
      ctx.save(); ctx.fillStyle = '#f1d79a'; ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, 7); ctx.fill(); ctx.restore();
    }
  }
  function drawNode(ctx, n, g) {
    const p = w2s(n.x, n.y);
    if (p.x < -40 || p.y < -40 || p.x > W.cw + 40 || p.y > W.ch + 40) return;
    const k = DS.clamp(scale() / 0.62, 0.55, 1); // v6: 작은 화면(모바일 fit)에서는 거점 마커를 축소해 겹침을 줄인다
    const visited = g.visited.includes(n.id);
    const isSel = W.selected === n.id;
    const isCur = g.node === n.id && !g.travel;
    const reg = DS.REGIONS[n.region];
    const r = (isSel ? 16 : (visited ? 14 : 12)) * k;
    let alpha = visited ? 1 : 0.72;
    if (!isSel && W.selected) alpha *= visited ? 0.8 : 0.62;
    ctx.save(); ctx.globalAlpha = alpha;
    // 현재 위치 맥동
    if (isCur) {
      const pulse = (W.time % 1.6) / 1.6;
      ctx.strokeStyle = 'rgba(245, 210, 130,' + (0.9 - pulse * 0.7) + ')'; ctx.lineWidth = 2.2 * k;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 5 * k + pulse * 13 * k, 0, Math.PI * 2); ctx.stroke();
    }
    if (isSel) {
      ctx.strokeStyle = '#ffe6a6'; ctx.lineWidth = 2.4 * k; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 8 * k, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + r + 3 * k, r * 0.8, 4 * k, 0, 0, 7); ctx.fill();
    // 원형 배지
    ctx.fillStyle = reg.color; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = visited ? '#f3d998' : 'rgba(240,225,190,.5)'; ctx.lineWidth = Math.max(1.2, 2 * k); ctx.stroke();
    // 기와집 글리프
    ctx.fillStyle = visited ? '#fff3d6' : 'rgba(255,243,214,.65)';
    const s = r / 14;
    ctx.beginPath();
    ctx.moveTo(p.x - 8 * s, p.y - 1 * s); ctx.lineTo(p.x, p.y - 8 * s); ctx.lineTo(p.x + 8 * s, p.y - 1 * s);
    ctx.lineTo(p.x + 5 * s, p.y - 1 * s); ctx.lineTo(p.x + 5 * s, p.y + 6 * s); ctx.lineTo(p.x - 5 * s, p.y + 6 * s);
    ctx.lineTo(p.x - 5 * s, p.y - 1 * s); ctx.closePath(); ctx.fill();
    // 수도 표시
    if (n.capital) { ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(p.x, p.y - r - 4 * k, 2.6 * k, 0, 7); ctx.fill(); }
    // 보스 배지
    const boss = DS.NODE_BOSS[n.id];
    if (boss) {
      const cleared = !!g.bossClears[boss.id];
      const bx = p.x + r * 0.82, by = p.y - r * 0.82, br = Math.max(5, 8 * k);
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = cleared ? '#2f7a63' : '#8f2f22'; ctx.fill(); ctx.strokeStyle = cleared ? '#9ff0c8' : '#ffb49e'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold ' + Math.max(7, Math.round(9 * k)) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(cleared ? '✓' : '!', bx, by + 0.5);
    }
    ctx.restore();
  }
  // v6: 거점 이름표 — 화면 좌표에서 서로 겹치지 않게 빈 자리를 골라 배치
  function drawNodeLabels(ctx, g) {
    const sc = scale();
    const k = DS.clamp(sc / 0.62, 0.55, 1);
    const placed = [];
    const markers = DS.NODES.map(n => { const p = w2s(n.x, n.y); const r = (W.selected === n.id ? 16 : (g.visited.includes(n.id) ? 14 : 12)) * k; return { n, x: p.x, y: p.y, r }; });
    function free(r) {
      if (r.x < 1 || r.y < 1 || r.x + r.w > W.cw - 1 || r.y + r.h > W.ch - 1) return false;
      for (const p of placed) if (r.x < p.x + p.w + 1 && r.x + r.w + 1 > p.x && r.y < p.y + p.h + 1 && r.y + r.h + 1 > p.y) return false;
      for (const m of markers) if (r.x < m.x + m.r + 1 && r.x + r.w > m.x - m.r - 1 && r.y < m.y + m.r + 1 && r.y + r.h > m.y - m.r - 1) return false;
      return true;
    }
    for (const m of markers) {
      const n = m.n;
      if (m.x < -40 || m.y < -40 || m.x > W.cw + 40 || m.y > W.ch + 40) continue;
      const isSel = W.selected === n.id;
      const visited = g.visited.includes(n.id);
      ctx.font = (isSel ? 'bold ' : 'bold ') + (isSel ? 12.5 : 11.5) + 'px "Noto Sans KR", system-ui, sans-serif';
      const tw = Math.ceil(ctx.measureText(n.name).width) + 12, th = 17;
      const cands = [
        [m.x - tw / 2, m.y + m.r + 3],            // 아래
        [m.x + m.r + 3, m.y - th / 2],             // 오른쪽
        [m.x - m.r - 3 - tw, m.y - th / 2],        // 왼쪽
        [m.x - tw / 2, m.y - m.r - 3 - th],        // 위
        [m.x - tw / 2, m.y + m.r + th + 5],
        [m.x + m.r + 3, m.y - th - 2],
        [m.x + m.r + 3, m.y + 2],
        [m.x - m.r - 3 - tw, m.y - th - 2],
        [m.x - m.r - 3 - tw, m.y + 2]
      ];
      let bx = cands[0][0], by = cands[0][1], found = false;
      for (const c of cands) {
        const r = { x: c[0], y: c[1], w: tw, h: th };
        if (free(r)) { bx = r.x; by = r.y; found = true; break; }
      }
      if (!found) { bx = DS.clamp(cands[0][0], 2, W.cw - tw - 2); by = DS.clamp(cands[0][1], 2, W.ch - th - 2); }
      placed.push({ x: bx, y: by, w: tw, h: th });
      ctx.save();
      let alpha = visited ? 1 : 0.78;
      if (!isSel && W.selected) alpha *= visited ? 0.86 : 0.7;
      ctx.globalAlpha = alpha;
      ctx.beginPath(); roundRect(ctx, bx, by, tw, th, 6);
      ctx.fillStyle = isSel ? '#f1cf86' : 'rgba(12, 24, 26, .86)'; ctx.fill();
      ctx.strokeStyle = isSel ? '#fff1c9' : 'rgba(243, 217, 152, .38)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = isSel ? '#2a1f0e' : '#f6ead0';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(n.name, bx + tw / 2, by + th / 2 + 0.6);
      ctx.restore();
    }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  W.draw = function () {
    const ctx = W.ctx; if (!ctx || !W.cw) return;
    const g = img();
    ctx.setTransform(W.dpr, 0, 0, W.dpr, 0, 0);
    ctx.clearRect(0, 0, W.cw, W.ch);
    ctx.fillStyle = '#0a1416'; ctx.fillRect(0, 0, W.cw, W.ch);
    if (!W.imgReady) {
      ctx.fillStyle = '#d9c8a0'; ctx.font = '14px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('지도를 펼치는 중…', W.cw / 2, W.ch / 2); return;
    }
    if (!g) return;
    const s = scale();
    // --- 월드 좌표계 ---
    ctx.save();
    ctx.translate(W.cw / 2, W.ch / 2); ctx.scale(s, s); ctx.translate(-W.cam.x, -W.cam.y);
    ctx.drawImage(W.img, 0, 0, IMG_W, IMG_H);
    // 지역 문양 글자
    ctx.save(); ctx.globalAlpha = 0.34; ctx.fillStyle = '#2b2418'; ctx.font = 'italic bold 30px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('朝', 742, 330); ctx.fillText('鮮', 742, 362);
    ctx.fillText('日', 1196, 470); ctx.fillText('本', 1196, 502);
    ctx.fillText('中', 250, 400); ctx.fillText('國', 250, 432);
    ctx.restore();
    // 기본 노선
    for (const e of DS.EDGES) {
      routeTo(ctx, e, true);
      if (e.type === 'sea') {
        ctx.setLineDash([]); ctx.strokeStyle = 'rgba(10,32,46,.55)'; ctx.lineWidth = 4.6 / s; ctx.stroke();
        ctx.setLineDash([8 / s, 6 / s]); ctx.strokeStyle = 'rgba(198,232,244,.9)'; ctx.lineWidth = 2 / s; ctx.stroke();
      } else {
        ctx.setLineDash([]); ctx.strokeStyle = 'rgba(64,42,18,.55)'; ctx.lineWidth = 5 / s; ctx.stroke();
        ctx.strokeStyle = 'rgba(246,222,168,.95)'; ctx.lineWidth = 2.2 / s; ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    // 적군 순찰 위험 구간 표시
    drawPatrolZones(ctx, s, g);
    // 선택 경로 강조
    const destSel = W.selected;
    if (destSel && destSel !== g.node && !g.travel) {
      const edges = DS.findPath(g.node, destSel);
      if (edges) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 205, 96, .95)'; ctx.lineWidth = 6 / s; ctx.lineCap = 'round';
        ctx.setLineDash([12 / s, 9 / s]); ctx.lineDashOffset = -(W.time * 34) / s;
        for (const st of edges) {
          const e = st.edge, A = DS.NODE[e.a], Bn = DS.NODE[e.b];
          const p0 = st.from === e.a ? A : Bn, p2 = st.from === e.a ? Bn : A;
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y);
          if (e.cx != null) ctx.quadraticCurveTo(e.cx, e.cy, p2.x, p2.y);
          else ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    // 이동 중 지나온 길
    if (g.travel) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 214, 120, .95)'; ctx.lineWidth = 5 / s; ctx.lineCap = 'round';
      for (let i = 0; i < g.travel.idx; i++) {
        const st = g.travel.steps[i], e = DS.EDGES[st.edgeIdx];
        const A = DS.NODE[e.a], Bn = DS.NODE[e.b]; const p0 = st.from === e.a ? A : Bn, p2 = st.from === e.a ? Bn : A;
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); if (e.cx != null) ctx.quadraticCurveTo(e.cx, e.cy, p2.x, p2.y); else ctx.lineTo(p2.x, p2.y); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    // --- 화면 좌표계: 적군 순찰대 → 거점 → 거점 이름표 → 이동 마커 ---
    for (const r of W.patrols) drawPatrol(ctx, r, g);
    for (const n of DS.NODES) drawNode(ctx, n, g);
    drawNodeLabels(ctx, g);
    drawTravelMarker(ctx, g);
  };

  // 외부 UI용: 선택된 노드가 없을 때 현재 노드로
  W.ensureSelection = function () { const g = img(); if (!g) return; if (!W.selected) W.selected = g.node; };
})();
