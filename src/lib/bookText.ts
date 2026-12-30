/**
 * Finds the chapters of a book that has no bookmarks, from its text alone. Three clues:
 *
 *   A. "Chapter 3", "CHAPTER THREE" or "Chapter III" at the top of pages
 *   B. the first section of each chapter: "3.1 Forces" or "3-1 Forces"
 *   C. the contents pages, whose printed page numbers are matched to PDF pages
 *
 * The clue that finds most chapters leads, and the others fill its gaps.
 */
export type Mark = { n: number; page: number; title: string };
type Sighting = Mark & { line: number };

const WORDS = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40 };

export function toNumber(s: string): number | null {
  const t = s.toLowerCase();
  if (/^\d{1,2}$/.test(t)) return Number(t);
  const w = WORDS.indexOf(t);
  if (w >= 0) return w + 1;
  const [a, b] = t.split(/[-\s]/);
  if (TENS[a] && (!b || WORDS.indexOf(b) >= 0)) return TENS[a] + (b ? WORDS.indexOf(b) + 1 : 0);
  if (/^(?=.)(x{0,3})(ix|iv|v?i{0,3})$/.test(t)) {
    const v: Record<string, number> = { i: 1, v: 5, x: 10 };
    return [...t].reduce((sum, c, i) => sum + (v[t[i + 1]] > v[c] ? -v[c] : v[c]), 0);
  }
  return null;
}

const NUMBER = `(\\d{1,2}|[ivx]{1,6}|(?:twenty|thirty|forty)(?:[- ](?:${WORDS.slice(0, 9).join("|")}))?|${WORDS.join("|")})`;
const CHAPTER = new RegExp(`^\\W{0,3}(?:\\d{1,4}\\s+)?(?:chapter|unit|lecture|module)\\s*${NUMBER}(?![\\p{L}\\p{N}])\\s*[.:–—-]*\\s*(.*)$`, "iu");
const SECTION = /^\W{0,3}(?:section\s+)?(\d{1,2})\s?[-–.]\s?1[.:]?\s+(\p{Lu}.{2,70})$/iu;
/** "Chapter 3 shows that..." is a sentence, not a heading. */
const SENTENCE = /^[\p{Ll}),;]/u;

/** Scanned headings are often read as "C H A P T E R  O N E". */
const joined = (l: string) => (/^(?:\p{L} ){4,}/u.test(l) ? l.replace(/(?<=(?:^|\s)\S) (?=\S(?:\s|$))/gu, "") : l);
const lines = (page: string) => page.split("\n").map((l) => joined(l.replace(/\s+/g, " ").trim())).filter(Boolean);
const letters = (s: string) => s.match(/\p{L}/gu)?.length ?? 0;

/** The best run of marks where both the chapter number and the page go up. */
function rising<T extends Mark>(marks: T[], worth: (m: T) => number = () => 1): T[] {
  const m = [...marks].sort((a, b) => a.page - b.page || a.n - b.n);
  const best = m.map(worth);
  const before = m.map(() => -1);
  m.forEach((x, i) => {
    for (let j = 0; j < i; j++) if (m[j].n < x.n && m[j].page < x.page && best[j] + worth(x) > best[i]) { best[i] = best[j] + worth(x); before[i] = j; }
  });
  const out: T[] = [];
  for (let i = best.indexOf(Math.max(...best, 0)); i >= 0; i = before[i]) out.unshift(m[i]);
  return out;
}

function cleanTitle(t: string): string {
  let x = t.replace(/(?:\s*\.){2,}.*$/, "").replace(/\s+\d{1,4}$/, "").replace(/^[\s.:–—|-]+|[\s.:–—|-]+$/g, "").replace(/\s+/g, " ").slice(0, 70);
  if (letters(x) > 3 && x === x.toUpperCase()) x = x.toLowerCase().replace(/(^|\s)(\p{L})(?=\p{L}{3,})/gu, (_, a, b) => a + b.toUpperCase()).replace(/^\p{L}/u, (c) => c.toUpperCase());
  return letters(x) >= 3 ? x : "";
}

/** A line that can be a title: short, starts with a capital, and isn't a label. */
const isTitle = (l: string | undefined) => !!l && l.length <= 70 && letters(l) >= 3 && /^\W?[\p{Lu}]/u.test(l)
  && !/^(in this chapter|part\b|section|contents|figure|objectives|outline|introduction to chapter)/i.test(l) && !/[.;]$/.test(l);

function fromHeadings(pages: string[][]): Mark[] {
  const seen = new Map<number, Sighting[]>();
  pages.forEach((ls, i) => {
    const here = new Map<number, Sighting>();
    const head = ls.slice(0, 5);
    head.forEach((l, k) => {
      // "Chapter" and its number are sometimes on separate lines.
      const split = /^chapter$/i.test(l) && !!head[k + 1];
      const m = (split ? `${l} ${head[k + 1]}` : l).match(CHAPTER);
      const n = m && toNumber(m[1]);
      if (!m || !n || here.has(n) || l.length > 100 || SENTENCE.test(m[2])) return;
      const next = ls[k + (split ? 2 : 1)];
      here.set(n, { n, page: i + 1, line: k, title: letters(m[2]) >= 3 ? m[2] : isTitle(next) ? next! : "" });
    });
    // Contents pages and summaries name several chapters.
    if (here.size !== 1 || ls.filter((l) => CHAPTER.test(l)).length > 3) return;
    for (const [n, h] of here) seen.set(n, [...(seen.get(n) ?? []), h]);
  });
  // A real heading is usually the first line of its page. A mention can be anywhere.
  const best = rising([...seen.values()].flat(), (m) => (m.line === 0 ? 3 : m.line < 3 ? 1.5 : 0.5));
  return best.map((m) => {
    // Go back to the first page of the chapter: the same title, or a title page just before it.
    const key = (t: string) => cleanTitle(t).toLowerCase().slice(0, 20);
    const mine = seen.get(m.n)!.filter((x) => x.line < 3 && (x === m || (key(x.title) !== "" && key(x.title) === key(m.title)) || Math.abs(m.page - x.page) <= 3));
    const page = Math.min(m.page, ...mine.map((x) => x.page));
    const names = new Map<string, number>();
    // Capitals lose abbreviations such as LTI, so another spelling wins.
    for (const x of mine) if (letters(x.title) >= 3) names.set(x.title, (names.get(x.title) ?? 0) + (x.title === x.title.toUpperCase() ? 1 : 1000));
    return { n: m.n, page, title: cleanTitle([...names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "") };
  });
}

function fromSections(pages: string[][]): Mark[] {
  const marks: Mark[] = [];
  pages.forEach((ls, i) => {
    const found = ls.map((l) => l.match(SECTION)).filter((m) => m !== null);
    if (found.length !== 1 || ls.filter((l) => /^\d{1,2}\s?[-–.]\s?\d{1,2}\s+\p{Lu}.*\d$/u.test(l)).length > 5) return;
    if (Number(found[0][1]) > 0) marks.push({ n: Number(found[0][1]), page: i + 1, title: "" });
  });
  const first = new Map<number, Mark>();
  for (const m of marks) if (!first.has(m.n)) first.set(m.n, m);
  return rising([...first.values()]);
}

type Entry = { n: number; title: string; printed: number };

function fromContents(pages: string[][]): Mark[] {
  const at = pages.slice(0, 40).findIndex((ls) => ls.slice(0, 4).some((l) => /^(table of )?contents\b/i.test(l)));
  if (at < 0) return [];
  const entries: Entry[] = [];
  let last = at;
  for (let i = at; i < Math.min(pages.length, at + 25); i++) {
    const ends = pages[i].filter((l) => /\D\s?\d{1,4}$/.test(l)).length;
    if (i > at && ends < pages[i].length * 0.4) break;
    last = i;
    pages[i].forEach((l, k) => {
      // "3 Forces 45", "Chapter 3: Forces ... 45" or "CHAPTER THREE" with "Forces 45" on the next line.
      const spelled = l.match(CHAPTER);
      const plain = l.match(/^(\d{1,2})[.:]?\s+(\p{Lu}.*?)[\s.]+(\d{1,4})$/u);
      const n = spelled ? toNumber(spelled[1]) : plain ? Number(plain[1]) : null;
      if (!n) return;
      const rest = spelled ? (letters(spelled[2]) >= 3 ? spelled[2] : pages[i][k + 1] ?? "") : `${plain![2]} ${plain![3]}`;
      const m = rest.match(/^(.*?)[\s.]+(\d{1,4})$/);
      if (m && letters(m[1]) >= 3) entries.push({ n, title: m[1], printed: Number(m[2]) });
    });
  }
  // Chapter numbers and printed pages both rise.
  const list = rising(entries.map((e) => ({ n: e.n, page: e.printed, title: e.title })));
  if (list.length < 3) return [];
  // Printed page 1 is often PDF page 15 or so. Every title found on a page votes for the difference.
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const tops = pages.map((ls) => plain(ls.slice(0, 6).join("")));
  const votes = new Map<number, number>();
  for (const e of list) {
    const t = plain(cleanTitle(e.title)).slice(0, 25);
    if (t.length < 5) continue;
    const p = tops.findIndex((x, i) => i > last && x.includes(t));
    if (p >= 0) votes.set(p + 1 - e.page, (votes.get(p + 1 - e.page) ?? 0) + 1);
  }
  const [shift, n] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  if (n < 2) return [];
  return list.map((e) => ({ n: e.n, page: e.page + shift, title: cleanTitle(e.title) })).filter((e) => e.page > last && e.page <= pages.length);
}

export function chaptersFromText(text: string[]): (Mark & { to: number })[] {
  const pages = text.map(lines);
  const found = [fromHeadings(pages), fromContents(pages), fromSections(pages)];
  const lead = found.reduce((a, b) => (b.length > a.length ? b : a));
  if (lead.length < 2) return [];
  const marks = [...lead];
  for (const other of found) {
    if (other === lead) continue;
    for (const m of other) {
      const same = marks.find((x) => x.n === m.n);
      if (same) { same.title ||= m.title; continue; }
      const before = marks.filter((x) => x.n < m.n).at(-1);
      const after = marks.find((x) => x.n > m.n);
      if ((!before || before.page < m.page) && (!after || after.page > m.page)) {
        marks.push(m);
        marks.sort((a, b) => a.n - b.n);
      }
    }
  }
  // The last chapter ends where the appendix or the index starts.
  const start = marks.at(-1)!.page;
  const end = pages.findIndex((ls, i) => i + 1 > start + 3 && ls.slice(0, 3).some((l) => /^\W{0,3}(?:\d{1,4}\s+)?(?:appendix|appendices|index|bibliography|glossary)\b.{0,40}$/i.test(l)));
  return marks.map((m, i) => ({ ...m, title: m.title || `Chapter ${m.n}`, to: marks[i + 1] ? marks[i + 1].page - 1 : end > 0 ? end : pages.length }));
}
