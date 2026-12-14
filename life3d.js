// 이야기 모드: 집에서 일어나 → (2일차부터) 아침 뉴스 → 차 타고 경기장 → 심판 → 밤에 운전해서 집 → 잠 → 다음 날.
// 집 안은 1인칭으로 걷고(WASD·마우스 끌기), 차는 뒤에서 따라가는 카메라로 운전한다(W 가속 · S 브레이크 · A/D 핸들).
// 3D 그리기는 경기 화면(view3d.js)과 같은 WebGL 렌더러를 빌려 쓴다.
'use strict';

// ---------- 이야기 진행 상태 (localStorage에 저장) ----------
const STORY = {
  on: false, day: 1, money: 5000, savings: 0, home: 0, car: 0, hunger: 80, thirst: 80, history: [], last: null, over: false, ledger: [], perks: {}, buff: {},
  ORDER: ['soccer', 'basketball', 'volleyball', 'badminton', 'tabletennis', 'baseball'],
  VENUE_KR: { soccer: '한빛 스타디움', basketball: '시티 아레나', volleyball: '푸른 체육관', badminton: '바람 셔틀 홀', tabletennis: '핑퐁 센터', baseball: '별빛 볼파크' },
  get VENUE() { const c = COUNTRIES[this.country || 'kr']; return c && c.venue ? c.venue : this.VENUE_KR; },
  // 지금 사는 집 등급: 한국은 부동산에서 산 집, 해외는 그 나라 집
  tier() { const c = COUNTRIES[this.country || 'kr']; return c && c.homeTier != null ? c.homeTier : (this.home || 0); },
  nation() { return COUNTRIES[this.country || 'kr'] || COUNTRIES.kr; },
  get NAME() { return this.name || '한결'; },
  sportOf(day) { return this.ORDER[(day - 1) % this.ORDER.length]; },
  save() { try { localStorage.setItem('refStory', JSON.stringify({ day: this.day, money: this.money, history: this.history.slice(-20), last: this.last, over: this.over, ledger: this.ledger, perks: this.perks, savings: this.savings, home: this.home, car: this.car, bestLap: this.bestLap || 0, country: this.country || 'kr', abroad: this.abroad || {}, hunger: this.hunger, thirst: this.thirst, name: this.name || '', rep: this.rep == null ? 50 : this.rep, fridge: this.fridge || [], apps: this.apps || {} })); } catch (e) { /* 저장 못 해도 진행 */ } },
  load() { try { const d = JSON.parse(localStorage.getItem('refStory') || 'null'); if (d && d.day) { Object.assign(this, d); if (!this.ledger) this.ledger = []; if (this.money == null) this.money = 5000; if (!this.perks) this.perks = {}; if (!this.savings) this.savings = 0; if (this.hunger == null) this.hunger = 80; if (this.thirst == null) this.thirst = 80; if (!this.home) this.home = 0; if (!this.car) this.car = 0; if (!this.country) this.country = 'kr'; if (!this.abroad) this.abroad = {}; this.buff = {}; return true; } } catch (e) { /* 무시 */ } return false; },
  hasSave() { try { const d = JSON.parse(localStorage.getItem('refStory') || 'null'); return d && d.day && !d.over ? d : null; } catch (e) { return null; } },
  reset() { this.name = ''; this.rep = 50; this.fridge = []; this.apps = {}; this.day = 1; this.money = 5000; this.history = []; this.last = null; this.over = false; this.ledger = []; this.perks = {}; this.buff = {}; this.savings = 0; this.home = 0; this.car = 0; this.country = 'kr'; this.abroad = {}; this.hunger = 80; this.thirst = 80; this.save(); },
  // 돈 들어오고 나가기 (단위: 만원). 그날 가계부에 적는다
  earn(label, amt) { amt = Math.round(amt * 100) / 100; if (!amt) return; this.money = Math.round((this.money + amt) * 100) / 100; this.ledger.push([label, amt]); },
  // 가게에서 산 물건 효과 (이야기 모드일 때만)
  // 배고프거나 목마르면(15 아래) 느려지고 판단도 흐려진다
  weak() { return this.on && (this.hunger < 15 || this.thirst < 15); },
  decideBonus() { const b = this.buff, p = this.perks; return this.on ? (p.coffeem ? 1 : 0) + (p.console ? 1 : 0) + (b.coffee ? 2 : 0) + (b.latte ? 1 : 0) + (b.bbq ? 1 : 0) + (b.steak ? 1 : 0) + (b.vitamin ? 1 : 0) + (p.watch ? 1 : 0) + (HOMES[this.tier()].dec || 0) - (this.weak() ? 2 : 0) : 0; },
  speedMul() { const b = this.buff, p = this.perks; return this.on ? (b.swim ? 1.05 : 1) * (p.massage ? 1.05 : 1) * (b.energy ? 1.3 : 1) * (b.gymday ? 1.2 : 1) * (b.fruit ? 1.1 : 1) * (b.pas ? 1.1 : 1) * (b.steak ? 1.1 : 1) * (p.shoes ? 1.15 : 1) * (p.gympass ? 1.1 : 1) * (HOMES[this.tier()].spd || 1) * (b.fresh ? 1.1 : 1) * (this.weak() ? 0.75 : 1) : 1; },
  hypeBonus() { return this.on ? (this.perks.bigtv ? 2 : 0) + (this.buff.cake ? 10 : 0) + (this.buff.uniform || this.perks.uniform ? 5 : 0) + (this.buff.scarf ? 5 : 0) + (this.buff.stick ? 3 : 0) + (this.perks.replica ? 3 : 0) + (HOMES[this.tier()].hype || 0) : 0; }
};

// 돈 표시: 1만원 아래는 원 단위로
function fmtMoney(m) {
  const sg = m < 0 ? '-' : '';
  let won = Math.round(Math.abs(m) * 10000); // 원 단위 정수
  if (!won) return '0원';
  const eok = Math.floor(won / 1e8); won -= eok * 1e8;
  const man = Math.floor(won / 1e4); won -= man * 1e4;
  const parts = [];
  if (eok) parts.push(eok.toLocaleString() + '억');
  if (man) parts.push(man.toLocaleString() + '만');
  if (won) parts.push(won.toLocaleString());
  return sg + parts.join(' ') + '원';
}

// 해외: 공항에서 그 나라 집을 사면 이사 갈 수 있다. 그 나라에서 심판을 보면 경기 수당이 pay배
// (나라 이름은 실제, 도시·팀·경기장 이름은 지어낸 것)
const COUNTRIES = {
  kr: { flag: '🇰🇷', name: '대한민국', city: '한빛시', pay: 1, live: 1, ticket: 0 },
  jp: { flag: '🇯🇵', name: '일본', city: '사쿠라시', pay: 2, live: 1.2, ticket: 40, price: 100000, homeTier: 1, homeName: '사쿠라시 2층 목조주택', wall: 0xf5efe6, roof: 0x1f2937,
    sky: ['#4a86d8', '#dbeafe'], ground: 0x5f9a4a, tints: [0xffffff, 0xe5e7eb, 0xf3f4f6, 0xd1d5db, 0xfef2f2, 0xe7e5e4],
    venue: { soccer: '사쿠라 스타디움', basketball: '미나토 아레나', volleyball: '아오바 체육관', badminton: '히카리 홀', tabletennis: '유키 탁구관', baseball: '사쿠라 돔' },
    teams: { soccer: ['사쿠라 FC', '미나토 유나이티드'], basketball: ['사쿠라 블로섬즈', '카와베 썬더스'], volleyball: ['사쿠라 스파이커즈', '아오바 VC'], badminton: ['사쿠라 셔틀', '히카리 BC'], tabletennis: ['사쿠라 TT', '유키 스핀'], baseball: ['사쿠라 스타즈', '미나토 웨일즈'] } },
  es: { flag: '🇪🇸', name: '스페인', city: '솔레아', pay: 2.2, live: 1.2, ticket: 110, price: 120000, homeTier: 3, homeName: '솔레아 수영장 빌라', wall: 0xfff7ed, roof: 0xc2410c,
    sky: ['#2f7fe0', '#fef3c7'], ground: 0x8a9a4a, tints: [0xfff7ed, 0xfde68a, 0xfed7aa, 0xffffff, 0xfecaca, 0xf5e6c8],
    venue: { soccer: '에스타디오 솔레아', basketball: '팔라시오 마리나', volleyball: '코스타 체육관', badminton: '오리온 홀', tabletennis: '루나 센터', baseball: '플라야 볼파크' },
    teams: { soccer: ['솔레아 CF', '플라야 아틀레티코'], basketball: ['솔레아 토로스', '마리나 BC'], volleyball: ['솔레아 VC', '코스타 블루'], badminton: ['솔레아 셔틀', '오리온 BC'], tabletennis: ['솔레아 TT', '루나 스핀'], baseball: ['솔레아 솔스', '플라야 샤크스'] } },
  uk: { flag: '🇬🇧', name: '영국', city: '브릭턴', pay: 2.5, live: 1.4, ticket: 120, price: 150000, homeTier: 2, homeName: '브릭턴 벽돌 2층집', wall: 0x9a4a32, roof: 0x334155,
    sky: ['#7c93b0', '#dfe6ee'], ground: 0x4f8a45, tints: [0xb45f45, 0xa16207, 0xd6d3d1, 0x9a4a32, 0xe7e5e4, 0xc08060],
    venue: { soccer: '브릭턴 그라운드', basketball: '킹스 아레나', volleyball: '로열 체육관', badminton: '셔틀 하우스', tabletennis: '브릭턴 TT 홀', baseball: '노스게이트 파크' },
    teams: { soccer: ['브릭턴 로버스', '템스사이드 FC'], basketball: ['브릭턴 나이츠', '하이게이트 레이븐스'], volleyball: ['브릭턴 블루스', '웨스트필드 VC'], badminton: ['브릭턴 셔틀', '킹스밀 BC'], tabletennis: ['브릭턴 TTC', '애시포드 스핀'], baseball: ['브릭턴 비콘스', '노스게이트 폭스'] } },
  us: { flag: '🇺🇸', name: '미국', city: '뉴포트', pay: 3, live: 1.5, ticket: 150, price: 200000, homeTier: 3, homeName: '뉴포트 수영장 딸린 저택', wall: 0xf8fafc, roof: 0x475569,
    sky: ['#3b82f6', '#e0f2fe'], ground: 0x6a9a45, tints: [0xffffff, 0xcbd5e1, 0xe2e8f0, 0x94a3b8, 0xf1f5f9, 0xd6d3d1],
    venue: { soccer: '뉴포트 필드', basketball: '하버 아레나', volleyball: '써니 짐', badminton: '오크 셔틀 홀', tabletennis: '스핀 센터', baseball: '베이사이드 볼파크' },
    teams: { soccer: ['뉴포트 FC', '베이사이드 유나이티드'], basketball: ['뉴포트 호크스', '레드우드 타이탄스'], volleyball: ['써니베일 웨이브', '이스트레이크 볼트'], badminton: ['뉴포트 셔틀 클럽', '오크힐 스매시'], tabletennis: ['뉴포트 핑퐁', '리버턴 스핀'], baseball: ['뉴포트 세일러스', '캐니언 러너스'] } }
};
// 나라별 가게 이름과 파는 물건 (음식은 그 나라 것으로, 영구 아이템·장보기는 같다)
COUNTRIES.jp.shops = { store: ['하루마트', '🏪'], cafe: ['킷사 모모', '🍵'], diner: ['정식집 아오이', '🍱'], hansik: ['라멘 이치', '🍜'], gukbap: ['소바 하나', '🥢'], bunsik: ['타코야키 야타이', '🐙'] };
COUNTRIES.jp.menus = { store: [{ id: 'onigiri', name: '🍙 오니기리', price: 0.15, desc: '배고픔 +25', h: 25 }, { id: 'udon', name: '🍜 컵우동', price: 0.2, desc: '배고픔 +30 · 목마름 +5', h: 30, t: 5 }, { id: 'greentea', name: '🍵 녹차 페트', price: 0.15, desc: '목마름 +40', t: 40 }], cafe: [{ id: 'matcha', name: '🍵 말차 라테', price: 0.6, desc: '배고픔 +5 · 목마름 +35 · 오늘 판정 +1초', h: 5, t: 35, buff: 'latte' }, { id: 'drip', name: '☕ 핸드드립 커피', price: 0.5, desc: '목마름 +40 · 오늘 판정 +2초', t: 40, buff: 'coffee' }, { id: 'pancake', name: '🥞 수플레 팬케이크', price: 0.9, desc: '배고픔 +30 · 오늘 관중 열기 +10', h: 30, buff: 'cake' }], diner: [{ id: 'katsu', name: '🍖 돈카츠 정식', price: 1.2, desc: '배고픔 +70 · 목마름 +10 · 오늘 판정 +1초', h: 70, t: 10, buff: 'bbq' }, { id: 'fish', name: '🐟 생선구이 정식', price: 1.0, desc: '배고픔 +60 · 목마름 +15 · 오늘 생활비 -3', h: 60, t: 15, buff: 'meal' }], hansik: [{ id: 'tonkotsu', name: '🍜 돈코츠 라멘', price: 1.0, desc: '배고픔 +70 · 목마름 +15', h: 70, t: 15 }, { id: 'gyoza', name: '🥟 교자', price: 0.5, desc: '배고픔 +25', h: 25 }, { id: 'oolong', name: '🍵 우롱차', price: 0.3, desc: '목마름 +40', t: 40 }], gukbap: [{ id: 'zaru', name: '🥢 자루소바', price: 0.8, desc: '배고픔 +50 · 목마름 +15', h: 50, t: 15 }, { id: 'tendon', name: '🍤 텐동', price: 1.1, desc: '배고픔 +70', h: 70 }, { id: 'miso', name: '🥣 미소시루', price: 0.2, desc: '배고픔 +10 · 목마름 +25', h: 10, t: 25 }], bunsik: [{ id: 'takoyaki', name: '🐙 타코야키', price: 0.5, desc: '배고픔 +30', h: 30 }, { id: 'okonomi', name: '🥞 오코노미야키', price: 0.9, desc: '배고픔 +55', h: 55 }, { id: 'ramune', name: '🥤 라무네', price: 0.25, desc: '목마름 +40', t: 40 }] };
COUNTRIES.jp.martFood = [{ id: 'onigiriset', name: '🍙 오니기리 세트', price: 0.5, desc: '배고픔 +30', h: 30 }, { id: 'jpbanana', name: '🍌 바나나', price: 0.4, desc: '배고픔 +20 · 목마름 +5 · 오늘 이동 ×1.1', h: 20, t: 5, buff: 'fruit' }, { id: 'tea2l', name: '🍵 녹차 2L', price: 0.3, desc: '목마름 +50', t: 50 }, { id: 'natto', name: '🫘 낫토 3팩', price: 0.2, desc: '배고픔 +15', h: 15 }, { id: 'bento', name: '🍱 벤토 도시락', price: 0.7, desc: '배고픔 +45 · 목마름 +5', h: 45, t: 5 }];
COUNTRIES.uk.shops = { store: ['코너 숍', '🏪'], cafe: ['티룸 로즈', '🫖'], diner: ['브릭턴 펍', '🍺'], hansik: ['파이 앤 매시', '🥧'], gukbap: ['브렉퍼스트 클럽', '🍳'], bunsik: ['커리 하우스', '🍛'] };
COUNTRIES.uk.menus = { store: [{ id: 'sandwich', name: '🥪 샌드위치', price: 0.5, desc: '배고픔 +30', h: 30 }, { id: 'crisps', name: '🥔 크리스프', price: 0.2, desc: '배고픔 +12', h: 12 }, { id: 'teacan', name: '🫖 홍차 캔', price: 0.25, desc: '목마름 +35', t: 35 }], cafe: [{ id: 'afternoon', name: '🫖 애프터눈 티 세트', price: 1.8, desc: '배고픔 +35 · 목마름 +35 · 오늘 관중 열기 +10', h: 35, t: 35, buff: 'cake' }, { id: 'scone', name: '🧁 스콘', price: 0.5, desc: '배고픔 +20', h: 20 }, { id: 'milktea', name: '🥛 밀크티', price: 0.5, desc: '목마름 +40 · 오늘 판정 +1초', t: 40, buff: 'latte' }], diner: [{ id: 'fishchips', name: '🐟 피시 앤 칩스', price: 1.6, desc: '배고픔 +70 · 목마름 +5 · 오늘 판정 +1초', h: 70, t: 5, buff: 'bbq' }, { id: 'roast', name: '🍖 선데이 로스트', price: 2.2, desc: '배고픔 +80 · 목마름 +10 · 오늘 생활비 -3', h: 80, t: 10, buff: 'meal' }, { id: 'cider', name: '🍏 사과 탄산(무알콜)', price: 0.6, desc: '목마름 +40', t: 40 }], hansik: [{ id: 'pie', name: '🥧 미트파이', price: 1.2, desc: '배고픔 +60', h: 60 }, { id: 'mash', name: '🥔 매시드 포테이토', price: 0.6, desc: '배고픔 +30', h: 30 }, { id: 'lemonuk', name: '🍋 레모네이드', price: 0.5, desc: '목마름 +45', t: 45 }], gukbap: [{ id: 'fullbf', name: '🍳 풀 브렉퍼스트', price: 1.5, desc: '배고픔 +80 · 오늘 생활비 -3', h: 80, buff: 'meal' }, { id: 'beans', name: '🫘 베이크드 빈 토스트', price: 0.8, desc: '배고픔 +40', h: 40 }, { id: 'oj', name: '🍊 오렌지주스', price: 0.5, desc: '목마름 +45', t: 45 }], bunsik: [{ id: 'tikka', name: '🍛 치킨 티카 마살라', price: 1.5, desc: '배고픔 +70', h: 70 }, { id: 'naan', name: '🫓 난', price: 0.4, desc: '배고픔 +25', h: 25 }, { id: 'lassi', name: '🥭 망고 라씨', price: 0.6, desc: '배고픔 +10 · 목마름 +40', h: 10, t: 40 }] };
COUNTRIES.uk.martFood = [{ id: 'sandpack', name: '🥪 샌드위치 팩', price: 0.6, desc: '배고픔 +35', h: 35 }, { id: 'apple', name: '🍎 사과 한 봉지', price: 0.5, desc: '배고픔 +15 · 목마름 +10 · 오늘 이동 ×1.1', h: 15, t: 10, buff: 'fruit' }, { id: 'ukmilk', name: '🥛 우유', price: 0.25, desc: '배고픔 +10 · 목마름 +30', h: 10, t: 30 }, { id: 'teabag', name: '🫖 홍차 티백', price: 0.4, desc: '목마름 +40', t: 40 }, { id: 'shortbread', name: '🍪 쇼트브레드', price: 0.4, desc: '배고픔 +15', h: 15 }];
COUNTRIES.es.shops = { store: ['티엔다 솔', '🏪'], cafe: ['카페 솔', '☕'], diner: ['메손 솔레아', '🥘'], hansik: ['타파스 바', '🫒'], gukbap: ['또르티야 집', '🍳'], bunsik: ['추로스 가판대', '🥖'] };
COUNTRIES.es.menus = { store: [{ id: 'bocadillo', name: '🥖 보카디요', price: 0.4, desc: '배고픔 +35', h: 35 }, { id: 'patatas', name: '🥔 감자칩', price: 0.2, desc: '배고픔 +12', h: 12 }, { id: 'soda', name: '🍋 레몬 탄산수', price: 0.2, desc: '목마름 +40', t: 40 }], cafe: [{ id: 'conleche', name: '☕ 카페 콘 레체', price: 0.4, desc: '목마름 +35 · 오늘 판정 +1초', t: 35, buff: 'latte' }, { id: 'churrochoc', name: '🍫 추로스 & 초콜라테', price: 0.6, desc: '배고픔 +30 · 목마름 +15 · 오늘 관중 열기 +10', h: 30, t: 15, buff: 'cake' }, { id: 'espresso', name: '☕ 에스프레소', price: 0.3, desc: '목마름 +20 · 오늘 판정 +2초', t: 20, buff: 'coffee' }], diner: [{ id: 'paella', name: '🥘 파에야', price: 1.8, desc: '배고픔 +80 · 오늘 판정 +1초', h: 80, buff: 'bbq' }, { id: 'jamon', name: '🍖 하몬 플레이트', price: 1.4, desc: '배고픔 +50', h: 50 }, { id: 'gazpacho', name: '🍅 가스파초', price: 0.7, desc: '배고픔 +15 · 목마름 +40', h: 15, t: 40 }], hansik: [{ id: 'tapas', name: '🫒 타파스 세트', price: 1.2, desc: '배고픔 +55', h: 55 }, { id: 'croqueta', name: '🧆 크로케타', price: 0.6, desc: '배고픔 +25', h: 25 }, { id: 'zumo', name: '🍊 생오렌지주스', price: 0.4, desc: '목마름 +45', t: 45 }], gukbap: [{ id: 'tortilla', name: '🍳 스페인식 오믈렛', price: 0.8, desc: '배고픔 +50', h: 50 }, { id: 'pantomate', name: '🍞 판 콘 토마테', price: 0.4, desc: '배고픔 +25', h: 25 }, { id: 'sangria', name: '🍷 샹그리아(무알콜)', price: 0.6, desc: '목마름 +40', t: 40 }], bunsik: [{ id: 'churros', name: '🥖 추로스', price: 0.3, desc: '배고픔 +25', h: 25 }, { id: 'chocolate', name: '🍫 초콜라테', price: 0.3, desc: '배고픔 +10 · 목마름 +30', h: 10, t: 30 }, { id: 'horchata', name: '🥛 오르차타', price: 0.3, desc: '목마름 +40', t: 40 }] };
COUNTRIES.es.martFood = [{ id: 'baguette', name: '🥖 바게트', price: 0.3, desc: '배고픔 +25', h: 25 }, { id: 'oranges', name: '🍊 오렌지 한 망', price: 0.5, desc: '배고픔 +20 · 목마름 +10 · 오늘 이동 ×1.1', h: 20, t: 10, buff: 'fruit' }, { id: 'olives', name: '🫒 올리브', price: 0.4, desc: '배고픔 +10', h: 10 }, { id: 'agua', name: '💧 탄산수', price: 0.2, desc: '목마름 +45', t: 45 }, { id: 'jamonpack', name: '🍖 하몬 팩', price: 1.2, desc: '배고픔 +30', h: 30 }];
COUNTRIES.us.shops = { store: ['퀵스톱', '🏪'], cafe: ['선라이즈 커피', '☕'], diner: ['루트66 다이너', '🥞'], hansik: ['BBQ 스모크하우스', '🍖'], gukbap: ['타코 트럭', '🌮'], bunsik: ['뉴포트 피자 슬라이스', '🍕'] };
COUNTRIES.us.menus = { store: [{ id: 'hotdog', name: '🌭 핫도그', price: 0.3, desc: '배고픔 +35', h: 35 }, { id: 'pretzel', name: '🥨 프레첼', price: 0.25, desc: '배고픔 +20', h: 20 }, { id: 'cola', name: '🥤 콜라', price: 0.2, desc: '목마름 +40', t: 40 }], cafe: [{ id: 'coldbrew', name: '🧊 콜드브루', price: 0.6, desc: '목마름 +40 · 오늘 판정 +2초', t: 40, buff: 'coffee' }, { id: 'caramel', name: '☕ 카라멜 라테', price: 0.7, desc: '배고픔 +5 · 목마름 +35 · 오늘 판정 +1초', h: 5, t: 35, buff: 'latte' }, { id: 'donut', name: '🍩 도넛', price: 0.4, desc: '배고픔 +25 · 오늘 관중 열기 +10', h: 25, buff: 'cake' }], diner: [{ id: 'pancakes', name: '🥞 팬케이크 & 베이컨', price: 1.3, desc: '배고픔 +70 · 오늘 생활비 -3', h: 70, buff: 'meal' }, { id: 'ribeye', name: '🥩 립아이 스테이크', price: 3.5, desc: '배고픔 +85 · 목마름 +5 · 오늘 판정 +1초 · 이동 ×1.1', h: 85, t: 5, buff: 'steak' }, { id: 'shake', name: '🥤 밀크셰이크', price: 0.8, desc: '배고픔 +15 · 목마름 +35', h: 15, t: 35 }], hansik: [{ id: 'brisket', name: '🍖 브리스킷 플레이트', price: 2.5, desc: '배고픔 +80 · 오늘 판정 +1초', h: 80, buff: 'bbq' }, { id: 'cornbread', name: '🌽 콘브레드', price: 0.4, desc: '배고픔 +25', h: 25 }, { id: 'icedtea', name: '🧊 아이스티', price: 0.3, desc: '목마름 +45', t: 45 }], gukbap: [{ id: 'tacos', name: '🌮 타코 3개', price: 0.9, desc: '배고픔 +50', h: 50 }, { id: 'burrito', name: '🌯 부리토', price: 1.1, desc: '배고픔 +65', h: 65 }, { id: 'horchatus', name: '🥛 오르차타', price: 0.4, desc: '목마름 +40', t: 40 }], bunsik: [{ id: 'pepperoni', name: '🍕 페퍼로니 슬라이스', price: 0.5, desc: '배고픔 +40', h: 40 }, { id: 'knots', name: '🥖 갈릭 노트', price: 0.4, desc: '배고픔 +20', h: 20 }, { id: 'lemonus', name: '🍋 레모네이드', price: 0.4, desc: '목마름 +45', t: 45 }] };
COUNTRIES.us.martFood = [{ id: 'cereal', name: '🥣 시리얼', price: 0.5, desc: '배고픔 +25', h: 25 }, { id: 'pbj', name: '🥪 땅콩버터 샌드위치', price: 0.4, desc: '배고픔 +35', h: 35 }, { id: 'usapple', name: '🍎 사과', price: 0.4, desc: '배고픔 +15 · 목마름 +10 · 오늘 이동 ×1.1', h: 15, t: 10, buff: 'fruit' }, { id: 'sportsdrink', name: '🥤 스포츠음료', price: 0.3, desc: '목마름 +45', t: 45 }, { id: 'jerky', name: '🥩 비프 저키', price: 0.6, desc: '배고픔 +20', h: 20 }];
const KR_TEAMS = {};
// 나라에 맞게 팀 이름 바꾸기 (자유 경기에서는 한국 팀으로 되돌린다)
function applyTeams(code) {
  for (const id in SPORTS) { if (!KR_TEAMS[id]) KR_TEAMS[id] = SPORTS[id].teams.slice(); const c = COUNTRIES[code]; SPORTS[id].teams = (c && c.teams && c.teams[id] ? c.teams[id] : KR_TEAMS[id]).slice(); }
}

// 부동산에서 파는 집 (price 단위: 만원). 지금 사는 집을 팔고(산 값의 90%) 새 집으로 옮긴다
const HOMES = [
  { name: '작은 단독주택', price: 0, desc: '처음 살던 집', cost: 0, keep: 0 },
  { name: '산뜻한 리모델링 주택', price: 8000, desc: '새 벽지·바닥 · 생활비 -1만원 · 자고 나도 덜 배고픔', cost: 1, keep: 1, sleep: 0.6 },
  { name: '2층 전원주택', price: 30000, desc: '2층 + 차고 · 생활비 -2만원 · 아침에 개운함(이동 ×1.1)', cost: 2, keep: 3, sleep: 0.6, spd: 1.1 },
  { name: '수영장 딸린 저택', price: 100000, desc: '수영장·정원 · 생활비 -2만원 · 이동 ×1.1 · 매일 판정 +1초', cost: 2, keep: 8, sleep: 0.5, spd: 1.1, dec: 1 },
  { name: '골든 레지던스', price: 300000, desc: '3층 대저택 · 이동 ×1.15 · 판정 +1초 · 유명세로 관중 열기 +5', cost: 3, keep: 20, sleep: 0.4, spd: 1.15, dec: 1, hype: 5 }
];
// 자동차 대리점에서 파는 차. 지금 타던 차는 산 값의 70%로 넘긴다
const CARS = [
  { name: '빨간 소형차', price: 0, col: 0xb91c1c, kind: 'small', vmax: 30, acc: 9, fuel: 3, off: 11, eye: 1.3, keep: 0 },
  { name: '은색 중형 세단', price: 3500, col: 0xc0c4cc, kind: 'sedan', vmax: 34, acc: 10.5, fuel: 3, off: 11, eye: 1.3, keep: 1 },
  { name: '검정 SUV', price: 6000, col: 0x1f2937, kind: 'suv', vmax: 33, acc: 10, fuel: 4, off: 18, eye: 1.6, keep: 1 },
  { name: '파란 전기차', price: 9000, col: 0x2563eb, kind: 'ev', vmax: 38, acc: 14, fuel: 1, off: 11, eye: 1.3, keep: 1 },
  { name: '노란 스포츠카', price: 20000, col: 0xfacc15, kind: 'sport', vmax: 46, acc: 16, fuel: 5, off: 9, eye: 1.05, keep: 3 },
  { name: '흰색 슈퍼카', price: 50000, col: 0xf1f5f9, kind: 'super', vmax: 56, acc: 21, fuel: 7, off: 8, eye: 0.98, keep: 6 }
];

// ---------- 차 옆모습 (z=앞뒤, y=높이) — 윤곽을 차 폭만큼 뽑아 둥근 차체를 만든다 ----------
const CAR_SHAPES = {
  small: { w: 1.78, r: 0.33, wz: 1.3, body: [[-2.1, 0.3], [-2.12, 0.78], [-2.0, 0.92], [0.95, 0.9], [1.75, 0.76], [2.1, 0.6], [2.12, 0.34], [2.0, 0.26], [-2.0, 0.26]], cab: [[-1.98, 0.9], [-1.88, 1.42], [-1.6, 1.5], [0.15, 1.5], [1.0, 0.92]] },
  sedan: { w: 1.86, r: 0.35, wz: 1.45, body: [[-2.38, 0.32], [-2.42, 0.76], [-2.25, 0.9], [-1.5, 0.93], [1.15, 0.9], [2.05, 0.78], [2.4, 0.6], [2.42, 0.36], [2.3, 0.28], [-2.3, 0.28]], cab: [[-1.55, 0.92], [-0.85, 1.36], [-0.6, 1.42], [0.45, 1.43], [1.2, 0.92]] },
  suv: { w: 1.98, r: 0.42, wz: 1.5, body: [[-2.32, 0.42], [-2.35, 1.02], [-2.25, 1.1], [1.75, 1.08], [2.25, 0.95], [2.36, 0.75], [2.34, 0.45], [2.2, 0.38], [-2.2, 0.38]], cab: [[-2.25, 1.08], [-2.18, 1.72], [-2.0, 1.8], [0.55, 1.8], [1.65, 1.1]] },
  ev: { w: 1.9, r: 0.36, wz: 1.48, body: [[-2.32, 0.32], [-2.36, 0.74], [-2.2, 0.88], [1.25, 0.88], [2.1, 0.72], [2.36, 0.52], [2.34, 0.34], [2.2, 0.27], [-2.2, 0.27]], cab: [[-2.15, 0.88], [-1.2, 1.3], [-0.5, 1.42], [0.35, 1.43], [1.3, 0.88]] },
  sport: { w: 1.92, r: 0.34, wz: 1.38, body: [[-2.18, 0.3], [-2.22, 0.72], [-2.05, 0.84], [-1.5, 0.86], [1.0, 0.8], [1.9, 0.62], [2.22, 0.45], [2.2, 0.3], [2.05, 0.24], [-2.05, 0.24]], cab: [[-1.55, 0.85], [-0.65, 1.18], [0.25, 1.2], [1.05, 0.8]] },
  // 흰색 슈퍼카: 낮고 날카로운 쐐기 모양 (특정 브랜드가 아닌 가상의 차)
  super: { w: 2.04, r: 0.35, wz: 1.42, body: [[-2.25, 0.3], [-2.3, 0.62], [-2.2, 0.82], [-1.0, 0.92], [-0.2, 0.95], [1.3, 0.8], [2.0, 0.6], [2.3, 0.42], [2.28, 0.28], [2.0, 0.2], [-2.0, 0.2]], cab: [[-1.05, 0.9], [-0.3, 1.12], [0.25, 1.12], [1.32, 0.8]] }
};
CAR_SHAPES.taxi = CAR_SHAPES.sedan;
function extrudeSide(pts, width, bevel) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath();
  const b = bevel == null ? 0.06 : bevel;
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.05, width - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -Math.max(0.05, width - 2 * b) / 2); g.rotateY(-Math.PI / 2);
  return g;
}

// 받침 있으면 a(이), 없으면 b(가). 한글이 아니면 a/b 둘 다 보여 준다
function josa(w, a, b) { const c = (w || '').charCodeAt((w || '').length - 1); if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? a : b; return a + '(' + b + ')'; }

// 어제 경기 결과로 아침 뉴스를 만든다
function storyNews() {
  const L = STORY.last, sp = SPORTS[STORY.sportOf(STORY.day)], venueToday = STORY.VENUE[sp.id];
  const nm = STORY.NAME;
  const ticker = ['날씨: 맑음, 낮 최고 24도', '협회, 다음 달 결승전 심판 배정 발표 예정', '비디오 판독 도입 3년… "오심 절반으로 줄어"', '유소년 리그 개막, 학부모 응원 열기', '교통: 경기장 주변 저녁 혼잡 예상'];
  if (!L) {
    return {
      tag: '스포츠 소식', head: `신예 ${nm} 심판, 오늘 프로 데뷔전`,
      body: `협회는 신입 심판 ${nm}에게 첫 경기를 배정했다고 밝혔다. 첫 무대는 ${venueToday}에서 열리는 ${sp.name} 경기. "공정하게, 당당하게 휘슬을 불겠다"는 각오다.`,
      stats: '', today: `오늘 일정: ${sp.icon} ${sp.name} · ${venueToday}`, ticker
    };
  }
  const ys = SPORTS[L.sport], yv = STORY.VENUE[L.sport];
  const game = `${L.teams[0]} 대 ${L.teams[1]}`;
  let tag = '스포츠 뉴스', head, body;
  switch (L.title) {
    case '승부조작 적발':
      tag = '속보'; head = `[속보] 승부조작 혐의 ${nm} 심판, 경기 중 현장 적발`;
      body = `어제 ${yv}에서 열린 ${game} 경기 도중 협회 조사관이 경기장에 들어갔다. 협회는 ${nm} 심판의 자격을 즉시 정지하고 수사를 의뢰했다.`; break;
    case '명심판':
      head = `"완벽한 휘슬" ${nm} 심판, ${ys.name} 명판정 행진`;
      body = `어제 ${yv}에서 열린 ${game} 경기에서 ${nm} 심판이 정확한 판정으로 경기를 이끌었다. 양 팀 감독 모두 "깨끗한 경기였다"고 입을 모았다.`; break;
    case '쇼맨 심판':
      head = '판정은 갈렸지만… 관중은 열광했다';
      body = `어제 ${game} 경기는 몇몇 판정에 고개를 갸웃하는 팬도 있었지만 경기장 열기는 시즌 최고였다. 하이라이트 영상 조회수가 하룻밤 새 폭발했다.`; break;
    case '찜찜한 승리':
      head = `석연찮은 판정 논란… 협회 "경기 영상 검토하겠다"`;
      body = `어제 ${game} 경기에서 한쪽에 유리한 판정이 잇따랐다는 지적이 나왔다. 기자들이 ${nm} 심판의 이름을 검색하기 시작했다.`; break;
    case '완전범죄':
      head = `${game}, 별다른 논란 없이 끝나`;
      body = `어제 ${yv}에서 열린 경기는 조용히 마무리됐다.` + (L.sus > 30 ? ' 다만 일부 팬들 사이에서는 특정 판정에 대한 의문이 제기됐다.' : ' 경기장 밖에서는 아무도 심판 이야기를 하지 않았다.'); break;
    default:
      head = `무난했던 ${ys.name} 경기, 심판은 조용했다`;
      body = `어제 ${game} 경기는 큰 논란 없이 끝났다. 아무도 심판 이름을 기억하지 않는다. 심판에게는 그게 칭찬이다.`;
  }
  const rp = STORY.rep == null ? 50 : STORY.rep, dRep = STORY.repDelta || 0;
  if (rp < 35) body += ` 성난 팬들은 ${nm} 심판의 집 앞까지 찾아가 항의 시위를 벌였다.`;
  else if (rp >= 80) body += ` 팬들 사이에서는 "${nm} 심판이면 믿고 본다"는 말까지 나온다.`;
  const stats = `어제 경기 · 최종 ${L.score[0]} : ${L.score[1]} · 판정 정확도 ${L.acc}% · 오심 ${L.wrong}회 · 심판 평점 ${L.grade} · 평판 ${rp} (${dRep >= 0 ? '+' : ''}${dRep})`;
  const today = L.caught ? '오늘 일정: 없음 (자격 정지)' : `오늘 일정: ${sp.icon} ${sp.name} · ${venueToday}`;
  return { tag, head, body, stats, today, ticker };
}

const LIFE = (() => {
  const L = { active: false, phase: '', mode: 'walk', fp: false, fpYaw: 0, fpPitch: 0, stage: 'out', briefed: false };
  const $ = id => document.getElementById(id), cv = $('field');
  let scene = null, cam = null, built = false, wasLost = false;
  const keys = {};
  let lastNow = 0, onArrive = null;
  const P = { x: -4.2, z: -2, yaw: Math.PI / 2, pitch: -0.1, eye: 1.65 };
  const C = { x: 4, z: 11, yaw: 0, speed: 0, steer: 0 };
  const walkBoxes = [], carBoxes = [];
  const W3 = {}; // 장면 안 물건들 (밤·낮 바꿀 때 쓰는 것)
  let road = null, fade = null, wake = null, toast = null, newsSeen = false, carMesh = null, marker = null;
  const HOUSE_SPOT = { x: 4, z: 11 }, BED = { x: -5.7, z: -3.7 }, TVP = { x: 3, z: -3.6 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // ---------- 도구 ----------
  const M = (c, r, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r == null ? 0.8 : r, metalness: 0 }, extra || {}));
  function box(w, h, d, mat, x, y, z, parent) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); (parent || scene).add(m); return m; }
  function canvasTex(w, h, fn, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = 4; t.canvas = c;
    return t;
  }
  let glowT = null;
  function glow(x, y, z, size, color) {
    if (!glowT) glowT = canvasTex(64, 64, (x2, w) => { const g = x2.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,240,200,.6)'); g.addColorStop(1, 'rgba(255,220,150,0)'); x2.fillStyle = g; x2.fillRect(0, 0, w, w); });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: color || 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.position.set(x, y, z); s.scale.set(size, size, 1); scene.add(s);
    return s;
  }
  // 막는 상자 (걷기·운전 충돌)
  function block(x0, x1, z0, z1, walk, car) {
    const b = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) };
    if (walk !== false) walkBoxes.push(b);
    if (car) carBoxes.push(b);
    return b;
  }
  // 원(사람·차)을 상자 밖으로 밀어낸다. 부딪혔으면 true
  function pushOut(o, r, list) {
    let hit = false;
    for (const b of list) {
      const cx = clamp(o.x, b.x0, b.x1), cz = clamp(o.z, b.z0, b.z1);
      const dx = o.x - cx, dz = o.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-6) { const d = Math.sqrt(d2), k = (r - d) / d; o.x += dx * k; o.z += dz * k; }
      else {
        const l = o.x - b.x0, rr = b.x1 - o.x, t = o.z - b.z0, bt = b.z1 - o.z, m = Math.min(l, rr, t, bt);
        if (m === l) o.x = b.x0 - r; else if (m === rr) o.x = b.x1 + r; else if (m === t) o.z = b.z0 - r; else o.z = b.z1 + r;
      }
    }
    return hit;
  }

  // ---------- 집 ----------
  function buildHouse() {
    const wallM = M(0xcdbfa8, 0.95), trimM = M(0xb9ab94, 0.8);
    const floorT = canvasTex(256, 256, (x, w, h) => {
      for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#b98a5a' : '#c4956a'; x.fillRect(0, i * 32, w, 32); x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, i * 32, w, 2); x.fillRect(((i * 97) % 200) + 20, i * 32, 2, 32); }
    }, true);
    floorT.repeat.set(4, 3);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), M(0xffffff, 0.7, { map: floorT })); fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.01, 0); scene.add(fl);
    const ceil = W3.ceil0 = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), M(0xd6d3cc, 0.95)); ceil.rotation.x = Math.PI / 2; ceil.position.y = 2.8; scene.add(ceil);
    const H = 2.8, T = 0.2;
    const wall = (x0, z0, x1, z1) => {
      const w = Math.abs(x1 - x0) || T, d = Math.abs(z1 - z0) || T;
      box(w, H, d, wallM, (x0 + x1) / 2, H / 2, (z0 + z1) / 2);
      block((x0 + x1) / 2 - w / 2, (x0 + x1) / 2 + w / 2, (z0 + z1) / 2 - d / 2, (z0 + z1) / 2 + d / 2);
    };
    wall(-7, -5, 7, -5);               // 뒤
    wall(-7, 5, 2.9, 5); wall(4.3, 5, 7, 5); // 앞 (현관문 자리 비움)
    box(1.4, 0.6, T, wallM, 3.6, 2.5, 5);
    wall(-7, -5, -7, 5); wall(7, -5, 7, 5); // 양옆
    wall(-1, -5, -1, 0.6); wall(-1, 2.0, -1, 5); // 침실 칸막이 (문 자리 비움)
    box(T, 0.6, 1.4, wallM, -1, 2.5, 1.3);
    block(-7.1, 7.1, -5.1, 5.1, false, true); // 차는 집 전체를 못 지나간다
    // 지붕 (밖에서 보이는 박공지붕)
    const roofM = M(0x7a2e22, 0.85);
    W3.house = { wallM, roofM, roofs: [], gables: [], fenceM: null };
    for (const s of [-1, 1]) { const r = box(15.2, 0.25, 6.2, roofM, 0, 3.95, s * 2.75); r.rotation.x = s * 0.42; W3.house.roofs.push(r); }
    const gable = new THREE.Shape(); gable.moveTo(-5.2, 0); gable.lineTo(5.2, 0); gable.lineTo(0, 2.3); gable.closePath();
    for (const x of [-7, 7]) { const g = new THREE.Mesh(new THREE.ShapeGeometry(gable), M(0xe7dfcf, 0.9, { side: THREE.DoubleSide })); g.rotation.y = Math.PI / 2; g.position.set(x, 2.8, 0); scene.add(g); W3.house.gables.push(g); }
    // 창문 (낮: 하늘색, 밤: 집 안 불빛)
    W3.houseWin = [];
    const winM = M(0x9cc9ee, 0.2, { emissive: 0xffd28a, emissiveIntensity: 0 });
    for (const [x, z, ry] of [[-4, -5.11, 0], [4.5, -5.11, 0], [-4, 5.11, 0], [6, 5.11, 0], [-7.11, -2, Math.PI / 2], [7.11, -2, Math.PI / 2]]) {
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1), winM); p.position.set(x + (ry ? side * 0.02 : 0), 1.6, z + (ry ? 0 : side * 0.02)); p.rotation.y = ry + (side < 0 ? Math.PI : 0); scene.add(p);
      }
    }
    W3.houseWinM = winM;
    // 현관문 (열려 있음)
    const door = box(0.08, 2.15, 1.3, M(0x6b3f22, 0.6), 2.95, 1.08, 5.65); door.rotation.y = 0.3;
    // ----- 침실 -----
    box(2.2, 0.35, 2.2, M(0x5b4636, 0.7), BED.x, 0.18, BED.z);            // 침대 틀
    box(2.05, 0.22, 2.05, M(0xf8f8f8, 0.9), BED.x, 0.46, BED.z);         // 매트리스
    box(2.06, 0.08, 1.3, M(0x3b6ea8, 0.9), BED.x, 0.6, BED.z + 0.35);     // 이불
    box(0.9, 0.14, 0.45, M(0xffffff, 0.9), BED.x - 0.45, 0.62, BED.z - 0.72); box(0.9, 0.14, 0.45, M(0xffffff, 0.9), BED.x + 0.5, 0.62, BED.z - 0.72);
    box(2.2, 1.0, 0.12, M(0x5b4636, 0.7), BED.x, 0.7, BED.z - 1.08);       // 머리판
    block(BED.x - 1.1, BED.x + 1.1, BED.z - 1.15, BED.z + 1.1);
    box(0.5, 0.5, 0.45, M(0x8b6a4c, 0.7), BED.x + 1.5, 0.25, -4.6);       // 협탁 + 스탠드
    W3.lampM = M(0xfff1c8, 0.5, { emissive: 0xffd58a, emissiveIntensity: 0.2 });
    box(0.22, 0.28, 0.22, W3.lampM, BED.x + 1.5, 0.66, -4.6);
    block(BED.x + 1.25, BED.x + 1.75, -4.85, -4.35);
    box(0.6, 2.0, 2.0, M(0x9a7653, 0.7), -6.65, 1.0, 2.6); block(-6.95, -6.35, 1.6, 3.6); // 옷장
    // 알람 시계
    box(0.2, 0.12, 0.08, M(0x222222, 0.4, { emissive: 0xff3030, emissiveIntensity: 0.6 }), BED.x + 1.5, 0.56, -4.55);
    // ----- 거실 -----
    box(2.6, 0.5, 0.5, M(0x3a3a3a, 0.6), 3, 0.25, -4.7); block(1.7, 4.3, -5, -4.45);
    box(2.3, 1.35, 0.08, M(0x111111, 0.4), 3, 1.35, -4.72);
    W3.tvT = canvasTex(512, 288, () => {});
    W3.tv = new THREE.Mesh(new THREE.PlaneGeometry(2.16, 1.22), new THREE.MeshBasicMaterial({ map: W3.tvT, toneMapped: false })); W3.tv.position.set(3, 1.35, -4.67); scene.add(W3.tv);
    const sofaM = M(0x58708a, 0.95);
    box(2.8, 0.45, 1.0, sofaM, 3, 0.25, 0); box(2.8, 0.8, 0.25, sofaM, 3, 0.65, 0.45); box(0.25, 0.65, 1.0, sofaM, 1.6, 0.4, 0); box(0.25, 0.65, 1.0, sofaM, 4.4, 0.4, 0);
    block(1.5, 4.5, -0.5, 0.6);
    box(1.2, 0.4, 0.6, M(0x8b6a4c, 0.6), 3, 0.2, -1.9); block(2.4, 3.6, -2.2, -1.6);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.4), M(0xb04a4a, 1)); rug.rotation.x = -Math.PI / 2; rug.position.set(3, 0.02, -1.8); scene.add(rug);
    // 부엌
    box(0.7, 0.9, 4.5, M(0xe5e7eb, 0.5), 6.6, 0.45, -2.4); box(0.72, 0.05, 4.52, M(0x374151, 0.4), 6.6, 0.92, -2.4); block(6.25, 7, -4.65, -0.15);
    W3.fridgeMesh = box(0.8, 1.9, 0.8, M(0xd1d5db, 0.35), 6.55, 0.95, 0.6); block(6.15, 7, 0.2, 1.0);
    box(1.2, 0.75, 0.8, M(0x8b6a4c, 0.6), 4.6, 0.38, 3.3); block(4, 5.2, 2.9, 3.7); // 식탁
    // 실내 등
    W3.inLights = [];
    for (const [x, z] of [[-4, -1.5], [3, -1.5], [3, 3]]) {
      const l = new THREE.PointLight(0xfff1d6, 0.6, 11, 1.6); l.position.set(x, 2.55, z); scene.add(l); W3.inLights.push(l);
      box(0.6, 0.05, 0.6, M(0xffffff, 0.3, { emissive: 0xfff6dd, emissiveIntensity: 0.9 }), x, 2.77, z);
    }
    // 진입로 + 마당
    const drive = new THREE.Mesh(new THREE.PlaneGeometry(5, 12.5), M(0xa8a29e, 0.95)); drive.rotation.x = -Math.PI / 2; drive.position.set(4, 0.015, 11.25); scene.add(drive);
    const walkway = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.2), M(0xa8a29e, 0.95)); walkway.rotation.x = -Math.PI / 2; walkway.position.set(3.6, 0.016, 5.6); scene.add(walkway);
    // 울타리
    const fenceM = M(0xf5f5f4, 0.7); W3.house.fenceM = fenceM;
    for (const [x0, x1] of [[-12, 1.3], [6.7, 14]]) { box(x1 - x0, 0.9, 0.08, fenceM, (x0 + x1) / 2, 0.45, 14.5); block(x0, x1, 14.4, 14.6, true, true); }
    for (const x of [-12, 14]) { box(0.08, 0.9, 22, fenceM, x, 0.45, 3.5); block(x - 0.05, x + 0.05, -7.5, 14.5, true, true); }
    // 우편함
    box(0.15, 1.0, 0.15, M(0x333333, 0.5), 1.0, 0.5, 15); box(0.4, 0.3, 0.5, M(0x1d4ed8, 0.5), 1.0, 1.1, 15);
  }

  // ---------- 차 ----------
  // 집 등급에 따라 겉모습이 바뀐다 (2층, 차고, 수영장, 3층 ...)
  function homeLook() {
    homeLookBody(); appsLook(); stairsLook();
  }
  function homeLookBody() {
    W3.pool = null;
    const H = W3.house, tier = STORY.tier(), NAT = STORY.nation();
    if (W3.homeX) { scene.remove(W3.homeX); for (const b of W3.homeBlocks) { const i = walkBoxes.indexOf(b); if (i >= 0) walkBoxes.splice(i, 1); const j = carBoxes.indexOf(b); if (j >= 0) carBoxes.splice(j, 1); } }
    const g = W3.homeX = new THREE.Group(); scene.add(g); W3.homeBlocks = [];
    const blk = (x0, x1, z0, z1, walk, car) => W3.homeBlocks.push(block(x0, x1, z0, z1, walk, car));
    const wallC = [0xcdbfa8, 0xf5f5f0, 0xe7e5e4, 0xfff7ed, 0xfef3c7][tier], roofC = [0x7a2e22, 0x334155, 0x7c2d12, 0x1e3a8a, 0x111827][tier];
    H.wallM.color.setHex(NAT.wall || wallC); H.roofM.color.setHex(NAT.roof || roofC);
    H.fenceM.color.setHex(tier >= 3 ? 0x9ca3af : 0xf5f5f4);
    const floors = tier >= 4 ? 3 : tier >= 2 ? 2 : 1, lift = (floors - 1) * 2.8;
    for (const r of H.roofs) r.position.y = 3.95 + lift;
    for (const q of H.gables) q.position.y = 2.8 + lift;
    const winM = W3.houseWinM, trim = M(tier >= 4 ? 0xd4a017 : 0xffffff, 0.4, tier >= 4 ? { metalness: 0.7 } : {});
    for (let f = 1; f < floors; f++) {
      const y0 = 2.8 * f, w = 14.2, d = 10.2;
      // 속이 빈 벽 (계단으로 올라가 안을 걸어 다닐 수 있다)
      for (const zz of [-1, 1]) box(w, 2.8, 0.2, H.wallM, 0, y0 + 1.4, zz * (d / 2 - 0.1), g);
      for (const xx of [-1, 1]) box(0.2, 2.8, d - 0.4, H.wallM, xx * (w / 2 - 0.1), y0 + 1.4, 0, g);
      for (const zz of [-1, 1]) box(w + 0.2, 0.15, 0.2, trim, 0, y0, zz * (d / 2), g);
      for (const xx of [-1, 1]) box(0.2, 0.15, d + 0.2, trim, xx * (w / 2), y0, 0, g);
      for (const x of [-4.5, -1.5, 1.5, 4.5]) for (const zz of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.3), winM); p.position.set(x, y0 + 1.5, zz * (d / 2 - 0.22)); if (zz > 0) p.rotation.y = Math.PI; g.add(p); }
      for (const x of [-4.5, -1.5, 1.5, 4.5]) for (const zz of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.3), winM); p.position.set(x, y0 + 1.5, zz * (d / 2 + 0.02)); if (zz < 0) p.rotation.y = Math.PI; g.add(p); }
      if (tier >= 4 && f === floors - 1) { box(6, 0.1, 1.6, M(0xe5e7eb, 0.5), 0, y0 - 0.05, d / 2 + 0.8, g); box(6, 0.9, 0.05, M(0x9cc3e6, 0.1, { transparent: true, opacity: 0.4 }), 0, y0 + 0.45, d / 2 + 1.6, g); }
    }
    if (tier >= 1) for (const x of [-4, 6]) box(1.8, 0.35, 0.4, M(0x8b5a2b, 0.7), x, 0.9, 5.3, g), box(1.6, 0.2, 0.3, M(0xec4899, 0.8), x, 1.15, 5.3, g); // 창가 화분
    if (tier >= 2) {
      // 차고 (오른쪽)
      box(5.4, 3, 7, H.wallM, 10.9, 1.5, -1.5, g); box(5.6, 0.2, 7.2, H.roofM, 10.9, 3.1, -1.5, g);
      box(4.4, 2.4, 0.08, M(0xd1d5db, 0.4, { metalness: 0.4 }), 10.9, 1.2, 2.02, g);
      for (let k = 0; k < 6; k++) box(4.4, 0.03, 0.1, M(0x9ca3af, 0.4), 10.9, 0.3 + k * 0.4, 2.07, g);
      blk(8.2, 13.6, -5, 2, true, true);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(5, 3), M(0xa8a29e, 0.95)); pad.rotation.x = -Math.PI / 2; pad.position.set(10.9, 0.016, 3.6); g.add(pad);
    }
    if (tier >= 3) {
      // 수영장과 선베드, 정원 울타리 나무
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 4.6), M(0x38bdf8, 0.1, { emissive: 0x0ea5e9, emissiveIntensity: 0.25, metalness: 0.2, transparent: true, opacity: 0.82, side: THREE.DoubleSide })); pool.rotation.x = -Math.PI / 2; pool.position.set(-6.8, 0.03, 10); g.add(pool);
      for (const [w, d, x, z] of [[7.6, 0.3, -6.8, 7.55], [7.6, 0.3, -6.8, 12.45], [0.3, 5.2, -10.45, 10], [0.3, 5.2, -3.15, 10]]) box(w, 0.12, d, M(0xf5f5f4, 0.6), x, 0.06, z, g);
      W3.pool = { x0: -10.2, x1: -3.4, z0: 7.8, z1: 12.2 }; // 들어가면 수영 (막지 않는다)
      for (const x of [-1.8, -0.6]) { box(0.7, 0.25, 1.9, M(0xffffff, 0.6), x, 0.3, 10, g); box(0.7, 0.5, 0.1, M(0xffffff, 0.6), x, 0.55, 9.1, g); }
      box(0.5, 2.2, 0.5, M(0x8b5a2b, 0.7), 0, 1.1, 12.5, g); const um = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.6, 8), M(0xf97316, 0.7)); um.position.set(0, 2.4, 12.5); g.add(um);
      for (let x = -11.3; x < 0.8; x += 1.3) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), M(0x2f6b2a, 0.9)); b.position.set(x, 0.5, 13.9); g.add(b); }
    }
    if (tier >= 4) {
      // 야자수, 분수, 금색 대문
      for (const [x, z] of [[-11, -6.5], [13, -6.5], [-11, 5.5], [13, 12.8]]) {
        box(0.35, 5, 0.35, M(0x8b6a4c, 0.8), x, 2.5, z, g);
        for (let k = 0; k < 6; k++) { const lf = box(0.25, 0.08, 2.4, M(0x2f8a3a, 0.8), x + Math.sin(k) * 0.9, 5, z + Math.cos(k) * 0.9, g); lf.rotation.y = k; lf.rotation.x = 0.35; }
      }
      for (const x of [1.4, 6.6]) box(0.4, 1.6, 0.4, M(0xd4a017, 0.3, { metalness: 0.8 }), x, 0.8, 14.5, g);
    }
  }

  // ---------- 집 계단·위층·실내 꾸미기 (집 등급마다 다르다) ----------
  // 계단 두 개: 1층→2층(현관 옆, -x 쪽으로 오름), 2층→3층(그 옆 줄, +x 쪽으로 오름)
  const FLIGHTS = [{ z0: 3.75, z1: 4.85, xb: 2.4, xt: -0.6 }, { z0: 2.6, z1: 3.7, xb: -0.6, xt: 2.4 }];
  const homeFloors = () => { const t = STORY.tier(); return t >= 4 ? 3 : t >= 2 ? 2 : 1; };
  function stairsLook() {
    if (W3.stairG) scene.remove(W3.stairG);
    const g = W3.stairG = new THREE.Group(); scene.add(g);
    W3.upBoxes = [[], [], []];
    const tier = STORY.tier(), floors = homeFloors(), FH = 2.8;
    const ub = (lv, x0, x1, z0, z1) => W3.upBoxes[lv].push({ x0, x1, z0, z1 });
    // 실내 바닥: 등급이 오를수록 고급 (원목 → 밝은 원목 → 대리석)
    if (tier >= 3) {
      const mT = canvasTex(256, 256, (x, w, h) => { x.fillStyle = tier >= 4 ? '#f5f0e6' : '#eef0f2'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(120,120,130,.35)'; x.lineWidth = 2; for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(Math.random() * w, 0); for (let k = 0; k < 6; k++) x.lineTo(Math.random() * w, k * h / 5); x.stroke(); } x.strokeStyle = 'rgba(0,0,0,.12)'; x.strokeRect(0, 0, w, h); }, true);
      mT.repeat.set(7, 5);
      const mf = new THREE.Mesh(new THREE.PlaneGeometry(13.8, 9.8), M(0xffffff, 0.15, { map: mT })); mf.rotation.x = -Math.PI / 2; mf.position.y = 0.013; g.add(mf);
    }
    // 그림 액자, 화분, 샹들리에
    if (tier >= 1) {
      const art = (x, y, z, ry, cols) => { const t = canvasTex(128, 96, (c, w, h) => { cols.forEach((cl, i) => { c.fillStyle = cl; c.fillRect(0, i * h / cols.length, w, h / cols.length + 1); }); c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(w * 0.7, h * 0.35, 14, 0, 7); c.fill(); }); const fr = new THREE.Group(); fr.position.set(x, y, z); fr.rotation.y = ry; g.add(fr); box(1.3, 1.0, 0.05, M(tier >= 4 ? 0xd4a017 : 0x3f2a1e, 0.4, tier >= 4 ? { metalness: 0.8 } : {}), 0, 0, 0, fr); const p = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.85), M(0xffffff, 0.8, { map: t })); p.position.z = 0.03; fr.add(p); };
      art(-4, 1.7, -4.87, 0, ['#93c5fd', '#fde68a', '#86efac']); art(6.87, 1.7, 3.2, -Math.PI / 2, ['#fca5a5', '#fdba74', '#1e3a8a']);
      for (const [x, z] of [[0.4, -4.4], [6.4, 4.4], [-6.4, 4.4]]) { const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.4, 12), M(0xe7e5e4, 0.6)); pot.position.set(x, 0.2, z); g.add(pot); const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), M(0x2f7d32, 0.8)); lf.position.set(x, 0.85, z); lf.scale.y = 1.3; g.add(lf); }
    }
    if (tier >= 2) { box(1.6, 2.0, 0.4, M(0x6b4a2e, 0.6), -2.2, 1.0, -4.75, g); for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) box(0.14, 0.35, 0.25, M([0xb91c1c, 0x1d4ed8, 0x15803d, 0xa16207][(r + k) % 4], 0.6), -2.85 + k * 0.25, 0.3 + r * 0.48, -4.68, g); block(-3, -1.4, -5, -4.5); }
    if (tier >= 3) for (const [x, z] of [[3, -1.5], [-4, -1.5]]) { const ch = new THREE.Group(); ch.position.set(x, 2.35, z); g.add(ch); for (let k = 0; k < 8; k++) { const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), M(0xffffff, 0.05, { emissive: 0xfff1c8, emissiveIntensity: 0.8 })); cr.position.set(Math.cos(k * 0.785) * 0.35, -0.1 - (k % 2) * 0.12, Math.sin(k * 0.785) * 0.35); ch.add(cr); } box(0.03, 0.4, 0.03, M(0xd4a017, 0.3, { metalness: 0.8 }), 0, 0.22, 0, ch); }
    if (W3.ceil0) W3.ceil0.visible = floors === 1;
    if (floors === 1) return;
    // 계단 (한 칸씩), 난간
    const stepM = M(tier >= 3 ? 0xf1f5f9 : 0x8b5e3c, 0.5), railM = M(tier >= 4 ? 0xd4a017 : 0x1f2937, 0.4, { metalness: 0.6 });
    for (let fi = 0; fi < floors - 1; fi++) {
      const F = FLIGHTS[fi], base = fi * FH, N = 12, run = (F.xt - F.xb) / N;
      for (let i = 0; i < N; i++) { const top = base + (i + 1) * FH / N; box(Math.abs(run) + 0.01, 0.18, F.z1 - F.z0, stepM, F.xb + run * (i + 0.5), top - 0.09, (F.z0 + F.z1) / 2, g); }
      const sideZ = fi === 0 ? F.z0 : F.z0; // 열린 쪽 난간
      const len = Math.hypot(F.xt - F.xb, FH), rl = box(len, 0.05, 0.05, railM, (F.xb + F.xt) / 2, base + FH / 2 + 0.9, sideZ, g); rl.rotation.z = Math.atan2(FH, F.xt - F.xb) * (F.xt < F.xb ? -1 : 1) * (F.xt < F.xb ? -1 : 1);
      rl.rotation.z = Math.atan2(FH, Math.abs(F.xt - F.xb)) * (F.xt > F.xb ? 1 : -1);
      for (let i = 0; i <= 4; i++) { const t = i / 4; box(0.04, 0.9, 0.04, railM, F.xb + (F.xt - F.xb) * t, base + FH * t + 0.45, sideZ, g); }
    }
    // 층마다 바닥(계단 구멍), 아래층 천장(같은 구멍)
    const slab = (y, hole, up) => {
      const sh = new THREE.Shape(); sh.moveTo(-7, -5); sh.lineTo(7, -5); sh.lineTo(7, 5); sh.lineTo(-7, 5); sh.closePath();
      if (hole) { const hx0 = Math.min(hole.xb, hole.xt), hx1 = Math.max(hole.xb, hole.xt), p = new THREE.Path(); const zs = up ? [-hole.z1, -hole.z0] : [hole.z0, hole.z1]; p.moveTo(hx0, zs[0]); p.lineTo(hx1, zs[0]); p.lineTo(hx1, zs[1]); p.lineTo(hx0, zs[1]); p.closePath(); sh.holes.push(p); }
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), up ? M(tier >= 3 ? 0xe7e5e4 : 0xb98a5a, 0.6) : M(0xd6d3cc, 0.95)); m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2; m.position.y = y; g.add(m);
    };
    for (let lv = 1; lv < floors; lv++) { slab(lv * FH - 0.01, FLIGHTS[lv - 1], false); slab(lv * FH + 0.012, FLIGHTS[lv - 1], true); }
    slab(floors * FH - 0.02, null, false);
    // 계단 구멍 둘레 난간 (위층에서 떨어지지 않게 보이는 난간)
    for (let lv = 1; lv < floors; lv++) { const F = FLIGHTS[lv - 1]; box(Math.abs(F.xt - F.xb), 0.05, 0.05, railM, (F.xb + F.xt) / 2, lv * FH + 0.95, F.z0 === 3.75 ? F.z0 - 0.02 : F.z1 + 0.02, g); }
    // 위층 조명
    W3.upLights = [];
    for (let lv = 1; lv < floors; lv++) for (const x of [-3.5, 3.5]) { if (x < 0) { const l = new THREE.PointLight(0xfff1d6, 0.9, 14, 1.4); l.position.set(0, lv * FH + 2.5, -1); g.add(l); W3.upLights.push(l); } box(0.6, 0.05, 0.6, M(0xffffff, 0.3, { emissive: 0xfff6dd, emissiveIntensity: 0.9 }), x, lv * FH + 2.74, -1, g); }
    // 2층: 서재와 운동방 (책상, 모니터, 책장, 러닝머신, 손님 침대)
    {
      const y = FH, wood = M(0x6b4a2e, 0.6);
      box(1.8, 0.75, 0.8, wood, -5, y + 0.38, -4.2, g); box(0.9, 0.5, 0.05, M(0x111111, 0.3, { emissive: 0x1d4ed8, emissiveIntensity: 0.5 }), -5, y + 1.1, -4.5, g); box(0.5, 0.9, 0.5, M(0x1f2937, 0.6), -5, y + 0.45, -3.4, g); ub(1, -5.9, -4.1, -4.9, -3.1);
      box(3, 2.2, 0.4, wood, -1.8, y + 1.1, -4.75, g); for (let r = 0; r < 4; r++) for (let k = 0; k < 10; k++) box(0.14, 0.38, 0.25, M([0x7f1d1d, 0x1e3a8a, 0x14532d, 0x854d0e, 0x374151][(r * 3 + k) % 5], 0.6), -3.1 + k * 0.28, y + 0.3 + r * 0.52, -4.68, g); ub(1, -3.3, -0.3, -5, -4.5);
      const tm = new THREE.Group(); tm.position.set(4.5, y, -3.4); g.add(tm); box(0.8, 0.15, 1.9, M(0x111111, 0.5), 0, 0.12, 0, tm); box(0.7, 0.02, 1.6, M(0x334155, 0.8), 0, 0.2, 0, tm); for (const sx of [-0.38, 0.38]) box(0.05, 1.2, 0.05, M(0x9ca3af, 0.3, { metalness: 0.7 }), sx, 0.7, -0.85, tm); box(0.8, 0.3, 0.1, M(0x111111, 0.4, { emissive: 0x22c55e, emissiveIntensity: 0.3 }), 0, 1.3, -0.85, tm); ub(1, 4, 5, -4.4, -2.4);
      box(2, 0.5, 2.1, M(0x5b4636, 0.7), 5.4, y + 0.25, 1.8, g); box(1.9, 0.15, 2.0, M(0xf8fafc, 0.9), 5.4, y + 0.55, 1.8, g); box(1.9, 0.06, 1.2, M(0x15803d, 0.8), 5.4, y + 0.65, 2.2, g); ub(1, 4.4, 6.4, 0.75, 2.85);
      const rug = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), M(0x1e3a8a, 1)); rug.rotation.x = -Math.PI / 2; rug.position.set(-2, y + 0.02, -1.5); g.add(rug);
    }
    // 3층 (가장 좋은 집): 라운지 · 당구대 · 바 · 피아노
    if (floors >= 3) {
      const y = FH * 2;
      box(2.6, 0.8, 1.5, M(0x3f2a1e, 0.5), 3.5, y + 0.4, -1.5, g); box(2.4, 0.04, 1.3, M(0x166534, 0.9), 3.5, y + 0.82, -1.5, g); for (let k = 0; k < 6; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), M([0xffffff, 0xdc2626, 0xfacc15, 0x1d4ed8, 0x111111, 0xf97316][k], 0.2)); b.position.set(3 + k * 0.18, y + 0.88, -1.5 + (k % 2) * 0.2); g.add(b); } ub(2, 2.1, 4.9, -2.3, -0.7);
      box(3.5, 1.1, 0.6, M(0x111827, 0.3), -4.3, y + 0.55, -4.4, g); box(3.6, 0.06, 0.7, M(0xd4a017, 0.3, { metalness: 0.8 }), -4.3, y + 1.12, -4.4, g); for (let k = 0; k < 7; k++) { const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), M([0x15803d, 0x7f1d1d, 0xa16207][k % 3], 0.1, { transparent: true, opacity: 0.85 })); bt.position.set(-5.8 + k * 0.45, y + 1.45, -4.85); g.add(bt); } box(3.6, 0.05, 0.25, M(0x3f2a1e, 0.5), -4.3, y + 1.28, -4.85, g); ub(2, -6.1, -2.5, -4.9, -4);
      const pn = new THREE.Group(); pn.position.set(-4.5, y, 2.2); pn.rotation.y = 0.4; g.add(pn); box(1.5, 0.3, 1.8, M(0x0b0b0b, 0.15), 0, 0.85, 0, pn); box(1.4, 0.05, 0.25, M(0xffffff, 0.3), 0, 0.98, -0.85, pn); for (const [x, z] of [[-0.6, -0.7], [0.6, -0.7], [0, 0.7]]) box(0.1, 0.7, 0.1, M(0x0b0b0b, 0.2), x, 0.35, z, pn); ub(2, -5.6, -3.4, 1.1, 3.3);
      box(2.8, 0.45, 1, M(0xf5f5f4, 0.8), 1, y + 0.25, 3.8, g); ub(2, -0.4, 2.4, 3.3, 4.3);
    }
  }
  // 계단을 오르내리면 P.fy(바닥 높이)와 P.lv(층)이 바뀐다
  function houseFloor() {
    const floors = homeFloors(); let lv = P.lv || 0;
    const inHouse = P.x > -7 && P.x < 7 && P.z > -5 && P.z < 5.2;
    if (!inHouse) { P.lv = 0; if (!P.swim) P.fy = 0; return; }
    const inR = F => P.x >= Math.min(F.xb, F.xt) && P.x <= Math.max(F.xb, F.xt) && P.z >= F.z0 && P.z <= F.z1;
    const tOf = F => clamp((P.x - F.xb) / (F.xt - F.xb), 0, 1);
    let y = lv * 2.8;
    if (lv < floors - 1 && inR(FLIGHTS[lv])) { const t = tOf(FLIGHTS[lv]); y = lv * 2.8 + t * 2.8; if (t > 0.96) lv++; }
    else if (lv >= 1 && inR(FLIGHTS[lv - 1])) { const t = tOf(FLIGHTS[lv - 1]); y = (lv - 1) * 2.8 + t * 2.8; if (t < 0.04) lv--; }
    P.lv = lv; P.fy = y;
  }
  // 운전석 계기판: 속도계와 rpm 바늘, 가운데 디지털 속도
  function drawGauge() {
    const G = W3.gauge, kmh = Math.round(Math.abs(C.speed) * 3.6);
    if (kmh === G.last) return; G.last = kmh;
    const x = G.c.getContext('2d'), w = G.c.width, h = G.c.height;
    x.fillStyle = '#05070b'; x.fillRect(0, 0, w, h);
    const dial = (cx, val, max, label, ticks) => {
      const R = 78, a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
      x.strokeStyle = '#334155'; x.lineWidth = 6; x.beginPath(); x.arc(cx, 100, R, a0, a1); x.stroke();
      x.strokeStyle = '#e2e8f0'; x.lineWidth = 3; x.fillStyle = '#cbd5e1'; x.font = '15px sans-serif'; x.textAlign = 'center';
      for (let i = 0; i <= ticks; i++) { const a = a0 + (a1 - a0) * i / ticks; x.beginPath(); x.moveTo(cx + Math.cos(a) * (R - 12), 100 + Math.sin(a) * (R - 12)); x.lineTo(cx + Math.cos(a) * R, 100 + Math.sin(a) * R); x.stroke(); x.fillText(String(Math.round(max * i / ticks)), cx + Math.cos(a) * (R - 26), 105 + Math.sin(a) * (R - 26)); }
      const a = a0 + (a1 - a0) * Math.min(1, val / max);
      x.strokeStyle = '#ef4444'; x.lineWidth = 4; x.beginPath(); x.moveTo(cx, 100); x.lineTo(cx + Math.cos(a) * (R - 6), 100 + Math.sin(a) * (R - 6)); x.stroke();
      x.fillStyle = '#ef4444'; x.beginPath(); x.arc(cx, 100, 7, 0, 7); x.fill();
      x.fillStyle = '#94a3b8'; x.font = '13px sans-serif'; x.fillText(label, cx, 160);
    };
    const rpm = Math.min(8, 0.8 + (Math.abs(C.speed) % 14) / 14 * 5 + Math.abs(C.speed) / 30);
    dial(100, rpm, 8, 'x1000 rpm', 8); dial(412, kmh, 240, 'km/h', 12);
    x.fillStyle = '#e2e8f0'; x.font = 'bold 48px sans-serif'; x.textAlign = 'center'; x.fillText(String(kmh), w / 2, 92);
    x.fillStyle = '#94a3b8'; x.font = '16px sans-serif'; x.fillText('km/h', w / 2, 116); x.fillStyle = '#22c55e'; x.fillText(C.speed < -0.2 ? 'R' : 'D', w / 2, 150);
    G.t.needsUpdate = true;
  }
  // 산 가전제품을 집 안에 놓는다
  function appsLook() {
    if (W3.appsG) { scene.remove(W3.appsG); for (const b of W3.appBlocks || []) { const i = walkBoxes.indexOf(b); if (i >= 0) walkBoxes.splice(i, 1); } }
    const g = W3.appsG = new THREE.Group(); scene.add(g); W3.appBlocks = [];
    const pk = STORY.perks, white = M(0xf8fafc, 0.4), black = M(0x111111, 0.3), steel = M(0xcbd5e1, 0.25, { metalness: 0.8 });
    const led = c => M(0x000000, 0.3, { emissive: c, emissiveIntensity: 0.9 });
    if (W3.fridgeMesh) W3.fridgeMesh.visible = !pk.bigfridge;
    if (pk.bigfridge) { box(0.85, 2.0, 1.1, steel, 6.55, 1.0, 0.6, g); box(0.02, 1.9, 0.02, black, 6.12, 1.0, 0.6, g); for (const z of [0.42, 0.78]) box(0.04, 0.6, 0.03, black, 6.1, 1.2, z, g); box(0.02, 0.25, 0.18, led(0x38bdf8), 6.12, 1.45, 0.3, g); }
    if (pk.purifier) { box(0.25, 0.42, 0.4, white, 6.65, 1.16, -1.9, g); box(0.05, 0.05, 0.12, steel, 6.5, 1.2, -1.9, g); box(0.02, 0.06, 0.08, led(0x22d3ee), 6.52, 1.3, -1.9, g); }
    if (pk.coffeem) { box(0.3, 0.38, 0.35, black, 6.65, 1.14, -3.6, g); box(0.2, 0.08, 0.06, steel, 6.5, 1.0, -3.6, g); box(0.03, 0.05, 0.1, led(0xf59e0b), 6.49, 1.25, -3.6, g); }
    if (pk.bigtv) { box(3.8, 2.15, 0.06, black, 3, 1.55, -4.62, g); const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.05), new THREE.MeshBasicMaterial({ map: W3.tvT, toneMapped: false })); scr.position.set(3, 1.55, -4.585); g.add(scr); }
    if (pk.console) { box(0.4, 0.08, 0.3, black, 3.9, 0.55, -4.55, g); box(0.02, 0.01, 0.2, led(0x60a5fa), 3.7, 0.59, -4.55, g); for (const x of [2.2, 2.5]) box(0.14, 0.04, 0.09, black, x, 0.43, -1.9, g); }
    if (pk.aircon) { box(0.45, 1.8, 0.38, white, -0.4, 0.9, -4.6, g); box(0.35, 0.5, 0.02, M(0xe2e8f0, 0.3), -0.4, 1.35, -4.4, g); box(0.1, 0.04, 0.02, led(0x22c55e), -0.4, 1.7, -4.4, g); W3.appBlocks.push(block(-0.65, -0.15, -4.8, -4.4)); }
    if (pk.airpur) { box(0.4, 0.8, 0.4, white, -6.5, 0.4, -4.4, g); box(0.3, 0.02, 0.3, M(0x94a3b8, 0.5), -6.5, 0.81, -4.4, g); box(0.08, 0.03, 0.02, led(0x22c55e), -6.5, 0.7, -4.19, g); W3.appBlocks.push(block(-6.75, -6.25, -4.65, -4.15)); }
    if (pk.massage) {
      const mc = M(0x3f2a1e, 0.5), c = new THREE.Group(); c.position.set(0.3, 0, -2.6); c.rotation.y = 0.5; g.add(c);
      box(0.8, 0.45, 1.1, mc, 0, 0.23, 0, c); box(0.8, 1.1, 0.3, mc, 0, 0.95, 0.45, c); box(0.18, 0.35, 0.9, mc, -0.45, 0.6, 0, c); box(0.18, 0.35, 0.9, mc, 0.45, 0.6, 0, c); box(0.6, 0.3, 0.5, mc, 0, 0.2, -0.7, c);
      W3.appBlocks.push(block(-0.3, 0.9, -3.3, -1.9));
    }
    if (pk.yardbot) { const rb = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 20), M(0x334155, 0.4)); rb.position.set(-2, 0.06, 8.5); g.add(rb); box(0.1, 0.02, 0.1, led(0x22c55e), -2, 0.13, 8.5, g); }
  }
  // 차 모양 (종류마다 다름). g 그룹에 붙이고, 전조등·후미등 재질을 돌려준다
  function carModel(spec, g, headM, tailM) {
    const S = CAR_SHAPES[spec.kind] || CAR_SHAPES.sedan, sup = spec.kind === 'super', W = S.w, half = W / 2;
    const paint = M(spec.col, sup ? 0.18 : 0.28, { metalness: sup ? 0.35 : 0.55 }), glass = M(0x0b1220, 0.05, { metalness: 0.8 });
    const black = M(0x0b0b0b, 0.45), trimB = M(0x1f2937, 0.5), chrome = M(0xd1d5db, 0.18, { metalness: 0.9 });
    const mesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); g.add(m); return m; };
    // 차체와 유리 (윤곽을 뽑아낸 둥근 모양)
    mesh(extrudeSide(S.body, W, 0.07), paint);
    mesh(extrudeSide(S.cab, W * (sup ? 0.8 : 0.86), 0.05), glass);
    const zs = S.body.map(p => p[0]), zMin = Math.min(...zs), zMax = Math.max(...zs), len = zMax - zMin;
    const cab = S.cab, cF = cab[cab.length - 1], cT = cab[cab.length - 2], cR = cab[1];
    // 지붕 (차체 색, 슈퍼카는 검정) + A 필러
    const roofLen = Math.abs(cT[0] - cR[0]);
    box(W * (sup ? 0.74 : 0.82), 0.04, roofLen, sup ? black : paint, 0, Math.max(cT[1], cR[1]) + 0.025, (cT[0] + cR[0]) / 2, g);
    for (const sx of [-1, 1]) {
      const pl = box(0.07, Math.hypot(cT[0] - cF[0], cT[1] - cF[1]), 0.07, sup ? black : paint, sx * W * (sup ? 0.39 : 0.42), (cT[1] + cF[1]) / 2, (cT[0] + cF[0]) / 2, g);
      pl.rotation.x = Math.atan2(cT[0] - cF[0], cT[1] - cF[1]);
      // 사이드미러
      const mr = box(0.2, 0.12, 0.1, sup ? black : paint, sx * (half + 0.1), cF[1] + 0.12, cF[0] - 0.15, g); mr.rotation.y = sx * 0.2;
      box(0.17, 0.09, 0.01, M(0x9ca3af, 0.05, { metalness: 0.9 }), sx * (half + 0.1), cF[1] + 0.12, cF[0] - 0.21, g);
      // 문 손잡이, 아래 사이드 스커트
      if (!sup) box(0.02, 0.03, 0.18, chrome, sx * (half + 0.01), 0.82, -0.1, g);
      box(0.04, 0.1, len * 0.55, trimB, sx * (half + 0.0), 0.33, 0, g);
    }
    // 바퀴: 타이어 + 휠 (5스포크) + 바퀴집(검은 테두리)
    const tireM = M(0x111111, 0.85), rimM = sup ? M(0x27272a, 0.25, { metalness: 0.85 }) : M(0xcbd5e1, 0.2, { metalness: 0.85 });
    for (const [sx, z] of [[-1, S.wz], [1, S.wz], [-1, -S.wz], [1, -S.wz]]) {
      const wg = new THREE.Group(); wg.position.set(sx * (half - 0.12), S.r, z); g.add(wg);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(S.r, S.r, 0.26, 22), tireM); t.rotation.z = Math.PI / 2; wg.add(t);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(S.r * 0.66, S.r * 0.66, 0.27, 18), rimM); rim.rotation.z = Math.PI / 2; wg.add(rim);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(S.r * 0.5, S.r * 0.5, 0.275, 18), M(0x1f2937, 0.5)); hub.rotation.z = Math.PI / 2; wg.add(hub);
      for (let k = 0; k < 5; k++) { const sp = box(0.03, S.r * 0.95, 0.06, rimM, sx * 0.14, 0, 0, wg); sp.rotation.x = k * Math.PI * 2 / 5; }
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(S.r + 0.07, S.r + 0.07, W - 0.02, 20, 1, true, -Math.PI / 2, Math.PI), M(0x0b0b0b, 0.8, { side: THREE.DoubleSide })); arch.rotation.z = Math.PI / 2; arch.position.set(0, S.r, z); g.add(arch);
    }
    headM = headM || M(0xffffff, 0.2, { emissive: 0xfff3c4, emissiveIntensity: 0.2 });
    tailM = tailM || M(0x7f1d1d, 0.3, { emissive: 0xff2020, emissiveIntensity: 0.4 });
    // 앞·뒤 높이 (윤곽에서 찾기)
    const frontY = S.body.filter(p => p[0] > zMax - 0.35).reduce((a, p) => Math.max(a, p[1]), 0), rearY = S.body.filter(p => p[0] < zMin + 0.35).reduce((a, p) => Math.max(a, p[1]), 0);
    if (sup) {
      // 날카로운 Y자 주간등 + 얇은 헤드램프, 큰 범퍼 흡기구, 옆구리 흡기구, 엔진 덮개 루버, 낮은 날개, 디퓨저
      for (const sx of [-1, 1]) {
        const hl = box(0.5, 0.05, 0.25, headM, sx * 0.62, 0.62, zMax - 0.38, g); hl.rotation.x = 0.55; hl.rotation.y = sx * 0.25;
        const y1 = box(0.05, 0.16, 0.03, headM, sx * 0.48, 0.58, zMax - 0.3, g); y1.rotation.z = sx * 0.6;
        box(0.5, 0.18, 0.04, black, sx * 0.62, 0.36, zMax + 0.01, g);
        const intake = box(0.05, 0.32, 0.7, black, sx * (half + 0.01), 0.62, -0.55, g); intake.rotation.x = -0.35;
        box(0.4, 0.07, 0.05, tailM, sx * 0.6, 0.62, zMin - 0.005, g);
      }
      box(0.6, 0.14, 0.04, black, 0, 0.35, zMax + 0.01, g);
      for (let k = 0; k < 5; k++) box(0.9, 0.015, 0.06, black, 0, 0.935, -1.5 + k * 0.13, g);
      box(1.8, 0.05, 0.32, black, 0, 0.98, zMin + 0.28, g); for (const sx of [-0.6, 0.6]) box(0.05, 0.16, 0.12, black, sx, 0.88, zMin + 0.28, g);
      box(W - 0.3, 0.12, 0.3, black, 0, 0.26, zMin + 0.1, g); box(W - 0.2, 0.04, 0.35, black, 0, 0.22, zMax - 0.1, g);
    } else {
      for (const sx of [-1, 1]) {
        const hl = box(0.42, 0.13, 0.12, headM, sx * (half - 0.38), frontY - 0.12, zMax - 0.06, g); hl.rotation.x = 0.3;
        box(0.38, 0.12, 0.05, tailM, sx * (half - 0.33), rearY - 0.1, zMin - 0.005, g);
      }
      box(W * 0.45, 0.16, 0.04, spec.kind === 'ev' ? paint : black, 0, Math.max(0.42, frontY - 0.28), zMax + 0.01, g); // 그릴
      box(0.5, 0.12, 0.02, M(0xf8fafc, 0.5), 0, 0.42, zMax + 0.025, g); box(0.5, 0.12, 0.02, M(0xf8fafc, 0.5), 0, rearY - 0.32, zMin - 0.02, g); // 번호판
      if (spec.kind === 'ev') box(W - 0.4, 0.035, 0.03, headM, 0, frontY - 0.05, zMax - 0.02, g);
      if (spec.kind === 'suv') { for (const sx of [-0.62, 0.62]) box(0.05, 0.05, 2.4, chrome, sx, 1.84, -0.4, g); }
      if (spec.kind === 'sport') { box(1.6, 0.05, 0.3, black, 0, rearY + 0.2, zMin + 0.25, g); for (const sx of [-0.55, 0.55]) box(0.05, 0.2, 0.1, black, sx, rearY + 0.1, zMin + 0.25, g); }
    }
    return { headM, tailM, D: { w: W, len, cw: W * 0.86, r: S.r } };
  }
  function buildCar() {
    const old = carMesh, spec = CARS[STORY.car || 0];
    const g = new THREE.Group(); scene.add(g);
    // 전조등·후미등 재질은 다른 차들과 같이 쓴다 (밤에 한꺼번에 켜짐)
    if (!W3.headM) { W3.headM = M(0xffffff, 0.2, { emissive: 0xfff3c4, emissiveIntensity: 0.2 }); W3.tailM = M(0x7f1d1d, 0.3, { emissive: 0xff2020, emissiveIntensity: 0.4 }); }
    const { D } = carModel(spec, g, W3.headM, W3.tailM);
    const spot = new THREE.SpotLight(0xfff2cc, 0, 70, 0.55, 0.5, 1.2); spot.position.set(0, 0.8, D.len / 2); g.add(spot);
    const tgt = new THREE.Object3D(); tgt.position.set(0, 0, 22); g.add(tgt); spot.target = tgt;
    if (old && W3.headLight) spot.intensity = W3.headLight.intensity;
    W3.headLight = spot;
    // 1인칭 운전석: 실제 차 안처럼 대시보드, 계기판(속도에 따라 바늘이 움직임), 핸들을 잡은 두 손, A 필러, 룸미러, 사이드미러
    // 운전석은 오른쪽(+x 0.42) — 카메라 위치와 같다. 모두 눈높이(spec.eye)에 맞춘다
    const dash = new THREE.Group(); g.add(dash);
    const E = spec.eye, DX = 0.42, dk = M(0x1a1c20, 0.75), dk2 = M(0x2a2d33, 0.7), soft = M(0x3a3d44, 0.85);
    const dTop = E - 0.3;
    // 대시보드 (앞유리 아래 넓은 판 + 위쪽 패드)
    box(1.76, 0.36, 0.55, dk, 0, dTop - 0.18, 0.92, dash);
    const pad = box(1.76, 0.05, 0.5, soft, 0, dTop + 0.02, 0.85, dash); pad.rotation.x = -0.12;
    // 계기판 덮개와 계기판 (캔버스로 그린 속도계·rpm)
    const hood = box(0.62, 0.1, 0.2, dk, DX, dTop + 0.05, 0.74, dash); hood.rotation.x = 0.25;
    const gc = document.createElement('canvas'); gc.width = 512; gc.height = 192; const gT = new THREE.CanvasTexture(gc);
    const clus = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.21), new THREE.MeshBasicMaterial({ map: gT, toneMapped: false })); clus.position.set(DX, dTop - 0.06, 0.6); clus.rotation.y = Math.PI; clus.rotation.x = 0.18; dash.add(clus);
    W3.gauge = { c: gc, t: gT, last: -1 };
    // 가운데 화면 (내비게이션)과 송풍구
    const navT = canvasTex(256, 160, (x, w, h) => { x.fillStyle = '#0b1220'; x.fillRect(0, 0, w, h); x.strokeStyle = '#334155'; x.lineWidth = 3; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(0, 20 + i * 26); x.lineTo(w, 10 + i * 30); x.stroke(); } x.strokeStyle = '#38bdf8'; x.lineWidth = 8; x.beginPath(); x.moveTo(w * 0.5, h); x.lineTo(w * 0.5, h * 0.5); x.lineTo(w * 0.8, h * 0.2); x.stroke(); x.fillStyle = '#f97316'; x.beginPath(); x.moveTo(w * 0.5, h * 0.78); x.lineTo(w * 0.46, h * 0.9); x.lineTo(w * 0.54, h * 0.9); x.fill(); x.fillStyle = '#e2e8f0'; x.font = 'bold 18px sans-serif'; x.fillText('경기장까지', 10, 22); });
    const nav = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), new THREE.MeshBasicMaterial({ map: navT, toneMapped: false })); nav.position.set(-0.02, dTop - 0.12, 0.61); nav.rotation.y = Math.PI; nav.rotation.x = 0.15; dash.add(nav);
    box(0.34, 0.23, 0.04, dk2, -0.02, dTop - 0.12, 0.645, dash);
    for (const x of [-0.72, -0.25, 0.2, 0.78]) { const v = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 16), M(0x9ca3af, 0.3, { metalness: 0.8 })); v.position.set(x, dTop - 0.05, 0.645); dash.add(v); box(0.07, 0.07, 0.02, dk2, x, dTop - 0.05, 0.655, dash); }
    // 기어 레버 콘솔
    box(0.28, 0.25, 0.9, dk2, -0.02, E - 0.85, 0.1, dash);
    // 핸들 (돌아간다) + 두 손과 팔뚝 (핸들과 같이 돈다)
    const wg = new THREE.Group(); wg.position.set(DX, E - 0.3, 0.46); wg.rotation.x = -0.42; dash.add(wg);
    const rimW = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.024, 10, 36), M(0x111111, 0.55)); wg.add(rimW);
    const hubW = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.05, 20), M(0x1f2937, 0.4)); hubW.rotation.x = Math.PI / 2; wg.add(hubW);
    box(0.05, 0.02, 0.006, M(0xcbd5e1, 0.2, { metalness: 0.9 }), 0, 0, -0.03, wg);
    for (const a of [Math.PI / 2 + 0.25, -Math.PI / 2 - 0.25, Math.PI]) { const sp = box(0.16, 0.035, 0.025, M(0x1f2937, 0.5), Math.cos(a + Math.PI / 2) * 0.1, Math.sin(a + Math.PI / 2) * 0.1, 0, wg); sp.rotation.z = a + Math.PI / 2; }
    const skin = M(0xe0b18e, 0.75), sleeve = M(0x1e293b, 0.85);
    for (const sx of [-1, 1]) {
      const a = sx > 0 ? 0.6 : Math.PI - 0.6; // 10시·2시 방향을 잡는다
      const hx = Math.cos(a) * 0.185, hy = Math.sin(a) * 0.185;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), skin); hand.scale.set(1.05, 1.35, 0.9); hand.position.set(hx, hy, -0.025); wg.add(hand);
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8), skin); thumb.position.set(hx - sx * 0.035, hy + 0.01, -0.04); thumb.rotation.z = sx * 0.9; wg.add(thumb);
      // 팔뚝: 손에서 몸 쪽(아래·뒤)으로
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.048, 0.42, 10), skin); arm.position.set(hx, hy - 0.15, -0.17); arm.rotation.set(0.85, 0, 0); wg.add(arm);
      const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.3, 10), sleeve); sl.position.set(hx, hy - 0.4, -0.45); sl.rotation.set(0.85, 0, 0); wg.add(sl);
    }
    // A 필러, 천장, 룸미러, 운전석 문
    for (const sx of [-1, 1]) { const pl = box(0.09, 0.85, 0.1, dk, sx * 0.86, E + 0.05, 0.62, dash); pl.rotation.x = -0.75; pl.rotation.z = -sx * 0.08; }
    box(1.8, 0.05, 1.4, M(0x9ca3af, 0.95), 0, E + 0.42, -0.3, dash);
    box(1.8, 0.07, 0.08, dk, 0, E + 0.38, 0.38, dash);
    box(0.28, 0.08, 0.03, M(0x0b0b0b, 0.3), 0, E + 0.27, 0.42, dash); box(0.25, 0.06, 0.005, M(0x94a3b8, 0.05, { metalness: 1 }), 0, E + 0.27, 0.405, dash); box(0.02, 0.1, 0.02, dk, 0, E + 0.33, 0.43, dash);
    box(0.06, 0.32, 1.3, soft, 0.9, E - 0.58, -0.05, dash); box(0.05, 0.04, 1.2, dk, 0.88, E - 0.4, -0.05, dash); // 문 안쪽 + 팔걸이
    box(0.06, 0.32, 1.3, soft, -0.9, E - 0.58, -0.05, dash);
    // 바깥 사이드미러 (창 밖으로 보이게)
    for (const sx of [-1, 1]) { box(0.22, 0.14, 0.1, M(spec.col, 0.3, { metalness: 0.5 }), sx * 1.08, E - 0.25, 0.55, dash); box(0.19, 0.11, 0.01, M(0x9ca3af, 0.02, { metalness: 1 }), sx * 1.08, E - 0.25, 0.495, dash); }
    const hoodP = box(1.7, 0.05, 1.7, M(spec.col, 0.35, { metalness: 0.4 }), 0, dTop - 0.16, 2.05, dash); hoodP.rotation.x = 0.1;
    dash.visible = false; W3.dash = dash; W3.wheel = wg;
    if (old) { g.position.copy(old.position); g.rotation.copy(old.rotation); scene.remove(old); }
    carMesh = g;
  }

  // ---------- 길, 동네, 경기장 ----------
  // ---------- 도로망 ----------
  // ROADS[0] = 큰길(왕복 4차선), 교차로마다 옆길(왕복 2차선), 마트 쪽 우회도로(왕복 4차선)
  const ROAD_PTS = [[-166, 24], [-130, 24], [4, 24], [92, 24], [142, 48], [166, 110], [170, 190], [206, 246], [300, 268], [426, 270]];
  const ROADS = [];
  // 옆길: 큰길 위 교차점(at)에서 양쪽으로 a, b만큼. 끝은 모두 다른 길과 이어진다
  const CROSS_SPEC = [{ at: [71, 22], a: 86, b: 106 }, { at: [168, 123], a: 152, b: 130 }, { at: [240, 260], a: 145, b: 120 }];
  function makeRoad(ptsIn, half, lanes, name, n) {
    const curve = new THREE.CatmullRomCurve3(ptsIn.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal');
    const len = curve.getLength(), cnt = n || Math.max(8, Math.round(len / 0.95));
    const pts = curve.getSpacedPoints(cnt);
    const nrm = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
      return [-tz / l, tx / l];
    });
    const rd = { pts, nrm, len, seg: len / (pts.length - 1), half, lanes, name, gaps: [] };
    ROADS.push(rd);
    return rd;
  }
  function roadTex(lanesPerDir) {
    // 가로 = 도로 폭 전체, 세로 = 16m
    return canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = '#3b3e44'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},.06)`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      x.fillStyle = '#f5f5f4'; x.fillRect(4, 0, 4, h); x.fillRect(w - 8, 0, 4, h);
      x.fillStyle = '#facc15'; x.fillRect(w / 2 - 5, 0, 3, h); x.fillRect(w / 2 + 2, 0, 3, h);
      if (lanesPerDir > 1) { x.fillStyle = '#f5f5f4'; for (const fx of [0.25, 0.75]) for (let y = 0; y < h; y += 128) x.fillRect(w * fx - 2, y, 4, 72); }
    }, true);
  }
  function buildRoads() {
    ROADS.length = 0;
    road = makeRoad(ROAD_PTS, 7, [1.75, 5.25], '큰길', 760);
    // 옆길: 큰길과 직각으로 지나간다
    for (const c of CROSS_SPEC) {
      const i = nearOn(road, c.at[0], c.at[1])[1], p = road.pts[i], n = road.nrm[i];
      const rd = makeRoad([[p.x - n[0] * c.a, p.z - n[1] * c.a], [p.x, p.z], [p.x + n[0] * c.b, p.z + n[1] * c.b]], 4, [1.75], '옆길');
      rd.crossAt = { i, s: c.a, main: i * road.seg };
      c.rd = rd;
    }
    // 우회도로: 첫 옆길 끝에서 마트 앞을 지나 경기장 주차장 위쪽까지
    const c1 = CROSS_SPEC[0].rd, st = c1.pts[0];
    makeRoad([[st.x, st.z], [110, -72], [180, -66], [250, -45], [298, 20], [318, 105], [360, 168], [438, 212]], 7, [1.75, 5.25], '우회도로');
    // 서쪽 순환도로: 둘째 옆길 서쪽 끝 → 큰길 시작점 → 우회도로 시작점
    const c2 = CROSS_SPEC[1].rd.pts, w0 = c2[c2.length - 1];
    makeRoad([[w0.x, w0.z], [-60, 132], [-140, 108], [-168, 50], [-168, 0], [-140, -55], [-40, -72], [st.x, st.z]], 4, [1.75], '순환도로');
    // 동쪽 길: 셋째 옆길 남쪽 끝 → 축구장 주차장 아래쪽
    const c3 = CROSS_SPEC[2].rd.pts, e0 = c3[c3.length - 1];
    makeRoad([[e0.x, e0.z], [300, 392], [400, 365], [450, 326]], 4, [1.75], '동쪽길');
    // 큰길과 옆길이 만나는 곳은 인도를 끊는다
    for (const c of CROSS_SPEC) { road.gaps.push([c.rd.crossAt.main - 12, c.rd.crossAt.main + 12]); c.rd.gaps.push([c.rd.crossAt.s - 10, c.rd.crossAt.s + 10]); }
    // 길 끝이 다른 길에 닿는 곳: 양쪽 인도를 끊어 길이 매끄럽게 이어지게
    for (const rd of ROADS) for (const end of [0, 1]) {
      const p = end ? rd.pts[rd.pts.length - 1] : rd.pts[0];
      for (const o of ROADS) {
        if (o === rd) continue;
        const [d, i] = nearOn(o, p.x, p.z);
        if (d > o.half + 1.5) continue;
        rd.gaps.push(end ? [rd.len - o.half - 3, rd.len + 1] : [-1, o.half + 3]);
        o.gaps.push([i * o.seg - rd.half - 3, i * o.seg + rd.half + 3]);
      }
    }
    const sideM = M(0xb8b5ae, 0.95);
    W3.lamps = [];
    const poleM = M(0x4b5563, 0.5, { metalness: 0.4 }); W3.lampHeadM = M(0xffffff, 0.3, { emissive: 0xffe4a8, emissiveIntensity: 0 });
    for (const rd of ROADS) {
      const tex = roadTex(rd.lanes.length);
      ribbon(rd, -rd.half, rd.half, rd === road ? 0.034 : 0.024 + ROADS.indexOf(rd) * 0.0015, M(0xffffff, 0.9, { map: tex }), 16);
      ribbon(rd, rd.half, rd.half + 2.5, 0.08, sideM, 4, true); ribbon(rd, -rd.half - 2.5, -rd.half, 0.08, sideM, 4, true);
      // 가로등
      const step = Math.round(34 / rd.seg);
      for (let i = 6, k = 0; i < rd.pts.length - 6; i += step, k++) {
        const s = i * rd.seg; if (rd.gaps.some(g => s > g[0] - 4 && s < g[1] + 4)) continue;
        const p = rd.pts[i], n = rd.nrm[i], sd = k % 2 ? 1 : -1;
        const x = p.x + n[0] * (rd.half + 2) * sd, z = p.z + n[1] * (rd.half + 2) * sd;
        if (rd !== road && roadEdge(x, z, rd) < 1) continue;
        box(0.18, 6, 0.18, poleM, x, 3, z); block(x - 0.15, x + 0.15, z - 0.15, z + 0.15, true, true);
        const hx = p.x + n[0] * (rd.half - 0.6) * sd, hz = p.z + n[1] * (rd.half - 0.6) * sd;
        box(0.6, 0.16, 0.6, W3.lampHeadM, hx, 6, hz);
        const arm = box(0.1, 0.1, 2.6, poleM, (x + hx) / 2, 6, (z + hz) / 2); arm.rotation.y = Math.atan2(n[0], n[1]);
        W3.lamps.push(glow(hx, 5.8, hz, 6));
      }
    }
  }
  // 길을 따라 띠 모양 바닥 만들기. useGaps면 rd.gaps 구간(교차로)은 비운다
  function ribbon(rd, oA, oB, y, mat, vLen, useGaps) {
    const { pts, nrm } = rd;
    let pos = [], uv = [], idx = [], dist = 0, run = 0;
    const flush = () => {
      if (run >= 2) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        scene.add(new THREE.Mesh(g, mat));
      }
      pos = []; uv = []; idx = []; run = 0;
    };
    mat.side = THREE.DoubleSide;
    pts.forEach((p, i) => {
      if (i) dist += p.distanceTo(pts[i - 1]);
      const s = i * rd.seg;
      if (useGaps && rd.gaps.some(g => s > g[0] && s < g[1])) { flush(); return; }
      const n = nrm[i];
      pos.push(p.x + n[0] * oA, y, p.z + n[1] * oA, p.x + n[0] * oB, y, p.z + n[1] * oB);
      uv.push(0, dist / vLen, 1, dist / vLen);
      if (run) { const a = (run - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      run++;
    });
    flush();
  }
  // 가장 가까운 점 (rd 하나에서)
  function nearOn(rd, x, z) {
    let best = 1e18, bi = 0;
    const pts = rd.pts, st = rd.pts.length > 300 ? 2 : 1;
    for (let i = 0; i < pts.length; i += st) { const dx = pts[i].x - x, dz = pts[i].z - z, d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } }
    return [Math.sqrt(best), bi];
  }
  function roadDist(x, z) { return nearOn(road, x, z); }
  // 어느 도로든 차도 가장자리까지 거리 (차도 위면 음수)
  function roadEdge(x, z, skip) {
    let best = 1e9;
    for (const rd of ROADS) { if (rd === skip) continue; const d = nearOn(rd, x, z)[0] - rd.half; if (d < best) best = d; }
    return best;
  }
  // 차가 들어가도 되는 넓은 땅 (주차장 등)
  const LOTS = [[412, 478, 212, 328], [122, 178, -60, -35], [-78, -54, 8, 17], [322, 345, 48, 112], [85, 135, 133, 148], [201, 220, 303, 347], [-117, -73, 34, 44.5], [91, 129, -92, -82]];
  const inLot = (x, z) => LOTS.some(r => x > r[0] && x < r[1] && z > r[2] && z < r[3]);
  // 건물을 짓지 않을 자리 (집, 편의점, 마트)
  const RESERVED = [[-82, -50, -8, 18], [118, 182, -62, 0], [76, 98, 34, 76], [194, 228, -48, -22], [334, 360, 239, 262], [-66, -46, 30, 47],
    [38, 136, 98, 122], [182, 262, 96, 116], [180, 262, 124, 145], [195, 235, 150, 190], // 먹자골목, 하늘타워
    [-46, -24, 31, 49], [8, 48, 31, 59], [45, 62, 31, 51], [-18, 0, 31, 50], [-158, -108, -48, 16], // 부동산, 자동차 대리점, 서킷 입구, 공항
    [23, 33, 6, 18], [72, 84, 133, 145], [144, 156, 107, 119], [180, 192, -56, -44], [399, 411, 251, 263]]; // 지하철역
  const RESERVED_N = RESERVED.length; // 해외 광장 자리는 다시 지을 때마다 새로 정한다
  const reserved = (x, z, r) => RESERVED.some(q => x > q[0] - r && x < q[1] + r && z > q[2] - r && z < q[3] + r);
  function buildTown() {
    const rnd = (a, b) => a + Math.random() * (b - a);
    // 건물 창문 무늬: 낮에는 유리, 밤에는 몇 칸에 불이 켜진다
    const winTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#c7ccd4'; x.fillRect(0, 0, w, h); for (let yy = 8; yy < h; yy += 16) for (let xx = 6; xx < w; xx += 16) { x.fillStyle = '#6d8199'; x.fillRect(xx, yy, 10, 9); } }, true);
    const litTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); for (let yy = 8; yy < h; yy += 16) for (let xx = 6; xx < w; xx += 16) if (Math.random() < 0.45) { x.fillStyle = Math.random() < 0.7 ? '#ffd890' : '#bfe0ff'; x.fillRect(xx, yy, 10, 9); } }, true);
    const tints = [0xffffff, 0xe8dccb, 0xd5dde8, 0xf1e4d4, 0xcfd8cf, 0xe6d1d1];
    W3.bldMats = [];
    const placed = [];
    // 해외: 랜드마크 광장 자리 (큰길이 보이는 빈 땅)
    W3.plaza = null; RESERVED.length = RESERVED_N;
    if ((STORY.country || 'kr') !== 'kr') {
      const pref = { jp: [60, 70], uk: [230, 200], es: [120, -40], us: [300, 60] }[STORY.country];
      const cands = [];
      for (let x = -100; x <= 540; x += 12) for (let z = -100; z <= 320; z += 12) cands.push([x, z]);
      cands.sort((a, b) => Math.hypot(a[0] - pref[0], a[1] - pref[1]) - Math.hypot(b[0] - pref[0], b[1] - pref[1]));
      for (const [x, z] of cands) {
        const re = roadEdge(x, z);
        if (re < 20 || re > 34 || reserved(x, z, 22) || inLot(x, z) || Math.hypot(x, z) < 70) continue;
        let bad = false;
        for (const id in VENUES) { const V = VENUES[id]; if (Math.hypot(x - V.x, z - V.z) < (V.r || Math.max(V.w, V.d) / 2) + 45) bad = true; }
        if (bad) continue;
        W3.plaza = { x, z }; RESERVED.push([x - 20, x + 20, z - 20, z + 20]); break;
      }
    }
    const ok = (x, z, r) => {
      if (Math.hypot(x, z - 2) < 34 + r) return false;
      for (const id in VENUES) { const V = VENUES[id]; if (V.r ? Math.hypot(x - V.x, z - V.z) < V.r + 14 + r : Math.abs(x - V.x) < V.w / 2 + 8 + r && Math.abs(z - V.z) < V.d / 2 + 8 + r) return false; }
      if (reserved(x, z, r + 2) || inLot(x, z)) return false;
      if (roadEdge(x, z) < r + 4) return false;
      return placed.every(q => Math.hypot(q[0] - x, q[1] - z) > q[2] + r + 3);
    };
    // 건물은 색깔별로 한 덩어리(지오메트리 합치기)로 만들어 수백 채도 가볍게 그린다
    const G = tints.map(() => ({ pos: [], nor: [], uv: [], idx: [] })), R = { pos: [], nor: [], uv: [], idx: [] };
    const face = (g, ps, n, uw, vh, ou, ov) => {
      const b = g.pos.length / 3;
      ps.forEach(p => g.pos.push(p[0], p[1], p[2])); for (let i = 0; i < 4; i++) g.nor.push(n[0], n[1], n[2]);
      g.uv.push(ou, ov, ou + uw, ov, ou + uw, ov + vh, ou, ov + vh); g.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const addBox = (g, x, y0, z, w, h, d, sc, ou, ov, top) => {
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y0 + h, k = sc || 0;
      face(g, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], w * k, h * k, ou, ov);
      face(g, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], d * k, h * k, ou + 0.37, ov);
      face(g, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], w * k, h * k, ou + 0.61, ov);
      face(g, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], d * k, h * k, ou + 0.13, ov);
      if (top) face(g, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], 0, 0, 0, 0);
    };
    let nB = 0;
    // 건물 둘레 보도(포장), 1층 상가 유리와 차양, 옥상 설비
    const ROOF2 = { pos: [], nor: [], uv: [], idx: [] };
    const PAD = { pos: [], nor: [], uv: [], idx: [] }, GL = { pos: [], nor: [], uv: [], idx: [] }, AW = [0, 1, 2, 3].map(() => ({ pos: [], nor: [], uv: [], idx: [] }));
    const CODE = STORY.country || 'kr';
    const tryBuilding = (x, z, w, d, distHome) => {
      // 나라마다 건물 크기와 높이가 다르다
      let h = rnd(7, 16) + (distHome > 220 ? rnd(0, 40) : distHome > 120 ? rnd(0, 14) : 0), tower = false;
      if (CODE === 'jp') { w *= 0.65; d *= 0.65; h = rnd(4.5, 9) + (distHome > 240 && Math.random() < 0.35 ? rnd(10, 30) : 0); }
      else if (CODE === 'uk') { if (Math.random() < 0.6) { w = Math.max(w, d) * 1.5; d = 7; } h = rnd(7, 11) + (Math.random() < 0.08 ? rnd(8, 16) : 0); }
      else if (CODE === 'es') { h = rnd(5, 11) + (Math.random() < 0.06 ? rnd(6, 10) : 0); }
      else if (CODE === 'us') {
        const dt = Math.hypot(x - 300, z - 60); // 다운타운
        if (dt < 170 && Math.random() < 0.8) { tower = true; w = Math.max(w, 14); d = Math.max(d, 14); h = rnd(45, 130) * (1 - dt / 340); }
        else { w *= 0.8; d *= 0.8; h = rnd(4.5, 8); }
      }
      const r = Math.hypot(w, d) / 2;
      if (!ok(x, z, r)) return;
      placed.push([x, z, r + 2]);
      addBox(G[nB % tints.length], x, 0, z, w, h, d, 1 / 8, Math.random(), Math.floor(Math.random() * 8) / 8);
      addBox(R, x, h, z, w + 0.4, 0.5, d + 0.4, 0, 0, 0, true);
      const pw = w + 6, pd = d + 6;
      face(PAD, [[x - pw / 2, 0.02, z + pd / 2], [x + pw / 2, 0.02, z + pd / 2], [x + pw / 2, 0.02, z - pd / 2], [x - pw / 2, 0.02, z - pd / 2]], [0, 1, 0], pw / 3, pd / 3, (x - pw / 2) / 3, (z + pd / 2) / 3);
      // 길가 건물: 1층은 상가 (어두운 유리 + 색 차양)
      if (roadEdge(x, z) < r + 12) { addBox(GL, x, 0, z, w + 0.08, 3.3, d + 0.08, 0, 0, 0); addBox(AW[nB % 4], x, 3.3, z, w + 1.4, 0.25, d + 1.4, 0, 0, 0, true); }
      // 지붕 장식: 일본 기와 처마, 영국 굴뚝, 스페인 테라코타, 미국 고층 계단식 꼭대기
      if (CODE === 'jp') { addBox(ROOF2, x, h, z, w + 1.6, 0.35, d + 1.6, 0, 0, 0, true); addBox(ROOF2, x, h + 0.35, z, w * 0.7, 1.1, d * 0.7, 0, 0, 0, true); addBox(ROOF2, x, h + 1.45, z, w * 0.35, 0.5, d * 0.35, 0, 0, 0, true); }
      else if (CODE === 'uk') { for (const k of [-0.35, 0.35]) addBox(ROOF2, x + (w > d ? w * k : 0), h + 0.5, z + (w > d ? 0 : d * k), 0.9, 2.2, 0.9, 0, 0, 0, true); addBox(ROOF2, x, h + 0.5, z, w * 0.98, 1.2, d * 0.5, 0, 0, 0, true); }
      else if (CODE === 'es') { addBox(ROOF2, x, h + 0.5, z, w + 0.6, 0.6, d + 0.6, 0, 0, 0, true); if (Math.random() < 0.3) addBox(ROOF2, x - w * 0.2, h + 1.1, z, 3, 3, 3, 0, 0, 0, true); }
      else if (CODE === 'us' && tower) { addBox(G[(nB + 2) % tints.length], x, h, z, w * 0.7, h * 0.18, d * 0.7, 1 / 8, 0, 0); addBox(R, x, h * 1.18, z, w * 0.72, 0.5, d * 0.72, 0, 0, 0, true); addBox(R, x, h * 1.18 + 0.5, z, 0.3, 10, 0.3, 0, 0, 0, true); }
      if (CODE === 'kr' && h > 18) { addBox(R, x + w * 0.2, h + 0.5, z - d * 0.15, 2.2, 1.4, 1.6, 0, 0, 0, true); addBox(R, x - w * 0.22, h + 0.5, z + d * 0.2, 1.4, 1.0, 1.4, 0, 0, 0, true); }
      if (CODE === 'kr' && h > 26) { const tx = x - w * 0.25, tz = z - d * 0.25; addBox(R, tx, h + 0.5, tz, 0.25, 2.4, 0.25, 0, 0, 0, true); addBox(R, tx, h + 2.9, tz, 2.4, 1.8, 2.4, 0, 0, 0, true); }
      if (CODE === 'kr' && h > 40) addBox(R, x, h + 0.5, z, 0.2, 7, 0.2, 0, 0, 0, true);
      block(x - w / 2, x + w / 2, z - d / 2, z + d / 2, true, true);
      nB++;
    };
    // 길마다 여러 줄로 (길에서 멀어질수록 한 줄씩 뒤로)
    for (let row = 0; row < 7; row++) for (const rd of ROADS) for (let s0 = 12 + row * 6; s0 < rd.len - 6; s0 += 15 + row) {
      for (const sd of [-1, 1]) {
        if (Math.random() < 0.12) continue;
        const w = rnd(9, 18), d = rnd(9, 18), r = Math.hypot(w, d) / 2;
        const [x, z] = roadAt(s0, (rd.half + 4 + r + row * 21 + rnd(0, 4)) * sd, rd);
        tryBuilding(x, z, w, d, Math.hypot(x, z));
      }
    }
    // 바깥 동네: 바둑판 모양으로 채운다 (예전 건물 수의 약 8배까지)
    for (let gx = -420; gx <= 820; gx += 26) for (let gz = -360; gz <= 620; gz += 26) {
      if (nB >= 600) break;
      if (Math.random() < 0.25) continue;
      tryBuilding(gx + rnd(-6, 6), gz + rnd(-6, 6), rnd(9, 18), rnd(9, 18), Math.hypot(gx, gz));
    }
    W3.nBuildings = nB;
    const toMesh = (g, mat) => {
      if (!g.idx.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2)); geo.setIndex(g.idx);
      geo.computeBoundingSphere(); scene.add(new THREE.Mesh(geo, mat));
    };
    G.forEach((g, i) => { const m = M(tints[i], 0.85, { map: winTex, emissive: 0xffffff, emissiveMap: litTex, emissiveIntensity: 0 }); W3.bldMats.push(m); toMesh(g, m); });
    toMesh(R, M(0x6b7280, 0.8));
    toMesh(ROOF2, M({ jp: 0x374151, uk: 0x3f3f46, es: 0xc2410c, us: 0x64748b }[CODE] || 0x6b7280, 0.85));
    const padT = canvasTex(64, 64, (x, w) => { x.fillStyle = '#b9b4aa'; x.fillRect(0, 0, w, w); x.strokeStyle = '#a19c92'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, w - 2); x.beginPath(); x.moveTo(w / 2, 0); x.lineTo(w / 2, w); x.stroke(); }, true);
    toMesh(PAD, M(0xffffff, 0.95, { map: padT }));
    W3.shopGlassM = M(0x1e293b, 0.15, { metalness: 0.6, emissive: 0xffd9a0, emissiveIntensity: 0 }); toMesh(GL, W3.shopGlassM);
    [0xdc2626, 0x2563eb, 0x16a34a, 0xf59e0b].forEach((c, i) => toMesh(AW[i], M(c, 0.7)));
    // 이웃집
    const houseAt = (x, z, col, ry) => {
      if (reserved(x, z, 5)) return; // 가게(부동산·대리점 등) 자리와 겹치면 짓지 않는다
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
      box(10, 3, 8, M(col, 0.9), 0, 1.5, 0, g);
      for (const s of [-1, 1]) { const r = box(10.8, 0.25, 5, M(0x44403c, 0.85), 0, 3.9, s * 2.2, g); r.rotation.x = s * 0.5; }
      for (const xx of [-2.5, 2.5]) { const wdw = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1), W3.houseWinM); wdw.position.set(xx, 1.7, 4.02); g.add(wdw); }
      block(x - 5.5, x + 5.5, z - 5.5, z + 5.5, true, true);
    };
    houseAt(-34, 0, 0xc7d2fe, 0); houseAt(36, 0, 0xfde68a, 0); houseAt(-100, 0, 0xbbf7d0, 0);
    houseAt(-34, 40, 0xfecaca, Math.PI); houseAt(10, 40, 0xe9d5ff, Math.PI); houseAt(52, 40, 0xd6d3d1, Math.PI);
    // 나무·가로수·덤불·풀 (모두 인스턴스로 한 번에)
    const trunks = [], leaves = [], leafC = [], bushes = [], grass = [], grates = [];
    const LEAF = [0x2f6b2a, 0x3d7d33, 0x4a8a3a, 0x356e2b, 0x5a9a42];
    // 나라마다 나무가 다르다: 일본 벚나무(분홍), 스페인·미국 야자수, 영국 짙은 활엽수
    const LEAVES = { jp: [0xf9a8d4, 0xfbcfe8, 0xf472b6, 0xfdf2f8, 0x4a8a3a], uk: [0x1f4d1a, 0x2a5a22, 0x335f2a], es: [0x3f8f3a, 0x5aa040, 0x4d7c2f], us: [0x3d7d33, 0x5a9a42, 0x2f6b2a] }[STORY.country || 'kr'] || LEAF;
    const palmy = STORY.country === 'es' ? 0.7 : STORY.country === 'us' ? 0.35 : 0;
    const tree = (x, z, h, rr) => {
      if (Math.random() < palmy) {
        // 야자수: 가늘고 긴 줄기 + 납작한 잎
        const ph = h * 2.2, t = matOf(x, ph / 2, z, 0); t.scale(new THREE.Vector3(0.28, ph, 0.28)); trunks.push(t);
        for (let k = 0; k < 2; k++) { const l = matOf(x, ph + 0.1 + k * 0.25, z, Math.random() * 6); l.scale(new THREE.Vector3(rr * 1.5, 0.28, rr * 1.5)); leaves.push(l); leafC.push(LEAVES[Math.floor(Math.random() * LEAVES.length)]); }
        block(x - 0.3, x + 0.3, z - 0.3, z + 0.3, true, true);
        return;
      }
      const t = matOf(x, h / 2, z, 0); t.scale(new THREE.Vector3(0.35, h, 0.35)); trunks.push(t);
      const l = matOf(x, h + rr * 0.55, z, Math.random() * 6); l.scale(new THREE.Vector3(rr, rr * 1.1, rr)); leaves.push(l); leafC.push(LEAVES[Math.floor(Math.random() * LEAVES.length)]);
      block(x - 0.3, x + 0.3, z - 0.3, z + 0.3, true, true);
    };
    for (let k = 0; k < 420; k++) {
      const rd = ROADS[k % ROADS.length], sd = Math.random() < 0.5 ? -1 : 1, off = rd.half + rnd(4, 40);
      const [x0, z0] = roadAt(rnd(0, rd.len), off * sd, rd), x = x0 + rnd(-4, 4), z = z0 + rnd(-4, 4);
      if (!ok(x, z, 1.5)) continue;
      placed.push([x, z, 1.5]); tree(x, z, rnd(2.5, 4.5), rnd(1.6, 2.6));
    }
    // 가로수: 모든 길 양쪽 인도에 17m마다 (집 진입로, 가게 문 앞, 역 입구는 비워 둔다)
    const doors = Object.values(SHOPS).map(S => S.door === 'n' ? [S.doorAt, S.z0] : S.door === 's' ? [S.doorAt, S.z1] : S.door === 'w' ? [S.x0, S.doorAt] : [S.x1, S.doorAt]).concat(STATIONS.map(st => [st.x, st.z]), [[CIRC_GATE.x, CIRC_GATE.z - 8]]);
    const nearDoor = (x, z) => doors.some(([dx, dz]) => Math.hypot(x - dx, z - dz) < 6);
    for (const rd of ROADS) for (let s0 = 15; s0 < rd.len - 8; s0 += 17) for (const sd of [-1, 1]) {
      if (rd.gaps.some(g => s0 > g[0] - 5 && s0 < g[1] + 5)) continue;
      const [x, z] = roadAt(s0, (rd.half + 1.6) * sd, rd);
      if (roadEdge(x, z, rd) < 1.5 || nearCross(x, z, 2) || inLot(x, z) || Math.hypot(x - HOUSE_SPOT.x, z - HOUSE_SPOT.z) < 6 || (x > -1.5 && x < 9.5 && z > 4 && z < 21) || nearDoor(x, z)) continue;
      tree(x, z, rnd(3, 4), rnd(1.4, 1.9));
      const gm = matOf(x, 0.09, z, 0); gm.scale(new THREE.Vector3(1.3, 0.02, 1.3)); grates.push(gm);
    }
    // 나라별 길가 소품: 영국 빨간 공중전화 부스, 일본 자판기, 미국 파란 우체통, 스페인 화분
    const FURN = { uk: { c: 0xdc2626, s: [1.1, 2.5, 1.1], gap: 70 }, jp: { c: 0xf1f5f9, s: [1.0, 1.85, 0.8], gap: 55 }, us: { c: 0x1d4ed8, s: [0.6, 1.1, 0.6], gap: 80 }, es: { c: 0xb45309, s: [1.2, 0.7, 1.2], gap: 45 } }[STORY.country || 'kr'];
    if (FURN) {
      const fm = [], top = [];
      for (const rd of ROADS) for (let s0 = 20; s0 < rd.len - 10; s0 += FURN.gap) {
        const sd = (Math.floor(s0 / FURN.gap) % 2) ? 1 : -1, [x, z] = roadAt(s0, (rd.half + 2.6) * sd, rd);
        if (roadEdge(x, z, rd) < 1.2 || nearCross(x, z, 3) || inLot(x, z) || nearDoor(x, z) || Math.hypot(x - HOUSE_SPOT.x, z - HOUSE_SPOT.z) < 10) continue;
        const m = matOf(x, FURN.s[1] / 2, z, 0); m.scale(new THREE.Vector3(...FURN.s)); fm.push(m);
        if (STORY.country === 'es') { const l = matOf(x, 1.6, z, 0); l.scale(new THREE.Vector3(1.0, 1.0, 1.0)); top.push(l); }
        if (STORY.country === 'jp') { const l = matOf(x, 1.3, z + 0.01, 0); l.scale(new THREE.Vector3(0.9, 0.8, 0.82)); top.push(l); }
        block(x - 0.6, x + 0.6, z - 0.6, z + 0.6, true, true);
      }
      instance(new THREE.BoxGeometry(1, 1, 1), M(FURN.c, 0.5), fm);
      if (top.length) instance(STORY.country === 'es' ? new THREE.IcosahedronGeometry(1, 0) : new THREE.BoxGeometry(1, 1, 1), STORY.country === 'es' ? M(0x4d7c2f, 0.9) : M(0x2563eb, 0.3, { emissive: 0x60a5fa, emissiveIntensity: 0.4 }), top);
    }
    // 덤불과 풀: 길·건물·주차장이 아닌 풀밭에만
    const freeGrass = (x, z, m) => !(x > -14 - m && x < 16 + m && z > -10 - m && z < 14 + m) /* 집·마당·수영장·차고 */ && roadEdge(x, z) > 3 + m && !inLot(x, z) && !reserved(x, z, 1) && placed.every(q => Math.hypot(q[0] - x, q[1] - z) > q[2] + m);
    for (let k = 0; k < 900 && bushes.length < 380; k++) {
      const x = rnd(-260, 640), z = rnd(-200, 480); if (!freeGrass(x, z, 1.5)) continue;
      const b = matOf(x, 0.35, z, Math.random() * 6), sc = rnd(0.6, 1.2); b.scale(new THREE.Vector3(sc * 1.3, sc * 0.8, sc)); bushes.push(b);
    }
    for (let k = 0; k < 5200; k++) {
      const x = rnd(-240, 620), z = rnd(-180, 460); if (roadEdge(x, z) < 3 || inLot(x, z) || reserved(x, z, 0.5)) continue;
      if (x > -10 && x < 10 && z > -8 && z < 8) continue; // 집 안·현관에는 풀 없음
      if ((x > -11 && x < -2.5 && z > 7 && z < 13) || (x > 7.8 && x < 14 && z > -5.5 && z < 5.5)) continue; // 수영장·차고 자리
      if (placed.some(q => Math.abs(q[0] - x) < q[2] && Math.abs(q[1] - z) < q[2])) continue;
      for (let j = 0; j < 3; j++) { const g = matOf(x + rnd(-0.5, 0.5), 0.2, z + rnd(-0.5, 0.5), Math.random() * 6), sc = rnd(0.6, 1.3); g.scale(new THREE.Vector3(sc, sc, sc)); grass.push(g); }
    }
    instance(new THREE.BoxGeometry(1, 1, 1), M(0x6b4423, 0.9), trunks);
    const lim = instance(new THREE.IcosahedronGeometry(1, 0), M(0xffffff, 0.9), leaves);
    if (lim) { const col = new THREE.Color(); leafC.forEach((c, i) => lim.setColorAt(i, col.setHex(c))); }
    instance(new THREE.IcosahedronGeometry(1, 0), M(0x3f7d2c, 0.95), bushes);
    instance(new THREE.ConeGeometry(0.09, 0.45, 3), M(0x6aa84f, 1), grass);
    instance(new THREE.BoxGeometry(1, 1, 1), M(0x3f3f46, 0.7), grates);
    W3.nGrass = grass.length; W3.nTrees = trunks.length;
    const trunkM = M(0x6b4423, 0.9), leafM = [M(0x2f6b2a, 0.9)];
    // 집 앞 나무 두 그루
    for (const [x, z] of [[-4, 9], [10, 9]]) { box(0.4, 3, 0.4, trunkM, x, 1.5, z); const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 0), leafM[0]); lf.position.set(x, 4, z); scene.add(lf); block(x - 0.3, x + 0.3, z - 0.3, z + 0.3, true, true); }
  }
  // ---------- 종목별 경기장 (날마다 다른 곳으로 출근) ----------
  // lot: 주차장 [x0,x1,z0,z1], park: 추천 주차 자리, gate: 입구, out: 입구에서 바깥쪽 방향
  const VENUES = {
    soccer: { kind: 'bowl', x: 525, z: 270, r: 60, lot: [412, 478, 212, 328], park: { x: 441, z: 302.5, yaw: -Math.PI / 2 }, gate: { x: 458, z: 270 }, out: [-1, 0], col: 0xd4d7dd },
    baseball: { kind: 'ballpark', x: 410, z: 80, r: 55, lot: [322, 345, 48, 112], park: { x: 333, z: 98, yaw: Math.PI / 2 }, gate: { x: 349, z: 80 }, out: [-1, 0], col: 0x9fb8a6 },
    basketball: { kind: 'arena', x: 110, z: 185, r: 30, lot: [85, 135, 133, 148], park: { x: 98, z: 140, yaw: 0 }, gate: { x: 110, z: 150.5 }, out: [0, -1], col: 0xf97316 },
    volleyball: { kind: 'gym', x: 175, z: 325, w: 44, d: 32, h: 13, lot: [201, 220, 303, 347], park: { x: 211, z: 314, yaw: -Math.PI / 2 }, gate: { x: 199.5, z: 325 }, out: [1, 0], col: 0x0ea5e9 },
    badminton: { kind: 'hall', x: -95, z: 62, w: 40, d: 28, h: 12, lot: [-117, -73, 34, 44.5], park: { x: -106, z: 39, yaw: 0 }, gate: { x: -95, z: 46.3 }, out: [0, -1], col: 0x8b5cf6 },
    tabletennis: { kind: 'center', x: 110, z: -108, w: 34, d: 24, h: 11, lot: [91, 129, -92, -82], park: { x: 100, z: -87, yaw: Math.PI }, gate: { x: 110, z: -94.3 }, out: [0, 1], col: 0xdc2626 }
  };
  let VEN = VENUES.soccer;
  const venueToday = () => VENUES[STORY.sportOf(STORY.day)];
  function buildVenues() {
    W3.stadLights = []; W3.vSigns = {};
    const ribM = M(0x9ca3af, 0.6, { metalness: 0.3 });
    const ringBlock = (V, rr, n, bs) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = V.x + Math.cos(a) * rr, z = V.z + Math.sin(a) * rr; block(x - bs, x + bs, z - bs, z + bs, true, true); } };
    const tower = (x, z, h, face) => {
      box(1, h, 1, ribM, x, h / 2, z);
      box(8, 4, 1, M(0xffffff, 0.3, { emissive: 0xfff6d8, emissiveIntensity: 0.5 }), x, h + 1, z).lookAt(face[0], 0, face[1]);
      W3.stadLights.push(glow(x, h + 1, z, 30));
    };
    // 간판: 입구 위, 바깥쪽을 본다
    const sign = (id, V, y, w) => {
      const t = canvasTex(1024, 256, () => {}); W3.vSigns[id] = t;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
      const off = V.kind === 'bowl' || V.kind === 'ballpark' || V.kind === 'arena' ? V.r + 3 : (V.out[0] ? V.w : V.d) / 2 + 0.3;
      m.position.set(V.x + V.out[0] * off, y, V.z + V.out[1] * off); m.rotation.y = Math.atan2(V.out[0], V.out[1]); scene.add(m);
      // 입구 문
      box(V.out[0] ? 1.2 : 10, 5, V.out[0] ? 10 : 1.2, M(0x1f2937, 0.6), V.gate.x - V.out[0] * 1.5, 2.5, V.gate.z - V.out[1] * 1.5);
    };
    for (const id in VENUES) {
      const V = VENUES[id];
      if (V.kind === 'bowl') {
        // 축구장: 둥근 대형 스타디움 + 지붕 고리
        const g = new THREE.Group(); g.position.set(V.x, 0, V.z); scene.add(g);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(V.r, V.r - 6, 24, 56, 1, true), M(V.col, 0.7, { side: THREE.DoubleSide })); bowl.position.y = 12; g.add(bowl);
        for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; const r = box(1.2, 27, 1.6, ribM, Math.cos(a) * (V.r + 0.6), 13.5, Math.sin(a) * (V.r + 0.6), g); r.rotation.y = -a; }
        const ring = new THREE.Mesh(new THREE.TorusGeometry(V.r - 2, 2.2, 8, 56), M(0xf8fafc, 0.5)); ring.rotation.x = Math.PI / 2; ring.position.y = 26; g.add(ring);
        for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; tower(V.x + Math.cos(a) * (V.r + 8), V.z + Math.sin(a) * (V.r + 8), 42, [V.x, V.z]); }
        ringBlock(V, V.r - 9, 24, 9); sign(id, V, 13, 32);
      } else if (V.kind === 'ballpark') {
        // 야구장: 홈 뒤쪽만 높은 관중석(부채꼴), 외야는 낮은 초록 담장 + 큰 전광판
        const g = new THREE.Group(); g.position.set(V.x, 0, V.z); scene.add(g);
        const st = new THREE.Mesh(new THREE.CylinderGeometry(V.r, V.r - 10, 20, 40, 1, true, -Math.PI * 0.25, Math.PI * 1.0), M(0x1e3a8a, 0.7, { side: THREE.DoubleSide })); st.position.y = 10; g.add(st);
        const lip = new THREE.Mesh(new THREE.CylinderGeometry(V.r + 0.3, V.r + 0.3, 2, 40, 1, true, -Math.PI * 0.25, Math.PI * 1.0), M(0xf8fafc, 0.5, { side: THREE.DoubleSide })); lip.position.y = 20; g.add(lip);
        const wall = new THREE.Mesh(new THREE.CylinderGeometry(V.r, V.r, 6, 40, 1, true, Math.PI * 0.75, Math.PI * 1.0), M(0x166534, 0.8, { side: THREE.DoubleSide })); wall.position.y = 3; g.add(wall);
        for (let i = 0; i <= 10; i++) { const a = -Math.PI * 0.25 + i / 10 * Math.PI; const r = box(1, 22, 1.4, ribM, Math.sin(a) * (V.r + 0.5), 11, Math.cos(a) * (V.r + 0.5), g); r.rotation.y = a; }
        const sbA = Math.PI * 1.25; // 외야 가운데
        const sb = box(26, 12, 2, M(0x111827, 0.5), Math.sin(sbA) * (V.r - 2), 12, Math.cos(sbA) * (V.r - 2), g); sb.rotation.y = sbA;
        const sbF = box(23, 9, 0.1, M(0x0f172a, 0.3, { emissive: 0x22c55e, emissiveIntensity: 0.35 }), Math.sin(sbA) * (V.r - 3.1), 12.5, Math.cos(sbA) * (V.r - 3.1), g); sbF.rotation.y = sbA;
        for (let i = 0; i < 6; i++) { const a = -Math.PI * 0.2 + i / 5 * Math.PI * 1.4 + Math.PI * 0.1; tower(V.x + Math.sin(a) * (V.r + 6), V.z + Math.cos(a) * (V.r + 6), 36, [V.x, V.z]); }
        ringBlock(V, V.r - 9, 24, 9); sign(id, V, 11, 26);
      } else if (V.kind === 'arena') {
        // 농구 아레나: 둥근 벽 + 납작한 돔 지붕
        const wallM = M(0xf1f5f9, 0.6);
        const w = new THREE.Mesh(new THREE.CylinderGeometry(V.r, V.r, 12, 40, 1, true), M(0xf1f5f9, 0.6, { side: THREE.DoubleSide })); w.position.set(V.x, 6, V.z); scene.add(w);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(V.r + 0.15, V.r + 0.15, 2.2, 40, 1, true), M(V.col, 0.5, { emissive: V.col, emissiveIntensity: 0.25 })); band.position.set(V.x, 9.5, V.z); scene.add(band);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(V.r, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(0xcbd5e1, 0.5, { metalness: 0.4 })); dome.scale.y = 0.32; dome.position.set(V.x, 12, V.z); scene.add(dome);
        for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; box(0.8, 12, 0.8, wallM, V.x + Math.cos(a) * (V.r + 0.4), 6, V.z + Math.sin(a) * (V.r + 0.4)); }
        ringBlock(V, V.r - 5, 18, 5.5); sign(id, V, 15, 22);
      } else {
        // 체육관·실내 홀: 상자 건물 (지붕 모양으로 구별)
        const wallC = { gym: 0xe0f2fe, hall: 0xede9fe, center: 0xfef2f2 }[V.kind];
        box(V.w, V.h, V.d, M(wallC, 0.75), V.x, V.h / 2, V.z);
        box(V.w + 0.3, 1.6, V.d + 0.3, M(V.col, 0.5, { emissive: V.col, emissiveIntensity: 0.2 }), V.x, V.h - 1.6, V.z);
        if (V.kind === 'gym') { const rf = new THREE.Mesh(new THREE.CylinderGeometry(V.d / 2, V.d / 2, V.w, 24, 1, false, 0, Math.PI), M(0x94a3b8, 0.5, { metalness: 0.4, side: THREE.DoubleSide })); rf.rotation.set(0, 0, Math.PI / 2); rf.scale.set(0.35, 1, 1); rf.position.set(V.x, V.h, V.z); scene.add(rf); }
        if (V.kind === 'hall') for (let i = 0; i < 4; i++) { const t = box(V.w / 4, 0.3, V.d * 0.6, M(0x6d28d9, 0.6), V.x - V.w * 3 / 8 + i * V.w / 4, V.h + 1.8, V.z); t.rotation.x = 0.5; box(V.w / 4 - 0.2, 2.6, 0.2, M(0x93c5fd, 0.1, { metalness: 0.5 }), V.x - V.w * 3 / 8 + i * V.w / 4, V.h + 1.3, V.z - V.d * 0.25); }
        if (V.kind === 'center') { box(V.w + 0.6, 0.4, V.d + 0.6, M(0x374151, 0.7), V.x, V.h + 0.2, V.z); for (let i = 0; i < 5; i++) box(V.w + 0.05, 0.5, 0.5, M(i % 2 ? 0xffffff : V.col, 0.6), V.x, 2 + i * 1.6, V.z + V.d / 2 + 0.01); const pd = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 0.5, 24), M(0xdc2626, 0.5)); pd.rotation.x = Math.PI / 2; pd.position.set(V.x + V.w / 2 - 4, V.h + 5, V.z); scene.add(pd); box(1, 5, 0.5, M(0x92400e, 0.6), V.x + V.w / 2 - 4, V.h + 1.5, V.z); }
        // 입구 쪽 유리벽
        const gx = V.out[0] ? V.x + V.out[0] * (V.w / 2 + 0.05) : V.x, gz = V.out[1] ? V.z + V.out[1] * (V.d / 2 + 0.05) : V.z;
        box(V.out[0] ? 0.1 : V.w * 0.8, V.h * 0.45, V.out[0] ? V.d * 0.8 : 0.1, M(0x7dd3fc, 0.1, { metalness: 0.5, emissive: 0x0c4a6e, emissiveIntensity: 0.2 }), gx, V.h * 0.3, gz);
        block(V.x - V.w / 2, V.x + V.w / 2, V.z - V.d / 2, V.z + V.d / 2, true, true);
        sign(id, V, V.h * 0.72, Math.min(24, (V.out[0] ? V.d : V.w) * 0.7));
      }
      // 주차장 바닥 (축구장 주차장은 따로)
      if (id !== 'soccer') {
        const [x0, x1, z0, z1] = V.lot, lw = x1 - x0, ld = z1 - z0;
        const lotT = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#4b4f57'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(241,245,249,.8)'; x.lineWidth = 2; for (let k = 0; k < w; k += 16) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, 40); x.moveTo(k, h); x.lineTo(k, h - 40); x.stroke(); } }, true);
        const lot = new THREE.Mesh(new THREE.PlaneGeometry(lw, ld), M(0xffffff, 0.95, { map: lotT })); lot.rotation.x = -Math.PI / 2; lot.position.set((x0 + x1) / 2, 0.034, (z0 + z1) / 2); scene.add(lot);
      }
    }
    // 축구장 주차장
    const lotT = canvasTex(256, 512, (x, w, h) => { x.fillStyle = '#4b4f57'; x.fillRect(0, 0, w, h); x.strokeStyle = '#f1f5f9'; x.lineWidth = 3; for (let y = 10; y < h; y += 28) { x.beginPath(); x.moveTo(8, y); x.lineTo(70, y); x.moveTo(w - 8, y); x.lineTo(w - 70, y); x.stroke(); } });
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(64, 114), M(0xffffff, 0.95, { map: lotT })); lot.rotation.x = -Math.PI / 2; lot.position.set(445, 0.035, 270); scene.add(lot);
  }
  // 간판: 오늘 경기장은 오늘 경기, 나머지는 이름만
  function drawSign() {
    const today = STORY.sportOf(STORY.day);
    for (const id in W3.vSigns) {
      const t = W3.vSigns[id], c = t.canvas, x = c.getContext('2d'), w = c.width, h = c.height, sp = SPORTS[id];
      x.fillStyle = '#0b1220'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#' + VENUES[id].col.toString(16).padStart(6, '0'); x.fillRect(0, h - 16, w, 16);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#facc15'; x.font = 'bold 84px sans-serif'; x.fillText(`${sp.icon} ${STORY.VENUE[id]}`, w / 2, h * (id === today ? 0.34 : 0.48));
      x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif';
      if (id === today) x.fillText(`오늘 경기 · ${sp.teams[0]} vs ${sp.teams[1]}`, w / 2, h * 0.74);
      t.needsUpdate = true;
    }
  }
  // 경기장 주차장에 서 있는 차들 (축구장 말고)
  function venueParked(list) {
    for (const id in VENUES) {
      if (id === 'soccer') continue;
      const V = VENUES[id], [x0, x1, z0, z1] = V.lot, alongX = x1 - x0 >= z1 - z0;
      const rows = alongX ? [z0 + 2.8, z1 - 2.8] : [x0 + 2.8, x1 - 2.8];
      for (const rc of rows) for (let t = (alongX ? x0 : z0) + 2; t < (alongX ? x1 : z1) - 1.5; t += 3.3) {
        const x = alongX ? t : rc, z = alongX ? rc : t;
        if (Math.hypot(x - V.park.x, z - V.park.z) < 4 || Math.hypot(x - V.gate.x, z - V.gate.z) < 5 || roadEdge(x, z) < 3.5 || Math.random() < 0.3) continue;
        const yaw = alongX ? (rc < (z0 + z1) / 2 ? 0 : Math.PI) : (rc < (x0 + x1) / 2 ? Math.PI / 2 : -Math.PI / 2);
        list.push({ x, z, yaw, type: pickType(false) });
      }
    }
  }

  function buildSky() {
    W3.dayT = canvasTex(512, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h * 0.55); g.addColorStop(0, '#3d7bd4'); g.addColorStop(1, '#cfe4f8'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { const cx = Math.random() * w, cy = h * (0.1 + Math.random() * 0.3); const r = 10 + Math.random() * 26; const gr = x.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(cx - r, cy - r, r * 2, r * 2); } });
    W3.nightT = canvasTex(512, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h * 0.55); g.addColorStop(0, '#02040c'); g.addColorStop(1, '#1a2238'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; for (let i = 0; i < 260; i++) { x.globalAlpha = Math.random(); x.fillRect(Math.random() * w, Math.random() * h * 0.5, 1, 1); } x.globalAlpha = 1; x.fillStyle = '#f8f4dc'; x.beginPath(); x.arc(w * 0.7, h * 0.16, 7, 0, Math.PI * 2); x.fill(); });
    W3.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.MeshBasicMaterial({ map: W3.dayT, side: THREE.BackSide, fog: false, depthWrite: false }));
    W3.sky.position.set(220, 0, 150); scene.add(W3.sky);
    W3.groundM = M(0x5f8f43, 1); const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), W3.groundM); ground.rotation.x = -Math.PI / 2; ground.position.set(220, 0, 150); scene.add(ground);
  }

  // ---------- 같은 모양 여러 개를 한 번에 그리기 (차, 벤치 등) ----------
  const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _mA = new THREE.Matrix4(), _mB = new THREE.Matrix4();
  function matOf(x, y, z, ry, out) { _e.set(0, ry || 0, 0); _q.setFromEuler(_e); _v.set(x, y, z); _s.set(1, 1, 1); return (out || new THREE.Matrix4()).compose(_v, _q, _s); }
  function instance(geo, mat, mats) {
    if (!mats.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, mats.length); im.frustumCulled = false;
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    scene.add(im); return im;
  }
  // ---------- 여러 종류의 차 ----------
  const CAR_COLS = [0xf8fafc, 0x111827, 0x9ca3af, 0x1d4ed8, 0xb91c1c, 0x15803d, 0xca8a04, 0x6b7280, 0x0e7490, 0x7c2d12, 0xe5e7eb, 0x374151];
  // len: 길이, w: 폭, vmax: 최고 속도 범위, big: 넓은 길에만
  const VTYPES = {
    sedan: { len: 4.4, w: 1.9, vmax: [11, 17], weight: 34 },
    suv: { len: 4.7, w: 2.0, vmax: [11, 16], weight: 20 },
    taxi: { len: 4.4, w: 1.9, vmax: [12, 18], weight: 12, cols: [0xf5b800] },
    sport: { len: 4.4, w: 1.95, vmax: [15, 21], weight: 6, cols: [0xdc2626, 0xf97316, 0x111827, 0xfacc15, 0x2563eb] },
    van: { len: 5.1, w: 2.0, vmax: [10, 14], weight: 10, cols: [0xf8fafc, 0xe5e7eb, 0x9ca3af, 0x1e3a8a] },
    truck: { len: 7.6, w: 2.4, vmax: [8, 12], weight: 7, big: true, cols: [0x1d4ed8, 0xb91c1c, 0x15803d, 0xf8fafc] },
    bus: { len: 11.2, w: 2.5, vmax: [8, 11], weight: 5, big: true, cols: [0x16a34a, 0x2563eb, 0x0d9488] }
  };
  for (const k in VTYPES) { const t = VTYPES[k]; t.id = k; const n = Math.max(2, Math.ceil(t.len / 2.4)); t.cr = t.w / 2 - 0.05; t.circ = []; for (let i = 0; i < n; i++) t.circ.push(-t.len / 2 + t.cr * 0.8 + (t.len - t.cr * 1.6) * i / (n - 1)); }
  function pickType(bigOk) {
    const list = Object.values(VTYPES).filter(t => bigOk || !t.big), tot = list.reduce((a, t) => a + t.weight, 0);
    let r = Math.random() * tot;
    for (const t of list) { r -= t.weight; if (r <= 0) return t; }
    return list[0];
  }
  function vehParts(id) {
    const bodyM = () => M(0xffffff, 0.35, { metalness: 0.35 }), glass = M(0x1f2937, 0.15, { metalness: 0.6 });
    const wheel = r => { const g = new THREE.CylinderGeometry(r, r, 0.3, 10); g.rotateZ(Math.PI / 2); return g; };
    const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const lights = (hw, y, z) => [
      { geo: B(0.4, 0.16, 0.05), mat: W3.headM, offs: [[-hw, y, z], [hw, y, z]] },
      { geo: B(0.4, 0.14, 0.05), mat: W3.tailM, offs: [[-hw, y + 0.02, -z], [hw, y + 0.02, -z]] }];
    const wheels = (r, x, zs) => ({ geo: wheel(r), mat: M(0x111111, 0.8), offs: zs.flatMap(z => [[-x, r, z], [x, r, z]]) });
    switch (id) {
      case 'suv': case 'taxi': case 'sport': case 'sedan': {
        // 둥근 차체 (윤곽을 뽑아낸 모양) + 유리 + 바퀴·바퀴집 + 등
        const S = CAR_SHAPES[id], zs = S.body.map(p => p[0]), zMax = Math.max(...zs);
        const fy = S.body.filter(p => p[0] > zMax - 0.35).reduce((a, p) => Math.max(a, p[1]), 0);
        const arch = new THREE.CylinderGeometry(S.r + 0.07, S.r + 0.07, S.w - 0.02, 14, 1, true, -Math.PI / 2, Math.PI); arch.rotateZ(Math.PI / 2);
        const parts = [
          { geo: extrudeSide(S.body, S.w, 0.07), mat: bodyM(), offs: [[0, 0, 0]], body: true },
          { geo: extrudeSide(S.cab, S.w * 0.86, 0.05), mat: glass, offs: [[0, 0, 0]] },
          { geo: arch, mat: M(0x0b0b0b, 0.8, { side: THREE.DoubleSide }), offs: [[0, S.r, S.wz], [0, S.r, -S.wz]] },
          { geo: wheel(S.r), mat: M(0x111111, 0.8), offs: [[-(S.w / 2 - 0.12), S.r, S.wz], [S.w / 2 - 0.12, S.r, S.wz], [-(S.w / 2 - 0.12), S.r, -S.wz], [S.w / 2 - 0.12, S.r, -S.wz]] },
          { geo: (() => { const g = new THREE.CylinderGeometry(S.r * 0.62, S.r * 0.62, 0.31, 12); g.rotateZ(Math.PI / 2); return g; })(), mat: M(0xcbd5e1, 0.25, { metalness: 0.8 }), offs: [[-(S.w / 2 - 0.12), S.r, S.wz], [S.w / 2 - 0.12, S.r, S.wz], [-(S.w / 2 - 0.12), S.r, -S.wz], [S.w / 2 - 0.12, S.r, -S.wz]] },
          { geo: B(S.w * 0.45, 0.15, 0.04), mat: M(0x111111, 0.5), offs: [[0, Math.max(0.42, fy - 0.28), zMax + 0.01]] },
          ...lights(S.w / 2 - 0.38, fy - 0.12, zMax - 0.03)];
        if (id === 'taxi') parts.push({ geo: B(0.7, 0.22, 0.3), mat: M(0xffffff, 0.4, { emissive: 0xfff3b0, emissiveIntensity: 0.6 }), offs: [[0, 1.55, -0.1]] });
        if (id === 'suv') parts.push({ geo: B(0.05, 0.05, 2.4), mat: M(0xd1d5db, 0.2, { metalness: 0.9 }), offs: [[-0.62, 1.84, -0.4], [0.62, 1.84, -0.4]] });
        if (id === 'sport') parts.push({ geo: B(1.6, 0.05, 0.3), mat: M(0x111111, 0.4), offs: [[0, 0.95, -1.95]] });
        return parts;
      }
      case 'van': return [
        { geo: B(2.0, 1.75, 5.0), mat: bodyM(), offs: [[0, 1.2, 0]], body: true },
        { geo: B(1.9, 0.7, 0.06), mat: glass, offs: [[0, 1.55, 2.51]] },
        { geo: B(2.02, 0.5, 1.4), mat: glass, offs: [[0, 1.6, 1.6]] },
        wheels(0.4, 0.95, [1.7, -1.7]), ...lights(0.7, 0.75, 2.51)];
      case 'truck': return [
        { geo: B(2.3, 2.0, 2.0), mat: bodyM(), offs: [[0, 1.45, 2.7]], body: true },
        { geo: B(2.1, 0.8, 0.06), mat: glass, offs: [[0, 1.95, 3.71]] },
        { geo: B(2.4, 2.7, 5.4), mat: M(0xe5e7eb, 0.6), offs: [[0, 1.85, -1.1]] },
        { geo: B(2.42, 0.25, 7.4), mat: M(0x374151, 0.6), offs: [[0, 0.55, 0]] },
        wheels(0.5, 1.1, [2.7, -0.4, -2.8]), ...lights(0.8, 0.9, 3.71)];
      case 'bus': return [
        { geo: B(2.5, 2.8, 11), mat: bodyM(), offs: [[0, 1.85, 0]], body: true },
        { geo: B(2.54, 0.95, 9.6), mat: glass, offs: [[0, 2.35, -0.4]] },
        { geo: B(2.3, 1.5, 0.06), mat: glass, offs: [[0, 2.15, 5.51]] },
        { geo: B(2.52, 0.06, 11.02), mat: M(0xffffff, 0.5), offs: [[0, 1.4, 0]] },
        { geo: B(1.4, 0.32, 0.06), mat: M(0x111111, 0.3, { emissive: 0xff9f1a, emissiveIntensity: 0.8 }), offs: [[0, 3.0, 5.52]] },
        wheels(0.55, 1.15, [3.7, -3.4]), ...lights(0.9, 0.75, 5.51)];
      default: return vehParts('sedan');
    }
  }
  // 같은 종류 n대를 한 번에 그리는 묶음
  function makeFleet(type, n) {
    const col = new THREE.Color(), cols = type.cols || CAR_COLS;
    const f = { n, type, parts: vehParts(type.id).map(p => {
      const im = new THREE.InstancedMesh(p.geo, p.mat, Math.max(1, n * p.offs.length)); im.frustumCulled = false; im.count = n * p.offs.length; scene.add(im);
      if (p.body) for (let i = 0; i < n; i++) im.setColorAt(i, col.setHex(cols[(i * 7 + 3) % cols.length]));
      return { im, offs: p.offs.map(o => new THREE.Matrix4().makeTranslation(o[0], o[1], o[2])) };
    }) };
    return f;
  }
  function setFleet(f, i, x, z, yaw) {
    matOf(x, 0, z, yaw, _mA);
    for (const p of f.parts) p.offs.forEach((o, k) => { _mB.multiplyMatrices(_mA, o); p.im.setMatrixAt(i * p.offs.length + k, _mB); });
  }
  function flushFleet(f) { for (const p of f.parts) p.im.instanceMatrix.needsUpdate = true; }
  // 여러 종류가 섞인 차 목록을 종류별 묶음으로 나눠 만든다. 각 차에 c.fleet, c.fi가 붙는다
  function makeFleets(list) {
    const by = {};
    list.forEach(c => { (by[c.type.id] = by[c.type.id] || []).push(c); });
    return Object.values(by).map(arr => { const f = makeFleet(arr[0].type, arr.length); arr.forEach((c, i) => { c.fleet = f; c.fi = i; }); return f; });
  }

  // 길 위의 위치: s(출발점에서 잰 거리 m), off(+면 진행 방향 오른쪽)
  function roadAt(s, off, rd) {
    rd = rd || road;
    const f = clamp(s / rd.seg, 0, rd.pts.length - 1.001), i = Math.floor(f), k = f - i;
    const a = rd.pts[i], b = rd.pts[i + 1], n = rd.nrm[i];
    const tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
    return [a.x + tx * k + n[0] * off, a.z + tz * k + n[1] * off, tx / l, tz / l];
  }

  // ---------- 교차로와 신호등 ----------
  // 24초 주기: 0~10 큰길 초록, 10~12.5 큰길 노랑, 13.5~21 옆길 초록, 21~23.5 옆길 노랑, 나머지는 모두 빨강
  const TR = { cars: [], cross: [], fleets: [] };
  function buildCross() {
    TR.cross.length = 0;
    const poleM = M(0x374151, 0.5, { metalness: 0.4 }), zebra = M(0xf5f5f4, 0.8);
    const lamp = () => ({ r: M(0x3a0a0a, 0.4, { emissive: 0xff2a2a, emissiveIntensity: 0 }), y: M(0x3a300a, 0.4, { emissive: 0xffc21a, emissiveIntensity: 0 }), g: M(0x0a3a14, 0.4, { emissive: 0x22ff66, emissiveIntensity: 0 }) });
    // 신호등 하나: 기둥(px,pz)에서 팔을 뻗어 머리(hx,hz). face = 차가 오는 쪽 방향
    const signal = (m, px, pz, hx, hz, fx, fz) => {
      box(0.2, 5.8, 0.2, poleM, px, 2.9, pz); block(px - 0.15, px + 0.15, pz - 0.15, pz + 0.15, true, true);
      const arm = box(0.12, 0.12, Math.hypot(hx - px, hz - pz), poleM, (px + hx) / 2, 5.7, (pz + hz) / 2); arm.rotation.y = Math.atan2(hx - px, hz - pz);
      const hs = box(0.5, 1.45, 0.45, M(0x111111, 0.5), hx, 5.6, hz); hs.rotation.y = Math.atan2(fx, fz);
      [[m.r, 6.05], [m.y, 5.6], [m.g, 5.15]].forEach(([mm, y]) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mm); l.position.set(hx + fx * 0.25, y, hz + fz * 0.25); scene.add(l); });
    };
    for (const spec of CROSS_SPEC) {
      const rd = spec.rd, i = rd.crossAt.i, p = road.pts[i], n = road.nrm[i], t = [n[1], -n[0]];
      const c = { i, s: rd.crossAt.main, rd, cs: rd.crossAt.s, x: p.x, z: p.z, n, t, phase: Math.random() * 24, state: 'g', cstate: 'r', mm: lamp(), mc: lamp() };
      // 횡단보도: 큰길을 건너는 것(옆길 양쪽), 옆길을 건너는 것(큰길 양쪽)
      const g2 = new THREE.Group(); g2.position.set(p.x, 0, p.z); g2.rotation.y = Math.atan2(t[0], t[1]); scene.add(g2);
      for (const zz of [-6.6, 6.6]) for (let xx = -6.3; xx <= 6.4; xx += 1.2) box(0.6, 0.02, 2.6, zebra, xx, 0.05, zz, g2);
      for (const xx of [-9.6, 9.6]) for (let zz = -3.3; zz <= 3.4; zz += 1.2) box(2.6, 0.02, 0.6, zebra, xx, 0.04, zz, g2);
      // 큰길용 신호 (양쪽 방향) + 옆길용 신호 (양쪽 방향)
      for (const d of [1, -1]) {
        const bx = p.x - t[0] * d * 10, bz = p.z - t[1] * d * 10;
        signal(c.mm, bx + n[0] * d * 8.2, bz + n[1] * d * 8.2, bx + n[0] * d * 3.5, bz + n[1] * d * 3.5, -t[0] * d, -t[1] * d);
        const cx = p.x - n[0] * d * 11, cz = p.z - n[1] * d * 11;
        signal(c.mc, cx - t[0] * d * 5, cz - t[1] * d * 5, cx - t[0] * d * 1.8, cz - t[1] * d * 1.8, -n[0] * d, -n[1] * d);
      }
      TR.cross.push(c);
    }
  }
  const nearCross = (x, z, w) => TR.cross.some(c => Math.hypot(x - c.x, z - c.z) < w + 12);

  // ---------- 다른 차들 (교통 체증) ----------
  function buildTraffic() {
    TR.cars.length = 0;
    // 도로마다 차선별로 차를 늘어놓는다 (큰길·우회도로는 버스·트럭도)
    for (const rd of ROADS) {
      const big = rd.lanes.length > 1, gapAvg = rd === road ? 44 : big ? 58 : 70; // 예전의 절반 정도
      for (const lo of rd.lanes) for (const dir of [1, -1]) {
        for (let s = 6 + Math.random() * 8; s < rd.len - 6; s += gapAvg * (0.6 + Math.random() * 0.8)) {
          const type = pickType(big);
          TR.cars.push({ rd, lane: lo, dir, s, type, v: 5, vmax: type.vmax[0] + Math.random() * (type.vmax[1] - type.vmax[0]), x: 0, z: 0, yaw: 0 });
        }
      }
    }
    TR.fleets = makeFleets(TR.cars);
    // 레인 묶음 (매 프레임 정렬)
    TR.lanes = [];
    for (const rd of ROADS) for (const lo of rd.lanes) for (const dir of [1, -1]) TR.lanes.push({ rd, lane: lo, dir, cars: TR.cars.filter(c => c.rd === rd && c.lane === lo && c.dir === dir) });
    // 주차장 (꽉 찬 경기장 주차장)
    const parked = [];
    for (let k = 0; k * 3.3 + 220 < 323; k++) {
      const z = 220 + k * 3.3;
      if (z > 255 && z < 285) continue;
      for (const [x, yaw] of [[423.5, Math.PI / 2], [441, -Math.PI / 2], [459, Math.PI / 2]]) {
        if (x === 441 && Math.abs(z - VENUES.soccer.park.z) < 1) continue;
        if (x === 459 && z > 240) continue;
        if (Math.random() < 0.12 && x !== 459) continue;
        parked.push({ x, z, yaw, type: pickType(false) });
      }
    }
    // 마트 주차장
    for (let x = 128; x < 174; x += 3.3) for (const [z, yaw] of [[-55, 0], [-40, Math.PI]]) if (Math.random() < 0.55 && Math.abs(x - 150) > 4) parked.push({ x, z, yaw, type: pickType(false) });
    // 편의점 앞, 다른 경기장들
    parked.push({ x: -74, z: 12.5, yaw: 0, type: VTYPES.van });
    venueParked(parked);
    for (const c of parked) {
      const hl = c.type.len / 2, hw = c.type.w / 2, along = Math.abs(Math.sin(c.yaw)) > 0.5;
      block(c.x - (along ? hl : hw), c.x + (along ? hl : hw), c.z - (along ? hw : hl), c.z + (along ? hw : hl), true, true);
    }
    TR.parkedF = makeFleets(parked);
    parked.forEach(c => setFleet(c.fleet, c.fi, c.x, c.z, c.yaw));
    TR.parkedF.forEach(flushFleet);
  }
  function stepTraffic(dt, time) {
    for (const c of TR.cross) {
      const t = (time + c.phase) % 24;
      c.state = t < 10 ? 'g' : t < 12.5 ? 'y' : 'r';
      c.cstate = t >= 13.5 && t < 21 ? 'g' : t >= 21 && t < 23.5 ? 'y' : 'r';
      for (const [m, s] of [[c.mm, c.state], [c.mc, c.cstate]]) { m.g.emissiveIntensity = s === 'g' ? 2.2 : 0; m.y.emissiveIntensity = s === 'y' ? 2.2 : 0; m.r.emissiveIntensity = s === 'r' ? 2.2 : 0; }
    }
    if (dt) simTraffic(dt);
    for (const c of TR.cars) { const r = roadAt(c.s, c.lane * c.dir, c.rd); c.x = r[0]; c.z = r[1]; c.yaw = Math.atan2(r[2] * c.dir, r[3] * c.dir); setFleet(c.fleet, c.fi, c.x, c.z, c.yaw); }
    TR.fleets.forEach(flushFleet);
  }
  function simTraffic(dt) {
    // 내 차(또는 나)가 서 있는 길과 옆 위치
    const me = L.mode === 'car' ? C : P, mine = [];
    for (const rd of ROADS) {
      const [d, i] = nearOn(rd, me.x, me.z);
      if (d > rd.half + 1) continue;
      const p = rd.pts[i], n = rd.nrm[i];
      mine.push({ rd, s: i * rd.seg, lat: (me.x - p.x) * n[0] + (me.z - p.z) * n[1], hl: L.mode === 'car' ? 2.3 : 0.5 });
    }
    for (const ln of TR.lanes) {
      const dir = ln.dir, arr = ln.cars;
      arr.sort((a, b) => (a.s - b.s) * dir);
      const myLane = mine.find(m => m.rd === ln.rd && Math.abs(m.lat - ln.lane * dir) < 2.1);
      arr.forEach((c, idx) => {
        let gap = 1e9;
        const ah = arr[idx + 1]; if (ah) gap = (ah.s - c.s) * dir - (ah.type.len + c.type.len) / 2 - 1.5;
        if (myLane) { const g2 = (myLane.s - c.s) * dir - c.type.len / 2 - myLane.hl - 1.2; if (g2 > -3 && g2 < gap) gap = Math.max(0, g2); }
        for (const x of TR.cross) {
          let st, at;
          if (ln.rd === road) { st = x.state; at = x.s; } else if (ln.rd === x.rd) { st = x.cstate; at = x.cs; } else continue;
          if (st === 'g') continue;
          const d = (at - dir * 11.5 - c.s) * dir - c.type.len / 2;
          if (d > (st === 'y' ? 6 : -1.5) && d < 60 && d < gap) gap = Math.max(0, d);
        }
        let vmax = c.vmax;
        if (ln.rd === road && c.s > road.len * 0.8) vmax = Math.min(vmax, 5.5); // 경기장 앞 정체
        const want = clamp((gap - 1.5) * 0.75, 0, vmax);
        c.v = want > c.v ? Math.min(want, c.v + 3.2 * dt) : Math.max(want, c.v - 16 * dt);
        c.s += c.v * dt * dir;
      });
      // 끝에 닿으면 반대 차선으로 돌아 나온다
      for (const c of arr.slice()) if (c.s > ln.rd.len - 4 || c.s < 4) {
        c.s = clamp(c.s, 4, ln.rd.len - 4); c.dir = -c.dir; c.v = 2;
        const to = TR.lanes.find(o => o.rd === ln.rd && o.lane === ln.lane && o.dir === c.dir);
        arr.splice(arr.indexOf(c), 1); to.cars.push(c);
      }
    }
  }
  // 다른 차와 부딪히기 (차는 길이 방향으로 늘어선 작은 원 여러 개로 본다)
  function hitTraffic(o, r) {
    let hit = false;
    for (const c of TR.cars) {
      const reach = c.type.len / 2 + 3;
      if (Math.abs(c.x - o.x) > reach || Math.abs(c.z - o.z) > reach) continue;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rr = r + c.type.cr;
      for (const k of c.type.circ) {
        const cx = c.x + fx * k, cz = c.z + fz * k, dx = o.x - cx, dz = o.z - cz, d = Math.hypot(dx, dz);
        if (d < rr && d > 1e-4) { o.x += dx / d * (rr - d); o.z += dz / d * (rr - d); hit = true; }
      }
    }
    return hit;
  }

  // ---------- 거리 소품 ----------
  function buildProps() {
    const benches = [], backs = [], bins = [], hyd = [], legs = [];
    let k = 0;
    for (let s = 30; s < road.len - 30; s += 38, k++) {
      for (const side of [1, -1]) {
        const r = roadAt(s, side * (road.half + 3.6)), x = r[0], z = r[1];
        if (nearCross(x, z, 14) || Math.hypot(x, z - 2) < 20 || roadEdge(x, z) < 3 || reserved(x, z, 2) || inLot(x, z)) continue;
        const yaw = Math.atan2(-r[3] * side, r[2] * side) + Math.PI / 2; // 길을 바라보게
        const kind = (k * 2 + (side > 0 ? 0 : 1)) % 4;
        if (kind === 0) { benches.push(matOf(x, 0.45, z, yaw)); backs.push(matOf(x - Math.sin(yaw) * 0.25, 0.8, z - Math.cos(yaw) * 0.25, yaw)); legs.push(matOf(x, 0.22, z, yaw)); block(x - 0.9, x + 0.9, z - 0.9, z + 0.9, true, true); }
        else if (kind === 1) { bins.push(matOf(x, 0.45, z, 0)); block(x - 0.3, x + 0.3, z - 0.3, z + 0.3, true, true); }
        else if (kind === 2) { hyd.push(matOf(x, 0.35, z, 0)); block(x - 0.25, x + 0.25, z - 0.25, z + 0.25, true, true); }
      }
    }
    instance(new THREE.BoxGeometry(1.7, 0.08, 0.5), M(0x8b5a2b, 0.8), benches);
    instance(new THREE.BoxGeometry(1.7, 0.5, 0.07), M(0x8b5a2b, 0.8), backs);
    instance(new THREE.BoxGeometry(1.5, 0.44, 0.4), M(0x2d2d2d, 0.6), legs);
    instance(new THREE.CylinderGeometry(0.28, 0.24, 0.9, 10), M(0x166534, 0.6), bins);
    instance(new THREE.CylinderGeometry(0.15, 0.18, 0.7, 10), M(0xdc2626, 0.5), hyd);
    // 버스 정류장 (기다리는 사람 포함)
    TR.busStops = [];
    for (const fr of [0.12, 0.36, 0.6, 0.86]) {
      const s = road.len * fr, side = fr * 10 % 2 < 1 ? 1 : -1, r = roadAt(s, side * (road.half + 4.2)), x = r[0], z = r[1];
      if (nearCross(x, z, 12) || reserved(x, z, 2) || roadEdge(x, z) < 2) continue;
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(r[2], r[3]); scene.add(g);
      box(3.6, 0.1, 1.6, M(0x1f2937, 0.5), 0, 2.5, 0, g);
      box(3.6, 2.0, 0.05, M(0x93c5fd, 0.1, { transparent: true, opacity: 0.35 }), 0, 1.4, side * 0.75, g);
      for (const xx of [-1.75, 1.75]) box(0.08, 2.5, 0.08, M(0x6b7280, 0.5), xx, 1.25, side * 0.75, g);
      box(2.4, 0.08, 0.5, M(0x6b7280, 0.6), 0, 0.5, side * 0.45, g);
      const sg = box(0.6, 0.6, 0.05, M(0x2563eb, 0.4, { emissive: 0x2563eb, emissiveIntensity: 0.3 }), 1.6, 2.9, -side * 0.6, g);
      block(x - 2, x + 2, z - 2, z + 2, true, true);
      TR.busStops.push([x - r[3] * side * 0.2, z + r[2] * side * 0.2, Math.atan2(-r[3] * side, r[2] * side) + Math.PI / 2]);
      void sg;
    }
    // 경기장 앞: 매표소, 푸드트럭, 깃발
    box(3, 2.6, 2.4, M(0x1d4ed8, 0.6), 452, 1.3, 250); box(3.4, 0.2, 2.8, M(0xfacc15, 0.6), 452, 2.7, 250); block(450.4, 453.6, 248.7, 251.3, true, true);
    box(2.4, 2.6, 6, M(0xf97316, 0.6), 461, 1.4, 308); box(2.6, 0.15, 6.3, M(0xffffff, 0.6), 461, 2.8, 308); box(0.1, 0.9, 3, M(0xfde68a, 0.6, { emissive: 0xfde68a, emissiveIntensity: 0.3 }), 459.75, 1.7, 308);
    for (const x of [459.5]) for (const z of [304.5, 311.5]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 10), M(0x111111, 0.8)); w.rotation.z = Math.PI / 2; w.position.set(x + 0.2, 0.4, z); scene.add(w); }
    block(459.7, 462.3, 304.9, 311.1, true, true);
    const flagCols = ['#2563eb', '#dc2626', '#facc15', '#16a34a'];
    for (let i = 0; i < 8; i++) {
      const z = 240 + i * 8.5; if (Math.abs(z - 270) < 7) continue;
      box(0.12, 9, 0.12, M(0xd1d5db, 0.4, { metalness: 0.5 }), 462, 4.5, z);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6), M(new THREE.Color(flagCols[i % 4]).getHex(), 0.8, { side: THREE.DoubleSide })); fl.position.set(462, 7.4, z + 0.85); fl.rotation.y = Math.PI / 2; scene.add(fl);
      TR.flags = TR.flags || []; TR.flags.push(fl);
    }
  }

  // ---------- 들어갈 수 있는 가게들 (계산대에서 E) ----------
  // door: 문이 난 벽 (s = z 큰 쪽, n = z 작은 쪽, w = x 작은 쪽, e = x 큰 쪽), doorAt: 그 벽에서 문 위치
  const SHOPS = {
    store: { name: '늘24 편의점', icon: '🏪', x0: -73, x1: -59, z0: -2, z1: 8, h: 3.6, door: 's', doorAt: -66, col: '#16a34a', col2: '#f97316' },
    mart: { name: '모아마트', icon: '🛒', x0: 130, x1: 170, z0: -34, z1: -6, h: 7, door: 'n', doorAt: 150, col: '#dc2626', col2: '#facc15' },
    cafe: { name: '구름 카페', icon: '☕', x0: 80, x1: 92, z0: 38, z1: 50, h: 3.8, door: 'w', doorAt: 44, col: '#78350f', col2: '#fde68a', food: true },
    diner: { name: '온기 식당', icon: '🍚', x0: 80, x1: 94, z0: 58, z1: 72, h: 3.8, door: 'w', doorAt: 65, col: '#b45309', col2: '#fef3c7', food: true },
    gym: { name: '튼튼 피트니스', icon: '🏋', x0: 198, x1: 224, z0: -44, z1: -26, h: 5, door: 'n', doorAt: 211, col: '#1e293b', col2: '#22d3ee' },
    bank: { name: '새싹은행', icon: '🏦', x0: 338, x1: 356, z0: 243, z1: 258, h: 5, door: 's', doorAt: 347, col: '#065f46', col2: '#a7f3d0' },
    pharm: { name: '푸른 약국', icon: '💊', x0: -62, x1: -50, z0: 34, z1: 43, h: 3.6, door: 'n', doorAt: -56, col: '#0d9488', col2: '#ffffff' },
    // 먹자골목 (둘째 옆길 양쪽)
    hansik: { name: '한옥집 한식당', icon: '🍲', x0: 42, x1: 58, z0: 109, z1: 120, h: 4, door: 's', doorAt: 46, col: '#7c2d12', col2: '#fbbf24', food: true },
    steak: { name: '그릴하우스 스테이크', icon: '🥩', x0: 96, x1: 112, z0: 106, z1: 117, h: 4.2, door: 's', doorAt: 100, col: '#1c1917', col2: '#dc2626', food: true },
    gukbap: { name: '뜨끈 국밥', icon: '🍜', x0: 118, x1: 132, z0: 105, z1: 116, h: 4, door: 's', doorAt: 122, col: '#9a3412', col2: '#fde68a', food: true },
    chicken: { name: '바삭 치킨', icon: '🍗', x0: 188, x1: 202, z0: 102, z1: 113, h: 4, door: 's', doorAt: 192, col: '#ea580c', col2: '#fef08a', food: true },
    pizza: { name: '피자 공방', icon: '🍕', x0: 210, x1: 224, z0: 101, z1: 112, h: 4, door: 's', doorAt: 214, col: '#b91c1c', col2: '#16a34a', food: true },
    coffee2: { name: '모퉁이 커피', icon: '☕', x0: 232, x1: 244, z0: 100, z1: 111, h: 3.8, door: 's', doorAt: 236, col: '#44403c', col2: '#d6d3d1', food: true },
    sushi: { name: '스시 하루', icon: '🍣', x0: 184, x1: 198, z0: 130, z1: 141, h: 4, door: 'n', doorAt: 188, col: '#1e3a8a', col2: '#f8fafc', food: true },
    bunsik: { name: '떡볶이 연구소', icon: '🌶', x0: 204, x1: 216, z0: 129, z1: 139, h: 3.8, door: 'n', doorAt: 208, col: '#e11d48', col2: '#fde047', food: true },
    burger: { name: '버거 스테이션', icon: '🍔', x0: 224, x1: 238, z0: 128, z1: 139, h: 4, door: 'n', doorAt: 228, col: '#facc15', col2: '#b91c1c', food: true },
    bubble: { name: '버블티 하우스', icon: '🧋', x0: 246, x1: 258, z0: 127, z1: 137, h: 3.8, door: 'n', doorAt: 250, col: '#a855f7', col2: '#fbcfe8', food: true },
    // 부동산과 자동차 대리점 (큰길 북쪽, 집 근처)
    elec: { name: '빛나 전자', icon: '📺', x0: 46, x1: 60, z0: 35, z1: 47, h: 4.5, door: 'n', doorAt: 53, col: '#1e293b', col2: '#38bdf8' },
    realty: { name: '든든 부동산', icon: '🏠', x0: -42, x1: -28, z0: 35, z1: 45, h: 3.8, door: 'n', doorAt: -35, col: '#1d4ed8', col2: '#fbbf24' },
    dealer: { name: '달려 모터스', icon: '🚗', x0: 12, x1: 44, z0: 35, z1: 55, h: 6.5, door: 'n', doorAt: 28, col: '#111827', col2: '#ef4444' },
    // 국제공항 (큰길 서쪽 끝)
    airport: { name: '한빛 국제공항', icon: '✈', x0: -152, x1: -114, z0: -22, z1: 4, h: 9, door: 's', doorAt: -133, col: '#0c4a6e', col2: '#38bdf8' },
    // 고층빌딩 1층 로비 (엘리베이터로 옥상 전망대)
    tower: { name: '하늘타워', icon: '🏙', x0: 203, x1: 227, z0: 158, z1: 182, h: 6, door: 'w', doorAt: 170, col: '#0f172a', col2: '#38bdf8' }
  };
  // 가게 안 좌표 (u: 문 벽을 따라, v: 문에서 안쪽으로) → 세계 좌표
  function shopFrame(S) {
    const F = { s: [[1, 0], [0, -1]], n: [[1, 0], [0, 1]], w: [[0, 1], [1, 0]], e: [[0, 1], [-1, 0]] }[S.door];
    const al = F[0], inn = F[1];
    const fx = S.door === 'w' ? S.x0 : S.door === 'e' ? S.x1 : S.doorAt, fz = S.door === 's' ? S.z1 : S.door === 'n' ? S.z0 : S.doorAt;
    const W = al[0] ? S.x1 - S.x0 : S.z1 - S.z0, D = al[0] ? S.z1 - S.z0 : S.x1 - S.x0;
    const u0 = al[0] ? S.x0 - S.doorAt : S.z0 - S.doorAt; // 문에서 벽 시작까지
    const P = (u, v) => [fx + al[0] * u + inn[0] * v, fz + al[1] * u + inn[1] * v];
    const lbox = (lw, h, ld, mat, u, y, v, solid) => { const [x, z] = P(u, v), w = al[0] ? lw : ld, d = al[0] ? ld : lw; box(w, h, d, mat, x, y, z); if (solid) block(x - w / 2, x + w / 2, z - d / 2, z + d / 2, true, false); };
    const yawIn = Math.atan2(inn[0], inn[1]); // 문에서 안쪽을 보는 방향
    return { al, inn, fx, fz, W, D, u0, P, lbox, yawIn };
  }
  function buildShops() {
    W3.shopLights = [];
    const prodG = [], prodC = [], shelfG = [];
    const PC = [0xef4444, 0xf59e0b, 0x22c55e, 0x3b82f6, 0xa855f7, 0xf8fafc, 0xec4899, 0x14b8a6, 0xfacc15];
    // 진열대: 가게 좌표로 (len: u 방향 길이)
    const shelf = (F, u, v, len, h, alongU) => {
      const [x, z] = F.P(u, v), lx = (alongU ? F.al[0] : F.inn[0]) ? len : 0.9, lz = (alongU ? F.al[0] : F.inn[0]) ? 0.9 : len;
      const m = matOf(x, h / 2, z, 0); m.scale(new THREE.Vector3(lx, h, lz)); shelfG.push(m);
      block(x - lx / 2, x + lx / 2, z - lz / 2, z + lz / 2, true, false);
      const longX = lx > lz;
      for (let lv = 0; lv < Math.floor(h / 0.52); lv++) for (let k = -len / 2 + 0.3; k < len / 2 - 0.2; k += 0.42) for (const sd of [-1, 1]) {
        if (Math.random() < 0.12) continue;
        const px = longX ? x + k : x + sd * 0.35, pz = longX ? z + sd * 0.35 : z + k;
        const mm = matOf(px, 0.32 + lv * 0.52, pz, 0); mm.scale(new THREE.Vector3(longX ? 0.34 : 0.26, 0.3 + Math.random() * 0.12, longX ? 0.26 : 0.34)); prodG.push(mm);
        prodC.push(PC[Math.floor(Math.random() * PC.length)]);
      }
    };
    const wood = M(0x92400e, 0.6), dark = M(0x334155, 0.5), white = M(0xf1f5f9, 0.5);
    for (const id in SHOPS) {
      const S = SHOPS[id], F = shopFrame(S), T = 0.25, cx = (S.x0 + S.x1) / 2, cz = (S.z0 + S.z1) / 2, WX = S.x1 - S.x0, DZ = S.z1 - S.z0;
      const wallM = M(0xcfd4dc, 0.9), glassM = M(0x5f7f99, 0.08, { transparent: true, opacity: 0.62, metalness: 0.5 }), frameM = M(0x374151, 0.5, { metalness: 0.4 });
      const seg = (x0, z0, x1, z1, m, y0, y1, solid) => {
        const w = Math.abs(x1 - x0) || T, d = Math.abs(z1 - z0) || T;
        box(w, y1 - y0, d, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        if (solid) block((x0 + x1) / 2 - w / 2, (x0 + x1) / 2 + w / 2, (z0 + z1) / 2 - d / 2, (z0 + z1) / 2 + d / 2, true, true);
      };
      // 네 벽. 문 벽은 문 양옆 통유리 + 위쪽 벽
      const walls = { s: [S.x0, S.z1, S.x1, S.z1], n: [S.x0, S.z0, S.x1, S.z0], w: [S.x0, S.z0, S.x0, S.z1], e: [S.x1, S.z0, S.x1, S.z1] };
      for (const sd in walls) {
        const [a0, b0, a1, b1] = walls[sd];
        if (sd !== S.door) { seg(a0, b0, a1, b1, wallM, 0, S.h, true); continue; }
        // 문 양옆: 아래는 벽(0.9m), 가운데는 창틀 있는 창문, 위는 벽. 문(폭 3m)만 뚫려 있다
        const g0 = S.doorAt - 1.5, g1 = S.doorAt + 1.5, gh = S.h * 0.62, sill = 0.9;
        const pieces = a0 !== a1 ? [[a0, b0, g0, b1], [g1, b0, a1, b1]] : [[a0, b0, a1, g0], [a0, g1, a1, b1]];
        for (const [p0, q0, p1, q1] of pieces) {
          seg(p0, q0, p1, q1, wallM, 0, sill, true);
          seg(p0, q0, p1, q1, glassM, sill, gh, false);
          // 세로 창틀 (1.6m 간격) + 위아래 가로 창틀
          const len = Math.hypot(p1 - p0, q1 - q0), n = Math.max(1, Math.round(len / 1.6));
          for (let k = 0; k <= n; k++) { const t = k / n, x = p0 + (p1 - p0) * t, z = q0 + (q1 - q0) * t; box(0.12, gh - sill, 0.12, frameM, x, (sill + gh) / 2, z); }
          seg(p0, q0, p1, q1, frameM, sill - 0.02, sill + 0.06, false); seg(p0, q0, p1, q1, frameM, gh - 0.06, gh + 0.02, false);
        }
        // 문틀
        for (const t of [g0, g1]) { const x = a0 !== a1 ? t : a0, z = a0 !== a1 ? b0 : t; box(0.16, gh, 0.16, frameM, x, gh / 2, z); }
        seg(a0, b0, a1, b1, wallM, gh, S.h, false);
      }
      box(WX + 0.6, 0.3, DZ + 0.6, M(0x6b7280, 0.8), cx, S.h + 0.15, cz);
      const tile = canvasTex(64, 64, (x, w) => { x.fillStyle = '#b8bec8'; x.fillRect(0, 0, w, w); x.strokeStyle = '#9aa3b0'; x.lineWidth = 2; x.strokeRect(0, 0, w, w); }, true);
      tile.repeat.set(WX / 1.2, DZ / 1.2);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(WX, DZ), M(0xffffff, 0.5, { map: tile })); fl.rotation.x = -Math.PI / 2; fl.position.set(cx, 0.02, cz); scene.add(fl);
      for (let k = 2; k < F.D - 1; k += 4) F.lbox(1.6, 0.06, 0.4, M(0xffffff, 0.3, { emissive: 0xffffff, emissiveIntensity: 1 }), 0, S.h - 0.05, k);
      const pl = new THREE.PointLight(0xffffff, 0.35, Math.max(WX, DZ) * 1.1, 1.2); pl.position.set(cx, S.h - 0.5, cz); scene.add(pl); W3.shopLights.push(pl);
      // 간판
      const sT = canvasTex(512, 96, (x, w, h) => { x.fillStyle = S.col; x.fillRect(0, 0, w, h); x.fillStyle = S.col2; x.fillRect(0, h - 12, w, 12); x.fillStyle = '#fff'; x.font = 'bold 54px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(S.icon + ' ' + S.name, w / 2, h / 2 - 4); });
      const sw = Math.min(F.W - 1, 12), sg = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw * 96 / 512), new THREE.MeshBasicMaterial({ map: sT, toneMapped: false }));
      sg.position.set(F.fx - F.inn[0] * 0.16, S.h * 0.81, F.fz - F.inn[1] * 0.16); sg.rotation.y = F.yawIn + Math.PI; scene.add(sg);
      // 계산대 (문에서 보아 왼쪽 앞), 직원은 그 뒤에서 문 쪽을 본다
      const cu = F.u0 + 2.2, cv = S.food && F.D < 12 ? F.D - 3 : 2.6;
      S.seats = [];
      if (id !== 'mart') {
        F.lbox(3, 1.0, 0.8, id === 'bank' ? white : wood, cu, 0.5, cv, true);
        if (id === 'bank') F.lbox(3, 1.0, 0.06, M(0x9cc3e6, 0.1, { transparent: true, opacity: 0.4 }), cu, 1.5, cv);
        const [sx, sz] = F.P(cu - 0.1, cv + 1.2); PEOPLE_EXTRA.push({ x: sx, z: sz, yaw: F.yawIn + Math.PI, shirt: new THREE.Color(S.col).getHex() });
        const [ix, iz] = F.P(cu + 0.2, cv - 1.4); S.counter = { x: ix, z: iz };
      }
      const shoppers = S.shoppers = [];
      if (id === 'store') {
        shelf(F, 2.5, 3, 5, 1.7, false); shelf(F, 5, 3, 5, 1.7, false);
        F.lbox(F.W - 1, 2.2, 0.7, M(0xe5e7eb, 0.4, { emissive: 0xdbeafe, emissiveIntensity: 0.35 }), (F.u0 + F.W / 2), 1.1, F.D - 0.5, true);
        shoppers.push([F.P(1.2, 2), F.P(1.2, 7)]);
      } else if (id === 'mart') {
        for (const u of [-12, -7, 7, 12]) { F.lbox(1, 0.95, 3, dark, u, 0.48, 4, true); F.lbox(0.4, 0.4, 0.3, M(0x111827, 0.4), u, 1.15, 3.2); const [sx, sz] = F.P(u - 0.9, 4); PEOPLE_EXTRA.push({ x: sx, z: sz, yaw: Math.PI / 2, shirt: 0xdc2626 }); }
        const [ix, iz] = F.P(-5.6, 4); S.counter = { x: ix, z: iz };
        for (let u = -16; u <= 16; u += 4) { if (Math.abs(u) < 1) continue; shelf(F, u, 17, 13, 2.2, false); }
        for (const [u, c] of [[-14, 0xef4444], [-10, 0xf59e0b], [10, 0x84cc16], [14, 0xfacc15]]) { F.lbox(3, 0.8, 1.6, wood, u, 0.4, 8.5, true); F.lbox(2.8, 0.25, 1.4, M(c, 0.7), u, 0.92, 8.5); }
        F.lbox(36, 2.4, 0.8, M(0xe5e7eb, 0.4, { emissive: 0xdbeafe, emissiveIntensity: 0.35 }), 0, 1.2, F.D - 0.6, true);
        for (let i = 0; i < 10; i++) { const u = -14 + Math.floor(Math.random() * 8) * 4 + 2; shoppers.push([F.P(u, 11 + Math.random() * 3), F.P(u, 21 + Math.random() * 3)]); }
        const lotT = canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#4b4f57'; x.fillRect(0, 0, w, h); x.strokeStyle = '#f1f5f9'; x.lineWidth = 3; for (let xx = 8; xx < w; xx += 30) { x.beginPath(); x.moveTo(xx, 4); x.lineTo(xx, 70); x.moveTo(xx, h - 4); x.lineTo(xx, h - 70); x.stroke(); } });
        const lot = new THREE.Mesh(new THREE.PlaneGeometry(56, 25), M(0xffffff, 0.95, { map: lotT })); lot.rotation.x = -Math.PI / 2; lot.position.set(150, 0.03, -47.5); scene.add(lot);
      } else if (id === 'tower') {
        // 로비: 안내 데스크와 엘리베이터 두 대 (안쪽 벽)
        for (const u of [-3, 3]) { F.lbox(2.2, 3, 0.2, M(0xcbd5e1, 0.2, { metalness: 0.8 }), F.u0 + F.W / 2 + u, 1.5, F.D - 0.2); F.lbox(0.4, 0.4, 0.05, M(0xffffff, 0.3, { emissive: 0xfacc15, emissiveIntensity: 0.8 }), F.u0 + F.W / 2 + u + 1.6, 1.4, F.D - 0.35); }
        const [ex, ez] = F.P(F.u0 + F.W / 2, F.D - 1.6); W3.elevLobby = { x: ex, z: ez };
        for (let i = 0; i < 3; i++) F.lbox(2.4, 0.45, 0.6, M(0x334155, 0.5), F.u0 + F.W - 3, 0.23, 6 + i * 3, true);
        shoppers.push([F.P(F.u0 + 6, 4), F.P(F.u0 + 6, F.D - 4)]);
      } else if (S.food) {
        // 테이블과 의자 (앉으면 주문한 음식을 먹을 수 있다)
        const tabM = /cafe|coffee|bubble/.test(id) ? M(0xf5f5f4, 0.5) : wood;
        for (let u = F.u0 + F.W - 1.6; u > cu + 2.2; u -= 2.8) for (let v = 2.6; v < F.D - 1.4; v += 3.1) {
          F.lbox(1.1, 0.75, 1.1, tabM, u, 0.38, v, true);
          F.lbox(0.45, 0.45, 0.45, dark, u, 0.23, v - 0.9); F.lbox(0.45, 0.45, 0.45, dark, u, 0.23, v + 0.9);
          const [tx, tz] = F.P(u, v), [ax, az] = F.P(u, v - 0.95), [bx, bz] = F.P(u, v + 0.95);
          S.seats.push({ x: ax, z: az, yaw: F.yawIn, tx, tz }, { x: bx, z: bz, yaw: F.yawIn + Math.PI, tx, tz });
        }
        F.lbox(0.6, 0.5, 0.5, M(0x111827, 0.3, { metalness: 0.6 }), cu, 1.25, cv + 0.6);
        shoppers.push([F.P(F.u0 + F.W - 0.6, 3), F.P(F.u0 + F.W - 0.6, F.D - 1.5)]);
      } else if (id === 'gym') {
        for (let i = 0; i < 5; i++) { F.lbox(0.9, 0.35, 2, dark, F.u0 + 9 + i * 2.4, 0.18, 4, true); F.lbox(0.9, 1.2, 0.1, dark, F.u0 + 9 + i * 2.4, 0.9, 5); }
        for (let i = 0; i < 4; i++) F.lbox(2.4, 0.9, 0.6, M(0x52525b, 0.4, { metalness: 0.5 }), F.u0 + 9 + i * 3.2, 0.45, 11, true);
        F.lbox(F.W - 2, 2.2, 0.08, M(0xbfdbfe, 0.05, { metalness: 0.9 }), F.u0 + F.W / 2, 1.5, F.D - 0.2);
        for (let i = 0; i < 4; i++) shoppers.push([F.P(F.u0 + 8 + i * 3, 7), F.P(F.u0 + 8 + i * 3, 14)]);
      } else if (id === 'bank') {
        for (let i = 0; i < 3; i++) F.lbox(2.4, 0.45, 0.5, M(0x1d4ed8, 0.5), F.u0 + 9 + i * 2.8, 0.23, 7, true);
        F.lbox(1, 1.8, 0.7, M(0x334155, 0.3, { emissive: 0x38bdf8, emissiveIntensity: 0.25 }), F.u0 + F.W - 1, 0.9, 2, true);
        shoppers.push([F.P(F.u0 + 9, 5), F.P(F.u0 + 15, 5)]);
      } else if (id === 'dealer') {
        // 전시장: 파는 차를 모두 세워 둔다 (반짝이는 바닥 + 회전 받침)
        W3.showCars = [];
        CARS.forEach((spec, i) => {
          const u = F.u0 + 5 + (i % 3) * 9.5 + 3, v = 7 + Math.floor(i / 3) * 7.5;
          const [x, z] = F.P(u, v);
          const disc = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.08, 32), M(0xe5e7eb, 0.15, { metalness: 0.6 })); disc.position.set(x, 0.05, z); scene.add(disc);
          const cg = new THREE.Group(); cg.position.set(x, 0.09, z); cg.rotation.y = 0.6 + i; scene.add(cg); carModel(spec, cg);
          block(x - 2.2, x + 2.2, z - 2.2, z + 2.2, true, false);
          const tT = canvasTex(256, 64, (c, w, h) => { c.fillStyle = '#111827'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = 'bold 24px sans-serif'; c.textAlign = 'center'; c.fillText(spec.name, w / 2, 26); c.fillStyle = '#fbbf24'; c.font = '20px sans-serif'; c.fillText(spec.price ? fmtMoney(spec.price) : '기본 차', w / 2, 52); });
          const tag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: tT, toneMapped: false, side: THREE.DoubleSide })); tag.position.set(x, 2.6, z); tag.rotation.y = F.yawIn + Math.PI; scene.add(tag);
          W3.showCars.push(cg);
        });
        shoppers.push([F.P(F.u0 + 6, 4), F.P(F.u0 + F.W - 3, 4)], [F.P(F.u0 + 10, 12), F.P(F.u0 + 26, 12)]);
      } else if (id === 'airport') {
        // 출국장: 안내 전광판, 대기 의자, 창밖 비행기
        F.lbox(F.W - 4, 2.2, 0.15, M(0x0f172a, 0.4, { emissive: 0x38bdf8, emissiveIntensity: 0.15 }), F.u0 + F.W / 2, 5.5, F.D - 0.4);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) F.lbox(5, 0.45, 0.6, M(0x334155, 0.5), F.u0 + 12 + i * 6.5, 0.23, 9 + j * 6, true);
        for (let i = 0; i < 6; i++) shoppers.push([F.P(F.u0 + 6 + i * 5, 4), F.P(F.u0 + 6 + i * 5, F.D - 3)]);
        // 비행기 (건물 뒤 활주로)
        const pg = new THREE.Group(); pg.position.set(-124, 0, -37); pg.rotation.y = Math.PI / 2; scene.add(pg);
        const wM = M(0xf8fafc, 0.4, { metalness: 0.3 }), bM = M(0x0c4a6e, 0.5);
        const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 26, 16), wM); fus.rotation.x = Math.PI / 2; fus.position.y = 3.2; pg.add(fus);
        const nose = new THREE.Mesh(new THREE.SphereGeometry(1.8, 16, 10), wM); nose.position.set(0, 3.2, 13); nose.scale.z = 1.6; pg.add(nose);
        box(24, 0.35, 4.5, wM, 0, 2.6, 0, pg); box(8, 0.25, 2.2, wM, 0, 3.6, -11.5, pg); box(0.3, 4.5, 3.2, bM, 0, 5.6, -11.5, pg);
        for (const sx of [-6, 6]) { const en = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 2.8, 12), M(0x94a3b8, 0.4, { metalness: 0.5 })); en.rotation.x = Math.PI / 2; en.position.set(sx, 1.8, 1); pg.add(en); }
        box(0.5, 0.25, 22, bM, 1.75, 3.6, 0, pg); box(0.5, 0.25, 22, bM, -1.75, 3.6, 0, pg);
        block(-137.5, -108.5, -49, -25, true, true);
        const run = new THREE.Mesh(new THREE.PlaneGeometry(42, 14), M(0x2f3136, 0.95)); run.rotation.x = -Math.PI / 2; run.position.set(-121, 0.02, -37); scene.add(run);
        // 관제탑
        box(3, 18, 3, M(0xe2e8f0, 0.5), -110, 9, -14); box(6, 3, 6, M(0x38bdf8, 0.1, { transparent: true, opacity: 0.6, metalness: 0.4 }), -110, 19.5, -14); block(-111.5, -108.5, -15.5, -12.5, true, true);
      } else if (id === 'realty') {
        // 매물 사진이 붙은 벽, 상담 책상
        F.lbox(F.W - 2, 1.6, 0.08, M(0xffffff, 0.6, { map: (canvasTex(512, 128, (c, w, h) => { c.fillStyle = '#f8fafc'; c.fillRect(0, 0, w, h); HOMES.forEach((hm, i) => { const x = 8 + i * 100; c.fillStyle = ['#cdbfa8', '#e2e8f0', '#fed7aa', '#bae6fd', '#fde68a'][i]; c.fillRect(x, 10, 88, 70); c.fillStyle = '#7a2e22'; c.beginPath(); c.moveTo(x + 6, 40); c.lineTo(x + 44, 16); c.lineTo(x + 82, 40); c.fill(); c.fillStyle = '#111'; c.font = 'bold 13px sans-serif'; c.textAlign = 'center'; c.fillText(hm.name.slice(0, 7), x + 44, 98); c.fillStyle = '#b91c1c'; c.fillText(hm.price ? fmtMoney(hm.price) : '-', x + 44, 116); }); })) }), F.u0 + F.W / 2, 1.6, F.D - 0.2);
        for (let i = 0; i < 2; i++) { F.lbox(1.6, 0.75, 0.8, wood, F.u0 + 8 + i * 3, 0.38, 6, true); F.lbox(0.5, 0.45, 0.5, dark, F.u0 + 8 + i * 3, 0.23, 4.9); }
        shoppers.push([F.P(F.u0 + 7, 3), F.P(F.u0 + 11, 3)]);
      } else if (id === 'pharm') {
        shelf(F, F.u0 + F.W - 1, 4.5, 6, 1.9, false);
        F.lbox(F.W - 1, 2.0, 0.5, M(0xf8fafc, 0.6), F.u0 + F.W / 2, 1.0, F.D - 0.4, true);
        shoppers.push([F.P(F.u0 + 7, 3), F.P(F.u0 + 7, 7)]);
      } else if (id === 'elec') {
        // 안쪽 벽 가득 TV, 냉장고·세탁기 진열, 가운데 소형 가전 매대
        const scrT = canvasTex(256, 144, (x, w, h) => { const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#0ea5e9'); gr.addColorStop(0.5, '#a855f7'); gr.addColorStop(1, '#f97316'); x.fillStyle = gr; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,.85)'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.fillText('8K ULTRA', w / 2, h / 2 + 10); });
        for (let i = 0; i < 4; i++) { F.lbox(2.6, 1.5, 0.08, M(0x111111, 0.3), F.u0 + 2.2 + i * 3.15, 2.1, F.D - 0.3); F.lbox(2.45, 1.38, 0.02, M(0xffffff, 0.5, { map: scrT, emissive: 0xffffff, emissiveMap: scrT, emissiveIntensity: 0.6 }), F.u0 + 2.2 + i * 3.15, 2.1, F.D - 0.36); }
        for (let i = 0; i < 4; i++) F.lbox(0.9, 1.9, 0.8, M(i % 2 ? 0xcbd5e1 : 0xf8fafc, 0.3, { metalness: 0.5 }), F.u0 + F.W - 0.8, 0.95, 2.5 + i * 1.6, true);
        for (let i = 0; i < 3; i++) { F.lbox(0.7, 0.9, 0.7, M(0xf8fafc, 0.4), F.u0 + 0.8, 0.45, 5 + i * 1.3, true); F.lbox(0.4, 0.02, 0.4, M(0x334155, 0.2, { metalness: 0.6 }), F.u0 + 0.8, 0.91, 5 + i * 1.3); }
        F.lbox(5, 0.9, 1.2, M(0x1e293b, 0.5), F.u0 + F.W / 2, 0.45, 6.5, true);
        for (let i = 0; i < 6; i++) F.lbox(0.4, 0.3 + (i % 3) * 0.12, 0.35, M([0xf8fafc, 0x111111, 0x94a3b8][i % 3], 0.4), F.u0 + F.W / 2 - 2 + i * 0.8, 1.05, 6.5);
        shoppers.push([F.P(F.u0 + 4, 3), F.P(F.u0 + 10, 9)]);
      }
    }
    // 편의점 앞 작은 주차 공간
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(24, 9), M(0x52565e, 0.95)); lot.rotation.x = -Math.PI / 2; lot.position.set(-66, 0.025, 12.5); scene.add(lot);
    instance(new THREE.BoxGeometry(1, 1, 1), M(0xd1d5db, 0.6, { metalness: 0.2 }), shelfG);
    const pim = instance(new THREE.BoxGeometry(1, 1, 1), M(0xffffff, 0.6), prodG);
    if (pim) { const col = new THREE.Color(); prodC.forEach((c, i) => pim.setColorAt(i, col.setHex(c))); }
  }
  // 파는 물건. price 단위: 만원. daily = 오늘만, once = 한 번 사면 영구
  const GOODS = {
    // 가전제품: 사면 집에 설치된다 (perks에 기록)
    elec: [
      { id: 'purifier', name: '🚰 정수기', price: 60, desc: '부엌에 설치 · 집에서 물 마시면 항상 수분 가득', once: true },
      { id: 'bigfridge', name: '🧊 양문형 냉장고', price: 250, desc: '부엌에 설치 · 냉장고 16칸 → 40칸', once: true },
      { id: 'bigtv', name: '📺 85인치 TV', price: 300, desc: '거실에 설치 · 경기 분석 시청으로 관중 열기 +2', once: true },
      { id: 'aircon', name: '❄ 스탠드 에어컨', price: 120, desc: '거실에 설치 · 목마름이 천천히 줄어듦', once: true },
      { id: 'airpur', name: '🌬 공기청정기', price: 50, desc: '침실에 설치 · 자고 나도 덜 배고프고 덜 목마름', once: true },
      { id: 'massage', name: '💺 안마의자', price: 400, desc: '거실에 설치 · 이동 속도 영구 ×1.05', once: true },
      { id: 'coffeem', name: '☕ 커피머신', price: 150, desc: '부엌에 설치 · 판정 제한시간 영구 +1초', once: true },
      { id: 'console', name: '🎮 게임기', price: 60, desc: 'TV 아래 설치 · 반사신경 훈련, 판정 +1초', once: true },
      { id: 'yardbot', name: '🤖 마당 청소 로봇', price: 120, desc: '마당에 설치 · 시위대가 버린 쓰레기를 매일 아침 치워 줌', once: true }
    ],
    store: [
      { id: 'water', name: '💧 생수', price: 0.1, desc: '목마름 +40', t: 40 },
      { id: 'cupramen', name: '🍜 컵라면', price: 0.15, desc: '배고픔 +30', h: 30, t: 5 },
      { id: 'rice', name: '🍙 삼각김밥', price: 0.12, desc: '배고픔 +20 · 오늘 생활비 -2만원', h: 20, daily: true },
      { id: 'coffee', name: '☕ 캔커피', price: 0.15, desc: '목마름 +15 · 오늘 판정 제한시간 +2초', t: 15, daily: true },
      { id: 'energy', name: '⚡ 에너지드링크', price: 0.25, desc: '목마름 +20 · 오늘 이동 속도 ×1.3', t: 20, daily: true },
      { id: 'paper', name: '📰 스포츠신문', price: 0.15, desc: '오늘 경기 미리보기', daily: true },
      { id: 'lotto', name: '🎟 복권', price: 0.5, desc: '1등 21억원! (당첨 확률 0.000123%)' }
    ],
    mart: [
      { id: 'grocery', name: '🥦 일주일 장보기', price: 6, desc: '5일 동안 생활비 절반 · 집 냉장고에서 밥 해 먹기' },
      { id: 'ramen', name: '🍜 라면 한 박스', price: 2, desc: '3일 동안 생활비 -2만원 · 집에서 끓여 먹기' },
      { id: 'water6', name: '💧 생수 6병', price: 0.6, desc: '집에서 물 마실 때 목마름이 가득 참' , once: false },
      { id: 'fruit', name: '🍎 과일 바구니', price: 1.5, desc: '배고픔 +15 · 오늘 이동 속도 ×1.1', h: 15, t: 10, daily: true },
      { id: 'watch', name: '⌚ 스마트워치', price: 25, desc: '판정 제한시간 영구 +1초', once: true },
      { id: 'shoes', name: '👟 러닝화', price: 12, desc: '이동 속도 영구 ×1.15', once: true },
      { id: 'cam', name: '📹 블랙박스', price: 30, desc: '사고 수리비 영구 절반', once: true },
      { id: 'raffle', name: '🎁 경품 응모권', price: 1, desc: '10% 확률로 100만원 상품권' },
      { id: 'bread', name: '🍞 식빵', price: 0.3, desc: '배고픔 +25', h: 25 },
      { id: 'milk', name: '🥛 우유', price: 0.3, desc: '배고픔 +10 · 목마름 +30', h: 10, t: 30 },
      { id: 'banana', name: '🍌 바나나 한 송이', price: 0.5, desc: '배고픔 +20 · 오늘 이동 ×1.1', h: 20, t: 5, buff: 'fruit' },
      { id: 'juice', name: '🧃 오렌지주스', price: 0.4, desc: '목마름 +45', t: 45 },
      { id: 'choco', name: '🍫 초콜릿', price: 0.2, desc: '배고픔 +12', h: 12 },
      { id: 'dosirak', name: '🍱 도시락', price: 0.6, desc: '배고픔 +45 · 목마름 +5', h: 45, t: 5 },
      { id: 'egg', name: '🥚 계란 한 판', price: 1, desc: '집밥 2번 더 (생활비 절반)' },
      { id: 'hanwoo', name: '🥩 한우 선물 세트', price: 15, desc: '집밥 3번 더 · 오늘 판정 +1초', buff: 'steak' },
      { id: 'ionbox', name: '🥤 이온음료 한 박스', price: 2, desc: '집에서 물 마실 때 가득 참 ×12' },
      { id: 'uniform', name: '🎽 새 심판복', price: 20, desc: '관중 열기 영구 +5', once: true },
      { id: 'mattress', name: '🛏 메모리폼 매트리스', price: 40, desc: '자고 나도 덜 배고픔 · 매일 아침 개운함(이동 ×1.1)', once: true },
      { id: 'purifier', name: '🚰 정수기', price: 60, desc: '집에서 물 마시면 항상 수분 가득', once: true }
    ],
    cafe: [
      { id: 'coffee', name: '☕ 아메리카노', price: 0.45, desc: '목마름 +40 · 오늘 판정 +2초', t: 40, daily: true },
      { id: 'latte', name: '🥛 카페라테', price: 0.55, desc: '목마름 +35 · 배고픔 +5 · 오늘 판정 +1초', t: 35, h: 5, daily: true },
      { id: 'cake', name: '🍰 조각 케이크', price: 0.65, desc: '배고픔 +20 · 오늘 관중 열기 +10', h: 20, daily: true }
    ],
    diner: [
      { id: 'meal', name: '🍚 백반 정식', price: 0.9, desc: '배고픔 +65 · 목마름 +15 · 오늘 생활비 -3', h: 65, t: 15, daily: true },
      { id: 'bbq', name: '🥓 삼겹살 정식', price: 1.8, desc: '배고픔 +75 · 오늘 판정 +1초', h: 75, t: 10, daily: true }
    ],
    hansik: [
      { id: 'bibim', name: '🥗 비빔밥', price: 0.9, desc: '배고픔 +55 · 목마름 +10', h: 55, t: 10 },
      { id: 'bulgogi', name: '🍖 불고기 정식', price: 1.4, desc: '배고픔 +70 · 오늘 판정 +1초', h: 70, t: 10, buff: 'bbq' },
      { id: 'sikhye', name: '🍶 식혜', price: 0.3, desc: '목마름 +40', t: 40 }
    ],
    steak: [
      { id: 'steakm', name: '🥩 등심 스테이크', price: 3.5, desc: '배고픔 +85 · 오늘 판정 +1초 · 이동 ×1.1', h: 85, t: 5, buff: 'steak' },
      { id: 'lemon', name: '🍋 레모네이드', price: 0.5, desc: '목마름 +45', t: 45 }
    ],
    gukbap: [
      { id: 'pork', name: '🍲 돼지국밥', price: 0.9, desc: '배고픔 +65 · 목마름 +20', h: 65, t: 20 },
      { id: 'sundae', name: '🍲 순대국', price: 0.9, desc: '배고픔 +60 · 목마름 +20', h: 60, t: 20 }
    ],
    sushi: [
      { id: 'sushiset', name: '🍣 모둠 초밥', price: 2.2, desc: '배고픔 +60', h: 60, t: 5 },
      { id: 'udon', name: '🍜 우동', price: 0.9, desc: '배고픔 +45 · 목마름 +25', h: 45, t: 25 },
      { id: 'tea', name: '🍵 녹차', price: 0.2, desc: '목마름 +35', t: 35 }
    ],
    bunsik: [
      { id: 'tteok', name: '🌶 떡볶이', price: 0.5, desc: '배고픔 +35', h: 35 },
      { id: 'twigim', name: '🍤 모둠 튀김', price: 0.4, desc: '배고픔 +25', h: 25 },
      { id: 'eomuk', name: '🍢 어묵탕', price: 0.3, desc: '배고픔 +10 · 목마름 +25', h: 10, t: 25 }
    ],
    chicken: [
      { id: 'chick', name: '🍗 치킨 반 마리', price: 1.2, desc: '배고픔 +55', h: 55 },
      { id: 'cola', name: '🥤 콜라', price: 0.25, desc: '목마름 +40', t: 40 }
    ],
    pizza: [
      { id: 'pizz', name: '🍕 피자 한 판', price: 1.8, desc: '배고픔 +70', h: 70 },
      { id: 'cider', name: '🥤 사이다', price: 0.25, desc: '목마름 +40', t: 40 }
    ],
    burger: [
      { id: 'bset', name: '🍔 버거 세트', price: 0.9, desc: '배고픔 +55 · 목마름 +30', h: 55, t: 30 }
    ],
    coffee2: [
      { id: 'coffee', name: '🧊 아이스 아메리카노', price: 0.45, desc: '목마름 +40 · 오늘 판정 +2초', t: 40, daily: true },
      { id: 'croissant', name: '🥐 크루아상', price: 0.4, desc: '배고픔 +20', h: 20 }
    ],
    bubble: [
      { id: 'boba', name: '🧋 흑당 버블티', price: 0.5, desc: '목마름 +50 · 배고픔 +10', t: 50, h: 10 }
    ],
    gym: [
      { id: 'gymday', name: '🏃 1일 이용권', price: 1, desc: '몸 풀기. 오늘 이동 속도 ×1.2', daily: true },
      { id: 'gympass', name: '💪 1년 회원권', price: 30, desc: '꾸준한 운동. 이동 속도 영구 ×1.1', once: true },
      { id: 'sports', name: '🥤 이온음료', price: 0.2, desc: '목마름 +45', t: 45 }
    ],
    pharm: [
      { id: 'vitamin', name: '💊 비타민', price: 0.8, desc: '오늘 판정 제한시간 +1초', daily: true },
      { id: 'pas', name: '🩹 근육 파스', price: 0.5, desc: '오늘 이동 속도 ×1.1', daily: true }
    ]
  };
  // ---------- 하늘타워: 150m 고층빌딩, 엘리베이터로 옥상 전망대 ----------
  const TOWER = { x0: 203, x1: 227, z0: 158, z1: 182, h: 150 };
  const roofBoxes = [];
  function buildTower() {
    const T = TOWER, cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2, W = T.x1 - T.x0, D = T.z1 - T.z0;
    const gt = canvasTex(64, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#5b8bc4'); g.addColorStop(1, '#2c4f7c'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#cbd5e1'; x.fillRect(0, 0, w, 4); x.fillRect(0, 0, 3, h); }, true);
    gt.repeat.set(W / 3, (T.h - 6) / 3.2);
    W3.towerM = M(0xffffff, 0.15, { metalness: 0.6, map: gt, emissive: 0xffe2a8, emissiveIntensity: 0 });
    box(W, T.h - 6, D, W3.towerM, cx, 6 + (T.h - 6) / 2, cz);
    // 위로 갈수록 살짝 좁아지는 꼭대기 + 첨탑
    box(W + 0.6, 1.2, D + 0.6, M(0xe2e8f0, 0.4, { metalness: 0.5 }), cx, T.h + 0.6 - 1.2, cz);
    box(0.5, 24, 0.5, M(0xe2e8f0, 0.3, { metalness: 0.7 }), cx + W / 2 - 3, T.h + 12, cz + D / 2 - 3);
    W3.towerTip = glow(cx + W / 2 - 3, T.h + 24.5, cz + D / 2 - 3, 6, 0xff3b3b); W3.towerTip.material.opacity = 0.9;
    // 옥상: 바닥, 유리 난간, 헬기장, 망원경, 벤치, 엘리베이터 기계실
    const y0 = T.h;
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), M(0x9ca3af, 0.8)); fl.rotation.x = -Math.PI / 2; fl.position.set(cx, y0 + 0.02, cz); scene.add(fl);
    const hp = new THREE.Mesh(new THREE.RingGeometry(4, 4.6, 32), new THREE.MeshBasicMaterial({ color: 0xfacc15 })); hp.rotation.x = -Math.PI / 2; hp.position.set(cx + 3, y0 + 0.04, cz + 3); scene.add(hp);
    const hT = canvasTex(128, 128, (x, w) => { x.fillStyle = '#facc15'; x.font = 'bold 100px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', w / 2, w / 2 + 6); });
    const hm = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: hT, transparent: true })); hm.rotation.x = -Math.PI / 2; hm.position.set(cx + 3, y0 + 0.05, cz + 3); scene.add(hm);
    const glassR = M(0xbfdbfe, 0.05, { transparent: true, opacity: 0.35, metalness: 0.5 });
    for (const [w, d, x, z] of [[W, 0.1, cx, T.z0 + 0.3], [W, 0.1, cx, T.z1 - 0.3], [0.1, D, T.x0 + 0.3, cz], [0.1, D, T.x1 - 0.3, cz]]) { box(w, 1.2, d, glassR, x, y0 + 0.6, z); box(w + 0.05, 0.08, d + 0.05, M(0xe5e7eb, 0.3, { metalness: 0.7 }), x, y0 + 1.22, z); }
    const ex = cx - 6, ez = cz - 6;
    box(5, 3.2, 4, M(0x475569, 0.6), ex, y0 + 1.6, ez); roofBoxes.push({ x0: ex - 2.5, x1: ex + 2.5, z0: ez - 2, z1: ez + 2 });
    box(2.2, 2.6, 0.1, M(0xcbd5e1, 0.2, { metalness: 0.8 }), ex, y0 + 1.3, ez + 2.02);
    W3.elevRoof = { x: ex, z: ez + 3.2 };
    for (const [x, z, a] of [[T.x0 + 2, cz + 6, -Math.PI / 2], [cx + 4, T.z0 + 2, Math.PI], [T.x1 - 2, cz - 6, Math.PI / 2]]) {
      const g = new THREE.Group(); g.position.set(x, y0, z); g.rotation.y = a; scene.add(g);
      box(0.15, 1.1, 0.15, M(0x374151, 0.5), 0, 0.55, 0, g); const sc = box(0.25, 0.25, 0.8, M(0x1f2937, 0.4, { metalness: 0.6 }), 0, 1.25, 0.1, g); sc.rotation.x = -0.25;
      roofBoxes.push({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 });
    }
    for (const [x, z] of [[cx - 7, cz + 7], [cx + 8, cz - 8]]) { box(2, 0.45, 0.6, M(0x8b5a2b, 0.7), x, y0 + 0.45, z); roofBoxes.push({ x0: x - 1, x1: x + 1, z0: z - 0.3, z1: z + 0.3 }); }
    // 아래쪽 2층부터 위까지는 막는다 (로비는 상점 벽이 막음)
    W3.towerLobby = { x: cx, z: cz };
  }
  function openElevator(onRoof) {
    clearKeys();
    const go = up => startFade(() => {
      if (up) { L.onRoof = true; P.fy = TOWER.h; P.x = W3.elevRoof.x; P.z = W3.elevRoof.z; P.yaw = Math.PI * 0.75; toast = { text: '🏙 하늘타워 옥상 전망대 · 50층 150m', t: 0 }; }
      else { L.onRoof = false; P.fy = 0; P.x = W3.elevLobby.x; P.z = W3.elevLobby.z - 1.2; P.yaw = -Math.PI / 2; toast = { text: '🏙 1층 로비', t: 0 }; }
      P.pitch = 0; fade = { t: 1, back: true };
    }, up ? '🛗  띵동… 50층' : '🛗  띵동… 1층');
    showCard('🛗 하늘타워 엘리베이터', onRoof ? '1층 로비로 내려갈까요?' : '옥상 전망대(50층, 150m)로 올라갈까요?\n도시 전체와 경기장들이 한눈에 보입니다.', onRoof ? [['⬇ 1층 로비', () => go(false)], ['그대로 있기', () => {}]] : [['⬆ 옥상 전망대', () => go(true)], ['그대로 있기', () => {}]]);
  }

  // ---------- 지하철: 역 다섯 곳, 지하 승강장, 열차 ----------
  const STATIONS = [
    { id: 'home', name: '집앞역', x: 28, z: 12 },
    { id: 'arena', name: '아레나역', x: 78, z: 139 },
    { id: 'down', name: '시내역', x: 150, z: 113 },
    { id: 'mart', name: '마트역', x: 186, z: -50 },
    { id: 'stad', name: '스타디움역', x: 405, z: 257 }
  ];
  const SX = -2600, RIDE_Z = 70;
  function buildMetro() {
    // 거리의 역 입구: 유리 지붕, 내려가는 계단, 🚇 간판
    for (const st of STATIONS) {
      const [d, i, rd] = ROADS.map(r => [...nearOn(r, st.x, st.z), r]).sort((a, b) => a[0] - b[0])[0];
      const p = rd.pts[i], ax = p.x - st.x, az = p.z - st.z, al = Math.hypot(ax, az) || 1;
      st.face = [ax / al, az / al]; st.yaw = Math.atan2(st.face[0], st.face[1]);
      const g = new THREE.Group(); g.position.set(st.x, 0, st.z); g.rotation.y = st.yaw; scene.add(g);
      box(3.2, 0.12, 5, M(0x16a34a, 0.4), 0, 2.7, 0, g);
      box(3.2, 2.6, 0.1, M(0x93c5fd, 0.1, { transparent: true, opacity: 0.35 }), 0, 1.3, -2.5, g);
      for (const sx of [-1.55, 1.55]) { box(0.1, 2.6, 5, M(0x93c5fd, 0.1, { transparent: true, opacity: 0.35 }), sx, 1.3, 0, g); box(0.12, 2.7, 0.12, M(0x334155, 0.4), sx, 1.35, 2.45, g); }
      box(2.8, 0.06, 4.6, M(0x0b0f17, 0.9), 0, 0.03, -0.1, g);
      for (let k = 0; k < 6; k++) box(2.6, 0.08, 0.35, M(0x6b7280, 0.6), 0, 0.06 - k * 0.0, 1.6 - k * 0.65, g).scale.set(1, 1, 1);
      const sT = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#0b3d91'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🚇 ' + st.name, w / 2, h / 2 - 12); x.font = '22px sans-serif'; x.fillStyle = '#facc15'; x.fillText('지하철 1호선', w / 2, h / 2 + 30); });
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4), new THREE.MeshBasicMaterial({ map: sT, toneMapped: false, side: THREE.DoubleSide })); sg.position.set(0, 3.5, 2.4); g.add(sg);
      const c = Math.cos(st.yaw), s2 = Math.sin(st.yaw);
      // 옆과 뒤는 막고, 길 쪽(계단 입구)만 열어 둔다
      const bw = Math.abs(c) * 3.2 + Math.abs(s2) * 5, bd = Math.abs(s2) * 3.2 + Math.abs(c) * 5;
      block(st.x - bw / 2, st.x + bw / 2, st.z - bd / 2, st.z + bd / 2, true, true);
      st.door = { x: st.x + st.face[0] * 3.4, z: st.z + st.face[1] * 3.4 };
    }
    // 지하 승강장 (멀리 따로 지음, 벽으로 막혀 있음)
    const H = 4.2;
    const tile = canvasTex(64, 64, (x, w) => { x.fillStyle = '#d6d3d1'; x.fillRect(0, 0, w, w); x.strokeStyle = '#a8a29e'; x.lineWidth = 2; x.strokeRect(0, 0, w, w); }, true); tile.repeat.set(35, 6);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(70, 12), M(0xffffff, 0.6, { map: tile })); fl.rotation.x = -Math.PI / 2; fl.position.set(SX, 0.01, 0); scene.add(fl);
    box(70, 0.06, 0.3, M(0xfacc15, 0.5), SX, 0.03, 5.6);
    box(70, 1.2, 6, M(0x27272a, 0.9), SX, -0.6, 9); // 선로 바닥 (승강장보다 낮게)
    for (const z of [7.8, 10.2]) box(70, 0.12, 0.12, M(0x9ca3af, 0.3, { metalness: 0.8 }), SX, 0.06, z);
    const ce = new THREE.Mesh(new THREE.PlaneGeometry(70, 18), M(0x3f3f46, 0.9)); ce.rotation.x = Math.PI / 2; ce.position.set(SX, H, 3); scene.add(ce);
    const wallM = M(0xe7e5e4, 0.8);
    box(70, H, 0.3, wallM, SX, H / 2, -6); block(SX - 35, SX + 35, -6.3, -5.85);
    box(70, H, 0.3, M(0x52525b, 0.9), SX, H / 2, 12);
    for (const x of [-35, 35]) { box(0.3, H, 18, wallM, SX + x, H / 2, 3); block(SX + x - 0.2, SX + x + 0.2, -6, 12); }
    block(SX - 35, SX + 35, 5.85, 12.5); // 선로로는 못 내려간다
    for (let x = -28; x <= 28; x += 8) { box(0.6, H, 0.6, M(0xa8a29e, 0.6), SX + x, H / 2, 2); block(SX + x - 0.3, SX + x + 0.3, 1.7, 2.3); }
    for (let x = -30; x <= 30; x += 6) box(1.6, 0.06, 0.3, M(0xffffff, 0.3, { emissive: 0xffffff, emissiveIntensity: 1 }), SX + x, H - 0.05, 2);
    W3.metroLight = new THREE.PointLight(0xffffff, 0, 60, 1.2); W3.metroLight.position.set(SX, 3.6, 3); scene.add(W3.metroLight);
    W3.stationT = canvasTex(1024, 192, () => {});
    for (const x of [-16, 16]) { const sg = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.9), new THREE.MeshBasicMaterial({ map: W3.stationT, toneMapped: false })); sg.position.set(SX + x, 2.6, -5.84); scene.add(sg); }
    // 계단(올라가는 곳)
    for (let k = 0; k < 8; k++) box(3, 0.25, 0.4, M(0x78716c, 0.6), SX - 30, 0.12 + k * 0.25, -5.6 + k * 0.0);
    box(3.2, 3, 0.2, M(0x0b3d91, 0.5), SX - 30, 2.6, -5.7);
    W3.metroStairs = { x: SX - 30, z: -3.8 };
    // 열차 (3량): 은색 몸통, 파란 띠, 창문, 문
    const tr = new THREE.Group(); scene.add(tr); W3.train = tr;
    for (let k = 0; k < 3; k++) {
      const cx = (k - 1) * 18.6;
      box(18, 3.1, 3, M(0xd1d5db, 0.3, { metalness: 0.6 }), cx, 1.15, 0, tr);
      box(18.02, 0.35, 3.02, M(0x1d4ed8, 0.4), cx, 0.55, 0, tr);
      for (let wx = -7.5; wx <= 7.5; wx += 2.5) box(1.6, 0.9, 3.04, M(0x0f172a, 0.2, { emissive: 0xfff3c4, emissiveIntensity: 0.25 }), cx + wx, 1.75, 0, tr);
      for (const dx of [-5, 0, 5]) box(1.3, 2.2, 3.06, M(0x94a3b8, 0.3, { metalness: 0.6 }), cx + dx, 1.0, 0, tr);
    }
    tr.position.set(SX - 200, 0, 9);
    W3.trainState = { x: -200, mode: 'gone', t: 0 };
    // 달리는 열차 안 (승강장과 떨어진 곳)
    const R = { x: SX, z: RIDE_Z };
    const rf = new THREE.Mesh(new THREE.PlaneGeometry(18, 3), M(0x9ca3af, 0.7)); rf.rotation.x = -Math.PI / 2; rf.position.set(R.x, 0.01, R.z); scene.add(rf);
    const rc = new THREE.Mesh(new THREE.PlaneGeometry(18, 3), M(0xf1f5f9, 0.8)); rc.rotation.x = Math.PI / 2; rc.position.set(R.x, 2.4, R.z); scene.add(rc);
    for (const sd of [-1, 1]) {
      box(18, 0.75, 0.2, M(0xe2e8f0, 0.6), R.x, 0.38, R.z + sd * 1.5); box(18, 0.55, 0.2, M(0xe2e8f0, 0.6), R.x, 2.1, R.z + sd * 1.5);
      box(18, 1.05, 0.05, M(0x93c5fd, 0.05, { transparent: true, opacity: 0.25 }), R.x, 1.28, R.z + sd * 1.5);
      box(16, 0.45, 0.6, M(0x2563eb, 0.6), R.x, 0.45, R.z + sd * 1.15); // 긴 의자
      block(R.x - 9, R.x + 9, R.z + sd * 1.5 - 0.15, R.z + sd * 1.5 + 0.15); block(R.x - 8, R.x + 8, R.z + sd * 1.15 - 0.3, R.z + sd * 1.15 + 0.3);
    }
    for (const x of [-9, 9]) { box(0.2, 2.4, 3, M(0xcbd5e1, 0.5), R.x + x, 1.2, R.z); block(R.x + x - 0.1, R.x + x + 0.1, R.z - 1.5, R.z + 1.5); }
    for (let x = -6; x <= 6; x += 3) box(0.05, 2.4, 0.05, M(0xd4d4d8, 0.2, { metalness: 0.8 }), R.x + x, 1.2, R.z);
    box(17, 0.04, 0.25, M(0xffffff, 0.3, { emissive: 0xffffff, emissiveIntensity: 1 }), R.x, 2.38, R.z);
    W3.rideLight = new THREE.PointLight(0xffffff, 0, 14, 1.2); W3.rideLight.position.set(R.x, 2.1, R.z); scene.add(W3.rideLight);
    // 터널 벽과 지나가는 불빛
    box(60, 4, 0.3, M(0x1c1917, 1), R.x, 1.5, R.z + 3.5); box(60, 4, 0.3, M(0x1c1917, 1), R.x, 1.5, R.z - 3.5);
    W3.tunnelLights = [];
    for (let i = 0; i < 14; i++) for (const sd of [-1, 1]) { const b = box(0.8, 0.12, 0.1, M(0xffffff, 0.3, { emissive: 0xfff1c1, emissiveIntensity: 1.5 }), R.x - 30 + i * 4.3, 1.6, R.z + sd * 3.3); W3.tunnelLights.push(b); }
  }
  function drawStation(name, next) {
    const c = W3.stationT.canvas, x = c.getContext('2d'), w = c.width, h = c.height;
    x.fillStyle = '#0b3d91'; x.fillRect(0, 0, w, h); x.fillStyle = '#facc15'; x.fillRect(0, h - 18, w, 18);
    x.fillStyle = '#fff'; x.font = 'bold 92px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, w / 2, h * 0.42);
    x.font = '30px sans-serif'; x.fillText('지하철 1호선 · ' + next, w / 2, h * 0.8); W3.stationT.needsUpdate = true;
  }
  const FARE = 0.14, FARE_ADD = 0.01; // 기본 1,400원, 2정거장 넘으면 한 정거장마다 100원 더
  function enterMetro(st) {
    if (STORY.money < FARE) { toast = { text: '💳 교통카드 잔액이 모자라요 (1,400원)', t: 0 }; return; }
    STORY.earn('지하철 기본요금', -FARE);
    toast = { text: `💳 삑! 교통카드 -1,400원 · 남은 돈 ${fmtMoney(STORY.money)}`, t: 0 };
    startFade(() => {
      L.stage = 'subway'; L.station = st; P.fy = 0; P.x = W3.metroStairs.x + 1.5; P.z = W3.metroStairs.z + 1; P.yaw = Math.PI / 2; P.pitch = 0;
      drawStation(st.name, '열차가 곧 들어옵니다'); W3.trainState = { x: -200, mode: 'in', t: 0 }; W3.metroLight.intensity = 1.2;
      fade = { t: 1, back: true }; toast = { text: `🚇 ${st.name} 승강장 · 열차가 들어오면 E`, t: 0 };
    }, '🚶 계단을 내려가는 중…');
  }
  function exitMetro(st) {
    startFade(() => {
      L.stage = 'out'; W3.metroLight.intensity = 0; W3.rideLight.intensity = 0;
      P.fy = 0; P.x = st.door.x; P.z = st.door.z; P.yaw = Math.atan2(st.face[0], st.face[1]); P.pitch = 0;
      pushOut(P, 0.3, walkBoxes);
      fade = { t: 1, back: true }; toast = { text: `🚇 ${st.name} 출구`, t: 0 };
    });
  }
  function boardTrain() {
    clearKeys();
    const here = L.station, btns = [['안 탈래요', () => {}]];
    for (const st of STATIONS) if (st !== here) {
      const hops = Math.abs(STATIONS.indexOf(st) - STATIONS.indexOf(here)), add = Math.max(0, hops - 2) * FARE_ADD;
      btns.push([`${st.name} (${hops}정거장${add ? ` · 추가 ${fmtMoney(add)}` : ''})`, () => {
      if (add) { if (STORY.money < add) { toast = { text: '💳 잔액이 모자라요', t: 0 }; return; } STORY.earn('지하철 거리 추가요금', -add); }
      startFade(() => {
        L.stage = 'train'; L.ride = { to: st, t: 0, dur: 7 + Math.abs(STATIONS.indexOf(st) - STATIONS.indexOf(here)) * 1.5 };
        P.x = SX - 2; P.z = RIDE_Z; P.yaw = Math.PI / 2; P.pitch = 0; W3.rideLight.intensity = 1; W3.metroLight.intensity = 0;
        fade = { t: 1, back: true }; toast = { text: `🚇 이번 열차는 ${st.name}까지 갑니다${add ? ` · 💳 추가 -${fmtMoney(add)}` : ''}`, t: 0 };
      });
    }]); }
    showCard(`🚇 ${here.name} · 어디로 갈까요?`, '노선: ' + STATIONS.map(s => s === here ? `[${s.name}]` : s.name).join(' ─ ') + `\n\n기본요금 1,400원은 개찰구에서 냈어요. 3정거장부터 한 정거장마다 100원 추가 · 💰 ${fmtMoney(STORY.money)}`, btns);
  }
  function stepMetro(dt) {
    if (L.stage === 'subway') {
      const T = W3.trainState; T.t += dt;
      if (T.mode === 'in') { T.x = -200 + 200 * (1 - Math.pow(1 - Math.min(1, T.t / 5), 3)); if (T.t >= 5) { T.mode = 'wait'; T.t = 0; drawStation(L.station.name, '열차가 도착했습니다 · 타려면 E'); } }
      else if (T.mode === 'wait') { if (T.t > 20) { T.mode = 'out'; T.t = 0; } }
      else if (T.mode === 'out') { T.x = 200 * Math.pow(Math.min(1, T.t / 5), 2); if (T.t >= 5) { T.mode = 'gone'; T.t = 0; drawStation(L.station.name, '다음 열차를 기다리는 중'); } }
      else if (T.mode === 'gone' && T.t > 4) { T.mode = 'in'; T.t = 0; T.x = -200; drawStation(L.station.name, '열차가 곧 들어옵니다'); }
      W3.train.position.x = SX + T.x;
    } else if (L.stage === 'train') {
      const R = L.ride; R.t += dt;
      const v = 24 * Math.min(1, R.t / 1.5, Math.max(0, (R.dur - R.t) / 1.5));
      for (const b of W3.tunnelLights) { b.position.x -= v * dt; if (b.position.x < SX - 30) b.position.x += 60; }
      if (R.t >= R.dur && !R.done) { R.done = true; toast = { text: `🚇 ${R.to.name}입니다. 내리실 문은 오른쪽입니다`, t: 0 }; L.station = R.to; exitMetro(R.to); }
    }
  }

  // ---------- 배고픔·목마름, 앉아서 먹기 ----------
  function eat(h, t) {
    STORY.hunger = clamp(STORY.hunger + h, 0, 100); STORY.thirst = clamp(STORY.thirst + t, 0, 100); STORY.save();
    SFX.init && SFX.door && 0;
  }
  let lastWarn = '';
  function stepNeeds(dt) {
    const run = L.mode === 'walk' && keys.run && (keys.f || keys.b || keys.l || keys.r) ? 1.8 : 1;
    STORY.hunger = Math.max(0, STORY.hunger - dt * 0.07 * run);
    STORY.thirst = Math.max(0, STORY.thirst - dt * 0.1 * run * (STORY.perks.aircon ? 0.7 : 1));
    const w = STORY.hunger < 15 ? '😵 너무 배고프다! 걸음이 느려지고 판단이 흐려진다' : STORY.thirst < 15 ? '😵 목이 너무 마르다! 걸음이 느려지고 판단이 흐려진다' : STORY.hunger < 30 ? '🍚 배가 고프다… 식당에 가 볼까' : STORY.thirst < 30 ? '💧 목이 마르다… 물이라도 마시자' : '';
    if (w && w !== lastWarn) toast = { text: w, t: 0 };
    lastWarn = w;
  }
  // ---------- 음식 모양 (현실처럼) + 먹는 모습 ----------
  // 음식은 먹는 사람 쪽(-z) 끝부터 한 입씩 줄어들고, 국물·밥은 그릇 속에서 높이가 내려가고, 음료는 잔 속에서 세로로 줄어든다
  const FT = {};
  function foodTex(key, fn, rep) { if (!FT[key]) FT[key] = canvasTex(128, 128, fn, rep); return FT[key]; }
  function dishKind(o) {
    const n = o.name;
    if (!o.h || (o.h <= 15 && o.t >= 25)) {
      if (/버블|타피오카/.test(n)) return 'bubble';
      if (/셰이크/.test(n)) return 'shake';
      if (/커피|라테|아메리카노|에스프레소|콘 레체|말차|홍차|밀크티|드립|콜드브루|초콜라테/.test(n)) return 'mug';
      return 'glass';
    }
    if (/스테이크|돈카츠|브리스킷|하몬|로스트|립아이|피시 앤 칩스|삼겹살|불고기/.test(n)) return 'slab';
    if (/라멘|우동|소바|국수|라면|쌀국수/.test(n)) return 'noodle';
    if (/국밥|순대국|해장국|곰탕|설렁탕|감자탕|육개장|갈비탕|된장찌개|김치찌개/.test(n)) return 'ttuk';
    if (/떡볶이/.test(n)) return 'tteok';
    if (/국밥|미소|가스파초|수프|해장|탕|찌개/.test(n)) return 'soup';
    if (/파에야/.test(n)) return 'paella';
    if (/비빔밥|텐동|덮밥|백반|정식|커리|마살라|빈|매시드/.test(n)) return 'ricebowl';
    if (/버거/.test(n)) return 'burger';
    if (/피자|페퍼로니|오코노미/.test(n)) return 'pizza';
    if (/초밥|스시|오니기리/.test(n)) return 'sushi';
    if (/케이크|팬케이크|스콘|타르트|쇼트브레드|애프터눈|파이/.test(n)) return 'cake';
    if (/핫도그|추로스|부리토|보카디요|프레첼|바게트|크루아상/.test(n)) return 'long';
    if (/샌드위치|토스트|오믈렛|브렉퍼스트|판 콘|콘브레드|난/.test(n)) return 'sandwich';
    if (/치킨|너겟|교자|만두|타코야키|크로케타|도넛|치즈볼|타코|타파스|나초|노트|튀김/.test(n)) return 'pieces';
    return 'slab'; // 스테이크, 돈카츠, 브리스킷, 하몬, 로스트, 불고기 ...
  }
  function drinkColor(n) {
    return /콜라/.test(n) ? 0x3b1d0e : /오렌지|생오렌지/.test(n) ? 0xf59e0b : /레몬/.test(n) ? 0xfde68a : /식혜|오르차타/.test(n) ? 0xf1e6cf : /우롱|아이스티|홍차/.test(n) ? 0xb45309 : /라씨|망고/.test(n) ? 0xfbbf24 : /사과/.test(n) ? 0xfcd34d : /샹그리아/.test(n) ? 0x9f1239 : /녹차|말차/.test(n) ? 0x84cc16 : /초콜라테|초코/.test(n) ? 0x4a2511 : /라테|콘 레체|밀크/.test(n) ? 0xc8a27a : /커피|아메리카노|에스프레소|드립|콜드브루/.test(n) ? 0x3b2314 : /이온|스포츠/.test(n) ? 0xbae6fd : 0xdbeafe;
  }
  // 둥근 음식을 z 방향으로 얇게 썬 조각들로 만든다 (위에서 보면 둥글고, 앞에서부터 베어 먹을 수 있다)
  function slicedRound(parent, R, N, layers, shape) {
    const segs = [], len = 2 * R / N;
    for (let i = 0; i < N; i++) {
      const zc = -R + len * (i + 0.5), half = Math.sqrt(Math.max(0, R * R - zc * zc)) || R * 0.2;
      const w = shape === 'tri' ? 2 * R * (i + 0.6) / N : 2 * half;
      const sg = new THREE.Group(); sg.position.z = zc; parent.add(sg);
      let y = 0;
      for (const L2 of layers) {
        const hh = L2.dome ? L2.h * Math.max(0.35, half / R) : L2.h;
        const m = new THREE.Mesh(new THREE.BoxGeometry(w * (L2.wk || 1), hh, len * 1.01), L2.m); m.position.y = y + hh / 2 + (L2.dy || 0); sg.add(m);
        y += hh + (L2.dy || 0);
      }
      sg.userData = { z: zc, len }; segs.push(sg);
    }
    return segs;
  }
  function buildDish(o, g) {
    const kind = dishKind(o), comps = [], n = o.name;
    const plateM = M(0xffffff, 0.3), m = (c, r, x) => M(c, r == null ? 0.6 : r, x);
    const plate = (r) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, 0.02, 32), plateM); p.position.y = 0.01; g.add(p); const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.97, 0.008, 6, 32), plateM); rim.rotation.x = Math.PI / 2; rim.position.y = 0.022; g.add(rim); };
    const bowl = (r, h, col) => {
      const pts = []; for (let i = 0; i <= 10; i++) { const a = i / 10; pts.push(new THREE.Vector2(r * (0.45 + 0.55 * Math.sin(a * Math.PI / 2)), h * a)); }
      const b = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), m(col, 0.35, { side: THREE.DoubleSide })); g.add(b);
      const ft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.42, 0.012, 20), m(col, 0.35)); ft.position.y = 0.006; g.add(ft);
      return { r, h };
    };
    // 국물·밥이 그릇 안에서 내려간다 (토핑은 하나씩 사라짐)
    const level = (B, col, tex, toppings) => {
      const top = new THREE.Group(); top.position.y = B.h * 0.85; g.add(top);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(B.r * 0.93, B.r * 0.93, 0.01, 32), m(col, 0.35, tex ? { map: tex } : {})); top.add(disc);
      const pieces = []; for (const t of toppings || []) { top.add(t); pieces.push(t); }
      comps.push({ type: 'level', obj: top, y0: B.h * 0.85, y1: B.h * 0.12, s1: 0.5, pieces });
    };
    const grill = foodTex('grill', (x, w, h) => { x.fillStyle = '#6b3a1e'; x.fillRect(0, 0, w, h); x.strokeStyle = '#2a140a'; x.lineWidth = 7; for (let i = -w; i < w * 2; i += 26) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke(); } for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(${120 + Math.random() * 60},${60 + Math.random() * 30},20,.4)`; x.fillRect(Math.random() * w, Math.random() * h, 3, 3); } });
    const crumb = foodTex('crumb', (x, w, h) => { x.fillStyle = '#c98a3c'; x.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { x.fillStyle = Math.random() < 0.5 ? '#e0a95a' : '#9a5f22'; x.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3); } });
    const sesame = foodTex('sesame', (x, w, h) => { x.fillStyle = '#c8873a'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff6dc'; for (let i = 0; i < 60; i++) { x.save(); x.translate(Math.random() * w, Math.random() * h); x.rotate(Math.random() * 3); x.fillRect(-3, -1.5, 6, 3); x.restore(); } });
    const noodleT = foodTex('noodle', (x, w, h) => { x.fillStyle = '#e8c98f'; x.fillRect(0, 0, w, h); x.strokeStyle = '#f6e3b4'; x.lineWidth = 3; for (let i = 0; i < 26; i++) { x.beginPath(); for (let k = 0; k <= w; k += 8) x.lineTo(k, i * 5 + Math.sin(k / 9 + i) * 4); x.stroke(); } });
    const riceT = foodTex('rice', (x, w, h) => { x.fillStyle = '#f5f5f0'; x.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { x.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#e7e5dc'; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * h, 3, 1.6, Math.random() * 3, 0, 7); x.fill(); } });
    const egg = () => { const e = new THREE.Group(); const w = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m(0xfafaf9, 0.4)); w.scale.set(1, 0.6, 1.3); e.add(w); const y = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 6), m(0xf59e0b, 0.3)); y.position.y = 0.006; y.scale.y = 0.4; e.add(y); return e; };
    const onion = (x, z) => { const o2 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 8), m(0x65a30d)); o2.position.set(x, 0.008, z); return o2; };
    if (kind === 'noodle' || kind === 'soup') {
      const B = bowl(0.13, 0.09, /라멘|돈코츠/.test(n) ? 0x7f1d1d : /소바/.test(n) ? 0x1f2937 : 0xf5f5f4);
      const broth = /소바/.test(n) ? 0x5b3a1a : /미소/.test(n) ? 0xc08a4a : /가스파초/.test(n) ? 0xdc2626 : /국밥/.test(n) ? 0xefe6d6 : 0xe9cf9a;
      const tops = [];
      if (kind === 'noodle') { const e = egg(); e.position.set(0.05, 0.008, -0.03); tops.push(e); for (let i = 0; i < 2; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 16), m(0xc08a6a, 0.5)); c.position.set(-0.04, 0.01 + i * 0.004, 0.02 + i * 0.02); c.rotation.z = 0.2; tops.push(c); } const nori = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.004, 0.05), m(0x14281a, 0.5)); nori.position.set(0.02, 0.02, 0.07); nori.rotation.x = -0.9; tops.push(nori); }
      else for (let i = 0; i < 4; i++) { const meat = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.02), m(0x9a6a4a)); meat.position.set(Math.cos(i * 1.6) * 0.05, 0.008, Math.sin(i * 1.6) * 0.05); tops.push(meat); }
      for (let i = 0; i < 9; i++) tops.push(onion(Math.cos(i * 2.3) * 0.07, Math.sin(i * 2.3) * 0.07));
      level(B, kind === 'noodle' ? 0xffffff : broth, kind === 'noodle' ? noodleT : null, tops);
      if (kind === 'noodle') { const rim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 6, 28), m(broth, 0.3)); rim.rotation.x = Math.PI / 2; comps[comps.length - 1].obj.add(rim); }
      // 숟가락
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.006, 0.14), m(0xd1d5db, 0.2, { metalness: 0.8 })); sp.position.set(0.17, 0.01, 0); g.add(sp);
    } else if (kind === 'ttuk') {
      // 나무 받침 위 검은 뚝배기, 뽀얀 국물에 순대·고기·파·다대기. 옆에 공깃밥과 깍두기
      const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.016, 28), m(0x7c4a21, 0.75)); tray.position.y = 0.008; g.add(tray);
      const pts = []; for (let i = 0; i <= 10; i++) { const a = i / 10; pts.push(new THREE.Vector2(0.088 + 0.032 * Math.sin(a * Math.PI * 0.75), 0.016 + 0.094 * a)); }
      g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 36), m(0x1c1917, 0.5, { side: THREE.DoubleSide })));
      const pb = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.006, 28), m(0x1c1917, 0.5)); pb.position.y = 0.019; g.add(pb);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.006, 6, 36), m(0x292524, 0.45)); lip.rotation.x = Math.PI / 2; lip.position.y = 0.11; g.add(lip);
      // 국물 (뽀얀 사골, 해장국·육개장은 빨갛게)
      const red = /해장|육개장|김치|감자탕/.test(n), broth = red ? 0xb4381c : /된장/.test(n) ? 0x8a6a3a : 0xece3d2;
      const top = new THREE.Group(); top.position.y = 0.098; g.add(top);
      top.add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.006, 32), m(broth, 0.25)));
      const tops = [];
      if (/순대/.test(n)) {
        // 순대: 검붉은 단면에 하얀 당면·찹쌀 점
        const sT = foodTex('sundae', (x, w, h) => { x.fillStyle = '#3b1414'; x.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { x.fillStyle = Math.random() < 0.5 ? '#c9b8a8' : '#6b2a2a'; x.beginPath(); x.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 0, 7); x.fill(); } x.strokeStyle = '#1c0a0a'; x.lineWidth = 8; x.beginPath(); x.arc(w / 2, h / 2, w / 2 - 4, 0, 7); x.stroke(); });
        for (let i = 0; i < 6; i++) { const sd = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.012, 16), [m(0x2a0f0f, 0.5), m(0xffffff, 0.6, { map: sT }), m(0xffffff, 0.6, { map: sT })]); const a = i * 1.05; sd.position.set(Math.cos(a) * 0.062, 0.009, Math.sin(a) * 0.062); sd.rotation.set(0.25 * Math.sin(i), 0, 0.25 * Math.cos(i)); tops.push(sd); }
      }
      // 고기 편육
      for (let i = 0; i < 4; i++) { const mt = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.005, 0.025), m(i % 2 ? 0xd6c2ad : 0xb89478, 0.6)); mt.position.set(Math.cos(i * 1.6 + 0.5) * 0.035, 0.005, Math.sin(i * 1.6 + 0.5) * 0.035); mt.rotation.y = i; tops.push(mt); }
      // 송송 썬 파 + 다대기
      for (let i = 0; i < 14; i++) { const o2 = new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.002, 4, 8), m(i % 3 ? 0x4d9a1f : 0xbef264)); o2.rotation.x = Math.PI / 2; o2.position.set(Math.cos(i * 2.4) * (0.02 + (i % 4) * 0.02), 0.006, Math.sin(i * 2.4) * (0.02 + (i % 4) * 0.02)); tops.push(o2); }
      const dd = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 6), m(0xb91c1c, 0.5)); dd.scale.y = 0.35; dd.position.set(-0.02, 0.006, -0.01); tops.push(dd);
      for (const t of tops) top.add(t);
      tops.reverse(); // 파·다대기부터 사라지고 순대·고기는 끝까지 남는다
      comps.push({ type: 'level', obj: top, y0: 0.098, y1: 0.03, s1: 0.82, pieces: tops });
      // 뚝배기 속 숟가락 (자루가 걸쳐 있음)
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.005, 0.2), m(0xd1d5db, 0.2, { metalness: 0.85 })); sp.position.set(0.07, 0.115, 0.02); sp.rotation.set(-0.35, 0.5, 0); g.add(sp);
      // 공깃밥 (스테인리스 공기)
      const rb = new THREE.Group(); rb.position.set(-0.17, 0, -0.13); g.add(rb);
      const rbPts = []; for (let i = 0; i <= 8; i++) { const a = i / 8; rbPts.push(new THREE.Vector2(0.03 + 0.02 * Math.sin(a * Math.PI / 2), 0.05 * a)); }
      rb.add(new THREE.Mesh(new THREE.LatheGeometry(rbPts, 24), m(0xcbd5e1, 0.2, { metalness: 0.85, side: THREE.DoubleSide })));
      const rice = new THREE.Mesh(new THREE.SphereGeometry(0.048, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), m(0xffffff, 0.7, { map: riceT })); rice.scale.y = 0.45; rice.position.y = 0.046; rb.add(rice);
      // 깍두기·김치
      for (const [x, z, c, cube] of [[0.2, -0.06, 0xdc2626, true], [0.2, 0.08, 0xea580c, false]]) {
        const d = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.014, 18), plateM); d.position.set(x, 0.007, z); g.add(d);
        for (let k = 0; k < 5; k++) { const pc = new THREE.Mesh(cube ? new THREE.BoxGeometry(0.016, 0.016, 0.016) : new THREE.BoxGeometry(0.03, 0.006, 0.014), m(c, 0.5)); pc.position.set(x + Math.cos(k * 1.3) * 0.018, 0.022, z + Math.sin(k * 1.3) * 0.018); pc.rotation.y = k; g.add(pc); }
      }
    } else if (kind === 'tteok') {
      // 넓은 접시에 빨간 양념, 떡과 어묵을 하나씩 집어 먹는다
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.03, 32), m(0xe5e7eb, 0.3)); pan.position.y = 0.015; g.add(pan);
      const sauce = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.006, 32), m(0xc2260f, 0.25)); sauce.position.y = 0.03; g.add(sauce);
      const segs = [];
      for (let i = 0; i < 14; i++) {
        const sg = new THREE.Group(), a = i * 2.39996, r = 0.03 + 0.1 * Math.sqrt((i + 0.5) / 14); sg.position.set(Math.cos(a) * r, 0.04, Math.sin(a) * r); g.add(sg);
        if (i % 4 === 3) { const fc = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.006, 0.03), m(0xd9a35b, 0.6)); fc.rotation.y = i; sg.add(fc); }
        else { const tk = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.06, 10), m(0xe2553b, 0.35)); tk.rotation.set(Math.PI / 2, 0, i); sg.add(tk); }
        segs.push(sg);
      }
      const eg = egg(); eg.position.set(0.02, 0.04, 0.02); g.add(eg);
      segs.sort((a, b) => a.position.z - b.position.z);
      comps.push({ type: 'pieces', segs });
    } else if (kind === 'ricebowl') {
      plate(0.2);
      const B = bowl(0.1, 0.07, 0xe7e5e4); const tops = [];
      const cols = /비빔/.test(n) ? [0xdc2626, 0x65a30d, 0xf59e0b, 0x7c2d12, 0x16a34a] : /커리|마살라|빈/.test(n) ? [0xb45309, 0xb45309, 0xea580c] : /텐동/.test(n) ? [0xe0a95a, 0xe0a95a, 0xd97706] : [0x7c2d12, 0x65a30d];
      cols.forEach((c, i) => { const t = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.035), m(c, 0.5)); t.position.set(Math.cos(i * 1.25) * 0.04, 0.012, Math.sin(i * 1.25) * 0.04); t.rotation.y = i; tops.push(t); });
      if (/비빔|덮밥/.test(n)) { const e = egg(); e.position.y = 0.02; tops.push(e); }
      level(B, 0xffffff, riceT, tops);
      // 반찬 접시
      for (const [x, c] of [[-0.15, 0xdc2626], [0.15, 0x65a30d]]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.012, 16), plateM); d.position.set(x, 0.03, 0.1); g.add(d); const f = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), m(c)); f.scale.y = 0.4; f.position.set(x, 0.04, 0.1); g.add(f); }
    } else if (kind === 'paella') {
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.03, 32, 1, true), m(0x1f2937, 0.4, { metalness: 0.6, side: THREE.DoubleSide })); pan.position.y = 0.015; g.add(pan);
      const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.005, 32), m(0x1f2937, 0.4, { metalness: 0.6 })); g.add(bot);
      const rice = foodTex('paellaT', (x, w, h) => { x.fillStyle = '#e0a020'; x.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { x.fillStyle = Math.random() < 0.5 ? '#f5c242' : '#c98a10'; x.fillRect(Math.random() * w, Math.random() * h, 3, 2); } for (let i = 0; i < 20; i++) { x.fillStyle = '#4d7c0f'; x.beginPath(); x.arc(Math.random() * w, Math.random() * h, 3, 0, 7); x.fill(); } });
      const segs = slicedRound(g, 0.16, 8, [{ h: 0.02, m: m(0xffffff, 0.6, { map: rice }), dy: 0.006 }]);
      segs.forEach((sg, i) => { if (i % 2) return; const sh = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.009, 6, 10, Math.PI * 1.3), m(0xf97316, 0.4)); sh.rotation.x = -Math.PI / 2; sh.position.set((i % 4 - 1.5) * 0.04, 0.03, 0); sg.add(sh); });
      comps.push({ type: 'segs', segs });
      const lem = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 6, 0, Math.PI), m(0xfde047, 0.4)); lem.position.set(0.1, 0.03, 0.08); lem.rotation.x = -Math.PI / 2; g.add(lem);
    } else if (kind === 'burger') {
      plate(0.2);
      const segs = slicedRound(g, 0.075, 7, [{ h: 0.025, m: m(0xd9a35b, 0.6), dy: 0.02 }, { h: 0.006, m: m(0x65a30d, 0.6), wk: 1.12 }, { h: 0.028, m: m(0x4a2a17, 0.8) }, { h: 0.005, m: m(0xfacc15, 0.5), wk: 1.1 }, { h: 0.01, m: m(0xdc2626, 0.6) }, { h: 0.045, m: m(0xffffff, 0.6, { map: sesame }), dome: true }]);
      comps.push({ type: 'segs', segs });
      for (let i = 0; i < 6; i++) { const fr = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.08), m(0xf5c242, 0.6)); fr.position.set(0.13 + (i % 3) * 0.018, 0.03 + Math.floor(i / 3) * 0.012, 0.02 * (i % 2 ? 1 : -1)); fr.rotation.y = i * 0.4; g.add(fr); }
    } else if (kind === 'pizza') {
      plate(0.2);
      const N = 6, segs = [];
      const pT = foodTex('pizzaT', (x, w, h) => { x.fillStyle = '#f5c242'; x.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { x.fillStyle = Math.random() < 0.5 ? '#fde68a' : '#e09b2d'; x.beginPath(); x.arc(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 0, 7); x.fill(); } });
      for (let i = 0; i < N; i++) {
        // 가까운 조각부터 (먹는 사람 쪽 = -z)
        const a0 = Math.PI + (i - N / 2) * (Math.PI * 2 / N) * 0.999, sg = new THREE.Group(); g.add(sg);
        const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.012, 10, 1, false, a0, Math.PI * 2 / N - 0.03), m(0xffffff, 0.5, { map: pT })); sl.position.y = 0.03; sg.add(sl);
        const am = a0 + Math.PI / N; for (let k = 0; k < 2; k++) { const pp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 12), m(0xb91c1c, 0.5)); const rr = 0.06 + k * 0.05; pp.position.set(Math.sin(am) * rr, 0.038, Math.cos(am) * rr); sg.add(pp); }
        sg.userData = { piece: true }; segs.push(sg);
      }
      comps.push({ type: 'pieces', segs });
    } else if (kind === 'sushi') {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.38), m(0xb7835a, 0.7)); board.position.y = 0.012; g.add(board);
      const fish = [0xfb923c, 0xdc2626, 0xfacc15, 0xfb923c, 0xfafaf9, 0xdc2626], segs = [];
      for (let i = 0; i < 6; i++) { const sg = new THREE.Group(); sg.position.set(0, 0.025, -0.15 + i * 0.06); g.add(sg); const r = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.028, 0.035), m(0xffffff, 0.8, { map: riceT })); r.position.y = 0.014; sg.add(r); const f = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.012, 0.04), m(fish[i], 0.3)); f.position.y = 0.034; sg.add(f); if (/오니기리/.test(n)) { r.scale.set(1.2, 1.6, 1.2); f.material = m(0x14281a, 0.5); f.scale.set(0.5, 1, 1.1); f.position.y = 0.01; } segs.push(sg); }
      comps.push({ type: 'pieces', segs });
      const wasabi = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), m(0x84cc16)); wasabi.position.set(0.1, 0.01, 0.1); g.add(wasabi);
    } else if (kind === 'cake') {
      plate(0.15);
      const pancake = /팬케이크/.test(n);
      const layers = pancake ? [{ h: 0.02, m: m(0xd9a35b, 0.6), dy: 0.02 }, { h: 0.02, m: m(0xc8873a, 0.6) }, { h: 0.02, m: m(0xd9a35b, 0.6) }, { h: 0.006, m: m(0xfef3c7, 0.3) }]
        : [{ h: 0.025, m: m(0xfde68a, 0.7), dy: 0.02 }, { h: 0.01, m: m(0xffffff, 0.4) }, { h: 0.025, m: m(0xfde68a, 0.7) }, { h: 0.012, m: m(0xffffff, 0.3) }];
      const segs = pancake ? slicedRound(g, 0.08, 6, layers) : slicedRound(g, 0.08, 6, layers, 'tri');
      const top = segs[segs.length - 1]; const st = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), m(0xdc2626, 0.3)); st.position.y = 0.11; st.scale.y = 1.2; top.add(st);
      comps.push({ type: 'segs', segs });
    } else if (kind === 'long' || kind === 'sandwich' || kind === 'slab') {
      plate(0.2);
      let layers, R = 0.1, N = 7;
      if (kind === 'long') { layers = /핫도그/.test(n) ? [{ h: 0.03, m: m(0xd9a35b, 0.6), dy: 0.02, wk: 1 }, { h: 0.025, m: m(0x9a3412, 0.5), wk: 0.7 }, { h: 0.004, m: m(0xeab308, 0.4), wk: 0.3 }] : /추로스/.test(n) ? [{ h: 0.025, m: m(0xc98a3c, 0.7, { map: crumb }), dy: 0.02 }] : [{ h: 0.045, m: m(0xd9a35b, 0.6, { map: crumb }), dy: 0.02 }]; R = 0.11; }
      else if (kind === 'sandwich') layers = [{ h: 0.012, m: m(0xf5deb3, 0.7), dy: 0.02 }, { h: 0.01, m: m(0x65a30d, 0.6), wk: 1.05 }, { h: 0.01, m: m(0xf9a8d4, 0.6) }, { h: 0.006, m: m(0xfacc15, 0.5) }, { h: 0.012, m: m(0xf5deb3, 0.7) }];
      else { const cut = /돈카츠|피시|크로켓/.test(n) ? crumb : grill; layers = [{ h: /하몬/.test(n) ? 0.01 : 0.03, m: m(/하몬/.test(n) ? 0xb91c1c : 0xffffff, 0.6, /하몬/.test(n) ? {} : { map: cut }), dy: 0.02 }]; }
      const w = kind === 'long' ? 0.05 : kind === 'sandwich' ? 0.12 : 0.15;
      const segs = [], len = 2 * R / N;
      for (let i = 0; i < N; i++) {
        const zc = -R + len * (i + 0.5), sg = new THREE.Group(); sg.position.z = zc; g.add(sg); let y = 0;
        const taper = kind === 'slab' ? 0.75 + 0.25 * Math.sin((i + 0.5) / N * Math.PI) : 1;
        for (const L2 of layers) { const mm = new THREE.Mesh(new THREE.BoxGeometry(w * taper * (L2.wk || 1), L2.h, len * 1.01), L2.m); mm.position.y = y + L2.h / 2 + (L2.dy || 0); sg.add(mm); y += L2.h + (L2.dy || 0); }
        sg.userData = { z: zc, len }; segs.push(sg);
      }
      comps.push({ type: 'segs', segs });
      if (kind === 'slab') { for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.06, 6), m(0x15803d)); b.rotation.z = Math.PI / 2; b.rotation.y = i * 0.3; b.position.set(0.13, 0.03, -0.04 + i * 0.02); g.add(b); } const pot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), m(0xfde68a, 0.6)); pot.position.set(-0.13, 0.035, 0.05); pot.scale.y = 0.7; g.add(pot);
        const knife = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.18), m(0xd1d5db, 0.2, { metalness: 0.8 })); knife.position.set(0.22, 0.01, 0); g.add(knife); }
    } else {
      // 조각 음식: 치킨, 만두, 타코야키, 도넛 ...
      plate(0.18);
      const segs = [], cnt = /도넛/.test(n) ? 3 : 6;
      for (let i = 0; i < cnt; i++) {
        const sg = new THREE.Group(); const a = i / cnt * Math.PI * 2; sg.position.set(Math.sin(a) * 0.08, 0.03, -Math.cos(a) * 0.08); g.add(sg);
        let mesh;
        if (/치킨|너겟/.test(n)) { mesh = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), m(0xffffff, 0.8, { map: crumb })); mesh.scale.set(1.3, 0.8, 1); if (/치킨/.test(n) && !/너겟/.test(n)) { const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), m(0xfef3c7, 0.5)); bone.rotation.z = Math.PI / 2; bone.position.x = 0.05; sg.add(bone); } }
        else if (/교자|만두/.test(n)) { mesh = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8, 0, Math.PI), m(0xf5e6c8, 0.5)); mesh.rotation.x = -Math.PI / 2; mesh.scale.set(1.4, 1, 0.8); }
        else if (/도넛/.test(n)) { mesh = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.018, 10, 20), m(0xec4899, 0.4)); mesh.rotation.x = Math.PI / 2; }
        else if (/타코야키|치즈볼|크로케타/.test(n)) { mesh = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), m(/타코야키/.test(n) ? 0xb45309 : 0xd9a35b, 0.6)); const sc = new THREE.Mesh(new THREE.SphereGeometry(0.029, 12, 6, 0, Math.PI * 2, 0, 0.6), m(0x3b1d0e, 0.4)); sg.add(sc); }
        else { mesh = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.03, 3), m(0xfacc15, 0.6)); }
        sg.add(mesh); segs.push(sg);
      }
      // 가까운 것부터
      segs.sort((a, b) => a.position.z - b.position.z);
      comps.push({ type: 'pieces', segs });
    }
    return comps;
  }
  // 잔에 담긴 음료 (세로로 줄어든다)
  function buildDrink(o, g, x, kindIn) {
    const kind = kindIn || (dishKind(o) === 'glass' || dishKind(o) === 'mug' || dishKind(o) === 'bubble' || dishKind(o) === 'shake' ? dishKind(o) : 'glass');
    const col = drinkColor(o.name), dg = new THREE.Group(); dg.position.set(x, 0, 0); g.add(dg);
    let H = 0.13, r = 0.035, y0 = 0.01;
    if (kind === 'mug') {
      H = 0.08; r = 0.038;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.09, 24, 1, true), M(0xffffff, 0.3, { side: THREE.DoubleSide })); cup.position.y = 0.045; dg.add(cup);
      const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.008, 20), M(0xffffff, 0.3)); bt.position.y = 0.004; dg.add(bt);
      const hd = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 16, Math.PI), M(0xffffff, 0.3)); hd.rotation.z = -Math.PI / 2; hd.position.set(0.042, 0.045, 0); dg.add(hd);
      const sau = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.008, 24), M(0xffffff, 0.3)); dg.add(sau); y0 = 0.008;
    } else {
      if (kind === 'shake' || kind === 'bubble') { H = 0.15; r = 0.04; }
      const gl = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.005, r - 0.002, H + 0.02, 24, 1, true), M(0xe0f2fe, 0.05, { transparent: true, opacity: 0.28, side: THREE.DoubleSide, metalness: 0.1 })); gl.position.y = (H + 0.02) / 2 + 0.006; dg.add(gl);
      const bt = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.002, r - 0.002, 0.008, 20), M(0xe0f2fe, 0.05, { transparent: true, opacity: 0.5 })); bt.position.y = 0.004; dg.add(bt);
      if (kind !== 'mug') { const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, H + 0.08, 8), M(kind === 'bubble' ? 0x111827 : 0xef4444, 0.4)); straw.position.set(0.012, H / 2 + 0.05, 0); straw.rotation.z = -0.18; dg.add(straw); }
    }
    const liq = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.85, 1, 24), M(col, 0.25, { transparent: col === 0xdbeafe || col === 0xbae6fd, opacity: 0.7 })); dg.add(liq);
    const foam = (kind === 'mug' && /라테|콘 레체|말차|밀크/.test(o.name)) || kind === 'shake' ? new THREE.Mesh(new THREE.CylinderGeometry(r * 0.93, r * 0.93, 0.006, 24), M(0xfff7ed, 0.6)) : null; if (foam) dg.add(foam);
    const pearls = []; if (kind === 'bubble') for (let i = 0; i < 14; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 4), M(0x1c1917, 0.3)); p.position.set(Math.cos(i * 2.1) * r * 0.55, 0.016 + (i % 3) * 0.009, Math.sin(i * 2.1) * r * 0.55); dg.add(p); pearls.push(p); }
    if (kind === 'glass' && /콜라|탄산|라무네|소다/.test(o.name)) for (let i = 0; i < 3; i++) { const ic = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), M(0xffffff, 0.05, { transparent: true, opacity: 0.5 })); ic.position.set((i - 1) * 0.015, 0, 0); ic.userData.ice = i; dg.add(ic); pearls.push(ic); }
    return { type: 'drink', liq, foam, H, y0, ice: pearls.filter(p => p.userData.ice != null) };
  }
  function stepDish(comps, p) {
    for (const c of comps) {
      if (c.type === 'segs' || c.type === 'pieces') {
        const n2 = c.segs.length, e = p * n2;
        c.segs.forEach((sg, i) => {
          if (i < Math.floor(e)) { sg.visible = false; return; }
          sg.visible = true;
          const frac = i === Math.floor(e) ? e - i : 0;
          if (c.type === 'segs') { sg.scale.z = Math.max(0.04, 1 - frac); sg.position.z = sg.userData.z + sg.userData.len * frac / 2; }
          else sg.scale.setScalar(Math.max(0.05, 1 - frac));
        });
      } else if (c.type === 'level') {
        c.obj.position.y = c.y0 + (c.y1 - c.y0) * p;
        const s = 1 + (c.s1 - 1) * p; c.obj.scale.set(s, 1, s);
        c.pieces.forEach((pc, i) => { pc.visible = p < (i + 1) / (c.pieces.length + 1); });
        c.obj.visible = p < 0.97;
      } else if (c.type === 'drink') {
        const left = Math.max(0, 1 - p), h = c.H * left;
        c.liq.visible = left > 0.02; c.liq.scale.y = Math.max(0.001, h); c.liq.position.y = c.y0 + h / 2;
        if (c.foam) { c.foam.visible = left > 0.02; c.foam.position.y = c.y0 + h + 0.003; }
        c.ice.forEach(ic => { ic.position.y = c.y0 + Math.max(0.012, h - 0.008); });
      }
    }
  }
  function sitDown(seat) {
    const o = L.order; if (!o || L.sit) return;
    clearKeys();
    // 테이블 쪽을 정면으로 보고, 접시를 내려다본다
    const yaw = Math.atan2(seat.tx - seat.x, seat.tz - seat.z);
    P.x = seat.x; P.z = seat.z; P.yaw = yaw;
    // 접시는 내 앞 (먹는 쪽 = 그룹의 -z가 나를 향하게)
    const gx = seat.tx + (seat.x - seat.tx) * 0.38, gz = seat.tz + (seat.z - seat.tz) * 0.38;
    const g = new THREE.Group(); g.position.set(gx, 0.765, gz); g.rotation.y = yaw; g.scale.setScalar(1.25); scene.add(g);
    P.pitch = Math.atan2(0.84 - 1.15, Math.hypot(gx - seat.x, gz - seat.z));
    const kind = dishKind(o), drinkOnly = ['glass', 'mug', 'bubble', 'shake'].includes(kind);
    const comps = drinkOnly ? [buildDrink(o, g, 0)] : buildDish(o, g);
    // 밥에는 물 한 잔 (목마름도 채워 주는 메뉴)
    if (!drinkOnly && o.t >= 8) comps.push(buildDrink({ name: '물' }, g, -0.26, 'glass'));
    stepDish(comps, 0);
    L.sit = { t: 0, dur: drinkOnly ? 4 : 6, g, comps, o };
    toast = { text: `🍽 ${o.name} ${drinkOnly ? '마시는' : '먹는'} 중…`, t: 0 };
  }
  function stepSit(dt) {
    const S2 = L.sit; S2.t += dt; P.eye = 1.15;
    stepDish(S2.comps, Math.min(1, S2.t / S2.dur));
    if (S2.t >= S2.dur) {
      eat(S2.o.h, S2.o.t); scene.remove(S2.g);
      toast = { text: `😋 잘 먹었다! 배부름 ${Math.round(STORY.hunger)} · 수분 ${Math.round(STORY.thirst)}`, t: 0 };
      L.order = null; L.sit = null; P.eye = 1.65; P.pitch = 0;
    }
  }
  // 경기장 복도 매점 (치킨, 음료, 기념품, 핫도그). 사면 바로 먹거나 챙긴다
  const STALL_GOODS = [
    [{ id: 'sc_half', name: '🍗 치킨 반 마리', price: 1.2, desc: '배고픔 +50', h: 50 }, { id: 'sc_nug', name: '🍗 치킨 너겟', price: 0.6, desc: '배고픔 +25', h: 25 }, { id: 'sc_ball', name: '🧀 치즈볼', price: 0.4, desc: '배고픔 +15', h: 15 }],
    [{ id: 'sd_water', name: '💧 생수', price: 0.2, desc: '목마름 +40', t: 40 }, { id: 'sd_cola', name: '🥤 콜라', price: 0.3, desc: '목마름 +40', t: 40 }, { id: 'sd_ion', name: '🥤 이온음료', price: 0.35, desc: '목마름 +50', t: 50 }, { id: 'sd_ice', name: '🧊 아이스 아메리카노', price: 0.5, desc: '목마름 +35 · 오늘 판정 +2초', t: 35, buff: 'coffee' }],
    [{ id: 'scarf', name: '🧣 오늘 팀 응원 머플러', price: 2, desc: '오늘 관중 열기 +5', buff: 'scarf' }, { id: 'stick', name: '🪄 응원봉', price: 1, desc: '오늘 관중 열기 +3', buff: 'stick' }, { id: 'replica', name: '👕 유니폼 레플리카', price: 8, desc: '관중 열기 영구 +3', once: true }, { id: 'keyring', name: '🔑 경기장 열쇠고리', price: 0.8, desc: '모으는 기념품' }],
    [{ id: 'sh_dog', name: '🌭 핫도그', price: 0.5, desc: '배고픔 +35', h: 35 }, { id: 'sh_fries', name: '🍟 감자튀김', price: 0.4, desc: '배고픔 +25', h: 25 }, { id: 'sh_pop', name: '🍿 팝콘', price: 0.5, desc: '배고픔 +15', h: 15 }, { id: 'sh_nacho', name: '🌮 나초', price: 0.5, desc: '배고픔 +20', h: 20 }]
  ];
  function openStall(i) {
    clearKeys();
    const st = W3.stalls[i], list = STALL_GOODS[i];
    const owned = g => (g.once && STORY.perks[g.id]) || (g.buff && !g.h && !g.t && STORY.buff[g.buff]);
    const btns = [['나가기', () => {}]];
    for (const g of list) if (!owned(g)) btns.push([`${g.name} ${fmtMoney(g.price)}`, () => {
      if (STORY.money < g.price) { toast = { text: '돈이 모자라요', t: 0 }; return; }
      STORY.earn(`경기장 ${g.name.replace(/^\S+\s/, '')}`, -g.price); SFX.door();
      if (g.once) STORY.perks[g.id] = true;
      if (g.buff) STORY.buff[g.buff] = true;
      if (g.id === 'keyring') STORY.perks.keyrings = (STORY.perks.keyrings || 0) + 1;
      if (g.h || g.t) eat(g.h || 0, g.t || 0);
      STORY.save();
      toast = { text: g.h || g.t ? `${g.name} 냠냠! 배부름 ${Math.round(STORY.hunger)} · 수분 ${Math.round(STORY.thirst)}` : g.id === 'keyring' ? `🔑 열쇠고리 ${STORY.perks.keyrings}개 모았다` : `${g.name} 샀다!`, t: 0 };
      openStall(i);
    }]);
    const lines = list.map(g => `${owned(g) ? '✔' : '·'} ${g.name}  ${fmtMoney(g.price)} — ${g.desc}`).join('\n');
    showCard(`${st.name} 매점`, `💰 재산 ${fmtMoney(STORY.money)}   🍚 배부름 ${Math.round(STORY.hunger)}   💧 수분 ${Math.round(STORY.thirst)}\n\n${lines}`, btns);
  }
  // 지금 나라에서 이 가게가 파는 물건
  function goodsFor(id) {
    const c = STORY.nation(), base = GOODS[id];
    if (id === 'store' && c.menus && c.menus.store) return c.menus.store.concat(base.filter(g => ['coffee', 'energy', 'paper', 'lotto'].includes(g.id)));
    if (id === 'mart' && c.martFood) return c.martFood.concat(base.filter(g => !(g.h || g.t) || g.id === 'hanwoo'));
    return (c.menus && c.menus[id]) || base;
  }
  function openShop(id) {
    clearKeys();
    const S = SHOPS[id];
    if (id === 'bank') return openBank();
    if (id === 'realty') return STORY.country !== 'kr' ? showCard('🏠 든든 부동산 (해외 지점)', `지금은 ${STORY.nation().flag} ${STORY.nation().name}에 살고 있어요.\n이 나라 집: ${STORY.nation().homeName}\n\n한국 집을 바꾸려면 한국으로 돌아가서 오세요.\n다른 나라 집은 ✈ 공항에서 살 수 있어요.`, [['나가기', () => {}]]) : openRealty();
    if (id === 'airport') return openAirport();
    if (id === 'dealer') return openDealer();
    if (id === 'tower') return;
    const owned = g => (g.once && STORY.perks[g.id]) || (g.daily && !g.h && !g.t && STORY.buff[g.id]);
    const LIST = goodsFor(id);
    const lines = LIST.map(g => `${owned(g) ? '✔' : '·'} ${g.name}  ${fmtMoney(g.price)} — ${g.desc}`).join('\n');
    const btns = [];
    for (const g of LIST.filter(g => !owned(g))) {
      // 복권은 몇 장 살지 고른다
      if (g.id === 'lotto') { for (const n of [1, 5, 10, 50, 100]) btns.push([`${g.name} ${n}장 ${fmtMoney(g.price * n)}`, () => buyLotto(g, n)]); continue; }
      btns.push([`${g.name} ${fmtMoney(g.price)}`, () => buy(id, g)]);
    }
    btns.unshift(['나가기', () => {}]);
    const note = S.food ? `\n\n🍽 주문하면 빈 자리에 앉아서(E) 먹습니다.${L.order ? `\n(주문한 ${L.order.name} 이(가) 나와 있어요)` : ''}` : '';
    showCard(`${S.icon} ${S.name}`, `💰 재산 ${fmtMoney(STORY.money)}   🍚 배부름 ${Math.round(STORY.hunger)}   💧 수분 ${Math.round(STORY.thirst)}\n\n${lines}${note}`, btns);
  }
  // 공항: 해외 집 사기, 나라 사이 이사
  function openAirport() {
    const here = STORY.country || 'kr', NAT = STORY.nation(), btns = [['나가기', () => {}]];
    const lines = [];
    for (const code in COUNTRIES) {
      if (code === here) continue;
      const c = COUNTRIES[code], own = code === 'kr' || STORY.abroad[code], fare = Math.max(c.ticket || 0, NAT.ticket || 0) || 40;
      lines.push(`${c.flag} ${c.name} (${c.city})  ${own ? '🏠 집 있음' : '집 ' + fmtMoney(c.price)} · 항공권 ${fmtMoney(fare)}${c.pay > 1 ? ` · 경기 수당 ×${c.pay}` : ''}${c.live > 1 ? ` · 물가 ×${c.live}` : ''}${c.homeName && !own ? `\n      ${c.homeName}` : ''}`);
      if (own) btns.push([`✈ ${c.flag} ${c.name} 가기 (${fmtMoney(fare)})`, () => fly(code, fare, 0)]);
      else btns.push([`🏠 ${c.flag} ${c.name} 집 사고 이사 (${fmtMoney(c.price + fare)})`, () => fly(code, fare, c.price)]);
    }
    showCard(`✈ ${SHOPS.airport.name}`, `${NAT.flag} 지금 사는 곳: ${NAT.name} ${NAT.city}   💰 ${fmtMoney(STORY.money)}\n\n해외 집을 사면 그 나라로 이사해서 심판을 봅니다. 경기 수당이 더 많지만 물가도 비싸요.\n한국 집은 그대로 남아 있어 언제든 돌아올 수 있어요.\n\n${lines.join('\n')}`, btns);
  }
  function fly(code, fare, price) {
    const c = COUNTRIES[code];
    if (STORY.money < fare + price) { toast = { text: `돈이 ${fmtMoney(fare + price - STORY.money)} 모자라요 (예금은 은행에서 찾아 오세요)`, t: 0 }; return; }
    if (price) { STORY.earn(`${c.flag} ${c.homeName} 구입`, -price); STORY.abroad[code] = true; }
    STORY.earn(`✈ 항공권 (${c.name})`, -fare);
    STORY.save();
    startFade(() => {
      STORY.country = code; STORY.save(); rebuildWorld();
      L.parked = false; L.carHome = false; L.mode = 'walk'; L.fp = false;
      P.x = SHOPS.airport.doorAt; P.z = SHOPS.airport.z1 + 2; P.yaw = 0; P.pitch = 0; P.fy = 0;
      C.x = SHOPS.airport.doorAt + 6; C.z = SHOPS.airport.z1 + 9; C.yaw = Math.PI / 2; C.speed = 0;
      fade = { t: 1, back: true };
      toast = { text: `${c.flag} ${c.city}에 도착! ${code === 'kr' ? '집에 왔다' : '경기 수당 ×' + c.pay}`, t: 0 };
      if (price) showCard(`${c.flag} ${c.name}에 온 것을 환영해요!`, `${c.homeName}의 열쇠를 받았다.\n이제 매일 아침 이곳에서 일어나 ${c.city}의 경기장에서 심판을 봅니다.\n\n· 경기 수당·평점 보너스 ×${c.pay}\n· 물가 ×${c.live} (생활비)\n· 차는 배로 실어 와서 공항 앞에 있어요\n\n오늘 경기: ${STORY.VENUE[STORY.sportOf(STORY.day)]}`, [['좋아!', () => {}]]);
    }, `✈ ${c.name}(으)로 비행 중…`);
  }
  // 나라가 바뀌면 도시를 통째로 다시 짓는다 (건물 모양, 나무, 소품, 랜드마크)
  function rebuildWorld() {
    const ph = L.phase, md = L.mode, night = L.night;
    build(); setTime(night); drawTV(!night); L.phase = ph; L.mode = md;
    applyCountry();
  }
  // 나라에 맞게 하늘·땅·건물 색, 집, 간판, 팀 이름을 바꾼다
  function applyCountry() {
    const N = STORY.nation(), code = STORY.country || 'kr';
    applyTeams(code);
    SHOPS.airport.name = `${N.city} 국제공항`;
    const sky = N.sky || ['#3d7bd4', '#cfe4f8'];
    const c = W3.dayT.canvas, x = c.getContext('2d'), w = c.width, h = c.height, g = x.createLinearGradient(0, 0, 0, h * 0.55);
    g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { const cx = Math.random() * w, cy = h * (0.1 + Math.random() * 0.3), r = 10 + Math.random() * 26, gr = x.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(cx - r, cy - r, r * 2, r * 2); }
    W3.dayT.needsUpdate = true;
    W3.groundM.color.setHex(N.ground || 0x5f8f43);
    const tints = N.tints || [0xffffff, 0xe8dccb, 0xd5dde8, 0xf1e4d4, 0xcfd8cf, 0xe6d1d1];
    W3.bldMats.forEach((m, i) => m.color.setHex(tints[i % tints.length]));
    homeLook(); drawSign(); drawPosters && drawPosters();
    // 공항 간판과 길가 국기
    const st = W3.airSign; if (st) { const cx2 = st.canvas.getContext('2d'); cx2.fillStyle = '#0c4a6e'; cx2.fillRect(0, 0, st.canvas.width, st.canvas.height); cx2.fillStyle = '#fff'; cx2.font = 'bold 50px sans-serif'; cx2.textAlign = 'center'; cx2.textBaseline = 'middle'; cx2.fillText(`✈ ${N.city} 국제공항`, st.canvas.width / 2, st.canvas.height / 2); st.needsUpdate = true; }
    for (const f of W3.flagTex || []) { drawFlag(f.canvas.getContext('2d'), f.canvas.width, f.canvas.height, code); f.needsUpdate = true; }
    if (W3.welcomeT) { const t = W3.welcomeT, cx3 = t.canvas.getContext('2d'); cx3.fillStyle = '#0b1220'; cx3.fillRect(0, 0, t.canvas.width, t.canvas.height); cx3.fillStyle = '#facc15'; cx3.font = 'bold 56px sans-serif'; cx3.textAlign = 'center'; cx3.textBaseline = 'middle'; cx3.fillText(`${N.flag} ${N.city}에 오신 것을 환영합니다`, t.canvas.width / 2, t.canvas.height / 2); t.needsUpdate = true; }
  }
  // 국기 (간단하게 그린 것)
  function drawFlag(x, w, h, code) {
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    if (code === 'jp') { x.fillStyle = '#bc002d'; x.beginPath(); x.arc(w / 2, h / 2, h * 0.3, 0, Math.PI * 2); x.fill(); }
    else if (code === 'es') { x.fillStyle = '#aa151b'; x.fillRect(0, 0, w, h); x.fillStyle = '#f1bf00'; x.fillRect(0, h / 4, w, h / 2); }
    else if (code === 'us') { for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? '#fff' : '#b22234'; x.fillRect(0, i * h / 13, w, h / 13 + 1); } x.fillStyle = '#3c3b6e'; x.fillRect(0, 0, w * 0.4, h * 7 / 13); x.fillStyle = '#fff'; for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) x.fillRect(6 + j * w * 0.062, 5 + i * h * 0.1, 3, 3); }
    else if (code === 'uk') { x.fillStyle = '#012169'; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = h * 0.2; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.stroke(); x.strokeStyle = '#c8102e'; x.lineWidth = h * 0.07; x.stroke(); x.fillStyle = '#fff'; x.fillRect(w / 2 - h * 0.17, 0, h * 0.34, h); x.fillRect(0, h / 2 - h * 0.17, w, h * 0.34); x.fillStyle = '#c8102e'; x.fillRect(w / 2 - h * 0.1, 0, h * 0.2, h); x.fillRect(0, h / 2 - h * 0.1, w, h * 0.2); }
    else { x.fillStyle = '#cd2e3a'; x.beginPath(); x.arc(w / 2, h / 2, h * 0.25, Math.PI, 0); x.fill(); x.fillStyle = '#0047a0'; x.beginPath(); x.arc(w / 2, h / 2, h * 0.25, 0, Math.PI); x.fill(); x.fillStyle = '#111'; for (const [cx, cy] of [[w * 0.2, h * 0.25], [w * 0.8, h * 0.25], [w * 0.2, h * 0.75], [w * 0.8, h * 0.75]]) x.fillRect(cx - 8, cy - 6, 16, 12); }
  }
  // 길가 국기와 환영 간판 (나라가 바뀌면 그림만 다시 그린다)
  function buildFlags() {
    W3.flagTex = [];
    const spots = [[-20, 15], [40, 15], [-100, 15], [-133, 10], [-125, 10], [-141, 10]];
    for (const [x, z] of spots) {
      box(0.12, 7, 0.12, M(0xd1d5db, 0.3, { metalness: 0.7 }), x, 3.5, z); block(x - 0.1, x + 0.1, z - 0.1, z + 0.1, true, true);
      const t = canvasTex(96, 64, (c, w, h) => drawFlag(c, w, h, 'kr')); W3.flagTex.push(t);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.2), M(0xffffff, 0.7, { map: t, side: THREE.DoubleSide })); f.position.set(x + 0.95, 6.3, z); scene.add(f);
    }
    W3.welcomeT = canvasTex(1024, 128, () => {});
    const wg = new THREE.Mesh(new THREE.PlaneGeometry(22, 2.75), new THREE.MeshBasicMaterial({ map: W3.welcomeT, toneMapped: false, side: THREE.DoubleSide })); wg.position.set(-133, 10.5, 4.3); scene.add(wg);
  }
  // 부동산: 지금 집을 산 값의 90%에 팔고 새 집으로 옮긴다
  function openRealty() {
    const cur = STORY.home || 0, sell = Math.round(HOMES[cur].price * 0.9);
    const lines = HOMES.map((h, i) => `${i === cur ? '🏠 (지금 집)' : '·'} ${h.name}  ${h.price ? fmtMoney(h.price) : '-'}\n      ${h.desc}${h.keep ? ` · 관리비 ${h.keep}만원/일` : ''}`).join('\n');
    const btns = [['나가기', () => {}]];
    HOMES.forEach((h, i) => {
      if (i === cur || !h.price) return;
      const net = h.price - sell;
      btns.push([`${h.name} ${net >= 0 ? fmtMoney(net) + ' 더 내기' : fmtMoney(-net) + ' 돌려받기'}`, () => {
        if (STORY.money < net) { toast = { text: `돈이 ${fmtMoney(net - STORY.money)} 모자라요 (예금은 은행에서 찾아 오세요)`, t: 0 }; return; }
        if (sell) STORY.earn(`${HOMES[cur].name} 팔기`, sell);
        STORY.earn(`${h.name} 사기`, -h.price);
        STORY.home = i; STORY.save(); homeLook(); SFX.door();
        showCard('🔑 이사 완료!', `${h.name}의 열쇠를 받았다!\n\n${h.desc}\n\n오늘 밤부터 새 집에서 잔다.  💰 남은 돈 ${fmtMoney(STORY.money)}`, [['좋아!', () => {}]]);
      }]);
    });
    showCard('🏠 든든 부동산', `💰 지갑 ${fmtMoney(STORY.money)}   🏦 예금 ${fmtMoney(STORY.savings || 0)}\n지금 집: ${HOMES[cur].name}${sell ? ` (팔면 ${fmtMoney(sell)})` : ''}\n\n${lines}`, btns);
  }
  // 자동차 대리점: 타던 차를 산 값의 70%에 넘기고 새 차를 산다
  function openDealer() {
    const cur = STORY.car || 0, trade = Math.round(CARS[cur].price * 0.7);
    const kmh = v => Math.round(v * 3.6 * 1.25);
    const lines = CARS.map((c, i) => `${i === cur ? '🚗 (내 차)' : '·'} ${c.name}  ${c.price ? fmtMoney(c.price) : '-'}\n      최고 ${kmh(c.vmax)}km/h · 가속 ${c.acc} · ${c.fuel === 1 ? '충전비' : '기름값'} ${c.fuel}만원/회${c.keep ? ` · 보험 ${c.keep}만원/일` : ''}${c.kind === 'suv' ? ' · 길 밖에서도 빠름' : ''}`).join('\n');
    const btns = [['나가기', () => {}]];
    CARS.forEach((c, i) => {
      if (i === cur || !c.price) return;
      const net = c.price - trade;
      btns.push([`${c.name} ${net >= 0 ? fmtMoney(net) + ' 더 내기' : fmtMoney(-net) + ' 돌려받기'}`, () => {
        if (STORY.money < net) { toast = { text: `돈이 ${fmtMoney(net - STORY.money)} 모자라요`, t: 0 }; return; }
        if (trade) STORY.earn(`${CARS[cur].name} 보상 판매`, trade);
        STORY.earn(`${c.name} 구입`, -c.price);
        STORY.car = i; STORY.save(); buildCar(); SFX.door();
        showCard('🔑 새 차 출고!', `${c.name}을(를) 샀다! 주차해 둔 내 차가 새 차로 바뀌었다.\n\n최고 ${kmh(c.vmax)}km/h · 가속 ${c.acc}\n💰 남은 돈 ${fmtMoney(STORY.money)}`, [['타러 가자!', () => {}]]);
      }]);
    });
    showCard('🚗 달려 모터스', `💰 지갑 ${fmtMoney(STORY.money)}   내 차: ${CARS[cur].name}${trade ? ` (보상 판매 ${fmtMoney(trade)})` : ''}\n\n${lines}`, btns);
  }
  function openBank() {
    const sv = STORY.savings || 0;
    const btns = [['나가기', () => {}]];
    for (const a of [100, 500, 1000]) if (STORY.money >= a) btns.push([`${a}만원 맡기기`, () => { STORY.money = Math.round((STORY.money - a) * 100) / 100; STORY.savings = sv + a; STORY.save(); toast = { text: `🏦 ${a}만원 예금`, t: 0 }; openBank(); }]);
    if (sv > 0) btns.push([`전부 찾기 (${fmtMoney(sv)})`, () => { STORY.money = Math.round((STORY.money + sv) * 100) / 100; STORY.savings = 0; STORY.save(); toast = { text: '🏦 예금을 모두 찾았다', t: 0 }; openBank(); }]);
    showCard('🏦 새싹은행', `💰 지갑 ${fmtMoney(STORY.money)}\n🏦 예금 ${fmtMoney(sv)}\n\n예금은 하루가 지날 때마다 0.3% 이자가 붙습니다.\n(예금한 돈은 쓸 수 없지만, 승부조작 벌금으로 몰수되지도 않습니다)`, btns);
  }
  function buyLotto(g, n) {
    const cost = Math.round(g.price * n * 100) / 100;
    if (STORY.money < cost) { toast = { text: `돈이 모자라요 (${n}장 ${fmtMoney(cost)})`, t: 0 }; return; }
    STORY.earn(`복권 ${n}장 구입`, -cost);
    let win = 0;
    for (let i = 0; i < n; i++) if (Math.random() < 0.00000123) win++;
    if (win) STORY.earn(`복권 1등 당첨${win > 1 ? ' ×' + win : ''}`, 210000 * win);
    STORY.save(); SFX.door();
    const msg = win ? `🎉🎉🎉 복권 1등${win > 1 ? ' ' + win + '장' : ''}!!! +${fmtMoney(210000 * win)}` : `🎟 ${n}장 모두 꽝… 1등 확률은 장당 0.000123%`;
    toast = { text: msg, t: 0 };
    if (win) showCard('🎉 복권 1등 당첨!', `${n}장 중 ${win}장이 1등!\n당첨금 ${fmtMoney(210000 * win)}\n\n💰 재산 ${fmtMoney(STORY.money)}`, [['만세!', () => {}]]);
  }
  function buy(shop, g) {
    if (STORY.money < g.price) { toast = { text: '돈이 모자라요', t: 0 }; return; }
    STORY.earn(g.name.replace(/^\S+\s/, '') + ' 구입', -g.price);
    SFX.door();
    let msg = `${g.name} 구입!`;
    if (g.once) STORY.perks[g.id] = true;
    if (g.daily) STORY.buff[g.id] = true;
    if (g.buff) STORY.buff[g.buff] = true;
    if (g.id === 'water6') STORY.perks.water = (STORY.perks.water || 0) + 6;
    if (g.h || g.t) {
      if (SHOPS[shop].food) { L.order = { name: g.name, h: g.h || 0, t: g.t || 0, shop }; STORY.save(); $('storyCard').classList.add('hidden'); toast = { text: `🍽 ${g.name} 나왔어요 · 빈 자리에 앉아서 E`, t: 0 }; return; }
      // 마트 음식은 집 냉장고에 넣어 두고 나중에 꺼내 먹는다
      if (shop === 'mart') {
        const fr = STORY.fridge || (STORY.fridge = []), cap = STORY.perks.bigfridge ? 40 : 16;
        if (fr.length >= cap) { STORY.earn(g.name.replace(/^\S+\s/, '') + ' 환불', g.price); toast = { text: `🧊 냉장고가 꽉 찼어요 (${cap}칸) · 먼저 꺼내 먹자`, t: 0 }; STORY.save(); return; }
        fr.push({ n: g.name, h: g.h || 0, t: g.t || 0 }); msg = `🧊 ${g.name} → 집 냉장고에 넣었다 (${fr.length}/${cap})`;
      } else { eat(g.h || 0, g.t || 0); msg = `${g.name} 냠냠! 바로 먹었다`; }
    }
    if (g.id === 'grocery') STORY.perks.grocery = (STORY.perks.grocery || 0) + 5;
    if (g.id === 'ramen') STORY.perks.ramen = (STORY.perks.ramen || 0) + 3;
    if (g.id === 'egg') STORY.perks.grocery = (STORY.perks.grocery || 0) + 2;
    if (g.id === 'hanwoo') STORY.perks.grocery = (STORY.perks.grocery || 0) + 3;
    if (g.id === 'ionbox') STORY.perks.water = (STORY.perks.water || 0) + 12;
    if (g.id === 'mattress') STORY.buff.fresh = false; // 내일 아침부터
    if (GOODS.elec.some(e => e.id === g.id)) { appsLook(); msg = `${g.name} 구입! 🏠 집에 설치해 두었어요`; }
    if (g.id === 'lotto' || g.id === 'raffle') {
      if (g.id === 'lotto') { if (Math.random() < 0.00000123) { STORY.earn('복권 1등 당첨', 210000); msg = '🎉🎉🎉 복권 1등!!! +21억원'; } else msg = '꽝… 1등 확률은 0.000123%'; }
      else if (Math.random() < 0.1) { STORY.earn('경품 당첨', 100); msg = '🎉 당첨! +100만원'; } else msg = '꽝… 다음 기회에';
    }
    STORY.save();
    if (g.id === 'paper') {
      const sp = SPORTS[STORY.sportOf(STORY.day)];
      showCard('📰 오늘의 스포츠신문', `[프리뷰] ${STORY.VENUE[sp.id]}에서 ${sp.teams[0]}와 ${sp.teams[1]}가 맞붙는다.\n\n${{ soccer: '전·후반 사이 하프타임이 있다. 문전 경합과 오프사이드가 승부를 가를 전망.', basketball: '4쿼터 경기. 연속 실점한 팀은 작전타임을 부를 것으로 보인다.', volleyball: '네트 앞 블로킹 싸움이 관건. 연속 실점 시 작전타임 예상.', badminton: '11점에서 인터벌이 있다. 셔틀콕 인·아웃 판정에 시선이 쏠린다.', tabletennis: '빠른 랠리 속 엣지볼 판정이 변수.', baseball: '스트라이크 존 판정이 승부처가 될 전망.' }[sp.id]}\n\n기자 한마디: "심판이 흔들리면 경기가 흔들린다."`, [['계속 쇼핑', () => openShop(shop)]]);
      return;
    }
    toast = { text: msg, t: 0 };
    openShop(shop);
  }

  // ---------- 사람들 ----------
  const PEOPLE = [];
  const SHIRTS = [0xef4444, 0x3b82f6, 0x22c55e, 0xfacc15, 0xf8fafc, 0x111827, 0xa855f7, 0xf97316, 0x14b8a6, 0xec4899, 0x6b7280];
  const PANTS = [0x1e3a8a, 0x111827, 0x374151, 0x78716c, 0x1f2937, 0x292524];
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function person(shirt) {
    const f = new FIG.Figure({ shirt: shirt == null ? pick(SHIRTS) : shirt, shorts: pick(PANTS), pants: true, socks: 0x222222, shoe: pick([0x161616, 0xf5f5f5, 0x7c2d12]) });
    f.group.traverse(o => { o.castShadow = false; o.receiveShadow = false; });
    scene.add(f.group);
    return f;
  }
  function buildPeople() {
    PEOPLE.length = 0;
    // 인도를 걷는 사람
    for (let i = 0; i < 64; i++) PEOPLE.push({ kind: 'walk', rd: ROADS[i % 3 === 2 ? ROADS.length - 1 : i % 5 === 1 ? 1 + i % 3 : 0], s: 0, dir: Math.random() < 0.5 ? 1 : -1, side: Math.random() < 0.5 ? 1 : -1, j: Math.random() * 0.8 - 0.4, v: 1.0 + Math.random() * 0.6, ph: Math.random() * 6, f: person() });
    for (const p of PEOPLE) if (p.kind === 'walk') p.s = 6 + Math.random() * (p.rd.len - 12);
    // 버스 기다리는 사람
    for (const [x, z, yaw] of TR.busStops || []) for (let k = 0; k < 2; k++) PEOPLE.push({ kind: 'stand', x: x + (k - 0.5) * 1.1, z, yaw, ph: Math.random() * 6, f: person() });
    // 경기장으로 가는 팬 (팀 색 옷)
    for (let i = 0; i < 28; i++) { const p = { kind: 'fan', ph: Math.random() * 6, v: 1.2 + Math.random() * 0.5, f: person(i % 2 ? 0x2563eb : 0xdc2626) }; resetFan(p, Math.random()); PEOPLE.push(p); }
    // 입구 앞에 모여 응원하는 팬
    for (let i = 0; i < 12; i++) { const side = i % 2 ? 1 : -1; PEOPLE.push({ kind: 'cheer', side, ra: Math.random(), rb: Math.random(), x: 0, z: 0, yaw: 0, ph: Math.random() * 6, f: person(side > 0 ? 0x2563eb : 0xdc2626) }); }
    // 경기장 안 복도: 매점 직원, 오가는 팬
    for (const q of PEOPLE_EXTRA) PEOPLE.push({ kind: 'stand', x: q.x, z: q.z, yaw: q.yaw, ph: 0, f: person(q.shirt) });
    for (let i = 0; i < 16; i++) { const a = [HX + 7 + Math.random() * 30, -5 + Math.random() * 9], b = [HX + 7 + Math.random() * 30, -5 + Math.random() * 9]; PEOPLE.push({ kind: 'hall', a, b, t: Math.random(), len: Math.hypot(b[0] - a[0], b[1] - a[1]), v: 1.0 + Math.random() * 0.5, ph: Math.random() * 6, f: person(i % 3 === 0 ? 0x2563eb : i % 3 === 1 ? 0xdc2626 : null) }); }
    // 편의점·마트 손님
    for (const id in SHOPS) for (const [a, b] of SHOPS[id].shoppers) PEOPLE.push({ kind: 'hall', a, b, t: Math.random(), len: Math.hypot(b[0] - a[0], b[1] - a[1]), v: 0.6 + Math.random() * 0.4, ph: Math.random() * 6, f: person() });
    // 집 앞 동네 사람
    PEOPLE.push({ kind: 'stand', x: -30, z: 8, yaw: 0.4, ph: 0, f: person() });
    PEOPLE.push({ kind: 'stand', x: 38, z: 9, yaw: -0.3, ph: 1, f: person() });
    // 응원단·팬은 처음부터 오늘 경기장 앞에 세운다 (안 그러면 (0,0) = 내 집 거실에 서 있게 된다)
    VEN = venueToday(); placeFans();
  }
  // 오늘 경기장 입구 앞 응원단과 팬들
  function placeFans() {
    const V = VEN, al = [-V.out[1], V.out[0]];
    for (const p of PEOPLE) {
      if (p.kind === 'fan') resetFan(p, Math.random());
      if (p.kind !== 'cheer') continue;
      const o = 3 + p.ra * 4, a = p.side * (6 + p.rb * 6);
      p.x = V.gate.x + V.out[0] * o + al[0] * a; p.z = V.gate.z + V.out[1] * o + al[1] * a;
      p.yaw = Math.atan2(V.gate.x - p.x, V.gate.z - p.z);
    }
  }
  function resetFan(p, k) {
    // 주차장 어딘가 ↔ 입구. 아침엔 입구로, 밤엔 주차장으로 걸어간다
    const [x0, x1, z0, z1] = VEN.lot, al = [-VEN.out[1], VEN.out[0]], j = (Math.random() - 0.5) * 8;
    const lot = [x0 + 2 + Math.random() * (x1 - x0 - 4), z0 + 2 + Math.random() * (z1 - z0 - 4)], gate = [VEN.gate.x + VEN.out[0] * 1.5 + al[0] * j, VEN.gate.z + VEN.out[1] * 1.5 + al[1] * j];
    const toGate = L.phase !== 'night';
    p.a = toGate ? lot : gate; p.b = toGate ? gate : lot; p.t = k || 0;
    p.len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
  }
  function stepPeople(dt, cx, cz) {
    for (const p of PEOPLE) {
      let x, z, yaw, moving = false;
      if (p.kind === 'walk') {
        p.s += p.v * dt * p.dir;
        if (p.s > p.rd.len - 5 || p.s < 5 || Math.random() < dt * 0.01) p.dir *= -1;
        const r = roadAt(p.s, p.side * (p.rd.half + 1.25 + p.j), p.rd); x = r[0]; z = r[1]; yaw = Math.atan2(r[2] * p.dir, r[3] * p.dir); moving = true;
      } else if (p.kind === 'hall') {
        p.t += p.v * dt / Math.max(1, p.len);
        if (p.t >= 1) { const tmp = p.a; p.a = p.b; p.b = tmp; p.t = 0; }
        x = p.a[0] + (p.b[0] - p.a[0]) * p.t; z = p.a[1] + (p.b[1] - p.a[1]) * p.t; yaw = Math.atan2(p.b[0] - p.a[0], p.b[1] - p.a[1]); moving = true;
      } else if (p.kind === 'fan') {
        p.t += p.v * dt / Math.max(1, p.len);
        if (p.t >= 1) resetFan(p, 0);
        x = p.a[0] + (p.b[0] - p.a[0]) * p.t; z = p.a[1] + (p.b[1] - p.a[1]) * p.t; yaw = Math.atan2(p.b[0] - p.a[0], p.b[1] - p.a[1]); moving = true;
      } else { x = p.x; z = p.z; yaw = p.yaw; }
      p.x = x; p.z = z;
      const d = Math.hypot(x - cx, z - cz), vis = d < 95;
      p.f.group.visible = vis;
      if (!vis) continue;
      p.f.group.position.set(x, 0, z); p.f.group.rotation.y = yaw;
      if (moving) { p.ph += dt * (p.v || 1.3) * 4.2; p.f.pose(FIG.rig({ phase: p.ph, k: 0.32 }), 0); }
      else if (p.kind === 'protest') { p.ph += dt * 3.2; const u = Math.sin(p.ph); p.f.pose(FIG.rig({ jump: Math.max(0, u) * 0.06, armL: [0.1, 0.45 + u * 0.05, 0.15], armR: [-0.1, 0.45 + u * 0.05, 0.15] }), 0); if (p.sign) p.sign.position.y = Math.max(0, u) * 0.12; }
      else if (p.kind === 'cheer') { p.ph += dt * 5; p.f.pose(FIG.rig({ jump: Math.max(0, Math.sin(p.ph)) * 0.12, armL: [0.12, 0.52, 0.12], armR: [-0.12, 0.52, 0.12] }), 0); }
      else if (!p.posed) { p.f.pose(FIG.rig({}), 0); p.posed = true; }
    }
  }
  // ---------- 평판이 나쁘면: 집 앞 시위대와 마당 쓰레기 ----------
  function protestLook() {
    for (let i = PEOPLE.length - 1; i >= 0; i--) if (PEOPLE[i].kind === 'protest') { scene.remove(PEOPLE[i].f.group); PEOPLE.splice(i, 1); }
    if (W3.trashG) { scene.remove(W3.trashG); W3.trashG = null; }
    const rp = STORY.rep == null ? 50 : STORY.rep;
    if (!STORY.on) return;
    if (rp < 35) {
      const n = Math.max(3, Math.min(14, Math.round((35 - rp) / 2.5) + 3)), nm = STORY.NAME;
      const SIGNS = ['오심 OUT!', `${nm} 물러나라`, '공정한 판정!', '심판 사퇴하라', '돈 받았냐?', 'VAR 보세요', '휘슬 반납!'];
      for (let i = 0; i < n; i++) {
        const sx = (i % 2 ? 1 : -1) * (7.5 + Math.floor(i / 2) * 1.5) + 4 + (Math.random() - 0.5) * 0.6, sz = 15.6 + Math.random() * 1.2;
        const p = { kind: 'protest', x: sx, z: sz, yaw: Math.PI + (Math.random() - 0.5) * 0.4, ph: Math.random() * 6, f: person() };
        const txt = SIGNS[i % SIGNS.length];
        const t = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#fef9c3'; x.fillRect(0, 0, w, h); x.strokeStyle = '#7f1d1d'; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8); x.fillStyle = '#b91c1c'; x.font = 'bold 40px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, w / 2, h / 2, w - 20); });
        const sg = new THREE.Group(); sg.position.set(0, 0, 0.25);
        const board = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide })); board.position.y = 2.2; board.rotation.y = Math.PI; sg.add(board);
        const stick = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.04), M(0x8b5a2b, 0.7)); stick.position.y = 1.6; sg.add(stick);
        p.f.group.add(sg); p.sign = sg;
        PEOPLE.push(p);
      }
      toast = { text: `😠 집 앞에 시위대가 몰려왔다… (평판 ${rp})`, t: 0 };
    }
    if (rp < 45 && STORY.perks.yardbot) { if (rp < 35) toast = { text: `😠 집 앞 시위대 (평판 ${rp}) · 🤖 마당 로봇이 쓰레기는 치웠다`, t: 0 }; }
    else if (rp < 45) {
      // 던지고 간 쓰레기: 봉투, 캔, 종이, 깨진 계란
      const g = W3.trashG = new THREE.Group(); scene.add(g);
      const cnt = Math.round((45 - rp) * 0.9) + 4;
      for (let i = 0; i < cnt; i++) {
        let x, z; do { x = -11 + Math.random() * 24; z = 5.6 + Math.random() * 8.5; } while (x > 1.3 && x < 6.7 && z < 14); // 진입로는 비운다
        const k = i % 4; let m;
        if (k === 0) { m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), M(0x111111, 0.4)); m.scale.set(1, 0.8, 1); m.position.set(x, 0.25, z); }
        else if (k === 1) { m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 10), M([0xdc2626, 0x2563eb, 0x16a34a][i % 3], 0.3, { metalness: 0.7 })); m.rotation.z = Math.PI / 2; m.rotation.y = Math.random() * 6; m.position.set(x, 0.04, z); }
        else if (k === 2) { m = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.01, 0.3), M(0xf5f5f4, 0.9)); m.rotation.y = Math.random() * 6; m.position.set(x, 0.02, z); }
        else { m = new THREE.Mesh(new THREE.CircleGeometry(0.18, 10), M(0xfde68a, 0.5)); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, z); }
        g.add(m);
      }
    }
  }
  function cleanTrash() {
    if (!W3.trashG) return;
    scene.remove(W3.trashG); W3.trashG = null; SFX.door();
    STORY.rep = Math.min(100, (STORY.rep == null ? 50 : STORY.rep) + 1); STORY.save();
    toast = { text: `🧹 마당 쓰레기를 다 치웠다 · 이웃들이 조금 다시 봐 준다 (평판 ${STORY.rep})`, t: 0 };
  }
  function hitPeople(o, r) {
    for (const p of PEOPLE) {
      if (!p.f.group.visible) continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), rr = r + 0.3;
      if (d < rr && d > 1e-4) { o.x += dx / d * (rr - d); o.z += dz / d * (rr - d); }
    }
  }

  // ---------- 경기장 안 (복도 → 심판실 → 선수 입장 터널) ----------
  // 마을과 멀리 떨어진 곳(x = -1500)에 따로 짓는다. 벽과 천장으로 막혀 있어 바깥은 보이지 않는다.
  const HX = -1500;
  const LOCKER = { x: HX + 53.5, z: 3.2 }, TUNNEL_END = { x: HX + 48.5, z: -35 }, HALL_START = { x: HX + 3, z: 0 };
  function buildHall() {
    const H = 5, T = 0.3;
    const tileT = canvasTex(128, 128, (x, w) => { x.fillStyle = '#9ca3af'; x.fillRect(0, 0, w, w); x.strokeStyle = '#6b7280'; x.lineWidth = 3; x.strokeRect(0, 0, w, w); }, true);
    tileT.repeat.set(28, 7);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(56, 14), M(0xffffff, 0.6, { map: tileT })); fl.rotation.x = -Math.PI / 2; fl.position.set(HX + 28, 0.01, 0); scene.add(fl);
    const ce = new THREE.Mesh(new THREE.PlaneGeometry(56, 14), M(0x374151, 0.9)); ce.rotation.x = Math.PI / 2; ce.position.set(HX + 28, H, 0); scene.add(ce);
    const wallM = M(0x1e3a5f, 0.9), wall2 = M(0xe5e7eb, 0.9);
    const wall = (x0, z0, x1, z1, m, h) => {
      const w = Math.abs(x1 - x0) || T, d = Math.abs(z1 - z0) || T, hh = h || H;
      box(w, hh, d, m || wallM, HX + (x0 + x1) / 2, hh / 2, (z0 + z1) / 2);
      block(HX + (x0 + x1) / 2 - w / 2, HX + (x0 + x1) / 2 + w / 2, (z0 + z1) / 2 - d / 2, (z0 + z1) / 2 + d / 2);
    };
    wall(0, -7, 47, -7); wall(50, -7, 56, -7);         // 아래쪽 벽 (터널 입구 비움)
    wall(0, 7, 56, 7); wall(0, -7, 0, 7); wall(56, -7, 56, 7);
    wall(40, -7, 40, -1.2, wall2); wall(40, 1.2, 40, 7, wall2); // 심판실 칸막이 (문 비움)
    box(T, H - 2.4, 2.4, wall2, HX + 40, 2.4 + (H - 2.4) / 2, 0);
    // 개찰구
    for (const z of [-5, -2.6, -0.2, 2.2, 4.6]) { box(0.3, 1.0, 0.9, M(0x6b7280, 0.4, { metalness: 0.5 }), HX + 5, 0.5, z); block(HX + 4.85, HX + 5.15, z - 0.45, z + 0.45); }
    // 매점
    const stalls = [['🍗 치킨', '#dc2626'], ['🥤 음료', '#2563eb'], ['🧢 기념품', '#16a34a'], ['🌭 핫도그', '#f59e0b']];
    stalls.forEach(([name, col], i) => {
      const x = HX + 10 + i * 8;
      box(6, 1.1, 1.2, M(0xf3f4f6, 0.6), x, 0.55, 5.6); block(x - 3, x + 3, 5, 7);
      const t = canvasTex(256, 64, (c, w, h) => { c.fillStyle = col; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = 'bold 38px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, w / 2, h / 2 + 2); });
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); sg.position.set(x, 3.4, 6.84); sg.rotation.y = Math.PI; scene.add(sg);
      PEOPLE_EXTRA.push({ kind: 'stand', x, z: 6.4, yaw: Math.PI, shirt: new THREE.Color(col).getHex() });
    });
    W3.stalls = stalls.map(([name], i) => ({ name, x: HX + 10 + i * 8, z: 4.2, i }));
    // 벽 포스터 (오늘 팀)
    W3.posters = [];
    for (let i = 0; i < 4; i++) {
      const t = canvasTex(256, 384, () => {});
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.6), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); p.position.set(HX + 9 + i * 8, 2.4, -6.84); scene.add(p);
      W3.posters.push(t);
    }
    // 심판실: 사물함, 벤치, 전술판
    for (let i = 0; i < 8; i++) { box(0.9, 2.1, 0.55, M(i % 2 ? 0x1d4ed8 : 0x1e40af, 0.5, { metalness: 0.3 }), HX + 41.6 + i * 1.0, 1.05, 6.6); }
    block(HX + 41, HX + 49.5, 6.2, 7);
    for (let i = 0; i < 5; i++) box(0.55, 2.1, 0.9, M(0x1e40af, 0.5, { metalness: 0.3 }), HX + 55.6, 1.05, -1 + i * 1.0);
    block(HX + 55.2, HX + 56, -1.6, 3.6);
    box(4, 0.45, 0.6, M(0x8b5a2b, 0.7), HX + 47, 0.45, 2.4); block(HX + 45, HX + 49, 2.1, 2.7);
    const wb = canvasTex(256, 160, (c, w, h) => { c.fillStyle = '#f8fafc'; c.fillRect(0, 0, w, h); c.strokeStyle = '#16a34a'; c.lineWidth = 3; c.strokeRect(20, 20, w - 40, h - 40); c.beginPath(); c.moveTo(w / 2, 20); c.lineTo(w / 2, h - 20); c.stroke(); c.beginPath(); c.arc(w / 2, h / 2, 18, 0, Math.PI * 2); c.stroke(); c.fillStyle = '#111'; c.font = 'bold 16px sans-serif'; c.fillText('심판 위치 확인!', 70, 14); });
    const wbm = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.9), new THREE.MeshBasicMaterial({ map: wb })); wbm.position.set(HX + 40.2, 2.1, -4); wbm.rotation.y = Math.PI / 2; scene.add(wbm);
    // 내 사물함 (노란 표시)
    box(0.55, 2.1, 0.9, M(0xfacc15, 0.4, { emissive: 0xfacc15, emissiveIntensity: 0.25 }), HX + 55.6, 1.05, 4.2); block(HX + 55.2, HX + 56, 3.7, 4.7);
    // 터널
    const tw = M(0x111827, 0.9);
    box(T, 3.4, 30, tw, HX + 47, 1.7, -22); block(HX + 46.85, HX + 47.15, -37, -7);
    box(T, 3.4, 30, tw, HX + 50, 1.7, -22); block(HX + 49.85, HX + 50.15, -37, -7);
    box(3.3, T, 30, tw, HX + 48.5, 3.4, -22);
    const tf = new THREE.Mesh(new THREE.PlaneGeometry(3, 30), M(0x14532d, 0.9)); tf.rotation.x = -Math.PI / 2; tf.position.set(HX + 48.5, 0.012, -22); scene.add(tf);
    const light = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.4), new THREE.MeshBasicMaterial({ color: 0xffffff })); light.position.set(HX + 48.5, 1.7, -37); scene.add(light);
    block(HX + 46, HX + 51, -38, -37.2);
    const tsign = canvasTex(256, 48, (c, w, h) => { c.fillStyle = '#111827'; c.fillRect(0, 0, w, h); c.fillStyle = '#facc15'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('▼ 경기장 입장 ▼', w / 2, h / 2); });
    const ts = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.55), new THREE.MeshBasicMaterial({ map: tsign, toneMapped: false })); ts.position.set(HX + 48.5, 3.75, -7.05); ts.rotation.y = Math.PI; scene.add(ts);
    // 조명
    for (const [x, z] of [[8, 0], [22, 0], [34, 0], [48, 2], [48.5, -14], [48.5, -28]]) {
      const l = new THREE.PointLight(0xfff4e0, 0.9, 22, 1.4); l.position.set(HX + x, z < -7 ? 3.1 : 4.6, z); scene.add(l);
      box(1.2, 0.06, 0.4, M(0xffffff, 0.3, { emissive: 0xffffff, emissiveIntensity: 1 }), HX + x, z < -7 ? 3.36 : 4.96, z);
    }
  }
  const PEOPLE_EXTRA = [];
  function drawPosters() {
    const sp = SPORTS[STORY.sportOf(STORY.day)];
    W3.posters.forEach((t, i) => {
      const c = t.canvas, x = c.getContext('2d'), w = c.width, h = c.height, team = sp.teams[i % 2], col = i % 2 ? '#dc2626' : '#2563eb';
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, col); g.addColorStop(1, '#0b1220'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'bold 120px sans-serif'; x.fillText(sp.icon, w / 2, h * 0.45);
      x.font = 'bold 30px sans-serif'; x.fillText(team, w / 2, h * 0.7); x.font = '20px sans-serif'; x.fillText(STORY.VENUE[sp.id], w / 2, h * 0.84);
      t.needsUpdate = true;
    });
  }

  const KR_SHOP = {};
  function build() {
    const NS = STORY.nation().shops || {};
    for (const id in SHOPS) { if (!KR_SHOP[id]) KR_SHOP[id] = [SHOPS[id].name, SHOPS[id].icon]; const v = NS[id] || KR_SHOP[id]; SHOPS[id].name = v[0]; SHOPS[id].icon = v[1]; }
    scene = new THREE.Scene();
    cam = new THREE.PerspectiveCamera(70, 1, 0.05, 2500);
    walkBoxes.length = carBoxes.length = 0;
    W3.hemi = new THREE.HemisphereLight(0xdfefff, 0x55603f, 0.85); scene.add(W3.hemi);
    W3.sun = new THREE.DirectionalLight(0xfff3dd, 1.0); W3.sun.position.set(-200, 300, 150); scene.add(W3.sun); scene.add(W3.sun.target);
    buildSky(); buildHouse(); homeLook(); buildCar(); buildRoads(); buildCross(); buildTown(); buildLandmark(); buildProps(); buildVenues(); PEOPLE_EXTRA.length = 0; buildShops(); buildTower(); buildMetro(); buildFlags(); buildCircuit(); buildCircuitGate(); buildTraffic(); buildHall(); buildPeople();
    // 안전장치: 차선 위에 걸친 작은 충돌 상자(주차된 차, 소품)는 차를 막지 않게 뺀다
    for (let i = carBoxes.length - 1; i >= 0; i--) {
      const b = carBoxes[i]; if ((b.x1 - b.x0) * (b.z1 - b.z0) > 30) continue;
      const pts = [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1], [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]];
      if (pts.some(([x, z]) => roadEdge(x, z) < -0.3)) carBoxes.splice(i, 1);
    }
    marker = new THREE.Mesh(new THREE.RingGeometry(3.2, 4, 40), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    marker.rotation.x = -Math.PI / 2; marker.position.y = 0.12; scene.add(marker);
    built = true; W3.builtFor = STORY.country || 'kr';
  }

  // 낮/밤
  function setTime(night) {
    L.night = night;
    const bg = night ? 0x0b1020 : 0xbcdcf6;
    scene.background = new THREE.Color(bg);
    scene.fog = new THREE.Fog(bg, night ? 60 : 160, night ? 420 : 900);
    W3.sky.material.map = night ? W3.nightT : W3.dayT; W3.sky.material.needsUpdate = true;
    W3.hemi.intensity = night ? 0.28 : 0.62; W3.hemi.color.set(night ? 0x8aa0d0 : 0xdfefff);
    W3.sun.intensity = night ? 0.2 : 0.85; W3.sun.color.set(night ? 0x9fb4ff : 0xfff3dd);
    for (const m of W3.bldMats) m.emissiveIntensity = night ? 0.9 : 0;
    W3.shopGlassM.emissiveIntensity = night ? 0.55 : 0;
    W3.towerM.emissiveIntensity = night ? 0.35 : 0;
    W3.houseWinM.emissiveIntensity = night ? 0.8 : 0;
    W3.lampHeadM.emissiveIntensity = night ? 1.2 : 0;
    for (const s of W3.lamps) s.material.opacity = night ? 0.85 : 0;
    for (const s of W3.stadLights) s.material.opacity = night ? 0.7 : 0.15;
    W3.headLight.intensity = night ? 2.2 : 0; W3.headM.emissiveIntensity = night ? 1.5 : 0.2; W3.tailM.emissiveIntensity = night ? 1.6 : 0.4;
    W3.lampM.emissiveIntensity = night ? 1 : 0.2;
    for (const l of W3.inLights) l.intensity = night ? 0.9 : 0.2;
    for (const l of W3.shopLights) l.intensity = night ? 0.8 : 0.35;
  }

  // TV 화면과 경기장 간판
  function drawTV(on) {
    const c = W3.tvT.canvas, x = c.getContext('2d'), w = c.width, h = c.height;
    if (!on) { x.fillStyle = '#050505'; x.fillRect(0, 0, w, h); W3.tvT.needsUpdate = true; return; }
    const n = storyNews();
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b2a5b'); g.addColorStop(1, '#04122b'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = n.tag === '속보' ? '#dc2626' : '#2563eb'; x.fillRect(0, 0, w, 40);
    x.fillStyle = '#fff'; x.font = 'bold 22px sans-serif'; x.textBaseline = 'middle'; x.fillText('📺 아침 스포츠 뉴스 · ' + n.tag, 14, 21);
    x.font = 'bold 30px sans-serif'; wrap(x, n.head, 16, 88, w - 32, 36, 3);
    x.fillStyle = '#facc15'; x.fillRect(0, h - 40, w, 40); x.fillStyle = '#111'; x.font = 'bold 20px sans-serif'; x.fillText(n.today, 14, h - 20);
    W3.tvT.needsUpdate = true;
  }
  function wrap(x, text, x0, y0, maxW, lh, maxL) {
    let line = '', y = y0, n = 0;
    for (const ch of text) {
      if (x.measureText(line + ch).width > maxW) { x.fillText(line, x0, y); line = ch; y += lh; if (++n >= maxL - 1) { } } else line += ch;
    }
    x.fillText(line, x0, y);
  }
  // ---------- 자동차 서킷: 다른 차 없이 나 혼자 달리는 트랙 (도시에서 멀리 떨어진 곳) ----------
  const CX = -1500, CZ = 150, CIRC_GATE = { x: -9, z: 40 };
  const CIRC = { half: 8 };
  function circYaw(i) { const N = CIRC.N, a = CIRC.pts[(i - 1 + N) % N], b = CIRC.pts[(i + 1) % N]; return Math.atan2(b.x - a.x, b.z - a.z); }
  function buildCircuit() {
    const raw = [[-300, -120], [0, -150], [250, -150], [330, -90], [310, 20], [190, 45], [120, 110], [200, 175], [150, 235], [-40, 225], [-150, 150], [-235, 175], [-325, 105], [-340, -30]];
    const curve = new THREE.CatmullRomCurve3(raw.map(p => new THREE.Vector3(CX + p[0], 0, CZ + p[1])), true, 'centripetal');
    const len = curve.getLength(), N = Math.round(len / 2);
    const pts = curve.getSpacedPoints(N).slice(0, N);
    const nrm = pts.map((p, i) => { const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N], tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1; return [-tz / l, tx / l]; });
    Object.assign(CIRC, { pts, nrm, N, len, seg: len / N });
    const H = CIRC.half, DS = THREE.DoubleSide;
    const gr = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1000), M(0x4f8a3a, 1)); gr.rotation.x = -Math.PI / 2; gr.position.set(CX, -0.02, CZ + 40); scene.add(gr);
    // 트랙 띠: 가운데 선에서 o0~o1 만큼 떨어진 곳
    const strip = (o0, o1, y, mat, vScale) => {
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const k = i % N, p = pts[k], n = nrm[k];
        pos.push(p.x + n[0] * o0, y, p.z + n[1] * o0, p.x + n[0] * o1, y, p.z + n[1] * o1);
        const v = i * CIRC.seg / (vScale || 1); uv.push(0, v, 1, v);
        if (i < N) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); scene.add(m); return m;
    };
    strip(-H, H, 0.03, M(0x3a3d42, 0.9, { side: DS }));
    const kerbT = canvasTex(16, 64, (x, w, h) => { x.fillStyle = '#dc2626'; x.fillRect(0, 0, w, h / 2); x.fillStyle = '#f8fafc'; x.fillRect(0, h / 2, w, h / 2); }, true);
    const kerbM = M(0xffffff, 0.6, { map: kerbT, side: DS });
    strip(H, H + 1.4, 0.04, kerbM, 3); strip(-H - 1.4, -H, 0.04, kerbM, 3);
    const lineM = M(0xffffff, 0.5, { side: DS });
    strip(H - 0.45, H - 0.25, 0.045, lineM); strip(-H + 0.25, -H + 0.45, 0.045, lineM);
    const sandM = M(0xd6c79a, 1, { side: DS });
    strip(H + 1.4, H + 9.5, 0.02, sandM); strip(-H - 9.5, -H - 1.4, 0.02, sandM);
    // 타이어 벽 (트랙이 서로 가까운 곳은 건너뛴다)
    const tires = [], tcol = [];
    for (let i = 0; i < N; i += 2) for (const sd of [-1, 1]) {
      const p = pts[i], n = nrm[i], x = p.x + n[0] * sd * (H + 11), z = p.z + n[1] * sd * (H + 11);
      let near = false;
      for (let j = 0; j < N; j += 3) if (Math.hypot(pts[j].x - x, pts[j].z - z) < H + 10) { near = true; break; }
      if (near) continue;
      for (let lv = 0; lv < 2; lv++) { tires.push(matOf(x, 0.25 + lv * 0.5, z, 0)); tcol.push((i / 2) % 2 ? 0xdc2626 : 0xf1f5f9); }
    }
    const tim = instance(new THREE.CylinderGeometry(0.5, 0.5, 0.48, 10), M(0xffffff, 0.8), tires);
    if (tim) { const col = new THREE.Color(); tcol.forEach((c, i) => tim.setColorAt(i, col.setHex(c))); }
    // 출발선 (체크무늬), 출발 게이트, 관중석, 피트 건물
    const yaw0 = circYaw(0), p0 = pts[0];
    const G0 = new THREE.Group(); G0.position.set(p0.x, 0, p0.z); G0.rotation.y = yaw0; scene.add(G0);
    const chk = canvasTex(128, 16, (x, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#fff'; x.fillRect(i * 8, j * 8, 8, 8); } });
    const sl = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 2), M(0xffffff, 0.6, { map: chk })); sl.rotation.x = -Math.PI / 2; sl.position.y = 0.05; G0.add(sl);
    for (const sx of [-1, 1]) box(0.6, 8, 0.6, M(0x334155, 0.4), sx * (H + 2.5), 4, 0, G0);
    box(2 * H + 5.6, 1.6, 0.6, M(0x111827, 0.4), 0, 8.4, 0, G0);
    const sT = canvasTex(512, 64, (x, w, h) => { x.fillStyle = '#111827'; x.fillRect(0, 0, w, h); x.fillStyle = '#facc15'; x.font = 'bold 40px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🏁 START · FINISH', w / 2, h / 2); });
    for (const r of [0, Math.PI]) { const sg = new THREE.Mesh(new THREE.PlaneGeometry(2 * H + 4, 1.3), new THREE.MeshBasicMaterial({ map: sT, toneMapped: false })); sg.position.set(0, 8.4, r ? 0.31 : -0.31); sg.rotation.y = r ? 0 : Math.PI; G0.add(sg); }
    // 관중석 (출발선 왼쪽), 피트 건물 (오른쪽)
    const stand = new THREE.Group(); stand.position.copy(G0.position); stand.rotation.y = yaw0; scene.add(stand);
    const seatT = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#1d4ed8'; x.fillRect(0, 0, w, h); x.fillStyle = '#f8fafc'; for (let i = 0; i < 8; i++) x.fillRect(i * 8 + 2, 0, 4, h); }, true); seatT.repeat.set(20, 1);
    for (let r = 0; r < 8; r++) box(1.6, 0.8 + r * 0.8, 70, M(0xffffff, 0.8, { map: seatT }), H + 13 + r * 1.6, (0.8 + r * 0.8) / 2, -10, stand);
    box(0.4, 9, 70, M(0x94a3b8, 0.6), H + 26.4, 4.5, -10, stand);
    box(16, 0.3, 72, M(0xe5e7eb, 0.6), H + 18.5, 10.5, -10, stand);
    const pit = new THREE.Group(); pit.position.copy(G0.position); pit.rotation.y = yaw0; scene.add(pit);
    box(10, 6, 60, M(0xe2e8f0, 0.6), -(H + 18), 3, -15, pit);
    for (let k = 0; k < 8; k++) box(0.1, 3.4, 5, M(0x1f2937, 0.5), -(H + 12.94), 1.7, -40 + k * 7, pit);
    const pT = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#dc2626'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('PIT  달려 서킷', w / 2, h / 2); });
    const ps = new THREE.Mesh(new THREE.PlaneGeometry(20, 5), new THREE.MeshBasicMaterial({ map: pT, toneMapped: false })); ps.position.set(-(H + 12.9), 7.5, -15); ps.rotation.y = Math.PI / 2; pit.add(ps);
    // 밤에도 달릴 수 있게 트랙 조명 (몇 개만)
    W3.circLights = [];
    for (let i = 0; i < N; i += Math.round(N / 10)) { const p = pts[i], n = nrm[i]; const l = new THREE.PointLight(0xfff3d6, 0, 140, 1.2); l.position.set(p.x + n[0] * (H + 14), 20, p.z + n[1] * (H + 14)); scene.add(l); W3.circLights.push(l); box(0.5, 20, 0.5, M(0x475569, 0.5), l.position.x, 10, l.position.z); }
  }
  // 해외 도시 랜드마크 (광장 가운데)
  function buildLandmark() {
    const PZ = W3.plaza, code = STORY.country; if (!PZ) return;
    const g = new THREE.Group(); g.position.set(PZ.x, 0, PZ.z); scene.add(g);
    const pv = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), M({ jp: 0xd6d3d1, uk: 0x9ca3af, es: 0xe7d3a8, us: 0xcbd5e1 }[code], 0.9)); pv.rotation.x = -Math.PI / 2; pv.position.y = 0.03; g.add(pv);
    const solid = (x0, x1, z0, z1) => block(PZ.x + x0, PZ.x + x1, PZ.z + z0, PZ.z + z1, true, true);
    if (code === 'jp') {
      // 오층탑 + 붉은 문
      const red = M(0xb91c1c, 0.6), roof = M(0x1f2937, 0.7), wall = M(0xf5efe6, 0.8);
      for (let k = 0; k < 5; k++) { const sz = 9 - k * 1.3, y = k * 5; box(sz * 0.7, 3.6, sz * 0.7, wall, 0, y + 1.8, 0, g); box(sz + 2.6, 0.5, sz + 2.6, roof, 0, y + 3.9, 0, g); box(sz * 0.85, 0.6, sz * 0.85, roof, 0, y + 4.4, 0, g); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(0.35, 3.6, 0.35, red, a * sz * 0.35, y + 1.8, b * sz * 0.35, g); }
      box(0.3, 7, 0.3, M(0xca8a04, 0.3, { metalness: 0.7 }), 0, 28.5, 0, g); solid(-4, 4, -4, 4);
      const tg = new THREE.Group(); tg.position.set(0, 0, 15); g.add(tg);
      for (const sx of [-3.2, 3.2]) box(0.7, 7, 0.7, red, sx, 3.5, 0, tg);
      box(9.5, 0.7, 0.9, red, 0, 7.2, 0, tg); box(11, 0.5, 1.1, M(0x111827, 0.6), 0, 7.8, 0, tg); box(7.4, 0.45, 0.6, red, 0, 5.9, 0, tg);
      for (const sx of [-3.2, 3.2]) solid(sx - 0.4, sx + 0.4, 14.6, 15.4);
      for (const [x, z] of [[-8, 8], [8, 8], [-8, -8], [8, -8]]) { box(0.8, 1.6, 0.8, M(0x9ca3af, 0.8), x, 0.8, z, g); box(1.3, 0.5, 1.3, M(0x78716c, 0.8), x, 1.9, z, g); }
    } else if (code === 'uk') {
      // 시계탑
      const stone = M(0xd6c7a1, 0.8), dk = M(0x3f3f46, 0.6);
      box(7, 40, 7, stone, 0, 20, 0, g); box(8, 1, 8, stone, 0, 32, 0, g); box(8, 8, 8, stone, 0, 37, 0, g);
      const clk = canvasTex(128, 128, (x, w) => { x.fillStyle = '#f8fafc'; x.beginPath(); x.arc(w / 2, w / 2, w * 0.46, 0, Math.PI * 2); x.fill(); x.strokeStyle = '#111'; x.lineWidth = 5; x.stroke(); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; x.fillStyle = '#111'; x.fillRect(w / 2 + Math.cos(a) * w * 0.38 - 3, w / 2 + Math.sin(a) * w * 0.38 - 3, 6, 6); } x.lineWidth = 6; x.beginPath(); x.moveTo(w / 2, w / 2); x.lineTo(w / 2, w * 0.2); x.moveTo(w / 2, w / 2); x.lineTo(w * 0.72, w / 2); x.stroke(); });
      for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ map: clk })); const a = k * Math.PI / 2; f.position.set(Math.sin(a) * 4.02, 37, Math.cos(a) * 4.02); f.rotation.y = a; g.add(f); }
      const sp = new THREE.Mesh(new THREE.ConeGeometry(5.6, 14, 4), dk); sp.position.y = 48; sp.rotation.y = Math.PI / 4; g.add(sp);
      solid(-3.6, 3.6, -3.6, 3.6);
      for (const sx of [-9, 9]) { box(1.1, 2.5, 1.1, M(0xdc2626, 0.5), sx, 1.25, 12, g); solid(sx - 0.6, sx + 0.6, 11.4, 12.6); }
    } else if (code === 'es') {
      // 성당 + 분수
      const wall = M(0xf1e0c0, 0.8), dome = M(0xc2410c, 0.7);
      box(14, 16, 26, wall, 0, 8, -4, g); 
      box(14.6, 1, 26.6, dome, 0, 16.5, -4, g);
      for (const sx of [-6, 6]) { box(5, 30, 5, wall, sx, 15, 9.5, g); const c = new THREE.Mesh(new THREE.ConeGeometry(3.4, 8, 8), dome); c.position.set(sx, 34, 9.5); g.add(c); }
      const dm = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), dome); dm.position.set(0, 17, -4); g.add(dm);
      solid(-8.5, 8.5, -17, 12);
      const ft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.8, 24), M(0xe5e7eb, 0.6)); ft.position.set(0, 0.4, 17); g.add(ft);
      const wt = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.1, 24), M(0x38bdf8, 0.1, { emissive: 0x0ea5e9, emissiveIntensity: 0.3 })); wt.position.set(0, 0.8, 17); g.add(wt);
      box(0.6, 2.4, 0.6, M(0xe5e7eb, 0.6), 0, 1.6, 17, g); solid(-3.4, 3.4, 13.6, 20.4);
    } else if (code === 'us') {
      // 급수탑 + 대형 광고판
      const tk = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 7, 20), M(0x94a3b8, 0.5, { metalness: 0.4 })); tk.position.y = 22; g.add(tk);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(5.3, 3, 20), M(0x64748b, 0.5)); cap.position.y = 27; g.add(cap);
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const lg = box(0.4, 19, 0.4, M(0x475569, 0.5), a * 3.4, 9.5, b * 3.4, g); void lg; }
      const tT = canvasTex(512, 96, (x, w, h) => { x.fillStyle = '#94a3b8'; x.fillRect(0, 0, w, h); x.fillStyle = '#1e3a8a'; x.font = 'bold 64px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('NEWPORT', w / 2, h / 2); });
      const lb = new THREE.Mesh(new THREE.CylinderGeometry(5.05, 5.05, 2.4, 20, 1, true), new THREE.MeshBasicMaterial({ map: tT })); lb.position.y = 22; g.add(lb);
      solid(-3.8, 3.8, -3.8, 3.8);
      const bb = canvasTex(512, 192, (x, w, h) => { const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#f97316'); gr.addColorStop(1, '#db2777'); x.fillStyle = gr; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 58px sans-serif'; x.textAlign = 'center'; x.fillText('BIG GAME TONIGHT', w / 2, 90); x.font = '32px sans-serif'; x.fillText('뉴포트 경기장에서 만나요', w / 2, 150); });
      for (const sx of [-5, 5]) box(0.5, 9, 0.5, M(0x334155, 0.5), sx + 10, 4.5, 12, g);
      const bm = new THREE.Mesh(new THREE.PlaneGeometry(14, 5.2), new THREE.MeshBasicMaterial({ map: bb, toneMapped: false, side: THREE.DoubleSide })); bm.position.set(10, 10.5, 12); g.add(bm);
    }
  }
  // 도시 쪽 서킷 입구 (큰길 북쪽, 집과 자동차 대리점 사이)
  function buildCircuitGate() {
    const { x, z } = CIRC_GATE;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(14, 18), M(0x3f4248, 0.95)); pad.rotation.x = -Math.PI / 2; pad.position.set(x, 0.03, z - 1); scene.add(pad);
    for (const sx of [-1, 1]) { box(0.8, 7, 0.8, M(0x111827, 0.4), x + sx * 6, 3.5, z); }
    box(13, 1.6, 0.8, M(0x111827, 0.4), x, 7.4, z);
    const sT = canvasTex(512, 96, (c, w, h) => { c.fillStyle = '#111827'; c.fillRect(0, 0, w, h); c.fillStyle = '#facc15'; c.font = 'bold 50px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🏁 달려 서킷', w / 2, h / 2 - 6); c.fillStyle = '#e5e7eb'; c.font = '22px sans-serif'; c.fillText('차를 타고 들어오세요 · 나만 달리는 트랙', w / 2, h - 14); });
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.25), new THREE.MeshBasicMaterial({ map: sT, toneMapped: false, side: THREE.DoubleSide })); sg.position.set(x, 7.4, z - 0.42); sg.rotation.y = Math.PI; scene.add(sg);
    const chk = canvasTex(64, 64, (c, w) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { c.fillStyle = (i + j) % 2 ? '#111' : '#fff'; c.fillRect(i * 8, j * 8, 8, 8); } });
    for (const sx of [-1, 1]) { box(0.08, 5, 0.08, M(0x9ca3af, 0.4), x + sx * 7.5, 2.5, z - 6); const f = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), M(0xffffff, 0.7, { map: chk, side: THREE.DoubleSide })); f.position.set(x + sx * 7.5 + 0.8, 4.4, z - 6); scene.add(f); }
    for (const sx of [-1, 1]) block(x + sx * 6 - 0.4, x + sx * 6 + 0.4, z - 0.4, z + 0.4, true, true);
  }
  function enterCircuit() {
    clearKeys();
    startFade(() => {
      L.stage = 'circuit'; L.fp = false;
      const i0 = CIRC.N - 12, p = CIRC.pts[i0];
      C.x = p.x; C.z = p.z; C.yaw = circYaw(i0); C.speed = 0; C.steer = 0; camSnap = true;
      L.circ = { i: i0, d: 0, lap: 0, t: 0, cps: 0, last: 0, best: STORY.bestLap || 0 };
      fade = { t: 1, back: true }; toast = { text: '🏁 달려 서킷 · 출발선을 지나면 랩 타임 측정 시작', t: 0 };
    }, '🏁 서킷으로 가는 중…');
  }
  function leaveCircuit() {
    clearKeys();
    startFade(() => {
      L.stage = 'out'; C.x = CIRC_GATE.x; C.z = CIRC_GATE.z - 5; C.yaw = Math.PI; C.speed = 0; C.steer = 0; camSnap = true;
      fade = { t: 1, back: true }; toast = { text: `🏁 서킷에서 나왔다${STORY.bestLap ? ' · 최고 기록 ' + lapStr(STORY.bestLap) : ''}`, t: 0 };
    }, '🏙 도시로 돌아가는 중…');
  }
  const lapStr = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  // 랩 계산, 트랙 밖·타이어 벽 처리
  function stepCircuit(dt) {
    const R = L.circ, N = CIRC.N;
    let bi = R.i, bd = Infinity;
    for (let k = -40; k <= 40; k++) { const j = (R.i + k + N) % N, p = CIRC.pts[j], d = (C.x - p.x) ** 2 + (C.z - p.z) ** 2; if (d < bd) { bd = d; bi = j; } }
    const prev = R.i; R.i = bi;
    const n = CIRC.nrm[bi], p = CIRC.pts[bi];
    R.d = (C.x - p.x) * n[0] + (C.z - p.z) * n[1];
    const wall = CIRC.half + 10.3;
    if (Math.abs(R.d) > wall) {
      const s = Math.sign(R.d), over = Math.abs(R.d) - wall;
      C.x -= n[0] * s * over; C.z -= n[1] * s * over; R.d = s * wall;
      if (Math.abs(C.speed) > 8) { SFX.door(); toast = { text: '💥 타이어 벽에 쾅!', t: 0.4 }; }
      C.speed *= 0.4;
    }
    if (R.lap > 0) R.t += dt;
    // 체크포인트 (1/4, 2/4, 3/4)
    for (let k = 1; k <= 3; k++) { const at = Math.floor(N * k / 4); if (R.cps === k - 1 && bi >= at && bi < at + 60) R.cps = k; }
    // 출발선 통과 (끝 → 처음으로 넘어가면)
    if (prev > N * 0.9 && bi < N * 0.1) {
      if (R.lap === 0) { R.lap = 1; R.t = 0; R.cps = 0; toast = { text: '🟢 기록 측정 시작!', t: 0 }; }
      else if (R.cps === 3) {
        R.last = R.t; const isBest = !R.best || R.t < R.best;
        if (isBest) { R.best = R.t; STORY.bestLap = R.t; STORY.save(); }
        toast = { text: `🏁 ${R.lap}랩 ${lapStr(R.t)}${isBest ? '  ⭐ 최고 기록!' : ''}`, t: 0 };
        SFX.roar(isBest ? 2 : 1);
        R.lap++; R.t = 0; R.cps = 0;
      } else { R.t = 0; R.cps = 0; toast = { text: '⚠ 코스를 다 돌지 않았어요 · 기록 다시 시작', t: 0 }; }
    }
  }
  function drawCircuitHud(ctx, w) {
    const R = L.circ; if (!R) return;
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(13,17,23,.78)'; roundRect(ctx, w / 2 - 210, 12, 420, 64, 12); ctx.fill();
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 15px sans-serif'; ctx.fillText(R.lap ? `LAP ${R.lap}` : '출발선으로!', w / 2 - 150, 32);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 30px monospace'; ctx.fillText(lapStr(R.t), w / 2, 44);
    ctx.font = '13px sans-serif'; ctx.fillStyle = '#7ee787'; ctx.fillText(`최고 ${R.best ? lapStr(R.best) : '-'}`, w / 2 + 150, 32);
    ctx.fillStyle = '#8b949e'; ctx.fillText(`지난 ${R.last ? lapStr(R.last) : '-'}`, w / 2 + 150, 54);
    ctx.fillStyle = Math.abs(R.d) > CIRC.half + 1.4 ? '#f85149' : '#8b949e'; ctx.fillText(Math.abs(R.d) > CIRC.half + 1.4 ? '트랙 밖!' : `체크 ${R.cps}/3`, w / 2 - 150, 56);
    ctx.restore();
  }
  function circuitMap(ctx, w, h) {
    const S = 190, x0 = w - S - 14, y0 = h - S - 14;
    ctx.fillStyle = 'rgba(13,17,23,.75)'; roundRect(ctx, x0 - 6, y0 - 6, S + 12, S + 12, 10); ctx.fill();
    const k = S / 720, mx = x => x0 + (x - (CX - 360)) * k, mz = z => y0 + (z - (CZ - 200)) * k + 15;
    ctx.strokeStyle = '#9ca3af'; ctx.lineWidth = 3; ctx.beginPath();
    CIRC.pts.forEach((p, i) => { if (i % 4) return; if (!i) ctx.moveTo(mx(p.x), mz(p.z)); else ctx.lineTo(mx(p.x), mz(p.z)); }); ctx.closePath(); ctx.stroke();
    const p0 = CIRC.pts[0]; ctx.fillStyle = '#fff'; ctx.fillRect(mx(p0.x) - 3, mz(p0.z) - 3, 6, 6);
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(mx(C.x), mz(C.z), 4.5, 0, Math.PI * 2); ctx.fill();
  }

  // ---------- 단계 ----------
  function objective() {
    const ven = STORY.VENUE[STORY.sportOf(STORY.day)], V = VEN;
    if (L.stage === 'circuit') return { text: '🏁 서킷 주행 중 · 멈추면 E로 나가기', at: [CIRC.pts[0].x, 2, CIRC.pts[0].z] };
    if (L.phase === 'morning') {
      if (L.mode === 'car') return inLotRect(V.lot) ? { text: `${ven} 주차장 도착 · 멈추고 E로 주차`, at: [V.park.x, 1, V.park.z], ring: true } : { text: `${ven}까지 운전하기 (주차장에 주차)`, at: [V.park.x, 1, V.park.z], ring: true };
      if (L.stage === 'hall') {
        if (!L.briefed) return { text: '복도를 지나 심판실의 내 사물함(노란색)으로 가기', at: [LOCKER.x + 1.8, 1.2, LOCKER.z + 1] };
        return { text: '선수 입장 터널을 지나 경기장으로', at: [TUNNEL_END.x, 1.4, TUNNEL_END.z] };
      }
      if (L.stage === 'subway') return { text: '열차가 들어오면 E로 타고 목적지 고르기', at: [P.x, 1.5, 6] };
      if (L.stage === 'train') return { text: `${L.ride.to.name}으로 가는 중…`, at: [P.x + 5, 1.5, P.z] };
      if (L.onRoof) return { text: '전망 구경! 다 봤으면 엘리베이터로 내려가기', at: [W3.elevRoof.x, TOWER.h + 1.5, W3.elevRoof.z] };
      if (L.parked || Math.hypot(P.x - V.gate.x, P.z - V.gate.z) < 160) return { text: `걸어서 ${ven} 입구로 가기`, at: [V.gate.x, 1.5, V.gate.z], ring: true };
      if (STORY.last && !newsSeen && L.carHome) return { text: '거실 TV에서 아침 뉴스 보기', at: [TVP.x, 1.3, -4.7] };
      if (!L.carHome) return { text: `차로 돌아가거나 지하철로 ${ven}에 가기`, at: [C.x, 1.2, C.z] };
      return { text: `차를 타거나 집앞역 지하철로 ${ven}에 가기`, at: [C.x, 1.2, C.z] };
    }
    if (L.mode === 'car') return { text: '집으로 운전하기', at: [HOUSE_SPOT.x, 1, HOUSE_SPOT.z], ring: true };
    if (L.stage === 'subway') return { text: '열차를 타고 집앞역으로', at: [P.x, 1.5, 6] };
    if (L.stage === 'train') return { text: `${L.ride.to.name}으로 가는 중…`, at: [P.x + 5, 1.5, P.z] };
    if (!L.carHome && Math.hypot(P.x, P.z) > 40) return { text: '내 차로 가거나 지하철로 집에 가기', at: [C.x, 1.2, C.z] };
    return { text: '침실 침대에서 잠자기', at: [BED.x, 0.8, BED.z] };
  }
  const inLotRect = r => C.x > r[0] && C.x < r[1] && C.z > r[2] && C.z < r[3];
  function interactions() {
    const list = [];
    if (L.sit) return list; // 먹는 중에는 E가 아무것도 하지 않는다
    if ((P.lv || 0) > 0 || P.swim) return list; // 위층·수영장에서는 아래층 물건을 못 만진다
    if (L.mode === 'walk') {
      if (Math.hypot(P.x - TVP.x, P.z - TVP.z) < 2.4 && L.phase === 'morning') list.push({ label: 'E  아침 뉴스 보기', act: openNews });
      if (L.phase === 'morning' && L.stage === 'out' && Math.hypot(P.x - VEN.gate.x, P.z - VEN.gate.z) < 4.5) list.push({ label: 'E  경기장 들어가기', act: enterHall });
      if (L.stage === 'hall' && W3.stalls) for (const st of W3.stalls) if (Math.hypot(P.x - st.x, P.z - st.z) < 2.2) list.push({ label: `E  ${st.name} 매점에서 사기`, act: () => openStall(st.i) });
      if (L.stage === 'hall' && !L.briefed && Math.hypot(P.x - (LOCKER.x + 1.8), P.z - (LOCKER.z + 1)) < 2.4) list.push({ label: 'E  유니폼 입고 경기 브리핑 보기', act: locker });
      if (L.stage === 'hall' && L.briefed && P.z < TUNNEL_END.z + 5 && Math.abs(P.x - TUNNEL_END.x) < 2) list.push({ label: 'E  경기장으로 입장', act: arrive });
      if (L.order) for (const id in SHOPS) for (const st of SHOPS[id].seats || []) if (Math.hypot(P.x - st.x, P.z - st.z) < 1.3) { list.push({ label: `E  앉아서 ${L.order.name} 먹기`, act: () => sitDown(st) }); break; }
      if (Math.hypot(P.x - 5.7, P.z - 0.6) < 1.6) list.push({ label: `E  🧊 냉장고 열기 (${(STORY.fridge || []).length}개 보관 중)`, act: openFridge });
      if (W3.trashG && !(P.fy > 0.5) && P.x > -12 && P.x < 14 && P.z > 5.4 && P.z < 14.5) list.push({ label: 'E  🧹 마당 쓰레기 치우기', act: cleanTrash });
      if (Math.hypot(P.x - 5.7, P.z - 2.4 * -1) < 1.4) list.push({ label: 'E  물 마시기', act: () => { const full = STORY.perks.purifier || (STORY.perks.water || 0) > 0; if (full && !STORY.perks.purifier) STORY.perks.water--; eat(0, full ? 100 : 35); toast = { text: `💧 꿀꺽꿀꺽 · 수분 ${Math.round(STORY.thirst)}`, t: 0 }; } });
      for (const id in SHOPS) { const c = SHOPS[id].counter; if (c && !L.onRoof && id !== 'tower' && Math.hypot(P.x - c.x, P.z - c.z) < 2.3) list.push({ label: `E  ${SHOPS[id].icon} ${SHOPS[id].name} ${id === 'bank' ? '창구' : id === 'airport' ? '탑승 수속 카운터' : '계산대'}`, act: () => openShop(id) }); }
      if (L.stage === 'out' && !L.onRoof) for (const st of STATIONS) if (Math.hypot(P.x - st.door.x, P.z - st.door.z) < 2.6) list.push({ label: `E  🚇 ${st.name} 내려가기 (지하철)`, act: () => enterMetro(st) });
      if (L.stage === 'subway' && Math.hypot(P.x - W3.metroStairs.x, P.z - W3.metroStairs.z) < 3) list.push({ label: `E  계단으로 올라가기 (${L.station.name} 출구)`, act: () => exitMetro(L.station) });
      if (L.stage === 'subway' && W3.trainState.mode === 'wait' && P.z > 3.6) list.push({ label: 'E  🚇 열차 타기', act: boardTrain });
      if (W3.elevLobby && !L.onRoof && Math.hypot(P.x - W3.elevLobby.x, P.z - W3.elevLobby.z) < 2.2) list.push({ label: 'E  🛗 엘리베이터 (옥상 전망대)', act: () => openElevator(false) });
      if (L.onRoof && Math.hypot(P.x - W3.elevRoof.x, P.z - W3.elevRoof.z) < 2.2) list.push({ label: 'E  🛗 엘리베이터 (1층으로)', act: () => openElevator(true) });
      if (L.stage === 'out' && !L.onRoof && Math.hypot(P.x - C.x, P.z - C.z) < 3.2) list.push({ label: 'E  차에 타기', act: () => { L.mode = 'car'; L.parked = false; L.carHome = false; C.speed = 0; SFX.door(); camSnap = true; } });
      if (Math.hypot(P.x - BED.x, P.z - BED.z) < 2.3 && L.phase === 'night') list.push({ label: 'E  잠자기', act: sleep });
      if (L.stage === 'out' && Math.hypot(P.x - CIRC_GATE.x, P.z - CIRC_GATE.z) < 6) list.push({ label: 'E  🏁 서킷은 차를 타고 와야 해요', act: () => { toast = { text: '🚗 내 차를 몰고 이 입구로 오면 서킷에 들어갈 수 있어요', t: 0 }; } });
    } else if (L.stage === 'circuit') {
      if (Math.abs(C.speed) < 3.5) list.push({ label: 'E  🏁 서킷 나가기 (도시로)', act: leaveCircuit });
    } else if (Math.abs(C.speed) < 3.5) {
      // 차는 아무 데서나 세우고 내릴 수 있다
      if (L.stage === 'out' && Math.hypot(C.x - CIRC_GATE.x, C.z - CIRC_GATE.z) < 9) list.push({ label: 'E  🏁 달려 서킷 들어가기 (나만 달리는 트랙)', act: enterCircuit });
      if (L.phase === 'morning' && inLotRect(VEN.lot)) list.push({ label: 'E  주차하고 내리기', act: park });
      else if (Math.hypot(C.x - HOUSE_SPOT.x, C.z - HOUSE_SPOT.z) < 9) list.push({ label: 'E  집에 주차하고 내리기', act: () => { if (L.phase === 'night' && !L.fuelPM) { L.fuelPM = true; STORY.earn(CARS[STORY.car || 0].fuel === 1 ? '충전비 (퇴근)' : '주유비 (퇴근)', -CARS[STORY.car || 0].fuel); } getOut(); L.carHome = true; } });
      else list.push({ label: 'E  차에서 내리기', act: () => { getOut(); toast = { text: '🚶  내려서 걷기 · 차 옆에서 E로 다시 타기', t: 0 }; } });
    }
    return list;
  }
  // 냉장고: 마트에서 산 음식을 골라 꺼내 먹거나, 장 봐 둔 재료로 밥을 차린다
  function openFridge() {
    clearKeys();
    const fr = STORY.fridge || (STORY.fridge = []), pk = STORY.perks, cap = STORY.perks.bigfridge ? 40 : 16;
    const groups = {}; fr.forEach((it, i) => { (groups[it.n] = groups[it.n] || { it, idx: [] }).idx.push(i); });
    const btns = [['닫기', () => {}]];
    if ((pk.grocery || 0) > 0 || (pk.ramen || 0) > 0) btns.push([`🍳 ${(pk.grocery || 0) > 0 ? '집밥' : '라면'} 차려 먹기 (남은 ${(pk.grocery || 0) + (pk.ramen || 0)}번)`, () => { homeMeal(); }]);
    for (const k in groups) {
      const { it, idx } = groups[k];
      btns.push([`${it.n} ×${idx.length}  (${it.h ? '배고픔 +' + it.h : ''}${it.h && it.t ? ' · ' : ''}${it.t ? '목마름 +' + it.t : ''})`, () => {
        fr.splice(idx[0], 1); eat(it.h, it.t); STORY.save();
        toast = { text: `${it.n} 꺼내 먹었다 · 배부름 ${Math.round(STORY.hunger)} · 수분 ${Math.round(STORY.thirst)}`, t: 0 };
        openFridge();
      }]);
    }
    showCard('🧊 냉장고', fr.length || (pk.grocery || 0) || (pk.ramen || 0) ? `보관 중 ${fr.length}/${cap}칸. 꺼내 먹을 음식을 고르세요.` : '텅 비었다… 마트에서 장을 보면 여기에 넣어 둘 수 있어요.', btns);
  }
  function homeMeal() {
    const pk = STORY.perks;
    if (L.homeMeal) { toast = { text: '오늘은 이미 집밥을 먹었다', t: 0 }; return; }
    if (!((pk.grocery || 0) > 0 || (pk.ramen || 0) > 0)) { toast = { text: '🧊 냉장고가 텅 비었다… 마트에서 장을 보자', t: 0 }; return; }
    L.homeMeal = true; eat((pk.grocery || 0) > 0 ? 60 : 40, 15);
    toast = { text: `🍳 ${(pk.grocery || 0) > 0 ? '집밥' : '라면'} 냠냠 · 배부름 ${Math.round(STORY.hunger)}`, t: 0 };
  }
  let camSnap = true;
  function park() {
    if (!L.fuelAM) { L.fuelAM = true; STORY.earn(CARS[STORY.car || 0].fuel === 1 ? '충전비 (출근)' : '주유비 (출근)', -CARS[STORY.car || 0].fuel); }
    getOut(); L.parked = true;
    P.yaw = Math.atan2(VEN.gate.x - P.x, VEN.gate.z - P.z);
    toast = { text: '🚶  걸어서 경기장 입구로', t: 0 };
  }
  function getOut() {
    SFX.door();
    L.mode = 'walk'; C.speed = 0;
    P.x = C.x - Math.cos(C.yaw) * 2; P.z = C.z + Math.sin(C.yaw) * 2; P.yaw = Math.PI; P.pitch = 0;
    pushOut(P, 0.3, walkBoxes);
  }
  function enterHall() {
    SFX.door();
    startFade(() => { L.stage = 'hall'; P.x = HALL_START.x; P.z = HALL_START.z; P.yaw = Math.PI / 2; P.pitch = 0; fade = { t: 1, back: true }; toast = { text: '🏟  경기장 안 · 심판실로 가자', t: 0 }; });
  }
  function locker() {
    clearKeys();
    sportId = STORY.sportOf(STORY.day);
    openBrief();
  }
  // 브리핑을 다 보면 (referee.js가 부른다) 터널로
  L.afterBrief = function () {
    $('brief').classList.add('hidden');
    L.briefed = true;
    toast = { text: '👕  유니폼 착용 완료 · 터널을 지나 경기장으로!', t: 0 };
  };
  L.wantsBrief = () => L.active && L.stage === 'hall' && !L.briefed;
  function arrive() {
    SFX.door(); L.carAtVenue = !!L.parked;
    startFade(() => { L.active = false; document.body.classList.remove('life'); SFX.engine(0, false); setSkip(false); if (onArrive) onArrive(STORY.sportOf(STORY.day)); });
  }
  function sleep() {
    clearKeys();
    const pk = STORY.perks, bf = STORY.buff, gro = (pk.grocery || 0) > 0, ram = (pk.ramen || 0) > 0;
    if (gro) pk.grocery--;
    if (ram) pk.ramen--;
    let cost = gro ? 4 : 8;
    const HM = HOMES[STORY.tier()], CR = CARS[STORY.car || 0], NAT = STORY.nation();
    cost -= (ram ? 2 : 0) + (bf.rice ? 2 : 0) + (bf.meal || bf.bbq ? 3 : 0) + (HM.cost || 0);
    STORY.earn((gro ? '생활비 (장 봐 둔 덕에 절반)' : '생활비 (밥값)') + (NAT.live > 1 ? ` · ${NAT.name} 물가 ×${NAT.live}` : ''), -Math.round(Math.max(1, cost) * (NAT.live || 1)));
    if (HM.keep) STORY.earn(`집 관리비 (${NAT.homeName || HM.name})`, -HM.keep);
    if (CR.keep) STORY.earn(`자동차 보험·유지비 (${CR.name})`, -CR.keep);
    const sl = (HM.sleep || 1) * (pk.mattress ? 0.6 : 1) * (pk.airpur ? 0.8 : 1);
    STORY.hunger = Math.max(0, STORY.hunger - 25 * sl); STORY.thirst = Math.max(0, STORY.thirst - 15 * sl);
    if (STORY.savings > 0) { const it = Math.round(STORY.savings * 0.003 * 100) / 100; STORY.savings = Math.round((STORY.savings + it) * 100) / 100; STORY.ledger.push(['예금 이자 (통장에 쌓임)', it]); }
    const rows = STORY.ledger.map(([l, a]) => `${a > 0 ? '＋' : '－'} ${fmtMoney(Math.abs(a))}   ${l}`).join('\n');
    const sum = Math.round(STORY.ledger.reduce((t, [l, a]) => t + (l.startsWith('예금 이자') ? 0 : a), 0) * 100) / 100;
    showCard(`📒 ${STORY.day}일차 가계부`, `${rows || '오늘은 돈이 오가지 않았다.'}\n\n오늘 합계: ${sum >= 0 ? '+' : ''}${fmtMoney(sum)}\n💰 지금 재산: ${fmtMoney(STORY.money)}`, [['잠자기 💤', () => startFade(() => { STORY.day++; STORY.save(); morning(); }, '💤  Zzz…')]]);
  }
  function openNews() {
    newsSeen = true;
    const n = storyNews();
    $('nTag').textContent = n.tag; $('nTag').classList.toggle('breaking', n.tag === '속보');
    $('nHead').textContent = n.head; $('nBody').textContent = n.body;
    $('nStats').textContent = n.stats; $('nStats').classList.toggle('hidden', !n.stats);
    $('nToday').textContent = n.today;
    $('nTicker').textContent = n.ticker.join('   ·   ');
    $('nDay').textContent = `${STORY.day}일차 아침 7:30`;
    $('news').classList.remove('hidden');
    clearKeys();
  }
  L.closeNews = function () {
    $('news').classList.add('hidden');
    if (STORY.last && STORY.last.caught) { STORY.over = true; STORY.save(); showCard('이야기 끝 · 자격 정지', `${STORY.NAME} 심판의 이야기는 여기서 끝났다. 경기장에서 휘슬을 불 일은 다시 없을 것이다. 통장에 남은 돈: ${fmtMoney(STORY.money)}.`, [['처음부터 다시', () => L.newStory()], ['메뉴로', () => toMenu()]]); }
  };
  function showCard(title, text, btns) {
    $('sTitle').textContent = title; $('sText').textContent = text;
    const row = $('sBtns'); row.innerHTML = '';
    btns.forEach(([lbl, fn], i) => { const b = document.createElement('button'); b.textContent = lbl; if (!i) b.className = 'primary'; b.onclick = () => { $('storyCard').classList.add('hidden'); fn(); }; row.appendChild(b); });
    $('storyCard').classList.remove('hidden');
  }
  function startFade(then, text) { fade = { t: 0, then, text, done: false }; clearKeys(); }

  function enter() {
    if (!built) build();
    else if (W3.builtFor !== (STORY.country || 'kr')) rebuildWorld();
    applyCountry();
    L.active = true; document.body.classList.add('life');
    setSkip(true);
  }
  function morning() {
    enter();
    L.phase = 'morning'; L.mode = 'walk'; newsSeen = false; L.parked = false; L.stage = 'out'; L.briefed = false; L.fp = false;
    STORY.ledger = []; STORY.buff = {}; if (STORY.perks.mattress) STORY.buff.fresh = true; L.carHome = true; L.fuelAM = false; L.homeMeal = false; L.order = null; if (L.sit) scene.remove(L.sit.g); L.sit = null; P.eye = 1.65; L.onRoof = false; P.fy = 0;
    VEN = venueToday();
    drawPosters();
    placeFans();
    protestLook();
    setTime(false); drawTV(true); drawSign();
    C.x = HOUSE_SPOT.x; C.z = HOUSE_SPOT.z; C.yaw = 0; C.speed = 0; C.steer = 0;
    P.x = BED.x + 1.5; P.z = BED.z + 1.4; P.fy = 0; P.lv = 0; P.swim = false; P.yaw = Math.PI / 2; P.pitch = 0.1;
    wake = { t: 0 };
    fade = { t: 1, back: true };
    SFX.init(); SFX.alarm();
    toast = { text: `☀️  ${STORY.day}일차 아침 7:00`, t: 0 };
  }
  L.goHome = function () {
    // 경기가 끝난 뒤: 밤, 경기장 주차장에서 차에 탄 채 시작
    $('result').classList.add('hidden');
    G = null;
    enter();
    L.phase = 'night'; L.mode = 'walk'; L.parked = false; L.stage = 'out'; L.fp = false; L.carHome = false; L.fuelPM = false;
    VEN = venueToday();
    setTime(true); drawTV(false); drawSign();
    placeFans();
    if (L.carAtVenue) { C.x = VEN.park.x; C.z = VEN.park.z; C.yaw = VEN.park.yaw; } else L.carHome = Math.hypot(C.x - HOUSE_SPOT.x, C.z - HOUSE_SPOT.z) < 9;
    C.speed = 0; C.steer = 0; camSnap = true; L.onRoof = false; P.fy = 0; P.lv = 0; P.swim = false;
    P.x = VEN.gate.x + VEN.out[0] * 1.5; P.z = VEN.gate.z + VEN.out[1] * 1.5; P.yaw = Math.atan2(C.x - P.x, C.z - P.z); P.pitch = 0; P.eye = 1.65; wake = null;
    fade = { t: 1, back: true };
    toast = { text: '🌙  경기 끝. 차로 가서 집으로 돌아가자', t: 0 };
  };
  L.newStory = function () {
    STORY.reset(); STORY.on = true; applyTeams('kr');
    showCard('심판 이름 정하기', '이야기 속 심판의 이름(닉네임)을 정해 주세요. 뉴스와 기사에 이 이름이 나옵니다.', [['이 이름으로 시작', () => {
      const v = (($('nickIn') || {}).value || '').trim().replace(/[<>]/g, '').slice(0, 10);
      STORY.name = v || '한결'; STORY.save(); intro();
    }]]);
    const inp = document.createElement('input'); inp.id = 'nickIn'; inp.maxLength = 10; inp.placeholder = '예: 한결'; inp.value = '';
    inp.style.cssText = 'display:block;margin:14px auto 0;padding:8px 12px;font-size:18px;width:220px;text-align:center;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#fff';
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') $('sBtns').querySelector('button').click(); });
    $('sText').appendChild(inp); setTimeout(() => inp.focus(), 50);
  };
  L.continueStory = function () { STORY.load(); STORY.on = true; applyTeams(STORY.country || 'kr'); morning(); };
  function intro() {
    showCard('심판 : 첫 출근', `오늘은 ${STORY.NAME}${josa(STORY.NAME, '이', '가')} 프로 심판으로 처음 경기를 맡는 날이다. 알람이 울린다. 일어나서 차를 타고 경기장으로 가자.\n\n집 안: WASD·방향키로 걷기, 마우스로 끌어서 둘러보기, E로 상호작용\n운전: W 가속 · S 브레이크/후진 · A·D 핸들`, [['일어나기', morning]]);
  }
  L.setOnArrive = fn => { onArrive = fn; };
  L.stop = function () { applyTeams('kr'); L.active = false; document.body.classList.remove('life'); setSkip(false); SFX.engine(0, false); $('news').classList.add('hidden'); $('storyCard').classList.add('hidden'); };
  // 경기 결과로 돈 계산. 결과 화면에 보여 줄 줄들을 돌려준다
  L.recordMatch = function (sum) {
    STORY.hunger = Math.max(0, STORY.hunger - 12); STORY.thirst = Math.max(0, STORY.thirst - 18); // 경기 내내 뛰었다
    STORY.last = sum; STORY.history.push(sum);
    const before = STORY.ledger.length;
    if (sum.caught) {
      STORY.earn('벌금 (재산 절반 몰수)', -Math.round(STORY.money / 2));
    } else {
      const NT = STORY.nation(), pay = NT.pay || 1, tag = pay > 1 ? ` (${NT.flag} ${NT.name} ×${pay})` : '';
      STORY.earn('경기 수당' + tag, 50 * pay);
      STORY.earn(`평점 ${sum.grade} 보너스` + tag, ({ S: 100, A: 60, B: 30, C: 10 }[sum.grade] || 0) * pay);
      STORY.earn('뒷돈', sum.money);
    }
    // 심판 평판 (0~100): 정확하고 공정하면 오르고, 오심·편파·뒷돈이면 떨어진다
    const r0 = STORY.rep == null ? 50 : STORY.rep;
    let dr = sum.caught ? -40 : ({ S: 8, A: 5, B: 2, C: -2 }[sum.grade] ?? -6);
    dr -= Math.min(8, sum.wrong || 0);
    if (!sum.caught && (sum.sus || 0) > 30) dr -= 5;
    if (sum.title === '찜찜한 승리') dr -= 8;
    if (sum.title === '명심판') dr += 3;
    STORY.rep = Math.max(0, Math.min(100, Math.round(r0 + dr)));
    STORY.repDelta = STORY.rep - r0;
    STORY.save();
    return STORY.ledger.slice(before);
  };
  function setSkip(on) { $('lifeSkip').classList.toggle('hidden', !on); }
  L.skip = function () {
    if (fade || !$('news').classList.contains('hidden')) return;
    L.onRoof = false; P.fy = 0; P.lv = 0; P.swim = false; if (L.sit) { scene.remove(L.sit.g); L.sit = null; P.eye = 1.65; } if (L.stage === 'subway' || L.stage === 'train') L.stage = 'out';
    if (L.stage === 'circuit') { L.stage = 'out'; C.x = CIRC_GATE.x; C.z = CIRC_GATE.z - 5; C.yaw = Math.PI; C.speed = 0; }
    if (L.phase === 'morning') {
      if (STORY.last && !newsSeen) { openNews(); return; }
      if (!L.briefed) { if (L.mode === 'car') { L.mode = 'walk'; } C.x = VEN.park.x; C.z = VEN.park.z; C.yaw = VEN.park.yaw; C.speed = 0; L.parked = true; L.carHome = false; L.stage = 'hall'; P.x = LOCKER.x + 1.8; P.z = LOCKER.z + 1; P.yaw = Math.PI / 2; locker(); return; }
      arrive();
    }
    else sleep();
  };

  // ---------- 입력 ----------
  const KEYMAP = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
  function clearKeys() { for (const k in keys) keys[k] = false; }
  addEventListener('keydown', e => {
    if (!L.active) return;
    if (!$('news').classList.contains('hidden')) { if (e.code === 'KeyE' || e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') { L.closeNews(); e.preventDefault(); } return; }
    if (!$('storyCard').classList.contains('hidden') || !$('brief').classList.contains('hidden')) return;
    keys.run = e.shiftKey;
    if (e.code === 'KeyV' && L.mode === 'car') { L.fp = !L.fp; L.fpYaw = L.fpPitch = 0; return; }
    const k = KEYMAP[e.code];
    if (k) { keys[k] = true; e.preventDefault(); return; }
    if (e.code === 'KeyE' && !fade) { const it = interactions()[0]; if (it) it.act(); }
    if (e.code === 'KeyM') toggleSound();
  });
  addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; keys.run = e.shiftKey; });
  addEventListener('blur', clearKeys);
  let drag = null;
  cv.addEventListener('mousedown', e => { if (L.active && (L.mode === 'walk' || L.fp)) { drag = [e.clientX, e.clientY]; e.preventDefault(); } });
  addEventListener('mousemove', e => {
    if (!drag) return;
    if (e.buttons === 0) { drag = null; return; }
    if (L.mode === 'car') { L.fpYaw = clamp(L.fpYaw - (e.clientX - drag[0]) * 0.005, -1.6, 1.6); L.fpPitch = clamp(L.fpPitch - (e.clientY - drag[1]) * 0.005, -0.6, 0.5); }
    else { P.yaw -= (e.clientX - drag[0]) * 0.005; P.pitch = clamp(P.pitch - (e.clientY - drag[1]) * 0.005, -1.2, 1.2); }
    drag = [e.clientX, e.clientY];
  });
  addEventListener('mouseup', () => { drag = null; });
  cv.addEventListener('touchstart', e => { const t = e.touches[0]; if (L.active && t && L.mode === 'walk') { drag = [t.clientX, t.clientY]; e.preventDefault(); } }, { passive: false });
  cv.addEventListener('touchmove', e => { const t = e.touches[0]; if (drag && t) { P.yaw -= (t.clientX - drag[0]) * 0.006; P.pitch = clamp(P.pitch - (t.clientY - drag[1]) * 0.006, -1.2, 1.2); drag = [t.clientX, t.clientY]; e.preventDefault(); } }, { passive: false });
  cv.addEventListener('touchend', () => { drag = null; });

  // ---------- 매 프레임 ----------
  function stepWalk(dt) {
    if (wake) {
      wake.t += dt;
      const k = clamp(wake.t / 2.2, 0, 1), e = k * k * (3 - 2 * k);
      P.eye = lerp(0.8, 1.65, e);
      if (k >= 1) wake = null;
      return;
    }
    if (L.sit) { stepSit(dt); return; }
    P.eye = 1.65;
    // 방향키 ←/→는 걸으면서 몸을 돌리는 데 쓰고, A/D는 옆걸음
    const f = (keys.f ? 1 : 0) - (keys.b ? 1 : 0), r = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
    if (!f && !r) return;
    const n = Math.hypot(f, r), sp = (keys.run ? 5.5 : 3.2) * STORY.speedMul() * (P.swim ? 0.45 : 1) * dt / n;
    P.x += (f * Math.sin(P.yaw) - r * Math.cos(P.yaw)) * sp;
    P.z += (f * Math.cos(P.yaw) + r * Math.sin(P.yaw)) * sp;
    if (L.onRoof) { P.x = clamp(P.x, TOWER.x0 + 0.8, TOWER.x1 - 0.8); P.z = clamp(P.z, TOWER.z0 + 0.8, TOWER.z1 - 0.8); pushOut(P, 0.3, roofBoxes); return; }
    if ((P.lv || 0) > 0) { P.x = clamp(P.x, -6.7, 6.7); P.z = clamp(P.z, -4.7, 4.7); pushOut(P, 0.3, (W3.upBoxes || [])[P.lv] || []); }
    else { pushOut(P, 0.3, walkBoxes); if (L.stage === 'out') { hitTraffic(P, 0.3); hitPeople(P, 0.3); } }
    if (L.stage === 'out' && !L.onRoof) { houseFloor(); swimCheck(); }
  }
  // 수영장: 들어가면 물에 잠겨 천천히 헤엄친다
  function swimCheck() {
    const Pl = W3.pool, inP = Pl && (P.lv || 0) === 0 && P.x > Pl.x0 && P.x < Pl.x1 && P.z > Pl.z0 && P.z < Pl.z1;
    if (inP && !P.swim) { P.swim = true; SFX.door(); if (!STORY.buff.swim) { STORY.buff.swim = true; toast = { text: '🏊 첨벙! 시원하다 · 오늘 이동 속도 ×1.05', t: 0 }; } else toast = { text: '🏊 수영 중… 가장자리로 나가면 물 밖으로', t: 0 }; }
    if (!inP && P.swim) { P.swim = false; P.fy = 0; }
    if (P.swim) P.fy = -1.38;
  }
  function stepCar(dt) {
    const thr = (keys.f ? 1 : 0) - (keys.b ? 1 : 0), st = (keys.l ? 1 : 0) - (keys.r ? 1 : 0);
    const want = st * 0.36 * (1 - Math.min(0.6, Math.abs(C.speed) / 45));
    C.steer = lerp(C.steer, want, 1 - Math.exp(-dt * (st ? 2.6 : 4.5)));
    const CS = CARS[STORY.car || 0];
    if (thr > 0) C.speed += (C.speed < 0 ? 20 : CS.acc) * dt;
    else if (thr < 0) C.speed -= (C.speed > 0 ? 20 : 6) * dt;
    else C.speed -= Math.sign(C.speed) * Math.min(Math.abs(C.speed), (1.5 + Math.abs(C.speed) * 0.12) * dt);
    const off = L.stage === 'circuit' ? !!L.circ && Math.abs(L.circ.d) > CIRC.half + 1.4 : roadEdge(C.x, C.z) > 2.5 && !inLot(C.x, C.z) && Math.hypot(C.x - HOUSE_SPOT.x, C.z - HOUSE_SPOT.z) > 10;
    const vmax = off ? CS.off : CS.vmax;
    if (C.speed > vmax) C.speed = lerp(C.speed, vmax, 1 - Math.exp(-dt * 3));
    C.speed = Math.max(-7, C.speed);
    C.yaw += C.speed * Math.tan(C.steer) / 2.6 * dt;
    C.x += Math.sin(C.yaw) * C.speed * dt; C.z += Math.cos(C.yaw) * C.speed * dt;
    if (pushCar()) {
      const sp = Math.abs(C.speed);
      if (sp > 6) { SFX.door(); }
      if (sp > 8 && !(crashCD > 0)) { const cost = Math.round(sp * 1.5 * (STORY.perks.cam ? 0.5 : 1)); STORY.earn('사고 수리비', -cost); toast = { text: `💥 쾅! 수리비 -${cost}만원`, t: 0.4 }; crashCD = 1.2; }
      C.speed *= -0.25;
    }
    crashCD -= dt;
    SFX.engine(Math.min(1, Math.abs(C.speed) / CS.vmax) * (CS.kind === 'ev' ? 0.4 : 1), true);
  }
  let crashCD = 0;
  // 차는 앞뒤 작은 원 두 개로 부딪힘을 본다 (예전 큰 원 하나보다 차 모양에 가깝다)
  function pushCar() {
    const fx = Math.sin(C.yaw), fz = Math.cos(C.yaw);
    let hit = false;
    for (const k of [1.25, -1.25]) {
      const o = { x: C.x + fx * k, z: C.z + fz * k }, ox = o.x, oz = o.z;
      if (pushOut(o, 0.95, carBoxes) | hitTraffic(o, 0.95)) { hit = true; C.x += o.x - ox; C.z += o.z - oz; }
    }
    return hit;
  }
  let camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  function updateCam(dt) {
    if (L.mode === 'walk') {
      const cp = Math.cos(P.pitch);
      const ey = (P.fy || 0) + P.eye;
      cam.position.set(P.x, ey, P.z);
      cam.lookAt(P.x + Math.sin(P.yaw) * cp, ey + Math.sin(P.pitch), P.z + Math.cos(P.yaw) * cp);
      cam.fov = 70;
    } else if (L.fp) {
      // 운전석 (왼쪽 자리) 눈높이
      const cy = Math.cos(C.yaw), sy = Math.sin(C.yaw), lx = 0.42, ly = CARS[STORY.car || 0].eye, lz = -0.05;
      const ex = C.x + lx * cy + lz * sy, ez = C.z - lx * sy + lz * cy;
      const yaw = C.yaw + L.fpYaw, cp = Math.cos(L.fpPitch);
      cam.position.set(ex, ly, ez);
      cam.lookAt(ex + Math.sin(yaw) * cp, ly + Math.sin(L.fpPitch) - 0.2, ez + Math.cos(yaw) * cp);
      cam.fov = 72;
      camSnap = true;
    } else {
      const fx = Math.sin(C.yaw), fz = Math.cos(C.yaw);
      // 카메라가 집(2·3층, 차고) 벽 속으로 들어가지 않게 거리를 줄인다
      let cd = 8.5;
      const inHouse = (x, z) => x > -7.8 && x < (STORY.tier() >= 2 ? 14 : 7.8) && z > -5.8 && z < 5.8;
      while (cd > 2.5 && inHouse(C.x - fx * cd, C.z - fz * cd)) cd -= 0.5;
      const want = new THREE.Vector3(C.x - fx * cd, cd < 8.5 ? 2.6 : 3.4, C.z - fz * cd), look = new THREE.Vector3(C.x + fx * 6, 1.2, C.z + fz * 6);
      if (camSnap) { camPos.copy(want); camLook.copy(look); camSnap = false; }
      camPos.lerp(want, 1 - Math.exp(-dt * 5)); camLook.lerp(look, 1 - Math.exp(-dt * 8));
      cam.position.copy(camPos); cam.lookAt(camLook);
      cam.fov = 62 + Math.min(12, Math.abs(C.speed) * 0.35);
    }
    cam.updateProjectionMatrix();
  }

  L.render = function (ctx, w, h, now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000 || 0)); lastNow = now;
    if (V3.lost) { wasLost = true; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.font = '16px sans-serif'; ctx.fillText('화면을 다시 불러오는 중…', 20, 30); return; }
    if (wasLost) { wasLost = false; const ph = L.phase, md = L.mode, night = L.night; build(); setTime(night); drawTV(!night); drawSign(); L.phase = ph; L.mode = md; }
    const blocked = fade && !fade.back || !$('news').classList.contains('hidden') || !$('storyCard').classList.contains('hidden');
    if (!blocked) { if (L.mode === 'walk') stepWalk(dt); else stepCar(dt); stepNeeds(dt); if (L.stage === 'circuit') stepCircuit(dt); }
    W3.sky.position.set(L.stage === 'circuit' ? CX : 220, 0, L.stage === 'circuit' ? CZ : 150);
    for (const l of W3.circLights) l.intensity = L.stage === 'circuit' && L.night ? 1.6 : 0;
    stepMetro(blocked ? 0 : dt);
    if (L.mode === 'walk') SFX.engine(0, false);
    carMesh.position.set(C.x, 0, C.z); carMesh.rotation.y = C.yaw;
    W3.dash.visible = L.mode === 'car' && !!L.fp; W3.wheel.rotation.z = -C.steer * 2.2;
    // 운전석 시점에서는 바깥 차체를 숨긴다 (차체가 계기판·손을 가리지 않게). 보닛은 dash 안의 따로 만든 판이 보여 준다
    if (carMesh) for (const ch of carMesh.children) if (ch !== W3.dash) ch.visible = !W3.dash.visible;
    if (W3.dash.visible && W3.gauge) drawGauge();
    if (!drag && L.fp) { L.fpYaw *= 1 - Math.min(1, dt * 1.5); L.fpPitch *= 1 - Math.min(1, dt * 1.5); }
    stepTraffic(blocked ? 0 : dt, now / 1000);
    stepPeople(blocked ? 0 : dt, L.mode === 'walk' ? P.x : C.x, L.mode === 'walk' ? P.z : C.z);
    const ob = objective();
    marker.visible = !!ob.ring; if (ob.ring) { marker.position.x = ob.at[0]; marker.position.z = ob.at[2]; marker.material.opacity = 0.55 + Math.sin(now / 250) * 0.25; }
    const renderer = V3.gl();
    cam.aspect = w / h; updateCam(dt);
    renderer.render(scene, cam);
    hud(ctx, w, h, dt, ob, now);
  };

  // ---------- 화면 글씨 ----------
  function hud(ctx, w, h, dt, ob, now) {
    ctx.clearRect(0, 0, w, h);
    const sp = SPORTS[STORY.sportOf(STORY.day)];
    // 왼쪽 위: 날짜, 일정, 할 일
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(13,17,23,.72)'; roundRect(ctx, 12, 12, 460, 100, 10); ctx.fill();
    const bar = (x, label, v, col) => { ctx.fillStyle = '#e6edf3'; ctx.font = '12px sans-serif'; ctx.fillText(label, x, 88); ctx.fillStyle = '#30363d'; ctx.fillRect(x + 62, 89, 110, 9); ctx.fillStyle = v < 15 ? '#f85149' : v < 30 ? '#f59e0b' : col; ctx.fillRect(x + 62, 89, 110 * v / 100, 9); };
    ctx.textBaseline = 'top'; bar(24, '🍚 배부름', STORY.hunger, '#7ee787'); bar(244, '💧 수분', STORY.thirst, '#58a6ff');
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 15px sans-serif'; ctx.textBaseline = 'top';
    ctx.fillText(`${STORY.nation().flag} 📅 ${STORY.day}일차 · ${L.phase === 'night' ? '밤' : '아침'}   💰 재산 ${fmtMoney(STORY.money)}${STORY.savings ? ` · 🏦 ${fmtMoney(STORY.savings)}` : ''}`, 24, 22);
    ctx.fillStyle = '#e6edf3'; ctx.font = '13px sans-serif';
    ctx.fillText(L.phase === 'night' ? `오늘 경기 끝 · ${STORY.last ? STORY.last.title : ''}` : `오늘 경기: ${sp.icon} ${sp.name} · ${STORY.VENUE[sp.id]} · ⭐ 평판 ${STORY.rep == null ? 50 : STORY.rep}`, 24, 44);
    ctx.fillStyle = '#7ee787'; ctx.font = 'bold 13px sans-serif'; ctx.fillText('▶ ' + ob.text, 24, 66);
    // 목표 표시
    const v = new THREE.Vector3(ob.at[0], ob.at[1], ob.at[2]).project(cam);
    const dist = L.mode === 'walk' ? Math.hypot(ob.at[0] - P.x, ob.at[2] - P.z) : Math.hypot(ob.at[0] - C.x, ob.at[2] - C.z);
    let sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
    const behind = v.z > 1;
    if (behind) { sx = w - sx; sy = h - sy; }
    const inView = !behind && sx > 30 && sx < w - 30 && sy > 30 && sy < h - 30;
    if (!inView) { const cx = w / 2, cy = h / 2, a = Math.atan2(sy - cy, sx - cx), r = Math.min(w, h) * 0.42; sx = cx + Math.cos(a) * r; sy = cy + Math.sin(a) * r; }
    ctx.translate(sx, sy);
    ctx.fillStyle = '#facc15'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(8, 0); ctx.lineTo(0, 10); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 3; const dl = `${Math.round(dist)}m`; ctx.strokeText(dl, 0, 13); ctx.fillText(dl, 0, 13);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 상호작용 안내
    const it = interactions()[0];
    if (it && !fade) {
      ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(it.label).width + 36;
      ctx.fillStyle = 'rgba(13,17,23,.8)'; roundRect(ctx, w / 2 - tw / 2, h * 0.68 - 20, tw, 40, 10); ctx.fill();
      ctx.fillStyle = '#facc15'; ctx.fillText(it.label, w / 2, h * 0.68);
    }
    // 운전: 속도계와 작은 지도
    if (L.mode === 'car') {
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(13,17,23,.7)'; roundRect(ctx, w / 2 - 60, h - 70, 120, 56, 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 28px monospace'; ctx.fillText(String(Math.round(Math.abs(C.speed) * 3.6)), w / 2, h - 36);
      ctx.font = '11px sans-serif'; ctx.fillStyle = '#8b949e'; ctx.fillText('km/h', w / 2, h - 20);
      if (L.stage === 'circuit') { circuitMap(ctx, w, h); drawCircuitHud(ctx, w); } else miniMap(ctx, w, h);
    }
    // 조작 안내
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.font = '12px sans-serif';
    const help = L.mode === 'walk' ? 'WASD·방향키 걷기 (Shift 달리기) · 마우스 끌어서 둘러보기 · E 상호작용' : 'W 가속 · S 브레이크/후진 · A·D 핸들 · V 운전석 시점' + (L.fp ? ' (마우스 끌어서 고개 돌리기)' : '') + ' · E 내리기';
    const hw = ctx.measureText(help).width;
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(8, h - 28, hw + 16, 20); ctx.fillStyle = '#e6edf3'; ctx.fillText(help, 16, h - 12);
    // 잠깐 뜨는 자막
    if (toast) {
      toast.t += dt;
      const a = toast.t < 0.4 ? toast.t / 0.4 : toast.t > 2.6 ? Math.max(0, (3.2 - toast.t) / 0.6) : 1;
      ctx.globalAlpha = a; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, h * 0.22 - 30, w, 60); ctx.fillStyle = '#fff'; ctx.fillText(toast.text, w / 2, h * 0.22);
      ctx.globalAlpha = 1;
      if (toast.t > 3.2) toast = null;
    }
    // 화면 어둡게 했다가 밝히기
    if (fade) {
      if (fade.back) { fade.t -= dt / 1.2; if (fade.t <= 0) fade = null; }
      else { fade.t += dt / 1.0; if (fade.t >= 1 && !fade.done) { fade.t = 1; fade.done = true; const fn = fade.then; setTimeout(() => { if (fade && fade.done) fade = null; fn(); }, fade.text ? 900 : 100); } }
      if (fade) {
        ctx.globalAlpha = clamp(fade.t, 0, 1); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
        if (fade.text) { ctx.fillStyle = '#fff'; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(fade.text, w / 2, h / 2); }
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
  }
  function miniMap(ctx, w, h) {
    const S = 190, x0 = w - S - 14, y0 = h - S - 14, minX = -140, maxX = 590, minZ = -140, maxZ = 340;
    const k = S / Math.max(maxX - minX, maxZ - minZ);
    const mx = x => x0 + (x - minX) * k, mz = z => y0 + (z - minZ) * k + (S - (maxZ - minZ) * k) / 2;
    ctx.fillStyle = 'rgba(13,17,23,.75)'; roundRect(ctx, x0 - 6, y0 - 6, S + 12, S + 12, 10); ctx.fill();
    ctx.strokeStyle = '#9ca3af';
    for (const rd of ROADS) {
      ctx.lineWidth = rd.lanes.length > 1 ? 3 : 1.6; ctx.beginPath();
      rd.pts.forEach((p, i) => { if (i % 4 && i !== rd.pts.length - 1) return; if (!i) ctx.moveTo(mx(p.x), mz(p.z)); else ctx.lineTo(mx(p.x), mz(p.z)); });
      ctx.stroke();
    }
    ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
    for (const id in SHOPS) { const S2 = SHOPS[id]; ctx.fillText(S2.icon, mx((S2.x0 + S2.x1) / 2), mz((S2.z0 + S2.z1) / 2) + 4); }
    ctx.fillStyle = '#60a5fa'; ctx.beginPath(); ctx.arc(mx(0), mz(0), 5, 0, Math.PI * 2); ctx.fill();
    for (const id in VENUES) {
      const V = VENUES[id], today = V === VEN;
      ctx.fillStyle = today ? '#f97316' : '#6b7280'; ctx.beginPath();
      if (V.r) ctx.arc(mx(V.x), mz(V.z), Math.max(3, V.r * k), 0, Math.PI * 2); else ctx.rect(mx(V.x - V.w / 2), mz(V.z - V.d / 2), Math.max(4, V.w * k), Math.max(4, V.d * k));
      ctx.fill();
      ctx.font = today ? 'bold 11px sans-serif' : '10px sans-serif'; ctx.fillStyle = today ? '#fff' : '#9ca3af'; ctx.textAlign = 'center'; ctx.fillText(SPORTS[id].icon, mx(V.x), mz(V.z) + 4);
    }
    ctx.font = '10px sans-serif'; ctx.fillStyle = '#e6edf3'; ctx.textAlign = 'center'; ctx.fillText('집', mx(0), mz(0) - 8);
    ctx.save(); ctx.translate(mx(C.x), mz(C.z)); ctx.rotate(-C.yaw + Math.PI);
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  L._debug = { P, C, keys, objective, interactions, arrive, getOut, sleep, TR, ROADS, SHOPS, openShop, W3, VENUES, park, STATIONS, TOWER, walkBoxes, carBoxes, CIRC, roadAt, homeLook, appsLook, protestLook, openFridge, buildCar, updateCam: (d) => updateCam(d) };
  return L;
})();
