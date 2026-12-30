// Dates are plain "YYYY-MM-DD" strings in the student's own time zone.

export function toISO(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const todayISO = () => toISO(new Date());

function utc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export const daysBetween = (from: string, to: string) =>
  Math.round((utc(to) - utc(from)) / 86_400_000);

export const addDays = (iso: string, n: number) =>
  new Date(utc(iso) + n * 86_400_000).toISOString().slice(0, 10);

export function formatDay(iso: string, today: string): string {
  const diff = daysBetween(today, iso);
  const text = new Intl.DateTimeFormat("en-GB", {
    weekday: "long", day: "numeric", month: "short", timeZone: "UTC",
  }).format(utc(iso));
  if (diff === 0) return `Today, ${text}`;
  if (diff === 1) return `Tomorrow, ${text}`;
  return text;
}

export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest} min`;
  if (rest === 0) return h === 1 ? "1 hour" : `${h} hours`;
  return `${h} h ${rest} min`;
}
