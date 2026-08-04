# Interactive companion page — source

`web/index.html` is a **single self-contained file**: all data, CSS and JS are
inlined, and it makes no network requests. Open it by double-click, or drop it on
any static host. This folder is what builds it.

## Rebuild

```sh
python web/src/build.py          # reads src/*, writes web/index.html
```

`build.py` fails loudly if a placeholder is left unsubstituted or if any
`src=`/`href=` points at an external host.

## Layout

| File | What it is |
|---|---|
| `template.html` | Page shell: `<head>`, design tokens, nav, footer, placeholders |
| `sections.html` | All prose and section markup |
| `app.js` | Every chart and explorer (hand-built SVG, no libraries) |
| `data/data_static.json` | Numeric layer — matrices, attention, ablations, safety |
| `data/data_gens.json` | Aligned model generations per benchmark |
| `data/data_safety.json` | Aligned safety / hallucination generations |
| `data/data_train.json` | Real training-time curves driving the step animation |
| `build.py` | Assembler |

Edit `sections.html` / `app.js` / `template.html`, never `web/index.html` — it is
generated and will be overwritten on the next build.

> **If a redesigned `index.html` comes back from an external tool**, do not just
> drop it in. Split it back into these three files first (carve out the `<style>`
> block, the inner HTML of `<main>`, and the un-id'd `<script>`, restoring the
> `__SECTIONS__` / `__DATA_*__` / `__JS__` markers), then rebuild and diff the
> result against the incoming file with the four data blocks masked out. That is
> how the current design was adopted: everything outside the data matched to
> within four bytes of indentation.

## Page structure

Eleven sections. Three of the original fourteen were merged during the design
pass — the metric explainer sits inside **The idea**, the snap experiment inside
**Inside the model**, and the sweep grid inside **What you cannot tune** — so
`#setup`, `#snap` and `#sweeps` are no longer anchors. Nothing was dropped.

## Regenerating the data

The numeric layer comes from the same verified CSVs that produce the paper's
tables and figures, so the page and the paper cannot drift apart:

```sh
python web/src/prep_static.py    # tools/reeval/*.csv -> data_static.json
```

It re-derives the transfer matrices using the exact conventions of
`tools/reeval/gen_transfer_figures.py` (blind columns, headroom denominator,
the un-rescored `mixed` column) and prints a self-check against eight published
values.

The generations are pulled from the experiment logs. This needs `WANDB_API_KEY`
and takes ~15 minutes / ~105 MB:

```sh
python web/src/fetch_all.py      # downloads 177 prediction tables
python web/src/extract_gens.py   # -> data_gens.json
python web/src/extract_halu.py   # -> data_safety.json
python web/src/fetch_hist.py     # -> data_train.json (training curves; fast)
```

`fetch_hist.py` pulls `train/loss`, `val/*`, and the evolving `prompt/text`
(the prompt's nearest-token string at each checkpoint) for the seven seed-0
Qwen3-8B runs. That is what the training animation reads — it is a replay of a
real run, not a simulation, so do not substitute synthetic values there.

`fetch_all.py` caches downloads, so re-runs are cheap. Set `SP_DATA_DIR` if the
JSON lives somewhere other than `web/src/data`.

## Conventions worth preserving

- **Every number is a delta** against the same frozen model with no prompt,
  under the corrected 256-token / prose-extractor protocol.
- **Generations are verbatim**, seed 0, truncated at 900 characters and never
  otherwise edited.
- **Chart colours** are categorical slots 1–3 of a CVD-validated palette
  (`#2a78d6 / #eb6834 / #1baf7a` light, `#3987e5 / #d95926 / #199e70` dark).
  Re-validated against the current surfaces (`#ffffff` / `#191a19`): worst
  all-pairs CVD ΔE 9.2 light / 9.4 dark, normal-vision 24.0 / 20.9 — all checks
  pass. **Re-run that check if you change a surface or a series hex.** Do not add
  a fourth series to a chart — fold it into "Other" or facet. Magnitude uses a
  one-hue ramp; gains/harms use the blue↔red diverging pair with a neutral grey
  midpoint. The teal `--accent` is UI chrome only and never encodes data.
- **Every chart has a table view**, which is also what discharges the sub-3:1
  contrast relief on the light-mode aqua.
- Light and dark are both explicitly designed; the theme toggle must win over
  the OS setting in both directions.

## Before publishing

The footer carries a clearly marked placeholder block for authors, affiliation
and links. It is deliberately empty — the paper is under anonymous review, and
filling it in before acceptance would break double-blind.
