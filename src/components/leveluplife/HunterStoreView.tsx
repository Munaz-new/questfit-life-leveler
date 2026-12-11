import { useState } from "react";
import { ChevronRight, Coins, Sparkles } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { coinBalance, hunterStoreCatalog, storePurchaseStatus, type InventoryItem } from "@/lib/leveluplife/hunterInventory";
import { useApp } from "@/lib/leveluplife/store";
import { HunterProfileCrest, ItemPreview, rarityPalettes } from "./InventoryCosmetics";
import { InventorySaveFeedback } from "./HunterInventoryView";

const quantity = new Intl.NumberFormat();

export function HunterStoreView() {
  const { savedHunterInventory } = useApp();
  return (
    <section aria-labelledby="hunter-store-heading" className="space-y-3">
      <h1 id="hunter-store-heading" className="text-2xl font-bold tracking-tight">Hunter Store</h1>
      <p className="flex items-center gap-2 rounded-xl bg-secondary p-3 text-sm font-semibold text-secondary-foreground">
        <Coins size={18} aria-hidden="true" /> {quantity.format(coinBalance(savedHunterInventory))} Hunter Coins
      </p>
      <ul className="divide-y divide-border">{hunterStoreCatalog.map(item =>
        <StoreRow key={item.id} item={item} />)}</ul>
    </section>
  );
}

function StoreRow({ item }: { item: (typeof hunterStoreCatalog)[number] }) {
  const { savedHunterInventory, inventorySaved, purchaseHunterItem } = useApp();
  const [confirming, setConfirming] = useState(false);
  const purchase = storePurchaseStatus(savedHunterInventory, item.id);
  const owned = purchase.status === "owned";
  const price = quantity.format(item.price);
  return (
    <li>
      <Dialog onOpenChange={open => { if (!open) setConfirming(false); }}>
        <DialogTrigger asChild>
          <button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-xl py-2 text-left focus-visible:outline-2 focus-visible:outline-ring">
            <ItemPreview item={item} />
            <span className="min-w-0 flex-1">
              <strong className="block text-sm">{item.name}</strong>
              <span className="block text-xs capitalize text-muted-foreground">{item.rarity}</span>
            </span>
            <span className="shrink-0 text-xs font-semibold">{owned ? "Owned" : `${price} coins`}</span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </DialogTrigger>
        <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border-border bg-card p-5 text-card-foreground motion-reduce:animate-none">
          <DialogTitle className="pr-12">{item.name}</DialogTitle>
          <DialogDescription>{item.description}</DialogDescription>
          <CosmeticPreview item={item} />
          <p className="text-sm text-muted-foreground capitalize">{item.rarity} · {price} Hunter Coins</p>
          <InventorySaveFeedback />
          {owned ? <div className="space-y-2">
            <p role="status" className="text-sm font-semibold">Owned · Available in Inventory</p>
            <Link to="/progress" search={{ view: "inventory" }} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Open Inventory</Link>
          </div> : purchase.status === "insufficient" ? <p className="text-sm">
            You need {quantity.format(purchase.shortfall)} more Hunter Coins.
          </p> : purchase.status === "available" && confirming ? <div className="space-y-2">
            <p className="text-sm">Spend {price} Hunter Coins? Your balance after purchase will be {quantity.format(coinBalance(savedHunterInventory) - item.price)}.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" type="button" onClick={() => setConfirming(false)} className="min-h-11 flex-1">Cancel</Button>
              <Button type="button" onClick={() => purchaseHunterItem(item.id)} disabled={!inventorySaved} className="min-h-11 flex-1">Confirm purchase</Button>
            </div>
          </div> : purchase.status === "available" ? <Button type="button" disabled={!inventorySaved}
            onClick={() => setConfirming(true)} className="min-h-11">Buy for {price} coins</Button> : <p className="text-sm">Unavailable</p>}
        </DialogContent>
      </Dialog>
    </li>
  );
}

function CosmeticPreview({ item }: { item: InventoryItem }) {
  if (item.category === "collectible" || item.category === "artifact") return <ItemPreview item={item} large />;
  if (item.category === "title-decoration") return <div className="rounded-xl bg-secondary p-3 text-center text-sm text-secondary-foreground">
    <Sparkles size={13} aria-hidden="true" className="mr-1 inline" />Hunter title · Gate Walker
  </div>;
  const theme = item.category === "profile-theme" ? rarityPalettes[item.rarity] : undefined;
  return <div className="flex items-center gap-3 rounded-xl border border-border p-4"
    style={theme ? { backgroundColor: theme.background, color: theme.foreground } : undefined}>
    <HunterProfileCrest inventory={{ coinTransactions: {}, chests: {}, equipped: { [item.category]: item.id } }} />
    <span className="text-sm font-semibold">Profile preview</span>
  </div>;
}
