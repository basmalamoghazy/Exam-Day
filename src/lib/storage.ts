import { newChapter, newProfile } from "../data/demo";
import type { AppState, Chapter } from "../types";
import { judge } from "./difficulty";

const KEY = "exam-day-v2";
const OLD_KEY = "exam-day-v1";

export const emptyState = (): AppState =>
  ({ version: 2, demo: false, profile: newProfile(), subjects: [], log: [], timer: null });

/** Accepts only something that looks like our own data. */
export function parseState(text: string): AppState | null {
  try {
    const s = JSON.parse(text);
    const good = s?.version === 2 && Array.isArray(s.log) && Array.isArray(s.profile?.minutes) && s.profile.minutes.length === 7
      && Array.isArray(s.subjects) && s.subjects.every((x: { id?: unknown; chapters?: unknown }) => typeof x.id === "string" && Array.isArray(x.chapters));
    if (!good) return null;
    // Fill in anything a newer version has added.
    const subjects = s.subjects.map((x: AppState["subjects"][number]) => ({ ...x, chapters: judge(x.chapters.map((c, i) => newChapter(i + 1, c))) }));
    return { ...emptyState(), ...s, subjects, profile: { ...newProfile(), ...s.profile } };
  } catch {
    return null;
  }
}

/** Plans made with the first version hold one subject. */
function fromOld(text: string): AppState | null {
  try {
    const o = JSON.parse(text);
    if (!o?.profile?.dailyMinutes) return null;
    const base = emptyState();
    const chapters: Chapter[] = (o.chapters ?? []).map((c: Partial<Chapter> & { equations?: number }, i: number) => newChapter(i + 1, {
      ...c, problemsFrom: c.problemsFrom === "student" ? "student" : c.pdf ? "text" : "default",
    }));
    return {
      ...base,
      profile: { ...base.profile, ready: true, major: o.profile.major ?? "", year: o.profile.year ?? "", minutes: Array(7).fill(o.profile.dailyMinutes), mode: "exam" },
      subjects: o.subject?.examDate ? [{ id: "first", name: o.subject.name, color: 0, examDate: o.subject.examDate, buildsOn: !!o.subject.buildsOn, planStart: o.subject.planStart ?? null, chapters: judge(chapters) }] : [],
      log: (o.log ?? []).map((l: object) => ({ spent: null, ...l })),
    };
  } catch {
    return null;
  }
}

export function load(): AppState {
  try {
    const now = localStorage.getItem(KEY);
    if (now) return parseState(now) ?? emptyState();
    const old = localStorage.getItem(OLD_KEY);
    if (old) return fromOld(old) ?? emptyState();
  } catch { /* Storage is blocked: start fresh. */ }
  return emptyState();
}

/** Used once the plan is safely in the student's account. */
export function clearLocal() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); } catch { /* Nothing to clear. */ }
}

/** False when the browser won't keep it (private mode, full storage). */
export function save(s: AppState): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}
