import type { IconName } from "@/lib/nav";

// Custom 24x24 stroke icons. No icon library (G3: zero new dependencies).
const PATHS: Record<IconName, string> = {
  grid: "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z",
  table: "M3 5h18v14H3z M3 10h18 M9 5v14",
  briefcase: "M3 8h18v12H3z M9 8V5h6v3 M3 13h18",
  flow: "M4 5h6v4H4z M14 5h6v4h-6z M9 15h6v4H9z M7 9v3h10V9 M12 12v3",
  clipboard: "M8 4h8v3H8z M6 6h12v15H6z M9 14l2 2 4-4",
  target: "M12 3a9 9 0 100 18 9 9 0 000-18z M12 8a4 4 0 100 8 4 4 0 000-8z",
  trend: "M3 17l6-6 4 4 8-8 M15 7h6v6",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  alert: "M12 3l10 18H2z M12 10v5 M12 18v.5",
  filetime: "M6 3h9l4 4v14H6z M12 11v4l3 2",
  database: "M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0z M4 12c0 2 16 2 16 0 M4 6c0 2 16 2 16 0",
  check: "M12 3a9 9 0 100 18 9 9 0 000-18z M8 12l3 3 5-6",
  layers: "M12 3l9 5-9 5-9-5z M3 13l9 5 9-5",
  diff: "M7 4v12 M3 8l4-4 4 4 M17 20V8 M13 16l4 4 4-4",
  clock: "M12 3a9 9 0 100 18 9 9 0 000-18z M12 7v5l3 2",
  sliders: "M4 7h10 M18 7h2 M4 17h2 M10 17h10 M14 5v4 M6 15v4",
  user: "M12 4a4 4 0 100 8 4 4 0 000-8z M4 21c0-4 4-6 8-6s8 2 8 6",
  bell: "M6 17v-6a6 6 0 0112 0v6l2 2H4z M10 21h4",
  help: "M12 3a9 9 0 100 18 9 9 0 000-18z M9.5 9.5a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4 M12 17v.5",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14z M16 16l5 5",
  menu: "M4 6h16 M4 12h16 M4 18h16",
  chevronLeft: "M15 5l-7 7 7 7",
  close: "M6 6l12 12 M18 6L6 18",
  info: "M12 3a9 9 0 100 18 9 9 0 000-18z M12 11v6 M12 7.5v.5",
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
