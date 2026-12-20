"""Rewrite tools/_apod/files.csv: every file in media/apod/images (name,bytes,width,height,mtime)."""
import csv, os, warnings
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
warnings.simplefilter("ignore")
# Archive: the Studio's own media/apod/images (everything lives inside the Studio folder).
# APOD_ARCHIVE overrides it, e.g. to fill an outside wallpaper folder instead.
_STUDIO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.environ.get("APOD_ARCHIVE") or os.path.join(_STUDIO, "media", "apod", "images")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "_apod", "files.csv")

rows = []
for e in sorted(os.scandir(DEST), key=lambda e: e.name.lower()):
    if not e.is_file():
        continue
    st = e.stat()
    w = h = ""
    try:
        with Image.open(e.path) as im:
            w, h = im.size
    except Exception:
        pass
    rows.append([e.name, st.st_size, w, h, int(st.st_mtime)])
tmp = OUT + ".tmp"
with open(tmp, "w", newline="", encoding="utf-8") as fh:
    wr = csv.writer(fh)
    wr.writerow(["name", "bytes", "width", "height", "mtime"])
    wr.writerows(rows)
os.replace(tmp, OUT)
print(len(rows), "files,", round(sum(r[1] for r in rows) / 1024**3, 2), "GB")
