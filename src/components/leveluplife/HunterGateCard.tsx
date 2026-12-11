import {
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronRight,
  Clock,
  Coins,
  Crown,
  Dumbbell,
  Package,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Target,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { parseTarget } from "@/lib/leveluplife/engine/xp";
import { exerciseById } from "@/lib/leveluplife/exercises/library";
import { muscleLabel } from "@/lib/leveluplife/exercises/muscleLabel";
import { resolveHunterBanner } from "@/lib/leveluplife/hunterMedia";
import {
  gateAcceptDeadline,
  gateCompleteDeadline,
  gateOfferLifecycle,
  gateObjectives,
  gateRewardDefinitions,
  visibleGateOffer,
  type GateLifecycleState,
  type GateMovePrescription,
  type GateOffer,
  type HunterGate,
} from "@/lib/leveluplife/hunterGate";
import {
  estimateGateOfferSummary,
  gateMoveBounds,
  gateSubstitutionOptions,
  gateTrainingLevel,
  planGateStage,
  type GateWorkoutRecommendation,
} from "@/lib/leveluplife/hunterGateTraining";
import type { ProgressionWorkout } from "@/lib/leveluplife/progression";
import { useApp } from "@/lib/leveluplife/store";

const LIFECYCLE_LABELS: Record<GateLifecycleState, string> = {
  available: "Available",
  accepted: "Active",
  in_progress: "In progress",
  completed: "Completed",
  declined: "Declined",
  expired: "Expired",
  abandoned: "Abandoned",
};

const EQUIPMENT_LABELS: Record<string, string> = {
  none: "None (bodyweight)",
  bands: "Resistance bands",
  dumbbells: "Dumbbells",
  chair: "Sturdy chair",
  pullup: "Pull-up bar",
  barbell: "Barbell",
  cable: "Cable machine",
  machine: "Gym machine",
  kettlebell: "Kettlebell",
  rings: "Gymnastic rings",
  weighted: "Added weight",
  other: "Cardio gear",
};

export function formatGateRemaining(expiresAt: number, now: number) {
  const remainingMs = Math.max(0, expiresAt - now);
  const totalMinutes = Math.floor(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${minutes}m remaining`;
  if (minutes > 0) return `${minutes}m remaining`;
  return "Ending soon";
}

function formatDeadline(expiresAt: number) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(expiresAt);
}

function formatEquipmentList(equipment: string[]) {
  return equipment.map(item => EQUIPMENT_LABELS[item] ?? item).join(", ");
}

export function HunterGateDashboardCard({
  gate,
  offer,
}: {
  gate: HunterGate;
  offer: GateOffer;
}) {
  const navigate = useNavigate();
  const { state, gateNow, gateSaved, respondToGateOffer, startGateStage } = useApp();
  const [offerOpen, setOfferOpen] = useState(false);
  const [requestedStart, setRequestedStart] = useState(false);

  const now = gateNow || Date.now();
  const hunterSession = state.hunterSession;
  const lifecycle = gateOfferLifecycle(offer, hunterSession ?? state.activeSession, now);
  const legendary = offer.category === "legendary";
  const Icon = legendary ? Crown : Swords;
  const stages = gateObjectives(offer);
  const completedCount = offer.stages.length;
  const totalCount = stages.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const bannerUrl = resolveHunterBanner(offer.category);
  const offerSummary = estimateGateOfferSummary(state, offer, now);
  const isMultiStageActive = lifecycle === "accepted" && legendary && completedCount > 0;
  const isGateSessionActive = hunterSession?.hunterGate.offerId === offer.id;

  useEffect(() => {
    if (requestedStart && state.hunterSession?.hunterGate.offerId === offer.id) {
      setRequestedStart(false);
      void navigate({ to: "/hunter-workout", search: { screen: "play" } });
    }
  }, [requestedStart, state.hunterSession?.hunterGate.offerId, offer.id, navigate]);

  const statusLine =
    lifecycle === "available"
      ? legendary
        ? "Available · 3-stage championship trial"
        : "Available · Personalized training trial"
      : lifecycle === "in_progress" && isGateSessionActive && hunterSession
        ? `Paused · ${hunterSession.completed.length}/${hunterSession.order.length} exercises done`
        : isMultiStageActive
          ? `Active · Stage ${Math.min(totalCount, completedCount + 1)} of ${totalCount}`
          : "Active · Personalized training trial";

  const primaryLabel =
    lifecycle === "available"
      ? "View quest"
      : lifecycle === "in_progress"
        ? "Resume workout"
        : isMultiStageActive
          ? "Continue quest"
          : "Start workout";

  function handlePrimaryAction() {
    if (lifecycle === "available") {
      setOfferOpen(true);
      return;
    }
    if (lifecycle === "in_progress" && isGateSessionActive) {
      void navigate({ to: "/hunter-workout", search: { screen: "play" } });
      return;
    }
    if (isMultiStageActive) {
      void navigate({ to: "/hunter-workout", search: { screen: "gate" } });
      return;
    }
    if (!gateSaved || requestedStart) return;
    setRequestedStart(true);
    startGateStage(offer.id, []);
  }

  return (
    <>
      <section
        aria-label="Hunter's Gate Quest"
        data-rank={offer.category}
        className="hunter-gate-scope hunter-dashboard-card relative overflow-hidden rounded-2xl border border-white/15 bg-[#0b181d] p-4 text-white"
      >
        {bannerUrl && (
          <img
            src={bannerUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-95 select-none"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: legendary
              ? "linear-gradient(92deg, rgba(12,10,8,0.95) 0%, rgba(16,13,9,0.82) 52%, rgba(92,58,12,0.18) 100%)"
              : "linear-gradient(92deg, rgba(9,20,25,0.95) 0%, rgba(13,28,35,0.82) 52%, rgba(88,28,135,0.22) 100%)",
          }}
        />

        <div className="relative z-10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-white/95">
              <Icon size={15} aria-hidden="true" className={legendary ? "text-amber-300" : "text-purple-300"} />
              Hunter’s Gate
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                legendary
                  ? "border border-amber-300/40 bg-amber-400/20 text-amber-200"
                  : "border border-purple-300/40 bg-purple-500/35 text-purple-100"
              }`}
            >
              {legendary ? "Legendary" : "S-Rank"}
            </span>
          </div>

          <div className="pr-16 sm:pr-20">
            <button
              type="button"
              onClick={() => {
                if (lifecycle === "available") setOfferOpen(true);
                else void navigate({ to: "/hunter-workout", search: { screen: "gate" } });
              }}
              className="text-left focus-visible:outline-2 focus-visible:outline-white"
            >
              <h2 className="text-xl font-bold leading-tight tracking-tight text-white">{offer.name}</h2>
            </button>
            <p className="mt-1 text-xs font-medium text-white/80">{statusLine}</p>
          </div>

          <div className="space-y-2 pr-6 sm:pr-12">
            {(() => {
              const isAccepted = offer.status === "accepted";
              const targetTs = isAccepted
                ? (gateCompleteDeadline(offer) ?? offer.expiresAt)
                : gateAcceptDeadline(offer);
              return (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-white/90">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={13} aria-hidden="true" className="text-white/75" />
                    <span className="tabular-nums">
                      {formatGateRemaining(targetTs, now)} {isAccepted ? "to complete" : "to accept"}
                    </span>
                  </span>
                  {offerSummary && (
                    <span className="rounded-full bg-white/12 px-2 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-xs">
                      Est. ~{offerSummary.durationMin} min workout
                    </span>
                  )}
                </div>
              );
            })()}
            <div className="flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
                <div
                  className={`h-full rounded-full ${legendary ? "bg-amber-400" : "bg-purple-400"}`}
                  style={{ width: `${Math.max(6, progressPct)}%` }}
                />
              </div>
              <span className="shrink-0 text-[11px] font-medium tabular-nums text-white/85">
                {completedCount} / {totalCount} complete
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={lifecycle === "accepted" && (!gateSaved || requestedStart)}
              onClick={handlePrimaryAction}
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-slate-950 transition-opacity hover:bg-white/95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <span>{primaryLabel}</span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </button>
            {lifecycle !== "available" && (
              <Link
                to="/hunter-workout"
                search={{ screen: "gate" }}
                className="text-center text-xs font-medium text-white/80 underline-offset-4 hover:underline"
              >
                View quest details
              </Link>
            )}
          </div>
        </div>
      </section>

      <GateOfferDialog
        open={offerOpen}
        onOpenChange={setOfferOpen}
        gate={gate}
        offer={offer}
        now={now}
        gateSaved={gateSaved}
        onRespond={action => {
          respondToGateOffer(offer.id, action);
          setOfferOpen(false);
          if (action === "accept") {
            void navigate({ to: "/hunter-workout", search: { screen: "gate" } });
          }
        }}
      />
    </>
  );
}

export function HunterGateCard({ studio: _studio }: { studio: ProgressionWorkout[] }) {
  const { state, savedGate: gate, gateNow } = useApp();
  const offer = visibleGateOffer(gate, gateNow, state.hunterSession ?? state.activeSession);
  return gate && offer ? <HunterGateDashboardCard key={offer.id} gate={gate} offer={offer} /> : null;
}

function GateOfferDialog({
  open,
  onOpenChange,
  offer,
  now,
  gateSaved,
  onRespond,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gate: HunterGate;
  offer: GateOffer;
  now: number;
  gateSaved: boolean;
  onRespond: (action: "accept" | "decline") => void;
}) {
  const { state } = useApp();
  const legendary = offer.category === "legendary";
  const Icon = legendary ? Crown : Swords;
  const stages = gateObjectives(offer);
  const reward = gateRewardDefinitions[offer.category];
  const bannerUrl = resolveHunterBanner(offer.category);
  const offerSummary = estimateGateOfferSummary(state, offer, now);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-rank={offer.category}
        className="hunter-gate-scope max-h-[min(90dvh,720px)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-[24px] border-border bg-card p-5 text-card-foreground motion-reduce:animate-none"
      >
        <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="hunter-gate-badge grid size-9 place-items-center rounded-full">
              <Icon size={17} />
            </span>
            <span className="hunter-gate-badge rounded-full px-3 py-1 text-xs font-semibold">
              {legendary ? "Legendary quest" : "S-Rank quest"}
            </span>
          </div>
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close quest offer"
              className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        <div>
          <DialogTitle className="text-2xl font-bold tracking-tight">{offer.name}</DialogTitle>
          <DialogDescription className="mt-0.5 text-sm text-muted-foreground">
            {legendary ? "Three-stage championship trial" : "Personalized training trial"}
          </DialogDescription>
        </div>

        <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden rounded-2xl border border-border bg-[#0b181d]">
          {bannerUrl ? (
            <img src={bannerUrl} alt={offer.name} className="h-full w-full object-cover object-center" />
          ) : (
            <div
              className="h-full w-full"
              style={{
                background: legendary
                  ? "radial-gradient(circle at 65% 45%, rgba(217,119,6,0.45), rgba(14,12,9,0.95) 70%)"
                  : "radial-gradient(circle at 65% 45%, rgba(147,51,234,0.45), rgba(10,24,29,0.95) 70%)",
              }}
            />
          )}
        </div>

        <div className="rounded-2xl border border-border bg-secondary/45 p-3">
          {(() => {
            const acceptDeadline = gateAcceptDeadline(offer);
            const completeHours = legendary ? "48h" : "24h";
            return (
              <div className="space-y-2 text-xs">
                <div className="flex items-start gap-2.5">
                  <Clock size={15} aria-hidden="true" className="hunter-gate-accent-text mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground tabular-nums">
                      {formatGateRemaining(acceptDeadline, now)} to accept
                    </p>
                    <p className="text-muted-foreground">
                      Accept by {formatDeadline(acceptDeadline)} · {completeHours} to complete after acceptance
                    </p>
                  </div>
                </div>
                {offerSummary && (
                  <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                      <Dumbbell size={14} aria-hidden="true" className="text-muted-foreground" />
                      Workout estimate
                    </span>
                    <span className="tabular-nums text-muted-foreground capitalize">
                      ~{offerSummary.durationMin} min · {offerSummary.exerciseCount} exercises · {offerSummary.experience}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Quest objective</span>
            <span className="text-muted-foreground tabular-nums">
              {offer.stages.length} / {stages.length} complete
            </span>
          </div>
          <div className="divide-y divide-border rounded-2xl border border-border bg-secondary/50 px-3.5 text-sm text-secondary-foreground">
            {stages.map((stage, idx) => (
              <div key={stage.kind} className="flex items-center justify-between gap-2 py-2.5">
                <span>
                  {legendary ? `Stage ${idx + 1}: ${stage.name}` : "Complete the prescribed training"}
                </span>
                <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold">Rewards</p>
          <ul className="space-y-2 rounded-2xl border border-border bg-secondary/45 px-3.5 py-2.5 text-sm">
            <li className="flex items-center gap-2.5">
              <Sparkles size={15} aria-hidden="true" className="hunter-gate-accent-text shrink-0" />
              <span>{reward.hunterXp} bonus Hunter XP</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Shield size={15} aria-hidden="true" className="hunter-gate-accent-text shrink-0" />
              <span>{reward.attributePoints} Attribute Points · {reward.skillXp} Skill XP</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Coins size={15} aria-hidden="true" className="hunter-gate-accent-text shrink-0" />
              <span>{reward.coins} Hunter Coins</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Package size={15} aria-hidden="true" className="hunter-gate-accent-text shrink-0" />
              <span>{legendary ? "Legendary Chest" : "Epic Chest"}</span>
            </li>
          </ul>
        </div>

        <div className="space-y-2 pt-1">
          <Button
            type="button"
            disabled={!gateSaved}
            onClick={() => onRespond("accept")}
            className="hunter-gate-cta min-h-12 w-full rounded-full text-base font-semibold"
          >
            Accept quest
          </Button>
          <div className="text-center">
            <Button
              type="button"
              variant="ghost"
              disabled={!gateSaved}
              onClick={() => onRespond("decline")}
              className="min-h-11 px-4 text-sm text-muted-foreground"
            >
              Decline quest
            </Button>
              <p className="text-[11px] text-muted-foreground">No penalty for declining</p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function GateWorkoutPanel({
  gate,
  offer,
  studio,
  prioritized: _prioritized = false,
  onAfterAction,
}: {
  gate: HunterGate;
  offer: GateOffer;
  studio: ProgressionWorkout[];
  prioritized?: boolean;
  onAfterAction?: () => void;
}) {
  const navigate = useNavigate();
  const {
    state,
    gateNow,
    gateSaved,
    respondToGateOffer,
    startGateStage,
    clearHunterSession,
    customizeGateStage,
    resetGateStagePrescription,
  } = useApp();
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [confirmDiscardSession, setConfirmDiscardSession] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [requestedStart, setRequestedStart] = useState(false);

  const now = gateNow || Date.now();
  const hunterSession = state.hunterSession;
  const lifecycle = gateOfferLifecycle(offer, hunterSession, now);
  const accepted = offer.status === "accepted";
  const legendary = offer.category === "legendary";
  const rankLabel = legendary ? "Legendary" : "S-Rank";
  const stages = gateObjectives(offer);
  const reward = gateRewardDefinitions[offer.category];
  const isGateSessionActive = hunterSession?.hunterGate.offerId === offer.id;

  const plan = accepted && !isGateSessionActive ? planGateStage(state, gate, offer, now, studio) : null;
  const workout = plan && "workout" in plan ? plan.workout : undefined;
  const level =
    isGateSessionActive && hunterSession ? hunterSession.experience : workout?.experience ?? gateTrainingLevel(state);

  const activeMoves = isGateSessionActive && hunterSession
    ? hunterSession.session.main
    : workout?.session.main ?? [];
  const activeMuscles =
    workout?.muscles ??
    [...new Set(activeMoves.flatMap(move => exerciseById(move.id)?.primaryMuscles ?? []))].slice(0, 6);
  const activeEquipment =
    workout?.equipment ??
    ([...new Set(activeMoves.map(move => move.equipment).filter(eq => eq !== "none"))].length
      ? [...new Set(activeMoves.map(move => move.equipment).filter(eq => eq !== "none"))]
      : ["none"]);
  const activeDuration =
    isGateSessionActive && hunterSession ? hunterSession.session.durationMin : workout?.durationMin ?? 0;

  useEffect(() => {
    if (requestedStart && state.hunterSession?.hunterGate.offerId === offer.id) {
      setRequestedStart(false);
      onAfterAction?.();
      void navigate({ to: "/hunter-workout", search: { screen: "play" } });
    }
  }, [requestedStart, state.hunterSession?.hunterGate.offerId, offer.id, navigate, onAfterAction]);

  function respond(action: "accept" | "decline" | "abandon") {
    respondToGateOffer(offer.id, action);
    setConfirmAbandon(false);
    if (action !== "accept") onAfterAction?.();
  }

  const completedCount = offer.stages.length;
  const totalCount = stages.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div data-rank={offer.category} className="hunter-gate-scope space-y-4">
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-2xl font-bold tracking-tight">{offer.name}</h1>
          <span className="hunter-gate-badge shrink-0 rounded-full px-3 py-1 text-xs font-semibold">
            {rankLabel}
          </span>
        </div>
        <div className="rounded-2xl border border-border bg-card px-3.5 py-2.5 text-xs space-y-2">
          {accepted ? (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
                <Clock size={13} aria-hidden="true" className="hunter-gate-accent-text shrink-0" />
                {LIFECYCLE_LABELS[lifecycle]} · {formatGateRemaining(gateCompleteDeadline(offer) ?? offer.expiresAt, now)} to complete
              </span>
              <span className="text-muted-foreground">
                Complete by {formatDeadline(gateCompleteDeadline(offer) ?? offer.expiresAt)}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
                <Clock size={13} aria-hidden="true" className="hunter-gate-accent-text shrink-0" />
                {LIFECYCLE_LABELS[lifecycle]} · {formatGateRemaining(gateAcceptDeadline(offer), now)} to accept
              </span>
              <span className="text-muted-foreground">
                Accept by {formatDeadline(gateAcceptDeadline(offer))}
              </span>
            </div>
          )}
          <div className="space-y-1">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="hunter-gate-progress h-full rounded-full"
                style={{ width: `${Math.max(4, progressPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>{legendary ? "Stage progression" : "Quest progress"}</span>
              <span className="tabular-nums">{completedCount} / {totalCount} complete</span>
            </div>
          </div>
        </div>
      </div>

      {legendary && (
        <ol className="divide-y divide-border rounded-2xl border border-border bg-card px-3.5 text-sm">
          {stages.map((stage, index) => {
            const done = Boolean(offer.stages[index]);
            const isNext = !done && index === offer.stages.length;
            const statusText = done
              ? "Complete"
              : isNext && isGateSessionActive && hunterSession
                ? `In progress (${hunterSession.completed.length}/${hunterSession.order.length})`
                : isNext && plan && "unavailable" in plan
                  ? "Opens later"
                  : isNext
                    ? "Next"
                    : "Upcoming";
            return (
              <li key={stage.kind} className="flex items-center justify-between gap-2 py-2.5">
                <span className="font-medium">Stage {index + 1}: {stage.name}</span>
                <span className="text-xs text-muted-foreground">{statusText}</span>
              </li>
            );
          })}
        </ol>
      )}

      {(workout?.reason || isGateSessionActive) && (
        <div className="rounded-2xl border border-border bg-card p-3.5 text-sm text-muted-foreground space-y-1.5">
          <p>
            {isGateSessionActive && hunterSession
              ? hunterSession.session.reason
              : workout?.reason}
          </p>
          {workout?.advisory && (
            <p role="status" className="rounded-xl bg-secondary px-3 py-2 text-xs text-secondary-foreground">
              {workout.advisory}
            </p>
          )}
        </div>
      )}

      <dl className="space-y-2.5 text-sm">
        {activeMuscles.length > 0 && (
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">
              <Target size={15} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <dt className="text-xs font-semibold text-foreground">Target muscles</dt>
              <dd className="text-xs text-muted-foreground">{activeMuscles.map(muscleLabel).join(", ")}</dd>
            </div>
          </div>
        )}
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">
            <Dumbbell size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <dt className="text-xs font-semibold text-foreground">Equipment</dt>
            <dd className="text-xs text-muted-foreground">{formatEquipmentList(activeEquipment)}</dd>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">
            <BarChart3 size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <dt className="text-xs font-semibold text-foreground">Fitness experience</dt>
            <dd className="text-xs capitalize text-muted-foreground">
              {level}{workout?.customized ? " · Customized" : ""}
            </dd>
          </div>
        </div>
      </dl>

      {isGateSessionActive && hunterSession ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">Prescribed workout</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
              <Clock size={12} aria-hidden="true" />
              {activeDuration > 0 ? `~${activeDuration} min · ` : ""}{activeMoves.length} exercises
            </span>
          </div>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-3.5 text-sm">
            {activeMoves.map((move, index) => (
              <li key={`${move.id}:${index}`}>
                <Link
                  to="/hunter-workout"
                  search={{ screen: "exercise", id: move.id, from: "gate" }}
                  onClick={() => onAfterAction?.()}
                  className="flex min-h-11 items-center justify-between gap-2 py-2 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="font-medium">{move.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {move.reps}{move.rest > 0 ? ` · ${move.rest}s rest` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            onClick={() => {
              onAfterAction?.();
              void navigate({ to: "/hunter-workout", search: { screen: "play" } });
            }}
            className="min-h-12 w-full rounded-full text-base font-semibold"
          >
            Resume workout <ArrowUpRight size={16} aria-hidden="true" className="ml-1" />
          </Button>
          {confirmDiscardSession ? (
            <div className="space-y-2 rounded-2xl border border-border bg-card p-3.5 text-xs">
              <p className="text-muted-foreground">
                Discard this unfinished stage workout and its logged sets? Your accepted quest remains active.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="min-h-11 rounded-xl" onClick={() => setConfirmDiscardSession(false)}>
                  Keep workout
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-11 rounded-xl"
                  onClick={() => {
                    clearHunterSession();
                    setConfirmDiscardSession(false);
                  }}
                >
                  Discard workout
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDiscardSession(true)}
              className="min-h-11 text-xs font-medium text-muted-foreground underline-offset-4 hover:underline"
            >
              Restart stage workout
            </button>
          )}
        </div>
      ) : accepted ? (
        workout ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">Prescribed workout</h2>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
                  <Clock size={12} aria-hidden="true" /> ~{workout.durationMin} min · {workout.session.main.length} exercises
                </span>
              </div>
            </div>
            <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-3.5 text-sm">
              {workout.session.main.map((move, index) => (
                <li key={`${move.id}:${index}`}>
                  <Link
                    to="/hunter-workout"
                    search={{ screen: "exercise", id: move.id, from: "gate" }}
                    onClick={() => onAfterAction?.()}
                    className="flex min-h-11 items-center justify-between gap-2 py-2 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="font-medium">{move.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {move.reps}{move.rest > 0 ? ` · ${move.rest}s rest` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              disabled={!gateSaved || requestedStart}
              onClick={() => {
                setRequestedStart(true);
                startGateStage(offer.id, studio);
              }}
              className="min-h-12 w-full rounded-full text-base font-semibold"
            >
              Start workout <ArrowUpRight size={16} aria-hidden="true" className="ml-1" />
            </Button>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={!gateSaved}
                onClick={() => setCustomizeOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-foreground underline-offset-4 hover:underline disabled:opacity-50"
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                Customize workout
              </button>
              <span className="text-xs text-muted-foreground">
                {reward.hunterXp} XP · {reward.coins} Coins
              </span>
            </div>
            <GateCustomizeDialog
              open={customizeOpen}
              onOpenChange={setCustomizeOpen}
              offer={offer}
              workout={workout}
              profileEquipment={state.profile?.equipment ?? ["none"]}
              onSave={moves => {
                customizeGateStage(offer.id, moves);
                setCustomizeOpen(false);
              }}
              onReset={() => {
                resetGateStagePrescription(offer.id);
                setCustomizeOpen(false);
              }}
            />
          </div>
        ) : plan && "unavailable" in plan ? (
          <p role="status" className="rounded-2xl bg-secondary p-3.5 text-sm text-secondary-foreground">
            {plan.unavailable}
          </p>
        ) : null
      ) : (
        <div className="space-y-2 pt-1">
          <p className="text-xs text-muted-foreground">
            Rewards: {reward.hunterXp} bonus Hunter XP · {reward.attributePoints} Attribute Points ·{" "}
            {reward.skillXp} Skill XP · {reward.coins} Hunter Coins · {legendary ? "Legendary Chest" : "Epic Chest"}.
          </p>
          <Button
            type="button"
            disabled={!gateSaved}
            onClick={() => respond("accept")}
            className="hunter-gate-cta min-h-12 w-full rounded-full text-base font-semibold"
          >
            Accept quest
          </Button>
          <div className="text-center">
            <Button type="button" variant="ghost" disabled={!gateSaved} onClick={() => respond("decline")} className="min-h-11 px-3 text-xs text-muted-foreground">
              Decline quest
            </Button>
            <p className="text-[11px] text-muted-foreground">No penalty for declining</p>
          </div>
        </div>
      )}

      {accepted && (
        <div className="pt-1">
          {confirmAbandon ? (
            <div className="space-y-2 rounded-2xl border border-border bg-secondary/50 p-3.5">
              <p className="text-xs text-muted-foreground">
                Abandon this quest? Completed workout history stays saved and there is no penalty.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="min-h-11 rounded-xl" onClick={() => setConfirmAbandon(false)}>
                  Keep quest
                </Button>
                <Button variant="destructive" disabled={!gateSaved} className="min-h-11 rounded-xl" onClick={() => respond("abandon")}>
                  Confirm abandon
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmAbandon(true)}
              className="min-h-11 text-xs text-muted-foreground underline-offset-4 hover:underline"
            >
              Abandon quest
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function GateCustomizeDialog({
  open,
  onOpenChange,
  offer,
  workout,
  profileEquipment,
  onSave,
  onReset,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  offer: GateOffer;
  workout: GateWorkoutRecommendation;
  profileEquipment: string[];
  onSave: (moves: GateMovePrescription[]) => void;
  onReset: () => void;
}) {
  const [draft, setDraft] = useState<GateMovePrescription[]>(workout.prescription.moves);

  useEffect(() => {
    if (open) setDraft(workout.prescription.moves);
  }, [open, workout.prescription.moves]);

  function updateMove(index: number, patch: Partial<GateMovePrescription>) {
    setDraft(current => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(85dvh,680px)] w-[calc(100%-2rem)] max-w-md gap-3 overflow-y-auto rounded-2xl border-border bg-card p-5 text-card-foreground motion-reduce:animate-none">
        <DialogTitle className="pr-10">Customize quest workout</DialogTitle>
        <DialogDescription>
          Substitute exercises or adjust volume within safe quest limits. Required quest objectives remain active.
        </DialogDescription>
        <div className="space-y-3">
          {draft.map((move, index) => {
            const options = gateSubstitutionOptions(move.role, profileEquipment as never);
            const bounds = gateMoveBounds(move.role, offer.category, workout.experience);
            const parsed = parseTarget(move.reps);
            const currentSets = parsed.kind === "reps" ? parsed.sets : parsed.sets ?? 1;
            const currentVal = parsed.kind === "reps"
              ? parseInt(parsed.perSet, 10) || 1
              : bounds.kind === "minutes"
                ? Math.max(1, Math.round(parsed.seconds / 60))
                : parsed.seconds;

            return (
              <fieldset key={`${move.role}-${index}`} className="space-y-2 rounded-xl border border-border p-3">
                <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {move.role}
                </legend>
                <label className="block space-y-1 text-xs">
                  <span>Exercise</span>
                  <select
                    className="quest-select w-full text-sm"
                    value={move.id}
                    onChange={event => {
                      const nextId = event.target.value;
                      let nextReps = move.reps;
                      if (move.role === "row") {
                        const base = parseTarget(move.reps);
                        if (base.kind === "reps") {
                          const num = parseInt(base.perSet, 10) || 8;
                          nextReps = `${base.sets} × ${num}${nextId === "pull-db-row" ? "/side" : ""}`;
                        }
                      }
                      updateMove(index, { id: nextId, reps: nextReps });
                    }}
                  >
                    {options.map(option => (
                      <option key={option.id} value={option.id}>
                        {option.name} ({EQUIPMENT_LABELS[option.equipment] ?? option.equipment})
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {bounds.kind !== "minutes" && move.role !== "recovery" && (
                    <label className="space-y-1 text-xs">
                      <span>Sets</span>
                      <Input
                        type="number"
                        min={bounds.minSets}
                        max={bounds.maxSets}
                        value={currentSets}
                        onChange={event => {
                          const sets = Math.max(bounds.minSets, Math.min(bounds.maxSets, Number(event.target.value) || bounds.minSets));
                          const suffix = move.role === "lunge" ? "/leg" : move.id === "pull-db-row" ? "/side" : "";
                          const nextReps = bounds.kind === "seconds"
                            ? `${sets} × ${currentVal}s`
                            : `${sets} × ${currentVal}${suffix}`;
                          updateMove(index, { reps: nextReps });
                        }}
                      />
                    </label>
                  )}
                  <label className="space-y-1 text-xs">
                    <span>
                      {bounds.kind === "minutes" ? "Minutes" : bounds.kind === "seconds" ? "Seconds" : "Reps"}
                    </span>
                    <Input
                      type="number"
                      min={bounds.kind === "minutes" ? bounds.minMinutes : bounds.kind === "seconds" ? bounds.minSeconds : bounds.minReps}
                      max={bounds.kind === "minutes" ? bounds.maxMinutes : bounds.kind === "seconds" ? bounds.maxSeconds : bounds.maxReps}
                      value={currentVal}
                      onChange={event => {
                        const raw = Number(event.target.value) || 0;
                        if (bounds.kind === "minutes") {
                          const mins = Math.max(bounds.minMinutes, Math.min(bounds.maxMinutes, raw));
                          updateMove(index, { reps: `${mins} min` });
                        } else if (bounds.kind === "seconds") {
                          const secs = Math.max(bounds.minSeconds, Math.min(bounds.maxSeconds, raw));
                          if (move.role === "recovery") {
                            updateMove(index, { reps: /\/side/i.test(move.reps) ? `${secs}s/side` : `${secs}s` });
                          } else {
                            updateMove(index, { reps: `${currentSets} × ${secs}s` });
                          }
                        } else {
                          const reps = Math.max(bounds.minReps, Math.min(bounds.maxReps, raw));
                          const suffix = move.role === "lunge" ? "/leg" : move.id === "pull-db-row" ? "/side" : "";
                          updateMove(index, { reps: `${currentSets} × ${reps}${suffix}` });
                        }
                      }}
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span>Rest (s)</span>
                    <Input
                      type="number"
                      min={0}
                      max={300}
                      value={move.rest}
                      onChange={event => {
                        const rest = Math.max(0, Math.min(300, Number(event.target.value) || 0));
                        updateMove(index, { rest });
                      }}
                    />
                  </label>
                </div>
              </fieldset>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          <Button type="button" variant="outline" className="min-h-11 rounded-xl" onClick={onReset}>
            <RotateCcw size={16} aria-hidden="true" className="mr-1.5" />
            Reset
          </Button>
          <Button type="button" className="min-h-11 flex-1 rounded-full" onClick={() => onSave(draft)}>
            <Check size={16} aria-hidden="true" className="mr-1.5" />
            Save customization
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
