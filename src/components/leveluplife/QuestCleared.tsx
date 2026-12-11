import { Link } from "@tanstack/react-router";
import { Award, Check, ChevronRight, Crown, Swords } from "lucide-react";
import { InventoryLink } from "./HunterInventoryView";
import { Button } from "@/components/ui/button";
import { gateObjectives } from "@/lib/leveluplife/hunterGate";
import { gateCompletionPromotions } from "@/lib/leveluplife/hunterGateRewards";
import { chestNames, coinBalance, inventoryRewardIds } from "@/lib/leveluplife/hunterInventory";
import { hunterProgress } from "@/lib/leveluplife/hunterRanks";
import { hunterTitleProgress } from "@/lib/leveluplife/hunterTitles";
import type { SpecialQuestXp } from "@/lib/leveluplife/hunterXp";
import type { AppState } from "@/lib/leveluplife/types";

export function QuestCleared({ award, state, workoutXp, xpForNextLevel, onReturn }: {
  award: SpecialQuestXp;
  state: AppState;
  workoutXp: number | undefined;
  xpForNextLevel?: number;
  onReturn: () => void;
}) {
  const legendary = award.category === "legendary";
  const Icon = legendary ? Crown : Swords;
  const breakdown = state.progressionRewards?.[award.id];
  const inventoryIds = inventoryRewardIds(award.id);
  const coins = state.hunterInventory?.coinTransactions[inventoryIds.coinId];
  const chest = state.hunterInventory?.chests[inventoryIds.chestId];
  const promotions = gateCompletionPromotions(state, award);
  const ordinaryXp = workoutXp ?? 0;
  const totalXp = ordinaryXp + award.amount;
  const earnedMs = Date.parse(award.earnedAt);
  const unlockedTitles = hunterTitleProgress(state).filter(title => title.unlockedAt === earnedMs);
  const balance = coinBalance(state.hunterInventory);

  return (
    <section
      aria-labelledby="quest-cleared-title"
      data-rank={award.category}
      className="hunter-gate-scope space-y-4"
    >
      <header className="hunter-gate-badge rounded-2xl p-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200">
        <Icon size={26} className="mb-3" aria-hidden="true" />
        <p className="text-sm font-semibold">{legendary ? "Legendary quest" : "S-Rank quest"}</p>
        <h1 id="quest-cleared-title" className="mt-1 text-3xl font-bold tracking-tight">Quest Cleared</h1>
        <p className="mt-1 text-lg font-medium">{award.label}</p>
      </header>
      <ol className="divide-y divide-border rounded-xl bg-secondary px-3 text-sm text-secondary-foreground">
        {gateObjectives(award).map(objective => (
          <li key={objective.kind} className="flex items-center gap-2 py-2">
            <Check size={16} aria-hidden="true" />
            {objective.name}
            <span className="sr-only"> complete</span>
          </li>
        ))}
      </ol>
      <div className="rounded-xl border border-border p-3 space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">+{totalXp} Total XP earned</h2>
          <span className="text-xs text-muted-foreground">Separate from 160 XP daily cap</span>
        </div>
        <dl className="grid gap-1 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Ordinary workout XP</dt>
            <dd className="font-medium">+{ordinaryXp} XP</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Bonus Hunter XP</dt>
            <dd className="font-semibold">+{award.amount} XP</dd>
          </div>
          {Object.entries(breakdown?.points ?? {}).map(([name, amount]) => (
            <div key={name} className="flex justify-between gap-2">
              <dt className="capitalize">{name}</dt>
              <dd>+{amount} Attribute Points</dd>
            </div>
          ))}
          {Object.entries(breakdown?.skillXp ?? {}).map(([id, amount]) => {
            const skill = state.skills.find(item => item.id === id);
            return (
              <div key={id} className="flex justify-between gap-2">
                <dt>{skill?.name ?? id}{skill ? ` (Lv. ${skill.level})` : ""}</dt>
                <dd>+{amount} Skill XP</dd>
              </div>
            );
          })}
        </dl>
      </div>
      {(coins || chest) && (
        <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
          {coins && (
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold">+{coins.amount} Hunter Coins</p>
              <span className="text-xs text-muted-foreground">Balance: {balance}</span>
            </div>
          )}
          {chest && <p>{chestNames[chest.tier]} added to Inventory</p>}
          <InventoryLink />
        </div>
      )}
      {unlockedTitles.length > 0 && (
        <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
          <div className="flex items-center gap-2 font-semibold">
            <Award size={16} aria-hidden="true" />
            <span>{unlockedTitles.length === 1 ? "Title unlocked" : "Titles unlocked"}</span>
          </div>
          <ul className="space-y-1">
            {unlockedTitles.map(title => (
              <li key={title.id} className="font-medium">{title.name}</li>
            ))}
          </ul>
          <Link
            to="/progress"
            search={{ view: "titles" }}
            className="flex min-h-11 items-center justify-between rounded-xl border border-border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span>Hunter Titles</span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </div>
      )}
      <div className="rounded-xl bg-secondary p-3 text-sm text-secondary-foreground space-y-1">
        <p>
          Player level {award.levelBefore === award.levelAfter ? award.levelAfter : `${award.levelBefore} → ${award.levelAfter}`}
          {xpForNextLevel ? ` · ${state.xp} / ${xpForNextLevel} XP` : ""}
        </p>
        <p>Hunter Rank {hunterProgress(award.levelAfter).rank}</p>
        {promotions.map(record => (
          <p key={record.id} className="font-semibold">Promoted from Rank {record.from} to Rank {record.to}</p>
        ))}
      </div>
      <Button className="hunter-gate-cta min-h-11 w-full rounded-full font-semibold" onClick={onReturn}>Return to Home</Button>
    </section>
  );
}
