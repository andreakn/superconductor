// First: in a browser (Offstage's desktop layout) it installs window.superconductor, which every module reads as it loads.
import "./webapi.ts";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { ErrorBoundary, listenForErrors } from "./ErrorBoundary.tsx";
import "./commands.ts";
import { applyColorScheme, applyPsychedelic, applyTheme, getColorScheme, getTheme, psychedelicOn } from "./prefs.ts";
import "./styles.css";

applyTheme(getTheme());
applyColorScheme(getColorScheme());
applyPsychedelic(psychedelicOn());
// Offstage changed the look: saved and worn here, as Settings → Look does (the echo back to main changes nothing).
window.superconductor.onLook((l) => {
  applyColorScheme(l.scheme);
  applyTheme(l.theme);
});
listenForErrors();
createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
