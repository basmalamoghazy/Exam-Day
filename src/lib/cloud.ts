import { createClient } from "@supabase/supabase-js";
import type { AppState } from "../types";
import { parseState } from "./storage";
import type { Store } from "./saver";

// Only the start of the address is needed, so one copied with /rest/v1/ at the end works too.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/(rest|auth)\/v1\/?$/, "").replace(/\/+$/, "");
const key = (import.meta.env.VITE_SUPABASE_KEY as string | undefined)?.trim();

/** The address the page was opened with. Supabase cleans it as it starts, so it is kept first. */
export const openedWith = typeof location === "undefined" ? "" : location.href;

/** null when no database is set up. The app then saves in the browser, as before. */
export const cloud = url && key ? createClient(url, key, { auth: { flowType: "pkce" } }) : null;

/** The plan of the signed-in student. The database picks the row, so no id is sent. */
export async function fetchPlan(): Promise<{ state: AppState; revision: number } | null> {
  const { data, error } = await cloud!.from("plans").select("data, revision").maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const state = parseState(JSON.stringify(data.data));
  if (!state) throw new Error("The saved plan can't be read.");
  return { state, revision: data.revision };
}

export async function fetchRevision(): Promise<number | null> {
  const { data, error } = await cloud!.from("plans").select("revision").maybeSingle();
  if (error) throw error;
  return data?.revision ?? null;
}

export const planStore = (userId: string): Store => ({
  async write(state, revision) {
    if (revision === null) {
      const { error } = await cloud!.from("plans").insert({ data: state });
      if (error?.code === "23505") return "conflict"; // Another device was first.
      if (error) throw error;
      return 1;
    }
    const { data, error } = await cloud!.from("plans").update({ data: state })
      .eq("user_id", userId).eq("revision", revision).select("revision").maybeSingle();
    if (error) throw error;
    return data ? data.revision : "conflict";
  },
  read: fetchPlan,
});

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Wrong email or password.",
  email_not_confirmed: "Confirm your email first. The link is in your inbox.",
  user_already_exists: "There's already an account with this email. Sign in instead.",
  email_exists: "There's already an account with this email. Sign in instead.",
  weak_password: "That password is too weak. Use at least 8 characters.",
  same_password: "That's your current password. Choose a new one.",
  email_address_invalid: "That email address doesn't look right.",
  validation_failed: "That email address doesn't look right.",
  over_email_send_rate_limit: "Too many emails were sent. Wait a while, then try again.",
  over_request_rate_limit: "Too many tries. Wait a minute, then try again.",
  email_address_not_authorized: "Supabase can't send email to this address yet. Turn off Confirm email, or connect an email service.",
  email_provider_disabled: "Signing in with email is turned off in Supabase.",
  signup_disabled: "New accounts are closed right now.",
};

export function authMessage(error: { code?: string; name?: string; status?: number; message?: string }): string {
  if (error.code && MESSAGES[error.code]) return MESSAGES[error.code];
  if (!error.status || error.name === "AuthRetryableFetchError") return "I can't reach the server. Check your connection and try again.";
  // The rest are mostly set-up mistakes, so the details go to the browser's console.
  console.error("Supabase:", error.status, error.code, error.message);
  if (/api key/i.test(error.message ?? "")) return "Supabase doesn't accept the key in .env.local. Copy the publishable key again, then restart the app.";
  if (/sending .*email/i.test(error.message ?? "")) return "Supabase couldn't send the email. Turn off Confirm email, or connect an email service.";
  if (error.status === 404) return "The address in .env.local isn't right. Copy the Project URL again, then restart the app.";
  return `Something went wrong (${error.code ?? error.status}). Try again in a moment.`;
}
