// A feature's picture (shared/pictures.ts): its plate in the left pane and in its header, and the picker.
import { createElement, useState } from "react";
import { createPortal } from "react-dom";
import { findPictures, hueColor, PICTURE_HUES, type PictureHue, pictureName, pictureNodes, shownPicture } from "../../shared/pictures.ts";
import { PICTURES } from "../../shared/pictures-data.ts";
import { type Feature, isChat } from "../../shared/types.ts";
import { askChoice, DialogTitle } from "./Dialog.tsx";

const api = window.superconductor;

/** The pictogram on its plate: rounded for a feature, round for a standalone chat. */
export function Plate({ icon, hue, round }: { icon: string; hue: PictureHue; round?: boolean }) {
  return (
    <span className={`plate${round ? " round" : ""}`} style={{ background: hueColor(hue) }} aria-hidden="true">
      <svg viewBox="0 0 24 24">{pictureNodes(icon).map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}</svg>
    </span>
  );
}

export function FeaturePlate({ f }: { f: Feature }) {
  const p = shownPicture(f);
  return <Plate icon={p.icon} hue={p.hue} round={isChat(f)} />;
}

/** The plate in a feature's or chat's header: a click opens the picker. */
export function PlateButton({ f }: { f: Feature }) {
  const [picking, setPicking] = useState(false);
  if (f.archived) return <FeaturePlate f={f} />;
  return (
    <>
      <button className="plate-button" onClick={() => setPicking(true)} title={`Its picture: ${pictureName(shownPicture(f).icon)} (click to change)`} aria-label="Change its picture">
        <FeaturePlate f={f} />
      </button>
      {picking && <PicturePicker f={f} onClose={() => setPicking(false)} />}
    </>
  );
}

/** "Picture…": pick a pictogram and a tint for a feature or chat, or let its agent choose. */
export function PicturePicker({ f, onClose }: { f: Feature; onClose: () => void }) {
  const now = shownPicture(f);
  const [icon, setIcon] = useState(now.icon);
  const [hue, setHue] = useState<PictureHue>(now.hue);
  const [search, setSearch] = useState("");
  const shown = search.trim() ? findPictures(search, true) : Object.keys(PICTURES);

  async function save(picture: { icon: string; hue: PictureHue } | null) {
    const r = await api.setFeatureDetails(f.id, { picture });
    if (!r.ok) return void (await askChoice({ title: "Could not set the picture", body: r.error, buttons: [{ id: "ok", label: "OK", primary: true }] }));
    onClose();
  }

  return createPortal(
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog picture-picker" role="dialog" aria-label="Picture" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <DialogTitle onClose={onClose}>Picture</DialogTitle>
        <div className="row picture-top">
          <Plate icon={icon} hue={hue} round={isChat(f)} />
          <input autoFocus value={search} placeholder="Search: shop, key, rocket…" aria-label="Search pictures" onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="row picture-hues" role="radiogroup" aria-label="Tint">
          {PICTURE_HUES.map((h) => (
            <button key={h.id} role="radio" aria-checked={h.id === hue} className={`picture-hue${h.id === hue ? " on" : ""}`} style={{ background: h.color }} title={h.label} aria-label={h.label} onClick={() => setHue(h.id)} />
          ))}
        </div>
        <div className="picture-grid">
          {shown.map((i) => (
            <button key={i} className={i === icon ? "on" : ""} title={pictureName(i)} aria-label={pictureName(i)} aria-pressed={i === icon} onClick={() => setIcon(i)}>
              <svg viewBox="0 0 24 24">{pictureNodes(i).map(([tag, attrs], n) => createElement(tag, { key: n, ...attrs }))}</svg>
            </button>
          ))}
          {!shown.length && <span className="muted small">Nothing by that name.</span>}
        </div>
        <div className="row">
          {f.picture?.by === "user" && (
            <button className="link" onClick={() => void save(null)} title="Its title and its agent choose its picture again">
              Let the agent choose
            </button>
          )}
          <span className="spacer" />
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={() => void save({ icon, hue })}>
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
