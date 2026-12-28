// "간직하기" 이슈를 읽어 방 파일에 옮긴다. 아는 방, 아는 물건, 범위 안의 숫자만 받고 나머지는 버린다.
// 결과 말은 KEEP_REPLY 파일에 적는다. 바꿀 것이 없으면 방 파일은 그대로다.
import {readFileSync, writeFileSync} from 'node:fs';
import {ROOMS, RANGE, POSES, ok, readRoom, writeRoom, readJson, writeCat} from './rooms.mjs';

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function parse(body) {
  const block = String(body ?? '').slice(0, 20000).match(/```json\s*\n([\s\S]*?)\n```/);
  if (!block) return null;
  try { const v = JSON.parse(block[1]); return isObject(v) ? v : null; } catch { return null; }
}

const {issue} = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const data = parse(issue.body);
const kept = [];
let skipped = 0;

if (data) {
  const moved = isObject(data['옮긴 것']) ? data['옮긴 것'] : {};
  skipped += Object.keys(moved).filter(r => !ROOMS.includes(r)).length;
  for (const room of ROOMS) {
    if (!Object.hasOwn(moved, room) || !isObject(moved[room])) continue;
    const file = readRoom(room), things = file['물건'];
    let changed = false;
    for (const [id, at] of Object.entries(moved[room])) {
      if (!Object.hasOwn(things, id) || !Array.isArray(at) || !ok(at[0], RANGE.x) || !ok(at[1], RANGE.y)) { skipped++; continue; }
      const [x, y] = at.map(Math.round);
      kept.push(`${file['방']}, ${things[id]['이름'] ?? id}`);
      if (things[id].x === x && things[id].y === y) continue;
      Object.assign(things[id], {x, y});
      changed = true;
    }
    if (changed) writeRoom(room, file);
  }
  const pose = data['일곱이 자세'];
  if (pose !== undefined) {
    if (POSES.includes(pose)) {
      const cat = readJson('rooms/cat.json');
      kept.push('일곱이 자세');
      if (cat['자세'] !== pose) writeCat({...cat, 자세: pose});
    } else skipped++;
  }
}

const reply = kept.length
  ? `간직했어요.\n\n${kept.map(k => `- ${k}`).join('\n')}${skipped ? `\n\n알아볼 수 없는 것 ${skipped}개는 넘어갔어요.` : ''}`
  : '옮길 것을 찾지 못했어요. 방은 그대로예요.';
writeFileSync(process.env.KEEP_REPLY, reply + '\n');
console.log(`옮김 ${kept.length}, 넘어감 ${skipped}`);
