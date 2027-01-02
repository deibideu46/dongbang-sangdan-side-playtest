'use strict';
/* ============================================================
   동방상단 — v5 대형 필드맵 (직접 걷는 거점 · 우상단 소지도 · 몬스터 무리 · 보스 소굴)
   2800×1900 논리 월드. 조선·일본·중국 지역 색감의 타일/지형 텍스처를 절차적으로 그려
   캐시해 두고, 그 위에 시설 건물·제미나이 스프라이트 캐릭터·몬스터가 실시간으로 움직인다.
   ============================================================ */
(function () {
  const DS = window.DS;
  const FW = 2800, FH = 1900;
  const F = DS.field = {
    canvas: null, ctx: null, cw: 0, ch: 0, dpr: 1, zoom: 1, base: 1, fitZoom: 1,
    nodeId: null, layout: null, terrain: null, thumb: null,
    cam: { x: 760, y: 700 },
    player: { x: 760, y: 720, tx: 760, ty: 720, vx: 0, vy: 0, dir: 1, moving: false, bob: 0, stepIdx: 0 },
    keys: {}, pad: {},
    moveTarget: null, ripples: [], time: 0, ready: false,
    packs: [], bosss: null, boss: null, portal: null, buildings: [],
    minimapOn: true, activePack: null, autoGuard: null, encCd: 0, bossCool: 0,
    particles: [], spr: {}, _layoutCache: {},
    lastEnterAt: 0, drawerFac: null,
    // v6: 한 화면 맞춤 뷰(town/full/zoom) · 드래그/탭 분리
    view: 'town', viewModes: ['town', 'full', 'zoom'], zoomMul: 1, freeCam: false,
    drag: null, suppressTapUntil: 0,
    dusts: [], lastLabels: null, _blockRects: null,
    stats: { taps: 0, drags: 0, suppressed: 0, opens: 0, moves: 0, boss: 0, portal: 0, panPx: 0 }
  };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function img(src) { if (!F.spr[src]) { const i = new Image(); i.src = src; F.spr[src] = i; } return F.spr[src]; }
  function ready(im) { return im && im.complete && im.naturalWidth > 0; }

  /* ---------------- 지역 색감 ---------------- */
  const PAL = {
    joseon: { grass: '#56713f', grassHi: '#7a9a55', grassLo: '#3d5630', dirt: '#c7b184', dirt2: '#9d8358', stone: '#bfae8c', stoneDark: '#94815f', stoneLight: '#e0d0ae', roof: '#3f4b55', roofHi: '#6d7d88', wall: '#d2b98d', wood: '#7a5434', accent: '#c95b3f', water: '#2f6f86', waterHi: '#7fc3d6', leaf: '#3f6b3c', leafHi: '#6c9a54', pine: '#2f5a45', sky: '#c9d9c2' },
    japan: { grass: '#5c7044', grassHi: '#8ba55d', grassLo: '#43522f', dirt: '#cdb892', dirt2: '#a58a63', stone: '#b9ad9b', stoneDark: '#8e8272', stoneLight: '#d9ceba', roof: '#4a3a3c', roofHi: '#846a66', wall: '#e2d5be', wood: '#6e4a35', accent: '#b8402f', water: '#2f6c82', waterHi: '#86c8d8', leaf: '#4c7a4a', leafHi: '#8fb86a', pine: '#2f5a45', sky: '#d8cbd0' },
    china: { grass: '#6f7340', grassHi: '#9aa257', grassLo: '#4f5229', dirt: '#cfae78', dirt2: '#a6824f', stone: '#bfa981', stoneDark: '#937e5b', stoneLight: '#dccaa2', roof: '#5a4a35', roofHi: '#93805c', wall: '#c27a52', wood: '#7d4a2e', accent: '#c2362a', water: '#33708a', waterHi: '#8ac9d8', leaf: '#577a3c', leafHi: '#90ab58', pine: '#3b5f40', sky: '#d8cfae' }
  };

  const KIND_NAME = {
    bandit: '산적 무리', beast: '들짐승 무리', crab: '갯가 게 무리', bat: '동굴 박쥐 무리', pirate: '해적 무리', ninja: '닌자 무리',
    soldier: '병사 무리', samurai: '무사 무리', oni: '오니 무리', sorcerer: '술사 무리', ghost: '원혼 무리', serpent: '이무기 무리',
    tiger: '호랑이 무리', bear: '흑곰 무리', archer: '궁수 무리', octopus: '문어 무리', dragon: '해룡 무리', seaking: '해신 무리'
  };
  const REGION_POOL = { joseon: ['bandit', 'beast', 'soldier'], japan: ['pirate', 'ninja', 'samurai'], china: ['bandit', 'sorcerer', 'soldier', 'pirate'] };
  const ROLE_FAC = [
    { fac: 'market', name: '교역소', x: 760, y: 505, w: 236, h: 176 },
    { fac: 'weapon', name: '무기·방어구', x: 466, y: 476, w: 186, h: 150 },
    { fac: 'potion', name: '약재상', x: 1054, y: 476, w: 186, h: 150 },
    { fac: 'guild', name: '용병 고용소', x: 400, y: 766, w: 200, h: 158 },
    { fac: 'promote', name: '전직소', x: 1092, y: 766, w: 192, h: 152 },
    { fac: 'inn', name: '주막·여관', x: 760, y: 868, w: 230, h: 170 },
    { fac: 'store', name: '창고', x: 536, y: 962, w: 174, h: 138 },
    { fac: 'fac', name: '생산시설', x: 996, y: 962, w: 190, h: 148 },
    { fac: 'quest', name: '퀘스트 게시판', x: 760, y: 688, w: 128, h: 104 },
    { fac: 'boss', name: '보스 소굴 입구', x: 1228, y: 1082, w: 196, h: 170 }
  ];
  const HERO_SPR = { leader: 'img/sprites/hero_leader.webp', warrior: 'img/sprites/hero_warrior.webp', merchant: 'img/sprites/hero_merchant.webp', scholar: 'img/sprites/hero_scholar.webp' };

  /* ---------------- 레이아웃 ---------------- */
  function layoutFor(nodeId) {
    if (F._layoutCache[nodeId]) return F._layoutCache[nodeId];
    const node = DS.NODE[nodeId];
    const rnd = mulberry32(hashStr(nodeId + '|field|v5'));
    const coastal = DS.neighbors(nodeId).some(n => n.type === 'sea');
    const coastY = coastal ? FH - 250 : null;
    const plaza = { x: 740, y: 690, rx: 590, ry: 372 };
    const buildings = ROLE_FAC.map(b => Object.assign({}, b, { id: b.fac }));
    const portal = { x: 150, y: 660, w: 132, h: 176 };
    const spawn = { x: 880, y: 742 };
    const bossId = DS.NODE_BOSS[nodeId].id, bossDef = DS.BOSS[bossId];
    const boss = { id: bossId, name: bossDef.name, title: bossDef.title, lv: bossDef.lv, x: 2470, y: 880, r: 148, sprite: 'img/sprites/boss_' + String(bossId).replace(/^b_/, '') + '.webp', coolUntil: 0 };
    // ---- 몬스터 무리 11곳 (마을 바깥 사냥/탐험 필드) ----
    const spots = [
      [1640, 268], [1960, 470], [2224, 760], [1760, 820], [2110, 1010], [2520, 1120],
      [1580, 1210], [1180, 1370], [1830, 1470], [2300, 1430], [640, 205], [1080, 170]
    ];
    const kinds = [];
    for (const h of node.hunt) kinds.push(h.kind);
    for (const k of REGION_POOL[node.region]) if (!kinds.includes(k)) kinds.push(k);
    const baseLv = Math.max(1, node.hunt[0].lv - 2);
    const packs = spots.map((sp, i) => {
      const kind = kinds[i % kinds.length];
      const lv = clamp(baseLv + Math.floor(rnd() * 5), 1, 40);
      let x = clamp(sp[0] + Math.round((rnd() - 0.5) * 110), 260, FW - 180);
      let y = clamp(sp[1] + Math.round((rnd() - 0.5) * 90), 170, (coastY ? coastY - 150 : FH - 150));
      if (Math.hypot(x - boss.x, y - boss.y) < 320) { x -= 380; y += 260; }
      return {
        id: 'pk' + i, kind, name: KIND_NAME[kind] || '적 무리', lv, count: 2 + Math.floor(rnd() * 3),
        x, y, hx: x, hy: y, rad: 96 + rnd() * 70, ang: rnd() * Math.PI * 2, spd: 24 + rnd() * 16,
        dir: 1, t: 0, respawnAt: 0, dazeUntil: 0, pauseT: rnd() * 2
      };
    });
    const lay = { node, coastal, coastY, plaza, buildings, portal, spawn, boss, packs, trees: [], stream: coastal ? null : { x: 1452, w: 84 }, dock: coastal ? { x: 1040, y: coastY + 120 } : null, seed: hashStr(nodeId) };
    F._layoutCache[nodeId] = lay;
    return lay;
  }

  /* ---------------- 절차적 지형 텍스처 (오프스크린 캐시) ---------------- */
  function paintTerrain(lay) {
    const cv = document.createElement('canvas'); cv.width = FW; cv.height = FH;
    const c = cv.getContext('2d');
    const node = lay.node, pal = PAL[node.region], rnd = mulberry32(lay.seed ^ 0x51ed270b);
    const maxY = lay.coastal ? lay.coastY : FH;

    // 1) 바탕 잔디 + 큰 얼룩
    c.fillStyle = pal.grass; c.fillRect(0, 0, FW, FH);
    for (let i = 0; i < 170; i++) {
      const x = rnd() * FW, y = rnd() * maxY, r = 90 + rnd() * 260;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const light = rnd() > 0.5;
      g.addColorStop(0, hexA(light ? pal.grassHi : pal.grassLo, 0.30 + rnd() * 0.2)); g.addColorStop(1, hexA(light ? pal.grassHi : pal.grassLo, 0));
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    }
    // 풀결 무늬
    for (let i = 0; i < 3400; i++) {
      const x = rnd() * FW, y = rnd() * maxY, h = 5 + rnd() * 7;
      c.strokeStyle = hexA(rnd() > 0.5 ? pal.grassHi : pal.grassLo, 0.28); c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (rnd() - 0.5) * 4, y - h); c.stroke();
    }
    // 지역 꽃밭/단풍
    if (node.region === 'japan') {
      for (let i = 0; i < 90; i++) {
        const x = rnd() * FW, y = rnd() * maxY, r = 26 + rnd() * 56;
        const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(244,196,206,.32)'); g.addColorStop(1, 'rgba(244,196,206,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      }
    } else if (node.region === 'china') {
      for (let i = 0; i < 46; i++) {
        const x = rnd() * FW, y = rnd() * maxY, r = 30 + rnd() * 70;
        const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(205,168,96,.26)'); g.addColorStop(1, 'rgba(205,168,96,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      }
    } else {
      for (let i = 0; i < 60; i++) {
        const x = rnd() * FW, y = rnd() * maxY, r = 26 + rnd() * 60;
        const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(150,170,96,.26)'); g.addColorStop(1, 'rgba(150,170,96,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      }
    }

    // 2) 논밭 (마을 서쪽·남쪽 가장자리)
    const fields = [[220, 1010, 260, 150], [240, 1200, 300, 160], [2050, 250, 280, 150], [2140, 860, 250, 140]];
    for (const [fx, fy, fw, fh] of fields) {
      if (fy + fh > maxY - 20) continue;
      c.save(); c.translate(fx, fy); c.rotate((rnd() - 0.5) * 0.08);
      c.fillStyle = hexA(pal.dirt2, 0.5); c.fillRect(-6, -6, fw + 12, fh + 12);
      c.fillStyle = node.region === 'china' ? '#9ca24f' : '#7d9b4d'; c.fillRect(0, 0, fw, fh);
      for (let r = 8; r < fh; r += 16) { c.fillStyle = hexA(pal.grassLo, 0.35); c.fillRect(4, r, fw - 8, 5); }
      c.strokeStyle = hexA('#4a3a22', 0.55); c.lineWidth = 4; c.strokeRect(0, 0, fw, fh);
      c.restore();
    }

    // 3) 개울(내륙) 및 바다(포구)
    if (lay.stream) {
      const sx = lay.stream.x, w = lay.stream.w;
      const pts = [[sx + 40, -40], [sx - 30, 380], [sx + 70, 820], [sx - 50, 1280], [sx + 30, 1740], [sx - 20, FH + 40]];
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i - 1][0]) / 2, (pts[i][1] + pts[i - 1][1]) / 2);
      c.strokeStyle = hexA('#6d5b3a', 0.6); c.lineWidth = w + 34; c.stroke();
      c.strokeStyle = '#3b7c92'; c.lineWidth = w; c.stroke();
      c.strokeStyle = 'rgba(160,220,235,.5)'; c.lineWidth = w * 0.42; c.stroke();
      c.setLineDash([26, 34]); c.strokeStyle = 'rgba(240,250,252,.55)'; c.lineWidth = 2.4; c.stroke(); c.setLineDash([]);
      c.restore();
    }
    if (lay.coastal) {
      const cy = lay.coastY;
      // 모래 해변
      const sg = c.createLinearGradient(0, cy - 70, 0, cy + 60);
      sg.addColorStop(0, hexA(pal.dirt, 0)); sg.addColorStop(0.45, hexA('#e3d2a8', 0.95)); sg.addColorStop(1, '#c8b183');
      c.fillStyle = sg; c.beginPath(); c.moveTo(0, cy - 70);
      for (let x = 0; x <= FW; x += 90) c.lineTo(x, cy - 40 + Math.sin(x * 0.006 + lay.seed) * 34 + Math.sin(x * 0.019) * 12);
      c.lineTo(FW, FH); c.lineTo(0, FH); c.closePath(); c.fill();
      // 바다
      const wg = c.createLinearGradient(0, cy, 0, FH);
      wg.addColorStop(0, '#2f7d98'); wg.addColorStop(0.3, pal.water); wg.addColorStop(1, '#1d4d63');
      c.fillStyle = wg; c.beginPath(); c.moveTo(0, cy + 10);
      for (let x = 0; x <= FW; x += 70) c.lineTo(x, cy + 6 + Math.sin(x * 0.007 + lay.seed) * 22);
      c.lineTo(FW, FH); c.lineTo(0, FH); c.closePath(); c.fill();
      // 물결·물보라
      for (let i = 0; i < 150; i++) {
        const x = rnd() * FW, y = cy + 40 + rnd() * (FH - cy - 60), ww = 26 + rnd() * 54;
        c.strokeStyle = hexA(pal.waterHi, 0.16 + rnd() * 0.28); c.lineWidth = 2 + rnd() * 2;
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + ww / 2, y - 8, x + ww, y); c.stroke();
      }
      for (let i = 0; i < 60; i++) {
        const x = rnd() * FW, y = cy + 14 + Math.sin(x * 0.006 + lay.seed) * 20;
        c.fillStyle = 'rgba(244,252,252,.5)'; c.beginPath(); c.ellipse(x, y, 18 + rnd() * 26, 3 + rnd() * 3, 0, 0, 7); c.fill();
      }
      // 부두(나무 잔교) + 배
      const dx = lay.dock.x, dy = lay.coastY;
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(dx - 46, dy - 8, 100, 170);
      for (let i = 0; i < 15; i++) {
        c.fillStyle = i % 2 ? '#8c6a45' : '#a07c52'; c.fillRect(dx - 42, dy + 4 + i * 11, 84, 9);
        c.strokeStyle = 'rgba(50,30,14,.45)'; c.lineWidth = 1; c.strokeRect(dx - 42, dy + 4 + i * 11, 84, 9);
      }
      for (const bx of [dx - 42, dx + 42]) for (let i = 0; i < 4; i++) { c.fillStyle = '#5b3f25'; c.fillRect(bx - 5, dy + 12 + i * 44, 10, 12); }
      // 정박한 배 2척
      boat(c, dx + 200, dy + 90, 1, pal); boat(c, dx - 250, dy + 140, -1, pal);
    }

    // 4) 길 (마을 → 출구·부두·보스 소굴·사냥터)
    const roads = [];
    roads.push([[22, 660], [150, 660], [300, 680]]);
    roads.push([[1190, 760], [1330, 700], [1620, 690], [1960, 680], [2200, 760], [2420, 860]]);
    roads.push([[760, 300], [780, 160], [900, 40]]);
    if (lay.coastal) roads.push([[840, 1020], [960, 1320], [1020, 1480], [1040, lay.coastY + 10]]);
    else roads.push([[860, 1020], [800, 1300], [860, 1600], [980, 1860]]);
    for (const rd of roads) {
      c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
      // v8: 길 테두리를 어둡게·어깨를 밝게 해 흙길과 풀밭 경계를 선명하게
      strokePath(c, rd); c.strokeStyle = hexA('#33260f', 0.62); c.lineWidth = 86; c.stroke();
      strokePath(c, rd); c.strokeStyle = hexA(pal.stoneLight, 0.78); c.lineWidth = 68; c.stroke();
      strokePath(c, rd); c.strokeStyle = pal.dirt; c.lineWidth = 58; c.stroke();
      strokePath(c, rd); c.strokeStyle = hexA('#fff4d6', 0.30); c.lineWidth = 38; c.stroke();
      strokePath(c, rd); c.strokeStyle = hexA(pal.dirt2, 0.78); c.lineWidth = 8; c.setLineDash([18, 22]); c.stroke(); c.setLineDash([]);
      c.restore();
      // 길가 조약돌
      for (let i = 0; i < rd.length - 1; i++) {
        const [x1, y1] = rd[i], [x2, y2] = rd[i + 1]; const d = Math.hypot(x2 - x1, y2 - y1), n = Math.floor(d / 40);
        for (let k = 0; k < n; k++) {
          const t = k / Math.max(1, n), px = x1 + (x2 - x1) * t + (rnd() - 0.5) * 44, py = y1 + (y2 - y1) * t + (rnd() - 0.5) * 44;
          c.fillStyle = hexA(pal.stoneLight, 0.5); c.beginPath(); c.ellipse(px, py, 4 + rnd() * 4, 2.6 + rnd() * 2.4, rnd() * 3, 0, 7); c.fill();
        }
      }
    }
    // 개울 위 다리
    if (lay.stream) {
      const bx = lay.stream.x + 8, by = 668;
      c.save(); c.translate(bx, by); c.rotate(0.02);
      c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(-86, -40, 178, 92);
      for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#9a764c' : '#ae8a5c'; c.fillRect(-82 + i * 14, -42, 12, 86); c.strokeStyle = 'rgba(50,30,14,.4)'; c.strokeRect(-82 + i * 14, -42, 12, 86); }
      c.fillStyle = '#5b3f25'; c.fillRect(-86, -48, 172, 8); c.fillRect(-86, 40, 172, 8);
      c.restore();
    }

    // 5) 마을 광장 (자갈·판석 바닥)
    const pl = lay.plaza;
    c.save();
    c.beginPath(); roundRect(c, pl.x - pl.rx, pl.y - pl.ry, pl.rx * 2, pl.ry * 2, 120); c.clip();
    c.fillStyle = pal.stone; c.fillRect(pl.x - pl.rx, pl.y - pl.ry, pl.rx * 2, pl.ry * 2);
    const pg = c.createRadialGradient(pl.x - 120, pl.y - 120, 60, pl.x, pl.y, pl.rx);
    pg.addColorStop(0, 'rgba(255,232,180,.20)'); pg.addColorStop(0.65, 'rgba(255,232,180,0)'); pg.addColorStop(1, 'rgba(60,44,24,.20)');
    c.fillStyle = pg; c.fillRect(pl.x - pl.rx, pl.y - pl.ry, pl.rx * 2, pl.ry * 2);
    // 판석 격자 (엇갈린 줄 · 미세한 색차와 틈)
    const tw = 78, th = 48;
    for (let row = 0, y = pl.y - pl.ry; y < pl.y + pl.ry; row++, y += th) {
      const off = (row % 2) * (tw / 2);
      for (let x = pl.x - pl.rx - tw; x < pl.x + pl.rx + tw; x += tw) {
        const v = rnd();
        c.fillStyle = hexA(v > 0.5 ? pal.stoneLight : pal.stoneDark, 0.12 + v * 0.16);
        c.fillRect(x + off + 1.5, y + 1.5, tw - 3, th - 3);
        if (rnd() < 0.16) { c.strokeStyle = hexA(pal.stoneDark, 0.5); c.lineWidth = 1; c.beginPath(); c.moveTo(x + off + 8 + rnd() * 30, y + 6); c.lineTo(x + off + 20 + rnd() * 40, y + th - 8); c.stroke(); }
      }
      c.strokeStyle = hexA(pal.stoneDark, 0.38); c.lineWidth = 1.4; c.beginPath(); c.moveTo(pl.x - pl.rx, y); c.lineTo(pl.x + pl.rx, y); c.stroke();
    }
    // 중앙 원형 문양
    c.strokeStyle = hexA(pal.stoneDark, 0.5); c.lineWidth = 8; c.beginPath(); c.arc(pl.x, pl.y + 26, 130, 0, 7); c.stroke();
    c.strokeStyle = hexA(pal.accent, 0.45); c.lineWidth = 5; c.beginPath(); c.arc(pl.x, pl.y + 26, 104, 0, 7); c.stroke();
    c.fillStyle = hexA(pal.stoneDark, 0.35); c.beginPath(); c.arc(pl.x, pl.y + 26, 58, 0, 7); c.fill();
    c.restore();
    // 광장 테두리 돌 + 이끼
    c.save(); c.strokeStyle = hexA(pal.stoneDark, 0.75); c.lineWidth = 10; c.beginPath(); roundRect(c, pl.x - pl.rx, pl.y - pl.ry, pl.rx * 2, pl.ry * 2, 120); c.stroke();
    c.strokeStyle = hexA('#6c8a4a', 0.42); c.lineWidth = 4; c.setLineDash([26, 40]); c.beginPath(); roundRect(c, pl.x - pl.rx - 8, pl.y - pl.ry - 8, pl.rx * 2 + 16, pl.ry * 2 + 16, 126); c.stroke(); c.setLineDash([]); c.restore();

    // 6) 마을 꾸밈: 우물·장터 천막·등불·울타리·건초더미
    drawProp2(c, pl.x - 230, pl.y + 150, 'well', pal);
    drawProp2(c, pl.x + 262, pl.y + 30, 'stall', pal); drawProp2(c, pl.x + 262, pl.y + 168, 'stall', pal);
    drawProp2(c, pl.x - 262, pl.y + 26, 'stall', pal);
    drawProp2(c, pl.x + 96, pl.y + 236, 'hay', pal); drawProp2(c, pl.x - 140, pl.y - 110, 'hay', pal);
    for (const [lx, ly] of [[pl.x - 520, pl.y - 150], [pl.x + 520, pl.y - 150], [pl.x - 520, pl.y + 190], [pl.x + 520, pl.y + 190], [pl.x, pl.y - 300], [pl.x, pl.y + 320]]) drawProp2(c, lx, ly, 'lantern', pal);
    // 울타리 (북쪽·남쪽 입구 옆)
    for (let x = 340; x < 600; x += 44) drawProp2(c, x, 322, 'fence', pal);
    for (let x = 920; x < 1180; x += 44) drawProp2(c, x, 322, 'fence', pal);

    // 7) 나무·바위·덤불 (건물·길·몬스터 자리·보스 소굴은 비워 둠)
    const keep = [];
    for (const b of lay.buildings) keep.push({ x: b.x, y: b.y - b.h * 0.35, r: Math.max(b.w, b.h) * 0.72 });
    // v10: 몬스터 무리의 배회 반경(rad) 전체를 개활지로 비워 둠 — 나무 위에 올라앉지 않게
    for (const pk of lay.packs) keep.push({ x: pk.hx, y: pk.hy, r: (pk.rad || 120) + 78 });
    keep.push({ x: lay.boss.x, y: lay.boss.y, r: 230 });
    keep.push({ x: lay.portal.x, y: lay.portal.y, r: 120 });
    keep.push({ x: lay.spawn.x, y: lay.spawn.y, r: 120 });
    if (lay.dock) keep.push({ x: lay.dock.x, y: lay.dock.y - 60, r: 170 });
    function blocked(x, y, pad) {
      const nx = (x - pl.x) / (pl.rx + 70 + pad), ny = (y - pl.y) / (pl.ry + 70 + pad);
      if (nx * nx + ny * ny < 1) return true;
      if (lay.coastal && y > lay.coastY - 40) return true;
      if (lay.stream && Math.abs(x - lay.stream.x) < 96) return true;
      for (const rd of roads) for (let i = 0; i < rd.length - 1; i++) if (distToSeg(x, y, rd[i][0], rd[i][1], rd[i + 1][0], rd[i + 1][1]) < 52) return true;
      for (const k of keep) if (Math.hypot(x - k.x, y - k.y) < k.r + pad) return true;
      return false;
    }
    // 바위
    for (let i = 0; i < 90; i++) {
      const x = 40 + rnd() * (FW - 80), y = 60 + rnd() * (maxY - 100);
      if (blocked(x, y, 10)) continue; rock(c, x, y, 12 + rnd() * 22, pal, rnd);
    }
    // 덤불·꽃
    for (let i = 0; i < 220; i++) {
      const x = 40 + rnd() * (FW - 80), y = 50 + rnd() * (maxY - 80);
      if (blocked(x, y, -20)) continue; bush(c, x, y, 12 + rnd() * 14, pal, rnd);
    }
    for (let i = 0; i < 420; i++) {
      const x = rnd() * FW, y = rnd() * maxY; if (blocked(x, y, 0)) continue;
      c.fillStyle = rnd() > 0.5 ? 'rgba(250,236,170,.8)' : (node.region === 'japan' ? 'rgba(248,196,208,.85)' : 'rgba(240,230,220,.7)');
      c.beginPath(); c.arc(x, y, 1.6 + rnd() * 1.8, 0, 7); c.fill();
    }
    // 나무 숲
    const treePts = [];
    let tries = 0;
    while (treePts.length < 330 && tries < 9000) {
      tries++;
      const x = 30 + rnd() * (FW - 60), y = 40 + rnd() * (maxY - 70);
      if (blocked(x, y, 16)) continue;
      // 숲 밀집도: 가장자리·북동쪽에 더 모이게
      const edgeK = Math.min(1, Math.min(x, FW - x, y) / 360);
      if (rnd() > 0.45 + (1 - edgeK) * 0.4) continue;
      let ok = true; for (const p of treePts) if (Math.hypot(p.x - x, p.y - y) < 52) { ok = false; break; }
      if (!ok) continue;
      treePts.push({ x, y, s: 0.82 + rnd() * 0.55, pine: rnd() < (node.region === 'china' ? 0.28 : 0.45), id: rnd() });
    }
    treePts.sort((a, b) => a.y - b.y);
    // v10: 나무는 지형 이미지에 굽지 않고 런타임 깊이 정렬로 그린다 — 캐릭터/몬스터가 나무 뒤·앞을 올바르게 가린다
    lay.trees = treePts.map((t, i) => ({ x: t.x, y: t.y, s: t.s, pine: t.pine, id: t.id, v: i % 6 }));
    // 바람에 흔들리는 풀숲 장식 (정적)
    for (let i = 0; i < 60; i++) { const x = rnd() * FW, y = rnd() * maxY; if (blocked(x, y, 0)) continue; c.fillStyle = hexA(pal.grassHi, 0.5); c.beginPath(); c.ellipse(x, y, 18 + rnd() * 22, 5 + rnd() * 4, 0, 0, 7); c.fill(); }

    return cv;
  }

  function hexA(hex, a) {
    const c = hex.replace('#', ''); const n = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function strokePath(c, pts) {
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 2) { c.lineTo(pts[1][0], pts[1][1]); return; }
    for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); }
    c.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  }
  function distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / l2, 0, 1);
    return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
  }

  /* ---------- 지형 장식 그리기 도우미 ---------- */
  function tree(c, x, y, s, pine, pal, rnd, region) {
    c.save();
    c.fillStyle = 'rgba(20,28,16,.34)'; c.beginPath(); c.ellipse(x + 10 * s, y + 4, 34 * s, 12 * s, 0, 0, 7); c.fill();
    c.fillStyle = '#5a4030'; c.fillRect(x - 5 * s, y - 34 * s, 10 * s, 36 * s);
    if (pine) {
      const layers = 4;
      for (let i = 0; i < layers; i++) {
        const ly = y - 30 * s - i * 26 * s, w = (48 - i * 9) * s;
        const g = c.createLinearGradient(x - w, ly - 30 * s, x + w, ly);
        g.addColorStop(0, pal.leafHi); g.addColorStop(0.45, pal.pine); g.addColorStop(1, '#1f3d33');
        c.fillStyle = g; c.beginPath(); c.moveTo(x, ly - 44 * s); c.quadraticCurveTo(x + w * 0.5, ly - 14 * s, x + w, ly); c.quadraticCurveTo(x, ly + 8 * s, x - w, ly); c.quadraticCurveTo(x - w * 0.5, ly - 14 * s, x, ly - 44 * s); c.fill();
        c.fillStyle = 'rgba(255,255,255,.08)'; c.beginPath(); c.ellipse(x - w * 0.25, ly - 14 * s, w * 0.4, 7 * s, -0.4, 0, 7); c.fill();
      }
    } else {
      const cy = y - 62 * s;
      c.fillStyle = hexA(pal.leaf, 0.95); c.beginPath(); c.arc(x, cy, 36 * s, 0, 7); c.fill();
      c.fillStyle = hexA(pal.leafHi, 0.9); c.beginPath(); c.arc(x - 18 * s, cy - 12 * s, 24 * s, 0, 7); c.arc(x + 20 * s, cy - 6 * s, 22 * s, 0, 7); c.arc(x + 2 * s, cy - 26 * s, 20 * s, 0, 7); c.fill();
      c.fillStyle = 'rgba(20,40,20,.22)'; c.beginPath(); c.arc(x + 14 * s, cy + 14 * s, 24 * s, 0, 7); c.fill();
      if (region === 'japan' && rnd() < 0.5) { for (let i = 0; i < 9; i++) { c.fillStyle = 'rgba(250,208,218,.9)'; c.beginPath(); c.arc(x + (rnd() - 0.5) * 62 * s, cy + (rnd() - 0.5) * 50 * s, 3.4 * s, 0, 7); c.fill(); } }
    }
    c.restore();
  }
  /* v10: 나무 스프라이트 캐시(6종 × 소나무/활엽수 · 지역 팔레트) — 깊이 정렬용 */
  const TREE_W = 140, TREE_H = 180, TREE_BX = 70, TREE_BY = 170;
  F._treeSpr = F._treeSpr || {};
  function treeSprite(pine, variant, region) {
    const key = region + '|' + (pine ? 'p' : 'r') + variant;
    if (F._treeSpr[key]) return F._treeSpr[key];
    const cv = document.createElement('canvas'); cv.width = TREE_W; cv.height = TREE_H;
    const c = cv.getContext('2d');
    const seed = 101 + variant * 37 + (pine ? 7 : 0);
    const rr = mulberry32(seed);
    tree(c, TREE_BX, TREE_BY, 1, pine, PAL[region] || PAL.joseon, rr, region);
    F._treeSpr[key] = cv;
    return cv;
  }
  function rock(c, x, y, r, pal, rnd) {
    c.save();
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(x + 4, y + r * 0.3, r * 1.05, r * 0.45, 0, 0, 7); c.fill();
    const g = c.createLinearGradient(x - r, y - r, x + r, y + r * 0.4); g.addColorStop(0, pal.stoneLight); g.addColorStop(0.5, pal.stoneDark); g.addColorStop(1, '#6b6558');
    c.fillStyle = g; c.beginPath(); c.moveTo(x - r, y); c.quadraticCurveTo(x - r * 0.7, y - r, x + rnd() * r * 0.2, y - r * 0.95); c.quadraticCurveTo(x + r * 0.9, y - r * 0.8, x + r, y); c.closePath(); c.fill();
    c.restore();
  }
  function bush(c, x, y, r, pal, rnd) {
    c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(x + 3, y + r * 0.4, r * 1.1, r * 0.4, 0, 0, 7); c.fill();
    for (let i = 0; i < 3; i++) { c.fillStyle = hexA(i === 0 ? pal.leafHi : pal.leaf, 0.92); c.beginPath(); c.arc(x + (i - 1) * r * 0.6, y - r * 0.2 - (i === 1 ? r * 0.3 : 0), r * 0.72, 0, 7); c.fill(); }
  }
  function drawProp2(c, x, y, kind, pal) {
    c.save();
    if (kind === 'well') {
      c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(x, y + 16, 46, 16, 0, 0, 7); c.fill();
      c.fillStyle = pal.stoneDark; c.beginPath(); c.ellipse(x, y, 40, 28, 0, 0, 7); c.fill();
      c.fillStyle = '#2c4b55'; c.beginPath(); c.ellipse(x, y - 2, 28, 19, 0, 0, 7); c.fill();
      c.strokeStyle = '#7b6a4c'; c.lineWidth = 6; c.beginPath(); c.moveTo(x - 34, y - 4); c.lineTo(x - 34, y - 66); c.moveTo(x + 34, y - 4); c.lineTo(x + 34, y - 66); c.stroke();
      c.fillStyle = pal.roof; c.beginPath(); c.moveTo(x - 50, y - 62); c.lineTo(x, y - 96); c.lineTo(x + 50, y - 62); c.lineTo(x + 38, y - 58); c.lineTo(x, y - 82); c.lineTo(x - 38, y - 58); c.closePath(); c.fill();
    } else if (kind === 'stall') {
      c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(x, y + 12, 52, 14, 0, 0, 7); c.fill();
      c.fillStyle = '#8a6a45'; c.fillRect(x - 42, y - 16, 84, 22);
      c.fillStyle = '#a8834f'; c.fillRect(x - 46, y - 30, 92, 10);
      for (let i = 0; i < 4; i++) {
        c.fillStyle = i % 2 ? pal.accent : '#f2e6c8';
        c.beginPath(); c.moveTo(x - 54 + i * 27, y - 32); c.lineTo(x - 42 + i * 27, y - 70); c.lineTo(x - 24 + i * 27, y - 70); c.lineTo(x - 32 + i * 27, y - 32); c.closePath(); c.fill();
      }
      c.strokeStyle = '#6b4a2a'; c.lineWidth = 4; c.beginPath(); c.moveTo(x - 48, y - 30); c.lineTo(x - 46, y - 76); c.moveTo(x + 48, y - 30); c.lineTo(x + 46, y - 76); c.stroke();
      // 상품 바구니
      for (let i = 0; i < 3; i++) { c.fillStyle = '#c99a55'; c.beginPath(); c.arc(x - 26 + i * 26, y - 24, 8, 0, 7); c.fill(); c.fillStyle = i ? '#d6684a' : '#7fae5a'; c.beginPath(); c.arc(x - 26 + i * 26, y - 28, 5, 0, 7); c.fill(); }
    } else if (kind === 'hay') {
      c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(x, y + 10, 30, 9, 0, 0, 7); c.fill();
      const g = c.createLinearGradient(x - 26, y - 30, x + 26, y); g.addColorStop(0, '#ecd58c'); g.addColorStop(1, '#b38c45');
      c.fillStyle = g; c.beginPath(); c.ellipse(x, y - 12, 26, 20, 0, 0, 7); c.fill();
      c.strokeStyle = 'rgba(120,84,30,.5)'; c.lineWidth = 2; for (let i = -1; i <= 1; i++) { c.beginPath(); c.ellipse(x + i * 9, y - 12, 19, 18, 0, 0, 7); c.stroke(); }
    } else if (kind === 'lantern') {
      const g = c.createRadialGradient(x, y - 40, 2, x, y - 40, 64); g.addColorStop(0, 'rgba(255,196,110,.42)'); g.addColorStop(1, 'rgba(255,196,110,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y - 40, 64, 0, 7); c.fill();
      c.strokeStyle = '#4a3524'; c.lineWidth = 6; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 64); c.stroke();
      c.fillStyle = '#4a3524'; c.fillRect(x - 22, y - 68, 44, 6);
      c.fillStyle = '#e8873c'; c.beginPath(); c.ellipse(x, y - 50, 13, 16, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,236,170,.85)'; c.beginPath(); c.ellipse(x, y - 50, 7, 11, 0, 0, 7); c.fill();
      c.fillStyle = '#3a2a1c'; c.fillRect(x - 8, y - 67, 16, 4); c.fillRect(x - 8, y - 35, 16, 4);
    } else if (kind === 'fence') {
      c.strokeStyle = '#8d6e48'; c.lineWidth = 6; c.beginPath(); c.moveTo(x - 22, y - 22); c.lineTo(x + 22, y - 22); c.moveTo(x - 22, y - 8); c.lineTo(x + 22, y - 8); c.stroke();
      c.fillStyle = '#7a5c3b'; c.fillRect(x - 3, y - 34, 7, 38);
    }
    c.restore();
  }
  function boat(c, x, y, dir, pal) {
    c.save(); c.translate(x, y); c.scale(dir, 1);
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 16, 84, 14, 0, 0, 7); c.fill();
    c.fillStyle = '#6b4a2c'; c.beginPath(); c.moveTo(-86, 0); c.quadraticCurveTo(0, 36, 86, 0); c.lineTo(72, -14); c.lineTo(-70, -14); c.closePath(); c.fill();
    c.fillStyle = '#a8834f'; c.fillRect(-56, -30, 112, 18);
    c.fillStyle = pal.accent; c.fillRect(-40, -66, 80, 36);
    c.strokeStyle = '#4a3524'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, -14); c.lineTo(0, -120); c.stroke();
    c.fillStyle = '#f1e3c2'; c.beginPath(); c.moveTo(4, -116); c.quadraticCurveTo(60, -84, 8, -52); c.closePath(); c.fill();
    c.restore();
  }

  /* ---------------- 초기화 / 화면 ---------------- */
  F.init = function (canvas) {
    F.canvas = canvas; F.ctx = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', function (e) { endDrag(e, false); });
    canvas.addEventListener('pointercancel', function (e) { endDrag(e, true); });
    canvas.addEventListener('lostpointercapture', function (e) { if (F.drag && F.drag.id === e.pointerId) endDrag(e, true); });
    window.addEventListener('blur', function () { if (F.drag) { F.drag = null; F.suppressTapUntil = performance.now() + 180; } });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', function () { if (visible()) F.resize(); });
    // v10: 모바일 주소창·회전·탭 전환에서도 시점 유지 (F.view는 건드리지 않고 카메라만 재계산)
    window.addEventListener('orientationchange', function () { setTimeout(function () { if (visible()) F.resize(); }, 120); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { if (visible()) F.resize(); });
    window.addEventListener('pagehide', function () { persistView(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) persistView(); });
    // v8: 길게 눌러도 안드로이드 텍스트 선택(복사/번역/모두 선택/웹 검색) 팝업이 뜨지 않게
    const wrap = F.canvas.parentElement;
    const blockEv = (e) => { e.preventDefault(); return false; };
    ['contextmenu', 'selectstart', 'dragstart'].forEach(n => { wrap.addEventListener(n, blockEv, { passive: false }); F.canvas.addEventListener(n, blockEv, { passive: false }); });
    const padEl = document.getElementById('fieldPad');
    if (padEl) {
      ['contextmenu', 'selectstart', 'dragstart'].forEach(n => padEl.addEventListener(n, blockEv, { passive: false }));
      padEl.querySelectorAll('button[data-a]').forEach(btn => {
        const dir = btn.getAttribute('data-a');
        const set = (on) => (e) => { e.preventDefault(); F.pad[dir] = on; if (on) F.moveTarget = null; };
        btn.addEventListener('pointerdown', set(true)); btn.addEventListener('pointerup', set(false));
        btn.addEventListener('pointerleave', set(false)); btn.addEventListener('pointercancel', set(false));
        btn.addEventListener('contextmenu', blockEv, { passive: false });
        btn.addEventListener('touchstart', function (e) { e.preventDefault(); F.pad[dir] = true; F.moveTarget = null; }, { passive: false });
        btn.addEventListener('touchend', function (e) { e.preventDefault(); F.pad[dir] = false; }, { passive: false });
        btn.addEventListener('touchcancel', function () { F.pad[dir] = false; });
      });
    }
  };
  function visible() { return document.getElementById('scr-field').classList.contains('active'); }
  function modalOpen() {
    const sh = document.getElementById('sheet'), dg = document.getElementById('dialog'), dr = document.getElementById('fieldDrawer');
    return (sh && !sh.classList.contains('hidden')) || (dg && !dg.classList.contains('hidden')) || (dr && !dr.classList.contains('hidden'));
  }

  F.ensure = function (nodeId) {
    if (F.nodeId === nodeId && F.terrain) return;
    F.nodeId = nodeId;
    F._layoutCache = F._layoutCache || {};
    const lay = layoutFor(nodeId);
    F.layout = lay;
    F.terrain = paintTerrain(lay);
    // 소지도 썸네일
    const th = document.createElement('canvas'); th.width = 320; th.height = Math.round(320 * FH / FW);
    th.getContext('2d').drawImage(F.terrain, 0, 0, th.width, th.height);
    F.thumb = th;
    // 런타임 상태 초기화 (결정적 배치 + 시간 상태)
    F.packs = lay.packs.map(p => Object.assign({}, p));
    F.boss = Object.assign({}, lay.boss);
    F.portal = Object.assign({}, lay.portal);
    F.buildings = lay.buildings.map(b => Object.assign({}, b));
    F.ripples = []; F.moveTarget = null; F.autoGuard = null; F.encCd = F.time + 0.8; F.bossCool = 0;
    F.particles = []; F.dusts = []; F.lastLabels = null; F.player.stepIdx = 0;
    const rnd = mulberry32(lay.seed ^ 0x1234);
    for (let i = 0; i < 30; i++) F.particles.push({ x: rnd() * 1600, y: rnd() * 1000, vx: 16 + rnd() * 26, vy: 6 + rnd() * 16, s: 3 + rnd() * 4, a: 0.2 + rnd() * 0.4, ph: rnd() * 6 });
    // 플레이어 위치: 저장된 필드 좌표가 이 거점 것이면 그 자리, 아니면 광장 중앙
    const g = DS.g; const fp = g && g.fieldPos;
    if (fp && fp.node === nodeId && Number.isFinite(fp.x) && Number.isFinite(fp.y)) { F.player.x = fp.x; F.player.y = fp.y; }
    else { F.player.x = lay.spawn.x; F.player.y = lay.spawn.y; }
    F.player.tx = F.player.x; F.player.ty = F.player.y;
    F.cam.x = F.player.x; F.cam.y = F.player.y;
    F.ready = true;
    clampCam();
  };

  F.enter = function (nodeId, opts) {
    const g = DS.g; if (!g) return;
    nodeId = nodeId || g.node;
    F.ensure(nodeId);
    F.lastEnterAt = performance.now();
    if (opts && opts.atSpawn) { F.player.x = F.layout.spawn.x; F.player.y = F.layout.spawn.y; F.player.tx = F.player.x; F.player.ty = F.player.y; F.cam.x = F.player.x; F.cam.y = F.player.y; }
    F.resize();
    // v8: 사용자가 고른 시점(마을/전체 필드/확대)과 줌 배율을 그대로 복원 — 전투 후에도 '전체 필드' 유지
    restoreView();
    F.savePos();
  };
  // v10: 필드 시점 영속화 — 세이브(g.fieldView) + 전용 localStorage 키 이중 저장.
  //      전투 복귀·다른 화면 갔다 오기·탭 재로드·모바일 주소창 리사이즈·회전 어느 경로에서도
  //      사용자가 마지막으로 고른 시점(마을/전체 필드/확대)을 그대로 복원한다.
  const VIEW_KEY = 'dongbang_sangdan_field_view_v10';
  function readViewPref() {
    const g = DS.g; const out = [];
    if (g && g.fieldView && F.viewModes.indexOf(g.fieldView.view) >= 0) out.push(g.fieldView);
    try {
      const raw = localStorage.getItem(VIEW_KEY); if (raw) { const o = JSON.parse(raw); if (o && F.viewModes.indexOf(o.view) >= 0) out.push(o); }
    } catch (e) { }
    return out;
  }
  function restoreView() {
    const g = DS.g; const prefs = readViewPref();
    let mode, mul = 1;
    if (prefs.length) {
      // 세이브와 전용 키 중 더 최근 것(타임스탬프) 사용
      prefs.sort((a, b) => (b.at || 0) - (a.at || 0));
      mode = prefs[0].view; mul = Number.isFinite(prefs[0].zoomMul) ? prefs[0].zoomMul : 1;
    } else {
      mode = 'town'; // 최초 진입 기본값 (이후엔 항상 저장된 시점을 따른다)
    }
    F.view = mode; F.zoomMul = clamp(mul, 0.85, 4.2); F.freeCam = false;
    applyView();
    persistViewOnly();
    if (DS.ui && DS.ui.onFieldView) DS.ui.onFieldView();
  }
  function persistViewOnly() {
    const g = DS.g; if (!g) return;
    const pref = { view: F.view, zoomMul: Math.round((F.zoomMul || 1) * 100) / 100, node: F.nodeId || null, at: Date.now() };
    g.fieldView = { view: pref.view, zoomMul: pref.zoomMul, at: pref.at };
    try { localStorage.setItem(VIEW_KEY, JSON.stringify(pref)); } catch (e) { }
  }
  function persistView() {
    const g = DS.g; if (!g) return;
    persistViewOnly();
    try { if (DS.saveToStorage) DS.saveToStorage(g, 'auto'); } catch (e) { }
  }
  F.persistView = persistView;
  F.savePos = function () { const g = DS.g; if (!g || !F.nodeId) return; g.fieldPos = { node: F.nodeId, x: Math.round(F.player.x), y: Math.round(F.player.y) }; };

  F.resize = function () {
    if (!F.canvas) return;
    const wrap = F.canvas.parentElement;
    const cw = wrap.clientWidth, ch = wrap.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    F.cw = cw; F.ch = ch; F.dpr = dpr;
    F._ins = null; F._blockRects = null;
    F.canvas.width = Math.round(cw * dpr); F.canvas.height = Math.round(ch * dpr);
    applyView();
  };

  /* ---------------- v6: 한 화면 Fit 뷰 (town / full / zoom) ---------------- */
  function townBox() {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const add = (x, y) => { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
    for (const b of ROLE_FAC) {
      add(b.x - b.w * 0.62, b.y - b.h * 1.06);
      add(b.x + b.w * 0.62, b.y + 20);
    }
    const p = F.portal || { x: 150, y: 660, w: 132, h: 176 };
    add(p.x - p.w / 2 - 16, p.y - p.h * 0.94 - 34);
    add(p.x + p.w / 2 + 16, p.y + 20);
    return { x0: x0 - 18, y0: y0 - 16, x1: x1 + 18, y1: y1 + 22 };
  }
  function pointInTown(x, y) {
    const b = townBox();
    const m = 70;
    return x >= b.x0 - m && x <= b.x1 + m && y >= b.y0 - m && y <= b.y1 + m;
  }
  function contentRect() {
    if (F.view === 'town') return townBox();
    return { x0: 0, y0: 0, x1: FW, y1: FH };
  }
  function safeInsets() {
    if (F._ins) return F._ins;
    const ins = { top: 8, right: 8, bottom: 8, left: 8 };
    if (F.canvas) {
      try {
        const cr = F.canvas.getBoundingClientRect();
        const topEl = document.querySelector('#scr-field .field-top');
        if (topEl) {
          const r = topEl.getBoundingClientRect();
          if (r.height > 0) ins.top = Math.max(8, Math.round(r.bottom - cr.top) + 6);
        }
      } catch (e) { }
    }
    F._ins = ins;
    return ins;
  }
  function clampCam() {
    if (!F.cw || !F.ch) return;
    const z = F.zoom, hw = F.cw / (2 * z), hh = F.ch / (2 * z);
    const rect = contentRect(), ins = safeInsets();
    // 안전 영역(상단 컨트롤·소지도 아래) 안에 내용이 모두 들어오면 카메라를 고정(중앙 정렬),
    // 확대해서 내용이 넘칠 때만 가장자리 범위 안에서 팬을 허용한다.
    const loX = rect.x1 - hw + ins.right / z, hiX = rect.x0 + hw - ins.left / z;
    if (loX <= hiX) F.cam.x = (loX + hiX) / 2;
    else { const a = rect.x0 + hw, b = rect.x1 - hw; F.cam.x = a <= b ? clamp(F.cam.x, a, b) : (rect.x0 + rect.x1) / 2; }
    if (F.view === 'zoom') {
      // v8 확대(걷기) 시점: 이름표가 좌상단 컨트롤 밑으로 들어가지 않도록 위쪽 여유를 허용하고
      // 플레이어를 화면 위쪽 1/3이 아닌 60% 부근에 둔다.
      const lo = rect.y0 + hh - (ins.top + 36) / z;
      const hi = Math.max(lo, rect.y1 - hh);
      F.cam.y = clamp(F.cam.y, lo, hi);
      return;
    }
    const loY = rect.y1 - hh + ins.bottom / z, hiY = rect.y0 + hh - ins.top / z;
    if (loY <= hiY) F.cam.y = (loY + hiY) / 2;
    else { const a = rect.y0 + hh, b = rect.y1 - hh; F.cam.y = a <= b ? clamp(F.cam.y, a, b) : (rect.y0 + rect.y1) / 2; }
  }
  // 확대(걷기) 시점의 카메라 목표 — 캐릭터를 상단 버튼·소지도 아래 안전한 높이에 둔다
  function zoomCamTarget() {
    const ins = safeInsets();
    const feetScreenY = Math.max(ins.top + 16 + 134 * F.zoom, F.ch * 0.56);
    return { x: F.player.x, y: F.player.y + (F.ch / 2 - feetScreenY) / F.zoom };
  }
  function fitZoomFor(view) {
    const ins = safeInsets();
    const availW = Math.max(120, F.cw - ins.left - ins.right), availH = Math.max(120, F.ch - ins.top - ins.bottom);
    if (view === 'full') return Math.min(availW / FW, availH / FH);
    if (view === 'zoom') return clamp(F.cw / 1450, 0.78, 1.25);
    const b = townBox();
    return Math.min(availW / (b.x1 - b.x0), availH / (b.y1 - b.y0));
  }
  function applyView() {
    if (!F.cw || !F.ch) return;
    F.fitZoom = Math.max(0.05, fitZoomFor(F.view));
    F.zoom = clamp(F.fitZoom * (F.zoomMul || 1), 0.05, 2.6);
    if (F.view === 'zoom') { const t = zoomCamTarget(); F.cam.x = t.x; F.cam.y = t.y; }
    else {
      const b = contentRect();
      F.cam.x = (b.x0 + b.x1) / 2; F.cam.y = (b.y0 + b.y1) / 2;
    }
    clampCam();
  }
  F.setView = function (mode, opts) {
    if (!F.viewModes.includes(mode)) mode = 'town';
    F.view = mode; F.zoomMul = 1; F.freeCam = false;
    applyView();
    if (!(opts && opts.silent)) persistView();
    if (DS.ui && DS.ui.onFieldView) DS.ui.onFieldView();
  };
  F.zoomBy = function (f) {
    const cx = F.cam.x, cy = F.cam.y;
    F.zoomMul = clamp((F.zoomMul || 1) * f, 0.85, 4.2);
    F.zoom = clamp(F.fitZoom * F.zoomMul, 0.05, 2.6);
    if (F.view === 'zoom') { const t = zoomCamTarget(); F.cam.x = t.x; F.cam.y = t.y; }
    else { F.cam.x = cx; F.cam.y = cy; clampCam(); }
    persistView();
    if (DS.ui && DS.ui.onFieldView) DS.ui.onFieldView();
  };
  function s2w(sx, sy) { return { x: (sx - F.cw / 2) / F.zoom + F.cam.x, y: (sy - F.ch / 2) / F.zoom + F.cam.y }; }
  function w2s(x, y) { return { x: (x - F.cam.x) * F.zoom + F.cw / 2, y: (y - F.cam.y) * F.zoom + F.ch / 2 }; }
  function maxY() { return F.layout && F.layout.coastal ? F.layout.coastY - 60 : FH - 46; }

  /* ---------------- 입력 ---------------- */
  function onKeyDown(e) {
    if (!visible() || modalOpen()) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (['arrowup', 'w', 'arrowdown', 's', 'arrowleft', 'a', 'arrowright', 'd'].includes(k)) {
      F.keys[k] = true; F.moveTarget = null; F.freeCam = false; e.preventDefault();
    } else if (k === 'e' || k === 'enter') {
      const near = nearestBuilding(110);
      if (near) openBuilding(near); else { const p = nearestPack(80); if (p) startPackBattle(p); }
      e.preventDefault();
    } else if (k === 'escape') {
      if (DS.ui.closeFieldDrawer) DS.ui.closeFieldDrawer();
      F.moveTarget = null;
    }
  }
  function onKeyUp(e) { const k = e.key.toLowerCase(); delete F.keys[k]; }

  /* ---------------- v6: 드래그(팬) vs 탭(선택/이동) 완전 분리 ---------------- */
  function dragThreshold(t) { return t === 'touch' ? 12 : 10; }
  function onDown(e) {
    if (!visible()) return;
    if (modalOpen()) return;
    if (e.button != null && e.button !== 0) return;
    if (F.drag) return;
    const r = F.canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    F.drag = { id: e.pointerId, sx, sy, camX: F.cam.x, camY: F.cam.y, moved: false, t: e.pointerType || 'mouse', downAt: performance.now() };
    try { F.canvas.setPointerCapture(e.pointerId); } catch (err) { }
  }
  function onMove(e) {
    const d = F.drag; if (!d || e.pointerId !== d.id) return;
    const r = F.canvas.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const dx = sx - d.sx, dy = sy - d.sy;
    if (!d.moved) {
      if (Math.hypot(dx, dy) > dragThreshold(d.t)) { d.moved = true; F.stats.drags++; F.moveTarget = null; }
      else return;
    }
    F.cam.x = d.camX - dx / F.zoom;
    F.cam.y = d.camY - dy / F.zoom;
    F.stats.panPx = Math.round(Math.hypot(dx, dy));
    if (F.view === 'zoom') F.freeCam = true;
    clampCam();
  }
  function endDrag(e, cancelled) {
    const d = F.drag; if (!d || (e && e.pointerId !== d.id)) return;
    F.drag = null;
    try { if (e && F.canvas.hasPointerCapture && F.canvas.hasPointerCapture(e.pointerId)) F.canvas.releasePointerCapture(e.pointerId); } catch (err) { }
    if (cancelled || d.moved) {
      // 드래그였으면 어떤 경우에도 시설 오픈·이동 명령·출항을 실행하지 않는다
      F.suppressTapUntil = performance.now() + 180;
      if (cancelled) F.stats.suppressed++;
      return;
    }
    if (performance.now() < F.suppressTapUntil) { F.stats.suppressed++; return; }
    tapAt(d.sx, d.sy);
  }
  function tapAt(sx, sy) {
    F.stats.taps++;
    const w = s2w(sx, sy);
    // 1) 보스 소굴 (야외)
    if (Math.hypot(w.x - F.boss.x, w.y - (F.boss.y - 50)) < 130 || Math.hypot(w.x - F.boss.x, w.y - F.boss.y) < 96) { F.stats.boss++; tryBoss(); return; }
    // 2) 시설 건물 — 탭하면 바로 패널 오픈
    for (const b of F.buildings) {
      if (Math.abs(w.x - b.x) < b.w * 0.6 && w.y > b.y - b.h - 26 && w.y < b.y + 34) { F.stats.opens++; openBuilding(b); return; }
    }
    // 3) 출구(세계지도)
    const pt = F.portal;
    if (Math.abs(w.x - pt.x) < 84 && w.y > pt.y - pt.h - 20 && w.y < pt.y + 28) { F.stats.portal++; DS.ui.toast('세계지도로 나갑니다.', 1200); DS.ui.showScreen('world'); return; }
    // 4) 땅 탭 → 그쪽으로 걸어간다 (몬스터 무리·보스에 부딪히면 전투)
    F.stats.moves++;
    F.moveTarget = { x: clamp(w.x, 40, FW - 40), y: clamp(w.y, 40, maxY()) };
    F.ripples.push({ x: F.moveTarget.x, y: F.moveTarget.y, t: 0 });
    if (F.view === 'zoom') F.freeCam = false;
  }

  /* ---------------- 이동/충돌 ---------------- */
  function buildingBlocked(nx, ny) {
    // 건물 몸체(지붕~벽)만 막는다 — 문 앞(b.y + 40~)은 자유롭게 드나들 수 있다
    for (const b of F.buildings) {
      const bx = b.x, by = b.y - b.h * 0.44, rx = b.w * 0.40, ry = b.h * 0.20;
      const dx = (nx - bx) / rx, dy = (ny - by) / ry;
      if (dx * dx + dy * dy < 1) return b;
    }
    return null;
  }
  F.teleport = function (x, y) {
    F.player.x = clamp(x, 40, FW - 40); F.player.y = clamp(y, 40, maxY());
    F.player.tx = F.player.x; F.player.ty = F.player.y; F.moveTarget = null;
    if (F.view === 'zoom') { const t = zoomCamTarget(); F.cam.x = t.x; F.cam.y = t.y; clampCam(); }
  };

  function nearestBuilding(rad) {
    // 문 앞 지점(b.y + 52)을 기준으로 판정 — 건물 그림 뒤/옆에 있을 때는 열리지 않는다
    for (const b of F.buildings) {
      const dx = Math.abs(F.player.x - b.x), dy = Math.abs(F.player.y - (b.y + 52));
      if (dx < Math.min(120, b.w * 0.46) && dy < rad) return b;
    }
    return null;
  }
  function nearestPack(rad) {
    let best = null, bd = rad;
    for (const p of F.packs) {
      if (p.respawnAt > F.time) continue;
      const d = Math.hypot(F.player.x - p.x, F.player.y - p.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function openBuilding(b) {
    F.moveTarget = null;
    if (b.fac === 'boss') { tryBoss(); return; }
    F.autoGuard = b.id;
    if (DS.ui.openFieldFacility) DS.ui.openFieldFacility(b.fac, b.name);
  }
  function tryBoss() {
    if (F.time < F.bossCool) return;
    F.bossCool = F.time + 3;
    F.moveTarget = null;
    persistView(); // 전투 전에 현재 시점을 확실히 저장
    DS.field.pendingReturn = 'field';
    DS.ui.startBoss();
  }

  /* ---------------- 전투 연결 ---------------- */
  function startPackBattle(p) {
    if (F.time < F.encCd) return;
    F.encCd = F.time + 4.5;
    F.activePack = p;
    F.moveTarget = null; F.keys = {};
    persistView(); // 전투 전에 현재 시점을 확실히 저장
    DS.field.pendingReturn = 'field';
    const g = DS.g;
    const enc = {
      pid: p.id, kind: p.kind, name: p.name, lv: p.lv, count: p.count, elite: false, bossId: null,
      region: DS.NODE[F.nodeId].region, mode: 'land', nodeId: F.nodeId, from: F.nodeId, to: F.nodeId,
      x: Math.round(p.x), y: Math.round(p.y), field: true, packId: p.id, at: Date.now(), state: 'battle'
    };
    DS.sfx && DS.sfx('encounter');
    const r = DS.battle.start({ kind: 'encounter', nodeId: F.nodeId, encounter: enc });
    if (!r.ok) { DS.ui.toast(r.msg); DS.field.pendingReturn = null; }
  }
  F.startPackBattleById = function (id) { const p = F.packs.find(x => x.id === id) || F.packs[0]; if (p) startPackBattle(p); };
  // 전투 종료 후 필드 복귀 처리
  F.afterBattle = function (res) {
    if (!res) return;
    const p = F.activePack;
    if (p) {
      if (res.win) { p.respawnAt = F.time + 40; }
      else if (res.retreat) { p.dazeUntil = F.time + 8; p.x += 0; }
      else { p.dazeUntil = F.time + 12; F.teleport(F.layout.spawn.x, F.layout.spawn.y); }
      F.activePack = null;
    }
    if (res.kind === 'boss' && res.win) F.bossCool = F.time + 12;
    F.encCd = F.time + 3.2;
    F.savePos();
  };

  /* ---------------- 틱 ---------------- */
  F.tick = function (dt) {
    F.time += dt;
    if (!F.ready || !F.layout) return;
    const g = DS.g;
    if (!g) return;
    if (modalOpen()) { F.player.moving = false; return; }
    const p = F.player;
    // 1) 입력 벡터 (키보드 + 패드)
    let ix = 0, iy = 0;
    if (F.keys['w'] || F.keys['arrowup'] || F.pad.up) iy -= 1;
    if (F.keys['s'] || F.keys['arrowdown'] || F.pad.down) iy += 1;
    if (F.keys['a'] || F.keys['arrowleft'] || F.pad.left) ix -= 1;
    if (F.keys['d'] || F.keys['arrowright'] || F.pad.right) ix += 1;
    const speed = 318;
    let moved = false;
    if (ix || iy) {
      const d = Math.hypot(ix, iy) || 1; ix /= d; iy /= d;
      movePlayer(ix * speed * dt, iy * speed * dt);
      p.dir = ix > 0.05 ? 1 : ix < -0.05 ? -1 : p.dir;
      moved = true; F.moveTarget = null;
    } else if (F.moveTarget) {
      const dx = F.moveTarget.x - p.x, dy = F.moveTarget.y - p.y, dd = Math.hypot(dx, dy);
      if (dd < 8) { const b = F.moveTarget.b; F.moveTarget = null; if (b) openBuilding(b); }
      else { const st = Math.min(dd, speed * dt); movePlayer(dx / dd * st, dy / dd * st); p.dir = dx > 0.5 ? 1 : dx < -0.5 ? -1 : p.dir; moved = true; }
    }
    p.moving = moved;
    if (moved) {
      p.bob += dt * 12.5;
      const si = Math.floor(p.bob / Math.PI);
      if (si !== p.stepIdx) { p.stepIdx = si; spawnStepDust(); }
      if (F.freeCam) F.freeCam = false;
    } else { p.bob = Math.max(0, p.bob - dt * 6); }
    // 2) 카메라 추적 — '확대'(걷기) 시점에서만 플레이어를 따라간다. 한눈에 보기(town/full)에서는 고정
    if (F.view === 'zoom' && !F.freeCam && !(F.drag && F.drag.moved)) {
      const t = zoomCamTarget(); const k = Math.min(1, dt * 5.5);
      F.cam.x += (t.x - F.cam.x) * k; F.cam.y += (t.y - F.cam.y) * k;
    }
    clampCam();
    // 3) 몬스터 무리 배회
    for (const pk of F.packs) {
      if (pk.respawnAt > F.time) continue;
      if (pk.dazeUntil > F.time) { pk.pauseT = 1; continue; }
      pk.t += dt;
      if (pk.pauseT > 0) { pk.pauseT -= dt; continue; }
      const tx = pk.hx + Math.cos(pk.ang) * pk.rad, ty = pk.hy + Math.sin(pk.ang) * pk.rad * 0.72;
      const dx = tx - pk.x, dy = ty - pk.y, dd = Math.hypot(dx, dy);
      if (dd < 10) { pk.ang += 0.5 + Math.random() * 1.8; pk.pauseT = 0.4 + Math.random() * 1.6; }
      else { pk.x += dx / dd * pk.spd * dt; pk.y += dy / dd * pk.spd * dt; pk.dir = dx < 0 ? -1 : 1; }
      // 플레이어와 충돌 → 조우!
      if (F.time >= F.encCd && Math.hypot(p.x - pk.x, p.y - pk.y) < 64) { startPackBattle(pk); return; }
    }
    // 4) 보스 소굴 접근 → 확인 다이얼로그
    if (Math.hypot(p.x - F.boss.x, p.y - F.boss.y) < 96 && !modalOpen()) tryBoss();
    // 5) 시설 문 앞 자동 열림 (한 번 들어가면 나올 때까지 반복 안 함)
    const nb = nearestBuilding(34);
    if (nb) { if (F.autoGuard !== nb.id) openBuilding(nb); }
    else if (F.autoGuard) { const gb = F.buildings.find(b => b.id === F.autoGuard); if (!gb || Math.abs(p.x - gb.x) > gb.w * 0.46 + 30 || Math.abs(p.y - (gb.y + 52)) > 130) F.autoGuard = null; }
    // 6) 출구 문 앞 안내 없음(수동)
    // 7) 물결/파티클/발밑 흙먼지
    for (const r of F.ripples) r.t += dt; F.ripples = F.ripples.filter(r => r.t < 0.7);
    for (const q of F.particles) { q.x += q.vx * dt; q.y += q.vy * dt + Math.sin(F.time * 1.3 + q.ph) * 8 * dt; if (q.x > 1800) q.x -= 1800; if (q.y > 1200) q.y -= 1200; }
    if (F.dusts.length) {
      for (const d of F.dusts) { d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= Math.max(0, 1 - 2.6 * dt); }
      F.dusts = F.dusts.filter(d => d.t < d.dur);
    }
  };
  // v8 보행: 발을 내딛을 때마다 발밑에 작은 흙먼지 퍼프 (그래픽 전용 — 시드 난수와 무관)
  function spawnStepDust() {
    const p = F.player; if (!p.moving) return;
    const n = 5;
    // 발끝에서 낮게 퍼지는 흰 먼지 몇 조각 — 크기를 작고 납작하게 유지해 '알'처럼 보이지 않게
    F.dusts.push({ x: p.x - p.dir * 2, y: p.y + 1.5, vx: -p.dir * 10, vy: -1.5, r: 4.6, t: 0, dur: 0.34 });
    for (let i = 0; i < n; i++) {
      F.dusts.push({ x: p.x - p.dir * (2 + Math.random() * 9), y: p.y + 1 + (Math.random() - 0.5) * 5, vx: -p.dir * (12 + Math.random() * 20), vy: -(4 + Math.random() * 9), r: 2.1 + Math.random() * 2.4, t: 0, dur: 0.34 + Math.random() * 0.2 });
    }
    if (F.dusts.length > 40) F.dusts.splice(0, F.dusts.length - 40);
  }
  // v10: 나무 줄기 충돌 — 숲을 가로지르지 않고 길·개활지로만 걸어 다닌다 (나무 위에 올라서는 느낌 제거)
  function treeBlocked(nx, ny) {
    const trees = F.layout && F.layout.trees; if (!trees) return false;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i]; const dx = nx - t.x, dy = ny - t.y;
      if (dx > 36 || dx < -36 || dy > 36 || dy < -36) continue;
      const r = 12.5 * t.s + 3;
      if (dx * dx + dy * dy < r * r) return true;
    }
    return false;
  }
  function movePlayer(dx, dy) {
    const p = F.player;
    const clampX = (nx) => clamp(nx, 44, FW - 44), clampYy = (ny) => clamp(ny, 70, maxY());
    const blockedAt = (nx, ny) => buildingBlocked(nx, ny) || treeBlocked(nx, ny);
    // 막히면 축별로 슬라이드
    const nx = clampX(p.x + dx), ny = clampYy(p.y + dy);
    if (!blockedAt(nx, ny)) { p.x = nx; p.y = ny; return; }
    if (!blockedAt(nx, p.y)) { p.x = nx; return; }
    if (!blockedAt(p.x, ny)) { p.y = ny; }
  }

  /* ---------------- 그리기 ---------------- */
  F.draw = function () {
    const ctx = F.ctx; if (!ctx || !F.cw) return;
    const g = DS.g;
    ctx.setTransform(F.dpr, 0, 0, F.dpr, 0, 0);
    ctx.clearRect(0, 0, F.cw, F.ch);
    ctx.fillStyle = '#1a2a22'; ctx.fillRect(0, 0, F.cw, F.ch);
    if (!F.ready || !F.terrain || !g) return;
    const z = F.zoom, cw = F.cw, ch = F.ch;
    ctx.setTransform(F.dpr * z, 0, 0, F.dpr * z, F.dpr * (cw / 2 - F.cam.x * z), F.dpr * (ch / 2 - F.cam.y * z));
    // 지형 (화면에 보이는 부분만 — fit 뷰에서는 음수 좌표가 나오므로 원본/대상 사각형을 따로 계산)
    const vx = F.cam.x - cw / (2 * z) - 20, vy = F.cam.y - ch / (2 * z) - 20, vw = cw / z + 40, vh = ch / z + 40;
    const sx0 = clamp(vx, 0, FW), sy0 = clamp(vy, 0, FH), sx1 = clamp(vx + vw, 0, FW), sy1 = clamp(vy + vh, 0, FH);
    if (sx1 > sx0 && sy1 > sy0) ctx.drawImage(F.terrain, sx0, sy0, sx1 - sx0, sy1 - sy0, sx0, sy0, sx1 - sx0, sy1 - sy0);
    // 낮빛·비네트 (지형 위)
    ctx.save();
    const lg = ctx.createRadialGradient(F.cam.x, F.cam.y, 120, F.cam.x, F.cam.y, Math.max(cw, ch) * 0.82 / z);
    lg.addColorStop(0, 'rgba(255,244,214,.06)'); lg.addColorStop(0.7, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(6,12,10,.34)');
    ctx.fillStyle = lg; ctx.fillRect(vx, vy, vw, vh);
    ctx.restore();

    // 클릭 파동
    for (const r of F.ripples) {
      const k = r.t / 0.7; ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffe6a1'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(r.x, r.y, 10 + k * 46, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(r.x, r.y, 4 + k * 20, 0, 7); ctx.stroke(); ctx.restore();
    }
    // 깊이 정렬: 나무/건물/출구/보스/플레이어/몬스터 — 발밑 y가 작은(뒤) 것부터
    const ents = [];
    const treeList = (F.layout && F.layout.trees) || [];
    for (const t of treeList) {
      if (t.x < vx - 130 || t.x > vx + vw + 130 || t.y < vy - 30 || t.y > vy + vh + 180) continue;
      ents.push({ y: t.y - 1, kind: 'tree', o: t });
    }
    for (const b of F.buildings) ents.push({ y: b.y, kind: 'b', o: b });
    ents.push({ y: F.portal.y, kind: 'portal', o: F.portal });
    ents.push({ y: F.boss.y, kind: 'boss', o: F.boss });
    ents.push({ y: F.player.y, kind: 'player', o: F.player });
    for (const pk of F.packs) if (pk.respawnAt <= F.time) ents.push({ y: pk.y, kind: 'pack', o: pk });
    ents.sort((a, b) => a.y - b.y);
    const treeReg = (F.layout && F.layout.node && F.layout.node.region) || 'joseon';
    for (const e of ents) {
      if (e.kind === 'tree') {
        const t = e.o, spr = treeSprite(t.pine, t.v, treeReg), sc = t.s;
        ctx.drawImage(spr, t.x - TREE_BX * sc, t.y - TREE_BY * sc, TREE_W * sc, TREE_H * sc);
      }
      else if (e.kind === 'b') drawBuilding(ctx, e.o, e.o.fac === 'boss' ? 'boss' : 'normal');
      else if (e.kind === 'portal') drawPortal(ctx, e.o);
      else if (e.kind === 'boss') drawBoss(ctx, e.o);
      else if (e.kind === 'pack') drawPack(ctx, e.o);
      else if (e.kind === 'player') drawPlayer(ctx, e.o);
    }
    // 화면에 보이는지 밖이면 스킵되지만 정렬상 문제없음 (캔버스가 클리핑)
    // v8: 발밑 흙먼지 퍼프 (보행 연출)
    for (const d of F.dusts) {
      const k = d.t / d.dur; if (k >= 1) continue;
      const rx = d.r * (0.8 + k * 1.9), ry = d.r * 0.48 * (0.8 + k * 0.8);
      ctx.save();
      // 흑갈색 그림자 테두리 + 밝은 먼지 — 밝은 흙길·풀밭 어디서나 또렷하게
      ctx.globalAlpha = (1 - k) * 0.34; ctx.fillStyle = '#6f5f45';
      ctx.beginPath(); ctx.ellipse(d.x, d.y + ry * 0.22, rx * 1.08, ry * 1.15, 0, 0, 7); ctx.fill();
      ctx.globalAlpha = (1 - k) * 0.85; ctx.fillStyle = '#fff4dc';
      ctx.beginPath(); ctx.ellipse(d.x, d.y, rx, ry, 0, 0, 7); ctx.fill();
      ctx.restore();
    }
    // 가까운 시설 안내 (상호작용 프롬프트)
    const nb = nearestBuilding(96);
    if (nb && !modalOpen() && F.autoGuard !== nb.id) {
      const sx = w2s(nb.x, nb.y - nb.h - 26);
      ctx.setTransform(F.dpr, 0, 0, F.dpr, 0, 0);
      drawPill(ctx, sx.x, sx.y, '▼ ' + (nb.fac === 'boss' ? '보스 소굴' : nb.name) + ' — 탭하여 이용', '#ffe6a1', 'rgba(14,26,28,.9)');
    }
    // 대기풍 파티클 (화면 좌표)
    ctx.setTransform(F.dpr, 0, 0, F.dpr, 0, 0);
    drawParticles(ctx);
    // v6→v10: 라벨은 화면 좌표에서 충돌·UI회피 자동 배치 — 축소 뷰는 시설 포함 전체, 확대 뷰는 무리·보스 이름
    drawScreenLabels(ctx, z >= 0.55);
    // 소지도(미니맵)
    if (F.minimapOn !== false) drawMinimap(ctx);
    // 안개/비네트 화면 테두리
    const vg = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.42, cw / 2, ch / 2, Math.max(cw, ch) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,8,8,.36)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, cw, ch);
  };

  function drawPill(ctx, x, y, text, fg, bg) {
    ctx.save();
    ctx.font = 'bold 13px "Noto Sans KR", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width + 26, bh = 28;
    const bx = clamp(x - tw / 2, 6, F.cw - tw - 6), by = Math.max(8, y - bh);
    ctx.beginPath(); roundRect(ctx, bx, by, tw, bh, 14); ctx.fillStyle = bg; ctx.fill();
    ctx.strokeStyle = 'rgba(232,188,99,.75)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = fg; ctx.fillText(text, bx + tw / 2, by + bh / 2 + 0.5);
    ctx.restore();
  }

  function drawBuilding(ctx, b, mode) {
    const lay = F.layout, pal = PAL[lay.node.region];
    const x = b.x, y = b.y, w = b.w, h = b.h;
    ctx.save();
    // 접지 그림자 (건물 아래 부드럽게)
    const shg = ctx.createRadialGradient(x + 4, y + 6, w * 0.1, x + 4, y + 6, w * 0.62);
    shg.addColorStop(0, 'rgba(6,10,6,.58)'); shg.addColorStop(0.7, 'rgba(6,10,6,.32)'); shg.addColorStop(1, 'rgba(6,10,6,0)');
    ctx.fillStyle = shg; ctx.beginPath(); ctx.ellipse(x + 4, y + 8, w * 0.62, 20, 0, 0, 7); ctx.fill();
    // 석축 기단
    const plH = Math.max(14, h * 0.11);
    ctx.fillStyle = pal.stoneDark; ctx.beginPath(); roundRect(ctx, x - w * 0.51, y - plH, w * 1.02, plH + 8, 5); ctx.fill();
    ctx.fillStyle = pal.stoneLight; ctx.fillRect(x - w * 0.51, y - plH, w * 1.02, 5);
    ctx.strokeStyle = 'rgba(40,34,24,.45)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - w * 0.51, y - plH + 7); ctx.lineTo(x + w * 0.51, y - plH + 7); ctx.stroke();
    // 벽체
    const wallW = w * 0.80, wallH = h * 0.50, wallTop = y - plH - wallH;
    const wg = ctx.createLinearGradient(x - wallW / 2, wallTop, x + wallW / 2, y - plH);
    wg.addColorStop(0, shade(pal.wall, 18)); wg.addColorStop(0.55, pal.wall); wg.addColorStop(1, shade(pal.wall, -34));
    ctx.fillStyle = wg; ctx.fillRect(x - wallW / 2, wallTop, wallW, wallH);
    ctx.strokeStyle = 'rgba(36,24,10,.6)'; ctx.lineWidth = 2.6; ctx.strokeRect(x - wallW / 2, wallTop, wallW, wallH);
    // 처마 그늘 (지붕이 벽에 드리우는 그림자)
    const es = ctx.createLinearGradient(0, wallTop, 0, wallTop + wallH * 0.42);
    es.addColorStop(0, 'rgba(10,8,4,.5)'); es.addColorStop(1, 'rgba(10,8,4,0)');
    ctx.fillStyle = es; ctx.fillRect(x - wallW / 2, wallTop, wallW, wallH * 0.42);
    // 기둥/창살
    const beams = 4;
    for (let i = 0; i <= beams; i++) {
      const bx = x - wallW / 2 + i * (wallW / beams);
      ctx.fillStyle = hexA(pal.wood, 0.9); ctx.fillRect(bx - 4, wallTop, 8, wallH);
    }
    ctx.fillStyle = hexA(pal.wood, 0.75); ctx.fillRect(x - wallW / 2, wallTop + wallH * 0.52, wallW, 6);
    // 창문 (한지 불빛)
    for (let i = 0; i < beams; i++) {
      if (i === Math.floor(beams / 2)) continue;
      const wx = x - wallW / 2 + i * (wallW / beams) + wallW / beams * 0.24, ww = wallW / beams * 0.52, wy = wallTop + wallH * 0.16, wh = wallH * 0.26;
      ctx.fillStyle = mode === 'boss' ? 'rgba(160,90,220,.55)' : 'rgba(255,214,130,.85)'; ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeStyle = hexA(pal.wood, 0.9); ctx.lineWidth = 2.4; ctx.strokeRect(wx, wy, ww, wh);
      ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();
    }
    // 문
    const doorW = Math.min(52, wallW * 0.24), doorH = wallH * 0.62;
    ctx.fillStyle = mode === 'boss' ? '#2a1638' : '#3a281a'; ctx.beginPath(); roundRect(ctx, x - doorW / 2, y - plH - doorH, doorW, doorH, 6); ctx.fill();
    ctx.fillStyle = hexA(pal.accent, 0.85); ctx.fillRect(x - 3, y - plH - doorH, 6, doorH);
    // 지붕 (곡선 기와)
    const roofTop = wallTop - h * 0.34, eave = wallW / 2 + w * 0.09;
    const rg = ctx.createLinearGradient(0, roofTop, 0, wallTop + 12);
    rg.addColorStop(0, pal.roofHi); rg.addColorStop(0.5, pal.roof); rg.addColorStop(1, shade(pal.roof, -22));
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(x - eave, wallTop + 6);
    ctx.quadraticCurveTo(x - eave * 0.82, wallTop - h * 0.08, x - w * 0.34, roofTop + 6);
    ctx.quadraticCurveTo(x - w * 0.12, roofTop - 8, x, roofTop - 10);
    ctx.quadraticCurveTo(x + w * 0.12, roofTop - 8, x + w * 0.34, roofTop + 6);
    ctx.quadraticCurveTo(x + eave * 0.82, wallTop - h * 0.08, x + eave, wallTop + 6);
    ctx.quadraticCurveTo(x + eave * 0.6, wallTop + 18, x + eave * 0.42, wallTop + 10);
    ctx.lineTo(x - eave * 0.42, wallTop + 10);
    ctx.quadraticCurveTo(x - eave * 0.6, wallTop + 18, x - eave, wallTop + 6);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(10,12,14,.85)'; ctx.lineWidth = 4; ctx.stroke();
    // 용마루
    ctx.fillStyle = shade(pal.roofHi, 22); ctx.beginPath(); roundRect(ctx, x - w * 0.34, roofTop + 2, w * 0.68, 12, 6); ctx.fill();
    ctx.fillStyle = pal.roof; ctx.beginPath(); ctx.arc(x, roofTop + 2, 9, 0, 7); ctx.fill();
    // 기와 줄
    ctx.strokeStyle = 'rgba(235,240,245,.16)'; ctx.lineWidth = 2.5;
    for (let i = -5; i <= 5; i++) {
      const k = i / 5.6, tx = x + k * w * 0.36, ty = roofTop + 6, bx2 = x + k * eave * 0.96, by2 = wallTop + 4;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo((tx + bx2) / 2 + k * 12, (ty + by2) / 2 - 4, bx2, by2); ctx.stroke();
    }
    // 처마 끝 장식
    ctx.strokeStyle = hexA(pal.accent, 0.85); ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x - eave - 4, wallTop + 4); ctx.lineTo(x - eave + 12, wallTop + 8); ctx.moveTo(x + eave + 4, wallTop + 4); ctx.lineTo(x + eave - 12, wallTop + 8); ctx.stroke();
    // 현판 (축소 뷰에서는 화면 좌표 라벨로 대신한다)
    if (F.zoom >= 0.55) {
      const label = b.name;
      ctx.font = 'bold 19px "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
      const tw = Math.max(64, ctx.measureText(label).width + 24), th = 30;
      const sx = x - tw / 2, sy = wallTop + wallH * 0.30 - th / 2;
      ctx.fillStyle = 'rgba(20,14,8,.35)'; ctx.beginPath(); roundRect(ctx, sx + 3, sy + 4, tw, th, 6); ctx.fill();
      ctx.fillStyle = '#f4e7c6'; ctx.beginPath(); roundRect(ctx, sx, sy, tw, th, 6); ctx.fill();
      ctx.strokeStyle = mode === 'boss' ? '#8a4fb0' : '#8a6426'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.fillStyle = mode === 'boss' ? '#5a2a78' : '#2a1c0c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, x, sy + th / 2 + 1);
    }
    // 등불
    for (const lx of [x - doorW - 22, x + doorW + 22]) {
      const ggl = ctx.createRadialGradient(lx, y - plH - doorH * 0.7, 2, lx, y - plH - doorH * 0.7, 44);
      ggl.addColorStop(0, mode === 'boss' ? 'rgba(196,120,255,.45)' : 'rgba(255,186,96,.5)'); ggl.addColorStop(1, 'rgba(255,186,96,0)');
      ctx.fillStyle = ggl; ctx.beginPath(); ctx.arc(lx, y - plH - doorH * 0.7, 44, 0, 7); ctx.fill();
      ctx.fillStyle = mode === 'boss' ? '#b06ae0' : '#e8873c'; ctx.beginPath(); ctx.ellipse(lx, y - plH - doorH * 0.7, 8, 11, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#4a3524'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(lx, wallTop + wallH * 0.5); ctx.lineTo(lx, y - plH - doorH * 0.7 - 11); ctx.stroke();
    }
    // 보스 소굴 표식 (해골 문양)
    if (mode === 'boss') {
      ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 30px system-ui'; ctx.textAlign = 'center'; ctx.fillText('☠', x, y - plH - doorH * 0.4);
      const pu = (F.time % 1.6) / 1.6; ctx.strokeStyle = 'rgba(196,120,255,' + (0.8 - pu * 0.7) + ')'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(x, y + 4, w * 0.62 + pu * 22, 30 + pu * 8, 0, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }
  function shade(hex, amt) {
    const c = hex.replace('#', ''); const n = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c, 16);
    const r = clamp(((n >> 16) & 255) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function drawPortal(ctx, pt) {
    const x = pt.x, y = pt.y, w = pt.w, h = pt.h;
    ctx.save();
    const pu = (F.time % 2) / 2;
    ctx.fillStyle = 'rgba(8,14,10,.3)'; ctx.beginPath(); ctx.ellipse(x, y + 8, w * 0.55, 18, 0, 0, 7); ctx.fill();
    // 돌 기둥 문
    ctx.fillStyle = '#8b8578'; ctx.fillRect(x - w / 2, y - h * 0.86, 30, h * 0.86); ctx.fillRect(x + w / 2 - 30, y - h * 0.86, 30, h * 0.86);
    ctx.fillStyle = '#a39c8c'; ctx.fillRect(x - w / 2 - 12, y - h * 0.94, w + 24, 30);
    ctx.fillStyle = '#6d6759'; ctx.fillRect(x - w / 2 - 12, y - h * 0.94, w + 24, 8);
    // 초록 포탈 소용돌이
    const g = ctx.createRadialGradient(x, y - h * 0.42, 4, x, y - h * 0.42, w * 0.44);
    g.addColorStop(0, 'rgba(190,255,220,.95)'); g.addColorStop(0.45, 'rgba(80,210,150,.8)'); g.addColorStop(1, 'rgba(30,120,90,.25)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y - h * 0.42, w * 0.34, h * 0.36, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(200,255,230,' + (0.85 - pu * 0.6) + ')'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(x, y - h * 0.42, w * 0.22 + pu * 26, h * 0.28 + pu * 12, 0, 0, 7); ctx.stroke();
    // 표지판 (축소 뷰에서는 화면 좌표 라벨로 대신)
    if (F.zoom >= 0.55) {
      ctx.font = 'bold 20px "Noto Sans KR", system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const label = '세계지도 출구';
      const tw = ctx.measureText(label).width + 24, sx = x - tw / 2, sy = y - h * 0.94 - 38;
      ctx.beginPath(); roundRect(ctx, sx, sy, tw, 30, 8); ctx.fillStyle = 'rgba(12,30,24,.9)'; ctx.fill(); ctx.strokeStyle = '#6fd6a4'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = '#c8ffe0'; ctx.fillText(label, x, sy + 16);
    }
    ctx.restore();
  }
  // v10: 바른 접지 그림자 — 발밑에 채워진 어두운 타원(부드러운 바깥 + 짙은 접촉 핵심)
  function groundShadow(ctx, x, y, rx, ry, alpha) {
    const a = alpha == null ? 1 : alpha;
    const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
    g.addColorStop(0, 'rgba(4,7,4,' + (0.68 * a) + ')'); g.addColorStop(0.55, 'rgba(4,7,4,' + (0.44 * a) + ')'); g.addColorStop(1, 'rgba(4,7,4,0)');
    ctx.save();
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(2,4,2,' + (0.5 * a) + ')'; ctx.beginPath(); ctx.ellipse(x, y, rx * 0.56, ry * 0.56, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  // v10: 확대 뷰에서 이름표가 화면 좌우 밖으로 잘리지 않게 월드 좌표로 보정
  function clampLabelX(centerX, tw) {
    const half = F.cw / (2 * F.zoom), left = F.cam.x - half + 10 / F.zoom, right = F.cam.x + half - 10 / F.zoom;
    return clamp(centerX - tw / 2, left, Math.max(left, right - tw));
  }
  function drawPack(ctx, pk) {
    const im = img('img/sprites/enemy_' + pk.kind + '.webp');
    const H = 74, sp = w2s(pk.x, pk.y);
    ctx.save();
    // 위험 링 — 지면에 눌러 붙은 납짝한 타원
    const near = Math.hypot(F.player.x - pk.x, F.player.y - pk.y) < 360;
    if (near) { ctx.strokeStyle = 'rgba(226,82,56,.42)'; ctx.lineWidth = 3; ctx.setLineDash([12, 10]); ctx.beginPath(); ctx.ellipse(pk.x, pk.y + 2, 74, 24, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    // 무리원 — 각자 발밑에 접지 그림자
    const wob = Math.sin(F.time * 3 + pk.hx * 0.01) * 0.8;
    for (let i = pk.count - 1; i >= 1; i--) {
      const side = (i % 2 ? 1 : -1) * Math.ceil(i / 2), mx = pk.x + side * 40, my = pk.y - 10 + Math.abs(side) * 5;
      groundShadow(ctx, mx, my + 1, 24, 8.5, 0.9);
      if (ready(im)) { const w = H * 0.72 * (im.naturalWidth / im.naturalHeight); ctx.save(); ctx.translate(mx, my); if (pk.dir < 0) ctx.scale(-1, 1); ctx.globalAlpha = 0.94; ctx.drawImage(im, -w / 2, -H * 0.72, w, H * 0.72); ctx.restore(); }
    }
    groundShadow(ctx, pk.x, pk.y + 2, 34, 12);
    if (ready(im)) { const w = H * (im.naturalWidth / im.naturalHeight); ctx.save(); ctx.translate(pk.x, pk.y - wob); if (pk.dir < 0) ctx.scale(-1, 1); ctx.drawImage(im, -w / 2, -H, w, H); ctx.restore(); }
    // v10: 이름표는 drawScreenLabels가 화면 좌표에서 충돌·UI회피 자동 배치로 그린다
    ctx.restore();
  }
  function drawBoss(ctx, b) {
    const im = img(b.sprite); const def = DS.BOSS[b.id];
    ctx.save();
    const pu = (F.time % 2.2) / 2.2;
    // 소굴 결계
    const grd = ctx.createRadialGradient(b.x, b.y, 20, b.x, b.y, b.r + 10);
    grd.addColorStop(0, 'rgba(150,70,220,.20)'); grd.addColorStop(0.72, 'rgba(90,40,160,.10)'); grd.addColorStop(1, 'rgba(90,40,160,0)');
    ctx.fillStyle = grd; ctx.beginPath(); ctx.ellipse(b.x, b.y, b.r + 10, (b.r + 10) * 0.6, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(214,160,96,.85)'; ctx.lineWidth = 5; ctx.setLineDash([20, 14]); ctx.lineDashOffset = -F.time * 18;
    ctx.beginPath(); ctx.ellipse(b.x, b.y, b.r * 0.82, b.r * 0.5, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(190,120,255,' + (0.85 - pu * 0.6) + ')'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(b.x, b.y, b.r * 0.82 + pu * 24, b.r * 0.5 + pu * 14, 0, 0, 7); ctx.stroke();
    // 바위 소굴 아치
    ctx.fillStyle = 'rgba(40,30,44,.85)'; ctx.beginPath(); ctx.ellipse(b.x, b.y - 10, 96, 74, 0, Math.PI, 0); ctx.lineTo(b.x + 96, b.y + 6); ctx.lineTo(b.x - 96, b.y + 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(20,10,28,.9)'; ctx.beginPath(); ctx.ellipse(b.x, b.y - 4, 58, 50, 0, Math.PI, 0); ctx.lineTo(b.x + 58, b.y + 4); ctx.lineTo(b.x - 58, b.y + 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(190,120,255,.5)'; ctx.beginPath(); ctx.ellipse(b.x, b.y - 6, 26, 20, 0, 0, 7); ctx.fill();
    // 보스 스프라이트 (금·보라 링) — 발밑에 채워진 접지 그림자
    const H = 168, wob = Math.sin(F.time * 2) * 1.2;
    groundShadow(ctx, b.x, b.y + 4, 56, 19);
    if (ready(im)) { const w = H * (im.naturalWidth / im.naturalHeight); ctx.drawImage(im, b.x - w / 2, b.y - H + wob, w, H); }
    // v10: 배지는 drawScreenLabels가 화면 좌표에서 충돌·UI회피 자동 배치로 그린다
    ctx.restore();
  }
  function drawPlayer(ctx, p) {
    const g = DS.g; const src = DS.heroSprite ? DS.heroSprite(g) : (HERO_SPR[g.heroClass] || HERO_SPR.leader); const im = img(src);
    const H = 104;
    const mv = p.moving;
    const step = mv ? Math.sin(p.bob) : 0;       // 걸음 위상(-1..1)
    const absStep = Math.abs(step);
    ctx.save();
    // ① v10 접지 그림자 — 발밑에 진하게 채워진 타원(허공에 뜬 느낌 제거). 걸음마다 살짝 수축
    const shW = 36 - absStep * 4, shH = 14 - absStep * 1.5;
    const sg = ctx.createRadialGradient(p.x, p.y + 2, 1, p.x, p.y + 2, shW);
    sg.addColorStop(0, 'rgba(3,6,3,.78)'); sg.addColorStop(0.5, 'rgba(3,6,3,.52)'); sg.addColorStop(1, 'rgba(3,6,3,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, shW, shH, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(1,3,2,.62)'; ctx.beginPath(); ctx.ellipse(p.x + p.dir * 1.5, p.y + 1.5, shW * 0.52, shH * 0.52, 0, 0, 7); ctx.fill();
    // ② 지면 금빛 표식 — 바닥에 눌러 붙인 가는 링
    ctx.strokeStyle = 'rgba(245,210,130,' + (mv ? 0.34 : 0.46 + 0.12 * Math.sin(F.time * 2)) + ')'; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 27, 9.6, 0, 0, 7); ctx.stroke();
    // ③ 스프라이트 — 발끝(p.y+2)이 항상 땅에 닿고, 걷기 중에는 작은 바운스 + 걸음 기울임
    if (ready(im)) {
      const w = H * (im.naturalWidth / im.naturalHeight);
      const bounce = mv ? absStep * 2.2 : Math.sin(F.time * 2.1) * 0.6;
      const lean = mv ? step * 0.05 : 0;
      ctx.save();
      ctx.translate(p.x + (mv ? step * 1.5 * p.dir : 0), p.y + 2 - bounce);
      ctx.rotate(lean * p.dir);                       // 회전축 = 발끝
      ctx.scale(p.dir, 1);
      ctx.drawImage(im, -w / 2, -H + 5, w, H);        // 스프라이트 아래 7px 여백 보정 → 발끝이 접지선에 닿는다
      ctx.restore();
    }
    // ④ 이름표 (머리 위)
    const label = g.name + ' Lv.' + g.hero.lv;
    ctx.font = 'bold 17px "Noto Sans KR", system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(label).width + 22, bx = p.x - tw / 2, by = p.y - H - 28;
    ctx.beginPath(); roundRect(ctx, bx, by, tw, 25, 8); ctx.fillStyle = 'rgba(10,22,24,.9)'; ctx.fill(); ctx.strokeStyle = 'rgba(240,205,120,.9)'; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = '#ffe9b4'; ctx.fillText(label, p.x, by + 13);
    ctx.restore();
  }
  function drawParticles(ctx) {
    const reg = F.layout ? F.layout.node.region : 'joseon';
    const col = reg === 'japan' ? '248,206,216' : reg === 'china' ? '236,214,164' : '206,226,150';
    ctx.save();
    for (const q of F.particles) {
      const sx = ((q.x - F.cam.x * 0.35) % (F.cw + 200) + F.cw + 200) % (F.cw + 200) - 100;
      const sy = ((q.y - F.cam.y * 0.35) % (F.ch + 200) + F.ch + 200) % (F.ch + 200) - 100;
      ctx.fillStyle = 'rgba(' + col + ',' + (q.a * (0.6 + 0.4 * Math.sin(F.time * 2 + q.ph))) + ')';
      ctx.beginPath(); ctx.ellipse(sx, sy, q.s, q.s * 0.55, Math.sin(F.time + q.ph) * 0.8, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  /* ---------------- v8: 축소 뷰 화면 좌표 라벨 — 충돌 없는 자동 배치(지시선·간략 라벨) ---------------- */
  const SHORT_FAC = { market: '교역소', weapon: '무기점', potion: '약재상', guild: '용병소', promote: '전직소', inn: '주막', store: '창고', fac: '생산', quest: '퀘스트', boss: '보스굴' };
  const MINI_FAC = { market: '교역', weapon: '무기', potion: '약재', guild: '용병', promote: '전직', inn: '주막', store: '창고', fac: '생산', quest: '퀘', boss: '보스굴' };
  // 화면 UI(상단 버튼·소지도·이동패드)가 점유하는 영역 — 라벨이 여기 들어가지 않는다
  function blockRects(cw, ch) {
    if (F._blockRects && F._blockRects.cw === cw && F._blockRects.ch === ch) return F._blockRects.rects;
    const out = [];
    try {
      const cr = F.canvas.getBoundingClientRect();
      const add = (el, pad) => {
        if (!el) return; const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
        out.push({ x: r.left - cr.left - pad, y: r.top - cr.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 });
      };
      add(document.querySelector('#scr-field .field-top'), 4);
      add(document.getElementById('fieldPad'), 4);
      add(document.getElementById('fieldHint'), 2);
    } catch (e) { }
    const mw = cw < 760 ? 100 : Math.min(214, cw * 0.19), mh = Math.round(mw * FH / FW);
    out.push({ x: cw - mw - 16, y: 2, w: mw + 18, h: mh + 28 });
    F._blockRects = { cw, ch, rects: out };
    return out;
  }
  function drawScreenLabels(ctx, zoomMode) {
    const cw = F.cw, ch = F.ch;
    if (!F.layout) return;
    const blocks = blockRects(cw, ch);
    const compact = cw < 560;
    const fs = zoomMode ? (compact ? 11.5 : 12.5) : (compact ? 9.5 : (cw < 900 ? 10.5 : 11.5));
    const th = Math.round(fs + (zoomMode ? 15 : 8));
    const items = [];
    if (!zoomMode) {
      // 시설 10곳 (보스굴 우선) — 축소 뷰에서만 화면 라벨로 표시 (확대 뷰는 건물 현판 사용)
      let ord = 0;
      for (const b of F.buildings) {
        const p = w2s(b.x, b.y - b.h * 1.0);
        if (p.x < -70 || p.y < -30 || p.x > cw + 70 || p.y > ch + 30) { ord++; continue; }
        const isBoss = b.fac === 'boss';
        items.push({ kind: 'fac', fac: b.fac, prio: isBoss ? 88 : 84 - ord, ax: p.x, ay: p.y, text: SHORT_FAC[b.fac] || b.name, mini: MINI_FAC[b.fac] || b.name, fg: isBoss ? '#e7c8ff' : '#ffeccb', bg: isBoss ? 'rgba(46,18,62,.94)' : 'rgba(10,22,24,.92)', border: isBoss ? 'rgba(200,140,255,.85)' : 'rgba(232,188,99,.72)' });
        ord++;
      }
      // 세계지도 출구
      { const pt = F.portal; const p = w2s(pt.x, pt.y - pt.h); if (!(p.x < -70 || p.y < -30 || p.x > cw + 70 || p.y > ch + 30)) items.push({ kind: 'portal', prio: 95, ax: p.x, ay: p.y, text: compact ? '출구' : '세계지도 출구', mini: '출구', fg: '#c8ffe0', bg: 'rgba(8,28,22,.92)', border: 'rgba(111,214,164,.85)' }); }
    }
    // 몬스터 무리 (레벨 배지 / 확대 뷰는 이름까지)
    for (const pk of F.packs) {
      if (pk.respawnAt > F.time) continue;
      const p = w2s(pk.x, pk.y - 74 * F.zoom - (zoomMode ? 8 : 2));
      if (p.x < -30 || p.y < -16 || p.x > cw + 30 || p.y > ch + 24) continue;
      items.push({ kind: 'pack', prio: 50, ax: p.x, ay: p.y, text: zoomMode ? (pk.name + ' Lv.' + pk.lv) : 'Lv.' + pk.lv, mini: 'Lv.' + pk.lv, fg: '#ffd9cc', bg: 'rgba(32,11,9,.92)', border: 'rgba(240,110,82,.78)' });
    }
    // 보스 소굴
    { const b = F.boss; const p = w2s(b.x, b.y - (zoomMode ? 168 : 150) * F.zoom - (zoomMode ? 12 : 6)); if (!(p.x < -70 || p.y < -30 || p.x > cw + 70 || p.y > ch + 50)) { const cleared = DS.g && DS.g.bossClears && DS.g.bossClears[b.id]; items.push({ kind: 'boss', prio: 100, ax: p.x, ay: p.y, text: zoomMode ? ((cleared ? '✓ ' : '') + '보스 Lv.' + b.lv + ' ' + b.title + ' ' + b.name) : '보스 Lv.' + b.lv, mini: '보스' + b.lv, fg: '#ffe0ad', bg: 'rgba(46,18,62,.95)', border: 'rgba(255,191,110,.88)' }); } }
    items.sort((a, b) => b.prio - a.prio);
    const placed = [];
    let skipped = 0, minis = 0;
    function blocked(r) {
      if (r.x < 2 || r.y < 2 || r.x + r.w > cw - 2 || r.y + r.h > ch - 2) return true;
      for (const b of blocks) if (r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y) return true;
      for (const p of placed) if (r.x < p.x + p.w + 2 && r.x + r.w + 2 > p.x && r.y < p.y + p.h + 2 && r.y + r.h + 2 > p.y) return true;
      return false;
    }
    const DIRS = [[0, -1], [0, 1], [1, 0], [-1, 0], [0.72, -0.72], [-0.72, -0.72], [0.72, 0.72], [-0.72, 0.72]];
    const RADS = [5, 11, 19, 29, 41, 55, 72, 92, 116, 144, 176];
    function tryPlace(it, text) {
      ctx.font = 'bold ' + fs + 'px "Noto Sans KR", system-ui, sans-serif';
      const tw = Math.ceil(ctx.measureText(text).width) + (compact ? 10 : 14);
      for (const r of RADS) {
        for (const d of DIRS) {
          if (r === 5 && d[0] !== 0) continue;
          const cx = it.ax + d[0] * (tw / 2 + r), cy = it.ay + d[1] * (th / 2 + r);
          const rect = { x: cx - tw / 2, y: cy - th / 2, w: tw, h: th };
          if (!blocked(rect)) return { rect, text };
        }
      }
      return null;
    }
    for (const it of items) {
      let got = tryPlace(it, it.text); let text = it.text; let mini = false;
      if (!got && String(it.mini) !== String(it.text)) { got = tryPlace(it, String(it.mini)); if (got) { text = String(it.mini); mini = true; } }
      if (!got) { skipped++; continue; }
      if (mini) minis++;
      const r = got.rect; placed.push(r);
      // 지시선 — 앵커에서 떨어뜨린 라벨은 가는 선으로 이어 준다
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      if (Math.hypot(cx - it.ax, cy - it.ay) > 20) {
        const ex = clamp(it.ax, r.x, r.x + r.w), ey = clamp(it.ay, r.y, r.y + r.h);
        ctx.save(); ctx.strokeStyle = it.border; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(it.ax, it.ay); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.fillStyle = it.fg; ctx.beginPath(); ctx.arc(it.ax, it.ay, 1.9, 0, 7); ctx.fill(); ctx.restore();
      }
      ctx.save();
      ctx.beginPath(); roundRect(ctx, r.x, r.y, r.w, r.h, 7); ctx.fillStyle = it.bg; ctx.fill();
      ctx.strokeStyle = it.border; ctx.lineWidth = 1.15; ctx.stroke();
      ctx.fillStyle = it.fg; ctx.font = 'bold ' + fs + 'px "Noto Sans KR", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, cx, cy + 0.5);
      ctx.restore();
    }
    F.lastLabels = { total: items.length, placed: placed.length, skipped, minis, rects: placed.map(r => ({ x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.w * 10) / 10, h: Math.round(r.h * 10) / 10 })) };
    F.stats.labelStats = F.lastLabels;
  }
  function drawMinimap(ctx) {
    const cw = F.cw, ch = F.ch;
    const compact = cw < 760;
    const mw = compact ? 100 : Math.min(214, cw * 0.19), mh = Math.round(mw * FH / FW);
    const mx = cw - mw - 10, my = 10;
    ctx.save();
    ctx.beginPath(); roundRect(ctx, mx - 4, my - 4, mw + 8, mh + 8, 9); ctx.fillStyle = 'rgba(8,16,18,.74)'; ctx.fill();
    ctx.strokeStyle = 'rgba(232,188,99,.65)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.save(); ctx.beginPath(); roundRect(ctx, mx, my, mw, mh, 5); ctx.clip();
    ctx.globalAlpha = 0.92; if (F.thumb) ctx.drawImage(F.thumb, mx, my, mw, mh); ctx.globalAlpha = 1;
    const sx = mw / FW, sy = mh / FH;
    // 시설: 청(일반)·노(핵심 교역소/여관)
    for (const b of F.buildings) {
      const gold = b.fac === 'market' || b.fac === 'inn';
      ctx.fillStyle = b.fac === 'boss' ? '#c88cff' : (gold ? '#ffd166' : '#5ad0ff');
      const s = b.fac === 'market' ? 3.4 : 2.6;
      ctx.fillRect(mx + b.x * sx - s, my + (b.y - b.h * 0.35) * sy - s, s * 2, s * 2);
    }
    // 출구(포탈): 초록
    ctx.fillStyle = '#5cf0a0'; ctx.beginPath(); ctx.arc(mx + F.portal.x * sx, my + F.portal.y * sy, 3.6, 0, 7); ctx.fill();
    // 일반 몹: 빨간 점
    for (const pk of F.packs) {
      if (pk.respawnAt > F.time) continue;
      ctx.fillStyle = '#ff5a48'; ctx.beginPath(); ctx.arc(mx + pk.x * sx, my + pk.y * sy, 2.4, 0, 7); ctx.fill();
    }
    // 보스: 보라/금 큰 점
    const pu = (F.time % 1.4) / 1.4;
    ctx.fillStyle = '#c07cff'; ctx.beginPath(); ctx.arc(mx + F.boss.x * sx, my + F.boss.y * sy, 4.2, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,120,' + (0.95 - pu * 0.7) + ')'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(mx + F.boss.x * sx, my + F.boss.y * sy, 4.2 + pu * 5, 0, 7); ctx.stroke();
    // 내 위치: 흰 점 + 금 테두리
    const px = mx + F.player.x * sx, py = my + F.player.y * sy;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, py, 3.2, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffcf66'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(px, py, 5.4, 0, 7); ctx.stroke();
    // 현재 화면에 보이는 범위 사각형
    const vwW = F.cw / F.zoom, vwH = F.ch / F.zoom;
    const rx0 = clamp(mx + (F.cam.x - vwW / 2) * sx, mx, mx + mw), ry0 = clamp(my + (F.cam.y - vwH / 2) * sy, my, my + mh);
    const rx1 = clamp(mx + (F.cam.x + vwW / 2) * sx, mx, mx + mw), ry1 = clamp(my + (F.cam.y + vwH / 2) * sy, my, my + mh);
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.3; ctx.strokeRect(rx0, ry0, Math.max(2, rx1 - rx0), Math.max(2, ry1 - ry0));
    ctx.restore();
    // 라벨
    ctx.fillStyle = 'rgba(255,236,196,.88)'; ctx.font = 'bold 10px "Noto Sans KR", system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('소지도 · ' + DS.NODE[F.nodeId].name, mx + 2, my + mh + 8);
    ctx.restore();
  }

  /* ---------------- 테스트/검증용 ---------------- */
  F.debug = function () {
    return {
      nodeId: F.nodeId, world: [FW, FH], cw: F.cw, ch: F.ch, zoom: F.zoom, fitZoom: F.fitZoom, zoomMul: F.zoomMul, view: F.view, cam: { x: Math.round(F.cam.x), y: Math.round(F.cam.y) },
      player: { x: Math.round(F.player.x), y: Math.round(F.player.y) },
      townBox: townBox(), insets: safeInsets(), dragging: !!(F.drag && F.drag.moved), suppressTapUntil: F.suppressTapUntil, stats: Object.assign({}, F.stats),
      buildings: F.buildings.map(b => ({ id: b.id, name: b.name, x: b.x, y: b.y, w: b.w, h: b.h })), portal: F.portal,
      packs: F.packs.map(p => ({ id: p.id, kind: p.kind, name: p.name, lv: p.lv, count: p.count, x: Math.round(p.x), y: Math.round(p.y) })),
      boss: F.boss, minimapOn: F.minimapOn, terrain: !!F.terrain,
      savedView: DS.g && DS.g.fieldView ? Object.assign({}, DS.g.fieldView) : null,
      labels: F.lastLabels ? { total: F.lastLabels.total, placed: F.lastLabels.placed, skipped: F.lastLabels.skipped, minis: F.lastLabels.minis, rects: F.lastLabels.rects } : null,
      dusts: F.dusts.length
    };
  };
  F.overlapCount = function () {
    const L = F.lastLabels; if (!L) return null;
    let n = 0; const rs = L.rects;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      if (a.x < b.x + b.w - 0.5 && a.x + a.w - 0.5 > b.x && a.y < b.y + b.h - 0.5 && a.y + a.h - 0.5 > b.y) n++;
    }
    const out = blockRects(F.cw, F.ch);
    let uiHit = 0;
    for (const a of rs) for (const b of out) if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) uiHit++;
    return { overlaps: n, uiOverlaps: uiHit, placed: L.placed, total: L.total, skipped: L.skipped };
  };
  F.screenPos = function (worldX, worldY) { return w2s(worldX, worldY); };
  F.W = FW; F.H = FH;
})();
