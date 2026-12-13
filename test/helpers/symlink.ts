// Links for tests. A folder link is a junction on Windows (no privilege needed); "junction" is ignored elsewhere.
// A file link needs Developer Mode or an administrator on Windows: tryLinkFile says whether it could be made.
import { symlinkSync } from "node:fs";

export function linkDir(target: string, path: string): void {
  symlinkSync(target, path, "junction");
}

export function tryLinkFile(target: string, path: string): boolean {
  try {
    symlinkSync(target, path);
    return true;
  } catch (e) {
    if (process.platform === "win32" && (e as NodeJS.ErrnoException).code === "EPERM") return false;
    throw e;
  }
}
