import { useLocation } from "@tanstack/react-router";
import { clearedGateForWorkout } from "@/lib/leveluplife/hunterGateRewards";
import { HunterRankEmblem } from "./HunterRankEmblem";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useApp } from "@/lib/leveluplife/store";
import { modeFor } from "@/lib/leveluplife/modes";

export function HunterPromotionCelebration() {
  const { hydrated, state, acknowledgeHunterPromotion } = useApp();
  const pathname = useLocation({ select: location => location.pathname });
  const path = pathname.replace(/\/$/, "");
  const finishingQuest = path === "/workout/summary" ||
    (path === "/workout/play" && !state.activeSession) ||
    (path === "/hunter-workout" && !state.hunterSession);
  const showingQuestClear = finishingQuest && Boolean(clearedGateForWorkout(state, state.lastSummary?.activityId));
  const promotion = !showingQuestClear && hydrated && state.onboarded && modeFor(state.profile).id === "hunter"
    ? state.hunterPromotions?.find(record => !record.celebratedAt)
    : undefined;

  return (
    <Dialog open={Boolean(promotion)} onOpenChange={open => {
      if (!open && promotion) acknowledgeHunterPromotion(promotion.id);
    }}>
      {promotion && <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl border-border bg-card p-6 text-center text-card-foreground shadow-xl motion-reduce:animate-none">
        <div className="mx-auto motion-safe:animate-in motion-safe:zoom-in-90 motion-safe:duration-500">
          <HunterRankEmblem rank={promotion.to} size={88} />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Hunter promotion</p>
          <DialogTitle className="mt-2 text-2xl">Rank {promotion.to} unlocked</DialogTitle>
          <DialogDescription className="mt-2">Rank {promotion.from} → Rank {promotion.to} · Player level {promotion.level}</DialogDescription>
          <p className="mt-3 text-sm text-foreground">Congratulations. Your recorded XP earned this promotion.</p>
        </div>
        <button type="button" onClick={() => acknowledgeHunterPromotion(promotion.id)} className="mt-2 min-h-11 rounded-xl bg-[var(--action-primary,var(--primary))] px-4 font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Continue</button>
      </DialogContent>}
    </Dialog>
  );
}
