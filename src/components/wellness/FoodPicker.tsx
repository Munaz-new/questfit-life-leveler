import { useMemo, useState } from "react";
import { Star, Utensils } from "lucide-react";
import { catalog, nutrients, round, type Food, type Values } from "@/lib/wellness/catalog";

export function FoodPicker({
  custom,
  favorites,
  slots,
  onFavorite,
  onAdd,
  onCreate,
}: {
  custom: Food[];
  favorites: string[];
  slots: string[];
  onFavorite: (id: string) => void;
  onAdd: (food: Food, quantity: number, meal: string, cooked: boolean) => void;
  onCreate: (food: Food) => void;
}) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("All");
  const [limit, setLimit] = useState(24);
  const [food, setFood] = useState<Food>(catalog[0]);
  const [quantity, setQuantity] = useState(String(food.grams));
  const [meal, setMeal] = useState(slots[0]);
  const [cooked, setCooked] = useState(false);
  const all = useMemo(() => [...custom, ...catalog], [custom]);
  const groups = useMemo(() => Array.from(new Set(all.map((f) => f.group))).sort(), [all]);
  const matches = all.filter(
    (f) =>
      (group === "All" || (group === "Favorites" ? favorites.includes(f.id) : f.group === group)) &&
      f.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  function pick(item: Food) {
    setFood(item);
    setQuantity(String(item.grams));
    setCooked(false);
  }
  const factor = Number(quantity) / (cooked && food.cookedYield ? food.cookedYield : 1) / 100;
  return (
    <>
      <section className="panel stack">
        <h2>Food library</h2>
        <div className="grid">
          <label>
            Search foods and dishes
            <input
              type="search"
              placeholder="e.g. banana"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(24);
              }}
            />
          </label>
          <label>
            Category
            <select
              value={group}
              onChange={(e) => {
                setGroup(e.target.value);
                setLimit(24);
              }}
            >
              {["All", "Favorites", ...groups].map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="food-list" aria-label="Food results">
          {matches.slice(0, limit).map((f) => (
            <button
              type="button"
              key={f.id}
              aria-pressed={f.id === food.id}
              onClick={() => pick(f)}
            >
              {f.id.startsWith("a:") ? (
                <img loading="lazy" src={"/gymmane/food/" + f.id.slice(2) + ".webp"} alt="" />
              ) : (
                <Utensils aria-hidden="true" size={18} />
              )}
              {f.name}
            </button>
          ))}
          {!matches.length && <span className="muted">No matching foods.</span>}
          {limit < matches.length && (
            <button onClick={() => setLimit(limit + 24)}>Show more foods</button>
          )}
        </div>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (Number.isFinite(factor) && factor > 0) onAdd(food, Number(quantity), meal, cooked);
          }}
        >
          <div className="line">
            <h3 className="font-semibold">{food.name}</h3>
            <button
              type="button"
              aria-label={favorites.includes(food.id) ? "Remove favorite" : "Save favorite"}
              aria-pressed={favorites.includes(food.id)}
              onClick={() => onFavorite(food.id)}
            >
              <Star size={16} />
            </button>
          </div>
          {food.ingredients && (
            <details>
              <summary>Ingredients</summary>
              <ul>
                {food.ingredients.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </details>
          )}
          <div className="grid">
            <label>
              Amount ({food.unit})
              <input
                type="number"
                min="0.1"
                max="100000"
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>
            <label>
              Meal
              <select value={meal} onChange={(e) => setMeal(e.target.value)}>
                {slots.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {food.cookedYield > 0 && (
              <label>
                Weight basis
                <select
                  value={cooked ? "cooked" : "raw"}
                  onChange={(e) => setCooked(e.target.value === "cooked")}
                >
                  <option value="raw">Raw</option>
                  <option value="cooked">Cooked</option>
                </select>
              </label>
            )}
          </div>
          {food.portion && (
            <button
              className="justify-self-start"
              type="button"
              onClick={() =>
                setQuantity(String(round(food.grams * (cooked ? food.cookedYield : 1))))
              }
            >
              Use one {food.portion} ({round(food.grams * (cooked ? food.cookedYield : 1))}{" "}
              {food.unit})
            </button>
          )}
          <p className="muted" aria-live="polite">
            {Math.round((food.values.kcal || 0) * factor)} kcal ·{" "}
            {round((food.values.protein || 0) * factor)} g protein ·{" "}
            {round((food.values.carbs || 0) * factor)} g carbs ·{" "}
            {round((food.values.fat || 0) * factor)} g fat
          </p>
          <button className="primary">Log food</button>
        </form>
      </section>
      <details className="panel">
        <summary>Create custom food</summary>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            const name = String(data.get("name")).trim();
            if (!name) return;
            const values: Values = Object.fromEntries(
              ["kcal", "protein", "carbs", "fat"].map((k) => [k, Number(data.get(k))]),
            );
            const item: Food = {
              id: crypto.randomUUID(),
              name,
              unit: data.get("unit") === "ml" ? "ml" : "g",
              values,
              group: "custom",
              portion: "",
              grams: 100,
              cookedYield: 0,
            };
            onCreate(item);
            pick(item);
            form.reset();
          }}
        >
          <label>
            Food name
            <input required maxLength={100} name="name" />
          </label>
          <label>
            Nutrition label basis
            <select name="unit">
              <option value="g">Per 100 g</option>
              <option value="ml">Per 100 ml</option>
            </select>
          </label>
          <div className="grid">
            {(["kcal", "protein", "carbs", "fat"] as const).map((k) => (
              <label key={k}>
                {nutrients[k][0]} ({nutrients[k][1]})
                <input
                  type="number"
                  name={k}
                  step="any"
                  min="0"
                  max="10000"
                  required
                  defaultValue="0"
                />
              </label>
            ))}
          </div>
          <button>Save food</button>
        </form>
      </details>
    </>
  );
}
