import { App, debounce, ItemView, Plugin, PluginSettingTab, Setting, TFile, WorkspaceLeaf } from "obsidian";
import { TreeWidget } from "./render";
import { buildTree, Kind, Rec, TNode } from "./tree";

const VIEW = "knowledge-canopy-view";

interface Settings {
  rootNote: string;       // basename of the root page
  parentKey: string;      // frontmatter key with the parent link
  glow: boolean;
  foldDepth: number;      // fold hubs deeper than this when the view opens (0 = nothing folded)
}

const DEFAULTS: Settings = { rootNote: "Home", parentKey: "parent_note", glow: true, foldDepth: 0 };

function kindOf(tags: unknown, name: string, root: string): Kind {
  if (name === root) return "home";
  const list = Array.isArray(tags) ? tags.map(String) : typeof tags === "string" ? tags.split(/[,\s]+/) : [];
  if (list.includes("topic")) return "topic";
  if (list.includes("hub")) return "hub";
  if (list.includes("group")) return "group";
  return "note";
}

class TreeView extends ItemView {
  private widget: TreeWidget | null = null;
  private stage!: HTMLElement;
  private status!: HTMLElement;

  constructor(leaf: WorkspaceLeaf, private plugin: KnowledgeCanopyPlugin) {
    super(leaf);
  }

  getViewType() { return VIEW; }
  getDisplayText() { return "Knowledge Canopy"; }
  getIcon() { return "git-fork"; }

  records(): Rec[] {
    const { app } = this;
    const s = this.plugin.settings;
    const recs: Rec[] = [];
    for (const f of app.vault.getMarkdownFiles()) {
      const fm = app.metadataCache.getFileCache(f)?.frontmatter;
      const isRoot = f.basename === s.rootNote;
      if (!fm && !isRoot) continue;
      const raw = fm?.[s.parentKey];
      let parent: string | null = null;
      if (typeof raw === "string" && raw.trim()) {
        const link = raw.replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();
        parent = app.metadataCache.getFirstLinkpathDest(link, f.path)?.path ?? null;
      }
      if (!parent && !isRoot) continue;
      recs.push({ id: f.path, name: f.basename, parent, kind: kindOf(fm?.tags, f.basename, s.rootNote),
                  noteKind: typeof fm?.kind === "string" ? fm.kind : undefined });
    }
    return recs;
  }

  async onOpen() {
    const el = this.contentEl;
    el.empty();
    el.addClass("knowledge-canopy-container");
    const bar = el.createDiv({ cls: "knowledge-canopy-bar" });
    const input = bar.createEl("input", { type: "search", placeholder: "Search notes…", cls: "knowledge-canopy-search" });
    const btn = (label: string, title: string, fn: () => void) => {
      const b = bar.createEl("button", { text: label, cls: "knowledge-canopy-btn" });
      b.title = title;
      b.onclick = fn;
    };
    btn("Fit", "Fit the whole tree", () => this.widget?.fit());
    btn("Hubs", "Fold everything below the hubs", () => this.widget?.setAllCollapsed(3));
    btn("All", "Unfold everything", () => this.widget?.setAllCollapsed(null));
    this.status = bar.createSpan({ cls: "knowledge-canopy-status" });
    this.stage = el.createDiv({ cls: "knowledge-canopy-stage" });

    input.addEventListener("input", () => {
      const n = this.widget?.search(input.value) ?? 0;
      this.status.setText(input.value ? `${n} match${n === 1 ? "" : "es"}` : "");
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this.widget?.focusFirstMatch();
    });

    this.build();
    const ro = new ResizeObserver(() => this.widget?.resize());
    ro.observe(this.stage);
    this.register(() => ro.disconnect());
    this.registerEvent(this.app.metadataCache.on("resolved", this.plugin.refresh));
  }

  build() {
    const root = buildTree(this.records(), this.plugin.settings.rootNote);
    if (!root) {
      this.stage.empty();
      this.stage.createDiv({ cls: "knowledge-canopy-empty",
        text: `No "${this.plugin.settings.rootNote}" note with children found (frontmatter key "${this.plugin.settings.parentKey}").` });
      return;
    }
    const css = getComputedStyle(document.body);
    const opts = {
      glow: this.plugin.settings.glow,
      background: css.getPropertyValue("--background-primary").trim() || "#1e1e1e",
      labelColor: css.getPropertyValue("--text-muted").trim() || "#b8b8b8",
      onOpen: (n: TNode, newTab: boolean) => {
        const f = this.app.vault.getAbstractFileByPath(n.rec.id);
        if (f instanceof TFile) this.app.workspace.getLeaf(newTab ? "tab" : false).openFile(f);
      },
    };
    if (this.widget) {
      this.widget.setRoot(root);
    } else {
      this.stage.empty();
      this.widget = new TreeWidget(this.stage, root, opts);
      if (this.plugin.settings.foldDepth > 0) this.widget.setAllCollapsed(this.plugin.settings.foldDepth);
    }
    const notes = this.records().filter((r) => r.kind === "note").length;
    this.status.setText(`${notes} notes`);
  }

  focusOn(path: string) {
    this.widget?.search("");
    const name = path.split("/").pop()?.replace(/\.md$/, "") ?? "";
    if (this.widget && name) {
      this.widget.search(name);
      this.widget.focusFirstMatch();
    }
  }

  async onClose() {
    this.widget?.destroy();
    this.widget = null;
  }
}

export default class KnowledgeCanopyPlugin extends Plugin {
  settings: Settings = { ...DEFAULTS };
  refresh = debounce(() => {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) (leaf.view as TreeView).build();
  }, 1500, true);

  async onload() {
    this.settings = { ...DEFAULTS, ...(await this.loadData()) };
    this.registerView(VIEW, (leaf) => new TreeView(leaf, this));
    this.addRibbonIcon("git-fork", "Open Knowledge Canopy", () => this.open());
    this.addCommand({ id: "open", name: "Open tree", callback: () => this.open() });
    this.addCommand({
      id: "reveal", name: "Show current note in the tree",
      checkCallback: (checking) => {
        const f = this.app.workspace.getActiveFile();
        if (!f) return false;
        if (!checking) this.open().then((v) => v?.focusOn(f.path));
        return true;
      },
    });
    this.addSettingTab(new KgTreeSettings(this.app, this));
  }

  async open(): Promise<TreeView | null> {
    let leaf = this.app.workspace.getLeavesOfType(VIEW)[0];
    if (!leaf) {
      leaf = this.app.workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW, active: true });
    }
    this.app.workspace.revealLeaf(leaf);
    return leaf.view instanceof TreeView ? leaf.view : null;
  }

  async save() {
    await this.saveData(this.settings);
    this.refresh();
  }
}

class KgTreeSettings extends PluginSettingTab {
  constructor(app: App, private plugin: KnowledgeCanopyPlugin) {
    super(app, plugin);
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings;
    new Setting(containerEl).setName("Root note").setDesc("The page at the centre of the tree.")
      .addText((t) => t.setValue(s.rootNote).onChange(async (v) => { s.rootNote = v.trim() || "Home"; await this.plugin.save(); }));
    new Setting(containerEl).setName("Parent property").setDesc("Frontmatter key holding the parent link, e.g. parent_note: \"[[Hub]]\".")
      .addText((t) => t.setValue(s.parentKey).onChange(async (v) => { s.parentKey = v.trim() || "parent_note"; await this.plugin.save(); }));
    new Setting(containerEl).setName("Glow").setDesc("Soft glow around nodes.")
      .addToggle((t) => t.setValue(s.glow).onChange(async (v) => { s.glow = v; await this.plugin.save(); }));
    new Setting(containerEl).setName("Fold on open").setDesc("Fold nodes at this depth and deeper when the view opens (0 = show everything; 3 = topics and hubs only).")
      .addSlider((sl) => sl.setLimits(0, 6, 1).setValue(s.foldDepth).setDynamicTooltip()
        .onChange(async (v) => { s.foldDepth = v; await this.plugin.save(); }));
  }
}
