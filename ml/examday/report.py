"""Reads results/ and writes the comparison: results/summary.json, REPORT tables and two figures."""
import json

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from . import data
from .metrics import bootstrap, evaluate, pair_accuracy

OUT = data.HERE / "results"
NAMES = {
    "fk": "Flesch-Kincaid formula", "classic": "TF-IDF + ridge (old model)", "frozen": "MiniLM embeddings, frozen + ridge",
    "student-plain": "MiniLM, fine-tuned", "student-rank": "MiniLM + ranking loss", "student-weighted": "MiniLM + label-noise weights",
    "teacher": "DeBERTa-v3-small, fine-tuned", "student": "MiniLM, distilled (in the app)",
}


def calibrated_rmse(r, val_y, test_y):
    """RMSE after a straight-line correction fitted on validation, never on test."""
    slope, shift = np.polyfit(r["val_pred"], val_y, 1)
    return float(np.sqrt(np.mean((slope * np.array(r["test_pred"]) + shift - test_y) ** 2)))


def main():
    df = data.load()
    val, test = data.part(df, "val"), data.part(df, "test")
    y, groups = test.y.to_numpy(), test.group.to_numpy()
    runs = {"fk": {"test_pred": test.fk.tolist(), "val": evaluate(val.fk, val.y, scale=False), "test": evaluate(test.fk, y, scale=False)}}
    for k in NAMES:
        if (OUT / f"{k}.json").exists():
            runs[k] = json.loads((OUT / f"{k}.json").read_text())
    base = np.array(runs["classic"]["test_pred"])
    summary = {}
    for k, r in runs.items():
        p = np.array(r["test_pred"])
        summary[k] = {
            "name": NAMES[k], "val_pearson": r["val"]["pearson"], **{f"test_{m}": v for m, v in r["test"].items()},
            "rmse_calibrated": None if "val_pred" not in r else calibrated_rmse(r, val.y, y),
            "ci": bootstrap(p, y, groups), "gain_over_classic_ci": None if k == "classic" else bootstrap(p, y, groups, other=base),
            "clear_pairs": pair_accuracy(p, y, 1.55), "technical": r.get("technical"),
        }
    # The same training with other random seeds shows how much of a difference is luck.
    for k in [k for k in runs if (OUT / f"{k}-seed1.json").exists()]:
        rs = [runs[k]["test"]["pearson"]] + [json.loads(f.read_text())["test"]["pearson"] for f in sorted(OUT.glob(f"{k}-seed*.json"))]
        summary[k]["seeds"] = {"test_pearson": rs, "mean": float(np.mean(rs)), "sd": float(np.std(rs, ddof=1))}
    if "student" in runs and "student-plain" in runs:
        summary["_distillation_gain_ci"] = bootstrap(runs["student"]["test_pred"], y, groups, other=runs["student-plain"]["test_pred"])
    # Label noise limits every method: the teachers' scores have their own error.
    reliability = 1 - float(np.mean(test.se ** 2) / test.y.var())
    summary["_ceiling"] = {"label_reliability": reliability, "max_pearson": reliability ** 0.5}
    if (OUT / "export.json").exists():
        summary["_export"] = json.loads((OUT / "export.json").read_text())
    (OUT / "summary.json").write_text(json.dumps(summary, indent=1))

    rows = ["| Method | Val r | Test r (95% interval) | RMSE, calibrated | Harder of two | Technical pairs |", "|---|---|---|---|---|---|"]
    for k, s in summary.items():
        if k.startswith("_"):
            continue
        t = s["technical"]
        rows.append(f"| {s['name']} | {s['val_pearson']:.3f} | {s['test_pearson']:.3f} ({s['ci'][0]:.3f} to {s['ci'][1]:.3f}) | "
                    f"{s['rmse_calibrated'] or float('nan'):.2f} | {s['test_pairs']:.1%} | {'' if not t else format(t['harder_version_found'], '.0%')} |".replace("nan", ""))
    (OUT / "table.md").write_text("\n".join(rows) + "\n")
    for k, s in summary.items():
        if "seeds" in s:
            rows.append(f"{s['name']}: test r {s['seeds']['mean']:.3f}, varying by {s['seeds']['sd']:.3f} over {len(s['seeds']['test_pearson'])} seeds")
    print("\n".join(rows)); print(summary["_ceiling"])

    ink, soft, blue, grey = "#14213A", "#55607A", "#257de0", "#B9C1CF"
    plt.rcParams.update({"font.size": 11, "text.color": ink, "axes.labelcolor": soft, "xtick.color": soft, "ytick.color": ink, "font.family": "DejaVu Sans"})
    order = sorted((k for k in summary if not k.startswith("_")), key=lambda k: summary[k]["test_pearson"])
    fig, ax = plt.subplots(figsize=(8, 0.5 * len(order) + 1.6))
    for i, k in enumerate(order):
        s = summary[k]
        ax.barh(i, s["test_pearson"], height=0.55, color=blue if k == "student" else grey)
        ax.plot(s["ci"], [i, i], color=ink, lw=1.5)
        ax.text(0.015, i, f"{s['test_pearson']:.3f}", va="center", color="white" if k == "student" else ink)
    ax.axvline(summary["_ceiling"]["max_pearson"], color=soft, lw=1.5, ls=(0, (4, 3)))
    ax.text(summary["_ceiling"]["max_pearson"] - 0.005, -0.75, "best possible with these labels", ha="right", va="center", color=soft, fontsize=9)
    ax.set_yticks(range(len(order)), [summary[k]["name"] for k in order]); ax.set_ylim(-1.1, len(order) - 0.4); ax.set_xlim(0, 1)
    ax.set_xlabel("Correlation with teachers on unseen books (line: 95% interval)")
    ax.spines[["top", "right", "left"]].set_visible(False); ax.tick_params(length=0)
    fig.tight_layout(); fig.savefig(OUT / "comparison.png", dpi=160); plt.close(fig)

    if "student" in runs:
        fig, axes = plt.subplots(1, 2, figsize=(9, 4.5), sharex=True, sharey=True)
        for ax, k, title in zip(axes, ("classic", "student"), ("Old model", "Transformer in the app")):
            p = np.array(runs[k]["test_pred"])
            ax.scatter(y, p, s=9, color=blue, alpha=0.35, lw=0)
            ax.plot([-2, 4], [-2, 4], color=soft, lw=1.2, ls=(0, (4, 3)))
            ax.set_title(f"{title}: r = {np.corrcoef(p, y)[0, 1]:.2f}", fontsize=12, loc="left"); ax.set_xlabel("Teachers' difficulty")
            ax.spines[["top", "right"]].set_visible(False)
        axes[0].set_ylabel("Predicted difficulty")
        fig.tight_layout(); fig.savefig(OUT / "scatter.png", dpi=160); plt.close(fig)


if __name__ == "__main__":
    main()
