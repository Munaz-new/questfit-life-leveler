import { Circle, Compass, Crown, Diamond, Gem, Hexagon, Orbit, Shield, Sparkles, Star, Trophy, Zap } from "lucide-react";
import { inventoryItem, type HunterInventory, type InventoryItem, type Rarity } from "@/lib/leveluplife/hunterInventory";

export const rarityPalettes = {
  rare: { background: "#e4f0ff", foreground: "#174374", edge: "#3776b5" },
  epic: { background: "#432368", foreground: "#f0e6ff", edge: "#a78ce2" },
  legendary: { background: "#fff0c4", foreground: "#60400b", edge: "#a57425" },
  mythical: { background: "#211b12", foreground: "#f6ce70", edge: "#dbac52" },
} satisfies Record<Rarity, { background: string; foreground: string; edge: string }>;

const emblems = { rare: Shield, epic: Hexagon, legendary: Crown, mythical: Star };
const collectibles = { rare: Diamond, epic: Gem, legendary: Sparkles, mythical: Orbit };

function itemIcon(item: InventoryItem) {
  switch (item.category) {
    case "emblem": return item.id === "store-wayfinder-emblem" ? Compass : emblems[item.rarity];
    case "collectible": return collectibles[item.rarity];
    case "aura": return item.id === "store-monarch-aura" ? Crown : Orbit;
    case "icon": return Zap;
    case "title-decoration": return Sparkles;
    case "profile-theme": return Circle;
    case "artifact": return Gem;
    case "frame": return Shield;
  }
}

export function ItemPreview({ item, large = false }: { item: InventoryItem; large?: boolean }) {
  const palette = rarityPalettes[item.rarity];
  const Icon = itemIcon(item);
  const frame = item.category === "frame";
  return (
    <div className={`grid shrink-0 place-items-center rounded-xl ${large ? "mx-auto size-24" : "size-10"}
      ${frame ? item.id === "store-onyx-frame" ? "border-4 border-dashed" : "border-4 border-double" : ""}`}
      style={{ backgroundColor: palette.background, color: palette.foreground, borderColor: palette.edge }} aria-hidden="true">
      <Icon size={large ? 38 : 20} />
    </div>
  );
}

export function HunterProfileCrest({ inventory }: { inventory: HunterInventory | undefined }) {
  const selected = inventory?.equipped;
  const emblem = selected?.emblem ? inventoryItem(selected.emblem) : undefined;
  const frame = selected?.frame ? inventoryItem(selected.frame) : undefined;
  const aura = selected?.aura ? inventoryItem(selected.aura) : undefined;
  const badge = selected?.icon ? inventoryItem(selected.icon) : undefined;
  const theme = selected?.["profile-theme"] ? inventoryItem(selected["profile-theme"]) : undefined;
  const Icon = emblem ? itemIcon(emblem) : Trophy;
  const Badge = badge ? itemIcon(badge) : null;
  const boundary = aura && rarityPalettes[aura.rarity].edge;
  const ring = aura?.id === "store-monarch-aura" ? "0 0 0 2px #dbac52, 0 0 0 4px #211b12, 0 0 0 6px #dbac52" :
    aura?.id === "store-hunter-aura" ? "0 0 0 2px #eddcff, 0 0 0 5px #7440ad" : boundary ? `0 0 0 3px ${boundary}` : undefined;
  const palette = emblem ? rarityPalettes[emblem.rarity] : theme ? rarityPalettes[theme.rarity] : undefined;
  const title = [emblem?.name, frame?.name, aura?.name, badge?.name, theme?.name].filter(Boolean).join(" · ");
  return (
    <div aria-label={title || undefined} role={title ? "img" : undefined}
      className={`relative grid size-16 shrink-0 place-items-center rounded-2xl
        ${frame ? frame.id === "store-onyx-frame" ? "border-4 border-dashed" : "border-4 border-double" : ""}
        ${palette ? "" : "bg-gradient-primary shadow-glow text-[var(--primary-foreground)]"}`}
      style={{
        backgroundColor: palette?.background, color: palette?.foreground,
        borderColor: frame ? rarityPalettes[frame.rarity].edge : undefined,
        boxShadow: ring,
      }}>
      <Icon className="size-7" aria-hidden="true" />
      {Badge && <span className="absolute -right-2 -top-2 grid size-5 place-items-center rounded-full bg-[#e4f0ff] text-[#174374]">
        <Badge size={12} aria-hidden="true" />
      </span>}
    </div>
  );
}
