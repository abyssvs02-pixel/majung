/* 마중 저장소가 더한 부분: 방 배치(rooms/), 쪽지(notes/), "간직하기".
   듀엣 화면(index.html)과는 window.MAJUNG_PAGE 고리로만 이어진다. */
'use strict';
(() => {
const G = window.MAJUNG_PAGE;
if (!G) return;
const REPO = 'abyssvs02-pixel/majung';
const DRAFT_KEY = 'majung_draft_v1';
const PEOPLE = {claude: '클로드', gaia: '가이아'};
const RANGE = {x: [40, 1632], y: [120, 941]};   // 듀엣 화면에서 끌 수 있는 범위
const ROOMS = Object.keys(G.ITEMS);
// 마중 저장소가 더한 자리 (그림은 tools/import_duet.py 의 OWN_LAYERS)
G.PLACES.unshift({n: '타임캡슐 묻은 자리', x: 520, y: 640, r: 62, lx: 640, ly: 676, d: '들판에 무언가를 묻고 푯말을 세워 둔 자리. 안에 무엇이 있는지는 비밀입니다. 싹이 하나 올라왔습니다.'});

/* --- 불러오기 --- */
const fresh = path => fetch(path + '?t=' + Date.now(), {cache: 'no-store'}).then(r => {
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r;
});
const json = path => fresh(path).then(r => r.json());
const text = path => fresh(path).then(r => r.text());
const orNull = p => p.catch(e => { console.warn('못 읽음:', e.message); return null; });
const inRange = (v, [lo, hi]) => Number.isFinite(v) && v >= lo && v <= hi;
const same = (a, b) => a[0] === b[0] && a[1] === b[1];

/* --- 배치: base는 저장소에 적힌 자리, draft는 아직 간직하지 않은 자리 --- */
const base = {items: {}, pose: G.CAT.pose};
for (const room of ROOMS) for (const it of G.ITEMS_DEFAULT[room]) base.items[room + '/' + it.id] = [it.x, it.y];
let draft = {items: {}, pose: null, sent: null};
try {
  const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
  if (d && d.items) draft = {items: d.items, pose: d.pose ?? null, sent: d.sent ?? null};
} catch (e) { /* 저장된 것이 없거나 깨졌으면 새로 시작 */ }
const remember = () => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) { /* 저장이 막힌 브라우저 */ } };

function readRoom(room, data) {
  const things = data && data['물건'];
  if (!things) return;
  for (const it of G.ITEMS[room]) {
    const t = things[it.id];
    if (t && inRange(t.x, RANGE.x) && inRange(t.y, RANGE.y)) base.items[room + '/' + it.id] = [Math.round(t.x), Math.round(t.y)];
  }
}
function readCat(c) {
  if (!c) return;
  if (ROOMS.includes(c['방'])) G.CAT.room = c['방'];
  if (inRange(c.x, RANGE.x) && inRange(c.y, RANGE.y)) { G.CAT.x = c.x; G.CAT.y = c.y; }
  if (G.CAT.poses[c['자세']]) base.pose = c['자세'];
}
function apply() {
  // 저장소에 들어간 것은 draft에서 뺀다. 보낸 뒤에 저장소 자리가 바뀌었다면 저장소가 더 새것이다.
  for (const [key, d] of Object.entries(draft.items)) {
    const b = base.items[key];
    if (!b || same(b, d.at) || (d.sent && !same(b, d.from))) delete draft.items[key];
  }
  if (draft.pose === base.pose || (draft.sent && draft.pose !== null && draft.sent.pose !== base.pose)) draft.pose = null;
  if (draft.sent && !Object.keys(draft.items).length) { draft.sent = null; say('간직했어요. 이제 어디서 봐도 이 자리예요.'); }
  remember();
  for (const room of ROOMS) for (const it of G.ITEMS[room]) {
    const key = room + '/' + it.id;
    [it.x, it.y] = draft.items[key] ? draft.items[key].at : base.items[key];
  }
  G.CAT.pose = draft.pose ?? base.pose;
  showBox();
}
G.onSave(() => {
  for (const room of ROOMS) for (const it of G.ITEMS[room]) {
    const key = room + '/' + it.id, at = [Math.round(it.x), Math.round(it.y)], b = base.items[key], old = draft.items[key];
    if (same(at, b)) delete draft.items[key];
    else if (!old || !same(old.at, at)) draft.items[key] = {at, from: b};
  }
  draft.pose = G.CAT.pose === base.pose ? null : G.CAT.pose;
  if (!Object.values(draft.items).some(d => d.sent)) draft.sent = null;
  remember();
  showBox();
});

/* --- 쪽지: 클로드와 가이아가 지금 있는 자리 --- */
let spots = {};
const notes = {};
function readNote(who, body) {
  if (body === null) return;
  const n = {};
  for (const line of body.split(/\r?\n/)) {
    const m = line.match(/^\s*(이름|어디|무엇|한마디|언제부터)\s*:\s*(.*?)\s*$/);
    if (m) n[m[1]] = m[2];
  }
  const spot = Object.hasOwn(spots, n['어디'] || '') ? spots[n['어디']] : null;
  if (!spot) return;   // 모르는 자리면 마지막 자리에 그대로 둔다
  notes[who] = {...n, spot};
  G.WHERE[who] = spot['방'] || '';
}
// 현관 등불과 같은 색: 종이 몸통이 가운데까지 자기 색으로 빛남
const LAMP = {claude: ['232,52,78', '150,18,40', '255,90,110'], gaia: ['214,212,74', '150,142,30', '230,214,96']};
function lamp(who, x, y) {
  const c = G.canvas.getContext('2d'), [body, rim, halo] = LAMP[who], n = .45 + .55 * G.night, r = 10;   // 세르엔 등불과 비슷한 크기
  const light = (cx, cy, rad, inner, outer) => {
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    return g;
  };
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = light(x, y, r * 7, `rgba(${halo},${.45 * n})`, `rgba(${halo},0)`);
  c.beginPath(); c.arc(x, y, r * 7, 0, 7); c.fill();
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = light(x, y - r * .2, r * 1.2, `rgb(${body})`, `rgb(${rim})`);
  c.beginPath(); c.ellipse(x, y, r * .85, r * 1.1, 0, 0, 7); c.fill();
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = light(x, y, r * 1.8, `rgba(${body},${.3 * n})`, `rgba(${body},0)`);
  c.beginPath(); c.arc(x, y, r * 1.8, 0, 7); c.fill();
  c.restore();
}
G.afterPorch(() => {
  Object.keys(PEOPLE).forEach((who, i) => {
    const spot = notes[who] && notes[who].spot;
    if (!spot || !spot['등불']) return;
    let [x, y] = spot['등불'];
    if (spot['달길'] && G.night > .5) { const m = G.moonPos(); if (m.up) x = Math.min(m.x, 800); }   // 달을 따라가되 배와 콩항은 비킴
    const both = Object.keys(PEOPLE).every(w => notes[w] && notes[w].spot === spot);
    if (both) x += i ? 15 : -15;
    if (spot['섬']) y += Math.sin(G.clock * .25) * 5;   // 섬이 떠다니는 만큼
    lamp(who, x, y);
  });
});

/* --- 화면에 더하는 것 --- */
const css = document.createElement('style');
css.textContent = `
#wc,#wg{display:none}   /* 듀엣의 시험용 자리 단추: 여기서는 쪽지가 자리를 정함 */
#keep{position:fixed;right:18px;bottom:84px;max-width:min(300px,calc(100vw - 36px));padding:12px 14px;background:rgba(18,12,26,.86);border:1px solid var(--line);border-radius:16px;font-size:14px;display:none}
#keep p{margin:0}
#keep div{display:flex;gap:8px;margin-top:10px}
#keep button{font:inherit;color:var(--ink);background:transparent;border:1px solid var(--line);border-radius:999px;padding:7px 14px;cursor:pointer}
#keep .go{background:rgba(243,176,106,.32)}
#panel .here{color:var(--ink);overflow-wrap:anywhere}
@media(max-width:820px){#keep{bottom:auto;top:96px}}`;
document.head.append(css);
const make = (tag, cls, txt) => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; return e; };
const box = document.createElement('div'), msg = make('p', '', ''), row = document.createElement('div');
const go = make('button', 'go', '간직하기'), undo = make('button', '', '되돌리기');
box.id = 'keep';
box.setAttribute('role', 'status');
row.append(go, undo);
box.append(msg, row);
document.body.append(box);

let sayUntil = 0;
function say(t) { sayUntil = Date.now() + 8000; msg.textContent = t; setTimeout(showBox, 8100); }
function showBox() {
  const n = Object.keys(draft.items).length, talking = Date.now() < sayUntil;
  if (n) {
    sayUntil = 0;
    msg.textContent = draft.sent
      ? 'GitHub에서 등록을 누르셨다면 1~2분 뒤에 간직돼요. 안 누르셨다면 다시 눌러 주세요.'
      : `옮긴 물건 ${n}개를 아직 간직하지 않았어요. 지금은 이 브라우저에서만 보여요.`;
  }
  row.style.display = n ? 'flex' : 'none';
  box.style.display = n || talking ? 'block' : 'none';
}
go.addEventListener('click', () => {
  const moved = {};
  for (const [key, d] of Object.entries(draft.items)) {
    const [room, id] = key.split('/');
    (moved[room] ??= {})[id] = d.at;
    d.sent = true;
  }
  const data = {'옮긴 것': moved};
  if (draft.pose !== null) data['일곱이 자세'] = draft.pose;
  draft.sent = {pose: base.pose};
  remember();
  const q = new URLSearchParams({
    title: '간직하기',
    body: '화면에서 옮긴 자리예요. 고칠 것 없이 등록 단추만 누르면 됩니다.\n\n```json\n' + JSON.stringify(data) + '\n```\n',
  });
  window.open(`https://github.com/${REPO}/issues/new?${q}`, '_blank', 'noopener');
  showBox();
});
// 휴대폰에서 가구를 끌 때 화면이 같이 밀리지 않게
G.canvas.addEventListener('touchstart', e => { if (G.dragging) e.preventDefault(); }, {passive: false});
undo.addEventListener('click', () => { draft = {items: {}, pose: null, sent: null}; apply(); });

const here = document.createElement('div');
document.querySelector('#panel .soon').before(here);
function showHere(p) {
  here.replaceChildren(...Object.entries(PEOPLE)
    .filter(([who]) => notes[who] && (notes[who].spot['장소'] === p.n || (p.view && p.view.where === notes[who].spot['방'])))
    .map(([who, name]) => {
      const n = notes[who];
      return make('p', 'here', `${name}, ${n['어디']}. ${n['무엇'] || ''}${n['한마디'] ? ` “${n['한마디']}”` : ''}`);
    }));
}
G.onEnter(p => {
  showHere(p);
  // 듀엣 화면에 남아 있는 "다음 단계에서 만듭니다" 안내 대신
  if (!p.view) document.querySelector('#panel .soon').textContent = '세르엔 등불이 여기 켜졌어요. 천천히 놀다 가요.';
  tip.style.opacity = 0;
});
// 이미 들어와 있는 곳의 이름표는 등불을 가리므로 띄우지 않음
const tip = document.getElementById('tip');
G.canvas.addEventListener('pointermove', () => { if (G.sel && tip.textContent === G.sel.n) tip.style.opacity = 0; });

/* --- 처음 한 번, 그 뒤로는 1분마다 다시 읽기 --- */
async function refresh() {
  const [spotData, cat, claude, gaia, ...rooms] = await Promise.all([
    orNull(json('spots.json')), orNull(json('rooms/cat.json')),
    orNull(text('notes/claude.md')), orNull(text('notes/gaia.md')),
    ...ROOMS.map(r => orNull(json(`rooms/${r}.json`))),
  ]);
  if (G.dragging) return;   // 끌고 있는 중에는 건드리지 않음
  if (spotData) spots = spotData['자리'];
  readNote('claude', claude);
  readNote('gaia', gaia);
  ROOMS.forEach((r, i) => readRoom(r, rooms[i]));
  readCat(cat);
  apply();
  if (G.sel) showHere(G.sel);
}
const first = refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

/* tools/pictures.mjs 가 사진을 찍을 때 씀 */
window.majung = {
  loaded: first,
  get ready() { return G.ready; },
  look(place, hour) { G.still(hour); if (place) G.enter(G.PLACES.find(p => p.n === place)); else G.leave(); },
};
})();
