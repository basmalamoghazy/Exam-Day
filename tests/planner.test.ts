import { describe, expect, it } from "vitest";
import { algorithms, newChapter } from "../src/data/demo";
import { addDays, daysBetween, formatMinutes } from "../src/lib/dates";
import { makePlan as plan, minutesUsed } from "../src/lib/planner";
import { paceFrom, studyMinutes } from "../src/lib/time";
import type { Difficulty, Knows, LogEntry, Plan, Subject } from "../src/types";

const today = "2026-05-10";
type One = { subject: Subject; chapters: Subject["chapters"]; log: LogEntry[]; profile: { dailyMinutes: number } };
const demo = (): One => { const subject = algorithms(today); return { subject, chapters: subject.chapters, log: [], profile: { dailyMinutes: 150 } }; };
/** One subject on its own, with the same time every day. */
function makePlan(s: One, day: string): Plan {
  const subject = { ...s.subject, chapters: s.chapters };
  const used = minutesUsed(day, s.log, s.chapters);
  const caps = Array.from({ length: Math.max(1, daysBetween(day, subject.examDate)) }, (_, i) =>
    i === 0 ? Math.max(0, Math.floor((s.profile.dailyMinutes - used) / 5) * 5) : s.profile.dailyMinutes);
  return plan(subject, s.log, caps, paceFrom(s.chapters), day);
}
const names = (p: Plan) => p.order.map((o) => o.chapter.name);
const dayTotal = (p: Plan, d: number) => p.days[d].sessions.reduce((s, x) => s + x.minutes, 0);

/** Things that must be true of every plan, whatever the input. */
function checkPlan(s: One, p: Plan) {
  p.days.forEach((d, i) => expect(dayTotal(p, i)).toBeLessThanOrEqual(d.capacity));
  const all = p.days.flatMap((d, i) => d.sessions.map((x) => ({ ...x, d: i })));
  for (const x of all) {
    expect(x.minutes).toBeGreaterThan(0);
    expect(x.minutes).toBeLessThanOrEqual(50);
  }
  for (const c of s.chapters) {
    const mine = all.filter((x) => x.chapterId === c.id);
    const study = mine.filter((x) => x.kind === "study");
    // Never dropped silently.
    const listed = p.leftOut.some((l) => l.chapterId === c.id);
    expect(study.length > 0 || listed || c.actualMinutes != null).toBe(true);
    if (p.fits) expect(listed).toBe(false);
    // Never revised before it is finished.
    const lastStudy = Math.max(-1, ...study.map((x) => all.indexOf(x)));
    for (const r of mine.filter((x) => x.kind !== "study")) expect(all.indexOf(r)).toBeGreaterThan(lastStudy);
    expect(mine.filter((x) => x.kind === "revise-final").length).toBeLessThanOrEqual(1);
    expect(mine.filter((x) => x.kind === "revise-early").length).toBeLessThanOrEqual(1);
  }
  if (!p.fits) expect(p.leftOut.length).toBeGreaterThan(0);
}

describe("worked example from the plan", () => {
  const s = demo();
  const p = makePlan(s, today);
  it("study times", () => expect(s.chapters.map((c) => studyMinutes(c))).toEqual([20, 45, 165, 150, 55, 140]));
  it("needed and available", () => expect([p.needed, p.available]).toEqual([780, 750]));
  it("one change, then it fits", () => {
    expect(p.changes).toEqual(["NP-completeness gets one revision instead of two."]);
    expect(p.fits).toBe(true);
    expect(p.days.reduce((t, _, i) => t + dayTotal(p, i), 0)).toBe(750);
  });
  it("order 3, 4, 6, 5, 2, 1", () => expect(p.order.map((o) => o.chapter.order)).toEqual([3, 4, 6, 5, 2, 1]));
  it("no need to revise: chapter 1 only", () =>
    expect(p.order.filter((o) => o.revisions === 0).map((o) => o.chapter.order)).toEqual([1]));
  it("is a valid schedule", () => checkPlan(s, p));
  it("reason", () => expect(p.order[0].reason).toBe(
    "Graphs is one of your hardest chapters, was stressed by your professor, is long (52 pages), and is new to you. Start here."));
});

it("at 1 hour a day the example is 2 h 55 min short, as in the plan's message", () => {
  const s = demo();
  s.profile.dailyMinutes = 60;
  const p = makePlan(s, today);
  expect(formatMinutes(p.short)).toBe("2 h 55 min");
  checkPlan(s, p);
});

it("keeps chapter order when chapters build on each other", () => {
  const s = demo();
  s.subject.buildsOn = true;
  const p = makePlan(s, today);
  expect(names(p)).toEqual(s.chapters.map((c) => c.name));
  checkPlan(s, p);
});

it.each([0, 1, 2, 3, 30])("exam in %i days", (n) => {
  const s = demo();
  s.subject.examDate = addDays(today, n);
  const p = makePlan(s, today);
  expect(p.days.length).toBe(Math.max(1, n));
  if (n < 3) expect(p.days.flatMap((d) => d.sessions).some((x) => x.kind === "revise-early")).toBe(false);
  checkPlan(s, p);
});

it("problem-heavy chapters take longer, others are unchanged", () => {
  const c = demo().chapters[2];
  expect(studyMinutes({ ...c, problems: true })).toBe(245);
});

describe("ticking and pace", () => {
  function finishFirst(actual: number): One {
    const s = demo();
    const p = makePlan(s, today);
    const g = s.chapters[2];
    for (const d of p.days) for (const x of d.sessions)
      if (x.chapterId === g.id && x.kind === "study")
        s.log.push({ id: String(s.log.length), date: today, chapterId: g.id, kind: "study", minutes: x.minutes, share: x.share, spent: null });
    Object.assign(g, { actualMinutes: actual, estimatedMinutes: 165, finishedOn: today });
    return s;
  }
  it("a slow chapter makes the rest longer", () => {
    const s = finishFirst(247.5);
    expect(paceFrom(s.chapters)).toBe(1.5);
    const p = makePlan(s, addDays(today, 2));
    expect(p.order.find((o) => o.chapter.order === 4)!.studyMinutes).toBe(225);
    checkPlan(s, p);
  });
  it("pace stays between 0.5 and 2", () => {
    expect(paceFrom(finishFirst(5).chapters)).toBe(0.5);
    expect(paceFrom(finishFirst(5000).chapters)).toBe(2);
  });
  it("one ticked part keeps the rest of today and the numbering", () => {
    const s = demo();
    const x = makePlan(s, today).days[0].sessions[0];
    s.log.push({ id: "1", date: today, chapterId: x.chapterId, kind: "study", minutes: x.minutes, share: x.share, spent: null });
    const p = makePlan(s, today);
    expect([p.needed, p.available]).toEqual([730, 700]);
    expect(p.days[0].sessions[0].part).toBe(2);
    checkPlan(s, p);
  });
});

it("2,000 random plans never break a rule", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 2000; i++) {
    const s = demo();
    s.subject.examDate = addDays(today, Math.floor(rnd() * 31));
    s.subject.buildsOn = rnd() < 0.5;
    s.profile.dailyMinutes = pick([30, 45, 60, 120, 180, 300, 600]);
    s.chapters = Array.from({ length: pick([1, 2, 5, 9, 20]) }, (_, k) => newChapter(k + 1, {
      id: `r${k}`, name: `Ch ${k + 1}`, pages: 1 + Math.floor(rnd() * 80), words: rnd() < 0.5 ? 0 : Math.floor(rnd() * 20000),
      difficulty: pick<Difficulty>(["Easy", "Medium", "Hard"]), knows: pick<Knows>(["new", "seen", "know"]),
      starred: rnd() < 0.3, problems: rnd() < 0.4,
    }));
    // Work through it day by day, ticking some sessions.
    let day = today;
    for (let step = 0; step < 4 && day <= s.subject.examDate; step++) {
      const p = makePlan(s, day);
      checkPlan(s, p);
      const ticked = new Set<unknown>();
      for (const x of p.days[0].sessions.filter(() => rnd() < 0.8)) {
        const c = s.chapters.find((q) => q.id === x.chapterId)!;
        const rest = p.days.flatMap((d) => d.sessions).filter((q) => q.chapterId === c.id && q.kind === "study" && !ticked.has(q));
        ticked.add(x);
        if (x.kind !== "study" && rest.length > 0) continue;
        s.log.push({ id: `${s.log.length}`, date: day, chapterId: c.id, kind: x.kind, minutes: x.minutes, share: x.share, spent: null });
        if (x.kind === "study" && rest.length === 1 && !p.leftOut.some((l) => l.chapterId === c.id && l.what === "study")) {
          Object.assign(c, { actualMinutes: Math.round(x.minutes * (0.5 + rnd() * 2)), estimatedMinutes: x.minutes, finishedOn: day });
        }
      }
      day = addDays(day, 1);
    }
  }
});
