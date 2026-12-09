"""Misure di varietà e confronto tra split, senza accesso a un modello."""
from collections import Counter
from itertools import combinations
import re

from dataset import normalize

SLOTS = {
    "canale": r"(?<!\w)(?:r|g|b|rosso|verde|blu|rossa|red|green|blue)(?!\w)",
    "significanza": r"\b(?:lsb|msb|(?:piu|meno) significativ[oi]|(?:least|most) significant)\b",
    "utf": r"\butf\s?8\b",
    "rgb": r"\brgb\b",
    "numero": r"\b\d+\b",
}
PATTERNS = [(replacement, re.compile(pattern)) for replacement, pattern in SLOTS.items()]
CHAR_THRESHOLD = 0.82
WORD_THRESHOLD = 0.84


def skeleton(text):
    text = normalize(text)
    for slot, pattern in PATTERNS:
        text = pattern.sub(f"_{slot}_", text)
    return text


def grams(text, size):
    return {text[i:i + size] for i in range(len(text) - size + 1)}


def jaccard(first, second):
    if not first or not second:
        return 0.0
    common = len(first & second)
    return common / (len(first) + len(second) - common)


def remove_context(question, contexts):
    for context in contexts:
        if question.startswith(context + " "):
            return question[len(context) + 1:]
    return question


def indexed(rows, contexts):
    result = {}
    for row in rows:
        base = remove_context(row["question"], contexts)
        key = skeleton(base)
        result.setdefault(key, row["id"])
    return [(key, identifier, grams(key, 4), grams(tuple(key.split()), 2))
            for key, identifier in result.items()]


def compare(left, right):
    collisions = []
    strongest = (0, "", "", "", "")
    for key, identifier, chars, words in left:
        for other, other_id, other_chars, other_words in right:
            char_score = jaccard(chars, other_chars)
            word_score = jaccard(words, other_words)
            score = max(char_score, word_score)
            if score > strongest[0]:
                strongest = (score, identifier, other_id, key, other)
            if (key == other or char_score >= CHAR_THRESHOLD
                    or (min(len(words), len(other_words)) >= 3 and word_score >= WORD_THRESHOLD)):
                collisions.append({
                    "ids": [identifier, other_id], "char4": round(char_score, 4),
                    "word2": round(word_score, 4), "skeletons": [key, other],
                })
    return {
        "compared": len(left) * len(right), "flagged": len(collisions),
        "max_similarity": round(strongest[0], 4), "max_pair_ids": list(strongest[1:3]),
        "flagged_pairs": collisions,
    }


def audit(rows_by_split, contexts):
    entries = {split: indexed(rows, contexts[split]) for split, rows in rows_by_split.items()}
    return {f"{left}/{right}": compare(entries[left], entries[right])
            for left, right in combinations(entries, 2)}


def diversity(rows, contexts):
    forms = Counter((row["family_id"], row["provenance"]) for row in rows)
    families = Counter(row["family_id"] for row in rows)
    bases = [remove_context(row["question"], contexts) for row in rows]
    skeletons = {skeleton(base) for base in bases}
    words = [normalize(row["question"]).split() for row in rows]
    bigrams = [gram for tokens in words for gram in zip(tokens, tokens[1:])]
    return {
        "families": len(families), "forms_used": len(forms), "skeletons": len(skeletons),
        "contextualized": sum(base != row["question"] for base, row in zip(bases, rows)),
        "examples_per_form": dict(sorted(Counter(forms.values()).items())),
        "max_family_size": max(families.values(), default=0),
        "unique_words": len({word for tokens in words for word in tokens}),
        "distinct_bigrams": len(set(bigrams)),
        "total_bigrams": len(bigrams),
    }
