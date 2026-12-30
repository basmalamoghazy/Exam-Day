"""The whole experiment. `python -m examday.run STAGE...` or no stage for everything.

Finished stages are kept in results/, so a stopped run continues where it was.
On a GPU, set TEACHER=microsoft/deberta-v3-large and SEEDS=0,1,2 for stronger numbers.
"""
import json
import os
import sys

import numpy as np
import torch
from sklearn.linear_model import RidgeCV
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from transformers import AutoModel, AutoTokenizer

from . import data, technical
from .classic import Classic
from .metrics import evaluate
from .model import DEVICE, Scorer, autocast, batches, encode, fine_tune, predict

STUDENT = os.environ.get("STUDENT", "sentence-transformers/all-MiniLM-L6-v2")
TEACHER = os.environ.get("TEACHER", "microsoft/deberta-v3-small")
SEEDS = [int(s) for s in os.environ.get("SEEDS", "0").split(",")]
OUT = data.HERE / "results"
CKPT = data.HERE / "checkpoints"
OUT.mkdir(exist_ok=True); CKPT.mkdir(exist_ok=True)

df = data.load()
train, val, test = (data.part(df, s) for s in ("train", "val", "test"))
tech = technical.load_technical()
QUICK = os.environ.get("QUICK") == "1"  # a few texts and one round, only to check that everything runs
if QUICK:
    train, val, test = train[:64], val[:40], test[:40]
    tech = {"pairs": tech["pairs"][:4], "unlabelled": tech["unlabelled"][:32]}


def keep(name, score, extra=None):
    """Saves predictions for every split. Choices are made on val, and test is only reported."""
    r = {"val_pred": list(map(float, score(val.text))), "test_pred": list(map(float, score(test.text)))}
    r["val"], r["test"] = evaluate(r["val_pred"], val.y), evaluate(r["test_pred"], test.y)
    r["technical"] = technical.pair_test(score, tech["pairs"])
    r.update(extra or {})
    (OUT / f"{name}.json").write_text(json.dumps(r))
    print(f"{name}: val r {r['val']['pearson']:.3f} | test r {r['test']['pearson']:.3f}, pairs {r['test']['pairs']:.3f} | technical {r['technical']['harder_version_found']:.3f}", flush=True)


def classic():
    keep("classic", Classic().fit(train.text, train.y).predict)


def frozen():
    """Transfer learning without fine-tuning: fixed embeddings plus ridge."""
    tok = AutoTokenizer.from_pretrained(STUDENT)
    enc = AutoModel.from_pretrained(STUDENT, dtype=torch.float32).to(DEVICE).eval()

    @torch.inference_mode()
    def embed(texts):
        out = []
        for k in batches(list(texts), 32):
            x = encode(tok, k)
            with autocast():
                h = enc(**{a: x[a] for a in ("input_ids", "attention_mask")}).last_hidden_state
            m = x["attention_mask"].unsqueeze(-1)
            out.append(((h * m).sum(1) / m.sum(1)).float().cpu().numpy())
        return np.concatenate(out)

    head = make_pipeline(StandardScaler(), RidgeCV(np.logspace(0, 5, 16))).fit(embed(train.text), train.y)
    keep("frozen", lambda t: head.predict(embed(t)))


def tuned(name, base, **options):
    for seed in SEEDS:
        label = name if seed == 0 else f"{name}-seed{seed}"
        if (OUT / f"{label}.json").exists():
            continue
        if QUICK:
            options["epochs"] = 1
        model, tok, history = fine_tune(base, train.text, train.y, val.text, val.y, seed=seed, **options)
        torch.save(model.state_dict(), CKPT / f"{label}.pt")
        keep(label, lambda t: predict(model, tok, t), {"history": history, "base": base})


def load_model(name, base):
    model = Scorer(base, pretrained=False)
    model.load_state_dict(torch.load(CKPT / f"{name}.pt", weights_only=True, map_location="cpu"))
    return model.to(DEVICE), AutoTokenizer.from_pretrained(base)


def distil():
    """The teacher scores technical passages, and the student learns from teachers' ratings and those."""
    teacher, tok = load_model("teacher", TEACHER)
    extra = tech["unlabelled"]
    soft = predict(teacher, tok, extra)
    own = predict(teacher, tok, train.text)
    del teacher
    texts = list(train.text) + extra
    # On rated texts, half the human score and half the teacher's, which smooths label noise.
    y = np.concatenate([0.5 * train.y.to_numpy() + 0.5 * own, soft])
    init = load_model("student-plain", STUDENT)[0]
    init.mean.fill_(float(y.mean())); init.sd.fill_(float(y.std()))
    model, tok, history = fine_tune(STUDENT, texts, y, val.text, val.y, epochs=1 if QUICK else 3, lr=3e-5, init=init)
    torch.save(model.state_dict(), CKPT / "student.pt")
    keep("student", lambda t: predict(model, tok, t), {"history": history, "base": STUDENT})


STAGES = {
    "classic": classic,
    "frozen": frozen,
    "student-plain": lambda: tuned("student-plain", STUDENT, epochs=4, lr=5e-5),
    "teacher": lambda: tuned("teacher", TEACHER, epochs=3, lr=3e-5, se=train.se, rank=0.3),
    "student": distil,
    # Ablations: what the two extra parts of the loss add, on the small model.
    "student-rank": lambda: tuned("student-rank", STUDENT, epochs=4, lr=5e-5, rank=0.3),
    "student-weighted": lambda: tuned("student-weighted", STUDENT, epochs=4, lr=5e-5, se=train.se),
}

if __name__ == "__main__":
    for stage in sys.argv[1:] or STAGES:
        if (OUT / f"{stage}.json").exists():
            print(stage, "is already done")
            continue
        print("==", stage, flush=True)
        STAGES[stage]()
