import { formatMinutes } from "../lib/dates";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const STEP = 30;
const MAX = 720;

/** Study time for each weekday. */
export default function Hours({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const set = (list: number[], m: number) => onChange(value.map((x, i) => (list.includes(i) ? Math.min(MAX, Math.max(0, m)) : x)));
  return (
    <div className="field">
      <span className="label">How much time can you study?</span>
      <div className="choice" role="group" aria-label="Same time every day">
        {[60, 120, 180, 300].map((m) => (
          <button type="button" key={m} aria-pressed={value.every((x) => x === m)} onClick={() => onChange(Array(7).fill(m))}>{m / 60} h</button>
        ))}
      </div>
      <p className="hint">Pick one for every day, then change the days that are different. 0 is a day off.</p>
      <ul className="plain hours">
        {[1, 2, 3, 4, 5, 6, 0].map((i) => (
          <li key={i}>
            <span className="grow">{DAYS[i]}</span>
            <button type="button" className="step" aria-label={`Less on ${DAYS[i]}`} disabled={value[i] === 0} onClick={() => set([i], value[i] - STEP)}>−</button>
            <output>{value[i] === 0 ? "Day off" : formatMinutes(value[i])}</output>
            <button type="button" className="step" aria-label={`More on ${DAYS[i]}`} disabled={value[i] >= MAX} onClick={() => set([i], value[i] + STEP)}>+</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
