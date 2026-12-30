import { describe, expect, it } from "vitest";
import { learnPace, type Finished } from "../src/lib/pace";
import type { Difficulty } from "../src/types";

const one = (ratio: number, difficulty: Difficulty = "Medium", subjectId = "a"): Finished => ({ subjectId, difficulty, ratio, skimmed: false });
const factor = (f: Finished[], d: Difficulty = "Medium", s = "a") => learnPace(f).predict(s, d).factor;

describe("learning the student's pace", () => {
  it("starts from the app's own guess", () => expect(factor([])).toBeCloseTo(1));
  it("one fast chapter moves it, but not all the way", () => {
    expect(factor([one(0.5)])).toBeLessThan(0.85);
    expect(factor([one(0.5)])).toBeGreaterThan(0.55);
  });
  it("trusts many chapters more than one", () => {
    expect(factor(Array(10).fill(one(0.5)))).toBeLessThan(factor([one(0.5)]));
    expect(factor(Array(10).fill(one(0.5)))).toBeCloseTo(0.5, 1);
  });
  it("one strange chapter does not ruin a steady record", () => expect(factor([...Array(8).fill(one(1)), one(3)])).toBeLessThan(1.3));
  it("learns easy and hard chapters separately", () => {
    const f = Array.from({ length: 6 }, () => [one(0.6, "Easy"), one(1.5, "Hard")]).flat();
    expect(factor(f, "Easy")).toBeLessThan(0.85);
    expect(factor(f, "Hard")).toBeGreaterThan(1.15);
  });
  it("a new subject learns from the others, but less", () => {
    const f = Array(6).fill(one(0.6));
    expect(factor(f, "Medium", "b")).toBeLessThan(0.85);
    expect(factor(f, "Medium", "b")).toBeGreaterThan(factor(f));
  });
  it("recent chapters count more", () => {
    const slow = Array(10).fill(one(1.4)), fast = Array(10).fill(one(0.7));
    expect(factor([...slow, ...fast])).toBeLessThan(factor([...fast, ...slow]));
  });
  it("the range gets narrower with experience", () => {
    const width = (n: number) => { const p = learnPace(Array(n).fill(one(0.9))).predict("a", "Medium"); return p.high / p.low; };
    expect(width(3)).toBeLessThan(width(0));
    expect(width(12)).toBeLessThan(width(3));
  });
});

// ---- Simulated students -----------------------------------------------------
// There is no real student data yet. The students below do not follow the model's own
// assumptions: they have outliers, speed up over time, and differ more or less than expected.

function random(seed: number) {
  let s = seed;
  const u = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const normal = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  return { u, normal };
}

/** The first version of the app: total real time over total expected time, for each subject. */
function average(f: Finished[], subjectId: string) {
  const own = f.filter((x) => x.subjectId === subjectId);
  const use = own.length ? own : f;
  return use.length ? Math.min(2, Math.max(0.5, use.reduce((s, x) => s + x.ratio, 0) / use.length)) : 1;
}

function simulate(spread: number, noise: number, students = 400) {
  const { u, normal } = random(7);
  const err = { fixed: [0, 0], average: [0, 0], bayes: [0, 0] };
  const n = [0, 0];
  let inside = 0;
  for (let i = 0; i < students; i++) {
    const student = normal() * 0.35 * spread;
    const subject = Array.from({ length: 4 }, () => normal() * 0.2 * spread);
    const level: Record<Difficulty, number> = { Easy: normal() * 0.2 * spread, Medium: normal() * 0.2 * spread, Hard: normal() * 0.2 * spread };
    const speedUp = u() * 0.2;
    const done: Finished[] = [];
    for (let k = 0; k < 24; k++) {
      const s = Math.floor(u() * 4);
      const d = (["Easy", "Medium", "Hard"] as const)[Math.floor(u() * 3)];
      const odd = u() < 0.08 ? normal() * 0.8 : 0;
      const truth = student + subject[s] + level[d] - (speedUp * k) / 24 + normal() * noise + odd;
      const p = learnPace(done).predict(`${s}`, d);
      const late = k >= 8 ? 1 : 0;
      n[late]++;
      err.fixed[late] += Math.abs(truth);
      err.average[late] += Math.abs(truth - Math.log(average(done, `${s}`)));
      err.bayes[late] += Math.abs(truth - Math.log(p.factor));
      if (truth >= Math.log(p.low) && truth <= Math.log(p.high)) inside++;
      done.push({ subjectId: `${s}`, difficulty: d, ratio: Math.exp(truth), skimmed: false });
    }
  }
  const percent = (e: number[]) => e.map((x, i) => Math.round((Math.exp(x / n[i]) - 1) * 1000) / 10);
  return { fixed: percent(err.fixed), average: percent(err.average), bayes: percent(err.bayes), inside: inside / (n[0] + n[1]) };
}

describe("on simulated students", () => {
  it.each([["as expected", 1, 0.25], ["very different from each other", 1.6, 0.25], ["all alike", 0.5, 0.25], ["unpredictable", 1, 0.4]])("%s", (name, spread, noise) => {
    const r = simulate(spread as number, noise as number);
    for (const k of [0, 1]) expect(r.bayes[k]).toBeLessThan(r.average[k]);
    expect(r.bayes[1]).toBeLessThan(r.fixed[1]);
    expect(r.inside).toBeGreaterThan(0.7);
    expect(r.inside).toBeLessThan(0.92);
  });
});
