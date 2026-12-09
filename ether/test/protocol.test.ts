// The shared test vector: Superconductor's test/ether.test.ts checks the same values with node:crypto.
import { describe, expect, it } from "vitest";
import { attachMessage, channelOf, checkAttach, filterHeaders, REQUEST_HEADERS, decodeChunk, encodeChunk } from "../worker/protocol";

const hex = (h: string) => Uint8Array.from(h.match(/../g)!.map((b) => parseInt(b, 16)));
const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
// RFC 8032 test 1's public key; the signature below was made with its private key by Node (Superconductor's side).
const RFC_PUB = hex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
const TS = 1_700_000_000_000;
const SIG = "9y4IYcFYrBl-s0C-RISKUMQhK5E-jq_BHNs50hi20Gr0VFCGXToWU20VjmVjwj9OKAwmUaTIKrzKYwhm4CskBQ";

describe("protocol", () => {
  it("derives channels as Superconductor does", async () => {
    expect(await channelOf(Uint8Array.from({ length: 32 }, (_, i) => i))).toBe("UXfCiFhYhM4mKdH4w4n2mC8mn1");
    expect(await channelOf(RFC_PUB)).toBe("FUhpJpKaSihK5Y3O5ojEocBV1P");
  });
  it("builds the attach message and verifies a signature made by Node", async () => {
    const msg = attachMessage("FUhpJpKaSihK5Y3O5ojEocBV1P", new Uint8Array(32), TS);
    expect(toHex(msg)).toBe(
      "65746865722d617474616368207631465568704a704b615369684b3559334f356f6a456f634256315000000000000000000000000000000000000000000000000000000000000000000000018bcfe56800",
    );
    const f = { pub: "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo", ts: TS, sig: SIG };
    expect(await checkAttach("FUhpJpKaSihK5Y3O5ojEocBV1P", new Uint8Array(32), f, TS)).toBeNull();
    expect(await checkAttach("FUhpJpKaSihK5Y3O5ojEocBV1P", new Uint8Array(32), f, TS + 61_000)).toBe("stale");
    expect(await checkAttach("UXfCiFhYhM4mKdH4w4n2mC8mn1", new Uint8Array(32), f, TS)).toBe("channel");
    expect(await checkAttach("FUhpJpKaSihK5Y3O5ojEocBV1P", new Uint8Array(32).fill(1), f, TS)).toBe("signature");
  });
  it("frames chunks and filters headers", () => {
    const c = decodeChunk(encodeChunk(258, new Uint8Array([7, 8])))!;
    expect(c.id).toBe(258);
    expect([...c.data]).toEqual([7, 8]);
    expect(filterHeaders([["Cookie", "a"], ["CF-Connecting-IP", "1.2.3.4"], ["Host", "x"], ["X-Superconductor", "1"]], REQUEST_HEADERS)).toEqual([
      ["cookie", "a"],
      ["x-superconductor", "1"],
    ]);
  });
});
