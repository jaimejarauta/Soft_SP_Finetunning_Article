#!/usr/bin/env bash
# Build AAAI-27 submission archive(s) from a STRICT whitelist.
# Each zip is self-contained and holds only files AAAI accepts: the single
# .tex source, the .bib, the generated .bbl/.aux/.pdf, the figure PDFs actually
# used, and aaai2027.sty/.bst. No section files, scripts, figure sources, or
# instruction kit leak in.
#   "Your LaTeX sources archive must not contain unnecessary files (figures,
#    extra .tex files, etc.)."  -- AAAI-27 author kit
# Run from anywhere:  bash tools/make_submission_zip.sh
# Requires: pdflatex, bibtex, zip.
set -u
cd "$(dirname "$0")/.." || exit 2

OUT=submission
COMMON=(aaai2027.sty aaai2027.bst references.bib)

for tool in pdflatex bibtex zip; do
  command -v "$tool" >/dev/null 2>&1 || { echo "ERROR: '$tool' not found in PATH"; exit 2; }
done

# Figure lists are DERIVED from the source, never hand-maintained. The previous
# hard-coded lists had gone stale: MAIN_FIGS still named the three figures the
# paper used before Fig. 1 was replaced by transfer_matrix_pair, so the archive
# would have shipped three unused PDFs and omitted the only one main.tex needs
# -- i.e. it would not have compiled on AAAI's system.
figs_used() {  # $1 = .tex file -> prints one figure basename per line
  grep -o '\\includegraphics\(\[[^]]*\]\)\?{[^}]*}' "$1" \
    | sed 's/.*{//; s/}$//; s|^figures/||; s/\.pdf$//' \
    | sort -u
}

build() {  # $1 = jobname  ->  produces $1.bbl/$1.aux/$1.pdf (so source matches PDF)
  pdflatex -interaction=nonstopmode "$1.tex" >/dev/null 2>&1
  bibtex   "$1"                              >/dev/null 2>&1 || true
  pdflatex -interaction=nonstopmode "$1.tex" >/dev/null 2>&1
  pdflatex -interaction=nonstopmode "$1.tex" >/dev/null 2>&1
}

stage() {  # $1 = staging dir, $2.. = files copied with their paths preserved
  local dst=$1; shift
  for f in "$@"; do
    if [ -f "$f" ]; then mkdir -p "$dst/$(dirname "$f")"; cp "$f" "$dst/$f";
    else echo "  WARN: missing $f (skipped)"; fi
  done
}

stage_figs() {  # $1 = staging dir, $2 = .tex whose figures to stage
  local dst=$1 tex=$2 fig
  while read -r fig; do
    [ -n "$fig" ] || continue
    if [ -f "figures/$fig.pdf" ]; then
      stage "$dst" "figures/$fig.pdf"
    else
      echo "  ERROR: $tex includes figures/$fig.pdf but it does not exist"; exit 2
    fi
  done < <(figs_used "$tex")
}

pack() {  # $1 = staging dir, $2 = zip filename (placed in $OUT)
  ( cd "$1" && zip -rq "../$2" . )
  local sz; sz=$(du -m "$OUT/$2" | cut -f1)
  printf '  -> %s (%s MB)%s\n' "$OUT/$2" "$sz" \
    "$([ "${sz:-0}" -gt 10 ] && echo '   *** EXCEEDS 10MB AAAI LIMIT ***')"
}

rm -rf "$OUT"; mkdir -p "$OUT"

echo "== main paper =="
build main
stage "$OUT/main" main.tex main.bbl main.aux main.pdf "${COMMON[@]}"
stage_figs "$OUT/main" main.tex
pack "$OUT/main" paper.zip

echo "== supplementary (separate archive; needs main.aux for xr labels) =="
build supplementary
stage "$OUT/supp" supplementary.tex supplementary.aux supplementary.pdf main.aux "${COMMON[@]}"
[ -f supplementary.bbl ] && stage "$OUT/supp" supplementary.bbl
stage_figs "$OUT/supp" supplementary.tex
pack "$OUT/supp" supplementary.zip

echo "== reproducibility checklist (uploaded separately, own form field) =="
# AAAI-27: the completed checklist "must be uploaded separately from the main
# paper in the designated field of the submission form." It is a standalone
# document and must NOT be appended to main.pdf.
pdflatex -interaction=nonstopmode ReproducibilityChecklist.tex >/dev/null 2>&1
pdflatex -interaction=nonstopmode ReproducibilityChecklist.tex >/dev/null 2>&1
if [ -f ReproducibilityChecklist.pdf ]; then
  cp ReproducibilityChecklist.pdf "$OUT/ReproducibilityChecklist.pdf"
  echo "  -> $OUT/ReproducibilityChecklist.pdf"
else
  echo "  ERROR: ReproducibilityChecklist.pdf was not produced"; exit 2
fi

rm -rf "$OUT/main" "$OUT/supp"   # keep only the zips and the checklist PDF

echo "== done =="
echo "Before uploading:"
echo "  1. Set \\draftmarkersfalse in main.tex and supplementary.tex, then rebuild --"
echo "     coloured \\wip/\\review text is forbidden ('you may not use color in the text')."
echo "  2. Rename paper.zip to the first author's family name (AAAI requirement)."
echo "  3. Confirm on the conference page that supplementary.zip is permitted."
