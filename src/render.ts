// Canvas renderer + interaction for the tree. No Obsidian imports, so the preview page can
// use it too.

import { DEFAULTS, layout } from "./layout";
import { mix, TNode, visibleChildren, walkVisible } from "./tree";

export interface WidgetOptions {
  glow: boolean;
  background: string;
  labelColor: string;
  onOpen?: (n: TNode, newTab: boolean) => void;
}

export class TreeWidget {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private root: TNode;
  private nodes: TNode[] = [];
  private cam = { x: 0, y: 0, k: 1 };
  private hover: TNode | null = null;
  private lit = new Set<TNode>();          // hover path + subtree
  private matches = new Set<TNode>();      // search hits
  private sprites = new Map<string, HTMLCanvasElement>();
  private dpr = 1;
  private raf = 0;
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;

  constructor(private host: HTMLElement, root: TNode, private opts: WidgetOptions) {
    this.canvas = document.createElement("canvas");
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.display = "block";
    this.canvas.style.cursor = "grab";
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d")!;
    this.root = root;
    this.relayout();
    this.fit();
    this.bind();
  }

  setRoot(root: TNode) {
    // keep folded hubs folded across vault updates
    const folded = new Set(this.nodes.filter((n) => n.collapsed).map((n) => n.rec.id));
    for (const n of walkVisible(root)) if (folded.has(n.rec.id)) n.collapsed = true;
    this.root = root;
    this.relayout();
    this.redraw();
  }

  relayout() {
    layout(this.root, DEFAULTS);
    this.nodes = [...walkVisible(this.root)];
  }

  // ---------------------------------------------------------------- camera
  resize() {
    this.dpr = window.devicePixelRatio || 1;
    const { width, height } = this.host.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(height * this.dpr));
    this.redraw();
  }

  fit(target: TNode = this.root, pad = 40) {
    const { width, height } = this.host.getBoundingClientRect();
    const sub = [...walkVisible(target)];
    const xs = sub.map((n) => n.x), ys = sub.map((n) => n.y);
    const minX = Math.min(...xs) - 60, maxX = Math.max(...xs) + 160;
    const minY = Math.min(...ys) - 60, maxY = Math.max(...ys) + 60;
    const k = Math.min((width - pad * 2) / (maxX - minX || 1), (height - pad * 2) / (maxY - minY || 1), 2.5);
    this.cam = { k, x: width / 2 - ((minX + maxX) / 2) * k, y: height / 2 - ((minY + maxY) / 2) * k };
    this.resize();
  }

  private toWorld(px: number, py: number) {
    return { x: (px - this.cam.x) / this.cam.k, y: (py - this.cam.y) / this.cam.k };
  }

  private hit(px: number, py: number): TNode | null {
    const w = this.toWorld(px, py);
    let best: TNode | null = null, bestD = Infinity;
    for (const n of this.nodes) {
      const d = Math.hypot(n.x - w.x, n.y - w.y);
      const reach = n.size + 6 / this.cam.k;
      if (d < reach && d < bestD) { best = n; bestD = d; }
    }
    return best;
  }

  // ---------------------------------------------------------------- events
  private bind() {
    const c = this.canvas;
    const pos = (e: MouseEvent) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = pos(e);
      const k = Math.min(8, Math.max(0.02, this.cam.k * Math.exp(-e.deltaY * 0.0015)));
      this.cam.x = p.x - ((p.x - this.cam.x) * k) / this.cam.k;
      this.cam.y = p.y - ((p.y - this.cam.y) * k) / this.cam.k;
      this.cam.k = k;
      this.redraw();
    }, { passive: false });
    c.addEventListener("mousedown", (e) => {
      const p = pos(e);
      this.drag = { x: p.x, y: p.y, cx: this.cam.x, cy: this.cam.y, moved: false };
      c.style.cursor = "grabbing";
    });
    window.addEventListener("mouseup", () => {
      this.drag = null;
      c.style.cursor = "grab";
    });
    c.addEventListener("mousemove", (e) => {
      const p = pos(e);
      if (this.drag) {
        if (Math.abs(p.x - this.drag.x) + Math.abs(p.y - this.drag.y) > 3) this.drag.moved = true;
        this.cam.x = this.drag.cx + p.x - this.drag.x;
        this.cam.y = this.drag.cy + p.y - this.drag.y;
        this.redraw();
        return;
      }
      const h = this.hit(p.x, p.y);
      if (h !== this.hover) {
        this.hover = h;
        this.lit = new Set();
        if (h) {
          for (let a: TNode | null = h; a; a = a.parent) this.lit.add(a);
          for (const d of walkVisible(h)) this.lit.add(d);
        }
        c.style.cursor = h ? "pointer" : "grab";
        this.redraw();
      }
    });
    c.addEventListener("click", (e) => {
      if (this.drag?.moved) return;
      const p = pos(e);
      const h = this.hit(p.x, p.y);
      if (h && this.opts.onOpen) this.opts.onOpen(h, e.metaKey || e.ctrlKey);
    });
    c.addEventListener("dblclick", (e) => {
      const p = pos(e);
      const h = this.hit(p.x, p.y);
      if (h && h.children.length) this.toggle(h);
    });
  }

  toggle(n: TNode) {
    const before = { x: n.x, y: n.y };
    n.collapsed = !n.collapsed;
    this.relayout();
    // keep the toggled node where it was on screen
    this.cam.x += (before.x - n.x) * this.cam.k;
    this.cam.y += (before.y - n.y) * this.cam.k;
    this.redraw();
  }

  setAllCollapsed(depth: number | null) {
    const all = (n: TNode): TNode[] => [n, ...n.children.flatMap(all)];
    for (const n of all(this.root)) n.collapsed = depth !== null && n.depth >= depth && n.children.length > 0;
    this.relayout();
    this.fit();
  }

  search(q: string): number {
    this.matches.clear();
    const s = q.trim().toLowerCase();
    if (s) {
      const all = (n: TNode): TNode[] => [n, ...n.children.flatMap(all)];
      for (const n of all(this.root)) {
        if (n.rec.name.toLowerCase().includes(s)) {
          this.matches.add(n);
          for (let a = n.parent; a; a = a.parent) a.collapsed = false; // reveal it
        }
      }
      this.relayout();
    }
    this.redraw();
    return this.matches.size;
  }

  focusFirstMatch() {
    const first = [...this.matches][0];
    if (first) this.fit(first.parent ?? first);
  }

  // ---------------------------------------------------------------- drawing
  redraw() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }

  private glowSprite(color: string): HTMLCanvasElement {
    let s = this.sprites.get(color);
    if (s) return s;
    s = document.createElement("canvas");
    s.width = s.height = 64;
    const g = s.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, color + "66");
    grad.addColorStop(0.35, color + "22");
    grad.addColorStop(1, color + "00");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    this.sprites.set(color, s);
    return s;
  }

  private draw() {
    const { ctx, cam } = this;
    const W = this.canvas.width, H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.opts.background;
    ctx.fillRect(0, 0, W, H);
    ctx.setTransform(this.dpr * cam.k, 0, 0, this.dpr * cam.k, this.dpr * cam.x, this.dpr * cam.y);

    const view = this.toWorld(0, 0), view2 = this.toWorld(W / this.dpr, H / this.dpr);
    const inView = (n: TNode, m: number) =>
      n.x > view.x - m && n.x < view2.x + m && n.y > view.y - m && n.y < view2.y + m;
    const dimAll = this.lit.size > 0 || this.matches.size > 0;
    const alphaOf = (n: TNode) =>
      !dimAll ? 1 : this.lit.has(n) || this.matches.has(n) ? 1 : 0.18;

    // glow (additive)
    if (this.opts.glow) {
      ctx.globalCompositeOperation = "lighter";
      for (const n of this.nodes) {
        const rad = n.size * (n.rec.kind === "note" ? 4 : 6);
        if (!inView(n, rad)) continue;
        ctx.globalAlpha = alphaOf(n) * (n.rec.kind === "note" ? 0.55 : 0.9);
        ctx.drawImage(this.glowSprite(n.color), n.x - rad, n.y - rad, rad * 2, rad * 2);
      }
      ctx.globalCompositeOperation = "source-over";
    }

    // edges
    ctx.lineCap = "round";
    for (const n of this.nodes) {
      for (const c of visibleChildren(n)) {
        if (!inView(c, c.R) && !inView(n, n.R)) continue;
        ctx.globalAlpha = Math.min(alphaOf(n), alphaOf(c)) * 0.55;
        ctx.strokeStyle = c.color;
        // roughly constant on screen, thicker towards big subtrees
        ctx.lineWidth = Math.max(0.6, Math.min(3, 0.5 + Math.log2(1 + c.leaves) * 0.45)) * (0.7 + 0.3 * Math.min(cam.k, 2)) / cam.k;
        ctx.beginPath();
        ctx.moveTo(n.x, n.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      }
    }

    // nodes
    for (const n of this.nodes) {
      if (!inView(n, n.size + 2)) continue;
      ctx.globalAlpha = alphaOf(n);
      ctx.fillStyle = n.color;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.size, 0, Math.PI * 2);
      ctx.fill();
      if (n.collapsed && n.children.length) {
        ctx.strokeStyle = mix(n.color, "#ffffff", 0.5);
        ctx.lineWidth = 1.5 / cam.k;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.size + 3 / cam.k, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (this.matches.has(n)) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2 / cam.k;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.size + 5 / cam.k, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    this.drawLabels(inView, alphaOf);
    ctx.globalAlpha = 1;
  }

  // Labels in screen space, highest-priority first; a label is skipped if it would overlap.
  private drawLabels(inView: (n: TNode, m: number) => boolean, alphaOf: (n: TNode) => number) {
    const { ctx, cam } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const prio = (n: TNode) =>
      (this.hover === n ? -10 : 0) + (this.matches.has(n) ? -5 : 0) +
      ({ home: 0, topic: 1, hub: 2, group: 3, note: 4 } as const)[n.rec.kind];
    const cands = this.nodes
      .filter((n) => inView(n, 200))
      .filter((n) => {
        if (this.hover === n || this.matches.has(n) || (this.lit.size && this.lit.has(n))) return true;
        const px = n.size * cam.k;
        if (n.rec.kind === "note") return cam.k > 0.85;
        if (n.rec.kind === "group") return cam.k > 0.45;
        return px > 2.5 || n.depth <= 2;
      })
      .sort((a, b) => prio(a) - prio(b) || b.leaves - a.leaves);
    const boxes: number[][] = [];
    for (const n of cands) {
      const big = n.rec.kind === "home" || n.rec.kind === "topic";
      const fs = big ? 15 : n.rec.kind === "note" ? 11.5 : 13;
      ctx.font = `${big || n.rec.kind === "hub" ? "600 " : ""}${fs}px var(--font-interface, -apple-system, Segoe UI, sans-serif)`;
      const text = n.rec.name.length > 48 ? n.rec.name.slice(0, 46) + "…" : n.rec.name;
      const w = ctx.measureText(text).width;
      const sx = n.x * cam.k + cam.x + n.size * cam.k + 5;
      const sy = n.y * cam.k + cam.y + fs * 0.35;
      const box = [sx - 2, sy - fs, sx + w + 2, sy + 4];
      const free = this.hover === n || !boxes.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
      if (!free) continue;
      boxes.push(box);
      ctx.globalAlpha = alphaOf(n);
      ctx.lineWidth = 3;
      ctx.strokeStyle = this.opts.background;
      ctx.strokeText(text, sx, sy);
      ctx.fillStyle = n.rec.kind === "note" ? this.opts.labelColor : mix(n.color, "#ffffff", 0.55);
      ctx.fillText(text, sx, sy);
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.canvas.remove();
  }
}
