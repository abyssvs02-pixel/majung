// 방 파일과 쪽지가 화면이 읽을 수 있는 모양인지 살펴본다. 틀린 곳이 있으면 우리말로 알리고 실패한다.
import {readFileSync} from 'node:fs';
import {ROOT, ROOMS, RANGE, POSES, ok, readJson} from './rooms.mjs';

const wrong = [];
const load = path => { try { return readJson(path); } catch (e) { wrong.push(`${path}: 읽을 수 없음 (${e.message})`); return null; } };
const place = (path, name, v) => {
  for (const k of ['x', 'y']) if (!ok(v?.[k], RANGE[k])) wrong.push(`${path}: ${name}의 ${k}는 ${RANGE[k][0]}부터 ${RANGE[k][1]} 사이 숫자여야 함`);
};

for (const room of ROOMS) {
  const path = `rooms/${room}.json`, data = load(path);
  if (!data) continue;
  if (!data['물건']) { wrong.push(`${path}: "물건"이 없음`); continue; }
  for (const [id, v] of Object.entries(data['물건'])) place(path, id, v);
}
const cat = load('rooms/cat.json');
if (cat) {
  place('rooms/cat.json', '일곱이', cat);
  if (!ROOMS.includes(cat['방'])) wrong.push(`rooms/cat.json: 방은 ${ROOMS.join(', ')} 가운데 하나`);
  if (!POSES.includes(cat['자세'])) wrong.push(`rooms/cat.json: 자세는 ${POSES.join(' 또는 ')}`);
}
const spots = load('spots.json')?.['자리'] ?? {};
for (const who of ['claude', 'gaia']) {
  const at = readFileSync(`${ROOT}notes/${who}.md`, 'utf8').match(/^\s*어디\s*:\s*(.*?)\s*$/m)?.[1];
  // 쪽지는 틀려도 화면이 마지막 자리를 그대로 보여 주므로 알리기만 한다.
  if (!Object.hasOwn(spots, at ?? '')) console.log(`::warning::notes/${who}.md: "${String(at).replace(/[^\p{L}\p{N} ]/gu, '')}"은 목록에 없는 자리`);
}
if (wrong.length) { for (const w of wrong) console.error(w); process.exit(1); }
console.log('모두 읽을 수 있음');
