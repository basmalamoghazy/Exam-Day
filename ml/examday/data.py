"""CLEAR corpus: loading, and one fixed split that every method shares."""
from pathlib import Path
import urllib.request

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupShuffleSplit

URL = "https://raw.githubusercontent.com/scrosseye/CLEAR-Corpus/main/CLEAR_corpus_final.xlsx"
HERE = Path(__file__).resolve().parents[1]


def load() -> pd.DataFrame:
    path = HERE / "CLEAR_corpus_final.xlsx"
    if not path.exists():
        urllib.request.urlretrieve(URL, path)
    raw = pd.read_excel(path)
    df = pd.DataFrame({
        "text": raw["Excerpt"].astype(str).str.replace(r"\s+", " ", regex=True).str.strip(),
        "y": -raw["BT_easiness"],  # higher = harder
        "se": raw["s.e."],  # how unsure the teachers' score itself is
        "fk": raw["Flesch-Kincaid-Grade-Level"],
        "title": raw["Title"].astype(str),
        "group": raw["Author"].astype(str) + " | " + raw["Title"].astype(str),
    })
    # Texts with the same author and title stay on the same side of every split.
    train, test = next(GroupShuffleSplit(1, test_size=0.2, random_state=42).split(df, groups=df["group"]))
    df["split"] = "train"
    df.loc[df.index[test], "split"] = "test"
    # A validation part, cut from training, for choosing models and epochs. The test part is
    # only used for the final numbers.
    inner = df.index[train]
    _, val = next(GroupShuffleSplit(1, test_size=0.125, random_state=7).split(inner, groups=df.loc[inner, "group"]))
    df.loc[inner[val], "split"] = "val"
    return df


def part(df: pd.DataFrame, name: str) -> pd.DataFrame:
    return df[df["split"] == name].reset_index(drop=True)
