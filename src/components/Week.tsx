import { formatMinutes } from "../lib/dates";
import { findChapter } from "../lib/progress";
import type { AppState, ScheduleDay } from "../types";
import Difficulty from "./Difficulty";

type Props = { state: AppState; days: ScheduleDay[]; today: string } & (
  | { selected: string; onSelect: (date: string) => void }
  /** Only to look at, as on the landing page. */
  | { selected?: undefined; onSelect?: undefined });

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/** Seven days side by side on a laptop, one under the other on a phone. */
export default function Week({ state, days, today, selected, onSelect }: Props) {
  const subject = (id: string) => state.subjects.find((s) => s.id === id);
  return (
    <ol className="week">
      {days.map((d, col) => {
        // Parts of one chapter are shown as one block.
        const blocks: { id: string; subjectId: string; review: boolean; minutes: number }[] = [];
        for (const x of d.sessions) {
          const same = blocks.find((b) => b.id === x.chapterId && b.review === (x.kind !== "study"));
          if (same) same.minutes += x.minutes;
          else blocks.push({ id: x.chapterId, subjectId: x.subjectId, review: x.kind !== "study", minutes: x.minutes });
        }
        const total = d.sessions.reduce((s, x) => s + x.minutes, 0);
        const look = d.date === today ? "day-col today" : "day-col";
        const inside = (
            <>
              <span className="when"><b>{d.date === today ? "Today" : fmt(d.date, { weekday: "short" })}</b> {fmt(d.date, { day: "numeric", month: "short" })}
                <span className="sum">{total > 0 ? formatMinutes(total) : state.log.some((l) => l.date === d.date) ? "Done" : d.capacity === 0 ? "Day off" : "Free"}</span></span>
              <span className="blocks">
                {d.exams.map((id) => <span className="exam" key={id}>Exam: {subject(id)?.name}</span>)}
                {blocks.map((b, k) => {
                  const c = findChapter(state, b.id);
                  return (
                    <span key={b.id + b.review} className={b.review ? "block review" : "block"} data-color={subject(b.subjectId)?.color} style={{ ["--m" as string]: b.minutes, ["--i" as string]: col + k }}>
                      {!onSelect && <span>{subject(b.subjectId)?.name}</span>}
                      <b>{b.review ? "Revise " : ""}{c?.name}</b>
                      <span className="meta">{c && !b.review && <Difficulty value={c.difficulty} />}<span>{b.minutes} min</span></span>
                    </span>
                  );
                })}
              </span>
            </>
        );
        return (
          <li key={d.date}>
            {onSelect ? <button aria-pressed={d.date === selected} onClick={() => onSelect(d.date)} className={look}>{inside}</button> : <div className={look}>{inside}</div>}
          </li>
        );
      })}
    </ol>
  );
}
