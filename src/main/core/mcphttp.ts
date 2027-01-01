// Superconductor's tools for an agent in another process (an ACP agent, agents/acp.ts): one MCP server served on
// this machine's loopback only, by Streamable HTTP, behind a random token of its own. An agent that speaks MCP over
// HTTP is given the address and token; one that only speaks stdio starts the bridge (src/main/mcpbridge.ts), which
// is handed the same two in its environment, never on its command line.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

export type ServedMcp = {
  /** http://127.0.0.1:<port>/mcp */
  url: string;
  /** Sent as `Authorization: Bearer <token>`; anything without it is refused. */
  token: string;
  close(): Promise<void>;
};

/** Whether the request carries the token (compared in constant time). */
export function tokenMatches(header: string | string[] | undefined, token: string): boolean {
  const got = Buffer.from(typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : "");
  const want = Buffer.from(token);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Serves one MCP server (one agent session's tools) until `close`. */
export async function serveMcp(server: McpServer): Promise<ServedMcp> {
  const token = randomBytes(32).toString("base64url");
  const http = createServer();
  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(0, "127.0.0.1", () => resolve());
  });
  const { port } = http.address() as AddressInfo;
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomBytes(16).toString("hex"),
    enableJsonResponse: true,
    // A page in a browser on this machine cannot reach it by another name (DNS rebinding).
    enableDnsRebindingProtection: true,
    allowedHosts: [`127.0.0.1:${port}`, `localhost:${port}`],
  });
  await server.connect(transport);
  http.on("request", (req: IncomingMessage, res: ServerResponse) => {
    if (!tokenMatches(req.headers.authorization, token) || !req.url?.startsWith("/mcp")) {
      res.writeHead(401).end();
      return;
    }
    transport.handleRequest(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  let closing: Promise<void> | undefined;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    token,
    close: () => (closing ??= (async () => {
      http.closeAllConnections?.();
      await new Promise<void>((resolve) => http.close(() => resolve()));
      await server.close().catch(() => {});
    })()),
  };
}
