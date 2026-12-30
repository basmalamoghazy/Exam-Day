type Props<T extends string> = {
  label: string;
  hideLabel?: boolean;
  options: { value: T; text: string; note?: string }[];
  value: T | null;
  onChange: (v: T) => void;
};

/** One tap to pick one answer. */
export default function Choice<T extends string>({ label, hideLabel, options, value, onChange }: Props<T>) {
  return (
    <div className="field" role="group" aria-label={label}>
      {!hideLabel && <span className="label">{label}</span>}
      <div className={options.some((o) => o.note) ? "choice big" : "choice"}>
        {options.map((o) => (
          <button type="button" key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.text}{o.note && <small>{o.note}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}
