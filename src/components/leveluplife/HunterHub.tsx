import { Link } from "@tanstack/react-router";
import { ChevronLeft, Lock, Swords } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import stoneGolemIdlePoseUrl from "@/assets/hunter-boss/stone-golem/idle-pose.webp";
import shadowWolfIdlePoseUrl from "@/assets/hunter-boss/shadow-wolf/idle-pose.webp";
import { BOSS_CATALOG, buildBossEncounterPlan, type BossId } from "@/lib/leveluplife/hunterBoss";
import { hunterTitleProgress } from "@/lib/leveluplife/hunterTitles";
import { useApp } from "@/lib/leveluplife/store";
import { readStudioWorkouts, studioStorageKey } from "@/lib/leveluplife/studioProgression";
import { describeGateAvailability, gateObjectives, visibleGateOffer } from "@/lib/leveluplife/hunterGate";
import { GateWorkoutPanel, HunterGateCard } from "./HunterGateCard";
import { HunterInventoryView, InventorySaveFeedback } from "./HunterInventoryView";
import { HunterStoreView } from "./HunterStoreView";
import { MobileFrame } from "./Shell";

const views = [
  { id: "gate", label: "Gate" },
  { id: "bosses", label: "Bosses" },
  { id: "inventory", label: "Inventory" },
  { id: "store", label: "Store" },
  { id: "titles", label: "Titles" },
] as const;
export type HunterHubView = (typeof views)[number]["id"];
export const isHunterHubView = (value: unknown): value is HunterHubView => views.some(view => view.id === value);

export function HunterHub({ view, scope }: { view: HunterHubView; scope: string }) {
  return (
    <MobileFrame withNav>
      <header className="mb-4">
        <Link to="/progress" search={{}} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          <ChevronLeft size={18} aria-hidden="true" /> Progress
        </Link>
        <h2 className="text-sm font-semibold text-muted-foreground">Hunter Hub</h2>
        <nav aria-label="Hunter Hub" className="mt-2 grid grid-cols-5 gap-1 rounded-xl bg-secondary p-1 text-secondary-foreground">
          {views.map(tab => <Link key={tab.id} to="/progress" search={{ view: tab.id }}
            aria-current={tab.id === view ? "page" : undefined}
            className={`grid min-h-11 place-items-center rounded-lg px-1 text-center text-[11px] font-semibold focus-visible:outline-2 focus-visible:outline-ring sm:text-xs ${tab.id === view ? "bg-card text-card-foreground" : ""}`}>
            {tab.label}
          </Link>)}
        </nav>
      </header>
      {view === "bosses" ? <HunterBossesView /> : view === "inventory" ? <HunterInventoryView /> :
        view === "store" ? <HunterStoreView /> : view === "titles" ? <HunterTitlesView /> : <HunterGateView scope={scope} />}
    </MobileFrame>
  );
}

function HunterGateView({ scope }: { scope: string }) {
  const { state, savedGate, gateNow, setGateOffers, gateSaved } = useApp();
  const studio = useMemo(() => {
    try { return readStudioWorkouts(localStorage.getItem(studioStorageKey(scope)), scope); } catch { return []; }
  }, [scope, state.workoutHistory, gateNow]);
  const visible = visibleGateOffer(savedGate, gateNow, state.hunterSession ?? state.activeSession);
  const recent = savedGate?.weeks.flatMap(week => week.offers).filter(offer =>
    offer.status === "completed" || offer.status === "declined" || offer.status === "abandoned" || offer.status === "expired").reverse();
  const statusNote: Record<string, string> = {
    completed: "Completed · Rewards granted",
    declined: "Declined · No penalty",
    abandoned: "Abandoned by choice · No penalty",
    expired: "Expired · Window ended, no penalty",
  };
  return (
    <section aria-labelledby="hunter-gate-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 id="hunter-gate-heading" className="text-2xl font-bold tracking-tight">Hunter’s Gate</h1>
        <Link
          to="/hunter-workout"
          search={{ screen: "browse" }}
          className="inline-flex min-h-11 items-center rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          Browse exercises
        </Link>
      </div>
      <label className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-secondary p-3 text-sm text-secondary-foreground">
        Show special quest offers
        <input type="checkbox" className="size-5 accent-primary" checked={savedGate?.enabled ?? true} disabled={!savedGate || !gateSaved}
          onChange={event => setGateOffers(event.target.checked)} />
      </label>
      {visible && savedGate ? (
        visible.status === "accepted"
          ? <GateWorkoutPanel gate={savedGate} offer={visible} studio={studio} prioritized />
          : <HunterGateCard studio={studio} />
      ) : (
        <p className="rounded-xl border border-border bg-card p-3.5 text-sm leading-relaxed text-muted-foreground">
          {describeGateAvailability(savedGate, gateNow)}
        </p>
      )}
      {recent && recent.length > 0 && <section aria-label="Recent special quests">
        <h2 className="font-semibold">Recent quests</h2>
        <ul className="divide-y divide-border text-sm">{recent.map(offer => {
          const stageCount = gateObjectives(offer).length;
          return (
            <li key={offer.id} className="flex items-center justify-between gap-2 py-2">
              <div>
                <span className="font-medium">{offer.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {offer.category === "legendary" ? "Legendary" : "S-Rank"} · {offer.stages.length}/{stageCount} stages
                </span>
              </div>
              <span className="text-right text-xs text-muted-foreground">{statusNote[offer.status] ?? offer.status}</span>
            </li>
          );
        })}</ul>
      </section>}
    </section>
  );
}

const titleDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function HunterTitlesView() {
  const { savedHunterXpRewards, savedHunterTitles, titlesSaved, equipHunterTitle } = useApp();
  const titles = hunterTitleProgress({ hunterXpRewards: savedHunterXpRewards, hunterTitles: savedHunterTitles });
  return (
    <section aria-labelledby="hunter-titles-heading" className="space-y-3">
      <h1 id="hunter-titles-heading" className="text-2xl font-bold tracking-tight">Hunter Titles</h1>
      <p className="text-sm text-muted-foreground">Earn profile titles by completing Hunter’s Gate quests. Your Hunter Rank follows your player level.</p>
      <InventorySaveFeedback />
      <ul className="divide-y divide-border">{titles.map(title => {
        const unlocked = title.unlockedAt !== undefined;
        const equipped = savedHunterTitles?.equipped === title.id;
        const category = title.category === "all" ? "special quest" : title.category === "s" ? "S-Rank quest" : "Legendary quest";
        return <li key={title.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <div>
            <h2 className="text-sm font-semibold">{title.name}</h2>
            <p className="text-xs text-muted-foreground">{Math.min(title.progress, title.count)} / {title.count} {category}{title.count === 1 ? "" : "s"}</p>
            {title.unlockedAt !== undefined && <p className="text-xs text-muted-foreground">
              {equipped ? "Equipped" : "Unlocked"} · {titleDate.format(title.unlockedAt)}
            </p>}
          </div>
          {unlocked && <Button type="button" variant="outline" className="min-h-11"
            aria-label={`${equipped ? "Unequip" : "Equip"} ${title.name}`}
            disabled={!titlesSaved} onClick={() => equipHunterTitle(title.id)}>{equipped ? "Unequip" : "Equip"}</Button>}
        </li>;
      })}</ul>
    </section>
  );
}

const BOSS_THUMBS: Partial<Record<BossId, string>> = {
  stone_golem: stoneGolemIdlePoseUrl,
  shadow_wolf: shadowWolfIdlePoseUrl,
};

function HunterBossesView() {
  const { state } = useApp();
  const bossPlans = useMemo(
    () => ({
      stone_golem: buildBossEncounterPlan("stone_golem", state),
      shadow_wolf: buildBossEncounterPlan("shadow_wolf", state),
    }),
    [state.profile?.level, state.profile?.equipment, state.adaptiveBoost],
  );
  const progress = state.hunterBoss;
  const playableBosses = BOSS_CATALOG.filter(b => b.playable);
  const roadmapBosses = BOSS_CATALOG.filter(b => !b.playable);

  return (
    <section aria-labelledby="hunter-bosses-heading" className="space-y-4">
      <div>
        <h1 id="hunter-bosses-heading" className="text-2xl font-bold tracking-tight">Boss Battles</h1>
        <p className="text-sm text-muted-foreground">
          Challenge Hunter bosses anytime with a personalized workout — independent of S-Rank and Legendary quest timing.
        </p>
      </div>

      <div className="space-y-3">
        {playableBosses.map(boss => {
          const plan = boss.id === "shadow_wolf" ? bossPlans.shadow_wolf : bossPlans.stone_golem;
          const rec = progress?.battles[boss.id];
          const savedSession = state.bossSession?.bossBattle.bossId === boss.id
            ? state.bossSession
            : state.pausedBossSessions?.[boss.id];
          const defeatedCount = progress?.defeatedCounts[boss.id] ?? 0;
          const isOngoing = Boolean(
            savedSession &&
            rec && rec.battleId === savedSession.bossBattle.battleId &&
            (rec.status === "active" || rec.status === "paused"),
          );
          const hp = isOngoing && rec ? rec.currentHp : plan.maxHp;
          const maxHp = isOngoing && rec ? rec.maxHp : plan.maxHp;
          const pct = maxHp > 0 ? Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100))) : 0;
          const actionLabel = isOngoing
            ? (rec?.status === "paused" ? "Resume battle" : "Continue battle")
            : "Enter battle";
          const isWolf = boss.id === "shadow_wolf";
          const badgeCls = isWolf
            ? "bg-purple-500/25 text-purple-200 ring-purple-400/45"
            : "bg-amber-500/20 text-amber-200 ring-amber-400/35";
          const hpTextCls = isWolf ? "text-purple-200" : "text-amber-200";
          const hpBarCls = isWolf ? "bg-purple-500" : "bg-amber-400";

          return (
            <article key={boss.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              <div className="flex items-center gap-3.5 bg-slate-950 p-3.5 text-white">
                <img
                  src={BOSS_THUMBS[boss.id] ?? stoneGolemIdlePoseUrl}
                  alt={boss.name}
                  className="size-20 shrink-0 rounded-xl bg-slate-900/90 object-contain p-1 ring-1 ring-white/10"
                  draggable={false}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold tracking-tight text-white">{boss.name}</h2>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ring-1 ${badgeCls}`}>
                      {boss.tierLabel}
                    </span>
                  </div>
                  <p className="text-xs text-white/75">{boss.subtitle} · {plan.session.durationMin} min trial</p>
                  <div className="pt-1">
                    <div className={`flex items-center justify-between text-[11px] ${hpTextCls}`}>
                      <span>{isOngoing ? (rec?.status === "paused" ? "Paused battle" : "Active battle") : "Ready"}</span>
                      <span className="tabular-nums">{hp} / {maxHp} HP</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div className={`h-full rounded-full ${hpBarCls}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
              </div>
              <div className="space-y-3 p-3.5">
                <p className="text-xs leading-relaxed text-muted-foreground">{boss.description}</p>
                {defeatedCount > 0 && (
                  <p className="text-xs font-semibold text-foreground">Cleared {defeatedCount} time{defeatedCount === 1 ? "" : "s"}</p>
                )}
                <Link
                  to="/hunter-boss"
                  search={{ boss: boss.id }}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Swords size={16} aria-hidden="true" /> {actionLabel}
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      <section aria-label="Upcoming bosses" className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Upcoming roadmap bosses</h2>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-3.5">
          {roadmapBosses.map(boss => (
            <li key={boss.id} className="flex items-center justify-between gap-3 py-3 opacity-80">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">{boss.name}</p>
                <p className="text-xs text-muted-foreground">{boss.tierLabel} · {boss.environmentLabel}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                <Lock size={12} aria-hidden="true" /> Coming soon
              </span>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
