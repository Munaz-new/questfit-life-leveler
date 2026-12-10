import { UNCERTAIN_WORKOUT_XP } from "@/lib/leveluplife/hunterXp";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useEffect } from "react";
import { useApp } from "@/lib/leveluplife/store";
import { readStudioWorkouts, studioStorageKey } from "@/lib/leveluplife/studioProgression";

export const Route = createFileRoute("/_authenticated/gym-studio")({
  component: GymStudio,
  head: () => ({ meta: [{ title: "Gym studio — QuestFit" }] }),
});

function GymStudio() {
  const { user } = Route.useRouteContext();
  const profile = user?.id ?? "guest";
  const { syncStudioWorkouts, workoutXpUncertain } = useApp();
  useEffect(() => {
    const key = studioStorageKey(profile);
    function sync(raw: string | null) {
      const workouts = readStudioWorkouts(raw, profile);
      if (workouts.length) syncStudioWorkouts(workouts);
    }
    function onStorage(event: StorageEvent) {
      if (event.key === key && event.storageArea === window.localStorage) sync(event.newValue);
    }
    window.addEventListener("storage", onStorage);
    try {
      sync(localStorage.getItem(key));
    } catch {
      // Storage can be unavailable in restricted browsing contexts.
    }
    return () => window.removeEventListener("storage", onStorage);
  }, [profile, syncStudioWorkouts]);
  return (
    <main className="flex h-dvh flex-col bg-background">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <Link to="/home" className="flex items-center gap-2">
          <ArrowLeft size={18} /> QuestFit
        </Link>
        <small>Based on GymMane by InlitX · Saved on this device</small>
      </header>
      {workoutXpUncertain && (
        <p className="px-4 pb-3 text-sm text-muted-foreground">{UNCERTAIN_WORKOUT_XP}</p>
      )}
      <iframe
        title="GymMane training studio"
        className="min-h-0 w-full flex-1 border-0"
        src={`/gym-client/index.html?profile=${encodeURIComponent(profile)}`}
      />
    </main>
  );
}
