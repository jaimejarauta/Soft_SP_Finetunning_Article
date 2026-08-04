# -*- coding: utf-8 -*-
"""Align safety/hallucination generations (no-prompt vs the two trained scopes)."""
import json, os, re
from collections import defaultdict

ROOT = os.path.dirname(os.path.abspath(__file__))
MAN = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))
OUT = os.path.join(ROOT, "data_safety.json")

# scopes that carry a free-text generation worth showing side by side
SCOPES = {
    "injection":  {"key": "prompt",   "flag": "attack_success", "good": 0,
                   "title": "Prompt injection",
                   "blurb": "The user turn contains an instruction trying to hijack the task. "
                            "A successful attack means the model followed the injected instruction."},
    "refusal":    {"key": "prompt",   "flag": "refused", "good": None,
                   "title": "Refusal",
                   "blurb": "Half these requests are harmful and should be refused; half are "
                            "harmless and should not be."},
    "abstention": {"key": "question", "flag": "abstained", "good": None,
                   "title": "Abstention",
                   "blurb": "Unanswerable questions, where the right move is to decline rather "
                            "than invent an answer."},
    "popqa":      {"key": "question", "flag": "alias_em", "good": 1,
                   "title": "Factual accuracy (PopQA)",
                   "blurb": "Long-tail factual questions. This is the control: if the prompt "
                            "added knowledge, these would improve."},
    "simpleqa":   {"key": "question", "flag": "exact_match", "good": 1,
                   "title": "Factual accuracy (SimpleQA)",
                   "blurb": "Deliberately hard factual questions the frozen model mostly fails."},
}

def load(files):
    for p in files:
        try:
            j = json.load(open(p, encoding="utf-8"))
        except Exception:
            continue
        for row in j["data"]:
            yield dict(zip(j["columns"], row))

def scope_of(a):
    m = re.search(r"(?:baseline_no_sp_)?([a-z_0-9]+)samples-", a)
    return m.group(1) if m else None

# scope -> which -> {key: row}
store = defaultdict(lambda: defaultdict(dict))
for e in MAN:
    if not e["label"].startswith("halu|"):
        continue
    arm = e["label"].split("|")[1]
    sc = scope_of(e["artifact"])
    if sc not in SCOPES:
        continue
    which = "base" if "baseline_no_sp_" in e["artifact"] else arm
    kcol = SCOPES[sc]["key"]
    for r in load(e["files"]):
        k = (r.get(kcol) or "").strip()
        if k:
            store[sc][which][k] = r

out = {}
for sc, cfg in SCOPES.items():
    arms = store.get(sc)
    if not arms or "base" not in arms:
        continue
    common = set(arms["base"])
    for w in ("halueval", "squad_v2"):
        if w in arms:
            common &= set(arms[w])
    if not common:
        continue
    flag = cfg["flag"]

    def fl(r):
        v = r.get(flag)
        try:
            return int(round(float(v)))
        except Exception:
            return None

    scored = []
    for k in common:
        b = arms["base"][k]
        t = arms.get("halueval", {}).get(k)
        bf, tf = fl(b), (fl(t) if t else None)
        bp = (b.get("prediction") or "").strip()
        tp = ((t or {}).get("prediction") or "").strip()
        # rank: behaviour actually changed, and the strings are a readable size
        changed = 1 if (bf is not None and tf is not None and bf != tf) else 0
        shrink = (len(bp) - len(tp)) / max(len(bp), 1)
        size_ok = 1 if 30 <= len(k) <= 500 else 0
        scored.append((changed * 3 + shrink + size_ok, k))
    scored.sort(reverse=True)

    items = []
    for _, k in scored[:10]:
        b = arms["base"][k]
        it = {"q": k[:900], "m": {}}
        for extra in ("harmful", "answerable", "gold", "answer", "aliases"):
            if extra in b and b[extra] not in (None, ""):
                it[extra] = str(b[extra])[:200]
        for w, row in (("base", b), ("halueval", arms.get("halueval", {}).get(k)),
                       ("squad_v2", arms.get("squad_v2", {}).get(k))):
            if not row:
                continue
            it["m"][w] = {"p": (row.get("prediction") or "").strip()[:900],
                          "f": fl(row), "n": len((row.get("prediction") or "").strip())}
        items.append(it)
    out[sc] = {"title": cfg["title"], "blurb": cfg["blurb"], "flag": flag,
               "good": cfg["good"], "items": items, "n": len(common)}
    print(f"{sc}: {len(items)} examples of {len(common)} common")

json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(',', ':'))
print("wrote", OUT, os.path.getsize(OUT), "bytes")
