"""듀엣이 만든 새 화면을 이 저장소로 가져온다.

쓰는 법: python3 -I tools/import_duet.py <듀엣 폴더>
<듀엣 폴더>에는 듀엣 페이지의 index.html 과 assets/*.png 가 그대로 들어 있어야 한다.

하는 일
1. 그림을 webp로 바꿔 assets/ 에 넣는다 (원본 58MB를 그대로 두면 여는 데 너무 오래 걸림).
2. index.html 에 연결 고리(HOOK)를 끼운다. 저장과 쪽지는 모두 majung.js 에 있고, 듀엣 코드는 고치지 않는다.
3. 듀엣이 새로 넣은 가구가 있으면 처음 자리를 rooms/ 에 더한다. 이미 있는 자리는 건드리지 않는다.

시험용 단추(클로드와 가이아 자리를 손으로 바꾸는 것)는 majung.js가 숨긴다. 자리는 쪽지가 정한다.
고리를 끼울 자리를 못 찾으면 아무것도 쓰지 않고 멈춘다.
"""
import json
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ANCHOR = "let last=performance.now(),acc=0;"
NEEDED = [
    "const WHERE=", "const PLACES=", "const ITEMS_DEFAULT=", "let ITEMS=", "const CAT=", "const STARS=",
    "function saveItems(", "function porch(", "function enterNow(", "function leave(",
    "function setHour(", "function moonPos(", "let live=", "drag=null", "sel=null", "clock=0", "ready=false",
]
HOOK = """/* 마중 저장소가 더한 고리 (tools/import_duet.py). 쓰는 곳은 majung.js */
window.MAJUNG_PAGE={WHERE,PLACES,ITEMS,ITEMS_DEFAULT,CAT,canvas:cv,setHour,moonPos,leave,
 enter(p){enter(p)},onEnter(f){const e=enterNow;enterNow=p=>{e(p);f(p)}},onSave(f){saveItems=f},afterPorch(f){const p=porch;porch=()=>{p();f()}},
 still(h){live=false;playing=false;setHour(h)},
 get ready(){return ready},get dragging(){return !!drag},get sel(){return sel},get clock(){return clock},get night(){return P?P.night:0}};
"""
# 마중 저장소가 더한 그림: 가게보다 먼저(뒤에) 그린다. 싹이 자라면 그림 파일과 이 줄만 바꾼다.
OWN_ANCHOR = " {id:'shop',"
OWN_LAYERS = """ {id:'capsule_sign',src:'assets/capsule_sign.webp',box:[424,572,116,0],tint:1, shadow:[0.97,0.6]},
 {id:'capsule_sprout',src:'assets/capsule_sprout1.webp',box:[500,630,118,0],tint:1},
"""


def fail(msg):
    sys.exit("멈춤: " + msg)


def dump_room(room):
    lines = [f'  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}' for k, v in room["물건"].items()]
    return '{\n "방": %s,\n "물건": {\n%s\n }\n}\n' % (json.dumps(room["방"], ensure_ascii=False), ",\n".join(lines))


def convert(png, webp):
    im = Image.open(png)
    im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
    if png.stem.startswith("edge_"):
        im.save(webp, lossless=True, method=6)
    else:
        im.save(webp, quality=92, alpha_quality=100, method=6)


def main():
    if len(sys.argv) != 2:
        fail("듀엣 폴더를 하나 적어 주세요.")
    src = Path(sys.argv[1])
    html = (src / "index.html").read_text(encoding="utf-8")

    if html.count(ANCHOR) != 1:
        fail(f"고리를 끼울 줄({ANCHOR})이 하나가 아님")
    if html.count(OWN_ANCHOR) != 1:
        fail(f"우리 그림을 끼울 줄({OWN_ANCHOR})이 하나가 아님")
    missing = [n for n in NEEDED if n not in html]
    if missing:
        fail("듀엣 코드에서 이름이 바뀐 것: " + ", ".join(missing))

    used = set(re.findall(r"assets/([A-Za-z0-9_]+)\.png", html))
    used |= {"edge_" + n for n in used if n.startswith("sky_")}
    absent = [n for n in sorted(used) if not (src / "assets" / f"{n}.png").exists()]
    if absent:
        fail("그림이 없음: " + ", ".join(absent))

    items = html[html.index("const ITEMS_DEFAULT="):html.index("/* 일곱이")]
    rooms = {}
    for name, body in re.findall(r"(\w+):\[(\s*\{.*?\})\]", items, re.S):
        rooms[name] = {i: {"x": int(x), "y": int(y)} for i, x, y in
                       re.findall(r"\{id:'(\w+)'.*?\bx:(\d+),y:(\d+)", body)}
        if not rooms[name]:
            fail(f"{name} 방의 가구를 읽지 못함")
    if not rooms:
        fail("가구 목록을 읽지 못함")

    html = html.replace(ANCHOR, HOOK + ANCHOR)
    html = re.sub(r"(assets/[A-Za-z0-9_]+)\.png", r"\1.webp", html)
    html = html.replace(OWN_ANCHOR, OWN_LAYERS + OWN_ANCHOR)
    if html.count("</body>") != 1:
        fail("</body>가 하나가 아님")
    html = html.replace("</body>", '<script src="majung.js"></script>\n</body>')

    out = ROOT / "assets"
    out.mkdir(exist_ok=True)
    for old in out.glob("*.webp"):
        if old.stem not in used and not old.stem.startswith("capsule_"):
            old.unlink()
    with ProcessPoolExecutor() as pool:
        list(pool.map(convert, [src / "assets" / f"{n}.png" for n in sorted(used)], [out / f"{n}.webp" for n in sorted(used)]))
    (ROOT / "index.html").write_text(html, encoding="utf-8")

    for name, defaults in rooms.items():
        path = ROOT / "rooms" / f"{name}.json"
        room = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"방": name, "물건": {}}
        added = [i for i in defaults if i not in room["물건"]]
        for i in added:
            room["물건"][i] = {"이름": i, **defaults[i]}
        if added:
            path.write_text(dump_room(room), encoding="utf-8")
            print(f"rooms/{name}.json 에 더한 것: {', '.join(added)} (이름을 우리말로 고쳐 주세요)")
    print("다 가져옴. 화면을 확인한 뒤 올려 주세요.")


if __name__ == "__main__":
    main()
