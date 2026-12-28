// 화면을 열어 pictures/ 에 사진을 남긴다. 그 사진에 나오는 것이 바뀌었을 때만 다시 찍는다.
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {extname, normalize} from 'node:path';
import {ROOT} from './rooms.mjs';

const {chromium} = createRequire(import.meta.url)('playwright');
const SHOTS = [
  {file: 'wide_day.jpg', hour: 12.5},
  {file: 'wide_night.jpg', hour: 21.5},
  {file: 'kitchen.jpg', place: '떠 있는 섬', hour: 12.5, room: 'kitchen'},
  {file: 'wave.jpg', place: '아랫집', hour: 12.5, room: 'wave'},
  {file: 'maru.jpg', place: '콩항 문', hour: 12.5, room: 'maru'},
];
const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.md': 'text/plain', '.webp': 'image/webp'};

const read = p => readFileSync(ROOT + p);
const where = ['claude', 'gaia'].map(w => read(`notes/${w}.md`).toString().match(/^\s*어디\s*:.*$/m)?.[0]).join();
const code = ['index.html', 'majung.js', 'spots.json', 'tools/pictures.mjs', ...readdirSync(ROOT + 'assets').sort().map(f => 'assets/' + f)];
const common = createHash('sha256').update(where);
for (const f of code) common.update(read(f));
const base = common.digest('hex');
const keyOf = s => createHash('sha256').update(base)
  .update(s.room ? Buffer.concat([read(`rooms/${s.room}.json`), read('rooms/cat.json')]) : '').digest('hex').slice(0, 16);

mkdirSync(ROOT + 'pictures', {recursive: true});
const seenPath = ROOT + 'pictures/seen.json';
const seen = existsSync(seenPath) ? JSON.parse(readFileSync(seenPath, 'utf8')) : {};
const todo = SHOTS.filter(s => seen[s.file] !== keyOf(s) || !existsSync(ROOT + 'pictures/' + s.file));
if (!todo.length) { console.log('바뀐 것이 없음'); process.exit(0); }

const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/$/, '/index.html');
  try { const body = read('.' + path); res.writeHead(200, {'content-type': TYPES[extname(path)] ?? 'application/octet-stream'}).end(body); }
  catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport: {width: 1600, height: 900}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.majung?.ready, null, {timeout: 120000});
  await page.evaluate(() => window.majung.loaded);
  for (const s of todo) {
    await page.evaluate(({place, hour}) => window.majung.look(place, hour), s);
    await page.waitForTimeout(2500);   // 랑이가 나타날 때까지
    const url = await page.evaluate(() => document.getElementById('c').toDataURL('image/jpeg', .85));
    writeFileSync(ROOT + 'pictures/' + s.file, Buffer.from(url.split(',')[1], 'base64'));
    seen[s.file] = keyOf(s);
    console.log('찍음:', s.file);
  }
  if (errors.length) throw new Error('화면 오류: ' + errors.join(' / '));
  writeFileSync(seenPath, JSON.stringify(seen, null, 1) + '\n');
} finally {
  await browser.close();
  server.close();
}
