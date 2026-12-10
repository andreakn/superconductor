import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { ErrorBoundary, listenForErrors } from "./ErrorBoundary.tsx";
import "./commands.ts";
import { applyColorScheme, applyPsychedelic, applyTheme, getColorScheme, getTheme, psychedelicOn } from "./prefs.ts";
import "./styles.css";

applyTheme(getTheme());
applyColorScheme(getColorScheme());
applyPsychedelic(psychedelicOn());
listenForErrors();
createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
