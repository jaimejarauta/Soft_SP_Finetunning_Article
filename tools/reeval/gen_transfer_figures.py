"""Regenerate the transfer-matrix TikZ sources from logs/reeval/*.csv.

Geometry, styles and captions match the hand-authored originals; only the cell
values, baselines, summary columns and colour intensities are recomputed.
The `mixed` EVALUATION column was not re-scored by the correction, so its values
are carried over verbatim from the previous figures and flagged with a dagger.
"""
import csv, statistics
from collections import defaultdict

import os
f = float
_HERE = os.path.dirname(os.path.abspath(__file__))
DATA = r'c:/dev/SystemPromptFinetunning/logs/reeval/'
# The corrected_*.csv files are produced in the training repo under logs/, which
# is gitignored there -- they were deleted once and had to be rebuilt from the
# surviving W&B re-eval runs. A verified copy is tracked in this directory;
# prefer the training repo when present, fall back to the copy when not.
if not os.path.exists(DATA + 'corrected_matrix.csv'):
    DATA = _HERE + os.sep
OUT  = os.path.join(_HERE, '..', '..', 'figures', 'src') + os.sep
# Weight-space (LoRA) arm: pulled from W&B sweep 22x4c7er and kept alongside this
# script, since it is not part of the soft-prompt re-evaluation CSVs.
LORA = os.path.join(_HERE, 'lora_matrix.csv')

rows  = list(csv.DictReader(open(DATA+'corrected_matrix.csv', encoding='utf-8')))
brows = list(csv.DictReader(open(DATA+'corrected_baselines.csv', encoding='utf-8')))
lrows = list(csv.DictReader(open(LORA, encoding='utf-8')))

EV  = ['sst2','mnli','squad','triviaqa','bioasq','drop']
SRC = ['sst2','mnli','squad','triviaqa','bioasq','drop','mixed']
QW, MI, PH = 'Qwen3-8B', 'Mistral-7B-Instruct-v0.3', 'Phi-3.5-mini-instruct'
LO = 'Qwen3-8B-LoRA-qv_r8'
# LoRA sources, in figure order -- all seven, each a complete three-seed mean.
# Same order as the soft-prompt block so the two arms read row-for-row.
LORA_SRC = list(SRC)
LABEL = {'sst2':'SST-2','mnli':'MNLI','squad':'SQuAD','triviaqa':'TriviaQA',
         'bioasq':'BioASQ','drop':'DROP'}

base = {m: {(b['model'], b['eval_benchmark']): f(b[m]) for b in brows}
        for m in ('em_v2','bert')}
# The LoRA arm disables the adapter for its baseline pass, so its no-SP baseline
# is the same bare Qwen3-8B; verified to reproduce corrected_baselines.csv exactly.
for m in ('em_v2','bert'):
    for e in EV:
        base[m][(LO, e)] = base[m][(QW, e)]


def agg(col, src=None):
    d = defaultdict(list)
    for r in (rows if src is None else src):
        d[(r['model'], r['train_dataset'], r['eval_benchmark'])].append(f(r[col]))
    return {k: statistics.mean(v) for k, v in d.items()}


DELTA = {'em_v2': agg('delta_em_v2'), 'bert': agg('delta_bert')}
for m, c in (('em_v2','delta_em_v2'), ('bert','delta_bert')):
    DELTA[m].update(agg(c, lrows))

# `mixed` eval column: not re-scored -> carried over from the previous figures.
MIXED_COL = {
    'em_v2': {(QW,'sst2'):-0.01, (QW,'mnli'):-0.07, (QW,'squad'):+0.19, (QW,'triviaqa'):+0.05,
              (QW,'bioasq'):+0.11, (QW,'drop'):+0.21, (QW,'mixed'):+0.21,
              (MI,'mixed'):+0.42, (PH,'mixed'):+0.36},
    'bert':  {(QW,'sst2'):+0.04, (QW,'mnli'):-0.06, (QW,'squad'):+0.23, (QW,'triviaqa'):+0.11,
              (QW,'bioasq'):+0.15, (QW,'drop'):+0.24, (QW,'mixed'):+0.27,
              (MI,'mixed'):+0.40, (PH,'mixed'):+0.43},
}
MIXED_BASE = {'em_v2': {QW: .43, MI: .27, PH: .28},
              'bert':  {QW: .43, MI: .31, PH: .26}}
# The LoRA arm's own measured no-SP `mixed` baseline (corrected protocol,
# identical across its runs; see App. S7 "Coverage").
LORA_MIXED_BASE = {'em_v2': 0.498, 'bert': 0.433}

MATRIX_ROWS = ([(QW, s) for s in SRC] + [(MI,'mixed'), (PH,'mixed')]
               + [(LO, s) for s in LORA_SRC])
BLOCKS = (7, 2, len(LORA_SRC))   # Qwen3-8B soft prompt | cross-arch | Qwen3-8B LoRA
DX = 1.20          # column pitch (cm)
CH = 0.92          # row pitch / cell height (cm); DX/CH is the cell aspect ratio
ASPECT = DX / CH   # 1.304 -- preserved when the grid is narrowed
GAPX = 0.40        # extra space between blocks


def ys_for(h=CH, top=8.00):
    """Row centres: seven Qwen rows, the two cross-arch rows, the LoRA rows.

    Blocks are separated by GAPX and, in `panel`, by a dashed rule drawn at the
    midpoint of each gap.
    """
    rows = [top - k*h for k in range(BLOCKS[0])]
    for n in BLOCKS[1:]:
        rows += [rows[-1] - (h + GAPX) - k*h for k in range(n)]
    return rows


def block_splits():
    """Indices of the first row of each block after the first."""
    out, k = [], 0
    for n in BLOCKS[:-1]:
        k += n
        out.append(k)
    return out


YS = ys_for()

# Columns the metric genuinely cannot resolve. BERTScore: only the two
# near-ceiling classification columns (all label answers are semantically
# adjacent, so the column has almost no dynamic range -- SST-2 spans 0.11 across
# the nine rows). DROP is NOT a BERTScore blind spot: its column spans 1.06 and
# agrees in sign with EM on 8 of 9 rows, i.e. it behaves like SQuAD/BioASQ.
BLIND = {'em_v2': {'triviaqa'}, 'bert': {'sst2','mnli'}}
FLOOR = {'em_v2': 0.0, 'bert': -0.5}
TITLE = {'em_v2': r'Exact-Match ($\Delta$EM)', 'bert': r'BERTScore-F1 ($\Delta$BERT)'}


def offdiag(metric, model, src):
    return statistics.mean([DELTA[metric][(model, src, e)] for e in EV if e != src])


def headroom_pct(metric, model, src):
    b = base[metric]
    out = []
    for e in EV:
        if e == src:
            continue
        d = DELTA[metric][(model, src, e)]
        room = (1 - b[(model, e)]) if d >= 0 else (b[(model, e)] - FLOOR[metric])
        out.append(d / room if room else 0.0)
    return statistics.mean(out) * 100


def num(x):
    return ('$+' if x >= 0 else '$-') + f"{abs(x):.2f}" + '$'


def small(x):
    return ('-' if x < 0 else '') + f"{abs(x):.2f}".lstrip('0')


def cellfill(x):
    return (f"fill=green!{max(1, min(90, round(x*80)))}!white" if x >= 0
            else f"fill=red!{max(1, min(90, round(-x*160)))}!white")


def sumfill(x):
    return (f"fill=blue!{max(1, min(90, round(4 + 57*x)))}!white" if x >= 0
            else f"fill=orange!{max(1, min(90, round(6 + 62*(-x))))}!white")


def pctfill(p):
    return (f"fill=blue!{max(1, min(90, round(4 + 0.44*p)))}!white" if p >= 0
            else f"fill=orange!{max(1, min(90, round(6.4 + 0.43*(-p))))}!white")


def panel(metric, x0, dx=DX, h=CH, row_labels=True, compact=False):
    """Emit one 9x9 matrix panel whose first data column sits at x0.

    All horizontal positions are multiples of `dx`, the column pitch, so the
    grid can be narrowed without shrinking the type: the body side-by-side
    figure uses a smaller pitch than the single-metric figures but the same
    font sizes, which is what keeps it above AAAI's 6.5pt floor after the
    figure is scaled to the page.
    """
    D, B, blind = DELTA[metric], base[metric], BLIND[metric]
    xs = {e: x0 + dx*i for i, e in enumerate(EV)}
    xmix, xoff, xpct = x0 + 6.0*dx, x0 + 7.45*dx, x0 + 8.5333*dx
    hw, hh = dx/2.0, h/2.0
    ys = ys_for(h)
    top, bot = ys[0] + hh, ys[-1] - hh
    hdr_y, title_y = top + 0.09, top + 1.55
    L, A = [], None
    A = L.append
    A(rf'  \node[font=\normalsize\bfseries] at ({x0+3.0*dx:.2f}, {title_y:.2f}) {{{TITLE[metric]}}};')
    for e in EV:
        st = 'lblgrey' if e in blind else 'lbldark'
        A(rf'  \node[{st}, rotate=45, anchor=west] at ({xs[e]:.2f}, {hdr_y:.2f}) {{{LABEL[e]}}};')
    A(rf'  \node[lbldark, rotate=45, anchor=west] at ({xmix:.2f}, {hdr_y:.2f}) {{mixed$^{{\ddagger}}$}};')
    if compact:
        # At the body pitch these two headers are wider than their columns, so
        # they are set smaller and on more lines to stop them colliding.
        A(rf'  \node[baselinefont, align=center, anchor=south] at ({xoff:.2f}, {hdr_y+0.05:.2f}) {{\textbf{{Off-diag}}\\\textbf{{mean}}}};')
        A(rf'  \node[baselinefont, align=center, anchor=south] at ({xpct:.2f}, {hdr_y+0.05:.2f}) {{\textbf{{\% of}}\\\textbf{{headroom}}}};')
    else:
        A(rf'  \node[lbl, anchor=south, align=center] at ({xoff:.2f}, {hdr_y+0.10:.2f}) {{Off-diag mean\\(raw $\Delta$)}};')
        A(rf'  \node[lbl, anchor=south, align=center] at ({xpct:.2f}, {hdr_y+0.10:.2f}) {{Off-diag\\\% of\\headroom}};')

    for (model, src), y in zip(MATRIX_ROWS, ys):
        if not row_labels:
            pass                            # right-hand panel: labels drawn once, on the left
        elif model == QW:
            nm = r'\texttt{mixed}' if src == 'mixed' else LABEL[src]
            A(rf'  \node[lbldark, anchor=east] at ({x0-0.5833*dx:.2f}, {y:.2f}) {{{nm}}};')
        elif model == LO:
            nm = r'\texttt{mixed}' if src == 'mixed' else LABEL[src]
            A(rf'  \node[lblmodel, anchor=east, align=right] at ({x0-0.5833*dx:.2f}, {y:.2f}) {{{nm}\\(LoRA)}};')
        else:
            nm = 'Mistral-7B' if model == MI else 'Phi-3.5'
            A(rf'  \node[lblmodel, anchor=east, align=right] at ({x0-0.5833*dx:.2f}, {y:.2f}) {{{nm}\\(mixed)}};')
        for e in EV:
            d, b = D[(model, src, e)], B[(model, e)]
            style = 'blind' if e in blind else cellfill(d)
            if e == src:
                style += ', diag'
            A(rf'  \node[cell, {style}] at ({xs[e]:.2f}, {y:.2f}) '
              rf'{{\shortstack{{{num(d)}\\[-1.5pt]{{\baseline{{{small(b)}}}}}}}}};')
        if model == LO:
            # The LoRA arm scores `mixed` at the corrected protocol against its
            # own measured mixed baseline. Dashed border: anchored differently
            # from the carried-over soft-prompt column above it.
            dm, bm = DELTA[metric][(LO, src, 'mixed')], LORA_MIXED_BASE[metric]
            style = cellfill(dm) + (', diag' if src == 'mixed' else ', stalemark')
            A(rf'  \node[cell, {style}] at ({xmix:.2f}, {y:.2f}) '
              rf'{{\shortstack{{{num(dm)}\\[-1.5pt]{{\baseline{{{small(bm)}}}}}}}}};')
        else:
            dm, bm = MIXED_COL[metric][(model, src)], MIXED_BASE[metric][model]
            # Carried over at the original decode budget: coloured on the same scale
            # as the re-scored cells, but ruled off with a dashed border and flagged
            # with the header dagger so it is never mistaken for a corrected value.
            style = cellfill(dm) + (', diag' if src == 'mixed' else ', stalemark')
            A(rf'  \node[cell, {style}] at ({xmix:.2f}, {y:.2f}) '
              rf'{{\shortstack{{{num(dm)}\\[-1.5pt]{{\baseline{{{small(bm)}}}}}}}}};')
        od, hp = offdiag(metric, model, src), headroom_pct(metric, model, src)
        A(rf'  \node[cell, {sumfill(od)}] at ({xoff:.2f}, {y:.2f}) {{{num(od)}}};')
        A(rf'  \node[cell, {pctfill(hp)}] at ({xpct:.2f}, {y:.2f}) '
          rf'{{${"+" if hp >= 0 else "-"}{abs(hp):.0f}\%$}};')

    A(rf'  \draw[gray!55, thick] ({x0+5.5*dx:.2f},{top:.2f}) -- ({x0+5.5*dx:.2f},{bot:.2f});')
    diag_xy = [f'{(xmix if src == "mixed" else xs[src]):.2f}/{y:.2f}'
               for (model, src), y in zip(MATRIX_ROWS, ys)]
    A(r'  \foreach \cx/\cy in {' + ','.join(diag_xy) + '}')
    A(rf'    \draw[black, line width=1pt] (\cx,\cy) ++({-hw:.3f},{-hh:.3f}) rectangle ++({dx:.3f},{h:.3f});')
    for k in block_splits():
        A(rf'  \draw[gray!70, line width=0.9pt, dashed] ({x0-0.8333*dx:.2f},{(ys[k-1]+ys[k])/2:.2f})'
          rf' -- ({x0+9.0333*dx:.2f},{(ys[k-1]+ys[k])/2:.2f});')
    if row_labels:
        # In-figure block titles (requested in review): the top block above the
        # header, the later blocks as white-backed labels sitting on the dashed
        # rules, so they cost no extra width.
        gap_titles = ['Soft prompt, other architectures', 'LoRA (weight space), Qwen3-8B']
        for k, title in zip(block_splits(), gap_titles):
            A(rf'  \node[font=\scriptsize\bfseries, fill=white, inner sep=1.5pt, anchor=west]'
              rf' at ({x0-0.8333*dx:.2f}, {(ys[k-1]+ys[k])/2:.2f}) {{{title}}};')
        A(rf'  \node[font=\scriptsize\bfseries, anchor=west]'
          rf' at ({x0-1.4*dx:.2f}, {top+0.62*h:.2f}) {{Soft prompt, Qwen3-8B}};')
    return L


def styles(dx=DX, h=CH):
    return [
    # Per-cell baseline: smaller than the delta above it, but set at an explicit
    # 6pt rather than \tiny (5pt) so that at the include width used in the paper
    # it still clears AAAI's 6.5pt floor for reduced type.
    r'\newcommand{\baseline}[1]{{\fontsize{6}{6.6}\selectfont\textcolor{black!62}{#1}}}',
    r'\begin{tikzpicture}[',
    rf'    cell/.style={{draw=gray!30, minimum width={dx}cm, minimum height={h}cm, text centered, font=\scriptsize, line width=0.4pt, inner sep=0pt}},',
    r'    lbl/.style={font=\scriptsize\bfseries, color=black},',
    r'    lbldark/.style={font=\scriptsize\bfseries, text=black},',
    r'    lblgrey/.style={font=\scriptsize\bfseries, text=black!62},',
    r'    blind/.style={fill=black!7, text=black!62},',
    r'    stalemark/.style={draw=gray!75, dashed, line width=0.7pt},',
    r'    lblmodel/.style={font=\scriptsize\bfseries\itshape, text=black},',
    r'    diag/.style={draw=black, line width=1pt},',
    r'    baselinefont/.style={font=\fontsize{6}{6.6}\selectfont},',
    r'  ]',
    ]


STYLES = styles()

LEGEND = [
    r'  \begin{scope}[shift={(7.75, 10.02)}]',
    r'    \node[font=\scriptsize\bfseries, anchor=south] at (1.30,0.30) {$\Delta$ vs.\ own no-SP baseline};',
    r'    \shade[left color=red!75, right color=green!75] (0,0) rectangle (2.60,0.20);',
    r'    \draw[gray!40, line width=0.4pt] (0,0) rectangle (2.60,0.20);',
    r'    \node[baselinefont, anchor=north] at (0,-0.02) {$-0.50$};',
    r'    \node[baselinefont, anchor=north] at (2.60,-0.02) {$+1.00$};',
    r'  \end{scope}',
]

# No explanatory text is drawn inside the picture: everything a reader needs
# (grey = metric blind spot, the mixed-column dagger, and the definitions of the
# two summary columns) is stated in the LaTeX caption instead.


BLOCK_NAMES = ['Soft prompt\\\\Qwen3-8B', 'Soft prompt\\\\other arch.', 'LoRA\\\\Qwen3-8B']


def block_axis_labels(x, h=CH):
    """Rotated block captions, centred on each block; grows with the row count."""
    ys, out, k = ys_for(h), [], 0
    for name, n in zip(BLOCK_NAMES, BLOCKS):
        mid = (ys[k] + ys[k+n-1]) / 2
        out.append(rf'  \node[lbl, rotate=90, anchor=south, font=\scriptsize\bfseries,'
                   rf' align=center] at ({x:.2f}, {mid:.2f}) {{{name}}};')
        k += n
    return out


def build_single(metric, fname):
    ys = ys_for()
    mid = (ys[0] + ys[-1]) / 2
    L = [r'\input{_preamble}', r'\begin{document}'] + STYLES + panel(metric, 0.00) + [
        rf'  \node[lbl, rotate=90, anchor=south] at (-2.80, {mid:.2f}) {{Trained on $\downarrow$}};',
    ] + block_axis_labels(-2.22) + LEGEND + [r'\end{tikzpicture}', r'\end{document}']
    open(OUT + fname, 'w', encoding='utf-8').write('\n'.join(L) + '\n')
    print('wrote', fname)


def build_dual_body(fname, dx=0.90):
    """Side-by-side EM + BERT panels sized for a body figure* at \\textwidth.

    Same content as the two single-metric figures, but at a tighter column
    pitch so both fit on one horizontal line. Row labels are drawn once, on
    the left panel only; the colour key sits on the top-right.
    """
    span = 9.0333*dx                       # x0 .. right edge of the %-headroom column
    gap = 1.05*dx                          # breathing room between the two panels
    x1 = span + gap
    h = dx / ASPECT                        # keep the original cell aspect ratio
    L = [r'\input{_preamble}', r'\begin{document}'] + styles(dx, h)
    L += panel('em_v2', 0.00, dx=dx, h=h, compact=True)
    L += panel('bert',  x1,   dx=dx, h=h, compact=True, row_labels=False)
    L += [
        # The rotated "Trained on / Qwen3-8B / Other arch." axis labels of the
        # single-metric figures are omitted here and stated in the caption
        # instead: they cost ~1.8cm of width, which at this pitch is the
        # difference between 5.8pt and 7.2pt type once scaled to the page. The
        # block split stays legible from the dashed rule and the italic
        # "(mixed)" row labels below it.
        # Above the panel titles, not beside them: at this pitch the right-hand
        # title reaches far enough right to collide with the colour key.
        rf'  \begin{{scope}}[shift={{({x1+span-2.60:.2f}, {8.00+h/2+2.42:.2f})}}]',
        r'    \node[font=\scriptsize\bfseries, anchor=south] at (1.30,0.30) {$\Delta$ vs.\ own no-SP baseline};',
        r'    \shade[left color=red!75, right color=green!75] (0,0) rectangle (2.60,0.20);',
        r'    \draw[gray!40, line width=0.4pt] (0,0) rectangle (2.60,0.20);',
        r'    \node[baselinefont, anchor=north] at (0,-0.02) {$-0.50$};',
        r'    \node[baselinefont, anchor=north] at (2.60,-0.02) {$+1.00$};',
        r'  \end{scope}',
        r'\end{tikzpicture}', r'\end{document}',
    ]
    open(OUT + fname, 'w', encoding='utf-8').write('\n'.join(L) + '\n')
    print('wrote', fname)


def build_dual(fname):
    L = [r'\input{_preamble}', r'\begin{document}'] + STYLES
    L += panel('em_v2', 0.00)
    L.append(r'  \begin{scope}[xshift=1.7cm]')
    L += panel('bert', 12.54)
    L.append(r'  \end{scope}')
    ys = ys_for()
    mid = (ys[0] + ys[-1]) / 2
    L += [
        rf'  \node[lbl, rotate=90, anchor=south] at (-3.2, {mid:.2f}) {{Trained on $\downarrow$}};',
    ] + block_axis_labels(-2.6) + [
        # As in build_single: no explanatory text inside the picture.
        rf'  \begin{{scope}}[shift={{(15.54,{ys[-1]-CH/2-0.75:.2f})}}]',
        r'    \node[lbl, anchor=east] at (-0.3, 0) {$\Delta$ vs.\ own no-SP baseline:};',
        r'    \shade[left color=red!75, right color=green!75] (-0.1,-0.15) rectangle (5.0,0.15);',
        r'    \draw[gray!50] (-0.1,-0.15) rectangle (5.0,0.15);',
        r'    \node[font=\scriptsize, anchor=north] at (-0.1,-0.18) {$-0.50$};',
        r'    \node[font=\scriptsize, anchor=north] at (5.0,-0.18) {$+1.00$};',
        r'  \end{scope}',
        r'\end{tikzpicture}', r'\end{document}',
    ]
    open(OUT + fname, 'w', encoding='utf-8').write('\n'.join(L) + '\n')
    print('wrote', fname)


build_single('em_v2', 'transfer_matrix_em.tex')
build_single('bert',  'transfer_matrix_bert.tex')
build_dual('transfer_matrix_dual.tex')
build_dual_body('transfer_matrix_pair.tex')
