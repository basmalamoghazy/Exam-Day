import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { createTokenizer, type Tokenizer } from "./tokenizer";

// Runs the fine-tuned transformer away from the page, so the page never freezes.

export type Ask = { id: number; base: string; texts: string[] };
export type Answer = { id: number; scores?: number[]; error?: string };

const MAX_TOKENS = 256;

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
// More threads need special headers, which many free hosts don't send.
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

let ready: Promise<{ session: ort.InferenceSession; tokenizer: Tokenizer }> | null = null;

async function load(base: string) {
  const get = async (name: string) => {
    const r = await fetch(`${base}transformer/${name}`);
    if (!r.ok) throw new Error(`${name} is missing`);
    return r;
  };
  const [vocab, model] = await Promise.all([get("vocab.txt").then((r) => r.text()), get("model.onnx").then((r) => r.arrayBuffer())]);
  return {
    tokenizer: createTokenizer(vocab.replace(/\n$/, "").split("\n")),
    session: await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ["wasm"] }),
  };
}

self.onmessage = async (e: MessageEvent<Ask>) => {
  const { id, base, texts } = e.data;
  try {
    ready ??= load(base).catch((x) => { ready = null; throw x; });
    const { session, tokenizer } = await ready;
    const scores: number[] = [];
    // One text at a time: no padding, so the answer matches Python exactly.
    for (const text of texts) {
      const ids = BigInt64Array.from(tokenizer.encode(text, MAX_TOKENS), BigInt);
      const dims = [1, ids.length];
      const out = await session.run({
        input_ids: new ort.Tensor("int64", ids, dims),
        attention_mask: new ort.Tensor("int64", new BigInt64Array(ids.length).fill(1n), dims),
      });
      scores.push(Number(out.score.data[0]));
    }
    postMessage({ id, scores } satisfies Answer);
  } catch (x) {
    postMessage({ id, error: String(x) } satisfies Answer);
  }
};
