// The look: Light / Dark and the colour scheme, as Settings → Look and Offstage's phone layout pick it.
import { type CSSProperties, useEffect, useState } from "react";
import { COLOR_SCHEMES, type ColorScheme, type Theme } from "../../shared/types.ts";
import { applyColorScheme, applyTheme, getColorScheme, getTheme } from "./prefs.ts";

export function LookPicker() {
  const [theme, setTheme] = useState<Theme>(getTheme);
  const [scheme, setScheme] = useState<ColorScheme>(getColorScheme);
  // It can change elsewhere while this is open (Offstage's, the desktop's): show it here too.
  useEffect(
    () =>
      window.superconductor.onLook((l) => {
        setTheme(l.theme);
        setScheme(l.scheme);
      }),
    [],
  );
  return (
    <>
      <div className="segmented">
        {(["system", "light", "dark"] as Theme[]).map((t) => (
          <button
            key={t}
            className={theme === t ? "active" : ""}
            onClick={() => {
              setTheme(t);
              applyTheme(t);
            }}
          >
            {{ system: "Follow the system", light: "Light", dark: "Dark" }[t]}
          </button>
        ))}
      </div>
      <h3 className="scheme-title">Color scheme</h3>
      <div className="scheme-picker" role="radiogroup" aria-label="Color scheme">
        {COLOR_SCHEMES.map((s) => (
          <button
            key={s.id}
            role="radio"
            aria-checked={scheme === s.id}
            className={scheme === s.id ? "active" : ""}
            onClick={() => {
              setScheme(s.id);
              applyColorScheme(s.id);
            }}
          >
            <span
              className="scheme-swatch"
              style={
                {
                  "--sw-surface": s.light.surface,
                  "--sw-accent": s.light.accent,
                  "--sw-surface-dark": s.dark.surface,
                  "--sw-accent-dark": s.dark.accent,
                } as CSSProperties
              }
            />
            {s.label}
          </button>
        ))}
      </div>
    </>
  );
}
