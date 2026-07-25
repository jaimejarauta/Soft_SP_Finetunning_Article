# Baseline re-evaluation tooling

Scripts backing App. S8 ("Re-evaluation of the Untrained Baseline"). All read
`c:/dev/SystemPromptFinetunning/logs/reeval/corrected_{matrix,baselines}.csv`,
which are the authoritative source for every Qwen3-8B and cross-architecture
(`mixed`) number in the paper.

`lora_matrix.csv` (in this directory) is the weight-space arm behind Sec. 4.9
and App. S8 — a per-run, per-benchmark dump of W&B sweep `eqwuao4y`, the 21-run
rank-8 re-run that added the `mixed` evaluation column (it supersedes
`22x4c7er`/`iu849c7n` as provenance). Three of its runs (squad s0/s2, mixed s2)
are marked "crashed" on W&B because the logger died after the final evaluation
completed; their `trained_*` values are recomputed from the logged per-sample
prediction artifacts (EM/token-F1 exactly, BERTScore from the synced run log at
4 dp), their baselines from the intact summary fields. `lora_matrix_r1.csv` is
the rank-1 companion arm (W&B sweep `6vh8txcv`, 4 sources x 3 seeds, six-column
eval). The `mixed` eval rows in `lora_matrix.csv` use the arm's own measured
no-SP mixed baseline (EM 0.498 / BERT 0.4327, identical across runs). All other
baseline columns reproduce `corrected_baselines.csv` exactly, which is what
makes the arms comparable — `check_paper_numbers.py` asserts this first and
everything else downstream of it.

Run with `python <script>` from this repository root.

| Script | Purpose |
|---|---|
| `verify_csv.py` | Integrity gate on the two CSVs (shape, delta == trained − baseline, extractor no-op on sst2/mnli, monotonicity, baseline seed-independence). Prints the seed-averaged matrix. |
| `derive_numbers.py` | Prints every derived quantity the paper quotes: EM/BERT matrices, off-diagonal means, headroom-%, column means, diagonals, sign counts, seed sd. |
| `gen_transfer_figures.py` | **Regenerates** `figures/src/transfer_matrix_{em,bert,dual}.tex` from the CSVs. These three figures are generated, not hand-edited — edit this script, never the .tex. |
| `check_paper_numbers.py` | Asserts that every number written into `main.tex`, `supplementary.tex` and the two generated figures matches the CSV. Exits with a list of failures. |

After changing any transfer-matrix value:

```bash
uv run python tools/reeval/gen_transfer_figures.py
cd figures/src && for f in transfer_matrix_em transfer_matrix_bert transfer_matrix_dual; do
  pdflatex -interaction=nonstopmode -halt-on-error "$f.tex" && mv "$f.pdf" "../$f.pdf"
done; rm -f *.aux *.log
```

then re-run `check_paper_numbers.py`.
