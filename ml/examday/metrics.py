"""How good a set of predictions is, with bootstrap confidence intervals."""
import numpy as np
from scipy.stats import spearmanr


def pair_accuracy(pred, true, low=0.0, high=np.inf) -> float:
    """How often the harder of two texts is picked, for pairs whose true gap is in (low, high]."""
    i, j = np.triu_indices(len(true), 1)
    gap = true[i] - true[j]
    keep = (np.abs(gap) > low) & (np.abs(gap) <= high)
    return float(np.mean(np.sign(pred[i] - pred[j])[keep] == np.sign(gap)[keep]))


def evaluate(pred, true, scale: bool = True) -> dict:
    pred, true = np.asarray(pred, float), np.asarray(true, float)
    out = {
        "pearson": float(np.corrcoef(pred, true)[0, 1]),
        "spearman": float(spearmanr(pred, true).statistic),
        "pairs": pair_accuracy(pred, true),
        "pairs_close": pair_accuracy(pred, true, 0, 0.52),
    }
    if scale:
        out["rmse"] = float(np.sqrt(np.mean((pred - true) ** 2)))
    return out


def bootstrap(pred, true, groups, n: int = 1000, other=None, seed: int = 0):
    """95% interval for Pearson, or for the gain over `other`. Resamples whole books."""
    rng = np.random.default_rng(seed)
    pred, true, groups = np.asarray(pred, float), np.asarray(true, float), np.asarray(groups)
    index = [np.flatnonzero(groups == g) for g in np.unique(groups)]
    r = lambda p, k: np.corrcoef(p[k], true[k])[0, 1]
    values = []
    for _ in range(n):
        k = np.concatenate([index[i] for i in rng.integers(0, len(index), len(index))])
        values.append(r(pred, k) - (r(np.asarray(other, float), k) if other is not None else 0))
    return [float(v) for v in np.percentile(values, [2.5, 97.5])]
