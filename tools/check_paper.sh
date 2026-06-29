#!/usr/bin/env bash
# Deterministic guardrail for granular, text-only edits to the AAAI-27 submission.
# Rebuilds main + supplementary and asserts every submission invariant.
# Run from repo root:  bash tools/check_paper.sh
# Exit code 0 = all PASS, 1 = at least one FAIL (the editor must fix/revert).
set -u
cd "$(dirname "$0")/.." || exit 2
fail=0
say(){ printf '  %-30s %s\n' "$1" "$2"; }

echo "== building =="
pdflatex -interaction=nonstopmode main.tex          >/dev/null 2>&1
bibtex   main                                        >/dev/null 2>&1
pdflatex -interaction=nonstopmode main.tex          >/dev/null 2>&1
pdflatex -interaction=nonstopmode main.tex          >/dev/null 2>&1
pdflatex -interaction=nonstopmode supplementary.tex  >/dev/null 2>&1
pdflatex -interaction=nonstopmode supplementary.tex  >/dev/null 2>&1

echo "== logs =="
for log in main.log supplementary.log; do
  [ -f "$log" ] || { say "$log" "FAIL(missing)"; fail=1; continue; }
  ov=$(grep -c "Overfull .hbox\|Overfull .vbox" "$log")
  un=$(grep -ic "undefined" "$log")
  [ "$ov" -eq 0 ] && say "$log overfull"  "PASS" || { say "$log overfull"  "FAIL($ov)";  fail=1; }
  [ "$un" -eq 0 ] && say "$log undefined" "PASS" || { say "$log undefined" "FAIL($un)";  fail=1; }
done

echo "== fonts (no Type 3) =="
for pdf in main.pdf supplementary.pdf; do
  t3=$(pdffonts "$pdf" 2>/dev/null | grep -c "Type 3")
  [ "$t3" -eq 0 ] && say "$pdf Type3" "PASS" || { say "$pdf Type3" "FAIL($t3)"; fail=1; }
done

echo "== 7-page limit (technical content <= 7 pages) =="
# Compliant if References start on/before p7, OR at the VERY TOP of p8 (body fills
# exactly 7 pages and references begin on p8 with no body text before them).
refs=0
for p in $(seq 1 14); do
  if pdftotext -f "$p" -l "$p" main.pdf - 2>/dev/null | tr -d '\r' | grep -q "^References$"; then refs=$p; break; fi
done
if [ "$refs" -ne 0 ] && [ "$refs" -le 7 ]; then
  say "Technical content" "PASS(refs start p$refs)"
elif [ "$refs" -eq 8 ]; then
  # Check that no body text precedes "References" on p8 (pdftotext may wrap
  # the entire spilled paragraph onto one long line, fooling a line-count test).
  p8before=$(pdftotext -f 8 -l 8 main.pdf - 2>/dev/null | tr -d '\r' \
             | sed '/^References$/,$d' | tr -d '[:space:]')
  if [ -z "$p8before" ]; then
    say "Technical content" "PASS(7pp; refs at top of p8)"
  else
    say "Technical content" "FAIL(body spilled onto p8 before refs)"; fail=1
  fi
else
  say "Technical content" "FAIL(refs p${refs:-?} -- body spilled past p7)"; fail=1
fi

echo "== anonymity =="
grep -q "Anonymous Submission" main.tex && say "author anon" "PASS" || { say "author anon" "FAIL"; fail=1; }

echo "== clearing PDF metadata =="
uv run --with pikepdf --quiet python - <<'PY' 2>/dev/null || say "metadata" "WARN(pikepdf unavailable)"
import pikepdf
for f in ("main.pdf","supplementary.pdf"):
    p=pikepdf.open(f,allow_overwriting_input=True)
    if "/Info" in p.trailer: del p.trailer.Info
    if "/Metadata" in p.Root: del p.Root.Metadata
    p.save(f); p.close()
PY

echo "== RESULT: $([ $fail -eq 0 ] && echo ALL-PASS || echo HAS-FAILURES) =="
exit $fail
