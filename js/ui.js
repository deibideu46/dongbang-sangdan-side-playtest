'use strict';
/* ============================================================
   동방상단 — UI 코어 (타이틀·상단바·월드맵 패널·마을·액션)
   ============================================================ */
(function () {
  const DS = window.DS;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  DS.esc = esc;
  DS.acts = DS.acts || {};
  const UI = DS.ui = {
    screen: 'title', villageFac: 'market', marketTab: 'buy', shopTab: 'buy', marketQty: 1,
    sheet: null, sheetTab: null, selectedMerc: null, equipPicker: null, codexTab: 'boss', menuTab: 'quest',
    create: { name: '', gender: '남', origin: '조선', heroClass: 'leader', appearance: 0 },
    dialogCfg: null, autosaveTimer: 0, lastAuto: 0, _titleBuilt: false
  };

  /* ---------- 토스트/다이얼로그 ---------- */
  let toastTimer = 0;
  DS.ui.toast = function (msg, ms) {
    const el = $('toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2300);
  };
  DS.ui.dialog = function (cfg) {
    UI.dialogCfg = cfg;
    $('dialogBody').innerHTML = (cfg.title ? '<h3>' + esc(cfg.title) + '</h3>' : '') + (cfg.html || '');
    const btns = cfg.buttons || [{ label: '확인', act: 'dialog-close' }];
    $('dialogBtns').innerHTML = btns.map((b, i) => '<button class="btn ' + (b.cls || 'alt') + '" data-act="' + (b.act || 'dialog-close') + '" data-a="' + (b.arg != null ? esc(b.arg) : i) + '" data-i="' + i + '">' + esc(b.label) + '</button>').join('');
    $('dialog').classList.remove('hidden');
    $('dialog').setAttribute('data-kind', cfg.kind || '');
  };
  DS.ui.closeDialog = function () { $('dialog').classList.add('hidden'); UI.dialogCfg = null; };

  /* ---------- 상단바 ---------- */
  DS.ui.updateTopbar = function () {
    const g = DS.g; if (!g) return;
    const hs = DS.heroStats(g); const node = DS.NODE[g.node];
    $('tbName').textContent = g.name;
    $('tbLv').textContent = 'Lv.' + g.hero.lv;
    $('tbLoc').textContent = g.travel ? '이동 중' : node.name;
    const need = DS.expNeed(g.hero.lv);
    $('tbExp').style.width = Math.min(100, g.hero.exp / need * 100) + '%';
    $('tbExpTxt').textContent = 'EXP ' + DS.fmt(g.hero.exp) + ' / ' + DS.fmt(need);
    $('tbHp').style.width = Math.min(100, Math.max(0, g.hero.hp / hs.maxHp * 100)) + '%';
    $('tbMp').style.width = Math.min(100, Math.max(0, g.hero.mp / hs.maxMp * 100)) + '%';
    $('tbGold').textContent = DS.fmt(g.gold) + '전';
    $('tbCargo').textContent = DS.cargoWeight(g) + '/' + DS.capacity(g);
    $('tbFame').textContent = '명성 ' + DS.fmt(g.fame);
  };

  /* ---------- 화면 전환 ---------- */
  DS.ui.showScreen = function (name) {
    UI.screen = name;
    document.querySelectorAll('#stage > .screen').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('#bottomNav button').forEach(b => b.classList.remove('on'));
    $('scr-title').classList.remove('active');
    if (name === 'title') { $('scr-title').classList.add('active'); renderTitle(); return; }
    const el = { world: 'scr-world', village: 'scr-village', battle: 'scr-battle', field: 'scr-field' }[name];
    if (el) $(el).classList.add('active');
    if (name !== 'field' && UI.fieldFac) closeFieldDrawer(true);
    if (name === 'world') { $('navWorld').classList.add('on'); DS.world.ensureView(); DS.world.resize(); renderWorldPanel(); }
    else if (name === 'village') { renderVillage(); }
    else if (name === 'field') { if ($('navField')) $('navField').classList.add('on'); if (DS.field && DS.field.enter) DS.field.enter(DS.g.node); renderFieldHud(); }
    else if (name === 'battle') { /* HUD는 battle.js */ }
    DS.ui.updateTopbar();
  };
  DS.ui.refresh = function () {
    DS.ui.updateTopbar();
    if (UI.sheet && UI.renderSheet) UI.renderSheet();
    if (DS.ui.screen === 'world') { renderWorldPanel(); }
    else if (DS.ui.screen === 'village') { renderVillage(); }
    else if (DS.ui.screen === 'field') { renderFieldHud(); if (UI.fieldFac) renderFieldDrawer(); }
    else if (DS.ui.screen === 'battle') { DS.battle.updateHud && DS.battle.updateHud(); }
    else if (DS.ui.screen === 'title') { /* keep */ }
  };

  /* ---------- 자동 저장 ---------- */
  DS.ui.saveAuto = function () { const g = DS.g; if (!g) return; if (DS.saveToStorage(g, 'auto')) UI.lastAuto = Date.now(); };

  /* ---------- 타이틀 ---------- */
  function saveLine(kind, label) {
    const info = DS.saveInfo(kind); if (!info) return '';
    const d = new Date(info.at || Date.now());
    const stamp = (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    return '<button class="btn wide alt" data-act="title-load" data-a="' + kind + '" style="margin-bottom:6px">' + label + ' — ' + esc(info.name) + ' Lv.' + info.lv + ' · ' + DS.fmt(info.gold || 0) + '전 <span class="tiny muted">(' + stamp + ')</span></button>';
  }
  function renderTitle() {
    const c = UI.create; const cls = DS.HERO_CLASSES[c.heroClass];
    const saves = saveLine('auto', '자동 저장 이어하기') + saveLine('manual', '수동 저장 불러오기');
    const legacy = DS.findLegacy();
    let legacyHtml = '';
    if (legacy.length) {
      legacyHtml = '<div class="sep"></div><div class="h3">이전 시험판 저장 이관</div><div class="small muted" style="margin-bottom:6px">이전 동방상단 시험판 저장을 발견했습니다. 이름·은전·용병·물품을 새 판으로 옮겨 드립니다.</div>';
      legacy.slice(0, 4).forEach(l => {
        legacyHtml += '<button class="btn wide ghost sm" style="margin-bottom:5px" data-act="load-legacy" data-a="' + esc(l.key) + '">이관: ' + esc(l.name) + ' (' + DS.fmt(l.gold || 0) + '전, ' + esc(l.key.split('_').slice(0, 3).join(' ')) + ')</button>';
      });
    }
    const classes = Object.values(DS.HERO_CLASSES).map(k =>
      '<button class="class-card ' + (c.heroClass === k.id ? 'on' : '') + '" data-act="set-create" data-a="heroClass" data-b="' + k.id + '"><img src="' + (c.gender === '여' ? (k.portraitF || k.portrait) : k.portrait) + '" alt="" style="' + (c.appearance === 1 ? 'filter:sepia(.55) saturate(1.3)' : c.appearance === 2 ? 'filter:hue-rotate(160deg) saturate(.9)' : '') + '"><b>' + k.name + '</b></button>').join('');
    const base = cls.base;
    $('titleCard').innerHTML =
      '<h3>상단 출발</h3>' +
      '<label class="field">상단 이름<input id="cName" maxlength="12" placeholder="예: 동방상단" value="' + esc(c.name) + '"></label>' +
      '<div class="field">성별<div class="row">' + [['남', '남성'], ['여', '여성']].map(p => '<button class="chip ' + (c.gender === p[0] ? 'on' : '') + '" data-act="set-create" data-a="gender" data-b="' + p[0] + '">' + p[1] + '</button>').join('') + '</div></div>' +
      '<div class="field">출신 국가<div class="row">' + ['조선', '일본', '중국'].map(v => '<button class="chip ' + (c.origin === v ? 'on' : '') + '" data-act="set-create" data-a="origin" data-b="' + v + '">' + v + '</button>').join('') + '</div></div>' +
      '<div class="field">직업<div class="class-cards">' + classes + '</div></div>' +
      '<div class="field">외형<div class="row">' + ['기본', '노을빛', '청람빛'].map((v, i) => '<button class="chip ' + (c.appearance === i ? 'on' : '') + '" data-act="set-create" data-a="appearance" data-b="' + i + '">' + v + '</button>').join('') + '</div></div>' +
      '<div class="card small"><b class="goldtxt">' + cls.name + '</b> — ' + esc(cls.desc) + '<br>힘 ' + base.str + ' · 민첩 ' + base.agi + ' · 생명 ' + base.vit + ' · 지력 ' + base.int + ' · 기술: ' + cls.skills.map(s => DS.SKILLS[s].name).join(', ') + '</div>' +
      '<button class="btn wide jade" data-act="create-start" style="min-height:48px;font-size:15px;margin-top:4px">동방상단 출발</button>' +
      (saves ? '<div class="sep"></div>' + saves : '') + legacyHtml;
    const inp = $('cName'); if (inp) inp.addEventListener('input', function () { UI.create.name = inp.value; });
  }
  UI.renderTitle = renderTitle;

  /* ---------- 월드 패널 ---------- */
  function routeTypeLabel(t) { return t === 'sea' ? '해로' : '육로'; }
  function nodeFacChips(node) {
    return '<div class="row" style="gap:4px;margin-top:5px">' + ['시장', '무기점', '방어구점', '약재상', '용병 고용소', '전직소', '주막·여관', '창고', '생산시설', '퀘스트', '보스 토벌', '사냥터'].map(x => '<span class="chip">' + x + '</span>').join('') + '</div>';
  }
  function renderWorldPanel() {
    const g = DS.g; const panel = $('worldPanel'); if (!g || !panel) return;
    const selId = DS.world.selected || g.node;
    const sel = DS.NODE[selId]; const cur = DS.NODE[g.node];
    const reg = DS.REGIONS[sel.region];
    let html = '';
    if (g.travel) {
      const tr = g.travel; const dest = DS.NODE[tr.to];
      const remain = Math.max(0, tr.total - tr.elapsed);
      html += '<div class="card gold"><b class="goldtxt">이동 중</b> · ' + esc(cur.name) + ' → ' + esc(dest.name) + '<div class="small muted" style="margin-top:3px">' + (tr.steps[tr.idx] ? (tr.steps[tr.idx].from ? DS.NODE[tr.steps[tr.idx].from].name + ' → ' + DS.NODE[tr.steps[tr.idx].to].name : '') : '') + ' · 남은 시간 ' + remain.toFixed(1) + '초</div><div class="row" style="margin-top:6px"><button class="btn sm jade" data-act="travel-skip">즉시 도착</button></div></div>';
    }
    // 선택 거점 정보
    html += '<div class="pnl-head"><span class="region-pill r-' + sel.region + '">' + reg.name + '</span><h2>' + esc(sel.name) + '</h2>' + (sel.capital ? '<span class="tag">수도</span>' : '') + (sel.id === g.node && !g.travel ? '<span class="tag">현재 위치</span>' : '') + '</div>';
    html += '<div class="pnl-sub">' + esc(sel.desc) + '</div>';
    html += '<div class="row small" style="margin-bottom:5px"><span class="chip">권장 Lv.' + sel.reqLv + '</span>' + (sel.reqLv > g.hero.lv + 2 ? '<span class="chip" style="color:#ffb49e;border-color:#c85843">주인공 Lv.' + g.hero.lv + ' — 위험</span>' : '<span class="chip jadetxt">주인공 Lv.' + g.hero.lv + '</span>') + '<span class="chip">' + (g.bossClears[DS.NODE_BOSS[sel.id].id] ? '보스 토벌 완료 ✓' : '보스 미토벌') + '</span></div>';
    // 보스 카드
    const boss = DS.NODE_BOSS[sel.id]; const cleared = !!g.bossClears[boss.id];
    html += '<div class="card" style="display:flex;gap:9px;align-items:center;padding:7px"><img src="' + boss.portrait + '" alt="" style="width:54px;height:54px;border-radius:10px;object-fit:cover;border:1px solid ' + (cleared ? '#5cae90' : '#c85843') + ';flex:none"><div class="small" style="line-height:1.4"><b class="goldtxt">' + esc(boss.title) + ' · ' + esc(boss.name) + '</b> <span class="muted">Lv.' + boss.lv + '</span><br><span class="muted">' + boss.patterns.map(p => p.name).join(' / ') + '</span></div></div>';
    html += nodeFacChips(sel);
    // 주변 적군 순찰대 정보
    const nearP = DS.PATROLS.filter(p => p.a === selId || p.b === selId);
    if (nearP.length) {
      html += '<div class="h3">주변 적군 순찰</div><div class="card small" style="padding:6px 8px">' + nearP.map(p => {
        const other = p.a === selId ? p.b : p.a;
        const rt = DS.world.patrols ? DS.world.patrols.find(r => r.def.id === p.id) : null;
        const gone = rt && rt.respawnAt && DS.world.time < rt.respawnAt;
        const dazed = rt && rt.dazeUntil && DS.world.time < rt.dazeUntil;
        const col = dazed ? 'jadetxt' : (p.bossId ? 'redtxt' : 'goldtxt');
        return '<div class="row between" style="gap:6px;margin-bottom:2px"><span><b class="' + col + '">' + esc(p.name) + '</b> <span class="muted">Lv.' + p.lv + (p.bossId ? ' · 보스' : '') + '</span></span><span class="tiny muted">' + esc(DS.NODE[other].name) + ' 방면' + (gone ? ' · 퇴치됨' : dazed ? ' · 혼란' : ' · 순찰 중') + '</span></div>';
      }).join('') + '<div class="tiny muted" style="margin-top:2px">경로 위 붉은 경계 원에 닿으면 조우합니다. 보스 순찰대는 도주 확률이 매우 낮습니다.</div></div>';
    }

    // 경로 정보 & 출발
    if (!g.travel) {
      if (selId === g.node) {
        html += '<div class="row" style="margin-top:9px"><button class="btn wide jade" data-act="open-village">마을 입장 (필드 탐험) — ' + esc(sel.name) + '</button></div>';
      } else {
        const plan = DS.world.travelPlan(selId);
        if (plan) {
          const info = plan.info, enough = g.gold >= info.cost;
          html += '<div class="card gold" style="margin-top:9px"><div class="small"><b class="goldtxt">' + esc(cur.name) + ' → ' + esc(sel.name) + '</b></div>' +
            '<div class="small muted">경유: ' + selPathNames(g.node, selId) + '</div>' +
            '<div class="row small" style="margin-top:4px"><span class="chip">' + info.minutes + '분</span><span class="chip">' + DS.fmt(info.cost) + '전</span><span class="chip">' + (plan.edges.some(e => e.edge.type === 'sea') ? '배 항해' : '마차 이동') + '</span></div>' +
            '<div class="row" style="margin-top:7px"><button class="btn wide ' + (enough ? '' : 'alt') + '" data-act="travel-start" data-a="' + selId + '" ' + (enough ? '' : 'disabled') + '>' + (enough ? '출발! (' + DS.fmt(info.cost) + '전)' : '은전 부족 (' + DS.fmt(info.cost) + '전 필요)') + '</button></div></div>';
        } else html += '<div class="card small">연결된 길이 없습니다.</div>';
      }
    }

    // 연결 거점 칩 (선택 거점 기준)
    html += '<div class="h3">연결 거점 바로가기</div><div class="grid2">';
    for (const nb of DS.neighbors(selId)) {
      const n = DS.NODE[nb.id]; const r = DS.routeInfo(nb.edge, selId);
      const here = nb.id === g.node;
      html += '<button class="chipbtn" data-act="node-select" data-a="' + nb.id + '"><b>' + esc(n.name) + '</b> <span class="tiny" style="display:inline">' + routeTypeLabel(nb.type) + '</span><span class="tiny">' + r.minutes + '분 · ' + DS.fmt(r.cost) + '전' + (here ? ' · 현재 위치' : '') + (g.bossClears[DS.NODE_BOSS[nb.id].id] ? ' · ✓' : '') + '</span></button>';
    }
    html += '</div>';

    // 전체 거점 (지역별)
    html += '<div class="h3">전체 거점 · 조선 · 일본 · 중국</div>';
    for (const rid of ['joseon', 'japan', 'china']) {
      const reg2 = DS.REGIONS[rid];
      html += '<div class="tiny muted" style="margin:5px 0 3px"><span class="region-pill r-' + rid + '" style="font-size:10px;padding:1px 7px">' + reg2.name + '</span> ' + DS.NODES.filter(n => n.region === rid).length + '곳</div><div class="row" style="gap:4px">';
      for (const n of DS.NODES.filter(n => n.region === rid)) {
        html += '<button class="chip ' + (n.id === selId ? 'on' : '') + '" data-act="node-select" data-a="' + n.id + '">' + esc(n.name) + (g.visited.includes(n.id) ? '' : ' ·') + '</button>';
      }
      html += '</div>';
    }
    html += '<div class="tiny muted" style="margin-top:9px;line-height:1.5">지도의 거점을 눌러 정보를 보고, 연결된 거점을 따라 육로(마차)와 해로(배)로 이동합니다. 지도를 드래그하면 이동하고 +/− 또는 두 손가락으로 확대·축소합니다.</div>';
    panel.innerHTML = html;
  }
  function selPathNames(from, to) {
    const edges = DS.findPath(from, to); if (!edges) return '';
    return [edges[0].from].concat(edges.map(e => e.to)).map(id => DS.NODE[id].name).join(' → ');
  }
  UI.renderWorldPanel = renderWorldPanel;

  /* ---------- 마을 ---------- */
  const FACILITIES = [
    { id: 'market', name: '시장' }, { id: 'weapon', name: '무기점' }, { id: 'armor', name: '방어구점' },
    { id: 'potion', name: '약재상' }, { id: 'guild', name: '용병 고용소' }, { id: 'promote', name: '전직소' },
    { id: 'inn', name: '주막·여관' }, { id: 'store', name: '창고' }, { id: 'fac', name: '생산시설' },
    { id: 'quest', name: '퀘스트' }, { id: 'boss', name: '보스 토벌' }, { id: 'hunt', name: '사냥터' }
  ];
  function renderVillage() {
    const g = DS.g; if (!g) return;
    const node = DS.NODE[g.node]; const reg = DS.REGIONS[node.region];
    $('villageImg').src = reg.scene; $('vRegion').className = 'region-pill r-' + node.region; $('vRegion').textContent = reg.name;
    $('vName').textContent = node.name; $('vDesc').textContent = node.desc;
    const boss = DS.NODE_BOSS[node.id]; const cleared = g.bossClears[boss.id];
    $('vBossMini').innerHTML = '<img src="' + boss.portrait + '" alt=""><div class="sb-t"><b>' + esc(boss.title) + ' ' + esc(boss.name) + '</b>Lv.' + boss.lv + (cleared ? ' · <span class="jadetxt">토벌 완료 ✓</span>' : ' · <span class="redtxt">미토벌</span>') + '</div>';
    const panel = $('villagePanel');
    let html = '<div class="pnl-head"><span class="region-pill r-' + node.region + '">' + reg.name + '</span><h2>' + esc(node.name) + '</h2><span class="tag">권장 Lv.' + node.reqLv + '</span></div>';
    html += '<div class="fac-grid">' + FACILITIES.map(f => '<button class="' + (UI.villageFac === f.id ? 'on' : '') + '" data-act="vfac" data-a="' + f.id + '">' + f.name + '</button>').join('') + '</div>';
    html += '<div id="facContent">' + renderFacility(UI.villageFac, node) + '</div>';
    panel.innerHTML = html;
  }
  UI.renderVillage = renderVillage;

  function fmtStats(stats) {
    const names = { atk: '공격', def: '방어', hp: '체력', mp: '마력', str: '힘', agi: '민첩', vit: '생명', int: '지력', aspd: '공속', move: '이동' };
    return Object.keys(stats).map(k => names[k] + ' +' + stats[k]).join(' · ');
  }
  DS.fmtStats = fmtStats;
  function reqQty(pid) { return UI.marketQty === 'max' ? 99 : UI.marketQty; }

  function renderFacility(fac, node) {
    const g = DS.g;
    switch (fac) {
      case 'market': return renderMarket(node);
      case 'weapon': return renderShop(node, 'weapon');
      case 'armor': return renderShop(node, 'armor');
      case 'potion': return renderPotion(node);
      case 'guild': return renderGuild(node);
      case 'promote': return renderPromote(node);
      case 'inn': return renderInn(node);
      case 'store': return renderStore(node);
      case 'fac': return renderFacilityProd(node);
      case 'quest': return renderQuestBoard(node);
      case 'boss': return renderBoss(node);
      case 'hunt': return renderHunt(node);
    }
    return '';
  }
  UI.renderFacility = renderFacility;

  /* ----- 시장 (v5: 흑자 배지 · 보유 짐 예상 순손익) ----- */
  function renderMarket(node) {
    const g = DS.g; const cap = DS.capacity(g), cw = DS.cargoWeight(g);
    const net = Math.round(g.trade.revenue - g.trade.cost);
    let html = '<div class="h3">' + esc(node.name) + ' 시장</div>';
    html += '<div class="card" style="padding:7px 9px"><div class="row between small"><span>총매출 <b class="goldtxt">' + DS.fmt(g.trade.revenue) + '</b></span><span>총비용 <b>' + DS.fmt(g.trade.cost) + '</b></span><span>순이익 <b class="' + (net >= 0 ? 'jadetxt' : 'redtxt') + '">' + (net >= 0 ? '+' : '') + DS.fmt(net) + '</b></span></div>' +
      '<div class="row between small" style="margin-top:4px"><span class="muted">운송 적재</span><span><b>' + cw + '</b> / ' + cap + '</span></div><div class="bar"><i style="width:' + Math.min(100, cw / cap * 100) + '%"></i></div>' +
      '<div class="row small" style="margin-top:5px">수량: ' + [1, 5, 'max'].map(q => '<button class="chip ' + (UI.marketQty === q ? 'on' : '') + '" data-act="market-qty" data-a="' + q + '">' + (q === 'max' ? '최대' : q + '개') + '</button>').join('') + '</div></div>';
    html += '<div class="card gold small" style="padding:6px 9px;line-height:1.5"><b class="goldtxt">흑자 무역 안내</b> — <b>주산지(초록 표시)</b>에서 사서 <b>같은 나라 다른 도시</b>에 팔면 <b class="jadetxt">+19%~+44%</b>, <b>다른 나라(조선·일본·중국)</b>에 팔면 <b class="jadetxt">+64%~+122%</b> 차익!<br><span class="tiny muted">다른 도시에서 되사서 되팔면 수입 상회가 때문에 차익이 없으니, 반드시 초록 표시가 붙은 주산지에서 매입하세요.</span></div>';
    html += '<div class="row" style="gap:5px;margin-bottom:6px">' + [['buy', '매입'], ['sell', '매도'], ['transport', '운송'], ['history', '거래 기록']].map(t => '<button class="chip ' + (UI.marketTab === t[0] ? 'on' : '') + '" data-act="market-tab" data-a="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>';

    if (UI.marketTab === 'transport') {
      html += '<div class="card small">운송 한도 = 기본 ' + DS.BASE_CAPACITY + ' + 짐꾼·운송 용병 + 운송 수단<br>현재 한도 <b class="goldtxt">' + cap + '</b> · 사용 ' + cw + '</div>';
      const porters = Object.values(g.mercs).filter(m => DS.MERC_CLASSES[m.classId].weightBonus || DS.MERC_CLASSES[m.classId].weightTiers);
      html += '<div class="card small"><b class="goldtxt">운송 용병</b><br>' + (porters.length ? porters.map(m => esc(m.name) + ' (' + DS.mercDisplayName(m) + ') +' + DS.mercStats(g, m).weight).join(', ') : '짐꾼을 고용하면 운송 한도가 늘어납니다.') + '<div class="tiny muted" style="margin-top:3px">용병 고용소에서 짐꾼 계열을 고용하고, 전직시키면 적재량이 더 늘어납니다.</div></div>';
      for (const vid in DS.VEHICLES) {
        const v = DS.VEHICLES[vid]; const own = g.vehicles[vid] || 0;
        html += '<div class="itemrow"><div class="tx"><b>' + v.name + '</b> <span class="muted">보유 ' + own + '대</span><br><span class="tiny muted">' + v.desc + ' · ' + DS.fmt(v.cost) + '전</span></div><button class="btn sm" data-act="vehicle-buy" data-a="' + vid + '" ' + (g.gold < v.cost ? 'disabled' : '') + '>구입</button></div>';
      }
      return html;
    }
    if (UI.marketTab === 'history') {
      html += '<div class="card small">총매출 ' + DS.fmt(g.trade.revenue) + '전 · 총비용 ' + DS.fmt(g.trade.cost) + '전 · <b class="goldtxt">순이익 ' + DS.fmt(net) + '전</b><br>구매 ' + DS.fmt(g.stats.boughtTotal) + '회 · 판매 ' + DS.fmt(g.stats.soldTotal) + '개</div>';
      if (!g.trade.deals.length) html += '<div class="small muted">아직 거래 기록이 없습니다.</div>';
      for (const d of g.trade.deals.slice(0, 30)) {
        const gd = DS.GOOD[d.good];
        html += '<div class="itemrow"><div class="tx"><b>' + (d.type === 'buy' ? '매입' : '매도') + '</b> ' + gd.name + ' ×' + d.qty + ' <span class="muted">@' + DS.fmt(d.unit) + '전</span><br><span class="tiny muted">' + DS.NODE[d.node].name + ' · ' + DS.fmt(d.total) + '전</span></div></div>';
      }
      return html;
    }
    // 매입/매도 목록
    let goods = DS.GOODS.slice();
    if (UI.marketTab === 'sell') goods = goods.filter(gd => (g.inv.goods[gd.id] || 0) > 0);
    html += '<div class="tiny muted" style="margin-bottom:4px">' + (UI.marketTab === 'sell' ? '보유 물품만 표시합니다. 현재 도시에서 팔면 예상 순손익과 다른 도시의 추천 판매처를 함께 보여 줍니다.' : '초록 <b class="jadetxt">주산지</b>에서만 싸게 살 수 있습니다. 각 물품의 추천 판매처·차익을 보고 국경 너머로 실어 나르세요.') + '</div>';
    if (!goods.length) html += '<div class="card small muted">판매할 물품이 없습니다. 먼저 매입하세요.</div>';
    const capNow = cap, wNow = cw;
    for (const gd of goods) {
      const buy = DS.buyPrice(g, node.id, gd.id), sell = DS.sellPrice(g, node.id, gd.id);
      const mult = DS.marketMult(g, node.id, gd.id);
      const pct = Math.round((mult - 1) * 100);
      const mk = g.market[node.id][gd.id]; const trend = mk.t > 0 ? '<span class="trend up">▲</span>' : mk.t < 0 ? '<span class="trend down">▼</span>' : '<span class="trend flat">–</span>';
      const own = g.inv.goods[gd.id] || 0;
      const isOrigin = gd.origin === node.id;
      const route = DS.bestRoute(g, node.id, gd.id);
      const hold = own > 0 ? DS.holdProfit(g, node.id, gd.id) : null;
      const qtyB = UI.marketQty === 'max' ? Math.max(0, Math.min(Math.floor(g.gold / buy), Math.floor((capNow - wNow) / gd.weight), 99 - own)) : UI.marketQty;
      const canBuy = buy * (qtyB || 1) <= g.gold && wNow + gd.weight * (qtyB || 1) <= capNow && own < 99 && qtyB > 0;
      const canSell = own > 0;
      // 보유 짐이 있으면 원가 기준 최고 판매처를 계산
      let bestHold = null;
      if (hold) {
        for (const n of DS.NODES) {
          const rev = DS.sellPrice(g, n.id, gd.id) * hold.qty, net = rev - hold.basis;
          if (!bestHold || net > bestHold.net) bestHold = { node: n, net, pct: Math.round(net / Math.max(1, hold.basis) * 100) };
        }
      }
      // 흑자 배지
      let badge;
      if (hold && bestHold) {
        const atBest = bestHold.node.id === node.id;
        badge = '<div class="mprofit"><span>' + (atBest ? '지금 이 도시가 <b>보유 짐 최고 판매처</b>' : '보유 짐 최고 판매처: <b>' + esc(bestHold.node.name) + '</b>') + ' <span class="rate">' + (bestHold.net >= 0 ? '+' : '') + DS.fmt(bestHold.net) + '전 (' + (bestHold.pct >= 0 ? '+' : '') + bestHold.pct + '%)</span>' + (bestHold.node.region !== gd.region ? ' <span class="small">국경 무역</span>' : '') + '</span></div>';
      } else if (isOrigin && route) {
        badge = '<div class="mprofit"><span>주산지 <b>매입 최적</b></span><span>추천 판매처: <b>' + esc(route.node.name) + '</b> <span class="rate">+' + DS.fmt(route.profit) + '전 (+' + route.pct + '%)</span>' + (route.foreign ? ' <span class="small">국경 무역</span>' : ' <span class="small">국내</span>') + '</span></div>';
      } else if (route && route.profit > 0) {
        badge = '<div class="mprofit"><span>추천 판매처: <b>' + esc(route.node.name) + '</b> <span class="rate">+' + DS.fmt(route.profit) + '전 (+' + route.pct + '%)</span></span></div>';
      } else {
        badge = '<div class="mprofit warn"><span>수입 상회가 — 다른 도시에서 되사서 되팔아도 차익 없음' + (route ? ' <span class="small">(최선 ' + esc(route.node.name) + ' ' + (route.profit >= 0 ? '+' : '') + DS.fmt(route.profit) + '전)</span>' : '') + '</span></div>';
      }
      const holdHtml = hold ? '<div class="mhold"><span>보유 <b>' + own + '개</b> · 현재 도시 매도 시 예상 순손익</span> <b class="' + (hold.net >= 0 ? 'plus' : 'minus') + '">' + (hold.net >= 0 ? '+' : '') + DS.fmt(hold.net) + '전 (' + (hold.pct >= 0 ? '+' : '') + hold.pct + '%)</b><span class="muted">· 매도가 ' + DS.fmt(hold.sell) + '전/개</span></div>' : '';
      html += '<div class="mrow">' +
        '<div class="mname">' + gd.name + ' <span class="own">보유 ' + own + '</span> ' + (isOrigin ? '<span class="region-pill r-joseon" style="font-size:9px;padding:1px 6px;background:#2f7a5c">주산지</span>' : '') + ' <span class="region-pill r-' + gd.region + '" style="font-size:9px;padding:1px 6px">' + DS.REGIONS[gd.region].name + ' 특산</span></div>' +
        '<div class="mprice">구매 <b>' + DS.fmt(buy) + '</b>전<br>판매 <b>' + DS.fmt(sell) + '</b>전</div>' +
        '<div class="mmeta"><span>기본가 ' + gd.base + '전</span><span>시세 <b class="' + (pct > 10 ? 'trend up' : pct < -10 ? 'trend down' : '') + '">' + (pct > 0 ? '+' : '') + pct + '%</b> ' + trend + '</span><span>무게 ' + gd.weight + '</span></div>' +
        badge + holdHtml +
        '<div class="mactions"><button class="btn sm" data-act="market-buy" data-a="' + gd.id + '" ' + (canBuy ? '' : 'disabled') + '>매입 ' + (UI.marketQty === 'max' ? '최대' : UI.marketQty + '개') + '</button><button class="btn sm alt" data-act="market-sell" data-a="' + gd.id + '" ' + (canSell ? '' : 'disabled') + '>매도 ' + (UI.marketQty === 'max' ? '최대' : Math.min(UI.marketQty, own) + '개') + '</button></div>' +
        '</div>';
    }
    return html;
  }

  /* ----- 무기점 / 방어구점 ----- */
  function renderShop(node, kind) {
    const g = DS.g; const regId = node.region;
    const ids = DS.SHOPS[kind][regId] || [];
    const title = kind === 'weapon' ? '무기점' : '방어구점';
    let html = '<div class="row between" style="margin-bottom:4px"><div class="h3" style="margin:0">' + title + ' · ' + DS.REGIONS[regId].name + ' 물품</div><div class="row">' + [['buy', '구매'], ['enh', '강화']].map(t => '<button class="chip ' + (UI.shopTab === t[0] ? 'on' : '') + '" data-act="shop-tab" data-a="' + t[0] + '">' + t[1] + '</button>').join('') + '</div></div>';
    if (UI.shopTab === 'enh') {
      html += '<div class="small muted" style="margin-bottom:5px">보유 철광석 <b class="goldtxt">' + (g.inv.mats.m_ore || 0) + '개</b> · 장비를 +5까지 강화합니다(단계마다 능력 +12%).</div>';
      const list = g.inv.equips;
      if (!list.length) html += '<div class="card small muted">강화할 장비가 없습니다.</div>';
      for (const e of list) {
        const def = DS.EQUIP[e.itemId]; const cost = DS.enhanceCost(g, e.uid);
        const owner = DS.findEquippedOwner(g, e.uid);
        html += '<div class="itemrow"><div class="tx"><b>' + def.name + (e.enh ? ' +' + e.enh : '') + '</b> <span class="muted">' + DS.SLOTS.find(s => s.id === def.slot).name + '</span><br><span class="tiny muted">' + fmtStats(def.stats) + (owner ? ' · 착용 중' : '') + '</span></div>' +
          (cost ? '<button class="btn sm" data-act="enhance" data-a="' + e.uid + '" ' + (g.gold >= cost.gold && (g.inv.mats.m_ore || 0) >= cost.ore ? '' : 'disabled') + '>강화 ' + DS.fmt(cost.gold) + '전·철' + cost.ore + '</button>' : '<span class="chip">최고 +5</span>') + '</div>';
      }
      return html;
    }
    html += '<div class="tiny muted" style="margin-bottom:5px">구매한 장비는 [장비] 메뉴의 소지품에서 착용합니다.</div>';
    for (const id of ids) {
      const def = DS.EQUIP[id];
      html += '<div class="itemrow"><div class="tx"><b>' + def.name + '</b> <span class="chip" style="font-size:9px;min-height:20px;padding:1px 6px">' + DS.SLOTS.find(s => s.id === def.slot).name + '</span><br><span class="tiny muted">' + fmtStats(def.stats) + ' — ' + esc(def.desc) + '</span></div><button class="btn sm" data-act="shop-buy" data-a="' + id + '" ' + (g.gold < def.price ? 'disabled' : '') + '>' + DS.fmt(def.price) + '전</button></div>';
    }
    return html;
  }

  /* ----- 약재상 ----- */
  function renderPotion(node) {
    const g = DS.g;
    let html = '<div class="h3">약재상</div>';
    for (const pid in DS.POTIONS) {
      const p = DS.POTIONS[pid];
      html += '<div class="itemrow"><div class="tx"><b>' + p.name + '</b> <span class="muted">보유 ' + (g.inv.potions[pid] || 0) + '</span><br><span class="tiny muted">' + p.desc + '</span></div><button class="btn sm" data-act="potion-buy" data-a="' + pid + '" data-b="1" ' + (g.gold < p.price ? 'disabled' : '') + '>' + DS.fmt(p.price) + '전</button><button class="btn sm alt" data-act="potion-buy" data-a="' + pid + '" data-b="5" ' + (g.gold < p.price * 5 ? 'disabled' : '') + '>5개</button></div>';
    }
    html += '<div class="h3">부상 치료</div>';
    const hs = DS.heroStats(g);
    const units = [{ id: 'hero', name: g.name + ' (주인공)', hp: g.hero.hp, max: hs.maxHp }].concat(DS.activeMercs(g).map(m => { const s = DS.mercStats(g, m); return { id: m.id, name: m.name + ' (' + DS.mercDisplayName(m) + ')', hp: m.hp, max: s.maxHp }; }));
    let any = false;
    for (const u of units) {
      if (u.hp >= u.max) continue; any = true;
      html += '<div class="itemrow"><div class="tx"><b>' + esc(u.name) + '</b><br><span class="tiny muted">체력 ' + Math.ceil(u.hp) + '/' + u.max + '</span></div><button class="btn sm" data-act="use-potion" data-a="p_heal_s" data-b="' + u.id + '" ' + ((g.inv.potions.p_heal_s || 0) <= 0 ? 'disabled' : '') + '>회복약</button><button class="btn sm alt" data-act="use-potion" data-a="p_heal_m" data-b="' + u.id + '" ' + ((g.inv.potions.p_heal_m || 0) <= 0 ? 'disabled' : '') + '>고급</button></div>';
    }
    if (!any) html += '<div class="card small muted">모든 부대원의 체력이 가득합니다. 여관에서 마력까지 회복할 수 있습니다.</div>';
    return html;
  }

  /* ----- 용병 고용소 ----- */
  function renderGuild(node) {
    const g = DS.g; const guild = node.guild; const lv = guild.lv;
    let html = '<div class="h3">용병 고용소 · ' + esc(node.name) + '</div>';
    html += '<div class="card small">이 마을 고용소는 <b class="goldtxt">Lv.' + lv + '</b> 용병을 소개합니다. 보유 용병 ' + DS.rosterCount(g) + '/20명 · 출전 ' + DS.activeMercs(g).length + '/11명</div>';
    for (const cid of guild.classes) {
      const c = DS.MERC_CLASSES[cid]; const t = c.tiers[0]; const cost = DS.hireCost(cid, lv);
      html += '<div class="itemrow"><img class="ic" src="' + c.portrait + '" alt=""><div class="tx"><b>' + c.name + '</b> <span class="muted">' + c.role + ' · Lv.' + lv + ' 시작</span><br><span class="tiny muted">체력 ' + Math.round(t.hp + (lv - 1) * t.hpG) + ' · 공격 ' + Math.round(t.atk + (lv - 1) * t.atkG) + ' · 사거리 ' + t.range + ' · 기술 ' + DS.SKILLS[t.skill].name + (c.weightBonus ? ' · 적재 +' + c.weightBonus : '') + '</span></div><button class="btn sm" data-act="hire" data-a="' + cid + '" ' + (g.gold < cost || DS.rosterCount(g) >= 20 ? 'disabled' : '') + '>' + DS.fmt(cost) + '전</button></div>';
    }
    html += '<div class="tiny muted" style="margin-top:6px">고용한 용병은 [용병] 메뉴에서 출전·보관·전직·장비를 관리합니다.</div>';
    return html;
  }

  /* ----- 전직소 ----- */
  function renderPromote(node) {
    const g = DS.g;
    let html = '<div class="h3">전직소 · 장수로 가는 길</div><div class="tiny muted" style="margin-bottom:5px">레벨과 재료(보스 재료 포함), 은전을 갖추면 상위 용병 → 1차 장수 → 2차 장수로 전직합니다. 전직 시 능력치·스킬·외형 등급이 바뀝니다.</div>';
    const mercs = Object.values(g.mercs);
    for (const m of mercs) {
      const c = DS.MERC_CLASSES[m.classId]; const req = DS.promoteReq(m); const can = DS.canPromote(g, m);
      const cur = c.tiers[m.tier], next = req ? c.tiers[m.tier + 1] : null;
      html += '<div class="card"><div class="row" style="gap:7px"><img class="ic" src="' + c.portrait + '" alt="" style="width:44px;height:44px;border-radius:9px;object-fit:cover;border:1px solid var(--line)"><div class="tx" style="flex:1;min-width:0"><b>' + esc(m.name) + '</b> <span class="muted">' + cur.name + ' Lv.' + m.lv + (m.active ? '' : ' · 보관') + '</span>' + (next ? '<br><span class="tiny muted">→ ' + next.name + ' (Lv.' + req.lv + ' · ' + DS.fmt(req.gold) + '전 · ' + Object.keys(req.mats).map(k => DS.MATS[k].name + ' ' + (g.inv.mats[k] || 0) + '/' + req.mats[k]).join(', ') + ')</span>' : '<br><span class="tiny muted">최종 전직 단계 (2차 장수)</span>') + '</div></div>' +
        (next ? '<div class="row" style="margin-top:6px"><button class="btn sm jade" data-act="promote" data-a="' + m.id + '" ' + (can.ok ? '' : 'disabled') + '>전직하기</button><span class="tiny ' + (can.ok ? 'jadetxt' : 'muted') + '">' + can.msg + '</span></div>' : '') + '</div>';
    }
    return html;
  }

  /* ----- 주막/여관 ----- */
  function renderInn(node) {
    const g = DS.g; const cost = DS.restCost(g);
    let html = '<div class="h3">주막·여관</div>';
    html += '<div class="card gold"><div class="small">여관에서 쉬면 주인공과 모든 용병의 체력·마력이 가득 회복됩니다.</div><div class="row between" style="margin-top:6px"><span class="goldtxt"><b>' + DS.fmt(cost) + '전</b></span><button class="btn" data-act="rest" ' + (g.gold < cost ? 'disabled' : '') + '>휴식하기</button></div></div>';
    html += '<div class="h3">용병 보관 · 편성</div><div class="tiny muted" style="margin-bottom:5px">출전 ' + DS.activeMercs(g).length + '/11명 · 보관 ' + (Object.values(g.mercs).length - DS.activeMercs(g).length) + '명 (보관 중에도 경험치 20%를 얻고 운송 한도에 기여합니다)</div>';
    for (const m of Object.values(g.mercs)) {
      const s = DS.mercStats(g, m);
      html += '<div class="itemrow"><div class="tx"><b>' + esc(m.name) + '</b> <span class="muted">' + DS.mercDisplayName(m) + ' Lv.' + m.lv + '</span><br><span class="tiny muted">HP ' + Math.ceil(m.hp) + '/' + s.maxHp + (m.active ? ' · 출전 중' : ' · 보관 중') + '</span></div>' +
        '<button class="btn sm ' + (m.active ? 'alt' : '') + '" data-act="merc-active" data-a="' + m.id + '" data-b="' + (m.active ? '0' : '1') + '">' + (m.active ? '보관' : '출전') + '</button>' +
        '<button class="btn sm red" data-act="merc-dismiss" data-a="' + m.id + '">해고</button></div>';
    }
    return html;
  }

  /* ----- 창고 ----- */
  function renderStore(node) {
    const g = DS.g;
    let html = '<div class="h3">창고</div><div class="tiny muted" style="margin-bottom:5px">창고에 보관한 물품은 무게와 상관없이 안전하게 보관됩니다. 꺼낼 때는 운송 한도(현재 ' + DS.cargoWeight(g) + '/' + DS.capacity(g) + ') 안에서만 가능합니다.</div>';
    const goodsKeys = Array.from(new Set(Object.keys(g.warehouse.goods).concat(Object.keys(g.inv.goods))));
    html += '<div class="h3">물품</div>';
    if (!goodsKeys.length) html += '<div class="card small muted">보관된 물품이 없습니다.</div>';
    for (const gid of goodsKeys) {
      const w = g.warehouse.goods[gid] || 0, i = g.inv.goods[gid] || 0;
      html += '<div class="itemrow"><div class="tx"><b>' + DS.GOOD[gid].name + '</b><br><span class="tiny muted">창고 ' + w + ' · 소지 ' + i + ' · 무게 ' + DS.GOOD[gid].weight + '</span></div><button class="btn sm alt" data-act="store-deposit" data-a="' + gid + '" ' + (i > 0 ? '' : 'disabled') + '>보관</button><button class="btn sm" data-act="store-withdraw" data-a="' + gid + '" ' + (w > 0 ? '' : 'disabled') + '>꺼내기</button></div>';
    }
    const mats = Object.keys(g.inv.mats).filter(k => g.inv.mats[k] > 0);
    html += '<div class="h3">재료</div>';
    if (!mats.length) html += '<div class="card small muted">재료가 없습니다.</div>';
    for (const mid of mats) html += '<div class="itemrow"><div class="tx"><b>' + DS.MATS[mid].name + '</b> ×' + g.inv.mats[mid] + '<br><span class="tiny muted">' + DS.MATS[mid].desc + '</span></div></div>';
    html += '<div class="h3">보관 장비</div>';
    if (!g.warehouse.equips.length) html += '<div class="card small muted">보관된 장비가 없습니다.</div>';
    for (const e of g.warehouse.equips) {
      const def = DS.EQUIP[e.itemId];
      html += '<div class="itemrow"><div class="tx"><b>' + def.name + (e.enh ? ' +' + e.enh : '') + '</b><br><span class="tiny muted">' + fmtStats(def.stats) + '</span></div><button class="btn sm" data-act="store-withdraw-equip" data-a="' + e.uid + '">꺼내기</button></div>';
    }
    return html;
  }

  /* ----- 생산시설 ----- */
  function renderFacilityProd(node) {
    const g = DS.g; DS.tickProduction(g, Date.now());
    let html = '<div class="h3">생산시설 · ' + esc(node.name) + '</div><div class="tiny muted" style="margin-bottom:5px">시설을 설립하면 시간이 지나며 특산품이 생산됩니다(앱을 꺼 둔 동안에도 최대 8시간). 수확한 물품은 창고로 들어갑니다.</div>';
    for (const tid of node.facilities) {
      const ft = DS.FACILITY_TYPES[tid]; const gd = DS.GOOD[ft.good];
      const f = g.fac[node.id][tid];
      if (!f) {
        const cost = DS.facilityCost(tid);
        html += '<div class="card"><div class="row between"><div class="small"><b class="goldtxt">' + ft.name + '</b> → ' + gd.name + '<br><span class="tiny muted">' + ft.desc + ' · ' + ft.interval + '초마다 1개 · 보관 ' + ft.cap + '개</span></div><button class="btn sm" data-act="fac-buy" data-a="' + tid + '" ' + (g.gold < cost ? 'disabled' : '') + '>설립 ' + DS.fmt(cost) + '전</button></div></div>';
      } else {
        const per = DS.facInterval(tid, f.lv), cap = DS.facCap(tid, f.lv);
        const next = Math.max(0, Math.ceil((per - ((Date.now() - f.last) / 1000)) % per));
        const up = DS.facilityUpgradeCost(f.lv);
        html += '<div class="card gold"><div class="row between"><div class="small"><b class="goldtxt">' + ft.name + ' Lv.' + f.lv + '</b> → ' + gd.name + '<br><span class="tiny muted">' + per + '초마다 1개 · 생산 대기 ' + f.pending + '/' + cap + ' · 다음 생산 약 ' + next + '초</span></div><div class="row"><button class="btn sm jade" data-act="fac-collect" data-a="' + tid + '" ' + (f.pending > 0 ? '' : 'disabled') + '>수확 ' + f.pending + '</button><button class="btn sm alt" data-act="fac-upgrade" data-a="' + tid + '" ' + (f.lv >= 5 || g.gold < up ? 'disabled' : '') + '>' + (f.lv >= 5 ? '최고' : '확장 ' + DS.fmt(up) + '전') + '</button></div></div></div>';
      }
    }
    return html;
  }

  /* ----- 퀘스트 게시판 ----- */
  function questCard(q, opts) {
    const g = DS.g;
    const prog = DS.questProgress(g, q), need = q.goal.n;
    const done = prog >= need;
    const r = q.reward || {};
    const rw = [r.gold ? DS.fmt(r.gold) + '전' : '', r.exp ? '경험치 ' + r.exp : '', r.fame ? '명성 ' + r.fame : '', r.potions ? Object.keys(r.potions).map(k => DS.POTIONS[k].name + ' ' + r.potions[k]).join(', ') : ''].filter(Boolean).join(' · ');
    return '<div class="card' + (done ? ' gold' : '') + '"><div class="row between"><b class="goldtxt">' + esc(q.title) + '</b><span class="chip">' + (q.type === 'main' ? '메인' : q.type === 'sub' ? '토벌 의뢰' : '상업 의뢰') + '</span></div>' +
      '<div class="small muted" style="margin:3px 0">' + esc(q.desc) + '</div>' +
      '<div class="small">진행 <b>' + DS.fmt(Math.min(prog, need)) + ' / ' + need + '</b> · 보상: ' + rw + '</div>' +
      '<div class="row" style="margin-top:6px">' +
      (opts && opts.acceptable ? '<button class="btn sm" data-act="quest-accept" data-a="' + q.id + '">수락</button>' : '<button class="btn sm ' + (done ? 'jade' : 'alt') + '" data-act="quest-claim" data-a="' + q.id + '" ' + (done ? '' : 'disabled') + '>' + (done ? '보상 받기' : '진행 중') + '</button>') +
      '</div></div>';
  }
  function renderQuestBoard(node, header) {
    const g = DS.g;
    let html = '<div class="h3">' + (header || '퀘스트 게시판') + '</div>';
    const main = DS.currentMainQuest(g);
    html += '<div class="tiny muted" style="margin-bottom:3px">메인 이야기</div>';
    if (main) html += questCard(main);
    else html += '<div class="card small">모든 메인 퀘스트를 완료했습니다! 당신은 남해의 전설이 되었습니다.</div>';
    html += '<div class="tiny muted" style="margin:8px 0 3px">진행 중인 의뢰 (' + g.quests.accepted.length + '/5)</div>';
    if (!g.quests.accepted.length) html += '<div class="card small muted">게시판에서 의뢰를 수락하세요.</div>';
    for (const qid of g.quests.accepted) html += questCard(DS.QUEST[qid]);
    const avail = DS.QUESTS.filter(q => q.type !== 'main' && !g.quests.claimed.includes(q.id) && !g.quests.accepted.includes(q.id));
    html += '<div class="tiny muted" style="margin:8px 0 3px">게시판 의뢰 (' + avail.length + ')</div>';
    for (const q of avail) html += questCard(q, { acceptable: true });
    return html;
  }
  UI.renderQuestBoard = renderQuestBoard;

  /* ----- 보스 토벌 ----- */
  function renderBoss(node) {
    const g = DS.g; const b = DS.NODE_BOSS[node.id]; const cl = g.bossClears[b.id];
    let html = '<div class="h3">보스 토벌</div>';
    html += '<div class="card gold" style="padding:9px"><div class="row" style="gap:10px;align-items:flex-start"><img src="' + b.portrait + '" alt="" style="width:88px;height:88px;border-radius:12px;object-fit:cover;border:2px solid ' + (cl ? '#5cae90' : '#e8bc63') + ';flex:none"><div style="flex:1;min-width:0"><div class="region-pill r-' + node.region + '" style="font-size:10px">' + DS.REGIONS[node.region].name + '</div><div style="font-family:var(--serif);font-size:18px;color:var(--gold);margin-top:3px">' + esc(b.name) + '</div><div class="small muted">' + esc(b.title) + ' · Lv.' + b.lv + '</div><div class="small">HP ' + DS.fmt(b.hp) + ' · 공격 ' + b.atk + ' · 방어 ' + b.def + '</div>' + (cl ? '<div class="chip jadetxt" style="margin-top:4px">토벌 완료 ✓ ' + cl.count + '회 · 최단 ' + (cl.bestSec || '-') + '초</div>' : '<div class="chip" style="margin-top:4px">미토벌</div>') + '</div></div>' +
      '<div class="small" style="margin-top:6px">' + esc(b.desc) + '</div>' +
      '<div class="tiny muted" style="margin-top:4px">권장 Lv.' + b.lv + ' · 현재 주인공 Lv.' + g.hero.lv + (g.hero.lv + 3 < b.lv ? ' <span class="redtxt">(레벨이 부족합니다. 사냥터와 무역으로 성장하세요)</span>' : '') + '</div>' +
      '</div>';
    html += '<button class="btn wide jade" data-act="boss-start" style="min-height:46px" ' + (g.hero.hp <= 0 ? 'disabled' : '') + '>' + esc(b.name) + ' 토벌 도전</button>';
    html += '<div class="tiny muted" style="margin:5px 0">전투는 턴제입니다 — 라운드마다 행동 순서대로 한 부대씩 차례가 오고, 아군 차례에 <b>공격 · 스킬 · 방어 · 전술 · 회복약</b>을 골라 직접 지휘합니다. 전열을 먼저 무너뜨려야 후열을 칠 수 있고, 병종 상성(보병›궁병›술사›보병)을 맞히면 피해가 커집니다. 보스는 턴마다 고유 패턴을 씁니다.</div>';
    html += '<div class="card small"><b class="goldtxt">고유 패턴</b><br>' + b.patterns.map(p => '· ' + p.name + ' — ' + patternDesc(p)).join('<br>') + '</div>' +
      '<div class="card small"><b class="goldtxt">토벌 보상</b> (첫 토벌 시 확정)<br>은전 ' + DS.fmt(b.reward.gold) + ' · 경험치 ' + b.reward.exp + ' · 명성 ' + b.reward.fame + '<br>장비: ' + DS.EQUIP[b.reward.equip].name + (b.reward.equip2 ? ' + ' + DS.EQUIP[b.reward.equip2].name : '') + '<br>재료: ' + DS.MATS[b.reward.mat].name + ' · 특산품: ' + Object.keys(b.reward.goods).map(k => DS.GOOD[k].name + ' ' + b.reward.goods[k]).join(', ') + '</div>';
    return html;
  }
  function patternDesc(p) {
    switch (p.kind) {
      case 'aoe_target': return '대상 주변 ' + p.radius + ' 반경 폭발 (예고 후 ' + p.power + '배)';
      case 'aoe_self': return '자신 주변 ' + p.radius + ' 반경 강타 (' + p.power + '배)';
      case 'aoe_field': return '전장에 ' + p.count + '곳 용암/폭풍 장판 (' + p.power + '배)';
      case 'cone': return '전방 부채꼴 ' + p.range + ' 거리 (' + p.power + '배)';
      case 'dash': return '돌진 후 경로 위 적 타격 (' + p.power + '배)';
      case 'chain': return p.count + '명에게 연쇄 타격 (' + p.power + '배)';
      case 'snipe': return '체력이 낮은 아군 저격 (' + p.power + '배)';
      case 'drain': return '대상 흡수 (' + p.power + '배, 피해의 ' + Math.round((p.heal || 0.5) * 100) + '% 회복)';
      case 'summon': return '부하 ' + p.count + '명 소환';
      case 'buff_self': return '자신 강화 (' + Object.keys(p.buff).map(k => k + ' +' + Math.round(p.buff[k] * 100) + '%').join(', ') + ')';
      default: return '';
    }
  }

  /* ----- 사냥터 ----- */
  function renderHunt(node) {
    const g = DS.g;
    let html = '<div class="h3">사냥터 · ' + esc(node.name) + ' 근교</div><div class="tiny muted" style="margin-bottom:5px">몬스터를 처치하면 경험치·은전·재료를 얻습니다. 전투에서 아군이 쓰러지면 패배하니 체력을 챙기세요.</div>';
    node.hunt.forEach((h, i) => {
      const m = mobStatsPreview(h.kind, h.lv);
      const seen = !!g.codex.monsters[node.id + '_' + i];
      html += '<div class="card"><div class="row between"><div class="small"><b class="goldtxt">' + h.name + ' 무리</b> <span class="muted">Lv.' + h.lv + ' ×' + h.count + '</span><br><span class="tiny muted">' + mobKindDesc(h.kind) + ' · 체력 ' + m.hp + ' · 공격 ' + m.atk + ' · 경험치 ' + Math.round((16 + h.lv * 7)) + ' · ' + (seen ? '도감 등록 ✓' : '미발견') + '</span></div><button class="btn sm" data-act="hunt-start" data-a="' + i + '" ' + (g.hero.hp <= 0 ? 'disabled' : '') + '>사냥</button></div></div>';
    });
    return html;
  }
  function mobStatsPreview(kind, lv) {
    let hp = 45 + lv * 22 + lv * lv * 0.55, atk = 6 + lv * 1.7;
    if (kind === 'crab') hp *= 1.35; if (kind === 'bear') hp *= 1.6; if (kind === 'oni') hp *= 1.5; if (kind === 'octopus') hp *= 1.8; if (kind === 'dragon' || kind === 'serpent') hp *= 1.3;
    return { hp: Math.round(hp), atk: Math.round(atk) };
  }
  function mobKindDesc(k) {
    return ({ bandit: '근접 도적', beast: '빠른 짐승', crab: '단단한 갑각', bat: '원거리 마법', octopus: '원거리 촉수', pirate: '근접 해적', ninja: '빠른 근접', soldier: '방어형 병사', oni: '강력한 근접', sorcerer: '원거리 술법', serpent: '원거리 마법', dragon: '강력한 마법', ghost: '마법 원혼', tiger: '빠른 맹수', bear: '강력한 맹수', samurai: '강한 검사' })[k] || '일반';
  }
  UI.mobKindDesc = mobKindDesc;

  /* ---------- v5 필드 화면 · 시설 드로어 ---------- */
  function renderFieldHud() {
    const g = DS.g; if (!g) return;
    if (DS.field) DS.field._ins = null; // HUD 텍스트 변화로 상단 여백이 달라질 수 있어 재계산
    const node = DS.NODE[g.node]; const reg = DS.REGIONS[node.region];
    const rp = $('fieldRegion'), fn = $('fieldNode'), fs = $('fieldSub'), mb = $('fieldMiniBtn');
    if (rp) { rp.className = 'region-pill r-' + node.region; rp.textContent = reg.name; }
    if (fn) fn.textContent = node.name;
    if (fs) fs.textContent = '권장 Lv.' + node.reqLv + ' · 몬스터 무리 ' + (DS.field && DS.field.packs ? DS.field.packs.length : 11) + ' · 보스 소굴';
    if (mb) mb.textContent = '소지도 ' + (DS.field && DS.field.minimapOn !== false ? 'ON' : 'OFF');
    const F = DS.field;
    if (F) {
      document.querySelectorAll('#scr-field [data-act="field-view"]').forEach(b => {
        const on = b.getAttribute('data-a') === F.view;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
  }
  DS.ui.onFieldView = function () { renderFieldHud(); };
  function closeFieldDrawer(silent) {
    const d = $('fieldDrawer'); if (d) d.classList.add('hidden');
    UI.fieldFac = null; UI.fieldFacTitle = null;
    if (!silent && DS.field) DS.field.moveTarget = null;
  }
  function renderFieldDrawer() {
    const g = DS.g; if (!g || !UI.fieldFac) return;
    const node = DS.NODE[g.node];
    const fac = UI.fieldFac;
    const t = $('fdTitle'), tabs = $('fdTabs'), body = $('fdBody');
    if (t) t.textContent = node.name + ' · ' + (UI.fieldFacTitle || '시설');
    if (fac === 'weapon') {
      const kind = UI.shopKind || 'weapon';
      if (tabs) tabs.innerHTML = [['weapon', '무기점'], ['armor', '방어구점']].map(x => '<button class="' + (kind === x[0] ? 'on' : '') + '" data-act="field-shop-kind" data-a="' + x[0] + '">' + x[1] + '</button>').join('');
      if (body) body.innerHTML = UI.renderFacility(kind, node);
    } else {
      if (tabs) tabs.innerHTML = '';
      if (body) body.innerHTML = UI.renderFacility(fac, node);
    }
  }
  DS.ui.openFieldFacility = function (fac, title) {
    UI.fieldFac = fac; UI.fieldFacTitle = title || '';
    if (fac === 'weapon') UI.shopKind = UI.shopKind || 'weapon';
    const d = $('fieldDrawer'); if (d) d.classList.remove('hidden');
    renderFieldDrawer();
    DS.sfx('open');
  };
  DS.ui.closeFieldDrawer = function () { closeFieldDrawer(); return null; };
  DS.acts['field-drawer-close'] = function () { closeFieldDrawer(); return null; };
  DS.acts['field-shop-kind'] = function (ds) { UI.shopKind = ds.a; renderFieldDrawer(); return null; };
  DS.acts['field-minimap'] = function () { DS.field.minimapOn = !DS.field.minimapOn; renderFieldHud(); return DS.field.minimapOn ? '소지도 표시' : '소지도 숨김'; };
  DS.acts['field-view'] = function (ds) { DS.field.setView(ds.a); return null; };
  DS.acts['field-zoom'] = function (ds) { DS.field.zoomBy(Number(ds.a) || 1); return null; };
  DS.acts['nav-field'] = function () { UI.closeSheet(); DS.ui.showScreen('field'); return null; };

  /* ---------- 전투 시작/종료 ---------- */
  /* v8: 출진 준비 — 전열·후열 편성(누르면 교대) + 병종 상성 안내 */
  const ROLE_ICON = { melee: '🛡', archer: '🏹', caster: '✨' };
  function prepRowsHtml() {
    const g = DS.g;
    const heroRole = DS.battle.roleOfClass(g.heroClass, true, DS.HERO_CLASSES[g.heroClass].atkKind);
    const front = [{ id: 'hero', name: g.name || '상단주', sub: '상단주 Lv.' + g.hero.lv, role: heroRole, locked: true, row: 'front' }];
    const back = [];
    for (const m of DS.activeMercs(g)) {
      const c = DS.MERC_CLASSES[m.classId];
      const role = DS.battle.roleOfClass(m.classId, false, c.atkKind);
      const row = g.formation[m.id] ? g.formation[m.id] : (role === 'melee' ? 'front' : 'back');
      (row === 'back' ? back : front).push({ id: m.id, name: m.name, sub: c.tiers[m.tier].name + ' Lv.' + m.lv, role: role, row: row });
    }
    const chip = (x) => '<button class="pchip" ' + (x.locked ? 'disabled' : 'data-act="b-form" data-a="' + x.id + '" data-b="' + (x.row === 'front' ? 'back' : 'front') + '"') + '><span>' + ROLE_ICON[x.role] + ' <b>' + esc(x.name) + '</b> <small>' + esc(x.sub) + '</small></span><small>' + (x.locked ? '전열' : (x.row === 'front' ? '전열 ⇄' : '후열 ⇄')) + '</small></button>';
    return '<div class="prep-rows"><div class="prep-col"><h4>전열 · 앞줄 (근접)</h4>' + (front.length ? front.map(chip).join('') : '<div class="pempty">없음</div>') + '</div>' +
      '<div class="prep-col"><h4>후열 · 뒷줄 (원거리·지원)</h4>' + (back.length ? back.map(chip).join('') : '<div class="pempty">없음</div>') + '</div></div>';
  }
  function prepHtml(b, low) {
    return '<div class="prep-guide">상성: 🛡 보병 › 🏹 궁병 › ✨ 술사 › 🛡 보병 <span class="muted">(우위 ×1.25 · 열위 ×0.85)</span></div>' +
      prepRowsHtml() +
      '<div class="prep-note">이름을 누르면 전열 ↔ 후열을 바꿔 출전합니다. 턴제 전투에서 아군 차례마다 <b>공격·스킬·방어·전술</b>을 골라 지휘합니다 — <b>일제사격·화공·돌격·함성</b>을 직접 쓰면 손실이 크게 줄어듭니다.</div>' +
      (low ? '<div class="prep-note" style="color:#ffb1a1">⚠ ' + esc(b.name) + '은(는) Lv.' + b.lv + ' 권장입니다. 현재 상단주는 Lv.' + DS.g.hero.lv + '입니다.</div>' : '');
  }
  function openBossPrep() {
    const g = DS.g; const node = DS.NODE[g.node]; const b = DS.NODE_BOSS[node.id]; if (!b) return;
    if (g.hero.hp <= 0) { DS.ui.toast('체력이 0입니다. 여관에서 회복하세요.'); return; }
    const low = g.hero.lv + 4 < b.lv;
    DS.ui.dialog({ title: b.title + ' ' + b.name + ' 출진 준비', html: prepHtml(b, low), buttons: [{ label: '출진', act: 'boss-go', cls: 'red' }, { label: '취소', act: 'dialog-close', cls: 'alt' }] });
    $('dialog').setAttribute('data-kind', 'prep');
  }
  DS.ui.openBossPrep = openBossPrep;
  DS.acts['b-form'] = function (ds) {
    const g = DS.g; if (!g || !g.mercs[ds.a]) return null;
    g.formation[ds.a] = ds.b === 'back' ? 'back' : 'front';
    DS.ui.saveAuto(); openBossPrep(); return null;
  };
  DS.ui.startBoss = function () { openBossPrep(); };
  DS.ui.startHunt = function (idx) {
    const g = DS.g;
    if (g.hero.hp <= 0) { DS.ui.toast('체력이 0입니다. 여관에서 회복하세요.'); return; }
    const r = DS.battle.start({ kind: 'hunt', nodeId: g.node, huntIdx: Number(idx) });
    if (!r.ok) DS.ui.toast(r.msg);
  };
  DS.battle.onEnd = function (res) {
    DS.battle.lastResult = res;
    const out = DS.battle.lastGrant || null;
    DS.ui.showBattleResult(res);
  };
  // grant 결과를 보관하도록 래핑
  const origGrant = DS.battle.grant;
  DS.battle.grant = function (res) { const out = origGrant(res); DS.battle.lastGrant = out; return out; };

  DS.ui.showBattleResult = function (res) {
    const out = DS.battle.lastGrant || { exp: 0, gold: 0, items: [], mats: [], goods: [], levelUps: [], text: [] };
    const g = DS.g;
    const enc = res.encounter || null;
    const node = DS.NODE[res.nodeId] || DS.NODE[g.node];
    const b = res.bossId ? DS.BOSS[res.bossId] : null;
    const kpi = res.kpi || null;
    let title = '', html = '', cls = 'alt';
    // v6: 패권전식 결과창 — 승패 배너 + KPI 4칸 스트립
    let kind = res.retreat ? 'retreat' : (res.win ? 'win' : 'lose');
    let kicker = res.retreat ? 'WITHDRAW' : (res.win ? 'VICTORY' : 'DEFEAT');
    let head = res.retreat ? '퇴각' : (res.win ? (b ? '토벌 성공' : (enc ? '조우 승리' : '승리!')) : '패배…');
    let subline = res.retreat ? '전열을 정비해 다시 도전하세요.'
      : (!res.win ? '부대는 체력을 50% 회복해 ' + esc(DS.NODE[g.node].name) + '으로 돌아왔습니다.' : (b ? esc(b.title + ' ' + b.name) : (enc ? esc(enc.name) : esc(node.name) + ' 사냥터')));
    const banner = '<div class="res-banner ' + kind + '"><span class="res-kicker">' + kicker + '</span><b class="res-head">' + head + '</b><span class="res-sub">' + subline + '</span></div>';
    // v9: 결과창 — KPI 4칸: 최종 잔존 · 최종 손실(수 + 손실률 분리) · 수동 전술(절감) · 전투 시간
    const lossTroops = kpi ? Math.max(0, (kpi.totalTroops || 0) - (kpi.finalTroops || 0)) : 0;
    const lossPct = kpi ? (kpi.lossPct != null ? kpi.lossPct : 0) : 0;
    const kpiCells = [
      { k: '최종 잔존', v: kpi ? kpi.finalTroops + '<span class="u">명</span>' : '-', s: kpi ? '입전 ' + kpi.totalTroops + '명' : '', c: 'gold' },
      { k: '최종 손실', v: kpi ? lossTroops + '<span class="u">명</span>' : '-', s: kpi ? '손실률 ' + lossPct + '%' : '', c: 'loss' },
      { k: '수동 전술', v: kpi ? (kpi.tacticUses || 0) + '<span class="u">회</span>' : '-', s: kpi ? ((kpi.tacticUses || 0) > 0 ? '절감 추정 +' + DS.fmt(kpi.tacticSaved || 0) : '자동 지휘') : '', c: 'jade' },
      { k: '전투 라운드', v: ((kpi && kpi.rounds) || res.rounds || 1) + '<span class="u">라운드</span>', s: kpi && kpi.timeout ? '시간 초과' : ((res.timeSec || 0) + '초'), c: '' }
    ];
    const kpiStrip = '<div class="res-kpi">' + kpiCells.map(c => '<div class="rk ' + c.c + '"><span>' + c.k + '</span><b>' + c.v + '</b>' + (c.s ? '<small>' + c.s + '</small>' : '') + '</div>').join('') + '</div>' +
      (kpi ? '<div class="res-salvage">전장 생존 ' + kpi.fieldTroops + '명 + 경상 복귀 ' + ((kpi.woundedBack || 0) + (kpi.fledBack || 0)) + '명 = <b>최종 잔존 ' + kpi.finalTroops + '명</b> <span class="muted">· 최종 손실 ' + lossTroops + '명 (' + lossPct + '%)</span></div>' : '') +
      (kpi && kpi.tacticUses > 0 ? '<div class="res-tactic-note">🎯 수동 전술 ' + kpi.tacticUses + '회 발동 · 예상 병력 피해 절감 +' + DS.fmt(kpi.tacticSaved || 0) + '</div>'
        : (kpi && res.win ? '<div class="res-tactic-note off">전술을 직접 쓰면 손실이 크게 줄어듭니다 — 일제사격·화공·돌격·함성</div>' : ''));
    if (res.retreat) {
      title = ''; html = banner + kpiStrip + '<div class="small">' + out.text.join('<br>') + '</div>';
    } else if (!res.win) {
      title = ''; cls = 'red';
      html = banner + kpiStrip + '<div class="small">' + out.text.join('<br>') + '</div><div class="tiny muted" style="margin-top:6px">여관에서 회복하고 장비·용병을 정비하세요.</div>';
    } else {
      title = ''; cls = 'jade';
      const region = DS.REGIONS[enc ? enc.region : node.region] || DS.REGIONS.joseon;
      const chip = b
        ? '<span class="chip">' + region.name + ' · ' + esc(DS.NODE[b.node] ? DS.NODE[b.node].name : node.name) + '</span>'
        : (enc ? '<span class="chip">' + region.name + (enc.mode === 'sea' ? ' 해로' : ' 육로') + ' 조우</span><span class="chip">Lv.' + enc.lv + '</span>'
               : '<span class="chip">' + esc(node.name) + ' 사냥터</span>');
      html = banner + kpiStrip;
      html += '<div class="row res-chips" style="gap:6px;margin-bottom:5px">' + (b && out.firstClear ? '<span class="chip on">첫 토벌 배지 ✓</span>' : '') + chip + '<span class="chip">' + res.timeSec + '초</span>' + (b ? '<span class="chip">보스 기록 ✓</span>' : '') + '</div>';
      // v8: 보상은 한 장의 카드로 압축 — 모바일에서 스크롤 없이 한 화면에 들어오도록
      let loot = '<div class="card small res-loot" style="line-height:1.62"><b class="goldtxt">획득</b> 은전 +' + DS.fmt(out.gold) + ' · 경험치 +' + DS.fmt(out.exp) + (out.fame ? ' · 명성 +' + out.fame : '');
      if (out.items && out.items.length) loot += '<br><b class="goldtxt">장비</b> ' + out.items.map(id => { const d = DS.EQUIP[id]; return esc(d.name) + ' <span class="muted">(' + fmtStats(d.stats) + ')</span>'; }).join(', ') + ' <span class="tiny muted">· [장비] 메뉴에서 장착</span>';
      if (out.mats && out.mats.length) loot += '<br><b class="goldtxt">재료</b> ' + out.mats.map(m => DS.MATS[m.id].name + ' ×' + m.qty).join(', ');
      if (out.goods && out.goods.length) loot += '<br><b class="goldtxt">특산품</b> ' + out.goods.map(x => DS.GOOD[x.id].name + ' ×' + x.qty).join(', ');
      loot += '</div>';
      html += loot;
      if (out.levelUps && out.levelUps.length) html += '<div class="card gold small res-lvup" style="margin:5px 0"><b class="goldtxt">레벨 상승!</b> ' + out.levelUps.map(esc).join(' · ') + '</div>';
      if (out.text && out.text.length) html += '<div class="tiny muted" style="margin-top:3px">' + out.text.map(esc).join('<br>') + '</div>';
      if (out.ending) {
        const rest = html.replace(banner, '').replace(kpiStrip, '');
        html = '<div class="res-banner win"><span class="res-kicker">FINALE</span><b class="res-head">천하의 바다를 열다</b><span class="res-sub">남해의 해신 격파!</span></div>' + kpiStrip +
          '<div class="card gold small" style="margin-bottom:6px">조선·일본·중국 17개 거점을 잇는 거대한 상단이 되었습니다. 광주의 남해용왕을 꺾고, 이제 동방의 모든 항구가 당신의 이름을 부릅니다.</div>' + rest;
      }
    }
    let btns;
    const fromField = (enc && enc.field) || DS.field.pendingReturn === 'field';
    if (enc && enc.field) btns = [{ label: '필드 복귀', act: 'field-return', cls: (res.win ? 'jade' : 'alt') }];
    else if (enc && res.retreat) btns = [{ label: '지도로 돌아가기', act: 'enc-retreat-return', cls: 'alt' }];
    else if (enc && res.win) btns = [{ label: '이동 재개', act: 'enc-resume', cls: 'jade' }];
    else if (fromField) btns = [{ label: '필드 복귀', act: 'battle-return', cls: (res.win ? 'jade' : 'alt') }];
    else btns = [{ label: '마을로 돌아가기', act: 'battle-return', cls: cls === 'alt' ? 'alt' : cls }];
    DS.ui.dialog({ title: title, html: html, buttons: btns, kind: 'result' });
    DS.ui.saveAuto();
  };

  /* ---------- 실시간 조우 (월드맵 → 전투 전환) ---------- */
  let encTimer1 = 0, encReadyTimer = 0;
  DS.ui.fleeChance = function (enc) {
    if (!enc) return 0;
    if (enc.bossId) return DS.ENCOUNTER.bossFlee || 0.15;
    const g = DS.g; const lv = g ? g.hero.lv : 1;
    let c = 0.62 + (lv - enc.lv) * 0.035;
    if (enc.elite) c -= 0.12;
    return DS.clamp(c, 0.2, 0.92);
  };
  DS.ui.showEncounter = function (enc) {
    const box = $('encounterFx'); if (!box || !enc) return;
    const region = DS.REGIONS[enc.region] || DS.REGIONS.joseon;
    const boss = enc.bossId ? DS.BOSS[enc.bossId] : null;
    $('encName').textContent = boss ? boss.title + ' ' + boss.name : enc.name;
    $('encLv').textContent = 'Lv.' + enc.lv;
    $('encSub').textContent = (boss ? '보스 순찰대 · ' : '') + region.name + (enc.mode === 'sea' ? ' 해로' : ' 육로') + ' · ' + DS.NODE[enc.from].name + ' → ' + DS.NODE[enc.to].name + (enc.count ? ' · 무리 ' + enc.count + '명' : '');
    const fr = DS.ui.fleeChance(enc);
    const fleeBtn = $('encFlee'), odds = $('encFleeOdds');
    if (enc.bossId) { if (odds) odds.textContent = '보스 · 성공 확률 ' + Math.round(fr * 100) + '%'; if (fleeBtn) fleeBtn.classList.add('locked'); }
    else { if (odds) odds.textContent = '성공 확률 ' + Math.round(fr * 100) + '%'; if (fleeBtn) fleeBtn.classList.remove('locked'); }
    clearTimeout(encTimer1); clearTimeout(encReadyTimer);
    box.classList.remove('hidden', 'play', 'ready');
    void box.offsetWidth; // 애니메이션 재시작
    box.classList.add('show', 'play');
    const wrap = document.querySelector('.world-map-wrap'); if (wrap) wrap.classList.add('encountering');
    encTimer1 = setTimeout(function () {
      if (!DS.g || DS.g.encounter !== enc) return;
      box.classList.add('ready');
      enc.state = 'choose';
    }, 780);
    DS.ui.updateTopbar && DS.ui.updateTopbar();
  };
  DS.ui.hideEncounter = function () {
    clearTimeout(encTimer1); clearTimeout(encReadyTimer);
    const box = $('encounterFx'); if (box) { box.classList.add('hidden'); box.classList.remove('show', 'play', 'ready'); }
    const wrap = document.querySelector('.world-map-wrap'); if (wrap) wrap.classList.remove('encountering');
  };
  DS.acts['enc-fight'] = function () {
    const g = DS.g; if (!g || !g.encounter) return;
    const enc = g.encounter;
    if (enc.state === 'intro') return;
    enc.state = 'battle';
    DS.ui.hideEncounter();
    const r = DS.battle.start({ kind: 'encounter', nodeId: enc.nodeId, encounter: enc });
    if (!r.ok) { DS.ui.toast(r.msg); g.encounter = null; }
  };
  DS.acts['enc-flee'] = function () {
    const g = DS.g; if (!g || !g.encounter) return;
    const enc = g.encounter;
    if (enc.state === 'intro') return;
    const chance = DS.ui.fleeChance(enc);
    if (chance <= 0) { DS.ui.toast('보스 순찰대의 위세에 길이 막혀 도주할 수 없습니다!', 2200); return; }    if (Math.random() < chance) {
      DS.ui.hideEncounter();
      g.encounter = null;
      g.encounterCd = DS.ENCOUNTER.fleeImmunity;
      DS.world.dazePatrol(enc.pid);
      DS.sfx('flee');
      DS.ui.toast('우회 성공! 적의 눈을 피해 이동을 이어 갑니다.', 2200);
    } else {
      DS.sfx('error');
      DS.ui.toast('도주 실패! 적이 길을 막아섰다!', 1700);
      enc.state = 'battle';
      DS.ui.hideEncounter();
      const r = DS.battle.start({ kind: 'encounter', nodeId: enc.nodeId, encounter: enc });
      if (!r.ok) { DS.ui.toast(r.msg); g.encounter = null; }
    }
  };
  DS.acts['enc-resume'] = function () {
    const g = DS.g; if (!g) return;
    DS.ui.closeDialog();
    const enc = g.encounter;
    if (enc && DS.world.onEncounterDefeated) DS.world.onEncounterDefeated(enc.pid);
    g.encounter = null;
    g.encounterCd = DS.ENCOUNTER.cooldown;
    DS.ui.showScreen('world');
    if (g.travel) DS.ui.toast('이동 재개 — ' + DS.NODE[g.travel.to].name + '으로 이어서 출발합니다.', 2200);
    DS.ui.saveAuto();
  };
  DS.acts['enc-retreat-return'] = function () {
    DS.ui.closeDialog();
    DS.ui.showScreen('world');
    const g = DS.g; if (g) DS.ui.toast('출발지 ' + DS.NODE[g.node].name + '으로 되돌아왔습니다.', 2200);
    DS.ui.saveAuto();
  };

  /* ---------- 전투 결과 후 ---------- */
  DS.acts['battle-return'] = function () {
    DS.ui.closeDialog();
    if (DS.field && DS.field.pendingReturn === 'field') {
      if (DS.field.afterBattle) DS.field.afterBattle(DS.battle.lastResult);
      DS.field.pendingReturn = null;
      DS.ui.showScreen('field');
      DS.ui.saveAuto();
      return;
    }
    DS.ui.villageFac = 'market';
    DS.ui.showScreen('village');
  };
  DS.acts['field-return'] = function () {
    DS.ui.closeDialog();
    if (DS.field && DS.field.afterBattle) DS.field.afterBattle(DS.battle.lastResult || { encounter: null });
    if (DS.field) DS.field.pendingReturn = null;
    DS.ui.showScreen('field');
    DS.ui.saveAuto();
    return;
  };
  DS.acts['dialog-close'] = function () { DS.ui.closeDialog(); if (DS.field && !DS.battle.active) DS.field.pendingReturn = null; };
  DS.acts['boss-go'] = function () { DS.ui.closeDialog(); const g = DS.g; DS.field.pendingReturn = (DS.ui.screen === 'field') ? 'field' : null; const r = DS.battle.start({ kind: 'boss', nodeId: g.node }); if (!r.ok) DS.ui.toast(r.msg); };

  /* ---------- 월드/마을 액션 ---------- */
  DS.acts['node-select'] = function (ds) { DS.world.select(ds.a); };
  DS.acts['zoom-fit'] = function () { DS.world.fitWorld(); };
  DS.acts['zoom-in'] = function () { DS.world.zoomBy(1.25); };
  DS.acts['zoom-out'] = function () { DS.world.zoomBy(1 / 1.25); };
  DS.acts['zoom-center'] = function () {
    const g = DS.g; if (!g) return;
    if (g.travel) { const p = DS.world.heroPos(); if (p) { DS.world.cam.x = p.x; DS.world.cam.y = p.y; } }
    else DS.world.centerOn(g.node);
    DS.world.cam.z = Math.max(DS.world.cam.z, 1.6);
    const s = DS.world.base * DS.world.cam.z;
    const hw = DS.world.cw / (2 * s), hh = DS.world.ch / (2 * s);
    if (hw * 2 < 1344) DS.world.cam.x = Math.min(Math.max(DS.world.cam.x, hw), 1344 - hw);
    if (hh * 2 < 756) DS.world.cam.y = Math.min(Math.max(DS.world.cam.y, hh), 756 - hh);
  };
  DS.acts['travel-start'] = function (ds) {
    const r = DS.world.startTravel(ds.a);
    if (!r.ok) return r.msg;
    DS.ui.saveAuto(); renderWorldPanel();
    return r.msg;
  };
  DS.acts['travel-skip'] = function () { DS.world.skipTravel(); };
  DS.acts['open-village'] = function () { DS.ui.openVillage(); };
  DS.acts['go-world'] = function () { DS.ui.showScreen('world'); };
  DS.acts['vfac'] = function (ds) { UI.villageFac = ds.a; renderVillage(); };
  DS.acts['market-tab'] = function (ds) { UI.marketTab = ds.a; renderVillage(); };
  DS.acts['market-qty'] = function (ds) { UI.marketQty = ds.a === 'max' ? 'max' : Number(ds.a); renderVillage(); };
  DS.acts['shop-tab'] = function (ds) { UI.shopTab = ds.a; renderVillage(); };
  DS.acts['market-buy'] = function (ds) {
    const g = DS.g, gid = ds.a, gd = DS.GOOD[gid];
    const q = UI.marketQty === 'max' ? 99 : UI.marketQty;
    const r = DS.buyGood(g, g.node, gid, q);
    if (r.ok) DS.sfx('trade');
    DS.ui.saveAuto();
    return r.msg;
  };
  DS.acts['market-sell'] = function (ds) {
    const g = DS.g, gid = ds.a;
    const q = UI.marketQty === 'max' ? 99 : UI.marketQty;
    const r = DS.sellGood(g, g.node, gid, q);
    if (r.ok) DS.sfx('coin');
    DS.ui.saveAuto();
    return r.msg;
  };
  DS.acts['vehicle-buy'] = function (ds) { const r = DS.buyVehicle(DS.g, ds.a); if (r.ok) DS.sfx('trade'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['shop-buy'] = function (ds) { const r = DS.buyEquip(DS.g, ds.a); if (r.ok) DS.sfx('coin'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['potion-buy'] = function (ds) { const r = DS.buyPotion(DS.g, ds.a, Number(ds.b || 1)); if (r.ok) DS.sfx('trade'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['use-potion'] = function (ds) { const r = DS.usePotion(DS.g, ds.a, ds.b); if (r.ok) DS.sfx('heal'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['rest'] = function () { const r = DS.restAll(DS.g); if (r.ok) DS.sfx('heal'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['hire'] = function (ds) {
    const g = DS.g; const lv = DS.NODE[g.node].guild.lv;
    const r = DS.hireMerc(g, ds.a, lv, g.node);
    if (r.ok) DS.sfx('equip');
    DS.ui.saveAuto();
    return r.msg;
  };
  DS.acts['merc-active'] = function (ds) { const r = DS.setActive(DS.g, ds.a, ds.b === '1'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['merc-dismiss'] = function (ds) {
    const g = DS.g, m = g.mercs[ds.a]; if (!m) return;
    DS.ui.dialog({ title: '용병 해고', html: '<div class="small">' + esc(m.name) + ' (' + DS.mercDisplayName(m) + ' Lv.' + m.lv + ')을(를) 해고할까요? 장착한 장비는 소지품으로 돌아옵니다.</div>', buttons: [{ label: '해고', act: 'merc-dismiss-confirm', arg: ds.a, cls: 'red' }, { label: '취소', act: 'dialog-close', cls: 'alt' }] });
  };
  DS.acts['merc-dismiss-confirm'] = function (ds) {
    const g = DS.g, m = g.mercs[ds.a]; if (!m) return;
    for (const k of DS.SLOTS.map(s => s.id)) m.equip[k] = null;
    const r = DS.dismissMerc(g, ds.a); DS.ui.saveAuto(); renderVillage(); return r.msg;
  };
  DS.acts['promote'] = function (ds) {
    const g = DS.g; const r = DS.promoteMerc(g, ds.a);
    if (r.ok) { DS.sfx('levelup'); DS.ui.saveAuto(); renderVillage(); }
    return r.msg;
  };
  DS.acts['fac-buy'] = function (ds) { const r = DS.buyFacility(DS.g, DS.g.node, ds.a); if (r.ok) DS.sfx('equip'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['fac-upgrade'] = function (ds) { const r = DS.upgradeFacility(DS.g, DS.g.node, ds.a); if (r.ok) DS.sfx('equip'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['fac-collect'] = function (ds) { const r = DS.collectFacility(DS.g, DS.g.node, ds.a); if (r.ok) DS.sfx('coin'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['store-deposit'] = function (ds) { const r = DS.depositGood(DS.g, ds.a, UI.marketQty === 'max' ? 99 : (typeof UI.marketQty === 'number' ? UI.marketQty : 1)); DS.ui.saveAuto(); return r.msg; };
  DS.acts['store-withdraw'] = function (ds) { const r = DS.withdrawGood(DS.g, ds.a, UI.marketQty === 'max' ? 99 : (typeof UI.marketQty === 'number' ? UI.marketQty : 1)); DS.ui.saveAuto(); return r.msg; };
  DS.acts['store-withdraw-equip'] = function (ds) { const r = DS.withdrawEquip(DS.g, ds.a); DS.ui.saveAuto(); return r.msg; };
  DS.acts['quest-accept'] = function (ds) { const r = DS.acceptQuest(DS.g, ds.a); if (r.ok) DS.sfx('open'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['quest-claim'] = function (ds) { const r = DS.claimQuest(DS.g, ds.a); if (r.ok) DS.sfx('levelup'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['boss-start'] = function () { DS.ui.startBoss(); };
  DS.acts['hunt-start'] = function (ds) { DS.ui.startHunt(ds.a); };
  DS.acts['enhance'] = function (ds) { const r = DS.enhance(DS.g, ds.a); if (r.ok) DS.sfx('equip'); DS.ui.saveAuto(); return r.msg; };
  DS.acts['salvage'] = function (ds) { const r = DS.salvage(DS.g, ds.a); DS.ui.saveAuto(); return r.msg; };

  /* ---------- 전투 명령 (v10 턴제) ---------- */
  DS.acts['b-pause'] = function () { DS.battle.cmdPause(); };
  DS.acts['b-speed'] = function () { DS.battle.cmdSpeed(); };
  DS.acts['b-auto'] = function () { DS.battle.cmdAuto(); };
  DS.acts['b-attack'] = function () { DS.battle.cmdAttack(); return null; };
  DS.acts['b-defend'] = function () { DS.battle.cmdDefend(); return null; };
  DS.acts['b-menu'] = function (ds) { DS.battle.cmdMenu(ds.a); return null; };
  DS.acts['b-target-cycle'] = function () { DS.battle.cmdTargetCycle(); return null; };
  DS.acts['b-select-all'] = function () { DS.battle.cmdSelectAll(); };
  DS.acts['b-select-none'] = function () { DS.battle.cmdSelectNone(); };
  DS.acts['b-gather'] = function () { DS.battle.cmdGather(); };
  DS.acts['b-skill'] = function (ds) { DS.battle.cmdSkill(ds.a); return null; };
  DS.acts['b-squad'] = function (ds) { DS.battle.cmdSelect(ds.a); };
  DS.acts['b-tactic'] = function (ds) { DS.battle.cmdTactic(ds.a); return null; };
  DS.acts['b-result'] = function () { DS.battle.cmdResult(); };
  DS.acts['b-item'] = function (ds) { DS.battle.cmdPotion(ds.a || 'p_heal_s'); return null; };
  DS.acts['b-retreat'] = function () {
    const S = DS.battle && DS.battle.S;
    if (S && S.sync) return null;
    DS.ui.dialog({ title: '전투에서 퇴각', html: '<div class="small">전투에서 물러날까요? 보상은 없습니다.</div>', buttons: [{ label: '퇴각', act: 'b-retreat-confirm', cls: 'red' }, { label: '계속 싸운다', act: 'dialog-close', cls: 'alt' }] });
    return null;
  };
  DS.acts['b-retreat-confirm'] = function () { DS.ui.closeDialog(); DS.battle.cmdRetreat(); };

  /* ---------- 월드 이동 완료 콜백 ---------- */
  DS.world.onSelect = function () { renderWorldPanel(); };
  DS.world.onArrive = function (dest, isNew) {
    const g = DS.g; const n = DS.NODE[dest];
    DS.ui.saveAuto();
    renderWorldPanel(); DS.ui.updateTopbar();
    DS.world.ensureSelection && DS.world.ensureSelection();
    DS.ui.toast(n.name + ' 도착' + (isNew ? ' — 새로운 거점을 개방했습니다!' : '') + ' — 필드로 들어갑니다.', 2600);
    // 거점 도착 시 넓은 필드로 복귀
    if (DS.ui.screen === 'world') { DS.ui.showScreen('field'); }
  };

  /* ---------- 마을 열기 ---------- */
  DS.ui.openVillage = function () {
    const g = DS.g; if (!g) return;
    if (g.travel) { DS.ui.toast('이동 중에는 마을에 들어갈 수 없습니다.'); return; }
    // v5: 마을 입장 → 넓은 필드맵으로 복귀
    DS.ui.showScreen('field');
  };

  /* ---------- 액션 디스패처 ---------- */
  DS.doAct = function (act, ds) {
    if (!act) return;
    const fn = DS.acts[act];
    if (!fn) { return; }
    //
    if (!act.startsWith('dialog-close') && !act.startsWith('b-retreat') && !act.startsWith('merc-dismiss')) { /* 다이얼로그는 핸들러가 관리 */ }
    try {
      const res = fn(ds);
      if (typeof res === 'string' && res) DS.ui.toast(res);
      else if (res && typeof res === 'object' && res.msg) DS.ui.toast(res.msg);
      DS.ui.refresh();
    } catch (e) {
      console.error(e);
      DS.ui.toast('처리 중 오류: ' + e.message);
    }
  };
  document.addEventListener('click', function (ev) {
    const el = ev.target.closest && ev.target.closest('[data-act]');
    if (!el) return;
    if (el.disabled) return;
    const act = el.getAttribute('data-act');
    if (act === 'dialog-close') { DS.ui.closeDialog(); return; }
    if (el.closest('#dialog') && act !== 'b-retreat' && act !== 'merc-dismiss' && act !== 'boss-go') {
      // 다이얼로그 버튼은 다이얼로그를 닫고 실행
      if (['battle-return', 'merc-dismiss-confirm', 'b-retreat-confirm', 'newgame-confirm', 'title-load', 'load-legacy', 'import-json'].includes(act)) DS.ui.closeDialog();
    }
    const ds = {};
    for (const k in el.dataset) ds[k] = el.dataset[k];
    DS.doAct(act, ds);
  });

  /* ---------- 초기화: 전투 캔버스/월드 캔버스 ---------- */
  DS.ui.initCanvas = function () {
    DS.world.init($('worldCanvas'));
    DS.battle.init($('battleCanvas'));
    if (DS.field && DS.field.init) DS.field.init($('fieldCanvas'));
  };
})();
