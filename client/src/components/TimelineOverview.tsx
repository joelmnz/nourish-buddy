import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { getLocalDateString } from '../lib/date-utils';
import type { EventType } from '../../../shared/types';

type RecordEntry = Awaited<ReturnType<typeof api.issues.range>>[number];
type Category = 'hard_moment' | 'win' | 'appointment' | 'observation' | 'other';
const rows: Array<{ key: Category; label: string }> = [
  { key: 'hard_moment', label: 'Hard moments' }, { key: 'win', label: 'Wins' },
  { key: 'appointment', label: 'Appointments' }, { key: 'observation', label: 'Observations' },
  { key: 'other', label: 'Notes / Other' },
];
const category = (type: EventType | null): Category => type === 'legacy' ? 'hard_moment' : type ?? 'other';
const typeLabel = (entry: RecordEntry) => rows.find(row => row.key === category(entry.eventType))!.label;
const impact = (entry: RecordEntry) => entry.severity === null ? 'Impact not scored' : `Impact ${entry.severity}/5`;
const displayDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', dateStyle: 'medium' });
// UTC calendar arithmetic on a local civil-date string avoids DST and offset shifts.
function datesEnding(end: string, days: number): string[] {
  const date = new Date(`${end}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(date);
    day.setUTCDate(day.getUTCDate() - (days - 1 - i));
    return day.toISOString().slice(0, 10);
  });
}

function EntryDialog({ entries, onClose }: { entries: RecordEntry[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [entry, setEntry] = useState<RecordEntry | null>(entries.length === 1 ? entries[0] : null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="timeline-dialog card" onClose={onClose} aria-labelledby="overview-dialog-title">
    {entry ? <>
      <h2 id="overview-dialog-title" className="h2">{entry.title}</h2>
      <p>{displayDate(entry.date)} · {typeLabel(entry)}</p>
      <p>{impact(entry)}</p>
      <p className="overview-note">{entry.description || 'No note'}</p>
      {entries.length > 1 && <button className="btn btn-ghost" onClick={() => setEntry(null)}>Back to entries</button>}
    </> : <>
      <h2 id="overview-dialog-title" className="h2">{typeLabel(entries[0])} · {displayDate(entries[0].date)}</h2>
      <ul className="overview-entry-list">{entries.map(item => <li key={item.id}><button className="btn btn-ghost" onClick={() => setEntry(item)}>{item.title} · {impact(item)}</button></li>)}</ul>
    </>}
    <div className="timeline-dialog-actions row"><button className="btn btn-ghost" onClick={() => dialog.current?.close()}>Close</button></div>
  </dialog>;
}

export function TimelineOverview({ revision }: { revision: number }) {
  const [days, setDays] = useState(14);
  const [end, setEnd] = useState(getLocalDateString);
  useEffect(() => {
    const update = () => setEnd(getLocalDateString());
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, []);
  const dates = datesEnding(end, days);
  const from = dates[0];
  const [result, setResult] = useState<{ key: string; records: RecordEntry[]; error: boolean } | null>(null);
  const [selected, setSelected] = useState<RecordEntry[] | null>(null);
  const [retry, setRetry] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const key = `${from}/${end}/${revision}/${retry}`;
  useEffect(() => {
    let active = true;
    api.issues.range(from, end).then(records => { if (active) setResult({ key, records, error: false }); })
      .catch(() => { if (active) setResult({ key, records: [], error: true }); });
    return () => { active = false; };
  }, [from, end, key]);
  const current = result?.key === key ? result : null;
  useEffect(() => {
    if (current && scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [current]);
  const cells = new Map<string, RecordEntry[]>();
  current?.records.forEach(entry => {
    const cell = `${entry.date}/${category(entry.eventType)}`;
    cells.set(cell, [...(cells.get(cell) ?? []), entry]);
  });
  return <section className="card padded timeline-patterns overview" aria-labelledby="overview-title">
    <h2 id="overview-title" className="h2">Recent timeline</h2>
    <p className="timeline-note">Events by date, from {displayDate(from)} to {displayDate(end)}. Select a marker to read entries. Scroll sideways for earlier dates.</p>
    <div className="overview-presets" role="group" aria-label="Timeline range">
      {[7, 14, 30].map(n => <button key={n} className="btn btn-ghost" aria-pressed={days === n} onClick={() => { setDays(n); setSelected(null); }}>{n} days</button>)}
    </div>
    {!current ? <p role="status">Loading timeline…</p> : current.error ? <p role="alert">Could not load timeline. Check your connection. <button className="btn btn-ghost" onClick={() => setRetry(n => n + 1)}>Retry</button></p> : <>
      {current.records.length === 0 && <p>No entries in this range.</p>}
      <div className="overview-scroll" role="region" aria-label="Timeline dates, scroll horizontally" tabIndex={0} ref={scroller}>
        <table className="overview-grid"><thead><tr><th scope="col">Category</th>{dates.map(date => <th key={date} scope="col"><time dateTime={date}>{new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' })}</time></th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.key}><th scope="row">{row.label}</th>{dates.map(date => {
            const entries = cells.get(`${date}/${row.key}`) ?? [];
            const text = entries.length === 1 ? (row.key === 'hard_moment' ? impact(entries[0]) : '1 entry') : `${entries.length} entries`;
            return <td key={date}>{entries.length > 0 && <button className="overview-marker" aria-label={`${displayDate(date)}, ${row.label}, ${text}`} onClick={() => setSelected(entries)}>{entries.length === 1 && row.key === 'hard_moment' ? (entries[0].severity === null ? '?' : entries[0].severity) : `${entries.length}×`}</button>}</td>;
          })}</tr>)}</tbody>
        </table>
      </div>
      <p className="timeline-note">Hard moment markers show impact out of 5; ? means unscored. Markers with × show entry counts.</p>
    </>}
    {selected && <EntryDialog entries={selected} onClose={() => setSelected(null)} />}
  </section>;
}
