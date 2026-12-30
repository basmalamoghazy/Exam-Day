import { useRef, useState } from "react";
import type { PageProps } from "../App";
import Choice from "../components/Choice";
import Hours from "../components/Hours";
import ThemeButton from "../components/ThemeButton";
import { emptyState, parseState } from "../lib/storage";
import type { Mode, Profile } from "../types";
import { MODES } from "./PlanPage";

/** Changes here are saved as they are made. */
export default function Settings({ state, update, today, account }: PageProps) {
  const p = state.profile;
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const set = (x: Partial<Profile>) => update((s) => ({ ...s, profile: { ...s.profile, ...x } }));

  return (
    <div className="settings">
      <h1>Settings</h1>
      <p className="hint">Changes save by themselves and update your schedule.</p>
      <section className="set"><h2>Schedule</h2><div>
      <Choice<Mode> label="Schedule type" value={p.mode} options={MODES} onChange={(mode) => set({ mode })} />
      <Hours value={p.minutes} onChange={(minutes) => set({ minutes })} />
      <label className="field inline"><span className="label">Usually starting at</span>
        <input className="clock-input" type="time" value={p.startTime} onChange={(e) => { if (e.target.value) set({ startTime: e.target.value }); }} /></label>
      </div></section>

      <section className="set"><h2>About you</h2><div>
      <label className="field"><span className="label">Name</span><input value={p.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label className="field"><span className="label">Major</span><input value={p.major} onChange={(e) => set({ major: e.target.value })} /></label>
      <Choice label="Year" value={p.year || null} onChange={(year) => set({ year })} options={["1", "2", "3", "4", "5+"].map((v) => ({ value: v, text: v }))} />
      </div></section>

      <section className="set"><h2>Appearance</h2><div><ThemeButton text /></div></section>

      {account && (
        <section className="set">
          <h2>Your account</h2><div>
          <p>Signed in as <b className="email">{account.email}</b>. <span role="status">{{ saved: "Everything is saved.", saving: "Saving…", failing: "Your last changes aren't saved yet." }[account.status]}</span></p>
          <button onClick={() => void account.signOut()}>Sign out</button>
        </div></section>
      )}

      <section className="set"><h2>{account ? "Backup" : "Move to another device"}</h2><div>
      <p>{account ? "Your account already works on every device. A copy is an extra backup." : "Your plan is saved only in this browser. Save a copy here, then open it on your other device."}</p>
      <div className="row wrap">
        <button onClick={() => {
          const url = URL.createObjectURL(new Blob([JSON.stringify({ ...state, timer: null })], { type: "application/json" }));
          const a = document.createElement("a");
          a.href = url; a.download = `exam-day-${today}.json`; a.click();
          setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
        }}>Save a copy</button>
        <button onClick={() => input.current?.click()}>Open a copy</button>
        <input ref={input} type="file" accept="application/json,.json" hidden aria-label="Open a copy" onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const next = parseState(await file.text());
          if (!next) return setMessage("That file isn't an Exam Day copy.");
          if (state.subjects.length > 0 && !confirm(`Replace everything ${account ? "in your account" : "on this device"} with the copy?`)) return;
          update(() => next);
          setMessage("Your copy is open.");
        }} />
      </div>
      {message && <p role="status">{message}</p>}
      </div></section>

      <section className="set"><h2>Start again</h2><div>
      <button className="link danger" onClick={() => { if (confirm(`Delete all subjects, progress and settings ${account ? "in your account" : "on this device"}?`)) update(emptyState); }}>Delete everything</button>
      {account && (
        <><br /><button className="link danger" onClick={async () => {
          if (!confirm("Delete your account and everything in it? This can't be undone.")) return;
          if (!(await account.remove())) setProblem("Your account wasn't deleted. Check your connection and try again.");
        }}>Delete my account</button>
          {problem && <p className="error" role="alert">{problem}</p>}</>
      )}
      </div></section>
    </div>
  );
}
