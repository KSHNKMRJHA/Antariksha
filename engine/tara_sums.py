"""Works out the sums that the language model writes, with their units. "384400 km / 900 km/h" in days is 17.8.

The model is good at finding the right sum and bad at working it out, so it only writes the sum. Here every number is
looked up in the facts, units are converted, and a sum whose units do not fit (km / km/h in kilograms) is refused.
"""
from __future__ import annotations

import math
import re

# size, then the powers of length (km), time (s) and mass (kg)
UNITS = {
    "s": (1, 0, 1, 0), "min": (60, 0, 1, 0), "h": (3600, 0, 1, 0), "days": (86400, 0, 1, 0), "weeks": (604800, 0, 1, 0), "months": (2629800, 0, 1, 0), "years": (31557600, 0, 1, 0),
    "m": (1e-3, 1, 0, 0), "km": (1, 1, 0, 0), "miles": (1.609344, 1, 0, 0), "AU": (149597870.7, 1, 0, 0), "ly": (9.4607304725808e12, 1, 0, 0),
    "kg": (1, 0, 0, 1), "tonnes": (1000, 0, 0, 1),
    "km/s": (1, 1, -1, 0), "km/h": (1 / 3600, 1, -1, 0), "m/s": (1e-3, 1, -1, 0), "m/s2": (1e-3, 1, -2, 0),
    "none": (1, 0, 0, 0),
}
ALSO = {"seconds": "s", "second": "s", "sec": "s", "minutes": "min", "minute": "min", "hours": "h", "hour": "h", "day": "days", "week": "weeks", "month": "months", "year": "years",
        "mile": "miles", "au": "AU", "tonne": "tonnes", "m/s²": "m/s2"}
TIMES = ["s", "min", "h", "days", "years"]
TURNS = {24, 60, 3600, 86400, 365, 365.25, 365.26, 365.24, 7, 1000}      # what people multiply by to change a unit
WORDS = {"thousand": 1e3, "million": 1e6, "billion": 1e9, "trillion": 1e12}
PART = re.compile(r"\s*(?:(\d+(?:\.\d+)?(?:e\+?\d{1,2})?)\s*(thousand|million|billion|trillion)?\s*(" + "|".join(sorted((re.escape(u) for u in [*UNITS, *ALSO] if u != "none"), key=len, reverse=True)) + r")?(?![\w.])|(\*\*|[-+*/()]))")
CHANGE = re.compile(r"[*/]\s*\(?\s*\d+(?:\.\d+)?(?:e\d+)?\s*([A-Za-z]+)\s*/\s*([A-Za-z]+)\b\s*\)?")
# what the model may write; the grammar of the answer allows nothing else
PATTERN = r"^[0-9(][0-9a-zAU.()*/+ -]{2,120}$"
PLAIN = {24, 60, 100, 168, 273.15, 365, 365.25, 366, 1000, 1440, 3600, 86400, 1e6, 1e9, 3.14, 3.1416, 3.14159}


def _parts(text: str) -> list:
    out, at = [], 0
    while text[at:].strip():
        m = PART.match(text, at)
        if not m:
            raise ValueError("not a sum")
        out.append((round(float(m[1]) * WORDS.get(m[2], 1), 6), ALSO.get(m[3], m[3])) if m[1] else m[4])
        at = m.end()
    return out


class _Sum:
    """A number with its unit, as (size, powers). Reads by the usual order: brackets, powers, times, plus."""

    def __init__(self, parts: list, known: set[float] | None):
        self.parts, self.known, self.at, self.named = parts, known, 0, any(isinstance(p, tuple) and p[1] for p in parts)

    def next(self, *wanted) -> str | None:
        if self.at < len(self.parts) and self.parts[self.at] in wanted:
            self.at += 1
            return self.parts[self.at - 1]
        return None

    def all(self):
        out = self.plus()
        if self.at != len(self.parts):
            raise ValueError("not a sum")
        return out

    def plus(self):
        a, p = self.times()
        while sign := self.next("+", "-"):
            b, q = self.times()
            if p != q:
                raise ValueError("units that can't be added")
            a = a + b if sign == "+" else a - b
        return a, p

    def times(self):
        a, p = self.power()
        while sign := self.next("*", "/"):
            b, q = self.power()
            turn = 1 if sign == "*" else -1
            a, p = a * b if turn == 1 else a / b, tuple(x + turn * y for x, y in zip(p, q))
        return a, p

    def power(self):
        a, p = self.one()
        if self.next("**"):
            b, q = self.one()
            if any(q) or not 0 < b <= 4 or a < 0:
                raise ValueError("this power is not allowed")
            a, p = a ** b, tuple(x * b for x in p)
        return a, p

    def one(self):
        if self.next("("):
            out = self.plus()
            if not self.next(")"):
                raise ValueError("a bracket is missing")
            return out
        if self.next("-"):
            a, p = self.one()
            return -a, p
        if self.at >= len(self.parts) or not isinstance(self.parts[self.at], tuple):
            raise ValueError("a number is missing")
        value, unit = self.parts[self.at]
        self.at += 1
        if self.known is not None and not (value in PLAIN or (value == int(value) and value <= 12) or any(abs(value - k) <= 1e-3 * abs(k) for k in self.known)):
            raise ValueError(f"{value} is not in the facts")
        size, *powers = UNITS[unit or "none"]
        return value * size, tuple(powers)


def _by_hand(parts: list, unit: str) -> float | None:
    """The model likes to change units itself: "365.26 days * 24 hours * 60 min" for minutes. Without its changes the
    sum must give the same number as with them, and then it counts."""
    if len(parts) % 2 == 0 or any(p not in ("*", "/") for p in parts[1::2]) or not all(isinstance(p, tuple) for p in parts[::2]):
        return None
    kept, plain = parts[:1], parts[0][0]
    for sign, (value, named) in zip(parts[1::2], parts[2::2]):
        plain = plain * value if sign == "*" else plain / value
        if value not in TURNS:
            kept += [sign, (value, named)]
    value, powers = _Sum(kept, None).all()
    size, *wanted = UNITS[unit]
    return value / size if tuple(wanted) == powers and plain and abs(value / size / plain - 1) < 0.01 else None


def mended(text: str, unit: str) -> str:
    """The sum without two habits of the model: a change of unit as its own factor ("* 9.46e12 km/ly"), and an hour
    or a day written as "60 min * 60 h". The sum stays as it is when that does not help."""
    def factor(m: re.Match) -> str:
        a, b = (UNITS.get(ALSO.get(u, u)) for u in (m[1], m[2]))
        return "" if a and b and a[1:] == b[1:] else m[0]
    plain = CHANGE.sub(factor, text).strip()
    for m in re.finditer(r"\s*\*\s*(\d+(?:\.\d+)?(?:e\+?\d+)?)\s*([a-z]+)?\b(?!/)", plain):      # "4.24 ly * 9460730472580 km"
        size, there = float(m[1]) * UNITS.get(ALSO.get(m[2], m[2]), (1,))[0], set(re.findall(r"\d\s*([A-Za-z]+)", plain[:m.start()]))
        if any(abs(size / UNITS[u][0] - 1) < 0.01 for u in there if u in UNITS):
            shorter = plain[:m.start()] + plain[m.end():]
            if calculate(shorter, unit, None) is not None:
                return shorter
    if calculate(plain, unit, None) is not None:
        return plain
    if re.search(r"[-+()/]\s*(?:24|60|3600)\b", plain):
        return text
    turned = re.sub(r"\*\s*(24|60|3600|86400)\b(?:\s*(?:s|min|h|days|seconds?|minutes?|hours?))?(?![\w/.])", r"* \1", plain)
    turned = re.sub(r"(\* (?:24|60|3600|86400))\s*$", r"\1 s", turned)
    return turned if calculate(turned, unit, None) is not None else text


def slipped(text: str, known: set[float]) -> bool:
    """Is a number of the sum one of the facts with a wrong count of zeros?"""
    try:
        values = [p[0] for p in _parts(text) if isinstance(p, tuple) and p[0] > 12 and p[0] not in PLAIN]
    except ValueError:
        return True
    near = lambda v, k: abs(v - k) <= 1e-3 * abs(k)
    return any(not any(near(v, k) for k in known) and any(near(v, k * 10.0 ** n) for k in known if k > 12 for n in (-9, -6, -3, 3, 6, 9)) for v in values)


def calculate(text: str, unit: str, known: set[float] | None) -> float | None:
    """The result in ``unit``, or None. Every number has to come from ``known`` (the facts and the question) when it is given."""
    try:
        parts = _parts(text)
        work = _Sum(parts, known)
        value, powers = work.all()
        if work.named and any(isinstance(p, tuple) and not p[1] and p[0] in TURNS for p in parts) and (by_hand := _by_hand(parts, unit)) is not None:
            return by_hand                      # "km / km/s / 60" for minutes: the 60 is one change of unit too many
        size, *wanted = UNITS[unit]
        if tuple(wanted) != powers:
            if work.named or unit != "kg":          # "70 * 1.62 / 9.81" for a weight is fine without units
                return _by_hand(parts, unit)
        else:
            value /= size
    except (ValueError, KeyError, ZeroDivisionError, OverflowError, RecursionError, TypeError):
        return None
    return value if math.isfinite(value) else None


def written(value: float) -> str:
    """8,766 and 12.7 and 0.0317: as many digits as make sense, never more than the facts carry."""
    size = abs(value)
    if size >= 1e15:
        digits, power = f"{value:.2e}".split("e")
        return f"{digits} × 10{str(int(power)).translate(str.maketrans('0123456789', '⁰¹²³⁴⁵⁶⁷⁸⁹'))}"
    if size >= 1e12:
        return f"{float(f'{value / 1e12:.3g}'):g} trillion"
    if size >= 1e6 and value != int(value):
        value = float(f"{value:.4e}")
    near = abs(value - round(value)) < 1e-9 * max(size, 1)
    text = f"{value:,.0f}" if size >= 1000 or near else f"{value:,.1f}" if size >= 10 else f"{value:,.2f}" if size >= 1 else f"{value:.3g}"
    return text.rstrip("0").rstrip(".") if "." in text and "e" not in text else text


def shown(text: str, unit: str, value: float) -> str:
    """The sum as people write it: 384,400 km ÷ 900 km/h = 17.8 days."""
    out, before = [], ""
    for part in _parts(text):
        if isinstance(part, tuple):
            number = f"{part[0]:,.10f}".rstrip("0").rstrip(".")
            out.append(number.translate(str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")) if before == "**" else number + (f" {part[1].replace('s2', 's²')}" if part[1] else ""))
        elif part != "**":
            out.append({"*": " × ", "/": " ÷ ", "+": " + ", "-": " − "}.get(part, part))
        before = part
    return f"{''.join(out)} = {written(value)}{'' if unit == 'none' else ' ' + unit.replace('s2', 's²')}" + easier(unit, value, {p[1] for p in _parts(text) if isinstance(p, tuple)})


def easier(unit: str, value: float, there: set = frozenset()) -> str:
    """499 s also as 8.3 min, 546,000 h also as 62.3 years."""
    if unit not in TIMES or value <= 0:
        return ""
    seconds = value * UNITS[unit][0]
    best = [u for u in TIMES if seconds >= UNITS[u][0] * (1 if u == "s" else 1.5)][-1:] or ["s"]
    return "" if TIMES.index(best[0]) <= TIMES.index(unit) or value < 120 or best[0] in there else f" (about {written(seconds / UNITS[best[0]][0])} {best[0]})"
