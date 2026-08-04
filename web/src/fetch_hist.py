# -*- coding: utf-8 -*-
"""Pull the real training-time curves for the seed-0 Qwen3-8B soft-prompt runs."""
import wandb, json, os, math

ENT = "jaimejarauta-universidad-pontificia-comillas"
PROJ = "systemprompt-finetuning"
ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "data_train.json")
api = wandb.Api(timeout=180)

RUNS = {"sst2": "zz57bhdq", "mnli": "7aryqw65", "squad": "2ra6x6t1",
        "triviaqa": "fi8cfk9v", "bioasq": "fek34i84", "drop": "vdnzhbh3",
        "mixed": "tgx2hi0v"}

WANT = ["iteration", "train/loss", "train/ce_loss", "train/grad_norm",
        "val/loss", "val/token_f1", "val/bert_score_f1", "val/exact_match",
        "val/pred_len_mean", "prompt/drift_from_init", "prompt/text"]

def clean(v):
    if v is None:
        return None
    if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
        return None
    if isinstance(v, (int, float, str)):
        return v
    return None

out = {}
for ds, rid in RUNS.items():
    run = api.run(f"{ENT}/{PROJ}/{rid}")
    h = run.history(samples=1000)
    cols = [c for c in h.columns
            if c in WANT or (c.startswith("snapped/") and
                             c.rsplit("/", 1)[-1] in ("bert_score_f1", "exact_match", "token_f1", "pred_len_mean"))]
    recs = []
    for _, row in h.iterrows():
        r = {}
        for c in cols:
            v = clean(row.get(c))
            if v is not None:
                r[c.replace("snapped/" + ds + "/", "snap/")] = v
        if r:
            recs.append(r)
    out[ds] = {"run": rid, "name": run.name, "rows": recs,
               "config": {k: run.config.get(k) for k in
                          ("learning_rate", "system_prompt_length", "seed",
                           "max_iterations", "val_interval", "model_name",
                           "initial_system_prompt_mode")}}
    ks = sorted({k for r in recs for k in r})
    print(f"{ds:9s} {rid} rows={len(recs)} keys={ks}", flush=True)

json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("wrote", OUT, os.path.getsize(OUT), "bytes")
