import { describe, expect, it } from "vitest";
import { algorithms, demoState, newChapter } from "../src/data/demo";
import { addDays } from "../src/lib/dates";
import { judge } from "../src/lib/difficulty";
import { findChapters } from "../src/lib/outline";
import { finish, finishesChapter, findChapter, tick, timeSoFar, untick } from "../src/lib/progress";
import { clock, clockTimes, makeSchedule } from "../src/lib/schedule";
import { emptyState, parseState } from "../src/lib/storage";
import { toCalendar } from "../src/lib/ics";
import type { AppState, Difficulty, Knows, Schedule } from "../src/types";

const today = "2026-05-10";
const RANK = { Hard: 3, Medium: 2, Easy: 1 };
const minutes = (d: Schedule["days"][number]) => d.sessions.reduce((s, x) => s + x.minutes, 0);

function check(s: AppState, p: Schedule) {
  const all = p.days.flatMap((d, i) => d.sessions.map((x) => ({ ...x, d: i, date: d.date })));
  p.days.forEach((d) => expect(minutes(d)).toBeLessThanOrEqual(d.capacity));
  for (const sp of p.subjects) for (const c of sp.subject.chapters) {
    const study = all.filter((x) => x.chapterId === c.id && x.kind === "study");
    const share = study.reduce((t, x) => t + x.share, 0) + s.log.filter((l) => l.chapterId === c.id && l.kind === "study").reduce((t, l) => t + l.share, 0);
    // Everything is planned to the end, or named as not fitting.
    if (c.actualMinutes == null && !sp.unfinished.includes(c.id)) expect(share).toBeGreaterThan(0.98);
    if (sp.unfinished.length) expect(sp.short).toBeGreaterThan(0);
    const last = Math.max(-1, ...study.map((x) => all.indexOf(x)));
    for (const r of all.filter((x) => x.chapterId === c.id && x.kind !== "study")) expect(all.indexOf(r)).toBeGreaterThan(last);
    if (sp.subject.examDate > p.days[0].date) for (const x of all.filter((q) => q.chapterId === c.id)) expect(x.date < sp.subject.examDate).toBe(true);
  }
}

describe("normal days", () => {
  const s = demoState(today, "normal");
  const p = makeSchedule(s, today);
  it("is a valid schedule", () => { check(s, p); expect(p.subjects.every((x) => x.short === 0)).toBe(true); });
  it("mixes subjects in one day", () =>
    expect(p.days.slice(0, 7).filter((d) => new Set(d.sessions.map((x) => x.subjectId)).size >= 2).length).toBeGreaterThanOrEqual(5));
  it("goes from hard to easy between subjects, with reviews last", () => {
    for (const d of p.days) {
      const study = d.sessions.filter((x) => x.kind === "study");
      expect(d.sessions.slice(0, study.length)).toEqual(study);
      for (let i = 1; i < study.length; i++) if (study[i].subjectId !== study[i - 1].subjectId)
        expect(RANK[findChapter(s, study[i].chapterId)!.difficulty]).toBeLessThanOrEqual(RANK[findChapter(s, study[i - 1].chapterId)!.difficulty]);
    }
  });
  it("hard chapters get longer blocks than easy ones on the same day", () => {
    const d = p.days[1];
    const total = (id: string) => d.sessions.filter((x) => x.chapterId === id).reduce((t, x) => t + x.minutes, 0);
    const ids = [...new Set(d.sessions.filter((x) => x.kind === "study").map((x) => x.chapterId))];
    expect(total(ids[0])).toBeGreaterThan(total(ids[ids.length - 1]));
  });
  it("works with no exam dates and with days off", () => {
    const t = demoState(today, "normal");
    t.subjects.forEach((x) => { x.examDate = ""; });
    t.profile.minutes = [0, 60, 60, 0, 60, 0, 0];
    const q = makeSchedule(t, today);
    check(t, q);
    expect(minutes(q.days[0])).toBe(0);
  });
  it("late at night only uses what is left of the day", () => {
    expect(minutes(makeSchedule(s, today, 23 * 60).days[0])).toBeLessThanOrEqual(50);
    expect(minutes(makeSchedule(demoState(today, "exam"), today, 23 * 60).days[0])).toBe(120);
  });
  it("no time at all doesn't hang", () => {
    const t = demoState(today, "normal");
    t.profile.minutes = Array(7).fill(0);
    expect(makeSchedule(t, today).days.every((d) => d.sessions.length === 0)).toBe(true);
  });
});

describe("exam mode", () => {
  it("one subject alone gives the worked example", () => {
    const s = demoState(today, "exam");
    s.subjects = [algorithms(today)];
    s.profile.minutes = Array(7).fill(150);
    const p = makeSchedule(s, today);
    expect([p.needed, p.available, p.subjects[0].plan!.fits]).toEqual([780, 750, true]);
    expect(p.subjects[0].plan!.changes).toEqual(["NP-completeness gets one revision instead of two."]);
  });
  it("shares the days between exams and cuts fairly", () => {
    const s = demoState(today, "exam");
    s.subjects.forEach((x) => { x.examDate = addDays(today, 4); });
    const p = makeSchedule(s, today);
    check(s, p);
    for (const x of p.subjects) expect(p.days.flatMap((d) => d.sessions).some((q) => q.subjectId === x.subject.id)).toBe(true);
  });
  it("a subject without a date waits", () => {
    const s = demoState(today, "exam");
    s.subjects[0].examDate = "";
    expect(makeSchedule(s, today).waiting[0].why).toBe("date");
  });
});

it("ticking, finishing, timing and undoing", () => {
  let s = demoState(today, "normal");
  const start = JSON.stringify(s);
  for (let i = 0; i < 40 && !s.subjects.some((q) => q.chapters.some((c) => c.finishedOn)); i++) {
    const p = makeSchedule(s, today);
    const x = p.days.flatMap((d) => d.sessions).find((q) => q.kind === "study")!;
    s = finishesChapter(p, x) ? finish(s, x, timeSoFar(s, x, 33), 33, today) : tick(s, x, 33, today);
  }
  const done = s.subjects.flatMap((q) => q.chapters).find((c) => c.finishedOn)!;
  expect(done.actualMinutes! % 33).toBe(0);
  check(s, makeSchedule(s, addDays(today, 1)));
  for (const l of [...s.log]) s = untick(s, l.id);
  expect(JSON.stringify(s)).toBe(start);
});

it("1,000 random timetables never break a rule", () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 1000; i++) {
    const s: AppState = { ...emptyState() };
    s.profile = { ...s.profile, mode: pick(["normal", "exam"]), minutes: Array.from({ length: 7 }, () => pick([0, 30, 60, 120, 180, 300])) };
    s.subjects = Array.from({ length: pick([1, 2, 3, 6]) }, (_, k) => ({
      id: `s${k}`, name: `S${k}`, color: k, buildsOn: rnd() < 0.5, planStart: today,
      examDate: rnd() < 0.3 ? "" : addDays(today, Math.floor(rnd() * 25)),
      chapters: judge(Array.from({ length: pick([1, 3, 8]) }, (_, j) => newChapter(j + 1, {
        id: `s${k}c${j}`, name: `C${j}`, pages: 1 + Math.floor(rnd() * 60), words: Math.floor(rnd() * 12000), score: 1.5 + rnd(),
        knows: pick<Knows>(["new", "seen", "know"]), starred: rnd() < 0.3, problems: rnd() < 0.4, opinion: pick<Difficulty | null>(["Easy", "Hard", null]),
      }))),
    }));
    let state = s;
    for (let step = 0; step < 3; step++) {
      const day = addDays(today, step);
      const p = makeSchedule(state, day);
      check({ ...state }, p);
      for (const x of p.days[0]?.sessions.slice(0, 2) ?? []) {
        const now = makeSchedule(state, day);
        const same = now.days.flatMap((d) => d.sessions).find((q) => q.chapterId === x.chapterId && q.kind === x.kind);
        if (same) state = finishesChapter(now, same) ? finish(state, same, timeSoFar(state, same, null), null, day) : tick(state, same, null, day);
      }
    }
  }
});

it("clock times have breaks and roll past midnight", () => {
  expect(clockTimes([{ minutes: 50 }, { minutes: 30 }], "17:00")).toEqual([{ start: 1020, end: 1070 }, { start: 1080, end: 1110 }]);
  expect(clockTimes([{ minutes: 50 }], "17:00", 1033)[0].start).toBe(1035);
  expect(clock(1450)).toBe("00:10");
});

it("calendar file", () => {
  const s = demoState(today, "normal");
  s.profile.startTime = "23:30";
  const f = toCalendar(s, makeSchedule(s, today), new Date(0));
  expect(f).toContain("DTSTART:20260510T233000");
  expect(f).toContain("DTSTART:20260511T0");
  expect(f.match(/BEGIN:VEVENT/g)!.length).toBe(f.match(/END:VEVENT/g)!.length);
});

it("backups are checked before they are used", () => {
  const s = demoState(today, "normal");
  expect(parseState(JSON.stringify(s))!.subjects.length).toBe(3);
  for (const bad of ["", "{}", "[]", '{"version":2,"subjects":[{}],"log":[],"profile":{"minutes":[1,1,1,1,1,1,1]}}']) expect(parseState(bad)).toBeNull();
});

it("finds chapters from bookmarks and from headings", () => {
  const outline = [
    { level: 0, title: "Contents", page: 2 }, { level: 0, title: "Chapter 1 — ForcesChapter 1 — Forces", page: 5 },
    { level: 1, title: "1.1 Basics", page: 6 }, { level: 0, title: "Chapter 2 — Beams", page: 20 }, { level: 0, title: "Index", page: 40 },
  ];
  expect(findChapters(outline, Array(45).fill(""))).toEqual([{ title: "Forces", from: 5, to: 19 }, { title: "Beams", from: 20, to: 39 }]);
  const pages = Array(60).fill("text");
  pages[4] = "Chapter 1\nHeat"; pages[30] = "Chapter 2\nWork"; pages[31] = "Chapter 2\nWork";
  expect(findChapters([], pages)).toEqual([{ title: "Heat", from: 5, to: 30 }, { title: "Work", from: 31, to: 60 }]);
  expect(findChapters([], Array(10).fill("Chapter 1"))).toEqual([]);
});
