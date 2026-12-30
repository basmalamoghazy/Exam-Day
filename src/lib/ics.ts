import type { AppState, Schedule } from "../types";
import { addDays } from "./dates";
import { clockTimes } from "./schedule";
import { sessionTitle } from "./progress";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\n/g, "\\n");
const stamp = (date: string, t: number) => {
  const day = addDays(date, Math.floor(t / 1440)).replace(/-/g, "");
  const m = t % 1440;
  return `${day}T${String(Math.floor(m / 60)).padStart(2, "0")}${String(m % 60).padStart(2, "0")}00`;
};

/** The next 8 weeks as a calendar file, in the student's local time. */
export function toCalendar(state: AppState, schedule: Schedule, now: Date): string {
  const made = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Exam Day//EN"];
  schedule.days.slice(0, 56).forEach((d) => {
    const times = clockTimes(d.sessions, state.profile.startTime);
    d.sessions.forEach((x, i) => {
      const subject = state.subjects.find((s) => s.id === x.subjectId)?.name ?? "";
      lines.push("BEGIN:VEVENT", `UID:${d.date}-${i}-${x.chapterId}@exam-day`, `DTSTAMP:${made}`,
        `DTSTART:${stamp(d.date, times[i].start)}`, `DTEND:${stamp(d.date, times[i].end)}`,
        `SUMMARY:${esc(`${subject}: ${sessionTitle(state, x)}`)}`, "END:VEVENT");
    });
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
