import type {
  Chapter, Day, LeftOut, LogEntry, Plan, PlannedChapter, Session, Subject, Pace,
} from "../types";
import { addDays, daysBetween, formatMinutes } from "./dates";
import { revisionMinutes, roundUp5, skimMinutes, studyMinutes } from "./time";

const MAX_SESSION = 50;

export function priority(c: Chapter): number {
  return (c.starred ? 2 : 0)
    + { Easy: 0, Medium: 1, Hard: 2 }[c.difficulty]
    + { know: 0, seen: 1, new: 2 }[c.knows];
}

export function orderChapters(chapters: Chapter[], buildsOn: boolean): Chapter[] {
  return [...chapters].sort((a, b) =>
    (buildsOn ? 0 : priority(b) - priority(a)) || a.order - b.order);
}

export function revisionCount(c: Chapter, planDays: number): 0 | 1 | 2 {
  const important = c.difficulty === "Hard" || c.starred;
  if (important && c.knows !== "know" && planDays >= 3) return 2;
  if (!c.starred && (c.difficulty === "Easy" || c.knows === "know")) return 0;
  return 1;
}

export function reasonFor(c: Chapter, all: Chapter[], isFirst: boolean, buildsOn: boolean): string {
  const facts: string[] = [];
  const hardOnes = all.filter((x) => x.difficulty === "Hard").length;
  if (c.difficulty === "Hard") facts.push(hardOnes === 1 && all.length > 1 ? "is your hardest chapter" : hardOnes === all.length ? "is hard" : "is one of your hardest chapters");
  if (c.difficulty === "Easy") facts.push("is one of the easier chapters");
  if (c.difficulty === "Medium") facts.push("is of medium difficulty");
  if (c.starred) facts.push("was stressed by your professor");
  if (c.problems) facts.push("has problems to work through");
  const average = all.reduce((s, x) => s + x.pages, 0) / all.length;
  const pages = `${c.pages} ${c.pages === 1 ? "page" : "pages"}`;
  if (all.length > 1 && c.pages >= average * 1.2) facts.push(`is long (${pages})`);
  else if (all.length > 1 && c.pages <= average * 0.7) facts.push(`is short (${pages})`);
  facts.push({ new: "is new to you", seen: "is something you've seen before", know: "is something you already know" }[c.knows]);
  const list = facts.length === 1 ? facts[0] : `${facts.slice(0, -1).join(", ")}, and ${facts[facts.length - 1]}`;
  let end = "";
  if (isFirst) end = buildsOn ? " Start here, because the later chapters build on it." : " Start here.";
  return `${c.name} ${list}.${end}`;
}

/** Splits one stretch of study into even sessions of at most 50 minutes. */
export function splitEvenly(minutes: number): number[] {
  const n = Math.ceil(minutes / MAX_SESSION);
  const units = Math.round(minutes / 5);
  return Array.from({ length: n }, (_, i) =>
    (Math.floor(units / n) + (i < units % n ? 1 : 0)) * 5);
}

type Item = PlannedChapter & {
  /** Minutes of study still to do, and what the whole chapter counts as. */
  left: number;
  total: number;
  early: boolean;
  final: boolean;
};

export const real = (l: LogEntry) => l.spent ?? l.minutes;

/** Minutes really used on a day, including any overrun of a chapter finished that day. */
export function minutesUsed(date: string, log: LogEntry[], chapters: Chapter[]): number {
  const today = log.filter((l) => l.date === date);
  let used = today.filter((l) => l.kind !== "study").reduce((s, l) => s + real(l), 0);
  const studied = new Set(today.filter((l) => l.kind === "study").map((l) => l.chapterId));
  for (const id of studied) {
    const c = chapters.find((x) => x.id === id);
    const sum = (list: LogEntry[]) => list
      .filter((l) => l.kind === "study" && l.chapterId === id).reduce((s, l) => s + real(l), 0);
    used += c?.actualMinutes != null && c.finishedOn === date
      ? Math.max(0, c.actualMinutes - sum(log.filter((l) => l.date !== date)))
      : sum(today);
  }
  return used;
}

type Built = { days: Day[]; left: Map<string, number>; missed: Item[]; merged: Item[] };

/** Puts everything on the calendar. Says what didn't fit instead of going over a day. */
function build(items: Item[], capacities: number[], dates: string[], today: string, minPart: number): Built {
  const last = capacities.length - 1;
  const free = [...capacities];
  const finals: Session[][] = capacities.map(() => []);
  const finalDay = new Map<string, number>();
  const missed: Item[] = [];
  const merged: Item[] = [];
  const revision = (it: Item, kind: Session["kind"]): Session => ({
    chapterId: it.chapter.id, kind, minutes: it.revisionMinutes, part: 1, parts: 1, skim: false, share: 0,
  });

  // 1. Save time at the end for final revisions. If they don't all fit on the
  // last day, the chapters studied first are revised a day earlier.
  for (const it of items.filter((i) => i.final).reverse()) {
    let d = last;
    while (d >= 0 && free[d] < it.revisionMinutes) d--;
    if (d < 0) { missed.push(it); continue; }
    free[d] -= it.revisionMinutes;
    finals[d].unshift(revision(it, "revise-final"));
    finalDay.set(it.chapter.id, d);
  }

  // 2. Fill the days in order.
  const left = new Map(items.map((i) => [i.chapter.id, i.left]));
  const studySessions: Session[][] = capacities.map(() => []);
  const due: { it: Item; day: number }[] = items
    .filter((i) => i.early && i.left === 0)
    .map((it) => ({ it, day: Math.max(0, daysBetween(today, addDays(it.chapter.finishedOn ?? today, 1))) }));
  const queue = items.filter((i) => i.left > 0);

  for (let d = 0; d <= last; d++) {
    for (const e of [...due]) {
      if (e.day > d) continue;
      const end = finalDay.get(e.it.chapter.id) ?? last;
      if (d >= end) {
        merged.push(e.it);
      } else if (free[d] >= e.it.revisionMinutes) {
        free[d] -= e.it.revisionMinutes;
        studySessions[d].push(revision(e.it, "revise-early"));
      } else continue;
      due.splice(due.indexOf(e), 1);
    }
    while (queue.length > 0) {
      const it = queue[0];
      const id = it.chapter.id;
      const need = left.get(id)!;
      let chunk = Math.min(need, free[d]);
      if (chunk <= 0) break;
      if (chunk < need) {
        // Avoid leaving a tiny piece on either side of midnight.
        if (need - chunk < minPart) chunk = need - minPart;
        if (chunk < minPart) break;
      }
      for (const minutes of splitEvenly(chunk)) {
        studySessions[d].push({
          chapterId: id, kind: "study", minutes, part: 0, parts: 0, skim: it.mode === "skim",
          share: minutes / it.total,
        });
      }
      free[d] -= chunk;
      left.set(id, need - chunk);
      if (chunk < need) break;
      queue.shift();
      if (it.early) due.push({ it, day: d + 1 });
      // A revision that comes before the chapter is finished is no use.
      const f = finalDay.get(id);
      if (f !== undefined && f < d) {
        finals[f] = finals[f].filter((s) => s.chapterId !== id);
        missed.push(it);
      }
    }
  }
  for (const e of due) if (!merged.includes(e.it)) merged.push(e.it);

  return {
    days: dates.map((date, d) => ({ date, capacity: capacities[d], sessions: [...studySessions[d], ...finals[d]] })),
    left, missed, merged,
  };
}

const failed = (b: Built) => b.missed.length > 0 || [...b.left.values()].some((m) => m > 0);

function numberParts(days: Day[], log: LogEntry[]) {
  const seen = new Map<string, number>();
  const count = (id: string) => { const n = (seen.get(id) ?? 0) + 1; seen.set(id, n); return n; };
  for (const l of log) if (l.kind === "study") count(l.chapterId);
  const study = days.flatMap((d) => d.sessions).filter((s) => s.kind === "study");
  for (const s of study) s.part = count(s.chapterId);
  for (const s of study) s.parts = seen.get(s.chapterId)!;
}

/**
 * Builds the exam plan for one subject, from today. `capacities` has one entry for
 * each day before the exam. Called again after every change, so days
 * that were missed and chapters that ran late are always taken into account.
 */
export function makePlan(subject: Subject, log: LogEntry[], capacities: number[], pace: Pace, today: string): Plan {
  const { chapters } = subject;
  const dayCount = capacities.length;
  const start = subject.planStart && subject.planStart < today ? subject.planStart : today;
  const planDays = Math.max(dayCount, daysBetween(start, subject.examDate));
  const dates = Array.from({ length: dayCount }, (_, i) => addDays(today, i));

  const ordered = orderChapters(chapters, subject.buildsOn);
  const firstOpen = ordered.find((c) => c.actualMinutes == null);
  const revised = (id: string, kind: string) => log.some((l) => l.chapterId === id && l.kind === kind);

  const items: Item[] = ordered.map((chapter) => {
    const study = studyMinutes(chapter, pace);
    const done = chapter.actualMinutes != null;
    const revisions = chapter.skimmed ? 0 : revisionCount(chapter, planDays);
    const it: Item = {
      chapter, priority: priority(chapter), studyMinutes: study, mode: chapter.skimmed ? "skim" : "study",
      revisions, revisionMinutes: revisionMinutes(study), skimMinutes: skimMinutes(study), done,
      reason: reasonFor(chapter, chapters, chapter === firstOpen, subject.buildsOn),
      left: 0, total: study,
      early: revisions === 2 && !revised(chapter.id, "revise-early"),
      final: revisions >= 1 && !revised(chapter.id, "revise-final"),
    };
    setTotal(it, study, log);
    return it;
  });

  const need = () => items.reduce((s, i) =>
    s + i.left + (i.early ? i.revisionMinutes : 0) + (i.final ? i.revisionMinutes : 0), 0);
  const needed = need();
  const available = capacities.reduce((s, c) => s + c, 0);

  /** The tidiest schedule that works, or null. */
  const attempt = (): Built | null => {
    if (need() > available) return null;
    for (const minPart of [15, 10, 5]) {
      const b = build(items, capacities, dates, today, minPart);
      if (!failed(b)) return b;
    }
    return null;
  };

  const changes: string[] = [];
  const lowestFirst = [...items].sort((a, b) => a.priority - b.priority || b.chapter.order - a.chapter.order);
  let built = attempt();

  // Cut 1: drop second revisions, lowest priority first.
  for (const it of lowestFirst) {
    if (built) break;
    if (!it.early) continue;
    it.early = false;
    it.revisions = 1;
    changes.push(`${it.chapter.name} gets one revision instead of two.`);
    built = attempt();
  }
  // Cut 2: skim chapters without a star, lowest priority first.
  for (const it of lowestFirst) {
    if (built) break;
    if (it.chapter.starred || it.done || it.mode === "skim") continue;
    const before = it.left;
    it.mode = "skim";
    it.revisions = 0;
    it.final = false;
    setTotal(it, skimMinutes(it.studyMinutes), log);
    changes.push(`${it.chapter.name} is skim only: ${formatMinutes(it.left)} instead of ${formatMinutes(before)}.`);
    built = attempt();
  }

  const fits = built !== null;
  const short = fits ? 0 : Math.max(0, need() - available);
  const leftOut: LeftOut[] = [];
  if (!built) {
    // Best use of the time: study in order, and only revise what gets finished.
    for (;;) {
      built = build(items, capacities, dates, today, 5);
      const useless = items.filter((i) => i.final && (built!.left.get(i.chapter.id)! > 0 || built!.missed.includes(i)));
      if (useless.length === 0) break;
      // Free one revision at a time, least useful first, so nothing is given up too early.
      const it = useless[useless.length - 1];
      it.final = false;
      leftOut.push({ chapterId: it.chapter.id, minutes: it.revisionMinutes, what: "revision" });
    }
    for (const it of items) {
      const m = built.left.get(it.chapter.id)!;
      if (m > 0) leftOut.push({ chapterId: it.chapter.id, minutes: m, what: "study" });
    }
  }
  for (const it of built.merged) {
    it.revisions = 1;
    changes.push(`${it.chapter.name} gets one revision, because there is no free day for a second one.`);
  }

  numberParts(built.days, log);
  return {
    order: items.map(({ left: _l, total: _t, early: _e, final: _f, ...rest }) => rest),
    days: built.days, needed, available, fits, short, changes, leftOut, pace,
  };
}

function setTotal(it: Item, total: number, log: LogEntry[]) {
  it.total = total;
  const share = log.filter((l) => l.kind === "study" && l.chapterId === it.chapter.id)
    .reduce((s, l) => s + l.share, 0);
  it.left = it.done ? 0 : Math.max(0, roundUp5(total * (1 - share)));
}
