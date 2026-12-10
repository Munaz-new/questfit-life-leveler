import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useApp } from "@/lib/leveluplife/store";
import { validBodyRecord } from "@/lib/wellness/records";
import { MobileFrame, StorageRetry } from "@/components/leveluplife/Shell";
import { todayKey, useDeviceRecord } from "@/lib/wellness/storage";
import "@/components/wellness/Wellness.css";

export const Route = createFileRoute("/_authenticated/body")({
  validateSearch: (search): { entry?: "weight" | "measurements" | "sleep" } => ({
    entry:
      search.entry === "weight" || search.entry === "measurements" || search.entry === "sleep"
        ? search.entry
        : undefined,
  }),
  head: () => ({ meta: [{ title: "Body measurements — QuestFit" }] }),
  component: Measurements,
});
type Metric = { id: string; name: string; unit: string; sided?: boolean; paired?: boolean };
const metrics: Metric[] = [
  { id: "weight", name: "Body weight", unit: "kg" },
  ...[
    "Neck",
    "Shoulders",
    "Chest",
    "Arm",
    "Forearm",
    "Waist",
    "Abdomen",
    "Hips",
    "Thigh",
    "Calf",
  ].map((name) => ({
    id: name.toLowerCase(),
    name,
    unit: "cm",
    sided: ["Arm", "Forearm", "Thigh", "Calf"].includes(name),
  })),
  { id: "bodyfat", name: "Body fat", unit: "%" },
  { id: "bp", name: "Blood pressure", unit: "mmHg", paired: true },
  { id: "steps", name: "Steps", unit: "steps" },
  { id: "sleep", name: "Sleep", unit: "hours" },
  { id: "resting", name: "Resting heart rate", unit: "bpm" },
  { id: "heartrate", name: "Heart rate", unit: "bpm" },
  { id: "hrv", name: "Heart rate variability", unit: "ms" },
  { id: "spo2", name: "Oxygen saturation", unit: "%" },
  { id: "respiration", name: "Respiratory rate", unit: "breaths/min" },
  { id: "temperature", name: "Body temperature", unit: "°C" },
  { id: "distance", name: "Distance", unit: "km" },
  { id: "floors", name: "Floors climbed", unit: "floors" },
  { id: "elevation", name: "Elevation gained", unit: "m" },
  { id: "activekcal", name: "Active energy", unit: "kcal" },
];
type Measurement = {
  id: string;
  date: string;
  metric: string;
  value: number;
  other?: number;
  pulse?: number;
  note: string;
};
type Records = { measures: Measurement[]; custom: Metric[] };
const defaults: Records = { measures: [], custom: [] };

function Measurements() {
  const { user } = Route.useRouteContext();
  const [data, update, retry] = useDeviceRecord("questfit.body.v1." + (user?.id ?? "guest"), defaults, validBodyRecord);
  const { entry } = Route.useSearch();
  if (!data) return <StorageRetry label="Body measurements" onRetry={retry} />;
  return (
    <MeasurementBook
      key={entry}
      initialMetric={entry === "measurements" ? "waist" : entry === "sleep" ? "sleep" : "weight"}
      data={data}
      update={update}
    />
  );
}

function MeasurementBook({
  initialMetric,
  data,
  update,
}: {
  initialMetric: string;
  data: Records;
  update: (fn: (records: Records) => Records) => boolean;
}) {
  const { creditSleepLog } = useApp();
  const [id, setId] = useState(initialMetric);
  const [date, setDate] = useState(todayKey);
  const [edit, setEdit] = useState<Measurement | null>(null);
  const all = [...metrics, ...data.custom];
  const metric = all.find((m) => m.id === id) || metrics[0];
  const sorted = data.measures
    .filter((m) => m.metric === id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const describe = (m: Measurement) => {
    if (metric.paired)
      return (
        m.value + "/" + m.other + " " + metric.unit + (m.pulse ? " · " + m.pulse + " bpm" : "")
      );
    if (metric.sided && m.other !== undefined)
      return "L " + m.value + " · R " + m.other + " " + metric.unit;
    return m.value + " " + metric.unit;
  };
  return (
    <MobileFrame withNav>
      <div className="wellness">
        <header className="stack">
          <h1>{id === "weight" ? "Weight tracking" : "Body measurements"}</h1>
          <p className="muted">Manual entries saved on this device.</p>
        </header>
        <section className="panel stack">
          <div className="grid">
            <label>
              Measurement
              <select
                value={id}
                onChange={(e) => {
                  setEdit(null);
                  setId(e.target.value);
                }}
              >
                {all.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="stat">
              <span className="muted">Latest</span>
              <strong>{sorted[0] ? describe(sorted[0]) : "—"}</strong>
            </div>
          </div>
        </section>
        <form
          key={id + (edit?.id || "new")}
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const fd = new FormData(f);
            const other = String(fd.get("other") ?? "").trim();
            const pulse = String(fd.get("pulse") ?? "").trim();
            const entry: Measurement = {
              id: edit?.id || crypto.randomUUID(),
              date,
              metric: id,
              value: Number(fd.get("value")),
              other: other ? Number(other) : undefined,
              pulse: pulse ? Number(pulse) : undefined,
              note: String(fd.get("note")).trim(),
            };
            if (
              update((s) => ({
                ...s,
                measures: edit
                  ? s.measures.map((m) => (m.id === entry.id ? entry : m))
                  : [...s.measures, entry],
              }))
            ) {
              if (entry.metric === "sleep") creditSleepLog(entry.id, entry.date, entry.value);
              setEdit(null);
              f.reset();
            }
          }}
        >
          <h2>{edit ? "Edit entry" : "Log measurement"}</h2>
          <div className="grid">
            <label>
              Date
              <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label>
              {metric.paired ? "Systolic" : metric.sided ? "Left or single" : metric.name} (
              {metric.unit})
              <input
                name="value"
                type="number"
                step="any"
                min="0"
                max={metric.unit === "%" ? 100 : 1000000}
                defaultValue={edit?.value}
                required
              />
            </label>
            {(metric.paired || metric.sided) && (
              <label>
                {metric.paired ? "Diastolic" : "Right (optional)"} ({metric.unit})
                <input
                  name="other"
                  type="number"
                  step="any"
                  min="0"
                  max="10000"
                  required={metric.paired}
                  defaultValue={edit?.other}
                />
              </label>
            )}
            {metric.paired && (
              <label>
                Pulse (optional, bpm)
                <input name="pulse" type="number" min="1" max="400" defaultValue={edit?.pulse} />
              </label>
            )}
          </div>
          <label>
            Note
            <input name="note" maxLength={300} defaultValue={edit?.note} />
          </label>
          <div className="line">
            <button className="primary">{edit ? "Save changes" : "Save measurement"}</button>
            {edit && (
              <button type="button" onClick={() => setEdit(null)}>
                Cancel
              </button>
            )}
          </div>
        </form>
        <section className="panel stack">
          <h2>{metric.name} history</h2>
          {!sorted.length && <p className="muted">No entries yet.</p>}
          {sorted.map((m) => (
            <div className="log-row" key={m.id}>
              <div>
                <strong>{describe(m)}</strong>
                <p className="muted">
                  {m.date}
                  {m.note ? " · " + m.note : ""}
                </p>
              </div>
              <button
                onClick={() => {
                  setEdit(m);
                  setDate(m.date);
                }}
              >
                Edit
              </button>
              <button
                onClick={() => {
                  if (!confirm("Remove this measurement from your history?")) return;
                  update((s) => ({ ...s, measures: s.measures.filter((v) => v.id !== m.id) }));
                  if (edit?.id === m.id) setEdit(null);
                }}
              >
                Remove
              </button>
            </div>
          ))}
        </section>
        <details className="panel">
          <summary>Custom measurement</summary>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              const fd = new FormData(f);
              const name = String(fd.get("name")).trim();
              const unit = String(fd.get("unit")).trim();
              if (!name || !unit) return;
              const item = { id: crypto.randomUUID(), name, unit };
              if (update((s) => ({ ...s, custom: [...s.custom, item] }))) {
                setId(item.id);
                setEdit(null);
                f.reset();
              }
            }}
          >
            <div className="grid">
              <label>
                Metric name
                <input name="name" required maxLength={60} />
              </label>
              <label>
                Unit
                <input name="unit" required maxLength={20} />
              </label>
            </div>
            <button>Create metric</button>
          </form>
        </details>
      </div>
    </MobileFrame>
  );
}
