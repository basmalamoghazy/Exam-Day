import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import { findChapters, type FoundChapter, type OutlineEntry } from "./outline";

export type PdfText = { fileName: string; pages: string[]; found: FoundChapter[] };

export class PdfError extends Error {}

type Lib = typeof import("pdfjs-dist");
let lib: Promise<Lib> | null = null;

/** The reader is large, so it is only downloaded when the first PDF is added. */
function loadLib(): Promise<Lib> {
  lib ??= (async () => {
    const [pdfjs, worker] = await Promise.all([
      import("pdfjs-dist/legacy/build/pdf.min.mjs") as Promise<unknown> as Promise<Lib>,
      import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  })().catch((e) => { lib = null; throw e; });
  return lib;
}

export function joinItems(items: { str?: string; hasEOL?: boolean }[]): string {
  let text = "";
  for (const i of items) if (i.str !== undefined) text += i.str + (i.hasEOL ? "\n" : "");
  return text.normalize("NFKC").replace(/(\p{Ll})[-\u00ad]\n(\p{Ll})/gu, "$1$2");
}

type Doc = Awaited<PDFDocumentLoadingTask["promise"]>;

/** The PDF's bookmarks, two levels deep. */
async function readOutline(doc: Doc): Promise<OutlineEntry[]> {
  const out: OutlineEntry[] = [];
  const walk = async (items: Awaited<ReturnType<Doc["getOutline"]>>, level: number) => {
    for (const i of items ?? []) {
      try {
        const dest = typeof i.dest === "string" ? await doc.getDestination(i.dest) : i.dest;
        const ref = dest?.[0];
        if (ref) out.push({ level, title: i.title, page: (typeof ref === "number" ? ref : await doc.getPageIndex(ref)) + 1 });
      } catch { /* A broken bookmark is skipped. */ }
      if (level === 0) await walk(i.items, 1);
    }
  };
  await walk(await doc.getOutline(), 0);
  return out;
}

export async function readPages(task: PDFDocumentLoadingTask, onPage?: (done: number, total: number) => void): Promise<{ pages: string[]; found: FoundChapter[] }> {
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      try {
        const page = await doc.getPage(n);
        pages.push(joinItems((await page.getTextContent()).items as { str?: string; hasEOL?: boolean }[]));
        page.cleanup();
      } catch {
        pages.push(""); // One damaged page shouldn't lose the whole chapter.
      }
      onPage?.(n, doc.numPages);
    }
    return { pages, found: findChapters(await readOutline(doc).catch(() => []), pages) };
  } finally {
    await task.destroy();
  }
}

/** Reads the text of every page. The file never leaves the device. */
export async function readPdf(file: File, onPage?: (done: number, total: number) => void): Promise<PdfText> {
  let pdfjs: Lib;
  try {
    pdfjs = await loadLib();
  } catch {
    throw new PdfError("The PDF reader didn't load. Check your connection and try again, or type the chapter instead.");
  }
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    return { fileName: file.name, ...(await readPages(pdfjs.getDocument({ data, verbosity: 0 }), onPage)) };
  } catch (e) {
    if ((e as Error)?.name === "PasswordException") {
      throw new PdfError("This PDF is locked with a password. Save a copy without the password, or type the chapter and its pages instead.");
    }
    throw new PdfError("This file is damaged or isn't a PDF. Try downloading it again, or type the chapter and its pages instead.");
  }
}
