import type { Chapter, Difficulty, Knows, Pace } from "../types";

// Reasonable starting guesses, not measured facts. The pace corrects them.
export const SPEED: Record<Difficulty, number> = { Easy: 120, Medium: 90, Hard: 60 };
export const KNOWLEDGE: Record<Knows, number> = { new: 1, seen: 0.6, know: 0.25 };
export const WORDS_PER_PAGE = 250;
const MINUTES_PER_PAGE = 1.5;

/**
 * Engineering, maths and physics: following equations and working problems takes
 * longer than reading the same number of words. Also a guess that pace corrects.
 */
export const PROBLEMS_FACTOR = 1.5;

/** Rounds up to 5 minutes. The epsilon stops 45.0000001 becoming 50. */
export const roundUp5 = (minutes: number) => Math.ceil(minutes / 5 - 1e-6) * 5;

type TimeInput = Pick<Chapter, "pages" | "words" | "difficulty" | "knows"> & { problems?: boolean };

export function rawMinutes(c: TimeInput, pace: Pace = 1): number {
  const words = c.words > 0 ? c.words : c.pages * WORDS_PER_PAGE;
  const reading = Math.max(words / SPEED[c.difficulty], c.pages * MINUTES_PER_PAGE);
  return reading * (c.problems ? PROBLEMS_FACTOR : 1) * KNOWLEDGE[c.knows] * (typeof pace === "number" ? pace : pace[c.difficulty]);
}

export const studyMinutes = (c: TimeInput, pace: Pace = 1) => Math.max(10, roundUp5(rawMinutes(c, pace)));

export const skimMinutes = (study: number) => Math.max(10, roundUp5(study * 0.35));

export const revisionMinutes = (study: number) =>
  Math.min(30, Math.max(10, roundUp5(study * 0.2)));

/** The first version's simple average. The app now uses lib/pace.ts, and tests compare the two. */
export function paceFrom(chapters: Chapter[]): number {
  let actual = 0;
  let estimated = 0;
  for (const c of chapters) {
    if (c.actualMinutes != null && c.estimatedMinutes) {
      actual += c.actualMinutes;
      estimated += c.estimatedMinutes;
    }
  }
  return estimated === 0 ? 1 : Math.min(2, Math.max(0.5, actual / estimated));
}
