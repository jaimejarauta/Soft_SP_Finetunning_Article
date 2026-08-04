# -*- coding: utf-8 -*-
"""Download every prediction/sample table needed for the interactive page."""
import wandb, csv, os, json, sys, traceback

ENT = "jaimejarauta-universidad-pontificia-comillas"
TRAIN = "systemprompt-finetuning"
EVAL = "systemprompt-finetuning_eval"
ROOT = os.path.dirname(os.path.abspath(__file__))
DL = os.path.join(ROOT, "wb")
REEVAL = r"c:\dev\Soft_SP_Finetunning_Article\tools\reeval"
os.makedirs(DL, exist_ok=True)

api = wandb.Api(timeout=120)

def rows(name):
    return list(csv.DictReader(open(os.path.join(REEVAL, name), encoding="utf-8")))

targets = []  # (project, run_id, label)

# --- baseline reference (no-SP) -------------------------------------------
targets.append((EVAL, "yjgjpw3r", "baseline_ref"))

# --- soft-prompt reeval runs: seed 0, all 7 sources, all architectures -----
cm = rows("corrected_matrix.csv")
seen = {}
for r in cm:
    if r["seed"] != "0":
        continue
    key = (r["model"], r["train_dataset"])
    if key in seen:
        continue
    seen[key] = r["reeval_run"]
    targets.append((EVAL, r["reeval_run"], f"sp|{r['model']}|{r['train_dataset']}|s0"))

# --- LoRA r8 seed-0 runs (training project holds the prediction tables) ----
lm = rows("lora_matrix.csv")
seenl = {}
for r in lm:
    if r["seed"] != "0":
        continue
    if r["train_dataset"] in seenl:
        continue
    seenl[r["train_dataset"]] = r["source_run"]
    targets.append((TRAIN, r["source_run"], f"lora8|{r['train_dataset']}|s0"))

lm1 = rows("lora_matrix_r1.csv")
seenl1 = {}
for r in lm1:
    if r["seed"] != "0" or r["train_dataset"] in seenl1:
        continue
    seenl1[r["train_dataset"]] = r["source_run"]
    targets.append((TRAIN, r["source_run"], f"lora1|{r['train_dataset']}|s0"))

# --- hallucination / safety seed-0 runs ------------------------------------
targets.append((TRAIN, "to98pkub", "halu|halueval|s0"))
targets.append((TRAIN, "6x64wkw2", "halu|squad_v2|s0"))

# de-dup, drop empties
seen_ids = set()
final = []
for p, rid, lab in targets:
    if not rid or (p, rid) in seen_ids:
        continue
    seen_ids.add((p, rid))
    final.append((p, rid, lab))

print(f"{len(final)} runs to fetch", flush=True)

manifest = []
for i, (proj, rid, lab) in enumerate(final, 1):
    try:
        run = api.run(f"{ENT}/{proj}/{rid}")
    except Exception as e:
        print(f"[{i}/{len(final)}] {rid} ({lab}) OPEN-FAIL {e}", flush=True)
        continue
    arts = [a for a in run.logged_artifacts()
            if a.type == "run_table" and ("predictions" in a.name or "samples" in a.name)
            and "qualitative" not in a.name]
    print(f"[{i}/{len(final)}] {rid} {lab} -> {len(arts)} tables", flush=True)
    for a in arts:
        dest = os.path.join(DL, rid, a.name.replace(":", "_").replace("/", "_"))
        try:
            if not os.path.isdir(dest) or not any(
                    f.endswith(".json") for _, _, fs in os.walk(dest) for f in fs):
                a.download(root=dest)
            files = [os.path.join(dp, f) for dp, _, fs in os.walk(dest)
                     for f in fs if f.endswith(".json")]
            manifest.append({"run": rid, "project": proj, "label": lab,
                             "artifact": a.name, "files": files,
                             "run_name": run.name,
                             "config": {k: run.config.get(k) for k in
                                        ("dataset_name", "seed", "model_name",
                                         "system_prompt_length", "learning_rate")}})
        except Exception:
            print("   DL-FAIL", a.name, flush=True)
            traceback.print_exc()

json.dump(manifest, open(os.path.join(ROOT, "manifest.json"), "w", encoding="utf-8"), indent=1)
print("DONE. tables:", len(manifest), flush=True)
