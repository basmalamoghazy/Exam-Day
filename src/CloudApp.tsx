import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { Planner } from "./App";
import Gate from "./components/Gate";
import { demoState } from "./data/demo";
import { cloud, fetchPlan, fetchRevision, openedWith, planStore } from "./lib/cloud";
import { todayISO } from "./lib/dates";
import { Saver, type SaveStatus } from "./lib/saver";
import { clearLocal, emptyState, load } from "./lib/storage";
import Landing from "./pages/Landing";
import Login, { NewPassword, type Notice } from "./pages/Login";
import type { AppState } from "./types";

const address = new URL(openedWith);
const failedLink = /[?&#]error(_code|_description)?=/.test(address.href);
if (failedLink) history.replaceState(null, "", address.pathname);

const readPath = () => location.hash.replace(/^#\/?/, "");

/** With a database: sign in first, then everything is saved to the account. */
export default function CloudApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [reset, setReset] = useState(address.searchParams.has("reset") && !failedLink);
  const [notice, setNotice] = useState<Notice>(failedLink ? "expired" : "");
  const [guest, setGuest] = useState(false);
  const [path, setPath] = useState(readPath);
  useEffect(() => {
    const onHash = () => { setPath(readPath()); setNotice(""); window.scrollTo(0, 0); };
    addEventListener("hashchange", onHash);
    return () => { removeEventListener("hashchange", onHash); };
  }, []);

  useEffect(() => {
    const { data } = cloud!.auth.onAuthStateChange((event, s) => {
      setSession(s);
      // A link from an email that didn't sign anyone in, usually because it was opened in another browser.
      if (event === "INITIAL_SESSION" && !s && !failedLink && (address.searchParams.has("code") || address.searchParams.has("reset"))) {
        setNotice(address.searchParams.has("reset") ? "expired" : "confirmed");
        setReset(false);
        history.replaceState(null, "", address.pathname);
      }
      if (event === "PASSWORD_RECOVERY") setReset(true);
      if (s) {
        setGuest(false);
        if (["login", "signup"].includes(readPath())) history.replaceState(null, "", "#/plan");
      }
    });
    return () => { data.subscription.unsubscribe(); };
  }, []);

  if (session === undefined) return <Waiting text="Opening your account…" />;
  if (!session) {
    if (guest) return <Guest onLeave={() => { location.hash = "/signup"; setGuest(false); }} />;
    const example = () => { location.hash = "/plan"; setGuest(true); };
    // Every other address belongs to someone who was signed in before.
    if (!notice && (path === "" || path === "how")) return <Landing today={todayISO()} start="#/signup" signIn="#/login" how={path === "how"} onExample={example} />;
    return <Login key={path} notice={notice} first={path === "signup" ? "up" : "in"} onExample={example} />;
  }
  if (reset) return <NewPassword onDone={() => { history.replaceState(null, "", location.pathname); setReset(false); }} />;
  return <Account key={session.user.id} userId={session.user.id} email={session.user.email ?? ""} />;
}

function Waiting({ text }: { text: string }) {
  return <main className="wait"><p role="status">{text}</p></main>;
}

/** The example, without an account. Nothing is saved. */
function Guest({ onLeave }: { onLeave: () => void }) {
  const [state, setState] = useState(() => demoState(todayISO(), "normal"));
  return <Planner state={state} setState={setState} leaveExample={onLeave} />;
}

type Loaded = { state: AppState; revision: number | null };

function Account({ userId, email }: { userId: string; email: string }) {
  const [start, setStart] = useState<Loaded | null>(null);
  const [found, setFound] = useState<AppState | null>(null);
  const [failed, setFailed] = useState(false);

  const open = useCallback(async () => {
    setFailed(false);
    try {
      const plan = await fetchPlan();
      if (plan) return setStart(plan);
      const local = load();
      if (local.profile.ready && !local.demo) setFound(local);
      else setStart({ state: emptyState(), revision: null });
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void open(); }, [open]);

  if (start) return <SignedIn userId={userId} email={email} start={start} />;
  if (failed) {
    return (
      <Gate>
        <h1>Your plan didn't load</h1>
        <p>Nothing is lost. Check your connection and try again.</p>
        <div className="row wrap"><button className="main" onClick={() => void open()}>Try again</button>
          <button className="link" onClick={() => void cloud!.auth.signOut({ scope: "local" })}>Sign out</button></div>
      </Gate>
    );
  }
  if (found) return <Move plan={found} userId={userId} onStart={setStart} />;
  return <Waiting text="Loading your plan…" />;
}

/** First sign-in on a browser that already holds a plan. */
function Move({ plan, userId, onStart }: { plan: AppState; userId: string; onStart: (l: Loaded) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const names = plan.subjects.map((s) => s.name).join(", ");
  return (
    <Gate>
      <h1>There's a plan in this browser</h1>
      <p>{names ? `It has ${names}. ` : ""}Move it to your account? It will be removed from this browser.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row wrap">
        <button className="main" disabled={busy} onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const r = await planStore(userId).write(plan, null);
            if (r === "conflict") { const theirs = await fetchPlan(); if (theirs) return onStart(theirs); throw new Error(); }
            clearLocal();
            onStart({ state: plan, revision: r });
          } catch {
            setError("It wasn't moved. Check your connection and try again.");
            setBusy(false);
          }
        }}>Move it to my account</button>
        <button className="link" disabled={busy} onClick={() => onStart({ state: emptyState(), revision: null })}>It's not mine, start fresh</button>
      </div>
    </Gate>
  );
}

function SignedIn({ userId, email, start }: { userId: string; email: string; start: Loaded }) {
  const [state, setState] = useState(start.state);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [replaced, setReplaced] = useState(false);
  // The newest state that is already in the database, so loading doesn't cause a save.
  const known = useRef(start.state);
  const replace = (s: AppState) => { known.current = s; setState(s); };
  const [saver] = useState(() => new Saver(planStore(userId), start.revision, {
    onStatus: setStatus,
    onReplaced: (s) => { replace(s); setReplaced(true); },
  }));

  useEffect(() => { if (state !== known.current) { known.current = state; saver.push(state); } }, [state, saver]);

  useEffect(() => {
    const leaving = (e: BeforeUnloadEvent) => { if (saver.pending) { void saver.flush(); e.preventDefault(); } };
    // Coming back to this tab: pick up changes from another device.
    const back = async () => {
      if (document.visibilityState === "hidden") { void saver.flush(); return; }
      if (saver.pending) return;
      try {
        const newest = await fetchRevision();
        if (newest === null || newest === saver.revision || saver.pending) return;
        const plan = await fetchPlan();
        if (plan && !saver.pending) { saver.revision = plan.revision; replace(plan.state); }
      } catch { /* Offline: the next visit or save will find it. */ }
    };
    const online = () => { if (saver.pending) void saver.flush(); };
    addEventListener("beforeunload", leaving);
    addEventListener("online", online);
    document.addEventListener("visibilitychange", back);
    return () => {
      removeEventListener("beforeunload", leaving);
      removeEventListener("online", online);
      document.removeEventListener("visibilitychange", back);
      saver.stop();
    };
  }, [saver]);

  /** Reloading also clears the PDFs held in memory, so the next person starts clean. */
  const leave = () => { saver.stop(); sessionStorage.clear(); location.hash = "/login"; location.reload(); };

  const note = status === "failing" ? "Your last changes aren't saved yet. Keep this page open and check your connection. I'll keep trying."
    : replaced ? "This plan was changed on another device, so I loaded that version. Your last change here may be missing." : "";
  return (
    <Planner state={state} setState={setState} note={note} onCloseNote={status !== "failing" && replaced ? () => setReplaced(false) : undefined}
      account={{
        email, status,
        async signOut() {
          if (!(await saver.flush()) && !confirm("Your last changes aren't saved. Sign out anyway and lose them?")) return;
          await cloud!.auth.signOut({ scope: "local" });
          leave();
        },
        async remove() {
          const { error } = await cloud!.rpc("delete_account");
          if (error) return false;
          await cloud!.auth.signOut({ scope: "local" });
          leave();
          return true;
        },
      }} />
  );
}
