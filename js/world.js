'use strict';
/* ============================================================
   동방상단 — 동아시아 월드맵 (조선·일본·중국)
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
    lastW: 0, lastH: 0
  };

  function img() { return DS.g ? DS.g : null; }

  W.init = function (canvas) {
    W.canvas = canvas; W.ctx = canvas.getContext('2d');
    W.img = new Image(); W.img.onload = function () { W.imgReady = true; }; W.img.src = 'img/map.jpg';
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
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
    if (W.lastW !== cw || W.lastH !== ch) {
      W.lastW = cw; W.lastH = ch;
      // 세로/좁은 화면에서는 현재 거점 중심으로 확대
      if (cw / ch < 1.15) { W.cam.z = Math.max(W.cam.z, 2.0); }
      clampCam();
    }
  };

  W.ensureView = function () {
    W.resize();
    const g = img(); if (!g) return;
    if (!W.initialized) {
      W.initialized = true;
      W.selected = g.node;
      if (W.cw / W.ch < 1.15) { W.cam.z = 2.0; }
      centerOn(g.node);
    }
  };
  function centerOn(nodeId) {
    const n = DS.NODE[nodeId]; if (!n) return;
    W.cam.x = n.x; W.cam.y = n.y; clampCam();
  }
  W.centerOn = centerOn;
  W.resetView = function () {
    const g = img(); if (!g) return;
    if (W.cw / W.ch < 1.15) { W.cam.z = 2.0; centerOn(g.node); }
    else { W.cam.z = 1; W.cam.x = IMG_W / 2; W.cam.y = IMG_H / 2; clampCam(); }
  };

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
    W.canvas.setPointerCapture && W.canvas.setPointerCapture(e.pointerId);
    const r = W.canvas.getBoundingClientRect();
    W.pointers.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
    if (W.pointers.size === 2) {
      const pts = [...W.pointers.values()];
      W.pinch = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), z: W.cam.z };
      W.drag = null;
      return;
    }
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    W.drag = { sx, sy, camX: W.cam.x, camY: W.cam.y, moved: false, node: hitNode(sx, sy) };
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
    if (!W.drag) return;
    const dx = sx - W.drag.sx, dy = sy - W.drag.sy;
    if (!W.drag.moved && Math.hypot(dx, dy) > 7) W.drag.moved = true;
    if (W.drag.moved) {
      const s = scale();
      W.cam.x = W.drag.camX - dx / s; W.cam.y = W.drag.camY - dy / s;
      clampCam();
    }
  }
  function onUp(e) {
    W.pointers.delete(e.pointerId);
    if (W.pointers.size < 2) W.pinch = null;
    if (!W.drag) return;
    const dr = W.drag; W.drag = null;
    if (dr.moved) return;
    if (dr.node) {
      W.select(dr.node.id);
    } else {
      W.selected = null;
      if (W.onSelect) W.onSelect(null);
    }
  }
  W.select = function (id) {
    W.selected = id;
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
    const edges = DS.findPath(g.node, destId);
    if (!edges) return { ok: false, msg: '연결된 길이 없습니다.' };
    const info = DS.pathCost(edges);
    if (g.gold < info.cost) return { ok: false, msg: '이동 경비가 부족합니다. (' + info.cost + '전 필요)' };
    g.gold -= info.cost;
    const steps = edges.map(e => {
      const r = DS.routeInfo(e.edge, e.from);
      return { edgeIdx: e.edge.i, from: e.from, to: e.to, li: r.li, dur: Math.max(1.3, Math.min(2.6, r.li / 130)) };
    });
    g.travel = { to: destId, steps, idx: 0, t: 0, elapsed: 0, total: steps.reduce((a, s) => a + s.dur, 0) };
    g.stats.travelCount++;
    g.stats.distance += info.li;
    W.selected = destId;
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
    if (g.travel) {
      const tr = g.travel;
      tr.elapsed += dt;
      tr.t += dt;
      while (tr.t >= tr.steps[tr.idx].dur) {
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
    }
  };
  W.heroPos = function () {
    const g = img(); if (!g) return null;
    if (!g.travel) return { x: DS.NODE[g.node].x, y: DS.NODE[g.node].y, mode: 'land' };
    const tr = g.travel, st = tr.steps[tr.idx], edge = DS.EDGES[st.edgeIdx];
    const p = DS.edgePoint(edge, DS.clamp(tr.t / st.dur, 0, 1), st.from);
    return { x: p.x, y: p.y, mode: edge.type, edge, from: st.from, to: st.to };
  };

  /* ---------- 그리기 ---------- */
  function routeTo(ctx, edge, withCurve) {
    const A = DS.NODE[edge.a], B = DS.NODE[edge.b];
    ctx.beginPath(); ctx.moveTo(A.x, A.y);
    if (withCurve && edge.cx != null) ctx.quadraticCurveTo(edge.cx, edge.cy, B.x, B.y); else ctx.lineTo(B.x, B.y);
  }
  function drawTravelMarker(ctx, g) {
    const pos = W.heroPos(); if (!pos) return;
    const p = w2s(pos.x, pos.y);
    // 진행 방향
    let dir = { x: 1, y: 0 };
    if (g.travel) {
      const tr = g.travel, st = tr.steps[tr.idx], edge = DS.EDGES[st.edgeIdx];
      const a = DS.edgePoint(edge, DS.clamp(tr.t / st.dur - 0.04, 0, 1), st.from);
      const pa = w2s(a.x, a.y); dir = { x: p.x - pa.x, y: p.y - pa.y };
      const d = Math.hypot(dir.x, dir.y); if (d > 0.01) { dir.x /= d; dir.y /= d; } else dir = { x: 1, y: 0 };
    }
    const bob = Math.sin(W.time * 5) * (pos.mode === 'sea' ? 1.6 : 0.8);
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    const flip = dir.x < -0.15 ? -1 : 1;
    if (pos.mode === 'sea') {
      // 물결 자국
      ctx.strokeStyle = 'rgba(210,240,250,.65)'; ctx.lineWidth = 1.6;
      for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.ellipse(-dir.x * 16 * i, -dir.y * 12 * i + 6, 12 - i * 2.5, 4 - i * 0.8, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.scale(flip * 1.05, 1.05);
      // 돛
      ctx.fillStyle = '#f4e2b8'; ctx.beginPath(); ctx.moveTo(0, -24); ctx.quadraticCurveTo(15, -12, 4, 1); ctx.lineTo(0, 1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8d6a3c'; ctx.lineWidth = 1.5; ctx.stroke();
      // 작은 돛
      ctx.fillStyle = '#e6c987'; ctx.beginPath(); ctx.moveTo(-2, -18); ctx.quadraticCurveTo(-11, -9, -3, 0); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
      // 돛대와 깃발
      ctx.strokeStyle = '#5a3f24'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -25); ctx.lineTo(0, 6); ctx.stroke();
      ctx.fillStyle = '#c85843'; ctx.beginPath(); ctx.moveTo(0, -25); ctx.lineTo(9, -21); ctx.lineTo(0, -17); ctx.closePath(); ctx.fill();
      // 판옥선 선체
      ctx.fillStyle = '#6b3f24'; ctx.beginPath(); ctx.moveTo(-19, 2); ctx.quadraticCurveTo(0, 12, 19, 2); ctx.lineTo(15, 9); ctx.quadraticCurveTo(0, 15, -15, 9); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#2d1a0e'; ctx.lineWidth = 1.4; ctx.stroke();
      // 방패 문양
      ctx.fillStyle = '#d9b45c'; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(i * 5, 4, 1.6, 0, 7); ctx.fill(); }
    } else {
      // 먼지
      ctx.fillStyle = 'rgba(230,205,155,.35)';
      for (let i = 1; i <= 2; i++) { ctx.beginPath(); ctx.arc(-dir.x * 14 * i, 8, 4 - i, 0, 7); ctx.fill(); }
      ctx.scale(flip, 1);
      // 마차 바퀴
      ctx.fillStyle = '#3b2a1a'; ctx.beginPath(); ctx.arc(-6, 7, 5, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(7, 7, 5, 0, 7); ctx.fill();
      ctx.fillStyle = '#c9a35c'; ctx.beginPath(); ctx.arc(-6, 7, 2, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(7, 7, 2, 0, 7); ctx.fill();
      // 짐수레 덮개
      ctx.fillStyle = '#e9d7ac'; ctx.beginPath(); ctx.moveTo(-15, 2); ctx.quadraticCurveTo(-14, -14, 0, -14); ctx.quadraticCurveTo(14, -14, 15, 2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8d6a3c'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.strokeStyle = 'rgba(141,106,60,.55)'; ctx.lineWidth = 1; for (let x = -9; x <= 9; x += 6) { ctx.beginPath(); ctx.moveTo(x, -12); ctx.lineTo(x, 2); ctx.stroke(); }
      // 말
      ctx.fillStyle = '#7a4d2a'; ctx.beginPath(); ctx.ellipse(23, 2, 8, 4.5, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(28, 0); ctx.lineTo(35, -6); ctx.lineTo(37, -3); ctx.lineTo(32, 1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5a381e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(26, 5); ctx.lineTo(26, 11); ctx.moveTo(20, 5); ctx.lineTo(20, 11); ctx.stroke();
      // 멍에
      ctx.strokeStyle = '#3b2a1a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(14, 4); ctx.lineTo(20, 2); ctx.stroke();
    }
    ctx.restore();
  }
  function drawShipIcon(ctx, x, y, s) { }
  function drawNode(ctx, n, g) {
    const p = w2s(n.x, n.y);
    if (p.x < -40 || p.y < -40 || p.x > W.cw + 40 || p.y > W.ch + 40) return;
    const visited = g.visited.includes(n.id);
    const isSel = W.selected === n.id;
    const isCur = g.node === n.id && !g.travel;
    const reg = DS.REGIONS[n.region];
    const r = isSel ? 16 : (visited ? 14 : 12);
    let alpha = visited ? 1 : 0.72;
    if (!isSel && W.selected) alpha *= visited ? 0.8 : 0.62;
    ctx.save(); ctx.globalAlpha = alpha;
    // 현재 위치 맥동
    if (isCur) {
      const pulse = (W.time % 1.6) / 1.6;
      ctx.strokeStyle = 'rgba(245, 210, 130,' + (0.9 - pulse * 0.7) + ')'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 5 + pulse * 13, 0, Math.PI * 2); ctx.stroke();
    }
    if (isSel) {
      ctx.strokeStyle = '#ffe6a6'; ctx.lineWidth = 2.4; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 8, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + r + 3, r * 0.8, 4, 0, 0, 7); ctx.fill();
    // 원형 배지
    ctx.fillStyle = reg.color; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = visited ? '#f3d998' : 'rgba(240,225,190,.5)'; ctx.lineWidth = 2; ctx.stroke();
    // 기와집 글리프
    ctx.fillStyle = visited ? '#fff3d6' : 'rgba(255,243,214,.65)';
    const k = r / 14;
    ctx.beginPath();
    ctx.moveTo(p.x - 8 * k, p.y - 1 * k); ctx.lineTo(p.x, p.y - 8 * k); ctx.lineTo(p.x + 8 * k, p.y - 1 * k);
    ctx.lineTo(p.x + 5 * k, p.y - 1 * k); ctx.lineTo(p.x + 5 * k, p.y + 6 * k); ctx.lineTo(p.x - 5 * k, p.y + 6 * k);
    ctx.lineTo(p.x - 5 * k, p.y - 1 * k); ctx.closePath(); ctx.fill();
    // 수도 표시
    if (n.capital) { ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(p.x, p.y - r - 5, 3, 0, 7); ctx.fill(); }
    // 보스 배지
    const boss = DS.NODE_BOSS[n.id];
    if (boss) {
      const cleared = !!g.bossClears[boss.id];
      const bx = p.x + r * 0.82, by = p.y - r * 0.82, br = 8;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = cleared ? '#2f7a63' : '#8f2f22'; ctx.fill(); ctx.strokeStyle = cleared ? '#9ff0c8' : '#ffb49e'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(cleared ? '✓' : '!', bx, by + 0.5);
    }
    // 이름표
    ctx.font = (isSel ? 'bold 13px' : 'bold 12px') + ' "Noto Sans KR", system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(n.name).width + 14, th = 19;
    const lx = p.x - tw / 2, ly = p.y + r + 6;
    const rr = 6;
    ctx.beginPath(); roundRect(ctx, lx, ly, tw, th, rr);
    ctx.fillStyle = isSel ? '#f1cf86' : 'rgba(12, 24, 26, .84)'; ctx.fill();
    ctx.strokeStyle = isSel ? '#fff1c9' : 'rgba(243, 217, 152, .35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = isSel ? '#2a1f0e' : '#f6ead0';
    ctx.fillText(n.name, lx + 7, ly + th / 2 + 0.5);
    ctx.restore();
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
    // 선택 경로 강조
    const destSel = W.selected;
    if (destSel && destSel !== g.node && !g.travel) {
      const edges = DS.findPath(g.node, destSel);
      if (edges) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 205, 96, .95)'; ctx.lineWidth = 6 / s; ctx.lineCap = 'round';
        ctx.setLineDash([12 / s, 9 / s]); ctx.lineDashOffset = -(W.time * 34) / s;
        for (const st of edges) {
          const e = st.edge, A = DS.NODE[e.a], B = DS.NODE[e.b];
          const p0 = st.from === e.a ? A : B, p2 = st.from === e.a ? B : A;
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y);
          if (e.cx != null) {
            const cpx = e.cx, cpy = e.cy;
            ctx.quadraticCurveTo(cpx, cpy, p2.x, p2.y);
          } else ctx.lineTo(p2.x, p2.y);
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
        const A = DS.NODE[e.a], B = DS.NODE[e.b]; const p0 = st.from === e.a ? A : B, p2 = st.from === e.a ? B : A;
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); if (e.cx != null) ctx.quadraticCurveTo(e.cx, e.cy, p2.x, p2.y); else ctx.lineTo(p2.x, p2.y); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    // --- 화면 좌표계: 거점 ---
    for (const n of DS.NODES) drawNode(ctx, n, g);
    // 이동 마커(배/마차) 또는 현재 위치 표식
    drawTravelMarker(ctx, g);
  };

  // 외부 UI용: 선택된 노드가 없을 때 현재 노드로
  W.ensureSelection = function () { const g = img(); if (!g) return; if (!W.selected) W.selected = g.node; };
})();
