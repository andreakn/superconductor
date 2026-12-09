// The personal Todo list, on this machine only: <data folder>/todolist.json (never in a repo).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { EMPTY_TODOLIST, normalize, type TodoList } from "../../shared/todolist.ts";

export class TodoListStore {
  private file: string;
  private list: TodoList | null = null;

  constructor(file: string) {
    this.file = file;
  }

  /** Reads the file again. A missing or corrupt file is an empty list; this never throws. */
  load(): TodoList {
    try {
      this.list = normalize(JSON.parse(readFileSync(this.file, "utf8")));
    } catch {
      this.list = { ...EMPTY_TODOLIST, nodes: [] };
    }
    return this.list;
  }

  get(): TodoList {
    return this.list ?? this.load();
  }

  /** Writes aside and moves over, so a crash never leaves half a file. */
  save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, `${JSON.stringify(this.get(), null, 2)}\n`);
    renameSync(`${this.file}.tmp`, this.file);
  }

  /** Replaces the list with `fn`'s result (normalized) and saves it. */
  update(fn: (list: TodoList) => TodoList): TodoList {
    this.list = normalize(fn(this.get()));
    this.save();
    return this.list;
  }
}
