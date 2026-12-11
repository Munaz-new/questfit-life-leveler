import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  equipmentOptions,
  goalOptions,
  lifestyleOptions,
  primaryGoalOptions,
  roomSizeOptions,
  scheduleOptions,
} from "@/lib/leveluplife/data";
import type { EquipmentItem, Goal, TrainingPreferences, UserProfile } from "@/lib/leveluplife/types";

export function formatEquipmentLabels(items: EquipmentItem[]): string {
  if (!items.length) return "Nothing yet";
  const mapped = items.map(id => equipmentOptions.find(opt => opt.id === id)?.label ?? id);
  return mapped.join(", ");
}

export function formatGoalLabels(items: Goal[]): string {
  if (!items.length) return "None selected";
  return items.map(id => goalOptions.find(opt => opt.id === id)?.label ?? id).join(", ");
}

export function ProfileIdentityDialog({
  open,
  onOpenChange,
  profile,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: UserProfile;
  onSave: (next: UserProfile) => void;
}) {
  const [name, setName] = useState(profile.displayName);
  const [gender, setGender] = useState<UserProfile["gender"]>(profile.gender);

  useEffect(() => {
    if (open) {
      setName(profile.displayName);
      setGender(profile.gender);
    }
  }, [open, profile]);

  const trimmed = name.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl border-border bg-card p-5 text-card-foreground">
        <div className="flex items-start justify-between gap-2">
          <div>
            <DialogTitle className="text-lg font-bold">Edit Profile</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Update how your name and default demo preferences appear locally.
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close edit profile"
              className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        <form
          className="space-y-4 pt-1"
          onSubmit={event => {
            event.preventDefault();
            if (!trimmed) return;
            onSave({ ...profile, displayName: trimmed, gender });
            onOpenChange(false);
          }}
        >
          <label className="block space-y-1 text-xs font-medium">
            <span>Display name</span>
            <Input
              value={name}
              maxLength={40}
              required
              onChange={event => setName(event.target.value)}
              className="min-h-11 bg-background text-foreground"
            />
          </label>

          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium">Default exercise demo style</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "male", label: "Male" },
                  { id: "female", label: "Female" },
                ] as const
              ).map(option => {
                const active = gender === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setGender(option.id)}
                    className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-secondary text-secondary-foreground"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-11 flex-1 rounded-xl text-foreground hover:bg-secondary hover:text-secondary-foreground"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!trimmed} className="min-h-11 flex-1 rounded-full font-semibold">
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ProfileEquipmentDialog({
  open,
  onOpenChange,
  equipment,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  equipment: EquipmentItem[];
  onSave: (next: EquipmentItem[]) => void;
}) {
  const [selected, setSelected] = useState<EquipmentItem[]>(equipment);

  useEffect(() => {
    if (open) setSelected(equipment);
  }, [open, equipment]);

  function toggle(id: EquipmentItem) {
    if (id === "none") {
      setSelected(["none"]);
      return;
    }
    setSelected(prev => {
      const withoutNone = prev.filter(item => item !== "none");
      const next = withoutNone.includes(id)
        ? withoutNone.filter(item => item !== id)
        : [...withoutNone, id];
      return next.length ? next : ["none"];
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl border-border bg-card p-5 text-card-foreground">
        <div className="flex items-start justify-between gap-2">
          <div>
            <DialogTitle className="text-lg font-bold">Available Equipment</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Personalized daily workouts and special quests adapt to what you have on hand.
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close equipment preferences"
              className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        <div className="space-y-2 py-1">
          {equipmentOptions.map(option => {
            const active = selected.includes(option.id);
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggle(option.id)}
                className={`flex min-h-11 w-full items-center justify-between rounded-xl border px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-card text-foreground hover:bg-secondary"
                }`}
              >
                <span>{option.label}</span>
                {active && <Check size={16} aria-hidden="true" className="text-primary" />}
              </button>
            );
          })}
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="min-h-11 flex-1 rounded-xl text-foreground hover:bg-secondary hover:text-secondary-foreground"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => {
              onSave(selected.length ? selected : ["none"]);
              onOpenChange(false);
            }}
            className="min-h-11 flex-1 rounded-full font-semibold"
          >
            Save equipment
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ProfileGoalsDialog({
  open,
  onOpenChange,
  profile,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: UserProfile;
  onSave: (next: UserProfile) => void;
}) {
  const [primaryGoal, setPrimaryGoal] = useState(profile.primaryGoal);
  const [goals, setGoals] = useState<Goal[]>(profile.goals);

  useEffect(() => {
    if (open) {
      setPrimaryGoal(profile.primaryGoal);
      setGoals(profile.goals);
    }
  }, [open, profile]);

  function toggleGoal(id: Goal) {
    setGoals(prev => (prev.includes(id) ? (prev.length > 1 ? prev.filter(g => g !== id) : prev) : [...prev, id]));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border-border bg-card p-5 text-card-foreground">
        <div className="flex items-start justify-between gap-2">
          <div>
            <DialogTitle className="text-lg font-bold">Training Goals</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Choose your main training focus and supporting priorities.
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close training goals"
              className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        <div className="space-y-4">
          <label className="block space-y-1 text-xs font-medium">
            <span>Primary goal</span>
            <select
              value={primaryGoal}
              onChange={event => setPrimaryGoal(event.target.value as UserProfile["primaryGoal"])}
              className="quest-select min-h-11 w-full"
            >
              {primaryGoalOptions.map(option => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2">
            <p className="text-xs font-medium">Supporting goals</p>
            <div className="flex flex-wrap gap-2">
              {goalOptions.map(option => {
                const active = goals.includes(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleGoal(option.id)}
                    className={`min-h-10 rounded-full border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-secondary text-secondary-foreground"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-11 flex-1 rounded-xl text-foreground hover:bg-secondary hover:text-secondary-foreground"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                onSave({ ...profile, primaryGoal, goals });
                onOpenChange(false);
              }}
              className="min-h-11 flex-1 rounded-full font-semibold"
            >
              Save goals
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ProfileScheduleDialog({
  open,
  onOpenChange,
  profile,
  preferences,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: UserProfile;
  preferences: TrainingPreferences;
  onSave: (nextProfile: UserProfile, nextPrefs: TrainingPreferences) => void;
}) {
  const [lifestyle, setLifestyle] = useState(profile.lifestyle);
  const [schedule, setSchedule] = useState(profile.schedule);
  const [roomSize, setRoomSize] = useState(profile.roomSize);
  const [wakeTime, setWakeTime] = useState(profile.wakeTime);
  const [sleepTime, setSleepTime] = useState(profile.sleepTime);
  const [sittingHours, setSittingHours] = useState(profile.sittingHours);
  const [energy, setEnergy] = useState(profile.energy);
  const [stress, setStress] = useState(profile.stress);
  const [durationMin, setDurationMin] = useState<TrainingPreferences["durationMin"]>(preferences.durationMin);
  const [focus, setFocus] = useState<TrainingPreferences["focus"]>(preferences.focus);

  useEffect(() => {
    if (open) {
      setLifestyle(profile.lifestyle);
      setSchedule(profile.schedule);
      setRoomSize(profile.roomSize);
      setWakeTime(profile.wakeTime);
      setSleepTime(profile.sleepTime);
      setSittingHours(profile.sittingHours);
      setEnergy(profile.energy);
      setStress(profile.stress);
      setDurationMin(preferences.durationMin);
      setFocus(preferences.focus);
    }
  }, [open, profile, preferences]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border-border bg-card p-5 text-card-foreground">
        <div className="flex items-start justify-between gap-2">
          <div>
            <DialogTitle className="text-lg font-bold">Lifestyle, Schedule &amp; Recovery</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Guides workout pacing, daily quest windows, and session length.
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close schedule preferences"
              className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </DialogClose>
        </div>

        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 font-medium">
              <span>Lifestyle</span>
              <select
                value={lifestyle}
                onChange={e => setLifestyle(e.target.value as UserProfile["lifestyle"])}
                className="quest-select min-h-11 w-full"
              >
                {lifestyleOptions.map(opt => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
              </select>
            </label>
            <label className="space-y-1 font-medium">
              <span>Schedule</span>
              <select
                value={schedule}
                onChange={e => setSchedule(e.target.value as UserProfile["schedule"])}
                className="quest-select min-h-11 w-full"
              >
                {scheduleOptions.map(opt => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 font-medium">
              <span>Wake time</span>
              <input
                type="time"
                value={wakeTime}
                onChange={e => setWakeTime(e.target.value)}
                className="quest-select min-h-11 w-full px-2.5"
              />
            </label>
            <label className="space-y-1 font-medium">
              <span>Sleep time</span>
              <input
                type="time"
                value={sleepTime}
                onChange={e => setSleepTime(e.target.value)}
                className="quest-select min-h-11 w-full px-2.5"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 font-medium">
              <span>Session duration</span>
              <select
                value={durationMin}
                onChange={e => setDurationMin(Number(e.target.value) as TrainingPreferences["durationMin"])}
                className="quest-select min-h-11 w-full"
              >
                {[5, 10, 20, 30, 40].map(m => <option key={m} value={m}>{m} min</option>)}
              </select>
            </label>
            <label className="space-y-1 font-medium">
              <span>Focus / recovery</span>
              <select
                value={focus}
                onChange={e => setFocus(e.target.value as TrainingPreferences["focus"])}
                className="quest-select min-h-11 w-full"
              >
                <option value="balanced">Balanced</option>
                <option value="strength">Strength</option>
                <option value="endurance">Endurance</option>
                <option value="mobility">Mobility &amp; recovery</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-1 font-medium">
              <span>Sitting (h/d)</span>
              <input
                type="number"
                min={0}
                max={16}
                value={sittingHours}
                onChange={e => setSittingHours(Math.max(0, Math.min(16, Number(e.target.value) || 0)))}
                className="quest-select min-h-11 w-full px-2.5"
              />
            </label>
            <label className="space-y-1 font-medium">
              <span>Energy (1–5)</span>
              <select
                value={energy}
                onChange={e => setEnergy(Number(e.target.value))}
                className="quest-select min-h-11 w-full"
              >
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}/5</option>)}
              </select>
            </label>
            <label className="space-y-1 font-medium">
              <span>Stress (1–5)</span>
              <select
                value={stress}
                onChange={e => setStress(Number(e.target.value))}
                className="quest-select min-h-11 w-full"
              >
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}/5</option>)}
              </select>
            </label>
          </div>

          <label className="block space-y-1 font-medium">
            <span>Workout space</span>
            <select
              value={roomSize}
              onChange={e => setRoomSize(e.target.value as UserProfile["roomSize"])}
              className="quest-select min-h-11 w-full"
            >
              {roomSizeOptions.map(opt => <option key={opt.id} value={opt.id}>{opt.label} ({opt.hint})</option>)}
            </select>
          </label>
        </div>

        <div className="flex gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="min-h-11 flex-1 rounded-xl text-foreground hover:bg-secondary hover:text-secondary-foreground"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => {
              onSave(
                { ...profile, lifestyle, schedule, roomSize, wakeTime, sleepTime, sittingHours, energy, stress },
                { ...preferences, durationMin, focus },
              );
              onOpenChange(false);
            }}
            className="min-h-11 flex-1 rounded-full font-semibold"
          >
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
