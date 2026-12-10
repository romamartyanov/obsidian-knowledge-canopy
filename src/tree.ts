// Tree model shared by the Obsidian view and the browser preview.

export type Kind = "home" | "topic" | "hub" | "group" | "note";

export interface Rec {
  id: string;            // file path
  name: string;          // basename, shown as label
  parent: string | null; // id of the parent page
  kind: Kind;
  noteKind?: string;     // release, tutorial, ... (notes only)
}

export interface TNode {
  rec: Rec;
  parent: TNode | null;
  children: TNode[];
  depth: number;
  leaves: number;        // notes in the subtree
  topic: TNode | null;   // the topic branch it belongs to
  color: string;
  collapsed: boolean;
  // layout
  size: number;          // drawn radius
  r: number;             // distance from this node to its children
  R: number;             // radius of the disc holding the whole subtree
  x: number;
  y: number;
}

const KIND_ORDER: Record<Kind, number> = { home: 0, topic: 1, hub: 2, group: 3, note: 4 };

export function buildTree(recs: Rec[], rootName = "Home"): TNode | null {
  const nodes = new Map<string, TNode>();
  for (const rec of recs) {
    nodes.set(rec.id, {
      rec, parent: null, children: [], depth: 0, leaves: 0, topic: null, color: "#ccc",
      collapsed: false, size: 4, r: 0, R: 0, x: 0, y: 0,
    });
  }
  let root: TNode | null = null;
  for (const n of nodes.values()) {
    if (n.rec.kind === "home" || n.rec.name === rootName) root = root ?? n;
  }
  if (!root) return null;
  for (const n of nodes.values()) {
    if (n === root || !n.rec.parent) continue;
    const p = nodes.get(n.rec.parent);
    if (p && p !== n) {
      n.parent = p;
      p.children.push(n);
    }
  }
  // break cycles and drop nodes not reachable from the root
  const seen = new Set<TNode>();
  const walk = (n: TNode, depth: number, topic: TNode | null) => {
    seen.add(n);
    n.depth = depth;
    n.topic = depth === 1 ? n : topic;
    n.children = n.children.filter((c) => !seen.has(c));
    n.children.sort((a, b) => KIND_ORDER[a.rec.kind] - KIND_ORDER[b.rec.kind]
      || a.rec.name.localeCompare(b.rec.name));
    for (const c of n.children) walk(c, depth + 1, n.topic);
    n.leaves = n.rec.kind === "note" ? 1 : n.children.reduce((s, c) => s + c.leaves, 0);
  };
  walk(root, 0, null);
  assignColors(root);
  return root;
}

// One hue per topic branch; notes lighter than their hub, groups a bit muted.
const PALETTE = ["#ff4d8d", "#40a9ff", "#ffb340", "#5ee07a", "#b37feb", "#36d7d0",
                 "#ff7a45", "#f7e05a", "#9fd36b", "#ff85c0", "#69b1ff", "#d3adf7"];

export function mix(hex: string, other: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex), b = p(other);
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

function assignColors(root: TNode) {
  root.color = "#f5f5f5";
  const topics = [...root.children].sort((a, b) => b.leaves - a.leaves);
  topics.forEach((t, i) => (t.color = PALETTE[i % PALETTE.length]));
  const paint = (n: TNode) => {
    for (const c of n.children) {
      const base = c.topic?.color ?? "#cccccc";
      c.color = c.rec.kind === "note" ? mix(base, "#ffffff", 0.35)
        : c.rec.kind === "group" ? mix(base, "#808080", 0.35)
        : c.rec.kind === "topic" ? base : mix(base, "#ffffff", Math.min(0.25, 0.06 * (c.depth - 1)));
      paint(c);
    }
  };
  paint(root);
}

export function visibleChildren(n: TNode): TNode[] {
  return n.collapsed ? [] : n.children;
}

export function* walkVisible(n: TNode): Generator<TNode> {
  yield n;
  for (const c of visibleChildren(n)) yield* walkVisible(c);
}
