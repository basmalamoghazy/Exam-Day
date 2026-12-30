import { useState } from "react";
import Choice from "../components/Choice";
import Gate from "../components/Gate";
import Hours from "../components/Hours";
import { newProfile } from "../data/demo";
import type { Mode, Profile } from "../types";
import { MODES } from "./PlanPage";

/** Asked once. Everything here can be changed later in Settings. */
export default function Welcome({ home, onReady, onExample }: { home: boolean; onReady: (p: Profile) => void; onExample?: () => void }) {
  const [p, setP] = useState<Profile>(newProfile);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const set = (x: Partial<Profile>) => { setError(""); setP({ ...p, ...x }); };

  const next = () => {
    if (step === 0 && !p.major.trim()) return setError("Add your major, so the app can adjust to it.");
    if (step === 0 && !p.year) return setError("Choose your year.");
    if (step === 1 && p.minutes.every((m) => m === 0)) return setError("Choose some time on at least one day.");
    if (step === 1 && !p.startTime) return setError("Choose when you usually start.");
    if (step < 2) { setStep(step + 1); window.scrollTo(0, 0); return; }
    onReady({ ...p, name: p.name.trim(), major: p.major.trim(), ready: true });
  };

  return (
    <Gate home={home}>
      <form onSubmit={(e) => { e.preventDefault(); next(); }}>
        <p className="hint">Step {step + 1} of 3. You only do this once.</p>
        {step === 0 && (
          <>
            <h1>First, a bit about you</h1>
            <label className="field"><span className="label">What should we call you? <small>Optional</small></span>
              <input value={p.name} autoComplete="given-name" onChange={(e) => set({ name: e.target.value })} /></label>
            <label className="field"><span className="label">What's your major?</span>
              <input value={p.major} placeholder="Mechanical engineering" onChange={(e) => set({ major: e.target.value })} /></label>
            <Choice label="What year are you in?" value={p.year || null} onChange={(year) => set({ year })}
              options={["1", "2", "3", "4", "5+"].map((v) => ({ value: v, text: v }))} />
          </>
        )}
        {step === 1 && (
          <>
            <h1>When do you study?</h1>
            <Hours value={p.minutes} onChange={(minutes) => set({ minutes })} />
            <label className="field inline"><span className="label">Usually starting at</span>
              <input className="clock-input" type="time" value={p.startTime} onChange={(e) => set({ startTime: e.target.value })} /></label>
          </>
        )}
        {step === 2 && (
          <>
            <h1>What do you need right now?</h1>
            <Choice<Mode> label="Schedule type" hideLabel value={p.mode} options={MODES} onChange={(mode) => set({ mode })} />
            <p className="hint">You can switch at any time.</p>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row wrap">
          <button className="main">{step < 2 ? "Next" : "Add my first subject"}</button>
          {step > 0 && <button type="button" className="link" onClick={() => { setError(""); setStep(step - 1); }}>Back</button>}
        </div>
      </form>
      {step === 0 && onExample && <p>Just looking? <button className="link" onClick={onExample}>Try an example</button></p>}
    </Gate>
  );
}
