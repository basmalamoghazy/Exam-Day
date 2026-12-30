"""Technical text from Wikipedia. CLEAR has school texts only, so this does two jobs.

1. An outside test: the same article in Simple English and in full English. The full
   one should score harder. Nobody rated these texts, so this is a proxy, not a label.
2. Unlabelled technical passages, which the teacher model scores so that the small
   student model learns how technical writing behaves (see distil in run.py).

The two parts share no articles, and articles used in CLEAR are left out of the test.
"""
import json
import re

import numpy as np

from .data import HERE, load

BASE = "https://huggingface.co/datasets/wikimedia/wikipedia/resolve/main"
FILES = {"simple": "20231101.simple/train-00000-of-00001.parquet", "full": "20231101.en/train-00000-of-00041.parquet"}
TERMS = re.compile(r"\b(?:engineer|physic|voltage|electr|mechanic|thermodynam|algorithm|mathemat|equation|circuit|velocity|semiconduct|alloy|comput|chemi|theorem|energy|frequency|molecul)", re.I)
NOT_TECHNICAL = re.compile(r"\b(?:born|singer|band|album|football|village|municipality|census|film|politician|university is)\b", re.I)
OUT = HERE / "data" / "technical.json"


def passages(text: str, limit: int, size: int = 170) -> list[str]:
    """Blocks of about 170 words made of whole sentences, like the CLEAR excerpts."""
    text = re.split(r"\n(?:See also|References|Related pages|External links|Notes|Further reading|Bibliography|Other websites|Sources)\s*\n", text)[0]
    out, part, n = [], [], 0
    for para in text.split("\n"):
        if len(para.split()) < 15:  # headings, lists and loose formulas
            continue
        for s in re.split(r"(?<=[.!?])\s+", para):
            part.append(s); n += len(s.split())
            if n >= size:
                out.append(" ".join(part)[:2000]); part, n = [], 0
            if len(out) == limit:
                return out
    return out


def build(folder: str | None = None):
    import pandas as pd
    read = lambda k: pd.read_parquet(f"{folder}/{k}.parquet" if folder else f"{BASE}/{FILES[k]}", columns=["title", "text"])
    simple, full = read("simple"), read("full")
    technical = full[full.text.str[:500].str.contains(TERMS) & ~full.text.str[:500].str.contains(NOT_TECHNICAL)]
    technical = technical[technical.text.str.count(TERMS) >= 15]
    clear = " || ".join(load().title.str.lower())
    pairs = []
    both = technical.merge(simple, on="title", suffixes=("_full", "_simple"))
    for r in both.itertuples():
        a, b = passages(r.text_simple, 3), passages(r.text_full, 3)
        if a and b and r.title.lower() not in clear:
            pairs.append({"title": r.title, "simple": a, "full": b})
    used = set(both.title)
    rest = technical[~technical.title.isin(used)].sample(frac=1, random_state=0)
    unlabelled = [p for t in rest.text for p in passages(t, 2)][:2200]
    easy = simple[simple.text.str[:500].str.contains(TERMS) & ~simple.title.isin(used) & ~simple.text.str[:500].str.contains(NOT_TECHNICAL)]
    unlabelled += [p for t in easy.sample(frac=1, random_state=0).text for p in passages(t, 1)][:600]
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({"pairs": pairs, "unlabelled": unlabelled}))
    print(len(pairs), "article pairs,", len(unlabelled), "unlabelled passages")


def load_technical() -> dict:
    if not OUT.exists():
        build()
    return json.loads(OUT.read_text())


def pair_test(score, pairs) -> dict:
    """Share of articles whose full version scores harder than the Simple English one."""
    flat = [t for p in pairs for t in p["simple"] + p["full"]]
    s = iter(np.asarray(score(flat), float))
    wins, gaps = [], []
    for p in pairs:
        a = np.mean([next(s) for _ in p["simple"]])
        b = np.mean([next(s) for _ in p["full"]])
        wins.append(b > a); gaps.append(b - a)
    half = 1.96 * float(np.std(wins) / len(wins) ** 0.5)
    return {"harder_version_found": float(np.mean(wins)), "plus_minus": half, "articles": len(wins), "mean_gap": float(np.mean(gaps))}
