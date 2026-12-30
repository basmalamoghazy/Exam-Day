"""The classic baseline: TF-IDF plus six measures into ridge regression. Also the app's fast fallback."""
import re
from collections import Counter

import numpy as np
from scipy.sparse import csr_matrix, hstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import Ridge

WORD = re.compile(r"[a-z]+(?:'[a-z]+)*")
SENTENCE = re.compile(r"[.!?]+(?=\s|$)")


def normalise(t):
    return t.replace("\u2019", "'").replace("\u2018", "'").lower()


def words(t):
    return WORD.findall(normalise(t))


def measures(t, common):
    w = words(t)
    n = max(1, len(w))
    sentences = max(1, sum(1 for s in SENTENCE.split(normalise(t)) if WORD.search(s)))
    return [min(60, len(w) / sentences), sum(map(len, w)) / n, sum(len(x) >= 8 for x in w) / n,
            sum(x not in common for x in w) / n, len(set(w)) / n, t.count(",") / n]


class Classic:
    def fit(self, texts, y, alpha=1.0):
        texts = list(texts)
        c = Counter(x for t in texts for x in words(t))
        self.common = {x for x, _ in sorted(c.items(), key=lambda p: (-p[1], p[0]))[:2000]}
        self.tfidf = TfidfVectorizer(analyzer=words, min_df=5, sublinear_tf=True, max_features=8000).fit(texts)
        m = np.array([measures(t, self.common) for t in texts])
        self.mean, self.sd = m.mean(0), m.std(0)
        self.ridge = Ridge(alpha=alpha).fit(self._x(texts), y)
        return self

    def _x(self, texts):
        m = (np.array([measures(t, self.common) for t in texts]) - self.mean) / self.sd * 0.1
        return hstack([self.tfidf.transform(texts), csr_matrix(m)]).tocsr()

    def predict(self, texts):
        return self.ridge.predict(self._x(list(texts)))
