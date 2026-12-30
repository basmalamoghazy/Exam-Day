"""A transformer encoder with mean pooling and one linear layer: text in, one score out."""
import contextlib
import math
import random
import time

import numpy as np
import torch
from torch import nn
from transformers import AutoConfig, AutoModel, AutoTokenizer

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
MAX_TOKENS = 256


class Scorer(nn.Module):
    def __init__(self, name: str, mean: float = 0.0, sd: float = 1.0, pretrained: bool = True):
        super().__init__()
        self.encoder = AutoModel.from_pretrained(name, dtype=torch.float32) if pretrained else AutoModel.from_config(AutoConfig.from_pretrained(name))
        self.head = nn.Linear(self.encoder.config.hidden_size, 1)
        nn.init.normal_(self.head.weight, std=0.02)
        nn.init.zeros_(self.head.bias)
        # The network predicts a standardised score. These turn it back into CLEAR units.
        self.register_buffer("mean", torch.tensor(float(mean)))
        self.register_buffer("sd", torch.tensor(float(sd)))

    def forward(self, input_ids, attention_mask):
        hidden = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        mask = attention_mask.unsqueeze(-1).to(hidden.dtype)
        pooled = (hidden * mask).sum(1) / mask.sum(1).clamp(min=1)
        return self.head(pooled).squeeze(-1).float() * self.sd + self.mean


def autocast():
    # Free Colab GPUs (T4) can't do bfloat16 natively. Full precision is safe and fast enough.
    if DEVICE == "cuda" and not torch.cuda.is_bf16_supported(including_emulation=False):
        return contextlib.nullcontext()
    if DEVICE == "cuda":
        return torch.autocast("cuda", dtype=torch.bfloat16)
    return torch.autocast("cpu", dtype=torch.bfloat16)


def seed_all(seed: int):
    random.seed(seed); np.random.seed(seed); torch.manual_seed(seed)


def batches(order, size):
    for k in range(0, len(order), size):
        yield order[k:k + size]


def encode(tok, texts):
    return tok(list(texts), truncation=True, max_length=MAX_TOKENS, padding=True, return_tensors="pt").to(DEVICE)


@torch.inference_mode()
def predict(model, tok, texts, size: int = 32) -> np.ndarray:
    model.eval()
    texts = list(texts)
    order = np.argsort([len(t) for t in texts])
    out = np.zeros(len(texts))
    for k in batches(order, size):
        x = encode(tok, [texts[i] for i in k])
        with autocast():
            out[k] = model(x["input_ids"], x["attention_mask"]).float().cpu().numpy()
    return out


def loss_fn(pred, target, sd, se=None, rank: float = 0.0):
    """Squared error, optionally trusting unsure labels less, plus an optional ranking part."""
    err = ((pred - target) / sd) ** 2
    if se is not None:
        w = 1 / (0.25 + se ** 2)
        err = err * w / w.mean()
    loss = err.mean()
    if rank > 0:
        # RankNet: for every pair in the batch, the harder text should score higher.
        d_pred, d_true = pred[:, None] - pred[None], target[:, None] - target[None]
        keep = d_true > 0.25
        if keep.any():
            loss = loss + rank * nn.functional.softplus(-2 * d_pred[keep] / sd).mean()
    return loss


def fine_tune(name, texts, y, val_texts, val_y, *, epochs=4, lr=3e-5, size=16, seed=0, se=None, rank=0.0,
              layer_decay=0.9, init=None, log=print):
    """Trains one model and keeps the epoch that is best on validation."""
    seed_all(seed)
    tok = AutoTokenizer.from_pretrained(name)
    texts, y = list(texts), np.asarray(y, np.float32)
    model = (init or Scorer(name, y.mean(), y.std())).to(DEVICE)
    # Lower layers hold general language knowledge, so they learn more slowly.
    layers = model.encoder.config.num_hidden_layers
    groups = {}
    for n, p in model.named_parameters():
        depth = layers + 1 if n.startswith("head") else next((int(b) + 1 for a, b in zip(n.split("."), n.split(".")[1:]) if a == "layer" and b.isdigit()), 0)
        decay = 0.0 if p.ndim < 2 else 0.01
        g = groups.setdefault((depth, decay), {"params": [], "weight_decay": decay,
                                               "lr": lr * layer_decay ** (layers + 1 - depth) * (5 if n.startswith("head") else 1)})
        g["params"].append(p)
    opt = torch.optim.AdamW(groups.values())
    steps = math.ceil(len(texts) / size) * epochs
    warm = max(1, steps // 10)
    sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min(1, (s + 1) / warm) * max(0.02, (steps - s) / max(1, steps - warm)) if s >= warm else (s + 1) / warm)
    rng = np.random.default_rng(seed)
    best, state, history = -1.0, None, []
    for epoch in range(epochs):
        model.train()
        start, total = time.time(), 0.0
        # Similar lengths go together, which wastes less time on padding.
        order = rng.permutation(len(texts))
        chunks = [sorted(c, key=lambda i: len(texts[i])) for c in batches(order, size * 16)]
        todo = [b for c in chunks for b in batches(c, size)]
        rng.shuffle(todo)
        for k in todo:
            k = np.asarray(k)
            x = encode(tok, [texts[i] for i in k])
            target = torch.tensor(y[k], device=DEVICE)
            weight = torch.tensor(np.asarray(se, np.float32)[k], device=DEVICE) if se is not None else None
            with autocast():
                pred = model(x["input_ids"], x["attention_mask"])
            loss = loss_fn(pred, target, model.sd, weight, rank)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step(); sched.step(); opt.zero_grad(set_to_none=True)
            total += loss.item() * len(k)
        r = float(np.corrcoef(predict(model, tok, val_texts), val_y)[0, 1])
        history.append({"epoch": epoch + 1, "loss": total / len(texts), "val_pearson": r, "seconds": round(time.time() - start)})
        log(f"  {name.split('/')[-1]} seed {seed} epoch {epoch + 1}: loss {total / len(texts):.3f}, val r {r:.4f}, {time.time() - start:.0f}s")
        if r > best:
            best, state = r, {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
    model.load_state_dict(state)
    return model, tok, history
