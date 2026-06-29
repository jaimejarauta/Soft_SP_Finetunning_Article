#!/usr/bin/env bash
# Build AAAI-27 submission archive(s) from a STRICT whitelist.
# Each zip is self-contained and holds only files AAAI accepts: the single
# .tex source, the .bib, the generated .bbl/.aux/.pdf, the figure PDFs actually
# used, and aaai2027.sty/.bst. No section files, scripts, figure sources, or
# instruction kit leak in.
# Run from anywhere:  bash tools/make_submission_zip.sh
# Requires: pdflatex, bibtex, zip.
set -u
cd "$(dirname "$0")/.." || exit 2

OUT=submission
COMMON=(aaai2027.sty aaai2027.bst references.bib)
MAIN_FIGS=(headroom transfer_matrix sink_profile)
SUPP_FIGS=(transfer_matrix_0p6b transfer_matrix_8b training_forward init_modes \
           val_pipeline sp_by_layer_curve discrete_to_continuous snap_collapse \
           cross_arch_gains)

for tool in pdflatex bibtex zip; do
  command -v "$tool" >/dev/null 2>&1 || { echo "ERROR: '$tool' not found in PATH"; exit 2; }
done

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
for fig in "${MAIN_FIGS[@]}"; do stage "$OUT/main" "figures/$fig.pdf"; done
pack "$OUT/main" paper.zip

echo "== supplementary (separate archive; needs main.aux for xr labels) =="
build supplementary
stage "$OUT/supp" supplementary.tex supplementary.aux supplementary.pdf main.aux "${COMMON[@]}"
[ -f supplementary.bbl ] && stage "$OUT/supp" supplementary.bbl
for fig in "${SUPP_FIGS[@]}"; do stage "$OUT/supp" "figures/$fig.pdf"; done
pack "$OUT/supp" supplementary.zip

rm -rf "$OUT/main" "$OUT/supp"   # keep only the zips

echo "== done =="
echo "Before uploading: rename paper.zip to the first author's family name (AAAI requirement),"
echo "and confirm on your conference page whether supplementary.zip is permitted."
