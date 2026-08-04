# -*- coding: utf-8 -*-
"""Build the numeric data layer for the interactive page, from the paper's
verified re-eval CSVs. Conventions mirror tools/reeval/gen_transfer_figures.py
exactly so every cell matches the published figure."""
import csv, json, os, statistics
from collections import defaultdict

REEVAL = r"c:\dev\Soft_SP_Finetunning_Article\tools\reeval"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data_static.json")
f = float

def rd(n):
    return list(csv.DictReader(open(os.path.join(REEVAL, n), encoding="utf-8")))

EV = ['sst2', 'mnli', 'squad', 'triviaqa', 'bioasq', 'drop']
SRC = ['sst2', 'mnli', 'squad', 'triviaqa', 'bioasq', 'drop', 'mixed']
QW, MI, PH = 'Qwen3-8B', 'Mistral-7B-Instruct-v0.3', 'Phi-3.5-mini-instruct'
L8, L1 = 'Qwen3-8B-LoRA-qv_r8', 'Qwen3-8B-LoRA-qv_r1'

rows, brows = rd('corrected_matrix.csv'), rd('corrected_baselines.csv')
l8, l1 = rd('lora_matrix.csv'), rd('lora_matrix_r1.csv')

# ---- baselines (per model x eval benchmark) -------------------------------
base = {m: {} for m in ('em_v2', 'bert')}
for b in brows:
    for m in ('em_v2', 'bert'):
        base[m][f"{b['model']}|{b['eval_benchmark']}"] = f(b[m])
for m in ('em_v2', 'bert'):
    for e in EV:
        for lo in (L8, L1):
            base[m][f"{lo}|{e}"] = base[m][f"{QW}|{e}"]
# the un-rescored `mixed` eval column (figure convention)
MIXED_BASE = {'em_v2': {QW: .43, MI: .27, PH: .28, L8: .43, L1: .43},
              'bert': {QW: .43, MI: .31, PH: .26, L8: .433, L1: .433}}
for m in ('em_v2', 'bert'):
    for k, v in MIXED_BASE[m].items():
        base[m][f"{k}|mixed"] = v

# ---- per-seed cells ------------------------------------------------------
# cells[metric][model|src|eval] = {"seeds": {seed: delta}, "mean": x,
#                                  "trained": {seed: v}, "n": n}
cells = {'em_v2': defaultdict(lambda: {'seeds': {}, 'trained': {}, 'plen': {}}),
         'bert': defaultdict(lambda: {'seeds': {}, 'trained': {}, 'plen': {}})}

def add(r, model, dcol, tcol, metric, plen_col='trained_pred_len'):
    k = f"{model}|{r['train_dataset']}|{r['eval_benchmark']}"
    c = cells[metric][k]
    c['seeds'][r['seed']] = f(r[dcol])
    c['trained'][r['seed']] = f(r[tcol])
    if plen_col in r and r[plen_col] not in ('', None):
        c['plen'][r['seed']] = f(r[plen_col])
    c['n'] = int(r['n'])

for r in rows:
    add(r, r['model'], 'delta_em_v2', 'trained_em_v2', 'em_v2')
    add(r, r['model'], 'delta_bert', 'trained_bert', 'bert')
for r in l8:
    add(r, L8, 'delta_em_v2', 'trained_em_v2', 'em_v2')
    add(r, L8, 'delta_bert', 'trained_bert', 'bert')
for r in l1:
    add(r, L1, 'delta_em_v2', 'trained_em_v2', 'em_v2')
    add(r, L1, 'delta_bert', 'trained_bert', 'bert')

# published `mixed` eval column, mean-only (not re-scored -- figure convention)
MIXED_COL = {
    'em_v2': {(QW, 'sst2'): -0.01, (QW, 'mnli'): -0.07, (QW, 'squad'): +0.19,
              (QW, 'triviaqa'): +0.05, (QW, 'bioasq'): +0.11, (QW, 'drop'): +0.21,
              (QW, 'mixed'): +0.21, (MI, 'mixed'): +0.42, (PH, 'mixed'): +0.36},
    'bert': {(QW, 'sst2'): +0.04, (QW, 'mnli'): -0.06, (QW, 'squad'): +0.23,
             (QW, 'triviaqa'): +0.11, (QW, 'bioasq'): +0.15, (QW, 'drop'): +0.24,
             (QW, 'mixed'): +0.27, (MI, 'mixed'): +0.40, (PH, 'mixed'): +0.43},
}
for m, d in MIXED_COL.items():
    for (mod, src), v in d.items():
        k = f"{mod}|{src}|mixed"
        if k not in cells[m]:
            cells[m][k] = {'seeds': {}, 'trained': {}, 'plen': {}, 'n': 1000}
        cells[m][k]['published_mean'] = v

out_cells = {}
for m in ('em_v2', 'bert'):
    out_cells[m] = {}
    for k, c in cells[m].items():
        mean = (statistics.mean(c['seeds'].values()) if c['seeds']
                else c.get('published_mean'))
        e = {'d': round(mean, 4), 'n': c.get('n', 1000)}
        if c['seeds']:
            e['s'] = {k2: round(v, 4) for k2, v in sorted(c['seeds'].items())}
            e['t'] = {k2: round(v, 4) for k2, v in sorted(c['trained'].items())}
            if len(c['seeds']) > 1:
                e['sd'] = round(statistics.stdev(c['seeds'].values()), 4)
        if c['plen']:
            e['len'] = round(statistics.mean(c['plen'].values()), 1)
        if 'published_mean' in c and not c['seeds']:
            e['pub'] = True
        out_cells[m][k] = e

# ---- row summaries: off-diagonal mean and headroom % ---------------------
FLOOR = {'em_v2': 0.0, 'bert': -0.5}
summ = {}
for m in ('em_v2', 'bert'):
    summ[m] = {}
    for model, src in ([(QW, s) for s in SRC] + [(MI, 'mixed'), (PH, 'mixed')]
                       + [(L8, s) for s in SRC]
                       + [(L1, s) for s in ('squad', 'bioasq', 'drop', 'mixed')]):
        ds = []
        for e in EV:
            if e == src:
                continue
            c = out_cells[m].get(f"{model}|{src}|{e}")
            if c:
                ds.append((e, c['d']))
        if not ds:
            continue
        od = statistics.mean(d for _, d in ds)
        hp = []
        for e, d in ds:
            b = base[m][f"{model}|{e}"]
            room = (1 - b) if d >= 0 else (b - FLOOR[m])
            hp.append(d / room if room else 0.0)
        summ[m][f"{model}|{src}"] = {'od': round(od, 4),
                                     'hp': round(statistics.mean(hp) * 100, 1)}

# ---- attention -----------------------------------------------------------
att = defaultdict(lambda: defaultdict(list))
for r in rd('attention_metrics.csv'):
    k = f"{r['model']}|{r['dataset']}"
    for c in ('sp_share', 'p0', 'entropy', 'manifold_cos',
              'band_early', 'band_middle', 'band_late', 'band_peak'):
        att[k][c].append(f(r[c]))
attention = {k: {c: round(statistics.mean(v), 4) for c, v in d.items()}
             for k, d in att.items()}
for k, d in att.items():
    attention[k]['seeds'] = len(d['sp_share'])
    attention[k]['p0_sd'] = round(statistics.stdev(d['p0']), 4) if len(d['p0']) > 1 else 0

drift = [{'model': r['model'], 'seed': r['seed'],
          'first': f(r['share_first']), 'final': f(r['share_final'])}
         for r in rd('attention_share_drift.csv')]

# ---- length ladder -------------------------------------------------------
length = defaultdict(dict)
for r in rd('length_ladder.csv'):
    length[r['dataset']].setdefault(r['sp_length'], {})[r['seed']] = f(r['restored_best_val_score'])
length = {ds: {L: {'seeds': v, 'mean': round(statistics.mean(v.values()), 4)}
               for L, v in sorted(d.items(), key=lambda kv: int(kv[0]))}
          for ds, d in length.items()}

# ---- init control --------------------------------------------------------
init = defaultdict(lambda: defaultdict(dict))
initbase = {}
for r in rd('init_control.csv'):
    init[r['dataset']][r['init_mode']][r['seed']] = {
        'em': f(r['trained_em']), 'tok': f(r['trained_tok']), 'bert': f(r['trained_bert'])}
    initbase[r['dataset']] = f(r['baseline_em'])
init_out = {}
for ds, modes in init.items():
    init_out[ds] = {'baseline_em': round(initbase[ds], 4), 'modes': {}}
    for mode, seeds in modes.items():
        vals = [s['em'] for s in seeds.values()]
        init_out[ds]['modes'][mode] = {
            'mean_em': round(statistics.mean(vals), 4),
            'sd_em': round(statistics.stdev(vals), 4) if len(vals) > 1 else 0,
            'seeds': {k: round(v['em'], 4) for k, v in sorted(seeds.items())}}

# ---- hallucination / safety ---------------------------------------------
halu = defaultdict(lambda: defaultdict(list))
for r in rd('halu_scopes.csv'):
    halu[f"{r['scope']}|{r['metric']}"][r['arm']].append(
        (f(r['trained']), f(r['baseline_no_sp'])))
halu_out = {}
for k, arms in halu.items():
    e = {}
    for arm, pairs in arms.items():
        e[arm] = {'trained': round(statistics.mean(p[0] for p in pairs), 4),
                  'baseline': round(statistics.mean(p[1] for p in pairs), 4),
                  'seeds': len(pairs)}
        if len(pairs) > 1:
            e[arm]['sd'] = round(statistics.stdev(p[0] for p in pairs), 4)
    halu_out[k] = e

fullval = [dict(r) for r in rd('fullval_deltas.csv')]

json.dump({'base': {m: {k: round(v, 4) for k, v in d.items()} for m, d in base.items()},
           'cells': out_cells, 'summary': summ, 'attention': attention,
           'drift': drift, 'length': length, 'init': init_out,
           'halu': halu_out, 'fullval': fullval,
           'EV': EV, 'SRC': SRC},
          open(OUT, 'w', encoding='utf-8'), separators=(',', ':'))
print("wrote", OUT, os.path.getsize(OUT), "bytes")
print("cells em:", len(out_cells['em_v2']), "bert:", len(out_cells['bert']))
print("summary rows:", len(summ['em_v2']))
print("attention keys:", sorted(attention))
print("halu keys:", len(halu_out))
# sanity: paper values
for chk, got in [("8B squad->squad dEM +0.54", out_cells['em_v2'][f'{QW}|squad|squad']['d']),
                 ("8B squad->squad dBERT +0.57", out_cells['bert'][f'{QW}|squad|squad']['d']),
                 ("8B mixed offdiag dEM +0.15", summ['em_v2'][f'{QW}|mixed']['od']),
                 ("8B mixed offdiag dBERT +0.24", summ['bert'][f'{QW}|mixed']['od']),
                 ("Mistral mixed offdiag dBERT +0.40", summ['bert'][f'{MI}|mixed']['od']),
                 ("Phi mixed offdiag dBERT +0.46", summ['bert'][f'{PH}|mixed']['od']),
                 ("LoRA r8 squad diag dEM +0.57", out_cells['em_v2'][f'{L8}|squad|squad']['d']),
                 ("LoRA r1 squad diag dEM +0.58", out_cells['em_v2'][f'{L1}|squad|squad']['d'])]:
    print(f"  {chk:38s} -> {got:+.4f}")
