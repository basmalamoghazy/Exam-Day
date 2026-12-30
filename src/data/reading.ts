/**
 * What the app really said about six chapters of "Mathematics for Machine Learning"
 * by Deisenroth, Faisal and Ong (mml-book.com). Shown on the landing page.
 */
export const READING: { name: string; level: number; difficulty: "Easy" | "Medium" | "Hard"; time: string; why: string[] }[] = [
  { name: "Linear Algebra", level: 44, difficulty: "Medium", time: "3 h 30 min", why: ["It's mainly about vector, linear and matrix.", "It's about as demanding as your other chapters.", "There are about 9 equations or values with units on each page, so I added time for working through them."] },
  { name: "Analytic Geometry", level: 56, difficulty: "Medium", time: "1 h 55 min", why: ["It's mainly about vector, inner product and projection.", "It's about as demanding as your other chapters.", "The hardest part leans on orthonormal basis."] },
  { name: "Matrix Decompositions", level: 48, difficulty: "Medium", time: "3 h 5 min", why: ["It's mainly about matrix, vectors and eigenvalues.", "It's about as demanding as your other chapters.", "The hardest part leans on eigenvectors."] },
  { name: "Vector Calculus", level: 97, difficulty: "Hard", time: "3 h 5 min", why: ["It's mainly about derivatives, gradient and partial.", "It's harder than your other chapters in two ways: the explanations are more demanding and there's more to calculate.", "The hardest part is around page 172 of the PDF, where it leans on k-th order and vector. Start there while you're fresh."] },
  { name: "Probability and Distributions", level: 33, difficulty: "Medium", time: "4 h 25 min", why: ["It's mainly about random variable, distribution and probability.", "It's a little lighter than your other chapters, but not by enough to call it Easy.", "There are about 7 equations or values with units on each page, so I added time for working through them."] },
  { name: "Continuous Optimization", level: 15, difficulty: "Easy", time: "1 h 30 min", why: ["It's mainly about convex, gradient and optimization.", "It's lighter than your other chapters in two ways: the explanations are more straightforward and there's less to calculate.", "There are about 6 equations or values with units on each page, so I added time for working through them."] },
];
