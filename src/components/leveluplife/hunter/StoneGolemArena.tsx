import { useEffect, useState } from "react";
import arenaBgUrl from "@/assets/hunter-boss/stone-golem/arena-bg.webp";
import attackUrl from "@/assets/hunter-boss/stone-golem/attack.webp";
import defeatPoseUrl from "@/assets/hunter-boss/stone-golem/defeat-pose.webp";
import defeatUrl from "@/assets/hunter-boss/stone-golem/defeat.webp";
import hitUrl from "@/assets/hunter-boss/stone-golem/hit.webp";
import idlePoseUrl from "@/assets/hunter-boss/stone-golem/idle-pose.webp";
import idleUrl from "@/assets/hunter-boss/stone-golem/idle.webp";
import prepUrl from "@/assets/hunter-boss/stone-golem/prep.webp";
import staggerUrl from "@/assets/hunter-boss/stone-golem/stagger.webp";
import type { BossAnimationState, PlayerAttackEffectKind } from "@/lib/leveluplife/hunterBoss";

const SPRITES: Record<BossAnimationState, string> = {
  idle: idleUrl,
  prep: prepUrl,
  attack: attackUrl,
  hit: hitUrl,
  stagger: staggerUrl,
  defeat: defeatUrl,
};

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

export function StoneGolemArena({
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
}: {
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
}) {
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

  const hpPct = maxHp > 0 ? Math.max(0, Math.min(100, Math.round((currentHp / maxHp) * 100))) : 0;
  const defeated = currentHp === 0;
  const freezeAnimation = paused || reducedMotion || backgrounded;
  const spriteSrc = freezeAnimation
    ? (defeated ? defeatPoseUrl : idlePoseUrl)
    : SPRITES[animState];

  return (
    <section
      aria-label={`${bossName} battle arena`}
      className="relative overflow-hidden rounded-2xl border border-border bg-slate-950 text-white shadow-sm"
    >
      {/* Layer 1: Static cinematic environment */}
      <div className="relative h-52 w-full sm:h-60">
        <img
          src={arenaBgUrl}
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
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate text-sm font-bold tracking-tight text-white">{bossName}</span>
              <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-200 ring-1 ring-amber-400/35">
                {tierLabel}
              </span>
            </div>
            <span className="shrink-0 font-semibold tabular-nums text-amber-100" data-testid="boss-hp-text">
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
              className="h-full rounded-full bg-amber-400 transition-[width] duration-300"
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
          <div className="pointer-events-none absolute bottom-8 right-3 z-10 rounded-full bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-400/40 shadow-sm">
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
