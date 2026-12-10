const GUEST_KEY = "leveluplife.guest";
let guest = false;
let pending = false;

export const accountSignInAvailable = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);

export function isGuestMode() {
  if (pending) return guest;
  try {
    return localStorage.getItem(GUEST_KEY) === "1";
  } catch {
    return guest;
  }
}

export function persistGuestMode() {
  if (!pending) return;
  if (guest) localStorage.setItem(GUEST_KEY, "1");
  else localStorage.removeItem(GUEST_KEY);
  pending = false;
}

export function setGuestMode(enabled: boolean) {
  guest = enabled;
  pending = true;
  try {
    persistGuestMode();
    return true;
  } catch {
    return false;
  }
}
