// Browser preview: renders the vault's tree with the same code as the plugin.
import { TreeWidget } from "../src/render";
import { buildTree, Rec, TNode, walkVisible } from "../src/tree";

declare global { interface Window { KG_DATA: Rec[]; KG_RESULT: string } }

const crossed: string[] = [];
function crossings(root: TNode): number {
  const edges: [TNode, TNode][] = [];
  for (const n of walkVisible(root)) for (const c of n.collapsed ? [] : n.children) edges.push([n, c]);
  // orientation with a tolerance: near-collinear points (a chain of single children) are not a crossing
  const ccw = (a: TNode, b: TNode, c: TNode) => {
    const v = (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
    const scale = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - a.x, c.y - a.y);
    return Math.abs(v) < 1e-9 * scale + 1e-6 ? 0 : v;
  };
  let k = 0;
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++) {
      const [a, b] = edges[i], [c, d] = edges[j];
      if (a === c || a === d || b === c || b === d) continue;
      if (Math.sign(ccw(a, b, c)) * Math.sign(ccw(a, b, d)) < 0 && Math.sign(ccw(c, d, a)) * Math.sign(ccw(c, d, b)) < 0) {
        k++;
        if (k <= 3) crossed.push(`${a.rec.name} → ${b.rec.name}  X  ${c.rec.name} → ${d.rec.name}`);
      }
    }
  return k;
}

const root = buildTree(window.KG_DATA)!;
const host = document.getElementById("stage")!;
const params = new URLSearchParams(location.search);
const w = new TreeWidget(host, root, { glow: true, background: "#1e1e1e", labelColor: "#b8b8b8" });
if (params.get("fold")) w.setAllCollapsed(Number(params.get("fold")));
const focus = params.get("focus");
if (focus) { w.search(focus); w.focusFirstMatch(); w.search(""); }
window.KG_RESULT = `nodes=${[...walkVisible(root)].length} crossings=${crossings(root)} ${crossed.join(' | ')}`;
document.title = window.KG_RESULT;
