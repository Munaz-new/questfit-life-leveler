import { useEffect, useState, type CSSProperties } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Home, CalendarDays, BookOpen, BarChart3 } from "lucide-react";

const tabs = [
  { to: "/home", label: "Home", Icon: Home },
  { to: "/workout/routines", label: "Plans", Icon: CalendarDays },
  { to: "/exercises", label: "Library", Icon: BookOpen },
  { to: "/progress", label: "Progress", Icon: BarChart3 },
] as const;

// The navigation is mounted by each page, so remember its last position across routes.
let previousTabIndex: number | null = null;

export function BottomNav() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const activeIndex = tabs.findIndex(({ to }) => pathname === to || pathname.startsWith(to + "/"));
  const [indicatorIndex, setIndicatorIndex] = useState(() => previousTabIndex ?? activeIndex);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setIndicatorIndex(activeIndex));
    if (activeIndex >= 0) previousTabIndex = activeIndex;
    return () => cancelAnimationFrame(frame);
  }, [activeIndex]);

  return (
    <nav
      aria-label="Primary navigation"
      className="quest-nav fixed bottom-3 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-[456px] -translate-x-1/2"
    >
      <div className="quest-nav-surface glass-strong relative grid grid-cols-4 items-center rounded-2xl px-2 py-2">
        {activeIndex >= 0 && (
          <span
            aria-hidden="true"
            className="quest-nav-indicator pointer-events-none absolute"
            style={{ "--tab-index": indicatorIndex } as CSSProperties}
          />
        )}
        {tabs.map(({ to, label, Icon }, index) => (
          <Link
            key={to}
            to={to}
            aria-current={activeIndex === index ? "page" : undefined}
            className="quest-nav-tab group relative z-10 flex flex-col items-center justify-center gap-1 rounded-xl text-center"
          >
            <div className="quest-nav-icon grid place-items-center">
              <Icon className="size-[18px]" strokeWidth={2.1} aria-hidden="true" />
            </div>
            <span className="quest-nav-label text-[11px] font-semibold leading-none">{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
