'use strict';
/* ============================================================
   동방상단 — 동아시아 무역·보스 RPG : 데이터 정의
   ============================================================ */
(function () {
  const DS = (window.DS = window.DS || {});

  DS.VERSION = 3;
  DS.SAVE = {
    auto: 'dongbang_sangdan_v3_auto',
    manual: 'dongbang_sangdan_v3_manual',
    backup: 'dongbang_sangdan_v3_backup'
  };
  DS.LEGACY_KEYS = [
    'dongbang_eastasia_world_auto_20270101',
    'dongbang_eastasia_world_manual_20270101',
    'dongbang_culture_test_backup_20270101_v1',
    'dongbang_culture_test_manual_20270101_v1',
    'dongbang_side_improved_auto_20270101',
    'dongbang_side_improved_manual_20270101',
    'dongbang_stage1_v2_independent_auto_20270101',
    'dongbang_stage1_v2_independent_manual_20270101',
    'dongbang_sangdan_independent_stage1_20270101',
    'dongbang_stage1'
  ];

  DS.expNeed = function (lv) { return Math.round(48 + lv * 32 + lv * lv * 4); };

  DS.REGIONS = {
    joseon: { id: 'joseon', name: '조선', hanja: '朝鮮', color: '#2f6f5f', accent: '#9fe0c4', scene: 'img/village_joseon.jpg', label: '조선' },
    japan: { id: 'japan', name: '일본', hanja: '日本', color: '#9c3f38', accent: '#ffb5a8', scene: 'img/village_japan.jpg', label: '일본' },
    china: { id: 'china', name: '중국', hanja: '中國', color: '#a87a24', accent: '#ffe0a0', scene: 'img/village_china.jpg', label: '중국' }
  };

  /* ---------------- 특산품 16종 ---------------- */
  DS.GOODS = [
    { id: 'ginseng', name: '인삼', region: 'joseon', origin: 'uiju', base: 160, weight: 2, desc: '의주·평양에서 캐는 귀한 약초. 일본과 중국에서 몸값을 한다.' },
    { id: 'hanji', name: '한지', region: 'joseon', origin: 'hanyang', base: 85, weight: 1, desc: '닥나무로 뜬 질긴 종이. 서적과 그림의 재료로 팔린다.' },
    { id: 'celadon', name: '청자', region: 'joseon', origin: 'jemulpo', base: 130, weight: 3, desc: '푸른 빛 자기. 무게가 나가지만 먼 항구에서 값이 오른다.' },
    { id: 'grain', name: '곡물', region: 'joseon', origin: 'pyongyang', base: 40, weight: 2, desc: '쌀과 보리. 값은 싸지만 어디서나 팔린다.' },
    { id: 'herb', name: '약재', region: 'joseon', origin: 'jeju', base: 110, weight: 2, desc: '각지의 약초를 말린 것. 약재상과 의원이 찾는다.' },
    { id: 'silk', name: '명주', region: 'joseon', origin: 'pyongyang', base: 150, weight: 2, desc: '고운 명주. 중국 비단과 견주는 조선의 명품.' },
    { id: 'silver', name: '은괴', region: 'japan', origin: 'nagasaki', base: 220, weight: 3, desc: '나가사키 은광의 은덩이. 조선과 중국에서 귀하게 여긴다.' },
    { id: 'lacquer', name: '칠기', region: 'japan', origin: 'hakata', base: 140, weight: 2, desc: '옻칠한 그릇과 상자. 가볍고 값이 나간다.' },
    { id: 'sulfur', name: '유황', region: 'japan', origin: 'nagasaki', base: 95, weight: 2, desc: '화약과 약재의 원료. 제주와 중국이 찾는다.' },
    { id: 'hinoki', name: '편백 목재', region: 'japan', origin: 'edo', base: 90, weight: 3, desc: '결이 고운 편백나무. 건축과 배 만들기에 쓰인다.' },
    { id: 'steel', name: '도검 강재', region: 'japan', origin: 'sakai', base: 175, weight: 3, desc: '단단한 강재. 명장의 칼을 만드는 재료.' },
    { id: 'brocade', name: '비단', region: 'china', origin: 'suzhou', base: 210, weight: 1, desc: '소주 직조의 화려한 비단. 가볍고 비싸다.' },
    { id: 'puer', name: '보이차', region: 'china', origin: 'hangzhou', base: 125, weight: 2, desc: '오래 둘수록 깊어지는 차. 사카이와 에도에서 인기.' },
    { id: 'whiteware', name: '백자', region: 'china', origin: 'dengzhou', base: 155, weight: 3, desc: '순백의 자기. 조선 사대부와 일본 다실이 찾는다.' },
    { id: 'spice', name: '향료', region: 'china', origin: 'quanzhou', base: 185, weight: 1, desc: '남방에서 온 향신료. 귀족의 사치품.' },
    { id: 'books', name: '서적', region: 'china', origin: 'suzhou', base: 120, weight: 1, desc: '경서와 의서, 병서. 조선과 일본의 선비가 탐낸다.' }
  ];
  DS.GOOD = {}; DS.GOODS.forEach(g => DS.GOOD[g.id] = g);

  /* ---------------- 거점 17곳 (동아시아 통합 지도) ---------------- */
  DS.NODES = [
    { id: 'hanyang', name: '한양', region: 'joseon', x: 648, y: 280, reqLv: 1, capital: true, desc: '조선의 수도. 팔도 물자가 모이는 큰 장터이자 상단의 출발점.', facilities: ['f_hanji', 'f_loom'], guild: { lv: 1, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'porter'] }, hunt: [{ name: '들개', kind: 'beast', lv: 1, count: 3 }, { name: '산적', kind: 'bandit', lv: 2, count: 3 }] },
    { id: 'jemulpo', name: '제물포', region: 'joseon', x: 606, y: 334, reqLv: 2, desc: '한양 앞 포구. 서해 뱃길이 열리는 항구 마을.', facilities: ['f_kiln', 'f_farm'], guild: { lv: 1, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'porter'] }, hunt: [{ name: '갯가 게', kind: 'crab', lv: 3, count: 3 }, { name: '밀수꾼', kind: 'bandit', lv: 3, count: 3 }] },
    { id: 'pyongyang', name: '평양', region: 'joseon', x: 622, y: 234, reqLv: 4, desc: '대동강 굽이에 자리한 관서의 중심지.', facilities: ['f_loom', 'f_farm'], guild: { lv: 1, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'porter'] }, hunt: [{ name: '부두 깡패', kind: 'bandit', lv: 4, count: 4 }, { name: '독사', kind: 'beast', lv: 5, count: 3 }] },
    { id: 'uiju', name: '의주', region: 'joseon', x: 582, y: 192, reqLv: 5, desc: '압록강 나루. 중국으로 향하는 국경 관문.', facilities: ['f_ginseng', 'f_herb'], guild: { lv: 2, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'porter'] }, hunt: [{ name: '국경 순찰병', kind: 'soldier', lv: 6, count: 4 }, { name: '산호랑이', kind: 'beast', lv: 7, count: 3 }] },
    { id: 'busanpo', name: '부산포', region: 'joseon', x: 716, y: 430, reqLv: 6, desc: '남해 바닷길의 요충 포구. 왜구의 배가 드나든다.', facilities: ['f_kiln', 'f_farm'], guild: { lv: 3, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'porter'] }, hunt: [{ name: '해적', kind: 'pirate', lv: 8, count: 4 }, { name: '왜구 척후병', kind: 'ninja', lv: 9, count: 3 }] },
    { id: 'jeju', name: '제주', region: 'joseon', x: 640, y: 500, reqLv: 8, desc: '한라산 아래 섬 항구. 유황과 약초, 야생마가 나온다.', facilities: ['f_herb', 'f_sulfur'], guild: { lv: 3, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'porter'] }, hunt: [{ name: '야생마', kind: 'beast', lv: 10, count: 3 }, { name: '화산 박쥐', kind: 'bat', lv: 10, count: 4 }] },

    { id: 'tsushima', name: '대마도', region: 'japan', x: 788, y: 468, reqLv: 10, desc: '조선과 일본을 잇는 중간 기항지. 두 나라 물자가 섞인다.', facilities: ['f_lacquer', 'f_lumber'], guild: { lv: 4, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'porter'] }, hunt: [{ name: '해적', kind: 'pirate', lv: 11, count: 4 }, { name: '대왕문어', kind: 'octopus', lv: 12, count: 2 }] },
    { id: 'hakata', name: '하카타', region: 'japan', x: 860, y: 440, reqLv: 11, desc: '규슈의 관문 항구. 조선 상단이 가장 먼저 닿는 일본 땅.', facilities: ['f_lacquer', 'f_lumber'], guild: { lv: 5, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'porter'] }, hunt: [{ name: '규슈 검객', kind: 'soldier', lv: 13, count: 4 }, { name: '산적', kind: 'bandit', lv: 12, count: 4 }] },
    { id: 'nagasaki', name: '나가사키', region: 'japan', x: 826, y: 510, reqLv: 13, desc: '은광으로 번영하는 서쪽 항구. 유황과 은괴가 모인다.', facilities: ['f_silver', 'f_sulfur'], guild: { lv: 6, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'porter'] }, hunt: [{ name: '은광 광부', kind: 'soldier', lv: 14, count: 4 }, { name: '은광 박쥐', kind: 'bat', lv: 15, count: 5 }] },
    { id: 'sakai', name: '사카이', region: 'japan', x: 994, y: 412, reqLv: 15, desc: '일본 상인들의 자유도시. 도검 강재와 명품이 거래된다.', facilities: ['f_forge', 'f_lumber'], guild: { lv: 7, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'porter'] }, hunt: [{ name: '상인 호위', kind: 'soldier', lv: 16, count: 4 }, { name: '그림자 닌자', kind: 'ninja', lv: 17, count: 4 }] },
    { id: 'edo', name: '에도', region: 'japan', x: 1118, y: 294, reqLv: 18, desc: '막부의 도읍. 성곽 아래 거대한 시장이 열린다.', facilities: ['f_lumber', 'f_forge'], guild: { lv: 8, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'summoner', 'porter'] }, hunt: [{ name: '막부 병사', kind: 'soldier', lv: 18, count: 5 }, { name: '오니', kind: 'oni', lv: 19, count: 3 }] },

    { id: 'dengzhou', name: '등주', region: 'china', x: 438, y: 306, reqLv: 20, desc: '산둥 반도의 항구. 황해 뱃길이 시작되는 곳.', facilities: ['f_porcelain', 'f_book'], guild: { lv: 9, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'summoner', 'porter'] }, hunt: [{ name: '산둥 해적', kind: 'pirate', lv: 20, count: 5 }, { name: '수군', kind: 'soldier', lv: 21, count: 4 }] },
    { id: 'suzhou', name: '소주', region: 'china', x: 452, y: 442, reqLv: 22, desc: '수로와 정원의 도시. 비단과 서적이 넘쳐난다.', facilities: ['f_silk', 'f_book'], guild: { lv: 10, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'summoner', 'porter'] }, hunt: [{ name: '수적', kind: 'bandit', lv: 22, count: 5 }, { name: '왜구', kind: 'ninja', lv: 23, count: 4 }] },
    { id: 'hangzhou', name: '항주', region: 'china', x: 428, y: 486, reqLv: 24, desc: '서호의 도시. 차와 향료, 비단이 모인다.', facilities: ['f_tea', 'f_spice'], guild: { lv: 11, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'summoner', 'porter'] }, hunt: [{ name: '사파 술사', kind: 'sorcerer', lv: 24, count: 4 }, { name: '독사', kind: 'beast', lv: 25, count: 4 }] },
    { id: 'ningbo', name: '영파', region: 'china', x: 466, y: 522, reqLv: 26, desc: '동해 바닷길의 거점 항구. 백자와 차가 출항한다.', facilities: ['f_porcelain', 'f_tea'], guild: { lv: 12, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'summoner', 'porter'] }, hunt: [{ name: '해적', kind: 'pirate', lv: 26, count: 5 }, { name: '흑곰', kind: 'beast', lv: 27, count: 3 }] },
    { id: 'quanzhou', name: '천주', region: 'china', x: 440, y: 602, reqLv: 29, desc: '남방 무역항. 향료와 백자가 세계로 나간다.', facilities: ['f_spice', 'f_porcelain'], guild: { lv: 13, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'summoner', 'porter'] }, hunt: [{ name: '해상 마교도', kind: 'sorcerer', lv: 28, count: 5 }, { name: '흑염귀', kind: 'oni', lv: 29, count: 4 }] },
    { id: 'guangzhou', name: '광주', region: 'china', x: 350, y: 668, reqLv: 32, desc: '남해의 끝 항구. 모든 상단이 꿈꾸는 무역의 종착지.', facilities: ['f_spice', 'f_silk'], guild: { lv: 15, classes: ['spear', 'archer', 'mage', 'healer', 'shield', 'scholar', 'summoner', 'porter'] }, hunt: [{ name: '해신 교도', kind: 'soldier', lv: 30, count: 5 }, { name: '해룡', kind: 'sorcerer', lv: 32, count: 4 }] }
  ];
  DS.NODE = {}; DS.NODES.forEach(n => DS.NODE[n.id] = n);

  /* 연결 노선 (육로/해로) — [a, b, type, 제어점(cx,cy) 선택] */
  DS.ROUTES = [
    // 조선 육로
    ['uiju', 'pyongyang', 'land'], ['pyongyang', 'hanyang', 'land'],
    ['hanyang', 'jemulpo', 'land'], ['hanyang', 'busanpo', 'land'],
    // 조선 해로
    ['jemulpo', 'jeju', 'sea', 566, 420], ['busanpo', 'jeju', 'sea', 704, 492],
    // 조선 ↔ 중국
    ['uiju', 'dengzhou', 'sea', 500, 234], ['dengzhou', 'jemulpo', 'sea', 520, 300],
    ['suzhou', 'jeju', 'sea', 522, 480],
    // 중국 육로·해로
    ['dengzhou', 'suzhou', 'land', 408, 374], ['suzhou', 'hangzhou', 'land'], ['hangzhou', 'ningbo', 'land'],
    ['ningbo', 'quanzhou', 'sea', 512, 566], ['quanzhou', 'guangzhou', 'sea', 438, 656],
    // 조선 ↔ 일본
    ['busanpo', 'tsushima', 'sea', 756, 438], ['tsushima', 'hakata', 'sea', 824, 450],
    ['jeju', 'nagasaki', 'sea', 730, 544],
    // 일본 내부
    ['hakata', 'nagasaki', 'land'], ['nagasaki', 'sakai', 'sea', 906, 548], ['sakai', 'edo', 'land', 1062, 342],
    // 일본 ↔ 중국
    ['nagasaki', 'ningbo', 'sea', 640, 590]
  ];
  DS.EDGES = DS.ROUTES.map((r, i) => ({ i, a: r[0], b: r[1], type: r[2], cx: r[3], cy: r[4] }));
  DS.neighbors = function (id) {
    const out = [];
    for (const e of DS.EDGES) { if (e.a === id) out.push({ id: e.b, type: e.type, edge: e }); else if (e.b === id) out.push({ id: e.a, type: e.type, edge: e }); }
    return out;
  };

  /* ---------------- 월드맵 적군 순찰대 (실시간 조우) -------------
     모든 노선 위를 실시간으로 순찰한다. 보스 순찰대(bossId)는 도주 불가. */
  DS.PATROLS = [
    // 조선
    { id: 'pt_uiju', a: 'uiju', b: 'pyongyang', region: 'joseon', kind: 'bandit', name: '국경 산적떼', lv: 5, count: 4, speed: 17, lo: 0.2, hi: 0.8, phase: 0.4 },
    { id: 'pt_pyongyang', a: 'pyongyang', b: 'hanyang', region: 'joseon', kind: 'bandit', name: '대동강 도적', lv: 2, count: 3, speed: 15, lo: 0.12, hi: 0.88, phase: 0.72 },
    { id: 'pt_jemulpo', a: 'hanyang', b: 'jemulpo', region: 'joseon', kind: 'bandit', name: '포구 밀수꾼', lv: 3, count: 3, speed: 15, lo: 0.15, hi: 0.85, phase: 0.28 },
    { id: 'pt_busanboss', a: 'hanyang', b: 'busanpo', region: 'joseon', kind: 'bandit', name: '흑풍대왕의 순찰대', lv: 2, count: 3, speed: 13, lo: 0.2, hi: 0.8, phase: 0.62, bossId: 'b_hanyang' },
    { id: 'pt_jemulpojeju', a: 'jemulpo', b: 'jeju', region: 'joseon', kind: 'pirate', name: '서해 해적선', lv: 6, count: 3, speed: 14, lo: 0.2, hi: 0.8, phase: 0.55 },
    { id: 'pt_busanjeju', a: 'busanpo', b: 'jeju', region: 'joseon', kind: 'pirate', name: '남해 해적선', lv: 8, count: 4, speed: 14, lo: 0.2, hi: 0.8, phase: 0.35 },
    // 황해 · 중국
    { id: 'pt_uijudeng', a: 'uiju', b: 'dengzhou', region: 'joseon', kind: 'pirate', name: '황해 해적선', lv: 18, count: 4, speed: 15, lo: 0.25, hi: 0.75, phase: 0.5 },
    { id: 'pt_dengjemul', a: 'dengzhou', b: 'jemulpo', region: 'china', kind: 'pirate', name: '산둥 해적선', lv: 19, count: 4, speed: 15, lo: 0.25, hi: 0.75, phase: 0.5 },
    { id: 'pt_suzhoujeju', a: 'suzhou', b: 'jeju', region: 'china', kind: 'sorcerer', name: '남해 마교도선', lv: 22, count: 3, speed: 15, lo: 0.25, hi: 0.75, phase: 0.5 },
    { id: 'pt_dengsuzhou', a: 'dengzhou', b: 'suzhou', region: 'china', kind: 'bandit', name: '녹림 수적', lv: 21, count: 4, speed: 17, lo: 0.2, hi: 0.8, phase: 0.4 },
    { id: 'pt_suzhouhang', a: 'suzhou', b: 'hangzhou', region: 'china', kind: 'bandit', name: '연백의 수적 패거리', lv: 27, count: 3, speed: 13, lo: 0.15, hi: 0.85, phase: 0.62, bossId: 'b_suzhou' },
    { id: 'pt_hangningbo', a: 'hangzhou', b: 'ningbo', region: 'china', kind: 'sorcerer', name: '사파 술사 무리', lv: 25, count: 3, speed: 16, lo: 0.15, hi: 0.85, phase: 0.3 },
    { id: 'pt_ningquan', a: 'ningbo', b: 'quanzhou', region: 'china', kind: 'pirate', name: '동해 해적선', lv: 27, count: 4, speed: 14, lo: 0.25, hi: 0.75, phase: 0.5 },
    { id: 'pt_quanguang', a: 'quanzhou', b: 'guangzhou', region: 'china', kind: 'sorcerer', name: '해상 마교도', lv: 30, count: 4, speed: 14, lo: 0.25, hi: 0.75, phase: 0.5 },
    // 일본
    { id: 'pt_busantsushima', a: 'busanpo', b: 'tsushima', region: 'japan', kind: 'pirate', name: '왜구 선단', lv: 9, count: 4, speed: 14, lo: 0.25, hi: 0.75, phase: 0.5 },
    { id: 'pt_tsushimahakata', a: 'tsushima', b: 'hakata', region: 'japan', kind: 'ninja', name: '해협 왜구 척후대', lv: 11, count: 3, speed: 16, lo: 0.2, hi: 0.8, phase: 0.4 },
    { id: 'pt_jejunagasaki', a: 'jeju', b: 'nagasaki', region: 'japan', kind: 'pirate', name: '남해 왜구선', lv: 12, count: 4, speed: 14, lo: 0.25, hi: 0.75, phase: 0.5 },
    { id: 'pt_hakatanagasaki', a: 'hakata', b: 'nagasaki', region: 'japan', kind: 'samurai', name: '사사키의 순찰대', lv: 15, count: 3, speed: 15, lo: 0.15, hi: 0.85, phase: 0.5, bossId: 'b_hakata' },
    { id: 'pt_nagasakisakai', a: 'nagasaki', b: 'sakai', region: 'japan', kind: 'pirate', name: '서일본 해적선', lv: 14, count: 4, speed: 14, lo: 0.25, hi: 0.75, phase: 0.5 },
    { id: 'pt_sakaiedo', a: 'sakai', b: 'edo', region: 'japan', kind: 'samurai', name: '낭인 무리', lv: 17, count: 4, speed: 16, lo: 0.2, hi: 0.8, phase: 0.45 },
    { id: 'pt_naganingbo', a: 'nagasaki', b: 'ningbo', region: 'china', kind: 'pirate', name: '국제 해적선', lv: 23, count: 4, speed: 14, lo: 0.25, hi: 0.75, phase: 0.5 }
  ];
  DS.ENCOUNTER = {
    alertR: 30,        // 월드 좌표 기준 조우 경계 원 반지름
    meetChance: 0.66,  // 경계 원에 닿았을 때 실제 조우 확률(일반)
    eliteChance: 0.86,
    bossChance: 0.5,   // 보스 순찰대 조우 확률
    bossFlee: 0.15,    // 보스 순찰대 상대 도주 성공 확률(매우 낮음)
    cooldown: 5.5,     // 이동 시간 기준 재조우 쿨다운(초) — 한 구간 연속 조우 방지
    fleeImmunity: 6.0, // 도주 성공 후 무적(이동 초)
    daze: 9,           // 도주 성공 시 순찰대가 흔들리는 시간(실시간 초)
    respawn: 45,       // 격퇴된 순찰대 재출현까지(실시간 초)
    graceLeg: 0.16,    // 구간 출발 직후 면제(초)
    graceEnd: 0.18     // 구간 도착 직전 면제(초)
  };

  /* ---------------- 도시별 시세 배율 ---------------- */
  function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  DS.MUL = {};
  for (const n of DS.NODES) {
    DS.MUL[n.id] = {};
    for (const g of DS.GOODS) {
      let m;
      if (g.region === n.region) {
        m = g.origin === n.id ? 0.66 : 0.78 + ((hashStr(n.id + g.id) % 9) - 4) * 0.01;
      } else {
        const pair = [g.region, n.region].sort().join('-');
        const base = pair === 'china-joseon' ? 1.24 : pair === 'japan-joseon' ? 1.30 : 1.30;
        m = base + ((hashStr(n.id + g.id) % 11) - 5) * 0.015;
      }
      DS.MUL[n.id][g.id] = Math.round(m * 100) / 100;
    }
  }
  const OV = {
    hanyang: { ginseng: 0.84, hanji: 0.68, celadon: 0.92, grain: 0.72, herb: 0.86, silk: 0.72, silver: 1.44, lacquer: 1.32, sulfur: 1.30, hinoki: 1.26, steel: 1.38, brocade: 1.46, puer: 1.32, whiteware: 1.34, spice: 1.48, books: 1.38 },
    jemulpo: { celadon: 0.66, grain: 0.76, silver: 1.32, brocade: 1.38, spice: 1.42, steel: 1.30, hinoki: 1.2, ginseng: 0.86, hanji: 0.72 },
    pyongyang: { silk: 0.68, grain: 0.78, brocade: 1.36, books: 1.30, silver: 1.28, ginseng: 0.84, celadon: 0.82 },
    uiju: { ginseng: 0.64, herb: 0.72, brocade: 1.08, puer: 1.12, books: 1.10, whiteware: 1.10, spice: 1.12, steel: 1.04, silver: 1.06, hanji: 0.74 },
    busanpo: { grain: 0.72, celadon: 0.74, silver: 1.16, steel: 1.10, lacquer: 1.14, sulfur: 1.12, hinoki: 1.10, brocade: 1.28, spice: 1.32 },
    jeju: { herb: 0.70, sulfur: 0.62, grain: 1.14, ginseng: 1.06, lacquer: 1.22, celadon: 1.12, silver: 1.16 },
    tsushima: { ginseng: 1.22, hanji: 1.2, celadon: 1.26, silk: 1.22, silver: 0.94, sulfur: 0.84, steel: 0.9, hinoki: 0.86, brocade: 1.32, spice: 1.36, lacquer: 0.86, puer: 1.24 },
    hakata: { silver: 0.78, lacquer: 0.64, sulfur: 0.7, hinoki: 0.68, steel: 0.72, ginseng: 1.32, hanji: 1.26, silk: 1.28, celadon: 1.22, brocade: 1.3, spice: 1.36, books: 1.28, puer: 1.18 },
    nagasaki: { silver: 0.62, sulfur: 0.6, steel: 0.78, brocade: 1.24, spice: 1.26, books: 1.28, ginseng: 1.36, silk: 1.3, whiteware: 1.22, puer: 1.2 },
    sakai: { steel: 0.66, lacquer: 0.74, silver: 0.8, hinoki: 0.74, ginseng: 1.42, hanji: 1.3, silk: 1.38, celadon: 1.34, brocade: 1.36, spice: 1.42, books: 1.3, puer: 1.28, whiteware: 1.3 },
    edo: { hinoki: 0.66, steel: 0.72, lacquer: 0.72, silver: 0.96, ginseng: 1.46, silk: 1.42, hanji: 1.32, celadon: 1.3, brocade: 1.42, books: 1.34, spice: 1.46, puer: 1.3, whiteware: 1.32 },
    dengzhou: { whiteware: 0.82, books: 0.82, brocade: 0.88, ginseng: 1.06, hanji: 1.1, silk: 1.08, silver: 1.14, steel: 1.1, lacquer: 1.12, puer: 0.9 },
    suzhou: { brocade: 0.62, books: 0.64, whiteware: 0.82, spice: 0.85, puer: 0.86, silver: 1.2, steel: 1.16, lacquer: 1.18, hinoki: 1.14, ginseng: 1.24, silk: 1.14, celadon: 1.12 },
    hangzhou: { puer: 0.58, spice: 0.78, brocade: 0.76, books: 0.74, whiteware: 0.84, silver: 1.18, ginseng: 1.26, silk: 1.16, steel: 1.12 },
    ningbo: { whiteware: 0.68, puer: 0.78, brocade: 0.88, books: 0.84, silver: 1.14, steel: 1.14, ginseng: 1.24, sulfur: 1.15, lacquer: 1.12 },
    quanzhou: { spice: 0.6, whiteware: 0.74, books: 0.84, puer: 0.78, brocade: 0.9, silver: 1.3, ginseng: 1.34, steel: 1.3, sulfur: 1.22, lacquer: 1.24 },
    guangzhou: { spice: 0.62, brocade: 0.84, whiteware: 0.78, puer: 0.84, books: 0.86, silver: 1.36, ginseng: 1.4, steel: 1.34, sulfur: 1.26, lacquer: 1.26 }
  };
  for (const city in OV) for (const gid in OV[city]) DS.MUL[city][gid] = OV[city][gid];

  /* ---------------- 보스 17 ---------------- */
  DS.BOSS_LIST = [
    { id: 'b_hanyang', node: 'hanyang', name: '흑풍대왕', title: '북악의 산군', lv: 2, hp: 460, atk: 12, def: 3, portrait: 'img/boss_hanyang.jpg', kind: 'bandit', color: '#7a3b2e',
      desc: '북악산에 웅거한 산적 두목. 도끼를 휘두르며 주변을 후려친다.',
      patterns: [{ id: 'slam', name: '도끼 내려치기', kind: 'aoe_target', cd: 7, windup: 1.1, radius: 78, power: 1.5 }, { id: 'roar', name: '산군의 포효', kind: 'buff_self', cd: 15, buff: { atk: 0.25 }, dur: 7 }],
      adds: [{ name: '산적', kind: 'bandit', count: 1 }],
      reward: { gold: 180, exp: 110, fame: 5, equip: 'w_ironmace', mat: 'bm_hanyang', goods: { ginseng: 2 } } },
    { id: 'b_jemulpo', node: 'jemulpo', name: '청린', title: '포구의 이무기', lv: 4, hp: 950, atk: 20, def: 5, portrait: 'img/boss_jemulpo.jpg', kind: 'serpent', color: '#2e7d86',
      desc: '제물포 앞바다에 나타난 푸른 이무기. 물기둥으로 넓은 범위를 휩쓴다.',
      patterns: [{ id: 'wave', name: '물기둥 폭발', kind: 'aoe_target', cd: 6, windup: 1.2, radius: 88, power: 1.6 }, { id: 'tide', name: '해일', kind: 'cone', cd: 11, windup: 1.0, range: 220, angle: 46, power: 1.4 }, { id: 'guard', name: '비늘 방어', kind: 'buff_self', cd: 16, buff: { def: 0.5 }, dur: 6 }],
      adds: [{ name: '밀수꾼', kind: 'bandit', count: 2 }],
      reward: { gold: 280, exp: 160, fame: 8, equip: 'a_cleong', mat: 'bm_jemulpo', goods: { celadon: 2 } } },
    { id: 'b_pyongyang', node: 'pyongyang', name: '을밀', title: '대동강 원혼', lv: 5, hp: 1150, atk: 22, def: 5, portrait: 'img/boss_pyongyang.jpg', kind: 'ghost', color: '#6d7fa8',
      desc: '대동강에 떠도는 원혼. 저주와 혼령 소환으로 상단을 흔든다.',
      patterns: [{ id: 'curse', name: '한의 저주', kind: 'aoe_field', cd: 8, windup: 1.4, radius: 70, power: 1.3, count: 2 }, { id: 'drain', name: '혼령 흡수', kind: 'drain', cd: 10, windup: 0.6, range: 200, power: 1.4, heal: 0.5 }, { id: 'summon', name: '원혼 소환', kind: 'summon', cd: 17, count: 2, unit: { name: '원혼', kind: 'bat', hpMul: 0.32, atkMul: 0.55 } }],
      adds: [{ name: '부두 깡패', kind: 'bandit', count: 2 }],
      reward: { gold: 260, exp: 180, fame: 8, equip: 'w_spiritstaff', mat: 'bm_pyongyang', goods: { silk: 2 } } },
    { id: 'b_uiju', node: 'uiju', name: '백호장군', title: '압록의 백호', lv: 7, hp: 1450, atk: 26, def: 7, portrait: 'img/boss_uiju.jpg', kind: 'tiger', color: '#c9d3d8',
      desc: '압록강 국경을 지키는 백호의 화신. 빠른 돌진으로 대열을 찢는다.',
      patterns: [{ id: 'charge', name: '백호 돌진', kind: 'dash', cd: 8, windup: 0.9, power: 1.5, range: 340 }, { id: 'claw', name: '할퀴기', kind: 'cone', cd: 6, windup: 0.7, range: 150, angle: 60, power: 1.3 }, { id: 'roar', name: '백호 포효', kind: 'buff_self', cd: 14, buff: { atk: 0.3 }, dur: 6 }],
      adds: [{ name: '국경 순찰병', kind: 'soldier', count: 2 }],
      reward: { gold: 360, exp: 240, fame: 10, equip: 'h_tiger', mat: 'bm_uiju', goods: { ginseng: 3 } } },
    { id: 'b_busanpo', node: 'busanpo', name: '해랑', title: '왜구 대장', lv: 9, hp: 1900, atk: 30, def: 9, portrait: 'img/boss_busanpo.jpg', kind: 'pirate', color: '#7a4433',
      desc: '남해를 누비는 왜구의 우두머리. 쌍도를 등에 지고 부하를 부른다.',
      patterns: [{ id: 'flurry', name: '쌍도 난무', kind: 'aoe_target', cd: 6, windup: 1.0, radius: 74, power: 1.9 }, { id: 'dash', name: '거친 돌격', kind: 'dash', cd: 9, windup: 0.8, power: 1.4, range: 300 }, { id: 'summon', name: '왜구 소집', kind: 'summon', cd: 16, count: 2, unit: { name: '왜구', kind: 'ninja', hpMul: 0.36, atkMul: 0.6 } }],
      adds: [{ name: '해적', kind: 'pirate', count: 3 }],
      reward: { gold: 480, exp: 320, fame: 12, equip: 'w_twinblades', mat: 'bm_busanpo', goods: { silver: 1 } } },
    { id: 'b_jeju', node: 'jeju', name: '화염귀', title: '한라의 불소', lv: 11, hp: 2500, atk: 35, def: 11, portrait: 'img/boss_jeju.jpg', kind: 'oni', color: '#b3442a',
      desc: '한라산 화구에서 깨어난 불소. 용암 장판을 남긴다.',
      patterns: [{ id: 'lava', name: '용암 분출', kind: 'aoe_field', cd: 7, windup: 1.5, radius: 78, power: 1.5, count: 3 }, { id: 'charge', name: '불소 돌진', kind: 'dash', cd: 9, windup: 0.8, power: 1.5, range: 300 }, { id: 'burst', name: '폭염', kind: 'aoe_self', cd: 13, windup: 1.4, radius: 130, power: 1.6 }],
      adds: [{ name: '화산 박쥐', kind: 'bat', count: 3 }],
      reward: { gold: 640, exp: 420, fame: 14, equip: 'w_firehorn', mat: 'bm_jeju', goods: { sulfur: 2 } } },
    { id: 'b_tsushima', node: 'tsushima', name: '철갑게', title: '해협의 대왕게', lv: 13, hp: 3300, atk: 40, def: 14, portrait: 'img/boss_tsushima.jpg', kind: 'crab', color: '#2a5c6e',
      desc: '대마도 해협을 지키는 거대한 철갑게. 단단한 껍질과 집게 강타가 무섭다.',
      patterns: [{ id: 'slam', name: '집게 강타', kind: 'aoe_target', cd: 6, windup: 1.1, radius: 90, power: 1.7 }, { id: 'shell', name: '철갑 방어', kind: 'buff_self', cd: 14, buff: { def: 0.6 }, dur: 6 }, { id: 'quake', name: '해저 진동', kind: 'aoe_self', cd: 12, windup: 1.5, radius: 120, power: 1.5 }],
      adds: [{ name: '해적', kind: 'pirate', count: 2 }],
      reward: { gold: 820, exp: 540, fame: 16, equip: 'g_crab', mat: 'bm_tsushima', goods: { hinoki: 2 } } },
    { id: 'b_hakata', node: 'hakata', name: '사사키', title: '규슈의 검귀', lv: 15, hp: 4100, atk: 48, def: 17, portrait: 'img/boss_hakata.jpg', kind: 'samurai', color: '#8f2f28',
      desc: '한쪽 눈을 잃고 귀신이라 불리는 검객. 연속 베기와 반격 태세를 쓴다.',
      patterns: [{ id: 'iai', name: '연속 베기', kind: 'cone', cd: 6, windup: 0.7, range: 190, angle: 55, power: 1.8 }, { id: 'dash', name: '발도 돌진', kind: 'dash', cd: 9, windup: 0.7, power: 1.7, range: 320 }, { id: 'stance', name: '검귀의 기세', kind: 'buff_self', cd: 14, buff: { atk: 0.3, aspd: 0.2 }, dur: 7 }],
      adds: [{ name: '규슈 검객', kind: 'soldier', count: 3 }],
      reward: { gold: 1020, exp: 660, fame: 18, equip: 'w_sasaki', mat: 'bm_hakata', goods: { lacquer: 2 } } },
    { id: 'b_nagasaki', node: 'nagasaki', name: '은룡', title: '은광의 수호룡', lv: 17, hp: 5000, atk: 55, def: 20, portrait: 'img/boss_nagasaki.jpg', kind: 'dragon', color: '#9fb4c4',
      desc: '은광 깊은 곳을 지키는 은빛 용. 번개가 연쇄로 튀어 오른다.',
      patterns: [{ id: 'bolt', name: '연쇄 번개', kind: 'chain', cd: 7, windup: 0.9, power: 1.5, count: 3 }, { id: 'field', name: '은광의 벼락', kind: 'aoe_field', cd: 9, windup: 1.5, radius: 76, power: 1.6, count: 3 }, { id: 'roar', name: '용의 포효', kind: 'aoe_self', cd: 13, windup: 1.3, radius: 140, power: 1.4 }],
      adds: [{ name: '은광 박쥐', kind: 'bat', count: 3 }],
      reward: { gold: 1260, exp: 800, fame: 20, equip: 'a_silverarmor', mat: 'bm_nagasaki', goods: { silver: 3 } } },
    { id: 'b_sakai', node: 'sakai', name: '요도', title: '상인의 그림자', lv: 19, hp: 6100, atk: 63, def: 23, portrait: 'img/boss_sakai.jpg', kind: 'ninja', color: '#4b3a6e',
      desc: '사카이 상회의 암살자. 분신을 남기고 그림자 사이로 나타난다.',
      patterns: [{ id: 'clones', name: '그림자 분신', kind: 'summon', cd: 14, count: 2, unit: { name: '그림자', kind: 'ninja', hpMul: 0.34, atkMul: 0.7 } }, { id: 'strike', name: '암살 일격', kind: 'dash', cd: 8, windup: 0.6, power: 1.9, range: 300 }, { id: 'smoke', name: '연막 폭탄', kind: 'aoe_field', cd: 9, windup: 1.3, radius: 80, power: 1.5, count: 3 }],
      adds: [{ name: '상인 호위', kind: 'soldier', count: 3 }],
      reward: { gold: 1560, exp: 980, fame: 22, equip: 'w_shadowdagger', mat: 'bm_sakai', goods: { steel: 2 } } },
    { id: 'b_edo', node: 'edo', name: '오니마루', title: '에도의 대장군', lv: 22, hp: 7600, atk: 75, def: 27, portrait: 'img/boss_edo.jpg', kind: 'oni', color: '#8f2e2a',
      desc: '오니 가면을 쓴 대장군. 필살 일섬과 군세 강화로 압도한다.',
      patterns: [{ id: 'iai', name: '필살 일섬', kind: 'cone', cd: 7, windup: 0.9, range: 240, angle: 42, power: 2.2 }, { id: 'quake', name: '대장군의 발구름', kind: 'aoe_self', cd: 11, windup: 1.4, radius: 140, power: 1.6 }, { id: 'rally', name: '군세 강화', kind: 'buff_self', cd: 15, buff: { atk: 0.35, aspd: 0.2 }, dur: 8 }, { id: 'summon', name: '막부 병사 소집', kind: 'summon', cd: 18, count: 2, unit: { name: '막부 병사', kind: 'soldier', hpMul: 0.35, atkMul: 0.6 } }],
      adds: [{ name: '막부 병사', kind: 'soldier', count: 4 }],
      reward: { gold: 1960, exp: 1200, fame: 28, equip: 'w_oniblade', mat: 'bm_edo', goods: { hinoki: 3 } } },
    { id: 'b_dengzhou', node: 'dengzhou', name: '창룡', title: '황해의 해룡', lv: 25, hp: 9300, atk: 86, def: 32, portrait: 'img/boss_dengzhou.jpg', kind: 'dragon', color: '#2e5f8a',
      desc: '황해의 거센 물결을 몰고 오는 푸른 해룡. 소용돌이와 물대포를 쏜다.',
      patterns: [{ id: 'cannon', name: '물대포', kind: 'cone', cd: 6, windup: 0.8, range: 260, angle: 40, power: 2.0 }, { id: 'whirl', name: '소용돌이', kind: 'aoe_field', cd: 9, windup: 1.6, radius: 88, power: 1.7, count: 3 }, { id: 'tail', name: '꼬리 휩쓸기', kind: 'aoe_self', cd: 11, windup: 1.3, radius: 150, power: 1.6 }],
      adds: [{ name: '산둥 해적', kind: 'pirate', count: 4 }],
      reward: { gold: 2400, exp: 1450, fame: 32, equip: 'w_dragonspear', mat: 'bm_dengzhou', goods: { whiteware: 3 } } },
    { id: 'b_suzhou', node: 'suzhou', name: '연백', title: '수로의 수적', lv: 27, hp: 10900, atk: 95, def: 36, portrait: 'img/boss_suzhou.jpg', kind: 'archer', color: '#3f5f4a',
      desc: '수로를 장악한 수적 두목. 안개 속에서 긴 화살을 쏜다.',
      patterns: [{ id: 'snipe', name: '저격', kind: 'snipe', cd: 6, windup: 1.1, power: 2.3 }, { id: 'smoke', name: '연막', kind: 'aoe_field', cd: 9, windup: 1.4, radius: 86, power: 1.5, count: 3 }, { id: 'volley', name: '화살 세례', kind: 'chain', cd: 8, windup: 0.9, power: 1.5, count: 4 }],
      adds: [{ name: '수적', kind: 'bandit', count: 4 }],
      reward: { gold: 2900, exp: 1700, fame: 34, equip: 'w_bow2', mat: 'bm_suzhou', goods: { brocade: 2 } } },
    { id: 'b_hangzhou', node: 'hangzhou', name: '백사정', title: '서호의 백사', lv: 29, hp: 12800, atk: 104, def: 40, portrait: 'img/boss_hangzhou.jpg', kind: 'serpent', color: '#dfe8ea',
      desc: '서호에 깃든 백사의 정령. 독안개와 휘감기로 발을 묶는다.',
      patterns: [{ id: 'poison', name: '독안개', kind: 'aoe_field', cd: 7, windup: 1.5, radius: 84, power: 1.6, count: 3 }, { id: 'coil', name: '휘감기', kind: 'aoe_target', cd: 8, windup: 1.0, radius: 100, power: 1.8, root: 1.8 }, { id: 'drain', name: '생명 흡수', kind: 'drain', cd: 10, windup: 0.7, range: 230, power: 1.6, heal: 0.6 }],
      adds: [{ name: '사파 술사', kind: 'sorcerer', count: 3 }],
      reward: { gold: 3500, exp: 2000, fame: 36, equip: 'w_serpentchain', mat: 'bm_hangzhou', goods: { puer: 3 } } },
    { id: 'b_ningbo', node: 'ningbo', name: '철웅', title: '닝보의 흑곰', lv: 31, hp: 15100, atk: 114, def: 46, portrait: 'img/boss_ningbo.jpg', kind: 'bear', color: '#3a2f2a',
      desc: '영파 뒷산을 지배하는 거대한 흑곰. 땅을 울리는 강타를 날린다.',
      patterns: [{ id: 'quake', name: '대지 강타', kind: 'aoe_target', cd: 6, windup: 1.2, radius: 108, power: 2.1 }, { id: 'charge', name: '흑곰 돌진', kind: 'dash', cd: 9, windup: 0.8, power: 1.8, range: 340 }, { id: 'roar', name: '광폭화', kind: 'buff_self', cd: 15, buff: { atk: 0.4, aspd: 0.2 }, dur: 8 }],
      adds: [{ name: '흑곰', kind: 'beast', count: 3 }],
      reward: { gold: 4200, exp: 2400, fame: 40, equip: 'a_ironbear', mat: 'bm_ningbo', goods: { whiteware: 3 } } },
    { id: 'b_quanzhou', node: 'quanzhou', name: '흑염', title: '해상의 흑염술사', lv: 34, hp: 18300, atk: 128, def: 52, portrait: 'img/boss_quanzhou.jpg', kind: 'sorcerer', color: '#2b2333',
      desc: '검은 불꽃을 부리는 마교의 술사. 하늘에서 흑염이 쏟아진다.',
      patterns: [{ id: 'meteor', name: '흑염 운석', kind: 'aoe_field', cd: 7, windup: 1.6, radius: 86, power: 1.9, count: 4 }, { id: 'flames', name: '흑염 파도', kind: 'cone', cd: 8, windup: 0.9, range: 250, angle: 46, power: 2.0 }, { id: 'summon', name: '흑염귀 소환', kind: 'summon', cd: 15, count: 2, unit: { name: '흑염귀', kind: 'oni', hpMul: 0.32, atkMul: 0.72 } }],
      adds: [{ name: '해상 마교도', kind: 'sorcerer', count: 4 }],
      reward: { gold: 5200, exp: 2850, fame: 45, equip: 'w_flamestaff', mat: 'bm_quanzhou', goods: { spice: 3 } } },
    { id: 'b_guangzhou', node: 'guangzhou', name: '남해용왕', title: '남해의 해신', lv: 37, hp: 26000, atk: 148, def: 60, portrait: 'img/boss_guangzhou.jpg', kind: 'seaking', color: '#2f6e8e', final: true,
      desc: '남해를 다스리는 바다의 신. 폭풍과 해일, 심판의 창으로 최후의 시험을 내린다.',
      patterns: [{ id: 'storm', name: '폭풍우', kind: 'aoe_field', cd: 7, windup: 1.6, radius: 90, power: 1.9, count: 4 }, { id: 'judgment', name: '심판의 창', kind: 'snipe', cd: 8, windup: 1.1, power: 2.6 }, { id: 'tide', name: '대해일', kind: 'cone', cd: 9, windup: 0.9, range: 280, angle: 50, power: 2.1 }, { id: 'summon', name: '해신의 군세', kind: 'summon', cd: 16, count: 2, unit: { name: '해룡', kind: 'serpent', hpMul: 0.34, atkMul: 0.75 } }],
      phases: [{ at: 0.66, buff: { atk: 0.25, aspd: 0.2 }, msg: '남해용왕이 격노한다! 물결이 솟구친다.' }, { at: 0.33, buff: { atk: 0.3, aspd: 0.25 }, msg: '남해용왕이 최후의 심판을 준비한다!' }],
      adds: [{ name: '해신 교도', kind: 'soldier', count: 4 }],
      reward: { gold: 7000, exp: 3400, fame: 60, equip: 'w_trident', equip2: 'ac_seal', mat: 'bm_guangzhou', goods: { spice: 4, brocade: 3 } } }
  ];
  DS.BOSS = {}; DS.BOSS_LIST.forEach(b => DS.BOSS[b.id] = b);
  DS.NODE_BOSS = {}; DS.BOSS_LIST.forEach(b => DS.NODE_BOSS[b.node] = b);

  /* ---------------- 재료 ---------------- */
  DS.MATS = {
    m_ore: { name: '철광석', desc: '무기 강화와 전직에 쓰인다.', price: 30 },
    m_leather: { name: '가죽', desc: '갑옷 손질과 전직에 쓰인다.', price: 28 },
    m_herb: { name: '말린 약초', desc: '약과 전직에 쓰인다.', price: 26 },
    m_cloth: { name: '천 조각', desc: '직물과 전직에 쓰인다.', price: 24 },
    m_lumber: { name: '목재', desc: '생산시설 보수에 쓰인다.', price: 22 },
    bm_hanyang: { name: '흑철 파편', desc: '흑풍대왕의 도끼에서 떨어진 파편.', price: 120 },
    bm_jemulpo: { name: '이무기 비늘', desc: '청린의 푸른 비늘.', price: 140 },
    bm_pyongyang: { name: '혼령 결정', desc: '을밀의 한이 맺힌 결정.', price: 150 },
    bm_uiju: { name: '백호 송곳니', desc: '백호장군의 날카로운 이빨.', price: 180 },
    bm_busanpo: { name: '왜구 깃발', desc: '해랑이 아끼던 해적 깃발.', price: 200 },
    bm_jeju: { name: '화염귀 뿔', desc: '불꽃이 서린 뿔.', price: 240 },
    bm_tsushima: { name: '철갑게 갑각', desc: '칼도 튕겨내는 단단한 껍질.', price: 300 },
    bm_hakata: { name: '검귀의 칼조각', desc: '사사키의 명도에서 부러진 조각.', price: 340 },
    bm_nagasaki: { name: '은룡 비늘', desc: '전기가 흐르는 은빛 비늘.', price: 400 },
    bm_sakai: { name: '그림자 실', desc: '그림자 분신이 남긴 검은 실.', price: 460 },
    bm_edo: { name: '오니 뿔', desc: '오니마루의 가면에서 꺾은 뿔.', price: 540 },
    bm_dengzhou: { name: '해룡 비늘', desc: '창룡의 푸른 비늘.', price: 640 },
    bm_suzhou: { name: '수적 화살촉', desc: '연백의 화살촉.', price: 720 },
    bm_hangzhou: { name: '백사 독니', desc: '백사정의 독니.', price: 820 },
    bm_ningbo: { name: '흑곰 발톱', desc: '철웅의 검은 발톱.', price: 940 },
    bm_quanzhou: { name: '흑염 정수', desc: '검은 불꽃이 담긴 정수.', price: 1100 },
    bm_guangzhou: { name: '해신의 인장 파편', desc: '남해용왕이 남긴 인장의 파편.', price: 1500 }
  };

  /* ---------------- 장비 ---------------- */
  DS.SLOTS = [
    { id: 'weapon', name: '무기' }, { id: 'helmet', name: '투구' }, { id: 'armor', name: '갑옷' },
    { id: 'gloves', name: '장갑' }, { id: 'boots', name: '신발' }, { id: 'accessory', name: '장신구' }
  ];
  const EQ = [
    // 무기 (상점)
    ['w_wood', '목검', 'weapon', 1, 60, { atk: 4 }, '수련용 목검.'],
    ['w_dagger', '단검', 'weapon', 1, 150, { atk: 6, agi: 2 }, '빠르게 휘두르는 짧은 칼.'],
    ['w_spear', '장창', 'weapon', 1, 280, { atk: 9, str: 2 }, '긴 창. 사거리가 조금 길다.'],
    ['w_bow', '각궁', 'weapon', 1, 300, { atk: 8, agi: 3 }, '조선의 각궁.'],
    ['w_staff', '법봉', 'weapon', 1, 320, { atk: 6, int: 4 }, '마력을 다스리는 지팡이.'],
    ['w_katana', '일본도', 'weapon', 2, 760, { atk: 22, agi: 4 }, '날이 잘 선 일본도.'],
    ['w_longbow', '화궁', 'weapon', 2, 800, { atk: 26, agi: 6 }, '긴 사거리의 강궁.'],
    ['w_amulet', '음양법봉', 'weapon', 2, 820, { atk: 20, int: 10 }, '음양의 기운이 깃든 법봉.'],
    ['w_glaive', '청룡언월도', 'weapon', 3, 1900, { atk: 48, str: 10 }, '중국의 장병기.'],
    ['w_crossbow', '연노', 'weapon', 3, 1950, { atk: 50, agi: 10 }, '연달아 쏘는 쇠뇌.'],
    ['w_talisman', '도사법검', 'weapon', 3, 2000, { atk: 46, int: 16 }, '부적을 새긴 법검.'],
    // 무기 (보스)
    ['w_ironmace', '산적의 철퇴', 'weapon', 2, 520, { atk: 16, str: 4 }, '흑풍대왕이 쓰던 철퇴.'],
    ['w_spiritstaff', '을밀의 혼령 지팡이', 'weapon', 2, 640, { atk: 20, int: 10 }, '푸른 기운이 감도는 지팡이.'],
    ['w_tigerspear', '백호의 창', 'weapon', 2, 820, { atk: 24, str: 6, agi: 2 }, '백호의 이빨을 박은 창.'],
    ['w_twinblades', '해랑의 쌍도', 'weapon', 3, 1100, { atk: 28, agi: 6 }, '왜구 대장의 두 자루 칼.'],
    ['w_firehorn', '화염귀의 뿔창', 'weapon', 3, 1350, { atk: 34, str: 8 }, '뿔 끝에 불씨가 남아 있다.'],
    ['w_crabaxe', '철갑게의 집게도끼', 'weapon', 3, 1650, { atk: 42, str: 10, def: 4 }, '집게로 벼려낸 무거운 도끼.'],
    ['w_sasaki', '검귀의 명도', 'weapon', 4, 2200, { atk: 52, agi: 10 }, '한쪽 눈의 검객이 쓰던 명도.'],
    ['w_silversword', '은룡의 비늘검', 'weapon', 4, 2700, { atk: 62, int: 10, agi: 6 }, '은빛 비늘을 벼린 검.'],
    ['w_shadowdagger', '그림자 단검', 'weapon', 4, 3300, { atk: 72, agi: 14 }, '그림자처럼 빠른 단검.'],
    ['w_oniblade', '오니마루의 대도', 'weapon', 4, 4100, { atk: 86, str: 14 }, '대장군의 무거운 대도.'],
    ['w_dragonspear', '창룡의 창', 'weapon', 5, 5200, { atk: 98, str: 18 }, '푸른 물결이 감도는 창.'],
    ['w_bow2', '연백의 장궁', 'weapon', 5, 6000, { atk: 108, agi: 20 }, '수로를 지배하던 장궁.'],
    ['w_serpentchain', '백사정의 은사슬', 'weapon', 5, 6800, { atk: 116, int: 24 }, '은빛 뱀처럼 휘어지는 사슬.'],
    ['w_bearaxe', '철웅의 철갑도끼', 'weapon', 5, 7600, { atk: 128, str: 24, def: 10 }, '흑곰의 힘이 담긴 도끼.'],
    ['w_flamestaff', '흑염의 지팡이', 'weapon', 5, 8800, { atk: 140, int: 32 }, '검은 불꽃이 타오르는 지팡이.'],
    ['w_trident', '남해용왕의 삼지창', 'weapon', 5, 12000, { atk: 165, str: 28, int: 20 }, '바다의 신이 쓰던 삼지창.'],
    // 갑옷
    ['a_cloth', '무명 갑옷', 'armor', 1, 70, { def: 3, hp: 10 }, '무명으로 지은 간편한 옷.'],
    ['a_leather', '가죽 갑옷', 'armor', 1, 190, { def: 6, hp: 20 }, '무두질한 가죽 갑옷.'],
    ['a_lamellar', '찰갑', 'armor', 1, 440, { def: 10, hp: 40 }, '쇠조각을 엮은 찰갑.'],
    ['a_cleong', '청린의 비늘갑옷', 'armor', 2, 800, { def: 14, hp: 60, int: 6 }, '이무기의 비늘로 만든 갑옷.'],
    ['a_spiritrobe', '을밀의 혼령옷', 'armor', 2, 700, { def: 16, hp: 50, mp: 30 }, '푸른 혼이 감도는 옷.'],
    ['a_firehide', '불소 가죽갑옷', 'armor', 3, 1350, { def: 20, hp: 90 }, '불에 그을린 듯 붉은 가죽옷.'],
    ['a_do', '일본 도구', 'armor', 2, 1100, { def: 18, hp: 70 }, '일본 무사의 판금 갑옷.'],
    ['a_silverarmor', '은룡의 비늘갑', 'armor', 4, 2900, { def: 26, hp: 100, mp: 20 }, '은빛 비늘을 이은 갑옷.'],
    ['a_mingguang', '명광갑', 'armor', 3, 2900, { def: 30, hp: 120 }, '빛나는 중국의 중갑.'],
    ['a_ironbear', '철웅의 철갑', 'armor', 5, 7800, { def: 40, hp: 180 }, '흑곰의 가죽에 철판을 덧댄 갑옷.'],
    // 투구
    ['h_cloth', '천 투구', 'helmet', 1, 40, { def: 1 }, '무명으로 감은 머리싸개.'],
    ['h_iron', '철 투구', 'helmet', 1, 130, { def: 3, hp: 10 }, '두정을 박은 철 투구.'],
    ['h_tiger', '백호 가죽투구', 'helmet', 2, 700, { def: 8, hp: 30, agi: 4 }, '백호의 가죽으로 만든 투구.'],
    ['h_oni', '오니 가면', 'helmet', 4, 2300, { atk: 6, def: 8 }, '붉은 오니의 가면.'],
    ['h_dragon', '해룡 비늘투구', 'helmet', 5, 3300, { def: 14, hp: 50 }, '해룡의 비늘을 두른 투구.'],
    // 장갑
    ['g_cloth', '무명 장갑', 'gloves', 1, 40, { agi: 1 }, '손을 감싸는 무명 장갑.'],
    ['g_leather', '가죽 장갑', 'gloves', 1, 130, { agi: 3, def: 1 }, '유연한 가죽 장갑.'],
    ['g_iron', '쇠 장갑', 'gloves', 2, 420, { str: 3, def: 3 }, '묵직한 쇠 장갑.'],
    ['g_crab', '철갑게의 집게장갑', 'gloves', 3, 1750, { str: 8, def: 6 }, '집게를 깎아 만든 장갑.'],
    // 신발
    ['b_straw', '짚신', 'boots', 1, 30, { agi: 1 }, '가벼운 짚신.'],
    ['b_leather', '가죽 신발', 'boots', 1, 110, { agi: 3 }, '튼튼한 가죽 신발.'],
    ['b_wind', '신풍화', 'boots', 2, 700, { agi: 8 }, '바람처럼 가벼운 신발.'],
    ['b_shadow', '그림자 신발', 'boots', 4, 2300, { agi: 12, def: 2 }, '소리 없이 걷는 신발.'],
    // 장신구
    ['ac_knot', '옥 노리개', 'accessory', 1, 160, { int: 2 }, '푸른 옥 노리개.'],
    ['ac_beads', '염주', 'accessory', 1, 230, { mp: 15 }, '마력을 안정시키는 염주.'],
    ['ac_gold', '금팔찌', 'accessory', 3, 950, { str: 4 }, '묵직한 금팔찌.'],
    ['ac_blade', '검귀의 훈장', 'accessory', 4, 2100, { atk: 10, agi: 4 }, '검귀가 인정한 자에게 주는 훈장.'],
    ['ac_serpent', '백사 독니 목걸이', 'accessory', 5, 4300, { int: 10, atk: 8 }, '백사정의 독니를 꿴 목걸이.'],
    ['ac_flame', '흑염정수', 'accessory', 5, 5400, { int: 16 }, '검은 불꽃이 잠든 정수.'],
    ['ac_seal', '해신의 인장', 'accessory', 5, 9000, { atk: 12, def: 12, hp: 80, mp: 40, str: 10, agi: 10, vit: 10, int: 10 }, '남해를 다스리는 자의 인장.']
  ];
  DS.EQUIPS = EQ.map(e => ({ id: e[0], name: e[1], slot: e[2], tier: e[3], price: e[4], stats: e[5], desc: e[6] }));
  DS.EQUIP = {}; DS.EQUIPS.forEach(e => DS.EQUIP[e.id] = e);

  DS.SHOPS = {
    weapon: {
      joseon: ['w_wood', 'w_dagger', 'w_spear', 'w_bow', 'w_staff'],
      japan: ['w_katana', 'w_longbow', 'w_amulet'],
      china: ['w_glaive', 'w_crossbow', 'w_talisman']
    },
    armor: {
      joseon: ['a_cloth', 'a_leather', 'a_lamellar', 'h_cloth', 'h_iron', 'g_cloth', 'g_leather', 'b_straw', 'b_leather', 'ac_knot', 'ac_beads'],
      japan: ['a_do', 'h_iron', 'g_iron', 'b_wind', 'ac_beads'],
      china: ['a_mingguang', 'h_iron', 'g_iron', 'b_wind', 'ac_gold']
    }
  };

  /* ---------------- 소모품 ---------------- */
  DS.POTIONS = {
    p_heal_s: { id: 'p_heal_s', name: '회복약', price: 60, kind: 'hp', value: 100, desc: '체력을 100 회복한다.' },
    p_heal_m: { id: 'p_heal_m', name: '고급 회복약', price: 170, kind: 'hp', value: 280, desc: '체력을 280 회복한다.' },
    p_heal_l: { id: 'p_heal_l', name: '만능 회복약', price: 420, kind: 'hp', value: 700, desc: '체력을 700 회복한다.' },
    p_mp: { id: 'p_mp', name: '마력약', price: 90, kind: 'mp', value: 60, desc: '마력을 60 회복한다.' },
    p_revive: { id: 'p_revive', name: '부활초', price: 520, kind: 'revive', value: 0.5, desc: '쓰러진 아군 한 명을 체력 50%로 되살린다.' }
  };

  /* ---------------- 스킬 ---------------- */
  DS.SKILLS = {
    // 창병
    spear_thrust: { id: 'spear_thrust', name: '관통 찌르기', mp: 12, cd: 5, range: 78, kind: 'strike', power: 2.2, desc: '대상 하나에게 2.2배 피해.' },
    spear_whirl: { id: 'spear_whirl', name: '회전창', mp: 20, cd: 8, range: 86, kind: 'aoe_self', power: 1.5, radius: 88, desc: '주변 적에게 1.5배 피해.' },
    dragon_charge: { id: 'dragon_charge', name: '창룡 돌격', mp: 30, cd: 10, range: 150, kind: 'dash_aoe', power: 2.4, radius: 70, desc: '적진으로 돌진해 주변에 2.4배 피해.' },
    // 궁병
    arrow_shot: { id: 'arrow_shot', name: '강한 한 발', mp: 10, cd: 4, range: 250, kind: 'strike', power: 1.9, desc: '먼 적 하나에게 1.9배 피해.' },
    arrow_pierce: { id: 'arrow_pierce', name: '관통 화살', mp: 18, cd: 6, range: 260, kind: 'line', power: 1.5, desc: '일직선의 적들에게 1.5배 피해.' },
    arrow_fire: { id: 'arrow_fire', name: '화공 화살', mp: 28, cd: 9, range: 250, kind: 'aoe_target', power: 1.7, radius: 78, desc: '대상 주변에 불을 질러 1.7배 피해.' },
    // 술사
    bolt: { id: 'bolt', name: '번개술', mp: 12, cd: 4, range: 220, kind: 'strike', magic: true, power: 2.0, desc: '적 하나에게 마법 피해 2.0배.' },
    ice_storm: { id: 'ice_storm', name: '빙결 폭풍', mp: 24, cd: 9, range: 220, kind: 'aoe_target', magic: true, power: 1.5, radius: 100, slow: 2.5, desc: '주변을 얼려 1.5배 피해와 둔화.' },
    thunder_judge: { id: 'thunder_judge', name: '천둥 심판', mp: 40, cd: 12, range: 230, kind: 'aoe_target', magic: true, power: 2.4, radius: 92, desc: '벼락을 내려 2.4배 마법 피해.' },
    // 의사
    heal_hand: { id: 'heal_hand', name: '치유의 손', mp: 14, cd: 5, range: 190, kind: 'heal', power: 0.28, flat: 40, desc: '아군 하나의 체력을 회복.' },
    purify: { id: 'purify', name: '정화의 빛', mp: 26, cd: 8, range: 190, kind: 'heal_aoe', power: 0.16, flat: 24, radius: 130, desc: '주변 아군 모두를 회복.' },
    revive: { id: 'revive', name: '소생', mp: 45, cd: 20, range: 220, kind: 'revive', power: 0.45, desc: '쓰러진 아군 하나를 되살린다.' },
    // 방패병
    shield_bash: { id: 'shield_bash', name: '방패 강타', mp: 12, cd: 5, range: 70, kind: 'strike', power: 1.7, stun: 1.2, desc: '1.7배 피해와 1.2초 기절.' },
    iron_wall: { id: 'iron_wall', name: '철벽 방어', mp: 20, cd: 12, range: 0, kind: 'buff_self', power: 0, radius: 110, buff: { def: 0.5 }, dur: 8, desc: '자신과 주변 아군 방어 +50%.' },
    taunt_roar: { id: 'taunt_roar', name: '도발의 함성', mp: 24, cd: 14, range: 0, kind: 'taunt', power: 0.8, radius: 130, buff: { def: 0.3 }, dur: 6, desc: '주변 적을 도발하고 방어를 올린다.' },
    // 선비
    encourage: { id: 'encourage', name: '격려', mp: 18, cd: 12, range: 0, kind: 'buff_party', buff: { atk: 0.25 }, dur: 10, power: 0, desc: '모든 아군 공격 +25%.' },
    stratagem: { id: 'stratagem', name: '계략', mp: 22, cd: 14, range: 230, kind: 'debuff_enemy', debuff: { atk: -0.2, def: -0.2 }, dur: 8, power: 0, desc: '적 전체 공격·방어 -20%.' },
    eight_gates: { id: 'eight_gates', name: '팔진도', mp: 34, cd: 16, range: 200, kind: 'aoe_target', power: 1.2, radius: 115, root: 2.0, desc: '1.2배 피해와 2초 속박.' },
    // 영술사
    summon_spirit: { id: 'summon_spirit', name: '영체 소환', mp: 24, cd: 14, range: 120, kind: 'summon', power: 0.6, dur: 16, desc: '16초간 함께 싸우는 영체를 소환.' },
    flame_spirit: { id: 'flame_spirit', name: '폭염령', mp: 34, cd: 16, range: 220, kind: 'summon_aoe', power: 0.9, radius: 80, dur: 14, desc: '폭발하는 폭염령을 소환.' },
    divine_beast: { id: 'divine_beast', name: '신수 강림', mp: 50, cd: 25, range: 140, kind: 'summon', power: 1.3, dur: 24, desc: '24초간 강력한 신수를 소환.' },
    // 짐꾼
    porter_throw: { id: 'porter_throw', name: '짐 던지기', mp: 10, cd: 5, range: 130, kind: 'strike', power: 1.5, desc: '짐을 던져 1.5배 피해.' },
    porter_smash: { id: 'porter_smash', name: '호위 강타', mp: 18, cd: 7, range: 76, kind: 'strike', power: 2.0, desc: '2.0배 피해.' },
    porter_guard: { id: 'porter_guard', name: '상단 호위', mp: 26, cd: 14, range: 0, kind: 'buff_self', buff: { def: 0.4, atk: 0.2 }, dur: 8, radius: 120, power: 0, desc: '주변 아군 사기 진작.' },
    // 주인공
    hero_guard: { id: 'hero_guard', name: '호신강기', mp: 20, cd: 12, range: 0, kind: 'buff_self', buff: { def: 0.6 }, dur: 7, radius: 100, power: 0, desc: '자신과 주변 아군 방어 +60%.' },
    hero_warcry: { id: 'hero_warcry', name: '결전의 함성', mp: 26, cd: 16, range: 0, kind: 'buff_party', buff: { atk: 0.25 }, dur: 9, power: 0, desc: '모든 아군 공격 +25%.' },
    hero_cleave: { id: 'hero_cleave', name: '일격', mp: 14, cd: 5, range: 80, kind: 'strike', power: 2.5, desc: '적 하나에게 2.5배 피해.' },
    hero_whirl: { id: 'hero_whirl', name: '회전 베기', mp: 24, cd: 8, range: 0, kind: 'aoe_self', power: 1.6, radius: 95, desc: '주변 적에게 1.6배 피해.' },
    hero_coin: { id: 'hero_coin', name: '금화 세례', mp: 14, cd: 5, range: 200, kind: 'strike', power: 1.8, desc: '엽전을 던져 1.8배 피해.' },
    hero_bribe: { id: 'hero_bribe', name: '매수', mp: 28, cd: 14, range: 200, kind: 'strike', power: 1.0, stun: 2.0, desc: '적 하나를 2초 기절시킨다.' },
    hero_fire: { id: 'hero_fire', name: '화염술', mp: 16, cd: 5, range: 220, kind: 'aoe_target', magic: true, power: 1.8, radius: 80, desc: '대상 주변에 1.8배 마법 피해.' },
    hero_lightning: { id: 'hero_lightning', name: '뇌격', mp: 22, cd: 7, range: 230, kind: 'strike', magic: true, power: 2.6, desc: '적 하나에게 2.6배 마법 피해.' }
  };
  // 스킬 kind별 기본 사거리 보정: buff_self/taunt/buff_party/debuff_enemy 는 자기중심
  for (const k in DS.SKILLS) { const s = DS.SKILLS[k]; if (s.range == null) s.range = 0; }

  /* ---------------- 주인공 직업 ---------------- */
  DS.HERO_CLASSES = {
    leader: { id: 'leader', name: '상단주', portrait: 'img/hero_leader.jpg', desc: '균형 잡힌 상단의 수장. 방어와 지휘에 능하다.', base: { str: 8, agi: 7, vit: 9, int: 7 }, skills: ['hero_guard', 'hero_warcry'], atkKind: 'melee' },
    warrior: { id: 'warrior', name: '무인', portrait: 'img/hero_warrior.jpg', desc: '앞장서서 싸우는 무인 출신. 힘과 생명이 뛰어나다.', base: { str: 12, agi: 8, vit: 10, int: 4 }, skills: ['hero_cleave', 'hero_whirl'], atkKind: 'melee' },
    merchant: { id: 'merchant', name: '상인', portrait: 'img/hero_merchant.jpg', desc: '주머니 사정에 밝은 상인. 거래 이익이 5% 늘어난다.', base: { str: 6, agi: 8, vit: 8, int: 8 }, skills: ['hero_coin', 'hero_bribe'], atkKind: 'ranged', tradeBonus: 0.05 },
    scholar: { id: 'scholar', name: '지략가', portrait: 'img/hero_scholar.jpg', desc: '책략과 술법에 통달한 책사. 지력이 높다.', base: { str: 5, agi: 6, vit: 7, int: 12 }, skills: ['hero_fire', 'hero_lightning'], atkKind: 'magic' }
  };

  /* ---------------- 용병 직업 8종 ---------------- */
  const MC = {
    spear: {
      id: 'spear', name: '창병', role: '근접', portrait: 'img/merc_spear.jpg', cost: 120, color: '#4f7d63', weightBonus: 0, atkKind: 'melee',
      desc: '창을 든 근접 전사. 단단한 편이며 관통 공격에 능하다.',
      tiers: [
        { name: '창병', hp: 130, hpG: 20, mp: 30, mpG: 2, atk: 15, atkG: 2.8, def: 7, defG: 1.1, range: 40, aspd: 0.9, move: 108, skill: 'spear_thrust' },
        { name: '장창병', hp: 230, hpG: 30, mp: 45, mpG: 3, atk: 28, atkG: 4.2, def: 13, defG: 1.6, range: 46, aspd: 0.95, move: 112, skill: 'spear_whirl' },
        { name: '창룡대장', hp: 380, hpG: 42, mp: 60, mpG: 4, atk: 46, atkG: 5.8, def: 23, defG: 2.3, range: 50, aspd: 1.0, move: 116, skill: 'dragon_charge' }
      ],
      promote: [{ lv: 10, gold: 600, mats: { bm_uiju: 1, m_ore: 3 } }, { lv: 22, gold: 2600, mats: { bm_tsushima: 1, bm_ningbo: 1 } }]
    },
    archer: {
      id: 'archer', name: '궁병', role: '원거리', portrait: 'img/merc_archer.jpg', cost: 130, color: '#4e7294', weightBonus: 0, atkKind: 'ranged',
      desc: '활을 쏘는 원거리 공격수. 사거리가 길지만 몸이 약하다.',
      tiers: [
        { name: '궁병', hp: 88, hpG: 14, mp: 35, mpG: 3, atk: 16, atkG: 2.8, def: 4, defG: 0.7, range: 230, aspd: 1.0, move: 110, skill: 'arrow_shot' },
        { name: '신궁병', hp: 160, hpG: 22, mp: 50, mpG: 4, atk: 30, atkG: 4.2, def: 8, defG: 1.0, range: 250, aspd: 1.05, move: 112, skill: 'arrow_pierce' },
        { name: '천하신궁', hp: 270, hpG: 32, mp: 70, mpG: 5, atk: 48, atkG: 5.8, def: 14, defG: 1.4, range: 270, aspd: 1.1, move: 116, skill: 'arrow_fire' }
      ],
      promote: [{ lv: 10, gold: 650, mats: { bm_busanpo: 1, m_leather: 3 } }, { lv: 22, gold: 2800, mats: { bm_hakata: 1, bm_suzhou: 1 } }]
    },
    mage: {
      id: 'mage', name: '술사', role: '마법', portrait: 'img/merc_mage.jpg', cost: 160, color: '#6f5fa8', weightBonus: 0, atkKind: 'magic',
      desc: '번개와 얼음으로 적을 노리는 마법 공격수. 방어력을 절반 무시한다.',
      tiers: [
        { name: '술사', hp: 82, hpG: 12, mp: 70, mpG: 6, atk: 18, atkG: 3.2, def: 4, defG: 0.6, range: 210, aspd: 0.78, move: 104, skill: 'bolt' },
        { name: '법사', hp: 150, hpG: 20, mp: 110, mpG: 9, atk: 32, atkG: 4.6, def: 8, defG: 0.9, range: 228, aspd: 0.82, move: 106, skill: 'ice_storm' },
        { name: '대현인', hp: 255, hpG: 30, mp: 170, mpG: 12, atk: 51, atkG: 6.4, def: 14, defG: 1.3, range: 244, aspd: 0.86, move: 110, skill: 'thunder_judge' }
      ],
      promote: [{ lv: 10, gold: 700, mats: { bm_jemulpo: 1, m_herb: 3 } }, { lv: 22, gold: 3000, mats: { bm_nagasaki: 1, bm_quanzhou: 1 } }]
    },
    healer: {
      id: 'healer', name: '의사', role: '치유', portrait: 'img/merc_healer.jpg', cost: 150, color: '#4f8b74', weightBonus: 0, atkKind: 'magic',
      desc: '아군을 치유하는 지원가. 전투 지속력을 책임진다.',
      tiers: [
        { name: '의사', hp: 92, hpG: 14, mp: 80, mpG: 7, atk: 11, atkG: 1.6, def: 5, defG: 0.8, range: 185, aspd: 0.8, move: 106, skill: 'heal_hand' },
        { name: '명의', hp: 170, hpG: 22, mp: 125, mpG: 10, atk: 20, atkG: 2.4, def: 10, defG: 1.1, range: 200, aspd: 0.84, move: 108, skill: 'purify' },
        { name: '신의', hp: 290, hpG: 34, mp: 190, mpG: 14, atk: 30, atkG: 3.2, def: 17, defG: 1.5, range: 215, aspd: 0.88, move: 112, skill: 'revive' }
      ],
      promote: [{ lv: 10, gold: 650, mats: { bm_pyongyang: 1, m_herb: 3 } }, { lv: 22, gold: 2900, mats: { bm_sakai: 1, bm_hangzhou: 1 } }]
    },
    shield: {
      id: 'shield', name: '방패병', role: '방어', portrait: 'img/merc_shield.jpg', cost: 140, color: '#7c6a4c', weightBonus: 0, atkKind: 'melee',
      desc: '큰 방패로 앞을 막는 방어형. 적의 시선을 끌고 아군을 지킨다.',
      tiers: [
        { name: '방패병', hp: 180, hpG: 26, mp: 30, mpG: 2, atk: 12, atkG: 1.9, def: 11, defG: 1.5, range: 36, aspd: 0.8, move: 100, skill: 'shield_bash' },
        { name: '철벽병', hp: 320, hpG: 40, mp: 45, mpG: 3, atk: 22, atkG: 2.9, def: 22, defG: 2.2, range: 38, aspd: 0.84, move: 102, skill: 'iron_wall' },
        { name: '불괴장수', hp: 520, hpG: 56, mp: 60, mpG: 4, atk: 36, atkG: 4.0, def: 38, defG: 3.1, range: 42, aspd: 0.88, move: 106, skill: 'taunt_roar' }
      ],
      promote: [{ lv: 10, gold: 600, mats: { bm_hanyang: 1, m_ore: 3 } }, { lv: 22, gold: 2600, mats: { bm_jeju: 1, bm_dengzhou: 1 } }]
    },
    scholar: {
      id: 'scholar', name: '선비', role: '보조', portrait: 'img/merc_scholar.jpg', cost: 170, color: '#8b8b6b', weightBonus: 0, atkKind: 'magic',
      desc: '계략으로 아군을 돕고 적을 약화시키는 보조형.',
      tiers: [
        { name: '선비', hp: 86, hpG: 13, mp: 75, mpG: 7, atk: 12, atkG: 1.8, def: 4, defG: 0.7, range: 195, aspd: 0.82, move: 106, skill: 'encourage' },
        { name: '책사', hp: 158, hpG: 21, mp: 118, mpG: 10, atk: 22, atkG: 2.8, def: 8, defG: 1.0, range: 212, aspd: 0.86, move: 108, skill: 'stratagem' },
        { name: '팔진군사', hp: 268, hpG: 32, mp: 180, mpG: 14, atk: 34, atkG: 3.8, def: 14, defG: 1.4, range: 228, aspd: 0.9, move: 112, skill: 'eight_gates' }
      ],
      promote: [{ lv: 10, gold: 700, mats: { bm_jemulpo: 1, m_cloth: 3 } }, { lv: 22, gold: 3000, mats: { bm_edo: 1, bm_suzhou: 1 } }]
    },
    summoner: {
      id: 'summoner', name: '영술사', role: '소환', portrait: 'img/merc_summoner.jpg', cost: 190, color: '#7b4f9a', weightBonus: 0, atkKind: 'magic',
      desc: '영체를 불러 함께 싸우는 소환형. 화력과 몸빵을 동시에 얻는다.',
      tiers: [
        { name: '영술사', hp: 85, hpG: 13, mp: 85, mpG: 8, atk: 15, atkG: 2.4, def: 4, defG: 0.7, range: 200, aspd: 0.8, move: 106, skill: 'summon_spirit' },
        { name: '환술사', hp: 155, hpG: 21, mp: 130, mpG: 11, atk: 28, atkG: 3.6, def: 8, defG: 1.0, range: 216, aspd: 0.84, move: 108, skill: 'flame_spirit' },
        { name: '선인', hp: 265, hpG: 32, mp: 200, mpG: 15, atk: 44, atkG: 5.0, def: 14, defG: 1.4, range: 232, aspd: 0.88, move: 112, skill: 'divine_beast' }
      ],
      promote: [{ lv: 10, gold: 740, mats: { bm_jeju: 1, m_herb: 3 } }, { lv: 22, gold: 3200, mats: { bm_edo: 1, bm_quanzhou: 1 } }]
    },
    porter: {
      id: 'porter', name: '짐꾼', role: '운송', portrait: 'img/merc_porter.jpg', cost: 90, color: '#8a6a45', weightBonus: 20, atkKind: 'melee',
      desc: '상단의 짐을 나르는 운송형. 고용하면 운송 한도가 20 늘어난다.',
      tiers: [
        { name: '짐꾼', hp: 145, hpG: 21, mp: 25, mpG: 2, atk: 12, atkG: 1.9, def: 6, defG: 1.0, range: 42, aspd: 0.82, move: 100, skill: 'porter_throw' },
        { name: '운송대장', hp: 260, hpG: 34, mp: 40, mpG: 3, atk: 23, atkG: 3.0, def: 13, defG: 1.6, range: 44, aspd: 0.86, move: 104, skill: 'porter_smash' },
        { name: '상단호위', hp: 420, hpG: 46, mp: 55, mpG: 4, atk: 38, atkG: 4.2, def: 24, defG: 2.2, range: 48, aspd: 0.9, move: 108, skill: 'porter_guard' }
      ],
      promote: [{ lv: 10, gold: 450, mats: { m_lumber: 3, m_cloth: 2 } }, { lv: 22, gold: 2200, mats: { bm_sakai: 1, bm_ningbo: 1 } }],
      weightTiers: [20, 35, 55]
    }
  };
  DS.MERC_CLASSES = MC;
  DS.MERC_CLASS_LIST = Object.values(MC);
  DS.MERC_NAMES = ['돌쇠', '매화', '쇠돌', '아리', '대호', '순이', '만수', '금순', '덕배', '연화', '칠성', '복동', '구슬', '태산', '학수', '다래', '한결', '보리', '상철', '미르'];

  /* ---------------- 생산시설 ---------------- */
  DS.FACILITY_TYPES = {
    f_ginseng: { name: '인삼밭', good: 'ginseng', interval: 42, cap: 4, desc: '인삼을 재배한다.' },
    f_hanji: { name: '한지공방', good: 'hanji', interval: 38, cap: 4, desc: '한지를 뜬다.' },
    f_kiln: { name: '도요지', good: 'celadon', interval: 45, cap: 4, desc: '청자를 구워낸다.' },
    f_farm: { name: '농장', good: 'grain', interval: 30, cap: 5, desc: '곡물을 수확한다.' },
    f_herb: { name: '약초밭', good: 'herb', interval: 38, cap: 4, desc: '약초를 기른다.' },
    f_loom: { name: '직조공방', good: 'silk', interval: 42, cap: 4, desc: '명주를 짠다.' },
    f_silk: { name: '비단직조', good: 'brocade', interval: 46, cap: 3, desc: '비단을 짠다.' },
    f_tea: { name: '보이차밭', good: 'puer', interval: 42, cap: 4, desc: '보이차 잎을 딴다.' },
    f_porcelain: { name: '백자요', good: 'whiteware', interval: 45, cap: 4, desc: '백자를 굽는다.' },
    f_spice: { name: '향료밭', good: 'spice', interval: 48, cap: 3, desc: '향료 식물을 기른다.' },
    f_book: { name: '서적방', good: 'books', interval: 40, cap: 4, desc: '서적을 인쇄한다.' },
    f_silver: { name: '은광', good: 'silver', interval: 50, cap: 3, desc: '은괴를 캐낸다.' },
    f_lacquer: { name: '칠기공방', good: 'lacquer', interval: 42, cap: 4, desc: '칠기를 만든다.' },
    f_sulfur: { name: '유황광산', good: 'sulfur', interval: 44, cap: 4, desc: '유황을 캐낸다.' },
    f_lumber: { name: '편백벌목장', good: 'hinoki', interval: 36, cap: 4, desc: '편백 목재를 벤다.' },
    f_forge: { name: '도검공방', good: 'steel', interval: 46, cap: 3, desc: '도검 강재를 단련한다.' }
  };
  DS.facilityCost = function (typeId) { const f = DS.FACILITY_TYPES[typeId]; return Math.round((500 + DS.GOOD[f.good].base * 5) / 50) * 50; };
  DS.facilityUpgradeCost = function (lv) { return 600 * lv; };

  /* ---------------- 퀘스트 ---------------- */
  DS.QUESTS = [
    { id: 'm1', type: 'main', title: '첫 교역', desc: '시장에서 물품을 1개 이상 판매하라.', goal: { type: 'soldTotal', n: 1 }, reward: { gold: 150, exp: 70 } },
    { id: 'm2', type: 'main', title: '제물포 항구', desc: '서해의 포구 제물포를 방문하라.', goal: { type: 'visit', value: 'jemulpo', n: 1 }, reward: { gold: 220, exp: 90, potions: { p_heal_s: 2 } } },
    { id: 'm3', type: 'main', title: '북악의 산군', desc: '한양 보스 흑풍대왕을 토벌하라.', goal: { type: 'boss', value: 'b_hanyang', n: 1 }, reward: { gold: 400, exp: 160, fame: 5 } },
    { id: 'm4', type: 'main', title: '대동강을 건너', desc: '평양 보스 을밀을 토벌하라.', goal: { type: 'boss', value: 'b_pyongyang', n: 1 }, reward: { gold: 560, exp: 240, fame: 6 } },
    { id: 'm5', type: 'main', title: '압록의 백호', desc: '의주 보스 백호장군을 토벌하라.', goal: { type: 'boss', value: 'b_uiju', n: 1 }, reward: { gold: 760, exp: 320, fame: 8 } },
    { id: 'm6', type: 'main', title: '해협을 건너', desc: '대마도와 하카타를 방문하라.', goal: { type: 'visitAll', value: ['tsushima', 'hakata'], n: 2 }, reward: { gold: 950, exp: 420, fame: 8 } },
    { id: 'm7', type: 'main', title: '규슈의 검귀', desc: '하카타 보스 사사키를 토벌하라.', goal: { type: 'boss', value: 'b_hakata', n: 1 }, reward: { gold: 1400, exp: 640, fame: 12 } },
    { id: 'm8', type: 'main', title: '에도의 대장군', desc: '에도 보스 오니마루를 토벌하라.', goal: { type: 'boss', value: 'b_edo', n: 1 }, reward: { gold: 2300, exp: 1100, fame: 18 } },
    { id: 'm9', type: 'main', title: '황해의 해룡', desc: '등주 보스 창룡을 토벌하라.', goal: { type: 'boss', value: 'b_dengzhou', n: 1 }, reward: { gold: 2900, exp: 1350, fame: 20 } },
    { id: 'm10', type: 'main', title: '서호의 백사', desc: '항주 보스 백사정을 토벌하라.', goal: { type: 'boss', value: 'b_hangzhou', n: 1 }, reward: { gold: 3800, exp: 1800, fame: 25 } },
    { id: 'm11', type: 'main', title: '남해의 해신', desc: '광주 보스 남해용왕을 토벌하라.', goal: { type: 'boss', value: 'b_guangzhou', n: 1 }, reward: { gold: 6500, exp: 3200, fame: 50 } },
    // 게시판 의뢰
    { id: 's1', type: 'sub', title: '토벌 의뢰: 한라의 불소', desc: '제주 보스 화염귀를 토벌하라.', goal: { type: 'boss', value: 'b_jeju', n: 1 }, reward: { gold: 900, exp: 350, fame: 5 } },
    { id: 's2', type: 'sub', title: '토벌 의뢰: 해협의 대왕게', desc: '대마도 보스 철갑게를 토벌하라.', goal: { type: 'boss', value: 'b_tsushima', n: 1 }, reward: { gold: 1200, exp: 480, fame: 6 } },
    { id: 's3', type: 'sub', title: '토벌 의뢰: 은광의 수호룡', desc: '나가사키 보스 은룡을 토벌하라.', goal: { type: 'boss', value: 'b_nagasaki', n: 1 }, reward: { gold: 1700, exp: 660, fame: 8 } },
    { id: 's4', type: 'sub', title: '토벌 의뢰: 닝보의 흑곰', desc: '영파 보스 철웅을 토벌하라.', goal: { type: 'boss', value: 'b_ningbo', n: 1 }, reward: { gold: 3200, exp: 1200, fame: 12 } },
    { id: 's5', type: 'sub', title: '토벌 의뢰: 해상의 흑염', desc: '천주 보스 흑염을 토벌하라.', goal: { type: 'boss', value: 'b_quanzhou', n: 1 }, reward: { gold: 4000, exp: 1500, fame: 14 } },
    { id: 't1', type: 'trade', title: '인삼 장사', desc: '인삼을 5개 판매하라.', goal: { type: 'soldGood', value: 'ginseng', n: 5 }, reward: { gold: 350, exp: 120 } },
    { id: 't2', type: 'trade', title: '한지 장사', desc: '한지를 5개 판매하라.', goal: { type: 'soldGood', value: 'hanji', n: 5 }, reward: { gold: 300, exp: 100 } },
    { id: 't3', type: 'trade', title: '비단 장사', desc: '비단을 3개 판매하라.', goal: { type: 'soldGood', value: 'brocade', n: 3 }, reward: { gold: 600, exp: 200 } },
    { id: 't4', type: 'trade', title: '무역 순이익 2,000전', desc: '무역 순이익이 2,000전을 넘어라.', goal: { type: 'netProfit', n: 2000 }, reward: { gold: 500, exp: 200 } },
    { id: 't5', type: 'trade', title: '무역 순이익 10,000전', desc: '무역 순이익이 10,000전을 넘어라.', goal: { type: 'netProfit', n: 10000 }, reward: { gold: 1600, exp: 600, fame: 6 } },
    { id: 't6', type: 'trade', title: '사람을 구하라', desc: '용병을 3명 고용하라.', goal: { type: 'hired', n: 3 }, reward: { gold: 350, exp: 120 } },
    { id: 't7', type: 'trade', title: '보스 사냥꾼', desc: '보스를 3곳 토벌하라.', goal: { type: 'bossKills', n: 3 }, reward: { gold: 800, exp: 300, fame: 6 } },
    { id: 't8', type: 'trade', title: '장수로 거듭나', desc: '용병 1명을 전직시켜라.', goal: { type: 'promotions', n: 1 }, reward: { gold: 700, exp: 300, fame: 5 } }
  ];
  DS.QUEST = {}; DS.QUESTS.forEach(q => DS.QUEST[q.id] = q);

  /* ---------------- 운송 수단 ---------------- */
  DS.VEHICLES = {
    horse: { name: '짐말', cost: 320, cap: 25, desc: '짐을 나르는 말. 운송 한도 +25.' },
    cart: { name: '상단 마차', cost: 950, cap: 60, desc: '네 바퀴 마차. 운송 한도 +60.' },
    ship: { name: '무역선', cost: 2600, cap: 120, desc: '바다를 건너는 무역선. 운송 한도 +120.' }
  };

  DS.BASE_CAPACITY = 40;

  /* ---------------- 유틸 ---------------- */
  DS.fmt = function (n) { return Math.round(n).toLocaleString('ko-KR'); };
  DS.clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  DS.dist = function (a, b) { return Math.hypot(a.x - b.x, a.y - b.y); };
  DS.routeLength = function (edge) {
    const A = DS.NODE[edge.a], B = DS.NODE[edge.b];
    if (edge.cx == null) return Math.hypot(A.x - B.x, A.y - B.y);
    // 2차 베지어 길이 근사
    const p0 = A, p1 = { x: edge.cx, y: edge.cy }, p2 = B; let len = 0, prev = p0;
    for (let i = 1; i <= 16; i++) { const t = i / 16, q = DS.bezier(p0, p1, p2, t); len += Math.hypot(q.x - prev.x, q.y - prev.y); prev = q; }
    return len;
  };
  DS.bezier = function (p0, p1, p2, t) {
    const u = 1 - t;
    return { x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y };
  };
  DS.edgePoint = function (edge, t, fromId) {
    let p0 = DS.NODE[edge.a], p2 = DS.NODE[edge.b];
    if (fromId === edge.b) { p0 = DS.NODE[edge.b]; p2 = DS.NODE[edge.a]; }
    const p1 = edge.cx == null ? { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 } : { x: edge.cx, y: edge.cy };
    return DS.bezier(p0, p1, p2, t);
  };
  DS.findPath = function (from, to) {
    if (from === to) return null;
    const q = [[from]], seen = new Set([from]);
    while (q.length) {
      const p = q.shift(), cur = p[p.length - 1];
      for (const nb of DS.neighbors(cur)) {
        if (seen.has(nb.id)) continue;
        const np = p.concat(nb.id);
        if (nb.id === to) {
          // edge 목록 구성
          const edges = [];
          for (let i = 0; i < np.length - 1; i++) {
            const e = DS.EDGES.find(e => (e.a === np[i] && e.b === np[i + 1]) || (e.a === np[i + 1] && e.b === np[i]));
            edges.push({ edge: e, from: np[i], to: np[i + 1] });
          }
          return edges;
        }
        seen.add(nb.id); q.push(np);
      }
    }
    return null;
  };
  DS.routeInfo = function (edge, fromId) {
    const len = DS.routeLength(edge);
    const li = Math.round(len * 0.8);
    const sea = edge.type === 'sea';
    return { li, minutes: Math.max(20, Math.round(li * 1.2)), cost: Math.max(8, Math.ceil(li * (sea ? 0.5 : 0.34))) };
  };
})();
