import { createFileRoute } from "@tanstack/react-router";
import { MobileFrame } from "@/components/leveluplife/Shell";
import { WorkoutHistory } from "@/components/leveluplife/WorkoutHistory";
import { useApp } from "@/lib/leveluplife/store";

export const Route = createFileRoute("/_authenticated/history")({ component: History });
function History() {
  const { state } = useApp();
  return (
    <MobileFrame withNav>
      <WorkoutHistory sessions={state.workoutHistory} />
    </MobileFrame>
  );
}
