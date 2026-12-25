// What the phone layout asks Offstage itself for (core/remote.ts routes that are the phone's own, not the window's calls).
import type { Feature, Result } from "../../../shared/types.ts";

async function ask<T>(path: string, body?: unknown): Promise<Result<T>> {
  try {
    const r = await fetch(`../api/${path}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1" }, body: JSON.stringify(body) });
    if (r.status === 401) location.replace("../");
    const j = (await r.json().catch(() => ({}))) as T & { error?: string };
    return r.ok ? { ok: true, value: j } : { ok: false, error: j.error || r.statusText };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Mutes a feature or chat in Offstage (no list, count or badge of its phone layout shows it), or lists it again. */
export const setMuted = (f: Pick<Feature, "id">, on: boolean): Promise<Result<unknown>> => ask(`features/${encodeURIComponent(f.id)}/mute`, { on });

/** What was said on a waiting wish's issue since it asked. */
export async function wishAnswers(key: string): Promise<{ author: string; body: string }[]> {
  const r = await ask<{ answers?: { author: string; body: string }[] }>(`wish?key=${encodeURIComponent(key)}`);
  return r.ok ? (r.value.answers ?? []) : [];
}
