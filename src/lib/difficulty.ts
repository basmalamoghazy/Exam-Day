import type { Chapter, Difficulty } from "../types";
import { explain } from "./explain";

export type ModelFile = {
  vocab: string[]; idf: number[]; weights: number[]; common: string[];
  mean: number[]; sd: number[]; measureWeights: number[]; measureScale: number; intercept: number;
};

export type Model = {
  score(text: string): number;
  /** 0 for everyday words, up to 1 for words that school texts never use. */
  rarity(word: string): number;
};

// These rules are copied one for one from ml/train.ipynb.
const WORD = /[a-z]+(?:'[a-z]+)*/g;
const SENTENCE = /[.!?]+(?=\s|$)/;

const normalise = (t: string) => t.replace(/[\u2018\u2019]/g, "'").toLowerCase();
export const wordsOf = (t: string): string[] => normalise(t).match(WORD) ?? [];

function measures(text: string, words: string[], common: Set<string>): number[] {
  const n = Math.max(1, words.length);
  const sentences = Math.max(1, normalise(text).split(SENTENCE).filter((s) => /[a-z]/.test(s)).length);
  const share = (f: (w: string) => boolean) => words.filter(f).length / n;
  return [
    Math.min(60, words.length / sentences),
    words.reduce((s, w) => s + w.length, 0) / n,
    share((w) => w.length >= 8),
    share((w) => !common.has(w)),
    new Set(words).size / n,
    (text.match(/,/g)?.length ?? 0) / n,
  ];
}

export function createModel(file: ModelFile): Model {
  const index = new Map(file.vocab.map((w, i) => [w, i]));
  const common = new Set(file.common);
  const highest = Math.max(...file.idf);
  return {
    rarity(word) {
      const w = word.toLowerCase();
      if (common.has(w)) return 0;
      const i = index.get(w) ?? index.get(w.replace(/s$/, ""));
      return i === undefined ? 1 : file.idf[i] / highest;
    },
    score(text) {
      const words = wordsOf(text);
      const counts = new Map<number, number>();
      for (const w of words) {
        const i = index.get(w);
        if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + 1);
      }
      let dot = 0;
      let norm = 0;
      for (const [i, tf] of counts) {
        const v = (1 + Math.log(tf)) * file.idf[i];
        dot += v * file.weights[i];
        norm += v * v;
      }
      let total = file.intercept + (norm > 0 ? dot / Math.sqrt(norm) : 0);
      measures(text, words, common).forEach((m, k) => {
        total += ((m - file.mean[k]) / file.sd[k]) * file.measureScale * file.measureWeights[k];
      });
      return total;
    },
  };
}

let loading: Promise<Model> | null = null;
export function loadModel(): Promise<Model> {
  loading ??= fetch(`${import.meta.env.BASE_URL}model.json`)
    .then((r) => { if (!r.ok) throw new Error("model.json is missing"); return r.json(); })
    .then(createModel)
    .catch((e) => { loading = null; throw e; });
  return loading;
}

const BLOCK_WORDS = 180;

/**
 * Up to `limit` passages spread evenly over a chapter. The average settles quickly, and
 * reading every page would keep a phone busy for minutes.
 */
export function samplePassages(prose: string, limit = 12): string[] {
  if (wordsOf(prose).length < 50) return [];
  const all = blocks(prose);
  if (all.length <= limit) return all;
  return Array.from({ length: limit }, (_, i) => all[Math.floor(((i + 0.5) * all.length) / limit)]);
}

/** Splits a chapter into blocks of about 180 words, ending at a line. */
export function blocks(text: string): string[] {
  const out: string[] = [];
  let part: string[] = [];
  let n = 0;
  for (const piece of text.split(/(?<=[.!?])\s+|\n/)) {
    const k = wordsOf(piece).length;
    if (k === 0) continue;
    part.push(piece);
    n += k;
    if (n >= BLOCK_WORDS) { out.push(part.join(" ")); part = []; n = 0; }
  }
  if (n >= BLOCK_WORDS / 2 || out.length === 0) out.push(part.join(" "));
  return out;
}

export function scoreChapter(model: Model, prose: string): number | null {
  if (wordsOf(prose).length < 50) return null;
  const b = blocks(prose);
  return b.reduce((s, t) => s + model.score(t), 0) / b.length;
}

// ---- Engineering texts ----------------------------------------------------

const MATH = /[=≈≠≡≤≥±×÷√∑∏∫∂∇∞∝∈∀∃→⇒↔^∠°Ωµ\u0370-\u03ff\u2200-\u22ff\u{1d400}-\u{1d7ff}]/u;

/** A line that is mostly symbols, numbers or single letters: an equation or a table. */
function isEquationLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/);
  const real = tokens.filter((t) => /^[("'\u201c]*\p{L}{3,}/u.test(t)).length;
  return real === 0 || (real / tokens.length < 0.4 && MATH.test(line));
}

/**
 * The model learned from school prose. Loose symbols like "x = 3 y" would look
 * like very short words, so equations are taken out before scoring.
 */
export function proseOnly(text: string): string {
  return text.split("\n").filter((l) => !isEquationLine(l))
    .map((l) => l.split(/\s+/).filter((t) => !MATH.test(t) && !/^\W*[b-hj-zB-HJ-Z]\W*$/.test(t)).join(" "))
    .join("\n");
}

const EQUATION_SIGN = /[=≈≤≥∑∫∂√∇]/g;
const NUMBER_WITH_UNIT = /\d\s?(?:[kMmµμnGcp]?(?:V|A|W|Hz|Ω|N|Pa|J|F|H|m|s|g|K|rad|bar|mol|VA|Wh)|rpm|dB|%|°C?)(?!\p{L})/gu;

/**
 * Equation signs and numbers with units, for every 100 words. Units matter because
 * many PDFs draw their equations as pictures, which leaves no "=" in the text.
 */
export function calculationRate(text: string): number {
  const found = (text.match(EQUATION_SIGN)?.length ?? 0) + (text.match(NUMBER_WITH_UNIT)?.length ?? 0);
  return (found / Math.max(1, wordsOf(text).length)) * 100;
}

/**
 * From this rate, a chapter is about working problems. Measured on real books:
 * circuits, machines and aerospace control chapters 2.8 to 8, a Git manual and
 * an algorithms book 0 to 1.6.
 */
export const PROBLEM_RATE = 2;

const ENGLISH = new Set("the of and to a in is that for it as with are be this on by an or from at which can not we if".split(" "));
export function looksEnglish(text: string): boolean {
  const all = text.match(/\p{L}{2,}/gu) ?? [];
  if (all.length < 50) return true;
  return all.filter((w) => ENGLISH.has(w.toLowerCase())).length / all.length > 0.15;
}

// ---- The verdict ------------------------------------------------------------

/** Typical scores for university textbooks, used until there are 3 chapters to compare. */
const TYPICAL_SCORE = 2.2;
const TYPICAL_DEEP = 2.8; // the average over seven real textbooks and manuals
const TYPICAL_RATE = 3;
const ENOUGH = 3;

/**
 * Inside one book the average score of a chapter is precise to about 0.07 with either model, so a gap
 * of 0.15 is a real difference. Against the typical score we ask for more.
 */
const GAP = 0.15;
const GAP_ALONE = 0.4;
const MATHS_WEIGHT = 0.06;
const MATHS_MAX = 0.3;

const clamp = (x: number, max: number) => Math.min(max, Math.max(-max, x));
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

/**
 * Decides how hard every chapter is. The text and the amount of calculation decide.
 * The student's opinion only tips a chapter that is already on the line. Without text
 * it takes two clues that agree.
 */
export function judge(chapters: Chapter[]): Chapter[] {
  // The two models have different scales, so one of them judges the whole subject.
  const read = chapters.filter((c) => c.score !== null);
  const deep = read.length > 0 && read.every((c) => c.deep !== null);
  const scoreOf = (c: Chapter) => (deep ? c.deep! : c.score!);
  const compare = read.length >= ENOUGH;
  const score = compare ? mean(read.map(scoreOf)) : deep ? TYPICAL_DEEP : TYPICAL_SCORE;
  const rates = read.filter((c) => c.pdf).map((c) => c.pdf!.calculations);
  const rate = rates.length >= ENOUGH ? mean(rates) : TYPICAL_RATE;

  return chapters.map((c) => {
    const side = c.opinion === "Hard" ? 1 : c.opinion === "Easy" ? -1 : 0;
    const calculations = c.pdf?.calculations;
    let cut = GAP;
    let text = 0;
    let maths = 0;
    let hint = 0;
    if (c.score !== null) {
      cut = compare ? GAP : GAP_ALONE;
      // Slides are fragments, so their text says less.
      text = (scoreOf(c) - score) * (c.pdf?.slides ? 0.5 : 1);
      if (c.problems && calculations !== undefined) maths = clamp(MATHS_WEIGHT * (calculations - rate), MATHS_MAX);
      hint = side * 0.05;
    } else {
      maths = c.problems ? 0.1 : -0.06;
      if (calculations !== undefined && c.problems) maths = clamp(MATHS_WEIGHT * (calculations - TYPICAL_RATE), MATHS_MAX);
      hint = side * 0.1;
    }
    const without = text + maths;
    const gap = without + hint;
    const label = (g: number): Difficulty => (g > cut ? "Hard" : g < -cut ? "Easy" : "Medium");
    const difficulty = label(gap);
    const why = explain({ chapter: c, difficulty, own: label(without), text: text / cut, maths: maths / cut, compare });
    const level = Math.round(Math.min(97, Math.max(3, 50 + (gap / cut) * 20)));
    return { ...c, difficulty, level, why };
  });
}
