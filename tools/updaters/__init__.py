"""Adapters for tools/update.py: one module per kind of upstream.

Each module provides check(src, ctx) -> {"status": "current"|"update"|"waiting"|"absent"|"error", "summary": str, "items": [...]}.
An item is {"action": "add"|"replace"|"remove", "path": <Studio-relative>, "url": ..., "bytes": ...}.
Optional hooks: fetch(item, dst, src, ctx), verify(item, staged, src) -> error|None,
accept(good, removes, errors, src) -> (good, removes), after_swap(src, done, state, ctx),
apply(src, result, run_id, ctx, engine) for sources that do not fit stage-and-swap (APOD, the Studio itself),
after_rollback(record, manifests, ctx) for state that update.py does not know about.
"""
