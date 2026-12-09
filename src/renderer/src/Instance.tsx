// Configure → System → This instance: how other Superconductors working the same wishlists see this one
// (shared/claims.ts): its name in claims and sc:by:* labels, the tags of the wishes it can do, and how long
// a holder may be quiet before this one takes its wish over. Saved with Save.
import { useEffect, useState } from "react";
import { cleanName, DEFAULT_STALE_MINUTES, type InstanceIdentity } from "../../shared/claims.ts";
import type { ConfigInput } from "../../shared/types.ts";

const api = window.superconductor;

/** Tags typed as a list ("mac, xcode"): cleaned as labels carry them. */
export const tagsFrom = (text: string): string[] => [...new Set(text.split(/[\s,]+/).map(cleanName).filter(Boolean))];

export function ThisInstance({ form, setForm }: { form: ConfigInput; setForm: (f: ConfigInput) => void }) {
  const v = form.instance ?? {};
  const set = (patch: Partial<NonNullable<ConfigInput["instance"]>>) => setForm({ ...form, instance: { ...v, ...patch } });
  const [me, setMe] = useState<InstanceIdentity | null>(null);
  const [tagsText, setTagsText] = useState((v.tags ?? []).join(", "));
  useEffect(() => void api.wishMe().then(setMe), []);
  useEffect(() => setTagsText((form.instance?.tags ?? []).join(", ")), [form.instance?.tags?.join(",")]);
  const osTag = me?.tags[0];
  return (
    <section>
      <h2>This instance</h2>
      <p className="muted">
        Several Superconductors (on other machines) can work the same wishlists. Each claims a wish on its issue before it starts (a comment
        and a <code>sc:by:{cleanName(v.name ?? "") || me?.name || "name"}</code> label), so the others leave it alone, and says it is alive
        every 5 minutes. A wish labelled <code>sc:on:&lt;tag&gt;</code> (e.g. <code>sc:on:mac</code>) is taken only by an instance with that
        tag; a repo can need tags for all its wishes (Orchestras → Unsupervised).
      </p>
      <div className="form">
        <label>
          <span>Name</span>
          <input value={v.name ?? ""} placeholder={me?.name ?? "this machine's name"} onChange={(e) => set({ name: e.target.value || undefined })} />
          <small className="muted">How the other instances (and the issues) name this one: lower case, letters, digits and dashes.</small>
        </label>
        <label>
          <span>Tags</span>
          <input
            value={tagsText}
            placeholder="e.g. xcode, gpu"
            onChange={(e) => setTagsText(e.target.value)}
            onBlur={() => {
              const tags = tagsFrom(tagsText).filter((t) => t !== osTag);
              set({ tags: tags.length ? tags : undefined });
            }}
          />
          <small className="muted">
            What this machine can do, besides its OS{osTag ? ` (${osTag}, always)` : ""}. It takes only wishes whose tags it has.
          </small>
        </label>
        <label>
          <span>Take over after</span>
          <input
            type="number"
            min={10}
            max={7 * 24 * 60}
            value={v.staleAfterMinutes ?? ""}
            placeholder={String(DEFAULT_STALE_MINUTES)}
            onChange={(e) => set({ staleAfterMinutes: Number(e.target.value) || undefined })}
          />
          <small className="muted">
            Minutes another instance's wish must have been quiet (its machine off or asleep) before this one takes it over and starts it
            again from triage. Never while it waits for you (<code>sc:needs-human</code>). Any wish can also be taken over by hand from the
            Wishlist.
          </small>
        </label>
      </div>
    </section>
  );
}
