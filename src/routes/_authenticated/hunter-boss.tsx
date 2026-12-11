import { createFileRoute, Navigate } from "@tanstack/react-router";
import { HunterBossScreens } from "@/components/leveluplife/hunter/HunterBossScreens";
import { MobileFrame } from "@/components/leveluplife/Shell";
import { useApp } from "@/lib/leveluplife/store";

export const Route = createFileRoute("/_authenticated/hunter-boss")({
  head: () => ({ meta: [{ title: "Hunter Boss Battles — QuestFit" }] }),
  component: HunterBossRoute,
});

function HunterBossRoute() {
  const { state, hydrated } = useApp();
  if (!hydrated) {
    return (
      <MobileFrame>
        <p className="p-4 text-sm text-muted-foreground">Loading battle…</p>
      </MobileFrame>
    );
  }
  if (!state.onboarded) return <Navigate to="/auth" replace />;

  return (
    <MobileFrame>
      <HunterBossScreens bossId="stone_golem" />
    </MobileFrame>
  );
}
