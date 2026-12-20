import re
from collections import Counter
from math import log1p

import numpy as np


def hybrid_rank(candidates, embedding, query, limit):
    # BM25 scores exact terms using their frequency and rarity in the agent's corpus.
    terms = set(re.findall(r"\w+", query.casefold()))
    documents = []
    frequencies = Counter()
    for row in candidates:
        tokens = re.findall(r"\w+", row.get("text", "").casefold())
        counts = Counter(tokens)
        frequencies.update(terms.intersection(counts))
        documents.append((row, counts, len(tokens)))
    if not documents:
        return []
    count = len(documents)
    average_length = sum(length for _, _, length in documents) / count or 1
    vector_rank = sorted(
        documents, key=lambda item: np.dot(embedding, item[0]["vector"]), reverse=True
    )
    keyword_scores = []
    for row, counts, length in documents:
        score = 0.0
        for term in terms.intersection(counts):
            frequency = counts[term]
            inverse_frequency = log1p(
                (count - frequencies[term] + 0.5) / (frequencies[term] + 0.5)
            )
            normalization = 1.2 * (0.25 + 0.75 * length / average_length)
            score += inverse_frequency * frequency * 2.2 / (frequency + normalization)
        if score:
            keyword_scores.append((score, row))
    keyword_rank = sorted(keyword_scores, key=lambda item: item[0], reverse=True)

    # Reciprocal rank fusion combines semantic and keyword ranks without mixing score scales.
    scores = Counter()
    for rank, (row, _, _) in enumerate(vector_rank, 1):
        scores[row["_id"]] += 1 / (60 + rank)
    for rank, (_, row) in enumerate(keyword_rank, 1):
        scores[row["_id"]] += 1 / (60 + rank)
    rows = {row["_id"]: row for row, _, _ in documents}
    return [rows[key] for key, _ in scores.most_common(limit)]

