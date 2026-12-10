import { confirmLegacyAccount, selectWorkspace } from "@/lib/leveluplife/workspace";
import { isQuestFitAndroid } from "@/lib/leveluplife/saveDeviceFile";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";


import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useApp } from "@/lib/leveluplife/store";
import { accountSignInAvailable, setGuestMode } from "@/lib/leveluplife/guest";
import { RestoreProgressEntry } from "@/components/leveluplife/RestoreProgressEntry";
import { Activity, ArrowRight, ChevronLeft, ChevronRight, Mail } from "lucide-react";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { from?: "mirror" } =>
    search.from === "mirror" ? { from: "mirror" } : {},
  head: () => ({ meta: [{ title: "Training studio — QuestFit" }] }),
  component: Auth,
});

const movements = [
  { name: "Deadlift", slug: "deadlift", equipment: "Barbell", pattern: "Hip hinge" },
  { name: "Goblet squat", slug: "goblet-squat", equipment: "Dumbbell", pattern: "Squat" },
  { name: "Bench press", slug: "bench-press", equipment: "Barbell", pattern: "Horizontal push" },
];

function Auth() {
  const navigate = useNavigate();
  const { state, hydrated } = useApp();
  const { from } = Route.useSearch();
  const accountDestination = from === "mirror" ? "/progress-mirror" : state.onboarded ? "/home" : "/onboarding";
  const callback = () => isQuestFitAndroid() ? "app.questfit.mobile://auth/callback" : new URL(from === "mirror" ? "/auth?from=mirror" : "/auth", window.location.origin).href;
  const [mode, setMode] = useState<"intro" | "email" | "restore">("intro");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const [index, setIndex] = useState(0);
  const movement = movements[index];

  function openGuest(restore = false) {
    try {
      const changed = selectWorkspace("guest", () => window.confirm("This older profile has no saved account type. Open it as your guest profile? Cancel keeps it separate."));
      if (!setGuestMode(true)) {
        if (changed) throw new Error("Device storage is unavailable.");
        toast.error("Guest access is temporary until device storage is available.");
      }
      if (changed) window.location.replace(restore ? "/auth?restore=1" : "/");
      else if (restore) setMode("restore");
      else navigate({ to: state.onboarded ? "/home" : "/onboarding" });
    } catch { toast.error("Could not open the guest profile. Check device storage and try again."); }
  }
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get("restore") === "1") setMode("restore");
    if (query.get("signin") === "failed" || query.has("error")) toast.error("Google sign-in was cancelled or declined.", { id: "google-sign-in" });
  }, []);

  useEffect(() => {
    if (!accountSignInAvailable || !hydrated) return;
    let active = true;
    const completing = new URLSearchParams(window.location.search).has("code");
    let returnToMirror = from === "mirror";
    try { returnToMirror ||= sessionStorage.getItem("questfit.auth.return") === "mirror"; } catch { }
    const destination = returnToMirror ? "/progress-mirror" : accountDestination;
    function openAccount(id: string) {
      if (!active) return;
      try {
        const changed = selectWorkspace(id, confirmLegacyAccount);
        if (!setGuestMode(false)) throw new Error("Device storage unavailable.");
        active = false;
        try { sessionStorage.removeItem("questfit.auth.return"); } catch { }
        if (changed) window.location.replace(returnToMirror ? "/auth?from=mirror" : "/");
        else navigate({ to: destination, replace: true });
      } catch { toast.error("Could not open the account profile. Check device storage and try again."); }
    }
    supabase.auth.getSession().then(({ data, error }) => {
      if (active && (error || (completing && !data.session)))
        toast.error("Sign-in could not be completed. Try Google again on this device.", { id: "google-sign-in" });
      if (data.session) openAccount(data.session.user.id);
    }).catch(() => { if (active) toast.error("Could not restore your session"); });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) openAccount(session.user.id);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [navigate, accountDestination, hydrated, from]);

  async function google() {
    setLoading(true);
    try {
      try {
        if (from === "mirror") sessionStorage.setItem("questfit.auth.return", "mirror");
        else sessionStorage.removeItem("questfit.auth.return");
      } catch { }
      const r = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback() } });
      if (r.error) toast.error("Google sign-in failed");
    } catch {
      toast.error("Google sign-in failed");
    } finally {
      setLoading(false);
    }
  }

  async function emailSubmit(create: boolean) {
    if (!email || !password) return toast.error("Email + password required");
    setLoading(true);
    try {
      const { data, error } = await (create
        ? supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: new URL("/auth", window.location.origin).href },
          })
        : supabase.auth.signInWithPassword({ email, password }));
      if (error) return toast.error(error.message);
      if (!data.session) toast.success("Check your email to confirm your account.");
    } catch {
      toast.error("Could not complete email sign-in. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="studio">
      <header className="studio-header"><span className="studio-brand"><Activity aria-hidden="true" /> QuestFit</span><span>Training studio</span></header>
      <div className="studio-layout">
        <section className="studio-intro">
          <h1>Your personal<br /><em>training studio.</em></h1>
          <p>Build a routine, learn each movement, and track your progress with every session.</p>
          <div className="studio-actions">
          {mode === "intro" ? (
            <>
              <Button variant="outline" onClick={google} disabled={loading || !accountSignInAvailable}
                aria-describedby={accountSignInAvailable ? undefined : "google-status"} className="h-12 w-full rounded-2xl text-base">
                <svg aria-hidden="true" viewBox="0 0 48 48" width="20" height="20">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                  <path fill="#FBBC05" d="M10.53 28.59A14.3 14.3 0 0 1 9.8 24c0-1.6.25-3.14.73-4.59l-7.98-6.19A23.7 23.7 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78l7.97-6.19z"/>
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.17 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                </svg> Continue with Google
              </Button>
              {!accountSignInAvailable && <small id="google-status">Google sign-in is unavailable in this build. Guest backup and restore work offline.</small>}
              {accountSignInAvailable && (
                  <Button
                    variant="outline"
                    disabled={loading}
                    onClick={() => setMode("email")}
                    className="glass h-12 w-full rounded-2xl border-white/10 text-base font-medium hover:bg-white/5"
                  >
                    <Mail className="mr-2 h-4 w-4" /> Continue with email
                  </Button>
              )}
              <Button
                variant={accountSignInAvailable ? "ghost" : "default"}
                disabled={loading}
                onClick={() => openGuest()}
                className="h-12 w-full rounded-2xl text-base"
              >
                Continue as guest <ArrowRight aria-hidden="true" />
              </Button>
              <Button type="button" variant="outline" onClick={() => openGuest(true)} className="h-12 w-full rounded-2xl text-base">Restore my progress</Button>
            </>
          ) : mode === "restore" ? (
            <div className="space-y-2"><RestoreProgressEntry scope="guest" /><button type="button" onClick={() => setMode("intro")} className="min-h-11 w-full text-sm text-muted-foreground">← Back</button></div>
          ) : (
            <div className="glass space-y-3 rounded-2xl p-4">
              <Input aria-label="Email address" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" type="email" className="h-11 rounded-xl border-white/10 bg-white/5" />
              <Input aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" type="password" className="h-11 rounded-xl border-white/10 bg-white/5" />
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => emailSubmit(false)} disabled={loading} className="h-11 rounded-xl bg-gradient-primary font-semibold text-[var(--primary-foreground)]">Sign in</Button>
                <Button onClick={() => emailSubmit(true)} disabled={loading} variant="outline" className="h-11 rounded-xl border-white/10 bg-white/5">Create</Button>
              </div>
              <button onClick={() => setMode("intro")} className="w-full pt-1 text-xs text-muted-foreground hover:text-foreground">← back</button>
            </div>
          )}
          </div>

          <small>Guest progress is saved on this device.</small>
        </section>
        <section className="movement-card" aria-label="Exercise library preview">
          <header><span>Movement library</span><span>{String(index + 1).padStart(2, "0")} / 03</span></header>
          <div className="movement-plate"><img src={`/gymmane/exercises/${movement.slug}.svg#still`} alt={movement.name + " exercise illustration"} /></div>
          <footer><div aria-live="polite"><p>{movement.equipment} · {movement.pattern}</p><h2>{movement.name}</h2></div>
          <div className="movement-controls">{[-1, 1].map(delta => <button key={delta} type="button" aria-label={delta < 0 ? "Previous exercise" : "Next exercise"} onClick={() => setIndex((i) => (i + delta + movements.length) % movements.length)}>{delta < 0 ? <ChevronLeft /> : <ChevronRight />}</button>)}</div></footer>
        </section>
      </div>
    </main>
  );
}
