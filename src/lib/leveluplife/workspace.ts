// Before account isolation, QuestFit used one unnamed workspace. Leave its
// records in place, including IndexedDB photos and interrupted restores.
const ACTIVE = "questfit.workspace.active";
const OWNER = "questfit.workspace.legacyOwner";
let documentNamespace: string | undefined;

function namespace() {
  if (documentNamespace === undefined) {
    const saved = localStorage.getItem(ACTIVE);
    if (saved && !/^[a-zA-Z0-9_-]{1,128}$/.test(saved)) throw new Error("Unreadable workspace selection.");
    documentNamespace = saved ?? "";
  }
  return documentNamespace;
}

export function workspaceKey(key: string) {
  const prefix = namespace();
  return prefix ? `questfit.workspace.${prefix}.${key}` : key;
}

// The caller reloads on a change so mounted components cannot write their
// previous in-memory profile into the newly selected workspace.
export function selectWorkspace(scope: string, confirmLegacy?: () => boolean) {
  if (!/^(guest|[a-zA-Z0-9_-]{8,128})$/.test(scope)) throw new Error("Invalid QuestFit profile.");
  const current = namespace();
  if (localStorage.getItem(workspaceKey("questfit.backup.pendingRestore")) !== null)
    throw new Error("Reopen QuestFit to recover the interrupted restore before switching profiles.");
  let owner = localStorage.getItem(OWNER);
  if (!owner) {
    const original = localStorage.getItem("leveluplife.v1");
    const legacyProfile = original ? JSON.parse(original)?.profile : null;
    if (!legacyProfile || legacyProfile.isGuest === true || (legacyProfile.isGuest == null && localStorage.getItem("leveluplife.guest") === "1")) owner = "guest";
    else if (current !== scope && (scope !== "guest" || legacyProfile.isGuest == null) &&
        localStorage.getItem(`questfit.workspace.${scope}.leveluplife.v1`) === null && confirmLegacy?.()) owner = scope;
    // The original guest needs no migration write, even when storage is full.
    if (owner && !(owner === "guest" && scope === "guest" && current === "")) localStorage.setItem(OWNER, owner);
  }
  const next = scope === owner ? "" : scope;
  if (next !== (localStorage.getItem(ACTIVE) ?? "")) localStorage.setItem(ACTIVE, next);
  return current !== next;
}

// A stale tab or a pending account switch must never label another profile's
// data as the requested backup. The unnamed workspace predates this marker.
export function assertBackupWorkspace(scope: string) {
  const prefix = namespace();
  const owner = localStorage.getItem(OWNER);
  if (!prefix && !owner && JSON.parse(localStorage.getItem("leveluplife.v1") ?? "null")?.profile?.isGuest === false)
    throw new Error("Open the original account before accessing its backup.");
  if ((prefix || owner || "guest") !== scope || (localStorage.getItem(ACTIVE) ?? "") !== prefix)
    throw new Error("Open the matching QuestFit profile before accessing its backup.");
}


export function confirmLegacyAccount() {
  return window.confirm("This device has an older profile with no saved account ID. Did you create it with this account? OK keeps using that profile. Cancel opens a separate account profile.");
}
