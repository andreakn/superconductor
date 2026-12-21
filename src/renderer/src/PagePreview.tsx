// A repo's Preview tab: the page of a program running in its Run tab, shown inside
// the window in a <webview>. Main guards it (will-attach-webview, src/main/index.ts):
// no preload or Node, the "preview" partition, and only pages on this machine (or on sites allowed for agents).
import { useEffect, useRef, useState } from "react";
import { isLocalPage } from "../../shared/pageurls.ts";

/** What the tab uses of Electron's <webview> element. */
type WebviewEl = HTMLElement & { reload(): void; goBack(): void; canGoBack(): boolean; getURL(): string };

export function PagePreview(props: { url: string; label: string }) {
  const ref = useRef<WebviewEl | null>(null);
  const [url, setUrl] = useState(props.url);
  const [canBack, setCanBack] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const moved = () => {
      setUrl(el.getURL());
      setCanBack(el.canGoBack());
    };
    const loading = () => setFailed(null);
    const fail = (e: Event) => {
      const d = e as Event & { errorCode: number; errorDescription: string; isMainFrame: boolean; validatedURL: string };
      // -3 is an aborted load (a new one started, or a navigation off this machine stopped): not worth a banner.
      if (!d.isMainFrame || d.errorCode === -3) return;
      // The preview session loads only pages on this machine and sites allowed for agents (main's guardPreviewSession).
      setFailed(
        !isLocalPage(d.validatedURL)
          ? `only pages on this machine, and sites agents were allowed to open, are shown here (${d.validatedURL})`
          : `${d.errorDescription || `error ${d.errorCode}`} (${d.validatedURL})`,
      );
    };
    el.addEventListener("did-navigate", moved);
    el.addEventListener("did-navigate-in-page", moved);
    el.addEventListener("did-start-loading", loading);
    el.addEventListener("did-fail-load", fail);
    return () => {
      el.removeEventListener("did-navigate", moved);
      el.removeEventListener("did-navigate-in-page", moved);
      el.removeEventListener("did-start-loading", loading);
      el.removeEventListener("did-fail-load", fail);
    };
  }, []);

  return (
    <div className="page-preview">
      <div className="page-preview-bar">
        <button className="small-btn" title="Back" disabled={!canBack} onClick={() => ref.current?.goBack()}>
          ←
        </button>
        <button className="small-btn" title="Reload" onClick={() => ref.current?.reload()}>
          ⟳
        </button>
        <span className="page-preview-url" title={`${props.label}: ${url}`}>
          {url}
        </span>
      </div>
      {failed && <div className="page-preview-error">Could not load the page: {failed}</div>}
      <webview ref={ref as React.Ref<HTMLElement>} src={props.url} partition="preview" className="page-preview-view" />
    </div>
  );
}
