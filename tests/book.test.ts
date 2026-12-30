import { describe, expect, it } from "vitest";
import { toNumber } from "../src/lib/bookText";
import { findChapters } from "../src/lib/outline";

const body = "Registers hold binary data and move it between the parts of a computer.\nAs Chapter 9 explains, timing matters.\nMore text follows here.";
const names = ["Digital Logic Circuits", "Digital Components", "Data Representation", "Register Transfer and Microoperations", "Basic Computer Organization and Design"];
const word = ["ONE", "TWO", "THREE", "FOUR", "FIVE"];

/** Chapters of 20 pages after 16 pages of front matter, then an index. */
function book(opening: (i: number) => string, header: (i: number, page: number) => string, contents = "") {
  const pages = Array(16).fill("Preface\nThis book is about computers.");
  if (contents) pages[4] = contents;
  names.forEach((_, i) => { for (let k = 0; k < 20; k++) pages.push(`${k === 0 ? opening(i) : header(i, i * 20 + k + 1)}\n${body}`); });
  return [...pages, "Index\nAdder, 12", "Buffer, 40"];
}
const expected = names.map((title, i) => ({ title, from: 17 + i * 20, to: 36 + i * 20 }));

describe("a book without bookmarks", () => {
  it('"CHAPTER ONE" with page headers', () =>
    expect(findChapters([], book((i) => `CHAPTER ${word[i]}\n${names[i]}\nIN THIS CHAPTER\n${i + 1}-1 First Section`,
      (i, p) => (p % 2 ? `SECTION ${i + 1}-2 Some Section ${p}` : `${p} CHAPTER ${word[i]} ${names[i]}`)))).toEqual(expected));
  it("scanned headings with spaces between the letters", () =>
    expect(findChapters([], book((i) => `${`CHAPTER ${word[i]}`.split("").filter((c) => c !== " ").join(" ")}\n${names[i]}`, () => "")).map((c) => c.from)).toEqual(expected.map((c) => c.from)));
  it("only a contents page, with printed page numbers", () => {
    const contents = `Contents\nPreface ix\n${names.map((n, i) => `${i + 1} ${n} ${i * 20 + 1}\n${i + 1}-1 First Section ${i * 20 + 1}`).join("\n")}\nIndex 101`;
    expect(findChapters([], book((i) => `${names[i]}`, () => "", contents))).toEqual(expected);
  });
  it("only section numbers", () =>
    expect(findChapters([], book((i) => `${i + 1}-1 First Section`, () => "")).map((c) => c.from)).toEqual(expected.map((c) => c.from)));
  it("does not take mentions for chapters", () => expect(findChapters([], Array(60).fill(body))).toEqual([]));
  it("reads numbers in every style", () => expect(["7", "SEVEN", "vii", "XIV", "twenty-one", "civil"].map(toNumber)).toEqual([7, 7, 7, 14, 21, null]));
});
