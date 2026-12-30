import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Saver, type Store } from "../src/lib/saver";
import { emptyState } from "../src/lib/storage";
import type { AppState } from "../src/types";

const plan = (name: string): AppState => ({ ...emptyState(), profile: { ...emptyState().profile, name } });

/** A database row that behaves like supabase/schema.sql. */
function database() {
  let row: { state: AppState; revision: number } | null = null;
  const db = {
    down: false, writes: 0, loseAnswer: false,
    get name() { return row?.state.profile.name; },
    other(name: string) { row = { state: plan(name), revision: (row?.revision ?? 0) + 1 }; },
    store: {
      async write(state, revision) {
        await new Promise((r) => setTimeout(r, 50));
        if (db.down) throw new Error("offline");
        if ((row?.revision ?? null) !== revision) return "conflict";
        db.writes++;
        row = { state: structuredClone(state), revision: (revision ?? 0) + 1 };
        if (db.loseAnswer) { db.loseAnswer = false; throw new Error("cut off"); }
        return row.revision;
      },
      async read() { if (db.down) throw new Error("offline"); return row; },
    } satisfies Store as Store,
  };
  return db;
}

function setup() {
  const db = database();
  const log: string[] = [];
  const replaced: string[] = [];
  const saver = new Saver(db.store, null, { onStatus: (s) => log.push(s), onReplaced: (s) => replaced.push(s.profile.name) });
  return { db, log, replaced, saver };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("saving to the account", () => {
  it("many quick changes make one save, with the newest state", async () => {
    const { db, saver, log } = setup();
    for (const n of ["a", "b", "c"]) { saver.push(plan(n)); await pass(100); }
    await pass(2000);
    expect([db.name, db.writes, log.at(-1), saver.pending]).toEqual(["c", 1, "saved", false]);
  });
  it("a change during a save is saved next", async () => {
    const { db, saver } = setup();
    saver.push(plan("a"));
    await pass(820);
    saver.push(plan("b"));
    await pass(3000);
    expect([db.name, db.writes]).toEqual(["b", 2]);
  });
  it("keeps trying when offline, and then saves the newest", async () => {
    const { db, saver, log } = setup();
    db.down = true;
    saver.push(plan("a"));
    await pass(3000);
    expect(log.at(-1)).toBe("failing");
    saver.push(plan("b"));
    db.down = false;
    await pass(60_000);
    expect([db.name, log.at(-1)]).toEqual(["b", "saved"]);
  });
  it("never overwrites a newer save from another device", async () => {
    const { db, saver, replaced } = setup();
    saver.push(plan("a"));
    await pass(2000);
    db.other("phone");
    saver.push(plan("laptop"));
    await pass(2000);
    expect([db.name, replaced]).toEqual(["phone", ["phone"]]);
    saver.push(plan("later"));
    await pass(2000);
    expect(db.name).toBe("later");
  });
  it("a save whose answer got lost is not a conflict", async () => {
    const { db, saver, replaced, log } = setup();
    db.loseAnswer = true;
    saver.push(plan("a"));
    await pass(10_000);
    expect([db.name, db.writes, replaced, log.at(-1)]).toEqual(["a", 1, [], "saved"]);
  });
  it("flush saves at once, and reports failure", async () => {
    const { db, saver } = setup();
    saver.push(plan("a"));
    const done = saver.flush();
    await pass(60);
    expect([await done, db.name]).toEqual([true, "a"]);
    db.down = true;
    saver.push(plan("b"));
    const failed = saver.flush();
    await pass(60);
    expect(await failed).toBe(false);
  });
});
