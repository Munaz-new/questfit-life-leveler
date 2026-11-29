export const noteKinds = ["Note", "Plan", "Done", "Pain"] as const;
export type NoteKind = typeof noteKinds[number];

export interface JournalEntry {
  id: string;
  date: string;
  kind: NoteKind;
  text: string;
  exerciseId: string;
  folder: string;
  pinned: boolean;
  links: string[];
}

export function legacyJournalEntries(notes: Record<string, string>): JournalEntry[] {
  return Object.entries(notes).map(([date, text]) => ({
    id: "day-" + date, date, text, kind: "Note", exerciseId: "", folder: "", pinned: false, links: [],
  }));
}

export function noteLink(raw: string) {
  const value = raw.trim();
  if (!value || /\s/.test(value)) return null;
  try {
    const url = new URL(value.includes(":") ? value : "https://" + value);
    if ((url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password) return url.href;
  } catch { /* Invalid URLs stay in the editor for correction. */ }
  return null;
}
