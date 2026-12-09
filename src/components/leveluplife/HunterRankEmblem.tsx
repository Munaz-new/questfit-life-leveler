import type { HunterRank } from "@/lib/leveluplife/hunterRanks";
import { useId } from "react";

const emblems: Record<HunterRank, string> = {
  E: "M32 17a7 7 0 1 0 0 14a7 7 0 1 0 0-14",
  D: "m24 31 8-12 8 12-8 7z",
  C: "M23 31h18M32 18v24M25 24l14 14M39 24 25 38",
  B: "M32 17l4 9 10 1-8 6 3 10-9-5-9 5 3-10-8-6 10-1z",
  A: "M32 17c7 8 11 13 8 19-2 6-13 9-17 2-3-5 1-11 9-21z",
  S: "M18 22l7 5 7-10 7 10 7-5-3 17H21z",
  SS: "M16 25l7 4 9-13 9 13 7-4-4 17H20z",
  SSS: "M17 22l7 5 8-12 8 12 7-5-3 18H20zM24 43h16",
  EX: "M32 15 45 30 32 45 19 30zM24 30h16M32 22v16",
};

export function HunterRankEmblem({ rank, size = 48 }: { rank: HunterRank; size?: number }) {
  const gradientId = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={`Rank ${rank} emblem`} className="hunter-rank-emblem shrink-0" data-rank={rank}>
      {rank === "EX" && <defs><linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1"><stop stopColor="var(--rank-ex-a)" /><stop offset="50%" stopColor="var(--rank-ex-b)" /><stop offset="100%" stopColor="var(--rank-ex-c)" /></linearGradient></defs>}
      <path d="M32 4 52 12v19c0 14-9 23-20 29C21 54 12 45 12 31V12z" fill="var(--card)" stroke={rank === "EX" ? `url(#${gradientId})` : "currentColor"} strokeWidth="3" />
      <path d={emblems[rank]} fill="none" stroke={rank === "EX" ? `url(#${gradientId})` : "currentColor"} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22 48h20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
