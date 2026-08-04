# -*- coding: utf-8 -*-
"""Assemble web/index.html: one self-contained file, no external requests.

Inputs:  src/template.html, src/sections.html, src/app.js and the three data
         JSON files produced by the extraction scripts (see src/README.md).
Output:  web/index.html
"""
import json, os, sys, re

HERE = os.path.dirname(os.path.abspath(__file__))
# The published page lives in web/, kept out of the paper's root directory.
OUT = os.path.join(HERE, "..", "index.html")
DATA_DIR = os.environ.get("SP_DATA_DIR", os.path.join(HERE, "data"))

def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()

def load_json(name):
    p = os.path.join(DATA_DIR, name)
    if not os.path.isfile(p):
        sys.exit(f"missing data file: {p}\n"
                 f"set SP_DATA_DIR or copy the extracted JSON into {DATA_DIR}")
    obj = json.load(open(p, encoding="utf-8"))
    # </script> inside a JSON string would close the block early
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

html = read(os.path.join(HERE, "template.html"))
html = html.replace("<!--__SECTIONS__-->", read(os.path.join(HERE, "sections.html")))
html = html.replace("/*__DATA_STATIC__*/", load_json("data_static.json"))
html = html.replace("/*__DATA_GENS__*/", load_json("data_gens.json"))
html = html.replace("/*__DATA_SAFETY__*/", load_json("data_safety.json"))
html = html.replace("/*__DATA_TRAIN__*/", load_json("data_train.json"))
html = html.replace("/*__JS__*/", read(os.path.join(HERE, "app.js")))

for marker in ("__SECTIONS__", "__DATA_STATIC__", "__DATA_GENS__", "__DATA_SAFETY__",
               "__DATA_TRAIN__", "__JS__"):
    if marker in html:
        sys.exit(f"marker {marker} was not substituted")

# nothing may reach out to the network
bad = re.findall(r'(?:src|href)\s*=\s*["\'](https?:|//)', html)
if bad:
    sys.exit(f"external reference found: {bad[:3]}")

with open(OUT, "w", encoding="utf-8") as f:
    f.write(html)
print(f"wrote {os.path.abspath(OUT)}  ({os.path.getsize(OUT)/1024:.0f} KB)")
