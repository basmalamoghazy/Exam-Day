import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyse } from "../src/lib/analyse";
import { calculationRate, createModel, judge, looksEnglish, proseOnly } from "../src/lib/difficulty";
import { newChapter } from "../src/data/demo";

const model = createModel(JSON.parse(readFileSync("public/model.json", "utf8")));
const samples: { text: string; score: number }[] = JSON.parse(readFileSync("tests/parity.json", "utf8"));

it.each(samples)("TypeScript gives the same score as Python: $score", ({ text, score }) =>
  expect(model.score(text)).toBeCloseTo(score, 3));

it("equations are removed before scoring, sentences are kept", () => {
  expect(proseOnly("The force on the beam is large.\nF = m a + 3 x\nσ = M y / I\nThen we find the stress.")).toBe(
    "The force on the beam is large.\nThen we find the stress.");
});

it("spots text that isn't English", () => {
  expect(looksEnglish("La poutre est soumise à une charge répartie et la contrainte maximale se trouve dans la fibre la plus éloignée ".repeat(5))).toBe(false);
  expect(looksEnglish(samples[3].text.repeat(3))).toBe(true);
});

it("a scan has no text to read, slides are recognised", () => {
  expect(analyse("scan.pdf", ["", " ", "3"], 1, 3, model)).toBeNull();
  const a = analyse("slides.pdf", Array(10).fill(samples[2].text), 1, 10, model)!;
  expect(a.pdf.slides).toBe(true);
});

it("finds calculation chapters, even when equations are missing from the text", () => {
  expect(calculationRate("The motor draws 12 A at 230 V and turns at 1450 rpm, so the input power is 2.76 kW before losses.")).toBeGreaterThan(10);
  expect(calculationRate(samples[1].text)).toBe(0);
});

const pdf = (calculations: number) => ({ fileName: "", totalPages: 1, from: 1, to: 1, english: true, slides: false, calculations });
const labels = (cs: ReturnType<typeof newChapter>[]) => judge(cs).map((c) => c.difficulty);

describe("the AI decides, not the student", () => {
  const cs = () => [2, 2.3, 2.6].map((score, i) => newChapter(i, { score, pdf: pdf(0) }));
  it("compares chapters with each other", () => expect(labels(cs())).toEqual(["Easy", "Medium", "Hard"]));
  it("the opposite opinion doesn't change a clear verdict", () => {
    const list = cs();
    list[0].opinion = "Hard"; list[1].opinion = "Hard"; list[2].opinion = "Easy";
    expect(labels(list)).toEqual(["Easy", "Medium", "Hard"]);
    expect(judge(list)[0].why.join(" ")).toContain("You said Hard");
  });
  it("an opinion only tips a chapter that is on the line", () => {
    const list = [2.2, 2.32, 2.1].map((score, i) => newChapter(i, { score, pdf: pdf(0) }));
    expect(labels(list)[1]).toBe("Medium");
    list[1].opinion = "Hard";
    expect(labels(list)[1]).toBe("Hard");
  });
  it("without text, one opinion alone isn't enough", () => {
    expect(labels([newChapter(1, { opinion: "Hard" })])).toEqual(["Medium"]);
    expect(labels([newChapter(1, { opinion: "Hard", problems: true })])).toEqual(["Hard"]);
  });
  it("more calculation makes a chapter harder", () => {
    const list = [3, 3, 8].map((r, i) => newChapter(i, { score: 2.4, problems: true, pdf: pdf(r) }));
    expect(labels(list)[2]).toBe("Hard");
  });
  it("works with one chapter", () => {
    expect(labels([newChapter(1, { score: 3, pdf: pdf(0) })])).toEqual(["Hard"]);
    expect(labels([newChapter(1, { score: 1, pdf: pdf(0) })])).toEqual(["Easy"]);
  });
});
