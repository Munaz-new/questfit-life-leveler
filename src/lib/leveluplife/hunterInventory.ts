import { gateRewardDefinitions } from "./hunterGate";
import { specialQuestXpEntries, validHunterXpReward, type SpecialQuestXp } from "./hunterXp";
import type { AppState } from "./types";

export type Rarity = "rare" | "epic" | "legendary" | "mythical";
export type ChestTier = "epic" | "legendary";
export type CosmeticSlot = "emblem" | "frame" | "aura" | "icon" | "title-decoration" | "profile-theme" | "artifact";
type ItemCategory = CosmeticSlot | "collectible";

export const chestOdds = {
  epic: { rare: 45, epic: 40, legendary: 14, mythical: 1 },
  legendary: { rare: 0, epic: 60, legendary: 35, mythical: 5 },
} as const satisfies Record<ChestTier, Record<Rarity, number>>;

export const chestNames = { epic: "Epic Chest", legendary: "Legendary Chest" } as const;
const chestCategories = { emblem: "Emblems", frame: "Profile frames", aura: "Auras", collectible: "Collectibles" } as const;
export const itemCategories = { ...chestCategories, icon: "Profile icons", "title-decoration": "Title decorations",
  "profile-theme": "Profile themes", artifact: "Artifacts" } as const;
const rarityNames: Record<Rarity, string> = { rare: "Azure", epic: "Nightglass", legendary: "Sunforged", mythical: "Eclipse" };
const itemNames: Record<keyof typeof chestCategories, string> = { emblem: "Sigil", frame: "Frame", aura: "Aura", collectible: "Relic" };
const descriptions: Record<keyof typeof chestCategories, string> = {
  emblem: "An emblem for your profile crest.",
  frame: "A frame around your profile crest.",
  aura: "A colored halo behind your profile crest.",
  collectible: "A display piece in your Hunter Inventory.",
};
const rarities: Rarity[] = ["rare", "epic", "legendary", "mythical"];
export const inventoryCatalog = rarities.flatMap(rarity =>
  (Object.keys(chestCategories) as (keyof typeof chestCategories)[]).map(category => ({
    id: `${rarity}-${category}`, rarity, category, name: `${rarityNames[rarity]} ${itemNames[category]}`,
    description: descriptions[category],
  })),
);
export type InventoryItem = { id: string; name: string; rarity: Rarity; category: ItemCategory; description: string };
type StoreItem = InventoryItem & { price: number };
export const hunterStoreCatalog: readonly StoreItem[] = [
  { id: "store-comet-icon", name: "Comet profile icon", rarity: "rare", category: "icon", price: 100, description: "Adds a comet badge to your profile crest." },
  { id: "store-wayfinder-emblem", name: "Wayfinder emblem", rarity: "rare", category: "emblem", price: 250, description: "Displays a compass as your profile emblem." },
  { id: "store-hunter-aura", name: "Hunter aura", rarity: "epic", category: "aura", price: 500, description: "Adds a violet perimeter to your profile crest." },
  { id: "store-onyx-frame", name: "Onyx profile frame", rarity: "epic", category: "frame", price: 750, description: "Adds a segmented frame to your profile crest." },
  { id: "store-laurel-title", name: "Laurel title decoration", rarity: "epic", category: "title-decoration", price: 1000, description: "Adds a laurel accent to your equipped achievement title." },
  { id: "store-sunhall-theme", name: "Sunhall profile theme", rarity: "legendary", category: "profile-theme", price: 2500, description: "Gives your profile crest and identity panel a gold theme." },
  { id: "store-monarch-aura", name: "Monarch aura", rarity: "mythical", category: "aura", price: 5000, description: "Adds a double gold perimeter to your profile crest." },
  { id: "store-transcendent-artifact", name: "Transcendent artifact", rarity: "mythical", category: "artifact", price: 10000, description: "Displays the Transcendent artifact on your profile." },
];
const itemsById = new Map([...inventoryCatalog, ...hunterStoreCatalog].map(item => [item.id, item]));
const storeItemsById = new Map(hunterStoreCatalog.map(item => [item.id, item]));
export const inventoryItem = (id: string) => itemsById.get(id);

type CoinEarning = { id: string; questRewardId: string; earnedAt: string; amount: number; source: "special-quest" };
type CoinPurchase = { id: string; itemId: string; purchasedAt: string; amount: number; source: "store" };
export type CoinTransaction = CoinEarning | CoinPurchase;
export type ItemAcquisition =
  | { id: string; date: string; source: "chest"; tier: ChestTier; questRewardId: string }
  | { id: string; date: string; source: "store" };
export type HunterChest = { id: string; questRewardId: string; earnedAt: string; tier: ChestTier; itemId: string; openedAt?: string };
export interface HunterInventory {
  coinTransactions: Record<string, CoinTransaction>;
  chests: Record<string, HunterChest>;
  equipped: Partial<Record<CosmeticSlot, string>>;
}

const coinId = (rewardId: string) => `coins:${rewardId}`;
const purchaseId = (itemId: string) => `purchase:${itemId}`;
const chestId = (rewardId: string) => `chest:${rewardId}`;
export const inventoryRewardIds = (rewardId: string) => ({ coinId: coinId(rewardId), chestId: chestId(rewardId) });

export function rollChestItem(tier: ChestTier, rarityRoll: number, itemRoll: number) {
  if ((tier !== "epic" && tier !== "legendary") ||
      ![rarityRoll, itemRoll].every(roll => Number.isFinite(roll) && roll >= 0 && roll < 1)) return;
  let boundary = 0;
  const rarity = rarities.find(key => {
    boundary += chestOdds[tier][key];
    return rarityRoll < boundary / 100;
  }) ?? "mythical";
  const pool = inventoryCatalog.filter(item => item.rarity === rarity);
  return pool[Math.floor(itemRoll * pool.length)];
}

export function coinBalance(inventory: HunterInventory | undefined) {
  return Object.values(inventory?.coinTransactions ?? {}).reduce((total, row) => total + row.amount, 0);
}

export function grantGateInventory(inventory: HunterInventory | undefined, reward: SpecialQuestXp,
  rolls: Readonly<{ rarity: number; item: number }>): HunterInventory | undefined {
  if (reward.inventoryVersion !== 1 || !validHunterXpReward(reward, reward.id) || !Number.isFinite(time(reward.earnedAt))) return;
  const current = inventory ?? { coinTransactions: {}, chests: {}, equipped: {} };
  const ids = inventoryRewardIds(reward.id);
  if (Object.hasOwn(current.coinTransactions, ids.coinId) || Object.hasOwn(current.chests, ids.chestId)) return;
  const { coins, chest: tier } = gateRewardDefinitions[reward.category];
  const item = rollChestItem(tier, rolls.rarity, rolls.item);
  const balance = coinBalance(inventory);
  if (!item || balance < 0 || !Number.isSafeInteger(balance + coins)) return;
  return {
    ...current,
    coinTransactions: { ...current.coinTransactions, [ids.coinId]: {
      id: ids.coinId, questRewardId: reward.id, earnedAt: reward.earnedAt, amount: coins, source: "special-quest",
    } },
    chests: { ...current.chests, [ids.chestId]: {
      id: ids.chestId, questRewardId: reward.id, earnedAt: reward.earnedAt, tier, itemId: item.id,
    } },
  };
}

function time(value: unknown) {
  if (typeof value !== "string") return NaN;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value ? parsed : NaN;
}

export function openInventoryChest(inventory: HunterInventory, id: string, openedAt: string): HunterInventory {
  const chest = Object.hasOwn(inventory.chests, id) ? inventory.chests[id] : undefined;
  if (!chest || chest.openedAt !== undefined || !(time(openedAt) >= time(chest.earnedAt))) return inventory;
  return { ...inventory, chests: { ...inventory.chests, [id]: { ...chest, openedAt } } };
}

export function storePurchaseStatus(inventory: HunterInventory | undefined, itemId: string) {
  const item = storeItemsById.get(itemId);
  if (!item) return { status: "unavailable" } as const;
  if (Object.hasOwn(inventory?.coinTransactions ?? {}, purchaseId(itemId))) return { status: "owned" } as const;
  const balance = coinBalance(inventory);
  if (!Number.isSafeInteger(balance) || balance < 0) return { status: "unavailable" } as const;
  if (balance < item.price) return { status: "insufficient", shortfall: item.price - balance } as const;
  return { status: "available", item } as const;
}

export function purchaseStoreItem(inventory: HunterInventory | undefined, itemId: string, purchasedAt: string) {
  const result = storePurchaseStatus(inventory, itemId);
  if (!inventory || result.status !== "available" || !Number.isFinite(time(purchasedAt))) return inventory;
  const id = purchaseId(itemId);
  const transaction: CoinPurchase = { id, itemId, purchasedAt, amount: -result.item.price, source: "store" };
  return { ...inventory, coinTransactions: { ...inventory.coinTransactions, [id]: transaction } };
}

export function ownedItems(inventory: HunterInventory | undefined) {
  const owned = new Map<string, ItemAcquisition[]>();
  function add(itemId: string, acquired: ItemAcquisition) {
    const acquisitions = owned.get(itemId) ?? [];
    acquisitions.push(acquired);
    owned.set(itemId, acquisitions);
  }
  for (const chest of Object.values(inventory?.chests ?? {})) {
    if (chest.openedAt) add(chest.itemId, { id: chest.id, date: chest.openedAt, source: "chest",
      tier: chest.tier, questRewardId: chest.questRewardId });
  }
  for (const purchase of Object.values(inventory?.coinTransactions ?? {})) {
    if (purchase.source === "store") add(purchase.itemId, { id: purchase.id, date: purchase.purchasedAt, source: "store" });
  }
  return owned;
}

export function toggleInventoryItem(inventory: HunterInventory, id: string): HunterInventory {
  const item = inventoryItem(id);
  if (!item || item.category === "collectible" ||
      !Object.hasOwn(inventory.coinTransactions, purchaseId(id)) &&
      !Object.values(inventory.chests).some(chest => chest.itemId === id && chest.openedAt)) return inventory;
  const equipped = { ...inventory.equipped };
  if (equipped[item.category] === id) delete equipped[item.category];
  else equipped[item.category] = id;
  return { ...inventory, equipped };
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function validHunterInventory(value: unknown, rewards: AppState["hunterXpRewards"]) {
  const awards = specialQuestXpEntries(rewards).filter(reward => reward.inventoryVersion === 1);
  if (value === undefined) return awards.length === 0;
  if (!record(value) || !record(value.coinTransactions) || !record(value.chests) || !record(value.equipped)) return false;
  const { coinTransactions, chests, equipped } = value;
  if (Object.keys(chests).length !== awards.length) return false;
  const earnings = new Set<string>();
  let balance = 0;
  const owned = new Set<string>();
  for (const reward of awards) {
    const ids = inventoryRewardIds(reward.id);
    const transaction = coinTransactions[ids.coinId];
    const chest = chests[ids.chestId];
    const budget = gateRewardDefinitions[reward.category];
    if (!record(transaction) || transaction.id !== ids.coinId || transaction.questRewardId !== reward.id ||
        transaction.amount !== budget.coins || transaction.source !== "special-quest" || transaction.earnedAt !== reward.earnedAt ||
        !record(chest) || chest.id !== ids.chestId || chest.questRewardId !== reward.id ||
        chest.tier !== budget.chest || chest.earnedAt !== reward.earnedAt ||
        !Number.isFinite(time(chest.earnedAt))) return false;
    const item = typeof chest.itemId === "string" && inventoryItem(chest.itemId);
    if (!item || !chestOdds[budget.chest][item.rarity]) return false;
    if (chest.openedAt !== undefined) {
      if (!(time(chest.openedAt) >= time(chest.earnedAt))) return false;
      owned.add(item.id);
    }
    earnings.add(ids.coinId);
  }
  // Reconstruct the balance in ledger order. Each purchase is also its ownership receipt.
  for (const [id, transaction] of Object.entries(coinTransactions)) {
    if (!record(transaction)) return false;
    if (earnings.has(id)) {
      balance += transaction.amount as number; // Checked against the matching quest award above.
    } else {
      const item = typeof transaction.itemId === "string" && storeItemsById.get(transaction.itemId);
      if (!item || transaction.source !== "store" || transaction.id !== id || id !== purchaseId(item.id) ||
          transaction.amount !== -item.price || !Number.isFinite(time(transaction.purchasedAt))) return false;
      balance -= item.price;
      owned.add(item.id);
    }
    if (!Number.isSafeInteger(balance) || balance < 0) return false;
  }
  return Object.entries(equipped).every(([slot, id]) =>
    typeof id === "string" && slot !== "collectible" && owned.has(id) && inventoryItem(id)?.category === slot);
}
