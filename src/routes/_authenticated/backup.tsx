import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { BackupRestorePanel } from "@/components/leveluplife/BackupRestorePanel";
import { MobileFrame } from "@/components/leveluplife/Shell";
import { useApp } from "@/lib/leveluplife/store";

export const Route = createFileRoute("/_authenticated/backup")({
  head: () => ({ meta: [{ title: "Backup & Restore — QuestFit" }] }),
  component: BackupRoute,
});

function BackupRoute() {
  const { user } = Route.useRouteContext();
  const { state } = useApp();

  if (!state.onboarded) return <Navigate to="/auth" replace />;

  return (
    <MobileFrame withNav>
      <div className="space-y-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <header className="flex items-center justify-between gap-2">
          <Link
            to="/profile"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ArrowLeft size={18} aria-hidden="true" />
            Profile
          </Link>
        </header>
        <BackupRestorePanel scope={user?.id ?? "guest"} />
      </div>
    </MobileFrame>
  );
}
