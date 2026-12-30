import { Icon } from "../App";
import { useDark } from "../lib/theme";

const SUN = "M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4";
const MOON = "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z";

/** Turns dark mode on and off. */
export default function ThemeButton({ text }: { text?: boolean }) {
  const [dark, toggle] = useDark();
  const label = dark ? "Light mode" : "Dark mode";
  return (
    <button type="button" className={text ? "theme" : "icon theme"} aria-label={label} title={label} onClick={toggle}>
      <Icon d={dark ? SUN : MOON} />{text && label}
    </button>
  );
}
