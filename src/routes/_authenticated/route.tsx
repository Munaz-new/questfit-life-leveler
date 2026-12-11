import { HunterPromotionCelebration } from "@/components/leveluplife/HunterPromotionCelebration";
import { AutomaticBackup } from "@/components/leveluplife/AutomaticBackup";
import { useEffect, useState } from "react";
import { confirmLegacyAccount, selectWorkspace } from "@/lib/leveluplife/workspace";
import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { useApp } from "@/lib/leveluplife/store";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { accountSignInAvailable, isGuestMode } from "@/lib/leveluplife/guest";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    if (isGuestMode()) return { user: null, guestAccess: true };
    if (!accountSignInAvailable) return { user: null, guestAccess: false };
    if (navigator.onLine) {
      const { data, error } = await supabase.auth.getUser();
      if (!error || !isAuthRetryableFetchError(error)) return { user: data.user, guestAccess: false };
    }
    // A locally persisted session identifies the user's offline workspace.
    const { data } = await supabase.auth.getSession();
    return { user: data.session?.user ?? null, guestAccess: false };
  },
  component: AppAccess,
});

function AppAccess() {
  const { user, guestAccess } = Route.useRouteContext();
  const { hydrated } = useApp();
  const scope = user?.id ?? (guestAccess ? "guest" : null);
  const [ready, setReady] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!hydrated || !scope) return;
    try {
      if (selectWorkspace(scope, user ? confirmLegacyAccount : undefined)) window.location.reload();
      else setReady(scope);
    } catch { setError(true); }
  }, [scope, hydrated, user]);
  useEffect(() => {
    if (!user || !accountSignInAvailable) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (event === "SIGNED_IN" && session?.user.id !== user.id))
        window.location.replace("/auth");
    });
    return () => data.subscription.unsubscribe();
  }, [user]);
  if (error) return <p role="alert">Could not open this profile. Reopen QuestFit after checking device storage.</p>;
  if (!hydrated) return null;
  if (!scope) return <Navigate to="/auth" replace />;
  return ready === scope ? <><Outlet /><HunterPromotionCelebration /><AutomaticBackup /><GateSchedule /></> : null;
}


function GateSchedule() {
  const { state, refreshGate } = useApp();
  useEffect(() => {
    if (!state.onboarded) return;
    refreshGate();
    const interval = window.setInterval(refreshGate, 30_000);
    window.addEventListener("focus", refreshGate);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshGate);
    };
  }, [state.onboarded, refreshGate]);
  return null;
}
