import type { Chapter, DaySession, Difficulty, LogEntry, ScheduleDay, SessionKind, Subject, Pace } from "../types";
import { addDays, daysBetween } from "./dates";
import { orderChapters, splitEvenly } from "./planner";
import { revisionMinutes, roundUp5, studyMinutes } from "./time";

// Normal days: a weekly timetable that mixes subjects.
//
// Every day:
//  1. Subjects earn time by how much work they have left, so big and hard subjects
//     get more of the week. A closer exam counts for more.
//  2. The day opens with one hard chapter, while the student is fresh, and then
//     moves to easier ones. A second hard chapter is used only if nothing else is left.
//  3. Short reviews close the day: after 1 day for hard chapters, after 7 for
//     hard and medium ones.

const LONGEST = 366;
const DEFAULT_WEEKS = 8;
const MIN_BLOCK = 20;
const RANK: Record<Difficulty, number> = { Hard: 3, Medium: 2, Easy: 1 };
/** A hard chapter gets a longer block than an easy one on the same day. */
const BLOCK: Record<Difficulty, number> = { Hard: 1.5, Medium: 1.2, Easy: 1 };

type Task = { chapter: Chapter; subject: Subject; total: number; left: number; started: boolean };
type Review = { chapter: Chapter; subject: Subject; kind: SessionKind; minutes: number; due: number };

export const subjectsPerDay = (minutes: number) => (minutes < 60 ? 1 : minutes < 120 ? 2 : minutes < 240 ? 3 : 4);

export type NormalPlan = { days: ScheduleDay[]; needed: Map<string, number>; short: Map<string, number>; unfinished: string[] };

export function planNormal(
  subjects: Subject[], log: LogEntry[], capacityOn: (day: number) => number,
  paceOf: (s: Subject) => Pace, today: string,
): NormalPlan {
  const tasks = new Map<string, Task[]>();
  const reviews: Review[] = [];
  const needed = new Map<string, number>();
  const short = new Map<string, number>();
  const credit = new Map<string, number>();
  const examDay = (s: Subject) => (s.examDate ? daysBetween(today, s.examDate) : Infinity);
  const did = (id: string, kind: SessionKind) => log.some((l) => l.chapterId === id && l.kind === kind);

  const addReviews = (subject: Subject, chapter: Chapter, total: number, finished: number) => {
    if (chapter.difficulty === "Easy" && !chapter.starred) return;
    const minutes = revisionMinutes(total);
    const plan: [SessionKind, number][] = chapter.difficulty === "Hard" || chapter.starred
      ? [["review-day", 1], ["review-week", 7]] : [["review-week", 7]];
    for (const [kind, after] of plan) {
      if (!did(chapter.id, kind)) reviews.push({ chapter, subject, kind, minutes, due: finished + after });
    }
  };

  for (const s of subjects) {
    const pace = paceOf(s);
    const list: Task[] = [];
    let sum = 0;
    for (const chapter of orderChapters(s.chapters, s.buildsOn)) {
      const total = studyMinutes(chapter, pace);
      if (chapter.actualMinutes != null) {
        addReviews(s, chapter, total, daysBetween(today, chapter.finishedOn ?? today));
        continue;
      }
      const share = log.filter((l) => l.kind === "study" && l.chapterId === chapter.id).reduce((t, l) => t + l.share, 0);
      const left = Math.max(5, roundUp5(total * (1 - share)));
      list.push({ chapter, subject: s, total, left, started: share > 0 });
      const important = chapter.difficulty === "Hard" || chapter.starred ? 2 : chapter.difficulty === "Medium" ? 1 : 0;
      sum += left + important * revisionMinutes(total);
    }
    sum += reviews.filter((r) => r.subject === s).reduce((t, r) => t + r.minutes, 0);
    tasks.set(s.id, list);
    needed.set(s.id, sum);
    credit.set(s.id, 0);
  }

  const days: ScheduleDay[] = [];
  const workLeft = (s: Subject) => tasks.get(s.id)!.reduce((t, x) => t + x.left, 0);

  for (let d = 0; d < LONGEST; d++) {
    const active = subjects.filter((s) => workLeft(s) > 0 && examDay(s) > d);
    if (d >= 7 && active.length === 0 && !reviews.some((r) => examDay(r.subject) > d)) break;
    const capacity = capacityOn(d);
    const date = addDays(today, d);
    const day: ScheduleDay = { date, capacity, sessions: [], exams: subjects.filter((s) => s.examDate === date).map((s) => s.id) };
    days.push(day);
    let free = capacity;
    if (free < 10) continue;

    // Reviews that are due, at most a third of the day unless nothing else is left.
    const closing: DaySession[] = [];
    const limit = active.length > 0 ? Math.max(10, capacity / 3) : capacity;
    let reviewed = 0;
    for (const r of [...reviews].sort((a, b) => a.due - b.due)) {
      if (r.due > d) continue;
      if (examDay(r.subject) <= d) { reviews.splice(reviews.indexOf(r), 1); continue; }
      if (closing.some((c) => c.chapterId === r.chapter.id)) continue;
      const minutes = Math.min(r.minutes, Math.floor(capacity / 5) * 5);
      if (reviewed + minutes > limit && !(reviewed === 0 && minutes <= capacity / 2)) continue;
      reviewed += minutes;
      reviews.splice(reviews.indexOf(r), 1);
      closing.push({ chapterId: r.chapter.id, subjectId: r.subject.id, kind: r.kind, minutes, part: 1, parts: 1, skim: false, share: 0 });
    }
    free -= reviewed;

    // Subjects earn time in proportion to the work they have left for each day they have.
    const weight = new Map(active.map((s) => {
      const span = examDay(s) === Infinity ? DEFAULT_WEEKS * 7 : examDay(s) - d;
      return [s.id, workLeft(s) / Math.max(1, span)];
    }));
    const totalWeight = [...weight.values()].reduce((a, b) => a + b, 0);
    for (const s of active) credit.set(s.id, credit.get(s.id)! + (capacity * weight.get(s.id)!) / totalWeight);

    const picks: Task[] = [];
    const give = new Map<Task, number>();

    // An exam that is close gets the minutes it can't do without today.
    let { minutes: required, subjects: urgent } = mustDo(active, d, examDay, workLeft, capacityOn);
    required = Math.min(required, Math.floor(free / 5) * 5);
    while (required >= 5) {
      const t = choose(urgent, tasks, credit, capacity, picks);
      if (!t) break;
      const m = Math.min(t.left, required);
      picks.push(t);
      give.set(t, m);
      required -= m;
    }

    const want = Math.min(subjectsPerDay(free), active.length);
    while (picks.length < want && free >= (picks.length + 1) * MIN_BLOCK) {
      const best = choose(active.filter((s) => !picks.some((p) => p.subject === s)), tasks, credit, capacity, picks);
      if (!best) break;
      picks.push(best);
    }
    if (picks.length === 0 && active.length > 0) {
      const best = choose(active, tasks, credit, capacity, picks);
      if (best && free >= 5) picks.push(best);
    }

    // Share the day out: longer blocks for harder chapters, never more than is left.
    for (const p of picks) if (!give.has(p)) give.set(p, 0);
    let rest = free - [...give.values()].reduce((a, b) => a + b, 0);
    while (rest >= 5) {
      const open = picks.filter((p) => give.get(p)! < p.left);
      if (open.length === 0) {
        // Everything chosen is finished: go on with the next chapter.
        const more = active.flatMap((s) => nextTasks(s, tasks, picks)).filter((t) => !picks.includes(t));
        if (more.length === 0 || (rest < 15 && more.every((t) => t.left > rest))) break;
        const lighter = more.sort((a, b) => credit.get(b.subject.id)! - credit.get(a.subject.id)!
          || RANK[a.chapter.difficulty] - RANK[b.chapter.difficulty])[0];
        picks.push(lighter);
        give.set(lighter, 0);
        continue;
      }
      const next = open.sort((a, b) =>
        give.get(a)! / BLOCK[a.chapter.difficulty] - give.get(b)! / BLOCK[b.chapter.difficulty])[0];
      give.set(next, give.get(next)! + 5);
      rest -= 5;
    }

    tidyBlocks(picks, give);

    // Hardest first. Chapters that build on each other stay in order.
    const chosen = picks.filter((p) => give.get(p)! > 0);
    const byDifficulty = [...chosen].sort((a, b) =>
      RANK[b.chapter.difficulty] - RANK[a.chapter.difficulty] || b.chapter.level - a.chapter.level);
    const sorted: Task[] = [];
    for (const t of byDifficulty) {
      // What it builds on comes right before it.
      const first = t.subject.buildsOn ? chosen.filter((p) => p.subject === t.subject && p.chapter.order < t.chapter.order) : [];
      for (const x of [...first.sort((a, b) => a.chapter.order - b.chapter.order), t]) if (!sorted.includes(x)) sorted.push(x);
    }
    for (const t of sorted) {
      const minutes = give.get(t)!;
      for (const m of splitEvenly(minutes)) {
        day.sessions.push({
          chapterId: t.chapter.id, subjectId: t.subject.id, kind: "study", minutes: m,
          part: 0, parts: 0, skim: false, share: m / t.total,
        });
      }
      t.left -= minutes;
      t.started = true;
      credit.set(t.subject.id, credit.get(t.subject.id)! - minutes);
      if (t.left <= 0) {
        const list = tasks.get(t.subject.id)!;
        list.splice(list.indexOf(t), 1);
        addReviews(t.subject, t.chapter, t.total, d);
      }
    }
    day.sessions.push(...closing);
  }
  for (const s of subjects) short.set(s.id, workLeft(s));
  return { days, needed, short, unfinished: [...tasks.values()].flat().map((t) => t.chapter.id) };
}

/**
 * How many minutes have to happen today so that every exam can still be ready in
 * time, and which subjects they belong to. A tenth of the time is kept as a margin.
 */
function mustDo(active: Subject[], d: number, examDay: (s: Subject) => number, workLeft: (s: Subject) => number, capacityOn: (d: number) => number) {
  const dated = active.filter((s) => examDay(s) < Infinity).sort((a, b) => examDay(a) - examDay(b));
  let work = 0;
  let later = 0;
  let day = d + 1;
  let minutes = 0;
  let subjects: Subject[] = [];
  dated.forEach((s, i) => {
    work += workLeft(s);
    for (; day < examDay(s); day++) later += capacityOn(day);
    const need = roundUp5(work - later * 0.9);
    if (need > minutes) { minutes = need; subjects = dated.slice(0, i + 1); }
  });
  return { minutes, subjects };
}

/** Moves a few minutes between blocks so nothing leaves a 5 or 10 minute scrap behind. */
function tidyBlocks(picks: Task[], give: Map<Task, number>) {
  const scrap = (t: Task, m: number) => (t.left - m > 0 && t.left - m < 15) || (m > 0 && m < 15 && t.left > m);
  const move = (from: Task, to: Task, m: number) => {
    const a = give.get(from)! - m;
    const b = give.get(to)! + m;
    if (a < 0 || b > to.left || scrap(from, a) || scrap(to, b)) return false;
    give.set(from, a);
    give.set(to, b);
    return true;
  };
  for (const t of picks) {
    const m = give.get(t)!;
    if (!scrap(t, m)) continue;
    const others = picks.filter((o) => o !== t).sort((a, b) => give.get(b)! - give.get(a)!);
    // Finish the chapter, or else give a tiny start away.
    if (others.some((o) => move(o, t, t.left - m)) || others.some((o) => move(t, o, m))) continue;
    // Otherwise stop a little earlier, so a proper block is left for another day.
    if (m > 0 && t.left - m < 15 && t.left >= 30) give.set(t, t.left - 15);
  }
}

/** What a subject could do next. In order if its chapters build on each other. */
function nextTasks(s: Subject, tasks: Map<string, Task[]>, picks: Task[]): Task[] {
  const open = tasks.get(s.id)!.filter((t) => !picks.includes(t));
  if (open.length === 0) return [];
  if (s.buildsOn) return [open[0]];
  // Finish what was started before opening something new.
  const started = open.filter((t) => t.started);
  return started.length > 0 ? started : open;
}

function choose(subjects: Subject[], tasks: Map<string, Task[]>, credit: Map<string, number>, capacity: number, picks: Task[]): Task | null {
  const hard = picks.some((p) => p.chapter.difficulty === "Hard");
  let best: Task | null = null;
  let top = -Infinity;
  for (const s of subjects) {
    nextTasks(s, tasks, picks).forEach((t, i) => {
      const rank = RANK[t.chapter.difficulty];
      // Open with something hard, then balance it with something easier.
      const fit = hard ? (rank === 3 ? -1 : 0.2 * (3 - rank)) : 0.35 * rank;
      const value = credit.get(s.id)! / Math.max(1, capacity) + fit - i * 0.01;
      if (value > top) { top = value; best = t; }
    });
  }
  return best;
}
