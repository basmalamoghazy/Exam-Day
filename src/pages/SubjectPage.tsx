import { useEffect, useRef, useState, type DragEvent } from "react";
import type { PageProps } from "../App";
import BookPicker from "../components/BookPicker";
import ChapterRow from "../components/ChapterRow";
import Choice from "../components/Choice";
import { newChapter } from "../data/demo";
import { analyse, analysePasted, applyAnalysis, SCANNED } from "../lib/analyse";
import { addDays, formatMinutes } from "../lib/dates";
import { studyMinutes } from "../lib/time";
import { judge, loadModel, type Model } from "../lib/difficulty";
import { investigate, keyTerms, passagesOf, type Passage } from "../lib/explain";
import { transformerScores } from "../lib/transformer";
import type { FoundChapter } from "../lib/outline";
import { PdfError, readPdf, type PdfText } from "../lib/pdf";
import { paceModel, paceOf, type PaceModel } from "../lib/pace";
import type { Chapter, Subject } from "../types";

// Text of the PDFs added since the page was opened. Never saved.
const openPdfs = new Map<string, PdfText>();
let model: Model | null = null;

/** Passages the AI hasn't finished reading. Kept for this tab only, so a refresh can carry on. */
type Waiting = { passages: Passage[]; topics: string[] };
const KEY = "exam-day-reading";
const waiting = new Map<string, Waiting>((() => {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); } catch { return []; }
})());
const inProgress = new Set<Waiting>();
const saveWaiting = () => { try { sessionStorage.setItem(KEY, JSON.stringify([...waiting])); } catch { /* full: only a refresh is affected */ } };

/** From this many pages, a PDF is probably a whole book. */
const BOOK_PAGES = 100;
type Book = { pdf: PdfText; /** The chapter that is being split up. */ replaces: string | null };
type Problem = { file: string; message: string; pages?: number };

/** "03_Fluid-statics.pdf" becomes "Fluid statics". The list already has numbers. */
const nameFrom = (file: string) =>
  file.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim().replace(/^\d+[.)\s]+(?=\S*\p{L})/u, "");

const TECHNICAL = /engineer|math|physic|mechanic|electr|statistic|robotic|chemi|هندس|رياضيات|فيزياء/i;

export default function SubjectPage({ state, update, go, today, subject }: PageProps & { subject: Subject }) {
  const [busy, setBusy] = useState("");
  const [problems, setProblems] = useState<Problem[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [reading, setReading] = useState(0);
  const [slow, setSlow] = useState("");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = subject.chapters;
  const learned = paceModel(state);
  const pace = paceOf(state, subject, learned);

  const rangeOf = (c: Chapter) => {
    if (learned.count < 2) return "";
    const p = learned.predict(subject.id, c.difficulty);
    const at = (x: number) => Math.max(5, Math.round((studyMinutes(c) * x) / 5) * 5);
    return `Likely between ${formatMinutes(at(p.low))} and ${formatMinutes(at(p.high))} for you.`;
  };
  const paceText = (m: PaceModel) => {
    const change = Math.round((m.predict(subject.id, "Medium").factor - 1) * 20) * 5;
    const from = `Learned from ${m.count} finished ${m.count === 1 ? "chapter" : "chapters"}: `;
    return from + (change === 0 ? "your pace is close to the app's first guess." : `you need about ${Math.abs(change)}% ${change < 0 ? "less" : "more"} time than the app first guessed, so your times are adjusted.`);
  };

  const edit = (f: (s: Subject) => Subject) =>
    update((s) => ({ ...s, subjects: s.subjects.map((x) => (x.id === subject.id ? f(x) : x)) }));
  const change = (f: (l: Chapter[]) => Chapter[]) =>
    update((s) => {
      const subjects = s.subjects.map((x) => (x.id === subject.id
        ? { ...x, chapters: judge(f(x.chapters)).map((c, i) => ({ ...c, order: i + 1 })) } : x));
      const ids = new Set(subjects.flatMap((x) => x.chapters.map((c) => c.id)));
      return { ...s, subjects, log: s.log.filter((l) => ids.has(l.chapterId)), timer: s.timer && ids.has(s.timer.session.chapterId) ? s.timer : null };
    });
  const patch = (id: string, p: Partial<Chapter>) => change((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));

  const fromPages = (pdf: PdfText, name: string, from: number, to: number): Chapter | null => {
    const a = analyse(pdf.fileName, pdf.pages, from, to, model);
    if (!a) return null;
    const c = applyAnalysis(newChapter(0, { name }), a);
    openPdfs.set(c.id, pdf);
    // Reading starts once the chapter is in the list. See the effect below.
    if (a.passages.length > 0) waiting.set(c.id, { passages: a.passages, topics: a.topics });
    saveWaiting();
    return c;
  };

  /** The transformer reads the chapter in the background, then the verdict is updated. */
  async function readDeeply(id: string, passages: Passage[], topics: string[]) {
    if (passages.length === 0) return;
    const job: Waiting = { passages, topics };
    waiting.set(id, job);
    saveWaiting();
    await read(id, job);
  }

  async function read(id: string, job: Waiting) {
    inProgress.add(job);
    setReading((n) => n + 1);
    try {
      model ??= await loadModel();
      const found = await investigate(job.passages, job.topics, model, transformerScores);
      // Skip it if the pages changed in the meantime.
      if (waiting.get(id) === job) { patch(id, found); waiting.delete(id); saveWaiting(); }
    } catch {
      setSlow("The full AI didn't load, so these are first looks from the small model. Check your connection and refresh the page.");
    } finally {
      inProgress.delete(job);
      setReading((n) => n - 1);
    }
  }

  // Reads new chapters, and carries on after a refresh.
  const ids = list.map((c) => c.id).join();
  useEffect(() => {
    for (const c of list) {
      const job = waiting.get(c.id);
      if (job && c.deep === null && !inProgress.has(job)) void read(c.id, job);
    }
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  async function addFiles(files: File[]) {
    setProblems([]);
    const failed: Problem[] = [];
    // "Chapter 2" before "Chapter 10".
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const file of files) {
      setBusy(`Reading ${file.name}…`);
      try {
        model ??= await loadModel().catch(() => null);
        const pdf = await readPdf(file, (n, total) => {
          if (n % 10 === 0 || n === total) setBusy(`Reading ${file.name}: page ${n} of ${total}`);
        });
        if (pdf.found.length > 0 || pdf.pages.length >= BOOK_PAGES) { setBooks((b) => [...b, { pdf, replaces: null }]); continue; }
        const c = fromPages(pdf, nameFrom(file.name), 1, pdf.pages.length);
        if (c) change((l) => [...l, c]);
        else failed.push({ file: file.name, message: SCANNED, pages: pdf.pages.length });
      } catch (e) {
        failed.push({ file: file.name, message: e instanceof PdfError ? e.message : "Something went wrong with this file. Type the chapter and its pages instead." });
      }
    }
    if (!model) failed.push({ file: "AI check", message: "The AI model didn't load, so these are rough guesses. Refresh the page and add the PDFs again." });
    setProblems(failed);
    setBusy("");
  }

  async function addBook(book: Book, chosen: FoundChapter[]) {
    const { pdf, replaces } = book;
    if (replaces && state.log.some((l) => l.chapterId === replaces) && !confirm("Split this chapter? The progress you ticked for it will be removed.")) return;
    setBusy("Judging the chapters…");
    const added: Chapter[] = [];
    const failed: Problem[] = [];
    for (const f of chosen) {
      const c = fromPages(pdf, f.title, f.from, f.to);
      if (c) added.push(c);
      else failed.push({ file: f.title || `Pages ${f.from} to ${f.to}`, message: SCANNED, pages: f.to - f.from + 1 });
      await new Promise((r) => setTimeout(r)); // Let the page breathe between chapters.
    }
    // The new chapters take the place of the one that was split.
    change((l) => (replaces && added.length > 0 && l.some((c) => c.id === replaces) ? l.flatMap((c) => (c.id === replaces ? added : [c])) : [...l, ...added]));
    if (replaces && added.length > 0) openPdfs.delete(replaces);
    setProblems(failed);
    setBooks((b) => b.filter((x) => x !== book));
    setBusy("");
  }

  function setRange(c: Chapter, from: number, to: number): string | null {
    const pdf = openPdfs.get(c.id);
    const a = pdf && analyse(pdf.fileName, pdf.pages, from, to, model);
    if (!a) return SCANNED;
    change((l) => l.map((x) => (x.id === c.id ? applyAnalysis(x, a) : x)));
    void readDeeply(c.id, a.passages, a.topics);
    return null;
  }

  function another(c: Chapter) {
    const pdf = openPdfs.get(c.id)!;
    const next = fromPages(pdf, "", c.pdf!.to + 1, pdf.pages.length);
    if (next) change((l) => l.flatMap((x) => (x.id === c.id ? [x, next] : [x])));
  }

  async function paste(c: Chapter, text: string): Promise<string | null> {
    model ??= await loadModel().catch(() => null);
    if (!model) return "The AI model didn't load. Check your connection and try again.";
    const a = analysePasted(text, model);
    if (!a) return "That's too short to judge. Paste at least a few paragraphs.";
    if (a.score === null) return "The AI can only judge English text.";
    const topics = keyTerms(text, model, 3, 2);
    patch(c.id, { score: a.score, deep: null, topics, hardTerms: [], hardPage: null, ...(c.problemsFrom === "student" ? {} : { problems: a.problems, problemsFrom: "text" as const }) });
    void readDeeply(c.id, passagesOf([text], 1).map((p) => ({ ...p, page: null })), topics);
    return null;
  }

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const files = [...e.dataTransfer.files];
    if (files.length > 0 && !busy) void addFiles(files);
  };
  const ready = list.some((c) => c.pages > 0);

  return (
    <div className="subject-page" data-color={subject.color}>
      <div className="head">
        <h1 className="tabbed">{subject.name || "Subject"}</h1>
        {ready && <button className="main" onClick={() => go("plan")}>See my schedule</button>}
      </div>

      <details className="card" open={state.profile.mode === "exam" && !subject.examDate}>
        <summary>Name, exam date and order</summary>
        <div className="answers">
          <label className="field"><span className="label">Subject name</span>
            <input value={subject.name} onChange={(e) => edit((s) => ({ ...s, name: e.target.value }))} /></label>
          <label className="field"><span className="label">Exam date</span>
            <input type="date" min={today} max={addDays(today, 365)} value={subject.examDate}
              onChange={(e) => edit((s) => ({ ...s, examDate: e.target.value, planStart: today }))} /></label>
        </div>
        <Choice label="Do the chapters build on each other?" value={subject.buildsOn ? "yes" : "no"}
          onChange={(v) => edit((s) => ({ ...s, buildsOn: v === "yes" }))} options={[{ value: "yes", text: "Yes, keep the order" }, { value: "no", text: "No" }]} />
        <button className="link danger" onClick={() => {
          if (!confirm(`Delete ${subject.name} and its progress?`)) return;
          change(() => []);
          update((s) => ({ ...s, subjects: s.subjects.filter((x) => x.id !== subject.id) }));
          go("plan");
        }}>Delete this subject</button>
      </details>

      <section className={over ? "drop over" : "drop"} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <h2>{list.length ? "Add more chapters" : "Add the chapters"}</h2>
        <p>Upload one PDF for each chapter, or the whole book and the app finds the chapters. PDFs stay on your device.</p>
        <div className="row wrap">
          <button className="main" disabled={!!busy} onClick={() => input.current?.click()}>Upload PDFs</button>
          <button disabled={!!busy} onClick={() => change((l) => [...l, newChapter(0, { problems: TECHNICAL.test(`${state.profile.major} ${subject.name}`) })])}>Type a chapter</button>
        </div>
        <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden aria-label="Upload PDFs"
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void addFiles(f); }} />
        <p className="hint" role="status">{busy || (reading > 0 ? `The AI is reading ${reading} ${reading === 1 ? "chapter" : "chapters"}. Verdicts may still change. You can keep going.` : slow)}</p>
      </section>

      {books.map((b, i) => (
        <BookPicker key={b.pdf.fileName + i} pdf={b.pdf} splitting={b.replaces !== null} onAdd={(c) => void addBook(b, c)} onClose={() => setBooks((x) => x.filter((q) => q !== b))}
          onWhole={() => {
            const c = fromPages(b.pdf, nameFrom(b.pdf.fileName), 1, b.pdf.pages.length);
            if (c) change((l) => [...l, c]); else setProblems([{ file: b.pdf.fileName, message: SCANNED, pages: b.pdf.pages.length }]);
            setBooks((x) => x.filter((q) => q !== b));
          }} />
      ))}
      {problems.map((p) => (
        <div className="note warn" role="alert" key={p.file}>
          <b>{p.file}</b><br />{p.message}
          {p.pages && <><br /><button className="link" onClick={() => {
            change((l) => [...l, newChapter(0, { name: nameFrom(p.file), pages: p.pages, problems: TECHNICAL.test(`${state.profile.major} ${subject.name}`) })]);
            setProblems((x) => x.filter((q) => q !== p));
          }}>Add it as a typed chapter with {p.pages} pages</button></>}
        </div>
      ))}

      {list.length > 0 && (
        <>
          <h2>{list.length} {list.length === 1 ? "chapter" : "chapters"}</h2>
          <p className="hint">The AI decides the difficulty from the text and the calculations. Your opinion is only a small hint. Star what the professor stressed.</p>
          {learned.count > 0 && <p className="hint">{paceText(learned)}</p>}
          <ol className="plain chapters">
            {list.map((c) => (
              <ChapterRow key={c.id} chapter={c} pace={pace} range={rangeOf(c)} stuck={c.score !== null && c.deep === null && !waiting.has(c.id)} open={openPdfs.has(c.id)} onChange={(p) => patch(c.id, p)}
                onRange={(a, b) => setRange(c, a, b)} onAnother={() => another(c)}
                onSplit={c.pages < 60 ? undefined : openPdfs.has(c.id) ? () => {
                  setBooks((b) => (b.some((x) => x.replaces === c.id) ? b : [...b, { pdf: openPdfs.get(c.id)!, replaces: c.id }]));
                  document.querySelector(".drop")?.scrollIntoView({ behavior: "smooth" });
                } : null} onPaste={(t) => paste(c, t)}
                onRemove={() => {
                  if (state.log.some((l) => l.chapterId === c.id) && !confirm(`Remove ${c.name || "this chapter"} and its progress?`)) return;
                  openPdfs.delete(c.id);
                  change((l) => l.filter((x) => x.id !== c.id));
                }} />
            ))}
          </ol>
          {ready && <button className="main" onClick={() => go("plan")}>See my schedule</button>}
        </>
      )}
    </div>
  );
}
