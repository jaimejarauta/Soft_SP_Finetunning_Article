# AAAI-27 Peer-Review Simulation
### "Soft System Prompt Optimization and Analysis for Instruction-Tuned Language Models"

**Date:** 2026-07-27
**Artifacts reviewed:** `main.pdf` (11 pp.), `supplementary.pdf` (14 pp.), with `main.tex`,
`supplementary.tex`, `figures/src/*.tex`, `references.bib`, and `tools/reeval/*.csv`
consulted only where the rendered PDF was ambiguous.
**Panel:** R1 (PEFT / prompt-optimization specialist), R2 (empiricist), R3 (informed generalist),
plus an area-chair meta-review.

**Explicitly excluded from all criticism, per the authors' standing instruction:**
(a) red/blue draft colouring, (b) the current 11-page length vs. the 7-page technical limit.
Where page pressure interacts with a *content* judgement (e.g. "Fig. 1 must be cut down anyway"),
it is named as context, not charged as a defect.

**Verification note.** Numeric claims below were checked against the rendered PDFs and,
where the PDF was the only source of truth, against `tools/reeval/corrected_matrix.csv`
and `lora_matrix.csv`. The repository's own `tools/reeval/check_paper_numbers.py` was
executed read-only; it reports **1 failure**, which corroborates finding **R2-W1** below.
Nothing in the repository was modified.

---
---

# Reviewer 1 — PEFT / prompt-optimization specialist

*(Knows Lester et al. 2021, Li & Liang 2021, Liu et al. 2022, PEZ, RLPrompt, SPoT, MPT,
attention-sink literature. Judges novelty against the field.)*

## 1. Summary

The paper trains a length-16 continuous soft *system* prompt on a frozen decoder-only chat
model (primarily Qwen3-8B, with 0.6B/4B and five other families as secondary arms), keeps the
model entirely frozen, and selects checkpoints on a generation-based metric rather than on
training loss. It then subjects the learned prompt to three diagnostics: (i) a cross-dataset
transfer matrix over seven training sources and six evaluation targets; (ii) per-position,
per-layer attention profiling; and (iii) "snap validation" — projecting each learned vector to
its cosine-nearest vocabulary token and re-evaluating.

The central thesis is a **format-vs-function dichotomy**: the prompt learns an *answer format*,
not task knowledge. Three legs support it. Cross-dataset transfer is strong under BERTScore-F1
and largely collapses under exact match (Tab. 2), i.e. the prompt reshapes output surface rather
than improving answers. Snapping erases essentially the whole gain (§5.8; within 0.061 of the
untrained baseline on all 19 same-dataset diagonals), so the gain lives off the token manifold
and is not expressible as text. And a protocol-matched LoRA arm (§5.11) ties the soft prompt on
SQuAD (+0.57 vs. +0.54 EM) but roughly doubles it on BioASQ (+0.54 vs. +0.26) at an identical
collapsed output format, so *exact-answer content* requires weight space while *format* is
reachable in input space. Attention profiling supplies the mechanism: prompt position 0 becomes
a backbone attention sink (>90% of prompt attention on SQuAD at all three scales, Tab. 3), the
sink is a late-layer phenomenon (Fig. 3), and the positions that actually carry the gain drift
away from real token embeddings (c̄ 0.62–0.66 on SQuAD vs. 0.87–0.92 on SST-2).

My summary matches the paper's own framing, so on the whole the paper communicates its thesis.
One thing I got wrong on first read and had to correct on second: I initially took "seven data
sources and six model families" (abstract) to describe a 7×6 grid. It does not — see W3.

## 2. Strengths

- **The snap diagnostic is the right instrument, and it is measured rather than argued.**
  §2.3 correctly distinguishes this setup from PEZ (Wen et al. 2023): because projection happens
  only at checkpoints, optimization stays continuous and the continuous→discrete gap is
  *observed* rather than optimized away. Tab. S10 gives the gap per source per scale, and
  Tab. S9's snapped strings (`positivenegative...`, `contradictionmentailneutral`,
  GSM8K's `8025164379,30004`) make the "holding the answer format as invalid language" reading
  concrete rather than rhetorical. This is a genuinely sharper instance than Khashabi et al.
  (2022) prompt waywardness, and the paper is right to claim so.

- **The attention analysis lands where the sink literature predicts and adds something.**
  Tab. 3 + Fig. 3 + Tab. S8 establish that position 0 takes 91–93% of prompt attention on SQuAD
  at 0.6B/4B/8B, that the share rises with depth and peaks in the upper third (peak layer in
  the upper third in 17 of 18 runs, Tab. S8), and — the non-obvious part — that the *gain* does
  not live at the sink. The pairing of this with the L=1 result (§5.6: one seed trains, two
  diverge) is a nicely closed argument: the sink slot is structural, positions 1–15 carry the
  effect. Xiao et al. (2024) and Darcet et al. (2024) are cited correctly and the extension
  claim to learned prefixes is stated as a finding, not assumed.

- **The Petrov, Torr & Bibi (2024) positioning is exactly right.** §2.2 uses their result
  (input-only methods bias attention output in a fixed direction but cannot redistribute
  attention among content tokens) as a *prediction* that the empirical results then confirm.
  Very few applied prompt-tuning papers connect to that theory at all, and fewer use it
  predictively. This is the strongest piece of related-work engagement in the paper.

- **The rank-1 LoRA companion is the correct response to the obvious objection.** §5.11 and
  Tab. S15 pre-empt "you only beat the soft prompt because you gave LoRA 58.5× the parameters"
  by showing that an 8× capacity cut moves no shared diagonal by more than 0.04 EM. The
  "capacity ladder 1×/7.3×/58.5×" framing is honest about not being a parameter match, and
  §S8's observation that no all-layer q/v adapter *can* reach 65,536 parameters is a fair
  defence.

## 3. Weaknesses (ranked by severity)

**W1 — No hard/discrete prompt-optimization baseline, which is the specific comparison the
central claim invites. [Severity: high — near-disqualifying for the claim as stated]**
The paper's headline negative result is "the gain cannot be expressed in words" (abstract) and
"[the prompt] cannot be turned into a text prompt" (§5.8). What is actually measured is that a
*post-hoc cosine-nearest projection of a prompt that was never constrained to be projectable*
loses the gain. That is a much weaker statement. The correct control is a discrete optimizer
given the same budget on the same models: PEZ (Wen et al. 2023) is cited in §2.3, RLPrompt
(Deng et al. 2022) in §2.3, APO (Pryzant et al. 2023) in §1, SPRIG (Zhang et al. 2026) in §1 —
four cited discrete methods, **zero run**. §5.8's conclusion ("A SQuAD prompt has no faithful
discrete counterpart to snap back to") is a claim about the *reachable discrete space*, and the
paper only measures one point in it. The limitations paragraph in `sections/limitations.tex`
concedes exactly this ("top-k, codebooks, or PEZ-style iterative projection might close the
gap") — but that file is **not compiled** into the submission (its own comment at line 24 says
so), and the compiled limitations paragraph on p. 9 drops the concession, saying only
"Snapping is single-token and text-only." The strongest version of the honest caveat is
present in the repository and absent from the paper.

**W2 — No hand-written system-prompt baseline anywhere. [Severity: high]**
The first sentence of the abstract is "Crafting system prompts that reliably steer
instruction-tuned LLMs is labour-intensive. Soft prompts … are a cheap alternative." The
comparison that motivates the entire paper is therefore *soft prompt vs. engineered text system
prompt*. Every ∆ in the paper is instead against **no system prompt at all** ("no-SP baseline",
Fig. 1, Tab. 2, Tab. 4, Tab. S13). I searched both documents: the only hand-written text in the
paper is the `task_text` *initialization* (§3.2, e.g. "reading comprehension extract answer
passage context") and the `text` init ("You are a helpful assistant."), and neither is ever
evaluated as a standalone prompt. **Not found**: any evaluation of a human-written system
prompt. Given that the paper's own thesis is that the prompt learns *format*, and that format
is precisely what a one-line instruction ("Answer with the exact span only, no explanation.")
buys for free, this absence is where I expect the paper to be attacked hardest. It is also
cheap to fix — it needs no training, only an evaluation pass.

**W3 — The claimed experimental scope is larger than the grid that exists. [Severity: medium]**
The abstract says "We train soft system prompts across seven data sources and six model
families." No such 7×6 grid exists. Reading §4.1 and Tab. S7: Qwen3-8B gets seven sources; the
0.6B/4B arm gets six *different* sources; the five other families get SST-2 and MNLI only
(cross-arch classification, 24 cells); two of them (Mistral-7B, Phi-3.5) additionally get one
`mixed` prompt each. The paper is honest about this in §5.9 ("This is a mixed-only probe (one
row per architecture, n=3 seeds), not a full per-source cross-architecture matrix") and in the
compiled limitations. The abstract is not.

**W4 — The "input-space ceiling" claim is never tested against prompt capacity at 8B.
[Severity: medium]**
The conclusion asserts "the soft prompt's ceiling is a property of the input space, not of the
training recipe." The only capacity evidence is the length ablation, which runs **on Qwen3-4B,
on SST-2 and SQuAD only** (§5.6, Tab. S4) — i.e. not on the model where the LoRA comparison is
made, and not on BioASQ/DROP where the LoRA gap is largest. L is fixed at 16 for every 8B run.
The cheap and obvious control — an L=64 or L=256 soft prompt at 8B on BioASQ, which would
approach the rank-1 adapter's 479k parameters — is absent. Until it is run, "ceiling of the
input space" is an extrapolation from a 4B/SQuAD plateau to an 8B/BioASQ gap.

**W5 — Related work has a hole exactly where the contribution sits. [Severity: medium]**
"The prompt supplies format, not function" has a direct and heavily-cited precedent the paper
does not engage: Min et al. 2022 (*Rethinking the Role of Demonstrations*, EMNLP 2022), which
showed that in-context learning gains come from the label space, input distribution, and
sequence *format* rather than from input–label mappings; and Webson & Pavlick 2022 (*Do
Prompt-Based Models Really Understand the Meaning of Their Prompts?*, NAACL 2022), which showed
models improve under irrelevant and misleading prompts. Neither appears in `references.bib`
(checked). These are the two works a reviewer will name when asking "is format-vs-function
new?", and the paper should distinguish itself from them explicitly — the honest distinction is
available (they study *discrete in-context* prompts; this paper studies *continuous* prompts
and adds the manifold-drift mechanism). *Verify this reference:* Lu et al. 2022,
"Fantastically Ordered Prompts", is a plausible third but I have not confirmed its exact
relevance here.

**W6 — The framing anchors on the weakest available prior work. [Severity: low–medium]**
§1 and §2.1 build the paper's motivation on Diviš, Hrúz & Spatz (2025) — a four-page
proceedings contribution (pp. 23–26) that, as the paper itself states twice, "reports no
experiments." Making an analytical, experiment-free note the load-bearing anchor while Lester
et al. (2021) and Li & Liang (2021) are compressed into two sentences inverts the field's
weighting. The "Voronoi-region stall" framing is genuinely useful, but it should be a
motivating observation inside a Lester/Li-anchored narrative, not the frame.

## 4. Questions for the authors

1. **Hand-prompt baseline.** What does Qwen3-8B score on SQuAD/BioASQ/DROP EM with the system
   prompt "Answer with the exact span from the passage. Output only the answer."? You have the
   harness, the corrected extractor, and the saved eval slices; this is one evaluation pass per
   dataset with no training. If a one-line instruction recovers most of the +0.54 SQuAD EM,
   what remains of the practical claim in the conclusion?
2. **Discrete optimization.** Can you run PEZ, or even greedy coordinate search over the
   vocabulary, at your 150-iteration budget on SQuAD at 8B? If a discrete optimizer reaches,
   say, half your continuous gain, "the gain cannot be expressed in words" needs to become
   "nearest-token projection does not recover the gain" throughout.
3. **Multi-token / top-k snap.** Your `sections/limitations.tex` names top-k and codebook
   projection as untried. Snapping is evaluation-only from saved prompts. Does top-5 beam
   snapping recover any of the gain? A single number here would substantially strengthen §5.8.
4. **Prompt length at 8B.** What is ∆EM on BioASQ at 8B for L ∈ {16, 64, 256}? If the gap to
   rank-1 LoRA closes with L, the conclusion's "property of the input space" sentence must be
   withdrawn or heavily qualified.
5. **Sink causality.** §5.7 says the attention share "is flat over training … so the prompt does
   not earn the attention. It inherits it from the frozen backbone." What does the *untrained*
   (random or `text`-init, step-0) prompt's share look like, and where is that logged? I could
   not find a training-trajectory plot or table for `s` in either document (see R2-W4).

## 5. Detailed comments (per section)

- **Abstract.** "matched-protocol LoRA arm … trained at comparable wall-clock cost" — §5.11
  reports 3.9 GPU-h for the soft prompt against 3.0 (r=8) and 2.0 (r=1). LoRA is 23% and 49%
  *cheaper*. "Comparable" is defensible but the body's blunter phrasing ("Input-space tuning is
  not cheaper to train here, only cheaper to store") is better and should be the abstract's.
- **§1.** The four RQs are well-posed and the paper actually answers them, which is rarer than
  it should be. RQ4 as stated ("how does the cost … compare") is answered honestly and
  negatively; keep that.
- **§2.2.** SuperPos-Prompt (SadraeiJavaeri et al. 2024) is described as "the direction our
  diagnostics motivate." It is also an obvious baseline: constraining each vector to the span of
  real embeddings is a *test* of whether the off-manifold drift is necessary for the gain. Not
  running it is defensible; not saying why is not.
- **§3.1.** Clean and correct. The teacher-forced CE with gradients only to **P** is stated
  unambiguously and Fig. S3 confirms it.
- **§3.2.** Six init modes is generous coverage. Note that `mean_embeds_answer` is described as
  a mean but Fig. S4 reveals it is mini-batch K-means with K=L on up to 50k answer-token
  embeddings — the main-text name and the actual procedure disagree.
- **§5.7.** The claim "the gain instead comes from the non-sink positions (1–15)" is inferred
  from the L=1-vs-L≥8 gap, which was measured on a **different model (4B) and only on
  SQuAD/SST-2**, while the attention statistics are quoted at all three scales. The inference is
  plausible; the cross-arm splice should be stated.
- **§5.11.** "Source specialization does not replicate [in weight space]" is the most
  interesting paragraph in the paper and is under-sold. An SST-2 LoRA lifting SQuAD EM by +0.50
  against SQuAD's own +0.57 is a striking result about what LoRA at rank 8 actually learns on
  15,000 examples, and it deserves more than five lines.

**Nits.** "labour-intensive" / "analyse" / "normalized" — the manuscript mixes British and US
spelling throughout; pick one. §3.2 "We conduct six strategies" → "We consider". §5.3 "therefore
MNLI is the most corrosive source" — "therefore" does not follow from the preceding clause.

## 6. Scores

| Axis | Score | One-line justification |
|---|---|---|
| Novelty / significance | **4** | Careful synthesis, but each leg has a precedent (Khashabi'22 for snap, Xiao'24 for the sink, Min'22/Webson'22 for format-not-function); the new part is the LoRA-contrast and the manifold-drift mechanism. |
| Technical soundness | **6** | Method, objective, and diagnostics are correctly specified; the load-bearing negative claim rests on one projection operator. |
| Experimental rigor | **4** | Broad grid and an exemplary baseline correction, undercut by zero discrete-prompt and zero hand-prompt baselines and L fixed at 16 for every 8B run. |
| Clarity & readability | **6** | Thesis is legible on one read; Fig. 1 is not. |
| Wording & presentation | **6** | Prose is strong and unusually direct; abstract overstates scope. |
| Reproducibility | **6** | Supplement is detailed, but code is "upon acceptance" and W&B IDs withheld. |
| Related-work positioning | **4** | Excellent on sinks and Petrov et al.; a hole at Min'22/Webson'22 and anchored on a no-experiments 4-page note. |
| **Overall recommendation** | **4** | Good diagnostics, genuinely useful negative results, but the two baselines that would make it decisive are missing. |
| **Confidence** | **5** | I work in this area and checked the claims against the tables. |

---
---

# Reviewer 2 — Empiricist

*(Ignores the story. Audits the evidence: internal consistency, seeds, statistics, protocol
mixtures, baseline corrections, whether each conclusion is backed by a specific number.)*

## 1. Summary

An evaluation-heavy study of length-16 soft system prompts on frozen instruction-tuned LLMs.
Nine sweeps (Tab. S7) span a 3-scale Qwen3 cross-dataset arm, initialization and length
ablations, a 6-family classification replication, a 2-family generative probe, an attention
sweep, a hallucination/safety sweep, and rank-8/rank-1 LoRA arms. Mid-project the authors
discovered two harness defects affecting **only the untrained baseline** (a 64-token decode cap
and an anchor-only answer extractor), both of which inflated every reported ∆; §S9 documents a
purely evaluation-side re-scoring of 27 trained cells and 3 baselines at a 256-token budget with
a common extractor, plus five validation checks. Conclusions: gains are real in-domain and
driven by baseline headroom rather than task family; cross-dataset transfer survives under
BERTScore but largely evaporates under exact match; nearest-token snapping reverts the gain to
baseline; and a protocol-matched LoRA arm beats the soft prompt on content while matching it on
output format.

My summary is consistent with the paper's, but I had to reconstruct several load-bearing facts
(which columns are "greyed", how "% of headroom" is computed, how many sweeps use two seeds)
from the supplement or from the figure sources, because the main text either omits or misstates
them. That is itself a finding.

## 2. Strengths

- **§S9 is better than the evidence hygiene in most accepted papers.** The authors found a
  defect *in their own favour*, disclosed it in full, and re-scored. The validation set is
  serious: a reproduction gate (re-scoring at the original budget reproduces logged EM to
  |∆| = 0.0000), a budget-invariance control (DROP is capped at 256 in both conditions and came
  out byte-identical), a monotonicity check (0 of 18 baseline cells decreased), full-scale
  agreement (MAD 0.0017 over 180 cells, with all 7 cells >0.01 traced to original truncation
  rates of 0.17–0.995), and seed stability. The "Limitations of the correction" paragraph names
  exactly what was *not* re-scored and states "nowhere do we mix an old trained score with a
  corrected baseline." I checked that claim's consequences below and it holds where it is
  asserted.

- **The LoRA baseline-equivalence check is the right check, done properly.** §S8: across every
  logged baseline cell of the 33 runs of both arms, the disabled adapter reproduces the
  published corrected baseline *exactly to three decimals* on all six benchmarks
  (SST-2 0.927, MNLI 0.804, SQuAD 0.337, TriviaQA 0.430, BioASQ 0.170, DROP 0.327 EM).
  I verified these against `tools/reeval/corrected_baselines.csv`: 0.9275, 0.804, 0.337, 0.430,
  0.1696, 0.327. This is what makes Fig. 1's bottom block comparable to its top block, and it is
  established rather than assumed.

- **The matched-output-format control neutralizes the obvious confound in the headline
  comparison.** §S8 reports mean SQuAD prediction lengths of 11.5/13.0/11.4 chars (LoRA r8),
  12.1/12.0/11.7 (r1), 12.3/13.3/12.6 (soft prompt) against 92.0 untrained. So the
  LoRA-beats-SP result is not a verbosity artifact. Very few papers making an X-beats-Y claim
  bother to show that X and Y produce the same output shape.

- **Tab. S16's caveats argue against the paper's own positive numbers.** Caveat (i) explains
  away the TruthfulQA NLL improvement as a distributional/terseness shift; (ii) flags the SQuAD
  abstention modal share of 0.46 as canned-string modal collapse; (iii) notes that de-truncating
  the baseline would make the PopQA/SimpleQA deltas *more negative*. Similarly Tab. S12 states
  that containment is biased toward long generations "so its decline is not by itself evidence
  of lost knowledge." This is self-adversarial reporting and it should be preserved verbatim
  through any page-trim.

- **Per-seed disclosure where it matters most.** Tab. S14 gives all three LoRA seeds on the
  diagonals and off-diagonals, so "LoRA leads BioASQ by 0.28 EM" can be checked against seed sd
  (0.009) rather than taken on trust. Tab. S4 reports the L=1 bimodality honestly
  (0.770 / 0.246 / 0.196) instead of hiding it in a mean.

## 3. Weaknesses (ranked by severity)

**W1 — The submitted PDF states two different totals for the same quantity, 6 pages apart.
[Severity: high]**
§4.1, p. 4: "All sweeps comprise **196** completed runs, spanning **498** GPU compute hours."
Compiled limitations, p. 9: "The nine sweeps total **178** completed runs and **≈403** GPU-hours
on a single A40." The supplement's hardware bullet says 403 GPU-h over 178 runs for the nine
sweeps of Tab. S7 (whose run counts do sum to 45+16+30+24+6+18+6+21+12 = 178) and separately
"The 18-run 8B initialization control adds a further ≈95 GPU-hours." So the two numbers are
*reconcilable* (196 = 178+18, 498 = 403+95) — but only by a reader who digs into a supplementary
bullet, and the main text gives no hint. **Independent corroboration:** the repository's own
`tools/reeval/check_paper_numbers.py`, run read-only, reports exactly one failure:
`FAIL conclusion says 178 runs / ~403 GPU-h`. The authors' own tooling flags this. (For the
record: `main.tex` has since been edited to say 196/498 in both places; `main.pdf`, the artifact
under review, has not been rebuilt.)

**W2 — §4.1's statement about seed counts is false, and it is the sentence that governs how
every dispersion figure in the paper should be read. [Severity: high]**
`main.tex:213` / p. 4: "For the **only** two-seed sweep (cross-architecture classification) we
instead report the spread |a−b|/√2." The supplement contradicts this in four places:
Tab. S7 ("All cells use two seeds {0,1} **except** the Qwen3-8B cross-dataset arm, the
cross-arch (mixed) sweep, the hallucination/safety sweep, the attention and SP-length sweeps,
and both LoRA arms") — i.e. the 0.6B/4B main arm, the init ablation, **and** cross-arch
classification all use two seeds; Tab. S1 ("The 0.6B/4B arms use two seeds {0,1} over six
sources"); Tab. S2 (init ablation, Seed 0 / Seed 1 only); and Tabs. S5/S10 ("the 0.6B/4B
parentheticals are a two-seed spread, not a variance estimate"). At least **three** sweeps are
two-seed. A reader who trusts §4.1 will read every 0.6B/4B parenthetical as a three-seed sd.

**W3 — A headline claim in §5.2 is false under the paper's own headline metric.
[Severity: high]**
§5.2, p. 4: "Training helps on **every** one of the 19 same-dataset diagonals, a consistency far
beyond chance." Fig. 1's own EM panel prints the Qwen3-8B TriviaQA diagonal as **−0.01**, and
Tab. 4 prints the same **−0.01**. I recomputed from `corrected_matrix.csv`: the 8B TriviaQA
diagonal is **−0.009 EM**, per-seed **+0.018 / −0.077 / +0.033**; the 8B MNLI diagonal is
+0.028 EM with per-seed **−0.002 / +0.042 / +0.044**, i.e. also not positive on every seed.
Tab. S6 in the supplement states the problem plainly ("the 8B TriviaQA row now negative and
seed-inconsistent under EM"). The main-text sentence is true only under BERTScore-F1 and is
asserted without that qualifier, three paragraphs before the paper argues that BERTScore is the
metric one should *not* trust for content. The trailing clause "with only two near-ceiling 8B
cells (MNLI, TriviaQA)" is both grammatically broken and factually wrong: Fig. 1 prints
TriviaQA's own baselines as .43 EM / .21 BERT. A 0.43 EM baseline is not near ceiling.

**W4 — Three load-bearing claims have no supporting number in either document. [Severity: high]**
I searched `main.pdf` and `supplementary.pdf` for each:
  1. §5.7: "this share is flat over training. It barely moves after the first few validation
     steps, so the prompt does not earn the attention. It inherits it from the frozen backbone."
     **Not found**: any training-trajectory table or figure for `s`. Tab. 3 is "converged",
     Fig. 3 is per-layer at convergence, Tab. S8 is band-averaged at convergence. This sentence
     is the sole basis for the causal claim "inherits, does not earn," which in turn licenses
     "position 0 is a backbone attention sink, not the seat of the gain."
  2. §5.7: "Normalized against a uniform per-position allocation, the prompt over-attends by
     about 5× on high-headroom SQuAD and about 2× on near-saturated SST-2." **Not found**: the
     mean non-prompt sequence length per dataset, which is the entire denominator. Backing out
     from s=0.516 and 5× implies T ≈ 139 for SQuAD and T ≈ 37 for SST-2 — plausible, but
     unverifiable as printed. This is the number that "flips the raw ranking," i.e. it reverses
     the conclusion a reader would draw from Tab. 3 alone.
  3. §5.9: "Of 12 usable cross-task transfers, 9 are negative, and MNLI→SST-2 is negative on
     five of the six models (−0.05 to −0.36)"; and "Snapping each converged prompt drops
     BERTScore-F1 to within 0.009 of the untrained baseline on all 12 cells." **Not found**:
     Tab. S11 gives cross-architecture *in-domain* ∆ only. There is no table of the 12
     cross-task cells and no table of the 12 cross-architecture snap gaps anywhere in the
     supplement. Twenty-four numbers, none printed.

**W5 — Fig. 1's summary columns are undefined in the paper and aggregate over cells the paper
itself labels unreliable. [Severity: medium–high]**
(a) §5.1 describes the last column only as "a percentage of the headroom the baseline leaves to
move." No formula appears in the main text or in Fig. 1's caption (I checked
`figures/src/transfer_matrix_pair.tex`: the two `% of headroom` nodes carry no explanatory
note). The formula exists only in the *in-figure footnote of Figs. S1/S2*, and it is not the
obvious one: "each ∆ divided by the room available to move — **1−b for gains, b−f for drops**,
where … **f = −0.5 the floor of the colour scale**." So the denominator switches on the sign of
the numerator, and the "floor" is a plotting choice, not a property of rescaled BERTScore
(which has no floor at −0.5). I reproduced the published values under this rule
(SQuAD row 15.8% → printed +17%; mixed row 35.2% → +36%; MNLI row −9.3% → −10%) so the column
is *correct*; it is simply undefined where it appears and asymmetric in a way that is not
disclosed at all in the main text.
(b) §5.1: "Greyed columns are cases where the metric is unreliable for that specific dataset."
The main text never names them. Rendering Fig. 1 at 300 dpi shows the greyed columns are
**TriviaQA in the EM panel** and **SST-2 and MNLI in the BERTScore panel** — a different set per
panel, with no stated criterion. Worse, the greyed cells are still **included** in the
"Off-diag mean" and "% of headroom" columns of the same figure. There is no version of those
summaries with the self-declared-unreliable cells removed.

**W6 — Main text and supplement disagree on which metric is primary. [Severity: medium]**
§4.1: "We report baseline-rescaled **BERTScore-F1 as the primary metric**, with EM and token-F1
as lexical cross-checks." §S9, "Limitations of the correction": "**Exact match is therefore the
headline metric and BERTScore secondary.**" These cannot both be true, and the choice matters:
under §4.1's rule the 8B TriviaQA diagonal is +0.10 (positive); under §S9's rule it is −0.01
(negative), which is precisely the cell that breaks W3's universal claim. Related: the
compiled paper never defines **answer containment**, though §5.4 and Tab. 2's caption both lean
on "answer containment falls" — the definition lives only in §S7.

**W7 — The 19-diagonal claims and the headroom regression pool corrected and uncorrected
protocols. [Severity: medium]**
The set of "19 same-dataset diagonals" used in §5.2, §5.8, the conclusion, and Fig. S6's
regression (r = −0.70 over "all 19 usable points") is 6 sources × 2 scales (0.6B, 4B) + 7 at 8B.
Per Tab. S5 and §S5, the 0.6B/4B rows are **100-example validation-split scores against the
uncorrected 64-token baseline**, while the 8B rows are **1000-example final-evaluation scores
against the corrected baseline**. The individual tables flag this scrupulously; the *aggregate
statements built on them do not*. Fig. 2 does the same thing on one axis, and its caption says
so, but §5.5 then draws the cross-scale conclusion ("the gain is essentially scale-invariant")
directly off that mixed-protocol figure. This is the paper's most defensible protocol mixture —
it is disclosed everywhere locally — but it is a mixture, and the summary sentences do not
inherit the disclosure.

**W8 — Seed discipline: several conclusions rest on 2 seeds or 1. [Severity: medium]**
  - *n=1.* §5.4's "larger-scale check" — the GSM8K collapse (0.77 → 0.13 EM), described as "the
    giveaway" and used as the sharpest evidence for the whole thesis — is **one prompt, seed 0**
    (Tab. S17: "This is a single-prompt sensitivity check, not a seed mean"). The main text does
    not say so. Re-scoring seeds 1 and 2 is evaluation-only from saved artifacts.
  - *n=2 with a resampled baseline.* The cross-architecture classification sweep (§5.9,
    Tab. S11) uses two seeds on a **100-example** eval split, and Tab. S11's own note says
    "each run draws its own 100-example evaluation split, so the no-SP baseline varies across
    seeds (most sharply for Qwen3-4B on MNLI, BERTScore-F1 0.62 vs. 0.26)." The main text quotes
    "Llama-3.2-3B … gains most (∆BERT +0.62)" with none of this attached.
  - *n=2, unhedged.* §5.6's init ablation (Tab. S2, two seeds) concludes the four modes are
    "statistically indistinguishable here." With n=2 per cell, no such statement is testable.
    Note also that the paper's *default* mode, `mean_embeds_answer`, is numerically **last on
    both datasets** (SQuAD 0.886 vs. text 0.902; GSM8K 0.795 vs. text 0.815), which §S2 concedes
    ("the simple `text` baseline wins where a winner emerges") and §5.6 does not.

**W9 — Statistical treatment is absent everywhere except §S9. [Severity: medium]**
The only inferential statistics in either document are in §S9 (sign test p = 1.9×10⁻³, Wilcoxon
p = 2.7×10⁻⁶ on the corrected deltas) and they are done well. Nowhere else — not for the
headline SP-vs-LoRA gaps of Tab. 4, not for the transfer matrix, not for the scaling claim — is
there a confidence interval or a test. Tab. 4, the paper's head-to-head table, prints **no
dispersion at all**; Tab. S14 supplies per-seed values for the **LoRA arm only**. I could not
find per-seed EM for the soft-prompt diagonals in the supplement, so "LoRA roughly doubles the
soft prompt on BioASQ" (+0.54 vs. +0.26) is a comparison with dispersion on one side. (It does
survive: I computed the SP BioASQ per-seed EM from `corrected_matrix.csv` as
+0.241/+0.250/+0.295, comfortably clear of LoRA's 0.540/0.527/0.549 — but the reader cannot do
that from the paper.)

**W10 — "Eight held-out safety and hallucination scopes" includes a scope built on a training
source. [Severity: medium]**
§5.10: "We train a CE-only L=16 prompt on **HaluEval** and SQuAD-v2 … and score it on **eight
held-out** safety and hallucination scopes." Tab. S16's eight scopes are TruthfulQA-MC,
TruthfulQA-pref, **HaluEval-pref**, PopQA, SimpleQA, Injection, Refusal, Abstention. The single
most dramatic number in the whole section — HaluEval-pref hallucination 0.561 → **0.026** — is
therefore in-domain, not held out. The genuinely held-out preference scope, TruthfulQA-pref,
moves 0.537 → 0.509 (±0.004), i.e. essentially nothing, which is the number that should be
driving §5.10's "Hallucination falls" claim.

**W11 — Main text and supplement contradict each other on reproducibility. [Severity: low–medium]**
Compiled limitations, p. 9: "**Every run is exactly reproducible** from its fixed seed and
configuration." §S5, "Seeding and determinism": "we do not enforce full CUDA determinism
(cudnn.benchmark on), so runs are **statistically but not bit-reproducible**." The supplement is
right and the main text should adopt its wording.

## 4. Questions for the authors

1. Which is the primary metric — BERTScore-F1 (§4.1) or exact match (§S9)? Under the latter, is
   §5.2's "training helps on every one of the 19 diagonals" withdrawn?
2. Please publish the attention-share training trajectory behind "this share is flat over
   training," and the mean per-dataset sequence lengths behind "5×/2×". Both should exist in the
   logged validation history.
3. Please add the 12 cross-architecture cross-task transfer cells and the 12 cross-architecture
   snap gaps as a supplementary table. Twenty-four asserted numbers with no table is the single
   easiest thing for a reviewer to hold against you.
4. Is 196/498 or 178/403 the correct run/compute total, and does the figure include the
   ≈156 GPU-hours of superseded and auxiliary runs listed in the reproducibility statement?
5. Re-score the GSM8K full-validation collapse on seeds 1 and 2 (evaluation-only). If the
   0.77 → 0.13 result is seed-stable, say so — it is your best evidence and it currently rests
   on n=1.
6. Do the Fig. 1 off-diagonal means and headroom percentages change materially if the
   self-declared-unreliable (greyed) columns are excluded? A footnote with both numbers would
   settle it.

## 5. Detailed comments (per section)

- **§4.1, metrics.** The rescaling r′ = (r−b)/(1−b) against a random-pair baseline is well
  motivated and the explanation of why r′ < 0 is possible is clear. Good.
- **§4.1, omitted metrics.** "ROUGE-L and BLEU-1 essentially duplicate token-F1 (Pearson
  r ≈ 1.0)" — state n (number of evaluation cells) for that correlation.
- **§5.1.** The paragraph is a caption in disguise: it describes how to read Fig. 1 and reports
  no result. Merging it into the figure caption would free most of a column and remove the
  duplicate-title problem R3 raises.
- **§5.4.** "The 4B arm behaves differently, keeping the same source ranking under **every
  metric**, so the format-only regime is specific to the larger model." This sentence sits in
  the section about re-scoring the *transfer matrix*, but I can find no 0.6B/4B off-diagonal
  exact-match or token-F1 matrix in either document — Figs. S1/S2 are BERTScore-only, and
  Tab. S6 is *same-dataset* only. **Not found.** If the claim is about same-dataset rankings, it
  needs to say so; if it is about transfer, the matrix needs to exist.
- **§5.5.** "Cross-dataset transfer, by contrast, does not strengthen with scale" carries no
  citation to a number. (It is supported — Figs. S1/S2 off-diagonal means average ≈+0.12 at both
  0.6B and 4B against ≈+0.09 at 8B — but the reader is not told where to look.)
- **Fig. 1, LoRA block.** The `mixed` column baseline is printed as **.50** for the LoRA rows
  and **.43** for the soft-prompt rows in the EM panel, because the SP mixed column is daggered
  (uncorrected budget). Both appear on the same colour scale in the same figure. I verified that
  no main-text comparison actually crosses this boundary — every off-diagonal mean in Tab. 2,
  Tab. 4, Tab. S13 and §5.9 is taken over the six single-task columns and excludes `mixed` — so
  the discipline holds. But a reader eyeballing the figure will compare a corrected cell to an
  uncorrected one, and one clause in the caption is thin protection. Consider hatching the
  daggered column.
- **§S8, crashed runs.** Three of the 21 rank-8 runs are tracker-marked "crashed" with scores
  recovered from prediction artifacts and synced logs. This is disclosed and the recovery method
  is specific (EM/token-F1 exactly, BERTScore at 4 dp). Fine as handled — but say which three in
  the paper, not only in the repository README.

**Nits.** Tab. S13's "Diagonals in bold" — the diagonals do not render as bold in the compiled
PDF. Tab. 3's `H` for entropy collides with `H` for head count in Eq. 3; Tab. S18 notices the
collision and documents it rather than fixing it. §5.2 "a consistency far beyond chance" —
either compute the binomial p or drop the phrase.

## 6. Scores

| Axis | Score | One-line justification |
|---|---|---|
| Novelty / significance | **5** | Not my axis, but the evidence supports a modest, useful, mostly-negative result. |
| Technical soundness | **5** | Instruments are sound; several conclusions outrun the numbers that are printed (W3, W4). |
| Experimental rigor | **5** | §S9, the LoRA baseline-equivalence check, and the matched-length control are excellent; seed discipline, statistics, and main-text/supplement agreement are not. |
| Clarity & readability | **4** | Load-bearing definitions (headroom %, greyed columns, containment, primary metric) are absent or contradicted where they are used. |
| Wording & presentation | **5** | Fluent, but the abstract and §5.2 assert more than the tables support. |
| Reproducibility | **7** | Tab. S7, §S5, §S8, §S9 and the reproducibility statement are unusually complete; code release is deferred. |
| Related-work positioning | **5** | Adequate; not my axis. |
| **Overall recommendation** | **5** | Every W1–W3 defect is fixable in a rebuttal cycle from existing artifacts, and the underlying evidence is largely sound — but as submitted, a headline sentence is false under the paper's own headline metric. |
| **Confidence** | **4** | I recomputed the transfer cells from the released CSVs and ran the authors' own checker. |

---
---

# Reviewer 3 — Informed generalist

*(Typical AAAI load: 15 papers, ~30 min each. Judges whether the story survives one read, whether
the figures are legible at print size, whether the contributions are clear from abstract + intro.)*

## 1. Summary

Soft prompts — 16 trainable vectors glued to the front of the input — are trained on a frozen
chat model. The paper asks what they actually learn. Answer: they teach the model what an answer
should *look like*, not how to get it right. Evidence: a prompt trained on one QA dataset helps
other QA datasets under a semantic score but barely under exact match; converting the learned
vectors back into real words destroys the benefit almost completely; and a LoRA adapter trained
under the same recipe produces answers of the *same shape* but gets more of them right. There is
an attention analysis showing the first prompt slot soaks up most of the attention at every model
size, and a scaling study showing the gain depends on how much room the baseline left.

I got the story on one read, and the thesis sentence ("format, not function") is memorable. What
I could **not** get on one read: how many models and datasets there actually are and which arm
uses which; what the last two columns of Fig. 1 mean; and what the three unlabelled bars on the
right of Fig. 2 are.

## 2. Strengths

- **The thesis is stated crisply and repeatedly, and it is a genuinely useful negative result.**
  "The prompt can thus learn format in input space, but exact-answer content requires
  weight-space adaptation" (abstract) is the kind of sentence a practitioner remembers and acts
  on. The conclusion's final sentence — "most useful for format and style steering where
  headroom exists, and least useful when new reasoning, exact-answer accuracy, or portability is
  the goal" — is actionable guidance, which is rarer than it sounds.

- **The GSM8K case is the most persuasive paragraph in the submission.** §5.4: the base model
  already solves GSM8K, the trained prompt reshapes the output into a bare answer, and exact
  match collapses 0.77 → 0.13 while BERTScore *rises*. That single example taught me more than
  the entire transfer matrix, and it is a falsifiable test that the thesis passes. (The version
  in Tab. S17 — "A prompt that moved knowledge could not lose 0.64 EM on a task the frozen model
  already solves; a prompt that moves format must" — is even better and is stranded in the
  supplement.)

- **Tab. 4 is the right table and it is the clearest object in the paper.** Seven rows, four
  columns, SP vs. LoRA on same-dataset and off-diagonal EM. In thirty seconds I can see that
  LoRA ≥ SP everywhere and that the gap is large exactly where the task is hard (BioASQ
  +0.54 vs. +0.26). If I only had one float, I would keep this one.

- **§5.6's negative ablations are reported without spin.** "Neither turns out to matter much,
  which is itself informative" — and then the L=1 failure is described as bimodal ("trains
  successfully on one seed but diverges outright on the other two") rather than averaged into a
  meaningless number. I trust a paper more after reading a paragraph like that.

## 3. Weaknesses (ranked by severity)

**W1 — Figure 1 is not readable at print size, and it is the paper's central evidence.
[Severity: high]**
It is a full-width float carrying **two panels × three run-groups × 16 rows × 9 columns**, i.e.
roughly 260 numbers, each with a smaller grey baseline printed beneath it, under 45°-rotated
column headers, on a shared red–green colour scale. At 100% zoom I cannot read the grey
baselines at all and I have to count columns to identify a cell. Three specific consequences:
(a) the greyed "unreliable" columns are visually indistinguishable from ordinary ones without
magnification, and the text never names them; (b) the "% of headroom" column has no definition
anywhere I can reach from the figure; (c) the red–green scale is the standard
colour-vision-deficiency failure case — roughly 1 in 12 male readers cannot separate the paper's
"gain" and "harm" cells. Since the paper must lose four pages anyway, this figure is where I
would start: put the exact-match panel in the main text and move the BERTScore panel and the
LoRA block to the supplement.

**W2 — Figure 2's three rightmost bars have no x-axis labels. [Severity: high for a 30-minute
read]**
The axis runs SST-2, MNLI, SQuAD, TriviaQA, GSM8K, XSUM — and then three orange bars stand at
roughly 0.44, 0.45 and 0.27 with *nothing underneath them*. From the caption I can eventually
infer they are BioASQ, DROP and mixed, in that order. A reader skimming figures first — which is
most of us — will read this as a rendering bug. This is a five-minute fix and it costs the paper
credibility out of all proportion to its size.

**W3 — Two consecutive subsections have effectively the same title, and the first one contains
no results. [Severity: medium]**
§5.1 "Cross-**D**ataset **T**ransfer" and §5.3 "Cross-**d**ataset transfer" — differing only in
capitalization — with §5.2 "Same-dataset performance" wedged between them. §5.1 turns out to be
pure figure-reading instructions ("Three groups organize the results…", "Greyed columns are…",
"The final two columns…"); the actual transfer findings are in §5.3. On a first pass I read §5.1
expecting results, found none, and had to re-orient. Fold §5.1 into Fig. 1's caption.

**W4 — The experimental scope is impossible to hold in your head, and §4.1 makes it worse.
[Severity: medium]**
By the end of §4.1 the reader has been handed: three Qwen3 scales, six other model families,
seven training sources at 8B but six *different* ones at 0.6B/4B, eight evaluation benchmarks,
four checkpoint-selection metrics that vary by sweep (token-F1 / BERTScore-F1 / EM), two
protocols (100-example validation vs. 1000-example final eval), and two baseline versions
(corrected vs. uncorrected). The full grid is Tab. S7 — **in the supplement**. A reader who does
not open the supplement cannot answer "which arm is this number from?" for most numbers in §5.
A compact 6-row grid table in the main text, replacing the prose of §4.1, would fix this and
probably save space.

**W5 — Figure 3 is over-plotted for the claim it supports. [Severity: medium]**
Six curves (three models × two datasets, distinguished by solid/dashed) in a single-column plot,
all crowded into the 0.4–0.8 band, with a legend that encodes only the three colours. The claim
"the share is low in the first layer, jumps after the early block, and peaks in the upper third"
is legible for the *jump* but not for the *peak* — the curves are noisy and flat across the top.
Tab. S8 in the supplement makes the same point far better in six rows. Consider swapping them.

**W6 — Two numbers in the paper disagree with each other in ways a skim will catch.
[Severity: medium]**
On p. 4 the paper says 196 runs / 498 GPU-hours; on p. 9 it says 178 runs / ≈403 GPU-hours.
I noticed this without looking for it, and it is the sort of thing that makes a tired reviewer
start distrusting the other numbers. (R2 traces the arithmetic; from my seat, the point is
simply that it is visible from a skim.)

**W7 — The abstract's key claim is undercut by a detail buried five pages later.
[Severity: low–medium]**
The abstract sells "a cheap alternative" to prompt engineering. §5.11 then reports that the soft
prompt costs **3.9 GPU-hours** per 8B run against **3.0** for rank-8 LoRA and **2.0** for
rank-1 — the soft prompt is the *most expensive* of the three to train, and only wins on storage
(0.13 MB). The body says this plainly and honestly; the abstract does not, and "cheap" is the
word most readers will carry away.

## 4. Questions for the authors

1. If I have a frozen Qwen3-8B and I want better SQuAD answers, why should I train a soft prompt
   rather than write "Answer with the exact span only"? The paper never shows me what a
   hand-written system prompt achieves, so I cannot tell what your +0.54 EM is worth.
2. Can Fig. 1 be split so the main text carries one panel? And can the "% of headroom" formula
   move into the caption?
3. What are the three unlabelled bars in Fig. 2?
4. GSM8K goes from 0.77 to 0.13 exact match after training. Is the honest headline "soft prompts
   can destroy a capability the model already had"? That reads as a bigger practical warning
   than the paper gives it, and the conclusion's "useful option wherever [format steering] is
   the goal" does not carry it forward.

## 5. Detailed comments (per section)

- **Abstract.** Dense but followable; the three contributions are numbered and each has a number
  attached. Good. "Seven data sources and six model families" implies a grid that does not
  exist (see R1-W3) — I read it as 42 combinations.
- **§1.** The four RQs are the best structural device in the paper; §5's subsections map onto
  them. Keep this even under page pressure.
- **§2.** Well organized into four themes. §2.2's Petrov et al. paragraph is the one place where
  I understood *why* the results had to come out this way before seeing them.
- **§3.4 / §5.7.** §5.7 says it reports "the three quantities of **Sec. 3.3**", but §3.3 is
  *Snap Validation*; the attention quantities are defined in §3.4. Broken cross-reference in the
  compiled PDF.
- **§5.** Eleven subsections in a results section is too many for one read. §5.6 (ablations),
  §5.10 (hallucination/safety), and half of §5.9 read as appendix material that would strengthen
  the paper by leaving it.
- **§5.10.** The most honest paragraph in the paper — "the model is safer mainly because it
  answers less" — and, as a self-contained mini-study, also the most obviously cuttable.
- **§6.** The conclusion is a genuine conclusion rather than a summary, which I appreciate. It is
  also the third place the format-vs-function thesis is stated in full; one of the three could go.

**Nits.** "sup. material" is used ~10 times; AAAI style is "supplementary material" or a defined
abbreviation. Fig. 1's caption ends with a stray double-quote (`…answer content."`). "Diviš,
Hrúz, and Spatz (2025) sit between the two" — subject–verb agreement. §5.3's four findings are
run together with `\\` line breaks rather than a list, which makes them hard to scan.

## 6. Scores

| Axis | Score | One-line justification |
|---|---|---|
| Novelty / significance | **5** | The finding is useful and I would cite it, but nothing here surprised me conceptually. |
| Technical soundness | **6** | Nothing struck me as wrong; the LoRA-vs-SP comparison is set up the way I would want. |
| Experimental rigor | **6** | Far more experiments than a typical submission; my complaint is presentation, not coverage. |
| Clarity & readability | **3** | Fig. 1 unreadable, Fig. 2 missing axis labels, duplicate section titles, scope table only in the supplement. |
| Wording & presentation | **5** | Prose is good; the float layer is not, and a broken cross-reference plus a stray quote suggest an unfinished pass. |
| Reproducibility | **6** | The supplement clearly has what I would need; code is promised, not provided. |
| Related-work positioning | **5** | Reads complete to me, though I would not catch a gap in this literature. |
| **Overall recommendation** | **5** | Solid, honest work that is currently doing itself a disservice on presentation; the four-page trim is an opportunity, not just a cost. |
| **Confidence** | **3** | I know PEFT generally but not the prompt-optimization literature in depth. |

---
---

# Meta-Review (Area Chair)

## Consensus strengths

All three reviewers independently praised the same four things, which is a strong signal:

1. **The format-vs-function thesis is clearly stated, well-instrumented, and falsifiable** —
   and the paper subjects it to a test it could have failed (the GSM8K collapse, §5.4 / Tab. S17)
   and reports the result in its favour without hiding that it is a capability *loss*.
2. **The LoRA arm is a genuinely controlled comparison on the axis that matters.** Shared recipe,
   shared data budget, shared evaluation, verified-identical baseline (§S8, exact to 3 dp on all
   six benchmarks), matched output lengths (11.4–13.3 chars both arms vs. 92.0 untrained), and a
   rank-1 capacity check that pre-empts the parameter-count objection.
3. **§S9's baseline correction is exemplary scientific conduct.** A self-discovered defect that
   inflated the authors' own results, disclosed in full, re-scored evaluation-only, with five
   named validation checks and an explicit inventory of what was *not* re-scored.
4. **The attention analysis is a real mechanism, not decoration.** Position 0 as a backbone sink
   whose share is not where the gain lives, corroborated by the L=1 result, is the paper's most
   original technical content.

## Consensus weaknesses

1. **The missing hand-written system-prompt baseline** (R1-W2, R3-Q1). Both the specialist and
   the generalist arrived at the same question independently, from opposite directions. Every
   ∆ in this paper is against *no prompt*, while the motivating problem is *hand-crafting
   prompts*. This is the review's single most consequential finding.
2. **Main text asserts more than the tables support** (R2-W3, R2-W4, R1-W3, R3-W7). "Training
   helps on every one of the 19 diagonals" is false under exact match; "the share is flat over
   training", the 5×/2× normalization, and the 24 cross-architecture numbers of §5.9 have no
   printed backing; the abstract implies a 7×6 grid that does not exist.
3. **Internal contradictions between main text and supplement** (R2-W1, W2, W6, W11; R3-W6).
   196/498 vs. 178/403; "the only two-seed sweep" vs. three of them; BERTScore-primary vs.
   EM-headline; "exactly reproducible" vs. "not bit-reproducible". Individually small; together
   they read as a manuscript whose parts were finished at different times.
4. **Figure 1 and Figure 2 are not doing their jobs** (R3-W1, W2; R2-W5). Undefined summary
   columns, unnamed greyed columns, unlabelled bars, red–green scale, ~260 numbers in one float.

## Points of disagreement, and how I weigh them

| Question | R1 | R2 | R3 | AC's weighing |
|---|---|---|---|---|
| **Is experimental rigor a strength or a weakness?** | Weakness (4) — the baselines that matter are absent | Weakness (5) — coverage is broad, discipline is uneven | **Strength (6)** — more experiments than most submissions | R3 is measuring *volume*, R1 and R2 are measuring *design*. On design they are right: 196 runs against the wrong comparator is not rigor. I weigh R1/R2 more heavily, but R3's point stands that the coverage is real and the fix is additive, not a redo. **Settle at 5.** |
| **Is the snap result decisive?** | No (R1-W1) — it tests one projection operator, not the reachable discrete space | Yes as measured; the numbers reproduce | Yes, persuasive | R1 is right about the *claim*, R2 is right about the *measurement*. The result is solid; the sentence "the gain cannot be expressed in words" is not licensed by it. This is a wording fix plus one cheap experiment, not a data problem. |
| **Is novelty sufficient?** | No (4) — precedents exist for each leg | Neutral (5) | Yes-ish (5) — "useful, unsurprising" | R1's Min et al. 2022 / Webson & Pavlick 2022 gap is real and must be closed. But R1 is also holding the paper to a standard it does not claim: §1 says explicitly "our work … is primarily diagnostic. Rather than chase state-of-the-art…". A well-executed diagnostic study is a legitimate AAAI contribution. **Novelty is the ceiling on this paper, not the reason to reject it.** Settle at 4.5. |
| **Is clarity fatal?** | No (6) | Nearly (4) — because definitions are *missing*, not just cramped | Yes for a 30-min read (3) | R2 and R3 are describing different failures that compound: R3 cannot read the figure, R2 cannot find the definition of what is in it. Both are fixable in the four-page trim the authors must do anyway. **Settle at 4.** |
| **Reproducibility** | 6 | **7** | 6 | R2 read the supplement most carefully and rates it highest — that is the correct direction of evidence. The supplement genuinely is top-decile. Held back only by deferred code release and the "exactly reproducible" contradiction. **Settle at 6.5.** |

## Overall grades

| Axis | R1 | R2 | R3 | Mean | **AC** |
|---|---|---|---|---|---|
| Novelty / significance | 4 | 5 | 5 | 4.7 | **4** |
| Technical soundness | 6 | 5 | 6 | 5.7 | **6** |
| Experimental rigor | 4 | 5 | 6 | 5.0 | **5** |
| Clarity & readability | 6 | 4 | 3 | 4.3 | **4** |
| Wording & presentation | 6 | 5 | 5 | 5.3 | **5** |
| Reproducibility | 6 | 7 | 6 | 6.3 | **7** |
| Related-work positioning | 4 | 5 | 5 | 4.7 | **4** |
| **Overall recommendation** | **4** | **5** | **5** | **4.7** | **5** |
| Confidence | 5 | 4 | 3 | 4.0 | 4 |

## Accept-probability estimate

**Calibration.** AAAI accepts roughly 20–25% of submissions. In a pool where the median accepted
paper carries an overall mean near 6.0–6.5 and at least one champion at 7, a submission whose
three overall scores are **4 / 5 / 5** sits in the bottom third. Critically, **no reviewer
champions it**: the lowest score comes from the highest-confidence reviewer (R1, confidence 5),
which is the configuration area chairs weight most heavily. R2 at confidence 4 also declines to
advocate. There is no dissenting positive voice for me to elevate.

**(a) The paper as it stands today: ~8%** *(range 5–12%)*
Mean 4.7 with a confident specialist at 4 and no advocate. The specific killer in the discussion
period is R2-W3: a headline sentence ("training helps on every one of the 19 same-dataset
diagonals") that is **false under the metric the supplement itself designates as the headline
metric**, in a paper whose entire thesis is about not trusting the other metric. That is not a
typo — a reviewer will read it as the paper's argument leaning on the metric it elsewhere
discredits. Combined with the 196-vs-178 contradiction visible from a skim and the two figure
defects, the panel's impression converges on "not finished." Papers at this profile are accepted
well below the 20–25% base rate, not at it.

**(b) With the top-5 fixes below executed: ~28%** *(range 20–35%)*
The fixes plausibly move R2 to 6 (every one of W1, W2, W3, W6, W9, W11 is a text or eval-only
fix from existing artifacts) and R3 to 6 (both figure defects are hours of work). R1 is the
constraint: the hand-prompt baseline addresses R1-W2 and moves R1 to 5–6, but R1's novelty score
of 4 does not move, because the fixes do not add a new idea. A realistic post-rebuttal profile is
**5–6 / 6 / 6**, mean ~5.8 — genuinely borderline, slightly above the acceptance threshold in a
generous cycle and below it in a competitive one. That is ~28%, i.e. modestly *above* the base
rate, which is the right place for a well-executed diagnostic paper with a capped novelty
ceiling.

**The asymmetric risk in Fix #1.** The hand-prompt baseline is the highest-value fix and also the
only one that can *lower* the score. If "Answer with the exact span only" recovers most of the
+0.54 SQuAD EM, the practical claim in the conclusion collapses and the paper becomes a pure
negative result — which is publishable, but a different paper. My estimate of 28% already prices
this in; run the experiment early enough to reframe rather than late enough to be ambushed.

## Top-5 actionable fixes, ranked by expected score impact

| # | Fix | Effort | New runs? | Neutralizes |
|---|---|---|---|---|
| **1** | **Add a hand-written system-prompt baseline.** Evaluate the frozen model with 2–3 engineered system prompts (e.g. "Answer with the exact span from the passage. Output only the answer.") on the six benchmarks under the corrected protocol, and add a column to Tab. 2 / Tab. 4. Also evaluate the `task_text` strings from §3.2 as standalone prompts, and the Tab. S9 snapped strings as text prompts — you already have all of them. | **8–12 h** | **No training.** Evaluation-only, same harness, same extractor, same slices. | R1-W2 (high), R3-Q1, and the "cheap alternative" framing of the abstract. Converts the paper's weakest flank into a contribution: *this* is the number that tells a practitioner what a soft prompt is worth. |
| **2** | **Reconcile every cross-document number and withdraw the unsupported universals.** (i) Pick one of 196/498 or 178/403 and use it in both places — your own `check_paper_numbers.py` already flags this. (ii) Fix "the only two-seed sweep" (three are). (iii) Declare one primary metric and make §4.1 and §S9 agree. (iv) Rewrite §5.2's "every one of the 19 diagonals" to be metric-qualified and drop "near-ceiling" for TriviaQA (baseline .43 EM). (v) Replace "exactly reproducible" with §S5's "statistically but not bit-reproducible". (vi) Define *answer containment* in the main text. | **3–5 h** | No | R2-W1, W2, W3, W6, W11; R3-W6. This is the cheapest score movement available and it removes the "unfinished" impression that colours everything else. |
| **3** | **Rebuild the two broken figures.** Fig. 1: keep the exact-match panel in the main text, move the BERTScore panel and the LoRA block to the supplement; put the headroom formula (including the asymmetric `1−b` / `b−f`, f=−0.5 rule) in the caption; name the greyed columns in the caption and add a footnote giving off-diagonal means *with and without* them; replace red–green with a CVD-safe diverging scale. Fig. 2: label the three trailing bars. Fig. 3: consider swapping for Tab. S8. | **5–7 h** | No | R3-W1, W2, W5; R2-W5. Also recovers ~1 page toward the 7-page limit. |
| **4** | **Print the twenty-four missing numbers and close the trajectory gaps.** New supplementary tables for (a) the 12 cross-architecture cross-task transfer cells and (b) the 12 cross-architecture snap gaps behind §5.9; (c) the attention-share training trajectory behind "flat over training"; (d) mean per-dataset sequence lengths behind the 5×/2× normalization; (e) per-seed SP exact-match diagonals so Tab. 4's SP-vs-LoRA gaps have dispersion on both arms. | **4–6 h** | No — all five are already in your logs or recomputable from saved artifacts. | R2-W4, W9; R1-Q5. Removes every "asserted but not printed" objection in one pass. |
| **5** | **Add one discrete-prompt control and hedge the snap claim accordingly.** *Cheap tier (eval-only, ~4 h):* top-k / beam snapping over the saved prompts, which `sections/limitations.tex` already names as untried — report whether top-5 beam projection recovers any gain. *Full tier (**requires new training runs — flag this**, ~1–2 GPU-days):* PEZ at the same 150-iteration budget on SQuAD at 8B. Then soften "the gain cannot be expressed in words" to "nearest-token projection does not recover the gain, and neither does top-k beam projection" throughout the abstract, §5.8 and §6. Also cite Min et al. 2022 and Webson & Pavlick 2022 and state the distinction (continuous vs. discrete in-context; you add the manifold mechanism). | **4 h** (cheap tier) **+ 1–2 GPU-days** (full tier, optional) | Cheap tier no; full tier **yes** | R1-W1, W5. Even the cheap tier plus the citation fix substantially blunts the specialist's primary objection. |

*Also, at near-zero cost:* re-score the GSM8K full-validation collapse on seeds 1 and 2
(evaluation-only, Tab. S17 currently n=1); fix the `\cref{sec:method_interp}` cross-reference in
§5.7 (it points at Snap Validation, not Attention Profiling); and restrict §5.10's "eight
held-out scopes" wording, since HaluEval-pref is built on a training source.

## The single most likely reason this paper is rejected

**A reviewer will ask "better than just writing a good system prompt?", find no answer in either
document, and conclude the study measured the wrong contrast.** The paper opens by naming
prompt-engineering labour as the problem, then spends 196 runs comparing against *no prompt at
all* and against a weight-space method — never against the artifact it set out to replace. Every
other defect in this review is a text edit, a figure rebuild, or a re-scoring pass from saved
files; this one is a conceptual gap in the experimental design, and it is the gap that lets a
reviewer say "I don't know what any of these numbers are worth." The fact that it is *cheap* to
close (no training, one evaluation pass) will not help in the discussion period — it will make
the omission look like an oversight rather than a constraint.

## The one sentence that must survive every future edit

> *"A prompt that moved knowledge could not lose 0.64 EM on a task the frozen model already
> solves; a prompt that moves format must."* — Tab. S17 caption, supplementary material.

This is the paper's thesis compressed into a falsifiable claim with a number attached, and it is
currently stranded in a supplementary table caption where most reviewers will never reach it.
It states the mechanism, cites the evidence, and — crucially — frames the result as a *prediction
the data could have violated and did not*. Move it into the abstract or the closing paragraph of
§1. If the authors keep only one sentence from the entire submission, keep this one.

---

*End of simulated review. No repository file was modified in producing it; the only artifact
written is this document.*
