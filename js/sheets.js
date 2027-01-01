'use strict';
/* ============================================================
   동방상단 — 시트 메뉴 (용병·장비·도감·메뉴) & 타이틀 액션
   ============================================================ */
(function () {
  const DS = window.DS, UI = DS.ui, $ = id => document.getElementById(id), esc = DS.esc, fmtStats = DS.fmtStats;
  const SLOTS = DS.SLOTS;

  const SHEET_TABS = {
    merc: [['active', '출전 편성'], ['stored', '보관']],
    inv: [['gear', '주인공·장비'], ['bag', '소지품']],
    codex: [['boss', '보스'], ['monster', '몬스터'], ['merc', '용병'], ['goods', '특산품'], ['equip', '장비']],
    menu: [['quest', '퀘스트'], ['save', '저장·복원'], ['settings', '설정']]
  };
  const SHEET_TITLES = { merc: '용병 · 장수', inv: '주인공 · 소지품', codex: '도감', menu: '메뉴' };
  const DEFAULT_TAB = { merc: 'active', inv: 'gear', codex: 'boss', menu: 'quest' };

  UI.openSheet = function (kind) {
    UI.sheet = kind; UI.sheetTab = DEFAULT_TAB[kind]; UI.selectedMerc = null;
    renderSheet(); $('sheet').classList.remove('hidden');
    DS.sfx('open');
  };
  UI.closeSheet = function () { UI.sheet = null; $('sheet').classList.add('hidden'); };
  UI.refreshSheet = function () { if (UI.sheet) renderSheet(); };

  function renderSheet() {
    const g = DS.g; if (!g || !UI.sheet) return;
    const kind = UI.sheet;
    $('sheetTitle').textContent = SHEET_TITLES[kind];
    $('sheetTabs').innerHTML = SHEET_TABS[kind].map(t => '<button class="' + (UI.sheetTab === t[0] ? 'on' : '') + '" data-act="sheet-tab" data-a="' + t[0] + '">' + t[1] + '</button>').join('');
    let html = '';
    if (kind === 'merc') html = renderMercSheet(g);
    else if (kind === 'inv') html = renderInvSheet(g);
    else if (kind === 'codex') html = renderCodexSheet(g);
    else if (kind === 'menu') html = renderMenuSheet(g);
    $('sheetBody').innerHTML = html;
  }
  UI.renderSheet = renderSheet;

  /* ---------- 용병 시트 ---------- */
  function equipSlots(ownerId, equipMap) {
    const g = DS.g;
    return '<div class="slots">' + SLOTS.map(s => {
      const uid = equipMap[s.id]; const e = uid ? DS.itemAt(g, uid) : null;
      if (e) { const def = DS.EQUIP[e.itemId]; return '<button class="slot" data-act="equip-picker" data-a="' + ownerId + '" data-b="' + s.id + '" style="text-align:left"><span>' + s.name + '</span><b>' + def.name + (e.enh ? ' +' + e.enh : '') + '</b></button>'; }
      return '<button class="slot empty" data-act="equip-picker" data-a="' + ownerId + '" data-b="' + s.id + '" style="text-align:left"><span>' + s.name + '</span><b>비어 있음</b></button>';
    }).join('') + '</div>';
  }
  function mercDetail(g, m) {
    const c = DS.MERC_CLASSES[m.classId], s = DS.mercStats(g, m);
    const need = DS.expNeed(m.lv);
    const req = DS.promoteReq(m), can = DS.canPromote(g, m), next = req ? c.tiers[m.tier + 1] : null;
    let html = '<div class="card gold"><div class="row" style="align-items:flex-start;gap:10px"><img src="' + c.portrait + '" alt="" style="width:78px;height:78px;border-radius:12px;object-fit:cover;border:1px solid var(--gold2);flex:none"><div style="flex:1;min-width:0">' +
      '<div class="row between"><b style="font-family:var(--serif);font-size:18px;color:var(--gold)">' + esc(m.name) + '</b><span class="chip">' + s.name + ' · ' + c.role + '</span></div>' +
      '<div class="small muted">Lv.' + m.lv + ' · EXP ' + fmtN(m.exp) + '/' + fmtN(need) + (m.active ? ' · 출전 중' : ' · 보관 중') + '</div><div class="bar"><i style="width:' + Math.min(100, m.exp / need * 100) + '%"></i></div>' +
      '<div class="row small" style="gap:4px;margin-top:4px"><span class="chip">HP ' + Math.ceil(m.hp) + '/' + s.maxHp + '</span><span class="chip">MP ' + Math.floor(m.mp) + '/' + s.maxMp + '</span><span class="chip">공격 ' + s.atk + '</span><span class="chip">방어 ' + s.def + '</span></div>' +
      '<div class="tiny muted" style="margin-top:3px">사거리 ' + s.range + ' · 공격속도 ' + s.aspd + ' · 이동 ' + s.move + (s.weight ? ' · 운송 적재 +' + s.weight : '') + ' · ' + (s.atkKind === 'melee' ? '근접 물리' : s.atkKind === 'ranged' ? '원거리' : '마법') + '</div>' +
      '</div></div>';
    html += '<div class="h3">보유 스킬</div><div class="small">' + s.skills.map(sid => { const sk = DS.SKILLS[sid]; return '<b class="goldtxt">' + sk.name + '</b> <span class="muted">(MP ' + sk.mp + ' · ' + sk.cd + '초)</span> — ' + sk.desc; }).join('<br>') + '</div>';
    html += '<div class="h3">장비</div>' + equipSlots(m.id, m.equip);
    html += '<div class="row" style="margin-top:8px"><button class="btn sm ' + (m.active ? 'alt' : 'jade') + '" data-act="merc-active" data-a="' + m.id + '" data-b="' + (m.active ? '0' : '1') + '">' + (m.active ? '보관하기' : '출전시키기') + '</button><button class="btn sm red" data-act="merc-dismiss" data-a="' + m.id + '">해고</button></div>';
    html += '<div class="h3">전직</div>';
    if (next) {
      html += '<div class="small">다음 단계: <b class="goldtxt">' + next.name + '</b> — Lv.' + req.lv + ' · ' + DS.fmt(req.gold) + '전 · ' + Object.keys(req.mats).map(k => DS.MATS[k].name + ' ' + (g.inv.mats[k] || 0) + '/' + req.mats[k]).join(', ') + '<br><span class="' + (can.ok ? 'jadetxt' : 'muted') + '">' + can.msg + '</span>' + (can.ok ? ' (마을 전직소에서 전직)' : '') + '</div>';
      const c0 = req.mats; const st = c0[Object.keys(c0)[0]];
    } else html += '<div class="small muted">최종 전직 단계입니다. 이 이상은 없습니다.</div>';
    html += '</div>';
    return html;
  }
  function fmtN(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function renderMercSheet(g) {
    const list = Object.values(g.mercs).filter(m => UI.sheetTab === 'active' ? m.active : !m.active);
    let html = '<div class="row between small" style="margin-bottom:6px"><span>출전 <b class="goldtxt">' + DS.activeMercs(g).length + '/11</b> · 보관 <b>' + (Object.values(g.mercs).length - DS.activeMercs(g).length) + '</b> · 총 ' + Object.values(g.mercs).length + '/20명</span><span class="muted">출전 편성은 주인공 포함 최대 12명</span></div>';
    if (UI.selectedMerc && g.mercs[UI.selectedMerc]) {
      const cur = g.mercs[UI.selectedMerc];
      if ((UI.sheetTab === 'active') === !!cur.active) html += mercDetail(g, cur);
      else UI.selectedMerc = null;
    }
    if (!list.length) html += '<div class="card small muted">' + (UI.sheetTab === 'active' ? '출전 중인 용병이 없습니다.' : '보관 중인 용병이 없습니다.') + '</div>';
    for (const m of list) {
      const c = DS.MERC_CLASSES[m.classId], s = DS.mercStats(g, m);
      html += '<div class="itemrow" style="cursor:pointer" data-act="merc-select" data-a="' + m.id + '"><img class="ic" src="' + c.portrait + '" alt=""><div class="tx"><b>' + esc(m.name) + '</b> <span class="muted">' + s.name + ' Lv.' + m.lv + '</span><br><span class="tiny muted">HP ' + Math.ceil(m.hp) + '/' + s.maxHp + ' · 공격 ' + s.atk + ' · 방어 ' + s.def + ' · ' + c.role + '</span></div><button class="btn sm alt" data-act="merc-select" data-a="' + m.id + '">' + (UI.selectedMerc === m.id ? '선택됨' : '관리') + '</button></div>';
    }
    return html;
  }

  /* ---------- 주인공/소지품 시트 ---------- */
  function renderInvSheet(g) {
    if (UI.sheetTab === 'bag') return renderBag(g);
    const hs = DS.heroStats(g), h = g.hero, cls = DS.HERO_CLASSES[g.heroClass];
    const need = DS.expNeed(h.lv);
    const statDefs = [['str', '힘', '물리 공격·운반'], ['agi', '민첩', '공격속도·이동'], ['vit', '생명', '최대 체력·방어'], ['int', '지력', '마력·마법 공격']];
    let html = '<div class="card gold"><div class="row" style="align-items:flex-start;gap:10px"><img src="' + DS.heroPortrait(g) + '" alt="" style="width:82px;height:82px;border-radius:12px;object-fit:cover;border:1px solid var(--gold2);flex:none;' + (h.appearance === 1 ? 'filter:sepia(.55) saturate(1.3)' : '') + '"><div style="flex:1;min-width:0"><div class="row between"><b style="font-family:var(--serif);font-size:18px;color:var(--gold)">' + esc(g.name) + '</b><span class="chip">' + cls.name + ' · ' + g.origin + ' · ' + DS.genderLabel(g) + '</span></div>' +
      '<div class="small muted">Lv.' + h.lv + ' · EXP ' + fmtN(h.exp) + '/' + fmtN(need) + ' · 명성 ' + g.fame + '</div><div class="bar"><i style="width:' + Math.min(100, h.exp / need * 100) + '%"></i></div>' +
      '<div class="row small" style="gap:4px;margin-top:4px"><span class="chip">체력 ' + Math.ceil(h.hp) + '/' + hs.maxHp + '</span><span class="chip">마력 ' + Math.floor(h.mp) + '/' + hs.maxMp + '</span><span class="chip">공격 ' + hs.atk + '</span><span class="chip">방어 ' + hs.def + '</span></div>' +
      '<div class="tiny muted" style="margin-top:3px">공격속도 ' + hs.aspd + ' · 이동 ' + hs.move + ' · 사거리 ' + hs.range + ' · ' + (hs.atkKind === 'melee' ? '근접' : hs.atkKind === 'ranged' ? '원거리' : '마법') + '</div></div></div>';
    html += '<div class="h3">능력치 분배 <span class="tag">남은 포인트 ' + h.statPoints + '</span></div><div class="statgrid">' + statDefs.map(s => '<div><span>' + s[1] + '</span><b>' + (h.stats[s[0]] + (hs[s[0]] - h.stats[s[0]])) + '</b>' + (h.statPoints > 0 ? '<button class="btn sm" style="min-height:28px;padding:2px 8px;margin-top:3px" data-act="stat-add" data-a="' + s[0] + '">+1</button>' : '<div class="tiny muted">' + s[2] + '</div>') + '</div>').join('') + '</div>';
    html += '<div class="tiny muted" style="margin-top:4px">레벨업마다 능력치 포인트 3점을 얻습니다. 장비 보너스는 괄호 안 수치에 포함됩니다.</div>';
    html += '<div class="h3">장비</div>' + equipSlots('hero', h.equip);
    html += '<div class="h3">보유 스킬</div><div class="small">' + hs.skills.map(sid => { const sk = DS.SKILLS[sid]; return '<b class="goldtxt">' + sk.name + '</b> <span class="muted">(MP ' + sk.mp + ' · ' + sk.cd + '초)</span> — ' + sk.desc; }).join('<br>') + '</div></div>';
    return html;
  }
  function renderBag(g) {
    let html = '<div class="h3">소모품</div>';
    const pots = Object.keys(DS.POTIONS).filter(k => (g.inv.potions[k] || 0) > 0);
    if (!pots.length) html += '<div class="card small muted">소모품이 없습니다.</div>';
    for (const pid of pots) {
      const p = DS.POTIONS[pid];
      html += '<div class="itemrow"><div class="tx"><b>' + p.name + '</b> ×' + g.inv.potions[pid] + '<br><span class="tiny muted">' + p.desc + '</span></div>' + (p.kind === 'revive' ? '' : '<button class="btn sm" data-act="use-potion" data-a="' + pid + '" data-b="hero">주인공에게</button>') + '</div>';
    }
    html += '<div class="h3">장비 (' + g.inv.equips.length + ')</div>';
    if (!g.inv.equips.length) html += '<div class="card small muted">보유한 장비가 없습니다.</div>';
    for (const e of g.inv.equips) {
      const def = DS.EQUIP[e.itemId]; const owner = DS.findEquippedOwner(g, e.uid);
      const ownerName = owner === 'hero' ? g.name : owner && g.mercs[owner] ? g.mercs[owner].name : null;
      html += '<div class="itemrow"><div class="tx"><b>' + def.name + (e.enh ? ' +' + e.enh : '') + '</b> <span class="chip" style="font-size:9px;min-height:20px;padding:1px 6px">' + SLOTS.find(s => s.id === def.slot).name + '</span>' + (ownerName ? ' <span class="tiny jadetxt">' + esc(ownerName) + ' 착용 중</span>' : '') + '<br><span class="tiny muted">' + fmtStats(def.stats) + ' — ' + esc(def.desc) + '</span></div>' +
        (owner ? '<button class="btn sm alt" data-act="unequip" data-a="' + owner + '" data-b="' + def.slot + '">해제</button>' : '') +
        '<button class="btn sm" data-act="equip-do" data-a="' + e.uid + '" data-b="hero">주인공 장착</button>' +
        (!owner ? '<button class="btn sm ghost" data-act="salvage" data-a="' + e.uid + '">분해</button>' : '') + '</div>';
    }
    html += '<div class="h3">특산품</div>';
    const gks = Object.keys(g.inv.goods).filter(k => g.inv.goods[k] > 0);
    if (!gks.length) html += '<div class="card small muted">소지한 특산품이 없습니다. 시장에서 매입하세요.</div>';
    for (const gid of gks) { const gd = DS.GOOD[gid]; html += '<div class="itemrow"><div class="tx"><b>' + gd.name + '</b> ×' + g.inv.goods[gid] + ' <span class="muted">(무게 ' + gd.weight * g.inv.goods[gid] + ')</span><br><span class="tiny muted">' + gd.desc + '</span></div></div>'; }
    html += '<div class="h3">재료</div>';
    const mks = Object.keys(g.inv.mats).filter(k => g.inv.mats[k] > 0);
    if (!mks.length) html += '<div class="card small muted">재료가 없습니다.</div>';
    for (const mid of mks) { const m = DS.MATS[mid]; html += '<div class="itemrow"><div class="tx"><b>' + m.name + '</b> ×' + g.inv.mats[mid] + '<br><span class="tiny muted">' + m.desc + '</span></div></div>'; }
    return html;
  }

  /* ---------- 도감 시트 ---------- */
  function renderCodexSheet(g) {
    const c = DS.codexCounts(g); const tab = UI.sheetTab;
    let html = '<div class="row small" style="gap:5px;margin-bottom:7px"><span class="chip ' + (tab === 'boss' ? 'on' : '') + '">보스 ' + c.bosses[0] + '/' + c.bosses[1] + '</span><span class="chip ' + (tab === 'monster' ? 'on' : '') + '">몬스터 ' + c.monsters[0] + '/' + c.monsters[1] + '</span><span class="chip ' + (tab === 'merc' ? 'on' : '') + '">용병 ' + c.mercs[0] + '/' + c.mercs[1] + '</span><span class="chip ' + (tab === 'goods' ? 'on' : '') + '">특산품 ' + c.goods[0] + '/' + c.goods[1] + '</span><span class="chip ' + (tab === 'equip' ? 'on' : '') + '">장비 ' + c.equips[0] + '/' + c.equips[1] + '</span></div>';
    if (tab === 'boss') {
      html += '<div class="grid2">';
      for (const b of DS.BOSS_LIST) {
        const cl = g.bossClears[b.id]; const n = DS.NODE[b.node];
        html += '<div class="card" style="padding:7px;' + (cl ? '' : 'opacity:.72') + '"><img src="' + b.portrait + '" alt="" style="width:100%;aspect-ratio:1.6;object-fit:cover;border-radius:9px;border:1px solid ' + (cl ? 'var(--gold2)' : 'var(--line2)') + ';' + (cl ? '' : 'filter:grayscale(.85) brightness(.7)') + '"><div class="small" style="margin-top:4px"><b class="goldtxt">' + esc(b.name) + '</b><br><span class="tiny muted">' + esc(b.title) + ' · ' + DS.REGIONS[n.region].name + ' ' + esc(n.name) + ' · Lv.' + b.lv + '</span><br>' + (cl ? '<span class="chip jadetxt" style="min-height:22px;padding:1px 7px">토벌 완료 ✓ ' + cl.count + '회</span><div class="tiny muted" style="margin-top:3px">' + b.patterns.map(p => p.name).join(' / ') + '<br>드롭: ' + DS.EQUIP[b.reward.equip].name + '</div>' : '<span class="chip" style="min-height:22px;padding:1px 7px">미토벌</span><div class="tiny muted" style="margin-top:3px">' + esc(n.name) + '에서 도전할 수 있습니다.</div>') + '</div></div>';
      }
      html += '</div>';
    } else if (tab === 'monster') {
      html += '<div class="small muted" style="margin-bottom:5px">거점마다 두 종류의 몬스터가 서식합니다. 사냥에 성공하면 도감에 기록됩니다.</div>';
      for (const n of DS.NODES) {
        n.hunt.forEach((h, i) => {
          const seen = !!g.codex.monsters[n.id + '_' + i];
          html += '<div class="itemrow"><div class="tx"><b>' + (seen ? esc(h.name) : '???') + '</b> <span class="muted">Lv.' + h.lv + ' · ' + h.count + '마리</span><br><span class="tiny muted">' + DS.REGIONS[n.region].name + ' ' + esc(n.name) + ' · ' + (seen ? UI.mobKindDesc(h.kind) : '미발견') + '</span></div>' + (seen ? '<span class="chip jadetxt">기록 ✓</span>' : '<span class="chip">미발견</span>') + '</div>';
        });
      }
    } else if (tab === 'merc') {
      html += '<div class="grid2">';
      for (const cid in DS.MERC_CLASSES) {
        const c = DS.MERC_CLASSES[cid];
        html += '<div class="card" style="padding:7px"><b class="goldtxt">' + c.name + ' 계열</b> <span class="tiny muted">' + c.role + '</span><div class="row" style="gap:4px;margin-top:4px">';
        c.tiers.forEach((t, ti) => {
          const seen = !!g.codex.mercs[cid + '_' + ti];
          html += '<div style="flex:1;text-align:center;' + (seen ? '' : 'opacity:.45;filter:grayscale(.8)') + '"><img src="' + c.portrait + '" alt="" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;border:1px solid var(--line2)"><div class="tiny" style="margin-top:2px">' + (seen ? t.name : '???') + '</div></div>';
        });
        html += '</div></div>';
      }
      html += '</div>';
    } else if (tab === 'goods') {
      html += '<div class="grid2">';
      for (const gd of DS.GOODS) {
        const seen = !!g.codex.goods[gd.id];
        html += '<div class="card" style="padding:7px;' + (seen ? '' : 'opacity:.6') + '"><b class="goldtxt">' + (seen ? gd.name : '???') + '</b> <span class="region-pill r-' + gd.region + '" style="font-size:9px;padding:1px 6px">' + DS.REGIONS[gd.region].name + '</span><div class="tiny muted" style="margin-top:3px">기본가 ' + gd.base + '전 · 무게 ' + gd.weight + '<br>' + (seen ? esc(gd.desc) : '거래하면 도감에 기록됩니다.') + '</div></div>';
      }
      html += '</div>';
    } else if (tab === 'equip') {
      for (const def of DS.EQUIPS) {
        const seen = !!g.codex.equips[def.id];
        html += '<div class="itemrow"><div class="tx"><b>' + (seen ? def.name : '???') + '</b> <span class="chip" style="font-size:9px;min-height:20px;padding:1px 6px">' + SLOTS.find(s => s.id === def.slot).name + '</span><br><span class="tiny muted">' + (seen ? fmtStats(def.stats) + ' — ' + esc(def.desc) : '획득하면 기록됩니다.') + '</span></div></div>';
      }
    }
    return html;
  }

  /* ---------- 메뉴 시트 ---------- */
  function renderMenuSheet(g) {
    if (UI.sheetTab === 'quest') return UI.renderQuestBoard(DS.g, '퀘스트');
    if (UI.sheetTab === 'save') {
      const auto = DS.saveInfo('auto'), man = DS.saveInfo('manual');
      const line = (label, info) => '<div class="itemrow"><div class="tx"><b>' + label + '</b><br><span class="tiny muted">' + (info ? esc(info.name) + ' Lv.' + info.lv + ' · ' + DS.fmt(info.gold || 0) + '전 · ' + new Date(info.at || Date.now()).toLocaleString('ko-KR') : '저장 없음') + '</span></div></div>';
      let html = '<div class="card small">저장 데이터는 이 브라우저(localStorage)에 보관됩니다. 15초마다 자동 저장되며, 백업 JSON을 파일로 내려받거나 다시 불러올 수 있습니다.</div>';
      html += line('자동 저장', auto) + line('수동 저장', man);
      html += '<div class="row" style="margin:7px 0"><button class="btn" data-act="save-manual">수동 저장</button><button class="btn alt" data-act="save-auto">자동 저장</button></div>';
      html += '<div class="row" style="margin:7px 0"><button class="btn alt" data-act="load-manual">수동 불러오기</button><button class="btn alt" data-act="load-auto">자동 불러오기</button></div>';
      html += '<div class="h3">백업 / 복원 (JSON)</div><div class="row"><button class="btn sm" data-act="export-json">내보내기</button><button class="btn sm alt" data-act="import-dialog">가져오기</button></div>';
      const leg = DS.findLegacy();
      if (leg.length) {
        html += '<div class="h3">이전 시험판 저장 이관</div>' + leg.slice(0, 5).map(l => '<button class="btn sm ghost wide" style="margin-bottom:4px" data-act="load-legacy" data-a="' + esc(l.key) + '">이관: ' + esc(l.name) + ' (' + DS.fmt(l.gold || 0) + '전)</button>').join('');
      }
      html += '<div class="h3">새 게임</div><button class="btn sm red" data-act="newgame-confirm">새 게임 시작 (현재 자동 저장 덮어씀)</button>';
      return html;
    }
    if (UI.sheetTab === 'settings') {
      return '<div class="card small"><div class="row between"><span>효과음</span><button class="btn sm ' + (g.settings.sound ? 'jade' : 'alt') + '" data-act="toggle-sound">' + (g.settings.sound ? '켜짐' : '꺼짐') + '</button></div>' +
        '<div class="row between" style="margin-top:6px"><span>자동전투 기본값</span><button class="btn sm ' + (g.settings.autoBattle ? 'jade' : 'alt') + '" data-act="toggle-autobattle">' + (g.settings.autoBattle ? '자동 ON' : '수동 OFF') + '</button></div>' +
        '<div class="row between" style="margin-top:6px"><span>전투 배속 기본값</span><button class="btn sm alt" data-act="toggle-speed">' + g.settings.speed + '×</button></div></div>' +
        '<div class="card small">동방상단 v' + DS.GAME_VERSION + ' · 오프라인 싱글플레이 (저장 형식 v' + DS.VERSION + ' 호환)<br>거점 ' + DS.NODES.length + '곳 (조선·일본·중국) · 보스 ' + DS.BOSS_LIST.length + ' · 특산품 ' + DS.GOODS.length + '종 · 용병 ' + DS.MERC_CLASS_LIST.length + '계열 × 3단계</div>' +
        '<div class="card small"><b class="goldtxt">플레이 기록</b><br>전투 승리 ' + g.stats.battlesWon + ' · 패배 ' + g.stats.battlesLost + ' · 보스 토벌 ' + Object.keys(g.bossClears).length + '곳<br>거래 ' + (g.stats.soldTotal + g.stats.boughtTotal) + '회 · 순이익 ' + DS.fmt(Math.round(g.trade.revenue - g.trade.cost)) + '전<br>이동 ' + g.stats.travelCount + '회 · 누적 ' + DS.fmt(g.stats.distance) + '리 · 고용 ' + g.stats.hired + ' · 전직 ' + g.stats.promotions + '</div>';
    }
    return '';
  }

  /* ---------- 장비 선택 다이얼로그 ---------- */
  function openEquipPicker(ownerId, slot) {
    const g = DS.g;
    const owner = ownerId === 'hero' ? null : g.mercs[ownerId];
    const ownerName = ownerId === 'hero' ? g.name + ' (주인공)' : owner ? owner.name + ' (' + DS.mercDisplayName(owner) + ')' : '';
    const eqMap = ownerId === 'hero' ? g.hero.equip : owner.equip;
    const curUid = eqMap[slot];
    const cands = g.inv.equips.filter(e => DS.EQUIP[e.itemId].slot === slot);
    const slotName = SLOTS.find(s => s.id === slot).name;
    let html = '<div class="small muted" style="margin-bottom:5px">' + esc(ownerName) + ' · ' + slotName + ' 슬롯</div>';
    if (!cands.length) html += '<div class="card small muted">소지품에 ' + slotName + ' 장비가 없습니다. 상점에서 구매하세요.</div>';
    for (const e of cands) {
      const def = DS.EQUIP[e.itemId]; const other = DS.findEquippedOwner(g, e.uid);
      const cur = other === ownerId;
      html += '<div class="itemrow"><div class="tx"><b>' + def.name + (e.enh ? ' +' + e.enh : '') + '</b>' + (cur ? ' <span class="tiny jadetxt">착용 중</span>' : other ? ' <span class="tiny muted">' + esc(other === 'hero' ? '주인공' : (g.mercs[other] ? g.mercs[other].name : '다른 용병')) + ' 착용</span>' : '') + '<br><span class="tiny muted">' + fmtStats(def.stats) + '</span></div>' + (cur ? '' : '<button class="btn sm" data-act="equip-do" data-a="' + e.uid + '" data-b="' + ownerId + '">장착</button>') + '</div>';
    }
    const btns = [{ label: '닫기', act: 'equip-close', cls: 'alt' }];
    if (curUid) btns.unshift({ label: '해제하기', act: 'unequip', arg: ownerId + '|' + slot, cls: 'red' });
    DS.ui.dialog({ title: slotName + ' 장비 선택', html, buttons: btns });
  }

  /* ---------- 액션 등록 ---------- */
  Object.assign(DS.acts, {
    'close-sheet': function () { UI.closeSheet(); },
    'open-menu': function () { UI.openSheet('menu'); },
    'nav-world': function () { UI.closeSheet(); UI.showScreen('world'); },
    'nav-village': function () { UI.closeSheet(); UI.openVillage(); },
    'nav-merc': function () { UI.openSheet('merc'); },
    'nav-inv': function () { UI.openSheet('inv'); },
    'nav-codex': function () { UI.openSheet('codex'); },
    'nav-menu': function () { UI.openSheet('menu'); },
    'sheet-tab': function (ds) { UI.sheetTab = ds.a; renderSheet(); },
    'merc-select': function (ds) { UI.selectedMerc = UI.selectedMerc === ds.a ? null : ds.a; renderSheet(); },
    'equip-picker': function (ds) { openEquipPicker(ds.a, ds.b); },
    'equip-close': function () { DS.ui.closeDialog(); },
    'equip-do': function (ds) {
      const r = DS.equipItem(DS.g, ds.b, ds.a);
      if (r.ok) DS.sfx('equip');
      DS.ui.closeDialog(); DS.ui.saveAuto();
      return r.msg;
    },
    'unequip': function (ds) {
      const parts = String(ds.a).includes('|') ? ds.a.split('|') : [ds.a, ds.b];
      DS.unequipItem(DS.g, parts[0], parts[1]);
      DS.ui.closeDialog(); DS.ui.saveAuto();
      return '장비를 해제했습니다.';
    },
    'stat-add': function (ds) {
      const ok = DS.spendStat(DS.g, ds.a);
      if (ok) DS.sfx('levelup');
      DS.ui.saveAuto();
      return ok ? '능력치를 올렸습니다.' : '남은 포인트가 없습니다.';
    },
    'toggle-sound': function () { const g = DS.g; g.settings.sound = !g.settings.sound; DS.setSound(g.settings.sound); DS.ui.saveAuto(); return g.settings.sound ? '효과음 켜짐' : '효과음 꺼짐'; },
    'toggle-bgm': function () { const on = DS.bgm.toggle(); return on ? 'BGM 켜짐' : 'BGM 음소거'; },
    'toggle-autobattle': function () { const g = DS.g; g.settings.autoBattle = !g.settings.autoBattle; DS.ui.saveAuto(); return '자동전투 기본값: ' + (g.settings.autoBattle ? 'ON' : 'OFF'); },
    'toggle-speed': function () { const g = DS.g; g.settings.speed = g.settings.speed === 1 ? 2 : g.settings.speed === 2 ? 4 : 1; DS.ui.saveAuto(); return '전투 배속 기본값: ' + g.settings.speed + '×'; },
    'save-manual': function () { const ok = DS.saveToStorage(DS.g, 'manual'); DS.ui.saveAuto(); return ok ? '수동 저장 완료.' : '저장에 실패했습니다.'; },
    'save-auto': function () { const ok = DS.saveToStorage(DS.g, 'auto'); return ok ? '자동 저장 완료.' : '저장에 실패했습니다.'; },
    'load-manual': function () { const st = DS.loadFromStorage('manual'); if (!st) return '수동 저장 데이터가 없습니다.'; DS.ui.startGame(st); return '수동 저장을 불러왔습니다.'; },
    'load-auto': function () { const st = DS.loadFromStorage('auto'); if (!st) return '자동 저장 데이터가 없습니다.'; DS.ui.startGame(st); return '자동 저장을 불러왔습니다.'; },
    'export-json': function () {
      const txt = DS.exportJSON(DS.g);
      DS.ui.dialog({ title: '백업 내보내기', html: '<div class="small muted" style="margin-bottom:5px">아래 JSON을 복사하거나 파일로 내려받으세요.</div><textarea id="expText" class="field" style="width:100%;height:150px;min-height:120px;border-radius:9px;background:rgba(0,0,0,.3);color:var(--paper);border:1px solid var(--line2);font-size:11px" readonly>' + esc(txt) + '</textarea>', buttons: [{ label: '파일 다운로드', act: 'export-download', cls: 'jade' }, { label: '복사', act: 'export-copy', cls: 'alt' }, { label: '닫기', act: 'dialog-close', cls: 'alt' }] });
    },
    'export-download': function () {
      try {
        const txt = $('expText').value; const blob = new Blob([txt], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'dongbang-sangdan-save-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      } catch (e) { }
      return '백업 파일을 내려받았습니다.';
    },
    'export-copy': function () {
      try { const t = $('expText'); t.select(); document.execCommand('copy'); } catch (e) { }
      return '백업 JSON을 복사했습니다.';
    },
    'import-dialog': function () {
      DS.ui.dialog({ title: '백업 가져오기', html: '<div class="small muted" style="margin-bottom:5px">백업 JSON을 붙여넣거나 파일을 선택하세요. 기존 이전 버전 저장도 자동 변환됩니다.</div><input type="file" id="impFile" accept=".json,application/json" style="margin-bottom:6px;color:var(--paper2);font-size:12px"><textarea id="impText" style="width:100%;height:130px;border-radius:9px;background:rgba(0,0,0,.3);color:var(--paper);border:1px solid var(--line2);font-size:11px" placeholder="{...저장 JSON...}"></textarea>', buttons: [{ label: '복원하기', act: 'import-json', cls: 'jade' }, { label: '취소', act: 'dialog-close', cls: 'alt' }] });
      const f = $('impFile'); if (f) f.addEventListener('change', function () { const file = f.files && f.files[0]; if (!file) return; const rd = new FileReader(); rd.onload = function () { const t = $('impText'); if (t) t.value = String(rd.result || ''); }; rd.readAsText(file); });
    },
    'import-json': function () {
      const el = $('impText'); const st = el ? DS.importJSON(el.value) : null;
      if (!st) return '올바른 저장 데이터가 아닙니다.';
      DS.ui.closeDialog(); DS.ui.startGame(st);
      return '백업에서 복원했습니다.';
    },
    'newgame-confirm': function () {
      DS.ui.dialog({ title: '새 게임', html: '<div class="small">정말 새 게임을 시작할까요? 현재 자동 저장은 새 게임으로 덮어써집니다(수동 저장은 남습니다).</div>', buttons: [{ label: '새 게임', act: 'newgame-go', cls: 'red' }, { label: '취소', act: 'dialog-close', cls: 'alt' }] });
    },
    'newgame-go': function () { DS.ui.closeDialog(); UI.closeSheet(); UI.screen = 'title'; UI.create.name = ''; DS.g = null; DS.ui.showScreen('title'); return null; },
    'set-create': function (ds) { UI.create[ds.a] = ds.a === 'appearance' ? Number(ds.b) : ds.b; UI.renderTitle(); },
    'create-start': function () {
      const name = (UI.create.name || '').trim().slice(0, 12) || '상단주';
      const st = DS.newState({ name, gender: UI.create.gender, origin: UI.create.origin, heroClass: UI.create.heroClass, appearance: UI.create.appearance });
      st.hero.appearance = UI.create.appearance;
      UI.startGame(st);
      return "상단 '" + name + "' 출발! 넓은 필드를 걸어 다니며 시설을 이용하고, 세계지도로 다른 거점에 다녀오세요.";
    },
    'title-load': function (ds) {
      const st = DS.loadFromStorage(ds.a);
      if (!st) return '저장 데이터를 불러오지 못했습니다.';
      UI.startGame(st);
      return '저장을 불러왔습니다. 이어서 플레이하세요.';
    },
    'load-legacy': function (ds) {
      const st = DS.importLegacy(ds.a);
      if (!st) return '이전 저장을 변환하지 못했습니다.';
      UI.startGame(st);
      return '이전 시험판 저장을 새 판으로 이관했습니다!';
    }
  });

  /* ---------- 게임 시작 ---------- */
  UI.startGame = function (st) {
    DS.g = st;
    DS.world.initialized = false;
    DS.world.selected = st.node;
    DS.world.cam = { x: 672, y: 378, z: 1 };
    UI.sheet = null; UI.selectedMerc = null;
    $('sheet').classList.add('hidden');
    DS.ui.closeDialog();
    DS.setSound(st.settings.sound !== false);
    DS.saveToStorage(st, 'auto');
    UI.lastAuto = Date.now();
    DS.ui.showScreen('field');
    DS.ui.updateTopbar();
  };
})();
