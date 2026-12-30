import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newChapter } from "../src/data/demo";
import { createModel, judge } from "../src/lib/difficulty";
import { investigate, keyTerms, withoutHeaders } from "../src/lib/explain";
import type { Chapter } from "../src/types";

const model = createModel(JSON.parse(readFileSync("public/model.json", "utf8")));
const pdf = { fileName: "a.pdf", totalPages: 20, from: 1, to: 20, english: true, slides: false, calculations: 1 };
const chapter = (c: Partial<Chapter>) => newChapter(1, { pages: 20, words: 5000, score: 2.5, deep: 3, pdf, ...c });
const why = (cs: Chapter[], i = 0) => judge(cs)[i].why.join(" ");
const others = [chapter({ deep: 3.05 }), chapter({ deep: 3.05 }), chapter({ deep: 3.05 })];

describe("why", () => {
  it("a Medium chapter that leans easy says why it is still Medium", () => {
    const text = why([chapter({ deep: 2.95 }), ...others]);
    expect(text).toContain("not by enough to call it Easy");
  });
  it("thin slides admit doubt and say what would help", () => {
    const text = why([chapter({ words: 700, pdf: { ...pdf, slides: true } }), ...others]);
    expect(text).toContain("I'm not sure about this one. These are slides with only about 35 words a page");
    expect(text).toContain("Add the textbook chapter or your notes");
    expect(text).not.toContain("than your other chapters");
  });
  it("says what is hard, where, and what it is about", () => {
    const text = why([chapter({ deep: 3.6, topics: ["rotor", "slip"], hardTerms: ["equivalent circuit"], hardPage: 11 }), ...others]);
    expect(text).toContain("mainly about rotor and slip");
    expect(text).toContain("clearly more demanding");
    expect(text).toContain("around page 11 of the PDF, where it leans on equivalent circuit. Start there");
  });
  it("never shows the old message", () => {
    for (const deep of [2, 2.9, 3, 3.1, 4]) expect(why([chapter({ deep }), ...others])).not.toMatch(/easier to read|harder to read/);
  });
});

describe("finding terms", () => {
  const text = "The magnetic circuit carries flux. A magnetic circuit has reluctance. The magnetic circuit and its reluctance limit the flux. More reluctance means less flux. Use 50 kHz, 60 kHz or 70 kHz.";
  it("prefers phrases, skips units and everyday words", () => {
    const t = keyTerms(text, model, 3);
    expect(t).toContain("magnetic circuit");
    expect(t).toContain("reluctance");
    expect(t).not.toContain("khz");
  });
  it("handles hyphens and names the term that matters", async () => {
    const p = [{ text: "The lumped-element model holds. A chair stands here.", page: 4 }, { text: "A cat.", page: 5 }];
    const score = async (ts: string[]) => ts.map((t) => (t.includes("lumped-element") ? 3 : 2));
    const f = await investigate(p, [], model, score);
    expect(f.hardPage).toBe(4);
    expect(f.hardTerms.join()).toContain("lumped-element");
  });
  it("drops headers that repeat on every page", () =>
    expect(withoutHeaders(Array.from({ length: 10 }, (_, i) => `SSP Organization ${i}\nPage text ${"abc"[i % 3]}${i}x`)).join()).not.toContain("SSP"));
});
