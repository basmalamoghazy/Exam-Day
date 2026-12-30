import type { Chapter, Difficulty } from "../types";
import { type Model, proseOnly, samplePassages } from "./difficulty";

/** What the AI found while reading. Every line under "Why?" comes from this or from judge(). */
export type Findings = { deep: number; topics: string[]; hardTerms: string[]; hardPage: number | null };
export type Passage = { text: string; page: number | null };

const STOP = new Set(("a an the of and or to in on at by for from with without as is are was were be been being it its this that these those which who whom whose what when where why how "
  + "we you they he she i our your their his her us them if then than so but not no nor can could may might must shall should will would do does did done has have had "
  + "there here also such some any all each every both either neither other another more most less least much many few several one two three four five six seven eight nine ten "
  + "first second third next last same different only just very too thus hence therefore however because while during after before between into over under about above below through up down out off "
  + "figure fig table example examples section chapter page pages equation eq let given using used use uses called shown show shows see note find given consider following using based "
  + "new old high low large small make made get set per via e.g i.e etc vs problem problems solution answer question questions exercise lecture slide slides "
  + "respectively corresponding within often usually simply general various particular important possible").split(" "));

const UNIT = /^(?:[kmgt]?(?:hz|va|var|pa|wh|bar)|rad|rpm|deg|mol|kg|mm|cm|km|db|dbm)$/i;
/** Broken PDF text such as "rroo", where every letter is doubled. */
const DOUBLED = /^(?:(.)\1)+$/;
const isTerm = (w: string) => w.length > 2 && !STOP.has(w.toLowerCase()) && !UNIT.test(w) && !DOUBLED.test(w)
  && (w.length > 3 || /\p{Lu}.*\p{Lu}/u.test(w));

const TOKEN = /\p{L}[\p{L}\p{N}'\u2019-]*|[^\p{L}\s]+/gu;

/** Lines repeated on many pages are headers and footers. */
export function withoutHeaders(pages: string[]): string[] {
  const seen = new Map<string, number>();
  const key = (l: string) => l.trim().toLowerCase().replace(/\d+/g, "#");
  for (const p of pages) for (const l of new Set(p.split("\n").map(key))) seen.set(l, (seen.get(l) ?? 0) + 1);
  const limit = Math.max(3, pages.length * 0.25);
  return pages.map((p) => p.split("\n").filter((l) => (seen.get(key(l)) ?? 0) < limit).join("\n"));
}

/**
 * The technical terms of a text: repeated words and short phrases that are rare in
 * everyday English. Longest phrase wins, so "magnetic circuit" replaces "circuit".
 */
export function keyTerms(text: string, model: Model, limit: number, atLeast = 3): string[] {
  const count = new Map<string, { n: number; shown: Map<string, number>; rare: number; words: number }>();
  for (const line of text.split(/\n|(?<=[.!?;:])\s/)) {
    let run: string[] = [];
    const flush = () => {
      for (let i = 0; i < run.length; i++) {
        for (let k = 1; k <= 3 && i + k <= run.length; k++) {
          const part = run.slice(i, i + k);
          const rare = Math.max(...part.map((w) => model.rarity(w)));
          if (rare === 0) continue;
          const id = part.map(singular).join(" ").toLowerCase();
          const e = count.get(id) ?? { n: 0, shown: new Map(), rare, words: k };
          const shown = part.join(" ");
          e.n++;
          e.shown.set(shown, (e.shown.get(shown) ?? 0) + 1);
          count.set(id, e);
        }
      }
      run = [];
    };
    for (const t of line.match(TOKEN) ?? []) {
      if (/^\p{L}/u.test(t) && isTerm(t)) run.push(t); else flush();
    }
    flush();
  }
  const all = [...count].filter(([, e]) => e.n >= atLeast)
    .map(([id, e]) => ({ id, ...e, value: e.n * e.rare * (e.words === 1 ? 1 : 1.8) }))
    .sort((a, b) => b.value - a.value);
  const chosen: typeof all = [];
  for (const t of all) {
    if (chosen.length === limit) break;
    if (!chosen.some((c) => t.id.split(" ").some((w) => c.id.split(" ").some((x) => stem(x) === stem(w))))) chosen.push(t);
  }
  return chosen.map((c) => tidy([...c.shown].sort((a, b) => b[1] - a[1])[0][0]));
}

/** "sampling" and "sample", or "vertex" and "vertices", count as the same topic. */
const stem = (w: string) => w.slice(0, 4);
const singular = (w: string) => (w.length > 4 && /[^su]s$/i.test(w) ? w.slice(0, -1) : w);
/** Lower case, but "DC motor" and "Fourier" keep their capitals only when they are abbreviations. */
const tidy = (t: string) => t.split(" ").map((w) => (/\p{Lu}.*\p{Lu}/u.test(w) && w.length <= 5 ? w : w.toLowerCase())).join(" ");

/** The passages the transformer will read, with the page each one starts on. */
export function passagesOf(pages: string[], firstPage: number): Passage[] {
  const clean = pages.map(proseOnly);
  const starts = clean.map((p) => p.replace(/\s+/g, " "));
  let from = 0;
  return samplePassages(clean.join("\n")).map((text) => {
    const head = text.replace(/\s+/g, " ").slice(0, 40);
    const at = starts.findIndex((p, i) => i >= from && p.includes(head));
    if (at >= 0) from = at;
    return { text, page: at >= 0 ? firstPage + at : null };
  });
}

/**
 * Reads the passages, then asks the transformer what made the hardest one hard: each
 * technical term is taken out in turn, and the ones that lower the score most are named.
 */
export async function investigate(passages: Passage[], topics: string[], model: Model, score: (texts: string[]) => Promise<number[]>): Promise<Findings> {
  const scores = await score(passages.map((p) => p.text));
  const deep = scores.reduce((a, b) => a + b, 0) / scores.length;
  const top = scores.indexOf(Math.max(...scores));
  const text = passages[top].text;
  // One plain word such as "zero" explains little, so it has to be a rare one.
  const terms = keyTerms(text, model, 8, 1).filter((t) => t.includes(" ") || t.includes("-") || model.rarity(t) > 0.85);
  // Terms hold only letters, digits, apostrophes and hyphens, so they are safe in a pattern.
  const without = terms.map((t) => text.replace(new RegExp(t.split(" ").join("\\s+"), "giu"), "it"));
  const after = terms.length > 0 ? await score(without) : [];
  const hardTerms = terms.map((t, i) => ({ t, drop: scores[top] - after[i] })).filter((x) => x.drop > 0.03)
    .sort((a, b) => b.drop - a.drop).slice(0, 2).map((x) => x.t);
  return { deep, topics, hardTerms, hardPage: passages.length > 1 ? passages[top].page : null };
}

// ---- Turning the evidence into sentences --------------------------------------

export type Evidence = {
  chapter: Chapter;
  difficulty: Difficulty;
  /** Gap from the reference in units of the cut: 1 is just Hard, -1 is just Easy. */
  text: number;
  maths: number;
  compare: boolean;
  /** Without the student's opinion. */
  own: Difficulty;
};

const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
const FEW_WORDS = 600;

export function explain({ chapter: c, difficulty, text, maths, compare, own }: Evidence): string[] {
  const out: string[] = [];
  const pdf = c.pdf;
  const others = compare ? "your other chapters" : "a typical university textbook";
  const perPage = pdf && c.pages > 0 ? Math.round((pdf.calculations * c.words) / 100 / c.pages) : 0;

  const fresh = difficulty === "Hard" ? " Start there while you're fresh." : "";

  if (c.score === null) {
    out.push(pdf && !pdf.english ? "I can only judge English text, so this is based on the calculations and your own opinion."
      : pdf ? "There's too little text here to judge, so this is a rough guess."
        : "I haven't read this chapter, so this is a rough guess. Upload the PDF or paste a page or two and I'll judge it properly.");
    if (c.problems) out.push("Working through its calculations will take extra time.");
  } else {
    const thin = !!pdf && (pdf.slides || c.words < FEW_WORDS);
    if (c.topics.length > 0) out.push(`It's mainly about ${list(c.topics)}.`);
    if (thin) {
      const amount = pdf.slides ? `These are slides with only about ${Math.max(1, Math.round(c.words / c.pages))} words a page` : `There are only about ${Math.round(c.words / 10) * 10} words here`;
      out.push(`I'm not sure about this one. ${amount}, so most of the explanation is probably in the lecture. ${difficulty} is my best guess. Add the textbook chapter or your notes for a firmer answer.`);
    } else {
      out.push(reason(own, text, maths, others));
    }
    if (c.hardTerms.length > 0) out.push(`The hardest part${c.hardPage ? ` is around page ${c.hardPage} of the PDF` : ""}${c.hardPage ? ", where it leans on" : " leans on"} ${list(c.hardTerms)}.${fresh}`);
    else if (c.hardPage) out.push(`The hardest part is around page ${c.hardPage} of the PDF.${fresh}`);
    if (c.problems && perPage >= 3) out.push(`There are about ${perPage} equations or values with units on each page, so I added time for working through them.`);
    else if (c.problems) out.push("I added time for working through its calculations.");
  }
  if (c.opinion && c.opinion !== difficulty) out.push(`You said ${c.opinion}. I took that into account, but what's in the chapter points to ${difficulty}.`);
  else if (c.opinion && own !== difficulty) out.push("It was very close, and your opinion decided it.");
  return out;
}

function reason(d: Difficulty, text: number, maths: number, others: string): string {
  const sum = text + maths;
  if (d === "Medium") {
    if (text > 0.6 && maths < -0.6) return `The explanations are more demanding than in ${others}, but there's less to calculate, so it balances out.`;
    if (text < -0.6 && maths > 0.6) return `The explanations are more straightforward than in ${others}, but there's more to calculate, so it balances out.`;
    if (sum > 0.4) return `It's a little more demanding than ${others}, but not by enough to call it Hard.`;
    if (sum < -0.4) return `It's a little lighter than ${others}, but not by enough to call it Easy.`;
    return `It's about as demanding as ${others}.`;
  }
  const up = d === "Hard";
  const [t, m] = up ? [text, maths] : [-text, -maths];
  if (t > 0.35 && m > 0.35) return up ? `It's harder than ${others} in two ways: the explanations are more demanding and there's more to calculate.`
    : `It's lighter than ${others} in two ways: the explanations are more straightforward and there's less to calculate.`;
  if (m > t) return up ? `It has clearly more to calculate than ${others}.` : `It has clearly less to calculate than ${others}.`;
  return up ? `The explanations are clearly more demanding than in ${others}.` : `The explanations are clearly more straightforward than in ${others}.`;
}

