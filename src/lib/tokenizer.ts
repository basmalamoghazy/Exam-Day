/**
 * The tokenizer of BERT-style models ("uncased" WordPiece). tests/transformer.test.ts
 * checks that it gives the same ids as Hugging Face's own tokenizer.
 */
export type Tokenizer = { encode(text: string, maxTokens: number): number[] };

const CLEAN = /[\u0000\ufffd]|[^\P{C}\t\n\r]/gu;
const ACCENTS = /\p{Mn}/gu;
const CJK = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u{20000}-\u{2a6df}\u{2a700}-\u{2b73f}\u{2b740}-\u{2b81f}\u{2b820}-\u{2ceaf}\u{2f800}-\u{2fa1f}]/gu;
// BERT also counts ASCII signs such as $ + < = > ^ ` | ~ as punctuation.
const PIECES = /[\p{P}$+<=>^`|~]|[^\s\p{P}$+<=>^`|~]+/gu;
const LONGEST_WORD = 100;

export function createTokenizer(vocab: string[]): Tokenizer {
  const ids = new Map(vocab.map((w, i) => [w, i]));
  const unknown = ids.get("[UNK]")!;
  const start = ids.get("[CLS]")!;
  const end = ids.get("[SEP]")!;

  const word = (w: string): number[] => {
    const chars = [...w];
    if (chars.length > LONGEST_WORD) return [unknown];
    const out: number[] = [];
    for (let from = 0; from < chars.length;) {
      let to = chars.length;
      let id: number | undefined;
      for (; to > from; to--) {
        id = ids.get((from > 0 ? "##" : "") + chars.slice(from, to).join(""));
        if (id !== undefined) break;
      }
      if (id === undefined) return [unknown];
      out.push(id);
      from = to;
    }
    return out;
  };

  return {
    encode(text, maxTokens) {
      const clean = text.replace(CLEAN, "").replace(CJK, " $& ").normalize("NFD").replace(ACCENTS, "").toLowerCase();
      const out = [start];
      for (const w of clean.match(PIECES) ?? []) {
        for (const id of word(w)) {
          if (out.length === maxTokens - 1) return [...out, end];
          out.push(id);
        }
      }
      return [...out, end];
    },
  };
}
