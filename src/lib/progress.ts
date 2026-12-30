import type { AppState, Chapter, DaySession, LogEntry, Schedule } from "../types";
import { real } from "./planner";
import { skimMinutes, studyMinutes } from "./time";

export function findChapter(s: AppState, id: string): Chapter | undefined {
  return s.subjects.flatMap((x) => x.chapters).find((c) => c.id === id);
}

const mapChapter = (s: AppState, id: string, f: (c: Chapter) => Chapter): AppState => ({
  ...s, subjects: s.subjects.map((x) => ({ ...x, chapters: x.chapters.map((c) => (c.id === id ? f(c) : c)) })),
});

export function sessionTitle(s: AppState, x: DaySession): string {
  const name = findChapter(s, x.chapterId)?.name || "Chapter";
  if (x.kind !== "study") return `Revise ${name}`;
  return `${name}${x.parts > 1 ? `, part ${x.part} of ${x.parts}` : ""}${x.skim ? " (skim)" : ""}`;
}

const entry = (x: DaySession, date: string, spent: number | null): LogEntry => ({
  id: `${date}-${x.chapterId}-${x.kind}-${x.part}-${Math.random().toString(36).slice(2, 7)}`,
  date, chapterId: x.chapterId, kind: x.kind, minutes: x.minutes, spent, share: x.share,
});

export const tick = (s: AppState, x: DaySession, spent: number | null, today: string): AppState =>
  ({ ...s, log: [...s.log, entry(x, today, spent)] });

/** True when ticking this session finishes the chapter, so we ask how long it took. */
export function finishesChapter(schedule: Schedule, x: DaySession): boolean {
  if (x.kind !== "study") return false;
  const left = schedule.days.flatMap((d) => d.sessions).filter((q) => q.kind === "study" && q.chapterId === x.chapterId);
  if (left.length > 1) return false;
  // When not everything fits before the exam, the last planned part may not be the end.
  const plan = schedule.subjects.find((p) => p.subject.id === x.subjectId);
  if (plan?.plan) return !plan.plan.leftOut.some((l) => l.chapterId === x.chapterId && l.what === "study");
  return !plan || plan.short === 0 || !plan.unfinished.includes(x.chapterId);
}

/** Best guess for the whole chapter: timed or planned minutes so far, plus this session. */
export const timeSoFar = (s: AppState, x: DaySession, spent: number | null) =>
  s.log.filter((l) => l.kind === "study" && l.chapterId === x.chapterId).reduce((t, l) => t + real(l), 0) + (spent ?? x.minutes);

export function finish(s: AppState, x: DaySession, actualMinutes: number, spent: number | null, today: string): AppState {
  return mapChapter(tick(s, x, spent, today), x.chapterId, (c) => {
    const full = studyMinutes(c);
    return { ...c, actualMinutes, estimatedMinutes: x.skim ? skimMinutes(full) : full, finishedOn: today, skimmed: x.skim };
  });
}

export function untick(s: AppState, logId: string): AppState {
  const gone = s.log.find((l) => l.id === logId);
  const next = { ...s, log: s.log.filter((l) => l.id !== logId) };
  return gone?.kind !== "study" ? next : mapChapter(next, gone.chapterId, (c) =>
    ({ ...c, actualMinutes: null, estimatedMinutes: null, finishedOn: null, skimmed: false }));
}
