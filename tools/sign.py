"""Signatures for releases (Ed25519, RFC 8032), so that an update is accepted only when Kishan made it.

    python tools/sign.py new-key            once, on your own PC: makes the secret key and adds its public half to the code
    python tools/sign.py sign FILE ...      writes FILE.sig next to each file
    python tools/sign.py check FILE ...     checks them as the Studio does

The sums on GitHub show that a download arrived whole. They don't show who put it there: whoever gets into the GitHub
account can change file and sum together. The secret key never goes to GitHub, so such a file is refused.

The secret key is one line in <your user folder>/.antariksha/release-key. Keep a copy on a USB stick. Without it no
update can be signed, and every Studio that knows the key refuses unsigned ones. Whoever has it can sign in your name.
"""
from __future__ import annotations

import base64
import hashlib
import os
import secrets
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LISTS = (ROOT / "tools/updaters/release_keys.txt", ROOT / "helper/engine/release_keys.txt")
SECRET = Path(os.getenv("ANTARIKSHA_RELEASE_KEY") or Path.home() / ".antariksha" / "release-key")

# ── the curve ─────────────────────────────────────────────────────────────
P = 2**255 - 19
L = 2**252 + 27742317777372353535851937790883648493
D = -121665 * pow(121666, -1, P) % P
ROOT_M1 = pow(2, (P - 1) // 4, P)


def _x(y: int, sign: int) -> int | None:
    if y >= P:
        return None
    square = (y * y - 1) * pow(D * y * y + 1, -1, P) % P
    x = pow(square, (P + 3) // 8, P)
    if (x * x - square) % P:
        x = x * ROOT_M1 % P
    if (x * x - square) % P or not x and sign:
        return None
    return P - x if x & 1 != sign else x


def _add(a, b):
    k, m = (a[1] - a[0]) * (b[1] - b[0]) % P, (a[1] + a[0]) * (b[1] + b[0]) % P
    c, d = 2 * a[3] * b[3] * D % P, 2 * a[2] * b[2] % P
    e, f, g, h = m - k, d - c, d + c, m + k
    return e * f % P, g * h % P, f * g % P, e * h % P


def _times(n: int, a):
    out = (0, 1, 1, 0)
    while n:
        if n & 1:
            out = _add(out, a)
        a = _add(a, a)
        n >>= 1
    return out


def _same(a, b) -> bool:
    return not ((a[0] * b[2] - b[0] * a[2]) % P or (a[1] * b[2] - b[1] * a[2]) % P)


_y = 4 * pow(5, -1, P) % P
BASE = (_x(_y, 0), _y, 1, _x(_y, 0) * _y % P)


def _pack(a) -> bytes:
    z = pow(a[2], -1, P)
    return (a[1] * z % P | (a[0] * z % P & 1) << 255).to_bytes(32, "little")


def _unpack(raw: bytes):
    n = int.from_bytes(raw, "little")
    y = n & (1 << 255) - 1
    x = _x(y, n >> 255)
    return None if x is None else (x, y, 1, x * y % P)


def _hash(*parts: bytes) -> int:
    return int.from_bytes(hashlib.sha512(b"".join(parts)).digest(), "little")


def verify(public: bytes, message: bytes, signature: bytes) -> bool:
    if len(public) != 32 or len(signature) != 64:
        return False
    a, r, s = _unpack(public), _unpack(signature[:32]), int.from_bytes(signature[32:], "little")
    if a is None or r is None or s >= L:
        return False
    return _same(_times(s, BASE), _add(r, _times(_hash(signature[:32], public, message) % L, a)))


def _halves(secret: bytes) -> tuple[int, bytes]:
    h = hashlib.sha512(secret).digest()
    return int.from_bytes(h[:32], "little") & (1 << 254) - 8 | 1 << 254, h[32:]


def public_of(secret: bytes) -> bytes:
    return _pack(_times(_halves(secret)[0], BASE))


def sign(secret: bytes, message: bytes) -> bytes:
    a, prefix = _halves(secret)
    r = _hash(prefix, message) % L
    point = _pack(_times(r, BASE))
    return point + ((r + _hash(point, public_of(secret), message) * a) % L).to_bytes(32, "little")


# ── files ─────────────────────────────────────────────────────────────────
# What is signed is the SHA-512 of the file, with words in front, so that a signature can't be used for anything else.
def _message(data: bytes) -> bytes:
    return b"Antariksha release file\n" + hashlib.sha512(data).digest()


def keys(path: Path = LISTS[0]) -> list[bytes]:
    try:
        lines = path.read_text("utf-8").splitlines()
    except FileNotFoundError:
        return []
    return [base64.b64decode(line, validate=True) for line in map(str.strip, lines) if line and not line.startswith("#")]


def good(data: bytes, signature: bytes, known: list[bytes] | None = None) -> bool:
    try:
        raw = base64.b64decode(signature.strip(), validate=True)
    except ValueError:
        return False
    return any(verify(k, _message(data), raw) for k in (keys() if known is None else known))


def sign_file(path: Path) -> Path:
    secret = base64.b64decode(SECRET.read_text("ascii").strip(), validate=True)
    if public_of(secret) not in keys():
        raise SystemExit("The public half of your key is not in tools/updaters/release_keys.txt, so no Studio would accept this.")
    target = path.with_name(path.name + ".sig")
    target.write_bytes(base64.b64encode(sign(secret, _message(path.read_bytes()))) + b"\n")
    return target


def new_key() -> None:
    if SECRET.exists():
        raise SystemExit(f"There is a key already: {SECRET}. It stays as it is.")
    secret = secrets.token_bytes(32)
    SECRET.parent.mkdir(parents=True, exist_ok=True)
    with os.fdopen(os.open(SECRET, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as out:
        out.write(base64.b64encode(secret) + b"\n")
    line = base64.b64encode(public_of(secret)).decode() + "\n"
    for path in LISTS:
        with path.open("a", encoding="utf-8", newline="\n") as out:
            out.write(line)
    print(f"Your secret key: {SECRET}\nCopy this file to a USB stick now, and never send it to anybody.\n"
          f"Its public half, {line.strip()}, is now in the code. It counts from the next release on.")


def main(argv: list[str]) -> int:
    do, files = (argv[0] if argv else ""), [Path(f) for f in argv[1:]]
    if do == "new-key" and not files:
        new_key()
    elif do == "sign" and files:
        for f in files:
            print(f"signed  {sign_file(f).name}")
    elif do == "check" and files:
        bad = [f for f in files if not good(f.read_bytes(), f.with_name(f.name + ".sig").read_bytes())]
        for f in files:
            print(f"{'WRONG ' if f in bad else 'right '}  {f.name}")
        return 1 if bad else 0
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
