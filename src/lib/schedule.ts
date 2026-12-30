import type { AppState, DaySession, LogEntry, Plan, Schedule, ScheduleDay, Subject, SubjectPlan } from "../types";
import { addDays, daysBetween } from "./dates";
import { planNormal } from "./normal";
import { makePlan, minutesUsed } from "./planner";
import { paceModel, paceOf } from "./pace";

/** Study minutes left on a day, `d` days from today. */
function capacityFor(state: AppState, today: string, now: number) {
  const used = minutesUsed(today, state.log, state.subjects.flatMap((s) => s.chapters));
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return (d: number) => {
    const full = state.profile.minutes[(weekday + d) % 7] ?? 0;
    if (d > 0) return full;
    // On normal days nobody should be sent to study past midnight. Exam nights may need it.
    const awake = state.profile.mode === "normal" ? (1440 - now) * 0.85 : Infinity;
    return Math.max(0, Math.floor(Math.min(full - used, awake) / 5) * 5);
  };
}

/** One schedule for every subject, sharing the same daily time. `now` is minutes after midnight. */
export function makeSchedule(state: AppState, today: string, now = 0): Schedule {
  const mode = state.profile.mode;
  const waiting: Schedule["waiting"] = [];
  const active: Subject[] = [];
  for (const s of state.subjects) {
    const subject = { ...s, chapters: s.chapters.filter((c) => c.pages > 0) };
    if (subject.examDate && subject.examDate < today) waiting.push({ subject: s, why: "passed" });
    else if (subject.chapters.length === 0) waiting.push({ subject: s, why: "chapters" });
    else if (mode === "exam" && !subject.examDate) waiting.push({ subject: s, why: "date" });
    else active.push(subject);
  }
  const capacity = capacityFor(state, today, now);
  const schedule = mode === "normal" ? normalSchedule(state, active, capacity, today) : examSchedule(state, active, capacity, today);
  numberParts(schedule.days, state.log);
  return { mode, ...schedule, waiting };
}

type Result = Omit<Schedule, "mode" | "waiting">;

function lastDayOf(days: ScheduleDay[], id: string): string | null {
  return days.reduce<string | null>((last, d) => (d.sessions.some((x) => x.subjectId === id) ? d.date : last), null);
}

function normalSchedule(state: AppState, active: Subject[], capacity: (d: number) => number, today: string): Result {
  const model = paceModel(state);
  const { days, needed, short, unfinished } = planNormal(active, state.log, capacity, (s) => paceOf(state, s, model), today);
  const subjects: SubjectPlan[] = active.map((subject) => ({
    subject, plan: null, needed: needed.get(subject.id)!, endsOn: lastDayOf(days, subject.id), short: short.get(subject.id)!,
    unfinished: subject.chapters.map((c) => c.id).filter((id) => unfinished.includes(id)),
  }));
  return {
    days, subjects,
    needed: subjects.reduce((s, x) => s + x.needed, 0),
    available: Array.from({ length: 7 }, (_, d) => capacity(d)).reduce((a, b) => a + b, 0),
  };
}

const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);

/**
 * Exam mode: the closest exam comes first. When there isn't time for everything, every
 * subject competing for the same days is cut by the same share, so none is abandoned.
 */
function examSchedule(state: AppState, active: Subject[], capacity: (d: number) => number, today: string): Result {
  const model = paceModel(state);
  const list = [...active].sort((a, b) => a.examDate.localeCompare(b.examDate));
  const lengths = list.map((s) => Math.max(1, daysBetween(today, s.examDate)));
  const total = Math.max(7, ...lengths);
  const free = Array.from({ length: total }, (_, d) => capacity(d));
  const until = (n: number) => sum(free.slice(0, n));

  const wish = list.map((s, i) => makePlan(s, state.log, Array(lengths[i]).fill(100_000), paceOf(state, s, model), today));
  const finals = wish.map((p) => sum(p.days.flatMap((d) => d.sessions).filter((x) => x.kind === "revise-final").map((x) => x.minutes)));

  // How much of its wish each subject can have.
  const quota = wish.map((p) => p.needed);
  for (let start = 0, taken = 0; start < list.length;) {
    let worst = 1;
    let end = -1;
    for (let k = start; k < list.length; k++) {
      const ratio = sum(quota.slice(start, k + 1)) / Math.max(1, until(lengths[k]) - taken);
      if (ratio > worst) { worst = ratio; end = k; }
    }
    if (end < 0) break;
    for (let k = start; k <= end; k++) quota[k] = Math.floor(quota[k] / worst / 5) * 5;
    taken = until(lengths[end]);
    start = end + 1;
  }

  // Hold the days: first the final revisions, then the rest from today on.
  const spare = [...free];
  const held = list.map((_, i) => {
    const mine = Array<number>(lengths[i]).fill(0);
    let need = Math.min(finals[i], quota[i]);
    for (let d = lengths[i] - 1; d >= 0 && need > 0; d--) {
      const m = Math.min(need, spare[d]);
      mine[d] += m; spare[d] -= m; need -= m;
    }
    return mine;
  });
  list.forEach((_, i) => {
    let need = quota[i] - sum(held[i]);
    for (let d = 0; d < lengths[i] && need > 0; d++) {
      const m = Math.min(need, spare[d]);
      held[i][d] += m; spare[d] -= m; need -= m;
    }
  });

  const days: ScheduleDay[] = free.map((c, d) => {
    const date = addDays(today, d);
    return { date, capacity: c, sessions: [], exams: list.filter((s) => s.examDate === date).map((s) => s.id) };
  });
  const last = addDays(today, total);
  if (list.some((s) => s.examDate === last)) days.push({ date: last, capacity: capacity(total), sessions: [], exams: list.filter((s) => s.examDate === last).map((s) => s.id) });

  const subjects = list.map((subject, i): SubjectPlan => {
    const caps = held[i].map((m, d) => m + spare[d]);
    const plan: Plan = makePlan(subject, state.log, caps, paceOf(state, subject, model), today);
    plan.days.forEach((d, k) => {
      const used = sum(d.sessions.map((x) => x.minutes));
      spare[k] = caps[k] - used;
      days[k].sessions.push(...d.sessions.map((x): DaySession => ({ ...x, subjectId: subject.id })));
    });
    return { subject, plan, needed: plan.needed, endsOn: null, short: plan.short,
      unfinished: plan.leftOut.filter((l) => l.what === "study").map((l) => l.chapterId) };
  });
  // Final revisions close the day.
  for (const d of days) d.sessions.sort((a, b) => Number(a.kind === "revise-final") - Number(b.kind === "revise-final"));
  for (const s of subjects) s.endsOn = lastDayOf(days, s.subject.id);
  return { days, subjects, needed: sum(subjects.map((s) => s.needed)), available: list.length ? until(Math.max(...lengths)) : 0 };
}

/** "part 2 of 4", counting the parts that are already ticked. */
function numberParts(days: ScheduleDay[], log: LogEntry[]) {
  const seen = new Map<string, number>();
  const count = (id: string) => { const n = (seen.get(id) ?? 0) + 1; seen.set(id, n); return n; };
  for (const l of log) if (l.kind === "study") count(l.chapterId);
  const study = days.flatMap((d) => d.sessions).filter((s) => s.kind === "study");
  for (const s of study) s.part = count(s.chapterId);
  for (const s of study) s.parts = seen.get(s.chapterId)!;
}

/** Clock times for a day, with 10 minute breaks. Minutes after midnight. */
export function clockTimes(sessions: { minutes: number }[], startTime: string, notBefore = 0): { start: number; end: number }[] {
  const [h, m] = startTime.split(":").map(Number);
  let t = Math.max((h || 0) * 60 + (m || 0), Math.ceil(notBefore / 5) * 5);
  return sessions.map((s) => {
    const slot = { start: t, end: t + s.minutes };
    t = slot.end + 10;
    return slot;
  });
}

export const clock = (t: number) =>
  `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
