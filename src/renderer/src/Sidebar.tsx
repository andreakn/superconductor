import { type ReactNode, useState } from "react";
import { ATTENTION_LABEL, ATTENTION_STATES, type AttentionLine, type AttentionState } from "../../shared/attention.ts";
import { byStatus, countIn, type Drop, featureOrder, type Key, move, normalize, parentOf, ROOT, STATUS_KEY, sectionsShown, statusOf, sumIn } from "../../shared/sidebar.ts";
import type { Feature, FeatureStatus, Sidebar } from "../../shared/types.ts";
import { useActivityVersion } from "./activity.ts";
import { askConfirm, askText } from "./Dialog.tsx";
import { type MenuAt, MenuButton, type MenuItem, MenuPopup } from "./Menu.tsx";
import { useOverview } from "./Overview.tsx";
import { useOverviewVersion } from "./overviewCache.ts";

const api = window.superconductor;

/** How the Music tab groups its features: by status (the folders' sections) or by what they want of the user. */
export type SidebarGroup = "status" | "attention";
const COLLAPSED_KEY = "superconductor-attention-collapsed";
const readCollapsed = (): AttentionState[] => {
  try {
    return (JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]") as AttentionState[]).filter((s) => ATTENTION_STATES.includes(s));
  } catch {
    return [];
  }
};
const sectionLabel = (s: FeatureStatus) => (s === "paused" ? "𝄐 Paused" : s === "waiting" ? "Waiting for deploy" : s[0].toUpperCase() + s.slice(1));

/**
 * Features in folders you can open, close, rename and drag around (features too),
 * under one section per status: each section shows the one folder tree with only
 * its status's features in it. Dropping a feature in a section gives it that status.
 * `onMakeMusic`: opens Make music for a feature that goes into the given folder.
 */
export function FeatureTree(props: {
  sidebar: Sidebar;
  /** Every live feature, also those `shown` leaves out: the saved layout is made to fit these, so one missing here would lose its folder. */
  features: Feature[];
  /** The orchestra filter: which of them are listed. */
  shown?: (f: Feature) => boolean;
  renderFeature: (f: Feature) => ReactNode;
  wants?: (f: Feature) => number;
  /** Whether an agent is working in the feature (its row's "Working" dot). */
  working?: (f: Feature) => boolean;
  /** How many programs the feature has running (its row's ▶ mark). */
  programs?: (f: Feature) => number;
  onMakeMusic?: (folderId: string) => void;
  /** Grouped by attention, the features are listed under their state (no folders, no dragging); by status is the default. */
  groupBy?: SidebarGroup;
  onGroupBy?: (g: SidebarGroup) => void;
  /** A feature's state and "waiting for" line (shared/attention.ts), for the attention groups. */
  lineOf?: (f: Feature) => AttentionLine;
}) {
  const sb = normalize(props.sidebar, props.features);
  const byId = new Map(props.features.map((f) => [f.id, f]));
  const listed = props.shown ? props.features.filter(props.shown) : props.features;
  /** What is dragged, and from which section (folders show in several). */
  const [dragging, setDragging] = useState<{ key: Key; section: FeatureStatus } | null>(null);
  /** Where it would land; `section` null = below every section (no status change). */
  const [drop, setDrop] = useState<{ section: FeatureStatus | null; at: Drop } | null>(null);
  /** The folder right-clicked, and where its menu opens. */
  const [context, setContext] = useState<{ id: string; at: MenuAt } | null>(null);
  const save = (next: Sidebar) => void api.saveSidebar(next);

  /** How many features a folder (and its subfolders) holds in a section's view. */
  const count = (view: Sidebar, folder: string): number => countIn(view, folder, () => true);
  /** How many chats in a folder (and its subfolders) want the user, in a section's view. */
  const wantsIn = (view: Sidebar, folder: string): number =>
    sumIn(view, folder, (id) => {
      const f = byId.get(id);
      return f && props.wants ? props.wants(f) : 0;
    });
  /**
   * What runs inside a closed folder or section (its rows are hidden): how many of its
   * features have an agent working, and how many have programs running.
   */
  const liveMarks = (view: Sidebar, folder: string, where: "folder" | "section") => {
    const has = (pred: (f: Feature) => boolean) => countIn(view, folder, (id) => {
      const f = byId.get(id);
      return Boolean(f && pred(f));
    });
    const working = props.working ? has(props.working) : 0;
    const running = props.programs ? has((f) => props.programs!(f) > 0) : 0;
    const features = (n: number) => `${n} feature${n === 1 ? "" : "s"}`;
    const workingTitle = `${features(working)} in this ${where} ${working === 1 ? "has" : "have"} an agent working`;
    return (
      <>
        {working > 0 && (
          <span className="working-ind" title={workingTitle} aria-label={workingTitle}>
            <span className="working-dot" aria-hidden="true" />
            {working}
          </span>
        )}
        {running > 0 && (
          <span className="run-ind" title={`Programs running in ${features(running)} in this ${where}`}>
            ▶ {running}
          </span>
        )}
      </>
    );
  };

  /** Drops what is dragged at `at`; a feature dropped in another status's section takes that status. */
  const place = (at: Drop, section: FeatureStatus | null) => {
    if (dragging) {
      save(move(sb, dragging.key, at));
      const f = dragging.key.startsWith("f:") ? byId.get(dragging.key.slice(2)) : undefined;
      if (f && section && statusOf(f) !== section) void api.setFeatureDetails(f.id, { status: section });
    }
    setDragging(null);
    setDrop(null);
  };
  const hover = (e: React.DragEvent, at: Drop, section: FeatureStatus | null) => {
    e.preventDefault();
    e.stopPropagation();
    if (drop?.section !== section || drop.at.key !== at.key || drop.at.where !== at.where) setDrop({ section, at });
  };

  /** Where in a row the pointer is: top/bottom edge = before/after, a folder's middle = inside. */
  const zone = (e: React.DragEvent, key: Key): Drop => {
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (key.startsWith("d:")) return { key, where: y < 0.25 ? "before" : y > 0.75 ? "after" : "inside" };
    return { key, where: y < 0.5 ? "before" : "after" };
  };
  const dropProps = (key: Key, section: FeatureStatus) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragging || dragging.key === key) return;
      hover(e, zone(e, key), section);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      place(zone(e, key), section);
    },
  });
  const dragProps = (key: Key, section: FeatureStatus) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", key);
      setDragging({ key, section });
    },
    onDragEnd: () => {
      setDragging(null);
      setDrop(null);
    },
  });
  const marker = (key: Key, section: FeatureStatus) =>
    (drop && drop.section === section && drop.at.key === key ? ` drop-${drop.at.where}` : "") +
    (dragging?.key === key && dragging.section === section ? " dragging" : "");

  const renameFolder = async (id: string) => {
    const folder = sb.folders.find((d) => d.id === id)!;
    const name = await askText({ title: "Rename folder", label: "Name", value: folder.name, ok: "Rename" });
    if (name?.trim()) save({ ...sb, folders: sb.folders.map((d) => (d.id === id ? { ...d, name: name.trim() } : d)) });
  };
  const deleteFolder = async (id: string) => {
    const folder = sb.folders.find((d) => d.id === id)!;
    const inside = sb.children[id] ?? [];
    if (inside.length && !(await askConfirm(`Delete the folder "${folder.name}"? What is in it moves up a level.`))) return;
    const parent = parentOf(sb, `d:${id}`) ?? ROOT;
    const children = { ...sb.children };
    const list = [...children[parent]];
    list.splice(list.indexOf(`d:${id}`), 1, ...inside);
    children[parent] = list;
    delete children[id];
    save({ folders: sb.folders.filter((d) => d.id !== id), children, collapsed: sb.collapsed.filter((c) => c !== id) });
  };

  /** A folder's menu, the same from its ⋯ and from a right-click. */
  const folderItems = (id: string): MenuItem[] => [
    ...(props.onMakeMusic ? [{ label: "Make music here…", title: "A new feature, made in this folder", onClick: () => props.onMakeMusic!(id) }, "separator" as const] : []),
    { label: "New folder inside…", onClick: () => void newFolder(id) },
    { label: "Rename…", onClick: () => void renameFolder(id) },
    "separator",
    { label: "Delete folder", onClick: () => void deleteFolder(id) },
  ];

  const renderList = (view: Sidebar, section: FeatureStatus, parent: string, depth: number): ReactNode[] =>
    (view.children[parent] ?? []).map((key) => {
      if (key.startsWith("f:")) {
        const f = byId.get(key.slice(2));
        if (!f) return null;
        return (
          <div key={key} className={`tree-item${marker(key, section)}`} style={{ paddingLeft: depth * 14 }} {...dragProps(key, section)} {...dropProps(key, section)}>
            {props.renderFeature(f)}
          </div>
        );
      }
      const id = key.slice(2);
      const folder = sb.folders.find((d) => d.id === id);
      if (!folder) return null;
      const open = !sb.collapsed.includes(id);
      return (
        <div key={key} className={`tree-folder${marker(key, section)}`}>
          <div
            className="folder-row"
            style={{ paddingLeft: 6 + depth * 14 }}
            {...dragProps(key, section)}
            {...dropProps(key, section)}
            onClick={() => save({ ...sb, collapsed: open ? [...sb.collapsed, id] : sb.collapsed.filter((c) => c !== id) })}
            onDoubleClick={() => void renameFolder(id)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContext({ id, at: { x: e.clientX, y: e.clientY } });
            }}
            title="Click to open or close, double-click to rename, right-click for more, drag to move"
          >
            <span className="twisty">{open ? "▾" : "▸"}</span>
            <span className="folder-name">{folder.name}</span>
            {!open && wantsIn(view, id) > 0 && (
              <span className="wants-ind" title={`${wantsIn(view, id)} chat(s) in this folder want you`}>
                {wantsIn(view, id)}
              </span>
            )}
            {!open && liveMarks(view, id, "folder")}
            <span className="folder-count">{count(view, id) || ""}</span>
            <span onClick={(e) => e.stopPropagation()}>
              <MenuButton
                className="folder-menu"
                label="⋯"
                title="Folder"
                align="right"
                items={folderItems(id)}
              />
            </span>
          </div>
          {open && renderList(view, section, id, depth + 1)}
        </div>
      );
    });

  /** A new folder at the top of `parent`. */
  async function newFolder(parent = ROOT) {
    const name = await askText({ title: "New folder", label: "Name", value: "", ok: "Create" });
    if (!name?.trim()) return;
    const id = crypto.randomUUID().slice(0, 8);
    const children = { ...sb.children, [id]: [], [parent]: [`d:${id}`, ...(sb.children[parent] ?? [])] };
    save({ ...sb, folders: [...sb.folders, { id, name: name.trim() }], children, collapsed: sb.collapsed.filter((c) => c !== parent) });
  }

  const end: Drop = { key: ROOT, where: "end" };
  /** A status's section: its header, then the folder tree with only its features. Dropping on it = its top level, its status. */
  const renderSection = (status: FeatureStatus) => {
    const view = byStatus(sb, props.features, status, props.shown);
    const id = `${STATUS_KEY}${status}`;
    const open = !sb.collapsed.includes(id);
    const n = count(view, ROOT);
    const wanting = wantsIn(view, ROOT);
    const target = drop?.section === status && drop.at.key === ROOT;
    return (
      <div
        key={id}
        className={`status-section sec-${status}${open ? " open" : ""}${target ? " drop-end" : ""}`}
        onDragOver={(e) => dragging && hover(e, end, status)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          place(end, status);
        }}
      >
        <div
          className={`folder-row section-row st-${status}${target ? " drop-target" : ""}`}
          onClick={() => save({ ...sb, collapsed: open ? [...sb.collapsed, id] : sb.collapsed.filter((c) => c !== id) })}
          title={`Features that are ${status}, in their folders. Click to open or close; drop a feature here to make it ${status}`}
        >
          <span className="twisty">{open ? "▾" : "▸"}</span>
          <span className="folder-name">{sectionLabel(status)}</span>
          {!open && wanting > 0 && (
            <span className="wants-ind" title={`${wanting} chat(s) in this section want you`}>
              {wanting}
            </span>
          )}
          {!open && liveMarks(view, ROOT, "section")}
          <span className="folder-count">{n || ""}</span>
        </div>
        {open && renderList(view, status, ROOT, 0)}
      </div>
    );
  };

  const grouped = props.groupBy === "attention" && props.lineOf;
  const groupToggle = props.onGroupBy && (
    <button
      className="link new-folder"
      onClick={() => props.onGroupBy!(grouped ? "status" : "attention")}
      title={grouped ? "Back to the status sections and your folders" : "Group the features by what they want of you: needs you, failing, ready for review, working, done"}
    >
      {grouped ? "Group by status" : "Group by attention"}
    </button>
  );
  if (grouped) {
    return (
      <div className="feature-tree">
        <AttentionGroups features={featureOrder(sb, listed).flatMap((id) => byId.get(id) ?? [])} lineOf={props.lineOf!} renderFeature={props.renderFeature} />
        {groupToggle}
      </div>
    );
  }
  return (
    <div
      className={`feature-tree${drop && drop.section === null ? " drop-end" : ""}`}
      onDragOver={(e) => dragging && hover(e, end, null)}
      onDrop={(e) => {
        e.preventDefault();
        place(end, null);
      }}
    >
      {sectionsShown(listed).map(renderSection)}
      {context && sb.folders.some((d) => d.id === context.id) && (
        <MenuPopup key={`${context.id}@${"x" in context.at ? context.at.x : 0},${context.at.y}`} at={context.at} items={folderItems(context.id)} onClose={() => setContext(null)} />
      )}
      <button className="link new-folder" onClick={() => void newFolder()} title="A folder to group features in; drag features and folders to arrange them">
        + Folder
      </button>
      {groupToggle}
      <MenuButton
        className="folder-menu"
        label="⋯"
        title="More"
        items={[{ label: "Open log file", title: "Opens app.log, where errors that are otherwise swallowed are written", onClick: () => void api.logPath().then((p) => api.openPath(p)) }]}
      />
    </div>
  );
}

/**
 * The features under the state they are in (shared/attention.ts), most urgent first; a group opens and closes. A
 * feature in a closed group still loads its overview, so a PR that failed moves it up without opening the group.
 */
function AttentionGroups(props: { features: Feature[]; lineOf: (f: Feature) => AttentionLine; renderFeature: (f: Feature) => ReactNode }) {
  useActivityVersion();
  useOverviewVersion();
  const [closed, setClosed] = useState<AttentionState[]>(readCollapsed);
  const toggle = (s: AttentionState) => {
    const next = closed.includes(s) ? closed.filter((x) => x !== s) : [...closed, s];
    setClosed(next);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
  };
  const lines = new Map(props.features.map((f) => [f.id, props.lineOf(f)]));
  return (
    <>
      {ATTENTION_STATES.map((state) => {
        const here = props.features.filter((f) => lines.get(f.id)!.state === state);
        if (!here.length) return null;
        const open = !closed.includes(state);
        return (
          <div key={state} className={`status-section attn-section sec-attn-${state}${open ? " open" : ""}`}>
            <div className="folder-row section-row" onClick={() => toggle(state)} title={`${ATTENTION_LABEL[state]}: ${here.length} feature${here.length === 1 ? "" : "s"}. Click to open or close`}>
              <span className="twisty">{open ? "▾" : "▸"}</span>
              <span className="folder-name">{ATTENTION_LABEL[state]}</span>
              <span className="folder-count">{here.length}</span>
            </div>
            {open ? here.map((f) => <div key={f.id} className="tree-item">{props.renderFeature(f)}</div>) : here.map((f) => <OverviewWatch key={f.id} f={f} />)}
          </div>
        );
      })}
    </>
  );
}

/** Keeps a feature's overview loading while its row is not shown. */
function OverviewWatch({ f }: { f: Feature }) {
  useOverview(f);
  return null;
}
