// First: in a browser (Offstage's layouts) it installs window.superconductor, which every module reads as it loads.
import "./webapi.ts";
import type { ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary, listenForErrors } from "./ErrorBoundary.tsx";
import "./commands.ts";
import { LAYOUT_KEY, layoutAt, layoutChoice } from "./layout.ts";
import { applyColorScheme, applyPsychedelic, applyTheme, getColorScheme, getTheme, psychedelicOn } from "./prefs.ts";
import "./styles.css";

applyTheme(getTheme());
applyColorScheme(getColorScheme());
// Offstage changed the look: saved and worn here, as Settings → Look does (the echo back to main changes nothing).
window.superconductor.onLook((l) => {
  applyColorScheme(l.scheme);
  applyTheme(l.theme);
});
listenForErrors();

/** The shell: the window's (App) or, under phone/, Offstage's phone layout. Each is loaded only where it is shown. */
async function shell(): Promise<ComponentType | null> {
  if (!window.superconductor.browser || layoutAt(location.pathname) === "desk") {
    applyPsychedelic(psychedelicOn());
    return (await import("./App.tsx")).App;
  }
  try {
    const { go, forget } = layoutChoice(localStorage.getItem(LAYOUT_KEY), location.search, location.hash);
    if (forget) localStorage.removeItem(LAYOUT_KEY);
    if (go) {
      location.replace(go);
      return null;
    }
  } catch {
    // Nothing kept on this device (a private window): the phone layout.
  }
  const [{ PhoneApp }, { startNav }] = await Promise.all([import("./phone/PhoneApp.tsx"), import("./phone/phoneNav.ts")]);
  startNav();
  return PhoneApp;
}
void shell().then((Shell) => {
  if (!Shell) return;
  createRoot(document.getElementById("root")!).render(
    <ErrorBoundary>
      <Shell />
    </ErrorBoundary>,
  );
});
