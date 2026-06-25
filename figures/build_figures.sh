#!/usr/bin/env bash
# Render every standalone figure source in src/ to a PDF in figures/.
# These standalone builds may use tikz/pgfplots (forbidden inside the AAAI
# documents themselves); the resulting PDFs are \includegraphics'd into the paper.
set -e
cd "$(dirname "$0")/src"
for f in *.tex; do
  [ "$f" = "_preamble.tex" ] && continue
  name="${f%.tex}"
  echo "=== building $name ==="
  pdflatex -interaction=nonstopmode -halt-on-error "$f" >/dev/null
  mv "$name.pdf" "../$name.pdf"
done
# clean aux/log clutter
rm -f *.aux *.log
echo "done."
