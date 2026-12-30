import { chaptersFromText } from "./bookText";

export type OutlineEntry = { level: number; title: string; page: number };
export type FoundChapter = { title: string; from: number; to: number };

const NUMBERED = /^(chapter|unit|lecture|module|week|topic)\s*\d+/i;
const PART = /^part\b/i;
const EXTRA = /^(table of )?contents|^(preface|foreword|index|bibliography|references|glossary|about|cover|title|appendi|licen[sc]e|dedication|contributors|acknowledg|exercises|further reading|how this part|by the end|summary$|list of|notation|symbols|front ?matter|back ?matter)/i;

/** Some tools write a bookmark twice: "Chapter 1 — ForcesChapter 1 — Forces". */
function tidy(title: string): string {
  const t = title.replace(/\s+/g, " ").trim();
  const again = t.indexOf(t.slice(0, 9), 9);
  if (again > 0) {
    const [a, b] = [t.slice(0, again).trim(), t.slice(again)];
    const [x, y] = [a.replace(/\s/g, ""), b.replace(/\s/g, "")];
    if (x.startsWith(y) || y.startsWith(x)) return a.length > b.length ? a : b;
  }
  for (let cut = Math.floor(t.length / 2); cut >= Math.max(3, Math.floor(t.length / 2) - 2); cut--) {
    const half = t.slice(0, cut).trim();
    if (t.slice(cut).replace(/\s/g, "") === half.replace(/\s/g, "")) return half;
  }
  return t;
}

const shortTitle = (t: string) =>
  t.replace(/^(chapter|unit|lecture|module|week|topic)\s*\d+\s*[-–—:.：]*\s*/i, "").replace(/^\d+[.)]?\s+/, "").trim() || t;

/** Finds the chapters of a whole book, from its bookmarks or from its text when it has none. */
export function findChapters(outline: OutlineEntry[], pages: string[]): FoundChapter[] {
  const all = outline.map((e) => ({ ...e, title: tidy(e.title) }));
  const marks = pickEntries(all);
  if (marks.length < 2) {
    if (pages.length < 40) return [];
    const found = chaptersFromText(pages).filter((c) => c.to - c.page >= 2);
    return found.length >= 2 ? found.map((c) => ({ title: c.title, from: c.page, to: c.to })) : [];
  }
  const starts = [...new Set([...marks.map((e) => e.page), ...boundaries(all, marks)])].sort((a, b) => a - b);
  const found = marks.map((e) => {
    const next = starts.find((p) => p > e.page);
    return { title: shortTitle(e.title), from: e.page, to: next ? next - 1 : pages.length };
  }).filter((c) => c.to - c.from >= 2);
  return found.length >= 2 ? found : [];
}

function pickEntries(all: OutlineEntry[]): OutlineEntry[] {
  for (const level of [0, 1]) {
    const numbered = all.filter((e) => e.level === level && NUMBERED.test(e.title));
    if (numbered.length >= 2) return numbered;
  }
  const useful = (level: number) => all.filter((e) => e.level === level && !EXTRA.test(e.title) && !PART.test(e.title));
  const top = useful(0);
  const under = useful(1);
  // "Part I" with chapters inside, or a few big parts holding many chapters.
  if (all.some((e) => e.level === 0 && PART.test(e.title)) && under.length >= 2) return under;
  if (top.length >= 2 && top.length <= 6 && under.length >= top.length * 2) {
    const last = all[all.length - 1].page;
    if (last / top.length > 80) return under;
  }
  return top;
}

/** Where a chapter must stop: the next entry at its level or above. */
function boundaries(all: OutlineEntry[], marks: OutlineEntry[]): number[] {
  const level = Math.max(...marks.map((m) => m.level));
  return all.filter((e) => (e.level < level || (e.level === level && EXTRA.test(e.title) && !/^exercises/i.test(e.title)))).map((e) => e.page);
}
