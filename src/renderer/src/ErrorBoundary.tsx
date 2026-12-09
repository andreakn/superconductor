import { Component, type ErrorInfo, type ReactNode } from "react";

/** Sends a renderer error to the main process, which writes it to superconductor.log (best effort). */
export function reportError(kind: string, error: unknown, extra?: string): void {
  const e = error instanceof Error ? error : new Error(String(error));
  try {
    window.superconductor.logRendererError(`${kind}: ${e.message}\n${e.stack ?? ""}${extra ? `\n${extra}` : ""}`);
  } catch {}
}

/** Catches the errors a render or effect throws: without one React 19 unmounts the whole root and leaves a blank window. */
export class ErrorBoundary extends Component<
  { children: ReactNode; /** names the pane in the fallback; without it the boundary is the whole window's */ pane?: string; /** the boundary resets when this changes (the user moved elsewhere) */ resetKey?: string },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(this.props.pane ? `error in ${this.props.pane}` : "error in the window", error, info.componentStack ?? undefined);
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="error-boundary" role="alert">
        <h2>{this.props.pane ? `${this.props.pane} failed to show` : "Something went wrong"}</h2>
        <p className="error-boundary-message">{error.message || String(error)}</p>
        {error.stack && (
          <details>
            <summary>Stack</summary>
            <pre>{error.stack}</pre>
          </details>
        )}
        <div className="error-boundary-actions">
          <button className="primary" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
          <button onClick={() => location.reload()}>Reload</button>
        </div>
        <p className="error-boundary-hint">The error is also in the app's log.</p>
      </div>
    );
  }
}

/** Forwards the errors no boundary sees (event handlers, timers, rejected promises) to the log. */
export function listenForErrors(): void {
  window.addEventListener("error", (e) => reportError("window error", e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => reportError("unhandled rejection", e.reason));
}
