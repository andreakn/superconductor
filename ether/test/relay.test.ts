// The relay end to end inside the Workers runtime: attaching, relaying, streaming, limits and the uniform 404.
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { CONCURRENT_MAX, RATE_PER_MINUTE } from "../worker/protocol";
import { attach, BASE, identity, serve } from "./helpers";

async function bare404(path: string, init?: RequestInit) {
  const r = await SELF.fetch(`${BASE}${path}`, init);
  return { status: r.status, body: await r.text(), type: r.headers.get("content-type"), cache: r.headers.get("cache-control"), headers: [...r.headers.keys()].sort() };
}

describe("attaching", () => {
  it("accepts the key holder", async () => {
    const id = await identity();
    const { answer } = await attach(id);
    expect(answer).toEqual({ t: "attached", channel: id.channel });
  });
  it("refuses another key, a stale timestamp and a key that is not the channel's", async () => {
    const id = await identity();
    const other = await identity();
    expect((await attach(id, { signWith: other.keys.privateKey })).answer).toEqual({ t: "refused", reason: "signature" });
    expect((await attach(id, { ts: Date.now() - 120_000 })).answer).toEqual({ t: "refused", reason: "stale" });
    expect((await attach(id, { pub: other.pub, signWith: other.keys.privateKey })).answer).toEqual({ t: "refused", reason: "channel" });
    // None of those attached it: the channel is still a 404.
    expect((await SELF.fetch(`${BASE}/c/${id.channel}/`)).status).toBe(404);
  });
  it("lets a newer attach replace the old socket", async () => {
    const id = await identity();
    const first = await attach(id);
    const second = await attach(id);
    expect(second.answer).toEqual({ t: "attached", channel: id.channel });
    expect(await first.inbox.next()).toBeNull();
    expect(first.inbox.closed?.code).toBe(4001);
    serve(second.inbox, () => ({ status: 200, chunks: ["second"] }));
    expect(await (await SELF.fetch(`${BASE}/c/${id.channel}/`)).text()).toBe("second");
  });
});

describe("relaying", () => {
  it("round-trips a GET and a POST: status, headers and body", async () => {
    const id = await identity();
    const { inbox } = await attach(id);
    const { seen } = serve(inbox, (req) => ({
      status: req.method === "POST" ? 201 : 200,
      headers: [
        ["content-type", "application/json"],
        ["set-cookie", "a=1; Path=/c/x/"],
        ["set-cookie", "b=2"],
        ["x-internal", "dropped"],
      ],
      chunks: [JSON.stringify({ path: req.path, got: new TextDecoder().decode(req.body) })],
    }));
    const g = await SELF.fetch(`${BASE}/c/${id.channel}/api/overview?x=1`, { headers: { cookie: "sc_remote=t" } });
    expect(g.status).toBe(200);
    expect(await g.json()).toEqual({ path: "/api/overview?x=1", got: "" });
    expect(g.headers.get("set-cookie")).toBe("a=1; Path=/c/x/, b=2");
    expect(g.headers.get("x-internal")).toBeNull();
    const p = await SELF.fetch(`${BASE}/c/${id.channel}/api/pair`, { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1" }, body: '{"code":"123456"}' });
    expect(p.status).toBe(201);
    expect(await p.json()).toEqual({ path: "/api/pair", got: '{"code":"123456"}' });
    expect(seen[1].method).toBe("POST");
    expect(seen[1].headers).toContainEqual(["x-superconductor", "1"]);
  });

  it("carries bodies over 1 MiB in several chunks, both ways", async () => {
    const id = await identity();
    const { inbox } = await attach(id);
    const size = 1_500_000;
    const big = Uint8Array.from({ length: size }, (_, i) => i % 251);
    let chunksIn = 0;
    inbox.ws.addEventListener("message", (e) => {
      if (typeof e.data !== "string") chunksIn++;
    });
    serve(inbox, (req) => ({ status: 200, chunks: [req.body.subarray(0, 700_000), req.body.subarray(700_000)] }));
    const r = await SELF.fetch(`${BASE}/c/${id.channel}/api/radio/call`, { method: "POST", body: big });
    const back = new Uint8Array(await r.arrayBuffer());
    expect(back.length).toBe(size);
    expect(back.every((b, i) => b === i % 251)).toBe(true);
    expect(chunksIn).toBeGreaterThanOrEqual(3); // ≤ 512 KiB per frame
  });

  it("streams a response: chunks arrive before the end", async () => {
    const id = await identity();
    const { inbox } = await attach(id);
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    serve(inbox, () => ({ status: 200, headers: [["content-type", "text/event-stream"]], chunks: [": hi\n\n", "data: {}\n\n"], hold }));
    const r = await SELF.fetch(`${BASE}/c/${id.channel}/api/stream`);
    expect(r.headers.get("content-type")).toBe("text/event-stream");
    const reader = r.body!.getReader();
    let text = "";
    while (!text.includes("data: {}")) text += new TextDecoder().decode((await reader.read()).value);
    expect(text).toBe(": hi\n\ndata: {}\n\n");
    release(); // only now the end
    expect((await reader.read()).done).toBe(true);
  });

  it("strips cf-* and unlisted headers and passes the caller's IP", async () => {
    const id = await identity();
    const { inbox } = await attach(id);
    const { seen } = serve(inbox, () => ({ status: 204 }));
    const r = await SELF.fetch(`${BASE}/c/${id.channel}/api/x`, {
      headers: { "CF-Connecting-IP": "203.0.113.9", "cf-ipcountry": "NO", "x-forwarded-for": "1.1.1.1", "x-ether-client": "6.6.6.6", authorization: "Bearer t" },
    });
    expect(r.status).toBe(204);
    expect(seen[0].ip).toBe("203.0.113.9");
    expect(seen[0].headers).toEqual([["authorization", "Bearer t"]]);
  });
});

describe("limits", () => {
  it("answers 429 past the per-minute rate of one caller, not of another", async () => {
    const id = await identity();
    const { inbox } = await attach(id);
    serve(inbox, () => ({ status: 200, chunks: ["ok"] }));
    const hit = (ip: string) => SELF.fetch(`${BASE}/c/${id.channel}/api/x`, { headers: { "CF-Connecting-IP": ip } }).then(async (r) => (await r.arrayBuffer(), r.status));
    for (let i = 0; i < RATE_PER_MINUTE; i++) expect(await hit("198.51.100.1")).toBe(200);
    expect(await hit("198.51.100.1")).toBe(429);
    expect(await hit("198.51.100.2")).toBe(200);
  });
  it("answers 429 past the open requests of one caller", async () => {
    const id = await identity();
    const { inbox } = await attach(id);
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    serve(inbox, () => ({ status: 200, chunks: ["…"], hold }));
    const open = await Promise.all(Array.from({ length: CONCURRENT_MAX }, () => SELF.fetch(`${BASE}/c/${id.channel}/api/stream`, { headers: { "CF-Connecting-IP": "198.51.100.7" } })));
    expect(open.every((r) => r.status === 200)).toBe(true);
    expect((await SELF.fetch(`${BASE}/c/${id.channel}/api/x`, { headers: { "CF-Connecting-IP": "198.51.100.7" } })).status).toBe(429);
    release();
    await Promise.all(open.map((r) => r.arrayBuffer()));
  });
});

describe("nothing to find", () => {
  it("gives the same bare 404 for /, malformed paths, unknown and offline channels", async () => {
    const id = await identity();
    const { inbox } = await attach(id);
    inbox.ws.close(1000, "bye");
    await inbox.next();
    const unknown = (await identity()).channel;
    const answers = await Promise.all([
      bare404("/"),
      bare404("/index.html"),
      bare404("/c/nope/"),
      bare404(`/c/${unknown}/`),
      bare404(`/c/${unknown}/api/overview`),
      bare404(`/c/${id.channel}/`), // was attached, now offline
      bare404(`/c/${id.channel}/~attach`), // not an upgrade
    ]);
    for (const a of answers) expect(a).toEqual(answers[0]);
    expect(answers[0].status).toBe(404);
    expect(answers[0].body).toBe("Not found\n");
  });
});
