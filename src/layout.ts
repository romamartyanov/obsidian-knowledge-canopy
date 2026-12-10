// Balloon tree layout without crossing edges.
//
// Every node fans its children out in a wedge that points away from its own parent. Each
// child's whole subtree is bounded by a disc (centre shifted forward along the child's
// direction, so it hugs the fan instead of circling the child). A child is placed as close as
// possible while its disc stays inside its own angular wedge and clear of the parent.
// Wedges of siblings don't overlap, edges from one node are rays, and the edge back to the
// grandparent lies in the gap outside the fan, so no two edges can cross.

import { TNode, visibleChildren } from "./tree";

export interface LayoutOptions {
  leafPad: number;    // empty space around a leaf (room for its label)
  minLink: number;    // shortest edge
  gap: number;        // clearance between a child's subtree and its parent node
  span: number;       // angle (radians) a non-root node may use for its children
  ringAt: number;     // with this many leaf children, alternate leaves on two rings
}

export const DEFAULTS: LayoutOptions = {
  leafPad: 8, minLink: 30, gap: 14, span: Math.PI * 1.5, ringAt: 16,
};

export function nodeSize(n: TNode): number {
  switch (n.rec.kind) {
    case "home": return 16;
    case "topic": return 11;
    case "hub": return 5 + Math.min(7, Math.log2(1 + n.leaves) * 1.4);
    case "group": return 4.5 + Math.min(4, Math.log2(1 + n.leaves));
    default: return 3.6;
  }
}

interface Slot { node: TNode; theta: number; dist: number; }
interface Bound { cx: number; rho: number; }   // disc centre (cx, 0) in the node's frame, radius

const slots = new WeakMap<TNode, Slot[]>();
const bounds = new WeakMap<TNode, Bound>();

function measure(n: TNode, o: LayoutOptions): void {
  n.size = nodeSize(n);
  const kids = visibleChildren(n);
  if (!kids.length) {
    bounds.set(n, { cx: 0, rho: n.size + o.leafPad });
    slots.set(n, []);
    n.r = 0;
    n.R = n.size + o.leafPad;
    return;
  }
  for (const c of kids) measure(c, o);
  const span = n.parent ? o.span : Math.PI * 2;

  // Big subtrees in the middle of the fan, small ones at the flanks.
  const bySize = [...kids].sort((a, b) => bounds.get(b)!.rho - bounds.get(a)!.rho);
  const ordered: TNode[] = [];
  bySize.forEach((c, i) => (i % 2 ? ordered.push(c) : ordered.unshift(c)));

  const isLeaf = (c: TNode) => !visibleChildren(c).length;
  const leafKids = kids.filter(isLeaf);
  const twoRings = leafKids.length >= o.ringAt;
  // angle share: proportional to the subtree's width; leaves on two rings need less
  const weight = (c: TNode) => {
    const b = bounds.get(c)!;
    return twoRings && isLeaf(c) ? b.rho / 1.8 : b.rho;
  };
  const total = ordered.reduce((s, c) => s + weight(c), 0);
  const thetas = new Map(ordered.map((c) => [c, (span * weight(c)) / total]));
  const halfOf = (c: TNode) => {
    const t = thetas.get(c)!;
    // on two rings a leaf's nearest neighbour on the same ring is two slots away
    return Math.min(twoRings && isLeaf(c) ? t : t / 2, Math.PI / 2);
  };
  // distance of the child node so that its bounding disc fits the wedge and clears the parent
  const distFor = (c: TNode) => {
    const b = bounds.get(c)!, h = halfOf(c);
    let d = Math.max(b.rho - b.cx + n.size + o.gap, n.size + c.size + o.minLink);
    if (h < Math.PI / 2 - 1e-6) d = Math.max(d, b.rho / Math.sin(h) - b.cx);
    return d;
  };

  let leafDist = 0;
  for (const c of leafKids) leafDist = Math.max(leafDist, distFor(c));
  const ring2 = twoRings ? Math.max(...leafKids.map((c) => bounds.get(c)!.rho)) * 2.1 : 0;

  const out: Slot[] = [];
  let a = -span / 2;
  let leafIdx = 0;
  for (const c of ordered) {
    const theta = thetas.get(c)!;
    const dist = isLeaf(c) ? (twoRings && leafIdx++ % 2 ? leafDist + ring2 : leafDist) : distFor(c);
    out.push({ node: c, theta: a + theta / 2, dist });
    a += theta;
  }
  slots.set(n, out);

  // Bounding disc of this subtree in n's frame (n at origin, facing +x).
  const discs: [number, number, number][] = [[0, 0, n.size + o.leafPad]];
  for (const s of out) {
    const b = bounds.get(s.node)!;
    const D = s.dist + b.cx;
    discs.push([D * Math.cos(s.theta), D * Math.sin(s.theta), b.rho]);
  }
  const minX = Math.min(...discs.map(([x, , r]) => x - r));
  const maxX = Math.max(...discs.map(([x, , r]) => x + r));
  const cx = n.parent ? Math.max(0, (minX + maxX) / 2) : 0;
  const rho = Math.max(...discs.map(([x, y, r]) => Math.hypot(x - cx, y) + r));
  bounds.set(n, { cx, rho });
  n.r = leafDist;
  n.R = rho + cx;
}

function place(n: TNode, x: number, y: number, dir: number): void {
  n.x = x;
  n.y = y;
  for (const s of slots.get(n) ?? []) {
    const ang = dir + s.theta;
    place(s.node, x + Math.cos(ang) * s.dist, y + Math.sin(ang) * s.dist, ang);
  }
}

export function layout(root: TNode, o: LayoutOptions = DEFAULTS): void {
  measure(root, o);
  place(root, 0, 0, -Math.PI / 2);
}
