"""Turns the student into a small int8 ONNX file for the browser, and checks what that costs."""
import json
import shutil
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.shape_inference import quant_pre_process
from transformers import AutoTokenizer

from . import data
from .metrics import evaluate
from .model import MAX_TOKENS, Scorer

APP = data.HERE.parent
WORK = data.HERE / "checkpoints"

# Written for this test. The browser must give the same token ids and nearly the same scores.
SAMPLES = [
    "The dog ran to the park. It was a sunny day, and the dog was happy! Sam threw the ball. The dog ran after it.",
    "The second law of thermodynamics states that the entropy of an isolated system never decreases. Consequently, no heat engine operating between two reservoirs can be more efficient than a reversible engine.",
    "Kirchhoff\u2019s current law says that the sum of the currents entering a node equals the sum leaving it. We don't need to know what\u2019s inside each element, e.g. a resistor, capacitor, or source.",
    "A beam in bending carries tension on one side and compression on the other; between them lies the neutral axis, where the stress is zero. The bending stress \u03c3 = My/I grows linearly with the distance from this axis, up to 250 MPa.",
    "Notwithstanding considerable methodological heterogeneity, contemporary epistemological scholarship interrogates presuppositions underlying institutional legitimacy \u2014 thereby problematising na\u00efve distinctions between description and prescription.",
    "Schr\u00f6dinger's \"wave function\" \u4e2d\u6587 \u0645\u0631\u062d\u0628\u0627 <b>100%</b> $5+3=8$ C++ \u221ax \u2264 10\u207b\u00b3 re-entry\tO(n^2)",
    "word " * 400,
]


def session_scores(path, tok, texts):
    s = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    out = []
    for t in texts:
        x = tok(t, truncation=True, max_length=MAX_TOKENS, return_tensors="np")
        out.append(float(s.run(None, {k: x[k].astype(np.int64) for k in ("input_ids", "attention_mask")})[0][0]))
    return np.array(out)


def main(name="student", base="sentence-transformers/all-MiniLM-L6-v2"):
    model = Scorer(base, pretrained=False)
    model.encoder.set_attn_implementation("eager")
    if name != "untrained":
        model.load_state_dict(torch.load(WORK / f"{name}.pt", weights_only=True, map_location="cpu"))
    model.eval()
    tok = AutoTokenizer.from_pretrained(base)
    full, small = WORK / "model.onnx", WORK / "model.int8.onnx"
    x = tok(["Two short texts.", "They only show the shape."], return_tensors="pt", padding=True)
    torch.onnx.export(model, (x["input_ids"], x["attention_mask"]), str(full), dynamo=False, opset_version=17,
                      input_names=["input_ids", "attention_mask"], output_names=["score"],
                      dynamic_axes={"input_ids": {0: "n", 1: "t"}, "attention_mask": {0: "n", 1: "t"}, "score": {0: "n"}})
    quant_pre_process(str(full), str(WORK / "pre.onnx"), skip_symbolic_shape=True)
    quantize_dynamic(str(WORK / "pre.onnx"), str(small), weight_type=QuantType.QInt8, per_channel=True, reduce_range=True)
    print(f"size: {full.stat().st_size / 1e6:.1f} MB -> {small.stat().st_size / 1e6:.1f} MB")

    out = {"float_mb": full.stat().st_size / 1e6, "int8_mb": small.stat().st_size / 1e6}
    if name != "untrained":
        test = data.part(data.load(), "test")
        a, b = session_scores(full, tok, test.text), session_scores(small, tok, test.text)
        out |= {"float": evaluate(a, test.y), "int8": evaluate(b, test.y), "mean_change": float(np.mean(np.abs(a - b)))}
        print(f"test r: float {out['float']['pearson']:.4f}, int8 {out['int8']['pearson']:.4f}, scores move by {out['mean_change']:.3f}")
        (data.HERE / "results" / "export.json").write_text(json.dumps(out))
    target = APP / "public" / "transformer"
    target.mkdir(parents=True, exist_ok=True)
    (APP / "tests").mkdir(exist_ok=True)
    shutil.copy(small, target / "model.onnx")
    vocab = [w for w, _ in sorted(tok.get_vocab().items(), key=lambda p: p[1])]
    (target / "vocab.txt").write_text("\n".join(vocab) + "\n", encoding="utf-8")
    ids = [tok(t, truncation=True, max_length=MAX_TOKENS)["input_ids"] for t in SAMPLES]
    scores = session_scores(small, tok, SAMPLES)
    (APP / "tests" / "transformer.json").write_text(json.dumps([{"text": t, "ids": i, "score": float(s)} for t, i, s in zip(SAMPLES, ids, scores)]))


if __name__ == "__main__":
    main(*sys.argv[1:])
