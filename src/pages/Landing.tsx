import { useMemo, useState } from "react";
import { Logo } from "../App";
import Choice from "../components/Choice";
import Difficulty from "../components/Difficulty";
import ThemeButton from "../components/ThemeButton";
import Week from "../components/Week";
import { demoState } from "../data/demo";
import { READING } from "../data/reading";
import { makeSchedule } from "../lib/schedule";
import type { Mode } from "../types";
import HowItWorks from "./HowItWorks";
import { MODES } from "./PlanPage";

type Props = {
  today: string;
  /** Where "Plan my exams" leads. */
  start: string;
  /** Only when there are accounts. */
  signIn?: string;
  onExample: () => void;
  /** Show "How it works" instead of the front page. */
  how: boolean;
};

export default function Landing({ today, start, signIn, onExample, how }: Props) {
  return (
    <div className="land">
      <header className="land-nav">
        <a className="brand" href="#/"><Logo />Exam Day</a>
        <a className="how" href="#/how" aria-current={how ? "page" : undefined}>How it works</a>
        {signIn && <a href={signIn}>Sign in</a>}
        <ThemeButton />
        <a className="btn main" href={start}>Plan my exams</a>
      </header>
      {how ? <main><HowItWorks account={!!signIn} /></main> : <Front today={today} start={start} onExample={onExample} />}
      <footer className="foot">
        <p>Exam Day is a free student project.</p>
        <p><a href="#/how">How the AI works, and what it can't do</a></p>
      </footer>
    </div>
  );
}

function Front({ today, start, onExample }: Pick<Props, "today" | "start" | "onExample">) {
  const [mode, setMode] = useState<Mode>("normal");
  const [picked, setPicked] = useState(3);
  const state = useMemo(() => demoState(today, mode), [today, mode]);
  const days = useMemo(() => makeSchedule(state, today).days.slice(0, 7), [state, today]);
  const chapter = READING[picked];
  return (
    <main>
      <section className="hero">
        <h1>Know what to study tonight.</h1>
        <div>
          <p>Upload your chapters. The AI finds the hard ones and plans your week around them.</p>
          <div className="row wrap">
            <a className="btn main" href={start}>Plan my exams</a>
            <button onClick={onExample}>Try an example</button>
          </div>
        </div>
      </section>

      <section className="show" aria-label="Example week">
        <div className="show-bar">
          <Choice<Mode> label="Schedule type" hideLabel value={mode} onChange={setMode} options={MODES.map(({ value, text }) => ({ value, text }))} />
          <p className="hint">{mode === "normal" ? "An example week with three subjects, hard chapters first." : "The same subjects, now planned around the closest exam."}</p>
        </div>
        <Week key={mode} state={state} days={days} today={today} />
      </section>

      <section className="band">
        <h2>It reads the chapter, so you don't have to guess.</h2>
        <p className="lead">These are the app's real results for six chapters of a maths textbook. Pick one to see why.</p>
        <div className="reads">
          <ol>
            {READING.map((c, i) => (
              <li key={c.name}><button aria-pressed={i === picked} style={{ ["--w" as string]: `${c.level}%` }} onClick={() => setPicked(i)}>
                <span>{c.name}</span><Difficulty value={c.difficulty} />
              </button></li>
            ))}
          </ol>
          <div className="because" aria-live="polite">
            <h3>{chapter.name}</h3>
            <p className="hint">{chapter.difficulty}, about {chapter.time} of study</p>
            <ul>{chapter.why.map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
        </div>
        <p className="hint">From Mathematics for Machine Learning by Deisenroth, Faisal and Ong.</p>
      </section>

      <section className="facts" aria-label="Good to know">
        <div data-color="1"><b>83%</b><p>of the time, the AI picked the harder of two texts from books it had never seen. When the gap was clear, it was 99%.</p></div>
        <div data-color="2"><b>No uploads</b><p>The AI runs in your browser, so your PDFs never leave your device.</p></div>
        <div data-color="6"><b>Your pace</b><p>Finish a chapter and it compares the real time with its guess, then adjusts the rest.</p></div>
      </section>

      <section className="band last">
        <h2>Your next exam has a plan.</h2>
        <a className="btn" href={start}>Plan my exams</a>
      </section>
    </main>
  );
}
