import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Pause, ShieldAlert, Swords, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseTarget } from "@/lib/leveluplife/engine/xp";
import {
  bossById,
  buildBossEncounterPlan,
  combatEffectForExercise,
  damageForBossStep,
  type BossAnimationState,
  type BossId,
  type PlayerAttackEffectKind,
} from "@/lib/leveluplife/hunterBoss";
import { useApp } from "@/lib/leveluplife/store";
import type { SetPerformance } from "@/lib/leveluplife/types";
import { DEFAULT_VOICE_COACH_PREFS } from "@/lib/leveluplife/visionVoiceCoach";
import { HunterInstructorToggle } from "./HunterExerciseDemo";
import { HunterExerciseStage, HunterRestScreen } from "./HunterWorkoutScreens";
import { HunterBossArena } from "./StoneGolemArena";
import { markWorkoutCompleteForSpeech, useVoiceCoachSession } from "./VoiceCoachControls";

const BLOCK_LABEL = { warmup: "Warm-up", main: "Main fight", cooldown: "Recovery" } as const;

function phaseAt(session: { warmup: unknown[]; main: unknown[] }, index: number) {
  if (index < session.warmup.length) return "warmup" as const;
  if (index < session.warmup.length + session.main.length) return "main" as const;
  return "cooldown" as const;
}

const EXP_LABEL: Record<string, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export function HunterBossScreens({ bossId = "stone_golem" }: { bossId?: BossId }) {
  const nav = useNavigate();
  const {
    state,
    setHunterInstructor,
    setVoiceCoach,
    startBossBattle,
    pauseBossBattle,
    resumeBossBattle,
    abandonBossBattle,
    bumpBossSet,
    completeBossMove,
    skipBossMove,
    enterBossRest,
    exitBossRest,
    finishBossBattle,
  } = useApp();

  const boss = bossById(bossId) ?? bossById("stone_golem")!;
  const instructor = state.hunterInstructor ?? "human";
  const voicePrefs = state.voiceCoach ?? DEFAULT_VOICE_COACH_PREFS;
  const activeSession = state.bossSession?.bossBattle.bossId === boss.id
    ? state.bossSession
    : state.pausedBossSessions?.[boss.id] ?? null;
  const record = state.hunterBoss?.battles[boss.id];
  const defeatedCount = state.hunterBoss?.defeatedCounts[boss.id] ?? 0;

  const previewPlan = useMemo(
    () => buildBossEncounterPlan(boss.id, state),
    [boss.id, state.profile?.level, state.profile?.equipment, state.adaptiveBoost],
  );

  const [animState, setAnimState] = useState<BossAnimationState>("idle");
  const [effectKind, setEffectKind] = useState<PlayerAttackEffectKind | undefined>();
  const [strikeSeq, setStrikeSeq] = useState(0);
  const [feedbackText, setFeedbackText] = useState<string | null>(null);
  const animTimerRef = useRef<number | null>(null);
  const restWindupTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
    if (restWindupTimerRef.current !== null) {
      window.clearTimeout(restWindupTimerRef.current);
      restWindupTimerRef.current = null;
    }
  };

  const sessionForMoves = activeSession?.session ?? previewPlan.session;
  const allMoves = useMemo(
    () => [...sessionForMoves.warmup, ...sessionForMoves.main, ...sessionForMoves.cooldown],
    [sessionForMoves],
  );
  const currentCursor = activeSession?.cursor ?? 0;
  const currentMove = allMoves[currentCursor];

  const voiceController = useVoiceCoachSession(
    voicePrefs,
    state.profile?.motivation ?? "hunter",
    activeSession && record?.status === "active"
      ? `${activeSession.bossBattle.battleId}:${currentCursor}:${activeSession.inRest ? "rest" : "work"}`
      : "boss-idle",
  );

  useEffect(() => clearTimers, []);

  useEffect(() => {
    if (!activeSession || !record) {
      setAnimState("idle");
      return;
    }
    if (record.currentHp === 0 || record.status === "completed") {
      setAnimState("defeat");
    } else if (activeSession.inRest && animState === "idle") {
      setAnimState("prep");
    }
  }, [activeSession?.inRest, record?.currentHp, record?.status, activeSession, record, animState]);

  const triggerAnimationWindow = (
    nextState: BossAnimationState,
    text: string | null,
    effect?: PlayerAttackEffectKind,
    holdState: BossAnimationState = "idle",
  ) => {
    clearTimers();
    setAnimState(nextState);
    if (effect) {
      setEffectKind(effect);
      setStrikeSeq(prev => prev + 1);
    }
    setFeedbackText(text);
    animTimerRef.current = window.setTimeout(() => {
      animTimerRef.current = null;
      setAnimState(holdState);
      setFeedbackText(null);
    }, 1150);
  };

  const confirmAbandon = () => {
    if (window.confirm(`Abandon battle against ${boss.name}? No XP, streaks, coins, or titles will be penalized.`)) {
      clearTimers();
      voiceController.stopAll();
      abandonBossBattle(boss.id);
      void nav({ to: "/progress", search: { view: "bosses" } });
    }
  };

  // Victory / Completed state while session is open and HP === 0
  if (activeSession && record && record.battleId === activeSession.bossBattle.battleId && record.status === "completed") {
    return (
      <div className="space-y-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => nav({ to: "/progress", search: { view: "bosses" } })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Bosses
          </button>
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-500">Victory</span>
        </header>

        <HunterBossArena
          bossId={boss.id}
          bossName={boss.name}
          tierLabel={boss.tierLabel}
          currentHp={0}
          maxHp={record.maxHp}
          completedSets={record.completedSets}
          totalSets={record.totalSets}
          animState="defeat"
          feedbackText={`${boss.name} defeated!`}
        />

        <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <Trophy size={22} className="text-amber-500 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-xl font-bold tracking-tight">{boss.name} Defeated</h1>
              <p className="text-xs text-muted-foreground">
                {record.completedSets} / {record.totalSets} sets cleared · {EXP_LABEL[record.experience]} plan
              </p>
            </div>
          </div>
          <p className="rounded-xl bg-secondary/70 p-3 text-xs leading-relaxed text-muted-foreground">
            Prototype Boss Encounter complete. Finishing logs this session into your workout history and ordinary workout XP (shared 160 XP daily limit) with no bonus XP, coins, or chests.
          </p>
          <Button
            type="button"
            className="min-h-12 w-full rounded-full font-semibold"
            onClick={() => {
              if (activeSession.activityId) markWorkoutCompleteForSpeech(activeSession.activityId);
              finishBossBattle();
              void nav({ to: "/workout/summary" });
            }}
          >
            Complete &amp; log workout
          </Button>
        </div>
      </div>
    );
  }

  // Briefing / Paused screen when no live session, paused session, or stashed paused battle
  if (!activeSession || !record || record.battleId !== activeSession.bossBattle.battleId ||
      record.status === "paused" || state.bossSession?.bossBattle.bossId !== boss.id) {
    const isPaused = Boolean(
      activeSession && record && record.battleId === activeSession.bossBattle.battleId && record.status === "paused",
    );
    const displayHp = isPaused && record ? record.currentHp : previewPlan.maxHp;
    const displayMaxHp = isPaused && record ? record.maxHp : previewPlan.maxHp;
    const displaySets = isPaused && record ? record.completedSets : 0;
    const displayTotalSets = isPaused && record ? record.totalSets : previewPlan.totalSets;
    const displayMoves = isPaused
      ? allMoves
      : [...previewPlan.session.warmup, ...previewPlan.session.main, ...previewPlan.session.cooldown];
    const displayExperience = isPaused && record ? record.experience : previewPlan.experience;

    return (
      <div className="space-y-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => nav({ to: "/progress", search: { view: "bosses" } })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Bosses
          </button>
          <HunterInstructorToggle value={instructor} onChange={setHunterInstructor} />
        </header>

        <HunterBossArena
          bossId={boss.id}
          bossName={boss.name}
          tierLabel={boss.tierLabel}
          currentHp={displayHp}
          maxHp={displayMaxHp}
          completedSets={displaySets}
          totalSets={displayTotalSets}
          animState="idle"
          paused={isPaused}
        />

        <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold tracking-tight">{boss.name}</h1>
              <p className="text-xs text-muted-foreground">{boss.subtitle} · {boss.environmentLabel}</p>
            </div>
            {defeatedCount > 0 && (
              <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                Defeated ×{defeatedCount}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{boss.description}</p>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-secondary p-2.5">
              <p className="text-muted-foreground">Experience</p>
              <p className="mt-0.5 font-semibold">{EXP_LABEL[displayExperience]}</p>
            </div>
            <div className="rounded-xl bg-secondary p-2.5">
              <p className="text-muted-foreground">Duration</p>
              <p className="mt-0.5 font-semibold">~{previewPlan.session.durationMin} min</p>
            </div>
            <div className="rounded-xl bg-secondary p-2.5">
              <p className="text-muted-foreground">Battle HP</p>
              <p className="mt-0.5 font-semibold">{displayHp} HP</p>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Personalized moves</p>
            <ul className="mt-2 divide-y divide-border text-sm">
              {displayMoves.map((move, i) => (
                <li key={`${move.id}-${i}`} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="font-medium">{move.name}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{move.reps}</span>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-muted-foreground">
            Completing every exercise defeats {boss.name}. Camera Vision and Voice Coach are optional and off until turned on.
          </p>
          <div className="space-y-2 pt-1">
            <Button
              type="button"
              className="min-h-12 w-full rounded-full font-semibold"
              onClick={() => {
                if (isPaused) resumeBossBattle(boss.id);
                else startBossBattle(boss.id);
              }}
            >
              <Swords size={16} aria-hidden="true" className="mr-1.5" />
              {isPaused ? "Resume battle" : "Enter battle"}
            </Button>
            {isPaused && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full rounded-full text-xs text-muted-foreground"
                onClick={confirmAbandon}
              >
                <ShieldAlert size={14} aria-hidden="true" className="mr-1" /> Abandon battle (no penalty)
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Active live combat session
  const move = allMoves[activeSession.cursor] ?? allMoves[0];
  const isLast = activeSession.cursor >= allMoves.length - 1;
  const block = BLOCK_LABEL[phaseAt(activeSession.session, activeSession.cursor)];
  const nextMove = allMoves[activeSession.cursor + 1];
  const effect = combatEffectForExercise(move.id, move.pattern, boss.id);
  const parsed = parseTarget(move.reps);
  const moveSets = parsed.kind === "reps" ? Math.max(1, parsed.sets) : Math.max(1, parsed.sets ?? 1);
  const stepDmg = damageForBossStep(
    boss.id,
    activeSession.experience,
    activeSession.cursor,
    activeSession.currentSet,
    allMoves.length,
    moveSets,
  );

  const handleSetHit = (performance?: SetPerformance) => {
    const willDefeat = record.currentHp - stepDmg <= 0;
    bumpBossSet(performance);
    triggerAnimationWindow(
      willDefeat ? "defeat" : (effect.heavy ? "stagger" : "hit"),
      `-${stepDmg} HP · ${effect.label}`,
      effect.kind,
      willDefeat ? "defeat" : "idle",
    );
  };

  const handleMoveComplete = (performance?: SetPerformance) => {
    const willDefeat = record.currentHp - stepDmg <= 0;
    completeBossMove(performance);
    triggerAnimationWindow(
      willDefeat ? "defeat" : (effect.heavy ? "stagger" : "hit"),
      `-${stepDmg} HP · ${effect.label}`,
      effect.kind,
      willDefeat ? "defeat" : (nextMove && move.rest > 0 && !willDefeat ? "prep" : "idle"),
    );
    if (!isLast && nextMove && !willDefeat) {
      if (move.rest > 0) {
        enterBossRest();
        restWindupTimerRef.current = window.setTimeout(() => {
          restWindupTimerRef.current = null;
          if (boss.id === "shadow_wolf") {
            triggerAnimationWindow("lunge", `${boss.name} lunges forward! Recover cleanly`, undefined, "attack");
            restWindupTimerRef.current = window.setTimeout(() => {
              restWindupTimerRef.current = null;
              triggerAnimationWindow("attack", `${boss.name} claw slash! Hold form next set`, undefined, "prep");
            }, 950);
          } else {
            triggerAnimationWindow("attack", `${boss.name} winds up! Recover cleanly`, undefined, "prep");
          }
        }, 1200);
      } else {
        enterBossRest();
        exitBossRest();
      }
    }
  };

  const handleSkipMove = () => {
    skipBossMove();
    if (!isLast && nextMove) {
      enterBossRest();
      exitBossRest();
    } else {
      voiceController.stopAll();
      finishBossBattle();
      void nav({ to: "/workout/summary" });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            clearTimers();
            voiceController.stopAll();
            pauseBossBattle();
            void nav({ to: "/progress", search: { view: "bosses" } });
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Pause size={14} aria-hidden="true" /> Pause
        </button>
        <HunterInstructorToggle value={instructor} onChange={setHunterInstructor} />
      </div>

      <HunterBossArena
        bossId={boss.id}
        bossName={boss.name}
        tierLabel={boss.tierLabel}
        currentHp={record.currentHp}
        maxHp={record.maxHp}
        completedSets={record.completedSets}
        totalSets={record.totalSets}
        animState={animState}
        effectKind={effectKind}
        strikeSeq={strikeSeq}
        feedbackText={feedbackText}
      />

      {activeSession.inRest && nextMove ? (
        <HunterRestScreen
          restSec={Math.max(1, move.rest || 30)}
          nextMove={nextMove}
          voicePrefs={voicePrefs}
          onVoicePrefsChange={setVoiceCoach}
          voiceController={voiceController}
          onDone={() => {
            clearTimers();
            setAnimState("idle");
            exitBossRest();
          }}
        />
      ) : (
        <HunterExerciseStage
          move={move}
          block={block}
          currentSet={activeSession.currentSet}
          instructor={instructor}
          isLast={isLast}
          voicePrefs={voicePrefs}
          onVoicePrefsChange={setVoiceCoach}
          voiceController={voiceController}
          onVisionRepDetected={(reps) => {
            triggerAnimationWindow(
              effect.heavy ? "stagger" : "hit",
              `${effect.label} (rep ${reps} · confirm set below)`,
              effect.kind,
              "idle",
            );
          }}
          skipLabel={isLast ? "Skip exercise & finish early (no bonus)" : "Skip exercise (0 boss dmg)"}
          onLogSet={handleSetHit}
          onCompleteMove={handleMoveComplete}
          onSkip={handleSkipMove}
        />
      )}

      <div className="text-center pb-2">
        <button
          type="button"
          onClick={confirmAbandon}
          className="min-h-11 px-3 text-xs text-muted-foreground underline-offset-4 hover:underline"
        >
          Abandon battle (no penalty)
        </button>
      </div>
    </div>
  );
}
