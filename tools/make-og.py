"""Link-preview images (1200 x 630) for each zine and the home page.
Run from the repo root: python3 tools/make-og.py  (needs Pillow). Re-run when a cover changes."""
import json, re, subprocess
from PIL import Image, ImageDraw, ImageFilter

W, H, PAPER = 1200, 630, (242, 240, 235)
zines = json.loads(subprocess.check_output(['node', '-e', '''
const vm=require("vm"),fs=require("fs"); const c={window:{}}; vm.runInNewContext(fs.readFileSync("zines.js","utf8"),c);
console.log(JSON.stringify(c.window.JUNKI_ZINES))''']))

def card(path, h):
    im = Image.open(path).convert('RGB')
    return im.resize((round(im.width * h / im.height), h), Image.LANCZOS)

def shadow(base, im, x, y, angle=0):
    im = im.convert('RGBA').rotate(angle, expand=True, resample=Image.BICUBIC)
    sh = Image.new('RGBA', (im.width + 80, im.height + 80), (0, 0, 0, 0))
    sh.paste((0, 0, 0, 70), (40, 52, 40 + im.width, 52 + im.height), im)
    base.alpha_composite(sh.filter(ImageFilter.GaussianBlur(18)), (x - 40, y - 40))
    base.alpha_composite(im, (x, y))

def tint(hexc, amt=0.22):
    c = [int(hexc[i:i + 2], 16) for i in (1, 3, 5)]
    return tuple(round(p + (v - p) * amt) for p, v in zip(PAPER, c))

for z in zines:
    if not z.get('front'): continue
    base = Image.new('RGBA', (W, H), tint((z.get('inks') or ['#FF48B0'])[0]) + (255,))
    f = card(z['front'], 540)
    if z.get('back'):
        b = card(z['back'], 500)
        shadow(base, b, W // 2 + 40, 70, -6)
    shadow(base, f, W // 2 - f.width + 20, 45, 4)
    base.convert('RGB').save(f"img/og/{z['slug']}.jpg", quality=84, optimize=True, progressive=True)
    print('og', z['slug'])

# home: a fan of the latest covers
base = Image.new('RGBA', (W, H), PAPER + (255,))
covers = [z for z in zines if z.get('front')][:5][::-1]
for k, z in enumerate(covers):
    f = card(z['front'], 430)
    x = 120 + k * 200
    shadow(base, f, x, 90 + abs(k - 2) * 18, (k - 2) * -5)
base.convert('RGB').save('img/og/home.jpg', quality=84, optimize=True, progressive=True)
print('og home')
