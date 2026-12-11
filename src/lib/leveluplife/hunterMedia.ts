import { assetUrl, resolveMedia } from "./assets/assetManager";
import { useDemoGender } from "./assets/gender";
import { gymManeArtUrl } from "./exercises/gymmaneArt";
import type { GateCategory } from "./hunterGate";
import type { HunterInstructor } from "./types";

const ANIME_POSTERS = import.meta.glob(
  "../../assets/hunter-gate/anime/*.webp",
  { eager: true, query: "?url", import: "default" },
) as Record<string, string>;

const ANIME_ANIMATIONS = import.meta.glob(
  "../../assets/hunter-gate/anime-anim/*.webp",
  { eager: true, query: "?url", import: "default" },
) as Record<string, string>;

const BANNERS = import.meta.glob(
  "../../assets/hunter-gate/banner-*.webp",
  { eager: true, query: "?url", import: "default" },
) as Record<string, string>;

const POSTER_BY_ID = new Map<string, string>();
for (const [key, url] of Object.entries(ANIME_POSTERS)) {
  const name = key.split("/").pop()?.replace(/\.webp$/i, "");
  if (name) POSTER_BY_ID.set(name, url);
}

const ANIM_BY_ID = new Map<string, string>();
for (const [key, url] of Object.entries(ANIME_ANIMATIONS)) {
  const name = key.split("/").pop()?.replace(/\.webp$/i, "");
  if (name) ANIM_BY_ID.set(name, url);
}

const BANNER_BY_RANK = new Map<GateCategory, string>();
for (const [key, url] of Object.entries(BANNERS)) {
  const file = key.split("/").pop()?.toLowerCase() ?? "";
  if (file.includes("s-rank")) BANNER_BY_RANK.set("s", url);
  if (file.includes("legendary")) BANNER_BY_RANK.set("legendary", url);
}

export function resolveHunterBanner(category: GateCategory): string | undefined {
  return BANNER_BY_RANK.get(category);
}

export type ResolvedHunterMedia =
  | { kind: "anime"; frames: string[]; posterUrl: string; animated: boolean; available: true }
  | { kind: "human"; frames: string[]; posterUrl: string; animated: boolean; available: true }
  | { kind: "diagram"; frames: string[]; posterUrl: string; animated: false; available: false; notice: string }
  | { kind: "missing"; frames: []; posterUrl?: undefined; animated: false; available: false; notice: string };

export function resolveHunterMedia(
  exerciseId: string,
  instructor: HunterInstructor,
  gender: "male" | "female" = "male",
): ResolvedHunterMedia {
  if (instructor === "anime") {
    const animatedUrl = ANIM_BY_ID.get(exerciseId);
    const posterUrl = POSTER_BY_ID.get(exerciseId) ?? animatedUrl;
    if (posterUrl) {
      return {
        kind: "anime",
        frames: [animatedUrl ?? posterUrl],
        posterUrl,
        animated: Boolean(animatedUrl),
        available: true,
      };
    }
    const diagram = gymManeArtUrl(exerciseId);
    if (diagram) {
      return {
        kind: "diagram",
        frames: [diagram],
        posterUrl: diagram,
        animated: false,
        available: false,
        notice: "Form guide diagram",
      };
    }
    return {
      kind: "missing",
      frames: [],
      animated: false,
      available: false,
      notice: "Visual preview ready in workout guidance",
    };
  }

  const human = resolveMedia(exerciseId, gender);
  if (human.images.length > 0) {
    const frames = human.images.map(assetUrl);
    return {
      kind: "human",
      frames,
      posterUrl: frames[0],
      animated: frames.length > 1,
      available: true,
    };
  }
  const diagram = gymManeArtUrl(exerciseId);
  if (diagram) {
    return {
      kind: "diagram",
      frames: [diagram],
      posterUrl: diagram,
      animated: false,
      available: false,
      notice: "Form guide diagram",
    };
  }
  return {
    kind: "missing",
    frames: [],
    animated: false,
    available: false,
    notice: "Coach preview unavailable for this movement",
  };
}

export function useHunterExerciseMedia(exerciseId: string, instructor: HunterInstructor): ResolvedHunterMedia {
  const [gender] = useDemoGender();
  return resolveHunterMedia(exerciseId, instructor, gender);
}
