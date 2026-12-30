import type { Chapter, PdfInfo } from "../types";
import { keyTerms, passagesOf, withoutHeaders, type Passage } from "./explain";
import { calculationRate, looksEnglish, type Model, PROBLEM_RATE, proseOnly, scoreChapter } from "./difficulty";

export const SCANNED = "I can't read this one. Type the chapter and its pages instead.";

export type Analysis = { passages: Passage[]; topics: string[]; pages: number; words: number; score: number | null; problems: boolean; pdf: PdfInfo };

/** Everything we need from a page range. null when there is almost no text (a scan). */
export function analyse(fileName: string, all: string[], from: number, to: number, model: Model | null): Analysis | null {
  const text = all.slice(from - 1, to).join("\n");
  const pages = to - from + 1;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters / pages < 40) return null;
  // Loose letters from equations are not words someone reads.
  const words = text.match(/\p{L}[\p{L}\p{M}'\u2019-]+/gu)?.length ?? 0;
  const english = looksEnglish(text);
  const slides = words / pages < 80;
  const calculations = calculationRate(text);
  const body = withoutHeaders(all.slice(from - 1, to));
  const score = model && english ? scoreChapter(model, proseOnly(text)) : null;
  return {
    pages, words,
    passages: score === null ? [] : passagesOf(body, from),
    topics: model && english ? keyTerms(body.map(proseOnly).join("\n"), model, 3) : [],
    score,
    problems: calculations >= PROBLEM_RATE,
    pdf: { fileName, totalPages: all.length, from, to, english, slides, calculations },
  };
}

export function applyAnalysis(c: Chapter, a: Analysis): Chapter {
  return {
    ...c, pages: a.pages, words: a.words, score: a.score, deep: null, topics: a.topics, hardTerms: [], hardPage: null, pdf: a.pdf,
    ...(c.problemsFrom === "student" ? {} : { problems: a.problems, problemsFrom: "text" as const }),
  };
}

/** Judges a chapter from pasted text. Returns null when there is too little of it. */
export function analysePasted(text: string, model: Model): { score: number | null; problems: boolean } | null {
  if ((text.match(/\p{L}{2,}/gu)?.length ?? 0) < 80) return null;
  return { score: looksEnglish(text) ? scoreChapter(model, proseOnly(text)) : null, problems: calculationRate(text) >= PROBLEM_RATE };
}
