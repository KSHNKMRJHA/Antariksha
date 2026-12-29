"""Shared by all tests: where the Studio is, no internet, a server of its own."""
from __future__ import annotations

import http.client
import json
import os
import socket
import sys
import tempfile
import threading
from pathlib import Path

ROOT = Path(os.getenv("ANTARIKSHA_ROOT") or Path(__file__).resolve().parents[1]).resolve()
sys.dont_write_bytecode = True
_home = tempfile.TemporaryDirectory(prefix="antariksha-test-", ignore_cleanup_errors=True)
USER = Path(_home.name)
os.environ["ANTARIKSHA_USER_DIR"] = str(USER)        # before studio_server is imported
for p in (ROOT, ROOT / "engine"):
    sys.path.insert(0, str(p))

_connect = socket.socket.connect


def _only_here(self, address):
    if isinstance(address, tuple) and address[0] not in ("127.0.0.1", "::1", "localhost"):
        raise OSError(f"tests stay off the internet: {address[0]}")
    return _connect(self, address)


socket.socket.connect = _only_here
for name in ("HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy", "ALL_PROXY", "all_proxy"):
    os.environ.pop(name, None)


class Server:
    """The real handler of studio_server.py on a free port, without its background jobs."""

    def __init__(self):
        import studio_server
        self.module = studio_server

        class Quiet(studio_server.StudioHandler):
            def log_message(self, *a): pass

        class Http(studio_server.ThreadingHTTPServer):
            daemon_threads = True
            request_queue_size = 128
            def handle_error(self, request, client_address): pass    # the test sees the dropped connection

        self.http = Http(("127.0.0.1", 0), Quiet)
        self.port = self.http.server_port
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    def ask(self, method: str, path: str, body=None, headers=None, timeout: float = 30):
        """(status, headers, bytes). A connection that is dropped without an answer gives status 0."""
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=timeout)
        if body is not None and not isinstance(body, bytes):
            body, headers = json.dumps(body).encode(), {"Content-Type": "application/json", **(headers or {})}
        try:
            c.request(method, path, body, headers or {})
            r = c.getresponse()
            return r.status, dict(r.getheaders()), r.read()
        except (http.client.RemoteDisconnected, ConnectionResetError):
            return 0, {}, b""
        finally:
            c.close()

    def json(self, method: str, path: str, body=None, headers=None):
        """(status, answer), read as strictly as a browser does: NaN is not JSON."""
        def no(word): raise AssertionError(f"{path} answered {word}, which JSON.parse refuses")
        status, _, data = self.ask(method, path, body, headers)
        return status, json.loads(data, parse_constant=no) if data else None

    def close(self):
        self.http.shutdown()
        self.http.server_close()
