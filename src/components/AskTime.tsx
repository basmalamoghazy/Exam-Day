import { useEffect, useRef, useState } from "react";
import { formatMinutes } from "../lib/dates";

export default function AskTime({ name, guess, timed, onSave, onClose }: { name: string; guess: number; timed: boolean; onSave: (m: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(String(guess));
  useEffect(() => { ref.current?.showModal(); }, []);
  const m = Number(value);
  const ok = Number.isFinite(m) && m >= 1 && m <= 6000;
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="ask">
      <form onSubmit={(e) => { e.preventDefault(); if (ok) onSave(Math.round(m)); }}>
        <h2 id="ask">You finished {name}. How long did it take?</h2>
        <p className="hint">The whole chapter, all parts together. {timed ? `The timer and plan add up to ${formatMinutes(guess)}.` : `The plan was ${formatMinutes(guess)}.`}</p>
        <label className="field inline">
          <input className="number" inputMode="numeric" aria-label="Minutes" value={value} onChange={(e) => setValue(e.target.value)} /><span>minutes</span>
        </label>
        {!ok && <p className="error">Type the minutes as a number, such as 90.</p>}
        <div className="row wrap"><button className="main">Save time</button>
          <button type="button" className="link" onClick={onClose}>Not finished yet</button></div>
      </form>
    </dialog>
  );
}
