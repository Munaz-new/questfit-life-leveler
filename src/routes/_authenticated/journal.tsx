import { createFileRoute, Link } from "@tanstack/react-router";
import { addDays, addMonths, format, startOfMonth, startOfWeek, isSameMonth, getDaysInMonth } from "date-fns";
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, List, Pin, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { MobileFrame } from "@/components/leveluplife/Shell";
import { EXERCISES, exerciseById } from "@/lib/leveluplife/exercises/library";
import { legacyJournalEntries, noteKinds, noteLink, type JournalEntry, type NoteKind } from "@/lib/leveluplife/journal";
import { useApp } from "@/lib/leveluplife/store";

export const Route = createFileRoute("/_authenticated/journal")({
  head: () => ({ meta: [{ title: "Journal — QuestFit" }] }),
  component: Journal,
});
const dateKey = (date: Date) => format(date, "yyyy-MM-dd");
const field = "mt-1 block w-full rounded-lg border border-input bg-background px-3 py-2 text-sm";

function Journal() {
  const { state, saveJournalEntry, deleteJournalEntry } = useApp();
  const [selected, setSelected] = useState(() => new Date());
  const [showList, setShowList] = useState(false);
  const [kind, setKind] = useState("");
  const [folder, setFolder] = useState("");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<JournalEntry | null>(null);
  const [removing, setRemoving] = useState("");
  const notes = useMemo(() => state.journalEntries ?? legacyJournalEntries(state.journalNotes), [state.journalEntries, state.journalNotes]);
  const key = dateKey(selected);
  const month = startOfMonth(selected);
  const start = startOfWeek(month, { weekStartsOn: 1 });
  const dayCount = Math.ceil(((month.getDay() + 6) % 7 + getDaysInMonth(month)) / 7) * 7;
  const entries = notes.filter(n => n.date.startsWith(format(month, "yyyy-MM")));
  const folders = Array.from(new Set(notes.map(n => n.folder).filter(Boolean))).sort();
  const visible = notes.filter(n => (!kind || n.kind === kind) && (!folder || n.folder === folder) &&
    (showList || n.date === key) && (!query || (n.text + " " + (exerciseById(n.exerciseId)?.name ?? "")).toLowerCase().includes(query.toLowerCase())))
    .sort((a,b) => Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date));
  const select = (date: Date) => { setSelected(date); setRemoving(""); };
  const add = () => setDraft({ id: crypto.randomUUID(), date: key, text: "", kind: "Note", folder, exerciseId: "", pinned: false, links: [] });
  return <MobileFrame gym>
    <header className="mb-5 flex items-center gap-3">
      <Link to="/progress" aria-label="Back to Progress" className="gym-pill"><ArrowLeft size={19}/></Link>
      <div className="flex-1"><h1 className="text-2xl font-bold">Journal</h1><p className="text-sm text-muted-foreground">{entries.length} notes this month</p></div>
      <button className="gym-pill gym-primary" aria-label="Add note" onClick={add}><Plus size={18}/></button>
      <button className="gym-pill" aria-label={showList ? "Show calendar" : "Show all notes"} onClick={() => { setShowList(!showList); setRemoving(""); }}>{showList ? <CalendarDays size={18}/> : <List size={18}/>}</button>
    </header>
    {draft ? <NoteEditor key={draft.id} initial={draft} folders={folders} cancel={() => setDraft(null)} save={entry => {
      saveJournalEntry(entry); setSelected(new Date(entry.date + "T12:00:00")); setKind(""); setFolder(""); setQuery(""); setDraft(null);
    }}/> : <>
      {!showList && <section className="gym-panel p-4">
        <div className="mb-3 flex items-center justify-between"><button className="gym-pill" aria-label="Previous month" onClick={() => select(addMonths(month,-1))}><ChevronLeft size={18}/></button>
          <h2 className="font-bold">{format(month,"MMMM yyyy")}</h2><button className="gym-pill" aria-label="Next month" onClick={() => select(addMonths(month,1))}><ChevronRight size={18}/></button></div>
        <div className="grid grid-cols-7 gap-1 text-center text-sm">
          {["M","T","W","T","F","S","S"].map((d,i) => <span key={i} className="py-2 text-muted-foreground">{d}</span>)}
          {Array.from({length: dayCount}, (_,i) => { const d = addDays(start,i); const day = dateKey(d);
            return isSameMonth(d,month) ? <button key={day} aria-label={format(d,"MMMM d, yyyy")} aria-pressed={key === day} onClick={() => select(d)}
              className="relative min-h-11 rounded-xl border border-transparent aria-pressed:border-current">{d.getDate()}
              {entries.some(n => n.date === day) && <span className="absolute bottom-1 left-1/2 size-1 rounded-full bg-primary"/>}</button> : <span key={day}/>;
          })}
        </div></section>}
      <div className="my-4 flex flex-wrap items-center justify-between gap-2"><h2>{showList ? "All notes" : format(selected, "EEEE, MMM d, yyyy")}</h2><button className="gym-pill" onClick={add}>Note on this day</button></div>
      {notes.length > 0 && <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <input className={field} aria-label="Search notes" placeholder="Search notes" value={query} onChange={e => setQuery(e.target.value)}/>
        <select className={field} aria-label="Filter by kind" value={kind} onChange={e => setKind(e.target.value)}><option value="">All kinds</option>{noteKinds.map(k => <option key={k}>{k}</option>)}</select>
        <select className={field} aria-label="Filter by folder" value={folder} onChange={e => setFolder(e.target.value)}><option value="">All folders</option>{folders.map(f => <option key={f}>{f}</option>)}</select>
      </div>}
      <div className="grid gap-3">{!visible.length && <p className="gym-panel p-4 text-sm text-muted-foreground">{notes.length && (query || kind || folder) ? "No matching notes" : showList ? "No notes yet" : "Nothing written on this day"}</p>}
        {visible.map(n => <article key={n.id} className="gym-panel space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{n.pinned && <Pin size={14} aria-label="Pinned"/>}<span>{n.date} · {n.kind}</span>{n.folder && <span>· {n.folder}</span>}
            {n.exerciseId && <span>· {exerciseById(n.exerciseId)?.name ?? n.exerciseId}</span>}</div>
          <p className="whitespace-pre-wrap break-words">{n.text}</p>
          {n.links?.map(url => noteLink(url) && <a key={url} className="block break-all text-sm underline" href={url} target="_blank" rel="noreferrer">{url}</a>)}
          <div className="flex flex-wrap gap-2 text-sm"><button className="gym-pill" onClick={() => setDraft(n)}>Edit</button>
            <button className="gym-pill" onClick={() => saveJournalEntry({...n,pinned:!n.pinned})}>{n.pinned ? "Unpin" : "Pin"}</button>
            {removing === n.id ? <><button className="gym-pill" onClick={() => { deleteJournalEntry(n.id); setRemoving(""); }}>Confirm delete</button><button className="gym-pill" onClick={() => setRemoving("")}>Cancel</button></> :
              <button className="gym-pill" onClick={() => setRemoving(n.id)}>Delete</button>}</div>
        </article>)}</div>
    </>}
  </MobileFrame>;
}

function NoteEditor({ initial, folders, save, cancel }: { initial: JournalEntry; folders: string[]; save(n: JournalEntry): void; cancel(): void }) {
  const [note, setNote] = useState(initial);
  const [links, setLinks] = useState(initial.links.join("\n"));
  const [error, setError] = useState("");
  return <form className="gym-panel grid gap-4 p-5" onSubmit={event => {
    event.preventDefault();
    const urls = links.split("\n").map(s => s.trim()).filter(Boolean).map(noteLink);
    if (urls.some(url => !url)) { setError("Use a valid http or https address for each link."); return; }
    if (!note.text.trim()) { setError("Write a note before saving."); return; }
    save({...note, folder: note.folder.trim(), text: note.text.trim(), links: Array.from(new Set(urls as string[]))});
  }}>
    <label>Date<input className={field} type="date" required value={note.date} onChange={e => setNote({...note,date:e.target.value})}/></label>
    <label>Kind<select className={field} value={note.kind} onChange={e => setNote({...note,kind:e.target.value as NoteKind})}>{noteKinds.map(k => <option key={k}>{k}</option>)}</select></label>
    <label>Journal note<textarea className={field} required maxLength={4000} rows={5} autoFocus value={note.text} onChange={e => setNote({...note,text:e.target.value})}/></label>
    <label>Exercise<select className={field} value={note.exerciseId} onChange={e => setNote({...note,exerciseId:e.target.value})}><option value="">General note</option>
      {EXERCISES.map(e => <option value={e.id} key={e.id}>{e.name}</option>)}</select></label>
    <label>Folder<input className={field} list="journal-folders" maxLength={80} placeholder="Choose or create a folder" value={note.folder} onChange={e => setNote({...note,folder:e.target.value})}/>
      <datalist id="journal-folders">{folders.map(f => <option key={f} value={f}/>)}</datalist></label>
    <label>Links (one per line)<textarea className={field} rows={2} maxLength={3000} value={links} onChange={e => setLinks(e.target.value)}/></label>
    {error && <p role="alert">{error}</p>}
    <div className="flex gap-2"><button className="gym-pill gym-primary">Save note</button><button type="button" className="gym-pill" onClick={cancel}>Cancel</button></div>
  </form>;
}
