import { useEffect, useState } from "react";
import { toast } from "sonner";
import { addScaled, nutrients, round, type Food, type Values } from "@/lib/wellness/catalog";
import type { Entry, Wellness } from "@/lib/wellness/storage";

type Props = { data: Wellness; update: (fn: (s: Wellness) => Wellness) => boolean; date: string };

export function FoodPlanning({ data, update, date }: Props) {
  const [source, setSource] = useState("Whole day");
  const [target, setTarget] = useState(data.slots[0]);
  const [kind, setKind] = useState("Meal plan");
  const [name, setName] = useState("");
  const [yieldGrams, setYield] = useState("");
  const items = data.entries.filter(
    (e) => e.day === date && (source === "Whole day" || e.meal === source),
  );
  const sum = items.reduce((s, e) => addScaled(s, e.values, 1), {} as Values);
  return (
    <>
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault();
          const title = name.trim();
          if (!title || !items.length) return;
          const grams = Number(yieldGrams);
          let saved: boolean;
          if (kind === "Meal plan") {
            saved = update((s) => ({
              ...s,
              plans: [
                ...s.plans,
                { id: crypto.randomUUID(), name: title, scheduled: "", entries: items },
              ],
            }));
          } else {
            if (!Number.isFinite(grams) || grams <= 0) return;
            const food: Food = {
              id: crypto.randomUUID(),
              name: title,
              group: "recipe",
              grams: 100,
              unit: "g",
              portion: "",
              cookedYield: 0,
              ingredients: items.map((e) => e.name + " · " + round(e.quantity) + " " + e.unit),
              values: addScaled({}, sum, 100 / grams),
            };
            saved = update((s) => ({
              ...s,
              custom: [...s.custom, food],
              batches:
                kind === "Prep batch"
                  ? [...s.batches, { id: crypto.randomUUID(), food, remaining: grams }]
                  : s.batches,
            }));
          }
          if (!saved) return;
          setName("");
          toast.success("Saved " + title);
        }}
      >
        <h2>Save from your diary</h2>
        <div className="grid">
          <label>
            Source meal
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              {["Whole day", ...data.slots].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Save as
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {["Meal plan", "Recipe", "Prep batch"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted">
          {items.length} ingredients from {date} · {Math.round(sum.kcal || 0)} kcal
        </p>
        <label>
          Name
          <input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {kind !== "Meal plan" && (
          <label>
            Finished weight (g)
            <input
              required
              value={yieldGrams}
              type="number"
              min="0.1"
              max="100000"
              step="any"
              onChange={(e) => setYield(e.target.value)}
            />
          </label>
        )}
        <button className="primary" disabled={!items.length}>
          Save {kind.toLowerCase()}
        </button>
      </form>
      <section className="panel stack">
        <h2>Saved plans</h2>
        {!data.plans.length && (
          <p className="muted">Log foods in the diary, then save a day or meal as a plan.</p>
        )}
        {data.plans.map((plan) => (
          <div key={plan.id} className="stack">
            <strong>{plan.name}</strong>
            <p className="muted">
              {plan.entries.length} foods ·{" "}
              {Math.round(plan.entries.reduce((s, e) => s + (e.values.kcal || 0), 0))} kcal
            </p>
            <label>
              Scheduled date
              <input
                type="date"
                value={plan.scheduled}
                onChange={(e) =>
                  update((s) => ({
                    ...s,
                    plans: s.plans.map((p) =>
                      p.id === plan.id ? { ...p, scheduled: e.target.value } : p,
                    ),
                  }))
                }
              />
            </label>
            <div className="line">
              <button
                onClick={() => {
                  const day = plan.scheduled || date;
                  if (
                    update((s) => ({
                      ...s,
                      entries: [
                        ...s.entries,
                        ...plan.entries.map((e) => ({ ...e, id: crypto.randomUUID(), day })),
                      ],
                    }))
                  )
                    toast.success("Plan logged on " + day);
                }}
              >
                Log plan on {plan.scheduled || date}
              </button>
              <button
                onClick={() =>
                  update((s) => ({ ...s, plans: s.plans.filter((p) => p.id !== plan.id) }))
                }
              >
                Remove plan
              </button>
            </div>
          </div>
        ))}
      </section>
      <section className="panel stack">
        <h2>Meal prep</h2>
        {data.batches.length === 0 && (
          <p className="muted">Save a prep batch to track the portions remaining.</p>
        )}
        {data.batches.length > 0 && (
          <label>
            Log portion to
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {data.slots.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
        )}
        {data.batches.map((b) => (
          <form
            key={b.id}
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const amount = Number(new FormData(e.currentTarget).get("amount"));
              if (!Number.isFinite(amount) || amount <= 0 || amount > b.remaining) return;
              update((s) => {
                const current = s.batches.find((v) => v.id === b.id);
                if (!current || current.remaining < amount) return s;
                const entry: Entry = {
                  id: crypto.randomUUID(),
                  day: date,
                  meal: target,
                  name: b.food.name,
                  quantity: amount,
                  unit: "g",
                  values: addScaled({}, b.food.values, amount / 100),
                };
                return {
                  ...s,
                  entries: [...s.entries, entry],
                  batches: s.batches.map((v) =>
                    v.id === b.id ? { ...v, remaining: v.remaining - amount } : v,
                  ),
                };
              });
            }}
          >
            <strong>{b.food.name}</strong>
            <span className="muted">{round(b.remaining)} g remaining</span>
            {b.remaining > 0 && (
              <div className="line">
                <label>
                  Portion (g)
                  <input
                    name="amount"
                    type="number"
                    step="any"
                    min="0.1"
                    max={b.remaining}
                    required
                  />
                </label>
                <button>Log portion</button>
              </div>
            )}
            <button
              type="button"
              onClick={() =>
                update((s) => ({ ...s, batches: s.batches.filter((v) => v.id !== b.id) }))
              }
            >
              Remove batch
            </button>
          </form>
        ))}
      </section>
    </>
  );
}

const goalFields = [
  "kcal",
  "protein",
  "carbs",
  "fat",
  "fiber",
  "sugar",
  "sodium",
  "water",
] as const;
export function DailyTrackers({ data, update, date }: Props) {
  const [now, setNow] = useState(Date.now);
  const active = data.fasts.find((f) => f.end === null);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, [active?.start]);
  const elapsed = (start: number, end: number) => {
    const minutes = Math.max(0, Math.floor((end - start) / 60000));
    return Math.floor(minutes / 60) + " h " + (minutes % 60) + " min";
  };
  return (
    <>
      <section className="panel stack">
        <h2>Water</h2>
        <p aria-live="polite">
          {data.water[date] || 0} ml{data.goals.water ? " of " + data.goals.water + " ml" : ""}
        </p>
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault();
            const ml = Number(new FormData(e.currentTarget).get("ml"));
            if (Number.isFinite(ml) && ml > 0)
              update((s) => ({ ...s, water: { ...s.water, [date]: (s.water[date] || 0) + ml } }));
          }}
        >
          <label>
            Amount (ml)
            <input
              type="number"
              name="ml"
              defaultValue={250}
              step="1"
              min="1"
              max="10000"
              required
            />
          </label>
          <button>Add water</button>
        </form>
        <button
          disabled={!data.water[date]}
          onClick={() => update((s) => ({ ...s, water: { ...s.water, [date]: 0 } }))}
        >
          Clear water for this day
        </button>
      </section>
      <details className="panel">
        <summary>Daily targets</summary>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const goals = Object.fromEntries(
              goalFields.map((k) => [k, Number(fd.get(k))]).filter(([, v]) => Number(v) > 0),
            );
            if (update((s) => ({ ...s, goals }))) toast.success("Targets saved");
          }}
        >
          <div className="grid">
            {goalFields.map((k) => (
              <label key={k}>
                {k === "water" ? "Water (ml)" : nutrients[k][0] + " (" + nutrients[k][1] + ")"}
                <input
                  name={k}
                  type="number"
                  step="any"
                  min="0"
                  max="99999"
                  defaultValue={data.goals[k] || ""}
                />
              </label>
            ))}
          </div>
          <button>Save targets</button>
        </form>
      </details>
      <section className="panel stack">
        <h2>Supplements</h2>
        {data.supplements.map((supp) => (
          <div className="log-row" key={supp.id}>
            <div>
              <strong>{supp.name}</strong>
              <p className="muted">{supp.dose}</p>
            </div>
            <button
              aria-pressed={supp.days.includes(date)}
              onClick={() =>
                update((s) => ({
                  ...s,
                  supplements: s.supplements.map((v) =>
                    v.id === supp.id
                      ? {
                          ...v,
                          days: v.days.includes(date)
                            ? v.days.filter((d) => d !== date)
                            : [...v.days, date],
                        }
                      : v,
                  ),
                }))
              }
            >
              {supp.days.includes(date) ? "Taken" : "Mark taken"}
            </button>
            <button
              onClick={() =>
                update((s) => ({
                  ...s,
                  supplements: s.supplements.filter((v) => v.id !== supp.id),
                }))
              }
            >
              Remove
            </button>
          </div>
        ))}
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const fd = new FormData(form);
            const name = String(fd.get("name")).trim();
            if (!name) return;
            if (
              update((s) => ({
                ...s,
                supplements: [
                  ...s.supplements,
                  { id: crypto.randomUUID(), name, dose: String(fd.get("dose")).trim(), days: [] },
                ],
              }))
            )
              form.reset();
          }}
        >
          <div className="grid">
            <label>
              Supplement name
              <input name="name" maxLength={100} required />
            </label>
            <label>
              Serving label
              <input name="dose" maxLength={60} />
            </label>
          </div>
          <button>Add supplement</button>
        </form>
      </section>
      <details className="panel">
        <summary>Fasting timer</summary>
        <div className="stack">
          {active && (
            <p>
              Started {new Date(active.start).toLocaleString()} · {elapsed(active.start, now)}
            </p>
          )}
          <button
            onClick={() => {
              const time = Date.now();
              setNow(time);
              update((s) => ({
                ...s,
                fasts: active
                  ? s.fasts.map((f) => (f.start === active.start ? { ...f, end: time } : f))
                  : s.fasts.some((f) => !f.end)
                    ? s.fasts
                    : [...s.fasts, { start: time, end: null }],
              }));
            }}
          >
            {active ? "End fast" : "Start timer now"}
          </button>
          {data.fasts
            .filter((f) => f.end)
            .slice(-10)
            .reverse()
            .map((f) => (
              <div className="line" key={f.start}>
                <span>
                  {new Date(f.start).toLocaleDateString()} · {elapsed(f.start, f.end!)}
                </span>
                <button
                  onClick={() =>
                    update((s) => ({ ...s, fasts: s.fasts.filter((v) => v.start !== f.start) }))
                  }
                >
                  Remove
                </button>
              </div>
            ))}
        </div>
      </details>
    </>
  );
}
