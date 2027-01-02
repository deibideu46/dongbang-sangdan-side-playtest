'use strict';
/* ============================================================
   동방상단 — v10 턴제 전술 전투
   - 라운드·행동 순서 바 · 접지된 원근 전장 무대(지평선 위는 풍경 띠만)
   - 아군 차례에 공격 / 스킬 / 방어 / 전술 / 회복약 / 퇴각 명령
   - 적·보스 AI 턴, 자동 진행 ON/OFF, 1×/2× 배속, ⚡ 결과(결정론 즉시 결산)
   - 병종 3각 상성 · 전열/후열 · 사기 · 전술 4종(턴 쿨다운) · 보스 패턴/페이즈
   ============================================================ */
(function () {
  const DS = window.DS;

  const B = DS.battle = {
    canvas: null, ctx: null, dpr: 1, cw: 0, ch: 0,
    active: false, S: null, initialized: false, time: 0,
    bg: {}, onEnd: null, lastResult: null, lastGrant: null,
    shake: 0, shakeT: 0, cam: null, freeze: false,
    hudT: 0, topH: 0, botH: 0, horizonY: 0, groundTop: 0, groundBot: 0,
    headless: false
  };

  /* ---------- 스프라이트 · 배경 에셋 ---------- */
  const SPR = {
    hero: { leader: 'img/sprites/hero_leader.webp', warrior: 'img/sprites/hero_warrior.webp', merchant: 'img/sprites/hero_merchant.webp', scholar: 'img/sprites/hero_scholar.webp' },
    heroF: { leader: 'img/sprites/hero_female_leader.webp', warrior: 'img/sprites/hero_female_warrior.webp', merchant: 'img/sprites/hero_female_merchant.webp', scholar: 'img/sprites/hero_female_scholar.webp' },
    merc: { spear: 'img/sprites/merc_spear.webp', archer: 'img/sprites/merc_archer.webp', mage: 'img/sprites/merc_mage.webp', healer: 'img/sprites/merc_healer.webp', shield: 'img/sprites/merc_shield.webp', scholar: 'img/sprites/merc_scholar.webp', summoner: 'img/sprites/merc_summoner.webp', porter: 'img/sprites/merc_porter.webp' },
    spirit: 'img/sprites/spirit.webp',
    enemy: function (kind) { return 'img/sprites/enemy_' + (kind || 'bandit') + '.webp'; },
    boss: function (id) { return 'img/sprites/boss_' + String(id || '').replace(/^b_/, '') + '.webp'; }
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

  /* ---------- 상성 · 역할 ---------- */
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

  /* ---------- v10 턴제 밸런스 파라미터 ---------- */
  const TUNE = {
    BOSS_HIT_CAP: 0.065,        // 보스 한 방 최대 피해(최대체력 비율)
    CRIT_BASE: 0.14, CRIT_HERO: 0.03, CRIT_ADV: 0.05, CRIT_MULT: 1.55,
    DEFEND_DR: 0.5, DEFEND_MORALE: 24, DEFEND_MP: 8,   // 방어: 받는 피해 절반 · 사기/마력 회복
    MORALE_HIT: 0.34,           // 피해량/최대체력 × 이 값만큼 사기 감소
    MORALE_ROUT_AT: 0,          // 사기 0 → 패주
    NORMAL_ROUNDS: 3.6, BOSS_ROUNDS_BASE: 8.5, BOSS_ROUNDS_PER_LV: 0.28, BOSS_ROUNDS_MAX: 20,
    ENEMY_LOSS_TARGET: 0.44,    // 같은 레벨 기준 전투 후 예상 아군 손실 비율(체력 풀 기준)
    REF_MERCS: 4,               // 적 피해 정규화 기준 파티(주인공 + 용병 4)
    SKILL_CD_MIN: 1,
    TACTIC: {
      volley: { name: '일제사격', icon: '🏹', cd: 3, desc: '궁병·술사 전원이 전열에 집중 사격' },
      fire:   { name: '화공',     icon: '🔥', cd: 4, desc: '전열 전체에 화염 + 3라운드 화상' },
      charge: { name: '돌격',     icon: '🐎', cd: 4, desc: '근접 전원 강타 + 적 방어 약화' },
      rally:  { name: '함성',     icon: '📣', cd: 4, desc: '아군 공격 +25% · 사기 회복 · 소량 치유' }
    }
  };
  B.TUNE = TUNE;
  const TACTIC_ORDER = ['volley', 'fire', 'charge', 'rally'];

  /* ---------- 유틸 ---------- */
  function mulberry(seed) { let a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function rnd() { const S = B.S; return S && S.rnd ? S.rnd() : Math.random(); }
  function vr() { return Math.random(); }
  let PEND = 0; // 지금 실행 중인 행동의 타격 시점(초) — 숫자·섬광을 타격 순간에 띄우기 위한 지연값
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function withMuri(name) { const n = String(name || '적').trim(); return /무리$/.test(n) ? n : n + ' 무리'; }
  function byUid(uid) { const S = B.S; if (!S || !uid) return null; return S.units.find(u => u.uid === uid) || null; }
  function alive(side) { const S = B.S; if (!S) return []; return S.units.filter(u => u.side === side && u.alive); }
  function bsfx(kind) { if (!B.S || B.S.sync) return; if (DS.sfx) { try { DS.sfx(kind); } catch (e) { } } }
  function unitSoldiers(u) { return 1 + (u.soldiers ? u.soldiers.filter(s => s.alive).length : 0); }
  function sideSoldiers(side) { const S = B.S; if (!S) return 0; let n = 0; for (const u of S.units) if (u.side === side && u.alive) n += unitSoldiers(u); return n; }
  function syncSoldiers(u) {
    if (!u || !u.soldiers || !u.soldiers.length) return;
    const n = u.soldiers.length;
    const aliveN = u.alive ? clamp(Math.ceil(n * clamp(u.hp / Math.max(1, u.maxHp), 0, 1)), 0, n) : 0;
    for (let i = 0; i < n; i++) u.soldiers[i].alive = i < aliveN;
  }
  function hpPool(side) {
    const S = B.S; let cur = 0, max = 0;
    for (const u of S.units) {
      if (u.side !== side) continue;
      if (u.refType === 'summon') { if (u.alive) cur += Math.max(0, u.hp); continue; }
      max += u.maxHp || 0; if (u.alive) cur += Math.max(0, u.hp);
    }
    return { cur, max: Math.max(1, max) };
  }

  /* ---------- 상태·스탯 (v9 계승) ---------- */
  function levelScale(attLv, defLv, isHero) {
    const lv = Math.max(1, attLv || 1), dl = Math.max(1, defLv || 1);
    const growth = 1 + (lv - 1) * (isHero ? 0.055 : 0.042);
    const diff = clamp(1 + (lv - dl) * 0.055, 0.5, 1.9);
    return growth * diff;
  }
  function commandBonus(u, heroLv) {
    if (!u || u.side !== 'ally') return 1;
    if (u.refType === 'hero') return 1.12;
    return 1 + 0.008 + Math.max(1, heroLv || 1) * 0.012;
  }
  function dmgCap(target) {
    const hp = Math.max(1, target.maxHp || 1);
    return Math.max(1, Math.round(hp * (target.isBoss ? TUNE.BOSS_HIT_CAP : 0.9)));
  }
  B.levelScale = levelScale;
  B.previewDamage = function (src, tgt, mult) {
    const heroLv = src.side === 'ally' ? (src.refType === 'hero' ? src.level : (src.heroLv || src.level)) : 1;
    const raw = (src.atk || 10) * (mult || 1) * levelScale(src.level, tgt.level, src.refType === 'hero') * commandBonus({ side: src.side, refType: src.refType }, heroLv);
    const def = Math.max(0, (tgt.def || 0) * (src.magic ? 0.35 : 1));
    const mitig = 100 / (100 + def * 1.4);
    const scl = src.side === 'ally' ? (B.S ? B.S.scaleAlly : 1) : (B.S ? B.S.scaleEnemy : 1);
    const dmg = Math.round(raw * mitig * (scl || 1));
    return { raw: Math.round(raw), dmg: clamp(dmg, 1, dmgCap(tgt)), cap: dmgCap(tgt) };
  };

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
  const ROLE_GLYPH = { spear: '창', archer: '궁', mage: '술', healer: '의', shield: '방', scholar: '책', summoner: '령', porter: '짐' };
  const ROLE_COLOR = { '주': '#f0c46a', '창': '#7cc0ee', '궁': '#86dfa8', '술': '#c7a4ff', '의': '#8ff0c8', '방': '#d8bf96', '책': '#f1d79a', '령': '#b28fe6', '짐': '#dcb890' };
  const ROLE_KR = { spear: '창병', archer: '궁병', mage: '술사', healer: '의사', shield: '방패병', scholar: '선비', summoner: '영술사', porter: '짐꾼' };

  function makeSoldiers(n, role) {
    const pat = role === 'melee' ? [[-34, -12], [-36, 12], [-62, -2], [-64, 18], [-62, -22], [-88, 6], [-88, 24]]
      : role === 'archer' ? [[-30, -14], [-32, 13], [-56, -4], [-58, 20], [-82, 4], [-80, -24]]
        : [[-28, -14], [-30, 11], [-54, -3], [-54, 18], [-76, 0]];
    const out = [];
    for (let i = 0; i < n; i++) out.push({ ox: pat[i % pat.length][0], oy: pat[i % pat.length][1], alive: true, phase: rnd() * 6.28, atk: 0 });
    return out;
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
  B.roleOfClass = function (classId, isHero, atkKind) { return roleOfAlly({ refType: isHero ? 'hero' : 'merc', cls: classId, atkKind: atkKind || 'melee' }); };
  function allySoldierCount(u) {
    if (u.refType === 'hero') return 5;
    if (u.refType === 'summon') return 0;
    switch (u.cls) { case 'shield': return 6; case 'spear': return 6; case 'porter': return 4; case 'archer': return 5; case 'merchant': return 5; case 'mage': return 4; case 'scholar': return 4; case 'summoner': return 4; case 'healer': return 3; default: return 4; }
  }
  function enemySoldierCount(u) {
    if (u.magic || u.atkKind === 'magic') return 4;
    switch (u.kind) { case 'soldier': return 5; case 'samurai': return 5; case 'pirate': return 4; case 'bandit': return 4; case 'ninja': return 3; case 'oni': return 4; case 'octopus': return 4; case 'archer': return 4; default: return 3; }
  }
  function initCombatUnit(u) {
    u.morale = 100; u.maxMorale = 100; u.routed = false; u.defending = false; u.stun = 0; u.burn = 0;
    u.buffs = []; u.skillCds = {}; u.patCd = {}; u.patIdx = 0;
    u.baseSoldiers = u.soldiers ? u.soldiers.length : 0;
    u.troops = u.baseSoldiers ? u.baseSoldiers * 10 : 0;
    u.x = 0; u.y = 0; u.tx = 0; u.ty = 0; u.H = 80; u.sc = 1; u.hitT = 0; u.lunge = 0;
    return u;
  }
  let uidSeq = 0;
  function allyFromHero(st, hs) {
    const u = {
      uid: 'u' + (uidSeq++), side: 'ally', refType: 'hero', refId: 'hero', name: st.name, level: st.hero.lv,
      portrait: DS.heroPortrait ? DS.heroPortrait(st) : DS.HERO_CLASSES[st.heroClass].portrait, gender: DS.genderKey ? DS.genderKey(st) : 'male', cls: st.heroClass, weaponClass: st.heroClass === 'warrior' ? 'sword' : st.heroClass === 'merchant' ? 'sword' : st.heroClass === 'scholar' ? 'staff' : 'sword',
      skills: hs.skills, atkKind: hs.atkKind, magic: hs.magic, hp: Math.max(1, Math.min(hs.maxHp, st.hero.hp || hs.maxHp)), maxHp: hs.maxHp,
      mp: Math.min(hs.maxMp, Math.max(0, st.hero.mp || 0)), maxMp: hs.maxMp, atk: hs.atk, def: hs.def, range: hs.range, aspd: hs.aspd, move: hs.move,
      buffs: [], skillCds: {}, alive: true, color: '#3f7d8c', size: 1, isCommander: true, isHero: true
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
      buffs: [], skillCds: {}, alive: true, color: c.color, size: 1
    };
    u.role = roleOfAlly(u);
    u.soldiers = makeSoldiers(allySoldierCount(u), u.role);
    return initCombatUnit(u);
  }
  function enemyFromSpec(o) {
    const u = {
      uid: 'u' + (uidSeq++), side: 'enemy', refType: o.boss ? 'boss' : 'enemy', refId: o.boss ? o.boss.id : null, name: o.name, level: o.lv,
      kind: o.kind, boss: o.boss || null, isBoss: !!o.boss,
      hp: o.hp, maxHp: o.hp, mp: 0, maxMp: 0, atk: o.atk, def: o.def, range: o.range, aspd: o.aspd, move: o.move, magic: !!o.magic,
      atkKind: o.magic ? 'magic' : (o.range > 120 ? 'ranged' : 'melee'),
      buffs: [], skillCds: {}, alive: true, color: o.color || '#8a4a3a', size: o.size || 1, skills: [],
      weaponClass: o.magic ? 'orb' : (o.kind === 'archer' ? 'bow' : (o.kind === 'sorcerer' ? 'orb' : (o.kind === 'pirate' ? 'sword' : (o.kind === 'soldier' ? 'spear' : 'sword')))),
      phases: o.phases || [], patterns: o.patterns || [], add: !!o.add, summoned: !!o.summoned
    };
    u.role = u.isBoss ? (u.atkKind === 'melee' ? 'melee' : (u.magic ? 'caster' : 'archer')) : roleOfEnemy(u);
    u.soldiers = u.isBoss ? [] : makeSoldiers(enemySoldierCount(u), u.role);
    return initCombatUnit(u);
  }
  function makeSummon(caster, power, life) {
    const u = {
      uid: 'u' + (uidSeq++), side: 'ally', refType: 'summon', refId: null, name: '영체', level: caster.level, portrait: null, cls: 'summoner', weaponClass: 'orb',
      skills: [], atkKind: 'magic', magic: true, hp: Math.round(caster.maxHp * 0.34), maxHp: Math.round(caster.maxHp * 0.34), mp: 0, maxMp: 0,
      atk: Math.round(caster.atk * (0.85 + (power || 0.6) * 0.5)), def: Math.round(caster.def * 0.8), range: 200, aspd: 0.95, move: 110,
      buffs: [], skillCds: {}, alive: true, color: '#8f7ae0', size: 0.9, life: life || 2, isSummon: true
    };
    u.role = 'caster'; u.soldiers = [];
    return initCombatUnit(u);
  }

  /* ---------- 레이아웃: 접지된 원근 무대 ---------- */
  function $(id) { return document.getElementById(id); }
  function measureArena() {
    const ch = B.ch, cw = B.cw;
    const topEl = $('battleTop'), botEl = $('battleBottom');
    const topH = topEl ? topEl.getBoundingClientRect().height : 110;
    const botH = botEl ? botEl.getBoundingClientRect().height : 150;
    B.topH = topH; B.botH = botH;
    const availBot = ch - botH;
    const avail = Math.max(120, availBot - topH);
    const portrait = ch > cw * 1.1;
    B.portrait = portrait;
    // 1) 상단 풍경 띠(하늘·산)는 오직 상단 14~19%에만 — 유닛이 절대 걸치지 않는 높이로 지평선을 잡는다
    const bandH = clamp(avail * (portrait ? 0.14 : 0.19), 26, 124);
    B.horizonY = Math.round(topH + bandH - 4);
    // 지면 밴드: 지평선 아래부터 하단 명령 패널 바로 위까지
    B.groundTop = Math.round(B.horizonY + 4);
    B.groundBot = Math.round(availBot - 4);
    // 유닛 크기·행 간격: 맨 뒷줄 머리도 지평선 아래에 머물고, 네 줄이 서로 겹치지 않게
    const gSpan = Math.max(120, B.groundBot - B.groundTop);
    B.sprH = clamp(gSpan * (portrait ? 0.185 : 0.25), 40, 104);
    B.rowGap = clamp((gSpan - B.sprH * 0.96 - 8) / 4.62, 20, 120);
    B.rowY = {
      enemyBack: B.groundTop + B.rowGap * 1.0 + B.sprH * 0.94,
      enemyFront: B.groundTop + B.rowGap * 2.08 + B.sprH * 0.94,
      allyFront: B.groundTop + B.rowGap * 3.22 + B.sprH * 0.94,
      allyBack: B.groundTop + B.rowGap * 4.34 + B.sprH * 0.94
    };
    // 지면 끝을 넘지 않게 보정
    for (const k in B.rowY) B.rowY[k] = Math.min(B.rowY[k], B.groundBot);
    B.rows = {
      enemy: { back: B.rowY.enemyBack, front: B.rowY.enemyFront },
      ally: { front: B.rowY.allyFront, back: B.rowY.allyBack }
    };
    B.layout = true;
  }
  function layoutUnits(snap) {
    const S = B.S; if (!S || !B.cw) return;
    if (!B.layout) measureArena();
    const cw = B.cw;
    const usable = Math.min(cw * 0.86, 1000);
    const sides = ['ally', 'enemy'];
    for (const side of sides) {
      const list = S.units.filter(u => u.side === side && u.alive && !(u.refType === 'summon'));
      const sums = S.units.filter(u => u.side === side && u.alive && u.refType === 'summon');
      const rowsRef = B.rows[side] || { front: B.rowY.allyFront, back: B.rowY.allyBack };
      const hasFront = list.some(u => (u.zone || 'front') === 'front');
      const hasBack = list.some(u => (u.zone || 'front') === 'back') || sums.length > 0;
      const midY = (rowsRef.front + rowsRef.back) / 2;
      const zoneRows = { front: hasBack ? rowsRef.front : midY, back: hasFront ? rowsRef.back : midY };
      for (const zone of ['front', 'back']) {
        const row = list.filter(u => (u.zone || 'front') === zone);
        // 전열 = 근접 우선, 후열 = 원거리 우선 정렬(보스는 가운데)
        row.sort((a, b) => (a.isBoss ? 0 : 1) - (b.isBoss ? 0 : 1) || (a.col - b.col));
        // 합류 소환체는 후열 끝에
        if (zone === 'back') for (const su of sums) row.push(su);
        const n = row.length; if (!n) continue;
        const step = Math.min(usable / Math.max(n, 3.6), cw * (B.portrait ? 0.31 : 0.25));
        const yy = zoneRows[zone] != null ? zoneRows[zone] : B.rowY.allyFront;
        row.forEach((u, i) => {
          const depth = zone === 'back' ? 0.9 : 1.0;
          const bossK = u.isBoss ? 1.55 : (u.refType === 'summon' ? 0.82 : 1);
          u.tx = cw / 2 + (i - (n - 1) / 2) * step;
          u.ty = yy;
          u.H = B.sprH * depth * bossK * clamp(u.size || 1, 0.8, 1.35);
          u.depth = depth; u.zone = zone;
          // 화면 밖 방지
          const halfW = u.H * 0.42;
          u.tx = clamp(u.tx, halfW + 4, cw - halfW - 4);
          if (snap || (u.x === 0 && u.y === 0)) { u.x = u.tx; u.y = u.ty; }
        });
      }
    }
    // 죽은 유닛은 마지막 위치 유지
  }

  /* ---------- 밸런스 스케일: 목표 라운드 수에 맞춘 양측 피해 계수 ---------- */
  function refPartyHp(lv) {
    const heroHp = 104 + 9 * 12 + (lv - 1) * 18 + lv * 18; // 주인공(생명 절반 투자 가정)
    let base, grow;
    if (lv >= 22) { base = 333; grow = 38; }
    else if (lv >= 10) { base = 200; grow = 26; }
    else { base = 111; grow = 16.6; }
    const mercHp = base + (lv - 1) * grow;
    return (heroHp + TUNE.REF_MERCS * mercHp) * 1.12;
  }
  function refAllyDef(lv) { return 14 + lv * 2.1; }
  function bossPatternFactor(b) {
    if (!b || !b.patterns) return 1;
    let f = 1;
    for (const p of b.patterns) {
      if (p.kind === 'buff_self' || p.kind === 'summon') f += 0.10;
      else if (p.kind === 'aoe_self' || p.kind === 'cone') f += 0.28;
      else if (p.kind === 'aoe_target' || p.kind === 'dash' || p.kind === 'snipe' || p.kind === 'drain') f += 0.20;
      else if (p.kind === 'aoe_field' || p.kind === 'chain') f += 0.26;
    }
    return Math.max(1, f);
  }
  function computeScales(S) {
    const allies = S.units.filter(u => u.side === 'ally' && u.refType !== 'summon');
    const enemies = S.units.filter(u => u.side === 'enemy');
    if (!allies.length || !enemies.length) { S.scaleAlly = 1; S.scaleEnemy = 1; return; }
    const isBoss = !!(S.bossDef || S.kind === 'boss' || enemies.some(e => e.isBoss));
    const eLv = enemies.reduce((a, u) => a + (u.level || 1), 0) / enemies.length;
    const eHp = enemies.reduce((a, u) => a + (u.maxHp || 1), 0);
    const eDef = enemies.reduce((a, u) => a + (u.def || 0), 0) / enemies.length;
    const aLv = allies.reduce((a, u) => a + (u.level || 1), 0) / allies.length;
    const heroLv = Math.max.apply(null, allies.map(u => (u.refType === 'hero' ? u.level : 1)));
    const mitigE = 100 / (100 + eDef * 1.4);
    let allyRound = 0;
    for (const u of allies) allyRound += (u.atk || 10) * levelScale(u.level, eLv, u.refType === 'hero') * commandBonus(u, heroLv) * mitigE;
    allyRound = Math.max(1, allyRound);
    const targetRounds = isBoss ? clamp(TUNE.BOSS_ROUNDS_BASE + eLv * TUNE.BOSS_ROUNDS_PER_LV, 8, TUNE.BOSS_ROUNDS_MAX) : (enemies.length >= 5 ? 4.5 : TUNE.NORMAL_ROUNDS);
    S.targetRounds = targetRounds;
    S.scaleAlly = clamp((eHp / allyRound) / targetRounds * 1.0, 0.22, 16);

    // 적 피해: '적 레벨 기준 기준 파티'가 목표 손실률로 무너지도록 정규화 (플레이어 레벨 우위는 그대로 보호)
    let enemyRound = 0;
    for (const u of enemies) {
      const lvK = levelScale(u.level, u.level, false);
      let v = (u.atk || 5) * lvK;
      if (u.isBoss) v *= bossPatternFactor(u.boss);
      enemyRound += v;
    }
    enemyRound = Math.max(1, enemyRound * (100 / (100 + refAllyDef(eLv) * 1.4)));
    const refHp = refPartyHp(eLv);
    let se = refHp * TUNE.ENEMY_LOSS_TARGET / Math.max(1, enemyRound * targetRounds);
    S.scaleEnemy = clamp(se, 0.35, 30);
  }

  /* ---------- 시작 ---------- */
  B.start = function (opts) {
    const st = DS.g; if (!st) return { ok: false, msg: '게임 데이터가 없습니다.' };
    const hs = DS.heroStats(st);
    if (st.hero.hp <= 0) return { ok: false, msg: '주인공의 체력이 0입니다. 여관에서 회복하세요.' };
    const enc = opts.kind === 'encounter' ? (opts.encounter || null) : null;
    if (opts.kind === 'encounter' && !enc) return { ok: false, msg: '조우 정보가 없습니다.' };
    const nodeId = opts.nodeId || (enc && enc.nodeId) || st.node;
    const node = DS.NODE[nodeId];
    let title = '', sub = '', bossDef = null, bossId = null, huntIdx = null;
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
      region: node.region, mode: enc ? enc.mode : (node.region === 'joseon' && false ? 'sea' : null), encounter: enc,
      seed, rnd: mulberry(seed),
      t: 0, speed: st.settings.speed === 2 ? 2 : 1, auto: st.settings.autoBattle !== false,
      units: [], order: [], turnIdx: -1, round: 0, activeUid: null, pendingUid: null, waiting: false,
      targetUid: null, focusUid: null, menu: null,
      anim: null, waitUntil: 0, waitFn: null, finishing: false, finishAt: 0, endResult: null, done: false,
      fx: [], floats: [], fallen: [], banner: null,
      tactics: { volley: 0, fire: 0, charge: 0, rally: 0 }, tacticUses: 0, tacticSaved: 0,
      logs: [], msg: '', msgUntil: 0, scaleAlly: 1, scaleEnemy: 1, targetRounds: 4,
      initSoldiers: { ally: 0, enemy: 0 }, startHpSum: 0, startTroops: 0,
      startedAt: 0, sync: false, resolving: false, paused: false, inspect: null, state: 'prepare',
      sprMul: 1, policy: opts.policy || 'smart'
    };
    B.S = S; B.active = true; B.shake = 0; B.shakeT = 0; B.cam = null;

    // 아군
    const heroU = allyFromHero(st, hs);
    heroU.zone = 'front';
    S.units.push(heroU);
    const mercs = DS.activeMercs(st).slice(0, 11);
    for (const m of mercs) {
      const u = allyFromMerc(st, m);
      u.zone = (st.formation && st.formation[m.id] === 'back') ? 'back' : (u.role === 'melee' ? 'front' : 'back');
      S.units.push(u);
    }
    // 적군
    const enemies = [];
    if (opts.kind === 'boss' || (enc && bossDef)) {
      const b = bossDef, lv = b.lv;
      const bossUnit = enemyFromSpec({ name: b.name, kind: b.kind, lv, hp: b.hp, atk: b.atk, def: b.def, boss: b, color: b.color, size: 1.7, aspd: 0.8, move: 86, range: 52, phases: (b.phases || []).map(p => Object.assign({}, p, { used: false })), patterns: b.patterns.map(p => Object.assign({}, p)) });
      bossUnit.isBoss = true;
      enemies.push(bossUnit);
      const adds = [];
      for (const a of (b.adds || [])) for (let i = 0; i < a.count; i++) adds.push(a);
      const extra = Math.min(4, Math.floor(lv / 9));
      for (let i = 0; i < extra; i++) adds.push({ name: mobName(['bandit', 'soldier', 'pirate', 'ninja'][i % 4]), kind: ['bandit', 'soldier', 'pirate', 'ninja'][i % 4], hpMul: 0.34, atkMul: 0.55 });
      for (let i = 0; i < Math.min(adds.length, 8); i++) {
        const a = adds[i];
        const base = mobStats(a.kind, Math.max(1, lv - 2));
        enemies.push(enemyFromSpec({ name: a.name || mobName(a.kind), kind: a.kind, lv: Math.max(1, lv - 2), hp: Math.round(base.hp * (a.hpMul ? a.hpMul * 2.2 : 1)), atk: Math.round(base.atk * (a.atkMul ? a.atkMul * 1.5 : 1)), def: Math.round(base.def * 0.8), size: base.size * 0.9, range: base.range, aspd: base.aspd, move: base.move, magic: base.magic, add: true }));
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
    // 적 진형: 근접(탱커) 전열, 원거리/술법 후열, 보스는 전열 중앙
    const enFront = enemies.filter(e => e.role === 'melee' || e.isBoss);
    const enBack = enemies.filter(e => !(e.role === 'melee' || e.isBoss));
    enFront.forEach((e, i) => { e.zone = 'front'; e.col = i; });
    enBack.forEach((e, i) => { e.zone = 'back'; e.col = i; });
    // 전열이 비면 후열을 전열로 (아군 근접이 때릴 수 있게)
    if (!enFront.length) { enBack.forEach((e, i) => { e.zone = 'front'; e.col = i; }); }
    S.units.push(...enemies);
    for (const u of S.units) { u.col = u.col || 0; }
    computeScales(S);
    for (const u of S.units) S.startHpSum += (u.side === 'ally' ? u.maxHp : 0);
    S.initSoldiers.ally = sideSoldiers('ally');
    S.initSoldiers.enemy = sideSoldiers('enemy');
    S.startTroops = S.units.filter(u => u.side === 'ally').reduce((a, u) => a + (u.troops || 0), 0);

    if (B.headless) { S.state = 'play'; return { ok: true }; }
    // 레이아웃·배경 캐시
    document.body.classList.add('in-battle');
    DS.ui.showScreen('battle');
    B.resize(true);
    S.state = 'play';
    S.t = 0;
    log((bossDef ? bossDef.title + ' ' + bossDef.name + '이(가) 나타났다!' : (enc && !bossDef ? '조우! ' + title + ' — 길을 막아섰다!' : title + ' 출현!')));
    bsfx(opts.kind === 'boss' || bossDef ? 'boss' : 'open');
    updateHud(true);
    // 첫 라운드 시작
    startRound(true);
    nextTurn();
    return { ok: true };
  };

  /* ---------- 턴 순서 ---------- */
  function speedOf(u) {
    let s = (u.aspd || 0.85) * 10 + (u.level || 1) * 0.22;
    if (u.refType === 'hero') s += 2.4;
    if (u.isBoss) s += 1.6;
    if (u.kind === 'ninja' || u.cls === 'archer') s += 1.4;
    if (u.refType === 'summon') s += 0.6;
    if (u.buffs) for (const b of u.buffs) if (b.stat === 'speed') s *= (1 + b.val);
    s += rnd() * 1.5;
    return s;
  }
  function buildOrder() {
    const S = B.S;
    const arr = S.units.filter(u => u.alive).map(u => ({ uid: u.uid, s: speedOf(u) }));
    arr.sort((a, b) => b.s - a.s);
    return arr.map(x => x.uid);
  }
  function startRound(first) {
    const S = B.S; if (!S || S.done) return;
    S.round++;
    if (S.round > 1) {
      for (const u of S.units) {
        if (!u.alive) continue;
        u.defending = false;
        for (const k in u.skillCds) if (u.skillCds[k] > 0) u.skillCds[k]--;
        if (u.stun > 0) u.stun--;
        if (u.buffs && u.buffs.length) { for (const b of u.buffs) b.rounds--; u.buffs = u.buffs.filter(b => b.rounds > 0); }
        if (u.refType !== 'summon') u.mp = Math.min(u.maxMp, u.mp + 6);
      }
      for (const k in S.tactics) if (S.tactics[k] > 0) S.tactics[k]--;
      // 화상 지속 피해
      for (const u of S.units.slice()) {
        if (!u.alive || !(u.burn > 0)) continue;
        u.burn--;
        const dmg = Math.max(1, Math.round(u.maxHp * 0.045));
        applyRawDamage(u, dmg, null, { burn: true, tag: '화상', noCrit: true });
        if (B.S && !B.S.sync) { const idx = u.side === 'enemy' ? 0 : 1; spawnBurnFx(u, idx); }
      }
      // 소환체 수명
      for (const u of S.units.slice()) {
        if (u.refType === 'summon' && u.alive) { u.life--; if (u.life <= 0) { expireSummon(u); } }
      }
    }
    checkEnd();
    if (S.endResult || S.done) return;
    S.order = buildOrder();
    S.turnIdx = -1;
    layoutUnits(true);
    if (!S.sync) log('— ' + S.round + '라운드 —');
  }
  function expireSummon(u) {
    u.alive = false; u.hp = 0;
    pushFloat(u.x, u.y - (u.H || 60) - 6, '소멸', '#c8b2ff', { size: 12 });
  }
  function nextTurn() {
    const S = B.S; if (!S || S.done || S.endResult) return;
    if (checkEnd()) { if (!S.sync) scheduleFinish(); return; }
    S.menu = null; S.waiting = false; S.pendingUid = null;
    let guard = 0;
    while (guard++ < 400) {
      if (!S.order || S.order.length === 0 || S.turnIdx >= S.order.length - 1) {
        startRound(false);
        if (S.endResult || S.done) { if (!S.sync) scheduleFinish(); return; }
      }
      S.turnIdx++;
      const u = S.order[S.turnIdx] ? byUid(S.order[S.turnIdx]) : null;
      if (u && u.alive) { S.activeUid = u.uid; beginUnitTurn(u); return; }
    }
  }
  function beginUnitTurn(u) {
    const S = B.S;
    S.activeUid = u.uid;
    ensureTarget(u);
    const needsInput = u.side === 'ally' && u.refType !== 'summon' && u.stun <= 0 && !S.auto && !S.sync;
    if (needsInput) {
      S.waiting = true; S.state = 'input';
      updateHud(true);
      return;
    }
    // AI(적·소환체·자동 아군·기절·즉시결산)
    S.pendingUid = u.uid;
    if (S.sync) return;
    S.waitUntil = S.t + (u.stun > 0 ? 0.42 : (u.side === 'enemy' ? 0.36 : 0.24)); S.waitFn = () => {
      const uid = S.pendingUid; S.pendingUid = null; S.waitFn = null;
      const x = byUid(uid); if (!x || !x.alive || S.done || S.endResult) { if (!S.done && !S.endResult) nextTurn(); return; }
      S.activeUid = x.uid; aiAct(x);
    };
  }
  function scheduleFinish() {
    const S = B.S; if (!S || S.finishing) return;
    S.finishing = true; S.finishAt = S.t + (S.sync ? 0 : 0.75); S.pendingUid = null; S.waitUntil = 0; S.waitFn = null;
    if (S.sync) finish();
  }

  /* ---------- 대상 판정 ---------- */
  function isRangedRole(u) { return u.role === 'archer' || u.role === 'caster'; }
  function frontZone(side) { return B.S.units.some(u => u.side === side && u.alive && u.zone === 'front' && u.refType !== 'summon'); }
  function validTargets(u) {
    const S = B.S, foe = u.side === 'ally' ? 'enemy' : 'ally';
    const all = S.units.filter(t => t.side === foe && t.alive);
    if (!all.length) return [];
    if (u.isBoss || isRangedRole(u)) return all;
    // 근접: 상대 전열이 살아 있으면 전열만, 전열이 전멸했으면 후열까지
    const front = all.filter(t => t.zone === 'front' || t.refType === 'summon');
    if (front.length) return front;
    return all;
  }
  function targetScore(u, t) {
    let sc = 0;
    const cm = (COUNTER[u.role] && COUNTER[u.role][t.role]) || 1;
    sc += (cm - 1) * 60;
    const ratio = t.hp / Math.max(1, t.maxHp);
    sc += (1 - ratio) * 42;                       // 약한 적 마무리
    sc -= (t.isBoss ? 25 : 0);                    // 보스보다는 졸개부터
    sc += (t.zone === 'front' ? 12 : 0);
    if (t.cls === 'healer') sc += 16;
    sc += rnd() * 8;
    return sc;
  }
  function bestTarget(u) {
    const list = validTargets(u); if (!list.length) return null;
    let best = null, bs = -1e9;
    for (const t of list) { const s = targetScore(u, t); if (s > bs) { bs = s; best = t; } }
    return best;
  }
  function ensureTarget(u) {
    const S = B.S; if (!S) return;
    if (u.side !== 'ally' || u.refType === 'summon') return;
    let t = S.targetUid ? byUid(S.targetUid) : null;
    const list = validTargets(u);
    if (!t || !t.alive || t.side !== 'enemy' || list.indexOf(t) < 0) {
      t = bestTarget(u);
      S.targetUid = t ? t.uid : null;
    }
  }
  function cycleTarget() {
    const S = B.S; const u = byUid(S.activeUid); if (!u || u.side !== 'ally') return;
    const list = validTargets(u); if (!list.length) return;
    let i = list.findIndex(t => t.uid === S.targetUid);
    i = (i + 1) % list.length;
    S.targetUid = list[i].uid;
    pushFloat(list[i].x, list[i].y - list[i].H - 10, '🎯 대상', '#ffd166', { size: 12 });
    bsfx('click');
    updateHud(true);
  }

  /* ---------- 피해·회복 ---------- */
  function buffVal(u, stat) { let v = 0; if (!u || !u.buffs) return 0; for (const b of u.buffs) if (b.stat === stat) v += b.val; return v; }
  function addBuff(u, stat, val, rounds) {
    u.buffs = u.buffs.filter(b => !(b.stat === stat && Math.abs(b.val - val) < 0.001));
    u.buffs.push({ stat, val, rounds });
  }
  function pushFloat(x, y, text, color, opts) {
    const S = B.S; if (!S || S.sync) return;
    opts = opts || {};
    const delay = opts.delay != null ? opts.delay : 0;
    S.floats.push({ x, y, text: String(text), color: color || '#fff', t: 0, delay, dur: opts.crit ? 1.2 : 0.95, size: opts.size || 15, crit: !!opts.crit, tag: opts.tag || '' });
    if (S.floats.length > 60) S.floats.splice(0, S.floats.length - 60);
  }
  function unitFloat(u, text, color, opts) { if (!u) return; pushFloat(u.x + (vr() - 0.5) * 14, u.y - (u.H || 70) - 8, text, color, opts); }
  function log(text) {
    const S = B.S; if (!S) return;
    S.msg = text; S.logs.unshift(text); if (S.logs.length > 10) S.logs.length = 10;
    if (!S.sync && B.active) updateHud(true);
  }
  function shake(mag, dur) { B.shake = Math.max(B.shake || 0, mag); B.shakeT = Math.max(B.shakeT || 0, dur || 0.16); }
  function camPunch(z, dur, x, y) { if (!B.S || B.S.sync) return; B.cam = { z: z == null ? 0.03 : z, dur: dur || 0.28, t: 0, x: x == null ? B.cw / 2 : x, y: y == null ? B.ch / 2 : y }; }

  // 순수 피해량 계산 (상성·레벨·지휘·방어·마법 관통·버프)
  function calcDamage(src, tgt, mult, opts) {
    opts = opts || {};
    const S = B.S;
    let atk = (src.atk || 10) * (mult || 1);
    atk *= (1 + buffVal(src, 'atk'));
    if (src.defending) atk *= 1;
    const lvK = levelScale(src.level, tgt.level, src.refType === 'hero');
    const hero = S.units.find(u => u.refType === 'hero' && u.alive);
    const cmdK = commandBonus(src, hero ? hero.level : src.level);
    const defRaw = Math.max(0, (tgt.def || 0) * (1 + buffVal(tgt, 'def')) * (opts.magic || src.magic ? 0.35 : 1));
    const mitig = 100 / (100 + defRaw * 1.4);
    const counterK = (opts.noCounter || !src.role || !tgt.role) ? 1 : (COUNTER[src.role][tgt.role] || 1);
    const scl = src.side === 'ally' ? S.scaleAlly : S.scaleEnemy;
    let dmg = atk * lvK * cmdK * mitig * counterK * (scl || 1) * (0.93 + rnd() * 0.14);
    // 방어 자세
    let ped = 0;
    if (tgt.defending) { ped += dmg * TUNE.DEFEND_DR; dmg *= (1 - TUNE.DEFEND_DR); }
    // 함성 등 피해 감소 버프
    const dr = buffVal(tgt, 'dmgred');
    if (dr < 0) { const before = dmg; dmg *= Math.max(0.3, 1 + dr); if (src.side === 'enemy' && !opts.burn) S.tacticSaved += Math.max(0, before - dmg); }
    if (src.side === 'ally' && ped > 0) S.tacticSaved += ped;
    // 치명타
    let crit = false;
    if (src.side === 'ally' && !opts.noCrit) {
      const cc = TUNE.CRIT_BASE + (src.refType === 'hero' ? TUNE.CRIT_HERO : 0) + (counterK > 1.1 ? TUNE.CRIT_ADV : 0);
      if (rnd() < cc) { crit = true; dmg *= TUNE.CRIT_MULT; }
    } else if (src.side === 'enemy' && !opts.noCrit && src.isBoss) {
      if (rnd() < 0.08) { crit = true; dmg *= 1.35; }
    }
    let v = Math.round(dmg);
    const cap = dmgCap(tgt);
    if (v > cap) v = cap; if (v < 1) v = 1;
    return { dmg: v, crit, counterK, tag: crit ? '' : (counterK > 1.1 ? '상성▲' : (counterK < 0.9 ? '약점▼' : '')) };
  }
  function applyRawDamage(tgt, dmg, src, opts) {
    opts = opts || {};
    const S = B.S; if (!S || !tgt || !tgt.alive) return 0;
    tgt.hp -= dmg; tgt.hitFrom = S.t + PEND; tgt.hitT = 0.24;
    syncSoldiers(tgt);
    // 사기 감소
    let ml = (dmg / Math.max(1, tgt.maxHp)) * 100 * TUNE.MORALE_HIT + (opts.burn ? 1.5 : 2.2);
    if (opts.magic || opts.ranged) ml *= 0.8;
    if (tgt.isCommander) ml *= 0.5;
    if (tgt.defending) ml *= 0.6;
    if (tgt.side === 'ally') ml *= 0.8; else ml *= 0.9;
    tgt.morale = Math.max(0, (tgt.morale || 100) - ml);
    if (tgt.hp <= 0) { killUnit(tgt, src, opts); }
    else if (tgt.morale <= 0 && !tgt.isBoss) routUnit(tgt, src);
    else if (tgt.isBoss) checkPhases(tgt);
    return dmg;
  }
  function damageUnit(tgt, src, mult, opts) {
    opts = opts || {};
    const S = B.S; if (!S || !tgt || !tgt.alive) return 0;
    const r = calcDamage(src, tgt, mult, opts);
    const dmg = applyRawDamage(tgt, r.dmg, src, opts);
    // 숫자 팝업 (타격 시점에 등장하도록 PEND 지연)
    const col = r.crit ? '#ffd166' : (r.counterK > 1.1 ? '#ffd27a' : (tgt.side === 'ally' ? '#ffb1a1' : '#fff0c8'));
    pushFloat(tgt.x + (vr() - 0.5) * 16, tgt.y - (tgt.H || 70) - 4, r.crit ? dmg + '!' : String(dmg), col, { size: r.crit ? 22 : (tgt.isBoss ? 19 : 16), crit: r.crit, tag: r.crit ? ((r.counterK > 1.1 ? '상성▲ · ' : '') + '치명타') : r.tag, delay: PEND });
    if (r.crit) { addFx({ type: 'ring', x: tgt.x, y: tgt.y - (tgt.H || 70) * 0.42, r: 34, color: '#ffd166', dur: 0.34, delay: PEND }); shake(3.2, 0.14); camPunch(0.022, 0.2); }
    addFx({ type: 'hit', x: tgt.x, y: tgt.y - (tgt.H || 70) * 0.42, dur: 0.24, color: opts.magic ? '#9fdcff' : '#ffe0a6', delay: PEND });
    return dmg;
  }
  function healUnit(tgt, amount) {
    const S = B.S; if (!S || !tgt || !tgt.alive) return 0;
    const before = tgt.hp;
    tgt.hp = Math.min(tgt.maxHp, tgt.hp + Math.round(amount));
    syncSoldiers(tgt);
    const healed = tgt.hp - before;
    if (healed > 0) { pushFloat(tgt.x, tgt.y - (tgt.H || 70) - 6, '+' + healed, '#9ff0b8', { size: 17, delay: PEND }); addFx({ type: 'heal', x: tgt.x, y: tgt.y, dur: 0.6, delay: PEND }); }
    return healed;
  }
  function reviveUnit(tgt, ratio) {
    if (!tgt || tgt.alive || tgt.routed) return 0;
    const S = B.S;
    tgt.alive = true; tgt.hp = Math.max(1, Math.round(tgt.maxHp * ratio)); tgt.morale = Math.max(tgt.morale || 0, 55);
    syncSoldiers(tgt);
    pushFloat(tgt.x, tgt.y - (tgt.H || 70) - 8, '부활!', '#ffe38a', { size: 17 });
    addFx({ type: 'ring', x: tgt.x, y: tgt.y - 4, r: 40, color: '#ffe38a', dur: 0.5 });
    // 전사 목록에서 제거하고 다시 순서에 합류
    S.fallen = S.fallen.filter(f => f.uid !== tgt.uid);
    layoutUnits(false);
    return tgt.hp;
  }
  function killUnit(t, src, opts) {
    const S = B.S; if (!t || !t.alive) return;
    t.hp = 0; t.alive = false; t.morale = 0; t.defending = false;
    syncSoldiers(t);
    S.fallen.push({ uid: t.uid, x: t.x, y: t.y, H: t.H || 70, dir: t.side === 'enemy' ? -1 : 1, src: spriteFor(t), t: 0, dur: 1.4, side: t.side });
    addFx({ type: 'ring', x: t.x, y: t.y - 3, r: 40, color: t.side === 'ally' ? '#ff8f7a' : '#ffe6a8', dur: 0.5 });
    if (t.side === 'ally' && !S.sync) log(t.name + '이(가) 쓰러졌다!');
    if (t.isBoss) {
      log(t.name + ' 격파!');
      shake(6.5, 0.28); camPunch(0.06, 0.5); bsfx('win');
      for (const e of S.units) if (e.side === 'enemy' && e.alive && !e.isBoss) { e.morale = Math.max(0, e.morale - 55); if (e.morale <= 0) routUnit(e, src); }
    }
    if (t.isCommander) {
      for (const o of S.units) if (o.side === 'ally' && o.alive && o !== t && o.refType !== 'summon') { o.morale = Math.max(0, o.morale - 20); if (o.morale <= 0) routUnit(o, src); }
    }
    if (B.S && B.S === S) layoutUnits(false);
  }
  function routUnit(t, src) {
    const S = B.S; if (!t || !t.alive || t.routed || t.isBoss) return;
    t.routed = true; t.alive = false; t.hp = Math.max(1, t.hp); t.morale = 0;
    syncSoldiers(t);
    S.fallen.push({ uid: t.uid, x: t.x, y: t.y, H: t.H || 70, dir: t.side === 'ally' ? -1 : 1, src: spriteFor(t), t: 0, dur: 1.0, side: t.side, flee: true });
    pushFloat(t.x, t.y - (t.H || 70) - 8, '패주!', t.side === 'ally' ? '#ffb1a1' : '#ffe27a', { size: 17 });
    log(t.name + (t.side === 'ally' ? ' 부대 패주!' : ' 무리 패주!'));
    bsfx('flee');
    if (B.S && B.S === S) layoutUnits(false);
  }
  function checkPhases(boss) {
    const S = B.S; if (!boss.phases || !boss.phases.length || S.sync) return;
    for (const ph of boss.phases) {
      if (!ph.used && boss.hp > 0 && boss.hp / boss.maxHp <= ph.at) {
        ph.used = true;
        for (const k in (ph.buff || {})) addBuff(boss, k, ph.buff[k], 99);
        log(ph.msg || (boss.name + '이(가) 격노한다!'));
        S.banner = { text: ph.msg || (boss.name + ' 격노!'), icon: '🔥', color: '#ff9a7a', t: 0, dur: 1.6 };
        addFx({ type: 'ring', x: boss.x, y: boss.y - 4, r: 120, color: '#ff9a7a', dur: 0.8 });
        shake(4, 0.2);
      }
    }
  }
  function checkEnd() {
    const S = B.S; if (!S || S.done) return true;
    if (S.endResult) return true;
    const a = S.units.filter(u => u.side === 'ally' && u.alive && u.refType !== 'summon').length;
    const e = S.units.filter(u => u.side === 'enemy' && u.alive).length;
    if (e === 0) { S.endResult = { win: true, retreat: false }; return true; }
    if (a === 0) { S.endResult = { win: false, retreat: false }; return true; }
    return false;
  }

  /* ---------- 스킬 데이터 → 턴제 해석 ---------- */
  function skillCdTurns(sk) { return sk.cd >= 20 ? 5 : sk.cd >= 12 ? 4 : sk.cd >= 8 ? 3 : 2; }
  function skillReady(u, sid) {
    const sk = DS.SKILLS[sid]; if (!sk) return { ok: false, why: '없음' };
    if ((u.skillCds[sid] || 0) > 0) return { ok: false, why: (u.skillCds[sid]) + '턴 후' };
    if (u.mp < sk.mp) return { ok: false, why: '마력 부족' };
    return { ok: true };
  }
  function skillKindLabel(sk) {
    if (sk.kind === 'heal' || sk.kind === 'heal_aoe') return '치유';
    if (sk.kind === 'revive') return '부활';
    if (sk.kind === 'buff_self' || sk.kind === 'buff_party') return '강화';
    if (sk.kind === 'debuff_enemy') return '약화';
    if (sk.kind === 'taunt') return '도발';
    if (sk.kind === 'summon' || sk.kind === 'summon_aoe') return '소환';
    if (sk.kind === 'aoe_self' || sk.kind === 'aoe_target' || sk.kind === 'line' || sk.kind === 'dash_aoe') return '광역';
    return '단일';
  }
  B.skillInfo = function (sid, u) {
    const sk = DS.SKILLS[sid]; if (!sk) return null;
    const cd = skillCdTurns(sk);
    const st = u ? skillReady(u, sid) : { ok: true };
    return { sk, cdTurns: cd, kindLabel: skillKindLabel(sk), ready: st.ok, why: st.why || '' };
  };

  /* ---------- 행동: 공격 ---------- */
  function actAttack(u, targetUid) {
    const S = B.S;
    let t = targetUid ? byUid(targetUid) : null;
    const list = validTargets(u);
    if (!list.length) return { ok: false, msg: '공격할 대상이 없습니다.' };
    if (!t || !t.alive || list.indexOf(t) < 0) t = u.side === 'ally' ? (byUid(S.targetUid) && list.indexOf(byUid(S.targetUid)) >= 0 ? byUid(S.targetUid) : bestTarget(u)) : bestTarget(u);
    if (!t) return { ok: false, msg: '공격할 대상이 없습니다.' };
    if (u.side === 'ally') S.targetUid = t.uid;
    const ranged = isRangedRole(u);
    const fxKind = roleFx(u);
    PEND = ranged ? 0.34 : 0.36;
    const dmg = damageUnit(t, u, 1.0, {});
    PEND = 0;
    return {
      ok: true, msg: u.name + ' → ' + t.name + ' 공격 (-' + dmg + ')',
      anim: {
        type: 'attack', actorUid: u.uid, targetUid: t.uid, fxKind, ranged,
        dur: ranged ? 0.78 : 0.86, impactAt: ranged ? 0.34 : 0.36, impactDone: false,
        startT: S.t, actor: u, target: t
      }
    };
  }
  function roleFx(u) {
    if (!u) return 'slash';
    if (u.cls === 'healer') return 'orb';
    if (u.atkKind === 'magic') return u.cls === 'scholar' ? 'talisman' : (u.cls === 'summoner' ? 'spirit' : 'orb');
    if (u.cls === 'archer' || u.weaponClass === 'bow') return 'arrow';
    if (u.cls === 'merchant') return 'coin';
    if (u.cls === 'spear' || u.weaponClass === 'spear') return 'thrust';
    if (u.cls === 'shield' || u.weaponClass === 'shield') return 'shield';
    if (u.cls === 'porter' || u.weaponClass === 'pack') return 'blunt';
    if (u.isBoss) return 'smash';
    return 'slash';
  }
  B.roleFx = roleFx;

  /* ---------- 행동: 스킬 ---------- */
  function actSkill(u, sid) {
    const S = B.S; const sk = DS.SKILLS[sid];
    if (!sk || !u.skills.includes(sid)) return { ok: false, msg: '쓸 수 없는 스킬입니다.' };
    const rd = skillReady(u, sid);
    if (!rd.ok) return { ok: false, msg: sk.name + ' — ' + rd.why };
    const isMagic = !!sk.magic;
    const targets = [];
    const dmgMult = sk.power || 1;
    let healedInfo = '', did = false;
    const anim = { type: 'skill', actorUid: u.uid, skillId: sid, kind: sk.kind, dur: 1.05, impactAt: 0.42, impactDone: false, startT: S.t, actor: u, targets: [], color: '#ffe6a1' };
    PEND = 0.42;
    if (sk.kind === 'strike') {
      const list = validTargets(u); let t = byUid(S.targetUid);
      if (sk.range >= 120) { if (!t || !t.alive || t.side === u.side) t = bestTarget(u); }
      else if (!t || !t.alive || list.indexOf(t) < 0) t = bestTarget(u);
      if (!t) return { ok: false, msg: '대상이 없습니다.' };
      const d = damageUnit(t, u, dmgMult, { magic: isMagic, fx: sid });
      targets.push(t); anim.targets.push(t.uid); anim.color = isMagic ? '#9fdcff' : '#ffcf7a';
      if (sk.stun && t.alive) { t.stun = Math.max(t.stun, 1); pushFloat(t.x, t.y - t.H - 26, '기절', '#ffe38a', { size: 12 }); }
      healedInfo = t.name + ' -' + d; did = true;
    } else if (sk.kind === 'aoe_self' || sk.kind === 'line') {
      const foes = u.side === 'ally' ? alive('enemy') : alive('ally');
      let list = foes.filter(t => t.zone !== 'back' || !frontZone(t.side));
      if (!list.length) list = foes;
      if (sk.kind === 'line') list = list.slice(0, 4);
      if (sk.kind === 'aoe_self') list = list.slice(0, 4);
      if (!list.length) return { ok: false, msg: '대상이 없습니다.' };
      let sum = 0;
      for (const t of list) { sum += damageUnit(t, u, dmgMult, { magic: isMagic, fx: sid }); targets.push(t); anim.targets.push(t.uid); }
      anim.color = isMagic ? '#9fdcff' : '#ffb36b';
      healedInfo = list.length + '명에게 -' + sum; did = true;
    } else if (sk.kind === 'aoe_target' || sk.kind === 'dash_aoe') {
      const list = validTargets(u); let t = byUid(S.targetUid);
      if (!t || !t.alive || list.indexOf(t) < 0) t = bestTarget(u);
      if (!t) return { ok: false, msg: '대상이 없습니다.' };
      const tset = [t];
      const foes = alive(t.side);
      // 같은 열(전열/후열) 인접 최대 2명 추가
      for (const o of foes) { if (tset.length >= (sk.kind === 'dash_aoe' ? 3 : 2)) break; if (o !== t && o.zone === t.zone) tset.push(o); }
      if (sk.kind === 'dash_aoe' && foes.length > tset.length) { const far = foes.find(o => tset.indexOf(o) < 0); if (far) tset.push(far); }
      let sum = 0;
      for (const o of tset) { sum += damageUnit(o, u, dmgMult * 0.85, { magic: isMagic, fx: sid }); targets.push(o); anim.targets.push(o.uid); }
      if (sk.slow && t.alive) addBuff(t, 'speed', -0.3, 2);
      if (sk.root && t.alive) { t.stun = Math.max(t.stun, 1); }
      anim.color = isMagic ? '#9fdcff' : '#ffb36b';
      healedInfo = tset.length + '명에게 -' + sum; did = true;
    } else if (sk.kind === 'heal') {
      const allies = alive('ally').filter(a => a.refType !== 'summon');
      let t = allies.filter(a => a.hp < a.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] || u;
      const amt = Math.round(t.maxHp * (sk.power || 0.25) + (sk.flat || 30) + u.atk * 0.6);
      const h = healUnit(t, amt); targets.push(t); anim.targets.push(t.uid); anim.color = '#8ff0c0';
      healedInfo = t.name + ' +' + h; did = true;
    } else if (sk.kind === 'heal_aoe') {
      const allies = alive('ally').filter(a => a.refType !== 'summon');
      let sum = 0;
      for (const a of allies) { const amt = Math.round(a.maxHp * (sk.power || 0.15) + (sk.flat || 20) + u.atk * 0.4); sum += healUnit(a, amt); targets.push(a); anim.targets.push(a.uid); }
      anim.color = '#8ff0c0'; healedInfo = '아군 ' + allies.length + '명 +' + sum; did = true;
    } else if (sk.kind === 'revive') {
      const dead = S.units.find(a => a.side === 'ally' && !a.alive && !a.routed && a.refType === 'merc' && a.hp <= 0) || S.units.find(a => a.side === 'ally' && !a.alive && !a.routed && a.hp <= 0);
      if (!dead) return { ok: false, msg: '되살릴 아군이 없습니다.' };
      reviveUnit(dead, sk.power || 0.45); targets.push(dead); anim.targets.push(dead.uid); anim.color = '#ffe38a';
      healedInfo = dead.name + ' 부활!'; did = true;
    } else if (sk.kind === 'buff_self' || sk.kind === 'taunt') {
      const allies = alive('ally').filter(a => a.refType !== 'summon');
      const recipients = allies.filter(a => a === u || Math.abs(a.x - u.x) < 140).slice(0, 4);
      for (const a of (recipients.length ? recipients : [u])) { for (const k in (sk.buff || {})) addBuff(a, k, sk.buff[k], 2); targets.push(a); anim.targets.push(a.uid); }
      if (sk.kind === 'taunt') { for (const e of alive('enemy')) { if (!e.isBoss) e.taunted = u.uid; } }
      anim.color = '#ffd166'; healedInfo = '방어 강화 (' + recipients.length + '명)'; did = true;
    } else if (sk.kind === 'buff_party') {
      for (const a of alive('ally')) { for (const k in (sk.buff || {})) addBuff(a, k, sk.buff[k], 2); targets.push(a); anim.targets.push(a.uid); a.morale = Math.min(100, (a.morale || 100) + 10); }
      anim.color = '#ffd166'; healedInfo = '아군 전체 강화'; did = true;
    } else if (sk.kind === 'debuff_enemy') {
      for (const e of alive('enemy')) { for (const k in (sk.debuff || {})) addBuff(e, k, sk.debuff[k], 2); targets.push(e); anim.targets.push(e.uid); }
      anim.color = '#c7a4ff'; healedInfo = '적 전체 약화'; did = true;
    } else if (sk.kind === 'summon' || sk.kind === 'summon_aoe') {
      const cnt = alive('ally').filter(a => a.refType === 'summon').length;
      if (cnt >= 2) return { ok: false, msg: '영체는 최대 2기까지 부릴 수 있습니다.' };
      const sm = makeSummon(u, sk.power, sk.kind === 'summon_aoe' ? 2 : 3);
      sm.zone = 'back'; sm.col = 9;
      S.units.push(sm); targets.push(sm); anim.targets.push(sm.uid); anim.color = '#c8a2ff';
      layoutUnits(false);
      if (sk.kind === 'summon_aoe') {
        const list = alive('enemy').filter(t => t.zone === 'front').slice(0, 3);
        for (const t of (list.length ? list : alive('enemy').slice(0, 2))) { damageUnit(t, u, 0.8, { magic: true, fx: sid }); targets.push(t); anim.targets.push(t.uid); }
      }
      healedInfo = '영체 소환!'; did = true;
    }
    PEND = 0;
    if (!did) return { ok: false, msg: '효과가 없습니다.' };
    // 재사용 대기 · 마력 소모
    u.mp = Math.max(0, u.mp - sk.mp);
    u.skillCds[sid] = skillCdTurns(sk) + 1; // 이번 라운드 시작에 1 감소하므로 실질 cdTurns
    if (S.turnIdx >= 0) { /* 현재 턴 종료 후 다음 라운드에 감소 */ }
    S.banner = { text: sk.name + '!', icon: isMagic ? '✨' : '⚔', color: anim.color, t: 0, dur: 1.1 };
    bsfx('skill');
    return { ok: true, msg: u.name + ' ' + sk.name + ' — ' + healedInfo, anim };
  }

  /* ---------- 행동: 방어 · 회복약 · 대기 ---------- */
  function actDefend(u) {
    const S = B.S;
    u.defending = true;
    u.morale = Math.min(100, (u.morale || 100) + TUNE.DEFEND_MORALE);
    u.mp = Math.min(u.maxMp, u.mp + TUNE.DEFEND_MP);
    addBuff(u, 'dmgred', -0.10, 1);
    pushFloat(u.x, u.y - (u.H || 70) - 8, '🛡 방어', '#9fd8ff', { size: 15 });
    addFx({ type: 'ring', x: u.x, y: u.y - 3, r: 44, color: '#7fc8ff', dur: 0.6 });
    return { ok: true, msg: u.name + ' 방어 자세 — 다음 차례까지 피해 절반 · 사기·마력 회복', anim: { type: 'defend', actorUid: u.uid, dur: 0.55, impactAt: 0.05, impactDone: true, startT: S.t, actor: u } };
  }
  function actPotion(u) {
    const S = B.S, st = DS.g; if (!st) return { ok: false, msg: '데이터 없음' };
    const order = ['p_heal_s', 'p_heal_m', 'p_heal_l', 'p_mp'];
    let pid = null;
    for (const id of order) { if ((st.inv.potions[id] || 0) > 0) { const p = DS.POTIONS[id]; if (p.kind === 'mp' && u.mp >= u.maxMp) continue; pid = id; break; } }
    if (!pid) return { ok: false, msg: '쓸 수 있는 회복약이 없습니다.' };
    const p = DS.POTIONS[pid];
    let t;
    if (p.kind === 'mp') t = u;
    else {
      const cands = alive('ally').filter(a => a.refType !== 'summon' && a.hp < a.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
      t = cands[0] || u;
    }
    st.inv.potions[pid]--;
    PEND = 0.2;
    if (p.kind === 'mp') { t.mp = Math.min(t.maxMp, t.mp + p.value); pushFloat(t.x, t.y - (t.H || 70) - 6, '+' + p.value + ' MP', '#9fdcff', { size: 15, delay: PEND }); }
    else healUnit(t, p.value);
    PEND = 0;
    addFx({ type: 'heal', x: t.x, y: t.y, dur: 0.6 });
    return { ok: true, msg: u.name + ' → ' + t.name + ' ' + p.name + ' 사용', anim: { type: 'potion', actorUid: u.uid, targetUid: t.uid, dur: 0.55, impactAt: 0.2, impactDone: true, startT: S.t, actor: u, target: t } };
  }
  function actWait(u) {
    u.mp = Math.min(u.maxMp, u.mp + 10);
    return { ok: true, msg: u.name + ' 대기 — 마력 +10', anim: { type: 'defend', actorUid: u.uid, dur: 0.4, impactAt: 0.05, impactDone: true, startT: B.S.t, actor: u } };
  }

  /* ---------- 행동: 전술 4종 (턴 쿨다운) ---------- */
  function tacticReady(id) { const S = B.S; return S && (S.tactics[id] || 0) <= 0; }
  function actTactic(u, id) {
    const S = B.S; const T = TUNE.TACTIC[id];
    if (!T) return { ok: false, msg: '알 수 없는 전술' };
    if (!tacticReady(id)) return { ok: false, msg: T.name + ' 재사용까지 ' + S.tactics[id] + '라운드' };
    const allies = S.units.filter(a => a.side === 'ally' && a.alive && a.refType !== 'summon');
    const foes = alive('enemy');
    if (!allies.length || !foes.length) return { ok: false, msg: '전술을 쓸 대상이 없습니다.' };
    const anim = { type: 'tactic', tacticId: id, actorUid: u.uid, targets: [], dur: 1.3, impactAt: 0.45, impactDone: false, startT: S.t, actor: u, color: T.color };
    let summary = '';
    PEND = 0.45;
    if (id === 'volley') {
      const shooters = allies.filter(a => isRangedRole(a));
      const front = foes.filter(t => t.zone === 'front'); const pool = front.length ? front : foes;
      if (shooters.length) {
        let sum = 0, cnt = 0;
        for (const s of shooters) {
          const ts = pool.slice(0, Math.min(pool.length, 2));
          for (const t of ts) { sum += damageUnit(t, s, 0.9, { noCrit: false, ranged: true }); cnt++; anim.targets.push(t.uid); }
        }
        anim.shots = shooters.length;
        summary = '궁병·술사 ' + shooters.length + '명 일제사격 (' + cnt + '발 · -' + sum + ')';
      } else {
        let sum = 0;
        for (const s of allies) { const t = pool[0]; if (!t || !t.alive) break; sum += damageUnit(t, s, 0.55, { ranged: true }); anim.targets.push(t.uid); }
        summary = '전원 투석 사격 (-' + sum + ')';
      }
      for (const a of allies) a.morale = Math.min(100, (a.morale || 100) + 6);
    } else if (id === 'fire') {
      const front = foes.filter(t => t.zone === 'front'); const list = (front.length ? front : foes).slice(0, 5);
      let sum = 0;
      for (const t of list) {
        sum += damageUnit(t, u, 0.7, { magic: true, noCounter: true });
        if (t.alive) { t.burn = Math.max(t.burn || 0, 3); anim.targets.push(t.uid); }
        addFx({ type: 'fire', x: t.x, y: t.y - 6, dur: 0.9 });
      }
      summary = '화공 — ' + list.length + '명 화염(-' + sum + ') · 3라운드 화상';
    } else if (id === 'charge') {
      const melee = allies.filter(a => !isRangedRole(a));
      const pool = foes.filter(t => t.zone === 'front'); const tg = pool.length ? pool : foes;
      const chargers = melee.length ? melee : allies;
      let sum = 0;
      chargers.forEach((s, i) => {
        const t = tg[i % tg.length]; if (!t || !t.alive) return;
        sum += damageUnit(t, s, 1.25, {});
        if (t.alive) addBuff(t, 'def', -0.20, 2);
        anim.targets.push(t.uid);
        addFx({ type: 'dust', x: s.x, y: s.y, dur: 0.5 });
      });
      for (const a of allies) a.morale = Math.min(100, (a.morale || 100) + 8);
      summary = '돌격 — 근접 ' + chargers.length + '명 강타(-' + sum + ') · 적 방어 약화';
    } else if (id === 'rally') {
      let healSum = 0;
      for (const a of allies) {
        addBuff(a, 'atk', 0.25, 2); addBuff(a, 'dmgred', -0.15, 2);
        a.morale = Math.min(100, (a.morale || 100) + 28);
        healSum += healUnit(a, Math.round(a.maxHp * 0.06 + 12));
        anim.targets.push(a.uid);
      }
      summary = '함성 — 아군 공격 +25% · 사기 회복' + (healSum > 0 ? ' · +' + healSum : '');
    }
    PEND = 0;
    S.tactics[id] = T.cd + 1; // 라운드 시작에 1 감소 → 실질 T.cd 라운드
    S.tacticUses++;
    S.banner = { text: T.name + ' 발동!', icon: T.icon, color: T.color, t: 0, dur: 1.5 };
    bsfx('skill');
    if (u.side === 'ally') { ensureTarget(u); }
    return { ok: true, msg: u.name + ' 전술 ' + T.name + ' — ' + summary, anim };
  }

  /* ---------- 보스 패턴 ---------- */
  function bossTurn(b) {
    const S = B.S;
    const pats = b.patterns || [];
    let chosen = null;
    const startIdx = ((b.patIdx || 0) % Math.max(1, pats.length));
    for (let i = 0; i < pats.length; i++) {
      const idx = (startIdx + i) % pats.length;
      const p = pats[idx];
      if (!p) continue;
      if (p.kind === 'summon' && S.units.filter(e => e.side === 'enemy' && e.alive && e.summoned).length >= 3) continue;
      if (p.kind === 'buff_self' && b.buffs.some(bf => bf.stat === 'atk' && bf.rounds >= 2)) continue;
      if ((b.patCd[p.id] || 0) > 0) continue;
      chosen = p; b.patIdx = (idx + 1) % pats.length; break;
    }
    if (!chosen) return actAttack(b);
    const cdT = chosen.cd >= 16 ? 4 : chosen.cd >= 12 ? 3 : 2;
    b.patCd[chosen.id] = cdT + 1;
    const allies = alive('ally').filter(a => a.refType !== 'summon');
    if (!allies.length) return actAttack(b);
    const front = allies.filter(a => a.zone === 'front'); const frontPool = front.length ? front : allies;
    const pick = (arr) => arr[Math.floor(rnd() * arr.length) % arr.length];
    const anim = { type: 'boss', pattern: chosen, actorUid: b.uid, targets: [], dur: 1.25, impactAt: 0.45, impactDone: false, startT: S.t, actor: b, color: '#ff8f6a' };
    let summary = '';
    const pk = chosen.power || 1.4;
    PEND = 0.45;
    const hitOne = (t, mult, o) => { if (!t || !t.alive) return 0; const d = damageUnit(t, b, mult, Object.assign({ magic: b.magic }, o)); anim.targets.push(t.uid); return d; };
    if (chosen.kind === 'aoe_target') {
      const t = pick(frontPool); let sum = hitOne(t, pk, {});
      const nb = frontPool.find(a => a !== t); if (nb) sum += hitOne(nb, pk * 0.55, {});
      summary = t.name + ' 중심 강타 (-' + sum + ')';
    } else if (chosen.kind === 'aoe_self' || chosen.kind === 'cone') {
      const list = (chosen.kind === 'cone' ? allies.slice() : frontPool.slice()).slice(0, chosen.kind === 'cone' ? 5 : 5);
      let sum = 0; for (const t of list) sum += hitOne(t, pk * 0.7, {});
      summary = list.length + '명 휩쓸림 (-' + sum + ')';
    } else if (chosen.kind === 'aoe_field') {
      const pool = allies.slice(); const n = Math.min(pool.length, chosen.count || 3); let sum = 0;
      for (let i = 0; i < n; i++) { const t = pool.splice(Math.floor(rnd() * pool.length), 1)[0]; sum += hitOne(t, pk * 0.6, {}); if (t && t.alive) addFx({ type: 'fire', x: t.x, y: t.y - 6, dur: 0.8 }); }
      summary = (chosen.count || 3) + '곳 폭발 (-' + sum + ')';
    } else if (chosen.kind === 'chain') {
      const pool = allies.slice(); const n = Math.min(pool.length, chosen.count || 3); let sum = 0;
      for (let i = 0; i < n; i++) { const t = pool.splice(Math.floor(rnd() * pool.length), 1)[0]; sum += hitOne(t, pk * 0.5, {}); }
      summary = '연쇄 타격 ' + n + '명 (-' + sum + ')';
    } else if (chosen.kind === 'dash') {
      const t = pick(frontPool); const d = hitOne(t, pk, {});
      if (t && t.alive) addBuff(t, 'def', -0.2, 2);
      summary = t.name + ' 돌진 (-' + d + ')';
    } else if (chosen.kind === 'snipe') {
      const t = allies.slice().sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0]; const d = hitOne(t, pk, {});
      summary = t.name + ' 저격 (-' + d + ')';
    } else if (chosen.kind === 'drain') {
      const t = pick(frontPool); const d = hitOne(t, pk, {});
      const heal = Math.round(d * (chosen.heal || 0.5)); b.hp = Math.min(b.maxHp, b.hp + heal);
      pushFloat(b.x, b.y - b.H - 10, '+' + heal, '#9ff0b8', { size: 16 });
      summary = t.name + ' 흡수 (-' + d + ' · 회복 +' + heal + ')';
    } else if (chosen.kind === 'summon') {
      const us = chosen.unit || { name: '부하', kind: 'bandit', hpMul: 0.32, atkMul: 0.6 };
      const base = mobStats(us.kind, Math.max(1, b.level - 2));
      let n = 0;
      for (let i = 0; i < (chosen.count || 1); i++) {
        if (S.units.filter(e => e.side === 'enemy' && e.alive && e.summoned).length >= 4) break;
        const nu = enemyFromSpec({ name: us.name || mobName(us.kind), kind: us.kind, lv: Math.max(1, b.level - 2), hp: Math.round(base.hp * (us.hpMul ? us.hpMul * 2.2 : 1)), atk: Math.round(base.atk * (us.atkMul ? us.atkMul * 1.5 : 1)), def: Math.round(base.def * 0.8), size: base.size * 0.9, range: base.range, aspd: base.aspd, move: base.move, magic: base.magic, summoned: true });
        nu.zone = (nu.role === 'melee') ? 'front' : 'back'; nu.col = 8 + i;
        S.units.push(nu); n++;
      }
      layoutUnits(false);
      summary = us.name + ' ' + n + '명 소환';
    } else if (chosen.kind === 'buff_self') {
      for (const k in (chosen.buff || {})) addBuff(b, k, chosen.buff[k], 3);
      summary = '자신 강화';
      addFx({ type: 'ring', x: b.x, y: b.y - 4, r: 110, color: '#ff9a7a', dur: 0.8 });
    } else {
      return actAttack(b);
    }
    PEND = 0;
    S.banner = { text: chosen.name + '!', icon: '☠', color: '#ff9a7a', t: 0, dur: 1.4 };
    bsfx('boss');
    return { ok: true, msg: b.name + ' — ' + chosen.name + ' · ' + summary, anim };
  }

  /* ---------- 적·자동 아군 AI ---------- */
  function chooseAllyAct(u) {
    const S = B.S;
    if (S.policy === 'basic') { const t = bestTarget(u); return { type: 'attack', target: t ? t.uid : null }; }
    const allies = alive('ally').filter(a => a.refType !== 'summon');
    const foes = alive('enemy');
    if (!foes.length) return { type: 'defend' };
    const lowAlly = allies.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    const lowRatio = lowAlly ? lowAlly.hp / lowAlly.maxHp : 1;
    const skills = (u.skills || []).map(sid => ({ sid, sk: DS.SKILLS[sid], rd: skillReady(u, sid) })).filter(x => x.sk);
    // 1) 치유가 급하면 먼저
    if (u.cls === 'healer' || (u.skills || []).some(sid => DS.SKILLS[sid] && DS.SKILLS[sid].kind === 'heal')) {
      const healers = skills.filter(x => x.rd.ok && (x.sk.kind === 'heal' || x.sk.kind === 'heal_aoe'));
      if (lowRatio < 0.62 && healers.length) {
        const aoe = healers.find(x => x.sk.kind === 'heal_aoe');
        if (aoe && allies.filter(a => a.hp / a.maxHp < 0.68).length >= 2) return { type: 'skill', skill: aoe.sid };
        const one = healers.find(x => x.sk.kind === 'heal');
        if (one) return { type: 'skill', skill: one.sid };
        if (aoe) return { type: 'skill', skill: aoe.sid };
      }
      const rev = skills.find(x => x.rd.ok && x.sk.kind === 'revive');
      if (rev) { const dead = S.units.find(a => a.side === 'ally' && !a.alive && !a.routed && a.hp <= 0 && a.refType !== 'summon'); if (dead) return { type: 'skill', skill: rev.sid }; }
      if (!lowRatio) { }
    }
    // 2) 소환수가 없고 스킬이 준비됐으면 소환
    const sum = skills.find(x => x.rd.ok && (x.sk.kind === 'summon' || x.sk.kind === 'summon_aoe'));
    if (sum && allies.filter(a => a.refType === 'summon').length < 1 && S.round <= 3) return { type: 'skill', skill: sum.sid };
    // 3) 전술: 여유가 있을 때
    if (S.round >= 1) {
      const frontFoes = foes.filter(t => t.zone === 'front');
      if (tacticReady('rally') && (lowRatio < 0.6 || (S.round === 1 && foes.length >= 3)) && u.refType === 'hero') return { type: 'tactic', tactic: 'rally' };
      if (tacticReady('volley') && allies.filter(a => isRangedRole(a)).length >= 2 && foes.length >= 2) return { type: 'tactic', tactic: 'volley' };
      if (tacticReady('fire') && frontFoes.length >= 2 && u.atkKind === 'magic' && rnd() < 0.55) return { type: 'tactic', tactic: 'fire' };
      if (tacticReady('charge') && allies.filter(a => !isRangedRole(a)).length >= 2 && (frontFoes.length >= 1) && u.role === 'melee' && rnd() < 0.45) return { type: 'tactic', tactic: 'charge' };
    }
    // 4) 공격 스킬: 유리한 상성·다수 타격이면 사용
    const off = skills.filter(x => x.rd.ok && ['strike', 'aoe_self', 'aoe_target', 'line', 'dash_aoe'].indexOf(x.sk.kind) >= 0);
    if (off.length) {
      const t = byUid(S.targetUid) && validTargets(u).indexOf(byUid(S.targetUid)) >= 0 ? byUid(S.targetUid) : bestTarget(u);
      const cm = t ? ((COUNTER[u.role] && COUNTER[u.role][t.role]) || 1) : 1;
      const multi = foes.length >= 2 && foes.filter(f => f.zone === 'front').length >= 2;
      const pickSk = off.slice().sort((a, b) => (b.sk.power || 1) - (a.sk.power || 1))[0];
      const aoeSk = off.find(x => ['aoe_self', 'aoe_target', 'line', 'dash_aoe'].indexOf(x.sk.kind) >= 0);
      if (aoeSk && multi && rnd() < 0.7) return { type: 'skill', skill: aoeSk.sid };
      if (pickSk && (cm > 1.1 || (t && t.isBoss) || rnd() < 0.5)) return { type: 'skill', skill: pickSk.sid };
    }
    // 5) 지원 버프
    const buff = skills.find(x => x.rd.ok && (x.sk.kind === 'buff_party' || x.sk.kind === 'debuff_enemy' || x.sk.kind === 'buff_self' || x.sk.kind === 'taunt'));
    if (buff && (S.round === 1 || S.round === 4) && rnd() < 0.6) return { type: 'skill', skill: buff.sid };
    // 6) 회복약 (급하면)
    const st = DS.g;
    if (st && lowRatio < 0.4 && (st.inv.potions.p_heal_s || st.inv.potions.p_heal_m || st.inv.potions.p_heal_l)) return { type: 'potion' };
    // 7) 기본 공격
    const t = byUid(S.targetUid) && validTargets(u).indexOf(byUid(S.targetUid)) >= 0 ? byUid(S.targetUid) : bestTarget(u);
    return { type: 'attack', target: t ? t.uid : null };
  }
  function chooseEnemyAct(u) {
    const S = B.S;
    if (u.isBoss) return { type: 'boss' };
    const allies = alive('ally').filter(a => a.refType !== 'summon');
    if (!allies.length) return { type: 'defend' };
    let t = null;
    const front = allies.filter(a => a.zone === 'front');
    if (u.role === 'melee' && front.length) {
      // 도발당했으면 도발한 대상을 노린다
      t = front.find(a => a.uid === u.taunted) || front.slice().sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0];
    } else if (u.role === 'melee') {
      t = allies.slice().sort((a, c) => a.hp / a.maxHp - c.hp / c.maxHp)[0];
    } else {
      // 원거리: 상성 우위 + 약한 대상
      let best = null, bs = -1e9;
      for (const a of allies) {
        let sc = (1 - a.hp / a.maxHp) * 40 + ((COUNTER[u.role] && COUNTER[u.role][a.role]) || 1) * 20 + rnd() * 12;
        if (a.zone === 'back') sc += 6;
        if (sc > bs) { bs = sc; best = a; }
      }
      t = best;
    }
    return { type: 'attack', target: t ? t.uid : null };
  }
  function aiAct(u) {
    const S = B.S; if (!S || S.done || S.endResult) return;
    if (u.stun > 0) {
      u.stun--;
      pushFloat(u.x, u.y - (u.H || 60) - 8, '기절', '#ffe38a', { size: 13 });
      log(u.name + ' — 기절해 이번 차례를 넘깁니다');
      if (S.sync) { afterAnim(); return; }
      S.waitUntil = S.t + 0.45; S.waitFn = afterAnim; return;
    }
    const act = u.side === 'ally' ? chooseAllyAct(u) : chooseEnemyAct(u);
    if (u.refType === 'summon') { act.type = 'attack'; act.target = (bestTarget(u) || {}).uid || null; }
    let res;
    if (act.type === 'attack') res = actAttack(u, act.target);
    else if (act.type === 'skill') res = actSkill(u, act.skill);
    else if (act.type === 'tactic') res = actTactic(u, act.tactic);
    else if (act.type === 'defend') res = actDefend(u);
    else if (act.type === 'potion') res = actPotion(u);
    else if (act.type === 'boss') res = bossTurn(u);
    else res = actAttack(u, act.target);
    if (!res || !res.ok) res = actAttack(u, null);
    if (!res || !res.ok) res = actDefend(u);
    S.menu = null; S.waiting = false;
    if (res.msg) log(res.msg);
    S.anim = res.anim ? Object.assign(res.anim, { t: 0, impactDone: false }) : null;
    if (S.sync) {
      if (S.anim) { if (S.anim.applyNow) S.anim.applyNow(); S.anim = null; }
      afterAnim();
    } else if (!S.anim) {
      S.waitUntil = S.t + 0.3; S.waitFn = afterAnim;
    }
  }

  /* ---------- 턴 진행 종료 처리 ---------- */
  function afterAnim() {
    const S = B.S; if (!S || S.done) return;
    if (checkEnd()) { scheduleFinish(); return; }
    nextTurn();
  }

  /* ---------- 플레이어 명령 ---------- */
  function requirePlayerTurn() {
    const S = B.S; if (!S || S.done || S.endResult || S.anim || S.finishing) return null;
    const u = byUid(S.activeUid);
    if (!u || !u.alive || u.side !== 'ally' || u.refType === 'summon') return null;
    if (!S.waiting && !S.auto) return null;
    return u;
  }
  function playerDo(act) {
    const S = B.S; const u = requirePlayerTurn(); if (!u) return false;
    let res;
    if (act.type === 'attack') res = actAttack(u, act.target != null ? act.target : S.targetUid);
    else if (act.type === 'skill') res = actSkill(u, act.skill);
    else if (act.type === 'tactic') res = actTactic(u, act.tactic);
    else if (act.type === 'defend') res = actDefend(u);
    else if (act.type === 'potion') res = actPotion(u);
    else return false;
    if (!res || !res.ok) { if (res && res.msg) log(res.msg); updateHud(true); return false; }
    S.waiting = false; S.menu = null; S.state = 'anim';
    if (res.msg) log(res.msg);
    if (res.anim) {
      S.anim = res.anim; S.anim.t = 0; S.anim.impactDone = false;
    } else { S.waitUntil = S.t + 0.25; S.waitFn = afterAnim; }
    updateHud(true);
    return true;
  }
  B.cmdAttack = function () { return playerDo({ type: 'attack' }); };
  B.cmdDefend = function () { return playerDo({ type: 'defend' }); };
  B.cmdSkill = function (sid) { return playerDo({ type: 'skill', skill: sid }); };
  B.cmdTactic = function (id) { return playerDo({ type: 'tactic', tactic: id }); };
  B.cmdPotion = function (pid) { return playerDo({ type: 'potion' }); };
  B.cmdWait = function () { return playerDo({ type: 'defend' }); };
  B.cmdMenu = function (kind) {
    const S = B.S; if (!S || !S.waiting) return;
    S.menu = (S.menu === kind) ? null : kind;
    updateHud(true);
  };
  B.cmdTargetCycle = function () { cycleTarget(); };
  B.cmdTarget = function (uid) {
    const S = B.S; if (!S) return;
    const t = byUid(uid); if (!t || t.side !== 'enemy' || !t.alive) return;
    const u = byUid(S.activeUid);
    if (u && u.side === 'ally' && !isRangedRole(u) && !u.isBoss) {
      const vt = validTargets(u);
      if (vt.indexOf(t) < 0) { pushFloat(t.x, t.y - t.H - 10, '전열을 먼저!', '#ffb1a1', { size: 12 }); log('전열에 적이 남아 있어 후열을 칠 수 없습니다 — 먼저 전열을 공격하세요.'); return; }
    }
    S.targetUid = uid;
    bsfx('click');
    updateHud(true);
  };
  B.cmdSelect = function (uid) { const S = B.S; if (!S) return; S.focusUid = (S.focusUid === uid) ? null : uid; updateHud(true); };
  B.cmdSelectAll = function () { }; B.cmdSelectNone = function () { }; B.cmdGather = function () { };
  B.cmdPause = function () { const S = B.S; if (!S) return; S.paused = !S.paused; updateHud(true); };
  B.cmdSpeed = function () {
    const S = B.S; if (!S) return;
    S.speed = S.speed === 1 ? 2 : 1;
    if (DS.g) DS.g.settings.speed = S.speed;
    updateHud(true);
  };
  B.cmdAuto = function () {
    const S = B.S; if (!S) return;
    S.auto = !S.auto;
    if (DS.g) DS.g.settings.autoBattle = S.auto;
    log(S.auto ? '자동 진행 ON — 아군도 AI가 싸웁니다.' : '자동 진행 OFF — 아군 차례마다 직접 명령하세요.');
    if (S.auto && S.waiting) { S.waiting = false; S.menu = null; S.pendingUid = S.activeUid; S.waitUntil = S.t + 0.22; S.waitFn = () => { const uid = S.pendingUid; S.pendingUid = null; const x = byUid(uid); if (x && x.alive && !S.auto) { S.waiting = true; return; } if (x && x.alive) aiAct(x); }; }
    updateHud(true);
  };
  // ⚡ 결과: 남은 전투를 같은 시드 난수·같은 규칙으로 즉시 결산
  B.cmdResult = function () {
    const S = B.S; if (!S || S.done || S.resolving) return false;
    S.resolving = true; const prevSync = S.sync; S.sync = true; S.waiting = false; S.menu = null;
    S.anim = null; S.waitUntil = 0; S.waitFn = null; S.finishing = false;
    let guard = 0;
    try {
      while (!S.endResult && guard++ < 1500) {
        if (S.pendingUid) {
          const u = byUid(S.pendingUid); S.pendingUid = null;
          if (u && u.alive) { S.activeUid = u.uid; aiAct(u); }
          continue;
        }
        if (S.waiting || !S.activeUid || !(byUid(S.activeUid) && byUid(S.activeUid).alive)) {
          const cur = byUid(S.activeUid);
          if (S.waiting && cur && cur.alive) { S.waiting = false; aiAct(cur); continue; }
          nextTurn();
          if (S.endResult) break;
          continue;
        }
        const cur = byUid(S.activeUid);
        if (cur && cur.alive) aiAct(cur); else nextTurn();
      }
      if (!S.endResult) S.endResult = { win: alive('ally').some(u => u.refType !== 'summon'), retreat: false, timeout: true };
    } finally { S.sync = prevSync; S.resolving = false; S.finishing = false; }
    finish();
    return true;
  };
  B.cmdRetreat = function () { const S = B.S; if (!S || S.done) return; B.end(false, 'retreat'); };
  B.end = function (win, retreat) {
    const S = B.S; if (!S || S.done) return;
    S.endResult = { win: !!win, retreat: !!retreat, immediate: true };
    finish();
  };

  /* ---------- 시간·애니메이션 루프 ---------- */
  let lastNow = 0;
  B.frame = function (now) {
    const S = B.S; if (!S || S.done) return;
    if (!lastNow) lastNow = now;
    const dtReal = Math.min(0.06, Math.max(0, (now - lastNow) / 1000)); lastNow = now;
    B.time += dtReal;
    if (B.freeze) { draw(); return; }
    const dt = dtReal * (S.paused ? 0 : S.speed);
    S.t += dt;
    // FX
    updateFx(dt);
    // 흔들림
    if (B.shakeT > 0) { B.shakeT -= dtReal; if (B.shakeT <= 0) { B.shake = 0; B.shakeT = 0; } }
    if (B.cam) { B.cam.t += dtReal; if (B.cam.t >= B.cam.dur) B.cam = null; }
    // 유닛 슬라이드 보간
    for (const u of S.units) {
      if (!u.alive) continue;
      const k = Math.min(1, dtReal * 10);
      u.x += (u.tx - u.x) * k; u.y += (u.ty - u.y) * k;
    }
    // 애니메이션
    if (S.anim) {
      const a = S.anim; a.t += dt;
      if (!a.impactDone && a.t >= a.impactAt) { a.impactDone = true; onImpact(a); }
      if (a.t >= a.dur) { S.anim = null; S.state = 'play'; afterAnim(); }
    } else if (S.finishing) {
      if (S.t >= S.finishAt) { finish(); return; }
    } else if (S.waitUntil && S.t >= S.waitUntil) {
      const fn = S.waitFn; S.waitUntil = 0; S.waitFn = null; if (fn) fn();
    }
    B.hudT += dtReal;
    if (B.hudT > 0.12) { B.hudT = 0; updateHud(); }
    draw();
  };

  /* ---------- 타격 순간 연출 (데미지 숫자·섬광·피격) ---------- */
  function onImpact(a) {
    const S = B.S; if (!S) return;
    if (a.type === 'attack') { shake(a.ranged ? 1.2 : 2.0, 0.1); bsfx('hit'); }
    else if (a.type === 'skill') { shake(3.0, 0.16); }
    else if (a.type === 'tactic') { shake(3.4, 0.18); camPunch(0.028, 0.26); }
    else if (a.type === 'boss') { shake(4.2, 0.2); camPunch(0.03, 0.28); }
  }

  /* ---------- 결과 ---------- */
  function finish() {
    const S = B.S; if (!S || S.done) return;
    S.done = true;
    const win = !!(S.endResult && S.endResult.win);
    const retreat = !!(S.endResult && S.endResult.retreat);
    const st = DS.g;
    const result = { kind: S.kind, win, retreat, nodeId: S.nodeId, bossId: S.bossId, huntIdx: S.huntIdx, encounter: S.encounter || null, timeSec: Math.round(S.t), rounds: S.round, allies: [] };
    let totalTroops = 0, fieldTroops = 0, fallenTroops = 0, routedTroops = 0;
    for (const u of S.units) {
      if (u.side !== 'ally' || (u.refType !== 'hero' && u.refType !== 'merc')) continue;
      const tr = Math.max(10, u.troops || 20);
      totalTroops += tr;
      const ratio = u.alive ? Math.max(0.1, u.hp / Math.max(1, u.maxHp)) : (u.routed ? Math.max(0.1, u.hp / Math.max(1, u.maxHp)) : 0);
      if (u.alive) fieldTroops += Math.max(1, Math.round(tr * ratio));
      else if (u.routed) routedTroops += Math.max(1, Math.round(tr * ratio));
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
    const hpLeft = result.allies.reduce((a, x) => a + (x.alive ? x.hp : 0), 0);
    const hpTotal = Math.max(1, S.startHpSum);
    const hpLossPct = Math.max(0, Math.min(100, Math.round((1 - hpLeft / hpTotal) * 1000) / 10));
    result.kpi = {
      alive: standing, routed: routedN, fallen: fallenN, total: result.allies.length,
      fieldTroops, woundedBack, fledBack, finalTroops, totalTroops,
      lossTroops: Math.max(0, totalTroops - finalTroops),
      hpLeft: Math.round(hpLeft), hpTotal: Math.round(hpTotal), hpLossPct,
      lossPct: totalTroops ? Math.max(0, Math.round((1 - finalTroops / totalTroops) * 100)) : 0,
      tacticUses: S.tacticUses || 0, tacticSaved: Math.round(S.tacticSaved || 0), timeSec: Math.round(S.t), rounds: S.round,
      timeout: !!(S.endResult && S.endResult.timeout), pace: 1
    };
    B.active = false; B.S = null; B.shake = 0; B.shakeT = 0; B.cam = null;
    document.body.classList.remove('in-battle');
    if (B.headless) { B.lastResult = result; return; }
    if (st) DS.battle.grant(result);
    if (B.onEnd) B.onEnd(result);
  }
  B.finish = finish;

  /* ---------- 보상 (v9 그대로) ---------- */
  DS.battle.grant = function (res) {
    const st = DS.g; if (!st) return null;
    const out = { exp: 0, gold: 0, fame: 0, items: [], mats: [], goods: [], levelUps: [], text: [], ending: false, firstClear: false };
    for (const a of res.allies) {
      const after = a.alive ? Math.max(1, a.hp) : (a.routed ? Math.max(1, Math.round((a.hp || a.maxHp * 0.3) * 0.75)) : (res.win ? 1 : 0));
      if (a.refType === 'hero') { st.hero.hp = after; st.hero.mp = a.mp; }
      else { const m = st.mercs[a.refId]; if (!m) continue; m.hp = after; m.mp = a.mp; }
    }
    const encRes = res.kind === 'encounter' ? (res.encounter || null) : null;
    if (res.retreat) {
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
      const hs = DS.heroStats(st); st.hero.hp = Math.max(1, Math.round(hs.maxHp * 0.5)); st.hero.mp = Math.round(hs.maxMp * 0.5);
      for (const m of Object.values(st.mercs)) { const ms = DS.mercStats(st, m); m.hp = Math.max(1, Math.round(ms.maxHp * 0.5)); m.mp = Math.round(ms.maxMp * 0.5); }
      if (encRes) {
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
            const g = DS.GOOD[gid];
            if (DS.cargoWeight(st) + g.weight * qty <= DS.capacity(st)) st.inv.goods[gid] = (st.inv.goods[gid] || 0) + qty;
            else st.warehouse.goods[gid] = (st.warehouse.goods[gid] || 0) + qty;
            out.goods.push({ id: gid, qty });
          }
        }
      }
      if (b.final && first && !st.flags.ending) { st.flags.ending = true; out.ending = true; }
    } else if (res.kind === 'encounter') {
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
    for (const a of res.allies) {
      if (a.refType !== 'merc') continue;
      const m = st.mercs[a.refId]; if (!m) continue;
      const e = a.alive ? exp : Math.round(exp * 0.6);
      const mlv = DS.addMercExp(st, m, e); if (mlv) out.levelUps.push(m.name + ' Lv.' + m.lv);
    }
    for (const m of Object.values(st.mercs)) if (!m.active) DS.addMercExp(st, m, Math.round(exp * 0.2));
    return out;
  };

  /* ============================================================
     그리기
     ============================================================ */
  function hexA(hex, a) {
    const c = hex.replace('#', ''); const n = parseInt(c.length === 3 ? c.split('').map(x => x + x).join('') : c, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  const GROUND_PAL = {
    joseon: { skyTop: '#7fa0a4', skyMid: '#cfd3b6', skyLow: '#f0dfb6', mtn: ['#6f8890', '#59747c', '#465d66'], groundTop: '#c9b68c', groundMid: '#ad9668', groundBot: '#7e6844', line: 'rgba(70,50,26,.28)', grass: '#6d8a4b' },
    japan: { skyTop: '#8a8fb0', skyMid: '#e0c2b6', skyLow: '#f6dcc2', mtn: ['#7f7f9c', '#666780', '#4d4e68'], groundTop: '#cbb894', groundMid: '#ab9272', groundBot: '#79624a', line: 'rgba(60,40,30,.28)', grass: '#6e8754' },
    china: { skyTop: '#8fa3b0', skyMid: '#e6d3ae', skyLow: '#f7e5bc', mtn: ['#8a8f88', '#6d726c', '#535751'], groundTop: '#d3b783', groundMid: '#b79868', groundBot: '#836a45', line: 'rgba(74,50,20,.28)', grass: '#8a8a4c' },
    sea: { skyTop: '#5f97b4', skyMid: '#a9cfd9', skyLow: '#e3eee6', mtn: ['#6d97a8', '#557f92', '#3f697d'], groundTop: '#b48f5f', groundMid: '#96734a', groundBot: '#6d5032', line: 'rgba(50,30,12,.34)', grass: '#7a8a5a' }
  };
  function paintBattleBg() {
    const cw = Math.max(2, B.cw), ch = Math.max(2, B.ch);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const c = cv.getContext('2d');
    const S = B.S;
    const regKey = S && S.mode === 'sea' ? 'sea' : ((S && S.region) || 'joseon');
    const pal = GROUND_PAL[regKey] || GROUND_PAL.joseon;
    const H = B.horizonY, gTop = B.groundTop, gBot = ch;
    const rnd = mulberry(((S && S.seed) || 1) ^ 0x9e3779b9);
    // 1) 하늘 — 지평선 위 풍경 띠 전용
    const sg = c.createLinearGradient(0, 0, 0, H);
    sg.addColorStop(0, pal.skyTop); sg.addColorStop(0.62, pal.skyMid); sg.addColorStop(1, pal.skyLow);
    c.fillStyle = sg; c.fillRect(0, 0, cw, H);
    // 해/달 광휘
    const sunX = cw * (0.68 + (rnd() - 0.5) * 0.2), sunY = Math.max(10, H * 0.42);
    const sun = c.createRadialGradient(sunX, sunY, 2, sunX, sunY, Math.max(H, 60) * 0.9);
    sun.addColorStop(0, 'rgba(255,244,210,.95)'); sun.addColorStop(0.25, 'rgba(255,226,170,.45)'); sun.addColorStop(1, 'rgba(255,226,170,0)');
    c.fillStyle = sun; c.fillRect(0, 0, cw, H);
    // 구름 띠
    for (let i = 0; i < 6; i++) {
      const cx = rnd() * cw, cy = H * (0.18 + rnd() * 0.40), w = 60 + rnd() * 150, h = 6 + rnd() * 9;
      c.fillStyle = 'rgba(255,250,238,' + (0.18 + rnd() * 0.2) + ')';
      c.beginPath(); c.ellipse(cx, cy, w, h, 0, 0, 7); c.fill();
    }
    // 2) 먼 산 능선 (지평선 위에만)
    const ridges = [[0.78, '#8a9ea2', 0.55], [0.86, pal.mtn[1], 0.7], [0.95, pal.mtn[2], 0.85]];
    ridges.forEach(([base, colr, alp], ri) => {
      c.save(); c.globalAlpha = alp; c.fillStyle = colr;
      c.beginPath(); c.moveTo(0, H);
      const amp = Math.max(10, H * (0.22 - ri * 0.04)), seedA = rnd() * 6.28;
      for (let x = 0; x <= cw; x += 8) {
        const y = H * base - amp * (0.5 + 0.5 * Math.sin(x * 0.006 + seedA + ri)) * (0.6 + 0.4 * Math.sin(x * 0.017 + ri * 2));
        c.lineTo(x, y);
      }
      c.lineTo(cw, H); c.lineTo(cw, H + 2); c.lineTo(0, H + 2); c.closePath(); c.fill();
      c.restore();
    });
    // 지평선 안개(지평선 아주 가까이만)
    const mist = c.createLinearGradient(0, H - Math.min(26, H * 0.2), 0, H + 4);
    mist.addColorStop(0, 'rgba(244,236,214,0)'); mist.addColorStop(0.7, 'rgba(244,236,214,.38)'); mist.addColorStop(1, 'rgba(244,236,214,.10)');
    c.fillStyle = mist; c.fillRect(0, H - Math.min(26, H * 0.2), cw, Math.min(30, H * 0.24));
    // 3) 지면 — 지평선에서 시작하는 평평한 단일 대지
    const gg = c.createLinearGradient(0, gTop, 0, gBot);
    gg.addColorStop(0, pal.groundTop); gg.addColorStop(0.38, pal.groundMid); gg.addColorStop(1, pal.groundBot);
    c.fillStyle = gg; c.fillRect(0, H, cw, ch - H);
    // 지평선 경계선 — 땅과 하늘의 명확한 경계
    c.fillStyle = 'rgba(40,30,18,.55)'; c.fillRect(0, H, cw, 2);
    c.fillStyle = 'rgba(255,240,206,.28)'; c.fillRect(0, H + 2, cw, 1);
    if (regKey === 'sea') {
      // 배 갑판: 가로 판자 + 세로 이음선 (원근)
      const vpx = cw / 2, vpy = H - (gBot - H) * 0.22;
      for (let i = 1; i <= 14; i++) {
        const t = i / 14, y = H + (gBot - H) * Math.pow(t, 1.7);
        c.strokeStyle = 'rgba(48,28,10,.34)'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(0, y); c.lineTo(cw, y); c.stroke();
        c.strokeStyle = 'rgba(255,232,190,.10)'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(0, y + 1.4); c.lineTo(cw, y + 1.4); c.stroke();
      }
      for (let i = 0; i <= 12; i++) {
        const tx = (i / 12) * cw;
        const bx = vpx + (tx - vpx) * 2.4;
        c.strokeStyle = 'rgba(48,28,10,.22)'; c.lineWidth = 1.1;
        c.beginPath(); c.moveTo(vpx + (tx - vpx) * 0.35, H); c.lineTo(bx, gBot); c.stroke();
      }
      // 판자 이음못
      for (let i = 0; i < 70; i++) { const x = rnd() * cw, y = H + (gBot - H) * Math.pow(rnd(), 1.3); c.fillStyle = 'rgba(40,24,10,.35)'; c.beginPath(); c.arc(x, y, 1.3, 0, 7); c.fill(); }
    } else {
      // 흙·자갈 바닥 질감
      for (let i = 0; i < 90; i++) {
        const x = rnd() * cw, yy = H + Math.pow(rnd(), 1.15) * (ch - H), r = 20 + rnd() * 110;
        const g2 = c.createRadialGradient(x, yy, 0, x, yy, r);
        const light = rnd() > 0.5;
        g2.addColorStop(0, light ? 'rgba(255,238,200,.10)' : 'rgba(50,34,16,.10)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g2; c.beginPath(); c.ellipse(x, yy, r, r * 0.42, 0, 0, 7); c.fill();
      }
      for (let i = 0; i < 520; i++) {
        const x = rnd() * cw, t = Math.pow(rnd(), 1.15), yy = H + 6 + t * (ch - H - 6);
        const s = 0.8 + t * 2.0;
        c.fillStyle = rnd() > 0.5 ? 'rgba(255,236,196,.20)' : 'rgba(60,42,20,.24)';
        c.beginPath(); c.ellipse(x, yy, s * 1.5, s * 0.8, 0, 0, 7); c.fill();
      }
      // 잡초 — 지평선 가장자리와 화면 양 끝에만 (전장 중앙은 깨끗한 흙바닥)
      for (let i = 0; i < 40; i++) {
        const x = rnd() * cw, yy = H + 4 + rnd() * 14;
        c.strokeStyle = hexA(pal.grass, 0.55); c.lineWidth = 1.4;
        for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(x + k * 2, yy); c.lineTo(x + k * 2 + (rnd() - 0.5) * 6, yy - 4 - rnd() * 6); c.stroke(); }
      }
    }
    // 4) 원근 타일 격자 — 땅이 평평하게 뒤로 누워 있음을 보여준다
    const vpx = cw / 2, vpy = H - Math.max(40, (gBot - H) * 0.35);
    const bandTop = gTop + 2, bandBot = B.groundBot;
    c.save();
    c.beginPath(); c.rect(0, bandTop, cw, bandBot - bandTop); c.clip();
    const vlines = 12;
    for (let i = -vlines; i <= vlines; i++) {
      const bx = cw / 2 + i * (cw / vlines) * 1.02;
      c.strokeStyle = pal.line; c.lineWidth = Math.max(1, cw / 900);
      c.beginPath(); c.moveTo(vpx + (bx - vpx) * 0.28, bandTop); c.lineTo(bx, bandBot); c.stroke();
    }
    const hl = 7;
    for (let i = 0; i <= hl; i++) {
      const t = Math.pow(i / hl, 1.55), y = bandTop + (bandBot - bandTop) * t;
      c.strokeStyle = pal.line; c.lineWidth = 0.9 + t * 1.2;
      c.beginPath(); c.moveTo(0, y); c.lineTo(cw, y); c.stroke();
    }
    c.restore();
    // 5) 진영 구역 표시 — 적진(붉은 기운) / 아군진(푸른 기운) + 중앙 전선
    if (S) {
      const midY = (B.rowY.enemyFront + B.rowY.allyFront) / 2;
      const eTop = Math.max(gTop, B.rowY.enemyBack - B.sprH * 1.05), eBot = midY - 2;
      const aTop = midY + 2, aBot = Math.min(bandBot, B.rowY.allyBack + 16);
      const eg = c.createLinearGradient(0, eTop, 0, eBot); eg.addColorStop(0, 'rgba(180,50,36,0)'); eg.addColorStop(1, 'rgba(180,50,36,.10)');
      c.fillStyle = eg; c.fillRect(0, eTop, cw, Math.max(0, eBot - eTop));
      const ag = c.createLinearGradient(0, aTop, 0, aBot); ag.addColorStop(0, 'rgba(40,130,110,.09)'); ag.addColorStop(1, 'rgba(40,130,110,0)');
      c.fillStyle = ag; c.fillRect(0, aTop, cw, Math.max(0, aBot - aTop));
      c.save(); c.strokeStyle = 'rgba(70,44,22,.36)'; c.lineWidth = 2; c.setLineDash([12, 10]);
      c.beginPath(); c.moveTo(0, midY); c.lineTo(cw, midY); c.stroke(); c.setLineDash([]); c.restore();
      // 행 표시 희미한 지평 타원 (진형이 놓일 자리)
      c.save(); c.strokeStyle = 'rgba(60,40,20,.14)'; c.lineWidth = 1;
      for (const key in B.rowY) { c.beginPath(); c.ellipse(cw / 2, B.rowY[key] + 2, Math.min(cw * 0.42, 470), Math.max(6, B.rowGap * 0.22), 0, 0, 7); c.stroke(); }
      c.restore();
    }
    // 6) 화면 가장자리 비네트 (지면 위에만 약하게)
    const vg = c.createRadialGradient(cw / 2, ch * 0.56, Math.min(cw, ch) * 0.42, cw / 2, ch * 0.56, Math.max(cw, ch) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,8,6,.34)');
    c.fillStyle = vg; c.fillRect(0, H, cw, ch - H);
    B.bgCv = cv;
  }

  function addFx(o) {
    const S = B.S; if (!S || S.sync) return;
    o.t = 0; o.delay = o.delay || 0; S.fx.push(o);
    if (S.fx.length > 90) S.fx.splice(0, S.fx.length - 90);
  }
  function updateFx(dt) {
    const S = B.S;
    for (const f of S.fx) { if (f.delay > 0) { f.delay -= dt; continue; } f.t += dt; }
    S.fx = S.fx.filter(f => f.delay > 0 || f.t < (f.dur || 0.4));
    for (const f of S.floats) { if (f.delay > 0) { f.delay -= dt; continue; } f.t += dt; }
    S.floats = S.floats.filter(f => f.delay > 0 || f.t < f.dur);
    for (const f of S.fallen) f.t += dt;
    S.fallen = S.fallen.filter(f => f.t < f.dur);
    if (S.banner) { S.banner.t += dt; if (S.banner.t >= S.banner.dur) S.banner = null; }
  }
  function spawnBurnFx(u) { addFx({ type: 'fire', x: u.x, y: u.y - 4, dur: 0.7 }); }

  /* ---------- 유닛 그리기 ---------- */
  function drawUnit(ctx, u, S, t) {
    const x = u.x, y = u.y, H = u.H || 80;
    const isEnemy = u.side === 'enemy';
    const dir = isEnemy ? -1 : 1;
    const img = asset(spriteFor(u));
    const seed = (parseInt(String(u.uid).replace(/\D/g, ''), 10) || 0) * 1.7;
    const active = S.activeUid === u.uid && u.alive;
    const isTarget = S.targetUid === u.uid && u.alive && isEnemy;
    const isFocus = S.focusUid === u.uid;
    // 공격 전진(lunge): 애니메이션 중 액터만 — 땅을 따라 수평으로만 이동
    let lungeX = 0;
    if (S.anim && S.anim.actorUid === u.uid && (S.anim.type === 'attack' || S.anim.type === 'skill' || S.anim.type === 'tactic' || S.anim.type === 'boss')) {
      const a = S.anim; const k = Math.min(1, a.t / Math.max(0.05, a.impactAt));
      const tgt = a.target || (a.targetUid ? byUid(a.targetUid) : null);
      const melee = a.type === 'attack' && !a.ranged;
      const reach = melee && tgt ? Math.max(0, Math.abs(tgt.x - x) - Math.min(tgt.x, x) * 0 - (tgt.H || 70) * 0.32) * 0.72 : (a.type === 'boss' ? Math.max(24, H * 0.22) : H * 0.10);
      const back = a.t > a.impactAt ? Math.max(0, 1 - (a.t - a.impactAt) / Math.max(0.05, a.dur - a.impactAt)) : 1;
      lungeX = dir * reach * Math.sin(Math.min(1, k) * Math.PI * 0.5) * back;
    }
    const hitP = (u.hitFrom != null && S.t >= u.hitFrom && S.t < u.hitFrom + 0.24) ? 1 - (S.t - u.hitFrom) / 0.24 : 0;
    const hitOff = -dir * hitP * Math.min(8, H * 0.08);
    const shR = H * (u.isBoss ? 0.30 : 0.27);
    ctx.save();
    // ── 접지 그림자: 발밑에 진하게 깔리는 채워진 타원 (허공 금지)
    const shX = x + lungeX + hitOff, shY = y + H * 0.015;
    // 진영 색 지면 링
    ctx.strokeStyle = isEnemy ? 'rgba(255,120,96,.34)' : 'rgba(120,235,190,.36)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(shX, shY, shR * 1.12, shR * 0.38, 0, 0, 7); ctx.stroke();
    // 부드러운 바깥 그림자
    const sg = ctx.createRadialGradient(shX, shY, 1, shX, shY, shR * 1.25);
    sg.addColorStop(0, 'rgba(8,8,4,.62)'); sg.addColorStop(0.55, 'rgba(8,8,4,.42)'); sg.addColorStop(1, 'rgba(8,8,4,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(shX, shY, shR * 1.25, shR * 0.46, 0, 0, 7); ctx.fill();
    // 발밑 핵심 접촉 그림자
    ctx.fillStyle = 'rgba(4,6,4,.55)'; ctx.beginPath(); ctx.ellipse(shX, shY + H * 0.006, shR * 0.68, shR * 0.22, 0, 0, 7); ctx.fill();
    // 현재 차례 / 대상 표시 (지면 위 링)
    if (active) {
      const pu = 0.6 + Math.sin(B.time * 5) * 0.25;
      ctx.strokeStyle = 'rgba(255,214,110,' + pu + ')'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(shX, shY, shR * 1.5, shR * 0.52, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,214,110,.14)'; ctx.beginPath(); ctx.ellipse(shX, shY, shR * 1.5, shR * 0.52, 0, 0, 7); ctx.fill();
    }
    if (isTarget) {
      const pu = 0.7 + Math.sin(B.time * 6) * 0.3;
      ctx.strokeStyle = 'rgba(255,96,72,' + pu + ')'; ctx.lineWidth = 2.6; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -(B.time * 14);
      ctx.beginPath(); ctx.ellipse(shX, shY, shR * 1.42, shR * 0.5, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    if (u.burn > 0) { ctx.fillStyle = 'rgba(255,130,50,.20)'; ctx.beginPath(); ctx.ellipse(shX, shY, shR * 1.25, shR * 0.45, 0, 0, 7); ctx.fill(); }
    ctx.restore();

    // ── 병사 대열 (리더 뒤편)
    if (u.soldiers && u.soldiers.length && assetReady(img)) {
      const Hs = H * (B.portrait ? 0.46 : 0.5), ws = Hs * (img.naturalWidth / img.naturalHeight), k = H / 112;
      const maxS = B.portrait ? 4 : 7;
      for (let si = 0; si < u.soldiers.length && si < maxS; si++) {
        const sd = u.soldiers[si];
        if (!sd.alive) continue;
        const bx = x + lungeX + dir * (sd.ox || 0) * k, by = y + (sd.oy || 0) * k;
        ctx.save();
        ctx.fillStyle = 'rgba(4,6,4,.42)'; ctx.beginPath(); ctx.ellipse(bx, by + 1.5, Hs * 0.27, Hs * 0.10, 0, 0, 7); ctx.fill();
        ctx.translate(bx, by - Math.sin(B.time * 2.1 + sd.phase) * 0.8 * k);
        ctx.rotate(dir * 0.02);
        ctx.scale(dir, 1);
        ctx.globalAlpha = 0.96;
        ctx.drawImage(img, -ws / 2, -Hs, ws, Hs);
        ctx.restore();
      }
    }
    // ── 리더 스프라이트: 발끝이 항상 y(땅)에 닿는다. 상하 바운스 없음(둥둥 방지)
    ctx.save();
    ctx.translate(x + lungeX + hitOff, y + H * 0.012);
    ctx.scale(dir, 1);
    if (assetReady(img)) {
      const w = H * (img.naturalWidth / img.naturalHeight);
      ctx.drawImage(img, -w / 2, -H, w, H);
      if (hitP > 0) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(0.7, hitP * 0.8);
        ctx.drawImage(img, -w / 2, -H, w, H); ctx.restore();
      }
    } else {
      ctx.fillStyle = isEnemy ? 'rgba(160,70,52,.9)' : 'rgba(70,120,110,.9)';
      ctx.beginPath(); ctx.ellipse(0, -H * 0.45, H * 0.2, H * 0.42, 0, 0, 7); ctx.fill();
    }
    ctx.restore();

    // ── 머리 위 이름·HP 바
    const baseX = x + lungeX + hitOff;
    const topY = y - H - 10;
    const bw = (u.isBoss ? Math.min(150, H * 0.86) : Math.max(46, H * 0.62)), bh = u.isBoss ? 7 : 5.5;
    // 상태 아이콘
    let ic = '';
    if (u.defending) ic += '🛡';
    if (u.burn > 0) ic += '🔥';
    if (u.stun > 0) ic += '💫';
    if (u.buffs && u.buffs.length) { for (const b of u.buffs) { if (b.stat === 'atk' && b.val > 0) ic += '▲'; if (b.stat === 'def' && b.val < 0) ic += '▼'; } }
    if (ic) { ctx.font = 'bold ' + Math.round(clamp(H * 0.15, 10, 14)) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffe6a8'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3; ctx.strokeText(ic, baseX, topY - 14); ctx.fillText(ic, baseX, topY - 14); }
    // HP 바
    ctx.fillStyle = 'rgba(6,8,8,.88)'; ctx.beginPath(); rr(ctx, baseX - bw / 2 - 1.5, topY - 1.5, bw + 3, bh + 3, 3); ctx.fill();
    ctx.strokeStyle = isEnemy ? 'rgba(255,150,128,.8)' : 'rgba(140,240,190,.8)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); rr(ctx, baseX - bw / 2 - 1.5, topY - 1.5, bw + 3, bh + 3, 3); ctx.stroke();
    ctx.fillStyle = 'rgba(24,16,14,.8)'; ctx.fillRect(baseX - bw / 2, topY, bw, bh);
    const hpk = clamp(u.hp / Math.max(1, u.maxHp), 0, 1);
    const hg = ctx.createLinearGradient(baseX - bw / 2, topY, baseX + bw / 2, topY);
    if (isEnemy) { hg.addColorStop(0, '#d23a2b'); hg.addColorStop(1, '#ff8a60'); } else { hg.addColorStop(0, '#2fae76'); hg.addColorStop(1, '#9dffc8'); }
    ctx.fillStyle = hg; ctx.fillRect(baseX - bw / 2, topY, bw * hpk, bh);
    ctx.fillStyle = 'rgba(255,255,255,.24)'; ctx.fillRect(baseX - bw / 2, topY, bw * hpk, bh * 0.4);
    // MP 바 (아군)
    if (!isEnemy && u.maxMp > 0 && u.refType !== 'summon') {
      ctx.fillStyle = 'rgba(8,14,22,.8)'; ctx.fillRect(baseX - bw / 2, topY + bh + 2, bw, 2.4);
      ctx.fillStyle = '#6fc0f0'; ctx.fillRect(baseX - bw / 2, topY + bh + 2, bw * clamp(u.mp / u.maxMp, 0, 1), 2.4);
    }
    // 사기 바
    if (!u.isBoss && u.refType !== 'summon') {
      const my = topY + bh + (u.maxMp > 0 && !isEnemy ? 5.4 : 2.2), mw = bw * 0.82;
      ctx.fillStyle = 'rgba(6,10,10,.8)'; ctx.fillRect(baseX - mw / 2, my, mw, 2.2);
      const mk = clamp((u.morale || 0) / 100, 0, 1);
      ctx.fillStyle = mk > 0.5 ? '#ffe27a' : (mk > 0.25 ? '#ffb347' : '#ff6a4a'); ctx.fillRect(baseX - mw / 2, my, mw * mk, 2.2);
    }
    // 이름 · 역할 배지
    const fs = Math.round(clamp(H * 0.155, 10, 14));
    ctx.textBaseline = 'alphabetic';
    if (!isEnemy || u.isBoss) {
      ctx.font = 'bold ' + fs + 'px "Noto Sans KR", "Malgun Gothic", system-ui';
      ctx.textAlign = 'center'; ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(4,8,8,.9)';
      const nm = (u.name || '').length > 7 ? u.name.slice(0, 6) + '…' : u.name;
      ctx.strokeText(nm, baseX, topY - 5); ctx.fillStyle = isEnemy ? '#ffd2c4' : '#fff2d6'; ctx.fillText(nm, baseX, topY - 5);
      if (!isEnemy) {
        const g = u.refType === 'hero' ? '주' : (ROLE_GLYPH[u.cls] || '·'); const col = ROLE_COLOR[g] || '#f1d79a';
        const tw = Math.max(15, fs + 3), th = fs + 3;
        ctx.beginPath(); rr(ctx, baseX - bw / 2 - tw - 3, topY + bh / 2 - th / 2, tw, th, 3.5); ctx.fillStyle = 'rgba(10,22,24,.94)'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.1; ctx.stroke();
        ctx.fillStyle = col; ctx.font = 'bold ' + Math.round(fs * 0.86) + 'px "Noto Sans KR", system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(g, baseX - bw / 2 - tw / 2 - 3, topY + bh / 2 + 0.5); ctx.textBaseline = 'alphabetic';
      }
    } else {
      ctx.font = 'bold ' + Math.round(fs * 0.86) + 'px "Noto Sans KR", system-ui';
      const tag = 'Lv.' + u.level;
      const tw = ctx.measureText(tag).width + 8, th = fs + 1;
      ctx.beginPath(); rr(ctx, baseX + bw / 2 + 3, topY + bh / 2 - th / 2, tw, th, 3.5); ctx.fillStyle = 'rgba(40,16,12,.9)'; ctx.fill(); ctx.strokeStyle = 'rgba(220,110,84,.7)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#ffc9b4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tag, baseX + bw / 2 + 3 + tw / 2, topY + bh / 2 + 0.5); ctx.textBaseline = 'alphabetic';
    }
    // 차례 화살표 (현재 유닛 머리 위)
    if (active) {
      const bob = Math.sin(B.time * 5) * 3;
      const ax = baseX, ay = topY - fs - 22 + bob;
      ctx.fillStyle = '#ffd166'; ctx.strokeStyle = 'rgba(40,24,8,.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ax, ay + 10); ctx.lineTo(ax - 7, ay); ctx.lineTo(ax + 7, ay); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (isFocus) { ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.4; ctx.setLineDash([4, 4]); ctx.strokeRect(baseX - bw / 2 - 8, topY - fs - 16, bw + 16, H * 0.9 + fs + 14); ctx.setLineDash([]); }
  }

  function drawFallen(ctx, d) {
    const im = asset(d.src);
    const k = Math.min(1, d.t / 0.34);
    if (d.flee) {
      // 패주: 뒤쪽으로 달아나며 흙먼지
      const e = d.t / d.dur;
      const adv = d.dir * (e * e * 0.7 + e * 0.5) * Math.min(240, B.cw * 0.4);
      const x = d.x + adv;
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - Math.pow(e, 2.2));
      ctx.fillStyle = 'rgba(6,6,4,.4)'; ctx.beginPath(); ctx.ellipse(x, d.y + 2, d.H * 0.24, d.H * 0.08, 0, 0, 7); ctx.fill();
      if (assetReady(im)) { const w = d.H * (im.naturalWidth / im.naturalHeight); ctx.translate(x, d.y - Math.abs(Math.sin(e * 18)) * 3); ctx.scale(d.dir, 1); ctx.drawImage(im, -w / 2, -d.H, w, d.H); }
      ctx.restore(); return;
    }
    const ease = 1 - Math.pow(1 - k, 2);
    const alpha = d.t < d.dur * 0.55 ? 1 : clamp(1 - (d.t - d.dur * 0.55) / (d.dur * 0.45), 0, 1);
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.translate(d.x, d.y + 2);
    ctx.rotate(-d.dir * ease * 1.32);
    ctx.scale(d.dir, 1);
    ctx.fillStyle = 'rgba(6,6,4,.35)'; ctx.beginPath(); ctx.ellipse(0, 2, d.H * 0.3, d.H * 0.09, 0, 0, 7); ctx.fill();
    if (assetReady(im)) { const w = d.H * (im.naturalWidth / im.naturalHeight); ctx.drawImage(im, -w / 2, -d.H, w, d.H); }
    ctx.restore();
  }

  /* ---------- 전장 이펙트 ---------- */
  function drawFx(ctx, f) {
    if (f.delay > 0) return;
    const k = clamp(f.t / (f.dur || 0.4), 0, 1);
    ctx.save();
    if (f.type === 'ring') {
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = f.color || '#ffe6a1'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r * (0.4 + k * 0.9), f.r * (0.4 + k * 0.9) * 0.42, 0, 0, 7); ctx.stroke();
    } else if (f.type === 'hit') {
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = f.color || '#ffe0a6'; ctx.lineWidth = 2.4;
      const r = 16 + k * 26;
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.4; ctx.beginPath(); ctx.moveTo(f.x + Math.cos(a) * r * 0.5, f.y + Math.sin(a) * r * 0.36); ctx.lineTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r * 0.72); ctx.stroke(); }
    } else if (f.type === 'heal') {
      ctx.globalAlpha = (1 - k) * 0.95;
      ctx.strokeStyle = 'rgba(143,240,192,.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(f.x, f.y - 4, 30 + k * 14, 12 + k * 5, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(143,240,192,.13)'; ctx.beginPath(); ctx.ellipse(f.x, f.y - 4, 30 + k * 14, 12 + k * 5, 0, 0, 7); ctx.fill();
      for (let i = 0; i < 7; i++) { const px = f.x + Math.sin(i * 2.1) * 22, py = f.y - 10 - k * (46 + (i % 3) * 12) - (i % 2) * 8; ctx.fillStyle = 'rgba(190,255,214,' + (1 - k) + ')'; ctx.beginPath(); ctx.arc(px, py, 2.2, 0, 7); ctx.fill(); }
    } else if (f.type === 'dust') {
      ctx.globalAlpha = (1 - k) * 0.5; ctx.fillStyle = '#d8c49a';
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(f.x + (i - 1.5) * 11 * k - 8, f.y + 2 - k * 4, 9 + k * 8, 4 + k * 3, 0, 0, 7); ctx.fill(); }
    } else if (f.type === 'fire') {
      ctx.globalAlpha = (1 - k) * 0.9;
      for (let i = 0; i < 6; i++) {
        const ph = (k * 1.5 + i * 0.21) % 1, fx0 = f.x + (i - 2.5) * 13, hgt = 26 + (i % 3) * 12;
        ctx.fillStyle = ph < 0.4 ? '#ffd166' : (ph < 0.72 ? '#ff9a3c' : '#e2531f');
        ctx.globalAlpha = (1 - ph) * (1 - k) * 0.95;
        ctx.beginPath(); ctx.moveTo(fx0 - 6, f.y); ctx.quadraticCurveTo(fx0 - 2, f.y - hgt * 0.6, fx0 + Math.sin(k * 18 + i) * 3, f.y - hgt * ph); ctx.quadraticCurveTo(fx0 + 3, f.y - hgt * 0.5, fx0 + 6, f.y); ctx.fill();
      }
    } else if (f.type === 'slash') {
      ctx.globalAlpha = 1 - k; ctx.lineCap = 'round';
      const r = 20 + k * 30, a0 = f.dir > 0 ? -1.15 : Math.PI - 1.15, a1 = f.dir > 0 ? 1.05 : Math.PI + 1.05;
      ctx.strokeStyle = 'rgba(255,236,190,.35)'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(f.x, f.y, r, a0, a1); ctx.stroke();
      ctx.strokeStyle = f.color || '#ffe3a1'; ctx.lineWidth = 3.6; ctx.beginPath(); ctx.arc(f.x, f.y, r, a0, a1); ctx.stroke();
      ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(f.x, f.y, r * 0.86, a1, a0, true); ctx.stroke();
    } else if (f.type === 'thrust') {
      const ang = Math.atan2(f.y1 - f.y0, f.x1 - f.x0), d = Math.hypot(f.x1 - f.x0, f.y1 - f.y0) || 1;
      const reach = d * Math.min(1, 0.4 + k * 0.8);
      const ex = f.x0 + Math.cos(ang) * reach, ey = f.y0 + Math.sin(ang) * reach;
      ctx.globalAlpha = 1 - k * 0.8; ctx.lineCap = 'round';
      const g = ctx.createLinearGradient(f.x0, f.y0, ex, ey); g.addColorStop(0, 'rgba(255,236,190,0)'); g.addColorStop(0.5, f.color || '#ffe3a1'); g.addColorStop(1, '#fffdf0');
      ctx.strokeStyle = g; ctx.lineWidth = 8 * (1 - k * 0.5); ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = '#fffdf0'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + Math.cos(ang) * 12, ey + Math.sin(ang) * 12); ctx.stroke();
    } else if (f.type === 'shield') {
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffe3a1'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(f.x, f.y, (18 + k * 18), 0, 7); ctx.stroke();
      const g = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, 22 + k * 18); g.addColorStop(0, 'rgba(255,230,160,.5)'); g.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, 22 + k * 18, 0, 7); ctx.fill();
    } else if (f.type === 'smash') {
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffb36b'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(f.x, f.y + k * 6, 26 + k * 30, 10 + k * 12, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = 'rgba(255,150,90,' + (0.28 * (1 - k)) + ')'; ctx.beginPath(); ctx.ellipse(f.x, f.y, 26 + k * 30, 12 + k * 14, 0, 0, 7); ctx.fill();
    } else if (f.type === 'magic') {
      // 지면 마법진
      ctx.globalAlpha = 1 - k * 0.8; ctx.strokeStyle = f.color || '#9fdcff'; ctx.lineWidth = 2.2;
      const r = f.r || 34;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, r * (0.7 + k * 0.5), r * (0.7 + k * 0.5) * 0.4, 0, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(f.x, f.y, r * 0.5 * (0.7 + k * 0.5), r * 0.5 * (0.7 + k * 0.5) * 0.4, 0, 0, 7); ctx.stroke();
      for (let i = 0; i < 5; i++) { const a = i * 1.2566 + k * 2; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(a) * r * (0.7 + k * 0.5), f.y + Math.sin(a) * r * (0.7 + k * 0.5) * 0.4); ctx.stroke(); }
      ctx.fillStyle = hexA ? 'rgba(160,220,255,.12)' : 'rgba(160,220,255,.12)'; ctx.beginPath(); ctx.ellipse(f.x, f.y, r * (0.7 + k * 0.5), r * (0.7 + k * 0.5) * 0.4, 0, 0, 7); ctx.fill();
    } else if (f.type === 'projectile') {
      // 화살 / 기운 / 엽전: 발사체가 지면 위를 가로질러 날아간다
      const p = clamp(f.t / f.dur, 0, 1);
      const x = f.x0 + (f.x1 - f.x0) * p, y = f.y0 + (f.y1 - f.y0) * p - Math.sin(p * Math.PI) * (f.arc || 0);
      const ang = Math.atan2((f.y1 - f.y0) - Math.cos(p * Math.PI) * (f.arc || 0) * Math.PI / 2, (f.x1 - f.x0) || 0.01);
      ctx.globalAlpha = 1;
      if (f.kind === 'arrow') {
        ctx.strokeStyle = 'rgba(255,240,200,.35)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x - Math.cos(ang) * 46, y - Math.sin(ang) * 46 + 4); ctx.lineTo(x, y); ctx.stroke();
        ctx.strokeStyle = '#fff0c2'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(x - Math.cos(ang) * 34, y - Math.sin(ang) * 34); ctx.lineTo(x, y); ctx.stroke();
        ctx.fillStyle = '#ffe6a1'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill();
      } else if (f.kind === 'coin') {
        ctx.fillStyle = '#ffd166'; ctx.strokeStyle = '#8a6426'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,209,102,.3)'; ctx.beginPath(); ctx.arc(x - Math.cos(ang) * 12, y - Math.sin(ang) * 12, 4, 0, 7); ctx.fill();
      } else {
        const g = ctx.createRadialGradient(x, y, 1, x, y, 16); g.addColorStop(0, '#fff'); g.addColorStop(0.4, f.color || '#9fdcff'); g.addColorStop(1, 'rgba(120,200,255,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.fill();
        ctx.fillStyle = hexA(f.color || '#9fdcff', 0.25); ctx.beginPath(); ctx.arc(x - Math.cos(ang) * 16, y - Math.sin(ang) * 16, 9, 0, 7); ctx.fill();
      }
    } else if (f.type === 'bolt') {
      // 번개 기둥
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = f.color || '#9fdcff'; ctx.lineWidth = 3.4; ctx.beginPath();
      let bx = f.x, by = f.y - 150;
      for (let i = 0; i < 6; i++) { const nx = bx + (vr() - 0.5) * 18, ny = f.y - ((i + 1) / 6) * 150; ctx.lineTo(nx, ny); bx = nx; by = ny; }
      ctx.stroke();
      ctx.fillStyle = 'rgba(190,230,255,.4)'; ctx.beginPath(); ctx.ellipse(f.x, f.y, 26 * (0.4 + k), 10 * (0.4 + k), 0, 0, 7); ctx.fill();
    } else if (f.type === 'wave') {
      // 충격파 (지면을 퍼지는 원)
      ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = f.color || '#ffcf7a'; ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, 20 + k * (f.r || 90), (20 + k * (f.r || 90)) * 0.42, 0, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }

  function drawBanner(ctx, b) {
    const k = clamp(b.t / b.dur, 0, 1);
    const alpha = k < 0.08 ? k / 0.08 : (k > 0.72 ? (1 - k) / 0.28 : 1);
    if (alpha <= 0) return;
    const pop = 1 + Math.max(0, 0.2 - k) * 1.4;
    ctx.save();
    const cx = B.cw / 2, cy = B.topH + Math.max(24, (B.horizonY - B.topH) * 0.45);
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(cx, cy); ctx.scale(pop, pop);
    const txt = (b.icon ? b.icon + ' ' : '') + b.text;
    ctx.font = '900 ' + Math.round(clamp(B.cw * 0.032, 17, 30)) + 'px "Noto Serif KR", Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(txt).width, rw = tw + 68, rh = Math.max(38, Math.round(clamp(B.cw * 0.045, 34, 52)));
    const lg = ctx.createLinearGradient(-rw / 2, 0, rw / 2, 0);
    lg.addColorStop(0, 'rgba(8,12,14,0)'); lg.addColorStop(0.12, 'rgba(8,12,14,.94)'); lg.addColorStop(0.88, 'rgba(8,12,14,.94)'); lg.addColorStop(1, 'rgba(8,12,14,0)');
    ctx.fillStyle = lg; ctx.fillRect(-rw / 2, -rh / 2, rw, rh);
    ctx.strokeStyle = 'rgba(232,188,99,.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-rw / 2 + 14, -rh / 2); ctx.lineTo(rw / 2 - 14, -rh / 2); ctx.moveTo(-rw / 2 + 14, rh / 2); ctx.lineTo(rw / 2 - 14, rh / 2); ctx.stroke();
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(8,10,10,.85)'; ctx.strokeText(txt, 0, 1);
    ctx.fillStyle = b.color || '#ffe6a1'; ctx.fillText(txt, 0, 1);
    ctx.restore();
  }

  function draw() {
    const S = B.S; const ctx = B.ctx; if (!ctx || !S || !B.cw) return;
    const dpr = B.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, B.cw, B.ch);
    ctx.fillStyle = '#0c1210'; ctx.fillRect(0, 0, B.cw, B.ch);
    // 화면 흔들림
    let shx = 0, shy = 0;
    if (B.shakeT > 0 && B.shake > 0) { const k = Math.min(1, B.shakeT / 0.14); shx = (vr() - 0.5) * 2 * B.shake * k; shy = (vr() - 0.5) * 2 * B.shake * k; }
    ctx.save();
    ctx.translate(shx, shy);
    // 카메라 펀치
    if (B.cam) {
      const kk = Math.max(0, 1 - B.cam.t / B.cam.dur);
      const z = 1 + B.cam.z * kk * kk;
      ctx.translate(B.cam.x, B.cam.y); ctx.scale(z, z); ctx.translate(-B.cam.x, -B.cam.y);
    }
    // 배경 (하늘 띠 + 접지된 지면 + 원근 격자)
    if (B.bgCv) ctx.drawImage(B.bgCv, 0, 0);
    else { ctx.fillStyle = '#2a3a30'; ctx.fillRect(0, 0, B.cw, B.ch); }
    // 보스전 붉은 조명 (지평선 위 풍경 띠에만 옅게)
    if (S.bossDef) {
      const pr = ctx.createLinearGradient(0, B.topH, 0, B.horizonY);
      pr.addColorStop(0, 'rgba(214,72,42,.20)'); pr.addColorStop(1, 'rgba(214,72,42,0)');
      ctx.fillStyle = pr; ctx.fillRect(0, B.topH, B.cw, Math.max(0, B.horizonY - B.topH));
    }
    // 지면 이펙트(마법진·충격파·화염) 먼저 → 유닛 아래에 깔림
    for (const f of S.fx) if (f.type === 'magic' || f.type === 'wave' || f.type === 'smoke') drawFx(ctx, f);
    // 쓰러진·패주 유닛 (땅 위)
    for (const d of S.fallen) drawFallen(ctx, d);
    // 유닛 — 뒤쪽(위쪽 y)부터 깊이 정렬
    const sorted = S.units.filter(u => u.alive).slice().sort((a, b) => a.y - b.y);
    for (const u of sorted) drawUnit(ctx, u, S);
    // 발사체·타격·치유 등 공중 이펙트
    for (const f of S.fx) if (!(f.type === 'magic' || f.type === 'wave' || f.type === 'smoke')) drawFx(ctx, f);
    // 액터 애니메이션 이펙트 (공격/스킬/전술/보스)
    if (S.anim) drawAnimFx(ctx, S, S.anim);
    // 숫자 팝업
    for (const f of S.floats) {
      if (f.delay > 0) continue;
      const k = f.t / f.dur, a = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
      const y = f.y - k * 34;
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center';
      const sz = f.crit ? f.size + Math.round(4 * (1 - Math.min(1, k * 4))) : f.size;
      ctx.font = '900 ' + sz + 'px "Noto Sans KR", "Malgun Gothic", system-ui';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(16,8,6,.88)'; ctx.strokeText(f.text, f.x, y);
      ctx.fillStyle = f.color || '#fff'; ctx.fillText(f.text, f.x, y);
      if (f.tag) { ctx.font = 'bold ' + Math.max(10, Math.round(sz * 0.52)) + 'px "Noto Sans KR", system-ui'; ctx.lineWidth = 3; ctx.strokeText(f.tag, f.x, y + Math.round(sz * 0.72) + 4); ctx.fillStyle = '#ffe6a1'; ctx.fillText(f.tag, f.x, y + Math.round(sz * 0.72) + 4); }
      ctx.restore();
    }
    ctx.restore();
    // 전술·스킬 배너 (화면 좌표)
    if (S.banner) drawBanner(ctx, S.banner);
    // 전투 불가 안내(상태)
    if (S.paused) {
      ctx.save(); ctx.fillStyle = 'rgba(4,10,11,.55)'; ctx.fillRect(0, 0, B.cw, B.ch);
      ctx.fillStyle = '#f3e8cc'; ctx.font = 'bold 24px "Noto Serif KR", serif'; ctx.textAlign = 'center'; ctx.fillText('일시정지', B.cw / 2, B.ch / 2);
      ctx.restore();
    }
  }

  // 액터 기준 공격·스킬 연출 (발사체·궤적·베기)
  function drawAnimFx(ctx, S, a) {
    const actor = byUid(a.actorUid); if (!actor) return;
    const tgt = a.target || (a.targetUid ? byUid(a.targetUid) : null);
    const dir = actor.side === 'ally' ? 1 : -1;
    const ax = actor.x + dir * (actor.H || 70) * 0.22, ay = actor.y - (actor.H || 70) * 0.46;
    const fxT = a.t;
    if (a.type === 'attack') {
      if (a.fxKind === 'arrow' || a.fxKind === 'orb' || a.fxKind === 'talisman' || a.fxKind === 'spirit' || a.fxKind === 'coin') {
        // 발사체 — impactAt까지 비행
        if (tgt && fxT >= 0.06 && fxT <= a.impactAt + 0.04) {
          const p = clamp((fxT - 0.06) / Math.max(0.05, a.impactAt - 0.06), 0, 1);
          drawProjectile(ctx, { kind: a.fxKind === 'arrow' ? 'arrow' : (a.fxKind === 'coin' ? 'coin' : 'orb'), color: a.fxKind === 'talisman' ? '#ffe38a' : (a.fxKind === 'spirit' ? '#c8a2ff' : (a.fxKind === 'coin' ? '#ffd166' : (actor.side === 'ally' ? '#9fdcff' : '#ff9a7a'))), x0: ax, y0: ay, x1: tgt.x, y1: tgt.y - (tgt.H || 70) * 0.46, arc: a.fxKind === 'arrow' ? 16 : 30, p });
        }
        if (a.fxKind !== 'arrow' && fxT >= 0.02 && fxT < a.impactAt && actor.alive) drawFx(ctx, { type: 'magic', x: actor.x, y: actor.y - 2, r: 30, color: a.fxKind === 'talisman' ? '#ffe38a' : (a.fxKind === 'spirit' ? '#c8a2ff' : '#8fd8ff'), t: fxT, dur: a.impactAt + 0.1 });
      } else if (tgt && fxT >= a.impactAt && fxT <= a.impactAt + 0.3) {
        const tt = fxT - a.impactAt, at = { x: tgt.x, y: tgt.y - (tgt.H || 70) * 0.44 };
        if (a.fxKind === 'thrust') { drawFx(ctx, { type: 'thrust', x0: ax, y0: ay, x1: at.x, y1: at.y, color: '#ffe3a1', t: tt, dur: 0.28 }); }
        else if (a.fxKind === 'shield') { drawFx(ctx, { type: 'shield', x: at.x, y: at.y, t: tt, dur: 0.26 }); drawFx(ctx, { type: 'wave', x: tgt.x, y: tgt.y, r: 46, color: '#ffe3a1', t: tt, dur: 0.3 }); }
        else if (a.fxKind === 'blunt') { drawFx(ctx, { type: 'wave', x: tgt.x, y: tgt.y, r: 52, color: '#ffcf9a', t: tt, dur: 0.3 }); }
        else if (a.fxKind === 'smash') { drawFx(ctx, { type: 'smash', x: tgt.x, y: tgt.y - 2, t: tt, dur: 0.36 }); drawFx(ctx, { type: 'wave', x: tgt.x, y: tgt.y, r: 80, color: '#ff9a7a', t: tt, dur: 0.4 }); }
        else { drawFx(ctx, { type: 'slash', x: at.x, y: at.y, dir, color: '#ffe3a1', t: tt, dur: 0.26 }); }
      }
    } else if (a.type === 'skill') {
      const targets = (a.targets || []).map(byUid).filter(Boolean);
      const sk = DS.SKILLS[a.skillId] || {};
      if (fxT >= 0.04 && fxT <= a.impactAt + 0.25) {
        const tt = fxT - 0.04;
        // 시전자 발밑 마법진
        drawFx(ctx, { type: 'magic', x: actor.x, y: actor.y - 2, r: (actor.H || 70) * 0.5 * 1.1, color: a.color, t: Math.min(tt, a.impactAt + 0.1), dur: a.impactAt + 0.14 });
        if (a.kind === 'heal' || a.kind === 'heal_aoe' || a.kind === 'revive') {
          for (const tg of targets) if (tg.alive) drawFx(ctx, { type: 'heal', x: tg.x, y: tg.y, t: tt, dur: 0.75 });
        } else if (a.kind === 'buff_self' || a.kind === 'buff_party' || a.kind === 'taunt') {
          for (const tg of targets) drawFx(ctx, { type: 'ring', x: tg.x, y: tg.y - 2, r: 34, color: '#ffd166', t: tt, dur: 0.6 });
        } else if (a.kind === 'debuff_enemy') {
          for (const tg of targets) drawFx(ctx, { type: 'ring', x: tg.x, y: tg.y - 2, r: 32, color: '#c7a4ff', t: tt, dur: 0.6 });
        } else if (a.kind === 'summon' || a.kind === 'summon_aoe') {
          for (const tg of targets) drawFx(ctx, { type: 'magic', x: tg.x, y: tg.y - 2, r: 40, color: '#c8a2ff', t: tt, dur: 0.7 });
        } else {
          // 공격 스킬: impact 전후 대상 위로 궤적/폭발
          if (fxT >= a.impactAt - 0.12) {
            for (const tg of targets) {
              if (sk.magic) drawFx(ctx, { type: 'bolt', x: tg.x, y: tg.y - (tg.H || 70) * 0.4, color: a.color, t: Math.max(0, tt - (a.impactAt - 0.16)), dur: 0.36 });
              else drawFx(ctx, { type: 'slash', x: tg.x, y: tg.y - (tg.H || 70) * 0.42, dir, color: a.color, t: Math.max(0, tt - (a.impactAt - 0.16)), dur: 0.34 });
              drawFx(ctx, { type: 'wave', x: tg.x, y: tg.y, r: 46, color: a.color, t: Math.max(0, tt - (a.impactAt - 0.16)), dur: 0.36 });
            }
          }
        }
      }
    } else if (a.type === 'tactic') {
      const allies = S.units.filter(u => u.side === 'ally' && u.alive);
      const foes = S.units.filter(u => u.side === 'enemy' && u.alive);
      const tt = Math.max(0, fxT - 0.1);
      if (a.tacticId === 'volley') {
        // 궁병들 위로 화살 다발이 적진으로 날아간다
        const shooters = allies.filter(u => isRangedRole(u));
        const tgts = (a.targets || []).map(byUid).filter(Boolean);
        if (shooters.length && tgts.length) {
          const p = clamp(fxT / a.impactAt, 0, 1);
          for (let i = 0; i < Math.min(shooters.length, 4); i++) {
            const sh = shooters[i], tg = tgts[i % tgts.length];
            drawProjectile(ctx, { kind: 'arrow', color: '#ffe6a1', x0: sh.x, y0: sh.y - (sh.H || 70) * 0.55, x1: tg.x + (i - 1) * 10, y1: tg.y - (tg.H || 70) * 0.45, arc: 34, p: clamp(p * 1.1 - i * 0.05, 0, 1) });
          }
        }
        for (const tg of tgts) drawFx(ctx, { type: 'hit', x: tg.x, y: tg.y - (tg.H || 70) * 0.42, color: '#ffe6a1', t: Math.max(0, tt - a.impactAt + 0.1), dur: 0.26 });
      } else if (a.tacticId === 'fire') {
        for (const tg of foes) if (tg.zone === 'front') drawFx(ctx, { type: 'fire', x: tg.x, y: tg.y - 4, t: tt, dur: 0.95 });
        for (const tg of foes) if (tg.zone === 'front') drawFx(ctx, { type: 'magic', x: tg.x, y: tg.y - 2, r: 38, color: '#ff9a3c', t: tt, dur: 0.8 });
      } else if (a.tacticId === 'charge') {
        for (const al of allies) { if (!isRangedRole(al)) drawFx(ctx, { type: 'dust', x: al.x - dir * 14, y: al.y, t: tt, dur: 0.55 }); }
        for (const tg of foes) if (tg.alive && tg.zone === 'front') {
          drawFx(ctx, { type: 'wave', x: tg.x, y: tg.y, r: 60, color: '#ffd166', t: Math.max(0, tt - 0.2), dur: 0.42 });
          drawFx(ctx, { type: 'slash', x: tg.x, y: tg.y - (tg.H || 70) * 0.42, dir, color: '#ffe3a1', t: Math.max(0, tt - 0.2), dur: 0.34 });
        }
      } else if (a.tacticId === 'rally') {
        for (const al of allies) { drawFx(ctx, { type: 'ring', x: al.x, y: al.y - 2, r: 36, color: '#8ff0c0', t: tt, dur: 0.7 }); drawFx(ctx, { type: 'heal', x: al.x, y: al.y, t: tt, dur: 0.7 }); }
      }
    } else if (a.type === 'boss') {
      const tgts = (a.targets || []).map(byUid).filter(Boolean);
      const tt = Math.max(0, fxT - (a.impactAt - 0.16));
      if (fxT >= a.impactAt - 0.16) {
        for (const tg of tgts) {
          const p = a.pattern || {};
          if (p.kind === 'snipe' || p.kind === 'drain' || p.kind === 'chain') drawFx(ctx, { type: 'bolt', x: tg.x, y: tg.y - (tg.H || 70) * 0.4, color: a.color, t: tt, dur: 0.42 });
          else if (p.kind === 'aoe_field') { drawFx(ctx, { type: 'fire', x: tg.x, y: tg.y - 4, t: tt, dur: 0.85 }); drawFx(ctx, { type: 'wave', x: tg.x, y: tg.y, r: 52, color: '#ff9a7a', t: tt, dur: 0.42 }); }
          else if (p.kind === 'summon') { }
          else { drawFx(ctx, { type: 'smash', x: tg.x, y: tg.y - 2, t: tt, dur: 0.4 }); drawFx(ctx, { type: 'wave', x: tg.x, y: tg.y, r: 84, color: '#ff9a7a', t: tt, dur: 0.46 }); }
        }
        if ((a.pattern || {}).kind === 'summon') { for (const e of S.units) if (e.side === 'enemy' && e.alive && e.summoned) drawFx(ctx, { type: 'magic', x: e.x, y: e.y - 2, r: 36, color: '#ff9a7a', t: tt, dur: 0.7 }); }
      }
    }
  }
  function drawProjectile(ctx, o) {
    const x = o.x0 + (o.x1 - o.x0) * o.p, y = o.y0 + (o.y1 - o.y0) * o.p - Math.sin(o.p * Math.PI) * (o.arc || 0);
    const ang = Math.atan2(o.y1 - o.y0, o.x1 - o.x0);
    ctx.save();
    if (o.kind === 'arrow') {
      ctx.strokeStyle = 'rgba(255,240,200,.30)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x - Math.cos(ang) * 40, y - Math.sin(ang) * 40 + 2); ctx.lineTo(x, y); ctx.stroke();
      ctx.strokeStyle = '#fff0c2'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x - Math.cos(ang) * 30, y - Math.sin(ang) * 30); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = '#ffe6a1'; ctx.beginPath(); ctx.arc(x, y, 2.8, 0, 7); ctx.fill();
    } else if (o.kind === 'coin') {
      ctx.fillStyle = '#ffd166'; ctx.strokeStyle = '#8a6426'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill(); ctx.stroke();
    } else {
      const g = ctx.createRadialGradient(x, y, 1, x, y, 15); g.addColorStop(0, '#fff'); g.addColorStop(0.4, o.color || '#9fdcff'); g.addColorStop(1, 'rgba(120,200,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill();
      ctx.fillStyle = hexA(o.color || '#9fdcff', 0.22); ctx.beginPath(); ctx.arc(x - Math.cos(ang) * 14, y - Math.sin(ang) * 14, 8, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  /* ============================================================
     HUD (DOM)
     ============================================================ */
  function fmtTime(sec) { const s = Math.max(0, Math.floor(sec || 0)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  function escH(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  let lastOrderSig = '';
  function updateHud(force) {
    const S = B.S; if (!S || B.headless) return;
    const el = id => document.getElementById(id);
    const setTxt = (id, t) => { const e = el(id); if (e && e.textContent !== t) e.textContent = t; };
    // 하단 서브메뉴 등으로 패널 높이가 바뀌면 무대(지평선·행 위치)를 다시 잡는다
    try {
      const te = el('battleTop'), be = el('battleBottom');
      const th = te ? te.offsetHeight : 0, bh = be ? be.offsetHeight : 0;
      if (B.cw && (Math.abs(th - B.topH) > 6 || Math.abs(bh - B.botH) > 6)) { measureArena(); paintBattleBg(); layoutUnits(false); lastOrderSig = ''; }
    } catch (e) { }
    const allies = S.units.filter(u => u.side === 'ally');
    const enemies = S.units.filter(u => u.side === 'enemy');
    const aAlive = allies.filter(u => u.alive).length, eAlive = enemies.filter(u => u.alive).length;
    const boss = enemies.find(u => u.isBoss) || null;
    const aSold = sideSoldiers('ally'), eSold = sideSoldiers('enemy');
    const aTot = Math.max(1, S.initSoldiers.ally), eTot = Math.max(1, S.initSoldiers.enemy);
    const active = byUid(S.activeUid);
    // 상단: 라운드·차례
    setTxt('btRound', S.round + '라운드');
    let phase = '';
    if (S.finishing) phase = '전투 종료';
    else if (S.anim) phase = (byUid(S.anim.actorUid) ? byUid(S.anim.actorUid).name : '') + ' 행동 중…';
    else if (S.waiting && active) phase = active.name + ' 차례 — 명령을 고르세요';
    else if (active) phase = active.name + ' 차례' + (active.side === 'enemy' ? ' (적)' : '');
    else phase = '전투 준비';
    setTxt('btPhase', phase);
    const phEl = el('btPhase'); if (phEl) phEl.className = 'bt-phase' + (S.waiting ? ' ally' : (active && active.side === 'enemy' ? ' enemy' : ''));
    // 행동 순서 바
    const orderEl = el('btOrder');
    if (orderEl) {
      const list = [];
      if (S.order && S.order.length) {
        for (let i = Math.max(0, S.turnIdx); i < S.order.length && list.length < 8; i++) {
          const u = byUid(S.order[i]); if (u && u.alive) list.push({ u, cur: i === S.turnIdx });
        }
        if (list.length < 4) {
          for (const uid of S.order.slice(0, 8)) { const u = byUid(uid); if (u && u.alive && !list.some(x => x.u === u)) list.push({ u, cur: false }); if (list.length >= 6) break; }
        }
      }
      const sig = list.map(x => x.u.uid + (x.cur ? '*' : '')).join('|');
      if (force || sig !== lastOrderSig) {
        lastOrderSig = sig;
        orderEl.innerHTML = list.map(x => {
          const u = x.u;
          const glyph = u.side === 'ally' ? (u.refType === 'hero' ? '주' : (ROLE_GLYPH[u.cls] || '·')) : (u.isBoss ? '☠' : '적');
          const src = u.portrait && !u.isBoss ? u.portrait : (u.isBoss && u.boss ? u.boss.portrait : null);
          return '<span class="ord ' + (u.side === 'ally' ? 'a' : 'e') + (x.cur ? ' cur' : '') + (u.isBoss ? ' boss' : '') + '">' +
            (src ? '<img src="' + escH(src) + '" alt="">' : '<i>' + glyph + '</i>') +
            '<b>' + escH((u.name || '').slice(0, 4)) + '</b></span>';
        }).join('');
      }
    }
    // 중앙 HUD
    setTxt('btName', S.title);
    setTxt('btLv', 'Lv.' + (S.bossDef ? S.bossDef.lv : (S.encounter ? S.encounter.lv : (S.huntLv || 1))));
    setTxt('bAliveA', String(aSold)); setTxt('bAliveE', String(eSold));
    const ab = el('bAliveABar'), eb = el('bAliveEBar');
    if (ab) ab.style.width = Math.min(100, Math.round(aSold / aTot * 100)) + '%';
    if (eb) eb.style.width = Math.min(100, Math.round(eSold / eTot * 100)) + '%';
    const poolA = hpPool('ally'), poolE = hpPool('enemy');
    const share = (poolA.cur + poolE.cur) > 0 ? poolA.cur / (poolA.cur + poolE.cur) : 0.5;
    const balA = el('bBalA'), balE = el('bBalE');
    if (balA) balA.style.width = Math.max(3, Math.round(share * 100)) + '%';
    if (balE) balE.style.width = Math.max(3, Math.round((1 - share) * 100)) + '%';
    const avgMor = side => { const arr = S.units.filter(u => u.side === side && u.alive); if (!arr.length) return 0; return arr.reduce((a, u) => a + (u.morale || 0), 0) / arr.length; };
    const mbA = el('bMoraleABar'), mbE = el('bMoraleEBar');
    if (mbA) mbA.style.width = Math.round(clamp(avgMor('ally'), 0, 100)) + '%';
    if (mbE) mbE.style.width = Math.round(clamp(avgMor('enemy'), 0, 100)) + '%';
    setTxt('btSub', '아군 ' + aAlive + '부대 · 적 ' + eAlive + '부대 · ' + fmtTime(S.t));
    const bossBar = el('btBossBar');
    if (bossBar) {
      if (boss) {
        bossBar.classList.remove('hidden');
        setTxt('btBossName', boss.name);
        setTxt('btBossHp', DS.fmt(Math.max(0, Math.ceil(boss.hp))) + ' / ' + DS.fmt(boss.maxHp) + ' (' + Math.ceil(Math.max(0, boss.hp) / boss.maxHp * 100) + '%)');
        const bf = el('btBossFill'); if (bf) bf.style.width = Math.max(0, Math.min(100, boss.hp / boss.maxHp * 100)) + '%';
      } else bossBar.classList.add('hidden');
    }
    const bs = el('btSpeed'); if (bs) { setTxt('btSpeed', S.speed + '×'); bs.classList.toggle('on', S.speed > 1); }
    const ba = el('btAuto'); if (ba) { setTxt('btAuto', S.auto ? '자동 ON' : '자동 OFF'); ba.classList.toggle('on', S.auto); }
    const br = el('btResult'); if (br) { br.classList.toggle('off', S.done); br.classList.toggle('busy', !!S.resolving); }

    // 하단: 현재 유닛 정보 + 대상
    const isPlayerTurn = S.waiting && active && active.side === 'ally' && active.refType !== 'summon' && !S.anim;
    const info = el('bbInfo');
    if (info) {
      if (active) {
        const tgt = byUid(S.targetUid);
        const hpPct = Math.round(active.hp / Math.max(1, active.maxHp) * 100);
        let html = '<div class="bb-line"><b class="bb-name">' + escH(active.name) + '</b><span class="bb-lv">' + (active.isBoss ? 'BOSS ' : '') + 'Lv.' + active.level + '</span>' +
          (active.side === 'ally' ? '<span class="bb-role2">' + (active.refType === 'hero' ? '상단주' : (ROLE_KR[active.cls] || '용병')) + ' · ' + (ROLE[active.role] ? ROLE[active.role].name : '') + '</span>' : '') +
          (active.defending ? '<span class="bb-badge">🛡 방어</span>' : '') + '</div>' +
          '<div class="bb-bars"><span class="bb-hp"><i style="width:' + hpPct + '%"></i></span><span class="bb-num">HP ' + Math.ceil(Math.max(0, active.hp)) + ' / ' + active.maxHp + '</span>' +
          (active.maxMp > 0 && active.side === 'ally' ? '<span class="bb-mp"><i style="width:' + Math.round(active.mp / Math.max(1, active.maxMp) * 100) + '%"></i></span><span class="bb-num">MP ' + Math.floor(active.mp) + '</span>' : '') + '</div>';
        if (isPlayerTurn) {
          html += '<div class="bb-hint">' + (tgt ? '🎯 <b>' + escH(tgt.name) + '</b> (HP ' + Math.ceil(tgt.hp) + '/' + tgt.maxHp + ') · ' + (COUNTER[active.role] && COUNTER[active.role][tgt.role] > 1.1 ? '<span class="adv">상성 우위 ▲</span>' : (COUNTER[active.role] && COUNTER[active.role][tgt.role] < 0.9 ? '<span class="dis">상성 열위 ▼</span>' : '상성 동등')) + ' · 적을 눌러 대상 변경' : '행동을 기다리는 중…') + '</div>';
        } else if (S.auto && active.side === 'ally') html += '<div class="bb-hint">자동 진행 중 — 직접 지휘하려면 <b>자동 OFF</b></div>';
        else html += '<div class="bb-hint dim">' + escH(S.msg || '') + '</div>';
        if (info.getAttribute('data-sig') !== html) { info.innerHTML = html; info.setAttribute('data-sig', html); }
      } else if (info.getAttribute('data-sig') !== 'none') { info.innerHTML = '<div class="bb-line"><b class="bb-name">전투 준비</b></div>'; info.setAttribute('data-sig', 'none'); }
    }
    // 초상화
    const pi = el('bbPortrait'), roleEl = el('bbRole');
    if (pi) {
      const srcU = active || allies.find(u => u.refType === 'hero');
      const src = srcU && (srcU.portrait || (srcU.boss && srcU.boss.portrait));
      if (src) { if (pi.getAttribute('data-src') !== src) { pi.src = src; pi.setAttribute('data-src', src); } pi.classList.remove('off'); } else pi.classList.add('off');
      if (roleEl) roleEl.textContent = srcU ? (srcU.refType === 'hero' ? '상단주' : (srcU.isBoss ? '보스' : (srcU.refType === 'summon' ? '영체' : (ROLE_KR[srcU.cls] || '적')))) : '';
    }
    // 대상 버튼
    const tb = el('bbTargetBtn');
    if (tb) { const tgt = byUid(S.targetUid); tb.classList.toggle('hidden', !(active && active.side === 'ally')); tb.innerHTML = '🎯 ' + (tgt ? escH(tgt.name) : '대상 없음'); }
    // 명령 버튼 상태
    const cmdBox = el('bbCmd');
    if (cmdBox) {
      cmdBox.classList.toggle('lock', !isPlayerTurn);
      const atkSub = el('bcAttackSub'); if (atkSub) { const tgt = byUid(S.targetUid); atkSub.textContent = tgt ? tgt.name.slice(0, 5) : '기본'; }
      const skSub = el('bcSkillSub'); if (skSub) skSub.textContent = active && active.skills ? active.skills.length + '개' : '—';
      const potEl = el('btPot'); if (potEl) { const st = DS.g; const n = st ? ((st.inv.potions.p_heal_s || 0) + (st.inv.potions.p_heal_m || 0) + (st.inv.potions.p_heal_l || 0)) : 0; potEl.textContent = '×' + n; }
      const ts = el('bcTacticSub'); if (ts) { const ready = TACTIC_ORDER.filter(id => tacticReady(id)).length; ts.textContent = ready ? ready + '종 준비' : '쿨다운'; }
      const skBtn = el('bcSkill'); if (skBtn) skBtn.classList.toggle('open', S.menu === 'skill');
      const tcBtn = el('bcTactic'); if (tcBtn) tcBtn.classList.toggle('open', S.menu === 'tactic');
    }
    // 서브메뉴: 스킬 / 전술
    const sub = el('bbSub');
    if (sub) {
      let html = '', sig = 'none';
      if (isPlayerTurn && S.menu === 'skill' && active) {
        sig = 'sk|' + active.uid + '|' + active.skills.join(',') + '|' + Math.floor(active.mp) + '|' + JSON.stringify(active.skillCds);
        for (const sid of active.skills) {
          const sk = DS.SKILLS[sid]; if (!sk) continue;
          const rd = skillReady(active, sid);
          const cd = active.skillCds[sid] || 0;
          const kind = skillKindLabel(sk);
          html += '<button class="subbtn sk' + (rd.ok ? '' : ' off') + '" data-act="b-skill" data-a="' + sid + '" ' + (rd.ok ? '' : 'disabled') + '>' +
            '<span class="sk-nm"><i>' + kind + '</i>' + escH(sk.name) + '</span>' +
            '<small>' + (cd > 0 ? '⏳ ' + cd + '턴' : (active.mp < sk.mp ? '⚠ 마력 부족' : 'MP ' + sk.mp + ' · ' + Math.round((sk.power || 0) * 100) + '%')) + '</small></button>';
        }
      } else if (isPlayerTurn && S.menu === 'tactic' && active) {
        sig = 'tc|' + TACTIC_ORDER.map(id => (S.tactics[id] || 0)).join(',');
        for (const id of TACTIC_ORDER) {
          const T = TUNE.TACTIC[id]; const cd = S.tactics[id] || 0;
          html += '<button class="subbtn tc' + (cd <= 0 ? '' : ' off') + '" data-act="b-tactic" data-a="' + id + '" ' + (cd <= 0 ? '' : 'disabled') + '>' +
            '<span class="sk-nm"><i>' + T.icon + '</i>' + T.name + '</span>' +
            '<small>' + (cd > 0 ? '⏳ ' + cd + '라운드' : T.desc) + '</small></button>';
        }
      }
      if (sub.getAttribute('data-sig') !== sig) { sub.innerHTML = html; sub.setAttribute('data-sig', sig); }
      sub.classList.toggle('hidden', sig === 'none');
    }
  }
  B.updateHud = function () { updateHud(true); };

  /* ---------- 입력 (캔버스 탭: 적 탭=대상 지정, 아군 탭=살펴보기) ---------- */
  function canvasPoint(e) { const r = B.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function pickUnit(x, y) {
    const S = B.S; if (!S) return null;
    let best = null, bd = 1e9;
    for (const u of S.units) {
      if (!u.alive) continue;
      const H = u.H || 70, hw = Math.max(H * 0.28, 22);
      const cx = u.x, cy = u.y - H * 0.5;
      const dx = Math.abs(x - cx), dy = Math.abs(y - cy);
      if (dx < hw && dy < H * 0.55) { const d = Math.hypot(x - cx, y - cy); if (d < bd) { bd = d; best = u; } }
    }
    return best;
  }
  function onDown(e) { if (!B.active) return; const p = canvasPoint(e); B.pointer = p; }
  function onUp(e) {
    if (!B.active || !B.S || !B.pointer) { B.pointer = null; return; }
    const p = canvasPoint(e); const d = Math.hypot(p.x - B.pointer.x, p.y - B.pointer.y); B.pointer = null;
    if (d > 14) return;
    const u = pickUnit(p.x, p.y);
    if (!u) return;
    const S = B.S;
    if (u.side === 'enemy') B.cmdTarget(u.uid); else B.cmdSelect(u.uid);
  }
  function onBattleKey(e) {
    if (!B.active || !B.S || B.S.done) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const S = B.S;
    if (e.code === 'Digit1') { B.cmdAttack(); e.preventDefault(); }
    else if (e.code === 'Digit2') { B.cmdMenu('skill'); e.preventDefault(); }
    else if (e.code === 'Digit3') { B.cmdDefend(); e.preventDefault(); }
    else if (e.code === 'Digit4') { B.cmdMenu('tactic'); e.preventDefault(); }
    else if (e.code === 'Digit5') { B.cmdPotion(); e.preventDefault(); }
    else if (e.code === 'Tab') { B.cmdTargetCycle(); e.preventDefault(); }
    else if (e.code === 'Space') { B.cmdAuto(); e.preventDefault(); }
  }
  B.init = function (canvas) {
    B.canvas = canvas; B.ctx = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', function () { B.pointer = null; });
    window.addEventListener('resize', function () { if (B.active) B.resize(true); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { if (B.active) B.resize(true); }, 120); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { if (B.active) B.resize(true); });
    document.addEventListener('keydown', onBattleKey);
    B.initialized = true;
  };
  B.resize = function (relayout) {
    if (!B.canvas) return;
    const wrap = B.canvas.parentElement;
    const cw = wrap.clientWidth || window.innerWidth, ch = wrap.clientHeight || window.innerHeight;
    if (cw <= 0 || ch <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    B.cw = cw; B.ch = ch; B.dpr = dpr;
    B.canvas.width = Math.round(cw * dpr); B.canvas.height = Math.round(ch * dpr);
    measureArena();
    paintBattleBg();
    if (B.S) layoutUnits(false);
  };
  B.arenaInfo = function () { return { cw: B.cw, ch: B.ch, topH: B.topH, botH: B.botH, horizonY: B.horizonY, groundTop: B.groundTop, groundBot: B.groundBot, rows: B.rowY }; };

  /* ---------- 검증/밸런스용 ---------- */
  B.debug = function () {
    const S = B.S; if (!S) return null;
    return {
      round: S.round, turnIdx: S.turnIdx, activeUid: S.activeUid, waiting: S.waiting, auto: S.auto, speed: S.speed,
      targetUid: S.targetUid, menu: S.menu, anim: S.anim ? S.anim.type : null, scaleAlly: S.scaleAlly, scaleEnemy: S.scaleEnemy, targetRounds: S.targetRounds,
      arena: B.arenaInfo(),
      allies: S.units.filter(u => u.side === 'ally').map(u => ({ uid: u.uid, name: u.name, cls: u.cls, role: u.role, zone: u.zone, hp: Math.ceil(u.hp), maxHp: u.maxHp, mp: Math.floor(u.mp), alive: u.alive, x: Math.round(u.x), y: Math.round(u.y), H: Math.round(u.H), morale: Math.round(u.morale) })),
      enemies: S.units.filter(u => u.side === 'enemy').map(u => ({ uid: u.uid, name: u.name, role: u.role, zone: u.zone, hp: Math.ceil(u.hp), maxHp: u.maxHp, alive: u.alive, isBoss: !!u.isBoss, x: Math.round(u.x), y: Math.round(u.y), H: Math.round(u.H) })),
      order: S.order.slice(), kpi: S.endResult ? null : undefined
    };
  };
  // 헤드리스 즉시 시뮬 (밸런스 측정용): opts {kind, nodeId, huntIdx, level, mercs, tactics, seed}
  B.simulate = function (opts) {
    opts = opts || {};
    const prevHeadless = B.headless, prevOnEnd = B.onEnd, prevActive = B.active, prevS = B.S;
    B.headless = true; B.lastResult = null;
    const st = DS.g;
    if (opts.setup) opts.setup(st);
    const seed = opts.seed != null ? opts.seed : 12345;
    const r = B.start(Object.assign({}, opts, { seed }));
    if (!r.ok) { B.headless = prevHeadless; return { ok: false, msg: r.msg }; }
    const S = B.S; S.sync = true; S.auto = opts.auto !== false; S.sync = true;
    // 수동 전술 정책 옵션(tactics:true)이면 매 라운드 가능한 전술을 자동 사용
    let guard = 0;
    try {
      startRound(true); nextTurn();
      while (!S.endResult && guard++ < 2000) {
        if (S.pendingUid) { const u = byUid(S.pendingUid); S.pendingUid = null; if (u && u.alive) aiAct(u); continue; }
        if (S.waiting) { const u = byUid(S.activeUid); S.waiting = false; if (u && u.alive) aiAct(u); continue; }
        const cur = byUid(S.activeUid);
        if (cur && cur.alive) aiAct(cur); else nextTurn();
      }
      if (!S.endResult) S.endResult = { win: false, retreat: false, timeout: true };
    } finally {
      finish();
    }
    const res = B.lastResult;
    B.headless = prevHeadless; B.onEnd = prevOnEnd; B.active = prevActive; B.S = prevS;
    if (!prevHeadless) document.body.classList.remove('in-battle');
    return Object.assign({ ok: true }, res);
  };
})();
