'use strict';
/* ============================================================
   동방상단 — 실시간 전략 전투
   ============================================================ */
(function () {
  const DS = window.DS;
  const FW = 1000;
  const B = DS.battle = {
    canvas: null, ctx: null, dpr: 1, cw: 0, ch: 0, scale: 1, ox: 0, oy: 0, FH: 620, uf: 1,
    active: false, S: null, // 전투 상태
    time: 0, initialized: false,
    bg: {}, onEnd: null, hudTimer: 0,
    pointer: null, box: null,
    lastHud: ''
  };

  function loadImg(src, cache) { if (cache[src]) return cache[src]; const im = new Image(); im.src = src; cache[src] = im; return im; }

  /* ---------- 스프라이트 · 전장 배경 에셋 ---------- */
  const SPR = {
    hero: { leader: 'img/sprites/hero_leader.webp', warrior: 'img/sprites/hero_warrior.webp', merchant: 'img/sprites/hero_merchant.webp', scholar: 'img/sprites/hero_scholar.webp' },
    heroF: { leader: 'img/sprites/hero_female_leader.webp', warrior: 'img/sprites/hero_female_warrior.webp', merchant: 'img/sprites/hero_female_merchant.webp', scholar: 'img/sprites/hero_female_scholar.webp' },
    merc: { spear: 'img/sprites/merc_spear.webp', archer: 'img/sprites/merc_archer.webp', mage: 'img/sprites/merc_mage.webp', healer: 'img/sprites/merc_healer.webp', shield: 'img/sprites/merc_shield.webp', scholar: 'img/sprites/merc_scholar.webp', summoner: 'img/sprites/merc_summoner.webp', porter: 'img/sprites/merc_porter.webp' },
    spirit: 'img/sprites/spirit.webp',
    enemy: function (kind) { return 'img/sprites/enemy_' + (kind || 'bandit') + '.webp'; },
    boss: function (id) { return 'img/sprites/boss_' + String(id || '').replace(/^b_/, '') + '.webp'; },
    bg: { joseon_road: 'img/bg/bg_joseon_road.webp', joseon_port: 'img/bg/bg_joseon_port.webp', japan_road: 'img/bg/bg_japan_road.webp', japan_port: 'img/bg/bg_japan_port.webp', china_road: 'img/bg/bg_china_road.webp', china_port: 'img/bg/bg_china_port.webp', sea: 'img/bg/bg_sea.webp' }
  };
  const IMGC = {};
  function asset(src) { if (!src) return null; if (!IMGC[src]) { const i = new Image(); i.src = src; IMGC[src] = i; } return IMGC[src]; }
  function assetReady(im) { return im && im.complete && im.naturalWidth > 0; }
  function preloadAssets() {
    if (preloadAssets.done) return; preloadAssets.done = true;
    const list = [];
    for (const k in SPR.hero) list.push(SPR.hero[k]);
    for (const k in SPR.heroF) list.push(SPR.heroF[k]);
    for (const k in SPR.merc) list.push(SPR.merc[k]);
    for (const k in SPR.bg) list.push(SPR.bg[k]);
    list.push(SPR.spirit);
    ['bandit', 'beast', 'crab', 'bat', 'pirate', 'ninja', 'soldier', 'oni', 'sorcerer', 'ghost', 'serpent', 'tiger', 'samurai', 'archer', 'bear', 'dragon', 'octopus', 'seaking'].forEach(k => list.push(SPR.enemy(k)));
    DS.BOSS_LIST.forEach(b => list.push(SPR.boss(b.id)));
    list.forEach(src => { const i = new Image(); i.src = src; IMGC[src] = i; });
  }
  function spriteFor(u) {
    if (u.side === 'ally') {
      if (u.refType === 'hero') { const map = u.gender === 'female' ? SPR.heroF : SPR.hero; return map[u.cls] || map.leader || SPR.hero.leader; }
      if (u.refType === 'summon') return SPR.spirit;
      return SPR.merc[u.cls] || SPR.merc.spear;
    }
    if (u.isBoss && u.boss && u.boss.id) return SPR.boss(u.boss.id);
    return SPR.enemy(u.kind);
  }
  function bgKeyFor(S) {
    if (S.mode === 'sea') return 'sea';
    const node = DS.NODE[S.nodeId];
    const region = (node && node.region) || S.region || 'joseon';
    if (S.kind === 'encounter') return region + '_road';
    const coastal = node ? DS.neighbors(S.nodeId).some(n => n.type === 'sea') : false;
    return region + (coastal ? '_port' : '_road');
  }
  const ATK_DUR = 0.28, HIT_DUR = 0.2;
  const STEP = 0.033; // v8: 고정 시뮬 스텝(초) — 실시간 전투와 ⚡결과가 같은 스텝·같은 시드 난수로 재현된다
  // 적 이름 뒤 '무리' 중복 방지 ('낭인 무리 무리' → '낭인 무리')
  function withMuri(name) { const n = String(name || '적').trim(); return /무리$/.test(n) ? n : n + ' 무리'; }

  /* ---------- v6: 패권전식 공통 전술 4종 (쿨다운 + Ready 펄스 + 발동 배너 + 피해 절감 집계) ---------- */
  /* ---------- v8: 병종 3각 상성 — 보병 > 궁병 > 술사 > 보병 ---------- */
  const ROLE = {
    melee:  { key: 'melee',  name: '보병', icon: '🛡', color: '#f0c46a', glyph: '보' },
    archer: { key: 'archer', name: '궁병', icon: '🏹', color: '#86dfa8', glyph: '궁' },
    caster: { key: 'caster', name: '술사', icon: '✨', color: '#c7a4ff', glyph: '술' }
  };
  const COUNTER = {
    melee:  { melee: 1.0, archer: 1.25, caster: 0.85 },
    archer: { melee: 0.85, archer: 1.0, caster: 1.25 },
    caster: { melee: 1.25, archer: 0.85, caster: 1.0 }
  };
  B.ROLE = ROLE; B.COUNTER = COUNTER;
  /* ---------- v8: 패권전 핵심 메커니즘 이식 파라미터 (전열·후열 / 사기·패주 / 수동 전술 4종) ---------- */
  const TUNE = {
    MORALE_DMG: 0.58, MORALE_MELEE: 1.15, MORALE_RANGED: 0.4, MORALE_BURN: 2.8,
    MORALE_CHARGE: 2.5, MORALE_FLANK: 2.2, MORALE_LOW: 0.5, MORALE_VOLLEY: 4,
    CMD_SHOCK: 20, CMD_LAST_STAND: 6, CMD_LAST_STAND_RATIO: 1.8,
    MORALE_REGEN: 2.6, MORALE_REGEN_DELAY: 2.6,
    FLANK_MULT: 1.28, KNOCK_DECAY: 7.5,
    VOLLEY_CD: 15, VOLLEY_MULT: 0.72, VOLLEY_SECOND: 0.24, VOLLEY_STANCE: 4, VOLLEY_STANCE_ATK: 1.10, VOLLEY_RANGE: 1.1,
    FIRE_CD: 18, FIRE_RADIUS: 135, FIRE_DUR: 4.0, FIRE_BURST: 0.45, FIRE_DOT: 0.07, FIRE_ATK_DOWN: -0.15, FIRE_MORALE: -4,
    CHARGE_CD: 16, CHARGE_STEP: 250, CHARGE_RADIUS: 90, CHARGE_MULT: 0.78, CHARGE_STUN: 0.5, CHARGE_BOSS_STUN: 0.25,
    CHARGE_KNOCK: 55, CHARGE_DEF_DOWN: -0.18, CHARGE_ATK_DOWN: -0.12, CHARGE_DEBUFF_T: 4, CHARGE_MORALE: -5,
    RALLY_CD: 20, RALLY_ATK: 0.20, RALLY_DMG_RED: -0.25, RALLY_MOVE: 0.12, RALLY_MORALE: 22, RALLY_HP: 0.03, RALLY_T: 8,
    AUTO_ATK: 0.92, // 자동 지휘의 대가(수동 전술을 직접 쓰면 이 화력이 살아난다)
    TIME_LIMIT: 240,
    // v9: 전투 템포 — 시작 시 아군 화력·적 체력풀을 어림해 목표 전투 시간에 맞추는 피해 계수(양측 대칭)
    PACE_TARGET_NORM: 20, PACE_K_NORM: 1.45, PACE_NORM_MIN: 0.085, PACE_NORM_MAX: 0.45,
    PACE_TARGET_BOSS: 30, PACE_K_BOSS: 1.45, PACE_BOSS_MIN: 0.18, PACE_BOSS_MAX: 0.7,
    // v9: 보스 타격 상한 — 한 방이 보스 최대체력의 이 비율을 넘지 못한다(전술 몰아쓰기로 순삭 방지)
    BOSS_HIT_CAP: 0.055,
    // v9: 수동 전술이 보스에게 가하는 피해 배율
    TACTIC_BOSS_K: 0.55,
    // v9: 열세 완충 — 지고 있는 아군(손실률이 더 빠른 쪽)이 받는 피해·사기 피해 완화
    UNDERDOG_DR: 0.30, UNDERDOG_MR: 0.50, UNDERDOG_MIN: 0.55,
  };
  B.TUNE = TUNE;
  // v9: 전투 템포 계수 — 시작 시 아군 화력과 적 전체 체력풀·방어를 어림해, 잘 싸운 자동 전투가 목표 시간에 닿도록 피해량을 조절
  //   (양측 피해에 같은 계수가 곱해지므로 전투 승패·손실률은 그대로, 전투 길이만 늘어난다)
  function computePace(S) {
    const allies = S.units.filter(u => u.side === 'ally' && u.refType !== 'summon');
    const enemies = S.units.filter(u => u.side === 'enemy');
    if (!allies.length || !enemies.length) return 0.3;
    const isBoss = !!(S.bossDef || S.kind === 'boss');
    const eLv = enemies.reduce((a, u) => a + (u.level || 1), 0) / enemies.length;
    const hp = enemies.reduce((a, u) => a + (u.maxHp || 1), 0);
    const defAvg = enemies.reduce((a, u) => a + (u.def || 0), 0) / enemies.length;
    const mitig = 100 / (100 + defAvg * 1.4);
    const heroLv = Math.max.apply(null, allies.map(u => u.refType === 'hero' ? u.level : 1));
    let dps = 0;
    for (const u of allies) {
      const ls = levelScale(u.level, eLv, u.refType === 'hero');
      const cb = commandBonus(u, heroLv);
      dps += (u.atk || 10) * Math.max(0.3, u.aspd || 1) * ls * cb * mitig * 0.92;
    }
    dps = Math.max(1, dps);
    const raw = hp / dps;
    const target = isBoss ? TUNE.PACE_TARGET_BOSS : TUNE.PACE_TARGET_NORM;
    const lift = isBoss ? TUNE.PACE_K_BOSS : TUNE.PACE_K_NORM;
    const lo = isBoss ? TUNE.PACE_BOSS_MIN : TUNE.PACE_NORM_MIN;
    const hi = isBoss ? TUNE.PACE_BOSS_MAX : TUNE.PACE_NORM_MAX;
    return DS.clamp(raw * lift / target, lo, hi);
  }
  // v9: 양군 남은 체력 풀(최대 대비 얼마나 잃었는지)
  function hpPool(side) {
    const S = B.S; let cur = 0, max = 0;
    for (const u of S.units) {
      if (u.side !== side) continue;
      if (u.refType === 'summon') { if (u.alive) cur += Math.max(0, u.hp); continue; }
      max += u.maxHp || 0; if (u.alive) cur += Math.max(0, u.hp);
    }
    return { cur, max: Math.max(1, max) };
  }
  function underdogK(t, moraleOnly) {
    if (!t || t.side !== 'ally') return 1;
    const a = hpPool('ally'), e = hpPool('enemy');
    const aLost = 1 - a.cur / a.max, eLost = 1 - e.cur / e.max;
    const diff = aLost - eLost;
    if (diff <= 0.06) return 1;
    const k = moraleOnly ? TUNE.UNDERDOG_MR : TUNE.UNDERDOG_DR;
    return Math.max(TUNE.UNDERDOG_MIN, 1 - k * Math.min(1, diff / 0.5));
  }
  const TACTICS = {
    volley: { name: '일제사격', icon: '🏹', cd: TUNE.VOLLEY_CD, color: '#ffe6a1' },
    fire:   { name: '화공',     icon: '🔥', cd: TUNE.FIRE_CD, color: '#ff9a5a' },
    charge: { name: '돌격',     icon: '🐎', cd: TUNE.CHARGE_CD, color: '#ffd166' },
    rally:  { name: '함성',     icon: '📣', cd: TUNE.RALLY_CD, color: '#8ff0c0' }
  };
  const TACTIC_ORDER = ['volley', 'fire', 'charge', 'rally'];
  B.TACTICS = TACTICS;
  function bsfx(kind) { if (B.S && B.S.simulating) return; if (DS.sfx) DS.sfx(kind); }
  function mulberry(seed) { let a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // 전투 규칙(피해·치명타·사기·AI 등)은 전부 시드 난수만 사용한다 → ⚡결과·헤드리스 검증이 같은 시드에서 동일 결과
  function rnd() { const S = B.S; return S && S.rnd ? S.rnd() : Math.random(); }
  // 그래픽 전용 난수(화면 흔들림·숫자 위치 등) — 시드 난수를 소모하지 않는다
  function vr() { return Math.random(); }
  function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
  function isRangedUnit(u) {
    if (!u || u.isBoss) return false;
    if (u.cls === 'archer' || u.weaponClass === 'bow') return true;
    if (u.atkKind === 'ranged' || u.atkKind === 'magic' || u.magic) return true;
    if (u.range >= 120) return true;
    return false;
  }

  B.init = function (canvas) {
    B.canvas = canvas; B.ctx = canvas.getContext('2d');
    B.shake = 0; B.shakeT = 0;
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    window.addEventListener('resize', function () { if (B.active) B.resize(); });
    document.addEventListener('keydown', onBattleKey);
  };
  function onBattleKey(e) {
    const S = B.S; if (!B.active || !S || S.done) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space') { e.preventDefault(); B.cmdPause(); return; }
    const m = /^Digit([1-9])$/.exec(e.code || '');
    if (m) {
      const n = parseInt(m[1], 10) - 1;
      const sel = S.selected.map(byUid).filter(u => u && u.alive && u.side === 'ally');
      if (!sel.length) return;
      const sid = sel[0].skills[n]; if (!sid) return;
      e.preventDefault(); B.cmdSkill(sid);
    }
  }

  B.resize = function () {
    if (!B.canvas) return;
    const wrap = B.canvas.parentElement;
    const cw = wrap.clientWidth || window.innerWidth, ch = wrap.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    B.cw = cw; B.ch = ch; B.dpr = dpr;
    B.canvas.width = Math.round(cw * dpr); B.canvas.height = Math.round(ch * dpr);
    B.FH = DS.clamp(Math.round(1000 * ch / Math.max(1, cw)), 460, 2100);
    B.scale = Math.min(cw / FW, ch / B.FH);
    B.ox = (cw - FW * B.scale) / 2; B.oy = (ch - B.FH * B.scale) / 2;
    B.uf = DS.clamp(B.FH / 620, 1, 2.1);
    computeArena();
    if (B.S) { clampAllUnits(); computeArena(); }
  };
  // v9: 실제 전장 무대 — 상단 HUD와 하단 지휘 패널에 가리지 않는 세로 범위를 계산해 진형·이동 경계로 쓴다
  B.arena = { yTop: 0, yBot: 0 };
  function computeArena() {
    if (B.headless || !B.canvas) { B.arena = { yTop: B.FH * 0.14, yBot: B.FH * 0.86 }; return B.arena; }
    const topEl = document.getElementById('battleTop'), botEl = document.getElementById('battleBottom');
    const topH = topEl ? topEl.getBoundingClientRect().height : 100;
    const botH = botEl ? botEl.getBoundingClientRect().height : 160;
    const sc = B.scale || 1;
    const yTop = DS.clamp((topH + 4) / sc, B.FH * 0.07, B.FH * 0.45);
    const yBot = DS.clamp(B.FH - (botH + 6) / sc, B.FH * 0.48, B.FH * 0.95);
    B.arena.yTop = yTop; B.arena.yBot = Math.max(yTop + 80, yBot);
    B.hudBotH = botH; B.hudTopH = topH;
    return B.arena;
  }
  function arena() { return (B.arena && B.arena.yBot > B.arena.yTop) ? B.arena : computeArena(); }
  function clampFieldY(y, pad) { const ar = arena(); const a = ar.yTop + (pad == null ? 8 : pad), b = ar.yBot - (pad == null ? 4 : pad); return DS.clamp(y, a, b > a ? b : a); }
  B.arenaInfo = function () { return Object.assign({}, arena()); };
  function s2f(sx, sy) { return { x: (sx - B.ox) / B.scale, y: (sy - B.oy) / B.scale }; }

  /* ---------- 시작 ---------- */
  B.start = function (opts) {
    const st = DS.g; if (!st) return { ok: false, msg: '게임 데이터가 없습니다.' };
    const hs = DS.heroStats(st);
    if (st.hero.hp <= 0) return { ok: false, msg: '주인공의 체력이 0입니다. 여관에서 회복하세요.' };
    const enc = opts.kind === 'encounter' ? (opts.encounter || null) : null;
    if (opts.kind === 'encounter' && !enc) return { ok: false, msg: '조우 정보가 없습니다.' };
    const nodeId = opts.nodeId || (enc && enc.nodeId) || st.node;
    const node = DS.NODE[nodeId];
    let enemies = [], title = '', sub = '', bossDef = null, bossId = null, huntIdx = null;
    const bossRef = (opts.kind === 'boss') ? DS.NODE_BOSS[nodeId] : (enc && enc.bossId ? DS.BOSS[enc.bossId] : null);
    if (opts.kind === 'boss') {
      if (!bossRef) return { ok: false, msg: '이 마을에는 보스가 없습니다.' };
      bossDef = bossRef; bossId = bossRef.id;
      title = bossDef.title + ' · ' + bossDef.name;
      sub = '권장 Lv.' + bossDef.lv + (st.bossClears[bossDef.id] ? ' · 토벌 완료' : '');
    } else if (enc && bossRef) {
      bossDef = bossRef; bossId = bossRef.id;
      title = bossDef.title + ' · ' + bossDef.name;
      sub = '보스 순찰대 · Lv.' + bossDef.lv;
    } else if (enc) {
      title = withMuri(enc.name);
      sub = (DS.REGIONS[enc.region] ? DS.REGIONS[enc.region].name : '') + ' ' + (enc.mode === 'sea' ? '해로' : '육로') + (enc.field ? ' 필드' : ' 조우') + ' · Lv.' + enc.lv;
    } else {
      huntIdx = opts.huntIdx;
      const h = node.hunt[huntIdx];
      title = withMuri(h.name); sub = '사냥터 · Lv.' + h.lv;
    }
    const seed = (opts.seed != null) ? (opts.seed >>> 0) : ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
    const S = {
      opts, kind: opts.kind, nodeId, bossId, huntIdx, bossDef, title, sub,
      region: node.region, mode: enc ? enc.mode : null, encounter: enc,
      time: 0, paused: false, speed: 2, resolving: false, simulating: false,
      auto: !!st.settings.autoBattle,
      units: [], zones: [], fx: [], fallen: [], fleeing: [], combo: { n: 0, t: 0 }, selected: [], logs: [],
      seed, rnd: mulberry(seed), hitstop: 0, timeLimit: TUNE.TIME_LIMIT, flash: null,
      endTimer: null, endResult: null, done: false, inspect: null, box: null, msgTimer: 0, msg: '',
      enemyDefs: [], startHp: {}, startTroops: 0, startHpSum: 0,
      // v8 전술 상태 (쿨다운·사용 횟수·피해 절감 집계)
      tactics: { volley: 0, fire: 0, charge: 0, rally: 0 }, tacticUses: 0, tacticSaved: 0, tacticBanner: null, burnZones: [],
      initCount: { ally: 0, enemy: 0 }, initSoldiers: { ally: 0, enemy: 0 }, pace: 1
    };
    B.S = S; B.active = true; B.pointer = null; B.box = null; B.hudTimer = 0; B.shake = 0; B.shakeT = 0; B.acc = 0; B.cam = null;
    B.resize();
    preloadAssets();
    loadImg(DS.REGIONS[node.region].scene, B.bg);
    S.bgSrc = SPR.bg[bgKeyFor(S)] || SPR.bg.joseon_road;
    asset(S.bgSrc);

    // 아군
    const heroU = allyFromHero(st, hs);
    S.units.push(heroU);
    const mercs = DS.activeMercs(st).slice(0, 11);
    for (const m of mercs) S.units.push(allyFromMerc(st, m));
    // 적군
    if (opts.kind === 'boss' || (enc && bossDef)) {
      const b = bossDef, lv = b.lv;
      const bossUnit = enemyFromSpec({ name: b.name, kind: b.kind, lv, hp: b.hp, atk: b.atk, def: b.def, boss: b, color: b.color, size: 1.7, aspd: 0.8, move: 86, range: 52 });
      bossUnit.isBoss = true; bossUnit.phases = (b.phases || []).map(p => Object.assign({}, p, { used: false }));
      bossUnit.patterns = b.patterns.map(p => Object.assign({}, p));
      bossUnit.patTimer = 2.2; bossUnit.patIdx = 0;
      enemies.push(bossUnit);
      const adds = [];
      for (const a of (b.adds || [])) for (let i = 0; i < a.count; i++) adds.push(a);
      const extra = Math.min(4, Math.floor(lv / 9));
      for (let i = 0; i < extra; i++) {
        const kinds = ['bandit', 'soldier', 'pirate', 'ninja'];
        const kd = kinds[i % kinds.length];
        adds.push({ name: mobName(kd), kind: kd, hpMul: 0.34, atkMul: 0.55 });
      }
      for (let i = 0; i < Math.min(adds.length, 8); i++) {
        const a = adds[i];
        const base = mobStats(a.kind, Math.max(1, lv - 2));
        enemies.push(enemyFromSpec({ name: a.name || mobName(a.kind), kind: a.kind, lv: Math.max(1, lv - 2), hp: Math.round(base.hp * (a.hpMul ? a.hpMul * 2.2 : 1)), atk: Math.round(base.atk * (a.atkMul ? a.atkMul * 1.5 : 1)), def: Math.round(base.def * 0.8), size: base.size * 0.9, range: base.range, aspd: base.aspd, move: base.move, magic: base.magic }));
      }
    } else if (enc) {
      const base = mobStats(enc.kind, enc.lv);
      const cnt = Math.min(8, Math.max(1, enc.count || 3));
      for (let i = 0; i < cnt; i++) {
        const lead = i === 0 && enc.elite;
        enemies.push(enemyFromSpec({
          name: enc.name, kind: enc.kind, lv: enc.lv,
          hp: Math.round(base.hp * (lead ? 1.35 : 1) * (0.94 + 0.12 * (i % 3 === 0 ? 1 : 0.5))),
          atk: Math.round(base.atk * (lead ? 1.2 : 1)), def: base.def, size: base.size, range: base.range, aspd: base.aspd, move: base.move, magic: base.magic, color: base.color
        }));
      }
      S.huntLv = enc.lv;
    } else {
      const h = node.hunt[huntIdx];
      const base = mobStats(h.kind, h.lv);
      const cnt = Math.min(8, h.count);
      for (let i = 0; i < cnt; i++) {
        enemies.push(enemyFromSpec({ name: h.name, kind: h.kind, lv: h.lv, hp: Math.round(base.hp * (0.92 + 0.16 * (i % 3 === 0 ? 1 : 0.5))), atk: base.atk, def: base.def, size: base.size, range: base.range, aspd: base.aspd, move: base.move, magic: base.magic, color: base.color }));
      }
      S.huntLv = h.lv;
    }
    // 배치 — v8: 병종 역할·진형(전열/후열)에 따른 대열
    placeSide(S.units.filter(u => u.side === 'ally'), true);
    placeSide(enemies, false);
    S.units.push(...enemies);
    S.pace = computePace(S); // v9: 편성·적 정보가 다 모인 뒤 전투 템포를 정한다
    for (const u of S.units) S.startHp[u.uid] = u.hp;
    S.initCount.ally = S.units.filter(u => u.side === 'ally').length;
    S.initCount.enemy = S.units.filter(u => u.side === 'enemy').length;
    S.initSoldiers.ally = sideSoldiers('ally');
    S.initSoldiers.enemy = sideSoldiers('enemy');
    S.startHpSum = S.units.filter(u => u.side === 'ally').reduce((a, u) => a + u.maxHp, 0);
    S.startTroops = S.units.filter(u => u.side === 'ally').reduce((a, u) => a + (u.troops || 0), 0);

    if (B.headless) return { ok: true };
    document.body.classList.add('in-battle');
    DS.ui.showScreen('battle');
    updateHud(true);
    // v9: HUD 높이를 실측해 실제 무대(상·하단에 가리지 않는 범위)에 맞춰 진형을 다시 앉힌다
    computeArena();
    placeSide(S.units.filter(u => u.side === 'ally'), true);
    placeSide(S.units.filter(u => u.side === 'enemy'), false);
    for (const u of S.units) { u.px = u.x; u.py = u.y; }
    bsfx(opts.kind === 'boss' || bossDef ? 'boss' : 'open');
    addMsg(enc && !bossDef ? '조우! ' + withMuri(enc.name) + ' — 길을 막아섰다!' : (bossDef ? S.bossDef.title + ' ' + S.bossDef.name + '이(가) 나타났다!' : S.title + ' 출현!'));
    return { ok: true };
  };

  /* ---------- v9: 좌(아군)·우(적군) 대형 배치 — 전열은 앞줄, 후열은 뒷줄에 지그재그 대열로 늘어선다 ---------- */
  function placeSide(list, ally) {
    const S = B.S; const f = B.uf; const st = DS.g;
    const rows = { front: [], back: [] };
    list.forEach(u => {
      let row = null;
      if (ally && u.refType === 'hero') row = 'front'; // 상단주는 항상 전열에서 지휘
      else if (ally && u.refType === 'merc' && st && st.formation && st.formation[u.refId]) row = st.formation[u.refId] === 'back' ? 'back' : 'front';
      if (!row) row = (u.role === 'melee' && !u.isBoss) ? 'front' : 'back';
      if (u.isBoss) row = 'front';
      u.row = row; (row === 'front' ? rows.front : rows.back).push(u);
    });
    const ar = arena();
    const yLab = 90 * B.uf; // 이름표·체력바가 상단 HUD 밑으로 숨지 않게 남기는 여유
    const yTop = ar.yTop + yLab, yBot = Math.max(yTop + 30, ar.yBot - 10), span = yBot - yTop, midY = (yTop + yBot) / 2;
    const dir = ally ? 1 : -1;
    const xFront = ally ? 322 : FW - 322;
    const xBack = ally ? 176 : FW - 176;
    const colGap = 58;
    for (const row of ['front', 'back']) {
      const arr = rows[row]; const n = arr.length; if (!n) continue;
      // 전열은 근접을 앞에, 후열은 원거리·지원을 뒤에 (보스는 따로 중앙에)
      arr.sort((a, b) => (a.isBoss ? 1 : 0) - (b.isBoss ? 1 : 0) || ((a.role === 'melee' ? 0 : 1) - (b.role === 'melee' ? 0 : 1)));
      const nonBoss = arr.filter(u => !u.isBoss);
      const perColMax = B.FH > 820 ? 5 : 4;
      const cols = Math.max(1, Math.ceil(nonBoss.length / perColMax));
      const perCol = Math.max(1, Math.ceil(nonBoss.length / cols));
      nonBoss.forEach((u, i) => {
        const col = Math.floor(i / perCol), idx = i % perCol;
        const inCol = Math.min(perCol, nonBoss.length - col * perCol);
        let yy = inCol <= 1 ? midY : yTop + span * (idx / (inCol - 1));
        if (col % 2 === 1 && inCol > 1) yy += span / (inCol - 1) * 0.42; // 지그재그 대열
        yy = DS.clamp(yy, yTop, yBot);
        const baseX = row === 'front' ? xFront : xBack;
        let x = baseX - dir * col * colGap;
        x = DS.clamp(x, 60, FW - 60);
        u.x = x; u.y = yy; u.tx = x; u.ty = yy; u.laneY = yy; u.homeX = x; u.facing = ally ? 0 : Math.PI; u.kbX = 0; u.kbY = 0;
      });
      for (const u of arr) if (u.isBoss) {
        u.x = ally ? 322 : FW - 322; u.y = midY; u.tx = u.x; u.ty = u.y; u.laneY = midY; u.homeX = u.x; u.facing = ally ? 0 : Math.PI; u.kbX = 0; u.kbY = 0;
      }
    }
  }
  function clampAllUnits() {
    if (!B.S) return;
    for (const u of B.S.units) { u.x = DS.clamp(u.x, 48, FW - 48); u.y = clampFieldY(u.y, 4); }
  }
  // v9: 부대의 남은 병사 수(지휘관 1 + 살아 있는 병사)
  function unitSoldiers(u) { return 1 + (u.soldiers ? u.soldiers.filter(s => s.alive).length : 0); }
  function sideSoldiers(side) {
    const S = B.S; if (!S) return 0;
    let n = 0; for (const u of S.units) if (u.side === side && u.alive) n += unitSoldiers(u);
    return n;
  }
  // v9: 체력이 줄면 병사 대열이 눈에 보이게 얇아진다
  function syncSoldiers(u) {
    if (!u || !u.soldiers || !u.soldiers.length) return;
    const n = u.soldiers.length;
    const aliveN = u.alive ? DS.clamp(Math.ceil(n * DS.clamp(u.hp / Math.max(1, u.maxHp), 0, 1)), 0, n) : 0;
    for (let i = 0; i < n; i++) {
      const s = u.soldiers[i], want = i < aliveN;
      if (s.alive !== want) {
        s.alive = want;
        if (!want) {
          s.deadT = 0.001;
          if (B.S && !B.S.simulating && vr() < 0.6) fx({ type: 'dust', x: u.x + (s.ox || 0) * B.uf, y: u.y + (s.oy || 0) * B.uf, r: 12 * B.uf, color: '#c9b48a', dur: 0.45 });
        }
      }
    }
  }
  let uidSeq = 0;
  /* ---------- v8: 부대(스쿼드) 공통 필드 — 사기·패주·병사 대열·역할(보병/궁병/술사) ---------- */
  function makeSoldiers(n, role) {
    const pat = role === 'melee' ? [[-30, -15], [-30, 13], [-56, -4], [-56, 21], [-56, -24], [-82, 6], [-82, 26]]
      : role === 'archer' ? [[-26, -16], [-28, 15], [-50, -6], [-52, 22], [-76, 4], [-74, -26]]
        : [[-24, -16], [-26, 12], [-48, -4], [-48, 20], [-70, 0]];
    const out = [];
    for (let i = 0; i < n; i++) out.push({ ox: pat[i % pat.length][0], oy: pat[i % pat.length][1], alive: true, deadT: 0, phase: rnd() * 6.28, walk: rnd() * 6.28, atk: 0 });
    return out;
  }
  function initCombatUnit(u) {
    u.morale = 100; u.maxMorale = 100; u.routed = false;
    u.volleyT = 0; u.inspireT = 0; u.kbX = 0; u.kbY = 0; u.moving = false; u.hurtAt = -99;
    u.baseSoldiers = u.soldiers ? u.soldiers.length : 0;
    u.troops = u.baseSoldiers ? u.baseSoldiers * 10 : 0;
    return u;
  }
  function allySoldierCount(u) {
    if (u.refType === 'hero') return 5;
    switch (u.cls) { case 'shield': return 6; case 'spear': return 6; case 'porter': return 4; case 'archer': return 5; case 'merchant': return 5; case 'mage': return 4; case 'scholar': return 4; case 'summoner': return 4; case 'healer': return 3; default: return 4; }
  }
  function enemySoldierCount(u) {
    if (u.magic || u.atkKind === 'magic') return 4;
    switch (u.kind) { case 'soldier': return 5; case 'samurai': return 5; case 'pirate': return 4; case 'bandit': return 4; case 'ninja': return 3; case 'oni': return 4; case 'octopus': return 4; case 'archer': return 4; default: return 3; }
  }
  function roleOfAlly(u) {
    if (u.refType === 'hero') { if (u.atkKind === 'ranged') return 'archer'; if (u.atkKind === 'magic') return 'caster'; return 'melee'; }
    const c = u.cls;
    if (c === 'archer' || c === 'merchant') return 'archer';
    if (c === 'mage' || c === 'scholar' || c === 'summoner' || c === 'healer') return 'caster';
    return 'melee';
  }
  function roleOfEnemy(u) {
    if (u.kind === 'archer' || u.weaponClass === 'bow') return 'archer';
    if (u.magic || u.atkKind === 'magic' || ['bat', 'sorcerer', 'ghost', 'serpent', 'dragon', 'seaking'].indexOf(u.kind) >= 0) return 'caster';
    if (u.range >= 120) return 'archer';
    return 'melee';
  }
  // 출진 준비 UI에서 쓰는 역할 조회
  B.roleOfClass = function (classId, isHero, atkKind) { return roleOfAlly({ refType: isHero ? 'hero' : 'merc', cls: classId, atkKind: atkKind || 'melee' }); };
  function allyFromHero(st, hs) {
    const u = {
      uid: 'u' + (uidSeq++), side: 'ally', refType: 'hero', refId: 'hero', name: st.name, level: st.hero.lv,
      portrait: DS.heroPortrait ? DS.heroPortrait(st) : DS.HERO_CLASSES[st.heroClass].portrait, gender: DS.genderKey ? DS.genderKey(st) : 'male', cls: st.heroClass, weaponClass: st.heroClass === 'warrior' ? 'sword' : st.heroClass === 'merchant' ? 'sword' : st.heroClass === 'scholar' ? 'staff' : 'sword',
      skills: hs.skills, atkKind: hs.atkKind, magic: hs.magic, hp: Math.max(1, Math.min(hs.maxHp, st.hero.hp || hs.maxHp)), maxHp: hs.maxHp,
      mp: Math.min(hs.maxMp, Math.max(0, st.hero.mp || 0)), maxMp: hs.maxMp, atk: hs.atk, def: hs.def, range: hs.range, aspd: hs.aspd, move: hs.move,
      x: 0, y: 0, tx: 0, ty: 0, target: null, order: 'idle', cd: 0, skillCds: {}, queuedSkill: null, buffs: [], stunUntil: 0, rootUntil: 0, slowUntil: 0, alive: true, selected: false, color: '#3f7d8c', size: 1,
      atkT: 0, hitT: 0, moveT: 0, px: 0, py: 0, isCommander: true, isHero: true
    };
    u.role = roleOfAlly(u);
    u.soldiers = makeSoldiers(allySoldierCount(u), u.role);
    return initCombatUnit(u);
  }
  function allyFromMerc(st, m) {
    const ms = DS.mercStats(st, m), c = DS.MERC_CLASSES[m.classId];
    const wc = m.classId === 'spear' ? 'spear' : m.classId === 'archer' ? 'bow' : m.classId === 'mage' ? 'staff' : m.classId === 'healer' ? 'staff' : m.classId === 'shield' ? 'shield' : m.classId === 'scholar' ? 'fan' : m.classId === 'summoner' ? 'orb' : 'pack';
    const u = {
      uid: 'u' + (uidSeq++), side: 'ally', refType: 'merc', refId: m.id, name: m.name, level: m.lv,
      portrait: c.portrait, cls: m.classId, weaponClass: wc,
      skills: ms.skills, atkKind: ms.atkKind, magic: ms.magic, hp: Math.max(1, Math.min(ms.maxHp, m.hp || ms.maxHp)), maxHp: ms.maxHp,
      mp: Math.min(ms.maxMp, Math.max(0, m.mp || 0)), maxMp: ms.maxMp, atk: ms.atk, def: ms.def, range: ms.range, aspd: ms.aspd, move: ms.move,
      x: 0, y: 0, tx: 0, ty: 0, target: null, order: 'idle', cd: 0, skillCds: {}, queuedSkill: null, buffs: [], stunUntil: 0, rootUntil: 0, slowUntil: 0, alive: true, selected: false, color: c.color, size: 1,
      atkT: 0, hitT: 0, moveT: 0, px: 0, py: 0
    };
    u.role = roleOfAlly(u);
    u.soldiers = makeSoldiers(allySoldierCount(u), u.role);
    return initCombatUnit(u);
  }
  function mobStats(kind, lv) {
    let hp = 45 + lv * 22 + lv * lv * 0.55, atk = 6 + lv * 1.7, def = 2 + lv * 0.9, range = 40, aspd = 0.85, move = 105, magic = false, size = 1, color = '#8a4a3a';
    switch (kind) {
      case 'beast': move = 128; hp *= 1.05; atk *= 1.05; color = '#8b6b45'; break;
      case 'tiger': hp *= 1.25; atk *= 1.1; move = 128; color = '#d5d0c2'; break;
      case 'bear': hp *= 1.6; atk *= 1.15; move = 92; size = 1.25; color = '#4a352c'; break;
      case 'crab': hp *= 1.3; def *= 1.3; move = 78; size = 1.15; color = '#33657a'; break;
      case 'bat': range = 170; atk *= 0.85; move = 122; magic = true; size = 0.8; color = '#5a4a6a'; break;
      case 'octopus': hp *= 1.8; atk *= 1.1; range = 120; move = 82; size = 1.25; color = '#7a4a6a'; break;
      case 'pirate': hp *= 1.1; atk *= 1.05; color = '#7a4433'; break;
      case 'ninja': aspd = 1.2; move = 130; color = '#3d3a55'; break;
      case 'soldier': def *= 1.2; color = '#5a6470'; break;
      case 'samurai': hp *= 1.15; atk *= 1.1; color = '#8f2f28'; break;
      case 'oni': hp *= 1.5; atk *= 1.15; aspd = 0.7; size = 1.3; move = 90; color = '#a33a2c'; break;
      case 'sorcerer': range = 200; magic = true; atk *= 1.05; move = 92; color = '#4d3b6b'; break;
      case 'ghost': range = 170; magic = true; move = 96; color = '#8a9ec0'; break;
      case 'serpent': range = 160; magic = true; hp *= 1.2; move = 100; size = 1.2; color = '#3d8a8f'; break;
      case 'dragon': range = 170; magic = true; hp *= 1.5; move = 86; size = 1.5; color = '#3a6fa0'; break;
      case 'archer': range = 220; move = 100; color = '#4c6b4a'; break;
      case 'seaking': hp *= 1.8; range = 180; magic = true; size = 1.7; color = '#2f6e8e'; break;
    }
    return { hp: Math.round(hp), atk: Math.round(atk), def: Math.round(def), range, aspd, move, magic, size, color };
  }
  function mobName(kind) {
    return ({ bandit: '산적', beast: '들짐승', crab: '게', bat: '박쥐', octopus: '문어', pirate: '해적', ninja: '닌자', soldier: '병사', samurai: '무사', oni: '오니', sorcerer: '술사', ghost: '원혼', serpent: '이무기', dragon: '해룡', tiger: '호랑이', bear: '곰', archer: '궁수' })[kind] || '적';
  }
  function enemyFromSpec(o) {
    const u = {
      uid: 'u' + (uidSeq++), side: 'enemy', refType: o.boss ? 'boss' : 'enemy', refId: o.boss ? o.boss.id : null, name: o.name, level: o.lv,
      kind: o.kind, boss: o.boss || null, isBoss: !!o.boss,
      hp: o.hp, maxHp: o.hp, mp: 0, maxMp: 0, atk: o.atk, def: o.def, range: o.range, aspd: o.aspd, move: o.move, magic: !!o.magic,
      atkKind: o.magic ? 'magic' : (o.range > 120 ? 'ranged' : 'melee'),
      x: 0, y: 0, tx: 0, ty: 0, target: null, order: 'idle', cd: 0.4 + rnd() * 0.5, skillCds: {}, queuedSkill: null, buffs: [], stunUntil: 0, rootUntil: 0, slowUntil: 0,
      alive: true, selected: false, color: o.color || '#8a4a3a', size: o.size || 1, skills: [],
      weaponClass: o.magic ? 'orb' : (o.kind === 'archer' ? 'bow' : (o.kind === 'sorcerer' ? 'orb' : (o.kind === 'pirate' ? 'sword' : (o.kind === 'soldier' ? 'spear' : 'sword')))),
      atkT: 0, hitT: 0, moveT: 0, px: 0, py: 0
    };
    u.role = u.isBoss ? (u.atkKind === 'melee' ? 'melee' : (u.magic ? 'caster' : 'archer')) : roleOfEnemy(u);
    u.soldiers = u.isBoss ? [] : makeSoldiers(enemySoldierCount(u), u.role);
    return initCombatUnit(u);
  }

  /* ---------- 유틸 ---------- */
  function byUid(uid) { const S = B.S; if (!S) return null; return S.units.find(u => u.uid === uid) || null; }
  function alive(side) { return B.S.units.filter(u => u.side === side && u.alive); }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function buffVal(u, stat) { let v = 0; for (const b of u.buffs) if (b.stat === stat && b.until > B.S.time) v += b.val; return v; }
  function addBuff(u, stat, val, dur) { u.buffs = u.buffs.filter(b => !(b.stat === stat && Math.abs(b.val - val) < 0.001)); u.buffs.push({ stat, val, until: B.S.time + dur }); }
  function effSpeed(u) { let s = u.move * 1.25 * B.uf * (1 + buffVal(u, 'move')); if (u.slowUntil > B.S.time) s *= 0.55; if (u.rootUntil > B.S.time) s = 0; if (u.stunUntil > B.S.time) s = 0; return s; }
  function addMsg(t) { const S = B.S; if (!S || S.simulating) return; S.msg = t; S.msgTimer = 2.6; S.logs.unshift(t); if (S.logs.length > 12) S.logs.length = 12; }
  function fx(o) { if (!B.S || B.S.simulating) return; o.t = 0; B.S.fx.push(o); }
  function addText(x, y, txt, color, opts) {
    if (!B.S || B.S.simulating) return;
    opts = opts || {};
    B.S.fx.push({ type: 'text', x, y, txt, color: color || '#fff', t: 0, dur: opts.crit ? 1.15 : 0.95, size: opts.size || 14, crit: !!opts.crit, tag: opts.tag || '', delay: opts.delay || 0 });
  }
  function shake(mag, dur) { B.shake = Math.max(B.shake || 0, mag); B.shakeT = Math.max(B.shakeT || 0, dur || 0.15); }
  // v9: 카메라 펀치 — 큰 타격·전술 발동 순간 아주 짧게 확대하며 무게감을 준다
  function camPunch(z, dur, x, y) { if (!B.S || B.S.simulating) return; B.cam = { z: z == null ? 0.045 : z, dur: dur || 0.32, t: 0, x: x == null ? FW / 2 : x, y: y == null ? B.FH / 2 : y }; }
  // v8: 히트스톱(미세 정지) · 섬광 — 시뮬레이션에는 영향 없는 연출
  function hitstop(sec) { const S = B.S; if (!S || S.simulating) return; S.hitstop = Math.max(S.hitstop || 0, sec); }
  function flash(a, color) { const S = B.S; if (!S || S.simulating) return; S.flash = { a: a, color: color || '#fff', t: 0, dur: 0.24 }; }
  function nearestEnemy(u, maxDist) {
    let best = null, bd = maxDist == null ? Infinity : maxDist;
    for (const e of B.S.units) { if (!e.alive || e.side === u.side) continue; const d = dist(u, e); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  function lowestAlly(ratio) {
    let best = null, bv = Infinity;
    for (const a of B.S.units) { if (!a.alive || a.side !== 'ally') continue; const v = ratio ? a.hp / a.maxHp : a.hp; if (v < bv) { bv = v; best = a; } }
    return best;
  }
  function pickBossTarget(boss) {
    const allies = alive('ally'); if (!allies.length) return null;
    const healer = allies.find(a => a.alive && a.refType === 'merc' && a.cls === 'healer' && a.hp / a.maxHp < 0.6);
    if (healer && rnd() < 0.3) return healer;
    const r = rnd();
    if (r < 0.4) return allies[Math.floor(rnd() * allies.length)];
    allies.sort((a, b) => dist(boss, a) - dist(boss, b));
    return allies[Math.min(allies.length - 1, Math.floor(rnd() * Math.min(3, allies.length)))];
  }
  // v8: 자동 지휘 타깃 선정 — 같은 레인 우선 + 유리한 상성 우선(패권전 pickTarget 이식)
  function chooseTarget(u) {
    let best = null, bs = 1e9;
    for (const o of B.S.units) {
      if (!o.alive || o.side === u.side) continue;
      let d = Math.hypot(o.x - u.x, o.y - u.y);
      d += Math.abs(o.y - u.y) * 0.4;
      const cm = (COUNTER[u.role] && COUNTER[u.role][o.role]) || 1;
      if (cm >= 1.2) d -= 60; else if (cm <= 0.85) d += 60; // 상성 우위를 살짝 우선하되, 우선 가까운 적과 교전한다
      if (o.isBoss && u.role !== 'melee') d += 70;
      if (d < bs) { bs = d; best = o; }
    }
    return best;
  }
  function flankCheck(source, target) {
    if (!source || source.side === target.side) return false;
    let tf = target.baseFacing != null ? target.baseFacing : (target.side === 'ally' ? 0 : Math.PI);
    const tg = target.target ? byUid(target.target) : null;
    if (tg && tg.alive) tf = Math.atan2(tg.y - target.y, tg.x - target.x);
    const fa = Math.atan2(source.y - target.y, source.x - target.x);
    return Math.abs(angDiff(fa, tf)) > 2.35;
  }

  /* ---------- v5 레벨 기반 피해 스케일링 ----------
     공격자 레벨 성장(대장 5.5%/Lv · 용병 4.2%/Lv) × 공격자↔방어자 레벨 차 보정(±4.5%/Lv, 0.55~1.9)
     × 대장 지휘(주인공 본인 +12%, 아군 용병 +0.8%+주인공Lv×1.2%) — 최소 1, 최대(일반 85%·보스 30% 최대체력) 클램프. */
  function levelScale(attLv, defLv, isHero) {
    const lv = Math.max(1, attLv || 1), dl = Math.max(1, defLv || 1);
    const growth = 1 + (lv - 1) * (isHero ? 0.055 : 0.042);
    const diff = DS.clamp(1 + (lv - dl) * 0.045, 0.55, 1.9);
    return growth * diff;
  }
  function commandBonus(u, heroLv) {
    if (!u || u.side !== 'ally') return 1;
    if (u.refType === 'hero') return 1.12;
    return 1 + 0.008 + Math.max(1, heroLv || 1) * 0.012;
  }
  function dmgCap(target) {
    const hp = Math.max(1, target.maxHp || 1);
    return Math.max(1, Math.round(hp * (target.isBoss ? TUNE.BOSS_HIT_CAP : 0.85)));
  }
  B.levelScale = levelScale;
  // 테스트·검증용 결정론적 피해 계산 (난수·치명타 제외)
  B.previewDamage = function (src, tgt, mult) {
    const heroLv = src.side === 'ally' ? (src.refType === 'hero' ? src.level : (src.heroLv || src.level)) : 1;
    const raw = (src.atk || 10) * (mult || 1) * levelScale(src.level, tgt.level, src.refType === 'hero') * commandBonus({ side: src.side, refType: src.refType }, heroLv);
    const def = Math.max(0, (tgt.def || 0) * (src.magic ? 0.35 : 1));
    const mitig = 100 / (100 + def * 1.4);
    const dmg = Math.round(raw * mitig);
    const cap = dmgCap(tgt);
    return { raw: Math.round(raw), dmg: DS.clamp(dmg, 1, cap), cap, levelFactor: Math.round(levelScale(src.level, tgt.level, src.refType === 'hero') * 1000) / 1000, command: Math.round(commandBonus({ side: src.side, refType: src.refType }, heroLv) * 1000) / 1000 };
  };
  /* ---------- v8: 피해 — 상성(보병>궁병>술사>보병)·측면·사기 감소·넉백·히트스톱 ---------- */
  function applyMoraleHit(t, d, source, opts, counterK) {
    const S = B.S; if (!t.alive || t.routed) return;
    if (t.isBoss) return; // 보스는 패주하지 않는다 (격파까지 싸운다)
    let ml;
    if (opts.burn) ml = TUNE.MORALE_BURN;
    else {
      ml = (d / Math.max(1, t.maxHp)) * 100 * TUNE.MORALE_DMG + ((opts.ranged || opts.arrow || opts.magic) ? TUNE.MORALE_RANGED : TUNE.MORALE_MELEE);
      if (opts.charge) ml += TUNE.MORALE_CHARGE;
      if (opts.flank) ml += TUNE.MORALE_FLANK;
    }
    if (t.hp < t.maxHp * 0.35) ml += TUNE.MORALE_LOW;
    if (counterK > 1.1) ml *= 1.12; else if (counterK < 0.9) ml *= 0.9;
    if (t.isCommander) ml *= 0.58;
    if (t.inspireT > S.time) ml *= 0.7; // 함성 중에는 사기가 쉽게 꺾이지 않는다
    if (t.side === 'ally' && t.cls === 'shield') ml *= 0.85;
    ml *= underdogK(t, true); // v9: 열세 완충 — 지고 있는 아군의 사기 붕괴 둔화
    t.morale = Math.max(0, t.morale - ml);
    if (t.morale <= 0) routUnit(t, source);
  }
  function killUnit(t, source, opts) {
    const S = B.S; if (!t.alive) return;
    t.hp = 0; t.alive = false; t.target = null; t.order = 'idle'; t.morale = 0;
    syncSoldiers(t);
    fx({ type: 'ring', x: t.x, y: t.y, r: 38 * B.uf, color: t.side === 'ally' ? '#ff8f7a' : '#ffe6a8', dur: 0.5 });
    S.fallen.push({ x: t.x, y: t.y, H: unitSpriteHeight(t, B.uf), dir: t.side === 'enemy' ? -1 : 1, src: spriteFor(t), t: 0, dur: 1.15 });
    if (t.side === 'ally') addMsg(t.name + '이(가) 쓰러졌다!');
    if (t.isBoss) {
      addMsg(t.name + ' 격파!'); hitstop(0.1); shake(6.5, 0.26); flash(0.4, '#ffe6a8'); camPunch(0.075, 0.5, t.x, t.y - 40 * B.uf);
      // 보스 격파 → 남은 졸개들 사기 붕괴
      for (const e of S.units) if (e.side === 'enemy' && e.alive && !e.isBoss) { e.morale = Math.max(0, e.morale - 45); if (e.morale <= 0) routUnit(e, source); }
    }
    if (S.selected.indexOf(t.uid) >= 0) S.selected = S.selected.filter(u => u !== t.uid);
  }
  function routUnit(t, source) {
    const S = B.S; if (!t.alive || t.routed || t.isBoss) return;
    // 총대장 최후선 버팀 — 아군 수·남은 체력이 우세할 때 상단주가 먼저 패주하지 않는다 (패권전 v1.15)
    if (t.isCommander) {
      const own = S.units.filter(o => o.side === 'ally' && o.alive);
      const foes = S.units.filter(o => o.side === 'enemy' && o.alive);
      const ownHp = own.reduce((a, o) => a + o.hp, 0), foeHp = foes.reduce((a, o) => a + o.hp, 0);
      if (own.length >= 2 && own.length >= foes.length && ownHp >= foeHp * TUNE.CMD_LAST_STAND_RATIO) { t.morale = Math.max(t.morale, TUNE.CMD_LAST_STAND); return; }
    }
    t.routed = true; t.alive = false; t.morale = 0; t.target = null; t.order = 'idle'; t.hp = Math.max(1, t.hp);
    syncSoldiers(t);
    S.fleeing.push({ src: spriteFor(t), x: t.x, y: t.y, H: unitSpriteHeight(t, B.uf), dir: t.side === 'ally' ? -1 : 1, t: 0, dur: 2.4, side: t.side });
    fx({ type: 'ring', x: t.x, y: t.y, r: 44 * B.uf, color: '#ffd166', dur: 0.5 });
    addText(t.x, t.y - 58 * B.uf, '패주!', t.side === 'ally' ? '#ffb1a1' : '#ffe27a', { size: 17 });
    addMsg(t.name + (t.side === 'ally' ? ' 부대 패주!' : ' 무리 패주!'));
    bsfx('hit'); flash(0.16, '#ffe6a8'); hitstop(0.055); shake(3.4, 0.16);
    if (t.isCommander) { // 상단주 이탈 → 아군 전체 사기 동요
      for (const o of S.units.slice()) if (o.side === 'ally' && o.alive && o !== t) { o.morale = Math.max(0, o.morale - TUNE.CMD_SHOCK); if (o.morale <= 0) routUnit(o, source); }
    }
    if (S.selected.indexOf(t.uid) >= 0) S.selected = S.selected.filter(u => u !== t.uid);
  }
  function dealDamage(target, rawDmg, source, opts) {
    const S = B.S; if (!target.alive || S.done) return 0;
    opts = opts || {};
    const def = Math.max(0, target.def * (1 + buffVal(target, 'def')) * (opts.magic ? 0.35 : 1));
    const mitig = 100 / (100 + def * 1.4);
    let lvK = 1, cmdK = 1, counterK = 1;
    if (source) {
      lvK = levelScale(source.level, target.level, source.refType === 'hero');
      const hero = S.units.find(u => u.refType === 'hero' && u.alive);
      cmdK = commandBonus(source, hero ? hero.level : source.level);
      if (source.role && target.role && !opts.noCounter) counterK = COUNTER[source.role][target.role] || 1;
    }
    // v8: 측면 공격 보너스 (근접 한정)
    let flank = false;
    if (source && source.side !== target.side && !opts.magic && !opts.burn && !opts.noFlank && !opts.noCounter) flank = flankCheck(source, target);
    let dmg = rawDmg * lvK * cmdK * mitig * counterK * (flank ? TUNE.FLANK_MULT : 1) * (0.92 + rnd() * 0.16);
    // v9: 전투 템포 계수 — 양측 대칭 피해 완충으로 전투가 충분히 보이게 길어진다
    if (S.pace) dmg *= S.pace;
    // v9: 보스 대상 수동 전술은 별도 배율
    if (opts.tactic && target.isBoss) dmg *= TUNE.TACTIC_BOSS_K;
    // v9: 열세 완충 — 지고 있는 아군이 받는 피해 완화
    if (!opts.burn) dmg *= underdogK(target, false);
    // 함성 등 피해 감소 — 적에게서 받은 피해의 절감분을 전술 KPI에 집계
    const dr = buffVal(target, 'dmgred');
    if (dr < 0) {
      const before = dmg;
      dmg = dmg * Math.max(0.25, 1 + dr);
      if (source && source.side === 'enemy' && !opts.burn) S.tacticSaved += Math.max(0, before - dmg);
    }
    // 아군 공격 치명타
    let crit = false;
    if (source && source.side === 'ally' && !opts.noCrit) {
      const cc = 0.14 + (source.refType === 'hero' ? 0.03 : 0) + (counterK > 1.1 ? 0.05 : 0);
      if (rnd() < cc) { crit = true; dmg *= 1.55; }
    }
    let v = Math.round(dmg);
    // 최대 피해 클램프 — 저레벨 0딜/고레벨 원킬 붕괴 방지
    const cap = dmgCap(target);
    if (v > cap) v = cap; if (v < 1) v = 1;
    target.hp -= v;
    target.hitT = HIT_DUR; target.hurtAt = S.time;
    syncSoldiers(target);
    // 숫자 팝업(시각 지연 — 투사체가 닿는 순간에 맞도록)
    const dl = opts.hitDelay || 0;
    const tx = target.x + (vr() - 0.5) * 16, ty = target.y - 44 * B.uf;
    const tag = crit ? '' : (counterK > 1.1 ? '상성▲' : (counterK < 0.9 ? '약점▼' : (flank ? '측면' : '')));
    if (crit) addText(tx, ty, v + '!', '#ffd166', { crit: true, size: 19, delay: dl, tag: (counterK > 1.1 ? '상성▲ · ' : '') + '치명타' });
    else addText(tx, ty, String(v), counterK > 1.1 ? '#ffd27a' : (target.side === 'ally' ? '#ffb1a1' : '#fff0c8'), { size: target.side === 'ally' ? 13 : 14, delay: dl, tag: tag });
    if (crit) { fx({ type: 'ring', x: target.x, y: target.y - 18 * B.uf, r: 34 * B.uf, color: '#ffd166', dur: 0.35, delay: dl }); shake(3.2, 0.13); hitstop(0.032); if (target.side === 'enemy') camPunch(0.022, 0.2, target.x, target.y); }
    else if (flank) { fx({ type: 'ring', x: target.x, y: target.y - 14 * B.uf, r: 26 * B.uf, color: '#ffb36b', dur: 0.3, delay: dl }); }
    // 넉백 — 부드러운 밀림 속도(kbX/kbY)로 (일반 타격은 짧게, 돌격만 크게)
    if (source && source !== target && !target.isBoss && !opts.burn) {
      const dx = target.x - source.x, dy = target.y - source.y, d = Math.hypot(dx, dy) || 1;
      const kb = (opts.knock || 2.0) * B.uf;
      const lim = 150 * B.uf;
      target.kbX = DS.clamp((target.kbX || 0) + dx / d * kb * 5.2, -lim, lim);
      target.kbY = DS.clamp((target.kbY || 0) + dy / d * kb * 3.0, -lim * 0.7, lim * 0.7);
    }
    // 사기
    applyMoraleHit(target, v, source, Object.assign({ flank: flank }, opts), counterK);
    // 콤보
    if (source && source.side === 'ally' && !opts.burn) { S.combo.n++; S.combo.t = 2.4; }
    if (target.alive && target.hp <= 0) killUnit(target, source, opts);
    else if (target.alive) fx({ type: 'hit', x: target.x, y: target.y - 14 * B.uf, dur: 0.22, color: opts.magic ? '#9fdcff' : '#ffe0a6', delay: dl });
    if (target.alive && target.isBoss) checkPhases(target);
    return v;
  }
  function healUnit(target, amount, silent) {
    if (!target.alive) return 0;
    const before = target.hp; target.hp = Math.min(target.maxHp, target.hp + Math.round(amount));
    syncSoldiers(target);
    const healed = target.hp - before;
    if (healed > 0 && !silent) addText(target.x, target.y - 42 * B.uf, '+' + healed, '#9ff0b8');
    return healed;
  }
  function checkPhases(boss) {
    const S = B.S; if (!boss.phases) return;
    for (const ph of boss.phases) {
      if (!ph.used && boss.hp / boss.maxHp <= ph.at && boss.hp > 0) {
        ph.used = true;
        for (const k in (ph.buff || {})) addBuff(boss, k, ph.buff[k], 999);
        addMsg(ph.msg || (boss.name + '이(가) 격노한다!'));
        fx({ type: 'ring', x: boss.x, y: boss.y, r: 130 * B.uf, color: '#ff9a7a', dur: 0.8 });
        if (boss.patTimer > 1.2) boss.patTimer = 1.2;
      }
    }
  }
  function checkEnd() {
    const S = B.S; if (!S || S.endResult || S.done) return;
    const a = alive('ally').length, e = alive('enemy').length;
    if (e === 0) { S.endResult = { win: true, retreat: false }; S.endTimer = 0.85; }
    else if (a === 0) { S.endResult = { win: false, retreat: false }; S.endTimer = 0.85; }
  }

  /* ---------- 공격 (병종별 고유 이펙트) ---------- */
  // 병종/무기별 기본 공격 이펙트: 궁병=화살 · 창병=찌르기 파동 · 방패병=방패 충격 · 주인공/도검=검기 아크 · 술사=기운/번개 · 의원=치유 · 짐꾼=먼지 타격
  function roleFx(u) {
    if (!u) return 'slash';
    if (u.cls === 'healer') return 'orb';
    if (u.atkKind === 'magic') return u.cls === 'scholar' ? 'talisman' : (u.cls === 'summoner' ? 'spirit' : 'orb');
    if (u.cls === 'archer' || u.weaponClass === 'bow') return 'arrow';
    if (u.cls === 'merchant') return 'coin';
    if (u.cls === 'spear' || u.weaponClass === 'spear') return 'thrust';
    if (u.cls === 'shield' || u.weaponClass === 'shield') return 'shield';
    if (u.cls === 'porter' || u.weaponClass === 'pack') return 'blunt';
    return 'slash';
  }
  B.roleFx = roleFx;
  function attack(u, target, mult, opts) {
    opts = opts || {};
    if (!target || !target.alive) return;
    const S = B.S; const f = B.uf;
    u.atkT = ATK_DUR;
    let atk = u.atk * (1 + buffVal(u, 'atk')) * (mult || 1);
    if (u.side === 'ally' && S.auto) atk *= TUNE.AUTO_ATK;
    if (u.volleyT > S.time) atk *= TUNE.VOLLEY_STANCE_ATK; // 일제사격 사격 대형 중 화력 강화
    if (u.inspireT > S.time) atk *= (1 + TUNE.RALLY_ATK);     // 함성 중 공격력 강화
    // 투사체/이펙트
    const kind = opts.fx || roleFx(u);
    const col = u.side === 'ally' ? '#ffe3a1' : '#ff9d86';
    // 병사 공격 모션 (병사들이 실제로 칼을 휘두르고 화살을 쏘는 느낌)
    if (u.soldiers) for (const s of u.soldiers) if (s.alive && rnd() < 0.55) s.atk = 1;
    // v9: 술법 계열은 발밑에 마법진이 번쩍인다
    if (kind === 'orb' || kind === 'talisman' || kind === 'spirit') {
      fx({ type: 'magicCircle', x: u.x, y: u.y + 2 * f, r: (kind === 'talisman' ? 30 : 34) * f, color: kind === 'talisman' ? '#ffe38a' : (kind === 'spirit' ? '#c8a2ff' : '#8fd8ff'), dur: 0.62 });
      if (kind === 'talisman') fx({ type: 'magicCircle', x: target.x, y: target.y + 2 * f, r: 30 * f, color: '#ffe38a', dur: 0.5, delay: 0.16 });
    } else if (kind !== 'arrow' && kind !== 'coin') {
      if (vr() < 0.5) fx({ type: 'dust', x: u.x + (u.side === 'ally' ? 16 : -16) * f, y: u.y + 2 * f, r: 12 * f, color: '#cdb98f', dur: 0.4 });
    }
    if (kind === 'slash' || kind === 'thrust' || kind === 'shield' || kind === 'blunt') {
      if (kind === 'slash') fx({ type: 'slash', x: target.x, y: target.y - 10 * f, dir: u.side === 'ally' ? 1 : -1, t: 0, dur: 0.24, color: col });
      else if (kind === 'thrust') fx({ type: 'thrust', x0: u.x, y0: u.y - 20 * f, x1: target.x, y1: target.y - 14 * f, t: 0, dur: 0.24, color: col, origin: true });
      else if (kind === 'shield') fx({ type: 'shield', x: target.x, y: target.y - 8 * f, dir: u.side === 'ally' ? 1 : -1, t: 0, dur: 0.3, color: col });
      else fx({ type: 'blunt', x: target.x, y: target.y - 6 * f, t: 0, dur: 0.3, color: col });
      dealDamage(target, atk, u, { magic: opts.magic || u.magic, skill: opts.skill, charge: !!opts.charge, tactic: !!opts.tactic, knock: opts.knock || 2.0 });
    } else {
      // 원거리: 궁병은 살아 있는 병사 수만큼 화살을 쏟아붓고, 술사는 기운/부적을 날린다
      const dur = kind === 'arrow' ? 0.30 : kind === 'orb' ? 0.26 : kind === 'talisman' ? 0.24 : kind === 'spirit' ? 0.28 : 0.22;
      const aliveSold = u.soldiers ? u.soldiers.filter(s => s.alive) : [];
      const nArr = (!u.isBoss && kind === 'arrow') ? Math.max(1, Math.min(5, aliveSold.length || 1)) : 1;
      if (nArr > 1) {
        for (let i = 0; i < nArr; i++) {
          const s = aliveSold[i % aliveSold.length] || u;
          const sx = (s === u) ? u.x : u.x + (u.side === 'ally' ? 1 : -1) * (s.ox || 0) * f;
          const sy = (s === u) ? u.y - 26 * f : u.y + (s.oy || 0) * f - 22 * f;
          fx({ type: 'proj', kind, x0: sx, y0: sy, x1: target.x + (rnd() - 0.5) * 36 * f, y1: target.y + (rnd() - 0.5) * 26 * f - 14 * f, t: 0, dur: dur + rnd() * 0.07, color: col, magic: false, cls: u.cls, side: u.side });
        }
      } else {
        fx({ type: 'proj', kind, x0: u.x, y0: u.y - 26 * f, x1: target.x, y1: target.y - 16 * f, t: 0, dur, color: col, magic: opts.magic || u.magic, cls: u.cls, side: u.side });
      }
      fx({ type: 'impact', kind, x: target.x, y: target.y - 16 * f, t: 0, dur: 0.32, delay: dur, color: col });
      dealDamage(target, atk, u, { magic: opts.magic || u.magic, skill: opts.skill, tactic: !!opts.tactic, ranged: true, arrow: kind === 'arrow', hitDelay: dur, knock: opts.knock || 1.2 });
    }
    if (opts.stun) target.stunUntil = Math.max(target.stunUntil, S.time + opts.stun);
    if (opts.root) target.rootUntil = Math.max(target.rootUntil, S.time + opts.root);
    if (opts.slow) target.slowUntil = Math.max(target.slowUntil, S.time + opts.slow);
    if (vr() < 0.5) bsfx('hit');
  }

  /* ---------- 아군 스킬 ---------- */
  function castSkill(u, skillId) {
    const S = B.S; if (!S || !u || !u.alive || S.done) { return false; }
    const sk = DS.SKILLS[skillId]; if (!sk) return false;
    if (u.stunUntil > S.time) return false;
    if ((u.skillCds[skillId] || 0) > 0) { addMsg(sk.name + ': 재사용 대기 중 (' + Math.ceil(u.skillCds[skillId]) + '초)'); return false; }
    if (u.mp < sk.mp) { addMsg('마력이 부족합니다. (' + sk.name + ' MP ' + sk.mp + ')'); return false; }
    const f = B.uf;
    const kind = sk.kind;
    // 대상 결정
    let target = u.target ? byUid(u.target) : null;
    if (target && !target.alive) target = null;
    const enemyKinds = ['strike', 'aoe_target', 'line', 'dash_aoe'];
    if (enemyKinds.includes(kind)) {
      if (!target || target.side !== 'enemy') target = nearestEnemy(u);
      if (!target) { addMsg('공격할 적이 없습니다.'); return false; }
      const range = (sk.range || u.range) * (kind === 'strike' ? 1 : 1) + 10 * f;
      if (dist(u, target) > range && kind !== 'aoe_target') {
        // 사거리 밖: 접근 후 사용 예약
        u.target = target.uid; u.order = 'attack'; u.queuedSkill = skillId;
        addMsg(u.name + ': ' + sk.name + ' — 대상에게 접근합니다.');
        return true;
      }
    }
    let healTarget = null;
    if (kind === 'heal' || kind === 'heal_aoe') {
      // 선택된 아군 중 체력 비율이 낮은 유닛 우선
      let best = null, bv = 2;
      for (const a of alive('ally')) { if (sk.range && kind === 'heal' && dist(u, a) > sk.range * f) continue; const v = a.hp / a.maxHp; if (v < bv) { bv = v; best = a; } }
      healTarget = best || u;
    }
    let reviveTarget = null;
    if (kind === 'revive') {
      reviveTarget = S.units.find(x => x.side === 'ally' && !x.alive && !x.routed && x.hp <= 0 && (x.refType === 'hero' || x.refType === 'merc')) || null;
      if (!reviveTarget) { addMsg('되살릴 아군이 없습니다.'); return false; }
    }
    // 자원 소비
    u.mp -= sk.mp; u.skillCds[skillId] = sk.cd; u.queuedSkill = null;
    u.atkT = ATK_DUR;
    const power = sk.power || 1;
    const atk = u.atk * (1 + buffVal(u, 'atk'));
    fx({ type: 'ring', x: u.x, y: u.y, r: 26 * f, color: u.side === 'ally' ? '#ffe6a1' : '#ff9d86', dur: 0.35 });
    bsfx('skill');
    if (u.side === 'ally') hitstop(0.025);
    addMsg(u.name + ' — ' + sk.name + '!');
    switch (kind) {
      case 'strike': {
        attack(u, target, power, { skill: true, fx: sk.magic ? 'orb' : roleFx(u), magic: sk.magic || u.magic, stun: sk.stun, root: sk.root, slow: sk.slow });
        break;
      }
      case 'aoe_target': {
        const cx = target.x, cy = target.y, r = sk.radius * f;
        fx({ type: 'zoneFx', x: cx, y: cy, r, color: sk.magic ? '#9fdcff' : '#ffd480', dur: 0.45 });
        for (const e of alive('enemy')) if (dist({ x: cx, y: cy }, e) <= r + 12 * f) attack(u, e, power, { skill: true, fx: sk.magic ? 'orb' : roleFx(u), magic: sk.magic || u.magic, root: sk.root, slow: sk.slow });
        break;
      }
      case 'aoe_self': {
        const r = sk.radius * f;
        fx({ type: 'zoneFx', x: u.x, y: u.y, r, color: '#ffd480', dur: 0.45 });
        for (const e of alive('enemy')) if (dist(u, e) <= r + 14 * f) attack(u, e, power, { skill: true, fx: roleFx(u), magic: u.magic });
        break;
      }
      case 'line': {
        const dx = target.x - u.x, dy = target.y - u.y, d = Math.hypot(dx, dy) || 1; const ux = dx / d, uy = dy / d;
        const len = (sk.range || u.range) * f;
        const rf = roleFx(u);
        if (rf === 'arrow') fx({ type: 'volley', x0: u.x, y0: u.y - 22 * f, x1: u.x + ux * len, y1: u.y - 22 * f + uy * len, color: '#ffe6a1', dur: 0.4 });
        else if (rf === 'thrust') fx({ type: 'thrust', x0: u.x, y0: u.y - 16 * f, x1: u.x + ux * len, y1: u.y - 16 * f + uy * len, color: '#ffe6a1', dur: 0.34, long: true });
        else fx({ type: 'beam', x0: u.x, y0: u.y - 16 * f, x1: u.x + ux * len, y1: u.y - 16 * f + uy * len, color: sk.magic ? '#9fdcff' : '#ffe6a1', dur: 0.32 });
        for (const e of alive('enemy')) {
          const t = DS.clamp((e.x - u.x) * ux + (e.y - u.y) * uy, 0, len);
          const px = u.x + ux * t, py = u.y + uy * t;
          if (Math.hypot(e.x - px, e.y - py) <= 46 * f) attack(u, e, power, { skill: true, fx: rf === 'arrow' ? 'arrow' : rf, magic: sk.magic || u.magic });
        }
        break;
      }
      case 'dash_aoe': {
        const dx = target.x - u.x, dy = target.y - u.y, d = Math.hypot(dx, dy) || 1; const step = Math.min(d, (sk.range || 150) * f);
        const nx = DS.clamp(u.x + dx / d * step * 0.8, 30, FW - 30), ny = DS.clamp(u.y + dy / d * step * 0.8, B.FH * 0.2, B.FH * 0.86);
        fx({ type: 'beam', x0: u.x, y0: u.y, x1: nx, y1: ny, color: '#ffd480', dur: 0.3 });
        u.x = nx; u.y = ny; u.tx = nx; u.ty = ny;
        const r = (sk.radius || 70) * f;
        fx({ type: 'zoneFx', x: u.x, y: u.y, r, color: '#ffd480', dur: 0.4 });
        for (const e of alive('enemy')) if (dist(u, e) <= r + 12 * f) attack(u, e, power, { skill: true, fx: roleFx(u) });
        break;
      }
      case 'heal': {
        const amount = healTarget.maxHp * power + (sk.flat || 0) + atk * 1.2;
        healUnit(healTarget, amount);
        fx({ type: 'heal', x: healTarget.x, y: healTarget.y - 10 * f, dur: 0.5 });
        break;
      }
      case 'heal_aoe': {
        const cx = healTarget.x, cy = healTarget.y, r = sk.radius * f;
        fx({ type: 'zoneFx', x: cx, y: cy, r, color: '#9ff0b8', dur: 0.55 });
        for (const a of alive('ally')) if (dist({ x: cx, y: cy }, a) <= r + 10 * f) { healUnit(a, a.maxHp * power + (sk.flat || 0) + atk * 0.6); fx({ type: 'heal', x: a.x, y: a.y - 10 * f, dur: 0.45 }); }
        break;
      }
      case 'revive': {
        reviveTarget.alive = true; reviveTarget.hp = Math.round(reviveTarget.maxHp * power); reviveTarget.mp = 0; reviveTarget.target = null; reviveTarget.order = 'idle'; reviveTarget.stunUntil = 0;
        addMsg(reviveTarget.name + '이(가) 다시 일어섰다!');
        fx({ type: 'zoneFx', x: reviveTarget.x, y: reviveTarget.y, r: 46 * f, color: '#9ff0b8', dur: 0.6 });
        break;
      }
      case 'buff_self': {
        const r = (sk.radius || 0) * f;
        for (const a of alive('ally')) if (a === u || (r > 0 && dist(u, a) <= r)) { for (const k in sk.buff) addBuff(a, k, sk.buff[k], sk.dur); fx({ type: 'ring', x: a.x, y: a.y, r: 30 * f, color: '#ffe6a1', dur: 0.4 }); }
        break;
      }
      case 'buff_party': {
        for (const a of alive('ally')) { for (const k in sk.buff) addBuff(a, k, sk.buff[k], sk.dur); fx({ type: 'aura', x: a.x, y: a.y, dur: 0.6, color: '#ffe6a1' }); }
        addMsg('아군 전체가 힘을 얻었다!');
        break;
      }
      case 'taunt': {
        const r = sk.radius * f;
        for (const a of alive('ally')) if (a === u || dist(u, a) <= r) for (const k in sk.buff) addBuff(a, k, sk.buff[k], sk.dur);
        for (const e of alive('enemy')) if (dist(u, e) <= r) { e.target = u.uid; e.order = 'attack'; attack(u, e, power, { skill: true, fx: roleFx(u) }); }
        break;
      }
      case 'debuff_enemy': {
        for (const e of alive('enemy')) { if (dist(u, e) > (sk.range || 230) * f) continue; for (const k in sk.debuff) addBuff(e, k, sk.debuff[k], sk.dur); fx({ type: 'ring', x: e.x, y: e.y, r: 22 * f, color: '#b79cff', dur: 0.4 }); }
        addMsg('적 전체가 약화되었다!');
        break;
      }
      case 'summon': case 'summon_aoe': {
        const near = alive('enemy');
        if (S.units.filter(x => x.side === 'ally' && x.alive).length >= 16) { addMsg('소환할 자리가 없습니다.'); break; }
        const spirit = {
          uid: 'u' + (uidSeq++), side: 'ally', refType: 'summon', refId: null, name: kind === 'summon_aoe' ? '폭염령' : (skillId === 'divine_beast' ? '신수' : '영체'), level: u.level,
          portrait: u.portrait, cls: 'summoner', weaponClass: 'orb', skills: [], atkKind: kind === 'summon_aoe' ? 'magic' : 'melee', magic: kind === 'summon_aoe',
          hp: Math.round(u.maxHp * 0.55 + atk * 2.2), maxHp: Math.round(u.maxHp * 0.55 + atk * 2.2), mp: 0, maxMp: 0,
          atk: Math.round(atk * power * (kind === 'summon_aoe' ? 1.25 : 1.1)), def: Math.round(u.def * 0.6), range: kind === 'summon_aoe' ? 190 : 46, aspd: 0.95, move: 128,
          x: DS.clamp(u.x - 20 * f + (rnd() - 0.5) * 40, 30, FW - 30), y: DS.clamp(u.y + 30 * f + (rnd() - 0.5) * 40, B.FH * 0.2, B.FH * 0.86), tx: 0, ty: 0, target: null, order: 'idle', cd: 0.2, skillCds: {}, queuedSkill: null, buffs: [],
          stunUntil: 0, rootUntil: 0, slowUntil: 0, alive: true, selected: false, color: '#b28fe6', size: skillId === 'divine_beast' ? 1.35 : 1, expireAt: S.time + sk.dur, isSummon: true
        };
        spirit.role = kind === 'summon_aoe' ? 'caster' : 'melee';
        spirit.soldiers = makeSoldiers(2, spirit.role);
        spirit.laneY = spirit.y;
        initCombatUnit(spirit); spirit.troops = 0;
        spirit.tx = spirit.x; spirit.ty = spirit.y;
        S.units.push(spirit);
        fx({ type: 'zoneFx', x: spirit.x, y: spirit.y, r: 50 * f, color: '#c8a8ff', dur: 0.6 });
        addMsg(spirit.name + '이(가) 소환되었다! (' + sk.dur + '초)');
        break;
      }
    }
    updateHud(true);
    return true;
  }

  /* ---------- v8: 공통 전술 4종 — 일제사격 · 화공 · 돌격 · 함성 (패권전 v1.15 수동 전술의 손맛을 이식) ---------- */
  function tacticVolley(S) {
    const f = B.uf;
    const allies = alive('ally'); let enemies = alive('enemy');
    if (!enemies.length || !allies.length) return false;
    const ranged = allies.filter(u => (u.role === 'archer' || u.role === 'caster') && u.refType !== 'summon');
    const attackers = ranged.filter(u => u.cls !== 'healer');
    const pool = attackers.length ? attackers : allies.filter(u => u.refType !== 'summon');
    if (!pool.length) return false;
    let shots = 0, est = 0;
    const pickTargets = (u) => {
      const arr = alive('enemy');
      const cur = u.target ? byUid(u.target) : null;
      arr.sort((a, b) => {
        const da = Math.hypot(a.x - u.x, a.y - u.y) - (a === cur ? 260 : 0) + ((COUNTER[u.role] && COUNTER[u.role][a.role] === 1.25) ? -120 : 0);
        const db = Math.hypot(b.x - u.x, b.y - u.y) - (b === cur ? 260 : 0) + ((COUNTER[u.role] && COUNTER[u.role][b.role] === 1.25) ? -120 : 0);
        return da - db;
      });
      return arr.slice(0, 3);
    };
    for (const u of pool) {
      if (!u.alive) continue;
      u.volleyT = S.time + TUNE.VOLLEY_STANCE; // 일제사격 사격 대형 — 잠시 공격력·연사 강화
      u.atkT = ATK_DUR;
      if (u.soldiers) for (const sd of u.soldiers) if (sd.alive && rnd() < 0.7) sd.atk = 1;
      const kind = (u.cls === 'archer' || u.weaponClass === 'bow' || u.cls === 'merchant') ? 'arrow' : (u.cls === 'scholar' ? 'talisman' : (u.cls === 'summoner' ? 'spirit' : (u.cls === 'healer' ? 'orb' : (u.cls === 'hero' ? 'coin' : 'orb'))));
      const magic = !!(u.magic || u.atkKind === 'magic');
      const aliveSold = u.soldiers ? u.soldiers.filter(s => s.alive) : [];
      const targets = pickTargets(u);
      if (!targets.length) continue;
      targets.forEach((tg, idx) => {
        const main = idx === 0;
        const mult = main ? TUNE.VOLLEY_MULT : TUNE.VOLLEY_SECOND;
        const n = main ? Math.max(2, Math.min(6, aliveSold.length || 2)) : 2;
        for (let s = 0; s < n; s++) {
          const src = aliveSold[s % Math.max(1, aliveSold.length)] || u;
          const sx = (src === u) ? u.x : u.x + (u.side === 'ally' ? 1 : -1) * (src.ox || 0) * f;
          const sy = (src === u) ? u.y - 26 * f : u.y + (src.oy || 0) * f - 22 * f;
          const dur = 0.28 + rnd() * 0.08, dly = s * 0.06;
          const col = u.side === 'ally' ? '#ffe3a1' : '#ff9d86';
          fx({ type: 'proj', kind: (kind === 'arrow' ? 'arrow' : kind), x0: sx, y0: sy, x1: tg.x + (rnd() - 0.5) * 34 * f, y1: tg.y + (rnd() - 0.5) * 26 * f - 14 * f, t: 0, dur, color: col, magic, cls: u.cls, side: u.side, delay: dly });
        }
        fx({ type: 'impact', kind: (kind === 'arrow' ? 'arrow' : kind), x: tg.x, y: tg.y - 14 * f, t: 0, dur: 0.34, delay: 0.34, color: '#ffe3a1' });
        const raw = u.atk * (1 + buffVal(u, 'atk')) * mult * (u.inspireT > S.time ? 1 + TUNE.RALLY_ATK : 1) * ((u.role === 'archer' || u.role === 'caster') ? 1 : 0.6);
        est += dealDamage(tg, raw, u, { magic: magic || u.magic, skill: true, tactic: true, ranged: true, arrow: kind === 'arrow', hitDelay: 0.32 });
        if (tg.alive) {
          tg.morale = Math.max(0, tg.morale - TUNE.MORALE_VOLLEY * (main ? 1 : 0.4));
          if (tg.morale <= 0) routUnit(tg, u);
        }
        shots++;
      });
      fx({ type: 'ring', x: u.x, y: u.y - 8 * f, r: 44 * f, color: '#ffe27a', dur: 0.45 });
    }
    if (shots) { S.tacticSaved += Math.round(est * 0.15); shake(4.2, 0.18); flash(0.22, '#ffe6a1'); hitstop(0.07); camPunch(0.05, 0.32, FW * 0.45, B.FH * 0.5); return true; }
    return false;
  }
  function tacticFire(S) {
    const f = B.uf;
    const enemies = alive('enemy'); if (!enemies.length) return false;
    // 적이 가장 밀집한 구역을 찾아 연소 화염 + 지속 도트 (패권전 화계: 주 대상 + 반경 내 연소)
    let best = null, bestScore = -1;
    for (const e of enemies) {
      let n = 0; for (const o of enemies) if (Math.hypot(o.x - e.x, o.y - e.y) <= TUNE.FIRE_RADIUS * f) n++;
      const score = n + (e.isBoss ? 0.5 : 0) + rnd() * 0.05;
      if (score > bestScore) { bestScore = score; best = e; }
    }
    const cx = best.x, cy = best.y, r = TUNE.FIRE_RADIUS * f;
    const hero = S.units.find(u => u.refType === 'hero' && u.alive) || alive('ally')[0] || null;
    const srcAtk = hero ? hero.atk * (1 + buffVal(hero, 'atk')) : 24;
    const power = srcAtk * TUNE.FIRE_BURST, dot = srcAtk * TUNE.FIRE_DOT;
    S.burnZones.push({ x: cx, y: cy, r, until: S.time + TUNE.FIRE_DUR, next: S.time + 0.5, power: dot, owner: hero });
    fx({ type: 'fireBurst', x: cx, y: cy, r, t: 0, dur: 0.85, color: '#ff9a5a' });
    fx({ type: 'zoneFx', x: cx, y: cy, r, color: '#ff9a5a', dur: 0.55 });
    let est = 0;
    for (const e of alive('enemy')) {
      if (Math.hypot(e.x - cx, e.y - cy) > r + 10 * f) continue;
      const main = e === best;
      est += dealDamage(e, main ? power : power * 0.7, hero, { magic: true, skill: true, tactic: true, noCrit: true });
      if (!e.alive) continue;
      e.morale = Math.max(0, e.morale - TUNE.FIRE_MORALE * (main ? 1 : 0.5));
      addBuff(e, 'atk', TUNE.FIRE_ATK_DOWN, TUNE.FIRE_DUR); // 불길에 휩싸여 공격력 하락
      if (e.morale <= 0) routUnit(e, hero);
      else est += (e.atk || 0) * e.aspd * Math.abs(TUNE.FIRE_ATK_DOWN) * TUNE.FIRE_DUR * 0.5;
    }
    S.tacticSaved += Math.round(est);
    shake(4.4, 0.2); flash(0.2, '#ff9a5a'); hitstop(0.07); camPunch(0.06, 0.34, cx, cy);
    return true;
  }
  function tacticCharge(S) {
    const f = B.uf;
    if (!alive('enemy').length) return false;
    const allies = alive('ally');
    const front = allies.filter(u => u.refType !== 'summon' && (u.role === 'melee' || u.row === 'front'));
    const pool = front.length ? front : allies.filter(u => u.refType !== 'summon');
    if (!pool.length) return false;
    let acted = 0, est = 0;
    for (const u of pool) {
      if (!u.alive) continue;
      let tg = u.target ? byUid(u.target) : null;
      if (!tg || !tg.alive || tg.side !== 'enemy') tg = chooseTarget(u);
      if (!tg) continue;
      const dir = u.side === 'ally' ? 1 : -1;
      const rng = u.range * f + (tg.isBoss ? 34 * f : 0);
      const d = Math.hypot(tg.x - u.x, tg.y - u.y) || 1;
      // 돌격해도 적 앞 교전 거리에서 멈춘다(적 진영을 뚫고 지나가 뭉치지 않도록)
      const wantX = tg.x - dir * (u.range * f + 30 * f);
      const slot = ((parseInt(String(u.uid).replace(/\D/g, ''), 10) || 0) % 3 - 1);
      const wantY = u.y + slot * 8 * f; // 자기 레인(y)을 지킨 채 돌진 — 한 점에 뭉쳐 범위 공격에 휩쓸리지 않는다
      const maxStep = TUNE.CHARGE_STEP * f;
      const sx = u.x, sy = u.y;
      let nx = DS.clamp(u.x + DS.clamp(wantX - u.x, -maxStep, maxStep), 48, FW - 48);
      let ny = DS.clamp(u.y + DS.clamp((wantY - u.y) * 0.6, -maxStep * 0.5, maxStep * 0.5), B.FH * 0.18, B.FH * 0.88);
      if (Math.abs(tg.x - u.x) < rng + 6) { nx = u.x; ny = u.y; } // 이미 붙어 있으면 제자리 돌격
      if (Math.hypot(nx - u.x, ny - u.y) > 6) fx({ type: 'trail', x0: sx, y0: sy, x1: nx, y1: ny, t: 0, dur: 0.45, color: '#ffd166' });
      u.x = nx; u.y = ny; u.tx = nx; u.ty = ny; u.moveT = 0.3; u.atkT = ATK_DUR; u.kbX = 0; u.kbY = 0;
      addBuff(u, 'dmgred', -0.18, 1.6); // 돌격 자세 — 짧게 피해 감소
      const ix = u.x, iy = u.y;
      fx({ type: 'zoneFx', x: ix, y: iy, r: 98 * f, color: '#ffd480', dur: 0.42 });
      fx({ type: 'ring', x: ix, y: iy, r: 66 * f, color: '#ffe6a1', dur: 0.46 });
      const hitList = alive('enemy').filter(e => Math.hypot(e.x - ix, e.y - iy) <= TUNE.CHARGE_RADIUS * f + (e.isBoss ? 32 * f : 0));
      for (const e of hitList) {
        if (!e.alive) continue;
        if (!e.isBoss) {
          e.kbX = (e.kbX || 0) + dir * TUNE.CHARGE_KNOCK * 4.6;
          e.kbY = (e.kbY || 0) + (e.y - iy) * 0.9;
        }
        e.stunUntil = Math.max(e.stunUntil, S.time + (e.isBoss ? TUNE.CHARGE_BOSS_STUN : TUNE.CHARGE_STUN));
        addBuff(e, 'def', TUNE.CHARGE_DEF_DOWN, TUNE.CHARGE_DEBUFF_T); // 방어 하락
        addBuff(e, 'atk', TUNE.CHARGE_ATK_DOWN, TUNE.CHARGE_DEBUFF_T); // 공격·사기 하락
        e.morale = Math.max(0, e.morale - TUNE.CHARGE_MORALE);
        est += (e.atk || 0) * e.aspd * (e.isBoss ? 0.35 * TUNE.CHARGE_BOSS_STUN : TUNE.CHARGE_STUN) + (e.atk || 0) * e.aspd * Math.abs(TUNE.CHARGE_ATK_DOWN) * TUNE.CHARGE_DEBUFF_T;
        attack(u, e, TUNE.CHARGE_MULT, { skill: true, tactic: true, fx: roleFx(u), charge: true, knock: 12 });
        if (e.alive && e.morale <= 0) routUnit(e, u);
      }
      acted++;
    }
    if (acted) { S.tacticSaved += Math.round(est); shake(4.6, 0.2); flash(0.22, '#ffd166'); hitstop(0.08); camPunch(0.055, 0.32, FW * 0.5, B.FH * 0.5); return true; }
    return false;
  }
  function tacticRally(S) {
    const allies = alive('ally'); if (!allies.length) return false;
    for (const a of allies) {
      addBuff(a, 'atk', TUNE.RALLY_ATK, TUNE.RALLY_T);
      addBuff(a, 'dmgred', TUNE.RALLY_DMG_RED, TUNE.RALLY_T); // 받는 피해 -32%
      addBuff(a, 'move', TUNE.RALLY_MOVE, TUNE.RALLY_T);
      a.inspireT = S.time + TUNE.RALLY_T;
      a.morale = Math.min(a.maxMorale, a.morale + TUNE.RALLY_MORALE);
      a.hurtAt = Math.min(a.hurtAt, S.time - TUNE.MORALE_REGEN_DELAY - 0.01);
      if (a.maxHp) healUnit(a, a.maxHp * TUNE.RALLY_HP, true);
      if (a.maxMp > 0) a.mp = Math.min(a.maxMp, a.mp + Math.round(a.maxMp * 0.12));
      fx({ type: 'aura', x: a.x, y: a.y, dur: 0.9, color: '#7ff0c0' });
      fx({ type: 'ring', x: a.x, y: a.y + 2 * B.uf, r: 36 * B.uf, color: '#8ff0c0', dur: 0.6 });
    }
    fx({ type: 'ring', x: FW / 2, y: B.FH / 2, r: 170 * B.uf, color: '#7ff0c0', dur: 0.7 });
    flash(0.16, '#8ff0c0'); shake(3.4, 0.2); hitstop(0.06); camPunch(0.04, 0.34, FW * 0.3, B.FH * 0.5);
    return true;
  }

  /* ---------- 보스 패턴 ---------- */
  function addZone(z) { z.t = 0; B.S.zones.push(z); }
  function bossPattern(boss) {
    const S = B.S; if (!boss.alive || S.done) return;
    const f = B.uf;
    const list = boss.patterns; if (!list || !list.length) return;
    let guard = 0;
    while (guard++ < list.length) {
      const pat = list[boss.patIdx % list.length]; boss.patIdx++;
      boss.patTimer = pat.cd;
      const atkP = pat.power || 1;
      const dmg = boss.atk * (1 + buffVal(boss, 'atk')) * atkP;
      if (pat.kind === 'buff_self') {
        for (const k in pat.buff) addBuff(boss, k, pat.buff[k], pat.dur);
        addMsg(boss.name + ' — ' + pat.name + '!');
        fx({ type: 'ring', x: boss.x, y: boss.y, r: 70 * f, color: '#ffb36b', dur: 0.6 });
        return;
      }
      if (pat.kind === 'summon') {
        const adds = S.units.filter(u => u.side === 'enemy' && u.alive).length;
        if (adds >= 10) continue;
        const base = mobStats(pat.unit.kind, Math.max(1, boss.level - 2));
        const n = Math.min(pat.count, 12 - adds);
        addMsg(boss.name + ' — ' + pat.name + '!');
        for (let i = 0; i < n; i++) {
          const u = enemyFromSpec({ name: pat.unit.name, kind: pat.unit.kind, lv: Math.max(1, boss.level - 2), hp: Math.round(base.hp * pat.unit.hpMul * 2.2), atk: Math.round(base.atk * pat.unit.atkMul * 1.5), def: Math.round(base.def * 0.8), size: base.size * 0.9, range: base.range, aspd: base.aspd, move: base.move, magic: base.magic, color: base.color });
          u.x = DS.clamp(boss.x - 70 * f + (i % 2) * 56 * f, 30, FW - 30);
          u.y = DS.clamp(boss.y + (Math.floor(i / 2) - 0.5 + (i % 2 ? 1 : -1) * 1) * 52 * f + (i === 0 ? -50 * f : 40 * f), B.FH * 0.2, B.FH * 0.86);
          u.tx = u.x; u.ty = u.y; u.target = null;
          S.units.push(u);
          fx({ type: 'zoneFx', x: u.x, y: u.y, r: 34 * f, color: '#ff9a7a', dur: 0.45 });
        }
        return;
      }
      const t = pickBossTarget(boss); if (!t) return;
      addMsg(boss.name + ' — ' + pat.name + '!');
      if (pat.kind === 'aoe_target') {
        addZone({ kind: 'circle', x: t.x, y: t.y, r: pat.radius * f, dur: pat.windup || 1.2, dmg, owner: boss.uid, side: 'enemy', root: pat.root, txt: pat.name, color: '#ff8f6a' });
      } else if (pat.kind === 'aoe_self') {
        addZone({ kind: 'circle', x: boss.x, y: boss.y, r: pat.radius * f, dur: pat.windup || 1.3, dmg, owner: boss.uid, side: 'enemy', txt: pat.name, color: '#ff8f6a' });
      } else if (pat.kind === 'aoe_field') {
        const cnt = pat.count || 2, allies = alive('ally');
        for (let i = 0; i < cnt; i++) {
          const a = allies[(i + Math.floor(rnd() * allies.length)) % allies.length] || t;
          const ox = i === 0 ? 0 : (rnd() - 0.5) * 90 * f, oy = i === 0 ? 0 : (rnd() - 0.5) * 90 * f;
          addZone({ kind: 'circle', x: DS.clamp(a.x + ox, 20, FW - 20), y: DS.clamp(a.y + oy, B.FH * 0.18, B.FH * 0.88), r: pat.radius * f, dur: (pat.windup || 1.4) + i * 0.12, dmg, owner: boss.uid, side: 'enemy', txt: pat.name, color: '#ff8f6a' });
        }
      } else if (pat.kind === 'cone') {
        const dx = t.x - boss.x, dy = t.y - boss.y;
        addZone({ kind: 'cone', ox: boss.x, oy: boss.y, angle: Math.atan2(dy, dx), half: (pat.angle * Math.PI / 180) / 2, range: pat.range * f, dur: pat.windup || 0.9, dmg, owner: boss.uid, side: 'enemy', txt: pat.name, color: '#ff8f6a' });
      } else if (pat.kind === 'dash') {
        const dx = t.x - boss.x, dy = t.y - boss.y, d = Math.hypot(dx, dy) || 1;
        const len = Math.min(d, (pat.range || 300) * f);
        const x1 = DS.clamp(boss.x + dx / d * len, 30, FW - 30), y1 = DS.clamp(boss.y + dy / d * len, B.FH * 0.2, B.FH * 0.86);
        addZone({ kind: 'line', x0: boss.x, y0: boss.y, x1, y1, width: 50 * f, dur: pat.windup || 0.8, dmg, owner: boss.uid, side: 'enemy', txt: pat.name, color: '#ff8f6a' });
      } else if (pat.kind === 'chain') {
        const allies = alive('ally').sort((a, b) => dist(boss, a) - dist(boss, b)).slice(0, pat.count || 3);
        addZone({ kind: 'chain', targets: allies.map(a => a.uid), dur: pat.windup || 0.8, dmg, owner: boss.uid, side: 'enemy', txt: pat.name, color: '#9fdcff' });
      } else if (pat.kind === 'snipe') {
        // 가장 위험한(체력 비율 낮은) 아군 저격
        const allies = alive('ally').sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
        const tgt = allies[0] || t;
        addZone({ kind: 'snipe', target: tgt.uid, x: tgt.x, y: tgt.y, r: 34 * f, dur: pat.windup || 1.1, dmg, owner: boss.uid, side: 'enemy', txt: pat.name, color: '#ffd166' });
      } else if (pat.kind === 'drain') {
        addZone({ kind: 'chain', targets: [t.uid], dur: pat.windup || 0.7, dmg, owner: boss.uid, side: 'enemy', heal: pat.heal || 0.5, txt: pat.name, color: '#c9a2ff' });
      } else {
        attack(boss, t, atkP, {});
      }
      return;
    }
  }
  function resolveZone(z) {
    const S = B.S, f = B.uf;
    const owner = byUid(z.owner);
    const side = z.side; // 'enemy' → 아군 피격
    const targets = S.units.filter(u => u.alive && u.side !== side);
    const hit = [];
    if (z.kind === 'circle') {
      fx({ type: 'zoneFx', x: z.x, y: z.y, r: z.r, color: z.color, dur: 0.45 });
      for (const u of targets) if (Math.hypot(u.x - z.x, u.y - z.y) <= z.r + 10 * f) hit.push(u);
    } else if (z.kind === 'cone') {
      fx({ type: 'coneFx', ox: z.ox, oy: z.oy, angle: z.angle, half: z.half, range: z.range, color: z.color, dur: 0.4 });
      for (const u of targets) {
        const dx = u.x - z.ox, dy = u.y - z.oy, d = Math.hypot(dx, dy);
        if (d > z.range + 10 * f) continue;
        let da = Math.atan2(dy, dx) - z.angle; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
        if (Math.abs(da) <= z.half + 0.12) hit.push(u);
      }
    } else if (z.kind === 'line') {
      fx({ type: 'beam', x0: z.x0, y0: z.y0, x1: z.x1, y1: z.y1, color: z.color, dur: 0.4 });
      const dx = z.x1 - z.x0, dy = z.y1 - z.y0, len2 = dx * dx + dy * dy || 1;
      for (const u of targets) {
        const t = DS.clamp(((u.x - z.x0) * dx + (u.y - z.y0) * dy) / len2, 0, 1);
        const px = z.x0 + dx * t, py = z.y0 + dy * t;
        if (Math.hypot(u.x - px, u.y - py) <= z.width / 2 + 12 * f) hit.push(u);
      }
      if (owner && owner.alive) { owner.x = z.x1; owner.y = z.y1; owner.tx = z.x1; owner.ty = z.y1; }
    } else if (z.kind === 'chain') {
      for (const uid of z.targets) { const u = byUid(uid); if (u && u.alive) hit.push(u); }
    } else if (z.kind === 'snipe') {
      const u = byUid(z.target); if (u && u.alive) hit.push(u); else { const alt = alive('ally')[0]; if (alt) hit.push(alt); }
      fx({ type: 'zoneFx', x: z.x, y: z.y, r: z.r, color: z.color, dur: 0.45 });
    }
    let total = 0;
    for (const u of hit) { total += dealDamage(u, z.dmg, owner, { magic: true, skill: true, }); if (z.root) u.rootUntil = Math.max(u.rootUntil, S.time + z.root); if (z.slow) u.slowUntil = Math.max(u.slowUntil, S.time + z.slow); }
    if (total > 0 && owner && owner.alive && z.heal && total > 0) { healUnit(owner, total * z.heal); }
    if (total > 0 && owner && owner.isBoss) { addMsg(z.txt + ' 적중!'); shake(4.5, 0.18); hitstop(0.045); flash(total > 0 ? 0.14 : 0.1, '#ff9a6a'); camPunch(0.035, 0.26, FW * 0.5, B.FH * 0.5); }
  }

  /* ---------- 틱 ---------- */
  function tick(dt) {
    const S = B.S; if (!S || S.done) return;
    if (S.endResult) { S.endTimer -= dt; if (S.endTimer <= 0) B.finish(); return; }
    S.time += dt; B.time += dt;
    if (S.msgTimer > 0) { S.msgTimer -= dt; if (S.msgTimer <= 0) S.msg = ''; }
    // 전술 쿨다운 · 발동 배너 · 화공 연소 구역 도트
    for (const tk in S.tactics) if (S.tactics[tk] > 0) S.tactics[tk] = Math.max(0, S.tactics[tk] - dt);
    if (S.tacticBanner) { S.tacticBanner.t += dt; if (S.tacticBanner.t >= S.tacticBanner.dur) S.tacticBanner = null; }
    if (S.burnZones && S.burnZones.length) {
      for (const z of S.burnZones) {
        if (S.time >= z.next) {
          z.next = S.time + 0.5;
          if (S.time <= z.until) {
            const owner = (z.owner && z.owner.alive) ? z.owner : null;
            for (const e of alive('enemy')) if (Math.hypot(e.x - z.x, e.y - z.y) <= z.r + 8 * B.uf) {
              dealDamage(e, z.power, owner, { magic: true, skill: true, tactic: true, dot: true, burn: true, noCrit: true });
              if (e.alive) { e.morale = Math.max(0, e.morale - 2.0); if (e.morale <= 0) routUnit(e, owner); }
            }
            fx({ type: 'zoneFx', x: z.x, y: z.y, r: z.r, color: '#ff8a4a', dur: 0.4 });
          }
        }
      }
      S.burnZones = S.burnZones.filter(z => z.until > S.time);
      checkEnd(); if (S.endResult) return;
    }
    // 화면 흔들림·섬광·쓰러진/패주 유닛·콤보·모션 타이머
    if (B.shakeT > 0) { B.shakeT -= dt; if (B.shakeT <= 0) B.shake = 0; }
    if (S.flash) { S.flash.t += dt; if (S.flash.t >= S.flash.dur) S.flash = null; }
    if (S.fallen.length) { for (const d of S.fallen) d.t += dt; S.fallen = S.fallen.filter(d => d.t < d.dur); }
    if (S.fleeing.length) { for (const d of S.fleeing) d.t += dt; S.fleeing = S.fleeing.filter(d => d.t < d.dur); }
    if (S.combo && S.combo.t > 0) { S.combo.t -= dt; if (S.combo.t <= 0) S.combo.n = 0; }
    for (const u of S.units) {
      if (u.atkT > 0) u.atkT = Math.max(0, u.atkT - dt);
      if (u.hitT > 0) u.hitT = Math.max(0, u.hitT - dt);
      if (u.moveT > 0) u.moveT = Math.max(0, u.moveT - dt);
      u.movedTick = false;
      // 넉백 — 부드러운 밀림 속도 적분 + 감쇠 (패권전 돌격 넉백 손맛)
      if (u.kbX || u.kbY) {
        u.x = DS.clamp(u.x + u.kbX * dt * 4.2, 48, FW - 48);
        u.y = clampFieldY(u.y + u.kbY * dt * 2.6, 4);
        const dec = Math.max(0, 1 - TUNE.KNOCK_DECAY * dt);
        u.kbX *= dec; u.kbY *= dec;
        if (Math.abs(u.kbX) < 2 && Math.abs(u.kbY) < 2) { u.kbX = 0; u.kbY = 0; }
      }
      if (u.alive) {
        const mv = Math.hypot(u.x - (u.px == null ? u.x : u.px), u.y - (u.py == null ? u.y : u.py));
        if (mv > 0.6) u.moveT = 0.12;
        // v9: 걷는/돌진하는 부대 발밑에 흙먼지가 이따금 피어오른다
        if (mv > 0.9 && !S.simulating && vr() < dt * 6.5 && S.fx.length < 150) {
          fx({ type: 'dust', x: u.x + (u.side === 'ally' ? -1 : 1) * (10 + vr() * 14) * B.uf, y: u.y + (vr() - 0.5) * 10 * B.uf, r: (9 + vr() * 7) * B.uf, color: '#cbb78f', dur: 0.42 });
        }
        u.px = u.x; u.py = u.y;
      }
    }
    // 보스 패턴 구역 / 이펙트
    for (const z of S.zones) {
      z.t += dt;
      if (!z.resolved && z.t >= z.dur) { z.resolved = true; resolveZone(z); z.t = z.dur; checkEnd(); if (S.endResult) return; }
    }
    S.zones = S.zones.filter(z => z.t < z.dur + 0.35);
    for (const p of S.fx) { if (p.delay > 0) { p.delay -= dt; continue; } p.t += dt; }
    S.fx = S.fx.filter(p => p.t < p.dur);

    for (const u of S.units) {
      if (!u.alive) continue;
      if (u.expireAt && S.time >= u.expireAt) { u.alive = false; fx({ type: 'ring', x: u.x, y: u.y, r: 26 * B.uf, color: '#c8a8ff', dur: 0.4 }); continue; }
      // 쿨다운/버프 정리
      if (u.cd > 0) u.cd -= dt;
      for (const k in u.skillCds) if (u.skillCds[k] > 0) u.skillCds[k] = Math.max(0, u.skillCds[k] - dt);
      u.buffs = u.buffs.filter(b => b.until > S.time);
      if (u.soldiers) for (const sd of u.soldiers) { if (sd.atk > 0) sd.atk = Math.max(0, sd.atk - dt * 3.4); if (!sd.alive && sd.deadT > 0 && sd.deadT < 6) sd.deadT += dt; }
      // 사기 자연 회복 — 2.6초 이상 피격되지 않으면 서서히 회복
      if (S.time - (u.hurtAt == null ? -99 : u.hurtAt) > TUNE.MORALE_REGEN_DELAY && u.morale < u.maxMorale) u.morale = Math.min(u.maxMorale, u.morale + TUNE.MORALE_REGEN * dt);
      // 마력 회복
      if (u.maxMp > 0 && u.mp < u.maxMp) u.mp = Math.min(u.maxMp, u.mp + (u.isBoss ? 0 : 1.6 * dt));
      if (u.stunUntil > S.time) continue;
      const slowF = effSpeed(u);
      const isAlly = u.side === 'ally';
      const auto = isAlly && S.auto;
      // 대상 결정
      if (isAlly) {
        if (auto) {
          let tg = u.target ? byUid(u.target) : null;
          if (!tg || !tg.alive) { tg = chooseTarget(u); u.target = tg ? tg.uid : null; }
          if (tg) u.order = 'attack';
        }
        let tgt = u.target ? byUid(u.target) : null;
        if (tgt && !tgt.alive) { u.target = null; tgt = null; if (u.order === 'attack') u.order = 'idle'; u.queuedSkill = null; }
        if (!tgt && !auto) tgt = nearestEnemy(u, u.range * B.uf + 62 * B.uf); // 기회 공격(추격 없음)
        // 예약 스킬
        if (u.queuedSkill && tgt && tgt.alive) {
          const sk = DS.SKILLS[u.queuedSkill];
          if (u.mp >= sk.mp && (u.skillCds[u.queuedSkill] || 0) <= 0 && dist(u, tgt) <= (sk.range || u.range) + 10 * B.uf) {
            const qs = u.queuedSkill; u.queuedSkill = null; castSkill(u, qs); checkEnd(); if (S.endResult) return;
          }
        }
        if (u.order === 'move' && slowF > 0) {
          moveToward(u, u.tx, u.ty, slowF * dt);
          if (Math.hypot(u.tx - u.x, u.ty - u.y) < 3) { u.order = 'idle'; }
          continue;
        }
        if (tgt && (u.order === 'attack' || auto || u.queuedSkill)) {
          combatStep(u, tgt, auto, slowF, dt);
          if (S.endResult) return;
        } else if (tgt && u.order !== 'attack') {
          // 기회 공격만
          if (u.cd <= 0) { attack(u, tgt, 1, {}); u.cd = 1 / Math.max(0.2, u.aspd * (auto ? 0.85 : 1)); checkEnd(); if (S.endResult) return; }
        }
      } else {
        // 적
        if (u.isBoss) {
          u.patTimer -= dt;
          if (u.patTimer <= 0) { bossPattern(u); checkEnd(); if (S.endResult) return; }
        }
        let tgt = u.target ? byUid(u.target) : null;
        if (!tgt || !tgt.alive || !isAllyUnit(tgt)) { const ne = u.isBoss ? pickBossTarget(u) : chooseTarget(u); tgt = ne; u.target = ne ? ne.uid : null; }
        if (tgt) { combatStep(u, tgt, true, slowF, dt); if (S.endResult) return; }
      }
    }
    // v9: 화면 밖으로 밀리지 않게 + 자기 레인(y)으로 서서히 복귀(좌우 대치 유지)
    for (const u of S.units) {
      if (!u.alive || u.isBoss) continue;
      u.x = DS.clamp(u.x, 54, FW - 54);
      if (u.laneY != null && u.order !== 'move') u.y += (u.laneY - u.y) * Math.min(1, dt * 0.4);
    }
    // v9: 밀어내기 분리 — 같은 편은 넓게, 적과는 최소 간격만 (한 점에 뭉쳐 이름표가 뭉개지지 않게)
    const sepList = S.units.filter(u => u.alive);
    for (let i = 0; i < sepList.length; i++) {
      const a = sepList[i];
      for (let j = i + 1; j < sepList.length; j++) {
        const c2 = sepList[j];
        const same = a.side === c2.side;
        const dx = c2.x - a.x, dy = c2.y - a.y;
        const ex = dx / (same ? 1.0 : 0.94), ey = dy * (same ? 1.5 : 1.22);
        const d = Math.hypot(ex, ey);
        const bossPair = a.isBoss || c2.isBoss;
        const min = same ? (bossPair ? 132 : 104) * B.uf : (bossPair ? 92 : 60) * B.uf;
        if (d > 0.01 && d < min) {
          const k2 = (min - d) / d * (same ? 0.30 : 0.16);
          const px = ex * k2, py = ey * k2 / (same ? 1.5 : 1.22);
          if (!a.isBoss) { a.x -= px * 0.5; a.y -= py * 0.5; }
          if (!c2.isBoss) { c2.x += px * 0.5; c2.y += py * 0.5; }
        }
      }
    }
    for (const u of S.units) {
      if (!u.alive) continue;
      u.x = DS.clamp(u.x, 48, FW - 48);
      u.y = clampFieldY(u.y, 4);
    }
    // 시간 제한 — 남은 병력 비율이 높은 쪽 승리
    if (S.time >= S.timeLimit && !S.endResult) {
      const aHp = S.units.filter(u => u.side === 'ally' && u.alive).reduce((a, u) => a + u.hp / Math.max(1, u.maxHp), 0);
      const eHp = S.units.filter(u => u.side === 'enemy' && u.alive).reduce((a, u) => a + u.hp / Math.max(1, u.maxHp), 0);
      S.endResult = { win: aHp >= eHp, retreat: false, timeout: true }; S.endTimer = 0.6;
    }
    checkEnd();
  }
  // v8: 부대별 교전 — 원거리는 사거리 유지·카이팅, 근접은 레인 유지하며 전열에서 교전
  function combatStep(u, tgt, auto, slowF, dt) {
    const S = B.S; const f = B.uf;
    const d = dist(u, tgt);
    const dir = u.side === 'ally' ? 1 : -1;
    const isRanged = (u.role === 'archer' || u.role === 'caster') && !u.isBoss;
    const rng = u.range * f * ((u.volleyT > S.time && u.role === 'archer') ? TUNE.VOLLEY_RANGE : 1) + (tgt.isBoss ? 14 * f : 6 * f);
    if (isRanged) {
      const near = nearestEnemy(u);
      const nearD = near ? dist(u, near) : 1e9;
      const keepMin = 78 * f;
      const backLimit = u.side === 'ally' ? 150 : FW - 150;
      const atWall = Math.abs(u.x - backLimit) < 5;
      if (nearD < keepMin && !atWall) {
        // 붙은 적에게서 조금 빠지며 사거리를 되찾는다 (적은 오른쪽, 아군은 왼쪽으로 — 후열 한계선에 미치면 더 못 빠진다)
        const step = slowF * 0.8 * dt;
        u.x = DS.clamp(u.x - dir * step, u.side === 'ally' ? 150 : 60, u.side === 'ally' ? FW - 60 : FW - 150);
        const lane = u.laneY != null ? u.laneY : u.y;
        u.y = clampFieldY(u.y + (lane - u.y) * Math.min(1, dt * 1.5), 4);
        u.movedTick = true;
        return;
      }
      if (d > rng) {
        if (slowF > 0) {
          const tx = tgt.x - dir * (rng * 0.88);
          const slot = ((parseInt(String(u.uid).replace(/\D/g, ''), 10) || 0) % 3 - 1);
          const lane = u.laneY != null ? u.laneY : u.y;
          const ty = lane * 0.58 + tgt.y * 0.42 + slot * 12 * f;
          moveToward(u, tx, ty, slowF * dt);
        }
      } else if (u.cd <= 0) {
        attack(u, tgt, 1, {});
        const aspd = u.aspd * (auto ? 0.85 : 1) * (u.volleyT > S.time ? 1.3 : 1);
        u.cd = 1 / Math.max(0.2, aspd);
        checkEnd();
      }
    } else {
      // 근접 — 적과 맞닿으면(reach) 곧바로 교전. 접근점은 대상 앞쪽에 레인을 유지해 늘어선다
      const reach = rng + 54 * f + (tgt.isBoss ? 16 * f : 0);
      if (d > reach) {
        if (slowF > 0) {
          const lane = (u.laneY != null) ? u.laneY : u.y;
          const ap = approachPoint(u, tgt, u.range * f, lane);
          moveToward(u, ap.x, ap.y, slowF * dt);
        }
      } else if (u.cd <= 0) {
        attack(u, tgt, 1, {});
        u.cd = 1 / Math.max(0.2, u.aspd * (auto ? 0.85 : 1));
        checkEnd();
      }
    }
  }
  function isAllyUnit(u) { return u.side === 'ally'; }
  function approachPoint(u, tgt, rng, laneY) {
    const n = (parseInt(String(u.uid).replace(/\D/g, ''), 10) || 0);
    const dir = u.side === 'ally' ? 1 : -1;
    if (u.isBoss) return { x: tgt.x - dir * 12 * B.uf, y: tgt.y };
    // 대상 앞쪽에 늘어서되 레인(y)을 지켜 전열이 한 점에 뭉치지 않게 — 슬롯마다 한 걸음씩 뒤로 물러서 대오를 만든다
    const slot = (n % 5) - 2;
    const gap = rng * 0.7 + 10 * B.uf + (slot + 2) * 9 * B.uf;
    const yOff = slot * 12 * B.uf;
    let y = tgt.y + yOff;
    if (laneY != null) y = y * 0.42 + laneY * 0.58;
    return { x: DS.clamp(tgt.x - dir * gap, 40, FW - 40), y: clampFieldY(y, 4) };
  }
  function moveToward(u, x, y, step) {
    const dx = x - u.x, dy = y - u.y, d = Math.hypot(dx, dy);
    if (d < 0.01 || step <= 0) return;
    const s = Math.min(step, d);
    const nx = DS.clamp(u.x + dx / d * s, 48, FW - 48), ny = clampFieldY(u.y + dy / d * s, 4);
    if (Math.abs(nx - u.x) + Math.abs(ny - u.y) > 0.001) { u.x = nx; u.y = ny; u.movedTick = true; }
  }

  /* ---------- 캔버스 입력 ---------- */
  function evPos(e) { const r = B.canvas.getBoundingClientRect(); return { sx: e.clientX - r.left, sy: e.clientY - r.top }; }
  function pickUnit(px, py) {
    const S = B.S; if (!S) return null;
    let best = null, bd = 1e9;
    for (const u of S.units) {
      if (!u.alive) continue;
      const H = unitSpriteHeight(u, B.uf);
      const halfW = Math.max(18 * B.uf, H * (u.isBoss ? 0.32 : 0.24));
      const cy = u.y - H * 0.42;
      if (Math.abs(px - u.x) > halfW * 1.15 || Math.abs(py - cy) > H * 0.5) continue;
      const d = Math.hypot(px - u.x, py - cy);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  function onDown(e) {
    const S = B.S; if (!B.active || !S || S.done) return;
    B.canvas.setPointerCapture && B.canvas.setPointerCapture(e.pointerId);
    const p = evPos(e), w = s2f(p.sx, p.sy);
    B.pointer = { sx: p.sx, sy: p.sy, fx: w.x, fy: w.y, moved: false, hit: pickUnit(w.x, w.y) };
  }
  function onMove(e) {
    const S = B.S; if (!B.pointer || !S) return;
    const p = evPos(e); const dx = p.sx - B.pointer.sx, dy = p.sy - B.pointer.sy;
    if (!B.pointer.moved && Math.hypot(dx, dy) > 9) B.pointer.moved = true;
    if (B.pointer.moved) {
      const a = B.pointer, b = s2f(p.sx, p.sy);
      S.box = { x0: a.fx, y0: a.fy, x1: b.x, y1: b.y };
    }
  }
  function onUp(e) {
    const S = B.S; const p = B.pointer; B.pointer = null; if (!B.active || !S || !p || S.done) { if (S) S.box = null; return; }
    if (p.moved && S.box) {
      const x0 = Math.min(S.box.x0, S.box.x1), x1 = Math.max(S.box.x0, S.box.x1), y0 = Math.min(S.box.y0, S.box.y1), y1 = Math.max(S.box.y0, S.box.y1);
      if (x1 - x0 > 12 || y1 - y0 > 12) {
        S.selected = [];
        for (const u of S.units) if (u.alive && u.side === 'ally' && u.refType !== 'summon' && u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1) S.selected.push(u.uid);
      }
      S.box = null; updateHud(true); return;
    }
    S.box = null;
    const hit = pickUnit(p.fx, p.fy);
    if (hit) {
      if (hit.side === 'ally' && hit.refType !== 'summon') {
        const i = S.selected.indexOf(hit.uid);
        if (i >= 0) S.selected.splice(i, 1); else S.selected.push(hit.uid);
        updateHud(true);
      } else if (hit.side === 'enemy') {
        if (S.selected.length) {
          for (const uid of S.selected) { const u = byUid(uid); if (u && u.alive) { u.target = hit.uid; u.order = 'attack'; } }
          addMsg('공격 대상: ' + hit.name + (hit.isBoss ? ' (Lv.' + hit.level + ')' : ''));
        } else { S.inspect = hit.uid; }
        updateHud(true);
      }
      return;
    }
    // 빈 땅
    if (S.selected.length) {
      moveSelected(p.fx, p.fy);
    } else if (S.inspect) { S.inspect = null; updateHud(true); }
  }
  function moveSelected(px, py) {
    const S = B.S; const f = B.uf;
    const units = S.selected.map(byUid).filter(u => u && u.alive);
    if (!units.length) return;
    const cols = Math.ceil(Math.sqrt(units.length));
    units.forEach((u, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const ox = (c - (cols - 1) / 2) * 44 * f, oy = (r - Math.floor((units.length - 1) / cols) / 2) * 44 * f;
      u.tx = DS.clamp(px + ox, 48, FW - 48); u.ty = clampFieldY(py + oy, 4);
      u.order = 'move'; u.target = null; u.queuedSkill = null;
    });
    fx({ type: 'ring', x: DS.clamp(px, 20, FW - 20), y: DS.clamp(py, 20, B.FH - 20), r: 20 * f, color: '#ffe6a1', dur: 0.4 });
  }

  /* ---------- 명령 ---------- */
  B.cmdSelectAll = function () { const S = B.S; if (!S) return; S.selected = S.units.filter(u => u.alive && u.side === 'ally' && u.refType !== 'summon').map(u => u.uid); updateHud(true); };
  B.cmdSelectNone = function () { const S = B.S; if (!S) return; S.selected = []; updateHud(true); };
  B.cmdGather = function () {
    const S = B.S; if (!S) return;
    const hero = S.units.find(u => u.refType === 'hero' && u.alive) || S.units.find(u => u.side === 'ally' && u.alive);
    if (!hero) return;
    const units = (S.selected.length ? S.selected.map(byUid).filter(u => u && u.alive) : S.units.filter(u => u.side === 'ally' && u.alive && u.refType !== 'summon'));
    const f = B.uf, n = units.length, cols = Math.ceil(Math.sqrt(n));
    units.forEach((u, i) => {
      const ring = 52 * f + Math.floor(i / 6) * 30 * f;
      const a = (i / Math.max(1, Math.min(n, 6))) * Math.PI * 2;
      const ox = i === 0 ? 0 : Math.cos(a) * ring, oy = i === 0 ? 0 : Math.sin(a) * ring * 0.65;
      u.tx = DS.clamp(hero.x + ox, 48, FW - 48); u.ty = clampFieldY(hero.y + oy, 4);
      u.order = 'move'; u.target = null;
    });
    addMsg('집결! 선택한 부대가 주인공 곁으로 모입니다.');
    fx({ type: 'ring', x: hero.x, y: hero.y, r: 56 * f, color: '#ffe6a1', dur: 0.5 });
    updateHud(true);
  };
  B.cmdPause = function () { const S = B.S; if (!S) return; S.paused = !S.paused; updateHud(true); };
  // v6: 기본 배속 2×, 탭 순환 1× → 2× → 4×
  B.cmdSpeed = function () { const S = B.S; if (!S) return; S.speed = S.speed === 1 ? 2 : S.speed === 2 ? 4 : 1; if (DS.g) DS.g.settings.speed = S.speed; updateHud(true); };
  B.cmdAuto = function () { const S = B.S; if (!S) return; S.auto = !S.auto; if (DS.g) DS.g.settings.autoBattle = S.auto; addMsg(S.auto ? '자동 지휘 ON — 부대가 알아서 적을 추격해 공격합니다.' : '자동 지휘 OFF — 부대를 선택해 직접 지휘하세요.'); updateHud(true); };
  B.cmdTactic = function (id) {
    const S = B.S; if (!S || S.done || S.resolving) return false;
    const T = TACTICS[id]; if (!T) return false;
    if (S.paused) { addMsg('일시정지 중에는 전술을 쓸 수 없습니다.'); updateHud(true); return false; }
    if ((S.tactics[id] || 0) > 0) { addMsg(T.name + ' 재사용 대기 중 (' + Math.ceil(S.tactics[id]) + '초)'); updateHud(true); return false; }
    if (!alive('ally').length || !alive('enemy').length) return false;
    let ok = false;
    if (id === 'volley') ok = tacticVolley(S);
    else if (id === 'fire') ok = tacticFire(S);
    else if (id === 'charge') ok = tacticCharge(S);
    else if (id === 'rally') ok = tacticRally(S);
    if (!ok) { updateHud(true); return false; }
    S.tactics[id] = T.cd;
    S.tacticUses++;
    S.tacticBanner = { id, icon: T.icon, text: T.name + ' 발동!', t: 0, dur: 1.3, color: T.color };
    addMsg(T.icon + ' ' + T.name + ' 발동!');
    B.pulseTactic && B.pulseTactic(id);
    bsfx('skill');
    checkEnd();
    updateHud(true);
    return true;
  };
  // v8: ⚡ 결과 — 남은 전투를 실시간과 같은 고정 스텝(0.033초)·같은 시드 난수로 끝까지 시뮬해 즉시 결산 (패권전 skipToEnd 이식)
  B.cmdResult = function () {
    const S = B.S; if (!S || S.done || S.resolving) return false;
    if (!S.endResult) {
      S.resolving = true; S.simulating = true;
      try {
        let steps = 0; const maxSteps = Math.ceil((S.timeLimit + 5) / STEP) + 60;
        while (!S.endResult && !S.done && steps < maxSteps) { tick(STEP); steps++; }
        if (!S.endResult && !S.done) {
          const aHp = S.units.filter(u => u.side === 'ally' && u.alive).reduce((a, u) => a + u.hp / Math.max(1, u.maxHp), 0);
          const eHp = S.units.filter(u => u.side === 'enemy' && u.alive).reduce((a, u) => a + u.hp / Math.max(1, u.maxHp), 0);
          S.endResult = { win: aHp >= eHp, retreat: false, timeout: true };
        }
      } finally { S.simulating = false; S.resolving = false; }
    }
    if (S.endResult) { S.endTimer = 0; B.finish(); return true; }
    return false;
  };
  B.cmdSkill = function (skillId) {
    const S = B.S; if (!S || S.paused) return;
    if (!S.selected.length) { addMsg('먼저 아군을 선택하세요.'); updateHud(true); return; }
    let used = 0;
    for (const uid of S.selected) { const u = byUid(uid); if (!u || !u.alive) continue; if (!u.skills.includes(skillId)) continue; if (castSkill(u, skillId)) used++; }
    if (!used) updateHud(true);
  };
  B.cmdPotion = function (pid) {
    const S = B.S; const st = DS.g; if (!S || !st || S.paused || S.done) return;
    pid = pid || 'p_heal_s';
    if ((st.inv.potions[pid] || 0) <= 0) { addMsg(DS.POTIONS[pid].name + '이(가) 없습니다.'); updateHud(true); return; }
    const p = DS.POTIONS[pid];
    let tgt = null;
    const sel = S.selected.map(byUid).filter(u => u && u.alive && u.side === 'ally');
    if (p.kind === 'revive') { tgt = S.units.find(u => u.side === 'ally' && !u.alive && !u.routed && u.hp <= 0 && (u.refType === 'hero' || u.refType === 'merc')); }
    else if (p.kind === 'hp') { tgt = sel.length ? sel.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] : lowestAlly(true); }
    else { tgt = sel.length ? sel[0] : lowestAlly(false); }
    if (!tgt) { addMsg('대상이 없습니다.'); updateHud(true); return; }
    if (p.kind === 'revive') { tgt.alive = true; tgt.hp = Math.round(tgt.maxHp * p.value); tgt.mp = 0; tgt.stunUntil = 0; tgt.morale = Math.max(tgt.morale || 0, 45); addMsg(tgt.name + ' 부활!'); }
    else if (p.kind === 'hp') { if (tgt.hp >= tgt.maxHp) { addMsg('체력이 가득합니다.'); updateHud(true); return; } healUnit(tgt, p.value); }
    else { tgt.mp = Math.min(tgt.maxMp, tgt.mp + p.value); addText(tgt.x, tgt.y - 40 * B.uf, '+' + p.value + ' MP', '#9fdcff'); }
    st.inv.potions[pid]--; fx({ type: 'heal', x: tgt.x, y: tgt.y - 8 * B.uf, dur: 0.5 });
    addMsg(p.name + ' 사용 → ' + tgt.name); updateHud(true);
  };
  B.cmdRetreat = function () {
    const S = B.S; if (!S || S.done) return;
    B.end(false, 'retreat');
  };
  B.end = function (win, retreat) {
    const S = B.S; if (!S || S.done) return;
    S.endResult = { win: !!win, retreat: !!retreat, immediate: true };
    B.finish();
  };

  /* ---------- HUD ---------- */
  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  // v9: 전술 카드 쿨다운 스윕 — 프레임마다 호출해 부드럽게 차오른다
  function updateTacticDom(S) {
    if (B.headless || !S) return;
    for (const id of TACTIC_ORDER) {
      const btn = document.getElementById('tct_' + id); if (!btn) continue;
      const T = TACTICS[id];
      const cd = S.tactics ? (S.tactics[id] || 0) : 0;
      const ratio = T.cd > 0 ? Math.max(0, Math.min(1, cd / T.cd)) : 0;
      const rv = ratio.toFixed(3);
      if (btn.getAttribute('data-cd') !== rv) { btn.style.setProperty('--cd', rv); btn.setAttribute('data-cd', rv); }
      const small = btn.querySelector('small');
      const txt = cd > 0.05 ? Math.ceil(cd) + '초' : '준비';
      if (small && small.textContent !== txt) small.textContent = txt;
      const isCd = cd > 0.05;
      if (btn.classList.contains('cd') !== isCd) btn.classList.toggle('cd', isCd);
      const isReady = !isCd && !S.paused && !S.done && !S.endResult;
      if (btn.classList.contains('ready') !== isReady) btn.classList.toggle('ready', isReady);
    }
  }
  // v9: 부대 카드(좌→우) — 카드를 탭해 부대를 고르고, 체력·사기·병사 수가 실시간으로 줄어든다
  function renderSquads(S, allies) {
    const box = document.getElementById('bbSquads'); if (!box) return;
    const roster = allies.filter(u => u.refType !== 'summon');
    const esc = DS.esc || (s => String(s == null ? '' : s));
    const sig = roster.map(u => u.uid + (S.selected.includes(u.uid) ? '1' : '0')).join(',');
    if (box.getAttribute('data-sig') !== sig) {
      box.innerHTML = roster.map(u => {
        return '<button class="sqc' + (S.selected.includes(u.uid) ? ' sel' : '') + '" data-act="b-squad" data-a="' + u.uid + '">' +
          (u.portrait ? '<img src="' + esc(u.portrait) + '" alt="">' : '') +
          '<span class="sqc-tx"><b>' + esc(u.name) + '</b><i class="sqc-hp"><em></em></i><i class="sqc-mo"><em></em></i></span>' +
          '<small class="sqc-n"></small></button>';
      }).join('');
      box.setAttribute('data-sig', sig);
    }
    for (const u of roster) {
      const el = box.querySelector('.sqc[data-a="' + u.uid + '"]'); if (!el) continue;
      const down = !u.alive;
      if (el.classList.contains('down') !== down) el.classList.toggle('down', down);
      const hp = el.querySelector('.sqc-hp em'); if (hp) hp.style.width = Math.max(0, Math.min(100, Math.round(u.hp / Math.max(1, u.maxHp) * 100))) + '%';
      const mo = el.querySelector('.sqc-mo em'); if (mo) mo.style.width = Math.max(0, Math.min(100, Math.round((u.morale || 0) / Math.max(1, u.maxMorale || 100) * 100))) + '%';
      const n = el.querySelector('.sqc-n');
      if (n) {
        const g = u.refType === 'hero' ? '주' : (ROLE_GLYPH[u.cls] || '·');
        const t = g + ' · ' + (u.alive ? unitSoldiers(u) + '명' : (u.routed ? '패주' : '전사'));
        if (n.textContent !== t) n.textContent = t;
      }
    }
  }
  function updateHud(force) {
    if (B.headless) return;
    const S = B.S; if (!S) return;
    const $ = id => document.getElementById(id);
    const setTxt = (id, t) => { const el = $(id); if (el && el.textContent !== t) el.textContent = t; };
    // v9: 스킬 줄 표시 등으로 하단 패널 높이가 변하면 무대 범위를 다시 잰다
    const botEl = $('battleBottom');
    if (botEl) { const bh = botEl.getBoundingClientRect().height; if (B.hudBotH == null || Math.abs(bh - B.hudBotH) > 8) { computeArena(); clampAllUnits(); } }
    const allies = S.units.filter(u => u.side === 'ally');
    const enemies = S.units.filter(u => u.side === 'enemy');
    const aAlive = allies.filter(u => u.alive).length, eAlive = enemies.filter(u => u.alive).length;
    const boss = enemies.find(u => u.isBoss) || null;
    const aSold = sideSoldiers('ally'), eSold = sideSoldiers('enemy');
    const aTot = Math.max(1, S.initSoldiers.ally), eTot = Math.max(1, S.initSoldiers.enemy);
    setTxt('btName', S.title);
    setTxt('btLv', 'Lv.' + (S.bossDef ? S.bossDef.lv : (S.encounter ? S.encounter.lv : (S.huntLv || 1))));
    setTxt('btTime', fmtTime(S.time));
    setTxt('btSub', (S.paused ? '일시정지' : '교전 중') + ' · 아군 ' + aAlive + '부대 · 적 ' + eAlive + '부대');
    // v9: 상단 병력 수 = 남은 병사(지휘관 포함) 수
    setTxt('bAliveA', String(aSold)); setTxt('bAliveE', String(eSold));
    const ab = $('bAliveABar'), eb = $('bAliveEBar');
    if (ab) ab.style.width = Math.min(100, Math.round(aSold / aTot * 100)) + '%';
    if (eb) eb.style.width = Math.min(100, Math.round(eSold / eTot * 100)) + '%';
    // v9: 전세 바 — 양군 남은 체력 비율
    const poolA = hpPool('ally'), poolE = hpPool('enemy');
    const share = (poolA.cur + poolE.cur) > 0 ? poolA.cur / (poolA.cur + poolE.cur) : 0.5;
    const balA = $('bBalA'), balE = $('bBalE');
    if (balA) balA.style.width = Math.max(3, Math.round(share * 100)) + '%';
    if (balE) balE.style.width = Math.max(3, Math.round((1 - share) * 100)) + '%';
    // 양군 평균 사기 게이지
    const avgMor = (side) => { const arr = S.units.filter(u => u.side === side && u.alive); if (!arr.length) return 0; return arr.reduce((a, u) => a + (u.morale || 0), 0) / arr.length; };
    const mbA = $('bMoraleABar'), mbE = $('bMoraleEBar');
    if (mbA) mbA.style.width = Math.round(Math.max(0, Math.min(100, avgMor('ally')))) + '%';
    if (mbE) mbE.style.width = Math.round(Math.max(0, Math.min(100, avgMor('enemy')))) + '%';
    const bossBar = $('btBossBar');
    if (bossBar) {
      if (boss) {
        bossBar.classList.remove('hidden');
        setTxt('btBossName', boss.name);
        setTxt('btBossHp', DS.fmt(Math.max(0, Math.ceil(boss.hp))) + ' / ' + DS.fmt(boss.maxHp) + ' (' + Math.ceil(Math.max(0, boss.hp) / boss.maxHp * 100) + '%)');
        const bf = $('btBossFill'); if (bf) bf.style.width = Math.max(0, Math.min(100, boss.hp / boss.maxHp * 100)) + '%';
      } else bossBar.classList.add('hidden');
    }
    const bp = $('btPause'); if (bp) { setTxt('btPause', S.paused ? '▶ 계속' : '⏸ 일시정지'); bp.classList.toggle('on', S.paused); }
    const bs = $('btSpeed'); if (bs) { setTxt('btSpeed', S.speed + '×'); bs.classList.toggle('on', S.speed > 1); }
    const ba = $('btAuto'); if (ba) { setTxt('btAuto', S.auto ? '자동 ON' : '자동 OFF'); ba.classList.toggle('on', S.auto); }
    const br = $('btResult'); if (br) { br.classList.toggle('busy', !!S.resolving); br.classList.toggle('off', S.done); }
    setTxt('btPot', '×' + ((DS.g && DS.g.inv.potions.p_heal_s) || 0));
    // v9: 전술 카드 스윕·준비 상태
    updateTacticDom(S);
    // v9: 부대 카드
    renderSquads(S, allies);
    // 하단 정보
    const sel = S.selected.map(byUid).filter(u => u && u.alive);
    let info = '';
    if (sel.length) {
      const u = sel[0];
      info = '<b>' + u.name + '</b> Lv.' + u.level + ' · HP ' + Math.ceil(u.hp) + '/' + u.maxHp + ' · MP ' + Math.floor(u.mp) + '/' + u.maxMp + ' · 공격 ' + u.atk + ' · 방어 ' + u.def + (sel.length > 1 ? ' · 외 ' + (sel.length - 1) + '부대 선택' : '');
      if (u.queuedSkill) info += ' · 대기: ' + DS.SKILLS[u.queuedSkill].name;
      else info += ' · 적 탭=공격';
    } else if (S.inspect) {
      const e = byUid(S.inspect);
      if (e) info = '<b>' + e.name + '</b> Lv.' + e.level + ' · HP ' + Math.ceil(e.hp) + '/' + e.maxHp + ' · 공격 ' + e.atk + ' · 방어 ' + e.def + ' · 사거리 ' + Math.round(e.range);
      else info = '아군을 탭해 선택하세요.';
    } else {
      info = S.msg || '아군을 탭해 선택 · 적을 탭해 집중 공격 · 빈 땅을 탭해 이동 · 드래그 다부대 선택';
    }
    $('bbInfo').innerHTML = info;
    // 하단 초상화 + 역할 배지
    const pi = $('bbPortrait'), roleEl = $('bbRole');
    if (pi) {
      const focus = sel.length ? sel[0] : null;
      const heroU = S.units.find(u => u.refType === 'hero');
      const srcU = focus || heroU;
      if (srcU && srcU.portrait) {
        if (pi.getAttribute('data-src') !== srcU.portrait) { pi.src = srcU.portrait; pi.setAttribute('data-src', srcU.portrait); }
        pi.classList.remove('off');
      } else pi.classList.add('off');
      const ROLE_KR = { spear: '창병', archer: '궁병', mage: '술사', healer: '의사', shield: '방패병', scholar: '선비', summoner: '영술사', porter: '짐꾼' };
      const rt = focus ? (focus.refType === 'hero' ? '주인공' : (ROLE_KR[focus.cls] || '용병')) : '주인공';
      if (roleEl) roleEl.textContent = rt;
    }
    // 스킬 버튼 (버튼 구성이 바뀔 때만 DOM 재생성, 쿨다운 숫자는 텍스트만 갱신 → 터치 안정)
    const skDiv = $('bbSkills');
    let html = '';
    let sig = 'none';
    if (sel.length) {
      const u = sel[0];
      sig = u.uid + '|' + u.skills.join(',') + '|' + sel.slice(1).map(o => o.skills.join('-')).join(';');
      let n = 0;
      for (const sid of u.skills) {
        n++;
        const sk = DS.SKILLS[sid];
        html += '<button data-act="b-skill" data-a="' + sid + '"><span class="sk-key">' + n + '</span>' + sk.name + '<small>MP ' + sk.mp + ' · 준비</small></button>';
      }
      if (sel.length > 1) {
        const others = sel.slice(1);
        const has = {}; for (const o of others) for (const s of o.skills) has[s] = true;
        for (const sid in has) { const sk = DS.SKILLS[sid]; if (u.skills.includes(sid)) continue; html += '<button data-act="b-skill" data-a="' + sid + '">' + sk.name + '<small>다른 선택 부대</small></button>'; }
      }
    }
    if (skDiv.getAttribute('data-sig') !== sig) { skDiv.innerHTML = html; skDiv.setAttribute('data-sig', sig); }
    if (sel.length) {
      const u = sel[0];
      const btns = skDiv.querySelectorAll('button[data-a]');
      for (const btn of btns) {
        const sid = btn.getAttribute('data-a'); const sk = DS.SKILLS[sid]; if (!sk) continue;
        let owner = u.skills.includes(sid) ? u : null;
        if (!owner) for (let i = 1; i < sel.length; i++) if (sel[i].skills.includes(sid)) { owner = sel[i]; break; }
        if (!owner) continue;
        const cd = owner.skillCds[sid] || 0, noMp = owner.mp < sk.mp;
        const small = btn.querySelector('small');
        const want = u.skills.includes(sid) ? ('MP ' + sk.mp + (cd > 0 ? ' · ' + cd.toFixed(1) + '초' : ' · 준비')) : ('다른 선택 부대' + (cd > 0 ? ' · ' + cd.toFixed(1) + '초' : ' · 준비'));
        if (small && small.textContent !== want) small.textContent = want;
        btn.classList.toggle('cd', cd > 0 || noMp);
      }
    }
  }
  B.updateHud = function () { updateHud(true); };
  // v9: 부대 카드 탭 = 그 부대 하나만 선택 (다시 탭하면 유지)
  B.cmdSelect = function (uid) {
    const S = B.S; if (!S || S.done) return;
    const u = byUid(uid); if (!u || u.side !== 'ally' || !u.alive || u.refType === 'summon') return;
    S.selected = [uid]; S.inspect = null;
    addMsg(u.name + ' 부대 선택 — 적을 탭해 집중 공격');
    updateHud(true);
  };
  // v9: 전술 카드 발동 순간 카드가 톡 튀는 피드백
  B.pulseTactic = function (id) {
    const btn = document.getElementById('tct_' + id); if (!btn || B.headless) return;
    btn.classList.remove('hit'); void btn.offsetWidth; btn.classList.add('hit');
  };

  /* ---------- 전투 종료/보상 ---------- */
  B.finish = function () {
    const S = B.S; if (!S || S.done) return;
    S.done = true;
    const win = !!(S.endResult && S.endResult.win);
    const retreat = !!(S.endResult && S.endResult.retreat);
    const st = DS.g;
    const result = {
      kind: S.kind, win, retreat, nodeId: S.nodeId, bossId: S.bossId, huntIdx: S.huntIdx, encounter: S.encounter || null,
      timeSec: Math.round(S.time), allies: []
    };
    // v8: 결과 집계 — 패권전 recoveryShares 이식: 전장 생존 + 경상 복귀(전사자 34%) + 패주 재집결(88%) = 최종 잔존
    let totalTroops = 0, fieldTroops = 0, fallenTroops = 0, routedTroops = 0;
    for (const u of S.units) {
      if (u.side !== 'ally' || (u.refType !== 'hero' && u.refType !== 'merc')) continue;
      const tr = Math.max(10, u.troops || 20);
      totalTroops += tr;
      if (u.alive) fieldTroops += Math.max(1, Math.round(tr * Math.max(0.1, u.hp / Math.max(1, u.maxHp))));
      else if (u.routed) routedTroops += Math.max(1, Math.round(tr * Math.max(0.1, u.hp / Math.max(1, u.maxHp))));
      else fallenTroops += tr;
      result.allies.push({ refType: u.refType, refId: u.refId, name: u.name, cls: u.cls, role: u.role, hp: u.alive ? Math.ceil(u.hp) : (u.routed ? Math.max(1, Math.ceil(u.hp)) : 0), maxHp: u.maxHp, mp: Math.floor(u.mp), maxMp: u.maxMp, alive: u.alive, routed: !!u.routed, troops: tr });
    }
    const standing = result.allies.filter(a => a.alive).length;
    const routedN = result.allies.filter(a => a.routed).length;
    const fallenN = result.allies.length - standing - routedN;
    const woundedBack = win ? Math.round(fallenTroops * 0.34) : 0;
    const fledBack = win ? Math.round(routedTroops * 0.88) : 0;
    const finalTroops = win ? Math.min(totalTroops, fieldTroops + woundedBack + fledBack) : fieldTroops;
    result.recovery = { field: fieldTroops, woundedBack, fledBack, final: finalTroops, total: totalTroops, fallenTroops, routedTroops };
    // 체력(실제 피해량) 기준 손실률 — 전술 사용 전/후 비교 검증에 사용
    const hpLeft = result.allies.reduce((a, x) => a + (x.alive ? x.hp : 0), 0);
    const hpTotal = Math.max(1, S.startHpSum);
    const hpLossPct = Math.max(0, Math.min(100, Math.round((1 - hpLeft / hpTotal) * 1000) / 10));
    result.kpi = {
      alive: standing, routed: routedN, fallen: fallenN, total: result.allies.length,
      fieldTroops, woundedBack, fledBack, finalTroops, totalTroops: totalTroops,
      lossTroops: Math.max(0, totalTroops - finalTroops),
      hpLeft: Math.round(hpLeft), hpTotal: Math.round(hpTotal), hpLossPct: hpLossPct,
      lossPct: totalTroops ? Math.max(0, Math.round((1 - finalTroops / totalTroops) * 100)) : 0,
      tacticUses: S.tacticUses || 0, tacticSaved: Math.round(S.tacticSaved || 0), timeSec: Math.round(S.time), timeout: !!(S.endResult && S.endResult.timeout), pace: Math.round((S.pace || 1) * 1000) / 1000
    };
    B.active = false;
    document.body.classList.remove('in-battle');
    B.S = null;
    if (B.headless) { B.lastResult = result; return; }
    if (st) DS.battle.grant(result);
    if (B.onEnd) B.onEnd(result);
  };

  DS.battle.grant = function (res) {
    const st = DS.g; if (!st) return null;
    const out = { exp: 0, gold: 0, fame: 0, items: [], mats: [], goods: [], levelUps: [], text: [], ending: false, firstClear: false };
    // 아군 상태 반영
    for (const a of res.allies) {
      // v8: 전장 생존=남은 체력 유지 · 패주 이탈=살아서 복귀(체력 75%) · 쓰러짐=승리 시 경상 복귀(HP 1)
      const after = a.alive ? Math.max(1, a.hp) : (a.routed ? Math.max(1, Math.round((a.hp || a.maxHp * 0.3) * 0.75)) : (res.win ? 1 : 0));
      if (a.refType === 'hero') { st.hero.hp = after; st.hero.mp = a.mp; }
      else { const m = st.mercs[a.refId]; if (!m) continue; m.hp = after; m.mp = a.mp; }
    }
    const encRes = res.kind === 'encounter' ? (res.encounter || null) : null;
    if (res.retreat) {
      // 퇴각: 보상 없음, 최소 체험 1 보장
      if (st.hero.hp <= 0) st.hero.hp = 1;
      for (const m of DS.activeMercs(st)) if (m.hp <= 0) m.hp = 1;
      if (encRes) {
        st.travel = null; st.encounter = null; st.encounterCd = 0;
        out.text.push('전투에서 물러나 출발지 ' + DS.NODE[st.node].name + '으로 되돌아왔습니다.');
      } else out.text.push('전투에서 퇴각했습니다. 부대를 정비해 다시 도전하세요.');
      return out;
    }
    if (!res.win) {
      st.stats.battlesLost++;
      const loss = Math.round(st.gold * 0.05); st.gold -= loss;
      out.gold = -loss;
      // 패배 후 회복: 50% 체력으로 마을 귀환
      const hs = DS.heroStats(st); st.hero.hp = Math.max(1, Math.round(hs.maxHp * 0.5)); st.hero.mp = Math.round(hs.maxMp * 0.5);
      for (const m of Object.values(st.mercs)) { const ms = DS.mercStats(st, m); m.hp = Math.max(1, Math.round(ms.maxHp * 0.5)); m.mp = Math.round(ms.maxMp * 0.5); }
      if (encRes) {
        // 패배 시 가장 가까운 안전 거점으로 귀환
        let near = DS.NODE[st.node], nd = 1e9;
        for (const n of DS.NODES) { const dd = Math.hypot(n.x - encRes.x, n.y - encRes.y); if (dd < nd) { nd = dd; near = n; } }
        st.node = near.id;
        if (!st.visited.includes(near.id)) st.visited.push(near.id);
        st.travel = null; st.encounter = null; st.encounterCd = 0;
        out.text.push('패배… 은전 ' + DS.fmt(loss) + '전을 잃었지만 부대는 회복해 가까운 거점 ' + near.name + '으로 돌아왔습니다.');
      } else out.text.push('패배… 은전 ' + DS.fmt(loss) + '전을 잃었지만 부대는 회복해 마을로 돌아왔습니다.');
      return out;
    }
    st.stats.battlesWon++;
    const node = DS.NODE[res.nodeId];
    let exp = 0, gold = 0;
    const bossReward = res.bossId ? DS.BOSS[res.bossId] : null;
    if (bossReward) {
      const b = bossReward;
      exp = b.reward.exp; gold = b.reward.gold;
      st.fame += b.reward.fame || 0; out.fame = b.reward.fame || 0;
      const first = !st.bossClears[b.id];
      st.bossClears[b.id] = st.bossClears[b.id] || { count: 0, firstAt: Date.now(), bestTime: 0 };
      st.bossClears[b.id].count++;
      st.bossClears[b.id].lastAt = Date.now();
      if (!st.bossClears[b.id].bestSec || res.timeSec < st.bossClears[b.id].bestSec) st.bossClears[b.id].bestSec = res.timeSec;
      out.firstClear = first;
      st.codex.bosses[b.id] = true;
      if (first && b.reward.equip) { DS.addEquip(st, b.reward.equip, 0); out.items.push(b.reward.equip); }
      else if (!first && b.reward.equip && Math.random() < 0.35) { DS.addEquip(st, b.reward.equip, 0); out.items.push(b.reward.equip); }
      if (first && b.reward.equip2) { DS.addEquip(st, b.reward.equip2, 0); out.items.push(b.reward.equip2); }
      if (b.reward.mat) {
        const qty = first ? 1 : (Math.random() < 0.5 ? 1 : 0);
        if (qty) { st.inv.mats[b.reward.mat] = (st.inv.mats[b.reward.mat] || 0) + qty; out.mats.push({ id: b.reward.mat, qty }); }
      }
      if (b.reward.goods) {
        for (const gid in b.reward.goods) {
          let qty = b.reward.goods[gid]; if (!first) qty = Math.max(0, Math.floor(qty / 2));
          if (qty > 0) {
            st.codex.goods[gid] = true;
            // 운송 한도 내면 소지품으로, 아니면 창고로
            const g = DS.GOOD[gid];
            if (DS.cargoWeight(st) + g.weight * qty <= DS.capacity(st)) st.inv.goods[gid] = (st.inv.goods[gid] || 0) + qty;
            else st.warehouse.goods[gid] = (st.warehouse.goods[gid] || 0) + qty;
            out.goods.push({ id: gid, qty });
          }
        }
      }
      if (b.final && first && !st.flags.ending) { st.flags.ending = true; out.ending = true; }
    } else if (res.kind === 'encounter') {
      // 이동 중 적군 조우 전투 — 경험치·전리품·확률적 특산품 보상
      const enc = res.encounter || {};
      const lv = enc.lv || 1, cnt = enc.count || 3;
      exp = Math.round((16 + lv * 7) * cnt * 0.85);
      gold = Math.round((12 + lv * 6) * cnt * 0.8);
      const pools = { joseon: ['m_ore', 'm_leather', 'm_herb', 'm_cloth'], japan: ['m_ore', 'm_lumber', 'm_cloth'], china: ['m_herb', 'm_lumber', 'm_cloth', 'm_ore'] };
      const pool = pools[enc.region] || pools.joseon;
      const drops = 1 + (Math.random() < 0.55 ? 1 : 0);
      for (let i = 0; i < drops; i++) {
        const mid = pool[Math.floor(Math.random() * pool.length)];
        st.inv.mats[mid] = (st.inv.mats[mid] || 0) + 1;
        out.mats.push({ id: mid, qty: 1 });
      }
      if (Math.random() < 0.55) {
        const cands = DS.GOODS.filter(g => g.region === enc.region);
        const g = cands[Math.floor(Math.random() * cands.length)];
        if (g) {
          st.codex.goods[g.id] = true;
          if (DS.cargoWeight(st) + g.weight <= DS.capacity(st)) st.inv.goods[g.id] = (st.inv.goods[g.id] || 0) + 1;
          else st.warehouse.goods[g.id] = (st.warehouse.goods[g.id] || 0) + 1;
          out.goods.push({ id: g.id, qty: 1 });
        }
      }
      if (Math.random() < 0.08) { st.inv.potions.p_heal_s = (st.inv.potions.p_heal_s || 0) + 1; out.text.push('회복약 1개를 얻었다.'); }
      out.text.push('조우 전투 승리 — 전리품을 챙겨 길을 이어 갑니다.');
    } else {
      const h = node.hunt[res.huntIdx];
      exp = Math.round((16 + h.lv * 7) * h.count * 0.8);
      gold = Math.round((10 + h.lv * 5.5) * h.count * 0.8);
      st.codex.monsters[res.nodeId + '_' + res.huntIdx] = true;
      // 재료 드랍
      const pools = { joseon: ['m_ore', 'm_leather', 'm_herb', 'm_cloth'], japan: ['m_ore', 'm_lumber', 'm_cloth'], china: ['m_herb', 'm_lumber', 'm_cloth', 'm_ore'] };
      const pool = pools[node.region] || pools.joseon;
      const drops = 1 + (Math.random() < 0.45 ? 1 : 0);
      for (let i = 0; i < drops; i++) {
        const mid = pool[Math.floor(Math.random() * pool.length)];
        st.inv.mats[mid] = (st.inv.mats[mid] || 0) + 1;
        out.mats.push({ id: mid, qty: 1 });
      }
      if (Math.random() < 0.09) { st.inv.potions.p_heal_s = (st.inv.potions.p_heal_s || 0) + 1; out.text.push('회복약 1개를 얻었다.'); }
    }
    st.gold += gold; out.gold += gold; out.exp = exp;
    const lv = DS.addHeroExp(st, exp); if (lv) { out.levelUps.push('주인공 Lv.' + st.hero.lv); }
    // 활동 용병 경험치
    for (const a of res.allies) {
      if (a.refType !== 'merc') continue;
      const m = st.mercs[a.refId]; if (!m) continue;
      const e = a.alive ? exp : Math.round(exp * 0.6);
      const mlv = DS.addMercExp(st, m, e); if (mlv) out.levelUps.push(m.name + ' Lv.' + m.lv);
    }
    // 대기 용병 소량 경험치
    for (const m of Object.values(st.mercs)) if (!m.active) DS.addMercExp(st, m, Math.round(exp * 0.2));
    return out;
  };

  /* ---------- 그리기 ---------- */
  function unitSpriteHeight(u, f) {
    if (u.isBoss) return 142 * f;
    const sz = u.size || 1;
    return 74 * f * DS.clamp(sz, 0.75, 1.3);
  }
  const ROLE_GLYPH = { spear: '창', archer: '궁', mage: '술', healer: '의', shield: '방', scholar: '책', summoner: '령', porter: '짐' };

  function draw() {
    const S = B.S; const ctx = B.ctx; if (!ctx || !S) return;
    const dpr = B.dpr, sc = B.scale, f = B.uf;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, B.cw, B.ch);
    ctx.fillStyle = '#081012'; ctx.fillRect(0, 0, B.cw, B.ch);
    // 화면 흔들림
    let shx = 0, shy = 0;
    if (B.shakeT > 0 && B.shake > 0) {
      const k = Math.min(1, B.shakeT / 0.14);
      shx = (vr() - 0.5) * 2 * B.shake * k;
      shy = (vr() - 0.5) * 2 * B.shake * k;
    }
    ctx.save();
    ctx.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * (B.ox + shx), dpr * (B.oy + shy));
    // v9: 카메라 펀치 — 큰 타격·전술 발동 순간 화면 중앙을 축으로 아주 짧게 밀고 들어간다(초점은 살짝만 반영)
    let camZ = 1;
    if (B.cam) {
      const kk = Math.max(0, 1 - B.cam.t / B.cam.dur);
      camZ = 1 + B.cam.z * kk * kk;
      const dx = DS.clamp((B.cam.x - FW / 2) * 0.05, -FW * 0.03, FW * 0.03), dy = DS.clamp((B.cam.y - B.FH / 2) * 0.05, -B.FH * 0.03, B.FH * 0.03);
      ctx.translate(FW / 2, B.FH / 2); ctx.scale(camZ, camZ); ctx.translate(-FW / 2 - dx, -B.FH / 2 - dy);
    }
    ctx.beginPath(); ctx.rect(0, 0, FW, B.FH); ctx.clip();
    // 전장 배경 (지역·지형별 일러스트)
    const bg = asset(S.bgSrc || SPR.bg.joseon_road);
    if (assetReady(bg)) {
      const iw = bg.naturalWidth, ih = bg.naturalHeight, ar = FW / B.FH;
      let sw = iw, sh = ih; if (sw / sh > ar) sw = sh * ar; else sh = sw / ar;
      const sx = (iw - sw) / 2, sy = (ih - sh) / 2;
      ctx.drawImage(bg, sx, sy, sw, sh, 0, 0, FW, B.FH);
    } else { ctx.fillStyle = '#31483a'; ctx.fillRect(0, 0, FW, B.FH); }
    // 원근감 그라데이션 + 비네트
    const gr = ctx.createLinearGradient(0, 0, 0, B.FH);
    gr.addColorStop(0, 'rgba(8,14,14,.44)'); gr.addColorStop(0.34, 'rgba(14,26,20,.10)'); gr.addColorStop(0.72, 'rgba(12,20,16,.04)'); gr.addColorStop(1, 'rgba(6,10,10,.58)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, FW, B.FH);
    const vg = ctx.createRadialGradient(FW / 2, B.FH * 0.52, B.FH * 0.30, FW / 2, B.FH * 0.52, FW * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,8,9,.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, FW, B.FH);
    // 보스전 전용 분위기: 붉은 조명 + 불티
    if (S.bossDef) {
      const pr = ctx.createRadialGradient(FW * 0.72, B.FH * 0.34, 10, FW * 0.72, B.FH * 0.34, FW * 0.55);
      pr.addColorStop(0, 'rgba(214, 72, 42, .24)'); pr.addColorStop(1, 'rgba(214, 72, 42, 0)');
      ctx.fillStyle = pr; ctx.fillRect(0, 0, FW, B.FH);
      for (let i = 0; i < 26; i++) {
        const ph = (B.time * 0.25 + i * 0.137) % 1;
        const ex = ((i * 197.3) % FW), ey = B.FH * (0.2 + ((i * 0.173) % 0.7)) - ph * 70 * f;
        ctx.fillStyle = 'rgba(255, 150, 90, ' + (0.5 * (1 - ph)) + ')';
        ctx.beginPath(); ctx.arc(ex, ey, (1.2 + (i % 3)) * f, 0, 7); ctx.fill();
      }
    }
    // 이동 목적지 표시
    for (const u of S.units) {
      if (u.side === 'ally' && u.alive && u.order === 'move') {
        ctx.strokeStyle = 'rgba(255,230,161,.55)'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.ellipse(u.tx, u.ty, 14 * f, 7 * f, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // 구역 텔레그래프
    for (const z of S.zones) drawZone(ctx, z, f);
    // 화공 연소 구역 (지속 화염)
    for (const z of S.burnZones || []) drawBurn(ctx, z, f);
    // 패주해 달아나는 부대
    for (const d of S.fleeing || []) drawFleeing(ctx, d, f);
    // 쓰러진 유닛
    for (const d of S.fallen) drawFallen(ctx, d, f);
    // 유닛 (y 정렬)
    const sorted = S.units.filter(u => u.alive).slice().sort((a, b) => a.y - b.y);
    for (const u of sorted) drawUnit(ctx, u, S, f);
    // v9: 선택한 부대 → 집중 공격 대상 연결선(지휘선)
    drawOrders(ctx, S, f);
    // 박스 선택
    if (S.box) {
      const x = Math.min(S.box.x0, S.box.x1), y = Math.min(S.box.y0, S.box.y1), w = Math.abs(S.box.x1 - S.box.x0), h = Math.abs(S.box.y1 - S.box.y0);
      ctx.fillStyle = 'rgba(255,222,140,.14)'; ctx.strokeStyle = 'rgba(255,222,140,.85)'; ctx.lineWidth = 1.6;
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    }
    // 이펙트
    for (const p of S.fx) drawFx(ctx, p, f);
    ctx.restore();
    // v9: 콤보 표시 — 화면 좌표로(카메라 확대·흔들림에 잘리지 않게) 상단 HUD 아래
    if (S.combo && S.combo.n >= 3 && !S.tacticBanner) {
      const k = DS.clamp(S.combo.t / 2.4, 0, 1);
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = Math.min(1, k * 3);
      const txt = S.combo.n + ' COMBO';
      const cy = (B.hudTopH || 96) + 30;
      ctx.font = 'italic bold 21px "Noto Serif KR", Georgia, serif';
      ctx.textAlign = 'left'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,10,6,.75)';
      ctx.strokeText(txt, 16, cy); ctx.fillStyle = '#ffd166'; ctx.fillText(txt, 16, cy);
      ctx.restore();
    }
    // 히트스톱·전술 발동 섬광 (화면 좌표)
    if (S.flash) {
      const k = Math.max(0, 1 - S.flash.t / S.flash.dur);
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = S.flash.a * k; ctx.fillStyle = S.flash.color || '#fff'; ctx.fillRect(0, 0, B.cw, B.ch); ctx.restore();
    }
    // 전술 발동 배너 (화면 좌표 · 전장 중앙 팝업)
    if (S.tacticBanner) drawTacticBanner(ctx, S.tacticBanner);
    // 일시정지 오버레이
    if (S.paused) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = 'rgba(4,10,11,.55)'; ctx.fillRect(0, 0, B.cw, B.ch);
      ctx.fillStyle = '#f3e8cc'; ctx.font = 'bold 26px "Noto Serif KR", serif'; ctx.textAlign = 'center'; ctx.fillText('일시정지', B.cw / 2, B.ch / 2);
      ctx.font = '13px system-ui'; ctx.fillStyle = '#d9c8a0'; ctx.fillText('「계속」을 누르면 전투가 이어집니다', B.cw / 2, B.ch / 2 + 26);
    }
  }

  function drawZone(ctx, z, f) {
    const k = Math.min(1, z.t / z.dur);
    const fade = z.resolved ? Math.max(0, 1 - (z.t - z.dur) / 0.35) : 1;
    ctx.save(); ctx.globalAlpha = fade;
    if (z.kind === 'circle') {
      ctx.fillStyle = 'rgba(255,110,80,' + (0.10 + 0.22 * k) + ')';
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, 7); ctx.fill();
      ctx.strokeStyle = z.color || '#ff8f6a'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.fillStyle = 'rgba(255,170,130,' + (0.25 * k) + ')'; ctx.beginPath(); ctx.arc(z.x, z.y, z.r * k, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,210,.8)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(z.x, z.y, z.r * k, 0, 7); ctx.stroke();
      // 남은 시간
      ctx.fillStyle = '#fff0d8'; ctx.font = 'bold ' + (12 * f) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText(z.txt + ' ' + Math.max(0, z.dur - z.t).toFixed(1), z.x, z.y - z.r - 6 * f);
    } else if (z.kind === 'cone') {
      ctx.fillStyle = 'rgba(255,110,80,' + (0.10 + 0.22 * k) + ')';
      ctx.beginPath(); ctx.moveTo(z.ox, z.oy); ctx.arc(z.ox, z.oy, z.range, z.angle - z.half, z.angle + z.half); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = z.color; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,210,.8)'; ctx.beginPath(); ctx.moveTo(z.ox, z.oy); ctx.arc(z.ox, z.oy, z.range * k, z.angle - z.half, z.angle + z.half); ctx.closePath(); ctx.stroke();
    } else if (z.kind === 'line') {
      const dx = z.x1 - z.x0, dy = z.y1 - z.y0, d = Math.hypot(dx, dy) || 1, nx = -dy / d * z.width / 2, ny = dx / d * z.width / 2;
      ctx.fillStyle = 'rgba(255,110,80,' + (0.10 + 0.25 * k) + ')';
      ctx.beginPath(); ctx.moveTo(z.x0 + nx, z.y0 + ny); ctx.lineTo(z.x1 + nx, z.y1 + ny); ctx.lineTo(z.x1 - nx, z.y1 - ny); ctx.lineTo(z.x0 - nx, z.y0 - ny); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = z.color; ctx.lineWidth = 2; ctx.stroke();
    } else if (z.kind === 'chain') {
      for (const uid of z.targets) {
        const u = byUid(uid); if (!u) continue;
        ctx.strokeStyle = z.color; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(u.x, u.y, 24 * f * (0.6 + 0.4 * k), 0, 7); ctx.stroke();
        ctx.fillStyle = 'rgba(255,140,100,' + (0.12 + 0.22 * k) + ')'; ctx.fill();
      }
    } else if (z.kind === 'snipe') {
      const u = byUid(z.target);
      const x = u && u.alive ? u.x : z.x, y = u && u.alive ? u.y : z.y;
      ctx.strokeStyle = z.color; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(x, y, z.r, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,200,90,' + (0.08 + 0.2 * k) + ')'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, z.r * k, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  function drawFallen(ctx, d, f) {
    const im = asset(d.src);
    const fall = Math.min(1, d.t / 0.32);
    const ease = 1 - Math.pow(1 - fall, 2);
    const alpha = d.t < d.dur * 0.5 ? 1 : DS.clamp(1 - (d.t - d.dur * 0.5) / (d.dur * 0.5), 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(d.x, d.y + 3 * f);
    ctx.rotate(-d.dir * ease * 1.32);
    ctx.scale(d.dir, 1);
    if (assetReady(im)) {
      const w = d.H * (im.naturalWidth / im.naturalHeight);
      ctx.drawImage(im, -w / 2, -d.H, w, d.H);
    }
    ctx.restore();
  }

  function drawFleeing(ctx, d, f) {
    const im = asset(d.src); if (!assetReady(im)) return;
    const k = Math.min(1, d.t / d.dur);
    const adv = (d.dir > 0 ? 1 : -1) * (k * k * 0.7 + k * 0.5) * 300 * f;
    const x = DS.clamp(d.x + adv, -70, FW + 70);
    const y = d.y + Math.sin(k * 16) * 4 * f;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - Math.pow(k, 3));
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(x, y + 2 * f, 26 * f, 8 * f, 0, 0, 7); ctx.fill();
    ctx.translate(x, y + 3 * f - Math.abs(Math.sin(k * 22)) * 4 * f);
    ctx.rotate(d.dir * 0.08);
    ctx.scale(d.dir, 1);
    const w = d.H * (im.naturalWidth / im.naturalHeight);
    ctx.drawImage(im, -w / 2, -d.H, w, d.H);
    ctx.restore();
  }

  // v9: 선택 부대 → 목표 적 지휘선 + 집중 공격 대상 표식
  function drawOrders(ctx, S, f) {
    if (!S.selected || !S.selected.length) return;
    const tgtSet = {};
    for (const uid of S.selected) {
      const u = byUid(uid); if (!u || !u.alive) continue;
      const tg = u.target ? byUid(u.target) : null; if (!tg || !tg.alive) continue;
      tgtSet[tg.uid] = tg;
      const sx = u.x, sy = u.y - 16 * f, ex = tg.x, ey = tg.y - 16 * f;
      const pulse = 0.5 + Math.sin(B.time * 6) * 0.2;
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.strokeStyle = '#ffe38a'; ctx.lineWidth = 2.2 * f; ctx.setLineDash([9 * f, 7 * f]); ctx.lineDashOffset = -(B.time * 42) % (16 * f);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffe38a';
      const ang = Math.atan2(ey - sy, ex - sx);
      ctx.translate(ex - Math.cos(ang) * 24 * f, ey - Math.sin(ang) * 24 * f); ctx.rotate(ang);
      ctx.beginPath(); ctx.moveTo(8 * f, 0); ctx.lineTo(-6 * f, -6 * f); ctx.lineTo(-3 * f, 0); ctx.lineTo(-6 * f, 6 * f); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    for (const k in tgtSet) {
      const tg = tgtSet[k]; const H = unitSpriteHeight(tg, f);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,120,90,.9)'; ctx.lineWidth = 2.4 * f; ctx.setLineDash([6 * f, 5 * f]); ctx.lineDashOffset = B.time * 30;
      ctx.beginPath(); ctx.ellipse(tg.x, tg.y + 2 * f, Math.max(34 * f, H * 0.34), Math.max(12 * f, H * 0.12), 0, 0, 7); ctx.stroke();
      ctx.restore();
    }
  }

  function drawUnit(ctx, u, S, f) {
    const x = u.x, y = u.y;
    const H = unitSpriteHeight(u, f);
    const isEnemy = u.side === 'enemy';
    const dir = isEnemy ? -1 : 1;
    const img = asset(spriteFor(u));
    const selected = u.side === 'ally' && S.selected.includes(u.uid);
    const seed = (parseInt(String(u.uid).replace(/\D/g, ''), 10) || 0) * 1.7;
    const moving = u.moveT > 0;
    const idle = Math.sin(B.time * 2.2 + seed) * 1.4 * f;
    // 공격 전진/돌격
    let lunge = 0, tilt = 0;
    if (u.atkT > 0) {
      const p = 1 - u.atkT / ATK_DUR, k = Math.sin(Math.min(1, p) * Math.PI);
      const wc = u.cls === 'spear' || u.weaponClass === 'spear' ? 'spear' : (u.cls === 'shield' || u.weaponClass === 'shield' ? 'shield' : (u.cls === 'porter' ? 'pack' : 'sword'));
      const meleeAtk = (u.role === 'melee' || u.role === 'archer');
      const lungeAmt = meleeAtk ? (wc === 'spear' ? 26 : wc === 'shield' ? 12 : wc === 'pack' ? 9 : 16) : -3;
      lunge = dir * k * lungeAmt * f;
      tilt = dir * k * (wc === 'spear' ? 0.09 : 0.05);
    }
    let hitOff = 0;
    if (u.hitT > 0) hitOff = -dir * (u.hitT / HIT_DUR) * 5 * f;
    const shR = H * (u.isBoss ? 0.26 : 0.23);
    // v8: 부대 병사 대열 — 리더 주위에 병사들이 줄지어 서서 함께 싸운다 (체력이 줄면 병사 수가 줄어든다)
    if (u.soldiers && u.soldiers.length && assetReady(img)) {
      const Hs = H * 0.54;
      const ws = Hs * (img.naturalWidth / img.naturalHeight);
      for (const sd of u.soldiers) {
        if (!sd.alive && !(sd.deadT > 0 && sd.deadT < 0.9)) continue;
        const bx = x + dir * (sd.ox || 0) * f;
        const by = y + (sd.oy || 0) * f;
        if (sd.alive) {
          const walk = moving ? Math.sin(B.time * 10 + sd.walk) : 0;
          const bob = moving ? Math.abs(Math.sin(B.time * 10 + sd.walk)) * 2.2 * f : Math.sin(B.time * 2.1 + sd.phase) * 0.9 * f;
          const atk = sd.atk || 0;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,.36)';
          ctx.beginPath(); ctx.ellipse(bx, by + 1.5 * f, Hs * 0.27, Hs * 0.09, 0, 0, 7); ctx.fill();
          ctx.translate(bx + dir * atk * 9 * f, by + 2 * f - bob);
          ctx.rotate(dir * (atk * 0.1 + walk * 0.025));
          ctx.scale(dir, 1);
          ctx.globalAlpha = 0.97;
          ctx.drawImage(img, -ws / 2, -Hs, ws, Hs);
          if (u.hitT > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(0.45, (u.hitT / HIT_DUR) * 0.5); ctx.drawImage(img, -ws / 2, -Hs, ws, Hs); ctx.restore(); }
          ctx.restore();
        } else {
          const k = sd.deadT / 0.9;
          ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k);
          ctx.translate(bx, by + 2 * f); ctx.rotate(-dir * Math.min(1, k * 2.2) * 1.4); ctx.scale(dir, 1);
          ctx.drawImage(img, -ws / 2, -Hs, ws, Hs); ctx.restore();
        }
      }
    }
    // 그림자
    ctx.save();
    // v9: 부대 발밑 진영 색 링(아군 청록 · 적군 주홍) + 의원의 치유 오라
    ctx.strokeStyle = isEnemy ? 'rgba(255,120,96,.36)' : 'rgba(120,235,190,.36)';
    ctx.lineWidth = 1.5 * f;
    ctx.beginPath(); ctx.ellipse(x, y + 2 * f, shR * 1.18, shR * 0.40, 0, 0, 7); ctx.stroke();
    if (u.cls === 'healer' && !isEnemy) {
      ctx.strokeStyle = 'rgba(143,240,192,.55)'; ctx.lineWidth = 2 * f;
      ctx.beginPath(); ctx.ellipse(x, y + 2 * f, shR * 1.45 + Math.sin(B.time * 2.4 + seed) * 3 * f, shR * 0.52, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(143,240,192,.08)';
      ctx.beginPath(); ctx.ellipse(x, y + 2 * f, shR * 1.45, shR * 0.52, 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,.40)';
    ctx.beginPath(); ctx.ellipse(x + hitOff, y + 2 * f, shR * (moving ? 1.08 : 1), shR * 0.34, 0, 0, 7); ctx.fill();
    if (selected) {
      ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 2.4; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -(B.time * 20);
      ctx.beginPath(); ctx.ellipse(x, y + 2 * f, shR * 1.45, shR * 0.5, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    if (u.inspireT > S.time) { // 함성 중 — 금빛 사기 오라
      ctx.strokeStyle = 'rgba(143,240,192,.75)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(x, y + 2 * f, shR * 1.5, shR * 0.52, 0, 0, 7); ctx.stroke();
    }
    if (u.volleyT > S.time) { // 일제사격 자세
      ctx.strokeStyle = 'rgba(255,226,122,.7)'; ctx.lineWidth = 1.8; ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.ellipse(x, y + 2 * f, shR * 1.35, shR * 0.46, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    if (u.isBoss) {
      ctx.strokeStyle = 'rgba(255,120,90,.78)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(x, y + 2 * f, shR * 1.45, shR * 0.52, 0, 0, 7); ctx.stroke();
      const aura = ctx.createRadialGradient(x, y - H * 0.45, H * 0.1, x, y - H * 0.45, H * 0.62);
      aura.addColorStop(0, 'rgba(255, 96, 56, .18)'); aura.addColorStop(1, 'rgba(255, 96, 56, 0)');
      ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(x, y - H * 0.45, H * 0.62, 0, 7); ctx.fill();
    }
    ctx.restore();
    // 리더 스프라이트
    ctx.save();
    ctx.translate(x + lunge + hitOff, y + 3 * f - (moving ? Math.abs(Math.sin(B.time * 11 + seed)) * 3.2 * f : 0));
    ctx.rotate(tilt);
    ctx.scale(dir, 1);
    if (assetReady(img)) {
      const w = H * (img.naturalWidth / img.naturalHeight);
      const bobY = moving ? 0 : idle;
      ctx.drawImage(img, -w / 2, -H + bobY, w, H);
      if (u.hitT > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.75, (u.hitT / HIT_DUR) * 0.8);
        ctx.drawImage(img, -w / 2, -H + bobY, w, H);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = isEnemy ? 'rgba(160,70,52,.9)' : 'rgba(70,120,110,.9)';
      ctx.beginPath(); ctx.ellipse(0, -H * 0.45, H * 0.2, H * 0.42, 0, 0, 7); ctx.fill();
    }
    ctx.restore();
    // 상태 표시 (기절/속박/버프)
    const topY = y - H - 14 * f;
    if (u.stunUntil > S.time) { ctx.fillStyle = '#ffe38a'; ctx.font = 'bold ' + (15 * f) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText('★', x, topY - 30 * f); }
    if (u.rootUntil > S.time) { ctx.strokeStyle = '#a6d67f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y + 2 * f, shR * 1.3, shR * 0.45, 0, 0, 7); ctx.stroke(); }
    if (u.buffs && u.buffs.length) {
      let up = 0, down = 0; for (const b of u.buffs) { if (b.until > S.time) { if (b.val > 0) up++; else down++; } }
      if (up) { ctx.fillStyle = '#9ff0b8'; ctx.font = 'bold ' + (12 * f) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText('▲', x - 18 * f, topY - 16 * f); }
      if (down) { ctx.fillStyle = '#c9a2ff'; ctx.font = 'bold ' + (12 * f) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText('▼', x + 18 * f, topY - 16 * f); }
    }
    // 체력바 — 선명한 바 + 어두운 배경 + 색 테두리
    const bw = (u.isBoss ? 132 : 56) * f, bh = (u.isBoss ? 8.5 : 6) * f;
    const by = topY;
    ctx.fillStyle = 'rgba(4,8,9,.9)'; ctx.beginPath(); roundRectB(ctx, x - bw / 2 - 2, by - 2, bw + 4, bh + 4, 2.6 * f); ctx.fill();
    ctx.strokeStyle = isEnemy ? 'rgba(255,150,128,.72)' : 'rgba(140,240,190,.75)'; ctx.lineWidth = Math.max(1, 1.1 * f);
    ctx.beginPath(); roundRectB(ctx, x - bw / 2 - 2, by - 2, bw + 4, bh + 4, 2.6 * f); ctx.stroke();
    const hg = ctx.createLinearGradient(x - bw / 2, by, x + bw / 2, by);
    if (isEnemy) { hg.addColorStop(0, '#d23a2b'); hg.addColorStop(1, '#ff8a60'); } else { hg.addColorStop(0, '#2fae76'); hg.addColorStop(1, '#9dffc8'); }
    ctx.fillStyle = 'rgba(18,12,10,.72)'; ctx.fillRect(x - bw / 2, by, bw, bh);
    const hpk = DS.clamp(u.hp / u.maxHp, 0, 1);
    ctx.fillStyle = hg; ctx.fillRect(x - bw / 2, by, bw * hpk, bh);
    ctx.fillStyle = 'rgba(255,255,255,.24)'; ctx.fillRect(x - bw / 2, by, bw * hpk, bh * 0.36);
    if (u.maxMp > 0) { ctx.fillStyle = 'rgba(10,20,30,.8)'; ctx.fillRect(x - bw / 2, by + bh + 2 * f, bw, 2.8 * f); ctx.fillStyle = '#6fc0f0'; ctx.fillRect(x - bw / 2, by + bh + 2 * f, bw * DS.clamp(u.mp / u.maxMp, 0, 1), 2.8 * f); }
    // v8: 사기(Morale) 게이지 — 체력바 아래 가는 황금 바 (패주 임박 시 붉게)
    if (!u.isBoss) {
      const my = by + bh + (u.maxMp > 0 ? 5.8 * f : 2.6 * f);
      const mw = Math.max(24 * f, bw * 0.78);
      ctx.fillStyle = 'rgba(6,10,10,.85)'; ctx.fillRect(x - mw / 2, my, mw, 2.6 * f);
      const mk = DS.clamp((u.morale || 0) / (u.maxMorale || 100), 0, 1);
      ctx.fillStyle = mk > 0.5 ? '#ffe27a' : (mk > 0.25 ? '#ffb347' : '#ff6a4a');
      ctx.fillRect(x - mw / 2, my, mw * mk, 2.6 * f);
    }
    // 이름 (적 일반 병사는 레벨 태그·체력바만으로 깔끔하게 — 보스는 이름 표시)
    if (!isEnemy || u.isBoss) {
      ctx.font = 'bold ' + (11.5 * f) + 'px "Noto Sans KR", system-ui';
      ctx.textAlign = 'center'; ctx.lineWidth = 3.6; ctx.strokeStyle = 'rgba(4,8,8,.88)';
      const nameY = by - 6 * f;
      ctx.strokeText(u.name, x, nameY); ctx.fillStyle = isEnemy ? '#ffd2c4' : '#fff2d6'; ctx.fillText(u.name, x, nameY);
    }
    // 역할/병종 배지 (주·창·궁·술·의·방·책·령·짐)
    if (!isEnemy) {
      const g = (u.refType === 'hero') ? '주' : (ROLE_GLYPH[u.cls] || '·');
      const col = ROLE_COLOR[g] || '#f1d79a';
      ctx.font = 'bold ' + (10 * f) + 'px "Noto Sans KR", system-ui';
      const tw = Math.max(14 * f, ctx.measureText(g).width + 8 * f), th = 13 * f;
      const bx = x - bw / 2 - tw - 3 * f, byy = by + bh / 2 - th / 2;
      ctx.beginPath(); roundRectB(ctx, bx, byy, tw, th, 3.5 * f); ctx.fillStyle = 'rgba(10,22,24,.94)'; ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, 1.1 * f); ctx.stroke();
      ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(g, bx + tw / 2, byy + th / 2 + 0.5 * f);
    } else {
      ctx.font = 'bold ' + (10 * f) + 'px "Noto Sans KR", system-ui';
      const tag = u.isBoss ? 'BOSS Lv.' + u.level : 'Lv.' + u.level;
      const tw = ctx.measureText(tag).width + 9 * f, th = 13 * f;
      const bx = x + bw / 2 + 3 * f, byy = by + bh / 2 - th / 2;
      ctx.beginPath(); roundRectB(ctx, bx, byy, tw, th, 3.5 * f); ctx.fillStyle = u.isBoss ? 'rgba(90,24,16,.95)' : 'rgba(40,16,12,.92)'; ctx.fill();
      ctx.strokeStyle = u.isBoss ? '#ffb36b' : 'rgba(220,110,84,.7)'; ctx.lineWidth = Math.max(1, 1 * f); ctx.stroke();
      ctx.fillStyle = u.isBoss ? '#ffe0ad' : '#ffc9b4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tag, bx + tw / 2, byy + th / 2 + 0.5 * f);
    }
  }
  const ROLE_COLOR = { '주': '#f0c46a', '창': '#7cc0ee', '궁': '#86dfa8', '술': '#c7a4ff', '의': '#8ff0c8', '방': '#d8bf96', '책': '#f1d79a', '령': '#b28fe6', '짐': '#dcb890' };
  function roundRectB(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  // 화공 연소 구역 그리기 — 타오르는 불길 + 옅은 붉은 잔열
  function drawBurn(ctx, z, f) {
    const t = B.time;
    ctx.save();
    const g = ctx.createRadialGradient(z.x, z.y, 10, z.x, z.y, z.r);
    g.addColorStop(0, 'rgba(255,140,60,.22)'); g.addColorStop(0.65, 'rgba(220,80,30,.12)'); g.addColorStop(1, 'rgba(180,50,20,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,150,80,.55)'; ctx.lineWidth = 2 * f; ctx.setLineDash([10 * f, 8 * f]); ctx.lineDashOffset = -(t * 22);
    ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.72, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    // 불길 혀 (시간에 따라 일렁임)
    for (let i = 0; i < 14; i++) {
      const a = i * 0.449 + Math.sin(i * 3.1) * 0.3;
      const rr = z.r * (0.16 + ((i * 37) % 80) / 100);
      const fx0 = z.x + Math.cos(a) * rr, fy0 = z.y + Math.sin(a) * rr * 0.7;
      const ph = (t * (2.2 + (i % 4) * 0.5) + i * 0.37) % 1;
      const hgt = (18 + (i % 5) * 5) * f * (0.5 + ph * 0.7);
      ctx.globalAlpha = (1 - ph) * 0.85;
      ctx.fillStyle = ph < 0.4 ? '#ffd166' : (ph < 0.7 ? '#ff9a3c' : '#e2531f');
      ctx.beginPath(); ctx.moveTo(fx0 - 5 * f, fy0); ctx.quadraticCurveTo(fx0 - 2 * f, fy0 - hgt * 0.6, fx0 + Math.sin(t * 9 + i) * 3 * f, fy0 - hgt); ctx.quadraticCurveTo(fx0 + 3 * f, fy0 - hgt * 0.5, fx0 + 5 * f, fy0); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 불티
    for (let i = 0; i < 10; i++) {
      const ph = (t * 0.9 + i * 0.173) % 1;
      const px = z.x + Math.sin(i * 2.3 + t * 1.7) * z.r * 0.7, py = z.y - ph * 70 * f + Math.cos(i * 1.7) * 12 * f;
      ctx.fillStyle = 'rgba(255,200,90,' + (0.8 * (1 - ph)) + ')';
      ctx.beginPath(); ctx.arc(px, py, (2 + (i % 3)) * f * 0.8, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  // 전술 발동 팝업 배너 (화면 좌표계)
  function drawTacticBanner(ctx, b) {
    const k = DS.clamp(b.t / b.dur, 0, 1);
    const alpha = k < 0.06 ? k / 0.06 : (k > 0.75 ? (1 - k) / 0.25 : 1);
    if (alpha <= 0) return;
    const pop = 1 + Math.max(0, 0.22 - k) * 1.3;
    ctx.save();
    ctx.setTransform(B.dpr, 0, 0, B.dpr, 0, 0);
    const cx = B.cw / 2, cy = Math.max(B.ch * 0.19, (B.hudTopH || 96) + 26);
    ctx.globalAlpha = DS.clamp(alpha, 0, 1);
    ctx.translate(cx, cy); ctx.scale(pop, pop);
    const txt = (b.icon ? b.icon + ' ' : '') + b.text;
    ctx.font = '900 27px "Noto Serif KR", Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(txt).width;
    // 어두운 리본 + 금테
    const rw = tw + 76, rh = 50;
    const lg = ctx.createLinearGradient(-rw / 2, 0, rw / 2, 0);
    lg.addColorStop(0, 'rgba(8,12,14,0)'); lg.addColorStop(0.10, 'rgba(8,12,14,.95)'); lg.addColorStop(0.90, 'rgba(8,12,14,.95)'); lg.addColorStop(1, 'rgba(8,12,14,0)');
    ctx.fillStyle = lg; ctx.fillRect(-rw / 2, -rh / 2, rw, rh);
    ctx.strokeStyle = 'rgba(232,188,99,.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-rw / 2 + 12, -rh / 2); ctx.lineTo(rw / 2 - 12, -rh / 2); ctx.moveTo(-rw / 2 + 12, rh / 2); ctx.lineTo(rw / 2 - 12, rh / 2); ctx.stroke();
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(8,10,10,.85)'; ctx.strokeText(txt, 0, 2);
    ctx.fillStyle = b.color || '#ffe6a1'; ctx.fillText(txt, 0, 2);
    ctx.restore();
  }

  function drawFx(ctx, p, f) {
    if (p.delay > 0) return;
    const k = DS.clamp(p.t / p.dur, 0, 1);
    ctx.save();
    if (p.type === 'slash') {
      // v9: 도검 이중 베기 — 엇갈린 두 개의 검기 아크 + 금속 불꽃
      const r = 26 * f * (0.55 + k * 0.78);
      const a0 = p.dir > 0 ? -1.2 : Math.PI - 1.2, a1 = p.dir > 0 ? 1.08 : Math.PI + 1.08;
      ctx.globalAlpha = 1 - k;
      ctx.lineCap = 'round';
      // 첫 번째 베기 (넓은 호)
      ctx.strokeStyle = 'rgba(255, 236, 190, .32)'; ctx.lineWidth = 11 * f; ctx.beginPath(); ctx.arc(p.x, p.y, r, a0, a1); ctx.stroke();
      ctx.strokeStyle = p.color || '#ffe3a1'; ctx.lineWidth = 4.4 * f; ctx.beginPath(); ctx.arc(p.x, p.y, r, a0, a1); ctx.stroke();
      ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = 1.8 * f; ctx.beginPath(); ctx.arc(p.x, p.y, r, a0 * 0.92, a1 * 0.92); ctx.stroke();
      // 두 번째 베기 — 반대 방향으로 엇갈려 지나가는 가는 아크
      const k2 = DS.clamp(k * 1.5 - 0.28, 0, 1);
      if (k2 > 0) {
        const r2 = r * 0.86;
        ctx.globalAlpha = (1 - k2) * 0.95;
        ctx.strokeStyle = p.color || '#ffe3a1'; ctx.lineWidth = 3.2 * f;
        ctx.beginPath(); ctx.arc(p.x, p.y, r2, a1, a0, true); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5 * f;
        ctx.beginPath(); ctx.arc(p.x, p.y, r2 * 0.9, a1 * 0.9, a0 * 0.95, true); ctx.stroke();
      }
      ctx.globalAlpha = 1 - k;
      // 금속 불꽃 스파크
      for (let i = 0; i < 7; i++) {
        const a = a0 + (a1 - a0) * (i / 6), rr = r * (0.9 + (i % 2) * 0.22);
        const sx = p.x + Math.cos(a) * rr, sy = p.y + Math.sin(a) * rr;
        ctx.strokeStyle = 'rgba(255, 230, 150,' + (0.9 * (1 - k)) + ')'; ctx.lineWidth = 1.8 * f;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a) * (8 + k * 10) * f, sy + Math.sin(a) * (8 + k * 10) * f); ctx.stroke();
      }
    } else if (p.type === 'thrust') {
      // 창병: 길게 뻗는 예리한 찌르기 파동선 + 충격 링
      const dx = p.x1 - p.x0, dy = p.y1 - p.y0, d = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
      const ext = p.long ? 1 : 0.92, reach = d * ext + 26 * f * k;
      const sx = p.x0, sy = p.y0;
      const tx = sx + dx / d * reach * Math.min(1, 0.55 + k * 0.75), ty = sy + dy / d * reach * Math.min(1, 0.55 + k * 0.75);
      ctx.globalAlpha = 1 - k * 0.85;
      ctx.lineCap = 'round';
      const grad = ctx.createLinearGradient(sx, sy, tx, ty);
      grad.addColorStop(0, 'rgba(255,236,190,0)'); grad.addColorStop(0.35, p.color || '#ffe3a1'); grad.addColorStop(1, '#fffdf0');
      ctx.strokeStyle = grad; ctx.lineWidth = (p.long ? 13 : 9) * f * (1 - k * 0.5);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,244,.98)'; ctx.lineWidth = 3.2 * f; ctx.beginPath(); ctx.moveTo(sx + dx / d * 12 * f, sy + dy / d * 12 * f); ctx.lineTo(tx, ty); ctx.stroke();
      // 창끝 섬광
      ctx.translate(tx, ty); ctx.rotate(ang);
      ctx.fillStyle = '#fffef2'; ctx.beginPath(); ctx.moveTo(20 * f, 0); ctx.lineTo(-8 * f, -8 * f); ctx.lineTo(-1 * f, 0); ctx.lineTo(-8 * f, 8 * f); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,246,210,' + (0.9 * (1 - k)) + ')'; ctx.lineWidth = 2.2 * f;
      for (let i = 0; i < 4; i++) { const a = -0.9 + i * 0.6; ctx.beginPath(); ctx.moveTo(4 * f, 0); ctx.lineTo((4 + 14 * k + 8) * f, Math.sin(a) * (8 + 12 * k) * f); ctx.stroke(); }
      ctx.restore(); ctx.save();
      // 충격 링 (목표 지점)
      ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = p.color || '#ffe6a1'; ctx.lineWidth = 2.8 * f;
      ctx.beginPath(); ctx.arc(p.x1, p.y1 + 4 * f, (10 + k * 26) * f, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,240,.8)'; ctx.lineWidth = 1.3 * f; ctx.beginPath(); ctx.arc(p.x1, p.y1 + 4 * f, (6 + k * 16) * f, 0, 7); ctx.stroke();
    } else if (p.type === 'shield') {
      // 방패병: 묵직한 방패 충격파 링 + 먼지 + 균열
      ctx.globalAlpha = (1 - k) * 0.95;
      const rr = (18 + k * 46) * f;
      ctx.fillStyle = 'rgba(216,196,150,' + (0.24 * (1 - k)) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e8d4a2'; ctx.lineWidth = 5.5 * f * (1 - k * 0.5); ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,250,230,.9)'; ctx.lineWidth = 2 * f; ctx.beginPath(); ctx.arc(p.x, p.y, rr * 0.72, 0, 7); ctx.stroke();
      // 먼지 구름
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + 0.3, dd = (26 + k * 36) * f;
        ctx.fillStyle = 'rgba(196,176,136,' + (0.5 * (1 - k)) + ')';
        ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * dd, p.y + 8 * f + Math.sin(a) * dd * 0.5, (8 + k * 7) * f, 0, 7); ctx.fill();
      }
      // 충격 균열선
      ctx.strokeStyle = 'rgba(90,70,44,' + (0.7 * (1 - k)) + ')'; ctx.lineWidth = 2 * f;
      for (let i = 0; i < 5; i++) { const a = i * 1.26; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * 8 * f, p.y + Math.sin(a) * 5 * f); ctx.lineTo(p.x + Math.cos(a) * (20 + k * 26) * f, p.y + Math.sin(a) * (12 + k * 12) * f); ctx.stroke(); }
    } else if (p.type === 'blunt') {
      // 짐꾼/보조: 투박한 타격 먼지 퍼프
      ctx.globalAlpha = 1 - k;
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3 + 0.4, dd = (8 + k * 26) * f;
        ctx.fillStyle = 'rgba(206,188,150,' + (0.55 * (1 - k)) + ')';
        ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * dd, p.y + Math.sin(a) * dd * 0.6 - k * 8 * f, (7 + k * 9) * f, 0, 7); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,238,200,.7)'; ctx.lineWidth = 2.4 * f; ctx.beginPath(); ctx.arc(p.x, p.y, (10 + k * 18) * f, 0, 7); ctx.stroke();
    } else if (p.type === 'proj') {
      const arcH = p.kind === 'arrow' ? DS.clamp(Math.hypot(p.x1 - p.x0, p.y1 - p.y0) * 0.17, 26 * f, 66 * f) : p.kind === 'talisman' ? 18 * f : p.kind === 'coin' ? 24 * f : 10 * f;
      const x = p.x0 + (p.x1 - p.x0) * k, y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * arcH;
      if (p.kind === 'arrow') {
        // 궁병: 깃털 달린 화살 — 길게 빛나는 궤적 꼬리 + 포물선
        const ang = Math.atan2((p.y1 - p.y0) - Math.cos(k * Math.PI) * Math.PI * arcH * 0.5, (p.x1 - p.x0));
        // 궤적 꼬리 (여러 점)
        for (let j = 1; j <= 5; j++) {
          const kk = Math.max(0, k - j * 0.045);
          const px = p.x0 + (p.x1 - p.x0) * kk, py = p.y0 + (p.y1 - p.y0) * kk - Math.sin(kk * Math.PI) * arcH;
          ctx.globalAlpha = (1 - j / 6) * 0.7 * (0.5 + k * 0.5);
          ctx.fillStyle = '#5a3a22'; ctx.beginPath(); ctx.ellipse(px, py, 2.4 * f, 5.5 * f, ang, 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(255,240,200,.55)'; ctx.lineWidth = 2 * f; ctx.beginPath(); ctx.moveTo(p.x0 + (p.x1 - p.x0) * Math.max(0, k - 0.2), p.y0 + (p.y1 - p.y0) * Math.max(0, k - 0.2) - Math.sin(Math.max(0, k - 0.2) * Math.PI) * arcH); ctx.lineTo(x, y); ctx.stroke();
        ctx.translate(x, y); ctx.rotate(ang); ctx.scale(1.28, 1.28);
        ctx.fillStyle = '#f7ecd0'; ctx.fillRect(-13 * f, -1.3 * f, 22 * f, 2.6 * f);
        ctx.beginPath(); ctx.moveTo(9 * f, -4.6 * f); ctx.lineTo(17 * f, 0); ctx.lineTo(9 * f, 4.6 * f); ctx.closePath(); ctx.fill();
        // 깃털 (깃대 양옆 3쌍)
        ctx.fillStyle = '#c95b3f';
        for (let q = 0; q < 2; q++) { ctx.beginPath(); ctx.moveTo(-11 * f - q * 4 * f, 0); ctx.lineTo(-16 * f - q * 4 * f, -5 * f); ctx.lineTo(-12 * f - q * 4 * f, -1 * f); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(-11 * f - q * 4 * f, 0); ctx.lineTo(-16 * f - q * 4 * f, 5 * f); ctx.lineTo(-12 * f - q * 4 * f, 1 * f); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = '#fff6da'; ctx.beginPath(); ctx.arc(17 * f, 0, 2.4 * f, 0, 7); ctx.fill();
      } else if (p.kind === 'talisman') {
        // 선비: 노란 부적이 팔랑이며 날아간다
        ctx.globalAlpha = 0.6; ctx.strokeStyle = '#ffe38a'; ctx.lineWidth = 3 * f; ctx.beginPath(); ctx.moveTo(p.x0 + (p.x1 - p.x0) * Math.max(0, k - 0.25), p.y0 + (p.y1 - p.y0) * Math.max(0, k - 0.25)); ctx.lineTo(x, y); ctx.stroke();
        ctx.globalAlpha = 1; ctx.translate(x, y); ctx.rotate(Math.sin(k * 14) * 0.35);
        const gg = ctx.createRadialGradient(0, 0, 1, 0, 0, 15 * f); gg.addColorStop(0, 'rgba(255,240,160,.9)'); gg.addColorStop(1, 'rgba(255,210,90,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 0, 15 * f, 0, 7); ctx.fill();
        ctx.fillStyle = '#f2d264'; ctx.fillRect(-5 * f, -13 * f, 10 * f, 26 * f);
        ctx.strokeStyle = '#b02a20'; ctx.lineWidth = 1.8 * f; ctx.beginPath(); ctx.moveTo(0, -10 * f); ctx.lineTo(0, 9 * f); ctx.moveTo(-3.4 * f, -5 * f); ctx.lineTo(3.4 * f, -1 * f); ctx.moveTo(-3.4 * f, 2 * f); ctx.lineTo(3.4 * f, 6 * f); ctx.stroke();
      } else if (p.kind === 'spirit') {
        // 영술사: 보랏빛 영체 탄
        ctx.globalAlpha = 0.65; ctx.fillStyle = '#c8a2ff';
        for (let j = 1; j <= 3; j++) { ctx.beginPath(); ctx.arc(x - (p.x1 - p.x0) * 0.05 * j, y - (p.y1 - p.y0) * 0.05 * j + Math.sin(k * 10 + j) * 4 * f, (8 - j * 1.8) * f, 0, 7); ctx.fill(); }
        ctx.globalAlpha = 1;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 12 * f); g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, '#c8a2ff'); g.addColorStop(1, 'rgba(140,90,220,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 12 * f, 0, 7); ctx.fill();
      } else if (p.kind === 'coin') {
        // 상인: 반짝이는 엽전 던지기
        ctx.globalAlpha = 0.55; ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3 * f; ctx.beginPath(); ctx.moveTo(p.x0 + (p.x1 - p.x0) * Math.max(0, k - 0.25), p.y0 + (p.y1 - p.y0) * Math.max(0, k - 0.25) - Math.sin(Math.max(0, k - 0.25) * Math.PI) * arcH); ctx.lineTo(x, y); ctx.stroke();
        ctx.globalAlpha = 1; ctx.translate(x, y); ctx.scale(0.4 + Math.abs(Math.cos(k * 18)) * 0.6, 1);
        ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(0, 0, 8 * f, 0, 7); ctx.fill();
        ctx.strokeStyle = '#8a6426'; ctx.lineWidth = 1.6 * f; ctx.stroke();
        ctx.fillStyle = '#8a6426'; ctx.fillRect(-2 * f, -2 * f, 4 * f, 4 * f);
      } else {
        // 술사/의원: 빛나는 기운(번개 섬광을 두른 구체)
        ctx.globalAlpha = (1 - k) * 0.55; ctx.fillStyle = p.color || '#9fdcff';
        for (let j = 1; j <= 3; j++) { ctx.beginPath(); ctx.arc(x - (p.x1 - p.x0) * 0.045 * j, y - (p.y1 - p.y0) * 0.045 * j + Math.sin(k * 12 + j) * 3 * f, (8 - j * 1.6) * f, 0, 7); ctx.fill(); }
        ctx.globalAlpha = 1;
        const gr2 = ctx.createRadialGradient(x, y, 0, x, y, 13 * f);
        gr2.addColorStop(0, '#ffffff'); gr2.addColorStop(0.35, p.color || '#9fdcff'); gr2.addColorStop(1, 'rgba(120,190,255,0)');
        ctx.fillStyle = gr2; ctx.beginPath(); ctx.arc(x, y, 13 * f, 0, 7); ctx.fill();
        // 번개 실오라기
        ctx.strokeStyle = 'rgba(220,246,255,.9)'; ctx.lineWidth = 1.6 * f; ctx.beginPath();
        ctx.moveTo(x - 16 * f, y + Math.sin(k * 30) * 5 * f); ctx.lineTo(x - 5 * f, y - 4 * f); ctx.lineTo(x + 3 * f, y + 4 * f); ctx.lineTo(x + 14 * f, y - Math.sin(k * 24) * 4 * f); ctx.stroke();
      }
    } else if (p.type === 'volley') {
      // 궁병 다중 사격: 세 갈래 화살이 부챗살처럼 날아간다
      for (let i = 0; i < 3; i++) {
        const kk = DS.clamp(k - i * 0.12, 0, 1); if (kk <= 0) continue;
        const ox = p.x0, oy = p.y0 - (i - 1) * 20 * f, ty = p.y1 - (i - 1) * 34 * f;
        const x = ox + (p.x1 - ox) * kk, y = oy + (ty - oy) * kk - Math.sin(kk * Math.PI) * 24 * f;
        const ang = Math.atan2(ty - oy, p.x1 - ox);
        ctx.globalAlpha = 1 - kk * 0.4; ctx.strokeStyle = 'rgba(255,238,190,.6)'; ctx.lineWidth = 2.4 * f;
        ctx.beginPath(); ctx.moveTo(ox + (p.x1 - ox) * Math.max(0, kk - 0.2), oy + (ty - oy) * Math.max(0, kk - 0.2) - Math.sin(Math.max(0, kk - 0.2) * Math.PI) * 24 * f); ctx.lineTo(x, y); ctx.stroke();
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.fillStyle = '#f7ecd0'; ctx.fillRect(-12 * f, -1.2 * f, 20 * f, 2.4 * f);
        ctx.beginPath(); ctx.moveTo(8 * f, -4 * f); ctx.lineTo(15 * f, 0); ctx.lineTo(8 * f, 4 * f); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#c95b3f'; ctx.beginPath(); ctx.moveTo(-11 * f, 0); ctx.lineTo(-16 * f, -4.6 * f); ctx.lineTo(-12 * f, -1 * f); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(-11 * f, 0); ctx.lineTo(-16 * f, 4.6 * f); ctx.lineTo(-12 * f, 1 * f); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    } else if (p.type === 'impact') {
      // 착탄 임팩트: 병종별로 다르게
      const r = (10 + k * 22) * f;
      ctx.globalAlpha = 1 - k;
      if (p.kind === 'arrow') {
        // 관통 스파크 + 깃털 부스러기
        ctx.strokeStyle = '#fff2c8'; ctx.lineWidth = 2.4 * f;
        for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.2; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * r * 0.4, p.y + Math.sin(a) * r * 0.4); ctx.lineTo(p.x + Math.cos(a) * r * 1.5, p.y + Math.sin(a) * r * 1.5); ctx.stroke(); }
        ctx.fillStyle = 'rgba(255,220,160,.9)'; ctx.beginPath(); ctx.arc(p.x, p.y, (5 - k * 3) * f, 0, 7); ctx.fill();
        ctx.fillStyle = '#c95b3f'; for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.6; ctx.beginPath(); ctx.ellipse(p.x + Math.cos(a) * r * 1.2, p.y + Math.sin(a) * r * 1.2 - k * 10 * f, 5 * f, 2 * f, a, 0, 7); ctx.fill(); }
      } else if (p.kind === 'orb' || p.kind === 'spirit') {
        // 착탄 마법진 폭발
        const col = p.kind === 'spirit' ? '#c8a2ff' : '#8fd8ff';
        ctx.strokeStyle = col; ctx.lineWidth = 3 * f; ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.1, 0, 7); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.6 * f; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.72, 0, 7); ctx.stroke();
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(k * 2.6);
        ctx.strokeStyle = col; ctx.lineWidth = 2 * f; ctx.beginPath();
        for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const x2 = Math.cos(a) * r * 1.1, y2 = Math.sin(a) * r * 1.1; const a3 = a + Math.PI / 3; ctx.moveTo(x2, y2); ctx.lineTo(Math.cos(a3) * r * 1.1, Math.sin(a3) * r * 1.1); }
        ctx.stroke(); ctx.restore();
        const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r * 1.6); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.5, col); g.addColorStop(1, 'rgba(120,190,255,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.6 * (0.5 + k * 0.5), 0, 7); ctx.fill();
      } else if (p.kind === 'talisman') {
        // 부적 폭발 — 금빛 룬 파편
        ctx.strokeStyle = '#ffe38a'; ctx.lineWidth = 3 * f;
        for (let i = 0; i < 6; i++) { const a = i * 1.047 + k * 1.2; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * r * 0.5, p.y + Math.sin(a) * r * 0.5); ctx.lineTo(p.x + Math.cos(a) * r * 1.5, p.y + Math.sin(a) * r * 1.5); ctx.stroke(); }
        ctx.fillStyle = '#f2d264'; for (let i = 0; i < 4; i++) { const a = i * 1.6; ctx.fillRect(p.x + Math.cos(a) * r * 1.2 - 3 * f, p.y + Math.sin(a) * r * 1.2 - 5 * f, 6 * f, 10 * f); }
      } else {
        // 엽전/기타
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6 * f; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.stroke();
        ctx.fillStyle = 'rgba(255,220,120,.85)'; for (let i = 0; i < 5; i++) { const a = i * 1.26; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r * 1.2, p.y + Math.sin(a) * r * 1.2, 3.4 * f, 0, 7); ctx.fill(); }
      }
    } else if (p.type === 'beam') {
      ctx.globalAlpha = (1 - k) * 0.85; ctx.strokeStyle = p.color || '#ffe3a1'; ctx.lineWidth = 5 * f * (1 - k * 0.5); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x1, p.y1); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,240,.8)'; ctx.lineWidth = 1.8 * f * (1 - k * 0.5); ctx.beginPath(); ctx.moveTo(p.x0, p.y0); ctx.lineTo(p.x1, p.y1); ctx.stroke();
    } else if (p.type === 'text') {
      const pop = k < 0.18 ? 1 + (1 - k / 0.18) * 0.55 : 1;
      const size = (p.size || 14) * f * pop;
      ctx.globalAlpha = 1 - Math.pow(k, 3);
      ctx.font = 'bold ' + size + 'px "Noto Sans KR", system-ui';
      ctx.textAlign = 'center';
      const yy = p.y - k * (p.crit ? 38 : 28) * f;
      ctx.lineWidth = (p.crit ? 5.5 : 3.5) * f * 0.7; ctx.strokeStyle = p.crit ? 'rgba(70, 26, 4, .9)' : 'rgba(4,8,8,.8)';
      ctx.strokeText(p.txt, p.x, yy);
      ctx.fillStyle = p.crit ? '#ffe06a' : (p.color || '#fff');
      ctx.fillText(p.txt, p.x, yy);
      const tagTxt = p.tag || (p.crit ? '치명타' : '');
      if (tagTxt) { ctx.font = 'bold ' + (9.5 * f) + 'px "Noto Sans KR", system-ui'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(50,18,4,.85)'; ctx.strokeText(tagTxt, p.x, yy - size * 0.86); ctx.fillStyle = p.crit ? '#ffb347' : (tagTxt.indexOf('상성') === 0 ? '#ffd27a' : (tagTxt.indexOf('약점') === 0 ? '#9fb3ac' : '#ffc38a')); ctx.fillText(tagTxt, p.x, yy - size * 0.86); }
    } else if (p.type === 'trail') {
      // 돌격 잔상 — 황금빛 속도선 + 흩날리는 흙먼지
      const dx = p.x1 - p.x0, dy = p.y1 - p.y0, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      const head = 0.35 + k * 0.65;
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const off = (i - 2) * 7 * f;
        const x1 = p.x0 + dx * head - uy * off, y1 = p.y0 + dy * head + ux * off;
        const x0 = p.x0 + dx * Math.max(0, head - 0.42) - uy * off, y0 = p.y0 + dy * Math.max(0, head - 0.42) + ux * off;
        ctx.strokeStyle = i === 2 ? 'rgba(255,238,180,.95)' : 'rgba(255,210,120,.6)';
        ctx.lineWidth = (i === 2 ? 5 : 3) * f;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      for (let i = 0; i < 6; i++) {
        const t2 = (i / 6 + k * 0.5) % 1;
        const px = p.x0 + dx * t2 * head, py = p.y0 + dy * t2 * head + (i % 2 ? 6 : -4) * f;
        ctx.fillStyle = 'rgba(220,200,160,' + (0.45 * (1 - k)) + ')';
        ctx.beginPath(); ctx.arc(px, py, (6 + k * 8) * f, 0, 7); ctx.fill();
      }
    } else if (p.type === 'fireBurst') {
      // 화공 폭발 — 부챗살 불길 + 충격 화염 링
      ctx.globalAlpha = (1 - k) * 0.9;
      for (let i = 0; i < 10; i++) {
        const a = i * 0.628 + 0.4, rr = p.r * (0.25 + k * 0.85);
        const fx0 = p.x + Math.cos(a) * rr * 0.55, fy0 = p.y + Math.sin(a) * rr * 0.4;
        const hgt = p.r * 0.55 * (0.5 + k * 0.8);
        const grad = ctx.createLinearGradient(fx0, fy0, fx0, fy0 - hgt);
        grad.addColorStop(0, 'rgba(255,210,110,.95)'); grad.addColorStop(0.55, 'rgba(255,130,50,.85)'); grad.addColorStop(1, 'rgba(200,50,20,0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.moveTo(fx0 - 9 * f, fy0); ctx.quadraticCurveTo(fx0 - 4 * f, fy0 - hgt * 0.6, fx0 + (i % 2 ? 5 : -5) * f, fy0 - hgt); ctx.quadraticCurveTo(fx0 + 6 * f, fy0 - hgt * 0.5, fx0 + 9 * f, fy0); ctx.closePath(); ctx.fill();
      }
      const fg2 = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r * (0.4 + k * 0.8));
      fg2.addColorStop(0, 'rgba(255,240,190,.9)'); fg2.addColorStop(0.4, 'rgba(255,140,60,.65)'); fg2.addColorStop(1, 'rgba(180,40,10,0)');
      ctx.fillStyle = fg2; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.4 + k * 0.8), 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,214,130,' + (1 - k) + ')'; ctx.lineWidth = 3.5 * f;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.4 + k * 0.85), 0, 7); ctx.stroke();
    } else if (p.type === 'dust') {
      // v9: 흙먼지 퍼프 — 작은 먼지구름이 퍼지며 사라진다
      const rr = (p.r || 12 * f) * (0.6 + k * 1.3);
      ctx.globalAlpha = (1 - k) * 0.55;
      ctx.fillStyle = p.color || '#cbb78f';
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + p.x * 0.01;
        ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * rr * 0.5, p.y - k * 7 * f + Math.sin(a) * rr * 0.28, (p.r || 12 * f) * (0.55 + k * 0.5) * (1 - i * 0.18), 0, 7); ctx.fill();
      }
    } else if (p.type === 'magicCircle') {
      // v9: 술사·부적 마법진 — 발밑에 회전하는 광륜과 룬 눈금
      const rr = (p.r || 30 * f) * (0.7 + k * 0.45);
      const col = p.color || '#8fd8ff';
      ctx.globalAlpha = (1 - k) * 0.95;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.scale(1, 0.52);
      ctx.rotate(k * 2.4);
      ctx.strokeStyle = col; ctx.lineWidth = 2.4 * f;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.3 * f;
      ctx.beginPath(); ctx.arc(0, 0, rr * 0.74, 0, 7); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 1.8 * f;
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * rr * 0.74, Math.sin(a) * rr * 0.74); ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); ctx.stroke(); }
      ctx.beginPath();
      for (let i = 0; i < 3; i++) { const a = i * 2.094; ctx.moveTo(Math.cos(a) * rr * 0.74, Math.sin(a) * rr * 0.74); ctx.lineTo(Math.cos(a + 2.094) * rr * 0.74, Math.sin(a + 2.094) * rr * 0.74); }
      ctx.stroke();
      ctx.restore();
      const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, rr * 1.15);
      g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(0.6, 'rgba(140,200,255,.14)'); g.addColorStop(1, 'rgba(140,200,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y, rr * 1.15, rr * 0.6, 0, 0, 7); ctx.fill();
    } else if (p.type === 'ring') {
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = p.color || '#ffe6a1'; ctx.lineWidth = 2.6 * f;
      ctx.beginPath(); ctx.arc(p.x, p.y, (p.r || 26) * (0.5 + k), 0, 7); ctx.stroke();
    } else if (p.type === 'zoneFx') {
      ctx.globalAlpha = (1 - k) * 0.8; ctx.fillStyle = p.color || '#ffd480'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.3 + k * 0.7), 0, 7); ctx.fill();
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#fff2d0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.3 + k * 0.7), 0, 7); ctx.stroke();
    } else if (p.type === 'coneFx') {
      ctx.globalAlpha = (1 - k) * 0.7; ctx.fillStyle = p.color || '#ff8f6a';
      ctx.beginPath(); ctx.moveTo(p.ox, p.oy); ctx.arc(p.ox, p.oy, p.range * (0.4 + k * 0.6), p.angle - p.half, p.angle + p.half); ctx.closePath(); ctx.fill();
    } else if (p.type === 'heal') {
      // 의원: 초록/비취빛 치유 광륜 + 회복 입자(꽃잎·광점)
      ctx.globalAlpha = (1 - k) * 0.9;
      const hg = ctx.createRadialGradient(p.x, p.y + 6 * f, 2, p.x, p.y + 6 * f, (34 + k * 26) * f);
      hg.addColorStop(0, 'rgba(190,255,220,' + (0.5 * (1 - k)) + ')'); hg.addColorStop(0.6, 'rgba(110,230,170,' + (0.2 * (1 - k)) + ')'); hg.addColorStop(1, 'rgba(110,230,170,0)');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(p.x, p.y + 6 * f, (34 + k * 26) * f, 0, 7); ctx.fill();
      ctx.strokeStyle = '#9ff0b8'; ctx.lineWidth = 2.6 * f;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 14 * f, (16 + k * 22) * f, (6 + k * 9) * f, 0, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(220,255,235,.8)'; ctx.lineWidth = 1.4 * f;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 14 * f, (10 + k * 14) * f, (4 + k * 5) * f, 0, 0, 7); ctx.stroke();
      // 상승하는 비취빛 입자 + 꽃잎
      for (let i = 0; i < 8; i++) {
        const a = i * 0.785 + k * 2.2, rr = (14 + (i % 3) * 7) * f, sx = p.x + Math.cos(a) * rr, sy = p.y - k * 46 * f - i * 5 * f;
        ctx.fillStyle = i % 2 ? 'rgba(160,250,200,' + (0.85 * (1 - k)) + ')' : 'rgba(255,196,220,' + (0.75 * (1 - k)) + ')';
        ctx.beginPath(); ctx.ellipse(sx, sy, 3.2 * f, 1.8 * f, a, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#d6ffe3'; ctx.font = 'bold ' + (15 * f) + 'px system-ui'; ctx.textAlign = 'center';
      for (let i = 0; i < 4; i++) { const sx = p.x + Math.sin(i * 2.1 + k * 5) * 18 * f, sy = p.y - k * 40 * f - i * 9 * f; ctx.fillText('+', sx, sy); }
    } else if (p.type === 'aura') {
      ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = p.color || '#ffe6a1'; ctx.lineWidth = 3 * f;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 4 * f, (20 + k * 16) * f, (8 + k * 7) * f, 0, 0, 7); ctx.stroke();
      ctx.globalAlpha = (1 - k) * 0.35; ctx.fillStyle = p.color || '#ffe6a1';
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 4 * f, (20 + k * 16) * f, (8 + k * 7) * f, 0, 0, 7); ctx.fill();
    } else if (p.type === 'hit') {
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = p.color || '#ffe0a6'; ctx.lineWidth = 2.2 * f;
      for (let i = 0; i < 6; i++) { const a = i * 1.047; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * 6 * f, p.y + Math.sin(a) * 6 * f); ctx.lineTo(p.x + Math.cos(a) * (12 + k * 10) * f, p.y + Math.sin(a) * (12 + k * 10) * f); ctx.stroke(); }
      ctx.fillStyle = '#fff8e0'; ctx.globalAlpha = (1 - k) * 0.9;
      ctx.beginPath(); ctx.arc(p.x, p.y, (3 + k * 3) * f, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  function lighten(hex, amt) {
    const c = hexToRgb(hex); return 'rgb(' + Math.min(255, c[0] + amt) + ',' + Math.min(255, c[1] + amt) + ',' + Math.min(255, c[2] + amt) + ')';
  }
  function darken(hex, amt) {
    const c = hexToRgb(hex); return 'rgb(' + Math.max(0, c[0] - amt) + ',' + Math.max(0, c[1] - amt) + ',' + Math.max(0, c[2] - amt) + ')';
  }
  function hexToRgb(h) {
    if (!h || h[0] !== '#') return [120, 100, 80];
    if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }

  /* ---------- 프레임 ---------- */
  let lastT = 0;
  B.frame = function (t) {
    if (!B.active) { lastT = t; return; }
    const dtReal = Math.min(0.06, Math.max(0, (t - lastT) / 1000)); lastT = t;
    const S = B.S; if (!S) return;
    if (B.freeze && B.freezeOf === S) { draw(); return; } // QA/스크린샷 프레임 고정
    if (!S.paused && !S.done) {
      // v8: 고정 스텝(0.033초) 누적기 — 화면 주사율/배속과 무관하게 같은 규칙·같은 시드로 진행 (패권전 stepSim과 동일)
      if (S.hitstop > 0) S.hitstop = Math.max(0, S.hitstop - dtReal);
      else {
        B.acc = (B.acc || 0) + dtReal * S.speed;
        let n = 0;
        while (B.acc >= STEP && n < 24 && !S.done) { B.acc -= STEP; tick(STEP); n++; }
        if (B.acc > STEP * 6) B.acc = 0;
      }
    }
    draw();
    updateTacticDom(S);
    if (B.cam) { B.cam.t += dtReal; if (B.cam.t >= B.cam.dur) B.cam = null; }
    B.hudTimer += dtReal;
    if (B.hudTimer > 0.12) { B.hudTimer = 0; updateHud(); }
  };

  // 테스트/검증용 노출
  B.debug = function () {
    const S = B.S; if (!S) return null;
    return { kind: S.kind, bg: S.bgSrc, seed: S.seed, hitstop: Math.round((S.hitstop || 0) * 1000) / 1000, timeLimit: S.timeLimit, pace: S.pace, initSoldiers: S.initSoldiers, soldiers: { ally: sideSoldiers('ally'), enemy: sideSoldiers('enemy') }, encounter: S.encounter ? { pid: S.encounter.pid, lv: S.encounter.lv, bossId: S.encounter.bossId || null } : null, fallen: S.fallen.length, fleeing: (S.fleeing || []).length, combo: (S.combo && S.combo.n) || 0, time: S.time, paused: S.paused, speed: S.speed, auto: S.auto, selected: S.selected.slice(),
      tactics: Object.assign({}, S.tactics), tacticUses: S.tacticUses, tacticSaved: Math.round(S.tacticSaved || 0), tacticBanner: S.tacticBanner ? S.tacticBanner.text : null, burnZones: (S.burnZones || []).length, initCount: S.initCount, resolving: !!S.resolving, simulating: !!S.simulating, flash: !!S.flash,
      allies: S.units.filter(u => u.side === 'ally').map(u => ({ name: u.name, cls: u.cls, refType: u.refType, role: u.role, row: u.row, hp: Math.round(u.hp), maxHp: u.maxHp, morale: Math.round(u.morale || 0), routed: !!u.routed, alive: u.alive, soldiers: u.soldiers ? u.soldiers.filter(s => s.alive).length : 0, x: Math.round(u.x), y: Math.round(u.y), order: u.order, target: u.target, sprite: spriteFor(u), buffs: (u.buffs || []).filter(b => b.until > S.time).map(b => b.stat + ':' + b.val) })),
      enemies: S.units.filter(u => u.side === 'enemy').map(u => ({ name: u.name, hp: Math.round(u.hp), maxHp: u.maxHp, morale: Math.round(u.morale || 0), routed: !!u.routed, alive: u.alive, role: u.role, isBoss: !!u.isBoss, kind: u.kind, soldiers: u.soldiers ? u.soldiers.filter(s => s.alive).length : 0, x: Math.round(u.x), y: Math.round(u.y), sprite: spriteFor(u) })), zones: S.zones.length, endResult: S.endResult };
  };

  /* ---------- v8: 헤드리스 시뮬레이션 (밸런스 검증용 — 실제 전투와 같은 tick·시드 사용, 세이브는 원상복구) ---------- */
  B.simulate = function (opts) {
    opts = opts || {};
    const st = DS.g; if (!st) return null;
    const snap = JSON.stringify(st);
    const prevHeadless = B.headless, prevOnEnd = B.onEnd, prevActive = B.active, prevS = B.S;
    B.headless = true; B.lastResult = null;
    try {
      if (opts.prep) opts.prep(st);
      const startOpts = Object.assign({}, opts.start || {}, { seed: opts.seed != null ? opts.seed : 12345 });
      const r = B.start(startOpts);
      if (!r.ok) return { ok: false, msg: r.msg };
      const S = B.S; S.simulating = true;
      const maxSteps = Math.ceil((S.timeLimit + 5) / STEP) + 60;
      let steps = 0, nextM = 0;
      const snaps = [];
      const wantAt = Array.isArray(opts.at) ? opts.at.slice().sort((a, b) => a - b) : [];
      const manualList = opts.manual === true ? ['rally', 'fire', 'volley', 'charge'] : (Array.isArray(opts.manual) ? opts.manual : (typeof opts.manual === 'string' ? [opts.manual] : null));
      while (!S.endResult && !S.done && steps < maxSteps) {
        if (manualList && S.time >= nextM) {
          nextM = S.time + 0.25;
          for (const tid of manualList) if ((S.tactics[tid] || 0) <= 0) B.cmdTactic(tid);
        }
        tick(STEP); steps++;
        while (wantAt.length && S.time >= wantAt[0]) {
          const at = wantAt.shift(); const poolA = hpPool('ally'), poolE = hpPool('enemy');
          const bossU = S.units.find(u => u.isBoss);
          snaps.push({ at, bossHp: bossU ? Math.round(Math.max(0, bossU.hp) / Math.max(1, bossU.maxHp) * 1000) / 10 : null, allyHp: Math.round(poolA.cur / poolA.max * 1000) / 10, enemyHp: Math.round(poolE.cur / poolE.max * 1000) / 10, alliesAlive: S.units.filter(u => u.side === 'ally' && u.alive).length });
        }
      }
      S.simulating = false;
      if (!S.endResult && !S.done) S.endResult = { win: false, retreat: false, timeout: true };
      S.endTimer = 0; B.finish();
      const res = B.lastResult;
      return res ? Object.assign({ ok: true, snaps, pace: S.pace }, res) : { ok: false, msg: 'no result' };
    } finally {
      B.headless = prevHeadless; B.onEnd = prevOnEnd; B.active = prevActive; B.S = prevS;
      try { const s = JSON.parse(snap); Object.keys(st).forEach(k => delete st[k]); Object.assign(st, s); } catch (e) { }
      document.body.classList.remove('in-battle'); B.lastResult = null;
    }
  };
})();
