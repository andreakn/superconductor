// A local LLM source (Ollama and the like) as an agent: Claude Code, pointed at the server instead of
// Anthropic, so a local model gets the same tools, permissions, MCP tools and chat as Claude. The
// server must speak Anthropic's Messages API (Ollama does from 0.14: /v1/messages); its models are
// listed from the OpenAI-style /v1/models.
import type { ModelOption } from "../../../shared/chat.ts";
import type { LocalLlm } from "../../../shared/types.ts";

/** What a Claude Code session needs to run on a local server instead of Anthropic's. */
export type LocalTarget = {
  /** Environment for Claude Code with `model` as every model it would use (main, background, subagents). */
  env(model: string): Record<string, string>;
  /** The model a chat on "default" uses: the source's default, else the first the server listed. */
  defaultModel(): string | undefined;
  models(): Promise<ModelOption[]>;
};

/** The server's root for Anthropic's API: the OpenAI-style base URL without its /v1. */
export const anthropicBase = (baseUrl: string) => baseUrl.trim().replace(/\/+$/, "").replace(/\/v1$/, "");

/** The models a source offers: the server's list (or the configured subset), :cloud ones grouped apart. */
export async function listLocalModels(l: Pick<LocalLlm, "baseUrl" | "models">, key?: string, fetchFn: typeof fetch = fetch): Promise<ModelOption[]> {
  const url = `${l.baseUrl.replace(/\/+$/, "")}/models`;
  const res = await fetchFn(url, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(8_000) }).catch((e: Error) => {
    const cause = (e.cause as { code?: string; message?: string } | undefined)?.code ?? (e.cause as Error | undefined)?.message ?? e.message;
    throw new Error(`Cannot reach ${l.baseUrl} (${cause}). Is the server running, and reachable from this machine?`);
  });
  if (!res.ok) throw new Error(`${l.baseUrl}: HTTP ${res.status}`);
  const body = (await res.json()) as { data?: { id: string }[]; models?: { name: string }[] };
  const ids = (body.data?.map((m) => m.id) ?? body.models?.map((m) => m.name) ?? []).filter(Boolean);
  const wanted = l.models?.length ? l.models.filter((m) => ids.includes(m) || !ids.length) : ids;
  return [...new Set(wanted)]
    .sort((a, b) => Number(a.endsWith(":cloud")) - Number(b.endsWith(":cloud")) || a.localeCompare(b))
    .map((id) => ({ value: id, label: id, group: id.endsWith(":cloud") ? "Cloud (run by the server's provider, not locally)" : "On the server" }));
}

export function localTarget(l: LocalLlm, key: () => string | undefined, fetchFn: typeof fetch = fetch): LocalTarget {
  let cached: { at: number; list: ModelOption[] } | undefined;
  let pending: Promise<ModelOption[]> | undefined;
  const models = (): Promise<ModelOption[]> => {
    if (cached && Date.now() - cached.at < 60_000) return Promise.resolve(cached.list);
    pending ??= listLocalModels(l, key(), fetchFn)
      .then((list) => ((cached = { at: Date.now(), list }), list))
      .finally(() => (pending = undefined));
    return pending;
  };
  void models().catch(() => {}); // known by the time a chat starts
  return {
    env: (model) => ({
      ANTHROPIC_BASE_URL: anthropicBase(l.baseUrl),
      ANTHROPIC_AUTH_TOKEN: key() || "local",
      ANTHROPIC_API_KEY: "",
      ANTHROPIC_MODEL: model,
      ANTHROPIC_DEFAULT_OPUS_MODEL: model,
      ANTHROPIC_DEFAULT_SONNET_MODEL: model,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
      ANTHROPIC_SMALL_FAST_MODEL: model,
      CLAUDE_CODE_SUBAGENT_MODEL: model,
      // Nothing to Anthropic: no telemetry, no update checks.
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    }),
    defaultModel: () => l.defaultModel || l.models?.[0] || cached?.list[0]?.value,
    models,
  };
}
