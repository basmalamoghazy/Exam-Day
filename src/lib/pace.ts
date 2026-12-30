import type { AppState, Chapter, Difficulty, Subject } from "../types";

/**
 * Learns how long this student takes, with Bayesian regression.
 *
 * For every finished chapter we know log(real minutes / expected minutes). We assume
 *
 *   log ratio = the student + the subject + the difficulty + noise
 *
 * where each part starts near 0 (the app's own guess is right) and moves as evidence
 * comes in. So one odd chapter changes little, many chapters change a lot, and what is
 * learned in one subject helps the others. The answer is exact, so nothing is "trained":
 * it takes about a millisecond on the student's own device.
 */
const STUDENT = 0.35 ** 2;
const SUBJECT = 0.2 ** 2;
const DIFFICULTY = 0.2 ** 2;
/**
 * How much one chapter differs by chance, and how far this student is from the app's guess.
 * Nobody knows these in advance, so every combination is tried and weighted by how well
 * it explains the data.
 */
const NOISE = [{ sd: 0.15, prior: 0.15 }, { sd: 0.25, prior: 0.3 }, { sd: 0.4, prior: 0.35 }, { sd: 0.6, prior: 0.2 }];
const SPREAD = [{ size: 0.5, prior: 0.2 }, { size: 1, prior: 0.4 }, { size: 2, prior: 0.4 }];
const SETTINGS = NOISE.flatMap((n) => SPREAD.map((s) => ({ sd: n.sd, scale: s.size ** 2, prior: n.prior * s.prior })));
/** A chapter counts half as much once this many newer ones are finished. */
const HALF_LIFE = 12;
/** Older chapters than this say almost nothing. */
const MEMORY = 60;
/** 80% of chapters should land inside the range. */
const Z80 = 1.2816;

export type Finished = { subjectId: string; difficulty: Difficulty; ratio: number; skimmed: boolean };
export type Prediction = { factor: number; low: number; high: number };
export type PaceModel = { count: number; predict(subjectId: string, difficulty: Difficulty): Prediction };

type Key = { subjectId: string; difficulty: Difficulty };
const shared = (a: Key, b: Key) =>
  STUDENT + (a.subjectId === b.subjectId ? SUBJECT : 0) + (a.difficulty === b.difficulty ? DIFFICULTY : 0);

/** Lower triangle L with L Lᵀ = a. */
function cholesky(a: number[][]): number[][] {
  const l = a.map((r) => r.map(() => 0));
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j <= i; j++) {
      let s = a[i][j];
      for (let k = 0; k < j; k++) s -= l[i][k] * l[j][k];
      l[i][j] = i === j ? Math.sqrt(s) : s / l[j][j];
    }
  }
  return l;
}

/** Solves L x = b. */
function forward(l: number[][], b: number[]): number[] {
  const x: number[] = [];
  for (let i = 0; i < b.length; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= l[i][k] * x[k];
    x.push(s / l[i][i]);
  }
  return x;
}

/** `finished` is in the order the chapters were finished, oldest first. */
export function learnPace(finished: Finished[]): PaceModel {
  const data = finished.slice(-MEMORY);
  const y = data.map((f) => Math.log(Math.min(5, Math.max(0.2, f.ratio))));
  const fits = SETTINGS.map(({ sd, scale, prior }) => {
    const l = cholesky(data.map((a, i) => data.map((b, j) => {
      if (i !== j) return scale * shared(a, b);
      const age = 2 ** ((data.length - 1 - i) / HALF_LIFE);
      return scale * shared(a, b) + sd ** 2 * age * (a.skimmed ? 2 : 1);
    })));
    const z = forward(l, y);
    // How well this setting explains the data (log marginal likelihood).
    const evidence = Math.log(prior) - z.reduce((s, v) => s + v * v, 0) / 2 - l.reduce((s, r, i) => s + Math.log(r[i]), 0);
    return { sd, scale, l, z, evidence };
  });
  const best = Math.max(...fits.map((f) => f.evidence));
  const weights = fits.map((f) => Math.exp(f.evidence - best));
  const total = weights.reduce((a, b) => a + b, 0);

  return {
    count: finished.length,
    predict(subjectId, difficulty) {
      const key = { subjectId, difficulty };
      const k = data.map((d) => shared(key, d));
      const each = fits.map((f, i) => {
        const v = forward(f.l, k.map((x) => x * f.scale));
        return {
          w: weights[i] / total,
          mean: v.reduce((s, x, j) => s + x * f.z[j], 0),
          variance: f.scale * shared(key, key) - v.reduce((s, x) => s + x * x, 0) + f.sd ** 2,
        };
      });
      const mean = each.reduce((s, e) => s + e.w * e.mean, 0);
      const variance = each.reduce((s, e) => s + e.w * (e.variance + (e.mean - mean) ** 2), 0);
      const at = (x: number) => Math.min(3, Math.max(0.33, Math.exp(x)));
      return { factor: at(mean), low: at(mean - Z80 * Math.sqrt(variance)), high: at(mean + Z80 * Math.sqrt(variance)) };
    },
  };
}

const isFinished = (c: Chapter) => c.actualMinutes != null && !!c.estimatedMinutes;

export function paceModel(state: AppState): PaceModel {
  const done = state.subjects.flatMap((s) => s.chapters.filter(isFinished).map((c) => ({ s, c })));
  done.sort((a, b) => (a.c.finishedOn ?? "").localeCompare(b.c.finishedOn ?? ""));
  return learnPace(done.map(({ s, c }) => ({
    subjectId: s.id, difficulty: c.difficulty, ratio: c.actualMinutes! / c.estimatedMinutes!, skimmed: c.skimmed,
  })));
}

/** The factor for each difficulty in one subject. */
export function paceOf(state: AppState, s: Subject, model = paceModel(state)): Record<Difficulty, number> {
  const f = (d: Difficulty) => model.predict(s.id, d).factor;
  return { Easy: f("Easy"), Medium: f("Medium"), Hard: f("Hard") };
}
