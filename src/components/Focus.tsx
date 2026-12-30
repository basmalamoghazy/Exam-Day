import { useEffect, useState } from "react";
import type { PageProps } from "../App";
import { finish, finishesChapter, findChapter, sessionTitle, tick, timeSoFar } from "../lib/progress";
import type { Timer } from "../types";
import AskTime from "./AskTime";

/** The timer for one session. It keeps counting after a refresh. */
export default function Focus({ state, schedule, update, today, timer }: PageProps & { timer: Timer }) {
  const [now, setNow] = useState(Date.now());
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (timer.startedAt === null) return;
    const t = setInterval(() => { setNow(Date.now()); }, 1000);
    return () => { clearInterval(t); };
  }, [timer.startedAt]);

  const x = timer.session;
  const passed = timer.banked + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt));
  const left = x.minutes * 60 - Math.floor(passed / 1000);
  const spent = Math.min(600, Math.max(1, Math.round(passed / 60_000)));
  const text = `${left < 0 ? "+" : ""}${Math.floor(Math.abs(left) / 60)}:${String(Math.abs(left) % 60).padStart(2, "0")}`;
  const set = (t: Timer | null) => update((s) => ({ ...s, timer: t }));

  const done = () => {
    if (finishesChapter(schedule, x)) setAsking(true);
    else update((s) => ({ ...tick(s, x, spent, today), timer: null }));
  };

  return (
    <section className="focus" aria-label="Timer" data-color={state.subjects.find((s) => s.id === x.subjectId)?.color}>
      <div className="grow">
        <b>{sessionTitle(state, x)}</b>
        <span className="hint">{left < 0 ? "Over the planned time. Finish when you're ready." : `of ${x.minutes} min`}</span>
      </div>
      <span className="clock" role="timer">{text}</span>
      {timer.startedAt === null
        ? <button onClick={() => { setNow(Date.now()); set({ ...timer, startedAt: Date.now() }); }}>Resume</button>
        : <button onClick={() => set({ ...timer, startedAt: null, banked: passed })}>Pause</button>}
      <button className="main" onClick={done}>Done</button>
      <button className="link" onClick={() => set(null)}>Cancel</button>
      {asking && <AskTime name={findChapter(state, x.chapterId)?.name ?? "this chapter"} timed guess={timeSoFar(state, x, spent)}
        onClose={() => setAsking(false)}
        onSave={(m) => update((s) => ({ ...finish(s, x, m, spent, today), timer: null }))} />}
    </section>
  );
}
