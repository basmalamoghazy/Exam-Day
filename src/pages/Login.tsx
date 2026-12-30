import { useState } from "react";
import Gate from "../components/Gate";
import { authMessage, cloud } from "../lib/cloud";

/** What to say about a link from an email that didn't sign the person in. */
export type Notice = "" | "expired" | "confirmed";
export type Mode = "in" | "up" | "forgot";
const SHORTEST = 8;
const here = () => location.origin + location.pathname;

export default function Login({ notice, first, onExample }: { notice: Notice; first: Mode; onExample: () => void }) {
  const [mode, setMode] = useState<Mode>(first);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice === "expired" ? "That link has expired, or it was opened in a different browser. Try signing in, or ask for a new link." : "");
  const [sent, setSent] = useState(notice === "confirmed" ? "Your email is confirmed. You can sign in now." : "");
  const change = (m: Mode) => { setMode(m); setError(""); setSent(""); };

  async function submit() {
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) return setError("Type your email address, such as sam@example.com.");
    if (mode === "up" && password.length < SHORTEST) return setError(`Use at least ${SHORTEST} characters for the password.`);
    if (mode === "in" && !password) return setError("Type your password.");
    setBusy(true);
    setError("");
    setSent("");
    const auth = cloud!.auth;
    if (mode === "in") {
      const r = await auth.signInWithPassword({ email: address, password });
      if (r.error) setError(authMessage(r.error));
    } else if (mode === "up") {
      const r = await auth.signUp({ email: address, password, options: { emailRedirectTo: here() } });
      if (r.error) setError(authMessage(r.error));
      else if (!r.data.session) setSent(`Check ${address} for a link to confirm your account. If you already had an account, sign in instead.`);
    } else {
      const r = await auth.resetPasswordForEmail(address, { redirectTo: `${here()}?reset=1` });
      if (r.error) setError(authMessage(r.error));
      else setSent(`If ${address} has an account, a link to choose a new password is on its way. Open it in this browser.`);
    }
    setBusy(false);
  }

  const title = { in: "Sign in", up: "Create your account", forgot: "Choose a new password" }[mode];
  return (
    <Gate home>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <h1>{title}</h1>
        {mode !== "forgot" && <p className="lead">Your plan is saved to your account, so it's the same on every device.</p>}
        <label className="field"><span className="label">Email</span>
          <input type="email" name="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {mode !== "forgot" && (
          <label className="field"><span className="label">Password {mode === "up" && <small>At least {SHORTEST} characters</small>}</span>
            <input type="password" name="password" autoComplete={mode === "up" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {sent && <p className="note" role="status">{sent}</p>}
        <div className="row wrap">
          <button className="main" disabled={busy}>{busy ? "One moment…" : { in: "Sign in", up: "Create account", forgot: "Send me a link" }[mode]}</button>
          {mode === "in" && <button type="button" className="link" onClick={() => change("forgot")}>Forgot your password?</button>}
        </div>
      </form>
      {mode === "in" ? <p>New here? <button className="link" onClick={() => change("up")}>Create an account</button></p>
        : <p>Have an account? <button className="link" onClick={() => change("in")}>Sign in</button></p>}
      <p>Just looking? <button className="link" onClick={onExample}>Try an example</button></p>
    </Gate>
  );
}

/** Opened from the link in the "forgot your password" email. */
export function NewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Gate>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (password.length < SHORTEST) return setError(`Use at least ${SHORTEST} characters.`);
        setBusy(true);
        const r = await cloud!.auth.updateUser({ password });
        setBusy(false);
        if (r.error) setError(authMessage(r.error)); else onDone();
      }}>
        <h1>Choose a new password</h1>
        <label className="field"><span className="label">New password <small>At least {SHORTEST} characters</small></span>
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="main" disabled={busy}>Save password</button>
      </form>
    </Gate>
  );
}
