import { useEffect, useState } from "react";
import stoneBgUrl from "@/assets/hunter-boss/stone-golem/arena-bg.webp";
import stoneAttackUrl from "@/assets/hunter-boss/stone-golem/attack.webp";
import stoneDefeatPoseUrl from "@/assets/hunter-boss/stone-golem/defeat-pose.webp";
import stoneDefeatUrl from "@/assets/hunter-boss/stone-golem/defeat.webp";
import stoneHitUrl from "@/assets/hunter-boss/stone-golem/hit.webp";
import stoneIdlePoseUrl from "@/assets/hunter-boss/stone-golem/idle-pose.webp";
import stoneIdleUrl from "@/assets/hunter-boss/stone-golem/idle.webp";
import stonePrepUrl from "@/assets/hunter-boss/stone-golem/prep.webp";
import stoneStaggerUrl from "@/assets/hunter-boss/stone-golem/stagger.webp";
import wolfBgUrl from "@/assets/hunter-boss/shadow-wolf/arena-bg.webp";
import wolfAttackUrl from "@/assets/hunter-boss/shadow-wolf/attack.webp";
import wolfDefeatPoseUrl from "@/assets/hunter-boss/shadow-wolf/defeat-pose.webp";
import wolfDefeatUrl from "@/assets/hunter-boss/shadow-wolf/defeat.webp";
import wolfHitUrl from "@/assets/hunter-boss/shadow-wolf/hit.webp";
import wolfIdlePoseUrl from "@/assets/hunter-boss/shadow-wolf/idle-pose.webp";
import wolfIdleUrl from "@/assets/hunter-boss/shadow-wolf/idle.webp";
import wolfLungeUrl from "@/assets/hunter-boss/shadow-wolf/lunge.webp";
import wolfPrepUrl from "@/assets/hunter-boss/shadow-wolf/prep.webp";
import wolfStaggerUrl from "@/assets/hunter-boss/shadow-wolf/stagger.webp";
import type { BossAnimationState, BossId, PlayerAttackEffectKind } from "@/lib/leveluplife/hunterBoss";

interface BossVisualBundle {
  bg: string;
  idlePose: string;
  defeatPose: string;
  sprites: Record<BossAnimationState, string>;
  tierClass: string;
  hpTextClass: string;
  hpBarClass: string;
  toastClass: string;
}

const STONE_GOLEM_VISUALS: BossVisualBundle = {
  bg: stoneBgUrl,
  idlePose: stoneIdlePoseUrl,
  defeatPose: stoneDefeatPoseUrl,
  sprites: {
    idle: stoneIdleUrl,
    prep: stonePrepUrl,
    lunge: stoneAttackUrl,
    attack: stoneAttackUrl,
    hit: stoneHitUrl,
    stagger: stoneStaggerUrl,
    defeat: stoneDefeatUrl,
  },
  tierClass: "bg-amber-500/20 text-amber-200 ring-amber-400/35",
  hpTextClass: "text-amber-100",
  hpBarClass: "bg-amber-400",
  toastClass: "text-amber-300 ring-amber-400/40",
};

const SHADOW_WOLF_VISUALS: BossVisualBundle = {
  bg: wolfBgUrl,
  idlePose: wolfIdlePoseUrl,
  defeatPose: wolfDefeatPoseUrl,
  sprites: {
    idle: wolfIdleUrl,
    prep: wolfPrepUrl,
    lunge: wolfLungeUrl,
    attack: wolfAttackUrl,
    hit: wolfHitUrl,
    stagger: wolfStaggerUrl,
    defeat: wolfDefeatUrl,
  },
  tierClass: "bg-purple-500/25 text-purple-200 ring-purple-400/45",
  hpTextClass: "text-purple-100",
  hpBarClass: "bg-purple-500",
  toastClass: "text-purple-200 ring-purple-400/45",
};

function visualsForBoss(bossId: BossId): BossVisualBundle {
  return bossId === "shadow_wolf" ? SHADOW_WOLF_VISUALS : STONE_GOLEM_VISUALS;
}

function AttackEffectOverlay({
  effect,
  strikeSeq,
  reducedMotion,
}: {
  effect?: PlayerAttackEffectKind;
  strikeSeq: number;
  reducedMotion: boolean;
}) {
  if (!effect || strikeSeq === 0 || reducedMotion) return null;
  if (effect === "shadow_claw") {
    return (
      <svg key={strikeSeq} viewBox="0 0 160 160" className="pointer-events-none absolute inset-0 m-auto size-40 animate-pulse opacity-90" aria-hidden="true">
        <path d="M22 118 C62 84, 96 52, 138 22" fill="none" stroke="#E9D5FF" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M32 132 C72 98, 104 66, 144 38" fill="none" stroke="#A855F7" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M18 102 C54 70, 86 42, 124 14" fill="none" stroke="#C084FC" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (effect === "phantom_lunge") {
    return (
      <svg key={strikeSeq} viewBox="0 0 160 160" className="pointer-events-none absolute inset-0 m-auto size-40 animate-pulse opacity-90" aria-hidden="true">
        <path d="M16 96 L128 60 L108 82 L134 94" fill="none" stroke="#D8B4FE" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M24 72 L96 50" fill="none" stroke="#9333EA" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (effect === "eclipse_surge") {
    return (
      <svg key={strikeSeq} viewBox="0 0 160 160" className="pointer-events-none absolute inset-0 m-auto size-40 animate-ping opacity-80" aria-hidden="true">
        <circle cx="80" cy="86" r="40" fill="none" stroke="#A855F7" strokeWidth="4" />
        <circle cx="80" cy="86" r="22" fill="none" stroke="#F3E8FF" strokeWidth="2.5" />
      </svg>
    );
  }
  if (effect === "slash") {
    return (
      <svg key={strikeSeq} viewBox="0 0 160 160" className="pointer-events-none absolute inset-0 m-auto size-36 animate-pulse opacity-90" aria-hidden="true">
        <path d="M26 124 L132 28" stroke="#FDE68A" strokeWidth="5" strokeLinecap="round" />
        <path d="M40 134 L142 46" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (effect === "earth_impact" || effect === "core_surge") {
    return (
      <svg key={strikeSeq} viewBox="0 0 160 160" className="pointer-events-none absolute inset-0 m-auto size-40 animate-ping opacity-75" aria-hidden="true">
        <circle cx="80" cy="96" r="42" fill="none" stroke={effect === "earth_impact" ? "#F59E0B" : "#38BDF8"} strokeWidth="4" />
        <circle cx="80" cy="96" r="24" fill="none" stroke="#FEF3C7" strokeWidth="2.5" />
      </svg>
    );
  }
  if (effect === "directional_strike") {
    return (
      <svg key={strikeSeq} viewBox="0 0 160 160" className="pointer-events-none absolute inset-0 m-auto size-36 animate-pulse opacity-90" aria-hidden="true">
        <path d="M22 86 L134 52 L116 74 L134 92 Z" fill="none" stroke="#C084FC" strokeWidth="3.5" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg key={strikeSeq} viewBox="0 0 160 160" className="pointer-events-none absolute inset-0 m-auto size-36 animate-pulse opacity-85" aria-hidden="true">
      <circle cx="80" cy="80" r="34" fill="none" stroke="#FBBF24" strokeWidth="3" strokeDasharray="8 6" />
    </svg>
  );
}

export interface BossArenaProps {
  bossId?: BossId;
  bossName: string;
  tierLabel: string;
  currentHp: number;
  maxHp: number;
  completedSets: number;
  totalSets: number;
  animState: BossAnimationState;
  paused?: boolean;
  effectKind?: PlayerAttackEffectKind;
  strikeSeq?: number;
  feedbackText?: string | null;
}

export function HunterBossArena({
  bossId = "stone_golem",
  bossName,
  tierLabel,
  currentHp,
  maxHp,
  completedSets,
  totalSets,
  animState,
  paused = false,
  effectKind,
  strikeSeq = 0,
  feedbackText,
}: BossArenaProps) {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [backgrounded, setBackgrounded] = useState(() =>
    typeof document !== "undefined" ? document.hidden : false,
  );

  useEffect(() => {
    const mq = typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
    if (mq) {
      setReducedMotion(mq.matches);
      const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
  }, []);

  useEffect(() => {
    const onForegroundCheck = () => setBackgrounded(document.hidden);
    const onBackground = () => setBackgrounded(true);
    document.addEventListener("visibilitychange", onForegroundCheck);
    window.addEventListener("focus", onForegroundCheck);
    window.addEventListener("pageshow", onForegroundCheck);
    window.addEventListener("questfit-app-background", onBackground);
    return () => {
      document.removeEventListener("visibilitychange", onForegroundCheck);
      window.removeEventListener("focus", onForegroundCheck);
      window.removeEventListener("pageshow", onForegroundCheck);
      window.removeEventListener("questfit-app-background", onBackground);
    };
  }, []);

  const visuals = visualsForBoss(bossId);
  const hpPct = maxHp > 0 ? Math.max(0, Math.min(100, Math.round((currentHp / maxHp) * 100))) : 0;
  const defeated = currentHp === 0;
  const freezeAnimation = paused || reducedMotion || backgrounded;
  const spriteSrc = freezeAnimation
    ? (defeated ? visuals.defeatPose : visuals.idlePose)
    : visuals.sprites[animState];

  return (
    <section
      aria-label={`${bossName} battle arena`}
      data-boss-id={bossId}
      className="relative overflow-hidden rounded-2xl border border-border bg-slate-950 text-white shadow-sm"
    >
      {/* Layer 1: Static cinematic environment */}
      <div className="relative h-52 w-full sm:h-60">
        <img
          src={visuals.bg}
          alt=""
          className="h-full w-full object-cover object-center opacity-90"
          draggable={false}
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: "linear-gradient(180deg, rgba(10,12,18,0.82) 0%, rgba(10,12,18,0.12) 38%, rgba(10,12,18,0.68) 100%)",
          }}
        />

        {/* Layer 2: Separated HUD health bar & boss status */}
        <div className="absolute inset-x-0 top-0 z-10 px-3.5 pt-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-bold tracking-tight text-white">{bossName}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ring-1 ${visuals.tierClass}`}>
                {tierLabel}
              </span>
            </div>
            <span className={`shrink-0 font-semibold tabular-nums ${visuals.hpTextClass}`} data-testid="boss-hp-text">
              {currentHp} / {maxHp} HP
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`${bossName} HP`}
            aria-valuemin={0}
            aria-valuemax={maxHp}
            aria-valuenow={currentHp}
            className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-white/15 ring-1 ring-white/10"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${visuals.hpBarClass}`}
              style={{ width: `${hpPct}%` }}
            />
          </div>
        </div>

        {/* Layer 3: Animated Boss Character (strictly separated from environment & HUD) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-2 top-12 flex items-end justify-center">
          <img
            src={spriteSrc}
            alt={defeated ? `${bossName} defeated` : `${bossName} ${animState} stance`}
            data-testid="boss-sprite"
            data-anim-state={animState}
            data-frozen={freezeAnimation ? "true" : "false"}
            className="h-full max-h-44 w-auto object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.65)]"
            draggable={false}
          />
        </div>

        {/* Layer 4: Player Attack FX */}
        <AttackEffectOverlay effect={effectKind} strikeSeq={strikeSeq} reducedMotion={freezeAnimation} />

        {/* Layer 5: Floating feedback indicator & bottom status */}
        {feedbackText && (
          <div className={`pointer-events-none absolute bottom-8 right-3 z-10 rounded-full bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold ring-1 shadow-sm ${visuals.toastClass}`}>
            {feedbackText}
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-between px-3.5 pb-2.5 text-[11px] text-white/85">
          <span>{defeated ? "Encounter cleared" : `Battle sets: ${completedSets} / ${totalSets}`}</span>
          {freezeAnimation && (
            <span className="rounded bg-black/50 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-white/75">
              {paused ? "Paused" : "Still frame"}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

export function StoneGolemArena(props: BossArenaProps) {
  return <HunterBossArena bossId="stone_golem" {...props} />;
}
