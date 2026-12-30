import { useEffect, useState } from "react";
import { Icon } from "../App";
import { formatMinutes } from "../lib/dates";
import { studyMinutes } from "../lib/time";
import type { Chapter, Difficulty as D, Knows, Pace } from "../types";
import Choice from "./Choice";
import Difficulty from "./Difficulty";

type Props = {
  chapter: Chapter;
  pace: Pace;
  /** Likely time, once the app has learned something about this student. */
  range: string;
  /** The transformer never finished this one, and its text is gone. */
  stuck: boolean;
  /** The PDF is still open, so its page range can change. */
  open: boolean;
  onChange: (patch: Partial<Chapter>) => void;
  onRange: (from: number, to: number) => string | null;
  onAnother: () => void;
  /** For a long chapter: splits it. null when its PDF has to be uploaded again first. */
  onSplit?: (() => void) | null;
  onPaste: (text: string) => Promise<string | null>;
  onRemove: () => void;
};

export default function ChapterRow({ chapter: c, pace, range, stuck, open, onChange, onRange, onAnother, onSplit, onPaste, onRemove }: Props) {
  const label = c.name || `Chapter ${c.order}`;
  const done = c.actualMinutes != null;
  return (
    <li className="chapter" aria-label={label}>
      <div className="chapter-top">
        <span className="num">{c.order}</span>
        <input className="name" aria-label="Chapter name" placeholder={`Chapter ${c.order}`} value={c.name} onChange={(e) => onChange({ name: e.target.value })} />
        <button type="button" className="icon" aria-pressed={c.starred} aria-label={`${label} is important`} title="Stressed by the professor"
          onClick={() => onChange({ starred: !c.starred })}><Icon d="M12 4l2.5 5.1 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z" /></button>
        <button type="button" className="icon" aria-label={`Remove ${label}`} title="Remove" onClick={onRemove}><Icon d="M6 6l12 12M18 6L6 18" /></button>
      </div>

      <div className="chapter-body">
        {c.pages > 0 ? (
          <div className="verdict">
            <Difficulty value={c.difficulty} />
            <span className="time">{done ? `done, took ${formatMinutes(c.actualMinutes!)}` : `about ${formatMinutes(studyMinutes(c, pace))}`}</span>
            <span className="hint">{c.score === null && !c.pdf ? "Rough guess" : c.score !== null && c.deep === null ? "First look" : "AI verdict"}</span>
          </div>
        ) : <p className="verdict error">Add the number of pages to plan this chapter.</p>}
        {c.pages > 0 && stuck && <p className="hint">The AI didn't finish reading this chapter. Remove it and upload the PDF again for the full verdict.</p>}
        {c.pages > 0 && range && !done && <p className="hint">{range}</p>}
        {onSplit && <button type="button" className="small" onClick={onSplit}>Split into chapters</button>}
        {onSplit === null && c.pages >= 100 && c.pdf && <p className="hint">Is this a whole book? Upload the PDF again to split it into chapters, then remove this one.</p>}

        <div className="chapter-more">
          {!c.pdf && <Typed chapter={c} onChange={onChange} onPaste={onPaste} />}
          {c.pages > 0 && <details><summary>Why?</summary><ul className="why">{c.why.map((w) => <li key={w}>{w}</li>)}</ul></details>}
          <details><summary>{{ new: "New to you", seen: "Seen before", know: "You know it" }[c.knows]}{c.opinion ? `, looks ${c.opinion.toLowerCase()}` : ""}</summary>
            <div className="answers">
              <Choice<Knows> label="How well do you know it?" value={c.knows} onChange={(knows) => onChange({ knows })}
                options={[{ value: "new", text: "New" }, { value: "seen", text: "Seen it" }, { value: "know", text: "Know it" }]} />
              <Choice<D> label="How does it look to you?" value={c.opinion}
                onChange={(o) => onChange({ opinion: o === c.opinion ? null : o })}
                options={(["Easy", "Medium", "Hard"] as const).map((d) => ({ value: d, text: d }))} />
            </div>
            <label className="check">
              <input type="checkbox" checked={c.problems} onChange={(e) => onChange({ problems: e.target.checked, problemsFrom: "student" })} />
              <span>Lots of calculations or problems{c.problems && c.problemsFrom === "text" ? " (found by the AI)" : ""}</span>
            </label>
          </details>
          {c.pdf && <Range chapter={c} open={open} onRange={onRange} onAnother={onAnother} />}
        </div>
      </div>
    </li>
  );
}

function Typed({ chapter: c, onChange, onPaste }: { chapter: Chapter } & Pick<Props, "onChange" | "onPaste">) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  return (
    <>
      <label className="field inline pages"><span>Pages</span>
        <input className="number" inputMode="numeric" value={c.pages || ""}
          onChange={(e) => onChange({ pages: Math.min(2000, Number(e.target.value.replace(/\D/g, ""))) })} /></label>
      <details><summary>{c.score === null ? "Paste some text, so the AI can judge it" : "Judged from pasted text"}</summary>
        <textarea aria-label="Text from the chapter" rows={4} value={text} placeholder="A page or two from the chapter works well." onChange={(e) => { setText(e.target.value); setMessage(""); }} />
        <button type="button" className="small" onClick={async () => { const m = await onPaste(text); setMessage(m ?? "Done. See the verdict above."); if (!m) setText(""); }}>Check this text</button>
        {message && <p className="hint" role="status">{message}</p>}
      </details>
    </>
  );
}

function Range({ chapter, open, onRange, onAnother }: Pick<Props, "chapter" | "open" | "onRange" | "onAnother">) {
  const pdf = chapter.pdf!;
  const [from, setFrom] = useState(String(pdf.from));
  const [to, setTo] = useState(String(pdf.to));
  const [error, setError] = useState("");
  useEffect(() => { setFrom(String(pdf.from)); setTo(String(pdf.to)); }, [pdf.from, pdf.to]);
  const apply = () => {
    const a = Number(from), b = Number(to);
    if (a === pdf.from && b === pdf.to) return setError("");
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b > pdf.totalPages || a > b)
      return setError(`Use pages from 1 to ${pdf.totalPages}, smallest first.`);
    setError(onRange(a, b) ?? "");
  };
  const size = `${chapter.pages} ${chapter.pages === 1 ? "page" : "pages"}`;
  return (
    <details className="range"><summary>{size}</summary>
      <p className="hint file">{pdf.fileName}: {size}, {chapter.words.toLocaleString("en")} words</p>
      {open && pdf.totalPages > 1 && (
        <>
          <div className="row wrap" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) apply(); }}
            onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); apply(); } }}>
            <span>PDF pages</span>
            <input className="number" inputMode="numeric" aria-label="First page" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span>to</span>
            <input className="number" inputMode="numeric" aria-label="Last page" value={to} onChange={(e) => setTo(e.target.value)} />
            <span>of {pdf.totalPages}</span>
          </div>
          {pdf.to < pdf.totalPages && <button type="button" className="link" onClick={onAnother}>Add the next chapter from this PDF</button>}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </details>
  );
}
