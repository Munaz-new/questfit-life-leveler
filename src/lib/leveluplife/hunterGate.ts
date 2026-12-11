import { parseTarget } from "./engine/xp";
import { exerciseById } from "./exercises/library";
import type { ActiveSessionState, FitnessLevel, HunterSessionState } from "./types";

const DAY = 86_400_000;
const WEEK = 7 * DAY;
const HOUR = DAY / 24;
export const STAGE_FINISH_GRACE = 2 * HOUR;
const names = {
  s: ["Shadow Warrior", "Iron Fortress", "Guardian's Core", "Endless Pursuit", "Titan's Foundation", "Silent Warrior", "Limit Breaker"],
  legendary: ["Monarch's Awakening", "Wrath of the Titan", "Eternal Discipline", "Shadow Ascension", "Dragon's Trial", "Beyond the Gate", "The Final Guardian"],
} as const;
const objectives = {
  s: [{ kind: "adaptive", name: "Personalized training trial" }],
  legendary: [
    { kind: "strength", name: "Trial of Strength" },
    { kind: "endurance", name: "Trial of Endurance" },
    { kind: "recovery", name: "Trial of Recovery" },
  ],
} as const;

export type GateCategory = keyof typeof names;
export const gateRewardDefinitions = {
  s: { hunterXp: 250, attributePoints: 3, skillXp: 40, coins: 250, chest: "epic" },
  legendary: { hunterXp: 500, attributePoints: 6, skillXp: 80, coins: 500, chest: "legendary" },
} as const satisfies Record<GateCategory, object>;
export type GateObjective = (typeof objectives)[GateCategory][number]["kind"];
export type GateStatus = "scheduled" | "accepted" | "declined" | "expired" | "abandoned" | "completed";
export type GateLifecycleState = "available" | "accepted" | "in_progress" | "completed" | "declined" | "expired" | "abandoned";
export type GateMoveRole = "push" | "squat" | "row" | "lunge" | "plank" | "cardio" | "recovery";
export interface GateMovePrescription {
  id: string;
  reps: string;
  rest: number;
  role: GateMoveRole;
}
export interface GateStagePrescription {
  stageId: string;
  experience: FitnessLevel;
  moves: GateMovePrescription[];
  customized?: boolean;
  note?: string;
}
type GateStage = { id: string; activityId: string; completedAt: number };

export interface GateOffer {
  id: string;
  category: GateCategory;
  name: string;
  day: number;
  opensAt: number;
  acceptExpiresAt?: number;
  completeExpiresAt?: number;
  expiresAt: number;
  status: GateStatus;
  acceptedAt?: number;
  stages: GateStage[];
  prescriptions?: Record<string, GateStagePrescription>;
}
interface GateWeek {
  start: number;
  offers: GateOffer[];
}
export interface HunterGate {
  enabled: boolean;
  timeZone: string;
  weeks: GateWeek[];
}
export interface GateWorkout {
  offerId: string;
  stageId: string;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function wallTime(timestamp: number, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    formatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
}

export function gateWeekAt(timestamp: number, zone: string) {
  const day = Math.floor(wallTime(timestamp, zone) / DAY) * DAY;
  return day - ((new Date(day).getUTCDay() + 6) % 7) * DAY;
}

function instant(local: number, zone: string) {
  // Resolve the offset at the scheduled wall time, including DST.
  const first = local + local - wallTime(local, zone);
  const next = first + local - wallTime(first, zone);
  // A skipped wall time can occur during a DST change. Use the later instant.
  return wallTime(next, zone) === local ? next : Math.max(first, next);
}

function minuteOfDay(value: string | undefined, fallback: number) {
  const time = value?.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return time ? Number(time[1]) * 60 + Number(time[2]) : fallback;
}

const acceptDuration = (category: GateCategory) => category === "s" ? 12 * HOUR : 24 * HOUR;
const completeDuration = (category: GateCategory) => category === "s" ? 24 * HOUR : 48 * HOUR;
export const gateAcceptDeadline = (offer: Pick<GateOffer, "acceptExpiresAt" | "expiresAt">) =>
  offer.acceptExpiresAt ?? offer.expiresAt;
export const gateCompleteDeadline = (offer: Pick<GateOffer, "completeExpiresAt" | "expiresAt" | "acceptedAt">) =>
  offer.completeExpiresAt ?? (offer.acceptedAt !== undefined ? offer.expiresAt : undefined);
const offerId = (week: number, index: number) => `gate:${week}:${index}`;
const stageId = (offer: GateOffer, index = offer.stages.length) => `${offer.id}:stage:${index + 1}`;
export const activeGateStageId = (offer: GateOffer) => stageId(offer);
export const gateObjectives = (offer: Pick<GateOffer, "category">) => objectives[offer.category];
export const gateRewardId = (offer: GateOffer) => `gate-reward:${offer.id}`;

export function assignedGateWeek(rewardId: string) {
  const match = /^gate-reward:gate:(0|[1-9]\d*):[01]$/.exec(rewardId);
  const week = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(week) && week % DAY === 0 && new Date(week).getUTCDay() === 1 ? week : undefined;
}
export const nextGateObjective = (offer: GateOffer) => gateObjectives(offer)[offer.stages.length];

type AnyGateSession = Pick<ActiveSessionState, "hunterGate" | "startedAt"> | Pick<HunterSessionState, "hunterGate" | "startedAt">;

function hasLiveGateSession(offer: GateOffer, active: AnyGateSession | null | undefined, now: number) {
  return Boolean(active?.hunterGate?.offerId === offer.id && active.startedAt >= (offer.acceptedAt ?? offer.opensAt) &&
    active.startedAt < offer.expiresAt && now < offer.expiresAt + STAGE_FINISH_GRACE);
}

export function gateOfferLifecycle(offer: GateOffer, active: AnyGateSession | null | undefined, now: number): GateLifecycleState {
  if (offer.status === "scheduled") return now >= offer.expiresAt ? "expired" : "available";
  if (offer.status === "accepted") {
    if (hasLiveGateSession(offer, active, now)) return "in_progress";
    if (now >= offer.expiresAt) return "expired";
    return offer.stages.length > 0 ? "in_progress" : "accepted";
  }
  return offer.status;
}

export function refreshHunterGate(previous: HunterGate | undefined, now: number,
  hours: { wakeTime?: string; sleepTime?: string }, timeZone: string, random: () => number,
  activeSession?: AnyGateSession | null): HunterGate {
  const gate = previous ?? { enabled: true, timeZone, weeks: [] };
  const weekStart = gateWeekAt(now, gate.timeZone);
  const latest = gate.weeks.at(-1);
  const scheduleChanged = !latest || weekStart > latest.start;
  const weeks = gate.weeks.map(week => {
    const offers = week.offers.map(offer => {
      const live = offer.status === "scheduled" || offer.status === "accepted";
      if (!live || now < offer.expiresAt) return offer;
      if (offer.status === "accepted" && hasLiveGateSession(offer, activeSession, now)) return offer;
      return { ...offer, status: "expired" as const };
    });
    return offers.every((offer, index) => offer === week.offers[index]) ? week : { ...week, offers };
  });
  if (!scheduleChanged) return weeks.every((week, index) => week === gate.weeks[index]) ? gate : { ...gate, weeks };

  const earliest = latest?.start === weekStart - WEEK ? Math.max(0, latest.offers[1].day - 5) : 0;
  const pairs: [number, number][] = [];
  for (let first = earliest; first < 5; first++) {
    for (let second = first + 2; second < 7; second++) pairs.push([first, second]);
  }
  const [first, second] = pairs[Math.floor(random() * pairs.length)];
  const wake = minuteOfDay(hours.wakeTime, 8 * 60);
  const sleep = minuteOfDay(hours.sleepTime, 22 * 60);
  const wakingMinutes = (sleep - wake + 1440) % 1440;
  const offers: GateOffer[] = [first, second].map((day, index) => {
    const category: GateCategory = random() < 0.8 ? "s" : "legendary";
    const titles = names[category];
    const name = titles[Math.floor(random() * titles.length)];
    const minute = wakingMinutes >= 180 ? (wake + 60 + Math.floor(random() * (wakingMinutes - 120))) % 1440 :
      9 * 60 + Math.floor(random() * 10 * 60);
    const opensAt = instant(weekStart + day * DAY + minute * 60_000, gate.timeZone);
    const acceptExpiresAt = opensAt + acceptDuration(category);
    return { id: offerId(weekStart, index), category, name, day, opensAt, acceptExpiresAt, expiresAt: acceptExpiresAt,
      status: now >= acceptExpiresAt ? "expired" : "scheduled", stages: [] };
  });
  // Keep this week and the preceding schedule, including a Sunday quest still in progress.
  return { ...gate, weeks: [...weeks.filter(week => week.start === weekStart - WEEK), { start: weekStart, offers }] };
}

export function visibleGateOffer(gate: HunterGate | undefined, now: number, activeSession?: AnyGateSession | null) {
  if (!gate) return;
  const offers = gate.weeks.flatMap(week => week.offers);
  return offers.find(offer => offer.status === "accepted" && now >= offer.acceptedAt! &&
      (now < offer.expiresAt || hasLiveGateSession(offer, activeSession, now))) ??
    (gate.enabled ? offers.find(offer =>
      offer.status === "scheduled" && now >= offer.opensAt && now < offer.expiresAt) : undefined);
}

/**
 * Summarizes why no Hunter's Gate quest is currently displayed using persisted schedule state
 * without mutating, rerolling, or forcing quest windows.
 */
export function describeGateAvailability(gate: HunterGate | undefined, now: number): string {
  if (!gate) {
    return "Special quest windows initialize once your training profile is set up.";
  }
  if (!gate.enabled) {
    return "Special quest offers are paused. Enable Hunter’s Gate offers to receive S-Rank (80%) and Legendary (20%) trials.";
  }
  const effectiveNow = now > 0 ? now : Date.now();
  const weekStart = gateWeekAt(effectiveNow, gate.timeZone);
  const currentWeek = gate.weeks.find(week => week.start === weekStart) ?? gate.weeks.at(-1);
  if (!currentWeek) {
    return "New randomized S-Rank and Legendary quest windows open twice per Monday–Sunday week.";
  }
  const upcoming = currentWeek.offers.filter(offer => offer.status === "scheduled" && offer.opensAt > effectiveNow).length;
  if (upcoming > 0) {
    return `No quest is active right now — ${upcoming} randomized ${upcoming === 1 ? "window remains" : "windows remain"} scheduled this week (up to 2 per week: 80% S-Rank, 20% Legendary).`;
  }
  const settled = currentWeek.offers.filter(offer =>
    offer.status === "completed" || offer.status === "declined" || offer.status === "expired" || offer.status === "abandoned");
  if (settled.length >= 2) {
    return "Both Hunter’s Gate windows for this Monday–Sunday week have already closed (no penalties applied). New randomized quests open Monday.";
  }
  return "New randomized S-Rank and Legendary quest opportunities open twice per week on schedule.";
}

function updateOffer(gate: HunterGate, next: GateOffer): HunterGate {
  return { ...gate, weeks: gate.weeks.map(week => week.offers.some(offer => offer.id === next.id) ?
    { ...week, offers: week.offers.map(offer => offer.id === next.id ? next : offer) } : week) };
}

export function setGateOfferPrescription(gate: HunterGate, id: string, prescription: GateStagePrescription): HunterGate {
  const offer = gate.weeks.flatMap(week => week.offers).find(candidate => candidate.id === id);
  if (!offer || offer.status !== "accepted") return gate;
  return updateOffer(gate, {
    ...offer,
    prescriptions: { ...offer.prescriptions, [prescription.stageId]: prescription },
  });
}

export function respondToGate(gate: HunterGate, id: string, action: "accept" | "decline" | "abandon", now: number): HunterGate {
  const offer = visibleGateOffer(gate, now);
  if (!offer || offer.id !== id) return gate;
  if (offer.status === "accepted") return action === "abandon" ? updateOffer(gate, { ...offer, status: "abandoned" }) : gate;
  if (action === "abandon") return gate;
  const acceptDeadline = gateAcceptDeadline(offer);
  if (now < offer.opensAt || now >= acceptDeadline) return gate;
  if (action === "accept" && gate.weeks.some(week => week.offers.some(quest =>
    quest.status === "accepted" && now < (gateCompleteDeadline(quest) ?? quest.expiresAt)))) return gate;
  if (action === "decline") {
    return updateOffer(gate, { ...offer, status: "declined" });
  }
  const completeExpiresAt = now + completeDuration(offer.category);
  return updateOffer(gate, {
    ...offer,
    acceptExpiresAt: acceptDeadline,
    acceptedAt: now,
    completeExpiresAt,
    expiresAt: completeExpiresAt,
    status: "accepted",
  });
}

export function gateWorkoutBinding(offer: GateOffer): GateWorkout {
  return { offerId: offer.id, stageId: stageId(offer) };
}

export function recordGateStage(gate: HunterGate | undefined, active: AnyGateSession, activityId: string,
  now: number, completedMain: boolean): HunterGate | undefined {
  const binding = active.hunterGate;
  if (!gate || !binding || !completedMain) return gate;
  const offer = gate.weeks.flatMap(week => week.offers).find(candidate => candidate.id === binding.offerId);
  if (!offer || offer.status !== "accepted" || !nextGateObjective(offer) ||
      binding.stageId !== stageId(offer) || active.startedAt < offer.acceptedAt! ||
      active.startedAt >= offer.expiresAt || now < active.startedAt || now >= offer.expiresAt + STAGE_FINISH_GRACE ||
      gate.weeks.some(week => week.offers.some(quest => quest.stages.some(stage => stage.activityId === activityId)))) return gate;
  const stages = [...offer.stages, { id: binding.stageId, activityId, completedAt: now }];
  return updateOffer(gate, { ...offer, stages, status: stages.length === objectives[offer.category].length ? "completed" : "accepted" });
}

export function gateCalendarDay(gate: HunterGate, now: number) {
  return Math.floor(wallTime(now, gate.timeZone) / DAY);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const timestamp = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;

export function validGateWorkout(value: unknown) {
  return isObject(value) && typeof value.offerId === "string" && /^gate:\d+:[01]$/.test(value.offerId) &&
    [1, 2, 3].some(index => value.stageId === `${value.offerId}:stage:${index}`);
}

const validRoles = new Set<GateMoveRole>(["push", "squat", "row", "lunge", "plank", "cardio", "recovery"]);
const validExperiences = new Set<FitnessLevel>(["beginner", "intermediate", "advanced"]);

function validPrescriptions(value: unknown, offer: Record<string, unknown>, category: GateCategory) {
  if (value === undefined) return true;
  if (!isObject(value)) return false;
  const count = objectives[category].length;
  return Object.entries(value).every(([key, item]) => {
    const match = new RegExp(`^${offer.id}:stage:([1-${count}])$`).exec(key);
    if (!match || !isObject(item) || item.stageId !== key ||
        !validExperiences.has(item.experience as FitnessLevel) ||
        !Array.isArray(item.moves) || item.moves.length === 0 ||
        (item.customized !== undefined && typeof item.customized !== "boolean") ||
        (item.note !== undefined && typeof item.note !== "string")) return false;
    const objective = objectives[category][Number(match[1]) - 1];
    const validMoves = item.moves.every(move => {
      if (!isObject(move) || typeof move.id !== "string" || !exerciseById(move.id) ||
          typeof move.reps !== "string" || !move.reps.trim() ||
          typeof move.rest !== "number" || !Number.isFinite(move.rest) || move.rest < 0 || move.rest > 600 ||
          !validRoles.has(move.role as GateMoveRole)) return false;
      const parsed = parseTarget(move.reps);
      return parsed.kind === "time" ? parsed.seconds > 0 && (parsed.sets ?? 1) > 0 : parsed.sets > 0;
    });
    if (!validMoves) return false;
    const patterns = item.moves.map(move => exerciseById((move as { id: string }).id)!.pattern);
    if (objective.kind === "recovery") return patterns.every(pattern => pattern === "mobility");
    if (objective.kind === "endurance") return patterns.some(pattern => pattern === "cardio");
    if (objective.kind === "strength") return patterns.some(pattern => ["push", "squat", "pull", "hinge", "core"].includes(pattern));
    return patterns.some(pattern => ["push", "squat", "pull", "hinge", "core"].includes(pattern)) && patterns.includes("cardio");
  });
}

export function validHunterGate(value: unknown): value is HunterGate {
  if (!isObject(value) || typeof value.enabled !== "boolean" || typeof value.timeZone !== "string" ||
      !Array.isArray(value.weeks) || value.weeks.length > 2) return false;
  const zone = value.timeZone;
  try { new Intl.DateTimeFormat("en-GB", { timeZone: zone }); } catch { return false; }
  const activityIds = new Set<string>();
  const validStatuses = ["scheduled", "accepted", "declined", "expired", "abandoned", "completed"];
  let previousStart: number | undefined;
  let previousDay: number | undefined;
  return value.weeks.every(week => {
    if (!isObject(week) || !timestamp(week.start) || week.start % DAY !== 0 || new Date(week.start).getUTCDay() !== 1 ||
        !Array.isArray(week.offers) || week.offers.length !== 2 ||
        (previousStart !== undefined && week.start !== previousStart + WEEK)) return false;
    const start = week.start;
    previousStart = start;
    return week.offers.every((offer, index) => {
      if (!isObject(offer) || offer.id !== offerId(start, index) ||
          (offer.category !== "s" && offer.category !== "legendary")) return false;
      const category = offer.category;
      const hasDualTimer = offer.acceptExpiresAt !== undefined || offer.completeExpiresAt !== undefined;
      if (typeof offer.name !== "string" || !(names[category] as readonly string[]).includes(offer.name) ||
          typeof offer.day !== "number" || !Number.isInteger(offer.day) || offer.day < 0 || offer.day > 6 ||
          !timestamp(offer.opensAt) || !timestamp(offer.expiresAt) ||
          typeof offer.status !== "string" || !validStatuses.includes(offer.status) ||
          !Array.isArray(offer.stages) || offer.stages.length > objectives[category].length ||
          !validPrescriptions(offer.prescriptions, offer, category)) return false;
      const scheduledDay = start + offer.day * DAY;
      if (Math.floor(wallTime(offer.opensAt, zone) / DAY) * DAY !== scheduledDay ||
          (previousDay !== undefined && scheduledDay - previousDay < 2 * DAY)) return false;
      previousDay = scheduledDay;
      const acceptedAt = offer.acceptedAt;
      if (hasDualTimer) {
        const acceptExpiresAt = offer.acceptExpiresAt;
        if (!timestamp(acceptExpiresAt) ||
            (acceptExpiresAt !== offer.opensAt + acceptDuration(category) &&
             !(acceptedAt !== undefined && acceptExpiresAt === offer.opensAt + completeDuration(category)))) return false;
        if (acceptedAt === undefined) {
          if (offer.completeExpiresAt !== undefined || offer.expiresAt !== acceptExpiresAt ||
              !["scheduled", "declined", "expired"].includes(offer.status) || offer.stages.length > 0) return false;
        } else {
          const completeExpiresAt = offer.completeExpiresAt;
          if (!timestamp(acceptedAt) || acceptedAt < offer.opensAt || acceptedAt >= acceptExpiresAt ||
              !timestamp(completeExpiresAt) || completeExpiresAt !== acceptedAt + completeDuration(category) ||
              offer.expiresAt !== completeExpiresAt ||
              ["scheduled", "declined"].includes(offer.status)) return false;
        }
      } else {
        // Conservative migration policy for legacy v1.31–v1.34 single-deadline quest records:
        // preserve completed/declined/expired/abandoned statuses and original expiresAt deadlines without reopening or extending.
        if (offer.expiresAt !== offer.opensAt + completeDuration(category)) return false;
        if (acceptedAt !== undefined) {
          if (!timestamp(acceptedAt) || acceptedAt < offer.opensAt || acceptedAt >= offer.expiresAt ||
              offer.status === "scheduled" || offer.status === "declined") return false;
        } else if (["accepted", "abandoned", "completed"].includes(offer.status) || offer.stages.length > 0) return false;
      }
      if ((offer.status === "completed") !== (offer.stages.length === objectives[category].length)) return false;
      let after = Number(offer.acceptedAt);
      return offer.stages.every((stage, stageIndex) => {
        if (!isObject(stage) || stage.id !== `${offer.id}:stage:${stageIndex + 1}` ||
            typeof stage.activityId !== "string" || !stage.activityId || activityIds.has(stage.activityId) ||
            !timestamp(stage.completedAt) || stage.completedAt < after ||
            stage.completedAt >= Number(offer.expiresAt) + STAGE_FINISH_GRACE) return false;
        activityIds.add(stage.activityId);
        after = stage.completedAt;
        return true;
      });
    });
  });
}
