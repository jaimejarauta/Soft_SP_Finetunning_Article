# Baseline re-evaluation tooling

Scripts backing App. S8 ("Re-evaluation of the Untrained Baseline"). All read
`c:/dev/SystemPromptFinetunning/logs/reeval/corrected_{matrix,baselines}.csv`,
which are the authoritative source for every Qwen3-8B and cross-architecture
(`mixed`) number in the paper.

`lora_matrix.csv` (in this directory) is the weight-space arm behind Sec. 4.9
and App. S8 — a per-run, per-benchmark dump of W&B sweep `22x4c7er`
(`trained/<bench>/{exact_match_v2,bert_score_f1}` minus the
`baseline_no_sp/<bench>/*` counterparts). It covers the 10 completed runs only;
the DROP source is seed 0 alone, and the sst2/mnli/triviaqa sources are absent
because those runs have not started. Its baseline columns reproduce
`corrected_baselines.csv` exactly, which is what makes the two arms comparable —
`check_paper_numbers.py` asserts this first and everything else downstream of it.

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
