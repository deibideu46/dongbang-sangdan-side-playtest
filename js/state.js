'use strict';
/* ============================================================
   동방상단 — 상태·계산·저장
   ============================================================ */
(function () {
  const DS = window.DS;
  const SLOTS = DS.SLOTS.map(s => s.id);

  /* ---------- v7: 성별 판정 · 성별별 주인공 아트 선택 ---------- */
  DS.genderKey = function (st) {
    const g = String(st && st.gender != null ? st.gender : '').trim().toLowerCase();
    if (g === '여' || g === '여성' || g === 'female' || g === 'f' || g === 'woman' || g === 'w' || g === 'y') return 'female';
    return 'male';
  };
  DS.isFemale = function (st) { return DS.genderKey(st) === 'female'; };
  DS.normGender = function (g) { return DS.genderKey({ gender: g }) === 'female' ? '여' : '남'; };
  DS.genderLabel = function (st) { return DS.isFemale(st) ? '여성' : '남성'; };
  DS.heroClassDef = function (st) { return DS.HERO_CLASSES[st && st.heroClass] || DS.HERO_CLASSES.leader; };
  DS.heroPortrait = function (st) { const c = DS.heroClassDef(st); return (DS.isFemale(st) && c.portraitF) ? c.portraitF : c.portrait; };
  DS.heroSprite = function (st) { const c = DS.heroClassDef(st); return (DS.isFemale(st) && c.spriteF) ? c.spriteF : (c.sprite || ('img/sprites/hero_' + c.id + '.webp')); };

  /* ---------- 새 게임 ---------- */
  DS.newState = function (opts) {
    const cls = DS.HERO_CLASSES[opts.heroClass] || DS.HERO_CLASSES.leader;
    const now = Date.now();
    const st = {
      version: DS.VERSION,
      createdAt: now, updatedAt: now, playTime: 0,
      name: opts.name || '상단주',
      gender: DS.normGender(opts.gender),
      origin: opts.origin || '조선',
      heroClass: cls.id,
      appearance: opts.appearance || 0,
      hero: { lv: 1, exp: 0, statPoints: 0, stats: Object.assign({}, cls.base), hp: 0, mp: 0, equip: {} },
      gold: 900, fame: 0,
      node: 'hanyang', visited: ['hanyang'],
      party: [],
      mercs: {}, nextMercId: 1,
      inv: { goods: {}, cost: {}, mats: {}, potions: { p_heal_s: 3, p_mp: 1 }, equips: [], uidSeq: 1 },
      warehouse: { goods: {}, mats: {}, equips: [] },
      market: {}, marketTimer: 0,
      fac: {},
      quests: { accepted: [], claimed: [] },
      codex: { bosses: {}, monsters: {}, mercs: {}, goods: {}, equips: {} },
      bossClears: {},
      trade: { revenue: 0, cost: 0, deals: [] },
      vehicles: { horse: 0, cart: 0, ship: 0 },
      stats: { soldTotal: 0, soldByGood: {}, boughtTotal: 0, hired: 0, promotions: 0, battlesWon: 0, battlesLost: 0, bossKills: 0, travelCount: 0, distance: 0, crafted: 0 },
      flags: {},
      settings: { sound: true, autoBattle: true, speed: 1, v8auto: true },
      travel: null, encounter: null, encounterCd: 0,
      fieldPos: null,
      fieldView: null,      // v8: 사용자가 고른 필드 시점 { view, zoomMul } — 전투/재진입 후에도 유지
      formation: {},        // v8: 용병별 진형(전열 'front' / 후열 'back') 저장
      savedAt: 0
    };
    for (const n of DS.NODES) {
      st.market[n.id] = {};
      for (const g of DS.GOODS) st.market[n.id][g.id] = { m: 1, t: 0 };
      st.fac[n.id] = {};
    }
    // 시작 용병 2명 (창병 1, 궁병 1)
    DS.grantMerc(st, 'spear', 1, '돌쇠');
    DS.grantMerc(st, 'archer', 1, '매화');
    for (const k of SLOTS) st.hero.equip[k] = null;
    st.hero.hp = DS.heroStats(st).maxHp;
    st.hero.mp = DS.heroStats(st).maxMp;
    st.codex.goods.ginseng = st.codex.goods.hanji = st.codex.goods.celadon = st.codex.goods.grain = st.codex.goods.herb = st.codex.goods.silk = true;
    st.codex.mercs.spear_0 = true; st.codex.mercs.archer_0 = true;
    return st;
  };

  DS.grantMerc = function (st, classId, lv, fixedName) {
    const c = DS.MERC_CLASSES[classId];
    const id = 'm' + (st.nextMercId++);
    const activeCount = Object.values(st.mercs).filter(m => m.active).length;
    const m = {
      id, classId, tier: 0, lv: lv || 1, exp: 0,
      name: fixedName || (DS.MERC_NAMES[(st.nextMercId * 7 + classId.length) % DS.MERC_NAMES.length] + ' ' + st.nextMercId),
      active: activeCount < 11,
      hp: 0, mp: 0, equip: {}
    };
    for (const k of SLOTS) m.equip[k] = null;
    st.mercs[id] = m;
    const ms = DS.mercStats(st, m);
    m.hp = ms.maxHp; m.mp = ms.maxMp;
    st.codex.mercs[classId + '_0'] = true;
    return m;
  };

  /* ---------- 장비 보너스 ---------- */
  DS.itemAt = function (st, uid) { return st.inv.equips.find(e => e.uid === uid) || null; };
  DS.equipStats = function (st, uid) {
    const e = DS.itemAt(st, uid); if (!e) return null;
    const def = DS.EQUIP[e.itemId]; if (!def) return null;
    const mult = 1 + 0.12 * (e.enh || 0);
    const out = { atk: 0, def: 0, hp: 0, mp: 0, str: 0, agi: 0, vit: 0, int: 0, aspd: 0, move: 0 };
    for (const k in def.stats) out[k] = (out[k] || 0) + Math.round(def.stats[k] * (k === 'aspd' || k === 'move' ? 1 : mult));
    return out;
  };
  function equipBonus(st, equipMap) {
    const out = { atk: 0, def: 0, hp: 0, mp: 0, str: 0, agi: 0, vit: 0, int: 0, aspd: 0, move: 0 };
    if (!equipMap) return out;
    for (const k of SLOTS) { const uid = equipMap[k]; if (!uid) continue; const s = DS.equipStats(st, uid); if (!s) continue; for (const q in out) out[q] += s[q] || 0; }
    return out;
  }
  DS.heroEquipBonus = function (st) { return equipBonus(st, st.hero.equip); };
  DS.mercEquipBonus = function (st, m) { return equipBonus(st, m.equip); };

  /* ---------- 주인공 능력치 ---------- */
  DS.heroStats = function (st) {
    const h = st.hero, cls = DS.HERO_CLASSES[st.heroClass] || DS.HERO_CLASSES.leader;
    const b = equipBonus(st, h.equip);
    const str = h.stats.str + b.str, agi = h.stats.agi + b.agi, vit = h.stats.vit + b.vit, int = h.stats.int + b.int;
    const magic = cls.atkKind === 'magic';
    // v5: 대장(주인공)은 레벨당 성장이 용병보다 두드러진다 (Lv.1→Lv.20 공격 +57, 체력 +342)
    const maxHp = Math.round(104 + vit * 12 + h.lv * 18 + b.hp);
    const maxMp = Math.round(30 + int * 6 + h.lv * 5 + b.mp);
    const atk = Math.round(10 + (magic ? int * 1.7 : str * 1.7) + h.lv * 3.0 + b.atk);
    const def = Math.round(4 + vit * 0.9 + h.lv * 1.2 + b.def);
    const aspd = Math.round((0.85 + agi * 0.012 + b.aspd) * 100) / 100;
    const move = Math.round(104 + agi * 0.5 + b.move);
    const range = cls.atkKind === 'ranged' ? 230 : cls.atkKind === 'magic' ? 212 : 44;
    const skills = cls.skills.slice();
    const command = Math.round((0.008 + h.lv * 0.012) * 100) / 100; // 아군 전체 지휘 보너스 (Lv.1 +2% → Lv.20 +24%)
    return { str, agi, vit, int, maxHp, maxMp, atk, def, aspd, move, range, atkKind: cls.atkKind, skills, magic, command };
  };
  DS.spendStat = function (st, key) {
    if (st.hero.statPoints <= 0 || !(key in st.hero.stats)) return false;
    const before = DS.heroStats(st);
    st.hero.stats[key]++; st.hero.statPoints--;
    const after = DS.heroStats(st);
    // 최대치가 늘면 현재 체력/마력도 늘려준다
    st.hero.hp = Math.min(after.maxHp, st.hero.hp + Math.max(0, after.maxHp - before.maxHp));
    st.hero.mp = Math.min(after.maxMp, st.hero.mp + Math.max(0, after.maxMp - before.maxMp));
    return true;
  };
  DS.addHeroExp = function (st, exp) {
    const h = st.hero; h.exp += exp; let leveled = 0;
    while (h.exp >= DS.expNeed(h.lv)) {
      h.exp -= DS.expNeed(h.lv);
      const before = DS.heroStats(st);
      h.lv++; h.statPoints += 3; leveled++;
      const after = DS.heroStats(st);
      h.hp = Math.min(after.maxHp, h.hp + (after.maxHp - before.maxHp) + (leveled ? 20 : 0));
      h.mp = Math.min(after.maxMp, h.mp + (after.maxMp - before.maxMp) + 10);
    }
    return leveled;
  };

  /* ---------- 용병 능력치 ---------- */
  DS.mercStats = function (st, m) {
    const c = DS.MERC_CLASSES[m.classId], t = c.tiers[m.tier];
    const b = equipBonus(st, m.equip);
    const maxHp = Math.round(t.hp + (m.lv - 1) * t.hpG + b.hp);
    const maxMp = Math.round(t.mp + (m.lv - 1) * t.mpG + b.mp);
    const atk = Math.round(t.atk + (m.lv - 1) * t.atkG + b.atk);
    const def = Math.round(t.def + (m.lv - 1) * t.defG + b.def);
    const skills = c.tiers.slice(0, m.tier + 1).map(x => x.skill);
    const weight = c.weightTiers ? c.weightTiers[m.tier] : (c.weightBonus || 0);
    return { maxHp, maxMp, atk, def, range: t.range, aspd: t.aspd, move: t.move, skills, atkKind: c.atkKind, magic: c.atkKind === 'magic', weight, name: t.name };
  };
  DS.addMercExp = function (st, m, exp) {
    m.exp += exp; let leveled = 0;
    while (m.exp >= DS.expNeed(m.lv)) {
      m.exp -= DS.expNeed(m.lv);
      const before = DS.mercStats(st, m);
      m.lv++; leveled++;
      const after = DS.mercStats(st, m);
      m.hp = Math.min(after.maxHp, m.hp + Math.max(0, after.maxHp - before.maxHp) + 10);
      m.mp = Math.min(after.maxMp, m.mp + Math.max(0, after.maxMp - before.maxMp) + 5);
    }
    if (m.hp > DS.mercStats(st, m).maxHp) m.hp = DS.mercStats(st, m).maxHp;
    return leveled;
  };
  DS.activeMercs = function (st) { return Object.values(st.mercs).filter(m => m.active); };
  DS.mercDisplayName = function (m) { const c = DS.MERC_CLASSES[m.classId]; return c.tiers[m.tier].name; };

  /* ---------- 장비 ---------- */
  DS.addEquip = function (st, itemId, enh) {
    const uid = 'e' + (st.inv.uidSeq++);
    st.inv.equips.push({ uid, itemId, enh: enh || 0 });
    st.codex.equips[itemId] = true;
    return uid;
  };
  DS.findEquippedOwner = function (st, uid) {
    for (const k of SLOTS) if (st.hero.equip[k] === uid) return 'hero';
    for (const id in st.mercs) { const m = st.mercs[id]; for (const k of SLOTS) if (m.equip[k] === uid) return id; }
    return null;
  };
  DS.equipItem = function (st, ownerId, uid) {
    const e = DS.itemAt(st, uid); if (!e) return { ok: false, msg: '장비가 없습니다.' };
    const def = DS.EQUIP[e.itemId];
    const owner = ownerId === 'hero' ? st.hero : st.mercs[ownerId]; if (!owner) return { ok: false, msg: '대상이 없습니다.' };
    const prev = DS.findEquippedOwner(st, uid);
    if (prev === ownerId) return { ok: false, msg: '이미 착용 중입니다.' };
    if (prev) { const po = prev === 'hero' ? st.hero : st.mercs[prev]; po.equip[def.slot] = null; }
    const old = owner.equip[def.slot];
    owner.equip[def.slot] = uid;
    return { ok: true, msg: def.name + ' 착용 완료.' + (old ? '' : '') };
  };
  DS.unequipItem = function (st, ownerId, slot) {
    const owner = ownerId === 'hero' ? st.hero : st.mercs[ownerId]; if (!owner) return false;
    owner.equip[slot] = null; return true;
  };
  DS.enhanceCost = function (st, uid) {
    const e = DS.itemAt(st, uid); if (!e) return null;
    const def = DS.EQUIP[e.itemId];
    if ((e.enh || 0) >= 5) return null;
    return { gold: Math.round(def.price * 0.25 * ((e.enh || 0) + 1)), ore: (e.enh || 0) + 1 };
  };
  DS.enhance = function (st, uid) {
    const cost = DS.enhanceCost(st, uid); if (!cost) return { ok: false, msg: '더 이상 강화할 수 없습니다.' };
    if (st.gold < cost.gold) return { ok: false, msg: '은전이 부족합니다.' };
    if ((st.inv.mats.m_ore || 0) < cost.ore) return { ok: false, msg: '철광석이 부족합니다.' };
    st.gold -= cost.gold; st.inv.mats.m_ore -= cost.ore;
    const e = DS.itemAt(st, uid); e.enh = (e.enh || 0) + 1;
    st.stats.crafted++;
    return { ok: true, msg: DS.EQUIP[e.itemId].name + ' +' + e.enh + ' 강화 성공!' };
  };
  DS.salvage = function (st, uid) {
    const e = DS.itemAt(st, uid); if (!e) return { ok: false };
    const owner = DS.findEquippedOwner(st, uid); if (owner) return { ok: false, msg: '착용 중인 장비는 분해할 수 없습니다.' };
    const def = DS.EQUIP[e.itemId];
    const gold = Math.round(def.price * (0.35 + 0.1 * (e.enh || 0)));
    st.inv.equips = st.inv.equips.filter(x => x.uid !== uid);
    st.gold += gold;
    if (def.tier >= 2) st.inv.mats.m_ore = (st.inv.mats.m_ore || 0) + 1;
    return { ok: true, msg: def.name + ' 분해 → ' + DS.fmt(gold) + '전' + (def.tier >= 2 ? ' + 철광석 1' : '') };
  };

  /* ---------- 인벤토리 도우미 ---------- */
  DS.goodsQty = function (st, gid) { return st.inv.goods[gid] || 0; };
  DS.capacity = function (st) {
    let cap = DS.BASE_CAPACITY;
    for (const id in st.mercs) { const m = st.mercs[id]; const s = DS.mercStats(st, m); if (s.weight) cap += s.weight; }
    for (const v in st.vehicles) { const d = DS.VEHICLES[v]; if (d) cap += (st.vehicles[v] || 0) * d.cap; }
    return cap;
  };
  DS.cargoWeight = function (st) {
    let w = 0; for (const gid in st.inv.goods) { const g = DS.GOOD[gid]; if (g) w += g.weight * (st.inv.goods[gid] || 0); }
    return w;
  };
  DS.rosterCount = function (st) { return Object.keys(st.mercs).length; };

  /* ---------- 시장 (v5: 주산지 매입 → 국내 +24~38% · 국경 +72~113%, 비주산지 재판매 -3% 이하) ---------- */
  DS.marketFluct = function (st, nodeId, gid) {
    const mk = st.market[nodeId] && st.market[nodeId][gid] ? st.market[nodeId][gid] : null;
    return DS.clamp(mk ? mk.m : 1, DS.TRADE.fluctMin, DS.TRADE.fluctMax);
  };
  DS.marketMult = function (st, nodeId, gid) {
    const g = DS.GOOD[gid]; if (!g) return 1;
    return DS.MUL[nodeId][gid] * DS.marketFluct(st, nodeId, gid);
  };
  DS.buyMult = function (st, nodeId, gid) {
    const g = DS.GOOD[gid]; if (!g) return 1;
    return DS.BUYF[nodeId][gid] * DS.marketFluct(st, nodeId, gid);
  };
  DS.tradeBonus = function (st) { const cls = DS.HERO_CLASSES[st.heroClass]; return (cls && cls.tradeBonus) || 0; };
  DS.buyPrice = function (st, nodeId, gid) {
    const g = DS.GOOD[gid];
    return Math.max(1, Math.round(g.base * DS.buyMult(st, nodeId, gid) * (1 - DS.tradeBonus(st) * 0.5)));
  };
  DS.sellPrice = function (st, nodeId, gid) {
    const g = DS.GOOD[gid];
    return Math.max(1, Math.round(g.base * DS.MUL[nodeId][gid] * DS.TRADE.spread * DS.marketFluct(st, nodeId, gid) * (1 + DS.tradeBonus(st))));
  };
  DS.bestSell = function (st, gid, excludeNode) {
    let best = null;
    for (const n of DS.NODES) {
      if (n.id === excludeNode) continue;
      const p = DS.sellPrice(st, n.id, gid);
      if (!best || p > best.price) best = { node: n, price: p };
    }
    return best;
  };
  DS.bestBuy = function (st, gid, excludeNode) {
    let best = null;
    for (const n of DS.NODES) {
      if (n.id === excludeNode) continue;
      const p = DS.buyPrice(st, n.id, gid);
      if (!best || p < best.price) best = { node: n, price: p };
    }
    return best;
  };
  // 현재 도시에서 그 물품을 사서 팔면 가장 이득인 도시와 차익 (단위: 1개당 순이익·수익률)
  DS.bestRoute = function (st, fromNodeId, gid) {
    const g = DS.GOOD[gid]; if (!g) return null;
    const buy = DS.buyPrice(st, fromNodeId, gid);
    let best = null;
    for (const n of DS.NODES) {
      if (n.id === fromNodeId) continue;
      const sp = DS.sellPrice(st, n.id, gid);
      const profit = sp - buy, pct = Math.round(profit / buy * 100);
      if (!best || profit > best.profit) best = { node: n, sell: sp, buy, profit, pct, foreign: n.region !== DS.NODE[fromNodeId].region };
    }
    return best;
  };
  // 같은 도시에서 되팔 때의 손익 (어뷰징 방지 확인용)
  DS.sameCitySpread = function (st, nodeId, gid) {
    const b = DS.buyPrice(st, nodeId, gid), s = DS.sellPrice(st, nodeId, gid);
    return { buy: b, sell: s, profit: s - b, pct: Math.round((s - b) / b * 100) };
  };
  /* 매입 원가 기준(cost basis) — 보유 물품의 예상 순손익 계산용 */
  DS.addGoods = function (st, gid, qty, unitCost) {
    if (!qty) return;
    st.inv.goods[gid] = (st.inv.goods[gid] || 0) + qty;
    const cost = unitCost == null ? DS.buyPrice(st, DS.GOOD[gid].origin, gid) : unitCost;
    const c = st.inv.cost[gid] || { qty: 0, total: 0 };
    c.qty += qty; c.total += cost * qty; st.inv.cost[gid] = c;
  };
  DS.removeGoodsBasis = function (st, gid, qty) {
    const c = st.inv.cost[gid]; if (!c || c.qty <= 0) return;
    const outQty = Math.min(qty, c.qty);
    c.total -= c.total * (outQty / c.qty); c.qty -= outQty;
    if (c.qty <= 0) delete st.inv.cost[gid];
  };
  DS.holdProfit = function (st, nodeId, gid) {
    const qty = st.inv.goods[gid] || 0; if (qty <= 0) return null;
    const sell = DS.sellPrice(st, nodeId, gid);
    const c = st.inv.cost[gid];
    const basis = c && c.qty > 0 ? Math.round(c.total * (qty / c.qty)) : qty * DS.buyPrice(st, DS.GOOD[gid].origin, gid);
    const revenue = sell * qty;
    return { qty, sell, revenue, basis, net: revenue - basis, pct: basis > 0 ? Math.round((revenue - basis) / basis * 100) : 0 };
  };
  DS.recordDeal = function (st, deal) {
    st.trade.deals.unshift(Object.assign({ ts: Date.now() }, deal));
    if (st.trade.deals.length > 60) st.trade.deals.length = 60;
  };
  DS.buyGood = function (st, nodeId, gid, qty) {
    const g = DS.GOOD[gid]; if (!g) return { ok: false, msg: '없는 물품입니다.' };
    let bought = 0, spent = 0;
    for (let i = 0; i < qty; i++) {
      const price = DS.buyPrice(st, nodeId, gid);
      if (st.gold < price) break;
      const cap = DS.capacity(st);
      if (DS.cargoWeight(st) + g.weight > cap) break;
      st.gold -= price; spent += price;
      DS.addGoods(st, gid, 1, price); bought++;
    }
    if (!bought) {
      const cap = DS.capacity(st);
      if (DS.cargoWeight(st) + g.weight > cap) return { ok: false, msg: '운송 한도를 초과했습니다. (짐꾼·운송 수단으로 확장)' };
      return { ok: false, msg: '은전이 부족합니다.' };
    }
    st.stats.boughtTotal += bought;
    st.trade.cost += spent;
    st.codex.goods[gid] = true;
    DS.recordDeal(st, { type: 'buy', node: nodeId, good: gid, qty: bought, unit: Math.round(spent / bought), total: spent });
    return { ok: true, msg: g.name + ' ' + bought + '개 구매 (-' + DS.fmt(spent) + '전)' };
  };
  DS.sellGood = function (st, nodeId, gid, qty) {
    const g = DS.GOOD[gid]; if (!g) return { ok: false, msg: '없는 물품입니다.' };
    let sold = 0, revenue = 0;
    for (let i = 0; i < qty; i++) {
      if ((st.inv.goods[gid] || 0) <= 0) break;
      const price = DS.sellPrice(st, nodeId, gid);
      st.inv.goods[gid]--; if (st.inv.goods[gid] <= 0) delete st.inv.goods[gid];
      DS.removeGoodsBasis(st, gid, 1);
      st.gold += price; revenue += price; sold++;
    }
    if (!sold) return { ok: false, msg: g.name + '이(가) 없습니다.' };
    st.stats.soldTotal += sold;
    st.stats.soldByGood[gid] = (st.stats.soldByGood[gid] || 0) + sold;
    st.trade.revenue += revenue;
    st.codex.goods[gid] = true;
    DS.recordDeal(st, { type: 'sell', node: nodeId, good: gid, qty: sold, unit: Math.round(revenue / sold), total: revenue });
    return { ok: true, msg: g.name + ' ' + sold + '개 판매 (+' + DS.fmt(revenue) + '전)' };
  };
  DS.tickMarket = function (st, dtSec) {
    st.marketTimer += dtSec;
    const period = 30;
    let ticks = 0;
    while (st.marketTimer >= period) { st.marketTimer -= period; ticks++; if (ticks > 20) break; }
    if (!ticks) return false;
    const t = Date.now() / 1000;
    for (const n of DS.NODES) {
      for (const g of DS.GOODS) {
        const mk = st.market[n.id][g.id];
        const before = mk.m;
        // ±2% 안에서만 완만하게 출렁인다 (거래로 인한 영구 시세 붕괴 없음)
        const target = 1 + 0.015 * Math.sin(t * 0.09 + n.x * 0.021 + g.base * 0.013) + 0.004 * Math.sin(t * 0.23 + n.y * 0.017 + g.base * 0.05);
        mk.m = DS.clamp(Math.round((before + (target - before) * 0.35) * 10000) / 10000, DS.TRADE.fluctMin, DS.TRADE.fluctMax);
        mk.t = mk.m > before + 0.0005 ? 1 : mk.m < before - 0.0005 ? -1 : 0;
      }
    }
    return true;
  };

  /* ---------- 생산시설 ---------- */
  DS.facInterval = function (typeId, lv) { return Math.max(16, DS.FACILITY_TYPES[typeId].interval - (lv - 1) * 5); };
  DS.facCap = function (typeId, lv) { return DS.FACILITY_TYPES[typeId].cap + (lv - 1) * 2; };
  DS.tickProduction = function (st, now) {
    now = now || Date.now();
    for (const nodeId in st.fac) {
      for (const typeId in st.fac[nodeId]) {
        const f = st.fac[nodeId][typeId];
        const per = DS.facInterval(typeId, f.lv);
        const cap = DS.facCap(typeId, f.lv);
        const elapsed = Math.min(8 * 3600, Math.max(0, (now - f.last) / 1000));
        const add = Math.floor(elapsed / per);
        if (add > 0) {
          const before = f.pending;
          f.pending = Math.min(cap, f.pending + add);
          f.last += add * per * 1000;
          if (f.pending >= cap) f.last = now;
          if (f.pending > before) f.changed = now;
        }
      }
    }
  };
  DS.buyFacility = function (st, nodeId, typeId) {
    const node = DS.NODE[nodeId]; if (!node || !node.facilities.includes(typeId)) return { ok: false, msg: '이 마을에서 지을 수 없습니다.' };
    if (st.fac[nodeId][typeId]) return { ok: false, msg: '이미 운영 중입니다.' };
    const cost = DS.facilityCost(typeId);
    if (st.gold < cost) return { ok: false, msg: '은전이 부족합니다.' };
    st.gold -= cost;
    st.fac[nodeId][typeId] = { lv: 1, pending: 0, last: Date.now() };
    return { ok: true, msg: DS.FACILITY_TYPES[typeId].name + ' 설립 완료!' };
  };
  DS.upgradeFacility = function (st, nodeId, typeId) {
    const f = st.fac[nodeId] && st.fac[nodeId][typeId]; if (!f) return { ok: false, msg: '시설이 없습니다.' };
    if (f.lv >= 5) return { ok: false, msg: '최고 등급입니다.' };
    const cost = DS.facilityUpgradeCost(f.lv);
    if (st.gold < cost) return { ok: false, msg: '은전이 부족합니다.' };
    st.gold -= cost; f.lv++;
    return { ok: true, msg: DS.FACILITY_TYPES[typeId].name + ' Lv.' + f.lv + '로 확장!' };
  };
  DS.collectFacility = function (st, nodeId, typeId) {
    DS.tickProduction(st);
    const f = st.fac[nodeId] && st.fac[nodeId][typeId]; if (!f) return { ok: false, msg: '시설이 없습니다.' };
    if (f.pending <= 0) return { ok: false, msg: '수확할 물품이 아직 없습니다.' };
    const ft = DS.FACILITY_TYPES[typeId];
    const qty = f.pending; f.pending = 0;
    st.warehouse.goods[ft.good] = (st.warehouse.goods[ft.good] || 0) + qty;
    st.codex.goods[ft.good] = true;
    return { ok: true, msg: ft.name + '에서 ' + DS.GOOD[ft.good].name + ' ' + qty + '개를 수확해 창고에 넣었습니다.' };
  };

  /* ---------- 창고 ---------- */
  DS.depositGood = function (st, gid, qty) {
    const have = st.inv.goods[gid] || 0; qty = Math.min(qty, have); if (qty <= 0) return { ok: false, msg: '물품이 없습니다.' };
    st.inv.goods[gid] -= qty; if (st.inv.goods[gid] <= 0) delete st.inv.goods[gid];
    DS.removeGoodsBasis(st, gid, qty);
    st.warehouse.goods[gid] = (st.warehouse.goods[gid] || 0) + qty;
    return { ok: true, msg: DS.GOOD[gid].name + ' ' + qty + '개를 창고에 보관했습니다.' };
  };
  DS.withdrawGood = function (st, gid, qty) {
    // 창고에서 꺼낼 때는 운송 한도 내에서만
    const have = st.warehouse.goods[gid] || 0; qty = Math.min(qty, have); if (qty <= 0) return { ok: false, msg: '창고에 없습니다.' };
    const w = DS.GOOD[gid].weight, cap = DS.capacity(st), cur = DS.cargoWeight(st);
    const can = Math.max(0, Math.min(qty, Math.floor((cap - cur) / w)));
    if (!can) return { ok: false, msg: '운송 한도가 가득 찼습니다.' };
    st.warehouse.goods[gid] -= can; if (st.warehouse.goods[gid] <= 0) delete st.warehouse.goods[gid];
    DS.addGoods(st, gid, can);
    return { ok: true, msg: DS.GOOD[gid].name + ' ' + can + '개를 꺼냈습니다.' };
  };
  DS.depositEquip = function (st, uid) {
    if (DS.findEquippedOwner(st, uid)) return { ok: false, msg: '착용 중인 장비입니다.' };
    const i = st.inv.equips.findIndex(e => e.uid === uid); if (i < 0) return { ok: false, msg: '장비가 없습니다.' };
    const e = st.inv.equips.splice(i, 1)[0]; st.warehouse.equips.push(e);
    return { ok: true, msg: DS.EQUIP[e.itemId].name + '을(를) 창고에 보관했습니다.' };
  };
  DS.withdrawEquip = function (st, uid) {
    const i = st.warehouse.equips.findIndex(e => e.uid === uid); if (i < 0) return { ok: false, msg: '장비가 없습니다.' };
    st.inv.equips.push(st.warehouse.equips.splice(i, 1)[0]);
    return { ok: true, msg: '장비를 꺼냈습니다.' };
  };

  /* ---------- 용병 고용/보관/해고/전직 ---------- */
  DS.hireCost = function (classId, lv) { return Math.round(DS.MERC_CLASSES[classId].cost * (1 + 0.35 * ((lv || 1) - 1))); };
  DS.hireMerc = function (st, classId, lv, nodeId) {
    if (DS.rosterCount(st) >= 20) return { ok: false, msg: '용병 보유 한도(20명)에 도달했습니다.' };
    const cost = DS.hireCost(classId, lv);
    if (st.gold < cost) return { ok: false, msg: '은전이 부족합니다.' };
    st.gold -= cost;
    const m = DS.grantMerc(st, classId, lv);
    st.stats.hired++;
    return { ok: true, msg: DS.MERC_CLASSES[classId].name + ' ' + m.name + ' 고용 완료!', merc: m };
  };
  DS.setActive = function (st, id, active) {
    const m = st.mercs[id]; if (!m) return { ok: false, msg: '용병이 없습니다.' };
    if (active) {
      if (DS.activeMercs(st).length >= 11) return { ok: false, msg: '출전 편성은 최대 11명(주인공 포함 12명)입니다.' };
      m.active = true;
    } else {
      if (DS.activeMercs(st).length <= 1) return { ok: false, msg: '최소 1명은 출전시켜야 합니다.' };
      m.active = false;
    }
    return { ok: true, msg: (active ? '출전 편성: ' : '보관: ') + m.name };
  };
  DS.dismissMerc = function (st, id) {
    const m = st.mercs[id]; if (!m) return { ok: false };
    for (const k of SLOTS) m.equip[k] = null;
    delete st.mercs[id];
    return { ok: true, msg: m.name + '을(를) 해고했습니다.' };
  };
  DS.promoteReq = function (m) {
    const c = DS.MERC_CLASSES[m.classId];
    return m.tier < 2 ? c.promote[m.tier] : null;
  };
  DS.canPromote = function (st, m) {
    const req = DS.promoteReq(m); if (!req) return { ok: false, msg: '최종 전직 단계입니다.' };
    if (m.lv < req.lv) return { ok: false, msg: 'Lv.' + req.lv + ' 이상 필요' };
    if (st.gold < req.gold) return { ok: false, msg: '은전 ' + DS.fmt(req.gold) + ' 필요' };
    for (const mid in req.mats) {
      if ((st.inv.mats[mid] || 0) < req.mats[mid]) return { ok: false, msg: DS.MATS[mid].name + ' ' + req.mats[mid] + '개 필요' };
    }
    return { ok: true, msg: '전직 가능' };
  };
  DS.promoteMerc = function (st, id) {
    const m = st.mercs[id]; if (!m) return { ok: false, msg: '용병이 없습니다.' };
    const req = DS.promoteReq(m); if (!req) return { ok: false, msg: '최종 전직 단계입니다.' };
    const can = DS.canPromote(st, m); if (!can.ok) return { ok: false, msg: can.msg };
    const before = DS.mercStats(st, m);
    st.gold -= req.gold;
    for (const mid in req.mats) st.inv.mats[mid] -= req.mats[mid];
    m.tier++;
    const after = DS.mercStats(st, m);
    m.hp = after.maxHp; m.mp = after.maxMp;
    st.stats.promotions++;
    st.codex.mercs[m.classId + '_' + m.tier] = true;
    const c = DS.MERC_CLASSES[m.classId];
    return { ok: true, msg: m.name + '이(가) [' + c.tiers[m.tier].name + '](으)로 전직했습니다! 새 스킬: ' + DS.SKILLS[c.tiers[m.tier].skill].name, newName: c.tiers[m.tier].name };
  };

  /* ---------- 회복/소모품 ---------- */
  DS.restCost = function (st) { return Math.round(40 + st.hero.lv * 8 + DS.activeMercs(st).reduce((a, m) => a + m.lv, 0) * 4); };
  DS.restAll = function (st) {
    const cost = DS.restCost(st);
    if (st.gold < cost) return { ok: false, msg: '은전이 부족합니다.' };
    st.gold -= cost;
    const hs = DS.heroStats(st); st.hero.hp = hs.maxHp; st.hero.mp = hs.maxMp;
    for (const m of Object.values(st.mercs)) { const ms = DS.mercStats(st, m); m.hp = ms.maxHp; m.mp = ms.maxMp; }
    return { ok: true, msg: '여관에서 상단 전원이 회복했습니다. (-' + DS.fmt(cost) + '전)' };
  };
  DS.usePotion = function (st, pid, targetId) {
    if ((st.inv.potions[pid] || 0) <= 0) return { ok: false, msg: '약이 없습니다.' };
    const p = DS.POTIONS[pid];
    if (p.kind === 'revive') return { ok: false, msg: '부활초는 전투 중 쓰러진 아군에게만 쓸 수 있습니다.' };
    if (targetId === 'hero') {
      const hs = DS.heroStats(st);
      if (p.kind === 'hp') { if (st.hero.hp >= hs.maxHp) return { ok: false, msg: '체력이 가득합니다.' }; st.hero.hp = Math.min(hs.maxHp, st.hero.hp + p.value); }
      else { if (st.hero.mp >= hs.maxMp) return { ok: false, msg: '마력이 가득합니다.' }; st.hero.mp = Math.min(hs.maxMp, st.hero.mp + p.value); }
    } else {
      const m = st.mercs[targetId]; if (!m) return { ok: false, msg: '대상이 없습니다.' };
      const ms = DS.mercStats(st, m);
      if (p.kind === 'hp') { if (m.hp >= ms.maxHp) return { ok: false, msg: '체력이 가득합니다.' }; m.hp = Math.min(ms.maxHp, m.hp + p.value); }
      else { if (m.mp >= ms.maxMp) return { ok: false, msg: '마력이 가득합니다.' }; m.mp = Math.min(ms.maxMp, m.mp + p.value); }
    }
    st.inv.potions[pid]--;
    return { ok: true, msg: p.name + ' 사용.' };
  };
  DS.buyPotion = function (st, pid, qty) {
    const p = DS.POTIONS[pid]; qty = qty || 1;
    const cost = p.price * qty;
    if (st.gold < cost) return { ok: false, msg: '은전이 부족합니다.' };
    st.gold -= cost; st.inv.potions[pid] = (st.inv.potions[pid] || 0) + qty;
    return { ok: true, msg: p.name + ' ' + qty + '개 구매.' };
  };
  DS.buyEquip = function (st, itemId) {
    const def = DS.EQUIP[itemId]; if (!def) return { ok: false, msg: '없는 장비입니다.' };
    if (st.gold < def.price) return { ok: false, msg: '은전이 부족합니다.' };
    st.gold -= def.price;
    const uid = DS.addEquip(st, itemId, 0);
    return { ok: true, msg: def.name + ' 구매 완료! (소지품에서 장착)', uid };
  };
  DS.buyVehicle = function (st, vid) {
    const v = DS.VEHICLES[vid]; if (!v) return { ok: false, msg: '없는 운송 수단입니다.' };
    if (st.gold < v.cost) return { ok: false, msg: '은전이 부족합니다.' };
    st.gold -= v.cost; st.vehicles[vid] = (st.vehicles[vid] || 0) + 1;
    return { ok: true, msg: v.name + ' 구입! 운송 한도 +' + v.cap };
  };

  /* ---------- 퀘스트 ---------- */
  DS.questProgress = function (st, q) {
    const g = q.goal;
    switch (g.type) {
      case 'soldTotal': return st.stats.soldTotal || 0;
      case 'visit': return st.visited.includes(g.value) ? 1 : 0;
      case 'visitAll': return g.value.filter(id => st.visited.includes(id)).length;
      case 'boss': return st.bossClears[g.value] ? 1 : 0;
      case 'soldGood': return st.stats.soldByGood[g.value] || 0;
      case 'netProfit': return Math.max(0, Math.round(st.trade.revenue - st.trade.cost));
      case 'hired': return st.stats.hired || 0;
      case 'promotions': return st.stats.promotions || 0;
      case 'bossKills': return Object.keys(st.bossClears).length;
      default: return 0;
    }
  };
  DS.mainQuests = function () { return DS.QUESTS.filter(q => q.type === 'main'); };
  DS.currentMainQuest = function (st) {
    for (const q of DS.mainQuests()) {
      if (st.quests.claimed.includes(q.id)) continue;
      return q;
    }
    return null;
  };
  DS.isQuestActive = function (st, q) {
    if (st.quests.claimed.includes(q.id)) return false;
    if (q.type === 'main') {
      for (const mq of DS.mainQuests()) { if (mq.id === q.id) return true; if (!st.quests.claimed.includes(mq.id)) return false; }
      return false;
    }
    return st.quests.accepted.includes(q.id);
  };
  DS.acceptQuest = function (st, qid) {
    const q = DS.QUEST[qid]; if (!q || q.type === 'main') return { ok: false, msg: '수락할 수 없습니다.' };
    if (st.quests.claimed.includes(qid) || st.quests.accepted.includes(qid)) return { ok: false, msg: '이미 수락한 의뢰입니다.' };
    if (st.quests.accepted.length >= 5) return { ok: false, msg: '동시에 수락할 수 있는 의뢰는 5개까지입니다.' };
    st.quests.accepted.push(qid);
    return { ok: true, msg: '의뢰 수락: ' + q.title };
  };
  DS.canClaimQuest = function (st, q) {
    return DS.isQuestActive(st, q) && DS.questProgress(st, q) >= q.goal.n;
  };
  DS.claimQuest = function (st, qid) {
    const q = DS.QUEST[qid]; if (!q) return { ok: false, msg: '없는 퀘스트입니다.' };
    if (!DS.isQuestActive(st, q)) return { ok: false, msg: '진행 중인 퀘스트가 아닙니다.' };
    if (DS.questProgress(st, q) < q.goal.n) return { ok: false, msg: '목표를 아직 달성하지 못했습니다.' };
    st.quests.claimed.push(qid);
    st.quests.accepted = st.quests.accepted.filter(x => x !== qid);
    const r = q.reward || {};
    let msg = '퀘스트 완료: ' + q.title;
    if (r.gold) { st.gold += r.gold; msg += ' +은전 ' + DS.fmt(r.gold); }
    if (r.exp) { const lv = DS.addHeroExp(st, r.exp); msg += ' +경험치 ' + r.exp; if (lv) msg += ' (주인공 Lv.' + st.hero.lv + '!)'; for (const m of DS.activeMercs(st)) DS.addMercExp(st, m, Math.round(r.exp * 0.7)); }
    if (r.fame) { st.fame += r.fame; msg += ' +명성 ' + r.fame; }
    if (r.potions) for (const pid in r.potions) st.inv.potions[pid] = (st.inv.potions[pid] || 0) + r.potions[pid];
    if (q.id === 'm11' && !st.flags.ending) st.flags.ending = true;
    return { ok: true, msg };
  };

  /* ---------- 도감 ---------- */
  DS.codexCounts = function (st) {
    return {
      bosses: [Object.keys(st.bossClears).length, DS.BOSS_LIST.length],
      monsters: [Object.keys(st.codex.monsters).length, DS.NODES.reduce((a, n) => a + n.hunt.length, 0)],
      mercs: [Object.keys(st.codex.mercs).length, DS.MERC_CLASS_LIST.length * 3],
      goods: [Object.keys(st.codex.goods).length, DS.GOODS.length],
      equips: [Object.keys(st.codex.equips).length, DS.EQUIPS.length]
    };
  };

  /* ---------- 일일 감시용: 거리/이동 비용 ---------- */
  DS.pathCost = function (edges) {
    let cost = 0, minutes = 0, li = 0;
    for (const step of edges) { const r = DS.routeInfo(step.edge, step.from); cost += r.cost; minutes += r.minutes; li += r.li; }
    return { cost, minutes, li };
  };

  /* ---------- 저장/불러오기/마이그레이션 ---------- */
  DS.validate = function (s) {
    if (!s || typeof s !== 'object') return false;
    if (s.version !== DS.VERSION) return false;
    if (typeof s.name !== 'string' || !s.name.trim()) return false;
    if (!Number.isFinite(s.gold) || s.gold < 0) return false;
    if (!s.hero || !s.hero.stats || !s.hero.equip) return false;
    if (!s.mercs || typeof s.mercs !== 'object') return false;
    if (!s.inv || !s.inv.goods || !Array.isArray(s.inv.equips)) return false;
    if (!s.market || !s.node || !DS.NODE[s.node]) return false;
    return true;
  };
  function normalize(st) {
    // 빠진 필드 보강 (구버전/부분 저장 호환)
    st.version = DS.VERSION;
    st.gender = DS.normGender(st.gender); // v7: 성별 필드가 없는 구세이브는 '남'으로 안전 보강
    st.stats = Object.assign({ soldTotal: 0, soldByGood: {}, boughtTotal: 0, hired: 0, promotions: 0, battlesWon: 0, battlesLost: 0, bossKills: 0, travelCount: 0, distance: 0, crafted: 0 }, st.stats || {});
    st.codex = Object.assign({ bosses: {}, monsters: {}, mercs: {}, goods: {}, equips: {} }, st.codex || {});
    st.quests = Object.assign({ accepted: [], claimed: [] }, st.quests || {});
    st.trade = Object.assign({ revenue: 0, cost: 0, deals: [] }, st.trade || {});
    st.vehicles = Object.assign({ horse: 0, cart: 0, ship: 0 }, st.vehicles || {});
    st.flags = st.flags || {};
    st.settings = Object.assign({ sound: true, autoBattle: true, speed: 1 }, st.settings || {});
    // v10 턴제 전투: 배속은 1×/2×만 사용
    st.settings.speed = st.settings.speed === 2 ? 2 : 1;
    // v8: 패권전식 자동 지휘(부대가 스스로 전열·후열에서 교전)를 기존 세이브에도 한 번은 기본 ON으로 적용
    if (!st.settings.v8auto) { st.settings.v8auto = true; st.settings.autoBattle = true; }
    st.warehouse = Object.assign({ goods: {}, mats: {}, equips: [] }, st.warehouse || {});
    st.inv.potions = st.inv.potions || {}; st.inv.mats = st.inv.mats || {}; st.inv.cost = st.inv.cost || {};
    st.fieldPos = st.fieldPos || null;
    st.fieldView = (st.fieldView && typeof st.fieldView === 'object' && ['town', 'full', 'zoom'].indexOf(st.fieldView.view) >= 0) ? st.fieldView : null;
    st.formation = (st.formation && typeof st.formation === 'object') ? st.formation : {};
    st.hero.equip = st.hero.equip || {}; for (const k of SLOTS) st.hero.equip[k] = st.hero.equip[k] || null;
    for (const id in st.mercs) { const m = st.mercs[id]; m.equip = m.equip || {}; for (const k of SLOTS) m.equip[k] = m.equip[k] || null; if (m.active == null) m.active = true; }
    for (const n of DS.NODES) {
      st.market[n.id] = st.market[n.id] || {};
      for (const g of DS.GOODS) {
        if (!st.market[n.id][g.id]) st.market[n.id][g.id] = { m: 1, t: 0 };
        // v4까지 거래 충격으로 눌렸던 시세(0.55~1.9)를 v5 변동 범위로 정규화
        st.market[n.id][g.id].m = DS.clamp(Number(st.market[n.id][g.id].m) || 1, DS.TRADE.fluctMin, DS.TRADE.fluctMax);
      }
      // 구세이브 보유 물품 원가 기준 보강
      for (const gid in st.inv.goods) { if (st.inv.goods[gid] > 0 && !st.inv.cost[gid]) st.inv.cost[gid] = { qty: st.inv.goods[gid], total: st.inv.goods[gid] * DS.buyPrice(st, DS.GOOD[gid].origin, gid) }; }
      st.fac[n.id] = st.fac[n.id] || {};
    }
    st.travel = null;
    st.encounter = null;
    st.encounterCd = 0;
  }
  DS.migrate = function (raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.version === DS.VERSION && DS.validate(raw)) { normalize(raw); return raw; }
    // v2 (동아시아/지역풍 시험판) 또는 v1 (side-improved / stage1)
    try {
      const st = DS.newState({ name: String(raw.name || '상단주').slice(0, 20), heroClass: 'leader' });
      // 기존 용병 초기화 후 이관
      st.mercs = {}; st.nextMercId = 1;
      if (Number.isFinite(raw.gold)) st.gold = Math.max(0, Math.round(raw.gold));
      if (Number.isFinite(raw.wins)) { st.stats.battlesWon = raw.wins; }
      const nameToId = {}; DS.GOODS.forEach(g => { nameToId[g.name] = g.id; });
      if (raw.goods && typeof raw.goods === 'object') {
        for (const k in raw.goods) { const gid = DS.GOOD[k] ? k : nameToId[k]; if (gid && Number.isFinite(raw.goods[k])) st.inv.goods[gid] = Math.max(0, Math.round(raw.goods[k])); }
      }
      if (Array.isArray(raw.party)) {
        for (const p of raw.party) {
          if (!p) continue;
          const kind = p.kind === 'archer' ? 'archer' : 'spear';
          if (raw.party.indexOf(p) === 0 && raw.version !== 1) continue; // 상단주 항목은 주인공
          const m = DS.grantMerc(st, kind, DS.clamp(Math.round(p.level || 1), 1, 60));
          if (p.name) m.name = String(p.name).slice(0, 12);
        }
      }
      if (!Object.keys(st.mercs).length) { DS.grantMerc(st, 'spear', 1, '돌쇠'); DS.grantMerc(st, 'archer', 1, '매화'); }
      st.hero.lv = DS.clamp(Math.round(raw.lv || 1), 1, 80);
      const hs = DS.heroStats(st); st.hero.hp = hs.maxHp; st.hero.mp = hs.maxMp;
      st.flags.migrated = true;
      normalize(st);
      return st;
    } catch (e) { return null; }
  };
  DS.saveToStorage = function (st, kind) {
    try {
      st.updatedAt = Date.now(); st.savedAt = Date.now();
      const key = DS.SAVE[kind] || DS.SAVE.auto;
      localStorage.setItem(key, JSON.stringify(st));
      if (kind === 'manual' || kind === 'auto') localStorage.setItem(key + '_at', String(st.savedAt));
      return true;
    } catch (e) { return false; }
  };
  DS.loadFromStorage = function (kind) {
    try {
      const key = DS.SAVE[kind] || DS.SAVE.auto;
      const raw = localStorage.getItem(key); if (!raw) return null;
      return DS.migrate(JSON.parse(raw));
    } catch (e) { return null; }
  };
  DS.hasSave = function (kind) { try { return !!localStorage.getItem(DS.SAVE[kind] || DS.SAVE.auto); } catch (e) { return false; } };
  DS.saveInfo = function (kind) {
    try {
      const key = DS.SAVE[kind]; const raw = localStorage.getItem(key); if (!raw) return null;
      const s = JSON.parse(raw);
      return { at: s.savedAt || s.updatedAt || 0, name: s.name, lv: (s.hero && s.hero.lv) || 1, gold: s.gold, version: s.version };
    } catch (e) { return null; }
  };
  DS.findLegacy = function () {
    const out = [];
    for (const k of DS.LEGACY_KEYS) {
      try {
        const raw = localStorage.getItem(k); if (!raw) continue;
        const s = JSON.parse(raw);
        out.push({ key: k, name: (s && s.name) || '이름 없음', version: s && s.version, gold: s && s.gold, saved: !!(s && (s.gold != null || s.hero)) });
      } catch (e) { }
    }
    return out;
  };
  DS.importLegacy = function (key) {
    try { const raw = JSON.parse(localStorage.getItem(key)); const st = DS.migrate(raw); if (st) return st; } catch (e) { }
    return null;
  };
  DS.exportJSON = function (st) { return JSON.stringify(st); };
  DS.importJSON = function (text) {
    try { const raw = JSON.parse(text); const st = DS.migrate(raw); return st; } catch (e) { return null; }
  };
})();
