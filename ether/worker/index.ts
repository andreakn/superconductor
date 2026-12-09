// ether: a relay for Superconductor instances that can only make outbound HTTPS connections.
// Each instance keeps one WebSocket to its channel's Durable Object (worker/channel.ts); callers (a phone, another
// instance's radio) reach it at /c/<channel>/…. Anything else, and every channel that is not attached, gets the
// same bare 404: there is nothing to list or find. See README.md.
import { ATTACH_PATH, PATH, notFound } from "./protocol";
import { Channel, type Env } from "./channel";

export { Channel };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const m = PATH.exec(new URL(request.url).pathname);
    if (!m) return notFound();
    if (m[2] === ATTACH_PATH && (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket")) return notFound();
    return env.Channel.get(env.Channel.idFromName(m[1])).fetch(request);
  },
} satisfies ExportedHandler<Env>;
