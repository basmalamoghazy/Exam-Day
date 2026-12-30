import { useState } from "react";
import type { PageProps } from "../App";
import Choice from "../components/Choice";
import { newId } from "../data/demo";
import { addDays } from "../lib/dates";

const COLORS = 8;

export default function NewSubject({ state, update, go, today }: PageProps) {
  const exam = state.profile.mode === "exam";
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [builds, setBuilds] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState("");

  return (
    <form className="narrow" noValidate onSubmit={(e) => {
      e.preventDefault();
      if (!name.trim()) return setError("Add the subject's name.");
      if (exam && !date) return setError("Add the exam date.");
      if (date && (date < today || date > addDays(today, 365))) return setError("Choose an exam date from today to a year from now.");
      if (!builds) return setError("Say whether the chapters build on each other.");
      const id = newId();
      const used = state.subjects.map((s) => s.color);
      const color = Array.from({ length: COLORS }, (_, i) => i).find((i) => !used.includes(i)) ?? state.subjects.length % COLORS;
      update((s) => ({ ...s, subjects: [...s.subjects, { id, name: name.trim(), color, examDate: date, buildsOn: builds === "yes", planStart: today, chapters: [] }] }));
      go(`subject/${id}`);
    }}>
      <h1>Add a subject</h1>
      <label className="field"><span className="label">Subject name</span>
        <input value={name} placeholder="Thermodynamics" onChange={(e) => { setName(e.target.value); setError(""); }} /></label>
      <label className="field"><span className="label">Exam date {!exam && <small>Optional</small>}</span>
        <input type="date" min={today} max={addDays(today, 365)} value={date} onChange={(e) => { setDate(e.target.value); setError(""); }} /></label>
      <Choice label="Do the chapters build on each other?" value={builds} onChange={(v) => { setBuilds(v); setError(""); }}
        options={[{ value: "yes", text: "Yes" }, { value: "no", text: "No" }]} />
      <p className="hint">Yes keeps them in order. That's usual for maths, circuits, mechanics and thermodynamics.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="main">Next: chapters</button>
    </form>
  );
}
