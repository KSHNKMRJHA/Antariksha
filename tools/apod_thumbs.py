"""Grid thumbnails for the APOD gallery: media/apod/thumbs/<file name>.jpg, ~480 px long edge.

Only for scrolling speed; the gallery always opens the original from media/apod/images/.
Generated once and resumable (existing thumbnails are skipped). Uses all CPU cores but one.

  python tools/apod_thumbs.py [--size 480] [--quality 78]
"""
import os, sys, time, warnings
from multiprocessing import Pool, cpu_count

from PIL import Image, ImageFile, ImageOps

Image.MAX_IMAGE_PIXELS = None
ImageFile.LOAD_TRUNCATED_IMAGES = True   # a few archive files are cut short; show what is there
warnings.simplefilter("ignore")
STUDIO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(STUDIO, "media", "apod", "images")
DST = os.path.join(STUDIO, "media", "apod", "thumbs")
SIZE = int(sys.argv[sys.argv.index("--size") + 1]) if "--size" in sys.argv else 480
QUALITY = int(sys.argv[sys.argv.index("--quality") + 1]) if "--quality" in sys.argv else 78
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".gif", ".tif", ".tiff", ".webp", ".bmp"}


def thumb(name):
    out = os.path.join(DST, name + ".jpg")
    try:
        with Image.open(os.path.join(SRC, name)) as im:
            if im.format == "JPEG":
                im.draft("RGB", (SIZE * 2, SIZE * 2))   # decode at reduced scale: much faster
            im.seek(0)
            im = ImageOps.exif_transpose(im)
            if im.mode in ("RGBA", "LA", "P"):
                im = im.convert("RGBA")
                bg = Image.new("RGB", im.size, (0, 0, 0))
                bg.paste(im, mask=im.split()[-1])
                im = bg
            elif im.mode != "RGB":
                im = im.convert("RGB")
            im.thumbnail((SIZE, SIZE), Image.LANCZOS)
            tmp = out + ".tmp"
            im.save(tmp, "JPEG", quality=QUALITY, optimize=True, progressive=True)
            os.replace(tmp, out)
        return name, os.path.getsize(out), None
    except Exception as e:                        # unreadable or not an image
        return name, 0, f"{type(e).__name__}: {e}"


def main():
    os.makedirs(DST, exist_ok=True)
    have = {n[:-4].lower() for n in os.listdir(DST) if n.endswith(".jpg")}
    todo = [n for n in sorted(os.listdir(SRC))
            if os.path.splitext(n)[1].lower() in IMAGE_EXT and n.lower() not in have]
    print(f"{len(todo)} thumbnails to make ({len(have)} already there)", flush=True)
    t0 = time.time(); made = total = 0; bad = []
    with Pool(max(1, cpu_count() - 1)) as pool:
        for i, (name, size, err) in enumerate(pool.imap_unordered(thumb, todo, chunksize=16), 1):
            if err:
                bad.append((name, err))
            else:
                made += 1; total += size
            if i % 1000 == 0:
                print(f"  {i}/{len(todo)}  {time.time() - t0:.0f}s", flush=True)
    print(f"made {made} in {time.time() - t0:.0f}s, {total / 1024**2:.0f} MB; failed {len(bad)}")
    for n, e in bad:
        print("  failed", n, e)


if __name__ == "__main__":
    main()
