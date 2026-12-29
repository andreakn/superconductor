// The data of the screens the sidebar counts for (Coda, Tuning, Auditions, Automations, Agents, Todo): App reads these hooks for
// the counts and hands their data to the screens, which are loaded only when first opened (Router.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentRow } from "../../shared/agentsview.ts";
import type { AutomationsOverview } from "../../shared/automations.ts";
import type { CodaOverview } from "../../shared/coda.ts";
import { EMPTY_TODOLIST, type TodoList } from "../../shared/todolist.ts";
import type { TuningOverview } from "../../shared/tuning.ts";
import type { AuditionsOverview } from "../../shared/types.ts";
import { useActivityVersion } from "./activity.ts";
import { useInstanceEpoch } from "./instance.ts";
import { share } from "./store.ts";

const api = window.superconductor;

/** The Coda view's data, read again whenever lessons or runs change. `pending`: proposals waiting (the sidebar icon's count). */
export function useCoda(runsKey: string) {
  const [view, setView] = useState<CodaOverview | null>(null);
  const epoch = useInstanceEpoch();
  useEffect(() => {
    let alive = true;
    const load = () => void api.codaOverview().then((v) => alive && setView(v));
    load();
    const off = api.onLessonsChanged(load);
    return () => {
      alive = false;
      off();
    };
    // runsKey: the runs under way (from the state), so a run starting or ending reloads the view; epoch: another instance shown.
  }, [runsKey, epoch]);
  return view;
}

/** The kept alerts of every repo (the sidebar's count), read again when they change and every 30 minutes. */
export function useTuning(enabled: boolean) {
  const [view, setView] = useState<TuningOverview | null>(null);
  const epoch = useInstanceEpoch();
  useEffect(() => {
    // Also when another instance is shown: never its numbers as this one's.
    setView(null);
    if (!enabled) return;
    let alive = true;
    const load = () => void api.tuningOverview().then((r) => alive && r.ok && setView(r.value));
    load();
    const off = api.onTuningChanged(load);
    const t = setInterval(load, 30 * 60_000);
    return () => {
      alive = false;
      off();
      clearInterval(t);
    };
  }, [enabled, epoch]);
  return view;
}

/** The Auditions overview (the sidebar's count and the view), read again when it changes and every 5 minutes. */
export function useAuditions(enabled: boolean): { view: AuditionsOverview | null; error: string | null; loading: boolean; reload: (force?: boolean) => Promise<void> } {
  const [view, setView] = useState<AuditionsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const epoch = useInstanceEpoch();
  const reload = async (force = false) => {
    const mine = ++seq.current;
    if (force) setLoading(true);
    const r = await api.auditions(force).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (mine !== seq.current) return; // a newer read answers instead
    setLoading(false);
    if (r.ok) {
      setView(r.value);
      setError(null);
    } else setError(r.error);
  };
  useEffect(() => {
    setView(null);
    if (!enabled) return;
    void reload();
    const off = api.onAuditionsChanged(() => void reload());
    const t = setInterval(() => void reload(), 5 * 60_000);
    return () => {
      off();
      clearInterval(t);
    };
  }, [enabled, epoch]);
  return { view, error, loading, reload };
}

/**
 * The automations and their inbox (the sidebar's count and the screen), read again when something in it changes, and
 * every minute for what changes outside the app (a file edited by hand in a run's worktree).
 */
export function useAutomations(): { view: AutomationsOverview | null; error: string | null; reload: () => Promise<void> } {
  const [view, setView] = useState<AutomationsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const epoch = useInstanceEpoch();
  const reload = useCallback(async () => {
    const mine = ++seq.current;
    const r = await api.automations().catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (mine !== seq.current) return; // a newer read answers instead
    if (r.ok) setView((was) => share(was, r.value));
    setError(r.ok ? null : r.error);
  }, []);
  useEffect(() => {
    void reload();
    const off = api.onAutomationsChanged(() => void reload());
    const t = setInterval(() => void reload(), 60_000);
    return () => {
      off();
      clearInterval(t);
    };
  }, [epoch]);
  return { view, error, reload };
}

/** The working chats in every hall, kept fresh: on activity here, and every few seconds for the other halls. */
export function useAgentsOverview(): AgentRow[] | null {
  const [rows, setRows] = useState<AgentRow[] | null>(null);
  const version = useActivityVersion();
  // The same rows stay the same objects (store.ts share): a poll that finds nothing new renders nothing.
  const load = () => void api.agentsOverview().then((next) => setRows((was) => share(was, next)), () => {});
  useEffect(load, [version]);
  useEffect(() => {
    const t = setInterval(load, 5000);
    const off = api.onHallsChanged(load);
    return () => {
      clearInterval(t);
      off();
    };
  }, []);
  return rows;
}

/** The list, loaded at first and again when a phone changed it, and saved whole after every change. `update` always works on the latest list. */
export function useTodoList() {
  const [list, setList] = useState<TodoList>(EMPTY_TODOLIST);
  const latest = useRef(list);
  // The list is the shown instance's (saved whole there): another instance shown loads its list before any change is saved.
  const epoch = useInstanceEpoch();
  useEffect(() => {
    let alive = true;
    const load = () =>
      void api.todoList().then((l) => {
        if (!alive) return;
        latest.current = l;
        setList(l);
      });
    load();
    const off = api.onTodoListChanged(load);
    return () => {
      alive = false;
      off();
    };
  }, [epoch]);
  const update = useCallback((fn: (l: TodoList) => TodoList) => {
    const next = fn(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setList(next);
    void api.saveTodoList(next);
  }, []);
  return { list, update };
}
