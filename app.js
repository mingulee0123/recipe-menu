// 이번 주 재료비 내린 메뉴 — 화면 계산
// data/week.json(계산 스크립트 menu_cost_draft.mjs가 만든 이번 주 결과)을 읽어,
// 체크한 조건으로 메뉴를 거르고 메인 1개 + 반찬 2개, 장보기 목록을 만든다. 조건은 브라우저(localStorage)에만 저장한다.
const KEY = 'recipe-agent-options-v1';
const $ = (id) => document.getElementById(id);
const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const pct = (n) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (s) => { const d = s.replace(/-/g, ''); return `${+d.slice(4, 6)}/${+d.slice(6, 8)}`; };

let W = null;
let picks = { main: null, sides: [] };

// ── 조건 저장·불러오기 (저장이 막힌 브라우저에서도 화면은 그대로 동작) ──
function readOptions() {
  return {
    diet: [...document.querySelectorAll('input[name="diet"]:checked')].map((x) => x.value),
    allergy: [...document.querySelectorAll('input[name="allergy"]:checked')].map((x) => x.value),
    other: $('other').value.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean),
  };
}
function saveOptions(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* 저장 못 해도 계속 */ } }
function loadOptions() {
  let o = null; try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { o = null; }
  if (!o) return;
  for (const x of document.querySelectorAll('input[name="diet"],input[name="allergy"]')) x.checked = (o[x.name] || []).includes(x.value);
  $('other').value = (o.other || []).join(', ');
}

// ── 메뉴 거르기 ──
function blockedTags(o) {
  const t = new Set(o.allergy);
  if (o.diet.includes('vegetarian')) { t.add('meat'); t.add('fish'); }
  if (o.diet.includes('nomeat')) t.add('meat');
  if (o.diet.includes('noseafood')) t.add('fish');
  return t;
}
function whyExcluded(menu, o, tags) {
  for (const it of menu.items) {
    const hit = (W.tags[it.name] || []).find((t) => tags.has(t));
    if (hit) return it.name;
    if (o.other.some((w) => it.name.includes(w))) return it.name;
  }
  return null;
}
// 메뉴 재료 이름 → 가격 표 이름 (예: 돼지앞다리살 → 돼지 앞다리살, 계란 → 계란(XL 10구))
const dropOf = (name) => { const n = (W.alias && W.alias[name]) || name; return W.ingredients.find((x) => x.name === n); };

// ── 장보기: 고른 메뉴 재료를 합쳐 파는 단위로 올림 (lib/cart.mjs와 같은 규칙) ──
function buildCart(menus) {
  const need = {};
  for (const m of menus) for (const it of m.items) if (it.kind !== 'B') need[it.name] = (need[it.name] || 0) + it.g;
  const rows = [], missing = [];
  for (const [name, g] of Object.entries(need)) {
    const u = W.units[name];
    if (!u || !(u.grams > 0) || !(u.price > 0)) { missing.push(name); continue; }
    const buy = Math.max(1, Math.ceil(g / u.grams - 1e-9));
    rows.push({ label: u.label, buy, cost: buy * u.price, needG: Math.round(g), leftG: Math.round(buy * u.grams - g) });
  }
  rows.sort((a, b) => b.cost - a.cost);
  return { rows, missing, total: rows.reduce((s, r) => s + r.cost, 0) };
}

// ── 그리기 ──
function renderIngredients(tags, o) {
  const rows = W.ingredients.filter((x) => x.change < 0 && !(W.tags[x.name] || []).some((t) => tags.has(t)) && !o.other.some((w) => x.name.includes(w)));
  $('ingTable').innerHTML = `<tr><th>재료</th><th>단위</th><th class="num">지난주</th><th class="num">이번 주</th><th class="num">변화</th><th>출처</th></tr>` +
    (rows.length ? rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.unit)}</td><td class="num">${won(x.last)}</td><td class="num">${won(x.now)}</td><td class="num down">${pct(x.change)}</td><td>${x.source}</td></tr>`).join('')
      : '<tr><td colspan="6">이번 주에 값이 내린 재료가 없습니다.</td></tr>');
}
function card(m, type) {
  const downs = m.items.filter((i) => i.kind !== 'B').map((i) => ({ i, d: dropOf(i.name) })).filter((x) => x.d && x.d.change < 0).sort((a, b) => a.d.change - b.d.change).slice(0, 2).map((x) => x.i.name.replace(/\(.*\)/, ''));
  return `<button class="pick" data-menu="${esc(m.name)}" aria-expanded="false"><span class="badge ${type === '반찬' ? 'side' : ''}">${type}</span>
    <p class="name">${esc(m.name)}${m.mine ? ' <span class="hint">(내 레시피)</span>' : ''}</p><p class="pct">${pct(m.change)}</p><p class="why">${downs.length ? `${downs.join('·')} 값이 내림` : '여러 재료가 조금씩 내림'}</p></button>`;
}
function renderPicks() {
  const list = [picks.main && { m: picks.main, t: '메인' }, ...picks.sides.map((m) => ({ m, t: '반찬' }))].filter(Boolean);
  $('picks').innerHTML = list.length ? list.map((x) => card(x.m, x.t)).join('') : '<p>조건에 맞으면서 재료비가 내린 메뉴가 없습니다. 조건을 줄여 보세요.</p>';
  $('detail').innerHTML = '';
  for (const b of document.querySelectorAll('.pick')) b.addEventListener('click', () => showDetail(b));
  const cart = buildCart(list.map((x) => x.m));
  $('cartTotal').textContent = list.length ? `합계 ${won(cart.total)}` : '';
  $('cartTable').innerHTML = `<tr><th>살 것</th><th class="num">수량</th><th class="num">금액</th><th class="num">필요한 양</th><th class="num">남는 양</th></tr>` +
    cart.rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${r.buy}</td><td class="num">${won(r.cost)}</td><td class="num">${r.needG}g</td><td class="num">${r.leftG}g</td></tr>`).join('') +
    (cart.missing.length ? `<tr><td colspan="5" class="hint">가격 자료가 없어 빠진 재료: ${cart.missing.map(esc).join(', ')}</td></tr>` : '');
}
function showDetail(btn) {
  const open = btn.getAttribute('aria-expanded') === 'true';
  for (const b of document.querySelectorAll('.pick')) b.setAttribute('aria-expanded', 'false');
  if (open) { $('detail').innerHTML = ''; return; }
  btn.setAttribute('aria-expanded', 'true');
  const m = W.menus.find((x) => x.name === btn.dataset.menu);
  const rows = m.items.map((i) => {
    const d = i.kind === 'B' ? null : dropOf(i.name);
    const kind = i.kind === 'B' ? '기본 양념(재료비 제외)' : i.kind === 'K' ? '신선식품' : i.kind === 'X' ? '가격 자료 없음' : '공산품';
    return `<tr><td>${esc(i.name)}</td><td class="num">${i.g}g</td><td>${kind}</td><td class="num">${d ? `<span class="${d.change < 0 ? 'down' : 'up'}">${pct(d.change)}</span>` : '-'}</td></tr>`;
  }).join('');
  const src = m.mine ? '분량: 내 레시피' : m.items.some((i) => /공공/.test(i.src)) ? `재료 비율: 공공 레시피 ${esc(m.recipe)}` : '분량: 직접 작성(1인분)';
  $('detail').innerHTML = `<div class="box"><h3>${esc(m.name)} 1인분 재료</h3>
    <p class="hint">1인분 재료비 ${won(m.before)} → ${won(m.after)} (${pct(m.change)}) · ${src}</p>
    <div class="scroll"><table><tr><th>재료</th><th class="num">양</th><th>구분</th><th class="num">재료 가격 변화</th></tr>${rows}</table></div>${cookHtml(m.cook)}</div>`;
}
// 조리 과정: 공공 레시피면 원래 인분 기준이라 우리 재료와 다를 수 있음을 함께 알린다
function cookHtml(c) {
  if (!c || !c.steps?.length) return '<h3 class="cook">조리 과정</h3><p class="hint">아직 조리 과정이 없습니다.</p>';
  const extra = c.extra?.length ? `<p class="hint">이 레시피에는 위 재료 목록에 없는 재료도 나옵니다: ${c.extra.map(esc).join(', ')}. 없으면 빼고 만들어도 됩니다.</p>` : '';
  return `<h3 class="cook">조리 과정 <span class="hint">${c.min ? `약 ${c.min}분 · ` : ''}${esc(c.src)}</span></h3>${extra}<ol class="steps">${c.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
}
function renderRanks(pool) {
  const li = (m) => `<li><button data-swap="${esc(m.name)}">${esc(m.name)}</button> <span class="${m.change < 0 ? 'down' : 'up'}">${pct(m.change)}</span></li>`;
  $('rankMain').innerHTML = pool.filter((m) => m.type === '메인').map(li).join('');
  $('rankSide').innerHTML = pool.filter((m) => m.type === '반찬').map(li).join('');
  for (const b of document.querySelectorAll('[data-swap]')) b.addEventListener('click', () => {
    const m = W.menus.find((x) => x.name === b.dataset.swap);
    if (m.type === '메인') picks.main = m;
    else if (!picks.sides.includes(m)) picks.sides = [m, ...picks.sides].slice(0, 2);
    renderPicks();
    $('t2').scrollIntoView({ behavior: 'smooth' });
  });
}

// 주재료 = 기본 양념을 뺀 재료 중 가장 무거운 것. 반찬은 메인과, 그리고 서로 주재료가 겹치지 않게 고른다
const mainIngredient = (m) => [...m.items].filter((i) => i.kind !== 'B').sort((a, b) => b.g - a.g)[0]?.name;
function pickMenus(pool) {
  const main = pool.find((m) => m.type === '메인' && m.change < 0) || null;
  const used = new Set(main ? [mainIngredient(main)] : []);
  const sides = [];
  for (const m of pool.filter((x) => x.type === '반찬' && x.change < 0)) {
    if (sides.length === 2) break;
    const k = mainIngredient(m);
    if (used.has(k)) continue;
    used.add(k); sides.push(m);
  }
  return { main, sides };
}

function run() {
  const o = readOptions(); saveOptions(o);
  const tags = blockedTags(o);
  const ranked = W.menus.filter((m) => m.ranked && m.change != null).sort((a, b) => a.change - b.change);
  const pool = ranked.filter((m) => !whyExcluded(m, o, tags));
  const out = ranked.length - pool.length;
  $('excludedNote').textContent = out ? `고른 조건 때문에 ${out}개 메뉴를 뺐습니다.` : '';
  picks = pickMenus(pool);
  renderIngredients(tags, o);
  renderPicks();
  renderRanks(pool);
  $('result').hidden = false;
  $('t1').scrollIntoView({ behavior: 'smooth' });
}

async function start() {
  loadOptions();
  try {
    W = await (await fetch('data/week.json', { cache: 'no-store' })).json();
  } catch (e) {
    $('period').textContent = '가격 자료를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.';
    return;
  }
  myApply(W); // 이 브라우저에 저장된 내 레시피를 합친다(my.js)
  $('menuCount').textContent = W.menus.length;
  const [a, b] = W.fresh.thisWeek.split('~'), [c, d] = W.fresh.lastWeek.split('~');
  $('period').textContent = `신선식품 ${day(a)}~${day(b)} vs ${day(c)}~${day(d)} (KAMIS 주간 평균) · 공산품 ${day(W.goods.last)} vs ${day(W.goods.prev)} 조사 (참가격)`;
  $('run').addEventListener('click', run);
}
start();
