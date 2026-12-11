import { Backpack, Box, ChevronRight, Coins } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { chestNames, chestOdds, coinBalance, inventoryItem, itemCategories, ownedItems,
  type ChestTier, type ItemAcquisition, type InventoryItem } from "@/lib/leveluplife/hunterInventory";
import { useApp } from "@/lib/leveluplife/store";
import { ItemPreview, rarityPalettes } from "./InventoryCosmetics";

export function InventoryLink() {
  return <Link to="/progress" search={{ view: "inventory" }}
    className="flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
    <Backpack size={18} aria-hidden="true" /><span className="flex-1">Hunter Inventory</span><ChevronRight size={16} aria-hidden="true" />
  </Link>;
}

const acquiredDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const amount = new Intl.NumberFormat();
const displayDate = (date: string) => acquiredDate.format(new Date(date));

function ChestOdds({ tier }: { tier: ChestTier }) {
  return (
    <ul className="grid grid-cols-2 gap-2 text-sm">
      {Object.entries(chestOdds[tier]).filter(([, percent]) => percent > 0).map(([rarity, percent]) =>
        <li key={rarity} className="flex justify-between gap-2 rounded-lg bg-secondary px-2 py-1.5 text-secondary-foreground">
          <span className="capitalize">{rarity}</span><span className="font-semibold">{percent}%</span>
        </li>)}
    </ul>
  );
}

export function HunterInventoryView() {
  const { state, savedHunterInventory: inventory, inventorySaved, openHunterChest } = useApp();
  const [selected, setSelected] = useState<string>();
  const [openRequested, setOpenRequested] = useState(false);
  const [openingError, setOpeningError] = useState("");
  const chestHeading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const revealTitle = useRef<HTMLParagraphElement>(null);
  const unopened = Object.values(inventory?.chests ?? {}).filter(chest => !chest.openedAt)
    .sort((a, b) => b.earnedAt.localeCompare(a.earnedAt));
  const owned = ownedItems(inventory);
  const transactions = Object.values(inventory?.coinTransactions ?? {}).reverse();
  const chest = selected ? inventory?.chests[selected] : undefined;
  const revealed = chest?.openedAt ? inventoryItem(chest.itemId) : undefined;
  useEffect(() => {
    if (revealed) revealTitle.current?.focus();
  }, [revealed]);
  const source = (id: string) => state.hunterXpRewards?.[id]?.label ?? "Special quest";

  return (
    <>
      <h1 className="mb-5 text-2xl font-bold tracking-tight">Hunter Inventory</h1>
      <section aria-label="Hunter Coin balance" className="mb-5 rounded-2xl bg-secondary p-4 text-secondary-foreground">
        <div className="flex items-center gap-3"><Coins size={22} aria-hidden="true" />
          <div><p className="text-sm text-muted-foreground">Hunter Coins</p><p className="text-2xl font-semibold">{amount.format(coinBalance(inventory))}</p></div>
        </div>
        {transactions.length > 0 && <details className="mt-2 text-sm">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">Coin activity</summary>
          <ul className="divide-y divide-border">
            {transactions.map(row => <li key={row.id} className="flex items-center justify-between gap-3 py-2">
              <span>{row.source === "store" ? inventoryItem(row.itemId)?.name : source(row.questRewardId)}
                <span className="block text-xs text-muted-foreground">{row.source === "store" ? "Store purchase · " : ""}
                  {displayDate(row.source === "store" ? row.purchasedAt : row.earnedAt)}</span></span>
              <span className="shrink-0 font-semibold">{row.amount > 0 ? "+" : ""}{amount.format(row.amount)}</span>
            </li>)}
          </ul>
        </details>}
      </section>
      <section className="mb-5" aria-labelledby="hunter-chests">
        <h2 id="hunter-chests" tabIndex={-1} ref={chestHeading} className="text-lg font-semibold outline-none">Unopened chests · {unopened.length}</h2>
        {unopened.length ? <ul className="mt-2 divide-y divide-border">
          {unopened.map(row => <li key={row.id}>
            <button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-lg py-2 text-left focus-visible:outline-2 focus-visible:outline-ring"
              onClick={event => { trigger.current = event.currentTarget; setSelected(row.id); setOpenRequested(false); setOpeningError(""); }}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ backgroundColor: rarityPalettes[row.tier].background, color: rarityPalettes[row.tier].foreground }}><Box size={20} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1"><strong className="block text-sm">{chestNames[row.tier]}</strong><span className="text-xs text-muted-foreground">{source(row.questRewardId)} · {displayDate(row.earnedAt)}</span></span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>)}
        </ul> : <p className="mt-2 text-sm text-muted-foreground">Complete a Hunter’s Gate quest to earn a chest.</p>}
        <details className="mt-2 text-sm">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">Chest odds and duplicates</summary>
          <p className="mb-2 text-muted-foreground">Each chest contains one cosmetic. Duplicate cosmetics add a copy to your collection.</p>
          <div className="space-y-2">{(["epic", "legendary"] as const).map(tier => <div key={tier}><h3 className="mb-1 font-semibold">{chestNames[tier]}</h3><ChestOdds tier={tier} /></div>)}</div>
        </details>
      </section>
      <section aria-labelledby="hunter-collection">
        <h2 id="hunter-collection" className="text-lg font-semibold">Collection · {owned.size}</h2>
        {owned.size === 0 ? <p className="mt-2 text-sm text-muted-foreground">Open an earned chest to reveal your first cosmetic.</p> :
          Object.entries(itemCategories).map(([category, label]) => {
            const items = [...owned.entries()].flatMap(([id, copies]) => {
              const item = inventoryItem(id);
              return item?.category === category ? [{ item, copies }] : [];
            });
            return items.length > 0 && <div key={category} className="mt-4">
              <h3 className="text-sm font-semibold">{label}</h3>
              <ul className="divide-y divide-border">{items.map(({ item, copies }) =>
                <OwnedItem key={item.id} item={item} copies={copies} source={source} />)}</ul>
            </div>;
          })}
      </section>
      <Dialog open={Boolean(chest)} onOpenChange={open => { if (!open) setSelected(undefined); }}>
        {chest && <DialogContent
          className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border-border bg-card p-5 text-card-foreground motion-reduce:animate-none"
          onCloseAutoFocus={event => { event.preventDefault(); if (trigger.current?.isConnected) trigger.current.focus(); else chestHeading.current?.focus(); }}>
          <DialogTitle className="pr-12">{revealed ? "Chest opened" : chestNames[chest.tier]}</DialogTitle>
          <DialogDescription>{source(chest.questRewardId)} · Earned {displayDate(chest.earnedAt)}</DialogDescription>
          {revealed ? <div className="space-y-2 text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200" role="status">
            <ItemPreview item={revealed} large />
            <p className="text-xs font-semibold capitalize text-muted-foreground">{revealed.rarity}</p>
            <p tabIndex={-1} ref={revealTitle} className="text-lg font-semibold outline-none">{revealed.name}</p>
            <p className="text-sm text-muted-foreground">{revealed.description} · {owned.get(revealed.id)?.length ?? 1} owned</p>
          </div> : <>
            <ChestOdds tier={chest.tier} />
            <InventorySaveFeedback />
            {openingError && <p role="status" className="text-sm text-muted-foreground">{openingError}</p>}
            <Button type="button" disabled={!inventorySaved || openRequested} className="min-h-11" onClick={() => {
              if (Date.now() < Date.parse(chest.earnedAt)) { setOpeningError("Check your device time before opening this chest."); return; }
              setOpenRequested(true);
              openHunterChest(chest.id);
            }}>{openRequested ? "Saving chest result…" : "Open chest"}</Button>
          </>}
        </DialogContent>}
      </Dialog>
    </>
  );
}

function OwnedItem({ item, copies, source }: { item: InventoryItem; copies: ItemAcquisition[]; source: (id: string) => string }) {
  const { savedHunterInventory, inventorySaved, equipHunterItem } = useApp();
  const slot = item.category === "collectible" ? undefined : item.category;
  const equipped = slot !== undefined && savedHunterInventory?.equipped[slot] === item.id;
  return (
    <li>
      <Dialog>
        <DialogTrigger asChild><button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-lg py-2 text-left focus-visible:outline-2 focus-visible:outline-ring">
          <ItemPreview item={item} />
          <span className="min-w-0 flex-1"><strong className="block text-sm">{item.name}</strong>
            <span className="text-xs capitalize text-muted-foreground">{item.rarity} · {copies.length} owned{equipped && " · Equipped"}</span></span>
          <ChevronRight size={16} aria-hidden="true" />
        </button></DialogTrigger>
        <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border-border bg-card p-5 text-card-foreground motion-reduce:animate-none">
          <DialogTitle className="pr-12">{item.name}</DialogTitle>
          <DialogDescription className="capitalize">{item.rarity} · {copies.length} owned{equipped && " · Equipped"}</DialogDescription>
          <ItemPreview item={item} large />
          <p className="text-sm text-muted-foreground">{item.description}</p>
          <ul aria-label="Acquisition history" className="divide-y divide-border text-sm">{[...copies].reverse().map(copy =>
            <li key={copy.id} className="py-2">{copy.source === "store" ? "Hunter Store" : `${source(copy.questRewardId)} · ${chestNames[copy.tier]}`}
              <span className="block text-xs text-muted-foreground">{displayDate(copy.date)}</span></li>)}</ul>
          <InventorySaveFeedback />
          {slot && <Button type="button" disabled={!inventorySaved} className="min-h-11" onClick={() => equipHunterItem(item.id)}>{equipped ? "Unequip" : "Equip on profile"}</Button>}
        </DialogContent>
      </Dialog>
    </li>
  );
}


export function InventorySaveFeedback() {
  const { inventorySaveError, retryInventorySave } = useApp();
  if (inventorySaveError === "changed") return <p role="alert" className="text-sm text-muted-foreground">
    QuestFit progress changed in another window. Reopen QuestFit to load the saved inventory.
  </p>;
  if (inventorySaveError !== "storage") return null;
  return <div role="alert" className="space-y-2 text-sm text-muted-foreground">
    <p>Your inventory change could not be saved. Your previous inventory is still on this device.</p>
    <Button type="button" variant="outline" className="min-h-11" onClick={retryInventorySave}>Retry inventory save</Button>
  </div>;
}
