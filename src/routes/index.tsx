import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { accountSignInAvailable, isGuestMode, setGuestMode } from "@/lib/leveluplife/guest";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/lib/leveluplife/store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LevelUp Life — Turn Your Real Life Into Character Progression" },
      { name: "description", content: "An adaptive home fitness system. Quests, XP, skills — built for your real life." },
    ],
  }),
  component: Splash,
});

function Splash() {
  const navigate = useNavigate();
  const { hydrated, state } = useApp();

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    async function open() {
      if (state.onboarded && state.profile?.isGuest && !isGuestMode()) {
        // Recover an existing guest at launch, while keeping explicit sign-in accessible.
        const session = accountSignInAvailable ? await supabase.auth.getSession() : null;
        if (!active) return;
        if (!session?.data.session && !session?.error) setGuestMode(true);
      }
      if (active) void navigate({ to: state.onboarded ? "/home" : "/auth", replace: true });
    }
    void open().catch(() => { if (active) void navigate({ to: "/auth", replace: true }); });
    return () => { active = false; };
  }, [navigate, hydrated, state.onboarded, state.profile?.isGuest]);

  return <div role="status" className="studio studio-loading">Opening QuestFit…</div>;
}
