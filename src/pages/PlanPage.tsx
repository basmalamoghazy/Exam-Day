import { useState } from "react";
import type { PageProps } from "../App";
import Choice from "../components/Choice";
import DayPanel, { DoneList } from "../components/DayPanel";
import Week from "../components/Week";
import { addDays, daysBetween, formatMinutes } from "../lib/dates";
import { toCalendar } from "../lib/ics";
import { untick } from "../lib/progress";
import type { AppState, Mode, Schedule, SubjectPlan } from "../types";

export const MODES: { value: Mode; text: string; note: string }[] = [
  { value: "normal", text: "Normal days", note: "A weekly timetable that mixes subjects, hard first and then easier." },
  { value: "exam", text: "Exam nights", note: "A countdown to each exam, with revision before it." },
];

const date = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export default function PlanPage(props: PageProps) {
  const { state, schedule, update, today, go } = props;
  const [week, setWeek] = useState(0);
  const [picked, setPicked] = useState(today);
  const weeks = Math.max(1, Math.ceil(schedule.days.length / 7));
  const page = Math.min(week, weeks - 1);
  const days = schedule.days.slice(page * 7, page * 7 + 7);
  const day = days.find((d) => d.date === picked) ?? days[0];
  const { mode } = schedule;
  const hello = state.profile.name ? `, ${state.profile.name}` : "";
  const earlier = state.log.filter((l) => l.date < today);

  if (state.subjects.length === 0) {
    return (
      <div className="empty">
        <h1>Hi{hello}. Add your first subject.</h1>
        <p className="lead">Upload its PDFs and the AI works out how hard and how long each chapter is. Then your schedule builds itself.</p>
        <a className="btn main" href="#/new">Add a subject</a>
      </div>
    );
  }

  return (
    <>
      <div className="head">
        <h1><Headline schedule={schedule} name={hello} /></h1>
        <Choice<Mode> label="Schedule type" hideLabel value={mode} options={MODES.map(({ value, text }) => ({ value, text }))}
          onChange={(m) => update((s) => ({ ...s, profile: { ...s.profile, mode: m }, subjects: s.subjects.map((x) => ({ ...x, planStart: x.planStart ?? today })) }))} />
      </div>
      <Waiting schedule={schedule} />

      {day && schedule.subjects.length > 0 && (
        <div className="board">
          <DayPanel {...props} day={day} />
          <section className="weeks">
            <div className="week-head">
              <h2>{page === 0 ? "Next 7 days" : `${date(days[0].date)} to ${date(addDays(days[0].date, days.length - 1))}`}</h2>
              {weeks > 1 && (
                <div className="row">
                  <button className="small" disabled={page === 0} onClick={() => { setWeek(page - 1); }}>Earlier</button>
                  <button className="small" disabled={page >= weeks - 1} onClick={() => { setWeek(page + 1); }}>Later</button>
                </div>
              )}
            </div>
            <Week state={state} days={days} today={today} selected={day.date} onSelect={(d) => {
              setPicked(d);
              if (matchMedia("(max-width: 71.99rem)").matches) document.querySelector(".day")?.scrollIntoView({ behavior: "smooth", block: "start" });
            }} />
          </section>
          <section>
            <h2>Where each subject stands</h2>
            <ul className="plain stands">
              {schedule.subjects.map((p) => <SubjectCard key={p.subject.id} plan={p} today={today} mode={mode} />)}
            </ul>
          </section>
        </div>
      )}

      {earlier.length > 0 && (
        <details className="card"><summary>Done on earlier days ({earlier.length})</summary>
          <DoneList log={earlier} state={state} onUndo={(id) => update((s) => untick(s, id))} /></details>
      )}
      <div className="row wrap actions">
        <button className="small" onClick={() => download(state, schedule)}>Add to my calendar</button>
        <button className="small" onClick={() => go("settings")}>Change my study hours</button>
      </div>
    </>
  );
}

function download(state: AppState, schedule: Schedule) {
  const url = URL.createObjectURL(new Blob([toCalendar(state, schedule, new Date())], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "exam-day.ics";
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
}

function Headline({ schedule, name }: { schedule: Schedule; name: string }) {
  const { subjects, days, mode, needed, available } = schedule;
  if (subjects.length === 0) return <>Your schedule{name}</>;
  if (subjects.every((s) => s.needed === 0)) return <>Everything is done{name}. Rest well.</>;
  if (mode === "exam") return <>You need about {formatMinutes(needed)} and you have {formatMinutes(available)}.</>;
  const left = days[0].sessions.reduce((s, x) => s + x.minutes, 0);
  const count = new Set(days[0].sessions.map((x) => x.subjectId)).size;
  if (left === 0) return <>Nothing left for today{name}.</>;
  return <>{formatMinutes(left)} today, {count === 1 ? "on one subject" : `across ${count} subjects`}.</>;
}

function Waiting({ schedule }: { schedule: Schedule }) {
  const text = { chapters: "add chapters with their pages", date: "add the exam date", passed: "the exam date has passed", done: "" };
  if (schedule.waiting.length === 0) return null;
  return (
    <div className="note">
      <b>Not in the schedule yet</b>
      <ul>{schedule.waiting.map((w) => <li key={w.subject.id}><a href={`#/subject/${w.subject.id}`}>{w.subject.name}</a>: {text[w.why]}</li>)}</ul>
    </div>
  );
}

function SubjectCard({ plan: p, today, mode }: { plan: SubjectPlan; today: string; mode: Mode }) {
  const s = p.subject;
  const done = s.chapters.filter((c) => c.actualMinutes != null).length;
  const n = s.examDate ? daysBetween(today, s.examDate) : null;
  const next = s.chapters.length > 0 && done < s.chapters.length;
  const name = (id: string) => s.chapters.find((c) => c.id === id)?.name;
  return (
    <li data-color={s.color}>
      <div className="row"><a href={`#/subject/${s.id}`}><b>{s.name}</b></a>{p.needed > 0 && <span className="time hint">about {formatMinutes(p.needed)} left</span>}</div>
      <div className="meter" role="img" aria-label={`${done} of ${s.chapters.length} chapters done`}><i style={{ width: `${(done / s.chapters.length) * 100}%` }} /></div>
      <p className="hint">
        {done} of {s.chapters.length} chapters done. {n !== null && (n === 0 ? "The exam is today. " : `Exam in ${n} ${n === 1 ? "day" : "days"}, ${date(s.examDate)}. `)}
        {mode === "normal" && next && p.short === 0 && p.endsOn && `Finished by ${date(p.endsOn)}.`}
      </p>
      {p.plan && p.plan.changes.length > 0 && (
        <details><summary>{p.plan.changes.length} {p.plan.changes.length === 1 ? "change" : "changes"} to make it fit</summary>
          <ul>{p.plan.changes.map((c) => <li key={c}>{c}</li>)}</ul></details>
      )}
      {p.short > 0 && (
        <div className="note warn"><b>{formatMinutes(p.short)} short.</b> {p.plan ? "This is the best use of the time you have. Not included:" : "Not finished before the exam:"} {p.plan
          ? p.plan.leftOut.map((l) => `${l.what === "revision" ? "revising " : ""}${name(l.chapterId)}`).join(", ")
          : p.unfinished.map(name).join(", ")}. {mode === "normal" ? "Exam nights mode can shorten chapters to fit." : "More time each day brings them back."}</div>
      )}
    </li>
  );
}
