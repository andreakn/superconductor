import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { ErrorBoundary, listenForErrors } from "./ErrorBoundary.tsx";
import "./commands.ts";
import { applyColorScheme, applyTheme, getColorScheme, getTheme } from "./prefs.ts";
import "./styles.css";

applyTheme(getTheme());
applyColorScheme(getColorScheme());
listenForErrors();
createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
