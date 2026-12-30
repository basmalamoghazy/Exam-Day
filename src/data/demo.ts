import { addDays } from "../lib/dates";
import { judge } from "../lib/difficulty";
import type { AppState, Chapter, Knows, Mode, Profile, Subject } from "../types";

export const newId = () => crypto.randomUUID?.() ?? `c${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function newChapter(order: number, over: Partial<Chapter> = {}): Chapter {
  return {
    id: newId(), name: "", order, pages: 0, words: 0, score: null, deep: null, topics: [], hardTerms: [], hardPage: null,
    difficulty: "Medium", level: 50, why: [], opinion: null, knows: "new", starred: false,
    problems: false, problemsFrom: "default",
    actualMinutes: null, estimatedMinutes: null, finishedOn: null, skimmed: false, pdf: null,
    ...over,
  };
}

export const newProfile = (): Profile => ({
  ready: false, name: "", major: "", year: "", minutes: Array(7).fill(120), startTime: "17:00", mode: "normal",
});

type Row = [name: string, pages: number, words: number, score: number, knows: Knows, starred: boolean, problems?: boolean];

function subject(id: string, name: string, color: number, examDate: string, buildsOn: boolean, today: string, rows: Row[]): Subject {
  return {
    id, name, color, examDate, buildsOn, planStart: today,
    chapters: judge(rows.map(([n, pages, words, score, knows, starred, problems], i) =>
      newChapter(i + 1, { id: `${id}-${i + 1}`, name: n, pages, words, score, deep: score, knows, starred, problems: !!problems }))),
  };
}

/** The worked example from the plan. */
export const algorithms = (today: string) => subject("algo", "Algorithms", 0, addDays(today, 5), false, today, [
  ["Intro", 18, 2600, 1.5, "seen", false],
  ["Sorting", 34, 6200, 2, "seen", false],
  ["Graphs", 52, 9800, 2.4, "new", true],
  ["Dynamic programming", 46, 9000, 2.4, "new", true],
  ["Greedy", 28, 4800, 2, "new", false],
  ["NP-completeness", 40, 8200, 2.4, "new", false],
]);

export function demoState(today: string, mode: Mode): AppState {
  return {
    version: 2, demo: true, log: [], timer: null,
    profile: { ready: true, name: "", major: "Electrical engineering", year: "2", minutes: [120, 180, 180, 180, 180, 60, 180], startTime: "17:00", mode },
    subjects: [
      algorithms(today),
      subject("circ", "Circuits", 1, addDays(today, 12), true, today, [
        ["Circuit laws", 20, 5178, 2.2, "seen", false, true],
        ["Network analysis", 19, 5261, 2.4, "new", false, true],
        ["AC steady state", 21, 4876, 2.8, "new", true, true],
      ]),
      subject("comm", "Technical writing", 2, addDays(today, 15), false, today, [
        ["Clear sentences", 16, 4200, 1.2, "new", false],
        ["Lab reports", 22, 6000, 1.6, "new", false],
        ["Citing sources", 12, 3000, 1.4, "seen", false],
      ]),
    ],
  };
}
