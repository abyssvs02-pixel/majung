// 방 파일을 읽고, 살펴보고, 쓰는 공통 부분.
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const ROOMS = ['kitchen', 'wave', 'maru'];
export const RANGE = {x: [40, 1632], y: [120, 941]};
export const POSES = [0, 1];   // 일곱이: 0 식빵, 1 앉음

export const ok = (v, [lo, hi]) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
export const readJson = path => JSON.parse(readFileSync(ROOT + path, 'utf8'));
export const readRoom = room => readJson(`rooms/${room}.json`);

// 물건 하나를 한 줄에 적어서, 사람도 가이아도 그 줄만 고치면 되게 한다.
export function writeRoom(room, data) {
  const {물건: things, ...rest} = data;
  const head = Object.entries(rest).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('');
  const spaced = v => '{' + Object.entries(v).map(([k, w]) => `${JSON.stringify(k)}: ${JSON.stringify(w)}`).join(', ') + '}';
  const lines = Object.entries(things).map(([id, v]) => `  ${JSON.stringify(id)}: ${spaced(v)}`).join(',\n');
  writeFileSync(`${ROOT}rooms/${room}.json`, `{\n${head} "물건": {\n${lines}\n }\n}\n`);
}
export function writeCat(cat) {
  const body = Object.entries(cat).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ');
  writeFileSync(`${ROOT}rooms/cat.json`, `{${body}}\n`);
}
