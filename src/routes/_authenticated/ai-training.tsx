import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { VisionPracticeScreen } from "@/components/leveluplife/hunter/VisionPracticeScreen";
import { MobileFrame } from "@/components/leveluplife/Shell";
import { useApp } from "@/lib/leveluplife/store";

export const Route = createFileRoute("/_authenticated/ai-training")({
  head: () => ({ meta: [{ title: "AI Vision Training — QuestFit" }] }),
  component: AiTrainingRoute,
});

function AiTrainingRoute() {
  const navigate = useNavigate();
  const { state, setHunterInstructor, setVoiceCoach } = useApp();

  if (!state.onboarded) return <Navigate to="/auth" replace />;

  return (
    <MobileFrame>
      <VisionPracticeScreen
        instructor={state.hunterInstructor ?? "human"}
        onInstructorChange={setHunterInstructor}
        motivationMode={state.profile?.motivation ?? "hunter"}
        voicePrefs={state.voiceCoach}
        onVoicePrefsChange={setVoiceCoach}
        onFinish={() => void navigate({ to: "/profile" })}
      />
    </MobileFrame>
  );
}
