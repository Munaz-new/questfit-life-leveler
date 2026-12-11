import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { useHunterExerciseMedia } from "@/lib/leveluplife/hunterMedia";
import type { Exercise } from "@/lib/leveluplife/exercises/types";
import type { HunterInstructor } from "@/lib/leveluplife/types";

export function HunterInstructorToggle({
  value,
  onChange,
}: {
  value: HunterInstructor;
  onChange: (next: HunterInstructor) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Instructor style"
      className="inline-grid grid-cols-2 rounded-full border border-border bg-secondary p-0.5 text-xs font-semibold"
    >
      {(
        [
          { id: "human", label: "Human Coach" },
          { id: "anime", label: "Anime Hunter" },
        ] as const
      ).map(option => {
        const active = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`min-h-10 rounded-full px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none ${
              active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function HunterExerciseDemo({
  exercise,
  instructor,
  size = "detail",
  animated = true,
}: {
  exercise: Pick<Exercise, "id" | "name">;
  instructor: HunterInstructor;
  size?: "thumb" | "detail" | "player";
  animated?: boolean;
}) {
  const media = useHunterExerciseMedia(exercise.id, instructor);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(animated);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const update = () => setReducedMotion(mq.matches);
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    setFrameIndex(0);
    setFailedSrc(null);
    setPlaying(animated && !reducedMotion);
  }, [exercise.id, instructor, animated, reducedMotion]);

  useEffect(() => {
    if (!playing || size === "thumb" || reducedMotion || media.frames.length <= 1) return;
    const timer = window.setInterval(() => {
      setFrameIndex(prev => (prev + 1) % media.frames.length);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [playing, size, reducedMotion, media.frames.length]);

  const showStaticPoster = size === "thumb" || !playing || reducedMotion;
  const activeSrc =
    media.kind === "missing"
      ? undefined
      : showStaticPoster
        ? media.posterUrl
        : (media.frames[frameIndex] ?? media.frames[0]);

  const heightClass =
    size === "thumb" ? "h-28" : size === "player" ? "h-56 sm:h-64" : "h-60 sm:h-72";

  if (!activeSrc || failedSrc === activeSrc || media.kind === "missing") {
    return (
      <div
        className={`hunter-media-frame flex ${heightClass} flex-col items-center justify-center rounded-2xl p-5 text-center`}
      >
        <p className="text-xs font-medium text-white/75">
          {media.kind === "missing"
            ? media.notice
            : "Visual preview ready"}
        </p>
      </div>
    );
  }

  const isHumanPhoto = media.kind === "human";
  const isDiagram = media.kind === "diagram";
  const hasPlayback = size !== "thumb" && media.available && media.animated;

  return (
    <div
      className={`relative flex ${heightClass} w-full items-center justify-center overflow-hidden rounded-2xl ${
        isHumanPhoto ? "border border-border bg-[#141920]" : "hunter-media-frame"
      }`}
    >
      <img
        src={activeSrc}
        alt={`${exercise.name} (${instructor === "anime" ? "Anime Hunter" : "Human Coach"})`}
        loading={size === "thumb" ? "lazy" : "eager"}
        decoding="async"
        onError={() => setFailedSrc(activeSrc)}
        className={`h-full w-full ${
          isHumanPhoto
            ? "object-cover object-center"
            : isDiagram
              ? "object-contain p-4"
              : size === "thumb"
                ? "object-contain p-1.5"
                : "object-contain p-2.5 sm:p-3"
        }`}
      />
      {media.kind === "anime" && media.available && !media.animated && size !== "thumb" && (
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-sm">
          Form preview
        </span>
      )}
      {isDiagram && size !== "thumb" && (
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-sm">
          {media.notice}
        </span>
      )}
      {hasPlayback && (
        <button
          type="button"
          aria-label={playing ? "Pause demonstration" : "Play demonstration"}
          aria-pressed={playing}
          onClick={() => setPlaying(p => !p)}
          className="absolute bottom-2.5 right-2.5 grid size-10 place-items-center rounded-full bg-black/70 text-white shadow-sm backdrop-blur-sm transition-opacity hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-white"
        >
          {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
        </button>
      )}
      {media.kind === "human" && media.frames.length > 1 && size !== "thumb" && (
        <div className="absolute bottom-2.5 left-2.5 flex gap-1.5 rounded-full bg-black/60 px-2.5 py-1.5 backdrop-blur-sm">
          {media.frames.map((frame, i) => (
            <button
              key={frame}
              type="button"
              aria-label={`Show step ${i + 1}`}
              aria-pressed={i === frameIndex}
              onClick={() => {
                setPlaying(false);
                setFrameIndex(i);
              }}
              className={`h-2 w-2 rounded-full transition-colors ${i === frameIndex ? "bg-white" : "bg-white/40"}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
