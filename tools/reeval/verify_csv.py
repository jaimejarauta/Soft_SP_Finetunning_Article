import csv, statistics
from collections import defaultdict
f = float
BASE = r'c:/Users/jarauta/Desktop/LLMs/SystemPromptFinetunning/'
rows  = list(csv.DictReader(open(BASE+'logs/reeval/corrected_matrix.csv', encoding='utf-8')))
brows = list(csv.DictReader(open(BASE+'logs/reeval/corrected_baselines.csv', encoding='utf-8')))

assert len(rows) == 162, len(rows)
assert len(brows) == 18, len(brows)
assert len({(r['model'], r['train_dataset'], r['seed']) for r in rows}) == 27
assert {r['eval_benchmark'] for r in rows} == {'sst2','mnli','squad','triviaqa','bioasq','drop'}

for r in rows:
    assert abs((f(r['trained_em_v1']) - f(r['baseline_em_v1'])) - f(r['delta_em_v1'])) < 1e-9
    assert abs((f(r['trained_em_v2']) - f(r['baseline_em_v2'])) - f(r['delta_em_v2'])) < 1e-9
    assert abs((f(r['delta_em_v2']) - f(r['delta_em_v1'])) - f(r['delta_shift']))   < 1e-9

for r in rows:
    if r['eval_benchmark'] in ('sst2','mnli'):
        assert abs(f(r['delta_em_v1']) - f(r['delta_em_v2'])) < 1e-9, r

for b in brows:
    assert f(b['em_v2']) >= f(b['em_v1']) - 1e-9, b

seen = defaultdict(set)
for r in rows:
    seen[(r['model'], r['eval_benchmark'])].add(round(f(r['baseline_em_v2']), 9))
assert all(len(v) == 1 for v in seen.values()), 'baseline varies across seeds -- BUG'

agg = defaultdict(list)
for r in rows:
    agg[(r['model'], r['train_dataset'], r['eval_benchmark'])].append(
        (f(r['delta_em_v1']), f(r['delta_em_v2'])))
ORDER = ['sst2','mnli','squad','triviaqa','bioasq','drop']
for k in sorted(agg, key=lambda k: (k[0], k[1], ORDER.index(k[2]))):
    v = agg[k]
    print(f"{k[0]:24s} {k[1]:9s} -> {k[2]:9s}  "
          f"{statistics.mean(x[0] for x in v):+.3f} -> {statistics.mean(x[1] for x in v):+.3f}  "
          f"(n={len(v)})")

# extra: trained/baseline seed-averaged v2 values, and seed sd
print('\n--- seed sd of corrected delta (3-seed cells) ---')
sds = [statistics.stdev([x[1] for x in v]) for v in agg.values() if len(v) == 3]
print(f"cells={len(sds)} mean_sd={statistics.mean(sds):.3f} max_sd={max(sds):.3f}")

print('\n--- baselines v1 -> v2 ---')
for b in brows:
    print(f"{b['model']:26s} {b['eval_benchmark']:9s} {f(b['em_v1']):.3f} -> {f(b['em_v2']):.3f}  bert={f(b['bert']):.3f} trunc={f(b['trunc']):.3f} n={b['n']}")

print('\n--- sign flips (v1 vs v2, seed-averaged) ---')
for k in sorted(agg, key=lambda k: (k[0], k[1], ORDER.index(k[2]))):
    v = agg[k]
    a = statistics.mean(x[0] for x in v); b2 = statistics.mean(x[1] for x in v)
    if (a > 0) != (b2 > 0):
        print(f"  {k[0]} {k[1]}->{k[2]}: {a:+.3f} -> {b2:+.3f}")

print('\n--- trained arm v1 vs v2 shift, by model ---')
tsh = defaultdict(list)
for r in rows:
    tsh[r['model']].append(f(r['trained_em_v2']) - f(r['trained_em_v1']))
for m, v in tsh.items():
    print(f"  {m:26s} mean={statistics.mean(v):+.4f} max={max(v):+.3f} min={min(v):+.3f}")

print('\n--- trained trunc > 0.05 ---')
for r in rows:
    if f(r['trained_trunc']) > 0.05:
        print(f"  {r['model']} {r['train_dataset']} s{r['seed']} -> {r['eval_benchmark']}: {f(r['trained_trunc']):.3f}")

print('\n--- delta_bert seed-averaged (Qwen + mixed) ---')
bagg = defaultdict(list)
for r in rows:
    bagg[(r['model'], r['train_dataset'], r['eval_benchmark'])].append(f(r['delta_bert']))
for k in sorted(bagg, key=lambda k: (k[0], k[1], ORDER.index(k[2]))):
    print(f"  {k[0]:24s} {k[1]:9s} -> {k[2]:9s} {statistics.mean(bagg[k]):+.3f}")

print('ALL CHECKS PASSED')
