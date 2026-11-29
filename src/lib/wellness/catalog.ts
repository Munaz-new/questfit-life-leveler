import foodTable from "./foods.tsv?raw";
import dishTable from "./dishes.tsv?raw";

export const nutrients = {
  kcal: ["Energy", "kcal", "k"],
  protein: ["Protein", "g", "p"],
  carbs: ["Carbohydrate", "g", "c"],
  fat: ["Fat", "g", "f"],
  fiber: ["Fiber", "g", "fi"],
  sugar: ["Sugar", "g", "su"],
  sodium: ["Sodium", "mg", "na"],
  animal: ["Animal protein", "g", "an"],
  saturated: ["Saturated fat", "g", "sa"],
  mono: ["Monounsaturated fat", "g", "mu"],
  poly: ["Polyunsaturated fat", "g", "po"],
} as const;
export type Nutrient = keyof typeof nutrients;
export const nutrientKeys = Object.keys(nutrients) as Nutrient[];
export type Values = Partial<Record<Nutrient, number>>;
export type Food = {
  id: string;
  name: string;
  group: string;
  unit: "g" | "ml";
  grams: number;
  portion: string;
  cookedYield: number;
  values: Values;
  ingredients?: string[];
};

function rows(source: string) {
  const [header, ...records] = source.trim().split(/\r?\n/);
  const fields = header.split("\t");
  return records.filter(Boolean).map((line) => {
    const values = line.split("\t");
    return Object.fromEntries(fields.map((field, i) => [field, values[i] || ""]));
  });
}

export function addScaled(sum: Values, values: Values, factor: number) {
  for (const key of nutrientKeys) sum[key] = (sum[key] || 0) + (values[key] || 0) * factor;
  return sum;
}

const foods: Food[] = rows(foodTable).map((row) => ({
  id: row.id,
  name: row.en,
  group: row.cat || "other",
  unit: row.ml ? "ml" : "g",
  grams: Number(row.g) || 100,
  portion: row.kind,
  cookedYield: Number(row.cy) || 0,
  values: Object.fromEntries(nutrientKeys.map((key) => [key, Number(row[nutrients[key][2]]) || 0])),
}));
const byId = new Map(foods.map((food) => [food.id, food]));
const dishes: Food[] = rows(dishTable).map((row) => {
  let grams = 0;
  const totals: Values = {};
  const ingredients: string[] = [];
  for (const part of row.items.trim().split(/\s+/)) {
    const [slug, amount] = part.split(":");
    const ingredient = byId.get("a:" + slug);
    if (!ingredient) throw new Error("Unknown dish ingredient " + slug);
    const cooked = amount.endsWith("c");
    const weight = Number(amount.replace(/c$/, ""));
    const rawWeight =
      cooked && ingredient.cookedYield > 0 ? weight / ingredient.cookedYield : weight;
    addScaled(totals, ingredient.values, rawWeight / 100);
    grams += weight;
    ingredients.push(
      ingredient.name + " · " + weight + " " + ingredient.unit + (cooked ? " cooked" : ""),
    );
  }
  return {
    id: "d:" + row.id,
    name: row.en,
    group: "dish",
    unit: "g",
    grams,
    portion: "dish",
    cookedYield: 0,
    ingredients,
    values: addScaled({}, totals, 100 / grams),
  };
});
export const catalog = [...foods, ...dishes];
export const round = (value: number) => Number(value.toFixed(1));
