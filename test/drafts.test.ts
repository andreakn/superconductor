// A chat card's unsent answer (drafts.ts) outlives the card: the virtualised transcript unmounts it when it scrolls
// out of view, and the chat when its tab is hidden.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cardDraftKey, createDrafts, useDraft } from "../src/renderer/src/drafts.ts";

test("a draft is kept per chat, item and field; none until set", () => {
  const d = createDrafts();
  const k = cardDraftKey("chat-1", "q-1", "other");
  assert.equal(d.has(k), false);
  assert.deepEqual(d.get(k, () => ({})), {});
  assert.equal(d.has(k), false, "the initial value is not stored");
  d.set(k, { "Which country?": "Denmark" });
  assert.deepEqual(d.get(k, () => ({})), { "Which country?": "Denmark" });
  // Another chat, item or field is another draft.
  for (const other of [cardDraftKey("chat-2", "q-1", "other"), cardDraftKey("chat-1", "q-2", "other"), cardDraftKey("chat-1", "q-1", "picked")]) {
    assert.notEqual(other, k);
    assert.equal(d.has(other), false);
  }
  d.clear(k);
  assert.equal(d.has(k), false);
});

test("keys cannot run into each other through the separator", () => {
  assert.notEqual(cardDraftKey("a:b", "c", "f"), cardDraftKey("a", "b:c", "f"));
});

test("a card mounted again starts from its stored draft, a new one from its initial value", () => {
  const d = createDrafts();
  const Card = ({ id }: { id: string }) => {
    const [text] = useDraft(cardDraftKey("chat", id, "other"), () => "", d);
    const [ticked] = useDraft(cardDraftKey("chat", id, "picked"), () => new Set(["shop", "web"]), d);
    return createElement("p", null, `${text}|${[...ticked].join(",")}`);
  };
  assert.equal(renderToStaticMarkup(createElement(Card, { id: "q" })), "<p>|shop,web</p>");
  // What the user did before the card was unmounted (written by useDraft's setter).
  d.set(cardDraftKey("chat", "q", "other"), "Denmark");
  d.set(cardDraftKey("chat", "q", "picked"), new Set(["web"]));
  assert.equal(renderToStaticMarkup(createElement(Card, { id: "q" })), "<p>Denmark|web</p>");
  assert.equal(renderToStaticMarkup(createElement(Card, { id: "other-q" })), "<p>|shop,web</p>");
});
