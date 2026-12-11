import { createFileRoute, Navigate, useSearch } from "@tanstack/react-router";
import { HunterBossScreens } from "@/components/leveluplife/hunter/HunterBossScreens";
import { MobileFrame } from "@/components/leveluplife/Shell";
import type { BossId } from "@/lib/leveluplife/hunterBoss";
import { useApp } from "@/lib/leveluplife/store";

export const Route = createFileRoute("/_authenticated/hunter-boss")({
  head: () => ({ meta: [{ title: "Hunter Boss Battles — QuestFit" }] }),
  validateSearch: (search: Record<string, unknown>): { boss?: BossId } => ({
    boss: search.boss === "shadow_wolf" ? "shadow_wolf" : search.boss === "stone_golem" ? "stone_golem" : undefined,
  }),
  component: HunterBossRoute,
});

function HunterBossRoute() {
  const { state, hydrated } = useApp();
  const search = useSearch({ from: "/_authenticated/hunter-boss" });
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
      <HunterBossScreens bossId={search.boss ?? "stone_golem"} />
    </MobileFrame>
  );
}
