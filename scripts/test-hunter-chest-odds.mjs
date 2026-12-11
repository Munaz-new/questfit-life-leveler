import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
try {
  const { chestOdds, inventoryCatalog, rollChestItem } = await server.ssrLoadModule("/src/lib/leveluplife/hunterInventory.ts");
  for (const tier of ["epic", "legendary"]) {
    const counts = Object.fromEntries(Object.keys(chestOdds[tier]).map(rarity => [rarity, 0]));
    for (let index = 0; index < 10_000; index++) {
      // Even samples verify the actual cumulative intervals without a flaky statistical test.
      const roll = (index + 0.5) / 10_000;
      counts[rollChestItem(tier, roll, 0).rarity]++;
    }
    assert.deepEqual(counts, Object.fromEntries(Object.entries(chestOdds[tier]).map(([rarity, percent]) => [rarity, percent * 100])));
    assert.equal(Object.values(counts).reduce((sum, count) => sum + count, 0), 10_000);
  }
  for (const [roll, rarity] of [[0, "rare"], [0.45, "epic"], [0.85, "legendary"], [0.99, "mythical"]]) {
    const pool = inventoryCatalog.filter(item => item.rarity === rarity);
    for (const [index, item] of pool.entries()) assert.equal(rollChestItem("epic", roll, index / pool.length), item);
  }
  for (const [roll, rarity] of [[0, "epic"], [0.6, "legendary"], [0.95, "mythical"]]) {
    assert.equal(rollChestItem("legendary", roll, 0).rarity, rarity);
  }
  for (const invalid of [NaN, Infinity, -1, null, "0.1", 1]) {
    assert.equal(rollChestItem("epic", invalid, 0), undefined);
    assert.equal(rollChestItem("epic", 0, invalid), undefined);
  }
  assert.equal(new Set(inventoryCatalog.map(item => item.id)).size, 16);
  console.log("Epic and Legendary odds, exact boundaries, four equally weighted cosmetics per rarity and invalid rolls passed.");
} finally {
  await server.close();
}
