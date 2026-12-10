import { workspaceKey } from "../workspace";
/* ────────────────────────────────────────────────────────────────────────
 * Demonstration gender preference.
 *
 * The selected gender controls which demonstration media shows across the
 * app. It is seeded from the user's onboarding choice and can be changed
 * anytime (in Settings, or via the toggle on an exercise). This only affects
 * demonstration MEDIA — never workout logic.
 * ──────────────────────────────────────────────────────────────────── */

import { useEffect, useState } from "react";
import type { Gender } from "./types";

const KEY = "leveluplife.demoGender";
const EVENT = "leveluplife:demoGender";

let pending: Gender | undefined;

export function getDemoGender(): Gender {
  if (typeof window === "undefined") return "male";
  if (pending) return pending;
  try { return window.localStorage.getItem(workspaceKey(KEY)) === "female" ? "female" : "male"; }
  catch { return "male"; }
}

export function persistDemoGender() {
  if (!pending) return;
  window.localStorage.setItem(workspaceKey(KEY), pending);
  pending = undefined;
}

export function setDemoGender(g: Gender): void {
  if (typeof window === "undefined") return;
  pending = g;
  try { persistDemoGender(); } catch { /* The profile save retries this preference. */ }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: g }));
}

/** Reactive accessor — re-renders when the preference changes anywhere. */
export function useDemoGender(): [Gender, (g: Gender) => void] {
  const [gender, setGender] = useState<Gender>("male");

  useEffect(() => {
    const sync = () => setGender(getDemoGender());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return [gender, setDemoGender];
}
