# Review-response plan — per-comment actions (2026-07-26)

Global rules applied everywhere from now on (including unreviewed chapters):
**G1** no `---`/`;` chains — split into sentences. **G2** every section/paragraph opens with a
one-sentence statement of what it covers/what to expect. **G3** number-dense prose moves to (or
is referenced from) tables/figures. **G4** unreviewed chapters (attention, snap, cross-arch,
safety, LoRA, conclusion) get the same intro+flow treatment.

| # | Verdict / action |
|---|---|
| 1 | The stray reading came from missing punctuation ("Soft prompts learnable embedding vectors…"). Rewrite: "Soft prompts, i.e.\ learnable embedding vectors prepended to every input, are a cheap alternative. What they actually improve, and whether…". |
| 2 | **Rewrite abstract contribution-first**: sentence 1 problem, sentence 2 what we do, then 3–4 findings as short sentences (format-vs-function, snap collapse, sink, LoRA contrast, cost). No semicolon chains. |
| 3 | Valid point: the vector IS reusable with the same frozen model. Sharpen wording everywhere: not "non-portable" but "cannot be expressed as a discrete text prompt; it stays usable only as a saved vector for the same model and embedding table". Fix in abstract, §4.6, conclusion. |
| 4 | Add citations for prompt engineering: `\cite{sahoo2024systematic,ramnath2025systematic}` at "Prompt Engineering". |
| 5 | Cite hybrid/discrete systems at that clause: `\cite{deng2022rlprompt,pryzant2023automatic,wen2023hard,zhang2026sprig}` (PEZ = gradient+projection hybrid). |
| 6 | Reword RQ1 with the concrete task families actually tested (classification, NLI, extractive/open QA, numeric reasoning, summarization). |
| 7 | **RQ4 integration**: (a) abstract gains a cost clause; (b) new "Compute and data cost (RQ4)" paragraph in §4.8 (LoRA) with verified numbers — SP 65{,}536 params vs 3.8M (r8)/479K (r1); ≈3.9 vs ≈3.0/≈2.0 GPU-h per 8B run; both arms see at most 15{,}000 example presentations (150 iters × 50 batches × batch 2), i.e. ≤17% of SQuAD's and ≤4% of MNLI's training split, with 100-example validation; (c) conclusion sentence answering RQ4. |
| 8 | The commented-out block is dead text. Delete it; replace with a short contributions paragraph closing the intro (flowing text, no bullet dump). |
| 9 | Keep the Petrov claim but unpack it in plain words (one extra clause). No data change needed. |
| 10 | Rewrite: "For benchmarks with several gold answers, each token-level metric scores the generation against every reference and keeps the best match." |
| 11 | Verified in configs: `task_text` is a *hand-written* keyword description of the task (e.g. SQuAD: "reading comprehension extract answer passage context span…"), not extracted from the data. Say so explicitly. |
| 12 | Agree it cuts flow: keep the GQA detail out of the main text; add it as a one-line note in the supplementary training details. |
| 13 | Clarify: "the mid-size Qwen3-4B". |
| 14–15 | Cannot unify retroactively (the 0.6B/4B arm is a kept legacy design — audit decision C1), but reframe: present the two designs as a deliberate difference in one clean sentence, drop the "older/ten-dataset/RACE/DuoRC" bookkeeping from the main text (it already lives in the supp §S4 intro). |
| 16 | Keep the omission but state the reasons as plain sentences (they were already there; the semicolon pileup hid them). |
| 17 | **Verified against W&B configs — all correct**: 150 iters × 50 batches, val every 25 on 100 samples, 150 for the init ablation (`val_num_samples=150`), attention 250 iters/100 batches, LR 1e-3, L=16. No change beyond wording. |
| 18 | Move the auxiliary-loss null result out of Setup into §4.3 as a one-line "tried, no gain at 40–50% extra cost" finding. Setup keeps only "the auxiliary loss is disabled (λ=0)". |
| 19 | Add stopping/selection columns (metric, patience, iterations) to the supp sweep-grid table `tab:sweep_overview` and point to it from Setup, so the prose can shed the per-sweep stopping details. |
| 20 | Split the dispersion sentence into two plain sentences. |
| 21 | `tab:sweep_summary` content **verified against W&B this session** (178/18/196 and every row count). Delete the stale commented-out paragraph. |
| 22 | Turn the opener into a real intro: what the section shows, what the matrix is, how to read Δ. Two sentences, then the protocol recap. |
| 23 | Add the expected sentence: the figure's last column already normalizes each gain by available headroom (\%-of-headroom column); say so in the text where headroom is introduced. |
| 24 | Name it: Pearson correlation between baseline score and gain across the 19 diagonals. |
| 25 | Replace "shape" with "surface form (format and phrasing) rather than the semantic content". |
| 26 | Split and explain: mean +0.09; MNLI row is seed-unstable, excluding it gives +0.12. |
| 27 | Same fix as 14: state the design difference once, restrict cross-scale comparisons to shared sources, stop apologizing repeatedly. |
| 28 | Replace with "The matrix shows four consistent patterns." |
| 29 | Numbers out of prose: the ranking numbers are exactly the off-diagonal-mean column of Fig. 2 and supp Tab. S9 (three metrics). Rewrite the four patterns as short sentences carrying ≤2 numbers each, explicitly referencing the figure column and Tab. S9. (If an in-main table is preferred, S9 can be promoted after the length trim; main is at 11pp.) |
| 30 | Regenerate Fig. 2 with in-figure group labels ("Soft prompt" block, "LoRA" block) via `gen_transfer_figures.py`, fill the LoRA rows' `mixed` column with their measured values (they exist; only the SP rows stay dashed), and shorten the caption accordingly. |
| 31 | Add a goal sentence to "Robustness across metrics": we re-score the same matrix under lexical metrics to test whether the semantic gains reflect content. |
| 32 | Prune to 1–2 numbers; story first. |
| 33 | Rename subsection to "Model scaling". |
| 34 | Point explicitly at supp Tab. (per-scale × dataset grid) and headroom figure instead of inlining triplets; keep one anchor number. |
| 35 | Delete the `\wip` sentence (as marked). |
| 36–37 | New two-sentence intro for §4.3 stating what the two ablations are and the expectation. |
| 38 | The "Bayesian sweep" the reviewer remembers (`bayes-hyperp-search`) ran on pre-fix code and is on the superseded/never-cite list, so its sensitivity metrics cannot back paper claims. Rewrite the init paragraph to deliver what the reviewer wants from the grid we have: which init wins (text), how big the spread is vs seed noise, and the convergence-speed observation. Flagged to the author in the summary. |
| 39 | Already replaced by the 3-seed ladder this session; ensure the main text references supp Tab. (length table) explicitly. |

Verification: every number added/kept passes `tools/reeval/check_paper_numbers.py` (extended gate),
and both PDFs rebuild before hand-back.
