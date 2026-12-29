"""Runs a model of Tara as a program of its own: llama-server of llama.cpp, on this PC only.

Each model gets a Runner. It starts the program when it is needed, on a free port with a new key, and closes it after
some quiet minutes and when the Studio ends.
"""
from __future__ import annotations

import atexit
import json
import os
import secrets
import socket
import subprocess
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable

import tara_files
import tara_memory

PATIENCE = 400                                  # seconds for one answer; without a graphics chip the first one is slow


class TooLong(OSError):
    """The words sent are more than the model can hold at once."""


class Runner:
    def __init__(self, options: Callable[[], list[str]], quiet: int):
        self.options, self.quiet = options, quiet
        self.proc, self.port, self.key, self.chip, self.used, self.error = None, 0, "", "", 0.0, ""
        self.runs: list[str] = []               # the options it was started with
        self.busy = threading.Lock()            # one question at a time
        self.last, self.timings = "", None      # for tools/tara_train
        self._start, self._job = threading.Lock(), None
        atexit.register(self.stop)

    def alive(self) -> bool:
        return bool(self.proc and self.proc.poll() is None)

    def stop(self) -> None:
        with self._start:
            proc, self.proc = self.proc, None
            if proc and proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(8)
                except subprocess.TimeoutExpired:
                    proc.kill()

    def wake(self) -> None:
        """Starts the model when it isn't running, and waits until it can answer."""
        with self._start:
            chip, options = tara_memory.chip(), self.options()
            if self.alive() and (self.chip, self.runs) == (chip, options):     # new when her training has arrived meanwhile
                return
            if self.alive():
                self.proc.terminate()
                self.proc.wait(8)
            with socket.socket() as s:
                s.bind(("127.0.0.1", 0))
                port = s.getsockname()[1]
            key = secrets.token_urlsafe(24)
            logical = os.cpu_count() or 4
            cores = logical if logical <= 4 else logical // 2      # real cores: the doubled ones don't help here
            cmd = [str(tara_files.server()), *options, "--host", "127.0.0.1", "--port", str(port), "--threads", str(min(cores, 8)),
                   "--no-ui", "--offline", "--log-disable", "--cache-ram", "0", "--n-gpu-layers", "0" if chip == "cpu" else "99", *(["--device", "none"] if chip == "cpu" else [])]
            # the key goes by environment, where other users of the PC can't read it from the list of programs
            env = {k: v for k, v in os.environ.items() if not k.upper().startswith(("LLAMA_", "HF_"))} | {"LLAMA_API_KEY": key}
            extra = {"creationflags": 0x08000000 | 0x00004000} if os.name == "nt" else {}   # no window, below normal priority
            proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env, **extra)
            self.proc, self.port, self.key, self.chip, self.runs, self.used, self.error = proc, port, key, chip, options, time.time(), ""
            self._job = _tie(proc)              # kept open for as long as the Studio lives
        for _ in range(480):                    # a cold disk needs a while for 2.7 GB
            if proc.poll() is not None:
                self.error = "The model's program stopped while starting."
                raise OSError(self.error)
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2) as r:
                    if r.status == 200:
                        threading.Thread(target=self._sleep_later, args=(proc,), name="tara-quiet", daemon=True).start()
                        return
            except (OSError, urllib.error.URLError):
                pass
            time.sleep(0.25)
        self.stop()
        raise OSError("The model did not start within two minutes.")

    def _sleep_later(self, proc) -> None:
        while proc.poll() is None and self.proc is proc:
            time.sleep(10)
            if time.time() - self.used > self.quiet and not self.busy.locked():
                self.stop()

    def say(self, body: dict) -> str:
        """One request to the model, and the text it answers with."""
        return self.message(body)["content"]

    def message(self, body: dict) -> dict:
        """The same, with the tools that the model wants to use."""
        request = urllib.request.Request(f"http://127.0.0.1:{self.port}/v1/chat/completions", json.dumps(body).encode(),
                                         {"Content-Type": "application/json", "Authorization": f"Bearer {self.key}"})
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))   # never through a proxy of the PC
        try:
            with opener.open(request, timeout=PATIENCE) as r:
                self.used = time.time()
                got = json.load(r)
        except urllib.error.HTTPError as exc:
            why = exc.read().decode("utf-8", "replace")
            raise (TooLong if "exceed" in why and "context" in why else OSError)("The model refused: " + why[:200]) from exc
        said = got["choices"][0]["message"]
        if got["choices"][0].get("finish_reason") == "length" and (got.get("usage") or {}).get("completion_tokens", 1 << 30) < body.get("max_tokens", 0):
            raise TooLong("The memory of the model was full before the answer ended.")
        self.last, self.timings = said.get("content") or "", got.get("timings")
        return said


def _tie(proc):
    """Windows: the model's program ends with the Studio, also when the Studio is closed by force."""
    if os.name != "nt":
        return None
    try:
        import ctypes
        from ctypes import wintypes as w

        class Basic(ctypes.Structure):
            _fields_ = [("a", ctypes.c_int64), ("b", ctypes.c_int64), ("flags", w.DWORD), ("c", ctypes.c_size_t), ("d", ctypes.c_size_t),
                        ("e", w.DWORD), ("f", ctypes.c_size_t), ("g", w.DWORD), ("h", w.DWORD)]

        class Limits(ctypes.Structure):
            _fields_ = [("basic", Basic), ("io", ctypes.c_uint64 * 6), ("m", ctypes.c_size_t * 4)]

        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.CreateJobObjectW.restype = w.HANDLE
        k.CreateJobObjectW.argtypes = [w.LPVOID, w.LPCWSTR]
        k.SetInformationJobObject.argtypes = [w.HANDLE, ctypes.c_int, w.LPVOID, w.DWORD]
        k.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
        limits = Limits()
        limits.basic.flags = 0x2000             # end all of them when the last handle closes
        job = k.CreateJobObjectW(None, None)
        k.SetInformationJobObject(job, 9, ctypes.byref(limits), ctypes.sizeof(limits))
        k.AssignProcessToJobObject(job, int(proc._handle))
        return job
    except (OSError, AttributeError, ValueError):
        return None
