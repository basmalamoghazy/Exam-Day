import type { Difficulty as D } from "../types";

const BARS: Record<D, number> = { Easy: 1, Medium: 2, Hard: 3 };

/** Like signal strength: one, two or three bars, always with the word. */
export default function Difficulty({ value }: { value: D }) {
  return (
    <span className={`level ${value}`}>
      <svg viewBox="0 0 16 14" width="16" height="14" aria-hidden="true">
        {[0, 1, 2].map((i) => <rect key={i} x={i * 5.5} y={9 - i * 4} width="4" height={5 + i * 4} rx="1" className={i < BARS[value] ? "on" : "off"} />)}
      </svg>
      {value}
    </span>
  );
}
