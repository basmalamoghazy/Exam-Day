import type { Answer, Ask } from "./transformer.worker";

let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, { resolve: (s: number[]) => void; reject: (e: Error) => void }>();

function start(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./transformer.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<Answer>) => {
    const w = waiting.get(e.data.id);
    waiting.delete(e.data.id);
    if (e.data.scores) w?.resolve(e.data.scores);
    else w?.reject(new Error(e.data.error));
  };
  worker.onerror = (e) => {
    for (const w of waiting.values()) w.reject(new Error(e.message));
    waiting.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/** Scores each text with the fine-tuned transformer. Higher is harder. */
export function transformerScores(texts: string[]): Promise<number[]> {
  return new Promise((resolve, reject) => {
    const id = next++;
    waiting.set(id, { resolve, reject });
    start().postMessage({ id, base: new URL(import.meta.env.BASE_URL, location.href).href, texts } satisfies Ask);
  });
}
