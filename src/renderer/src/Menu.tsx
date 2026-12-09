import { type ReactNode, useEffect, useRef, useState } from "react";
import type { AppInfo, Result } from "../../shared/types.ts";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;

export type MenuItem = { label: ReactNode; onClick: () => void; title?: string } | "separator";

/** A button that opens a small menu (fixed-positioned, so scrolling containers do not clip it). */
export function MenuButton(props: { label: ReactNode; items: MenuItem[]; className?: string; title?: string; align?: "left" | "right" }) {
  const [at, setAt] = useState<MenuAt | null>(null);
  return (
    <>
      <button
        className={props.className}
        title={props.title}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt(at ? null : props.align === "right" ? { right: window.innerWidth - r.right, y: r.bottom + 2 } : { x: r.left, y: r.bottom + 2 });
        }}
      >
        {props.label}
      </button>
      {at && <MenuPopup at={at} items={props.items} onClose={() => setAt(null)} />}
    </>
  );
}

/** Where a menu opens: its left (or right) edge and its top, in window pixels. */
export type MenuAt = { x: number; y: number } | { right: number; y: number };

/** A small menu at a point (a MenuButton's, or a right-click's); a click outside it, or on an item, closes it. */
export function MenuPopup(props: { at: MenuAt; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const onClose = useRef(props.onClose);
  onClose.current = props.onClose;
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose.current();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose.current();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, []);
  const { at } = props;
  return (
    <div ref={ref} className="menu" style={"right" in at ? { right: at.right, top: at.y } : { left: at.x, top: at.y }}>
      {props.items.map((item, i) =>
        item === "separator" ? (
          <hr key={i} />
        ) : (
          <button
            key={i}
            title={item.title}
            onClick={() => {
              props.onClose();
              item.onClick();
            }}
          >
            {item.label}
          </button>
        ),
      )}
    </div>
  );
}

let appsCache: Promise<AppInfo[]> | null = null;
export function useApps(): AppInfo[] {
  const [apps, setApps] = useState<AppInfo[]>([]);
  useEffect(() => {
    appsCache ??= api.apps();
    void appsCache.then(setApps);
  }, []);
  return apps;
}

const report = (r: Result<void>) => {
  if (!r.ok) void tell(r.error);
};

/** "Open ▾": the folder in VS Code, Rider, Visual Studio, a terminal or the file manager (what this machine has). */
export function OpenInMenu({ path, only, label = "Open ▾" }: { path: string; only?: AppInfo["id"][]; label?: ReactNode }) {
  const apps = useApps().filter((a) => !only || only.includes(a.id));
  if (!apps.length) return null;
  return (
    <MenuButton
      label={label}
      title={`Open ${path}`}
      align="right"
      items={apps.map((a) => ({ label: a.label, onClick: () => void api.openIn(a.id, path).then(report) }))}
    />
  );
}

const GLYPH: Record<AppInfo["id"], string> = { vscode: "⌨", rider: "R", visualStudio: "VS", terminal: ">_", files: "📁" };

function AppIcon({ app }: { app: AppInfo }) {
  return app.icon ? <img className="app-icon" src={app.icon} alt="" /> : <span className="app-icon glyph">{GLYPH[app.id]}</span>;
}

/**
 * Like Conductor's: the icon of the app you opened last (one click opens the
 * folder there again) and ▾ for the others. The last app is remembered.
 */
export function OpenAppButton({ path, only, what, align = "right" }: { path: string; only?: AppInfo["id"][]; what: string; align?: "left" | "right" }) {
  const apps = useApps().filter((a) => !only || only.includes(a.id));
  const [last, setLast] = useState(() => localStorage.getItem("superconductor-open-app"));
  if (!apps.length) return null;
  const current = apps.find((a) => a.id === last) ?? apps.find((a) => a.id === "vscode") ?? apps[0];
  const open = (a: AppInfo) => {
    localStorage.setItem("superconductor-open-app", a.id);
    setLast(a.id);
    void api.openIn(a.id, path).then(report);
  };
  return (
    <span className="open-app">
      <button className="open-app-main" title={`Open ${what} in ${current.label}`} onClick={() => open(current)}>
        <AppIcon app={current} />
      </button>
      <MenuButton
        className="open-app-more"
        label="▾"
        title={`Open ${what} in…`}
        align={align}
        items={apps.map((a) => ({
          label: (
            <span className="open-app-item">
              <AppIcon app={a} />
              {a.label}
            </span>
          ),
          onClick: () => open(a),
        }))}
      />
    </span>
  );
}
