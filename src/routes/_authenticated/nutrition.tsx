import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type CSSProperties } from "react";
import { addDays, parseISO } from "date-fns";
import { toast } from "sonner";
import { validNutritionRecord } from "@/lib/wellness/records";
import { MobileFrame, StorageRetry } from "@/components/leveluplife/Shell";
import { FoodPicker } from "@/components/wellness/FoodPicker";
import { FoodPlanning, DailyTrackers } from "@/components/wellness/NutritionTools";
import { addScaled, nutrientKeys, nutrients, round, type Values } from "@/lib/wellness/catalog";
import { emptyWellness, todayKey, useDeviceRecord } from "@/lib/wellness/storage";
import "@/components/wellness/Wellness.css";

export const Route = createFileRoute("/_authenticated/nutrition")({
  head: () => ({ meta: [{ title: "Nutrition diary — QuestFit" }] }),
  component: Nutrition,
});

function Nutrition() {
  const { user } = Route.useRouteContext();
  const [data, update, retry] = useDeviceRecord(
    "questfit.nutrition.v1." + (user?.id ?? "guest"),
    emptyWellness, validNutritionRecord,
  );
  const [date, setDate] = useState(todayKey);
  const [tab, setTab] = useState("Diary");
  if (!data) return <StorageRetry label="Nutrition diary" onRetry={retry} />;
  const entries = data.entries.filter((e) => e.day === date);
  const total = entries.reduce((sum, e) => addScaled(sum, e.values, 1), {} as Values);
  const week = Array.from({ length: 7 }, (_, i) => {
    const key = todayKey(addDays(parseISO(date), i - 6));
    return {
      key,
      kcal: data.entries
        .filter((e) => e.day === key)
        .reduce((sum, e) => sum + (e.values.kcal || 0), 0),
    };
  });
  const max = Math.max(1, ...week.map((d) => d.kcal));
  return (
    <MobileFrame withNav>
      <div className="wellness">
        <header className="stack">
          <h1>Nutrition diary</h1>
          <div className="line">
            <label>
              Day
              <input
                type="date"
                value={date}
                required
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value);
                }}
              />
            </label>
            <Link className="action" to="/body">
              Body measurements
            </Link>
          </div>
        </header>
        <div className="line" aria-label="Nutrition sections">
          {["Diary", "Add food", "Meal plans", "Trackers"].map((t) => (
            <button aria-pressed={tab === t} key={t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        {tab === "Diary" && (
          <>
            <div className="panel grid">
              {(["kcal", "protein", "carbs", "fat"] as const).map((k) => (
                <div className="stat" key={k}>
                  <span>{nutrients[k][0]}</span>
                  <strong>{round(total[k] || 0)}</strong>
                  <span className="muted">
                    {data.goals[k] ? "of " + data.goals[k] + " " : ""}
                    {nutrients[k][1]}
                  </span>
                </div>
              ))}
            </div>
            <div className="panel stack">
              <div className="line">
                <h2>Meals</h2>
                <button className="primary" onClick={() => setTab("Add food")}>
                  Add food
                </button>
              </div>
              {data.slots.map((meal) => (
                <details key={meal} open={entries.some((e) => e.meal === meal)}>
                  <summary>
                    {meal} ·{" "}
                    {Math.round(
                      entries
                        .filter((e) => e.meal === meal)
                        .reduce((sum, e) => sum + (e.values.kcal || 0), 0),
                    )}{" "}
                    kcal
                  </summary>
                  {entries
                    .filter((e) => e.meal === meal)
                    .map((entry) => (
                      <div className="log-row" key={entry.id}>
                        <div>
                          <strong>{entry.name}</strong>
                          <p className="muted">
                            {round(entry.quantity)} {entry.unit} · {round(entry.values.kcal || 0)}{" "}
                            kcal
                          </p>
                        </div>
                        <button
                          onClick={() => {
                            if (!confirm("Remove this food entry from your diary?")) return;
                            update((s) => ({
                              ...s,
                              entries: s.entries.filter((e) => e.id !== entry.id),
                            }));
                          }}
                          aria-label={"Remove " + entry.name}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  {!entries.some((e) => e.meal === meal) && <p className="muted">No entries.</p>}
                </details>
              ))}
              <form
                className="line"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  const slot = String(new FormData(f).get("slot")).trim();
                  if (slot && !data.slots.includes(slot))
                    update((s) => ({ ...s, slots: [...new Set([...s.slots, slot])] }));
                  f.reset();
                }}
              >
                <label>
                  Custom meal name
                  <input name="slot" maxLength={45} required />
                </label>
                <button>Add meal slot</button>
              </form>
            </div>
            <details className="panel">
              <summary>Nutrients</summary>
              <div className="grid">
                {nutrientKeys.map((k) => (
                  <div key={k}>
                    {nutrients[k][0]}{" "}
                    <strong>
                      {round(total[k] || 0)} {nutrients[k][1]}
                    </strong>
                  </div>
                ))}
              </div>
            </details>
            <section className="panel stack">
              <h2>Last seven days</h2>
              <div className="week">
                {week.map((d) => (
                  <button
                    key={d.key}
                    aria-label={d.key + ", " + Math.round(d.kcal) + " kcal"}
                    onClick={() => setDate(d.key)}
                  >
                    <i
                      style={
                        { "--height": Math.max(2, (d.kcal / max) * 65) + "px" } as CSSProperties
                      }
                    />
                    {d.key.slice(-5)}
                  </button>
                ))}
              </div>
            </section>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    [
                      date,
                      ...entries.map(
                        (e) => e.meal + " · " + e.name + " · " + round(e.quantity) + " " + e.unit,
                      ),
                      "Total: " + Math.round(total.kcal || 0) + " kcal",
                      "Water: " + (data.water[date] || 0) + " ml",
                    ].join("\n"),
                  );
                  toast.success("Day copied");
                } catch {
                  toast.error("Clipboard unavailable");
                }
              }}
            >
              Copy day summary
            </button>
          </>
        )}
        {tab === "Add food" && (
          <FoodPicker
            custom={data.custom}
            favorites={data.favorites}
            slots={data.slots}
            onFavorite={(id) =>
              update((s) => ({
                ...s,
                favorites: s.favorites.includes(id)
                  ? s.favorites.filter((i) => i !== id)
                  : [...s.favorites, id],
              }))
            }
            onCreate={(food) => update((s) => ({ ...s, custom: [...s.custom, food] }))}
            onAdd={(food, quantity, meal, cooked) => {
              const values = addScaled(
                {},
                food.values,
                quantity / 100 / (cooked && food.cookedYield > 0 ? food.cookedYield : 1),
              );
              if (
                update((s) => ({
                  ...s,
                  entries: [
                    ...s.entries,
                    {
                      id: crypto.randomUUID(),
                      day: date,
                      meal,
                      name: food.name,
                      quantity,
                      unit: food.unit,
                      values,
                    },
                  ],
                }))
              )
                toast.success("Added " + food.name + " to " + meal);
            }}
          />
        )}
        {tab === "Meal plans" && <FoodPlanning data={data} update={update} date={date} />}
        {tab === "Trackers" && <DailyTrackers data={data} update={update} date={date} />}
      </div>
    </MobileFrame>
  );
}
