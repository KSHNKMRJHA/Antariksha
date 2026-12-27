#!/usr/bin/env python3
"""Teaches Tara with the examples of this folder. Made for a Kaggle notebook (notebook.ipynb) with "GPU T4 x2".

    python train.py --out /kaggle/working                 the real thing
    python train.py --small --out /tmp/try                a try on any computer: tiny model, a few examples, says little about quality

What it does, one after the other: loads the free model, tests it, lets it answer the open examples itself, learns, tests
again, writes report.md and the result. It measures its own speed first and takes only as many examples as fit in --hours.
"""
import argparse
import gc
import json
import lzma
import math
import os
import random
import re
import shutil
import time
from pathlib import Path

os.environ.setdefault("CUDA_VISIBLE_DEVICES", "0")              # one card does the whole work; two would only wait for each other
HERE = Path(__file__).parent
T0 = time.time()


def say(*words):
    print(f"[{(time.time() - T0) / 60:6.1f} min]", *words, flush=True)


def read(name):
    with lzma.open(HERE / name, "rt", encoding="utf-8") as f:
        return [json.loads(line) for line in f]


def load(a):
    if a.small:                                                 # without a graphics card Unsloth only loads the part for text
        from unsloth import FastLanguageModel
        model, tok = FastLanguageModel.from_pretrained(a.base, max_seq_length=a.longest, load_in_4bit=False, text_only=True)
        return FastLanguageModel.get_peft_model(model, r=8, lora_alpha=8, lora_dropout=0, bias="none", use_gradient_checkpointing="unsloth", random_state=27), tok, tok
    from unsloth import FastVisionModel
    model, tok = FastVisionModel.from_pretrained(a.base, max_seq_length=a.longest, load_in_4bit=False, use_gradient_checkpointing="unsloth")
    model = FastVisionModel.get_peft_model(model, finetune_vision_layers=False, finetune_language_layers=True, finetune_attention_modules=True, finetune_mlp_modules=True, r=16, lora_alpha=16, lora_dropout=0, bias="none", random_state=27)
    inner = getattr(tok, "tokenizer", tok)
    if not inner.chat_template:
        inner.chat_template = tok.chat_template
    return model, inner, tok


def ready(model, small, learn):
    if not small:
        from unsloth import FastVisionModel
        (FastVisionModel.for_training if learn else FastVisionModel.for_inference)(model)
    model.train(learn)


def ask_text(tok, messages, tools=None):
    return tok.apply_chat_template(messages, tools=tools or None, tokenize=False, add_generation_prompt=True, enable_thinking=False)


def answer_text(tok, messages, tools=None):
    """The last message the way the model has to write it, without what stands before it."""
    whole = tok.apply_chat_template(messages, tools=tools or None, tokenize=False, enable_thinking=False)
    last = whole.rsplit("<|im_start|>assistant\n", 1)[1]
    return re.sub(r"^<think>.*?</think>\s*", "", last, flags=re.S).rstrip("\n")


def answers(model, tok, asks, most, size, until=None):
    """The model's own answers to a list of texts, short ones first; stops at the time ``until``."""
    import torch
    out, order = [None] * len(asks), sorted(range(len(asks)), key=lambda i: len(asks[i]))
    tok.padding_side = "left"
    stop = [tok.convert_tokens_to_ids("<|im_end|>"), tok.convert_tokens_to_ids("<|endoftext|>")]
    at = shown = 0
    while at < len(order):
        if until and time.time() > until:
            say(f"time is up, {at} of {len(order)} answers")
            break
        some = order[at:at + size]
        x = tok([asks[i] for i in some], return_tensors="pt", padding=True, add_special_tokens=False).to(model.device)
        try:
            with torch.inference_mode():
                y = model.generate(**x, max_new_tokens=most, do_sample=False, use_cache=True, eos_token_id=stop, pad_token_id=tok.pad_token_id)
        except torch.cuda.OutOfMemoryError:
            if size == 1:
                raise
            size = max(1, size // 2)
            say(f"too much for this card; now {size} at a time")
            gc.collect()
            torch.cuda.empty_cache()
            continue
        for i, row in zip(some, y[:, x["input_ids"].shape[1]:]):
            ids = row.tolist()
            ends = [k for k, t in enumerate(ids) if t in stop]
            out[i] = tok.decode(ids[:ends[0]], skip_special_tokens=False).strip() if ends else None      # an answer cut in the middle is no example
        at += len(some)
        if at - shown >= 100 or at == len(order):
            shown = at
            say(f"{at} of {len(order)}")
    return out


def same(kind, want, got):
    if got is None:
        return False
    want = want.replace("<|im_end|>", "").strip()
    if kind == "order":
        try:
            return json.loads(want) == json.loads(got)
        except ValueError:
            return False
    names = [re.search(r"<function=(\w+)>", s) for s in (want, got)]
    if not names[0]:
        return not names[1]
    if not names[1] or names[0][1] != names[1][1]:
        return False
    if names[0][1] not in ("studio_data", "travel_time"):
        return True                                             # a sum or words to look up may be written in more than one way
    pick = lambda s: dict(re.findall(r"<parameter=(source|to|by)>\s*(.*?)\s*</parameter>", s, re.S))
    return pick(want) == pick(got)


def test(model, tok, tests, size):
    got = answers(model, tok, [t["ask"] for t in tests], 160, size)
    marks = {}
    for t, g in zip(tests, got):
        good = same(t["type"], t["want"], g)
        a, b = marks.get(t["kind"], (0, 0))
        marks[t["kind"]] = (a + good, b + 1)
    return marks, got


def general(many):
    """Questions about everything, from two free collections (Apache 2.0). The model answers them itself, so that it stays what it was."""
    from datasets import load_dataset
    R, out = random.Random(5), []
    try:
        rows = load_dataset("CohereLabs/aya_dataset", "default", split="train")
        by = {"English": [], "Hindi": []}
        for lang, text in zip(rows["language"], rows["inputs"]):
            if lang in by and 12 < len(text) < 320:
                by[lang].append(text)
        for lang, share in (("English", .4), ("Hindi", .25)):
            out += R.sample(by[lang], min(len(by[lang]), int(many * share)))
        rows = load_dataset("OpenAssistant/oasst2", split="train")
        texts = [r["text"] for r in rows if r["role"] == "prompter" and not r["parent_id"] and r["lang"] == "en" and 12 < len(r["text"]) < 320]
        out += R.sample(texts, min(len(texts), many - len(out)))
    except Exception as e:                                      # no internet or a collection has moved: go on with our own examples
        say("general questions not loaded:", repr(e)[:300])
    R.shuffle(out)
    return out


class Rows(list):
    """Ready examples for the trainer."""


def lesson(tok, x):
    """Question and answer as numbers; only the answer counts for learning."""
    q = tok(text=ask_text(tok, x["messages"][:-1], x.get("tools")), add_special_tokens=False)["input_ids"]
    w = tok(text=answer_text(tok, x["messages"], x.get("tools")), add_special_tokens=False)["input_ids"]
    if w[-1] != tok.convert_tokens_to_ids("<|im_end|>"):
        raise SystemExit("an answer does not end as it should: " + repr(tok.decode(w[-8:])))
    return {"input_ids": q + w, "attention_mask": [1] * (len(q) + len(w)), "labels": [-100] * len(q) + w, "length": len(q) + len(w)}


def write(model, tok, a):
    """Writes down what was learned."""
    model.save_pretrained(str(a.out / "adapter"))
    tok.save_pretrained(str(a.out / "adapter"))
    shutil.make_archive(str(a.out / "tara-learned"), "zip", a.out / "adapter")


def pad(tok):
    import torch

    def join(rows):
        longest = max(len(r["input_ids"]) for r in rows)
        fill = lambda key, empty: torch.tensor([r[key] + [empty] * (longest - len(r[key])) for r in rows])
        return {"input_ids": fill("input_ids", tok.pad_token_id), "attention_mask": fill("attention_mask", 0), "labels": fill("labels", -100)}
    return join


def learn(model, tok, rows, a, steps=-1, epochs=2.0, rate=1e-4, save=True):
    import torch
    from transformers import Trainer, TrainingArguments
    gpu = torch.cuda.is_available()                            # a T4 calculates this model in float32: half precision gives no numbers any more (Unsloth, Qwen3.5)
    args = TrainingArguments(output_dir=str(a.out / "steps"), per_device_train_batch_size=a.batch, gradient_accumulation_steps=max(1, (2 if a.small else 8) // a.batch), max_steps=steps, num_train_epochs=epochs, learning_rate=rate, warmup_steps=20 if steps < 0 else 1, lr_scheduler_type="cosine",
                             weight_decay=.01, fp16=False, bf16=gpu and torch.cuda.is_bf16_supported(including_emulation=False), logging_steps=20, save_strategy="steps" if save else "no", save_steps=150, save_total_limit=2, save_only_model=True, report_to="none",
                             train_sampling_strategy="group_by_length", remove_unused_columns=False, seed=27, use_cpu=not gpu, dataloader_num_workers=0)

    class School(Trainer):
        """Works out the guesses only where the answer stands. For the long question before it they are not needed and would fill the card."""

        def compute_loss(self, model, inputs, return_outputs=False, num_items_in_batch=None, **_):
            labels = inputs["labels"]
            first = int((labels != -100).any(0).nonzero()[0])
            many = labels.shape[1] - first + 1
            out = model(input_ids=inputs["input_ids"], attention_mask=inputs["attention_mask"], logits_to_keep=many)
            guess, right = out.logits[:, -many:-1].float(), labels[:, first:]
            loss = torch.nn.functional.cross_entropy(guess.reshape(-1, guess.shape[-1]), right.reshape(-1), ignore_index=-100, reduction="sum") / (num_items_in_batch or (right != -100).sum())
            return (loss, out) if return_outputs else loss

    t = time.time()
    done = School(model=model, args=args, train_dataset=rows, data_collator=pad(tok)).train()
    if not math.isfinite(done.training_loss):
        raise SystemExit("The numbers got out of hand while learning (loss is not a number).")
    return time.time() - t, done.training_loss


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default="")
    ap.add_argument("--out", type=Path, default=Path("/kaggle/working"))
    ap.add_argument("--work", type=Path, default=Path("/tmp/tara"))
    ap.add_argument("--hours", type=float, default=8.0, help="for everything; Kaggle ends a run after 12")
    ap.add_argument("--general", type=int, default=2600)
    ap.add_argument("--longest", type=int, default=4096)
    ap.add_argument("--batch", type=int, default=2)
    ap.add_argument("--small", action="store_true")
    a = ap.parse_args()
    a.base = a.base or ("Qwen/Qwen3.5-0.8B" if a.small else "unsloth/Qwen3.5-4B")
    a.out.mkdir(parents=True, exist_ok=True)
    a.work.mkdir(parents=True, exist_ok=True)
    R = random.Random(27)
    model, tok, whole = load(a)
    say("model ready:", a.base)

    orders, talk, unseen = read("orders.jsonl.xz"), read("talk.jsonl.xz"), read("test.jsonl.xz")
    teacher, talk = talk[0]["teacher"], talk[1:]
    short = talk[0]["messages"][0]["content"]
    if a.small:
        orders, talk, unseen, a.general, teacher = R.sample(sorted(orders, key=lambda x: len(json.dumps(x)))[:60], 6), R.sample(sorted(talk, key=lambda x: len(json.dumps(x)))[:60], 9), R.sample(unseen, 2), 2, short

    # some questions are kept back for the test; their very words never appear among the lessons
    texts = sorted({x["text"] for x in talk if not x.get("own")})
    back = set(R.sample(texts, len(texts) // 8))
    kept = [x for x in talk if x["text"] in back and not x.get("own")]                        # the open ones have no answer to compare with
    talk = [x for x in talk if x["text"] not in back]
    tests = [{"type": "order", "kind": f"order, {x['kind']}", "ask": ask_text(tok, x["messages"][:-1]), "want": answer_text(tok, x["messages"])} for x in R.sample(unseen, min(len(unseen), 180))]
    tests += [{"type": "talk", "kind": f"question, {x['kind']}", "ask": ask_text(tok, x["messages"][:-1], x["tools"]), "want": answer_text(tok, x["messages"], x["tools"])} for x in R.sample(kept, min(len(kept), 100))]
    say(f"{len(orders)} orders, {len(talk)} questions, {len(tests)} tests")

    # a rehearsal of every step with two examples, so that a fault shows in the first minutes and not after hours
    ready(model, a.small, False)
    answers(model, tok, [t["ask"] for t in tests[:2]], 8, 2)
    ready(model, a.small, True)
    learn(model, tok, Rows(sorted((lesson(tok, x) for x in orders[:40]), key=lambda r: r["length"])[:4]), a, steps=1, rate=1e-6, save=False)
    write(model, tok, a)
    ready(model, a.small, False)
    say("rehearsal done, every step works; from here on it takes hours")

    before, _ = test(model, tok, tests, 2 if a.small else 8)
    say("before:", before)

    # the open examples: the untrained model answers with its long instructions, and learns the same answer with the short ones
    asks = [(x["messages"], x["tools"], x["kind"]) for x in talk if x.get("own")]
    asks += [([{"role": "system", "content": short}, {"role": "user", "content": t}], None, "general") for t in general(a.general)]
    said = answers(model, tok, [ask_text(tok, [{"role": "system", "content": teacher}] + m[1:] if k != "general" else m, tools) for m, tools, k in asks], 40 if a.small else 380, 2 if a.small else 12, time.time() + a.hours * 3600 * .3)
    own = [{"kind": k, "messages": m + [{"role": "assistant", "content": s}], "tools": tools} for (m, tools, k), s in zip(asks, said) if s and "<tool_call>" not in s and "<think>" not in s]
    say(f"{len(own)} of {len(asks)} answers of its own")

    rows, long_ = Rows(), 0
    for x in orders + [t for t in talk if not t.get("own")] + own:
        one = lesson(tok, x)
        if one["length"] > a.longest:
            long_ += 1
        else:
            rows.append(one)
    R.shuffle(rows)
    say(f"{len(rows)} lessons, {sum(r['length'] for r in rows) / 1e6:.1f} million pieces of text, {long_} too long")

    ready(model, a.small, True)
    if a.small:
        spent, loss = learn(model, tok, Rows(sorted(rows, key=lambda r: r["length"])[:4]), a, steps=2, save=False)
        epochs = 0
    else:
        import torch
        while True:                                                                             # the longest lessons must fit; the first steps are slow and don't count for the speed
            try:
                learn(model, tok, Rows(sorted(rows, key=lambda r: -r["length"])[:16]), a, steps=2, rate=1e-6, save=False)
                break
            except torch.cuda.OutOfMemoryError:
                if a.batch == 1 and a.longest <= 2048:
                    raise
                if a.batch == 1:
                    a.longest = a.longest * 3 // 4
                    rows = Rows(r for r in rows if r["length"] <= a.longest)
                a.batch = 1
                say(f"too much for this card; now one by one, up to {a.longest} pieces of text")
            gc.collect()
            torch.cuda.empty_cache()
        spent, _ = learn(model, tok, Rows(rows[100:260]), a, steps=16, rate=1e-6, save=False)
        each = spent / 128
        left = a.hours * 3600 - (time.time() - T0) - 3000                                       # for the test after it and for writing the files
        epochs = min(2.0, left / (each * len(rows)))
        say(f"{each:.2f} seconds a lesson, {epochs:.2f} times through all of them")
        if epochs < .5:
            keep = int(len(rows) * max(epochs, .2) / .5)
            rows, epochs = Rows(rows[:keep]), .5 if keep < len(rows) else epochs
        spent, loss = learn(model, tok, rows, a, epochs=epochs)
    say(f"learned in {spent / 60:.0f} minutes, loss {loss:.3f}")
    write(model, tok, a)
    say("the learned part is safe in", a.out / "tara-learned.zip")

    ready(model, a.small, False)
    after, got = test(model, tok, tests, 2 if a.small else 8)
    say("after:", after)
    total = lambda m, w: (sum(v[0] for k, v in m.items() if k.startswith(w)), sum(v[1] for k, v in m.items() if k.startswith(w)))
    lines = ["# Tara, before and after", "", f"Model {a.base}, {len(rows)} lessons, {epochs:.2f} times through, loss {loss:.3f}, {(time.time() - T0) / 3600:.1f} hours.", "Windows, switches and questions of this test were not in the lessons.", "", "| Kind | before | after |", "|---|---|---|"]
    lines += [f"| {k} | {before[k][0]} of {before[k][1]} | {after[k][0]} of {after[k][1]} |" for k in sorted(before)]
    lines += [f"| **all {w}s** | {total(before, w)[0]} of {total(before, w)[1]} | {total(after, w)[0]} of {total(after, w)[1]} |" for w in ("order", "question")]
    (a.out / "report.md").write_text("\n".join(lines) + "\n", "utf-8")
    with open(a.out / "misses.jsonl", "w", encoding="utf-8") as f:
        for t, g in zip(tests, got):
            if not same(t["type"], t["want"], g):
                f.write(json.dumps({"kind": t["kind"], "ask": t["ask"][-1500:], "want": t["want"], "got": g}, ensure_ascii=False) + "\n")
    print("\n".join(lines), flush=True)
    shutil.rmtree(a.out / "steps", ignore_errors=True)
    if a.small:
        return
    try:
        model.save_pretrained_gguf(str(a.work / "gguf"), whole, quantization_method="q4_k_m")
        for f in sorted(a.work.rglob("*.gguf")) + sorted(Path(".").glob("*.gguf")):
            if "mmproj" not in f.name.lower() and "q4_k_m" in f.name.lower():
                shutil.move(str(f), a.out / "tara-4b-q4_k_m.gguf")
                say("written:", a.out / "tara-4b-q4_k_m.gguf")
                break
        else:
            say("no finished file found; tara-learned.zip is enough, the rest can be made from it")
    except Exception as e:
        say("the big file could not be made here; tara-learned.zip is enough, the rest can be made from it.", repr(e)[:500])


if __name__ == "__main__":
    main()
