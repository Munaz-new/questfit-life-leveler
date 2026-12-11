import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Activity,
  Award,
  BarChart3,
  Camera,
  Check,
  ChevronRight,
  Database,
  Dumbbell,
  Flame,
  Info,
  LogIn,
  LogOut,
  Pencil,
  RefreshCcw,
  ScanLine,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { HunterProfileCrest, ItemPreview, rarityPalettes } from "@/components/leveluplife/InventoryCosmetics";
import {
  formatEquipmentLabels,
  formatGoalLabels,
  ProfileEquipmentDialog,
  ProfileGoalsDialog,
  ProfileIdentityDialog,
  ProfileScheduleDialog,
} from "@/components/leveluplife/ProfileDialogs";
import { MobileFrame } from "@/components/leveluplife/Shell";
import { TrainingIcon } from "@/components/leveluplife/TrainingIcon";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { lifestyleOptions, primaryGoalOptions } from "@/lib/leveluplife/data";
import { inventoryItem } from "@/lib/leveluplife/hunterInventory";
import { hunterProgress } from "@/lib/leveluplife/hunterRanks";
import { equippedHunterTitle } from "@/lib/leveluplife/hunterTitles";
import { getMode, MODE_LIST } from "@/lib/leveluplife/modes";
import { deleteAllMedia, getOnboardingOptIn } from "@/lib/leveluplife/progressMirror";
import { useApp } from "@/lib/leveluplife/store";
import type { FitnessLevel, MotivationStyle } from "@/lib/leveluplife/types";
import { workoutDateKey } from "@/lib/leveluplife/workoutActivity";
import { trainingPreferences } from "@/lib/leveluplife/workoutRecommendation";
import { selectWorkspace } from "@/lib/leveluplife/workspace";

const APP_VERSION_FALLBACK = "1.41";

function detectAppVersion(): string {
  if (typeof navigator !== "undefined") {
    const match = navigator.userAgent.match(/QuestFitAndroid\/([0-9.]+)/);
    if (match?.[1]) return match[1];
  }
  return APP_VERSION_FALLBACK;
}

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({ meta: [{ title: "Profile — QuestFit" }] }),
  component: Profile,
});

function Profile() {
  const navigate = useNavigate();
  const { user } = Route.useRouteContext();
  const {
    state,
    resetAll,
    setProfile,
    setMotivation,
    setAppearance,
    setGateOffers,
    setExperienceLevel,
    setTrainingPreferences,
    workoutActivity,
    gateSaved,
    savedHunterInventory,
    savedHunterTitles,
  } = useApp();

  const [switching, setSwitching] = useState<MotivationStyle | null>(null);
  const [mirrorEnabled, setMirrorEnabledState] = useState<boolean>(false);
  const [editIdentityOpen, setEditIdentityOpen] = useState(false);
  const [editEquipmentOpen, setEditEquipmentOpen] = useState(false);
  const [editGoalsOpen, setEditGoalsOpen] = useState(false);
  const [editScheduleOpen, setEditScheduleOpen] = useState(false);

  useEffect(() => {
    if (!state.onboarded) void navigate({ to: "/auth" });
  }, [state.onboarded, navigate]);

  useEffect(() => {
    setMirrorEnabledState(getOnboardingOptIn() === true);
  }, []);

  const p = state.profile;
  if (!p) return null;

  const today = workoutDateKey(workoutActivity.today);
  const currentPrefs = trainingPreferences(state, today);
  const mode = getMode(p.motivation);
  const lex = mode.lexicon;
  const rankInfo = hunterProgress(state.level);
  const hunterTitle = equippedHunterTitle({ hunterTitles: savedHunterTitles });
  const equipped = savedHunterInventory?.equipped;
  const artifact = equipped?.artifact ? inventoryItem(equipped.artifact) : undefined;
  const profileTheme = equipped?.["profile-theme"] ? rarityPalettes.legendary : undefined;
  const completedWorkouts = state.workoutHistory.filter(w => !w.partial && w.completedMoves > 0).length;
  const experienceLabel = p.level[0].toUpperCase() + p.level.slice(1);
  const primaryGoalLabel = primaryGoalOptions.find(opt => opt.id === p.primaryGoal)?.label ?? p.primaryGoal;
  const lifestyleLabel = lifestyleOptions.find(opt => opt.id === p.lifestyle)?.label ?? p.lifestyle;
  const appVersion = detectAppVersion();

  async function signOut() {
    if (!user) {
      void navigate({ to: "/auth" });
      return;
    }
    if (!confirm("Sign out and keep this account’s progress on this device?")) return;
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      toast.error(error.message);
      return;
    }
    selectWorkspace("guest");
    window.location.replace("/auth");
  }

  async function wipeMedia() {
    if (!confirm("Permanently delete ALL your progress photos and measurements? This cannot be undone.")) return;
    await deleteAllMedia();
    toast.success("All progress media deleted");
  }

  function pickMode(id: MotivationStyle) {
    if (id === p?.motivation) return;
    setSwitching(id);
    setTimeout(() => {
      setMotivation(id);
      setSwitching(null);
    }, 180);
  }

  return (
    <MobileFrame withNav>
      <div className="space-y-5 pb-[calc(3.5rem+env(safe-area-inset-bottom))]">
        {/* 1. Personal Profile */}
        <section
          aria-label="Personal profile"
          className="rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-2xs"
          style={
            profileTheme
              ? { backgroundColor: profileTheme.background, color: profileTheme.foreground }
              : undefined
          }
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="relative shrink-0">
                <HunterProfileCrest inventory={savedHunterInventory} />
                <span className="absolute -bottom-1 -right-1 rounded-full border-2 border-card bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                  {lex.levelShort(state.level)}
                </span>
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h1 className="truncate text-xl font-bold tracking-tight">{p.displayName}</h1>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      profileTheme
                        ? "border border-current/25"
                        : "border border-border bg-secondary text-secondary-foreground"
                    }`}
                  >
                    {user ? "Signed in" : "Guest"}
                  </span>
                </div>
                <p className={`text-xs font-medium leading-snug ${profileTheme ? "opacity-90" : "text-muted-foreground"}`}>
                  {mode.label} · {experienceLabel} fitness
                </p>
                <p className={`text-[11px] leading-snug ${profileTheme ? "opacity-80" : "text-muted-foreground"}`}>
                  {p.motivation === "hunter"
                    ? `Hunter Rank ${rankInfo.rank} · Lv. ${state.level}`
                    : `${lex.level} · Lv. ${state.level}`}
                </p>
                {hunterTitle && (
                  <p className="inline-flex items-center gap-1 pt-0.5 text-xs font-semibold">
                    {equipped?.["title-decoration"] && <Sparkles size={12} aria-hidden="true" />}
                    <span>{hunterTitle.name}</span>
                  </p>
                )}
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Edit Profile"
              onClick={() => setEditIdentityOpen(true)}
              className="min-h-10 shrink-0 rounded-full px-3 text-xs font-semibold text-foreground hover:bg-secondary hover:text-secondary-foreground"
            >
              <Pencil size={13} aria-hidden="true" className="mr-1" />
              Edit
            </Button>
          </div>

          {artifact && (
            <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-border/70 bg-secondary/45 px-3 py-2 text-card-foreground">
              <ItemPreview item={artifact} />
              <div className="min-w-0 text-xs">
                <p className="text-[11px] text-muted-foreground">Equipped artifact</p>
                <p className="truncate font-semibold">{artifact.name}</p>
              </div>
            </div>
          )}
        </section>

        {/* 2. Fitness Overview */}
        <section aria-label="Fitness overview" className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl border border-border bg-card px-2.5 py-3 text-center text-card-foreground">
            <div className="inline-flex items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Flame size={12} aria-hidden="true" className="text-amber-500 shrink-0" />
              <span>Streak</span>
            </div>
            <p className="mt-0.5 text-lg font-bold tabular-nums">{workoutActivity.streak}d</p>
          </div>
          <div className="rounded-2xl border border-border bg-card px-2.5 py-3 text-center text-card-foreground">
            <div className="inline-flex items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Activity size={12} aria-hidden="true" className="text-primary shrink-0" />
              <span>Workouts</span>
            </div>
            <p className="mt-0.5 text-lg font-bold tabular-nums">{completedWorkouts}</p>
          </div>
          <div className="rounded-2xl border border-border bg-card px-2.5 py-3 text-center text-card-foreground">
            <p className="truncate text-[11px] font-medium text-muted-foreground">{lex.xp}</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums">{state.xp}</p>
          </div>
        </section>

        {/* 3. Featured AI Vision Coach */}
        <section
          aria-label="AI Vision Coach"
          className="rounded-2xl border border-primary/25 bg-card p-4 text-card-foreground shadow-2xs space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <ScanLine size={19} aria-hidden="true" />
              </span>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold tracking-tight">AI Vision Coach</h2>
                  <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-semibold text-secondary-foreground">
                    Beta
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Camera-based exercise tracking and posture cues powered locally on your device. Camera stays off until you start.
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Button
              type="button"
              onClick={() => void navigate({ to: "/ai-training" })}
              className="min-h-11 flex-1 rounded-full text-sm font-semibold"
            >
              <Camera size={15} aria-hidden="true" className="mr-1.5" />
              Start AI Training
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void navigate({ to: "/hunter-workout", search: { screen: "vision" } })}
              className="min-h-11 rounded-full px-3.5 text-xs font-semibold text-foreground hover:bg-secondary hover:text-secondary-foreground"
            >
              Camera posture check
            </Button>
          </div>
        </section>

        {/* 4. Compact Motivation Mode Selector (3 x 2) */}
        <section id="motivation" aria-label="Motivation Mode" className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-bold tracking-tight">Motivation Mode</h2>
            <span className="text-xs text-muted-foreground">Switch anytime</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {MODE_LIST.map(m => {
              const active = p.motivation === m.id;
              const compactName = m.label.replace(/\s+Mode$/i, "");
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => pickMode(m.id)}
                  aria-pressed={active}
                  className={`relative flex min-h-[72px] flex-col justify-between rounded-2xl border p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                    active
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-card text-card-foreground hover:bg-secondary/60"
                  } ${switching === m.id ? "opacity-70" : ""}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={active ? "text-primary" : "text-muted-foreground"}>
                      <TrainingIcon name={m.id} />
                    </span>
                    {active && <Check size={14} aria-hidden="true" className="text-primary shrink-0" />}
                  </div>
                  <div className="min-w-0 pt-1">
                    <p className="truncate text-xs font-semibold leading-tight">{compactName}</p>
                    <p className="truncate text-[10px] text-muted-foreground">{m.shortTag}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Training Preferences */}
        <section aria-label="Training Preferences" className="space-y-2">
          <h2 className="text-base font-bold tracking-tight">Training Preferences</h2>
          <div className="divide-y divide-border rounded-2xl border border-border bg-card text-card-foreground">
            <label className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
              <span className="min-w-0">
                <strong className="block font-medium">Fitness experience</strong>
                <span className="block text-xs text-muted-foreground">Sets exercise difficulty independently of rank</span>
              </span>
              <select
                aria-label="Fitness experience"
                className="quest-select shrink-0 capitalize"
                value={p.level}
                onChange={event => setExperienceLevel(event.target.value as FitnessLevel)}
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </label>

            <PreferenceRow
              icon={<Target size={16} aria-hidden="true" />}
              label="Training goals"
              value={`${primaryGoalLabel} · ${formatGoalLabels(p.goals)}`}
              onClick={() => setEditGoalsOpen(true)}
            />

            <PreferenceRow
              icon={<Dumbbell size={16} aria-hidden="true" />}
              label="Equipment"
              value={formatEquipmentLabels(p.equipment)}
              onClick={() => setEditEquipmentOpen(true)}
            />

            <PreferenceRow
              icon={<SlidersHorizontal size={16} aria-hidden="true" />}
              label="Schedule & recovery"
              value={`${lifestyleLabel} · ${p.wakeTime}–${p.sleepTime} · ${currentPrefs.durationMin}m`}
              onClick={() => setEditScheduleOpen(true)}
            />

            <div className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="font-medium">Hunter’s Gate offers</p>
                <p className="text-xs text-muted-foreground">Show special quests on Training dashboard</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.hunterGate?.enabled ?? true}
                aria-label="Hunter's Gate offers"
                disabled={!state.hunterGate || !gateSaved}
                onClick={() => setGateOffers(!(state.hunterGate?.enabled ?? true))}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 ${
                  (state.hunterGate?.enabled ?? true)
                    ? "border-primary bg-primary"
                    : "border-border bg-secondary"
                }`}
              >
                <span
                  className={`inline-block size-5 rounded-full bg-background shadow-xs transition-transform ${
                    (state.hunterGate?.enabled ?? true) ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            <NavRow
              icon={<Sparkles size={16} aria-hidden="true" />}
              label="Recalibrate system"
              hint="Re-run guided onboarding setup"
              onClick={() => void navigate({ to: "/onboarding" })}
            />
          </div>
        </section>

        {/* 6. Personal Progress */}
        <section aria-label="Personal Progress" className="space-y-2">
          <h2 className="text-base font-bold tracking-tight">Personal Progress</h2>
          <div className="divide-y divide-border rounded-2xl border border-border bg-card text-card-foreground">
            <NavRow
              icon={<Camera size={16} aria-hidden="true" />}
              label="Progress Mirror"
              hint={mirrorEnabled ? "Private on-device photos & timeline · Enabled" : "Private on-device photos & timeline"}
              onClick={() => void navigate({ to: "/progress-mirror" })}
            />
            <NavRow
              icon={<Award size={16} aria-hidden="true" />}
              label="Achievements"
              hint="Milestones and consistency badges"
              onClick={() => void navigate({ to: "/progress-mirror", search: { tab: "achievements" } })}
            />
            <NavRow
              icon={<BarChart3 size={16} aria-hidden="true" />}
              label="Progress Hub"
              hint="Stats, Skills, Hunter Inventory & Titles"
              onClick={() => void navigate({ to: "/progress" })}
            />
          </div>
        </section>

        {/* 7. Appearance */}
        <section aria-label="Appearance" className="space-y-2">
          <h2 className="text-base font-bold tracking-tight">Appearance</h2>
          <div className="rounded-2xl border border-border bg-card px-3.5 py-2.5 text-card-foreground">
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
              <span className="min-w-0">
                <strong className="block font-medium">Color theme</strong>
                <span className="block text-xs text-muted-foreground">Applied across all QuestFit screens</span>
              </span>
              <select
                aria-label="Color theme"
                className="quest-select shrink-0"
                value={state.appearance ?? "light"}
                onChange={e =>
                  setAppearance(
                    e.target.value === "apple-light"
                      ? "apple-light"
                      : e.target.value === "gruvbox"
                        ? "gruvbox"
                        : e.target.value === "light"
                          ? "light"
                          : "default",
                  )
                }
              >
                <option value="apple-light">Apple Light</option>
                <option value="light">QuestFit Light</option>
                <option value="gruvbox">Gruvbox Dark</option>
                <option value="default">System Default</option>
              </select>
            </label>
          </div>
        </section>

        {/* 8. Account & Data */}
        <section aria-label="Account and Data" className="space-y-2">
          <h2 className="text-base font-bold tracking-tight">Account &amp; Data</h2>
          <div className="divide-y divide-border rounded-2xl border border-border bg-card text-card-foreground">
            <div className="flex min-h-12 items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{user ? "Signed-in account" : "Guest profile"}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {user?.email ?? "Saved locally on this device"}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={signOut}
                className="min-h-10 shrink-0 rounded-full px-3 text-xs font-semibold text-foreground hover:bg-secondary hover:text-secondary-foreground"
              >
                {user ? <LogOut size={13} aria-hidden="true" className="mr-1.5" /> : <LogIn size={13} aria-hidden="true" className="mr-1.5" />}
                {user ? "Sign out" : "Sign in"}
              </Button>
            </div>

            <NavRow
              icon={<Database size={16} aria-hidden="true" />}
              label="Backup & Restore"
              hint="Export .qfit archive, Drive file picker, encrypted restore"
              onClick={() => void navigate({ to: "/backup" })}
            />

            <div className="flex items-start gap-3 px-3.5 py-2.5 text-xs text-muted-foreground">
              <ShieldCheck size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
              <p>
                AI camera tracking and optional voice coaching run strictly on-device using offline models and system voices. Microphone audio is never requested and video frames are never uploaded or stored.
              </p>
            </div>
          </div>

          <div className="divide-y divide-border rounded-2xl border border-border bg-card text-card-foreground">
            <NavRow
              icon={<Trash2 size={16} aria-hidden="true" />}
              label="Delete Progress Mirror media"
              hint="Permanently remove local photos and measurements"
              onClick={wipeMedia}
            />
            <NavRow
              icon={<RefreshCcw size={16} aria-hidden="true" />}
              label="Reset all progress"
              hint="Wipe local workouts, XP, and quests on this device"
              onClick={() => {
                if (confirm("Wipe all local progress?")) resetAll();
              }}
            />
          </div>
        </section>

        {/* 9. About QuestFit */}
        <section
          aria-label="About QuestFit"
          className="rounded-2xl border border-border bg-card p-3.5 text-xs text-muted-foreground space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Info size={14} aria-hidden="true" className="text-primary" />
              About QuestFit
            </span>
            <span className="rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-semibold tabular-nums text-secondary-foreground">
              v{appVersion}
            </span>
          </div>
          <p>
            Offline-first training companion. Artwork base by GymMane (InlitX); on-device pose tracking powered by MediaPipe Pose Landmarker (Apache-2.0).
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 font-medium text-foreground">
            <a href="/gymmane/CREDITS.md" className="underline underline-offset-4">
              Artwork credits &amp; licenses
            </a>
            <a href="/vision/LICENSE.txt" className="underline underline-offset-4">
              MediaPipe license (Apache-2.0)
            </a>
            <a href="/fonts/LICENSES.txt" className="underline underline-offset-4">
              Font licenses (SIL OFL 1.1)
            </a>
            <Link to="/backup" className="underline underline-offset-4">
              Offline backup options
            </Link>
          </div>
        </section>
      </div>

      <ProfileIdentityDialog
        open={editIdentityOpen}
        onOpenChange={setEditIdentityOpen}
        profile={p}
        onSave={setProfile}
      />
      <ProfileEquipmentDialog
        open={editEquipmentOpen}
        onOpenChange={setEditEquipmentOpen}
        equipment={p.equipment}
        onSave={equipment => setProfile({ ...p, equipment })}
      />
      <ProfileGoalsDialog
        open={editGoalsOpen}
        onOpenChange={setEditGoalsOpen}
        profile={p}
        onSave={setProfile}
      />
      <ProfileScheduleDialog
        open={editScheduleOpen}
        onOpenChange={setEditScheduleOpen}
        profile={p}
        preferences={currentPrefs}
        onSave={(nextProfile, nextPrefs) => {
          setProfile(nextProfile);
          setTrainingPreferences({ ...nextPrefs, updatedOn: today });
        }}
      />
    </MobileFrame>
  );
}

function PreferenceRow({
  icon,
  label,
  value,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="flex shrink-0 items-center gap-2.5 text-sm font-medium text-foreground">
        <span className="text-primary">{icon}</span>
        {label}
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-right text-xs text-muted-foreground">
        <span className="break-words line-clamp-2">{value}</span>
        <ChevronRight size={15} aria-hidden="true" className="shrink-0" />
      </span>
    </button>
  );
}

function NavRow({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
          {icon}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-foreground">{label}</span>
          {hint && <span className="block truncate text-xs text-muted-foreground">{hint}</span>}
        </span>
      </span>
      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
    </button>
  );
}
