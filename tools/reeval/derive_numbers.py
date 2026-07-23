"""Derive every corrected number the paper needs, from the CSVs only."""
import csv, statistics
from collections import defaultdict
f = float
BASE = r'c:/Users/jarauta/Desktop/LLMs/SystemPromptFinetunning/'
rows  = list(csv.DictReader(open(BASE+'logs/reeval/corrected_matrix.csv', encoding='utf-8')))
brows = list(csv.DictReader(open(BASE+'logs/reeval/corrected_baselines.csv', encoding='utf-8')))

EV = ['sst2','mnli','squad','triviaqa','bioasq','drop']
SRC = ['sst2','mnli','squad','triviaqa','bioasq','drop','mixed']
QW, MI, PH = 'Qwen3-8B', 'Mistral-7B-Instruct-v0.3', 'Phi-3.5-mini-instruct'

base_em = {(b['model'], b['eval_benchmark']): f(b['em_v2']) for b in brows}
base_em1= {(b['model'], b['eval_benchmark']): f(b['em_v1']) for b in brows}
base_bt = {(b['model'], b['eval_benchmark']): f(b['bert'])  for b in brows}

def agg(col):
    d = defaultdict(list)
    for r in rows:
        d[(r['model'], r['train_dataset'], r['eval_benchmark'])].append(f(r[col]))
    return {k: statistics.mean(v) for k, v in d.items()}

D2, D1, DB = agg('delta_em_v2'), agg('delta_em_v1'), agg('delta_bert')
T2, TB     = agg('trained_em_v2'), agg('trained_bert')

def offdiag(model, src, D):
    cells = [D[(model, src, e)] for e in EV if e != src]
    return statistics.mean(cells)

def headroom_pct(model, src, D, base, floor):
    vals = []
    for e in EV:
        if e == src: continue
        d = D[(model, src, e)]; b = base[(model, e)]
        room = (1 - b) if d >= 0 else (b - floor)
        vals.append(d / room if room else 0.0)
    return statistics.mean(vals)

ROWS = [(QW, s) for s in SRC] + [(MI,'mixed'), (PH,'mixed')]

print('='*100)
print('EM(v2) MATRIX  [cell = delta, (base) = eval baseline em_v2]')
print(f"{'row':28s}" + ''.join(f"{e:>11s}" for e in EV) + f"{'offdiag':>10s}{'hr%':>8s}")
for m, s in ROWS:
    line = f"{m[:14]+'/'+s:28s}"
    for e in EV:
        line += f"{D2[(m,s,e)]:+11.3f}"
    line += f"{offdiag(m,s,D2):+10.3f}{headroom_pct(m,s,D2,base_em,0.0)*100:+7.0f}%"
    print(line)
print(f"{'BASELINE em_v2 Qwen':28s}" + ''.join(f"{base_em[(QW,e)]:11.3f}" for e in EV))
print(f"{'BASELINE em_v2 Mistral':28s}" + ''.join(f"{base_em[(MI,e)]:11.3f}" for e in EV))
print(f"{'BASELINE em_v2 Phi':28s}" + ''.join(f"{base_em[(PH,e)]:11.3f}" for e in EV))

print()
print('='*100)
print('EM(v1) offdiag means (OLD, for locating text)')
for m, s in ROWS:
    print(f"  {m[:14]+'/'+s:24s} v1 {offdiag(m,s,D1):+.3f}  ->  v2 {offdiag(m,s,D2):+.3f}   "
          f"hr% v1 {headroom_pct(m,s,D1,base_em1,0.0)*100:+.0f}% -> v2 {headroom_pct(m,s,D2,base_em,0.0)*100:+.0f}%")

print()
print('='*100)
print('BERT MATRIX (budget-corrected)')
print(f"{'row':28s}" + ''.join(f"{e:>11s}" for e in EV) + f"{'offdiag':>10s}{'hr%':>8s}")
for m, s in ROWS:
    line = f"{m[:14]+'/'+s:28s}"
    for e in EV:
        line += f"{DB[(m,s,e)]:+11.3f}"
    line += f"{offdiag(m,s,DB):+10.3f}{headroom_pct(m,s,DB,base_bt,-0.5)*100:+7.0f}%"
    print(line)
print(f"{'BASELINE bert Qwen':28s}" + ''.join(f"{base_bt[(QW,e)]:11.3f}" for e in EV))
print(f"{'BASELINE bert Mistral':28s}" + ''.join(f"{base_bt[(MI,e)]:11.3f}" for e in EV))
print(f"{'BASELINE bert Phi':28s}" + ''.join(f"{base_bt[(PH,e)]:11.3f}" for e in EV))

print()
print('='*100)
print('DIAGONALS (train==eval), Qwen3-8B: EM v1->v2, BERT, trained abs, baseline')
for s in EV:
    print(f"  {s:9s} EM {D1[(QW,s,s)]:+.3f} -> {D2[(QW,s,s)]:+.3f} | BERT {DB[(QW,s,s)]:+.3f} | "
          f"trainedEM {T2[(QW,s,s)]:.3f} baseEM {base_em[(QW,s)]:.3f} | "
          f"trainedBERT {TB[(QW,s,s)]:.3f} baseBERT {base_bt[(QW,s)]:.3f}")

print()
print('--- headroom fig 8B points (baseline_bert, delta_bert) for 6 diagonals ---')
for s in EV:
    print(f"  ({base_bt[(QW,s)]:.2f},{DB[(QW,s,s)]:.2f})  {s}")

print()
print('='*100)
print('SIGN COUNTS, off-diagonal, Qwen3-8B 7x6 (36 off-diagonal cells)')
for name, D in (('EM v1', D1), ('EM v2', D2), ('BERT', DB)):
    cells = [D[(QW,s,e)] for s in SRC for e in EV if e != s]
    pos = sum(1 for c in cells if c > 0)
    print(f"  {name}: {pos}/{len(cells)} positive, mean {statistics.mean(cells):+.3f}, "
          f"mean excl. mnli row {statistics.mean([D[(QW,s,e)] for s in SRC if s!='mnli' for e in EV if e!=s]):+.3f}")

print()
print('COLUMN MEANS (cross-source, off-diagonal), Qwen3-8B')
for name, D in (('EM v1', D1), ('EM v2', D2), ('BERT', DB)):
    print(f"  {name}: " + '  '.join(
        f"{e} {statistics.mean([D[(QW,s,e)] for s in SRC if s != e]):+.3f}" for e in EV))

print()
print('='*100)
print('SEED SD of corrected delta (population, ddof=0) over 54 three-seed cells')
d = defaultdict(list)
for r in rows:
    d[(r['model'], r['train_dataset'], r['eval_benchmark'])].append(f(r['delta_em_v2']))
sds = [statistics.pstdev(v) for v in d.values() if len(v) == 3]
print(f"  n={len(sds)} mean={statistics.mean(sds):.3f} max={max(sds):.3f}")
mx = max(d.items(), key=lambda kv: statistics.pstdev(kv[1]) if len(kv[1])==3 else -1)
print(f"  max cell: {mx[0]} sd={statistics.pstdev(mx[1]):.3f} vals={[round(x,3) for x in mx[1]]}")

print()
print('SIGN CONSISTENCY of corrected delta across 3 seeds (54 cells)')
consist = sum(1 for v in d.values() if len(v)==3 and (all(x>0 for x in v) or all(x<0 for x in v) or all(x==0 for x in v)))
print(f"  {consist}/54 cells have all three seeds on the same side of zero")

print()
print('TRAINED-ARM extractor shift by model (v2-v1)')
t = defaultdict(list)
for r in rows: t[r['model']].append(f(r['trained_em_v2']) - f(r['trained_em_v1']))
for m, v in t.items():
    print(f"  {m:26s} mean {statistics.mean(v):+.4f} max {max(v):+.3f}")

print()
print('BERT |delta| between arms note: baseline trunc rates (original budget-64 evidence lives in reeval trunc col)')
for b in brows:
    print(f"  {b['model'][:14]:14s} {b['eval_benchmark']:9s} trunc@256={f(b['trunc']):.3f} pred_len={f(b['pred_len']):.1f}")

print()
print('='*100)
print('PAIRED TEST: corrected delta_em_v2 over 54 Qwen3-8B+xarch cells (seed-averaged), sign test')
cells = [D2[(m,s,e)] for m,s in ROWS for e in EV]
pos = sum(1 for c in cells if c>0); neg = sum(1 for c in cells if c<0)
print(f"  {len(cells)} seed-averaged cells: {pos} positive, {neg} negative, {len(cells)-pos-neg} zero")
qa_cells = [(m,s,e,D2[(m,s,e)]) for m,s in ROWS for e in ('squad','triviaqa','bioasq','drop')]
print(f"  QA-target cells: {sum(1 for c in qa_cells if c[3]>0)}/{len(qa_cells)} positive")
