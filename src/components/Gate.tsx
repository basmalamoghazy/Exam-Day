import type { ReactNode } from "react";
import { Logo } from "../App";
import ThemeButton from "./ThemeButton";

// Each column is one day: [colour, minutes].
const WALL = [
  [[0, 50], [1, 95], [2, 40], [6, 70]],
  [[3, 80], [2, 45], [0, 100], [1, 40]],
  [[6, 40], [5, 90], [4, 60], [3, 55]],
];

/** The page around signing in and the first questions. */
export default function Gate({ children, home }: { children: ReactNode; /** Where the logo leads, when there is a landing page to go back to. */ home?: boolean }) {
  return (
    <div className="gate">
      <main>
        <div className="gate-top">{home ? <a className="brand" href="#/"><Logo />Exam Day</a> : <p className="brand"><Logo />Exam Day</p>}<ThemeButton /></div>
        <div className="gate-body">{children}</div>
      </main>
      <div className="wall" aria-hidden="true">
        {WALL.map((day, i) => (
          <div key={i} style={{ gridTemplateRows: day.map(([, m]) => `${m}fr`).join(" ") }}>{day.map(([c], k) => <i key={k} data-color={c} />)}</div>
        ))}
      </div>
    </div>
  );
}
