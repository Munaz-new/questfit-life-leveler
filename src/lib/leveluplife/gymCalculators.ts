// Ported from GymMane's tools_state.dart and models/workout.dart (GPL-3.0).
export type CalculatorId = "calories" | "bodyFat" | "rpe" | "dots" | "wilks" | "protein" | "water";
type Values = Record<string, string>;

interface Field {
  key: string;
  label: string;
  initial: string;
  min?: number;
  max?: number;
  step?: number;
  options?: [string, string][];
}

const weight: Field = { key: "weight", label: "Body weight (kg)", initial: "75", min: 30, max: 300 };
const height: Field = { key: "height", label: "Height (cm)", initial: "175", min: 100, max: 250 };
const sex: Field = { key: "sex", label: "Formula", initial: "male", options: [["male", "Male"], ["female", "Female"]] };
const strengthFields: Field[] = [sex, weight,
  ...[["squat","Squat","140"],["bench","Bench press","100"],["deadlift","Deadlift","180"]].map(([key, label, initial]) => ({ key, label: label + " (kg)", initial, min: 0, max: 1000 })),
];
const fields: Record<CalculatorId, Field[]> = {
  calories: [sex, weight, height, { key: "age", label: "Age (years)", initial: "28", min: 18, max: 90, step: 1 },
    { key: "activity", label: "Activity", initial: "1.55", options: [["1.2", "Sedentary"], ["1.375", "Light"], ["1.55", "Moderate"], ["1.725", "Active"]] }],
  bodyFat: [sex, height, { key: "neck", label: "Neck (cm)", initial: "38", min: 20, max: 60 },
    { key: "waist", label: "Waist (cm)", initial: "84", min: 40, max: 200 }, { key: "hips", label: "Hips (cm)", initial: "95", min: 40, max: 200 }],
  protein: [weight, { key: "goal", label: "Goal", initial: "hold", options: [["hold","Maintain"],["gain","Gain muscle"],["lose","Lose weight"]] }],
  water: [weight, { key: "minutes", label: "Workout duration (min)", initial: "60", min: 0, max: 300, step: 1 }],
  dots: strengthFields,
  wilks: strengthFields,
  rpe: [{ key: "load", label: "Previous load (kg)", initial: "100", min: 0.1, max: 1000 },
    { key: "reps", label: "Previous reps", initial: "5", min: 1, max: 12, step: 1 },
    { key: "rpe", label: "Previous RPE", initial: "8", min: 6, max: 10, step: 0.5 },
    { key: "target", label: "Target reps", initial: "3", min: 1, max: 12, step: 1 },
    { key: "effort", label: "Target RPE", initial: "9", min: 6, max: 10, step: 0.5 }],
};

export function calculatorFields(id: CalculatorId, values: Values) {
  return fields[id].filter(field => field.key !== "hips" || values.sex === "female");
}
export function initialValues(id: CalculatorId): Values {
  return Object.fromEntries(fields[id].map(f => [f.key, f.initial]));
}
const rpeTable = [1,.978,.955,.939,.922,.907,.892,.878,.863,.85,.837,.824,.811,.799,.786,.774,.762,.751,.739,.723,.707,.694,.68,.667,.653,.64,.626,.613,.599,.586,.574];
export const effortShare = (reps: number, rpe: number) => rpeTable[(reps - 1) * 2 + Math.round((10 - rpe) * 2)] ?? 1 / (1 + reps / 30);
const coefficients = {
  dots: {
    male: [-307.75076,24.0900756,-.1918759221,.0007391293,-.000001093],
    female: [-57.96288,13.6175032,-.1126655495,.0005158568,-.0000010706],
  },
  wilks: {
    male: [-216.0475144,16.2606339,-.002388645,-.00113732,.00000701863,-.00000001291],
    female: [594.31747775582,-27.23842536447,.82112226871,-.00930733913,.00004731582,-.00000009054],
  },
};

export function calculate(id: CalculatorId, values: Values): [string, string][] {
  for (const field of calculatorFields(id, values)) {
    const raw = values[field.key];
    if (field.options) {
      if (!field.options.some(([value]) => value === raw)) return [];
    } else {
      const n = Number(raw);
      if (!raw?.trim() || !Number.isFinite(n) || n < field.min! || n > field.max!) return [];
      if (field.step && !Number.isInteger(n / field.step)) return [];
    }
  }
  const n = (key: string) => Number(values[key]);
  const kg = n("weight");
  const male = values.sex === "male";
  switch (id) {
    case "calories": {
      const tdee = Math.round((10 * kg + 6.25 * n("height") - 5 * n("age") + (male ? 5 : -161)) * n("activity"));
      return [["Daily energy estimate", tdee + " kcal"], ["Protein", Math.round(tdee * .3 / 4) + " g"], ["Carbohydrate", Math.round(tdee * .4 / 4) + " g"], ["Fat", Math.round(tdee * .3 / 9) + " g"]];
    }
    case "bodyFat": {
      const girth = n("waist") - n("neck") + (male ? 0 : n("hips"));
      if (girth <= 0) return [];
      const density = male ? 1.0324 - .19077 * Math.log10(girth) + .15456 * Math.log10(n("height")) : 1.29579 - .35004 * Math.log10(girth) + .221 * Math.log10(n("height"));
      return [["Estimated body fat", Math.min(50, Math.max(3, 495 / density - 450)).toFixed(1) + "%"]];
    }
    case "protein": {
      const range = values.goal === "lose" ? [1.8,2.2] : values.goal === "gain" ? [1.6,2.2] : [1.4,1.8];
      return [["Daily protein estimate", range.map(f => Math.round(kg * f / 5) * 5).join("–") + " g"]];
    }
    case "water": return [["Daily water estimate", ((kg * 35 + n("minutes") * 12) / 1000).toFixed(1) + " L"]];
    case "rpe": {
      const max = Number((n("load") / effortShare(n("reps"), n("rpe"))).toFixed(1));
      return [["Target load", Math.round(max * effortShare(n("target"), n("effort")) / 2.5) * 2.5 + " kg"], ["Estimated one-rep max", max + " kg"]];
    }
    case "dots":
    case "wilks": {
      const total = n("squat") + n("bench") + n("deadlift");
      const lower = id === "wilks" && !male ? 26.51 : 40;
      const upper = id === "dots" ? (male ? 210 : 150) : (male ? 201.9 : 154.53);
      const bw = Math.min(upper, Math.max(lower, kg));
      const denominator = coefficients[id][male ? "male" : "female"].reduce((sum, c, i) => sum + c * bw ** i, 0);
      const score = total * 500 / denominator;
      const level = [250,325,400,475].filter(threshold => score >= threshold).length;
      return [[id.toUpperCase() + " score", score.toFixed(1)], ["Lift total", total + " kg"], ["Strength level", ["Beginner","Novice","Intermediate","Advanced","Elite"][level]]];
    }
  }
}
