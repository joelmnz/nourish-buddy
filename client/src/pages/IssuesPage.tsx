import { useState, useEffect, useMemo } from 'react';
import { api } from '../lib/api';
import { getLocalDateString } from '../lib/date-utils';
import type { EventType, Issue } from '../../../shared/types';
import { summarizeWeekday } from '../../../shared/timeline-patterns';

const labels: Record<EventType, string> = { appointment: 'Appointment', win: 'Win', hard_moment: 'Hard moment', observation: 'Observation', legacy: 'Legacy issue' };
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const displayDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', dateStyle: 'medium' });
type PatternRecord = Awaited<ReturnType<typeof api.issues.patterns>>['records'][number];

function IssueForm({ issue, onSave, onCancel }: { issue?: Issue; onSave: () => void; onCancel: () => void }) {
  const [date, setDate] = useState(issue?.date ?? getLocalDateString());
  const [title, setTitle] = useState(issue?.title ?? '');
  const [type, setType] = useState<EventType | ''>(issue?.eventType ?? '');
  const [severity, setSeverity] = useState(issue?.severity?.toString() ?? '');
  const [description, setDescription] = useState(issue?.description ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const data = { date, title, severity: severity === '' ? null : Number(severity), description: description || null, event_type: type || null };
      if (issue) await api.issues.update(issue.id, data);
      else await api.issues.create({ ...data, event_type: data.event_type === 'legacy' ? null : data.event_type });
      onSave();
    } catch {
      setError('Could not save this event. Check your connection and try again; your edits are still here.');
    } finally { setSubmitting(false); }
  }
  return <div className="card padded mb-4">
    <h2 className="h2">{issue ? 'Edit event' : 'New event'}</h2>
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <p role="alert">{error}</p>}
      <div><label htmlFor="event-date">Date *</label><input id="event-date" className="input" type="date" value={date} onChange={e => setDate(e.target.value)} required /></div>
      <div><label htmlFor="event-title">Title *</label><input id="event-title" className="input" autoFocus value={title} onChange={e => setTitle(e.target.value)} maxLength={255} required /></div>
      <div><label htmlFor="event-type">Event type (optional)</label><select id="event-type" className="input" value={type} onChange={e => setType(e.target.value as EventType | '')}>
        <option value="">Not specified</option>{issue?.eventType === 'legacy' && <option value="legacy">Legacy issue</option>}
        <option value="appointment">Appointment</option><option value="win">Win</option><option value="hard_moment">Hard moment</option><option value="observation">Observation</option>
      </select></div>
      <div><label htmlFor="event-severity">Impact (0–5, optional)</label><input id="event-severity" className="input" type="number" min="0" max="5" step="1" value={severity} onChange={e => setSeverity(e.target.value)} /></div>
      <div><label htmlFor="event-description">Description (optional)</label><textarea id="event-description" className="input" value={description} onChange={e => setDescription(e.target.value)} rows={4} /></div>
      <div className="row gap-4"><button className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving…' : 'Save'}</button><button type="button" onClick={onCancel} className="btn btn-ghost">Cancel</button></div>
    </form>
  </div>;
}

export default function IssuesPage() {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [totalPages, setTotalPages] = useState(0);
  const [total, setTotal] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Issue>();
  const [listError, setListError] = useState('');
  const [listLoading, setListLoading] = useState(true);
  const [patternError, setPatternError] = useState('');
  const [patternLoading, setPatternLoading] = useState(true);
  const [records, setRecords] = useState<PatternRecord[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [to, setTo] = useState(getLocalDateString);
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 27); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const [revision, setRevision] = useState(0);
  const summaries = useMemo(() => weekdays.map((_, i) => summarizeWeekday(records, i)), [records]);
  const selectedSummary = selected === null ? null : summaries[selected];

  useEffect(() => {
    let active = true;
    setListLoading(true);
    api.issues.list({ page, per_page: perPage, search }).then(data => {
      if (!active) return;
      const lastPage = Math.max(1, data.pagination.total_pages);
      if (page > lastPage) { setPage(lastPage); return; }
      setIssues(data.issues); setTotalPages(data.pagination.total_pages); setTotal(data.pagination.total); setListError('');
    }).catch(() => { if (active) setListError('Could not load timeline entries. Check your connection and retry.'); }).finally(() => { if (active) setListLoading(false); });
    return () => { active = false; };
  }, [page, perPage, search, revision]);
  useEffect(() => {
    let active = true;
    setPatternLoading(true);
    api.issues.patterns(from, to).then(data => { if (active) { setRecords(data.records); setPatternError(''); } }).catch(() => { if (active) { setRecords([]); setPatternError('Could not load patterns. Check the date range or connection and retry.'); } }).finally(() => { if (active) setPatternLoading(false); });
    return () => { active = false; };
  }, [from, to, revision]);
  function refresh() { setRevision(n => n + 1); }
  async function remove(issue: Issue) {
    if (!confirm(`Delete event "${issue.title}"?`)) return;
    try { await api.issues.delete(issue.id); refresh(); } catch { setListError('Could not delete event. Check your connection and retry.'); }
  }
  return <div>
    <h1 className="h1 mb-4">Timeline</h1>
    {!showForm && <button className="btn btn-primary mb-4" onClick={() => { setEditing(undefined); setShowForm(true); }}>New event</button>}
    {showForm && <IssueForm key={editing?.id ?? 'new'} issue={editing} onCancel={() => setShowForm(false)} onSave={() => { setShowForm(false); refresh(); }} />}
    <section className="card padded mb-4 timeline-patterns" aria-labelledby="patterns-title">
      <h2 id="patterns-title" className="h2">Logged hard moments by weekday</h2>
      <p>Inclusive date range. Legacy issues are included as hard moments for this view; untyped events, appointments, wins and observations are not. These are logged patterns, not causes. Few or no entries do not imply an absence of hard moments.</p>
      <div className="row gap-4 timeline-range"><div><label htmlFor="pattern-from">From</label><input id="pattern-from" type="date" className="input" value={from} onChange={e => { setFrom(e.target.value); setSelected(null); }} /></div><div><label htmlFor="pattern-to">To</label><input id="pattern-to" type="date" className="input" value={to} onChange={e => { setTo(e.target.value); setSelected(null); }} /></div></div>
      {patternLoading ? <p>Loading patterns…</p> : patternError ? <p role="alert">{patternError} <button className="btn btn-ghost" onClick={refresh}>Retry</button></p> : <>
        <p>Mean impact includes scored entries only (including zero); unscored entries count as moments but not in the mean.</p>
        <div className="timeline-table-wrap"><table className="table timeline-table"><thead><tr><th>Weekday</th><th>Moments</th><th>Mean impact (scored)</th></tr></thead><tbody>{weekdays.map((name, i) => {
          const summary = summaries[i];
          return <tr key={name}><td><button className="btn btn-ghost" aria-pressed={selected === i} onClick={() => setSelected(i)}>{name}</button></td><td>{summary.count}</td><td>{summary.mean !== null ? `${summary.mean.toFixed(1)} / 5 (${summary.scored})` : 'No scores'}</td></tr>;
        })}</tbody></table></div>
        {selected !== null && selectedSummary && <div><h3>{weekdays[selected]} records</h3><button className="btn btn-ghost" onClick={() => setSelected(null)}>Clear weekday filter</button>{selectedSummary.count === 0 ? <p>No matching records.</p> : <ul>{selectedSummary.matches.map(r => <li key={r.id}>{displayDate(r.date)} — {r.title} ({labels[r.event_type]}, {r.severity === null ? 'unscored' : `impact ${r.severity}/5`}){r.description && ` — ${r.description}`}</li>)}</ul>}</div>}
      </>}
    </section>
    {!showForm && <>
      <div className="card padded mb-4"><label htmlFor="search">Search title or description</label><input id="search" className="input" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} /></div>
      {listError && <p role="alert">{listError} <button className="btn btn-ghost" onClick={refresh}>Retry</button></p>}
      <div className="card">{listLoading ? <p className="padded">Loading timeline…</p> : listError ? null : issues.length === 0 ? <p className="padded">No entries found.</p> : <div className="timeline-table-wrap"><table className="table timeline-table"><thead><tr><th>Date</th><th>Title</th><th>Type</th><th>Impact</th><th>Actions</th></tr></thead><tbody>{issues.map(issue => <tr key={issue.id}><td>{displayDate(issue.date)}</td><td>{issue.title}{issue.description && <p>{issue.description}</p>}</td><td>{issue.eventType ? labels[issue.eventType] : 'Not specified'}</td><td>{issue.severity ?? '—'}</td><td><button className="btn btn-ghost" onClick={() => { setEditing(issue); setShowForm(true); }}>Edit</button> <button className="btn btn-danger" onClick={() => void remove(issue)}>Delete</button></td></tr>)}</tbody></table></div>}</div>
      <div className="card padded mt-4"><label htmlFor="per-page">Per page</label> <select id="per-page" value={perPage} onChange={e => { setPerPage(Number(e.target.value)); setPage(1); }}><option>10</option><option>25</option><option>50</option></select> <button className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button> Page {page} of {Math.max(1, totalPages)} ({total} total) <button className="btn btn-ghost" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button></div>
    </>}
  </div>;
}
