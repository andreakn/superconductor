// A feature's picture (shared/pictures.ts): found by words, never shared by two live features, and who may choose it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { findPictures, freeHue, isPictureIcon, PICTURE_HUES, pictureFor, pictureNodes, pictureOfTitle, type Picture, shownPicture } from "../src/shared/pictures.ts";
import { PICTURES } from "../src/shared/pictures-data.ts";
import { blurbPicture, cleanBlurb } from "../src/main/core/blurb.ts";

const none = new Set<string>();

test("the data: every picture is plain SVG shapes with attributes React and a canvas both take", () => {
  const names = Object.keys(PICTURES);
  assert.ok(names.length > 250);
  for (const n of names) {
    assert.ok(PICTURES[n].node.length, n);
    for (const [tag, attrs] of PICTURES[n].node) {
      assert.match(tag, /^(path|circle|rect|line|polyline|polygon|ellipse)$/, n);
      for (const k of Object.keys(attrs)) assert.match(k, /^(d|cx|cy|r|rx|ry|x|y|x1|x2|y1|y2|width|height|points|fill)$/, `${n}: ${k}`);
    }
  }
  // The stand-ins are there.
  assert.ok(isPictureIcon("eighth-notes") && isPictureIcon("messages-square"));
  assert.ok(!isPictureIcon("constructor") && !isPictureIcon("nope"));
  assert.deepEqual(pictureNodes("nope"), []);
});

test("findPictures: by name, by our words, by the start of a word while typing", () => {
  assert.equal(findPictures("plug")[0], "plug");
  assert.ok(findPictures("robot").includes("bot"));
  assert.equal(findPictures("Fingerprints")[0], "fingerprint-pattern");
  assert.deepEqual(findPictures("fingerp"), []);
  assert.ok(findPictures("fingerp", true).includes("fingerprint-pattern"));
  assert.deepEqual(findPictures("  "), []);
});

test("pictureOfTitle: what the title is about, not its filler words, and never one that is taken", () => {
  assert.equal(pictureOfTitle("CSM heartbeats from Sweden Central", none), "heart-pulse");
  assert.equal(pictureOfTitle("Enable CRI store data in prod", none), "store");
  assert.notEqual(pictureOfTitle("Enable CRI store data in prod", new Set(["store"])), "store");
  assert.equal(pictureOfTitle("Add support for the new feature", none), undefined);
  assert.equal(pictureOfTitle("Error log review", none), "scroll-text");
  assert.equal(pictureOfTitle("Blåbærsyltetøy", none), undefined);
});

test("pictureFor: the title chooses until the agent or the user has; a new title keeps the tint", () => {
  const other = { picture: { icon: "store", hue: "sky", by: "agent" } as Picture };
  const p = pictureFor({ title: "Webhook retries" }, [other])!;
  assert.equal(p.by, "title");
  assert.notEqual(p.hue, "sky", "a tint no other has");
  const later = pictureFor({ title: "Keyboard shortcuts", picture: p }, [other])!;
  assert.equal(later.icon, "keyboard");
  assert.equal(later.hue, p.hue);
  assert.equal(pictureFor({ title: "Zzz", picture: p }, []), p, "a title that names nothing keeps the one it has");
  const mine: Picture = { icon: "anchor", hue: "rose", by: "user" };
  assert.equal(pictureFor({ title: "Webhook retries", picture: mine }, []), mine);
  assert.equal(pictureFor({ jiraTask: { summary: "Wallet balance is wrong" } }, [])!.icon, "wallet");
});

test("freeHue: every tint once before any comes twice", () => {
  const fs: { picture?: Picture }[] = [];
  for (const _ of PICTURE_HUES) fs.push({ picture: { icon: "x", hue: freeHue(fs), by: "agent" } });
  assert.equal(new Set(fs.map((f) => f.picture!.hue)).size, PICTURE_HUES.length);
});

test("shownPicture: a stand-in, the same each time, while it has none (or one this version does not know)", () => {
  assert.equal(shownPicture({ id: "a" }).icon, "eighth-notes");
  assert.equal(shownPicture({ id: "a", kind: "chat" }).icon, "messages-square");
  assert.deepEqual(shownPicture({ id: "abc" }), shownPicture({ id: "abc" }));
  assert.deepEqual(shownPicture({ id: "a", picture: { icon: "from-the-future", hue: "mint", by: "agent" } }), { icon: "eighth-notes", hue: "mint" });
});

test("the blurb's answer: a title, and the picture on its second line", () => {
  const a = "Pickup SMS failures\nPicture: phone.";
  assert.equal(cleanBlurb(a), "Pickup SMS failures");
  assert.equal(blurbPicture(a), "phone");
  assert.equal(blurbPicture("Title\n**Picture:** shopping cart"), "shopping cart");
  assert.equal(blurbPicture("Only a title"), undefined);
});
