"""Fill media/apod/images/ with NTFS hard links to every file in D:\\Wallpaper\\apod.

Hard links share the same bytes on disk (same volume), so this costs no space and the
originals are never touched. Falls back to a copy only when linking fails (other volume,
FAT/exFAT). Resumable: names already present are skipped.

  python tools/apod_link.py [--src D:\\Wallpaper\\apod]
"""
import os, shutil, sys, time

STUDIO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[sys.argv.index("--src") + 1] if "--src" in sys.argv else r"D:\Wallpaper\apod"
DST = os.path.join(STUDIO, "media", "apod", "images")

if not os.path.isdir(SRC):
    # The outside archive is gone: media/apod/images is the archive now (apod_sync writes there).
    print(f"{SRC} not found: nothing to link, media/apod/images is already the archive.")
    sys.exit(0)


def main():
    os.makedirs(DST, exist_ok=True)
    have = {n.lower() for n in os.listdir(DST)}
    linked = copied = skipped = failed = 0
    t0 = time.time()
    for e in os.scandir(SRC):
        if not e.is_file():
            continue
        if e.name.lower() in have:
            skipped += 1
            continue
        dst = os.path.join(DST, e.name)
        try:
            os.link(e.path, dst)
            linked += 1
        except OSError as err:
            try:
                shutil.copy2(e.path, dst)
                copied += 1
                print(f"copied (link failed: {err.strerror}): {e.name}")
            except OSError as err2:
                failed += 1
                print(f"FAILED {e.name}: {err2}")
    print(f"linked {linked}, copied {copied}, already there {skipped}, failed {failed} "
          f"in {time.time() - t0:.1f}s -> {DST}")


if __name__ == "__main__":
    main()
