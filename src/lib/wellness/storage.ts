import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { restorePending } from "../leveluplife/backup";
import type { Food, Values } from "./catalog";

export type Entry = {
  id: string;
  day: string;
  meal: string;
  name: string;
  quantity: number;
  unit: string;
  values: Values;
};
export type Plan = { id: string; name: string; entries: Entry[]; scheduled: string };
export type Batch = { id: string; food: Food; remaining: number };
export type Wellness = {
  entries: Entry[];
  custom: Food[];
  favorites: string[];
  plans: Plan[];
  batches: Batch[];
  slots: string[];
  goals: Values & { water?: number };
  water: Record<string, number>;
  supplements: { id: string; name: string; dose: string; days: string[] }[];
  fasts: { start: number; end: number | null }[];
};
export const emptyWellness: Wellness = {
  entries: [],
  custom: [],
  favorites: [],
  plans: [],
  batches: [],
  slots: ["Breakfast", "Lunch", "Dinner", "Snacks"],
  goals: {},
  water: {},
  supplements: [],
  fasts: [],
};
export const todayKey = (date = new Date()) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

export function useDeviceRecord<T extends object>(key: string, defaults: T, validate: (record: unknown) => boolean) {
  const read = useCallback((): T => {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaults;
    const parsed = JSON.parse(raw);
    if (!validate(parsed)) throw new Error("Unreadable saved entries.");
    return { ...defaults, ...parsed };
  }, [key, defaults, validate]);
  const load = useCallback(() => {
    try { return read(); } catch { return null; }
  }, [read]);
  const [state, setState] = useState<T | null>(load);
  const refresh = useCallback(() => setState(load()), [load]);
  useEffect(() => {
    refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key, refresh]);
  function update(fn: (previous: T) => T) {
    try {
      if (restorePending()) throw new Error("Restore in progress");
      const next = fn(read());
      localStorage.setItem(key, JSON.stringify(next));
      setState(next);
      return true;
    } catch {
      toast.error("Could not save this change on this device.");
      return false;
    }
  }
  return [state, update, refresh] as const;
}
