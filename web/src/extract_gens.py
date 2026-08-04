# -*- coding: utf-8 -*-
"""Align baseline / soft-prompt / LoRA generations on the same questions and
emit a compact JSON for the interactive page."""
import json, os, re, statistics, glob
from collections import defaultdict

ROOT = os.path.dirname(os.path.abspath(__file__))
MAN = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))
OUT = os.path.join(ROOT, "data_gens.json")
EV = ['sst2', 'mnli', 'squad', 'triviaqa', 'bioasq', 'drop']

def load(files):
    for p in files:
        try:
            j = json.load(open(p, encoding="utf-8"))
        except Exception:
            continue
        cols = j["columns"]
        for row in j["data"]:
            yield dict(zip(cols, row))

def bm_of(artifact):
    m = re.search(r"(?:reeval_trained|trained|baseline_no_sp|reeval_baseline_no_sp)"
                  r"(sst2|mnli|squad|triviaqa|bioasq|drop|mixed)predictions", artifact)
    return m.group(1) if m else None

def scope_of(artifact):
    m = re.search(r"(?:baseline_no_sp_)?([a-z_0-9]+)samples-", artifact)
    return m.group(1) if m else None

# ---------------------------------------------------------------- QA tables
# method key -> benchmark -> {question: row}
tables = defaultdict(dict)
labels = {}

for e in MAN:
    lab, art = e["label"], e["artifact"]
    bm = bm_of(art)
    if bm is None:
        continue
    is_base = "baseline_no_sp" in art
    if lab == "baseline_ref":
        if not is_base:
            continue
        key = "base"
    elif lab.startswith("sp|"):
        if is_base:
            continue
        _, model, src, _ = lab.split("|")
        key = f"sp|{model}|{src}"
    elif lab.startswith("lora8|") or lab.startswith("lora1|"):
        if is_base:
            continue
        kind, src, _ = lab.split("|")
        key = f"{kind}|{src}"
    else:
        continue
    rows = {}
    for r in load(e["files"]):
        q = (r.get("question") or "").strip()
        if q:
            rows[q] = r
    if rows:
        tables[key][bm] = rows
        labels[key] = lab

print("method keys:", len(tables))
for k in sorted(tables):
    print("  ", k, {b: len(v) for b, v in sorted(tables[k].items())})

def em(r):
    for c in ("exact_match_v2", "exact_match"):
        if c in r and r[c] is not None:
            try:
                return int(round(float(r[c])))
            except Exception:
                pass
    return None

def pred(r):
    return (r.get("prediction") or "").strip()

def f1(r):
    for c in ("token_f1_v2", "token_f1"):
        if c in r and r[c] is not None:
            try:
                return round(float(r[c]), 3)
            except Exception:
                pass
    return None

_norm_re = re.compile(r"[^a-z0-9]+")
# "ten" vs "10" is a surface-form difference, not a factual disagreement. Without
# this, the frozen model writing "10 companies" against a gold of "ten" is scored
# as if it got the fact wrong, which inflates the content-fix count.
_NUMWORD = {w: str(i) for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen "
    "fourteen fifteen sixteen seventeen eighteen nineteen twenty".split())}
_NUMWORD.update({"thirty": "30", "forty": "40", "fifty": "50", "sixty": "60",
                 "seventy": "70", "eighty": "80", "ninety": "90", "hundred": "100"})

def norm(s):
    t = _norm_re.sub(" ", str(s or "").lower()).strip()
    return " ".join(_NUMWORD.get(w, w) for w in t.split())

def golds(r):
    """Every acceptable answer string for this row."""
    out = [str(r.get("ground_truth", ""))]
    raw = r.get("all_refs")
    if isinstance(raw, (list, tuple)):
        out += [str(x) for x in raw]
    elif isinstance(raw, str) and raw.strip():
        try:
            j = json.loads(raw)
            if isinstance(j, (list, tuple)):
                out += [str(x) for x in j]
            else:
                out.append(raw)
        except Exception:
            out.append(raw)
    return [g for g in (norm(g) for g in out) if g]

def contains_gold(r, gs):
    """Does the answer appear ANYWHERE in this generation, buried or not?
    Token-boundary aware so gold '15' does not match inside '2015'."""
    hay = " " + norm(pred(r)) + " "
    return any((" " + g + " ") in hay for g in gs)

# per-benchmark prediction length, per method (mean, to match the paper's figures)
lengths = {}
for k, bms in tables.items():
    lengths[k] = {b: {"mean": round(statistics.mean([len(pred(r)) for r in rows.values()]), 1),
                      "med": round(statistics.median([len(pred(r)) for r in rows.values()]), 1)}
                  for b, rows in bms.items()}

# ------------------------------------------------------- example selection
QW = "Qwen3-8B"
gens = {}
for bm in EV + ["mixed"]:
    baserows = tables.get("base", {}).get(bm)
    if not baserows:
        continue
    # methods that cover this benchmark
    methods = [k for k in tables if bm in tables[k] and k != "base"]
    common = set(baserows)
    for k in methods:
        common &= set(tables[k][bm])
    if not common:
        continue
    sp_diag = f"sp|{QW}|{bm}"
    sp_mixed = f"sp|{QW}|mixed"
    ranker = sp_diag if sp_diag in tables and bm in tables.get(sp_diag, {}) else sp_mixed

    # classify every shared question, and count how the fixes break down
    scored, tally = [], defaultdict(int)
    for q in common:
        b = baserows[q]
        t = tables[ranker][bm][q] if ranker in tables else None
        be, te = em(b), (em(t) if t else None)
        bl, tl = len(pred(b)), (len(pred(t)) if t else 0)
        gs = golds(b)
        had = contains_gold(b, gs) if gs else None

        if te == 1 and be == 0:
            # the prompt turned a miss into a hit. Did the frozen model already
            # know the answer (buried in prose), or did it genuinely have it wrong?
            kind = "formatfix" if had else "contentfix"
        elif te == 1 and be == 1:
            kind = "same"
        elif te == 0 and be == 1:
            kind = "broke"
        else:
            kind = "bothwrong"
        tally[kind] += 1

        shrink = (bl - tl) / max(bl, 1)
        size_ok = 1 if 40 <= len(q) <= 420 else 0
        # readable, and for content fixes prefer a baseline that states something
        # confidently wrong rather than one that waffles
        pri = {"contentfix": 4, "formatfix": 3, "broke": 2, "same": 1, "bothwrong": 0}[kind]
        scored.append((pri * 2 + shrink + size_ok, kind, q))
    scored.sort(reverse=True)

    QUOTA = {"contentfix": 6, "formatfix": 5, "same": 3, "broke": 3, "bothwrong": 2}
    picked, seen_kinds = [], defaultdict(int)
    for _, kind, q in scored:
        if seen_kinds[kind] >= QUOTA[kind]:
            continue
        seen_kinds[kind] += 1
        b = baserows[q]
        gs = golds(b)
        item = {"q": q, "gold": str(b.get("ground_truth", ""))[:300], "kind": kind,
                "m": {"base": {"p": pred(b)[:900], "em": em(b), "f1": f1(b),
                               "n": len(pred(b)), "had": contains_gold(b, gs) if gs else None}}}
        for k in methods:
            r = tables[k][bm][q]
            item["m"][k] = {"p": pred(r)[:900], "em": em(r), "f1": f1(r),
                            "n": len(pred(r)), "had": contains_gold(r, gs) if gs else None}
        picked.append(item)
        if len(picked) >= 19:
            break
    fixes = tally["formatfix"] + tally["contentfix"]
    gens[bm] = {"items": picked, "methods": sorted(methods), "n_common": len(common),
                "tally": dict(tally),
                "fmt_share": round(tally["formatfix"] / fixes, 3) if fixes else None}
    print(f"{bm}: {len(picked)} examples of {len(common)} | "
          f"fixes={fixes} (format {tally['formatfix']} / content {tally['contentfix']}"
          + (f", {round(100*tally['formatfix']/fixes)}% format-only)" if fixes else ")")
          + f" broke={tally['broke']} same={tally['same']}")

# ------------------------------------------------------------- safety/halu
halu = defaultdict(lambda: {"base": {}, "halueval": {}, "squad_v2": {}})
halu_cols = {}
for e in MAN:
    if not e["label"].startswith("halu|"):
        continue
    arm = e["label"].split("|")[1]
    sc = scope_of(e["artifact"])
    if not sc:
        continue
    which = "base" if "baseline_no_sp_" in e["artifact"] else arm
    rows = list(load(e["files"]))
    if rows:
        halu_cols[sc] = list(rows[0].keys())
        halu[sc][which] = rows

print("\nhalu scopes:", {k: {w: len(v) for w, v in d.items() if v} for k, d in halu.items()})
for sc, cols in halu_cols.items():
    print(f"  {sc}: {cols}")

json.dump({"gens": gens, "lengths": lengths, "labels": labels},
          open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(',', ':'))
json.dump({sc: {w: v[:400] for w, v in d.items() if v} for sc, d in halu.items()},
          open(os.path.join(ROOT, "raw_halu.json"), "w", encoding="utf-8"),
          ensure_ascii=False)
print("\nwrote", OUT, os.path.getsize(OUT), "bytes")
