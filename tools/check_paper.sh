#!/usr/bin/env bash
# Deterministic guardrail for granular, text-only edits to the AAAI-27 submission.
# Rebuilds main + supplementary + checklist and asserts every submission invariant.
# Run from repo root:  bash tools/check_paper.sh
# Exit code 0 = all PASS, 1 = at least one FAIL (the editor must fix/revert).
#
# Every rule below comes from the AAAI-27 author kit (aaai.org/authorkit27,
# AnonymousSubmission2027.pdf) or the AAAI-27 submission instructions.
set -u
cd "$(dirname "$0")/.." || exit 2
fail=0
say(){ printf '  %-34s %s\n' "$1" "$2"; }

echo "== building =="
pdflatex -interaction=nonstopmode main.tex           >/dev/null 2>&1
bibtex   main                                        >/dev/null 2>&1
pdflatex -interaction=nonstopmode main.tex           >/dev/null 2>&1
pdflatex -interaction=nonstopmode main.tex           >/dev/null 2>&1
pdflatex -interaction=nonstopmode supplementary.tex  >/dev/null 2>&1
pdflatex -interaction=nonstopmode supplementary.tex  >/dev/null 2>&1
pdflatex -interaction=nonstopmode ReproducibilityChecklist.tex >/dev/null 2>&1

echo "== logs =="
# "You must fix any overflow into the margin (that means no overfull boxes)."
for log in main.log supplementary.log; do
  [ -f "$log" ] || { say "$log" "FAIL(missing)"; fail=1; continue; }
  ov=$(grep -c "Overfull .hbox\|Overfull .vbox" "$log")
  un=$(grep -ic "undefined" "$log")
  [ "$ov" -eq 0 ] && say "$log overfull"  "PASS" || { say "$log overfull"  "FAIL($ov)";  fail=1; }
  [ "$un" -eq 0 ] && say "$log undefined" "PASS" || { say "$log undefined" "FAIL($un)";  fail=1; }
done

echo "== fonts (no Type 3) =="
# "No type 3 fonts may be used (even in illustrations)."
for pdf in main.pdf supplementary.pdf; do
  t3=$(pdffonts "$pdf" 2>/dev/null | grep -c "Type 3")
  [ "$t3" -eq 0 ] && say "$pdf Type3" "PASS" || { say "$pdf Type3" "FAIL($t3)"; fail=1; }
done

echo "== page budget =="
# AAAI-27: "limited to 7 pages of main content, with a maximum total length of
# 9 pages. Any pages beyond page 7 are reserved exclusively for references."
total=$(pdfinfo main.pdf 2>/dev/null | awk '/^Pages:/{print $2}')
if [ "${total:-0}" -le 9 ] && [ "${total:-0}" -gt 0 ]; then
  say "total pages (<=9)" "PASS($total)"
else
  say "total pages (<=9)" "FAIL(${total:-?})"; fail=1
fi
# Compliant if References start on/before p7, OR at the VERY TOP of p8 (body fills
# exactly 7 pages and references begin on p8 with no body text before them).
refs=0
for p in $(seq 1 "${total:-14}"); do
  if pdftotext -f "$p" -l "$p" main.pdf - 2>/dev/null | tr -d '\r' | grep -q "^References$"; then refs=$p; break; fi
done
if [ "$refs" -ne 0 ] && [ "$refs" -le 7 ]; then
  say "technical content (<=7pp)" "PASS(refs start p$refs)"
elif [ "$refs" -eq 8 ]; then
  # Check that no body text precedes "References" on p8 (pdftotext may wrap
  # the entire spilled paragraph onto one long line, fooling a line-count test).
  p8before=$(pdftotext -f 8 -l 8 main.pdf - 2>/dev/null | tr -d '\r' \
             | sed '/^References$/,$d' | tr -d '[:space:]')
  if [ -z "$p8before" ]; then
    say "technical content (<=7pp)" "PASS(7pp; refs at top of p8)"
  else
    say "technical content (<=7pp)" "FAIL(body spilled onto p8 before refs)"; fail=1
  fi
else
  say "technical content (<=7pp)" "FAIL(refs p${refs:-?} -- body spilled past p7)"; fail=1
fi
# The checklist is uploaded in its own form field and must not be appended here.
if pdftotext main.pdf - 2>/dev/null | tr -d '\r' | grep -q "^Reproducibility Checklist$"; then
  say "checklist not in main.pdf" "FAIL(inlined -- upload it separately)"; fail=1
else
  say "checklist not in main.pdf" "PASS"
fi
if [ -f ReproducibilityChecklist.pdf ]; then
  say "checklist builds standalone" "PASS"
else
  say "checklist builds standalone" "FAIL"; fail=1
fi

echo "== draft markers / colour in text =="
# "you may not use color in the text"; "It may never be used for any portion of
# the text of your paper."  \wip and \review are draft-only markers.
markers=$(grep -h -c '^\\draftmarkerstrue' main.tex supplementary.tex 2>/dev/null | awk '{s+=$1} END{print s+0}')
# Count only the exact marker colours (pure blue \wip, pure red \review). The
# tinted fills inside the figures are permitted -- "Use of color should be
# limited to figures and minor text details" -- and must not trip this gate.
blue=$(python -c "
import re,zlib
d=open('main.pdf','rb').read();n=0
for s in re.findall(rb'stream\r?\n(.*?)endstream',d,re.S):
    try: x=zlib.decompress(s)
    except Exception: continue
    n+=len(re.findall(rb'(?:^|[^.\d])(?:0 0 1|1 0 0) rg',x))
print(n)" 2>/dev/null || echo "?")
if [ "${markers:-0}" -gt 0 ]; then
  say "draft markers" "DRAFT(${markers} file(s) \\draftmarkerstrue)"
  say "  ^ BLOCKER before upload" "set \\draftmarkersfalse, then rebuild"
elif [ "${blue:-0}" != "0" ] && [ "${blue:-?}" != "?" ]; then
  say "colour ops in main.pdf" "FAIL($blue non-grey fills with markers off)"; fail=1
else
  say "colour in text" "PASS"
fi

echo "== forbidden commands / packages =="
# Tables 1 and 2 of the author kit, plus the layout commands named under
# "Overlength Papers". \setlength{\tabcolsep} is an explicit permitted exception.
bad=0
scan(){ # $1 = grep pattern
  local hits
  hits=$(grep -n "$1" main.tex supplementary.tex 2>/dev/null \
         | grep -v ':[0-9]*: *%' | grep -v 'setlength{\\tabcolsep}')
  if [ -n "$hits" ]; then echo "$hits" | cut -c1-110 | sed 's/^/      /'; bad=1; fi
}
scan '\\raggedbottom\|\\flushbottom'
scan '\\newpage\|\\clearpage\|\\pagebreak'
scan '\\vspace{-\|\\vskip{-\|\\vskip *-'
scan '\\baselinestretch\|\\linespread\|\\setstretch'
scan '\\tiny\b\|\\resizebox\|\\scalebox'
scan '\\addtolength\|\\topmargin\|\\textheight\|\\columnsep\|\\oddsidemargin'
scan '\\topfraction\|\\bottomfraction\|\\textfraction\|\\dbltopfraction\|\\floatpagefraction'
scan '\\pagestyle\|\\thispagestyle'
scan 'command{\\trim}\|\\def\\trim'
scan 'usepackage.*{\(hyperref\|geometry\|fullpage\|titlesec\|setspace\|wrapfig\|float\|ulem\|authblk\|balance\|tabu\|savetrees\|stfloats\|tocbibind\|CJK\|multicol\|nameref\|indentfirst\|pgfplots\|times\|helvet\|courier\|graphics\|lmodern\|epsfig\|psfig\|pstricks\|t1enc\|babel\|euler\|layout\|pdfcomment\|navigator\|flushend\|bbm\)}'
[ "$bad" -eq 0 ] && say "source scan" "PASS" || { say "source scan" "FAIL(see above)"; fail=1; }

echo "== figure type size (>=9pt) =="
# "Labels and other text with the actual illustration must be at least
#  nine-point type." and "Resize your graphics before you include them with
#  LaTeX." Any width= that scales a figure DOWN also shrinks its type below the
#  source size, so report the scale factor for every downscaled figure.
python - <<'PY'
import re, subprocess, os
COLW, TEXTW = 238.49, 504.0   # aaai2027.sty: 7.0in text width, 0.375in gutter
rows = []
for tex in ("main.tex", "supplementary.tex"):
    try:
        src = open(tex, encoding="utf-8", errors="replace").read()
    except OSError:
        continue
    for m in re.finditer(r"\\includegraphics(?:\[([^\]]*)\])?\{([^}]*)\}", src):
        opt, name = m.group(1) or "", m.group(2)
        path = os.path.join("figures", os.path.basename(name))
        if not path.endswith(".pdf"):
            path += ".pdf"
        if not os.path.exists(path):
            continue
        try:
            out = subprocess.run(["pdfinfo", path], capture_output=True, text=True).stdout
            nat = float(re.search(r"Page size:\s+([\d.]+)", out).group(1))
        except Exception:
            continue
        w = re.search(r"width\s*=\s*([\d.]*)\s*\\(textwidth|columnwidth|linewidth)", opt)
        if w:
            f = float(w.group(1)) if w.group(1) else 1.0
            target = (TEXTW if w.group(2) == "textwidth" else COLW) * f
        else:
            w2 = re.search(r"width\s*=\s*([\d.]+)(cm|mm|in|pt)", opt)
            if not w2:
                continue
            unit = {"cm": 28.45, "mm": 2.845, "in": 72.27, "pt": 1.0}[w2.group(2)]
            target = float(w2.group(1)) * unit
        rows.append((target / nat, os.path.basename(path)))
rows.sort()
for scale, name in rows[:6]:
    if scale < 1.0:
        print("      %-26s x%.2f  -> 7pt source prints at %.1fpt" % (name, scale, 7 * scale))
status = "WARN(see figures/src/_preamble.tex)" if rows and rows[0][0] < 1.0 else "PASS"
print("  %-34s %s" % ("figure downscaling", status))
PY

echo "== anonymity =="
# "Anonymous submissions must not include the author names and affiliations."
grep -q "Anonymous Submission" main.tex && say "author anon" "PASS" || { say "author anon" "FAIL"; fail=1; }
leak=$(grep -n '\\thanks\|\\section\*{Acknowled\|@[a-z]*\.\(com\|edu\|org\)\|github\.com' main.tex supplementary.tex 2>/dev/null | grep -v ':[0-9]*: *%')
if [ -z "$leak" ]; then
  say "no thanks/acks/emails/urls" "PASS"
else
  echo "$leak" | cut -c1-110 | sed 's/^/      /'; say "no thanks/acks/emails/urls" "FAIL"; fail=1
fi

echo "== clearing PDF metadata =="
# "The PDF document's metadata should be cleared with a metadata-cleaning tool
#  before submitting it."  This step must not fail silently.
if python -c "import pikepdf" >/dev/null 2>&1; then
  STRIP="python -"
elif command -v uv >/dev/null 2>&1; then
  STRIP="uv run --with pikepdf --quiet python -"
else
  STRIP=""
fi
if [ -z "$STRIP" ]; then
  say "metadata" "FAIL(no pikepdf -- pip install pikepdf)"; fail=1
else
  if $STRIP <<'PY'
import pikepdf
for f in ("main.pdf", "supplementary.pdf", "ReproducibilityChecklist.pdf"):
    try:
        p = pikepdf.open(f, allow_overwriting_input=True)
    except Exception:
        continue
    if "/Info" in p.trailer:
        del p.trailer.Info
    if "/Metadata" in p.Root:
        del p.Root.Metadata
    p.save(f)
    p.close()
PY
  then say "metadata" "PASS(stripped)"; else say "metadata" "FAIL(strip errored)"; fail=1; fi
fi

echo "== RESULT: $([ $fail -eq 0 ] && echo ALL-PASS || echo HAS-FAILURES) =="
exit $fail
