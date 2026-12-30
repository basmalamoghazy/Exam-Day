import { useState } from "react";
import type { PageProps } from "../App";
import { formatDay, formatMinutes } from "../lib/dates";
import { real } from "../lib/planner";
import { finish, finishesChapter, findChapter, sessionTitle, tick, timeSoFar, untick } from "../lib/progress";
import { clock, clockTimes } from "../lib/schedule";
import type { DaySession, LogEntry, ScheduleDay } from "../types";
import AskTime from "./AskTime";
import Difficulty from "./Difficulty";

/** One day in detail: clock times, tick boxes and the timer. */
export default function DayPanel({ state, schedule, update, today, day }: PageProps & { day: ScheduleDay }) {
  const [asking, setAsking] = useState<DaySession | null>(null);
  const isToday = day.date === today;
  const now = new Date();
  const times = clockTimes(day.sessions, state.profile.startTime, isToday ? now.getHours() * 60 + now.getMinutes() : 0);
  const done = state.log.filter((l) => l.date === day.date);
  const total = day.sessions.reduce((s, x) => s + x.minutes, 0);
  const subjectOf = (id: string) => state.subjects.find((s) => s.id === id);
  const firstHard = schedule.mode === "normal" && day.sessions.length > 1 && findChapter(state, day.sessions[0].chapterId)?.difficulty === "Hard" && day.sessions[0].kind === "study";

  return (
    <section className="day" aria-label="Day plan">
      <h2>{formatDay(day.date, today)}</h2>
      <p className="hint">
        {total > 0 ? `${formatMinutes(total)} ${done.length ? "left" : "to study"}, with 10 minute breaks.` : done.length ? "All done for this day." : day.capacity === 0 ? (isToday ? "No study time left today." : "You don't study on this day.") : "Nothing planned."}
        {firstHard && " The hardest comes first, while you're fresh."}
      </p>
      <DoneList log={done} state={state} onUndo={(id) => update((s) => untick(s, id))} />
      <ul className="plain">
        {day.sessions.map((x, i) => {
          const c = findChapter(state, x.chapterId);
          return (
            <li key={`${x.chapterId}-${x.kind}-${x.part}`} className="session" data-color={subjectOf(x.subjectId)?.color}>
              <input type="checkbox" checked={false} aria-label={`Done: ${sessionTitle(state, x)}`}
                onChange={() => (finishesChapter(schedule, x) ? setAsking(x) : update((s) => tick(s, x, null, today)))} />
              <i className="swatch" />
              <div className="grow">
                <span className="hint">{clock(times[i].start)} to {clock(times[i].end)}, {subjectOf(x.subjectId)?.name}</span>
                <b>{sessionTitle(state, x)}</b>
                <span className="level">{c && x.kind === "study" && <Difficulty value={c.difficulty} />}{x.minutes} min</span>
              </div>
                {isToday && <button className="small" disabled={state.timer !== null} aria-label={`Start ${sessionTitle(state, x)}`}
                  onClick={() => update((s) => ({ ...s, timer: { session: x, startedAt: Date.now(), banked: 0 } }))}>Start</button>}
            </li>
          );
        })}
      </ul>
      {asking && <AskTime name={findChapter(state, asking.chapterId)?.name ?? "this chapter"} timed={false} guess={timeSoFar(state, asking, null)}
        onClose={() => setAsking(null)}
        onSave={(m) => { update((s) => finish(s, asking, m, null, today)); setAsking(null); }} />}
    </section>
  );
}

export function DoneList({ log, state, onUndo }: { log: LogEntry[]; state: PageProps["state"]; onUndo: (id: string) => void }) {
  if (log.length === 0) return null;
  return (
    <ul className="plain">
      {log.map((l) => {
        const name = findChapter(state, l.chapterId)?.name ?? "Chapter";
        return (
          <li key={l.id} className="session done">
            <input type="checkbox" checked aria-label={`Undo: ${name}`} onChange={() => onUndo(l.id)} />
            <span className="grow">{l.kind === "study" ? name : `Revise ${name}`}</span>
            <span className="time">{real(l)} min</span>
          </li>
        );
      })}
    </ul>
  );
}
