import type { AppState } from "../types";

export type Store = {
  /** Saves over `revision` (null for the first save). Returns the new revision, or "conflict" when someone else saved first. */
  write(state: AppState, revision: number | null): Promise<number | "conflict">;
  read(): Promise<{ state: AppState; revision: number } | null>;
};
export type SaveStatus = "saved" | "saving" | "failing";

type Events = {
  onStatus: (s: SaveStatus) => void;
  /** Another device saved something newer, so this is now the plan. */
  onReplaced: (s: AppState) => void;
};

/** Same text for the same data, whatever the order of the keys. The database reorders them. */
const stable = (x: unknown): string => JSON.stringify(x, (_, v) =>
  (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/**
 * Saves the plan shortly after each change. One save runs at a time, only the newest
 * state is sent, and a failed save is tried again until it works.
 */
export class Saver {
  private next: AppState | null = null;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private tries = 0;
  private stopped = false;

  constructor(private store: Store, public revision: number | null, private events: Events, private wait = 800) {}

  get pending() { return this.next !== null || this.running !== null; }

  push(state: AppState) {
    if (this.stopped) return;
    this.next = state;
    if (this.tries === 0) {
      this.events.onStatus("saving");
      this.plan(this.wait);
    }
  }

  /** Saves now. True when nothing is left to save. */
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.running) await this.running;
    clearTimeout(this.timer);
    if (this.next) await this.run();
    return !this.pending;
  }

  stop() { this.stopped = true; clearTimeout(this.timer); }

  private plan(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.run(); }, ms);
  }

  private run(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.save().finally(() => {
      this.running = null;
      if (this.stopped) return;
      if (!this.next) this.events.onStatus("saved");
      else this.plan(this.tries > 0 ? Math.min(30_000, 1000 * 2 ** this.tries) : this.wait);
    });
    return this.running;
  }

  private async save() {
    const state = this.next;
    if (!state || this.stopped) return;
    this.next = null;
    try {
      const result = await this.store.write(state, this.revision);
      if (result !== "conflict") this.revision = result;
      else {
        const theirs = await this.store.read();
        if (this.stopped) return;
        this.revision = theirs?.revision ?? null;
        // If it equals what we sent, our own save arrived and only the answer was lost.
        if (!theirs) this.next ??= state;
        else if (stable(theirs.state) !== stable(state)) { this.next = null; this.events.onReplaced(theirs.state); }
      }
      this.tries = 0;
    } catch {
      this.next ??= state;
      this.tries++;
      if (!this.stopped) this.events.onStatus("failing");
    }
  }
}
