// What the phone layout keeps on the device (localStorage): a private window without it keeps things while it is open.
import { useState } from "react";

export function kept(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

/** Which folders are open here (id → open), under `key`: as on the desktop until toggled on this device. */
export function useFolders(key: string): [Record<string, boolean>, (id: string, open: boolean) => void] {
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    try {
      const v: unknown = JSON.parse(kept(key) ?? "{}");
      return v && typeof v === "object" ? (v as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  return [
    open,
    (id, on) => {
      const next = { ...open, [id]: on };
      setOpen(next);
      keep(key, JSON.stringify(next));
    },
  ];
}
