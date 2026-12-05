import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BarChart3, CircleDot, Dumbbell, Ruler, Scale, Flame, Scan, Gauge, Medal, Trophy, Beef, Droplets } from "lucide-react";
import { useState } from "react";
import { MobileFrame } from "@/components/leveluplife/Shell";
import { GymTools } from "@/components/leveluplife/GymTools";
import { calculate, calculatorFields, initialValues, type CalculatorId } from "@/lib/leveluplife/gymCalculators";
import { useApp } from "@/lib/leveluplife/store";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/workout/tools")({
  head: () => ({ meta: [{ title: "Tools — LevelUp Life" }] }),
  component: Tools,
});

const tools = [
  {
    id: "max",
    name: "1RM",
    description: "Estimated one-rep max",
    Icon: Dumbbell,
    color: "#d9a184",
  },
  { id: "bmi", name: "BMI", description: "Body mass index", Icon: Scale, color: "#a3c398" },
  { id: "ffmi", name: "FFMI", description: "Fat-free mass index", Icon: Ruler, color: "#d9bb89" },
  {
    id: "plates",
    name: "Plates",
    description: "Barbell plate calculator",
    Icon: CircleDot,
    color: "#93b5d5",
  },
  { id: "warmup", name: "Warm-up", description: "Ramp-up sets", Icon: BarChart3, color: "#d9a184" },
  { id: "calories", name: "Calories", description: "Daily energy and macros", Icon: Flame, color: "#f0a779" },
  { id: "bodyFat", name: "Body fat", description: "Circumference estimate", Icon: Scan, color: "#a9c1de" },
  { id: "rpe", name: "RPE load", description: "Weight for your target effort", Icon: Gauge, color: "#d9aa85" },
  { id: "dots", name: "Strength level", description: "DOTS powerlifting score", Icon: Medal, color: "#c6acca" },
  { id: "wilks", name: "Wilks", description: "Relative lifting strength", Icon: Trophy, color: "#dbc88d" },
  { id: "protein", name: "Protein", description: "Daily protein range", Icon: Beef, color: "#d9a184" },
  { id: "water", name: "Water", description: "Daily hydration estimate", Icon: Droplets, color: "#95bfd3" },
] as const;

function Tools() {
  const [selected, setSelected] = useState<(typeof tools)[number]>();
  return (
    <MobileFrame gym>
      <header className="mb-6 flex items-center gap-3">
        {selected ? (
          <button
            className="gym-pill"
            aria-label="All tools"
            onClick={() => setSelected(undefined)}
          >
            <ArrowLeft size={19} />
          </button>
        ) : (
          <Link to="/workout/routines" aria-label="Back to routines" className="gym-pill">
            <ArrowLeft size={19} />
          </Link>
        )}
        <div>
          <h1 className="text-2xl font-bold">{selected?.name ?? "Tools"}</h1>
          <p className="text-sm text-muted-foreground">
            {selected?.description ?? `${tools.length} training calculators`}
          </p>
        </div>
      </header>
      {selected ? (
        selected.id === "max" || selected.id === "plates" ? (
          <GymTools key={selected.id} only={selected.id} />
        ) : selected.id === "bmi" || selected.id === "ffmi" || selected.id === "warmup" ? (
          <MetricTool key={selected.id} tool={selected.id} />
        ) : (<AdditionalTool key={selected.id} tool={selected.id} />)
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {tools.map(({ Icon, ...tool }) => (
            <button
              key={tool.id}
              className="gym-panel min-h-36 space-y-2 p-4 text-left"
              onClick={() => setSelected({ Icon, ...tool })}
            >
              <Icon className="mb-2 size-10" style={{ color: tool.color }} aria-hidden="true" />
              <span className="block text-lg font-bold">{tool.name}</span>
              <span className="block text-sm text-muted-foreground">{tool.description}</span>
            </button>
          ))}
        </div>
      )}
    </MobileFrame>
  );
}

function MetricTool({ tool }: { tool: "bmi" | "ffmi" | "warmup" }) {
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [fat, setFat] = useState("");
  const kg = Number(weight);
  const cm = Number(height);
  const percent = Number(fat);
  const valid = kg > 0 && kg <= 600 && (tool === "warmup" || (cm > 0 && cm <= 300));
  const index = kg / (cm / 100) ** 2;
  const estimate = tool === "ffmi" ? index * (1 - percent / 100) : index;
  return (
    <section className="gym-panel space-y-3 p-5">
      <label className="block space-y-1">
        <span>{tool === "warmup" ? "Working weight" : "Weight"} (kg)</span>
        <Input
          type="number"
          min={0}
          max={600}
          step="any"
          value={weight}
          onChange={(event) => setWeight(event.target.value)}
        />
      </label>
      {tool !== "warmup" && (
        <label className="block space-y-1">
          <span>Height (cm)</span>
          <Input
            type="number"
            min={0}
            max={300}
            step="any"
            value={height}
            onChange={(event) => setHeight(event.target.value)}
          />
        </label>
      )}
      {tool === "ffmi" && (
        <label className="block space-y-1">
          <span>Body fat (%)</span>
          <Input
            type="number"
            min={0}
            max={99}
            step="any"
            value={fat}
            onChange={(event) => setFat(event.target.value)}
          />
        </label>
      )}
      {valid && tool === "warmup" && (
        <ul className="space-y-1">
          {[0.4, 0.6, 0.8, 0.9].map((part, i) => (
            <li key={part}>
              {part * 100}% · {Math.round(kg * part / 2.5) * 2.5} kg × {[10, 5, 3, 1][i]} reps
            </li>
          ))}
        </ul>
      )}
      {valid &&
        tool !== "warmup" &&
        (tool !== "ffmi" || (fat !== "" && percent >= 0 && percent < 100)) && (
          <output className="block text-xl font-bold">
            {tool.toUpperCase()} {estimate.toFixed(1)}
            {tool === "ffmi" && <span className="mt-1 block text-sm text-muted-foreground">Height-adjusted FFMI {(estimate + 6.1 * (1.8 - cm / 100)).toFixed(1)}</span>}
          </output>
        )}
    </section>
  );
}

function AdditionalTool({ tool }: { tool: CalculatorId }) {
  const { state } = useApp();
  const [values, setValues] = useState(() => {
    const defaults = initialValues(tool);
    if (defaults.height && Number(state.profile?.height) > 0) defaults.height = String(state.profile!.height);
    if (defaults.weight && Number(state.profile?.weight) > 0) defaults.weight = String(state.profile!.weight);
    return defaults;
  });
  const rows = calculate(tool, values);
  return <section className="gym-panel space-y-5 p-5">
    <div className="grid gap-3 sm:grid-cols-2">
      {calculatorFields(tool, values).map(field => <label key={field.key} className="grid gap-1 text-sm">
        {field.label}
        {field.options ? <select className="h-10 rounded-md border bg-background px-2" value={values[field.key]}
          onChange={event => setValues({ ...values, [field.key]: event.target.value })}>
          {field.options.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select> : <Input type="number" value={values[field.key]} min={field.min} max={field.max} step={field.step ?? "any"}
          onChange={event => setValues({ ...values, [field.key]: event.target.value })} />}
      </label>)}
    </div>
    <div aria-live="polite" className="space-y-2 border-t border-border pt-4">
      {rows.length ? rows.map(([label, value]) => <p key={label} className="flex justify-between gap-2"><span>{label}</span><strong>{value}</strong></p>)
        : <p className="text-sm text-muted-foreground">Check the measurements and ranges above.</p>}
    </div>
  </section>;
}
