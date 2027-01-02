// The stdio side of Superconductor's tools for an ACP agent that only starts MCP servers as programs
// (core/mcphttp.ts serves them). Run by Electron as plain Node (ELECTRON_RUN_AS_NODE=1): what the agent writes on
// stdin goes to SUPERCONDUCTOR_MCP_URL with the token in SUPERCONDUCTOR_MCP_TOKEN, and the answers come back on stdout.
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";

const url = process.env.SUPERCONDUCTOR_MCP_URL;
const token = process.env.SUPERCONDUCTOR_MCP_TOKEN;
if (!url || !token) {
  process.stderr.write("mcpbridge: SUPERCONDUCTOR_MCP_URL and SUPERCONDUCTOR_MCP_TOKEN are needed.\n");
  process.exit(2);
}

const up = new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
const down = new StdioServerTransport();
const quit = () => process.exit(0);

/** A request that could not reach Superconductor is answered, so the agent does not wait for it. */
const failed = (m: JSONRPCMessage, e: unknown) => {
  if ("id" in m && "method" in m) void down.send({ jsonrpc: "2.0", id: m.id, error: { code: -32603, message: `Superconductor did not answer: ${(e as Error).message}` } });
};
down.onmessage = (m) => void up.send(m).catch((e) => failed(m, e));
up.onmessage = (m) => void down.send(m);
down.onclose = quit;
up.onclose = quit;
await up.start();
await down.start();
