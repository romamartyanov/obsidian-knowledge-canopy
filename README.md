# Knowledge Canopy

An Obsidian plugin that draws a knowledge graph as a **tree canopy**: a balloon layout where every page sits on a ring around its parent, so no two edges ever cross. Obsidian's built-in graph turns into a hairball after a few thousand notes; this view stays readable at 5,000+ pages.

![Knowledge Canopy on a 5,000-page ML knowledge graph](docs/screenshot.png)

## Features

- Balloon (radial) tree layout with no crossing edges, sized by the number of notes in each branch
- One colour per top-level topic, optional glow
- Double-click a node to fold or unfold it; toolbar buttons Fit, Hubs (fold below the hubs) and All (unfold everything)
- Search box: Enter jumps to the first match
- "Show current note in the tree" command
- Click a node to open the note (Cmd/Ctrl-click opens a new tab); drag to pan, scroll to zoom

## How it reads your vault

The tree comes from frontmatter, not from links, so ordinary wikilinks in the text do not tangle it.

```yaml
---
parent_note: "[[Image generation]]"   # the parent page (key is configurable)
tags: [hub]                            # optional: topic | hub | group, otherwise a note
kind: release                          # optional, notes only
---
```

- The root page is `Home` (configurable).
- A page without a parent link (except the root) is not shown.
- Kinds control size and order: `topic` (first ring), `hub`, `group`, then notes.

## Install

Not in the community store yet. Build it and copy it into your vault:

```sh
npm install
./deploy.sh "/path/to/your/vault"     # builds dist/main.js and installs to .obsidian/plugins/knowledge-canopy
```

Then enable **Knowledge Canopy** in Settings → Community plugins, and click the ribbon icon or run the command "Knowledge Canopy: Open tree".

## Settings

| Setting | Default | Meaning |
|---|---|---|
| Root note | `Home` | Basename of the root page |
| Parent property | `parent_note` | Frontmatter key that holds the parent link |
| Glow | on | Soft glow on nodes and edges |
| Fold on open | 0 | Fold nodes at this depth and deeper when the view opens (0 = show everything, 3 = topics and hubs only) |

## Development

```sh
npm run build     # bundle src/main.ts to dist/main.js
npm run check     # type-check
```

`preview/` renders the same layout in a browser without Obsidian, which helps when tuning the layout:

```sh
python3 preview/export_data.py "/path/to/vault"   # writes preview/data.js
npm run preview                                   # bundles preview/preview.ts
preview/shot.sh full ""                           # headless Chrome screenshot, prints the edge-crossing count
```

## License

MIT
