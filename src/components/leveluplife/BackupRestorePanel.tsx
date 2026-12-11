import { workspaceKey } from "@/lib/leveluplife/workspace";
import { useEffect, useState } from "react";
import { Download, FileUp, LockKeyhole, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GlassCard, SectionTitle } from "./Shell";
import { createBackup, inspectBackup, lastExportDate, loadRecoverySnapshot, recordExportDate, restoreBackup } from "@/lib/leveluplife/backup";
import { backupDestinationStatus, connectBackupDestination, disconnectBackupDestination, isQuestFitAndroid,
  saveDeviceFile, setAutomaticBackup, updateBackupDestination, type AndroidBackupStatus } from "@/lib/leveluplife/saveDeviceFile";

function readableDate(value: string | null, withTime = false) {
  if (!value) return "None on this device";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } as const : {}) }).format(date);
}
function backupError(message: string) { toast.error(message, { id: "backup-feedback" }); }
const sizeLabel = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
type Preview = Awaited<ReturnType<typeof inspectBackup>>;

export function BackupRestorePanel({ scope }: { scope: string }) {
  const [includePhotos, setIncludePhotos] = useState(false);
  const [encrypt, setEncrypt] = useState(false);
  const [exportPassword, setExportPassword] = useState("");
  const [restorePassword, setRestorePassword] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastExport, setLastExport] = useState(lastExportDate);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [destination, setDestination] = useState<AndroidBackupStatus | null>(null);

  useEffect(() => {
    if (!isQuestFitAndroid()) return;
    let active = true;
    const refresh = () => { void backupDestinationStatus().then(status => { if (active) setDestination(status); }).catch(() => {}); };
    refresh();
    window.addEventListener("questfit:backup-updated", refresh);
    return () => { active = false; window.removeEventListener("questfit:backup-updated", refresh); };
  }, []);

  async function writeConnected(change: boolean) {
    setBusy(true);
    try {
      const { blob } = await createBackup(scope, false, "");
      if (change) await connectBackupDestination(blob, scope);
      else await updateBackupDestination(blob, scope);
      const status = await backupDestinationStatus();
      setDestination(status);
      if (!status.connected || status.scope !== scope) throw new Error("The file was written, but this provider did not retain write access. Use manual backup.");
      try { localStorage.removeItem(workspaceKey("questfit.backup.autoError")); } catch { }
      toast.success("Backup file updated. Cloud synchronization is not confirmed by QuestFit.");
    } catch (error) {
      try { setDestination(await backupDestinationStatus()); } catch { /* Keep last known status. */ }
      backupError(error instanceof Error ? error.message : "Could not write backup.");
    } finally { setBusy(false); }
  }

  async function toggleAuto(enabled: boolean) {
    try { setDestination(await setAutomaticBackup(scope, enabled)); }
    catch (error) { backupError(error instanceof Error ? error.message : "Could not change automatic backup."); }
  }

  async function disconnect() {
    if (!window.confirm("Disconnect this backup destination? The saved file will remain yours.")) return;
    try { setDestination(await disconnectBackupDestination(scope)); try { localStorage.removeItem(workspaceKey("questfit.backup.autoError")); } catch { } }
    catch (error) { backupError(error instanceof Error ? error.message : "Could not disconnect backup."); }
  }

  async function exportBackup() {
    if (encrypt && exportPassword.length < 8) return;
    setBusy(true);
    try {
      const { blob, summary } = await createBackup(scope, includePhotos, encrypt ? exportPassword : "");
      const confirmed = await saveDeviceFile(blob, "QuestFit-Backup.qfit");
      if (confirmed) {
        try { recordExportDate(); setLastExport(lastExportDate()); }
        catch { /* The saved file is still valid if device metadata is full. */ }
      }
      setLastSummary(`${sizeLabel(blob.size)} · ${summary.workouts} workouts · ${summary.studioSessions} Studio sessions · ${summary.mirrorEntries} Mirror entries · ${summary.photos} photos`);
      toast.success(confirmed ? "Backup saved." : "Backup download started. Confirm it in your browser’s downloads.");
    } catch (error) { backupError(error instanceof Error ? error.message : "Could not create backup."); }
    finally { setBusy(false); }
  }

  async function previewBackup() {
    if (!selectedFile) return;
    setBusy(true);
    try {
      const next = await inspectBackup(selectedFile, restorePassword);
      setPreview(next);
    } catch (error) { setPreview(null); backupError(error instanceof Error ? error.message : "Could not read backup."); }
    finally { setBusy(false); }
  }

  async function confirmRestore() {
    if (!preview) return;
    if (!window.confirm("Replace this device’s QuestFit data with the previewed backup? A local recovery snapshot will be saved first.")) return;
    setBusy(true);
    try {
      await restoreBackup(preview.data, scope);
      window.location.replace("/");
    } catch (error) { backupError(error instanceof Error ? error.message : "Restore failed; existing data was kept."); setBusy(false); }
  }

  return (
    <section aria-label="Backup and restore" className="mb-5 [&_input]:scroll-mb-[calc(108px+env(safe-area-inset-bottom))] [&_button]:scroll-mb-[calc(108px+env(safe-area-inset-bottom))]">
      <SectionTitle hint="private and offline">Backup &amp; Restore</SectionTitle>
      <GlassCard className="space-y-4">
        <div className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /><p>Only your QuestFit fitness data is included. Choose a device folder or your own Google Drive in Android’s file picker. No QuestFit cloud account is needed.</p></div>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={includePhotos} onChange={event => setIncludePhotos(event.target.checked)} /> Include Progress Mirror photos</label>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={encrypt} onChange={event => setEncrypt(event.target.checked)} /> Encrypt with a password</label>
        {encrypt && <div><label htmlFor="backup-password" className="text-xs text-muted-foreground">Backup password (8+ characters)</label><input id="backup-password" type="password" autoComplete="new-password" value={exportPassword} onChange={event => setExportPassword(event.target.value)} className="quest-select mt-1 w-full" /><p className="mt-1 text-xs text-muted-foreground"><LockKeyhole className="mr-1 inline h-3.5 w-3.5" />Losing this password may make the backup unrecoverable. It is never saved in the file.</p></div>}
        <Button type="button" onClick={exportBackup} disabled={busy || (encrypt && exportPassword.length < 8)} className="w-full"><Download /> Create backup and choose location</Button>
        <div className="text-xs text-muted-foreground"><p>Last confirmed manual Android export: {readableDate(lastExport, true)}</p>{lastSummary && <p className="mt-1">Latest prepared backup: {lastSummary}</p>}</div>
        {isQuestFitAndroid() && <div className="rounded-xl border border-border bg-secondary p-3 text-sm">
          <p className="font-semibold">Remember a backup file</p>
          <p className="mt-1 text-xs text-muted-foreground">Choose a device or Drive document once. QuestFit can update it while the app is open if the provider keeps write access. Automatic files exclude photos and are unencrypted; use manual password protection for sensitive backups.</p>
          <p className="mt-2 text-xs">{destination?.connected && destination.scope === scope ? destination.name : "No destination connected for this profile"}</p>
          <p className="mt-1 text-xs text-muted-foreground">Last completed file write: {readableDate(destination?.scope === scope ? destination.lastWritten : null, true)} · {destination && destination.scope !== scope && destination.scope ? "No destination for this profile" : destination?.status ?? "Checking destination…"}</p>
          {destination?.scope === scope && destination.auto && typeof window !== "undefined" && localStorage.getItem(workspaceKey("questfit.backup.autoError")) && <p className="mt-1 text-xs text-destructive">Last automatic attempt: {localStorage.getItem(workspaceKey("questfit.backup.autoError"))}</p>}
          <p className="mt-1 text-xs text-muted-foreground">A completed file write does not confirm Google Drive synchronization. Check Drive to verify its upload.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => writeConnected(true)}>{destination?.connected && destination.scope === scope ? "Change destination" : "Choose destination"}</Button>
            {destination?.connected && destination.scope === scope && <><Button type="button" variant="outline" disabled={busy} onClick={() => writeConnected(false)}>Update now</Button><Button type="button" variant="ghost" disabled={busy} onClick={disconnect}>Disconnect</Button></>}
          </div>
          {destination?.connected && destination.scope === scope && <label className="mt-3 flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={destination.auto} onChange={event => toggleAuto(event.target.checked)} /> Update automatically, about once daily while QuestFit is open</label>}
        </div>}
        <div className="border-t border-border pt-4">
          <label htmlFor="restore-backup" className="block text-sm font-semibold">Restore from a backup file</label>
          <input id="restore-backup" type="file" disabled={busy} accept=".qfit,.json,application/json,application/octet-stream" className="quest-select mt-2 w-full text-sm" onChange={event => { setSelectedFile(event.target.files?.[0] ?? null); setPreview(null); }} />
          {selectedFile && <p className="mt-1 text-xs text-muted-foreground">{selectedFile.name} · {sizeLabel(selectedFile.size)}</p>}
          <label htmlFor="restore-password" className="mt-3 block text-xs text-muted-foreground">Password, if this backup was encrypted</label>
          <input id="restore-password" type="password" autoComplete="off" disabled={busy} value={restorePassword} onChange={event => { setRestorePassword(event.target.value); setPreview(null); }} className="quest-select mt-1 w-full" />
          <Button type="button" variant="outline" onClick={previewBackup} disabled={busy || !selectedFile} className="mt-3 w-full"><FileUp /> Preview restore</Button>
          <button type="button" disabled={busy} onClick={async () => { try { const saved = await loadRecoverySnapshot(scope); if (saved) { setSelectedFile(null); setPreview(saved); } else toast.info("No recovery snapshot is available for this profile."); } catch { backupError("Could not read the recovery snapshot."); } }} className="mt-2 min-h-11 text-sm font-semibold text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Preview previous device data</button>
        </div>
        {preview && <div className="rounded-xl border border-border bg-secondary p-3 text-sm">
          <p className="font-semibold">Restore preview · {readableDate(preview.createdAt)}</p>
          <p className="mt-1 text-xs text-muted-foreground">{preview.encrypted ? "Encrypted" : "Unencrypted"} · {preview.data.appState.profile?.displayName ?? "QuestFit profile"} · {preview.summary.workouts} workouts · {preview.summary.routines} plans · {preview.summary.studioSessions} Studio sessions · {preview.summary.xpAwards} XP awards · {preview.summary.promotions} promotions · {preview.summary.bodyEntries} body records · {preview.summary.nutritionEntries} nutrition entries · {preview.summary.mirrorEntries} Mirror entries · {preview.summary.photos} photos</p>
          {(preview.summary.hunterChests > 0 || preview.summary.hunterTitles > 0) && <p className="mt-1 text-xs text-muted-foreground">
            {preview.summary.hunterCoins} Hunter Coins · {preview.summary.hunterChests} chests · {preview.summary.hunterCosmetics} unique cosmetics · {preview.summary.hunterTitles} unlocked titles
          </p>}
          <p className="mt-2 text-xs text-muted-foreground">{preview.data.scope === scope ? "Restoring replaces this profile’s saved data. Photos on this device are kept if the backup excluded them. A local recovery snapshot is created first. An older backup can roll back quest rewards and progress." : "This backup belongs to a different QuestFit guest or account profile. Switch to that profile to restore it."}</p>
          <Button type="button" onClick={confirmRestore} disabled={busy || preview.data.scope !== scope} className="mt-3 w-full">Confirm restore</Button>
        </div>}
        <p className="text-xs text-muted-foreground">Android OS Auto Backup remains off because WebView storage also holds sign-in data. Optional document updates run only while QuestFit is open. Manual backup remains available; browser downloads can be moved to your Drive account.</p>
      </GlassCard>
    </section>
  );
}
