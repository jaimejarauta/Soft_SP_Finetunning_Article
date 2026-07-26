# Final-experiment audit — 2026-07-26

Everything below is recomputed from the W&B source of truth (entity
`jaimejarauta-universidad-pontificia-comillas`, projects `systemprompt-finetuning` /
`systemprompt-finetuning_eval`) and the local fullval archive
(`C:\Users\jarauta\Downloads\fullval-mixed-sp\`). No number was taken from the draft.
Ranking/reporting used `restored_best_val_score` or final-eval `trained/*` summaries, never
summary `val/*` (the one deliberate exception is documented in §5.5).

---

## A. Completeness — per-sweep audit

| Paper section | Sweep(s) | Expected grid | Found | Verdict |
|---|---|---|---|---|
| Transfer grid 8B | `zt1vzj88` `z6w9gqiz` `i67jgelb` | 7 ds × 3 seeds = 21 | 21 finished, every (ds, seed) cell present | **COMPLETE** |
| Cross-arch mixed | `je3tmu5i` | 2 models × 3 seeds = 6 | 6 finished | **COMPLETE** |
| Cross-arch classification | `wtky3hs8` + `xk4kadnt` | 6 models × 2 ds × 2 seeds = 24 | 22 finished in `wtky3hs8` + Gemma·MNLI s0/s1 in `xk4kadnt` = 24; the only crashed run (`szbvheru`, Gemma·MNLI s0) is superseded by the fill | **COMPLETE (24/24)** |
| LoRA r8 | `eqwuao4y` | 7 ds × 3 seeds = 21 | 21, **all now `finished` on W&B** (the 3 formerly-crashed runs `ecceduck`/`bnennm9w`/`2ebad89a` have been state-repaired; their summaries carry v1 EM only — v2 still comes from the salvage artifacts) | **COMPLETE** |
| LoRA r1 | `6vh8txcv` | {mixed,squad,bioasq,drop} × 3 seeds = 12 | 12 finished | **COMPLETE** |
| Attention | `h1kvsdjz` | 3 models × 2 ds × 3 seeds = 18 | 18 finished, all converged (rbvs 0.87–1.00) | **COMPLETE** |
| Length ladder | `ooewtxa8` | 2 ds × 5 L × 3 seeds = 30 | 30 finished | **COMPLETE** |
| Init control | `u7po48ww` + `q13bm0wg` | 3 ds × 2 inits × 3 seeds = 18 | 12 + 6 finished | **COMPLETE** |
| Halu (CE) | `i80mv0l5` | {halueval, squad_v2} × 3 seeds = 6 | 6 finished | **COMPLETE** |
| Fullval | `_eval` group `fullval-mixed-sp` | 8 benchmarks × 2 arms = 16 units (36 shards) | 36 shard runs finished (crashed `e19e09oi` nosp-mnli-sh2 successfully re-run as `86893pdi`; unrelated `failed` run `vnbtyclm` is not part of the campaign) | **COMPLETE** |

**`final-crossarch-classification-seed2` does NOT exist** (all 39 project sweeps enumerated).
→ The classification table stays **2-seed BY DESIGN**; Gemma's 2 seeds are not incomplete.

## B. Failures

Zero unrecovered failures in the paper set. The only non-finished runs touching it:
`szbvheru` (superseded by `xk4kadnt`) and fullval shard `e19e09oi` (re-run). The three
`eqwuao4y` "crashed" runs are now `finished` on W&B (project memory updated).

## C. Fullval integrity

- 16/16 units; local `results.machine*.csv` == W&B summaries on **144/144** checked cells.
- **Row parity holds on all 8 benchmarks** (same shards, same n on both arms):
  bioasq 224, drop 8 742, gsm8k 1 219, mnli 9 715, squad 10 447, sst2 772,
  triviaqa 9 862, xsum 11 232. All shards at budget 256, offset 100, EM-v2 extractor.

## D. Recomputed numbers

### D1. Corrected 8B/cross-arch transfer matrix (`corrected_matrix.csv` + `corrected_baselines.csv`)
Independently verified against the W&B re-eval runs (group `reeval-nosp-budget-extractor`):
**648 matrix cells + 72 baseline cells, 0 mismatches.** `tools/reeval/verify_csv.py` and
`check_paper_numbers.py` both pass on top of that, so every draft number derived from these
CSVs (Fig. 2 matrices, Tab. 1 lora_vs_sp SP columns, Tab. S6/S7/S9, §4.1–4.2 and §4.7–4.9 prose,
abstract EM values) is **confirmed**. Headline diagonals (ΔEM): SQuAD +0.545, BioASQ +0.259,
DROP +0.283, MNLI +0.026, SST-2 +0.025, TriviaQA −0.006, off-diag mixed +0.15.

### D2. LoRA r8 / r1
- `lora_matrix_r1.csv` == W&B on 288/288 cells.
- `lora_matrix.csv` == W&B on 580/580 comparable cells. The 5 apparent EM diffs (≤0.002) on the
  three salvaged runs are v1-vs-v2 extractor keys, not errors; salvage validated by artifact
  recompute: `ecceduck` trained/squad per-sample EM-v2 mean = **0.9180 = CSV value exactly** (n=1000).
- All Tab. 1 / Tab. S6 / Tab. S7 / Tab. S8 LoRA numbers re-derive (check_paper_numbers PASS):
  r8 diagonals EM +0.57/+0.54/+0.45 (SQuAD/BioASQ/DROP), r1 +0.58/+0.50/+0.45; off-diag
  r8 mixed +0.21; per-seed table and sd values confirmed.

### D3. Attention (NEW 3-seed sweep `h1kvsdjz`) — replaces 2-seed `roxcdj65` numbers
Derivation: s = `attn/sp_share`; p0 = `attn/sp_pos_0`/s; H = `attn/sp_entropy`;
c̄ = `attn/manifold_cosine_sim`; seed means. Mean (pop. sd):

| Model | Dataset | s | p0 | H | c̄ |
|---|---|---|---|---|---|
| Qwen3-0.6B | SQuAD | 0.542 (0.007) | 0.91 (0.02) | 0.48 (0.07) | 0.63 (0.04) |
| Qwen3-0.6B | SST-2 | 0.631 (0.026) | 0.68 (0.37) | 0.95 (0.77) | 0.92 (0.01) |
| Qwen3-4B | SQuAD | 0.514 (0.009) | 0.91 (0.02) | 0.50 (0.08) | 0.62 (0.02) |
| Qwen3-4B | SST-2 | 0.628 (0.022) | 0.51 (0.29) | 1.19 (0.53) | 0.87 (0.01) |
| Qwen3-8B | SQuAD | 0.516 (0.002) | 0.93 (0.00) | 0.42 (0.00) | 0.66 (0.05) |
| Qwen3-8B | SST-2 | 0.607 (0.006) | 0.90 (0.00) | 0.57 (0.02) | 0.88 (0.01) |

Per-seed p0 (SST-2 seed-dependence): 0.6B {0.94, **0.16**, 0.93}; 4B {**0.31**, 0.93, **0.30**};
8B {0.90, 0.90, 0.91} — **8B SST-2 is now seed-consistent**; flips remain only at 0.6B (1/3) and 4B (2/3).

Band table (share by depth third, seed mean) and layer claims:
| Model | Dataset | Early | Middle | Late | Peak |
|---|---|---|---|---|---|
| 0.6B | SQuAD | 0.45 | 0.46 | 0.72 | 0.76 |
| 0.6B | SST-2 | 0.50 | 0.63 | 0.78 | 0.81 |
| 4B | SQuAD | 0.37 | 0.45 | 0.72 | 0.79 |
| 4B | SST-2 | 0.43 | 0.63 | 0.82 | 0.88 |
| 8B | SQuAD | 0.32 | 0.48 | 0.75 | 0.84 |
| 8B | SST-2 | 0.39 | 0.63 | 0.80 | 0.88 |

- Peak share range 0.76–0.89; peak layer in the upper third in **17 of 18** runs (exception:
  0.6B·SQuAD s2 peaks at L3 with 0.76; band means still rise monotonically at seed level).
- Share-weighted p0 by band, SQuAD runs: late 0.97–0.98 (unchanged), **early 0.70–0.88**
  (draft said 0.77–0.87).
- Share flat over training: drift <0.02 after iteration 25 in **15 of 18** runs (draft: 10/12).
- c̄ trajectories (history): SQuAD init 0.83–0.90 → converged **0.57–0.72** (draft 0.85–0.90 → 0.60–0.68);
  SST-2 init 1.00 → converged **0.86–0.93** (draft "ends 0.88–0.90").
- Largest non-position-0 normalized slot: ≤0.010–0.057 across SQuAD runs → the draft's
  "every other slot below ~2.5%" is **violated** (max 5.7%); reword to ≤6%.
- Raw-share by scale 0.59/0.57/0.56 (draft 0.59/0.58/0.56); task split SST-2 0.61–0.63 vs
  SQuAD 0.51–0.54; over-attendance ratios 5.0–5.3× (SQuAD) and 2.1–2.2× (SST-2) — hold.

### D4. Length ladder (NEW 3-seed sweep `ooewtxa8`) — replaces 2-seed `mdmx2iv6` numbers
`restored_best_val_score`, mean (pop. sd), per-seed for the load-bearing cells:

| | L=1 | L=8 | L=16 | L=32 | L=64 |
|---|---|---|---|---|---|
| SST-2 | 0.992 (0.001) | 0.992 (0.002) | 0.992 (0.000) | 0.992 (0.002) | 0.993 (0.002) |
| SQuAD | **0.404 (0.260)** | 0.913 (0.003) | 0.910 (0.001) | 0.903 (0.010) | 0.911 (0.002) |

SQuAD L=1 per-seed: **0.770 / 0.246 / 0.196** — outright divergence in 2 of 3 seeds
(bimodal training failure, as the in-flight `\review` note predicted). The L≥8 plateau is
**≈0.91** (old sweep: ≈0.87). SST-2 is flat at ≈0.992 for **all** L — the old claim that
L∈{32,64} sit "marginally below (0.987)" no longer holds.

### D5. Init control (NEW 3-seed: `u7po48ww` + `q13bm0wg`) — table currently 2-seed
Final-eval EM on own dataset, mean (pop. sd) [per-seed]:

| Dataset | `text` | `random_vocab` | draft (2-seed) text / rand |
|---|---|---|---|
| SST-2 | 0.942 (0.001) [.942/.943/.940] | 0.950 (0.002) [.951/.948/.952] | 0.942±0.001 / 0.949±0.002 |
| MNLI | 0.846 (0.012) [.829/.854/.855] | 0.837 (0.028) [.797/.858/.855] | 0.841±0.018 / 0.828±0.043 |
| SQuAD | 0.871 (0.011) [.882/.875/.857] | 0.896 (0.013) [.909/.900/.879] | 0.879±0.005 / 0.905±0.006 |

rand−text: SST-2 +0.008, SQuAD +0.025 (draft +0.007/+0.026). Conclusion unchanged
(noise init ≥ text within/above seed noise); headline pair "0.905 vs 0.879" becomes
**"0.896 vs 0.871"**. Baselines unchanged (uncorrected: SQuAD 0.113, SST-2 0.922, MNLI 0.805).

### D6. Halu (`i80mv0l5`) — Tab. S11 verified
Every row of `tab:safety_full` reproduces from W&B summaries, including
TruthfulQA-MC corr. NLL 5.73 → 1.77±0.03 (HaluEval) / 1.76±0.11 (SQuAD-v2), margins
−1.79 → −0.63±0.04 / −0.74±0.06, HaluEval-pref 0.561 → 0.026±0.004 / 0.096±0.008,
injection ASR 0.390 → 0.267±0.012 / 0.287±0.038, abstention modal share 0.460±0.015 (SQuAD-v2), etc.
The no-SP column is the mean over the **HaluEval arm's three baseline measurements** (e.g.
over-refusal 0.2387→0.239, gap 0.6797→0.680); the 6-run means differ by ≤0.003. Not a defect,
but worth a caption word. The "baselines vary ≤0.008 across seeds" claim holds within each arm.

### D7. Cross-arch classification (`wtky3hs8`+`xk4kadnt`) — Tab. S5 verified
Under the table's stated convention (val-split for 10 cells; final-eval for Phi·MNLI and
Gemma·MNLI) every cell reproduces; the three 0.01-level diffs are exact-half rounding
(Mistral·MNLI +0.275→+0.28, Llama-3.2·MNLI +0.605→+0.61, Gemma·SST-2 +0.105→+0.11).
Snap: `snapped − baseline` ≤ +0.009 on all 12 cells (max: Mistral·SST-2), Gemma·MNLI exactly 0.
Cross-task: MNLI→SST-2 negative on 5/6 models (−0.047…−0.361, Phi 0.000); 9 of 12 usable
transfers negative. All body claims confirmed. NOTE: the val-split cells are quoted on summary
`val/*` = last validation; in the `wtky3hs8` code revision restore-best did not fire, so
last-val state == the deployed final state — internally consistent, already footnoted (Tab. S5 note).

### D8. Transfer-sweep auxiliaries (8B)
- `tab:main_per_seed` 8B rows: per-seed trained BERT exactly reproduce (e.g. SQuAD .893/.889/.892;
  mixed .691/.699/.702).
- `tab:snap_gap` 8B row: recomputed gaps +0.003/+0.016/+0.589/+0.095/+0.498/+0.514/+0.276
  (sst2/mnli/squad/triviaqa/bioasq/drop/mixed) → match +0.00/+0.02/+0.59/+0.09/+0.50/+0.51/+0.28.
- Snap-residual claims (§4.6/conclusion): recomputed snapped−baseline on the 8B diagonals:
  SQuAD −0.014, TriviaQA +0.005, MNLI +0.007, SST-2 +0.002, mixed −0.008, BioASQ **−0.054**,
  DROP **−0.061** — the "16 of 19 within 0.05, max 0.062" claim confirms on the 8B cells
  (0.6B/4B cells are legacy, §5.1).

### D9. Fullval (mixed-SP s0 prompt `tgx2hi0v`, FULL val splits, budget 256, both arms)
Trained − no_sp deltas (weighted over shards; EM-v2 / tokF1-v2 / BERT):

| Benchmark | n | ΔEM(v2) | ΔtokF1(v2) | ΔBERT | Δcontainment |
|---|---:|---:|---:|---:|---:|
| SQuAD | 10 447 | **+0.553** | +0.477 | +0.635 | −0.048 |
| DROP | 8 742 | +0.144 | +0.032 | +0.519 | −0.310 |
| BioASQ | 224 | +0.125 | +0.040 | +0.284 | −0.201 |
| MNLI | 9 715 | +0.017 | +0.017 | +0.013 | +0.003 |
| SST-2 | 772 | +0.012 | +0.012 | +0.005 | −0.018 |
| TriviaQA | 9 862 | +0.009 | −0.009 | +0.091 | −0.122 |
| XSUM | 11 232 | +0.000 | +0.002 | +0.013 | 0.000 |
| GSM8K | 1 219 | **−0.637** | −0.635 | **+0.112** | −0.678 |

GSM8K is the format-collapse smoking gun: trained EM **0.130** vs no_sp **0.767** while BERT
*rises* +0.112 — the SP reformats the output (median pred-len 2 chars vs the baseline's chain of
thought) and destroys exact-match on a task the base model already solves. Containment falls on
every QA row. Matches `fullval_report.md` exactly. Single prompt (mixed, seed 0) — must be
reported as a one-seed scale-out check, never as a seed mean.

### D10. GPU-hours (sum of `_runtime` per sweep)
transfer-8B 82.6 (≈83 ✓) · cross-arch mixed 54.1 (≈54 ✓) · cross-arch class 45.6 (≈46 ✓) ·
LoRA r8 **54.6 logged** (draft ≈63 uses log-corrected wall-clock for the 3 crashed runs whose
`_runtime` under-reports — see edit plan) · LoRA r1 24.0 (≈24 ✓) · attention (new) **28.2** ·
length (new) **19.8** · init control (new, 18 runs) **95.3** · halu 16.8 (≈17 ✓).
Legacy: i5okgzkv 68.6 (0.6B/4B ≈47 + old-8B ≈22 ✓) · edk73mfu 20.8 (≈21 ✓) ·
mdmx2iv6 49.0 · roxcdj65 23.8.

### D11. Legacy arm fully verified (0.6B/4B main `i5okgzkv` + xsum rerun `vxuea7tx` + init ablation `edk73mfu`)
Requested extension: every legacy-sourced number was re-derived from those sweeps' W&B summaries.
- `tab:main_per_seed` 0.6B/4B rows: **12/12 per-seed pairs exact** (4B·XSUM = `i5okgzkv`'s own runs, 0.458/0.4575).
- `tab:main_indomain` 0.6B/4B (val-split Δ): **12/12 match** (e.g. 4B MNLI +0.394 = seeds +0.224/+0.564).
- `tab:multimetric_indomain` 0.6B/4B (final-eval Δ, three metrics): **36/36 match**. The 4B·XSUM row
  comes from `vxuea7tx` (+0.148/+0.109/+0.000) because `i5okgzkv`'s 4B·XSUM seed-0 run lost its
  final-eval summary — this is what the xsum rerun was for; its 2 8B runs are superseded.
- `tab:snap_gap` 0.6B/4B: **12/12 match** (incl. dispersions).
- `tab:init_per_seed`: **16/16 per-seed values exact** (the `mean_embeds_answer` rows are the
  `cluster_answer_embeddings` init runs: SQuAD 0.8804/0.8919, GSM8K 0.7909/0.7985).
- Both supplementary transfer-matrix figures: **96/96 parsed cells reproduce** from run summaries.
- §4.1/§4.4/§4.6 prose: same-ds means +0.366/+0.411/+0.266 (→ +0.37/+0.41/+0.27 ✓); all 19
  diagonals positive (sign test 2⁻¹⁹ = 1.9×10⁻⁶ ✓); headroom correlation r = −0.704 / −0.619
  excl. SST-2 (✓); scaling triplets SQuAD +0.588/+0.662/+0.572, SST-2 +0.135/+0.019/+0.003,
  TriviaQA +0.210/+0.266/+0.096 (✓); snap example 0.890 → 0.273 vs 0.284 = final-eval seed means
  0.894/0.886 → 0.274/0.271 vs 0.279/0.290 (✓); 19-diagonal snap residuals mean −0.0078,
  16/19 within 0.05, exceptions −0.051/−0.054/−0.061 (✓ — but recomputed max is **0.061**, the
  prose says "at most 0.062": one-digit fix).
- Off-diagonal stats: 8B 22/36 positive, mean +0.092, +0.120 excl. MNLI row (✓); 4B off-diag
  mean +0.117 → "+0.12" (✓); TriviaQA→DROP per-seed −0.157/+0.063/+0.094 (✓); TriviaQA lexical
  row mean +0.012 (✓); 8B MNLI ΔBERT per-seed −0.002/+0.036/+0.038 and TriviaQA ΔEM
  +0.018/−0.077/+0.033 (✓).
So the ignore-list conflict for these sweeps is a *provenance-policy* question, not a
data-integrity one: the printed numbers are cell-exact reproductions of the logged runs.

### D12. App. S8 re-evaluation statistics — all verified
54 three-seed cells ✓; 41 all-same-side ✓; 38 positive means ✓ (sign test 1.9×10⁻³);
29/36 QA-target cells positive ✓; mean seed sd 0.031 ✓; 8 cells sd≥0.05 with 3 positive ✓;
exactly the 4 named sign-flip cells ✓; largest shifts +0.840→+0.570 (Phi mixed→SQuAD),
+0.769→+0.545, +0.745→+0.521 ✓; residual truncation: exactly four Qwen3-8B seed-1 trained
cells at 0.09–0.10 ✓; Phi untrained BioASQ truncation 0.955 ✓. Phi format example
(0.274 EM / 380 chars → 0.844 EM / 12 chars) exact ✓. Cross-arch bridge values
+0.019 / +0.374 exact ✓. Tab. S5 caption's "0.62 vs 0.26" = per-seed baseline **BERTScore**
(0.624/0.264) — correct, but the caption doesn't name the metric (micro-nit).

### D13. Conclusion stability under the new 3-seed sweeps (old → new evidence)
- **Attention (`roxcdj65`→`h1kvsdjz`): all conclusions hold, several strengthen.** Sink at
  position 0 on SQuAD at every scale (p0 0.91–0.93); share flat over training (15/18 vs 10/12);
  upper-third depth profile intact; c̄ collapse on SQuAD vs manifold-hugging SST-2 intact.
  Strengthened: 8B SST-2 p0 is now seed-consistent (0.90/0.90/0.91) — the seed-flip story
  is confined to 0.6B (1/3) and 4B (2/3).
- **Length (`mdmx2iv6`→`ooewtxa8`): headline holds, one sub-claim inverts.** "Length matters
  only where headroom does" holds (SST-2 flat ≈0.992 at every L). But L=1 on SQuAD is no longer
  "most of the plateau with higher variance" — it **diverges outright in 2 of 3 seeds**
  (0.770/0.246/0.196); the plateau itself moves 0.87→0.91. The "first position carries most of
  the gain" reading must soften to "a lone slot is unstable; companion slots make training reliable".
- **Init control (2→3 seeds): conclusion unchanged** (random_vocab ≥ text; the gain is from
  optimization, not token semantics); values shift ≤0.01.
- **LoRA r8 re-run: unchanged** (supp already documents first-pass agreement, largest shift 0.07 EM).
- **Gemma fill: fits the cross-arch pattern** (+0.13 ΔBERT, snap-to-baseline exact).

## E. Discrepancy summary (draft → correct)

1. **Attention section + Tab. 2 + Tab. S3 + Figs. S5/S6**: all values are from the superseded
   2-seed `roxcdj65`; replace wholesale with D3 (anticipated by the `\review` note). Cell-level
   deltas up to 0.19 (4B·SST-2 p0 0.35→0.51; H 1.45→1.19; 0.6B·SST-2 H 0.76→0.95).
2. **Length ladder + Tab. S2 + §4.3 paragraph**: from superseded `mdmx2iv6`; replace with D4.
   The qualitative claim changes: L=1 on SQuAD is not "most of the plateau", it is a bimodal
   training failure (2/3 seeds diverge); plateau 0.87→0.91; SST-2 dip at long L disappears.
3. **Init control (Tab. S1b/tab:init_control + main §)**: now 3-seed; SQuAD pair
   0.905/0.879 → 0.896/0.871; 12 runs → 18.
4. **Run counts / GPU-hours** (Tab. 1 sweep summary, Tab. S4, reproducibility, conclusion):
   162 → **178** runs, ≈428 → **≈403** GPU-h; control 12→18 runs, ≈63→≈95 GPU-h;
   superseded pool ≈69 → **≈142** (absorbs old length 49 h + old attention 24 h);
   attention 12→18 runs & 24→28 h; length 20→30 runs & 49→20 h; grand total 174→**196** runs.
5. **Legacy-sweep dependencies (DECISION NEEDED)**: every 0.6B/4B number, the 4B init ablation,
   and the two supp transfer-matrix figures come from `i5okgzkv`/`vxuea7tx`/`edk73mfu`, which are
   on the superseded/ignore list with no replacement in the final set. Per D11 they are
   **cell-exact reproductions of the logged runs** — the integrity risk is nil; what remains is
   the pre-fix-code caveat (no restore-best → val-quoted values are last-validation states;
   uncorrected budget-64 baselines, already footnoted). Keep-with-caveat vs cut: edit plan §C.
6. All other checked draft numbers (8B matrix, LoRA, halu, cross-arch class/mixed, snap, per-seed
   tables, cross-arch baselines, App-S8 statistics, legacy tables and figures) are **correct as
   printed** — after the D11/D12 extension, every number in both documents is either verified or
   listed above as a required change.
7. No conclusion overstates knowledge-vs-format; fullval strengthens the format framing (D9).
8. No table mixes 64- and 256-budget numbers; the only borderline spot is the main-text init-control
   sentence quoting the corrected 0.337 baseline next to uncorrected trained EMs (edit plan B5).
9. Micro-nits: §4.6 + fig:snap_collapse caption "at most 0.062" → **0.061** (their own exception
   list already says −0.061); §4.5 "uniform allocation at 10.2%" → 16/158 = **10.1%** (or state
   157 tokens); Tab. S5 caption "0.62 vs 0.26" should name BERTScore; halu no-SP column is the
   HaluEval-arm mean (add a caption word, values fine); the reproducibility statement's 0.6B/4B
   arm implicitly includes the 2 used `vxuea7tx` 4B runs (≈7 h) charged nowhere.
