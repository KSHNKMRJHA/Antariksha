"""Makes the two pictures of the start and the end: the Studio's own sky (Mellinger's Milky Way) over the real Earth, India below.
web/ui/glass/start.webp has dawn from the right, night.webp is the same view with the Sun behind the Earth and the cities lit. Both fit
each other to the pixel: at the start one fades into the other as the Studio loads, at the end it goes the other way.

    python tools/start_picture.py <Studio folder> web/ui/glass/start.webp     (needs numpy and Pillow)
    python tools/start_picture.py <Studio folder> web/ui/glass/night.webp
"""
import sys
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
OS, out = sys.argv[1] + "/data/openspace-0.22.1/sync/http", sys.argv[2]
NIGHT = "night" in out.rsplit("/", 1)[-1]
W, H, S = 2560, 1600, int(sys.argv[3]) if len(sys.argv) > 3 else 1
load = lambda f: np.asarray(Image.open(f"{OS}/{f}").convert("RGB"), np.float32) / 255
def sample(t, lon, lat):                       # bilinear, lon -180..180, lat -90..90 in radians
    h, w = t.shape[:2]; x = (lon / (2 * np.pi) + .5) * w - .5; y = np.clip((.5 - lat / np.pi) * h - .5, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(int), y.astype(int); fx, fy = (x - x0)[..., None], (y - y0)[..., None]; a, b = x0 % w, (x0 + 1) % w
    return (t[y0, a] * (1 - fx) + t[y0, b] * fx) * (1 - fy) + (t[y0 + 1, a] * (1 - fx) + t[y0 + 1, b] * fx) * fy
unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
rot = lambda v, a, i, j: np.stack([(np.cos(a) * v[..., i] - np.sin(a) * v[..., j]) if k == i else (np.sin(a) * v[..., i] + np.cos(a) * v[..., j]) if k == j else v[..., k] for k in range(3)], -1)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
yy, xx = np.mgrid[0:H * S, 0:W * S].astype(np.float32)
px, py = (xx + .5) / (W * S) * 2 - 1, -((yy + .5) / (H * S) * 2 - 1) * H / W
# sky: galactic picture, the bright middle of the Milky Way rises from the lower left to the upper right
ray = unit(np.stack([px * .78, py * .78, -np.ones_like(px)], -1))
g = rot(ray, np.radians(-32), 0, 1); g = rot(g, np.radians(-6), 1, 2)
lon, lat = np.arctan2(g[..., 0], -g[..., 2]), np.arcsin(np.clip(g[..., 1], -1, 1))
sky = sample(load("milkyway_textures/2/DarkUniverse_mellinger_8k.jpg"), lon + np.radians(14), lat)
sky = np.clip(sky - .035, 0, None) * .8
# Earth: a large ball below, seen from about 2,000 km up
R, top = 1.62, -.17                            # radius and the height of its upper edge, in half picture widths
cx, cy = 0., top - R
dx, dy = (px - cx) / R, (py - cy) / R; rr = np.hypot(dx, dy); n = np.stack([dx, dy, np.sqrt(np.clip(1 - rr * rr, 0, 1))], -1)
sun = unit(np.array([.42, .20, -.90] if NIGHT else [.80, .26, -.34], np.float32))
n2 = rot(n, np.radians(56), 1, 2)              # tip the globe: India lies under the edge
la, lo = np.arcsin(np.clip(n2[..., 1], -1, 1)), np.arctan2(n2[..., 0], n2[..., 2]) + np.radians(80)
lo = (lo + np.pi) % (2 * np.pi) - np.pi
day, night, cloud = load("earth_textures/3/earth_bluemarble.jpg"), load("earth_textures/3/earth_night.png"), load("earth_textures/3/earth_clouds.jpg")
lit = n @ sun; c = sample(cloud, lo, la)[..., :1].clip(0, 1)
light = ss(-.06, .55, lit)[..., None]
warm = np.exp(-((lit - .06) / .10) ** 2)[..., None]
half = unit(sun + np.array([0, 0, 1.])); d = sample(day, lo, la)
ocean = ss(.02, .14, d[..., 2] - d[..., 0])[..., None]
earth = (d * 1.15 * (1 - .88 * c) + .95 * c) * (light * (1 - .15 * warm) + warm * np.array([.20, .09, .03])) + ocean * (1 - c) * (np.clip(n @ half, 0, 1) ** 60)[..., None] * .16 * light
earth += np.clip(sample(night, lo, la) - .05, 0, 1) ** 1.3 * np.array([1.25, .95, .6]) * (1 - ss(-.12, .12, lit))[..., None] * (1 - .75 * c) * 1.3
edge = np.clip(n[..., 2], 0, 1); air = (1 - edge) ** 3.2
blue = np.array([.28, .55, 1.])
glow = ss(-.35, .5, np.where(rr < 1, lit, (np.stack([dx, dy], -1) / np.maximum(rr, 1e-6)[..., None]) @ sun[:2]))
earth = earth * (1 - .55 * air[..., None]) + air[..., None] * blue * (.08 + .95 * glow[..., None])
h = np.clip(rr - 1, 0, None)
halo = (np.exp(-h / .006) * .95)[..., None] * np.array([.55, .78, 1.]) + (np.exp(-h / .028) * .42)[..., None] * blue
space = sky * (1 - np.exp(-h / .02) * .8)[..., None] + halo * (.10 + .95 * glow[..., None])
m = np.clip((1 - rr) * R * W * S / 2 + .5, 0, 1)[..., None]
img = space * (1 - m) + earth * m
img = 1 - np.exp(-img * 1.35)                  # no hard whites
img = (np.clip(img, 0, 1) * 255 + np.random.default_rng(1).random(img.shape) - .5).clip(0, 255).astype(np.uint8)
i = Image.fromarray(img).resize((W, H), Image.LANCZOS) if S > 1 else Image.fromarray(img)
i.save(out, quality=84, optimize=True, progressive=True) if out.endswith("jpg") else i.save(out, quality=82, method=6)
