const muscleLabels = new Map([
  ["delts_front", "Front delts"],
  ["delts_side", "Side delts"],
  ["delts_rear", "Rear delts"],
  ["lowerback", "Lower back"],
]);

export function muscleLabel(id: string): string {
  const label = id.replaceAll("_", " ");
  return muscleLabels.get(id) ?? label.charAt(0).toUpperCase() + label.slice(1);
}
