#!/usr/bin/env python3
"""Turns the learned part from Kaggle into the file that the Studio lays over the free model.

    python pack.py <folder with adapter_model.safetensors> <tara-base-q4.gguf> <tara-learned.gguf>

Needs numpy, safetensors and gguf. The converter of llama.cpp wants the whole untrained model for this and joins some
tensors that our file of the free model keeps apart, so the few steps are done here, and every shape is compared.
"""
import json
import re
import sys
from pathlib import Path

import gguf
import numpy as np
from safetensors import safe_open

NAMES = {"linear_attn.in_proj_qkv": "attn_qkv", "linear_attn.in_proj_z": "attn_gate", "linear_attn.in_proj_a": "ssm_alpha", "linear_attn.in_proj_b": "ssm_beta", "linear_attn.out_proj": "ssm_out",
         "self_attn.q_proj": "attn_q", "self_attn.k_proj": "attn_k", "self_attn.v_proj": "attn_v", "self_attn.o_proj": "attn_output", "mlp.gate_proj": "ffn_gate", "mlp.up_proj": "ffn_up", "mlp.down_proj": "ffn_down"}


def order(keys: int, values: int, wide: int) -> np.ndarray:
    """The file for the Studio puts the value heads in another order: first the first head of each key, then the second."""
    return np.arange(values * wide).reshape(keys, values // keys, wide).transpose(1, 0, 2).reshape(-1)


def main(folder: Path, base: Path, out: Path) -> None:
    about = json.loads((folder / "adapter_config.json").read_text("utf-8"))
    free = gguf.GGUFReader(str(base))
    shapes = {t.name: [int(n) for n in t.shape] for t in free.tensors}                  # [in, out]
    writer = gguf.GGUFWriter(str(out), bytes(free.fields["general.architecture"].parts[-1]).decode())
    writer.add_type(gguf.GGUFType.ADAPTER)
    writer.add_string(gguf.Keys.Adapter.TYPE, "lora")
    writer.add_float32(gguf.Keys.Adapter.LORA_ALPHA, float(about["lora_alpha"]))
    keys, parts = 16, {}                                                                # 16 heads for keys in Qwen3.5 4B, the file does not say it
    with safe_open(str(folder / "adapter_model.safetensors"), "np") as f:
        for name in f.keys():
            if "visual" in name:
                continue
            m = re.search(r"layers\.(\d+)\.(.+?)\.lora_([AB])(?:\.default)?\.weight$", name)
            if not m or m[2] not in NAMES:
                raise SystemExit(f"unknown part: {name}")
            parts.setdefault(f"blk.{m[1]}.{NAMES[m[2]]}.weight", {})[m[3]] = f.get_tensor(name).astype(np.float32)
    for name, p in sorted(parts.items()):
        a, b, short = p["A"], p["B"], name.split(".")[2]
        if name not in shapes or shapes[name] != [a.shape[1], b.shape[0]]:
            raise SystemExit(f"{name} does not fit the free model: {shapes.get(name)} and {[a.shape[1], b.shape[0]]}")
        values = shapes[re.sub(r"\.\w+\.weight$", ".ssm_alpha.weight", name)][1] if short in ("attn_qkv", "attn_gate", "ssm_alpha", "ssm_beta", "ssm_out") else 0
        if values and values != keys:
            wide = shapes[re.sub(r"\.\w+\.weight$", ".attn_gate.weight", name)][1] // values
            if short == "attn_qkv":
                first = b.shape[0] - values * wide
                b = np.concatenate([b[:first], b[first:][order(keys, values, wide)]])
            elif short == "attn_gate":
                b = b[order(keys, values, wide)]
            elif short == "ssm_out":
                a = a[:, order(keys, values, wide)]
            else:
                b = b[order(keys, values, 1)]
        writer.add_tensor(name + ".lora_a", np.ascontiguousarray(a).astype(np.float16))
        writer.add_tensor(name + ".lora_b", np.ascontiguousarray(b).astype(np.float16))
    writer.write_header_to_file()
    writer.write_kv_data_to_file()
    writer.write_tensors_to_file()
    writer.close()
    print(f"{len(parts)} parts, {out.stat().st_size / 1e6:.0f} MB")


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:4]))
