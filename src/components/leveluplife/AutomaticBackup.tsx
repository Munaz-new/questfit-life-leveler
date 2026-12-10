import { workspaceKey } from "@/lib/leveluplife/workspace";
import { useEffect } from "react";
import { useApp } from "@/lib/leveluplife/store";
import { isGuestMode } from "@/lib/leveluplife/guest";
import { supabase } from "@/integrations/supabase/client";
import { createBackup } from "@/lib/leveluplife/backup";
import { backupDestinationStatus, isQuestFitAndroid, updateBackupDestination } from "@/lib/leveluplife/saveDeviceFile";

const DAY = 24 * 60 * 60 * 1000;

export function AutomaticBackup() {
  const { hydrated, state } = useApp();
  useEffect(() => {
    if (!hydrated || !state.onboarded || !isQuestFitAndroid()) return;
    let running = false;
    let lastAttempt = 0;
    async function run() {
      if (running || document.visibilityState === "hidden" || Date.now() - lastAttempt < 60 * 60 * 1000) return;
      running = true;
      try {
        const status = await backupDestinationStatus();
        if (!status.connected || !status.auto || Date.now() - Date.parse(status.lastWritten) < DAY) return;
        const scope = isGuestMode() ? "guest" : (await supabase.auth.getSession()).data.session?.user.id;
        if (!scope || scope !== status.scope) return;
        lastAttempt = Date.now();
        const { blob } = await createBackup(scope, false, "");
        await updateBackupDestination(blob, scope);
        localStorage.removeItem(workspaceKey("questfit.backup.autoError"));
      } catch (error) {
        lastAttempt = Date.now();
        try { localStorage.setItem(workspaceKey("questfit.backup.autoError"), error instanceof Error ? error.message : "Automatic backup failed."); } catch { }
      } finally { running = false; window.dispatchEvent(new Event("questfit:backup-updated")); }
    }
    void run();
    const timer = window.setInterval(() => void run(), 60 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === "visible") void run(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [hydrated, state.onboarded]);
  return null;
}
