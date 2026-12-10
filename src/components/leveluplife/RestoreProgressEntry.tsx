import { useState } from "react";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { inspectBackup, restoreBackup } from "@/lib/leveluplife/backup";
import { setGuestMode } from "@/lib/leveluplife/guest";

export function RestoreProgressEntry({ scope }: { scope: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof inspectBackup>> | null>(null);
  const [busy, setBusy] = useState(false);

  async function inspect() {
    if (!file) return;
    setBusy(true);
    try { setPreview(await inspectBackup(file, password)); }
    catch (error) { setPreview(null); toast.error(error instanceof Error ? error.message : "Could not read backup."); }
    finally { setBusy(false); }
  }

  async function restore() {
    if (!preview || preview.data.scope !== scope || !window.confirm("Restore this QuestFit progress on this device? Existing device data will be saved as a recovery snapshot first.")) return;
    setBusy(true);
    try {
      await restoreBackup(preview.data, scope);
      if (scope === "guest") setGuestMode(true);
      window.location.replace("/");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Restore failed; existing data was kept."); setBusy(false); }
  }

  return <div className="space-y-3 rounded-2xl border border-border bg-secondary p-4 text-foreground">
    <p className="text-sm font-semibold">Restore my progress</p>
    <p className="text-xs text-muted-foreground">Choose your QuestFit backup from this device or Google Drive. You may need to select it again after reinstalling Android or changing devices.</p>
    <input aria-label="QuestFit backup file" type="file" disabled={busy} accept=".qfit,.json,application/json,application/octet-stream" className="quest-select w-full text-sm" onChange={event => { setFile(event.target.files?.[0] ?? null); setPreview(null); }} />
    <input aria-label="Backup password, if encrypted" type="password" autoComplete="off" placeholder="Password, if encrypted" disabled={busy} value={password} onChange={event => { setPassword(event.target.value); setPreview(null); }} className="quest-select w-full" />
    <Button type="button" variant="outline" disabled={!file || busy} onClick={inspect} className="w-full"><FileUp /> Preview backup</Button>
    {preview && <div className="space-y-2 text-xs">
      <p>{preview.data.appState.profile?.displayName ?? "QuestFit profile"} · {preview.summary.workouts} workouts · {preview.summary.xpAwards} XP awards · {preview.summary.photos} photos</p>
      {preview.data.scope !== scope && <p className="text-destructive">This backup belongs to {preview.data.scope === "guest" ? "a guest profile" : "a signed-in account"}. {scope === "guest" ? "Sign into the original account first, then restore during profile setup." : "Switch to the matching account before restoring."}</p>}
      <Button type="button" disabled={busy || preview.data.scope !== scope} onClick={restore} className="w-full">Confirm restore</Button>
    </div>}
  </div>;
}
