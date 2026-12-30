import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import ThemeButton from "./components/ThemeButton";
import Focus from "./components/Focus";
import { demoState } from "./data/demo";
import { todayISO } from "./lib/dates";
import { makeSchedule } from "./lib/schedule";
import { emptyState, load, save } from "./lib/storage";
import Landing from "./pages/Landing";
import HowItWorks from "./pages/HowItWorks";
import NewSubject from "./pages/NewSubject";
import PlanPage from "./pages/PlanPage";
import Settings from "./pages/Settings";
import SubjectPage from "./pages/SubjectPage";
import Welcome from "./pages/Welcome";
import type { SaveStatus } from "./lib/saver";
import type { AppState, Schedule } from "./types";

export type PageProps = {
  state: AppState;
  schedule: Schedule;
  update: (f: (s: AppState) => AppState) => void;
  go: (path: string) => void;
  today: string;
  /** Only when signed in to an account. */
  account?: Account;
};

export type Account = {
  email: string;
  status: SaveStatus;
  signOut: () => Promise<void>;
  /** False when it didn't work. */
  remove: () => Promise<boolean>;
};

type PlannerProps = {
  state: AppState;
  setState: Dispatch<SetStateAction<AppState>>;
  /** Something is wrong with saving. */
  note?: string;
  onCloseNote?: () => void;
  account?: Account;
  /** Set when the example is shown to someone without an account. */
  leaveExample?: () => void;
};

const readPath = () => location.hash.replace(/^#\/?/, "");

const quarterNow = () => { const d = new Date(); return Math.floor((d.getHours() * 60 + d.getMinutes()) / 15); };

/** Without a database: everything is saved in this browser. */
export default function LocalApp() {
  const [state, setState] = useState(load);
  const [saved, setSaved] = useState(true);
  useEffect(() => { setSaved(save(state)); }, [state]);
  useEffect(() => {
    // Two open tabs stay the same instead of overwriting each other.
    const onStorage = (e: StorageEvent) => { if (e.key?.startsWith("exam-day")) setState(load()); };
    addEventListener("storage", onStorage);
    return () => { removeEventListener("storage", onStorage); };
  }, []);
  return <Planner state={state} setState={setState}
    note={saved ? "" : "Your browser isn't saving this page, so your plan will be lost when you close it. Private browsing is the usual reason."} />;
}

export function Planner({ state, setState, note, onCloseNote, account, leaveExample }: PlannerProps) {
  const [path, setPath] = useState(readPath);
  const [today, setToday] = useState(todayISO);
  const [quarter, setQuarter] = useState(quarterNow);

  useEffect(() => {
    const onHash = () => { setPath(readPath()); };
    const onFocus = () => { setToday(todayISO()); setQuarter(quarterNow()); };
    addEventListener("hashchange", onHash);
    addEventListener("focus", onFocus);
    const timer = setInterval(onFocus, 60_000);
    return () => {
      removeEventListener("hashchange", onHash);
      removeEventListener("focus", onFocus);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [path]);

  const go = useCallback((p: string) => { location.hash = `/${p}`; setPath(p); }, []);
  const schedule = useMemo(() => makeSchedule(state, today, quarter * 15), [state, today, quarter]);
  const props: PageProps = { state, schedule, update: setState, go, today, account };

  if (!state.profile.ready) {
    if (!account && (path === "" || path === "how")) {
      return <Landing today={today} start="#/start" how={path === "how"} onExample={() => { setState(demoState(today, "normal")); go("plan"); }} />;
    }
    return <Welcome home={!account} onReady={(profile) => { setState({ ...emptyState(), profile }); go("new"); }}
      onExample={account ? undefined : () => { setState(demoState(today, "normal")); go("plan"); }} />;
  }

  const [page, id] = (path || "plan").split("/");
  const subject = page === "subject" ? state.subjects.find((s) => s.id === id) : undefined;
  const here = (p: string) => (p === page || (p === "subjects" && page === "subject") ? "page" as const : undefined);

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <aside className="side">
        <a className="brand" href="#/plan"><Logo />Exam Day</a>
        <nav aria-label="Main">
          <a href="#/plan" aria-current={here("plan")}><Icon d={ICONS.plan} />Schedule</a>
          <div className="side-subjects">
            <p>Subjects</p>
            {state.subjects.map((s) => (
              <a key={s.id} href={`#/subject/${s.id}`} data-color={s.color} aria-current={s === subject ? "page" : undefined}><i className="dot" />{s.name}</a>
            ))}
            <a href="#/new" aria-current={here("new")}><Icon d={ICONS.add} />Add a subject</a>
          </div>
          <a href="#/settings" aria-current={here("settings")}><Icon d={ICONS.settings} />Settings</a>
          <a href="#/how" aria-current={here("how")}><Icon d={ICONS.how} />How it works</a>
        </nav>
        <ThemeButton text />
      </aside>

      <main id="main" tabIndex={-1}>
        {state.demo && (
          <div className="banner" role="note"><span>This is an example, so you can look around.</span>
            <button onClick={() => { if (leaveExample) return leaveExample(); setState(emptyState()); go("start"); }}>Set up my own</button></div>
        )}
        {note && <p className="note warn" role="status">{note} {onCloseNote && <button className="link" onClick={onCloseNote}>OK</button>}</p>}
        {page === "subjects" ? <SubjectList {...props} />
          : page === "new" ? <NewSubject {...props} />
          : subject ? <SubjectPage key={subject.id} {...props} subject={subject} />
          : page === "settings" ? <Settings {...props} />
          : page === "how" ? <HowItWorks account={!!account} />
          : <PlanPage {...props} />}
      </main>

      <nav className="tabs" aria-label="Main">
        <a href="#/plan" aria-current={here("plan")}><Icon d={ICONS.plan} />Schedule</a>
        <a href="#/subjects" aria-current={here("subjects")}><Icon d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10" />Subjects</a>
        <a href="#/new" aria-current={here("new")}><Icon d={ICONS.add} />Add</a>
        <a href="#/settings" aria-current={here("settings")}><Icon d={ICONS.settings} />Settings</a>
      </nav>
      {state.timer && <Focus {...props} timer={state.timer} />}
    </div>
  );
}

function SubjectList({ state }: PageProps) {
  return (
    <>
      <h1>Subjects</h1>
      {state.subjects.length === 0 && <p className="lead">No subjects yet.</p>}
      <ul className="plain">
        {state.subjects.map((s) => (
          <li key={s.id}><a className="subject-link" data-color={s.color} href={`#/subject/${s.id}`}>
            <b>{s.name}</b><span>{s.chapters.length} {s.chapters.length === 1 ? "chapter" : "chapters"}</span>
          </a></li>
        ))}
      </ul>
      <a className="btn main" href="#/new">Add a subject</a>
    </>
  );
}

const ICONS = {
  plan: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  add: "M12 5v14M5 12h14",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  how: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.7M12 16.8v.1",
};

export const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

/** A small week: three days of study blocks. */
export const Logo = () => (
  <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><path d="M2 5a3 3 0 0 1 3-3h4v16H2z" fill="var(--c0)" /><path d="M2 20h7v10H5a3 3 0 0 1-3-3z" fill="var(--c3)" /><path d="M12 2h8v9h-8z" fill="var(--c1)" /><path d="M12 13h8v17h-8z" fill="var(--c6)" /><path d="M23 2h4a3 3 0 0 1 3 3v17h-7z" fill="var(--c2)" /><path d="M23 24h7v3a3 3 0 0 1-3 3h-4z" fill="var(--c4)" /></svg>
);
