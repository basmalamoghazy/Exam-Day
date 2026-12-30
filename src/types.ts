export type Difficulty = "Easy" | "Medium" | "Hard";
/** A factor on the expected time, or one for each difficulty. */
export type Pace = number | Record<Difficulty, number>;
export type Knows = "new" | "seen" | "know";

/** What we keep about an uploaded PDF. Never the file or its text. */
export type PdfInfo = {
  fileName: string;
  totalPages: number;
  from: number;
  to: number;
  english: boolean;
  slides: boolean;
  /** Equation signs and numbers with units, for every 100 words. */
  calculations: number;
};

export type Chapter = {
  id: string;
  name: string;
  order: number;
  pages: number;
  words: number;
  /** Quick score from the small word-based model. null when there is no English text to read. */
  score: number | null;
  /** Score from the fine-tuned transformer. null until it has read the chapter. */
  deep: number | null;
  /** What the AI found in the text. See lib/explain.ts. */
  topics: string[];
  hardTerms: string[];
  hardPage: number | null;
  /** Always decided by judge(), never set directly by the student. */
  difficulty: Difficulty;
  /** 0 to 100, compared with the subject's other chapters. */
  level: number;
  why: string[];
  /** What the student thinks. A small hint for the AI. */
  opinion: Difficulty | null;
  knows: Knows;
  starred: boolean;
  /** Lots of calculations or problems to work through (engineering, maths, physics). */
  problems: boolean;
  problemsFrom: "text" | "student" | "default";
  actualMinutes: number | null;
  /** Set when the chapter is finished: what the app expects before it knows the student. */
  estimatedMinutes: number | null;
  finishedOn: string | null;
  skimmed: boolean;
  pdf: PdfInfo | null;
};

export type LogEntry = {
  id: string;
  date: string;
  chapterId: string;
  kind: SessionKind;
  /** Planned minutes that were ticked off. */
  minutes: number;
  /** Real minutes, when the timer was used. */
  spent: number | null;
  /** For study: which share of the whole chapter this was, 0 to 1. */
  share: number;
};

/** "normal" is a weekly timetable, "exam" counts down to exam dates. */
export type Mode = "normal" | "exam";

export type Profile = {
  ready: boolean;
  name: string;
  major: string;
  year: string;
  /** Study minutes for each weekday, Sunday first. */
  minutes: number[];
  /** "17:00" */
  startTime: string;
  mode: Mode;
};

export type Subject = {
  id: string;
  name: string;
  color: number;
  /** "" when there is no exam date yet. */
  examDate: string;
  buildsOn: boolean;
  /** The day the exam plan was made. Decides who gets two revisions. */
  planStart: string | null;
  chapters: Chapter[];
};

export type Timer = { session: DaySession; startedAt: number | null; banked: number };

export type AppState = {
  version: 2;
  demo: boolean;
  profile: Profile;
  subjects: Subject[];
  log: LogEntry[];
  timer: Timer | null;
};

export type SessionKind = "study" | "revise-early" | "revise-final" | "review-day" | "review-week";

export type Session = {
  chapterId: string;
  kind: SessionKind;
  minutes: number;
  part: number;
  parts: number;
  skim: boolean;
  share: number;
};

export type DaySession = Session & { subjectId: string };

export type Day = { date: string; capacity: number; sessions: Session[] };

export type PlannedChapter = {
  chapter: Chapter;
  priority: number;
  /** Full study time, before skimming and before progress. */
  studyMinutes: number;
  mode: "study" | "skim";
  /** Set when the plan only has time to skim it. */
  skimMinutes: number;
  revisions: 0 | 1 | 2;
  revisionMinutes: number;
  done: boolean;
  reason: string;
};

export type LeftOut = { chapterId: string; minutes: number; what: "study" | "revision" };

export type Plan = {
  order: PlannedChapter[];
  days: Day[];
  /** Minutes still needed before any cut, and minutes still available. */
  needed: number;
  available: number;
  fits: boolean;
  /** Minutes still missing after every cut. 0 when it fits. */
  short: number;
  changes: string[];
  leftOut: LeftOut[];
  pace: Pace;
};

export type ScheduleDay = { date: string; capacity: number; sessions: DaySession[]; exams: string[] };

export type SubjectPlan = {
  subject: Subject;
  /** Only in exam mode. */
  plan: Plan | null;
  /** Study and reviews still to do. */
  needed: number;
  /** The last day with work for this subject. */
  endsOn: string | null;
  short: number;
  /** Chapters that don't get finished before the exam. */
  unfinished: string[];
};

export type Schedule = {
  mode: Mode;
  days: ScheduleDay[];
  subjects: SubjectPlan[];
  /** Subjects that can't be planned yet, and why. */
  waiting: { subject: Subject; why: "chapters" | "date" | "passed" | "done" }[];
  needed: number;
  available: number;
};
