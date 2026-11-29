import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/_authenticated/gym-studio")({
  component: GymStudio,
  head: () => ({ meta: [{ title: "Gym studio — QuestFit" }] }),
});

function GymStudio() {
  const { user } = Route.useRouteContext();
  return <main className="flex h-dvh flex-col bg-background">
    <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <Link to="/home" className="flex items-center gap-2"><ArrowLeft size={18} /> QuestFit</Link>
      <small>Based on GymMane by InlitX · Saved on this device</small>
    </header>
    <iframe title="GymMane training studio" className="min-h-0 w-full flex-1 border-0" src={`/gym-client/index.html?profile=${encodeURIComponent(user?.id ?? "guest")}`} />
  </main>;
}
