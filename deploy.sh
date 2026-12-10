#!/bin/sh
# Build the plugin and install it into an Obsidian vault.
# usage: ./deploy.sh "/path/to/vault"     (or set OBSIDIAN_VAULT)
set -e
cd "$(dirname "$0")"
VAULT="${1:-$OBSIDIAN_VAULT}"
[ -n "$VAULT" ] || { echo "usage: ./deploy.sh /path/to/vault  (or set OBSIDIAN_VAULT)"; exit 1; }
[ -d "$VAULT/.obsidian" ] || { echo "No Obsidian vault at '$VAULT'"; exit 1; }
npm run -s build
ID=knowledge-canopy
DEST="$VAULT/.obsidian/plugins/$ID"
mkdir -p "$DEST"
cp dist/main.js manifest.json styles.css "$DEST/"
python3 - "$VAULT/.obsidian/community-plugins.json" "$ID" <<'PY'
import json, sys, os
p, pid = sys.argv[1], sys.argv[2]
ids = json.load(open(p)) if os.path.exists(p) else []
if pid not in ids:
    ids.append(pid)
json.dump(ids, open(p, "w"), indent=2)
PY
echo "Installed Knowledge Canopy into $DEST (reload Obsidian or toggle the plugin)"
