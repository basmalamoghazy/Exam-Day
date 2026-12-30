import { readFileSync } from "node:fs";
import * as ort from "onnxruntime-web/wasm";
import { expect, it } from "vitest";
import { createTokenizer } from "../src/lib/tokenizer";

const samples: { text: string; ids: number[]; score: number }[] = JSON.parse(readFileSync("tests/transformer.json", "utf8"));
const tokenizer = createTokenizer(readFileSync("public/transformer/vocab.txt", "utf8").replace(/\n$/, "").split("\n"));

it.each(samples)("same tokens as Hugging Face: $text", ({ text, ids }) => expect(tokenizer.encode(text, 256)).toEqual(ids));

it("same scores as Python, through the browser runtime", async () => {
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(new Uint8Array(readFileSync("public/transformer/model.onnx")), { executionProviders: ["wasm"] });
  for (const s of samples) {
    const ids = BigInt64Array.from(tokenizer.encode(s.text, 256), BigInt);
    const out = await session.run({
      input_ids: new ort.Tensor("int64", ids, [1, ids.length]),
      attention_mask: new ort.Tensor("int64", new BigInt64Array(ids.length).fill(1n), [1, ids.length]),
    });
    // The int8 arithmetic rounds a little differently on each kind of CPU. On all 945 test
    // texts the browser scores moved by 0.04 on average, and the correlation stayed 0.851.
    expect(Math.abs(Number(out.score.data[0]) - s.score)).toBeLessThan(0.1);
  }
}, 60_000);
