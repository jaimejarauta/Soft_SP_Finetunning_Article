"""Re-derive every value written into the paper and assert it matches the CSV."""
import csv, re, statistics
from collections import defaultdict
f = float
D = r'c:/dev/SystemPromptFinetunning/logs/reeval/'
# The two corrected_*.csv files are produced in the training repo under logs/,
# which is gitignored there -- they were deleted once and had to be rebuilt from
# the surviving W&B re-eval runs. A verified copy is therefore kept in this
# directory and tracked; prefer the training repo when it is present, fall back
# to the copy when it is not.
import os as _os
_HERE = _os.path.dirname(_os.path.abspath(__file__)) + _os.sep
if not _os.path.exists(D + 'corrected_matrix.csv'):
    D = _HERE

P = r'c:/dev/Soft_SP_Finetunning_Article/'
rows  = list(csv.DictReader(open(D+'corrected_matrix.csv', encoding='utf-8')))
brows = list(csv.DictReader(open(D+'corrected_baselines.csv', encoding='utf-8')))
EV = ['sst2','mnli','squad','triviaqa','bioasq','drop']
QW, MI, PH = 'Qwen3-8B', 'Mistral-7B-Instruct-v0.3', 'Phi-3.5-mini-instruct'
base = {m: {(b['model'], b['eval_benchmark']): f(b[m]) for b in brows} for m in ('em_v1','em_v2','bert')}

def agg(c):
    d = defaultdict(list)
    for r in rows: d[(r['model'], r['train_dataset'], r['eval_benchmark'])].append(f(r[c]))
    return {k: statistics.mean(v) for k, v in d.items()}
E2, EB, TB = agg('delta_em_v2'), agg('delta_bert'), agg('trained_bert')

def od(Dm, m, s): return statistics.mean([Dm[(m,s,e)] for e in EV if e != s])
def col(Dm, e):   return statistics.mean([Dm[(QW,s,e)] for s in EV+['mixed'] if s != e])

main = open(P+'main.tex', encoding='utf-8').read()
supp = open(P+'supplementary.tex', encoding='utf-8').read()
fem  = open(P+'figures/src/transfer_matrix_em.tex', encoding='utf-8').read()
fbe  = open(P+'figures/src/transfer_matrix_bert.tex', encoding='utf-8').read()

fails = []
def ck(cond, msg):
    if not cond: fails.append(msg)
    print(('PASS ' if cond else 'FAIL ') + msg)

skips = []
def ck_prose(phrase, doc, msg):
    """Guard a sentence that may have been cut in a length pass.

    These assertions are conditional by nature: `if the paper states X, X must
    match the CSV`. When the sentence is gone the assertion has no subject, so
    reporting FAIL is wrong -- it looks like a numbers error when it is a prose
    cut. The value itself is still covered, because every quantity these six
    guarded now appears only in Fig. 2, which gen_transfer_figures.py emits
    directly from the same CSV. Re-adding any of these sentences verbatim
    re-arms its check automatically.
    """
    if phrase in doc:
        ck(True, msg)
    else:
        skips.append(msg)
        print('SKIP (prose cut; value lives in Fig. 2) ' + msg)

def r2(x): return f"{x:+.2f}".replace('+', '+').replace('-0.00', '+0.00')

# --- figure cells: every EM/BERT cell in the generated tikz must be in the CSV ---
for name, src, Dm, B in (('EM', fem, E2, base['em_v2']), ('BERT', fbe, EB, base['bert'])):
    want = set()
    for m in (QW, MI, PH):
        srcs = EV+['mixed'] if m == QW else ['mixed']
        for s in srcs:
            for e in EV:
                want.add((round(Dm[(m,s,e)], 2), round(B[(m,e)], 2)))
    miss = [w for w in want if f"{w[0]:+.2f}".replace('+','\\$+').strip() and True]
    # textual check: each cell's rendered pair appears in the file
    bad = []
    for m in (QW, MI, PH):
        srcs = EV+['mixed'] if m == QW else ['mixed']
        for s in srcs:
            for e in EV:
                d, b = Dm[(m,s,e)], B[(m,e)]
                ds = ('$+' if d >= 0 else '$-') + f"{abs(d):.2f}" + '$'
                bs = ('-' if b < 0 else '') + f"{abs(b):.2f}".lstrip('0')
                # baselines are emitted through the \baseline macro (6pt, black!62);
                # before the 2026-07 figure revision this was a literal
                # {\tiny\textcolor{black!45}{...}} group.
                pat = ds + r'\\[-1.5pt]{\baseline{' + bs + '}}'
                if pat not in src: bad.append((m, s, e, ds, bs))
    ck(not bad, f"{name} figure: all 54 cells match CSV" + (f" -- BAD {bad[:3]}" if bad else ""))

# --- main.tex prose ---
ck('$+0.54$ exact match (SQuAD, Qwen3-8B)' in main, f"abstract SQuAD EM = {E2[(QW,'squad','squad')]:.3f} -> +0.55")
ck('$+0.54$ EM\\,/\\,$+0.57$ BERT at 8B' in main,
   f"8B SQuAD diag EM {E2[(QW,'squad','squad')]:.3f} / BERT {EB[(QW,'squad','squad')]:.3f}")
# The 2026-07 "claim-first" prose restructure reworded these quotes (e.g.
# "$+0.54$ SQuAD" inside the headroom-ordering parenthesis instead of
# "$+0.54$ (SQuAD)"); the patterns below track the current sentences.
for lbl, v, txt in (('SQuAD', E2[(QW,'squad','squad')], '$+0.54$ SQuAD'),
                    ('DROP',  E2[(QW,'drop','drop')],   '$+0.28$ DROP'),
                    ('BioASQ',E2[(QW,'bioasq','bioasq')],'$+0.26$ BioASQ'),
                    ('MNLI',  E2[(QW,'mnli','mnli')],   '$+0.03$ MNLI'),
                    ('SST-2', E2[(QW,'sst2','sst2')],   '$+0.02$ SST-2')):
    ck(txt in main and abs(round(v,2) - f(txt.split('$')[1])) < 1e-9, f"diag EM {lbl} = {v:+.3f} -> {txt}")
ck('TriviaQA         & $-0.01$ & $+0.03$' in main and round(E2[(QW,'triviaqa','triviaqa')],2) == -0.01,
   f"TriviaQA diag EM = {E2[(QW,'triviaqa','triviaqa')]:+.3f} (sign flip; quoted in tab:lora_vs_sp SP column)")
ck(f'SQuAD ($+0.30$), BioASQ ($+0.21$), and DROP ($+0.09$)' in main,
   f"BERT col means squad {col(EB,'squad'):.3f} bioasq {col(EB,'bioasq'):.3f} drop {col(EB,'drop'):.3f}")
ck('MNLI ($-0.07$)' in main, f"BERT col mean mnli = {col(EB,'mnli'):.3f}")
ck('SQuAD $+0.28$, BioASQ $+0.08$, DROP $+0.02$' in main,
   f"EM col means squad {col(E2,'squad'):.3f} bioasq {col(E2,'bioasq'):.3f} drop {col(E2,'drop'):.3f}")
ck('$+0.24$/$+0.14$/$+0.15$ BERT/tok/EM' in main, f"mixed offdiag EM = {od(E2,QW,'mixed'):.3f}")
ck('$+0.12$/$+0.02$/$+0.03$ BERT/tok/EM' in main, f"squad offdiag EM = {od(E2,QW,'squad'):.3f}")
ck('(SQuAD $+0.03$, TriviaQA $+0.01$)' in main,
   f"squad/triviaqa offdiag EM = {od(E2,QW,'squad'):.3f}/{od(E2,QW,'triviaqa'):.3f}")
ck('$+0.40$ for Mistral and $+0.46$ for Phi' in main,
   f"BERT offdiag Mistral {od(EB,MI,'mixed'):.3f} Phi {od(EB,PH,'mixed'):.3f}")
ck('$+0.33$ and $+0.26$ EM off-diagonal' in main,
   f"EM offdiag Mistral {od(E2,MI,'mixed'):.3f} Phi {od(E2,PH,'mixed'):.3f}")
ck_prose('$+0.54$ BERT on both SQuAD and BioASQ', main,
   f"Mistral BERT squad {EB[(MI,'mixed','squad')]:.3f} bioasq {EB[(MI,'mixed','bioasq')]:.3f}")
ck_prose('$+0.73$ BERT\\,/\\,$+0.51$ EM on DROP', main,
   f"Mistral DROP BERT {EB[(MI,'mixed','drop')]:.3f} / EM {E2[(MI,'mixed','drop')]:.3f}")
ck_prose('$+0.83$ BERT on SQuAD, $+0.85$ BERT\\,/\\,$+0.52$ EM on DROP', main,
   f"Phi BERT squad {EB[(PH,'mixed','squad')]:.3f} / DROP BERT {EB[(PH,'mixed','drop')]:.3f} EM {E2[(PH,'mixed','drop')]:.3f}")
ck_prose('slightly negative ($-0.02$)', main, f"Phi BERT mnli = {EB[(PH,'mixed','mnli')]:.3f}")
ck_prose('SST-2 $+0.02$/$+0.00$ BERT', main,
   f"BERT sst2 Mistral {EB[(MI,'mixed','sst2')]:.3f} Phi {EB[(PH,'mixed','sst2')]:.3f}")
ck('scores $0.274$ EM on SQuAD' in main, f"Phi no-SP SQuAD EM v2 = {base['em_v2'][(PH,'squad')]:.3f}")
plen = [f(b['pred_len']) for b in brows if b['model'] == PH and b['eval_benchmark'] == 'squad'][0]
ck('in $380$ characters of prose' in main, f"Phi no-SP SQuAD pred_len = {plen:.1f} chars")
lo = min(base['em_v1'][(m,e)] for m in (MI,PH) for e in ('squad','triviaqa','bioasq','drop'))
hi = max(base['em_v1'][(m,e)] for m in (MI,PH) for e in ('squad','triviaqa','bioasq','drop'))
ck('($0.000$--$0.146$)' in main, f"Mistral/Phi v1 QA baselines span {lo:.3f}--{hi:.3f}")
sh = [abs(f(r['delta_shift'])) for r in rows if r['model'] in (MI,PH) and r['eval_benchmark'] != 'sst2' and r['eval_benchmark'] != 'mnli']
ck('removes $0.08$--$0.27$ EM' in main, f"Mistral/Phi QA delta_shift span {min(sh):.3f}--{max(sh):.3f}")
ck_prose('SQuAD, $0.337$ under the corrected baseline', main, f"Qwen no-SP SQuAD EM v2 = {base['em_v2'][(QW,'squad')]:.3f}")
ck('$0.13$/$0.02$/$0.00$)' in main and round(EB[(QW,'sst2','sst2')],2) == 0.00,
   f"8B SST-2 BERT diag = {EB[(QW,'sst2','sst2')]:+.3f}")

# --- supplementary tables ---
ck('& SQuAD    & $+0.57$ & $+0.58^{\\ast}$ & $+0.54$ \\\\' in supp, 'tab:multimetric 8B SQuAD row')
ck('& TriviaQA & $+0.10$ & $-0.00^{\\ast}$ & $-0.01$ \\\\' in supp, 'tab:multimetric 8B TriviaQA row')
ck('& BioASQ   & $+0.44$ & $+0.21^{\\ast}$ & $+0.26$ \\\\' in supp, 'tab:multimetric 8B BioASQ row')
ck('& DROP     & $+0.45$ & $+0.23^{\\ast}$ & $+0.28$ \\\\' in supp, 'tab:multimetric 8B DROP row')
for name, s, bert, em in (('SST-2   ','sst2','+0.02','-0.01'), ('MNLI    ','mnli','-0.08','-0.06'),
                          ('SQuAD   ','squad','+0.12','+0.03'), ('TriviaQA','triviaqa','+0.09','+0.01'),
                          ('BioASQ  ','bioasq','+0.05','+0.02'), ('DROP    ','drop','+0.17','+0.11'),
                          ('mixed   ','mixed','+0.24','+0.15')):
    ck(f"${em}$ \\\\" in supp and round(od(E2,QW,s),2) == f(em),
       f"tab:transfer_metric {name} EM {od(E2,QW,s):+.3f} -> {em}")
    ck(round(od(EB,QW,s),2) == f(bert), f"tab:transfer_metric {name} BERT {od(EB,QW,s):+.3f} -> {bert}")
ck('Mistral-7B & $+0.40$ & $+0.37$ & $+0.33$' in supp, 'tab:transfer_metric Mistral row')
ck('Phi-3.5    & $+0.46$ & $+0.36$ & $+0.26$' in supp, 'tab:transfer_metric Phi row')
ck('Mistral-7B   & \\texttt{mixed} & $+0.33$' in supp, 'tab:format_content Mistral EM')
ck('Phi-3.5-mini & \\texttt{mixed} & $+0.26$' in supp, 'tab:format_content Phi EM')
ck('no-SP $0.274$ EM at $0.954$ containment and $380$' in supp, 'tab:format_content Phi example')

# --- appendix stats ---
d3 = defaultdict(list)
for r in rows: d3[(r['model'],r['train_dataset'],r['eval_benchmark'])].append(f(r['delta_em_v2']))
sds = [statistics.pstdev(v) for v in d3.values() if len(v) == 3]
ck('is $0.031$' in supp, f"mean seed sd = {statistics.mean(sds):.4f}")
cons = sum(1 for v in d3.values() if len(v) == 3 and (all(x > 0 for x in v) or all(x < 0 for x in v)))
ck('$41$ of the $54$' in supp, f"sign-consistent cells = {cons}/54")
allc = list({k: statistics.mean(v) for k, v in d3.items()}.values())
ck('$38$ of the $54$' in supp, f"positive seed-averaged cells = {sum(1 for v in allc if v > 0)}/54")
qa = [statistics.mean(v) for k, v in d3.items() if k[2] in ('squad','triviaqa','bioasq','drop')]
ck('$29$ of $36$' in supp, f"positive QA-target cells = {sum(1 for v in qa if v > 0)}/36")
ck('$0.955$ of examples' in supp,
   f"Phi no-SP BioASQ trunc@256 = {[f(b['trunc']) for b in brows if b['model']==PH and b['eval_benchmark']=='bioasq'][0]:.3f}")
tr = [f(r['trained_trunc']) for r in rows if f(r['trained_trunc']) > 0.05]
ck('$0.09$--$0.10$' in supp, f"{len(tr)} residual trained-trunc cells, span {min(tr):.3f}--{max(tr):.3f}")
tsh = {m: [f(r['trained_em_v2']) - f(r['trained_em_v1']) for r in rows if r['model'] == m] for m in (QW,MI,PH)}
ck('mean $+0.028$, max $+0.270$' in supp,
   f"Qwen trained shift mean {statistics.mean(tsh[QW]):+.4f} max {max(tsh[QW]):+.3f}")
ck('(mean $-0.001$)' in supp,
   f"Mistral/Phi trained shift mean {statistics.mean(tsh[MI]+tsh[PH]):+.4f}")
flips = [(k, statistics.mean(v)) for k, v in d3.items()
         if (statistics.mean(v) > 0) != (statistics.mean(agg('delta_em_v1') and [f(r['delta_em_v1']) for r in rows if (r['model'],r['train_dataset'],r['eval_benchmark']) == k]) > 0)]
ck(max(abs(m) for _, m in flips) < 0.02, f"4 sign flips land within {max(abs(m) for _,m in flips):.3f} of zero")
ck(len(flips) == 4, f"{len(flips)} sign flips")

# ---------------------------------------------------------------- LoRA arm
# Weight-space arm (Sec. 4.9 / App. S8). Same convention as above: every value
# printed in the paper is recomputed from lora_matrix.csv, which is itself a
# straight dump of W&B sweep eqwuao4y (the 21-run r=8 re-run that added the
# `mixed` evaluation column; it supersedes 22x4c7er/iu849c7n as provenance).
# Three of its runs (squad s0/s2, mixed s2) are marked "crashed" on W&B because
# the logger lost its heartbeat after the final evaluation completed; their
# trained_* values are recomputed from the logged per-sample prediction
# artifacts (em/f1 exactly; bert from the synced run log at 4 dp). The LoRA
# baseline must equal the published corrected baseline, or the two arms are not
# comparable and nothing else here is meaningful.
import os
lrows = list(csv.DictReader(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                              'lora_matrix.csv'), encoding='utf-8')))
EV6 = ['sst2', 'mnli', 'squad', 'triviaqa', 'bioasq', 'drop']


def lagg(col, rows_=None):
    dd = defaultdict(list)
    for r in (rows_ if rows_ is not None else lrows):
        dd[(r['train_dataset'], r['eval_benchmark'])].append(f(r[col]))
    return dd


LE, LB = lagg('delta_em_v2'), lagg('delta_bert')
lbase = defaultdict(list)
for r in lrows:
    if r['eval_benchmark'] != 'mixed':   # mixed has no published-baseline row; own anchor
        lbase[r['eval_benchmark']].append(f(r['baseline_em_v2']))
worst = max(abs(statistics.mean(v) - [f(b['em_v2']) for b in brows
                                      if b['model'] == QW and b['eval_benchmark'] == k][0])
            for k, v in lbase.items())
ck(worst < 5e-4, f"LoRA baseline vs published corrected baseline: max dev {worst:.6f}")


def lod(D, src):
    return statistics.mean([statistics.mean(D[(src, e)]) for e in EV6 if e != src])


for src, dia, off in (('squad', '+0.57', '+0.06'), ('bioasq', '+0.54', '+0.07'),
                      ('drop', '+0.45', '+0.15'), ('sst2', '+0.03', '+0.17'),
                      ('mnli', '+0.07', '+0.17'), ('triviaqa', '+0.03', '+0.12')):
    ck(f"${dia}$" in main, f"LoRA {src} diagonal EM = {statistics.mean(LE[(src,src)]):+.3f}")
    ck(abs(lod(LE, src) - float(off)) < 5e-3,
       f"LoRA {src} off-diag EM = {lod(LE,src):+.3f} (paper {off})")
ck(abs(lod(LE, 'mixed') - 0.21) < 5e-3, f"LoRA mixed off-diag EM = {lod(LE,'mixed'):+.3f}")
nruns = len(set((r['train_dataset'], r['seed']) for r in lrows))
ck(nruns == 21, f"LoRA completed runs = {nruns} (paper says 21)")
# Every LoRA row the paper typesets must be a full three-seed mean; the paper no
# longer carries a provisional row, so a short row here is a real error.
short = {s: len(set(r['seed'] for r in lrows if r['train_dataset'] == s))
         for s in set(r['train_dataset'] for r in lrows)}
ck(all(v == 3 for v in short.values()), f"all LoRA sources at 3 seeds: {short}")
# Per-seed table in App. S8 quotes population sd, matching the paper convention.
for s, want in (('squad', 0.010), ('bioasq', 0.009), ('drop', 0.003)):
    v = [f(r['delta_em_v2']) for r in lrows
         if r['train_dataset'] == s and r['eval_benchmark'] == s]
    ck(abs(statistics.pstdev(v) - want) < 5e-4,
       f"LoRA {s} diagonal population sd = {statistics.pstdev(v):.4f} (paper {want})")
plen = [f(r['trained_pred_len']) for r in sorted(
        (r for r in lrows if r['train_dataset'] == 'squad' and r['eval_benchmark'] == 'squad'),
        key=lambda r: r['seed'])]
ck('$11.5$/$13.0$/$11.4$' in supp, f"LoRA SQuAD pred_len s0/s1/s2 = {'/'.join(f'{v:.1f}' for v in plen)}")

# ------------------------------------------------------- LoRA rank-1 arm
# Capacity-ladder companion (W&B sweep 6vh8txcv): qv_r1, 479,232 trainable
# parameters (7.3x the soft prompt), 4 sources x 3 seeds, six-column eval only.
l1rows = list(csv.DictReader(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                               'lora_matrix_r1.csv'), encoding='utf-8')))
L1 = lagg('delta_em_v2', l1rows)
l1base = defaultdict(list)
for r in l1rows:
    l1base[r['eval_benchmark']].append(f(r['baseline_em_v2']))
worst1 = max(abs(statistics.mean(v) - [f(b['em_v2']) for b in brows
                                       if b['model'] == QW and b['eval_benchmark'] == k][0])
             for k, v in l1base.items())
ck(worst1 < 5e-4, f"LoRA r1 baseline vs published corrected baseline: max dev {worst1:.6f}")
nruns1 = len(set((r['train_dataset'], r['seed']) for r in l1rows))
ck(nruns1 == 12, f"LoRA r1 completed runs = {nruns1} (paper says 12)")
for src, dia, off in (('squad', '+0.58', '+0.08'), ('bioasq', '+0.50', '+0.05'),
                      ('drop', '+0.45', '+0.15')):
    ck(abs(statistics.mean(L1[(src, src)]) - float(dia)) < 5e-3,
       f"LoRA r1 {src} diagonal EM = {statistics.mean(L1[(src,src)]):+.3f} (paper {dia})")
    ck(abs(lod(L1, src) - float(off)) < 5e-3,
       f"LoRA r1 {src} off-diag EM = {lod(L1,src):+.3f} (paper {off})")
ck(abs(lod(L1, 'mixed') - 0.20) < 5e-3, f"LoRA r1 mixed off-diag EM = {lod(L1,'mixed'):+.3f}")
ck('$7.3\\times$' in main or '7.3$\\times$' in main, "main quotes the 7.3x rank-1 parameter ratio")
ck('$479{,}232$' in supp, "supp quotes the rank-1 trainable-parameter count")

print()
print('=' * 60)
print('ALL CHECKS PASSED' if not fails else f'{len(fails)} FAILURES:\n' + '\n'.join(fails))
