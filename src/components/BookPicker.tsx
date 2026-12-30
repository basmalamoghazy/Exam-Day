import { useState } from "react";
import { Icon } from "../App";
import type { FoundChapter } from "../lib/outline";
import type { PdfText } from "../lib/pdf";

type Row = { id: number; on: boolean; title: string; from: string; /** "" follows the next chapter. */ to: string };
let nextId = 0;
const row = (x: Partial<Row> = {}): Row => ({ id: nextId++, on: true, title: "", from: "", to: "", ...x });
const digits = (s: string) => s.replace(/\D/g, "").slice(0, 5);

/** The chapters of a whole book. The app fills in what it finds, and everything can be corrected or typed. */
export default function BookPicker({ pdf, splitting, onAdd, onWhole, onClose }: {
  pdf: PdfText; splitting: boolean; onAdd: (chapters: FoundChapter[]) => void; onWhole: () => void; onClose: () => void;
}) {
  const total = pdf.pages.length;
  const guessed = pdf.found.length > 0;
  const [rows, setRows] = useState<Row[]>(() => (guessed ? pdf.found.map((c) => row({ title: c.title, from: String(c.from), to: String(c.to) })) : [row(), row(), row()]));
  const [error, setError] = useState("");
  const set = (id: number, x: Partial<Row>) => { setError(""); setRows((r) => r.map((q) => (q.id === id ? { ...q, ...x } : q))); };

  /** Where a chapter ends when its box is empty: just before the next one starts. */
  const autoEnd = (r: Row) => {
    const start = Number(r.from);
    const later = rows.map((q) => Number(q.from)).filter((n) => n > start);
    return later.length > 0 ? Math.min(...later) - 1 : total;
  };
  const used = rows.filter((r) => r.on && r.from !== "");
  const allOff = rows.every((r) => !r.on);

  function add() {
    const out: FoundChapter[] = [];
    for (const r of used) {
      const from = Number(r.from);
      const to = r.to ? Number(r.to) : autoEnd(r);
      const name = r.title.trim() || `The chapter on page ${from}`;
      if (from < 1 || from > total || to > total) return setError(`${name}: this PDF has pages 1 to ${total}.`);
      if (to < from) return setError(`${name}: the last page is before the first.`);
      out.push({ title: r.title.trim(), from, to });
    }
    onAdd(out.sort((a, b) => a.from - b.from));
  }

  return (
    <section className="card book" aria-label={`Chapters in ${pdf.fileName}`}>
      <h3>{guessed ? `Found ${pdf.found.length} chapters in ${pdf.fileName}` : `Where are the chapters in ${pdf.fileName}?`}</h3>
      <p className="hint">{guessed ? "Untick what you don't need. Fix a name or a page if it's wrong." : "I couldn't find them by myself. Type the first page of each chapter, and I'll work out where it ends."}</p>
      <p className="hint">Use the page numbers your PDF reader shows, from 1 to {total}. They can differ from the ones printed in the book.</p>
      {guessed && <button type="button" className="link" onClick={() => setRows(rows.map((r) => ({ ...r, on: allOff })))}>{allOff ? "Select all" : "Clear all"}</button>}
      <ol className="plain book-rows">
        {rows.map((r, i) => {
          const start = Number(r.from);
          const text = pdf.pages[start - 1]?.replace(/\s+/g, " ").trim().slice(0, 70);
          const label = r.title || `Chapter ${i + 1}`;
          return (
            <li key={r.id} className={r.on ? "" : "off"}>
              <input type="checkbox" checked={r.on} aria-label={`Add ${label}`} onChange={(e) => set(r.id, { on: e.target.checked })} />
              <input className="book-title" aria-label={`Name of chapter ${i + 1}`} placeholder={`Chapter ${i + 1}`} value={r.title} onChange={(e) => set(r.id, { title: e.target.value })} />
              <span className="book-pages">
                <span>pages</span>
                <input className="number" inputMode="numeric" aria-label={`First page of ${label}`} value={r.from} onChange={(e) => set(r.id, { from: digits(e.target.value) })} />
                <span>to</span>
                <input className="number" inputMode="numeric" aria-label={`Last page of ${label}`} value={r.to} placeholder={r.from ? String(autoEnd(r)) : ""} onChange={(e) => set(r.id, { to: digits(e.target.value) })} />
                <button type="button" className="icon" aria-label={`Remove ${label}`} title="Remove" onClick={() => setRows(rows.filter((q) => q.id !== r.id))}><Icon d="M6 6l12 12M18 6L6 18" /></button>
              </span>
              {r.from !== "" && <span className="hint starts">{start > total || start < 1 ? `This PDF has ${total} pages.` : text ? `Page ${start} starts: “${text}…”` : `Page ${start} has no text.`}</span>}
            </li>
          );
        })}
      </ol>
      <button type="button" className="small" onClick={() => setRows([...rows, row()])}>Add a row</button>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row wrap">
        <button type="button" className="main" disabled={used.length === 0} onClick={add}>{splitting ? "Split into" : "Add"} {used.length} {used.length === 1 ? "chapter" : "chapters"}</button>
        {!splitting && <button type="button" className="link" onClick={onWhole}>It's just one chapter</button>}
        <button type="button" className="link" onClick={onClose}>Cancel</button>
      </div>
    </section>
  );
}
