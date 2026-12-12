// 내 레시피 — 사용자가 추가하거나 고친 레시피를 이 브라우저(localStorage)에만 저장한다.
// 재료비는 week.json의 prices(1g당 지난주·이번 주 가격)로 계산하며, 계산 규칙은 menu_cost_draft.mjs와 같다.
const MY_KEY = 'recipe-agent-my-v1';
const MY_LIMIT = { name: 30, items: 30, steps: 20, step: 300, g: 3000 };

// 저장된 값이나 불러온 파일을 믿지 않고 모양과 길이를 다시 맞춘다
function myClean(m) {
  if (!m || typeof m !== 'object') return null;
  const name = String(m.name || '').trim().slice(0, MY_LIMIT.name);
  if (!name) return null;
  const items = (Array.isArray(m.items) ? m.items : []).slice(0, MY_LIMIT.items).map((i) => ({
    name: String(i?.name || '').trim().slice(0, MY_LIMIT.name),
    g: Math.min(MY_LIMIT.g, Math.max(0, Math.round(Number(i?.g) || 0))),
    kind: i?.kind === 'B' ? 'B' : 'I',
  })).filter((i) => i.name && i.g > 0);
  if (!items.length) return null;
  const steps = (Array.isArray(m.cook?.steps) ? m.cook.steps : []).map((s) => String(s).trim().slice(0, MY_LIMIT.step)).filter(Boolean).slice(0, MY_LIMIT.steps);
  const min = Math.min(240, Math.max(0, Math.round(Number(m.cook?.min) || 0))) || null;
  return { name, type: m.type === '반찬' ? '반찬' : '메인', items, cook: { min, steps } };
}
function myLoad() {
  let o = null; try { o = JSON.parse(localStorage.getItem(MY_KEY) || 'null'); } catch (e) { o = null; }
  const added = (Array.isArray(o?.added) ? o.added : []).map(myClean).filter(Boolean);
  const edited = {};
  for (const [k, v] of Object.entries(o?.edited && typeof o.edited === 'object' ? o.edited : {})) { const c = myClean({ ...v, name: k }); if (c) edited[c.name] = c; }
  return { added, edited };
}
function mySave(d) { try { localStorage.setItem(MY_KEY, JSON.stringify(d)); return true; } catch (e) { return false; } }

// 메뉴 재료 이름 → 가격 표 이름 (별칭 포함)
function myPriceKey(W, name) { if (W.prices?.[name]) return name; const a = W.alias?.[name]; return a && W.prices?.[a] ? a : null; }

// 1인분 재료비: 기본 양념(B)은 빼고, 가격 없는 재료가 무게로 20% 이상이면 순위에서 뺀다
function myCost(W, m) {
  let b = 0, a = 0, gAll = 0, gMiss = 0; const missing = [];
  for (const it of m.items) {
    if (it.kind === 'B') continue;
    gAll += it.g;
    const k = myPriceKey(W, it.name);
    if (k) { b += W.prices[k].prev * it.g; a += W.prices[k].now * it.g; } else { gMiss += it.g; missing.push(`${it.name} ${it.g}g`); }
  }
  const share = gAll ? gMiss / gAll : 1;
  return { before: Math.round(b), after: Math.round(a), change: b ? +(((a - b) / b) * 100).toFixed(1) : null, ranked: b > 0 && share < 0.2, missing };
}

// 가격 표에 없는 재료 이름도 제외 조건(알레르기 등)에 걸리도록 이름으로 태그를 짐작한다
const MY_TAG = [[/돼지|삼겹|목살|앞다리|햄|스팸|베이컨|소시지/, ['meat', 'pork']], [/소고기|쇠고기|양지|설도|차돌/, ['meat', 'beef']], [/닭|치킨/, ['meat', 'chicken']],
  [/고등어/, ['fish', 'mackerel']], [/새우/, ['fish', 'shrimp']], [/오징어/, ['fish', 'squid']], [/조개|바지락|굴|홍합/, ['fish', 'shellfish']], [/참치|멸치|어묵|생선|게맛살|연어/, ['fish']],
  [/계란|달걀|마요/, ['egg']], [/우유|치즈|버터|크림/, ['milk']], [/밀가루|면|빵|라면|만두|부침가루|튀김가루/, ['wheat']], [/두부|콩|된장|간장/, ['soy']], [/토마토|케첩/, ['tomato']]];
function myTags(W, name) {
  if (W.tags[name]) return W.tags[name];
  const t = new Set(); for (const [re, ts] of MY_TAG) if (re.test(name)) ts.forEach((x) => t.add(x));
  return [...t];
}

// week.json의 메뉴에 내 레시피를 합친다. 고친 메뉴는 원래 것을 대신하고, 새 메뉴는 뒤에 붙는다. 원래 목록은 W.base에 남긴다
function myApply(W) {
  if (!W.base) W.base = W.menus;
  const d = myLoad();
  const make = (m, how) => {
    const items = m.items.map((i) => {
      const k = i.kind === 'B' ? null : myPriceKey(W, i.name);
      W.tags[i.name] = myTags(W, i.name);
      return { name: i.name, g: i.g, kind: i.kind === 'B' ? 'B' : k ? W.prices[k].kind : 'X', src: '내 레시피' };
    });
    const mm = { name: m.name, type: m.type, group: '내 레시피', recipe: null, items, mine: how };
    return { ...mm, ...myCost(W, mm), cook: { src: how === 'edited' ? '내가 고친 레시피 · 이 브라우저에만 저장' : '내 레시피 · 이 브라우저에만 저장', min: m.cook.min, steps: m.cook.steps, extra: [] } };
  };
  W.menus = [...W.base.map((m) => (d.edited[m.name] ? make(d.edited[m.name], 'edited') : m)),
    ...d.added.filter((m) => !W.base.some((x) => x.name === m.name)).map((m) => make(m, 'added'))];
  return d;
}
