#!/usr/bin/env python3
"""Writes notebook.ipynb for Kaggle: python tools/tara_train/make_notebook.py <commit whose examples it takes>"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
COMMIT = sys.argv[1]
WORDS = """# Training Tara

What you do:

1. On the right, under **Session options**: **Accelerator** = `GPU T4 x2` and **Internet** = on. Kaggle asks for a verified phone number for both.
2. At the top right press **Save Version**, choose **Save & Run All (Commit)**, then **Save**. You can close the page; it goes on without you.
3. After about 4 to 9 hours open this notebook again, tab **Output**. Download `tara-learned.zip` (the part that was learned, small) and `report.md` (the marks before and after). The big file `tara-4b-q4_k_m.gguf` is the same as one whole model; you only need it if you are asked for it.

The examples are made by a program; none of your chats are among them. The run uses part of the 30 free GPU hours that Kaggle gives each week."""
CHECK = """import subprocess
gpu = subprocess.run("nvidia-smi --query-gpu=name --format=csv,noheader", shell=True, capture_output=True, text=True).stdout.strip()
print(gpu or "no graphics card")
assert "T4" in gpu, "Please choose the accelerator GPU T4 x2 on the right under Session options, then start again."
"""
GET = f"""import urllib.request
from pathlib import Path
Path("/tmp/school").mkdir(exist_ok=True)
for name in ("train.py", "orders.jsonl.xz", "talk.jsonl.xz", "test.jsonl.xz"):
    urllib.request.urlretrieve(f"https://raw.githubusercontent.com/KSHNKMRJHA/Antariksha/{COMMIT}/tools/tara_train/{{name}}", f"/tmp/school/{{name}}")
    print(name, Path(f"/tmp/school/{{name}}").stat().st_size)
"""
INSTALL = """%%capture installed
!pip install --upgrade -qqq uv
!uv pip install --system -qqq unsloth
!uv pip install --system --upgrade --no-deps "tokenizers>=0.22.0,<=0.23.0" trl==0.22.2 unsloth unsloth_zoo
!uv pip install --system transformers==5.2.0
!unsloth install-kernels
!uv pip install --system --no-deps --upgrade "torchao>=0.16.0"
"""
RUN = "!cd /tmp/school && python -u train.py --out /kaggle/working --hours 8"
END = """from pathlib import Path
report = Path("/kaggle/working/report.md")
assert report.exists(), "The training did not come to its end; the lines above say why."
print(report.read_text())
!ls -la /kaggle/working
"""


def cell(kind, text):
    lines = text.strip("\n").splitlines(keepends=True)
    return {"cell_type": kind, "metadata": {}, "source": lines} | ({"execution_count": None, "outputs": []} if kind == "code" else {})


book = {"cells": [cell("markdown", WORDS), *(cell("code", c) for c in (CHECK, GET, INSTALL, "print(installed.stdout[-1500:])", RUN, END))],
        "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}, "language_info": {"name": "python"}, "accelerator": "GPU",
                     "kaggle": {"accelerator": "nvidiaTeslaT4", "isGpuEnabled": True, "isInternetEnabled": True, "language": "python", "sourceType": "notebook", "dataSources": []}}, "nbformat": 4, "nbformat_minor": 5}
(HERE / "notebook.ipynb").write_text(json.dumps(book, indent=1), "utf-8")
