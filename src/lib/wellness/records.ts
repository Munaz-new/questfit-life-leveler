const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const strings = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === "string");
const numbers = (value: unknown) => record(value) && Object.values(value).every(Number.isFinite);
const rows = (value: unknown, valid: (row: Record<string, unknown>) => boolean) =>
  Array.isArray(value) && value.every(row => record(row) && valid(row));

export function validBodyRecord(value: unknown): boolean {
  return record(value) &&
    rows(value.measures, row => typeof row.id === "string" && typeof row.metric === "string" &&
      typeof row.date === "string" && Number.isFinite(row.value)) &&
    (value.custom === undefined || rows(value.custom, row => typeof row.id === "string" &&
      typeof row.name === "string" && typeof row.unit === "string"));
}

const entry = (row: Record<string, unknown>) => typeof row.id === "string" && typeof row.day === "string" &&
  typeof row.name === "string" && typeof row.meal === "string" && Number.isFinite(row.quantity) && numbers(row.values);
const food = (row: Record<string, unknown>) => typeof row.id === "string" && typeof row.name === "string" &&
  numbers(row.values) && (row.ingredients === undefined || strings(row.ingredients));

export function validNutritionRecord(value: unknown): boolean {
  return record(value) && rows(value.entries, entry) &&
    (value.custom === undefined || rows(value.custom, food)) &&
    (value.plans === undefined || rows(value.plans, plan => rows(plan.entries, entry))) &&
    (value.batches === undefined || rows(value.batches, batch => record(batch.food) && food(batch.food))) &&
    (value.supplements === undefined || rows(value.supplements, supplement => strings(supplement.days))) &&
    (value.fasts === undefined || rows(value.fasts, fast => Number.isFinite(fast.start) &&
      (fast.end === null || Number.isFinite(fast.end)))) &&
    [value.slots, value.favorites].every(field => field === undefined || strings(field)) &&
    [value.water, value.goals].every(field => field === undefined || numbers(field));
}
