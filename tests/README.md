# Tests of Antariksha Studio

    python -m unittest discover -s tests            everything (from the Studio folder)
    python -m unittest tests.test_engine            one file; pytest works too: pytest tests

* `test_engine.py`   the engine: sums, times, eclipses against published values, rules that delete files
* `test_server.py`   the real request handler on a free port with an empty user folder: good and bad input
* `test_web.py`      the page without a browser: names that nothing carries, options without a control, syntax
* `test_browser.py`  the real page in Chromium: starts, opens windows, types, reloads (needs `playwright`; 1 to 2 minutes)

No test uses the internet: a connection to any other computer fails at once. Nothing is written into the Studio
folder: settings go to a temporary folder. Tests that need the big data (DE430) are skipped where it is missing.

`ANTARIKSHA_ROOT` names another Studio folder to test.
