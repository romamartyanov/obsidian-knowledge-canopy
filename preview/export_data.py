"""Write preview/data.js from a vault: one record per page with a parent_note (plus Home)."""
import json, re, sys
from pathlib import Path

vault = Path(sys.argv[1])
recs = []
pages = {p.stem: p for p in vault.rglob("*.md") if not any(x.startswith(".") for x in p.relative_to(vault).parts)}
for stem, p in pages.items():
    text = p.read_text()
    fm = re.match(r"---\n(.*?)\n---", text, re.S)
    fm = fm.group(1) if fm else ""
    par = re.search(r'^parent_note:\s*"?\[\[([^\]|]+)', fm, re.M)
    tags = re.search(r"^tags:\s*\[(.*)\]", fm, re.M)
    tags = [t.strip() for t in tags.group(1).split(",")] if tags else []
    kind = ("home" if stem == "Home" else "topic" if "topic" in tags else "hub" if "hub" in tags
            else "group" if "group" in tags else "note")
    if stem != "Home" and not par:
        continue
    parent = pages.get(par.group(1)) if par else None
    recs.append({"id": str(p.relative_to(vault)), "name": stem,
                 "parent": str(parent.relative_to(vault)) if parent else None, "kind": kind})
Path(__file__).with_name("data.js").write_text("window.KG_DATA = " + json.dumps(recs, ensure_ascii=False) + ";")
print(len(recs), "records")
